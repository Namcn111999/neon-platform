import Link from 'next/link';
import { CourseCard, type CourseSummary } from '@/components/CourseCard';
import { PhIndicator } from '@/components/PhIndicator';
import { apiGet, getMe } from '@/lib/api';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { t } from '@/lib/i18n';
import { routes } from '@/lib/routes';

// Featured courses come from the catalog API; with no published course the page shows an honest
// empty state: no invented teachers, prices or numbers (CLAUDE.md). Exams arrive with R2.
export default async function HomePage() {
  const m = t();
  const [me, courses] = await Promise.all([
    getMe(),
    apiGet<{ items: CourseSummary[] }>('/courses?limit=6', {
      anonymous: true,
      revalidate: 60,
    }).catch(() => null),
  ]);
  const featured = courses?.items ?? [];
  const levels = [
    {
      formula: ['H', '2', 'O'],
      color: 'var(--t-general)',
      text: m.levels.thcs,
      href: routes.courses,
    },
    {
      formula: ['C', '6', 'H', '12', 'O', '6'],
      color: 'var(--t-org)',
      text: m.levels.thpt,
      href: routes.courses,
    },
    { formula: ['KMnO', '4'], color: 'var(--t-hsg)', text: m.levels.hsg, href: routes.exams },
  ];

  return (
    <>
      <SiteHeader m={m.nav} me={me} />
      <main>
        <section className="section" style={{ paddingTop: 64 }}>
          <div className="page two" style={{ gap: 48, alignItems: 'center' }}>
            <div className="l col g24" style={{ flex: '1 1 520px' }}>
              <h1 className="hero-title">{m.hero.title}</h1>
              <p className="muted" style={{ fontSize: 18, maxWidth: '52ch' }}>
                {m.hero.lead}
              </p>
              <div className="row wrap">
                <Link className="btn lg" href={routes.courses}>
                  {m.hero.ctaCourses}
                  <span className="ic ic-arrow" />
                </Link>
                <Link className="btn lg ghost" href={routes.exams}>
                  {m.hero.ctaExam}
                </Link>
              </div>
              <div className="row wrap g24 sm muted">
                <span className="row g8">
                  <span className="ic ic-play sm" />
                  {m.hero.freePreview}
                </span>
                <span className="row g8">
                  <span className="ic ic-shield sm" />
                  {m.hero.payments}
                </span>
              </div>
            </div>
            <PhIndicator m={m.hero} />
          </div>
        </section>

        <section
          className="section"
          style={{ background: '#fff', borderBlock: '1px solid var(--line)' }}
        >
          <div className="page col g24">
            <div className="row between wrap">
              <div className="col g4">
                <h2>{m.levels.title}</h2>
                <p className="muted">{m.levels.lead}</p>
              </div>
              <Link className="btn ghost" href={routes.courses}>
                {m.levels.all}
              </Link>
            </div>
            <div className="grid g-auto-l">
              {levels.map(({ formula, color, text, href }) => (
                <Link
                  key={text[0]}
                  className="card"
                  href={href}
                  style={{ textDecoration: 'none', color: 'inherit' }}
                >
                  <div className="mono" style={{ fontSize: 30, color }}>
                    {formula.map((part, i) =>
                      i % 2 === 1 ? <sub key={i}>{part}</sub> : <span key={i}>{part}</span>,
                    )}
                  </div>
                  <h3 style={{ marginTop: 12 }}>{text[0]}</h3>
                  <p className="muted" style={{ marginTop: 6 }}>
                    {text[1]}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="section">
          <div className="page col g24">
            <div className="col g4">
              <h2>{m.featured.title}</h2>
              <p className="muted">{m.featured.lead}</p>
            </div>
            {featured.length > 0 ? (
              <div className="grid g-auto-l">
                {featured.map((c) => (
                  <CourseCard key={c.id} c={c} />
                ))}
              </div>
            ) : (
              <div className="empty">
                <div className="ico">
                  <span className="ic ic-book lg" />
                </div>
                <h3>{m.featured.emptyTitle}</h3>
                <p className="muted sm">{m.featured.emptyBody}</p>
              </div>
            )}
          </div>
        </section>

        <section
          className="section"
          style={{ background: '#fff', borderBlock: '1px solid var(--line)' }}
        >
          <div className="page two" style={{ gap: 48 }}>
            <div className="l col g16" style={{ flex: '1 1 420px' }}>
              <h2>{m.exams.title}</h2>
              <p className="muted" style={{ maxWidth: '48ch' }}>
                {m.exams.lead}
              </p>
              <Link className="btn" href={routes.exams} style={{ alignSelf: 'flex-start' }}>
                {m.exams.cta}
              </Link>
            </div>
            <div className="r empty" style={{ flex: '1 1 480px', maxWidth: 640 }}>
              <div className="ico">
                <span className="ic ic-file lg" />
              </div>
              <h3>{m.exams.emptyTitle}</h3>
              <p className="muted sm">{m.exams.emptyBody}</p>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="page col g24">
            <h2>{m.features.title}</h2>
            <div className="grid g-auto">
              {m.features.items.map(([icon, title, body]) => (
                <div key={title} className="card flat col g8">
                  <span className={`ic ic-${icon} lg`} style={{ color: 'var(--brand)' }} />
                  <h3>{title}</h3>
                  <p className="muted sm">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section" style={{ paddingTop: 0 }}>
          <div className="page">
            <div
              className="card row between wrap g24"
              style={{
                background: 'var(--brand)',
                borderColor: 'var(--brand)',
                color: '#fff',
                padding: '32px 36px',
              }}
            >
              <div className="col g4">
                <h2 style={{ color: '#fff' }}>{m.cta.title}</h2>
                <p style={{ color: '#D6ECE7' }}>{m.cta.lead}</p>
              </div>
              <Link
                className="btn lg"
                href={routes.signup}
                style={{ background: '#fff', color: 'var(--brand-dark)', borderColor: '#fff' }}
              >
                {m.cta.button}
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter m={m.footer} nav={m.nav} />
    </>
  );
}
