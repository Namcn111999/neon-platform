import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { apiGet, getMe } from '@/lib/api';
import type { TaxNode } from '../../khoa/[id]/CourseEditor';
import { DocumentEditor, type DocDetail } from './DocumentEditor';

export const metadata: Metadata = { title: 'Sửa tài liệu', robots: { index: false } };

export default async function EditDocumentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) notFound();
  const me = await getMe();
  if (!me) redirect(`/dang-nhap?next=/giao-vien/tai-lieu/${slug}`);
  const [doc, taxonomy] = await Promise.all([
    apiGet<DocDetail>(`/documents/by-slug/${slug}`),
    apiGet<TaxNode[]>('/taxonomy'),
  ]);
  if (!doc || doc.licenseStatus === undefined) notFound();
  return (
    <AppShell me={me} active="/giao-vien/tai-lieu">
      <div className="col g4" style={{ marginBottom: 16 }}>
        <Link className="sm" href="/giao-vien/tai-lieu">
          ← Tài liệu của tôi
        </Link>
      </div>
      <DocumentEditor doc={doc} topics={(taxonomy ?? []).filter((t) => t.kind === 'topic')} />
    </AppShell>
  );
}
