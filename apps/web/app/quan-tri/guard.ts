import 'server-only';
import { redirect } from 'next/navigation';
import { getMe, type Me } from '@/lib/api';

/** UI-level gate only; every API behind these pages checks roles again (03-roles-permissions.md). */
export async function requireRoles(path: string, roles: string[]): Promise<Me> {
  const me = await getMe();
  if (!me) redirect(`/dang-nhap?next=${path}`);
  if (!me.roles.some((r) => roles.includes(r))) redirect('/hoc');
  return me;
}
