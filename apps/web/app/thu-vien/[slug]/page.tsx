import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { apiGet, getMe } from '@/lib/api';
import { ACCESS_LEVEL, fileSize } from '@/lib/docs';
import { vnd } from '@/lib/format';
import { t } from '@/lib/i18n';
import { routes } from '@/lib/routes';
import { BuyBox } from '../../khoa-hoc/[slug]/BuyBox';
import { DocViewer } from './DocViewer';

type Detail = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  accessLevel: string;
  status: string;
  grade: number | null;
  allowDownload: boolean;
  canView: boolean;
  product: {
    id: string;
    name: string;
    price: number;
    listAmount: number | null;
    accessDays: number | null;
  } | null;
  tags: { id: string; kind: string; name: string }[];
  files: { id: string; name: string; size: number }[];
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) return {};
  const d = await apiGet<Detail>(`/documents/by-slug/${slug}`, { anonymous: true, revalidate: 60 });
  if (!d) return { title: 'Không tìm thấy tài liệu' };
  return {
    title: d.title,
    description: d.description ?? undefined,
    alternates: { canonical: `/thu-vien/${d.slug}` },
  };
}

/** DOC-01 detail, LRN-04 in-page viewer, DOC-05 download, paid documents via the normal checkout. */
export default async function DocumentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) notFound();
  const me = await getMe();
  const d = await apiGet<Detail>(`/documents/by-slug/${slug}`);
  if (!d) notFound();
  const children = me?.roles.includes('parent')
    ? ((await apiGet<{ id: string; displayName: string; status: string }[]>('/family/children')) ??
      [])
    : [];
  const m = t();
  return (
    <>
      <SiteHeader m={m.nav} me={me} active={routes.library} />
      <main className="section" style={{ paddingTop: 32 }}>
        <div className="page col g20">
          <Link className="sm" href={routes.library}>
            ← Thư viện
          </Link>
          <div className="col g8">
            <h1 style={{ fontSize: 32 }}>{d.title}</h1>
            <div className="row wrap g8 sm muted">
              {d.grade ? <span className="chip">Lớp {d.grade}</span> : null}
              {d.tags.map((tg) => (
                <span key={tg.id} className="chip">
                  {tg.name}
                </span>
              ))}
              <span>{ACCESS_LEVEL[d.accessLevel] ?? d.accessLevel}</span>
              {d.status !== 'published' ? (
                <span className="badge b-warn">Chưa xuất bản (bạn đang xem bản chờ duyệt)</span>
              ) : null}
            </div>
            {d.description ? <p style={{ maxWidth: 760 }}>{d.description}</p> : null}
          </div>
          {d.canView ? (
            d.files.length > 0 ? (
              <DocViewer
                slug={d.slug}
                title={d.title}
                files={d.files}
                allowDownload={d.allowDownload}
                signedIn={!!me}
              />
            ) : (
              <p className="muted">Tài liệu chưa có tệp xem được.</p>
            )
          ) : (
            <div className="card col g12" style={{ maxWidth: 460 }}>
              <div className="col g4">
                <b>Tài liệu gồm {d.files.length} tệp</b>
                {d.files.map((f) => (
                  <span key={f.id} className="sm muted">
                    {f.name} · {fileSize(f.size)}
                  </span>
                ))}
              </div>
              {d.accessLevel === 'paid' && d.product ? (
                <>
                  <span className="price" style={{ fontSize: 24 }}>
                    {vnd(d.product.price)}
                  </span>
                  {me ? (
                    <BuyBox
                      productId={d.product.id}
                      productName={d.product.name}
                      price={d.product.price}
                      canPurchase={me.canPurchase}
                      emailVerified={me.emailVerified}
                      kids={children
                        .filter((c) => c.status === 'active')
                        .map((c) => ({ id: c.id, name: c.displayName }))}
                    />
                  ) : (
                    <Link
                      className="btn lg block"
                      href={`${routes.login}?next=/thu-vien/${d.slug}`}
                    >
                      Đăng nhập để mua
                    </Link>
                  )}
                </>
              ) : d.accessLevel === 'course' ? (
                <p className="sm muted">
                  Tài liệu dành cho học viên của khóa học có bài gắn tài liệu này.
                </p>
              ) : !me ? (
                <Link className="btn lg block" href={`${routes.login}?next=/thu-vien/${d.slug}`}>
                  Đăng nhập để xem
                </Link>
              ) : (
                <p className="sm muted">Bạn chưa có quyền xem tài liệu này.</p>
              )}
            </div>
          )}
        </div>
      </main>
      <SiteFooter m={m.footer} nav={m.nav} />
    </>
  );
}
