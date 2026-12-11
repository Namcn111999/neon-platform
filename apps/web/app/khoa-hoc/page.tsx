import type { Metadata } from 'next';
import Link from 'next/link';
import { CourseCard, type CourseSummary } from '@/components/CourseCard';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { apiGet, getMe } from '@/lib/api';
import { t } from '@/lib/i18n';
import { routes } from '@/lib/routes';

export const metadata: Metadata = {
  title: 'Khóa học Hóa học',
  description: 'Khóa học Hóa học theo cấp THCS, THPT và ôn thi, có bài xem thử miễn phí.',
  alternates: { canonical: '/khoa-hoc' },
};

const LEVELS = [
  ['', 'Tất cả'],
  ['thcs', 'THCS'],
  ['thpt', 'THPT'],
  ['on-thi', 'Ôn thi'],
] as const;

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const level = sp.level && /^[a-z0-9-]{1,40}$/.test(sp.level) ? sp.level : '';
  const q = (sp.q ?? '').slice(0, 80);
  const page = Math.max(0, Math.min(50, Number(sp.page ?? 0) || 0));
  const params = new URLSearchParams({ limit: '12', offset: String(page * 12) });
  if (level) params.set('level', level);
  if (q) params.set('q', q);
  const m = t();
  const [me, data] = await Promise.all([
    getMe(),
    apiGet<{ items: CourseSummary[]; hasMore: boolean }>(
      `/courses?${params}`, // Search results are never cached; plain listings are cached for a minute.
      q ? { anonymous: true } : { anonymous: true, revalidate: 60 },
    ),
  ]);
  const items = data?.items ?? [];
  const link = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(level ? { level } : {}), ...(q ? { q } : {}), ...patch });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    const s = p.toString();
    return s ? `${routes.courses}?${s}` : routes.courses;
  };

  return (
    <>
      <SiteHeader m={m.nav} me={me} active={routes.courses} />
      <main className="section" style={{ paddingTop: 32 }}>
        <div className="page col g24">
          <div className="row between wrap g16">
            <div className="col g4">
              <h1 style={{ fontSize: 36 }}>Khóa học</h1>
              <p className="muted">Bài đầu mỗi khóa thường được xem thử miễn phí.</p>
            </div>
            <form className="row g8" action={routes.courses} role="search">
              {level ? <input type="hidden" name="level" value={level} /> : null}
              <input
                className="input"
                name="q"
                defaultValue={q}
                placeholder="Tìm theo tên khóa"
                aria-label="Tìm khóa học"
                style={{ minWidth: 240 }}
              />
              <button className="btn" type="submit">
                Tìm
              </button>
            </form>
          </div>
          <nav className="row wrap g8" aria-label="Lọc theo cấp">
            {LEVELS.map(([slug, name]) => (
              <Link
                key={slug}
                className={`chip${level === slug ? ' on' : ''}`}
                href={link({ level: slug, page: '' })}
              >
                {name}
              </Link>
            ))}
          </nav>
          {items.length > 0 ? (
            <div className="grid g-auto-l">
              {items.map((c) => (
                <CourseCard key={c.id} c={c} />
              ))}
            </div>
          ) : (
            <div className="empty">
              <div className="ico">
                <span className="ic ic-search lg" />
              </div>
              <h3>{q || level ? 'Không có khóa phù hợp' : 'Chưa có khóa học nào được xuất bản'}</h3>
              <p className="muted sm">
                {q || level
                  ? 'Thử bỏ bớt bộ lọc hoặc đổi từ khóa.'
                  : 'Khóa học sẽ hiện ở đây khi giáo viên xuất bản.'}
              </p>
            </div>
          )}
          <div className="row g8">
            {page > 0 ? (
              <Link className="btn ghost sm" href={link({ page: String(page - 1) })}>
                ← Trang trước
              </Link>
            ) : null}
            {data?.hasMore ? (
              <Link className="btn ghost sm" href={link({ page: String(page + 1) })}>
                Trang sau →
              </Link>
            ) : null}
          </div>
        </div>
      </main>
      <SiteFooter m={m.footer} nav={m.nav} />
    </>
  );
}
