import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { emitEvent, getSetting, sql, type Db } from '@neon/db';
import { randomUUID } from 'node:crypto';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { DB } from '../../platform/database/database.module';
import { AppError, notFound, rule } from '../../platform/http/errors';
import { randomToken, sha256, signAccessToken } from '../../platform/auth/tokens';
import { MfaService, type MfaChallenge } from './mfa.service';
import { MFA_ROLES } from '../../platform/auth/default-deny.guard';

export type { MfaChallenge };

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_DAYS = 30;
const EMAIL_TOKEN_TTL = { verify_email: 48 * 3600_000, reset_password: 3600_000 } as const;

// argon2id with OWASP-style parameters (BR-SEC-01).
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
// Constant-time-ish dummy verify for unknown emails (BR-SEC-10: do not leak existence).
let dummyHash: Promise<string> | undefined;

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  refreshExpiresAt: Date;
  user: { id: string; roles: string[] };
}

export function ageOn(birthDate: string, now = new Date()): number {
  const [y, m, d] = birthDate.split('-').map(Number) as [number, number, number];
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) age--;
  return age;
}

@Injectable()
export class IdentityService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly mfa: MfaService,
  ) {}

  async register(input: {
    email: string;
    password: string;
    displayName: string;
    role: 'student' | 'parent';
    birthDate?: string;
    grade?: number;
  }): Promise<void> {
    const passwordHash = await hash(input.password, ARGON);
    await this.db.transaction().execute(async (tx) => {
      const exists = await tx
        .selectFrom('users')
        .select('id')
        .where('email', '=', input.email)
        .executeTakeFirst();
      if (exists) {
        // BR-SEC-10: same response as success; tell the owner by email instead.
        await emitEvent(tx, 'email.account_exists', { userId: exists.id });
        return;
      }
      const user = await tx
        .insertInto('users')
        .values({
          email: input.email,
          passwordHash,
          displayName: input.displayName,
          birthDate: input.birthDate ?? null,
          grade: input.grade ?? null,
          status: 'pending',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await tx.insertInto('userRoles').values({ userId: user.id, role: input.role }).execute();
      const token = await this.createEmailToken(tx as unknown as Db, user.id, 'verify_email');
      await emitEvent(tx, 'email.verify', {
        userId: user.id,
        link: `${this.config.webUrl}/xac-thuc-email?token=${token}`,
      });
    });
  }

  private async createEmailToken(
    db: Db,
    userId: string,
    purpose: 'verify_email' | 'reset_password',
  ): Promise<string> {
    const token = randomToken();
    await db
      .updateTable('emailTokens')
      .set({ usedAt: new Date() })
      .where('userId', '=', userId)
      .where('purpose', '=', purpose)
      .where('usedAt', 'is', null)
      .execute();
    await db
      .insertInto('emailTokens')
      .values({
        userId,
        purpose,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + EMAIL_TOKEN_TTL[purpose]),
      })
      .execute();
    return token;
  }

  /** Single use, expiring (ACC-01, ACC-03). Returns the user id. */
  private async consumeEmailToken(
    db: Db,
    token: string,
    purpose: 'verify_email' | 'reset_password',
  ): Promise<string> {
    const row = await db
      .updateTable('emailTokens')
      .set({ usedAt: new Date() })
      .where('tokenHash', '=', sha256(token))
      .where('purpose', '=', purpose)
      .where('usedAt', 'is', null)
      .where('expiresAt', '>', new Date())
      .returning('userId')
      .executeTakeFirst();
    if (!row) throw rule('TOKEN_INVALID', 'The link is invalid or has expired');
    return row.userId;
  }

  async verifyEmail(token: string): Promise<void> {
    await this.db.transaction().execute(async (tx) => {
      const userId = await this.consumeEmailToken(tx as unknown as Db, token, 'verify_email');
      await tx
        .updateTable('users')
        .set({
          emailVerifiedAt: new Date(),
          status: sql`CASE WHEN status = 'pending' THEN 'active' ELSE status END`,
        })
        .where('id', '=', userId)
        .execute();
    });
  }

  async resendVerification(email: string): Promise<void> {
    const user = await this.db
      .selectFrom('users')
      .select(['id', 'emailVerifiedAt'])
      .where('email', '=', email)
      .executeTakeFirst();
    if (!user || user.emailVerifiedAt) return;
    await this.db.transaction().execute(async (tx) => {
      const token = await this.createEmailToken(tx as unknown as Db, user.id, 'verify_email');
      await emitEvent(tx, 'email.verify', {
        userId: user.id,
        link: `${this.config.webUrl}/xac-thuc-email?token=${token}`,
      });
    });
  }

  async forgotPassword(email: string): Promise<void> {
    const user = await this.db
      .selectFrom('users')
      .select(['id', 'status'])
      .where('email', '=', email)
      .executeTakeFirst();
    if (!user || user.status === 'deleted' || user.status === 'suspended') return;
    await this.db.transaction().execute(async (tx) => {
      const token = await this.createEmailToken(tx as unknown as Db, user.id, 'reset_password');
      await emitEvent(tx, 'email.reset_password', {
        userId: user.id,
        link: `${this.config.webUrl}/dat-lai-mat-khau?token=${token}`,
      });
    });
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const passwordHash = await hash(password, ARGON);
    await this.db.transaction().execute(async (tx) => {
      const userId = await this.consumeEmailToken(tx as unknown as Db, token, 'reset_password');
      await tx
        .updateTable('users')
        .set({ passwordHash, emailVerifiedAt: sql`coalesce(email_verified_at, now())` })
        .where('id', '=', userId)
        .execute();
      // A reset signs out every device.
      await tx
        .updateTable('sessions')
        .set({ revokedAt: new Date() })
        .where('userId', '=', userId)
        .where('revokedAt', 'is', null)
        .execute();
    });
  }

  async login(
    email: string,
    password: string,
    meta: { ip?: string; device?: string },
  ): Promise<IssuedSession | MfaChallenge> {
    const user = await this.db
      .selectFrom('users')
      .select(['id', 'passwordHash', 'status', 'mfaEnabledAt'])
      .where('email', '=', email)
      .executeTakeFirst();
    dummyHash ??= hash('not-a-real-password', ARGON);
    const ok = user?.passwordHash
      ? await verify(user.passwordHash, password)
      : (await verify(await dummyHash, password), false);
    if (!user || !ok || user.status === 'deleted') {
      throw new AppError(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Email or password is incorrect',
      );
    }
    if (user.status === 'suspended')
      throw new AppError(HttpStatus.FORBIDDEN, 'ACCOUNT_SUSPENDED', 'Account is suspended');
    return this.afterFirstFactor(user.id, !!user.mfaEnabledAt, meta);
  }

  /** Password or Google accepted: issue the session, or ask for the second factor (BR-SEC-09). */
  async afterFirstFactor(
    userId: string,
    mfaEnabled: boolean,
    meta: { ip?: string; device?: string },
  ): Promise<IssuedSession | MfaChallenge> {
    if (mfaEnabled) return this.mfa.createChallenge(userId);
    return this.issueSession(userId, randomUUID(), meta);
  }

  async loginSecondFactor(
    challengeId: string,
    input: { code?: string; recoveryCode?: string },
    meta: { ip?: string; device?: string },
  ): Promise<IssuedSession> {
    const userId = await this.mfa.completeChallenge(challengeId, input);
    const user = await this.db
      .selectFrom('users')
      .select('status')
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    if (user.status === 'suspended' || user.status === 'deleted')
      throw new AppError(HttpStatus.FORBIDDEN, 'ACCOUNT_SUSPENDED', 'Account is suspended');
    return this.issueSession(userId, randomUUID(), meta);
  }

  private async rolesOf(userId: string): Promise<string[]> {
    const rows = await this.db
      .selectFrom('userRoles')
      .select('role')
      .where('userId', '=', userId)
      .execute();
    return rows.map((r) => r.role).sort();
  }

  private async issueSession(
    userId: string,
    familyId: string,
    meta: { ip?: string; device?: string },
  ): Promise<IssuedSession> {
    const refreshToken = randomToken();
    const refreshExpiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000);
    const session = await this.db
      .insertInto('sessions')
      .values({
        userId,
        familyId,
        refreshHash: sha256(refreshToken),
        deviceLabel: meta.device?.slice(0, 120) ?? null,
        ip: meta.ip ?? null,
        expiresAt: refreshExpiresAt,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const roles = await this.rolesOf(userId);
    const mfaRow = await this.db
      .selectFrom('users')
      .select('mfaEnabledAt')
      .where('id', '=', userId)
      .executeTakeFirst();
    const accessToken = signAccessToken(
      {
        sub: userId,
        sid: session.id,
        roles,
        mfa: !!mfaRow?.mfaEnabledAt,
        exp: Math.floor(Date.now() / 1000) + ACCESS_TTL_SECONDS,
      },
      this.config.authSecret,
    );
    return {
      accessToken,
      refreshToken,
      csrfToken: randomToken(18),
      refreshExpiresAt,
      user: { id: userId, roles },
    };
  }

  /** BR-SEC-03: rotate; reusing an already rotated token revokes the whole family. */
  async refresh(
    refreshToken: string,
    meta: { ip?: string; device?: string },
  ): Promise<IssuedSession> {
    const session = await this.db
      .selectFrom('sessions')
      .innerJoin('users', 'users.id', 'sessions.userId')
      .select([
        'sessions.id',
        'sessions.userId',
        'sessions.familyId',
        'sessions.rotatedAt',
        'sessions.revokedAt',
        'sessions.expiresAt',
        'users.status',
      ])
      .where('refreshHash', '=', sha256(refreshToken))
      .executeTakeFirst();
    const unauthorized = new AppError(
      HttpStatus.UNAUTHORIZED,
      'SESSION_EXPIRED',
      'Please sign in again',
    );
    if (!session) throw unauthorized;
    if (session.rotatedAt || session.revokedAt) {
      await this.db
        .updateTable('sessions')
        .set({ revokedAt: new Date() })
        .where('familyId', '=', session.familyId)
        .where('revokedAt', 'is', null)
        .execute();
      throw new AppError(
        HttpStatus.UNAUTHORIZED,
        'SESSION_REUSED',
        'Session was revoked for safety',
      );
    }
    if (
      session.expiresAt <= new Date() ||
      session.status === 'suspended' ||
      session.status === 'deleted'
    )
      throw unauthorized;
    const rotated = await this.db
      .updateTable('sessions')
      .set({ rotatedAt: new Date() })
      .where('id', '=', session.id)
      .where('rotatedAt', 'is', null)
      .returning('id')
      .executeTakeFirst();
    if (!rotated) throw unauthorized; // concurrent refresh lost the race
    return this.issueSession(session.userId, session.familyId, meta);
  }

  async logout(sessionId: string | undefined, refreshToken: string | undefined): Promise<void> {
    if (sessionId)
      await this.db
        .updateTable('sessions')
        .set({ revokedAt: new Date() })
        .where('id', '=', sessionId)
        .execute();
    if (refreshToken)
      await this.db
        .updateTable('sessions')
        .set({ revokedAt: new Date() })
        .where('refreshHash', '=', sha256(refreshToken))
        .execute();
  }

  async me(userId: string) {
    const user = await this.db
      .selectFrom('users')
      .select([
        'id',
        'email',
        'displayName',
        'grade',
        'birthDate',
        'locale',
        'timezone',
        'status',
        'emailVerifiedAt',
        'createdAt',
        'mfaEnabledAt',
      ])
      .where('id', '=', userId)
      .executeTakeFirst();
    if (!user) throw notFound('User');
    const hasPassword = !!(await this.db
      .selectFrom('users')
      .select('id')
      .where('id', '=', userId)
      .where('passwordHash', 'is not', null)
      .executeTakeFirst());
    const roles = await this.rolesOf(userId);
    const consentAge = Number(await getSetting(this.db, 'child_consent_age', 16));
    const isMinor = user.birthDate ? ageOn(String(user.birthDate)) < consentAge : false;
    const hasConsent = isMinor
      ? !!(await this.db
          .selectFrom('guardianConsents')
          .select('id')
          .where('childId', '=', userId)
          .where('revokedAt', 'is', null)
          .executeTakeFirst())
      : true;
    return {
      ...user,
      roles,
      emailVerified: !!user.emailVerifiedAt,
      needsGuardianConsent: isMinor && !hasConsent,
      // Matrix note 1 + ACC-01: purchase needs a verified email and, for minors, guardian consent.
      canPurchase: !!user.emailVerifiedAt && (!isMinor || hasConsent),
      mfaEnabled: !!user.mfaEnabledAt,
      // BR-SEC-09: staff accounts must turn 2FA on before using staff features.
      mfaRequired:
        this.config.requireStaffMfa &&
        roles.some((r) => MFA_ROLES.includes(r)) &&
        !user.mfaEnabledAt,
      hasPassword,
    };
  }

  async updateProfile(
    userId: string,
    patch: { displayName?: string; grade?: number | null; locale?: 'vi' | 'en'; timezone?: string },
  ) {
    if (Object.keys(patch).length > 0)
      await this.db.updateTable('users').set(patch).where('id', '=', userId).execute();
    return this.me(userId);
  }

  async changePassword(
    userId: string,
    sessionId: string,
    current: string,
    next: string,
  ): Promise<void> {
    const user = await this.db
      .selectFrom('users')
      .select('passwordHash')
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    if (!user.passwordHash || !(await verify(user.passwordHash, current))) {
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_CREDENTIALS',
        'Current password is incorrect',
      );
    }
    await this.db
      .updateTable('users')
      .set({ passwordHash: await hash(next, ARGON) })
      .where('id', '=', userId)
      .execute();
    await this.db
      .updateTable('sessions')
      .set({ revokedAt: new Date() })
      .where('userId', '=', userId)
      .where('id', '<>', sessionId)
      .where('revokedAt', 'is', null)
      .execute();
  }

  /** Re-authentication for sensitive actions (BR-SEC-09, PAY-13). */
  async verifyPassword(userId: string, password: string | undefined): Promise<void> {
    const user = await this.db
      .selectFrom('users')
      .select('passwordHash')
      .where('id', '=', userId)
      .executeTakeFirstOrThrow();
    if (!password || !user.passwordHash || !(await verify(user.passwordHash, password))) {
      throw new AppError(HttpStatus.FORBIDDEN, 'REAUTH_REQUIRED', 'Please confirm your password');
    }
  }

  async sessions(userId: string, currentSessionId: string) {
    const rows = await this.db
      .selectFrom('sessions')
      .select(['id', 'deviceLabel', 'ip', 'createdAt', 'expiresAt'])
      .where('userId', '=', userId)
      .where('revokedAt', 'is', null)
      .where('rotatedAt', 'is', null)
      .where('expiresAt', '>', new Date())
      .orderBy('createdAt', 'desc')
      .limit(50)
      .execute();
    return rows.map((r) => ({
      ...r,
      ip: r.ip ? String(r.ip) : null,
      current: r.id === currentSessionId,
    }));
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const res = await this.db
      .updateTable('sessions')
      .set({ revokedAt: new Date() })
      .where('id', '=', sessionId)
      .where('userId', '=', userId) // BR-SEC-08: only your own sessions
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) === 0) throw notFound('Session');
  }
}
