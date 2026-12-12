import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Db } from '@neon/db';
import Redis from 'ioredis';
import { createHash, randomBytes } from 'node:crypto';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { DB, REDIS } from '../../platform/database/database.module';
import { AppError } from '../../platform/http/errors';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const STATE_TTL = 600;

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
}

/** Decodes the payload of an ID token received directly from Google's token endpoint over TLS. */
export function decodeIdToken(idToken: string): Record<string, unknown> {
  const part = idToken.split('.')[1];
  if (!part) throw new Error('Malformed id_token');
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

/** Checks the claims that matter (OIDC core §3.1.3.7): issuer, audience, expiry, verified email. */
export function validateGoogleClaims(
  c: Record<string, unknown>,
  clientId: string,
  nowSec = Math.floor(Date.now() / 1000),
): GoogleProfile {
  const issOk = c.iss === 'https://accounts.google.com' || c.iss === 'accounts.google.com';
  const audOk = c.aud === clientId || (Array.isArray(c.aud) && c.aud.includes(clientId));
  if (!issOk || !audOk || typeof c.exp !== 'number' || c.exp < nowSec)
    throw new Error('Invalid id_token claims');
  if (c.email_verified !== true || typeof c.email !== 'string' || typeof c.sub !== 'string')
    throw new Error('Google email not verified');
  return {
    sub: c.sub,
    email: c.email.toLowerCase(),
    name:
      typeof c.name === 'string' && c.name.trim()
        ? c.name.trim().slice(0, 60)
        : c.email.split('@')[0]!,
  };
}

/** ACC-02: Google sign-in with PKCE and a one-time state. */
@Injectable()
export class GoogleService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  get enabled(): boolean {
    return !!this.config.google;
  }

  private redirectUri(): string {
    return `${this.config.webUrl.replace(/\/$/, '')}/v1/auth/google/callback`;
  }

  async authorizationUrl(next: string | null): Promise<string> {
    const g = this.config.google;
    if (!g) throw new AppError(404, 'NOT_FOUND', 'Google sign-in is not configured');
    if (this.redis.status === 'wait') await this.redis.connect();
    const state = randomBytes(24).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    await this.redis.set(
      `oauth:google:${state}`,
      JSON.stringify({ verifier, next }),
      'EX',
      STATE_TTL,
    );
    const q = new URLSearchParams({
      client_id: g.clientId,
      redirect_uri: this.redirectUri(),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return `${AUTH_URL}?${q}`;
  }

  /** Exchanges the code, returns the linked or newly created user. */
  async callback(
    code: string,
    state: string,
    fetchImpl: typeof fetch = fetch,
  ): Promise<{ userId: string; next: string | null; mfaEnabled: boolean }> {
    const g = this.config.google;
    if (!g) throw new AppError(404, 'NOT_FOUND', 'Google sign-in is not configured');
    if (this.redis.status === 'wait') await this.redis.connect();
    const key = `oauth:google:${state}`;
    const saved = await this.redis.get(key);
    await this.redis.del(key); // single use
    if (!saved)
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        'OAUTH_STATE_INVALID',
        'Sign-in expired, please try again',
      );
    const { verifier, next } = JSON.parse(saved) as { verifier: string; next: string | null };
    const res = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: g.clientId,
        client_secret: g.clientSecret,
        redirect_uri: this.redirectUri(),
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
    });
    const tokens = (await res.json()) as { id_token?: string };
    if (!res.ok || !tokens.id_token)
      throw new AppError(HttpStatus.BAD_GATEWAY, 'OAUTH_FAILED', 'Google sign-in failed');
    let profile: GoogleProfile;
    try {
      profile = validateGoogleClaims(decodeIdToken(tokens.id_token), g.clientId);
    } catch {
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        'OAUTH_FAILED',
        'Google account could not be verified',
      );
    }
    const user = await this.db.transaction().execute(async (tx) => {
      const linked = await tx
        .selectFrom('authIdentities as a')
        .innerJoin('users as u', 'u.id', 'a.userId')
        .select(['u.id', 'u.status', 'u.mfaEnabledAt'])
        .where('a.provider', '=', 'google')
        .where('a.providerUid', '=', profile.sub)
        .executeTakeFirst();
      if (linked) return linked;
      // Google verified the address, so linking to the same email is safe.
      const existing = await tx
        .selectFrom('users')
        .select(['id', 'status', 'mfaEnabledAt'])
        .where('email', '=', profile.email)
        .executeTakeFirst();
      if (existing) {
        await tx
          .insertInto('authIdentities')
          .values({ userId: existing.id, provider: 'google', providerUid: profile.sub })
          .execute();
        await tx
          .updateTable('users')
          .set({ emailVerifiedAt: new Date() })
          .where('id', '=', existing.id)
          .where('emailVerifiedAt', 'is', null)
          .execute();
        if (existing.status === 'pending')
          await tx
            .updateTable('users')
            .set({ status: 'active' })
            .where('id', '=', existing.id)
            .execute();
        return { ...existing, status: existing.status === 'pending' ? 'active' : existing.status };
      }
      const created = await tx
        .insertInto('users')
        .values({
          email: profile.email,
          displayName: profile.name,
          status: 'active',
          emailVerifiedAt: new Date(),
        })
        .returning(['id', 'status', 'mfaEnabledAt'])
        .executeTakeFirstOrThrow();
      await tx.insertInto('userRoles').values({ userId: created.id, role: 'student' }).execute();
      await tx
        .insertInto('authIdentities')
        .values({ userId: created.id, provider: 'google', providerUid: profile.sub })
        .execute();
      return created;
    });
    if (user.status === 'suspended' || user.status === 'deleted')
      throw new AppError(HttpStatus.FORBIDDEN, 'ACCOUNT_SUSPENDED', 'Account is suspended');
    return { userId: user.id, next, mfaEnabled: !!user.mfaEnabledAt };
  }
}
