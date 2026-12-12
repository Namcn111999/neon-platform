import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Role } from '@neon/shared';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';
export const SKIP_CSRF = 'skipCsrf';

/** Marks a route as reachable without authentication. Everything else is denied by default. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Restricts a route to users holding at least one of the roles (RBAC, 03-roles-permissions.md). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/** Server-to-server endpoints (bank webhooks) authenticate by signature, not cookies. */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF, true);

export interface CurrentUser {
  id: string;
  sessionId: string;
  roles: string[];
  mfa: boolean;
}

/** The signed-in user, or undefined on public routes for guests. */
export const User = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<{ user?: CurrentUser }>();
  return req.user;
});
