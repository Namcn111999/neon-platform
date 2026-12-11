import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CourseTile } from '@/components/CourseCard';
import { Markdown } from '@/components/Markdown';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { apiGet, getMe } from '@/lib/api';
import { duration, vnd } from '@/lib/format';
import { t } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { BuyBox } from './BuyBox';

interface CourseDetail {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  descriptionMd: string | null;
  card: { tone?: string; z?: string; symbol?: string; formula?: string };
  outcomes: string[];
  publishedAt: string;
  tags: { kind: string; slug: string; name: string }[];
  authors: string[];
  product: {
    id: string;
    name: string;
    price: number;
    listAmount: number | null;
    accessDays: number | null;
  } | null;
  sections: {
    id: string;
    title: string;
    lessons: {
      id: string;
      title: string;
      type: string;
      isFreePreview: boolean;
      durationSeconds: number | null;
    }[];
  }[];
}

const getCourse = (slug: string) =>
  /^[a-z0-9-]{1,100}$/.test(slug)
    ? apiGet<CourseDetail>(`/courses/${slug}`, { anonymous: true, revalidate: 60 })
    : Promise.resolve(null);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const c = await getCourse((await params).slug);
  if (!c) return { title: 'Không tìm thấy khóa học' };
  return {
    title: c.title,
    description: c.summary ?? undefined,
    alternates: { canonical: `/khoa-hoc/${c.slug}` },
    openGraph: { title: c.title, description: c.summary ?? undefined, type: 'website' },
  };
}

