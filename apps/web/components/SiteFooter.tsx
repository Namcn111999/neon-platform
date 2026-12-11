import Link from 'next/link';
import { Logo } from './Logo';
import { routes } from '@/lib/routes';
import type { Messages } from '@/lib/i18n';

export function SiteFooter({ m, nav }: { m: Messages['footer']; nav: Messages['nav'] }) {
  return (
    <footer className="footer">
      <div className="page row between wrap top g32">
        <div className="col g8" style={{ maxWidth: 340 }}>
          <div className="logo" style={{ color: '#fff' }}>
            <Logo />
          </div>
          <p className="sm">{m.tagline}</p>
        </div>
        <div className="row g32 wrap top sm">
          <div className="col g8">
            <b style={{ color: '#fff' }}>{m.learn}</b>
            <Link href={routes.courses}>{nav.courses}</Link>
            <Link href={routes.library}>{nav.library}</Link>
            <Link href={routes.exams}>{nav.exams}</Link>
          </div>
          <div className="col g8">
            <b style={{ color: '#fff' }}>{m.support}</b>
            <Link href={routes.refund}>{m.refund}</Link>
            <Link href={routes.terms}>{m.terms}</Link>
            <Link href={routes.privacy}>{m.privacy}</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
