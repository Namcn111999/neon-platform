import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasAnyRole, type Role } from '@neon/shared';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { APP_CONFIG, AppConfig } from '../config';
import { AppError, forbidden } from '../http/errors';
import { CurrentUser, IS_PUBLIC, ROLES, SKIP_CSRF } from './public.decorator';
import { verifyAccessToken } from './tokens';

export const ACCESS_COOKIE = 'neon_at';
export const REFRESH_COOKIE = 'neon_rt';
export const CSRF_COOKIE = 'neon_csrf';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** BR-SEC-09: admin, finance, moderation and editor accounts must use 2FA. */
export const MFA_ROLES = ['admin', 'finance', 'moderator', 'editor'];

/**
 * Global guard (CLAUDE.md: "mặc định từ chối"):
 * - identifies the user from the access cookie (or Bearer token for non-browser clients),
 * - denies non-@Public routes without a user,
 * - enforces @Roles,
 * - enforces double-submit CSRF on cookie-authenticated writes (01-conventions.md).
 */
@Injectable()
export class DefaultDenyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { user?: CurrentUser }>();
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets) ?? false;
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES, targets);
    const skipCsrf = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF, targets) ?? false;

    const cookies = (req.cookies ?? {}) as Record<string, string>;
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : undefined;
    const token = cookies[ACCESS_COOKIE] ?? bearer;
    const claims = token ? verifyAccessToken(token, this.config.authSecret) : null;
    if (claims)
      req.user = { id: claims.sub, sessionId: claims.sid, roles: claims.roles, mfa: !!claims.mfa };

    if (!SAFE_METHODS.has(req.method) && !skipCsrf && cookies[ACCESS_COOKIE]) {
      const header = req.headers['x-csrf-token'];
      const cookie = cookies[CSRF_COOKIE];
      const ok =
        typeof header === 'string' &&
        typeof cookie === 'string' &&
        header.length === cookie.length &&
        timingSafeEqual(Buffer.from(header), Buffer.from(cookie));
      if (!ok) throw new AppError(403, 'CSRF_FAILED', 'Missing or invalid CSRF token');
    }

    if (isPublic) return true;
    if (!req.user) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: 'Authentication required',
      });
    }
    if (roles && roles.length > 0 && !hasAnyRole(req.user.roles, roles)) throw forbidden();
    // BR-SEC-09: when the user reaches this route only through a staff role that requires 2FA,
    // 2FA must be enabled first. (A teacher route also open to editors stays open to teachers.)
    if (this.config.requireStaffMfa && roles && roles.length > 0 && !req.user.mfa) {
      const granting = req.user.roles.filter((r) => (roles as string[]).includes(r));
      if (granting.length > 0 && granting.every((r) => MFA_ROLES.includes(r))) {
        throw new AppError(
          403,
          'MFA_SETUP_REQUIRED',
          'Enable two-factor authentication to use this feature',
        );
      }
    }
    return true;
  }
}
