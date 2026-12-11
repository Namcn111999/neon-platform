import Link from 'next/link';
import { Logo } from './Logo';
import { routes } from '@/lib/routes';
import type { Messages } from '@/lib/i18n';
import type { Me } from '@/lib/api';
import { initials } from '@/lib/format';
import { LogoutButton } from './LogoutButton';

export function SiteHeader({
  m,
  me,
  active,
}: {
  m: Messages['nav'];
  me?: Me | null;
  active?: string;
}) {
  const links = [
    [routes.courses, m.courses],
    [routes.library, m.library],
    [routes.exams, m.exams],
    [routes.community, m.community],
    [routes.knowledge, m.knowledge],
  ] as const;
  const staff = me?.roles.some((r) => ['teacher', 'editor', 'finance', 'admin'].includes(r));
  return (
    <header className="nav">
      <div className="page">
        <Link className="logo" href={routes.home}>
          <Logo />
        </Link>
        <nav aria-label="Chính">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className={active === href ? 'on' : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="right">
          <form className="searchbox hide-sm" action={routes.courses} role="search">
            <span className="ic ic-search sm" />
            <input name="q" placeholder={m.search} aria-label={m.search} className="search-input" />
          </form>
          {me ? (
            <>
              <Link
                className="btn sm"
                href={
                  staff && !me.roles.includes('student')
                    ? me.roles.includes('teacher')
                      ? routes.teacher
                      : routes.admin
                    : routes.learn
                }
              >
                {staff && !me.roles.includes('student') ? 'Khu làm việc' : 'Khóa của tôi'}
              </Link>
              <details className="mobile-menu always">
                <summary className="avatar" aria-label="Tài khoản" title={me.displayName}>
                  {initials(me.displayName)}
                </summary>
                <div className="mobile-menu-panel card">
                  <b className="sm" style={{ padding: '6px 12px' }}>
                    {me.displayName}
                  </b>
                  <Link href={routes.learn}>Khóa của tôi</Link>
                  <Link href={routes.account}>Tài khoản</Link>
                  {me.roles.includes('teacher') ||
                  me.roles.includes('editor') ||
                  me.roles.includes('admin') ? (
                    <Link href={routes.teacher}>Soạn khóa học</Link>
                  ) : null}
                  {staff ? <Link href={routes.admin}>Quản trị</Link> : null}
                  <LogoutButton />
                </div>
              </details>
            </>
          ) : (
            <>
              <Link className="btn ghost sm" href={routes.login}>
                {m.login}
              </Link>
              <Link className="btn sm" href={routes.signup}>
                {m.signup}
              </Link>
            </>
          )}
          <details className="mobile-menu">
            <summary className="btn ghost sm" aria-label={m.menu}>
              <span className="ic ic-menu sm" />
            </summary>
            <div className="mobile-menu-panel card">
              {links.map(([href, label]) => (
                <Link key={href} href={href}>
                  {label}
                </Link>
              ))}
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
