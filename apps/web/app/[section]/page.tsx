import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { t } from '@/lib/i18n';
import { routes, upcomingSections } from '@/lib/routes';

export const dynamicParams = false;

export function generateStaticParams() {
  return upcomingSections.map((section) => ({ section }));
}

export const metadata = { robots: { index: false } };

export default async function UpcomingSection({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!upcomingSections.includes(section)) notFound();
  const m = t();
  return (
    <>
      <SiteHeader m={m.nav} />
      <main className="section">
        <div className="page">
          <div className="empty" style={{ maxWidth: 560, margin: '40px auto' }}>
            <div className="ico">
              <span className="ic ic-flask lg" />
            </div>
            <h2>{m.soon.title}</h2>
            <p className="muted">{m.soon.body}</p>
            <Link className="btn" href={routes.home}>
              {m.soon.back}
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter m={m.footer} nav={m.nav} />
    </>
  );
}
