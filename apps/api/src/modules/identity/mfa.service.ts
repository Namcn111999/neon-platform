import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { verify } from '@node-rs/argon2';
import { audit, sql, type Db } from '@neon/db';
import Redis from 'ioredis';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  hashRecoveryCode,
  newRecoveryCodes,
  newTotpSecret,
  openSecret,
  otpauthUri,
  sealSecret,
  verifyTotp,
  base32Encode,
} from '../../platform/auth/totp';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { DB, REDIS } from '../../platform/database/database.module';
import { AppError, conflict } from '../../platform/http/errors';

export interface MfaChallenge {
  mfaRequired: true;
  challengeId: string;
}

const CHALLENGE_TTL = 300; // seconds
const MAX_ATTEMPTS = 5;

/** BR-SEC-09: TOTP second factor with single-use recovery codes. */
@Injectable()
export class MfaService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private get material(): string {
    return this.config.mfaEncKey || this.config.authSecret;
  }

  private async redisReady(): Promise<void> {
    if (this.redis.status === 'wait') await this.redis.connect();
  }

  private async checkPassword(userId: string, password: string | undefined): Promise<void> {
    const u = await this.db
      .selectFrom('users')
      .select('passwordHash')
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    if (!password || !u.passwordHash || !(await verify(u.passwordHash, password))) {
      throw new AppError(HttpStatus.FORBIDDEN, 'REAUTH_REQUIRED', 'Please confirm your password');
    }
  }

  /** Verifies a TOTP code once: the same step cannot be used twice (replay). */
  private async checkCode(userId: string, sealed: string, code: string): Promise<boolean> {
    const step = verifyTotp(openSecret(sealed, this.material), code.trim());
    if (step === null) return false;
    await this.redisReady();
    const fresh = await this.redis.set(`mfa:used:${userId}:${step}`, '1', 'EX', 120, 'NX');
    return fresh === 'OK';
  }

  async status(userId: string) {
    const u = await this.db
      .selectFrom('users')
      .select(['mfaEnabledAt', 'mfaRecoveryHashes'])
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    return {
      enabled: !!u.mfaEnabledAt,
      enabledAt: u.mfaEnabledAt,
      recoveryCodesLeft: u.mfaRecoveryHashes.length,
    };
  }

  /** Step 1: create a pending secret (not active until a valid code is entered). */
  async setup(userId: string, password: string | undefined) {
    await this.checkPassword(userId, password);
    const u = await this.db
      .selectFrom('users')
      .select(['email', 'mfaEnabledAt'])
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    if (u.mfaEnabledAt)
      throw conflict('MFA_ALREADY_ENABLED', 'Two-factor authentication is already on');
    const secret = newTotpSecret();
    await this.db
      .updateTable('users')
      .set({ mfaSecret: sealSecret(secret, this.material) })
      .where('id', '=', userId)
      .execute();
    return { otpauthUri: otpauthUri(secret, u.email), secret: base32Encode(secret) };
  }

  /** Step 2: confirm with a code; returns recovery codes exactly once. */
  async enable(userId: string, code: string, ip?: string) {
    const u = await this.db
      .selectFrom('users')
      .select(['mfaSecret', 'mfaEnabledAt'])
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    if (u.mfaEnabledAt)
      throw conflict('MFA_ALREADY_ENABLED', 'Two-factor authentication is already on');
    if (!u.mfaSecret || !(await this.checkCode(userId, u.mfaSecret, code))) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'MFA_CODE_INVALID',
        'The code is not correct',
      );
    }
    const codes = newRecoveryCodes();
    await this.db.transaction().execute(async (tx) => {
      await tx
        .updateTable('users')
        .set({ mfaEnabledAt: new Date(), mfaRecoveryHashes: codes.map(hashRecoveryCode) })
        .where('id', '=', userId)
        .execute();
      await audit(tx, {
        actorId: userId,
        actorIp: ip,
        action: 'user.mfa_enable',
        objectType: 'user',
        objectId: userId,
      });
    });
    return { recoveryCodes: codes };
  }

  async disable(userId: string, password: string | undefined, code: string, ip?: string) {
    await this.checkPassword(userId, password);
    const u = await this.db
      .selectFrom('users')
      .select(['mfaSecret', 'mfaEnabledAt'])
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    if (!u.mfaEnabledAt || !u.mfaSecret)
      throw conflict('MFA_NOT_ENABLED', 'Two-factor authentication is off');
    if (!(await this.checkCode(userId, u.mfaSecret, code))) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'MFA_CODE_INVALID',
        'The code is not correct',
      );
    }
    await this.db.transaction().execute(async (tx) => {
      await tx
        .updateTable('users')
        .set({ mfaEnabledAt: null, mfaSecret: null, mfaRecoveryHashes: [] })
        .where('id', '=', userId)
        .execute();
      await audit(tx, {
        actorId: userId,
        actorIp: ip,
        action: 'user.mfa_disable',
        objectType: 'user',
        objectId: userId,
      });
    });
  }

  async createChallenge(userId: string): Promise<MfaChallenge> {
    await this.redisReady();
    const challengeId = randomBytes(24).toString('base64url');
    await this.redis.set(
      `mfa:ch:${challengeId}`,
      JSON.stringify({ userId, attempts: 0 }),
      'EX',
      CHALLENGE_TTL,
    );
    return { mfaRequired: true, challengeId };
  }

  /** Returns the user id when the second factor is correct; consumes recovery codes. */
  async completeChallenge(
    challengeId: string,
    input: { code?: string; recoveryCode?: string },
  ): Promise<string> {
    await this.redisReady();
    const key = `mfa:ch:${challengeId}`;
    const raw = await this.redis.get(key);
    const expired = new AppError(
      HttpStatus.UNAUTHORIZED,
      'MFA_CHALLENGE_EXPIRED',
      'Please sign in again',
    );
    if (!raw) throw expired;
    const ch = JSON.parse(raw) as { userId: string; attempts: number };
    if (ch.attempts >= MAX_ATTEMPTS) {
      await this.redis.del(key);
      throw expired;
    }
    const u = await this.db
      .selectFrom('users')
      .select(['mfaSecret', 'mfaEnabledAt', 'mfaRecoveryHashes'])
      .where('id', '=', ch.userId)
      .executeTakeFirstOrThrow();
    let ok = false;
    if (input.code && u.mfaSecret) ok = await this.checkCode(ch.userId, u.mfaSecret, input.code);
    if (!ok && input.recoveryCode) {
      const h = hashRecoveryCode(input.recoveryCode);
      const match = u.mfaRecoveryHashes.find((x) => x.length === h.length && timingSafeEqual(x, h));
      if (match) {
        // Remove the used code atomically so it cannot be used twice.
        const res = await sql<{ id: string }>`
          UPDATE users SET mfa_recovery_hashes = array_remove(mfa_recovery_hashes, ${match})
          WHERE id = ${ch.userId} AND ${match} = ANY(mfa_recovery_hashes) RETURNING id`.execute(
          this.db,
        );
        ok = res.rows.length === 1;
      }
    }
    if (!ok) {
      await this.redis.set(key, JSON.stringify({ ...ch, attempts: ch.attempts + 1 }), 'KEEPTTL');
      throw new AppError(HttpStatus.UNAUTHORIZED, 'MFA_CODE_INVALID', 'The code is not correct');
    }
    await this.redis.del(key);
    return ch.userId;
  }
}
