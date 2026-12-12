import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { apiGet, getMe } from '@/lib/api';
import { ACCESS_LEVEL } from '@/lib/docs';
import { vnd } from '@/lib/format';
import { t } from '@/lib/i18n';
import { routes } from '@/lib/routes';

export const metadata: Metadata = {
  title: 'Thư viện tài liệu Hóa học',
  description:
    'Tài liệu Hóa học đã được biên tập viên duyệt: đề cương, bài tập, chuyên đề theo lớp.',
  alternates: { canonical: '/thu-vien' },
};

type DocItem = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  accessLevel: string;
  grade: number | null;
  price: number | null;
  tags: string[];
};

/** DOC-01: public library listing (only reviewed, published documents). */
export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? '').slice(0, 80);
  const grade = [8, 9, 10, 11, 12].includes(Number(sp.grade)) ? Number(sp.grade) : 0;
  const page = Math.max(0, Math.min(50, Number(sp.page ?? 0) || 0));
  const params = new URLSearchParams({ limit: '24', offset: String(page * 24) });
  if (q) params.set('q', q);
  if (grade) params.set('grade', String(grade));
  const m = t();
  const [me, data] = await Promise.all([
    getMe(),
    apiGet<{ items: DocItem[]; hasMore: boolean }>(
      `/documents?${params}`,
      q ? { anonymous: true } : { anonymous: true, revalidate: 60 },
    ),
  ]);
  const items = data?.items ?? [];
  const link = (patch: Record<string, string>) => {
    const p = new URLSearchParams({
      ...(q ? { q } : {}),
      ...(grade ? { grade: String(grade) } : {}),
      ...patch,
    });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    const s = p.toString();
    return s ? `${routes.library}?${s}` : routes.library;
  };
  return (
    <>
      <SiteHeader m={m.nav} me={me} active={routes.library} />
      <main className="section" style={{ paddingTop: 32 }}>
        <div className="page col g24">
          <div className="row between wrap g16">
            <div className="col g4">
              <h1 style={{ fontSize: 36 }}>Thư viện tài liệu</h1>
              <p className="muted">
                Mọi tài liệu được quét virus và biên tập viên duyệt trước khi xuất bản.
              </p>
            </div>
            <form className="row g8" action={routes.library} role="search">
              {grade ? <input type="hidden" name="grade" value={grade} /> : null}
              <input
                className="input"
                name="q"
                defaultValue={q}
                placeholder="Tìm tài liệu"
                aria-label="Tìm tài liệu"
                style={{ minWidth: 240 }}
              />
              <button className="btn" type="submit">
                Tìm
              </button>
            </form>
          </div>
          <nav className="row wrap g8" aria-label="Lọc theo lớp">
            {[0, 8, 9, 10, 11, 12].map((g) => (
              <Link
                key={g}
                className={`chip${grade === g ? ' on' : ''}`}
                href={link({ grade: g ? String(g) : '', page: '' })}
              >
                {g ? `Lớp ${g}` : 'Tất cả'}
              </Link>
            ))}
          </nav>
          {items.length > 0 ? (
            <div className="grid g-auto-l">
              {items.map((d) => (
                <Link key={d.id} href={`/thu-vien/${d.slug}`} className="card col g8 doc-card">
                  <span className="row g8 xs muted">
                    <span className="ic ic-file sm" />
                    {d.grade ? `Lớp ${d.grade}` : 'Tài liệu'}
                    {d.tags.length > 0 ? ` · ${d.tags.join(', ')}` : ''}
                  </span>
                  <b>{d.title}</b>
                  {d.description ? <p className="sm muted clamp3">{d.description}</p> : null}
                  <span className="sm" style={{ marginTop: 'auto' }}>
                    {d.accessLevel === 'paid' && d.price !== null ? (
                      <b>{vnd(d.price)}</b>
                    ) : (
                      (ACCESS_LEVEL[d.accessLevel] ?? d.accessLevel)
                    )}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="empty">
              <div className="ico">
                <span className="ic ic-file lg" />
              </div>
              <h3>{q || grade ? 'Không có tài liệu phù hợp' : 'Thư viện chưa có tài liệu nào'}</h3>
              <p className="muted sm">
                {q || grade
                  ? 'Thử đổi từ khóa hoặc bỏ lọc.'
                  : 'Tài liệu sẽ hiện ở đây khi được duyệt và xuất bản.'}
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
