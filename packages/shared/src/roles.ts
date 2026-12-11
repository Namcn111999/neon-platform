/** Roles from docs/01-analysis/03-roles-permissions.md (guest = not signed in). */
export const ROLES = [
  'student',
  'parent',
  'teacher',
  'moderator',
  'editor',
  'finance',
  'admin',
] as const;
export type Role = (typeof ROLES)[number];

/** Roles that can sign up by themselves; staff roles are granted by an admin only. */
export const SELF_SERVICE_ROLES: Role[] = ['student', 'parent'];

export const STAFF_ROLES: Role[] = ['teacher', 'moderator', 'editor', 'finance', 'admin'];

export function hasAnyRole(userRoles: readonly string[], allowed: readonly Role[]): boolean {
  return userRoles.some((r) => (allowed as readonly string[]).includes(r));
}
