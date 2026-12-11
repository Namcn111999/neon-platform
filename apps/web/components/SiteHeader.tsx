import Link from 'next/link';
import { Logo } from './Logo';
import { routes } from '@/lib/routes';
import type { Messages } from '@/lib/i18n';

export function SiteHeader({ m }: { m: Messages['nav'] }) {
  const links = [
    [routes.courses, m.courses],
    [routes.library, m.library],
    [routes.exams, m.exams],
    [routes.community, m.community],
    [routes.knowledge, m.knowledge],
  ] as const;
  return (
    <header className="nav">
      <div className="page">
        <Link className="logo" href={routes.home}>
          <Logo />
        </Link>
        <nav aria-label="Chính">
          {links.map(([href, label]) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="right">
          <div className="searchbox hide-sm" aria-hidden="true">
            <span className="ic ic-search sm" />
            {m.search}
          </div>
          <Link className="btn ghost sm" href={routes.login}>
            {m.login}
          </Link>
          <Link className="btn sm" href={routes.signup}>
            {m.signup}
          </Link>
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
