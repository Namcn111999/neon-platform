import 'server-only';
import { redirect } from 'next/navigation';
import { getMe, type Me } from '@/lib/api';

/** UI-level gate only; every API behind these pages checks roles again (03-roles-permissions.md). */
export async function requireRoles(path: string, roles: string[]): Promise<Me> {
  const me = await getMe();
  if (!me) redirect(`/dang-nhap?next=${path}`);
  if (!me.roles.some((r) => roles.includes(r))) redirect('/hoc');
  // BR-SEC-09: staff with an admin/finance/editor role must turn on 2FA first (the API enforces it too).
  const viaTeacherOnly = me.roles.includes('teacher') && roles.includes('teacher');
  if (me.mfaRequired && !viaTeacherOnly) redirect('/tai-khoan?bat2fa=1');
  return me;
}
