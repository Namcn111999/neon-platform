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
  const slugOk = (v?: string) => (v && /^[a-z0-9-]{1,60}$/.test(v) ? v : '');
  const level = slugOk(sp.level);
  // SRC-02: extra filters (grade, topic, exam type, price band, teacher).
  const filters = {
    grade: slugOk(sp.grade),
    topic: slugOk(sp.topic),
    examType: slugOk(sp.examType),
    price: ['free', 'under500', '500to1000', 'over1000'].includes(sp.price ?? '') ? sp.price! : '',
    teacher: /^[0-9a-f-]{36}$/.test(sp.teacher ?? '') ? sp.teacher! : '',
  };
  const q = (sp.q ?? '').slice(0, 80);
  const page = Math.max(0, Math.min(50, Number(sp.page ?? 0) || 0));
  const params = new URLSearchParams({ limit: '12', offset: String(page * 12) });
  if (level) params.set('level', level);
  if (q) params.set('q', q);
  for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
  const filtered = Object.values(filters).some(Boolean);
  const m = t();
  const [me, data, taxonomy, teachers] = await Promise.all([
    getMe(),
    apiGet<{ items: CourseSummary[]; hasMore: boolean }>(
      `/courses?${params}`, // Search results are never cached; plain listings are cached for a minute.
      q || filtered ? { anonymous: true } : { anonymous: true, revalidate: 60 },
    ),
    apiGet<{ kind: string; slug: string; name: string }[]>('/taxonomy', {
      anonymous: true,
      revalidate: 300,
    }),
    apiGet<{ id: string; displayName: string }[]>('/teachers', {
      anonymous: true,
      revalidate: 300,
    }),
  ]);
  const nodes = (kind: string) => (taxonomy ?? []).filter((n) => n.kind === kind);
  const items = data?.items ?? [];
  const link = (patch: Record<string, string>) => {
    const p = new URLSearchParams({
      ...filters,
      ...(level ? { level } : {}),
      ...(q ? { q } : {}),
      ...patch,
    });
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
          <form className="row wrap g8" action={routes.courses} aria-label="Bộ lọc khóa học">
            {level ? <input type="hidden" name="level" value={level} /> : null}
            {q ? <input type="hidden" name="q" value={q} /> : null}
            <FilterSelect
              name="grade"
              label="Lớp"
              value={filters.grade}
              options={nodes('grade').map((n) => [n.slug, n.name])}
            />
            <FilterSelect
              name="topic"
              label="Chủ đề"
              value={filters.topic}
              options={nodes('topic').map((n) => [n.slug, n.name])}
            />
            <FilterSelect
              name="examType"
              label="Kỳ thi"
              value={filters.examType}
              options={nodes('exam_type').map((n) => [n.slug, n.name])}
            />
            <FilterSelect
              name="price"
              label="Giá"
              value={filters.price}
              options={[
                ['free', 'Miễn phí'],
                ['under500', 'Dưới 500.000 đ'],
                ['500to1000', '500.000 đ - 1.000.000 đ'],
                ['over1000', 'Trên 1.000.000 đ'],
              ]}
            />
            <FilterSelect
              name="teacher"
              label="Giáo viên"
              value={filters.teacher}
              options={(teachers ?? []).map((t) => [t.id, t.displayName])}
            />
            <button className="btn ghost sm" type="submit">
              Lọc
            </button>
            {filtered ? (
              <Link
                className="btn plain sm"
                href={link({
                  grade: '',
                  topic: '',
                  examType: '',
                  price: '',
                  teacher: '',
                  page: '',
                })}
              >
                Bỏ lọc
              </Link>
            ) : null}
          </form>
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
              <h3>
                {q || level || filtered
                  ? 'Không có khóa phù hợp'
                  : 'Chưa có khóa học nào được xuất bản'}
              </h3>
              <p className="muted sm">
                {q || level || filtered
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

function FilterSelect({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: (readonly [string, string])[];
}) {
  if (options.length === 0) return null;
  return (
    <select
      className="input"
      name={name}
      defaultValue={value}
      aria-label={label}
      style={{ width: 'auto', height: 36 }}
    >
      <option value="">{label}: tất cả</option>
      {options.map(([v, n]) => (
        <option key={v} value={v}>
          {n}
        </option>
      ))}
    </select>
  );
}