export default async function CourseDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [course, me] = await Promise.all([getCourse(slug), getMe()]);
  if (!course) notFound();
  const learner = me ? await apiGet<{ access: boolean }>(`/learn/courses/${slug}`) : null;
  const children = me?.roles.includes('parent')
    ? ((await apiGet<{ id: string; displayName: string; status: string }[]>('/family/children')) ??
      [])
    : [];
  const m = t();
  const lessons = course.sections.flatMap((s) => s.lessons);
  const totalSeconds = lessons.reduce((s, l) => s + (l.durationSeconds ?? 0), 0);
  const firstPreview = lessons.find((l) => l.isFreePreview);
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  // SEO-03: Course + BreadcrumbList structured data; paid lesson content is never included (SEO-06).
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Course',
      name: course.title,
      description: course.summary ?? undefined,
      url: `${site}/khoa-hoc/${course.slug}`,
      inLanguage: 'vi',
      provider: { '@type': 'Organization', name: 'Neon', sameAs: site },
      ...(course.product
        ? {
            offers: {
              '@type': 'Offer',
              price: course.product.price,
              priceCurrency: 'VND',
              availability: 'https://schema.org/InStock',
              category: course.product.price === 0 ? 'Free' : 'Paid',
            },
          }
        : {}),
      hasCourseInstance: {
        '@type': 'CourseInstance',
        courseMode: 'online',
        courseWorkload: totalSeconds ? `PT${Math.ceil(totalSeconds / 60)}M` : undefined,
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Khóa học', item: `${site}/khoa-hoc` },
        {
          '@type': 'ListItem',
          position: 2,
          name: course.title,
          item: `${site}/khoa-hoc/${course.slug}`,
        },
      ],
    },
  ];

  return (
    <>
      <SiteHeader m={m.nav} me={me} active={routes.courses} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <main className="page" style={{ paddingTop: 24, paddingBottom: 56 }}>
        <nav className="sm muted" aria-label="Breadcrumb">
          <Link href={routes.courses}>Khóa học</Link> /{' '}
          {course.tags
            .filter((t) => t.kind === 'level')
            .map((t) => t.name)
            .join(', ')}
        </nav>
        <div className="two" style={{ marginTop: 16, gap: 40 }}>
          <div className="l col g24" style={{ flex: '1 1 640px' }}>
            <div className="col g12">
              <div className="row g8 wrap">
                {course.tags.map((t) => (
                  <span
                    key={t.slug + t.kind}
                    className={`badge ${t.kind === 'level' || t.kind === 'grade' ? 'b-brand' : 'b-mute'}`}
                  >
                    {t.name}
                  </span>
                ))}
                {firstPreview ? <span className="badge b-ok">Có bài xem thử</span> : null}
              </div>
              <h1 className="course-title">{course.title}</h1>
              {course.summary ? (
                <p className="muted" style={{ fontSize: 17, maxWidth: '62ch' }}>
                  {course.summary}
                </p>
              ) : null}
              <div className="row g16 wrap sm">
                {course.authors.length ? (
                  <span className="row g8">
                    <span className="ic ic-user sm" />
                    {course.authors.join(', ')}
                  </span>
                ) : null}
                <span className="row g8 muted">
                  <span className="ic ic-video sm" />
                  {lessons.length} bài học
                </span>
                {totalSeconds ? (
                  <span className="row g8 muted">
                    <span className="ic ic-clock sm" />
                    Khoảng {Math.max(1, Math.round(totalSeconds / 60))} phút video
                  </span>
                ) : null}
              </div>
            </div>

            <div className="banner">
              <CourseTile card={course.card} />
            </div>

            {course.outcomes.length > 0 ? (
              <section className="col g16">
                <h2 style={{ fontSize: 24 }}>Bạn sẽ học được</h2>
                <div
                  className="grid"
                  style={{
                    gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))',
                    gap: '12px 24px',
                  }}
                >
                  {course.outcomes.map((o) => (
                    <div key={o} className="row g8 top">
                      <span
                        className="ic ic-check sm"
                        style={{ color: 'var(--brand)', marginTop: 4 }}
                      />
                      {o}
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {course.descriptionMd ? (
              <section className="col g8">
                <h2 style={{ fontSize: 24 }}>Giới thiệu</h2>
                <Markdown>{course.descriptionMd}</Markdown>
              </section>
            ) : null}

            <section className="col g12">
              <h2 style={{ fontSize: 24 }}>Nội dung khóa học</h2>
              {course.sections.map((s, i) => (
                <div key={s.id} className="card flat pad0">
                  <div
                    className="row between"
                    style={{ padding: '14px 18px', background: 'var(--bg)' }}
                  >
                    <b>
                      Chương {i + 1}. {s.title}
                    </b>
                    <span className="sm muted">{s.lessons.length} bài</span>
                  </div>
                  <table className="tbl">
                    <tbody>
                      {s.lessons.map((l) => (
                        <tr key={l.id}>
                          <td>
                            <span className="row g8">
                              <span
                                className={`ic ic-${l.type === 'video' ? 'play' : 'file'} sm`}
                                style={{ color: 'var(--soft)' }}
                              />
                              {l.isFreePreview ? (
                                <Link href={`/hoc/${course.slug}/bai/${l.id}`}>{l.title}</Link>
                              ) : (
                                <span>{l.title}</span>
                              )}
                            </span>
                          </td>
                          <td className="r" style={{ width: 160 }}>
                            {l.isFreePreview ? (
                              <span className="badge b-ok">Xem thử</span>
                            ) : (
                              <span
                                className="ic ic-lock sm"
                                style={{ color: 'var(--soft)' }}
                                aria-label="Cần mua"
                              />
                            )}
                            <span className="sm muted" style={{ marginLeft: 8 }}>
                              {duration(l.durationSeconds)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </section>
          </div>

          <aside className="r" style={{ flex: '0 1 380px', position: 'sticky', top: 20 }}>
            <div className="card col g16">
              {course.product ? (
                <div className="col g4">
                  <span className="price" style={{ fontSize: 30 }}>
                    {course.product.price === 0 ? 'Miễn phí' : vnd(course.product.price)}
                    {course.product.listAmount &&
                    course.product.listAmount > course.product.price ? (
                      <s>{vnd(course.product.listAmount)}</s>
                    ) : null}
                  </span>
                  <span className="sm muted">
                    {course.product.accessDays
                      ? `Truy cập ${course.product.accessDays} ngày kể từ khi thanh toán`
                      : 'Truy cập trọn đời'}
                  </span>
                </div>
              ) : (
                <p className="muted">Khóa học chưa mở bán.</p>
              )}
              {learner?.access ? (
                <Link className="btn lg block" href={`/hoc/${course.slug}`}>
                  <span className="ic ic-play sm" />
                  Vào học
                </Link>
              ) : course.product ? (
                me ? (
                  <BuyBox
                    productId={course.product.id}
                    productName={course.product.name}
                    price={course.product.price}
                    canPurchase={me.canPurchase}
                    emailVerified={me.emailVerified}
                    kids={children
                      .filter((c) => c.status === 'active')
                      .map((c) => ({ id: c.id, name: c.displayName }))}
                  />
                ) : (
                  <Link
                    className="btn lg block"
                    href={`${routes.login}?next=/khoa-hoc/${course.slug}`}
                  >
                    Đăng nhập để mua
                  </Link>
                )
              ) : null}
              {firstPreview ? (
                <Link
                  className="btn ghost block"
                  href={`/hoc/${course.slug}/bai/${firstPreview.id}`}
                >
                  Xem thử bài đầu
                </Link>
              ) : null}
              <div className="col g8 sm muted">
                <span className="row g8">
                  <span className="ic ic-shield sm" />
                  Chuyển khoản qua mã VietQR, xác nhận tự động
                </span>
                <span className="row g8">
                  <span className="ic ic-phone sm" />
                  Học trên điện thoại, tiếp tục ở thiết bị khác
                </span>
              </div>
            </div>
          </aside>
        </div>
      </main>
      <SiteFooter m={m.footer} nav={m.nav} />
    </>
  );
}
