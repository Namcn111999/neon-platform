import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { apiGet, getMe } from '@/lib/api';
import { CourseEditor, type Authoring, type MediaItem, type TaxNode } from './CourseEditor';

export const metadata: Metadata = { title: 'Sửa khóa học', robots: { index: false } };

export default async function EditCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const me = await getMe();
  if (!me) redirect(`/dang-nhap?next=/giao-vien/khoa/${id}`);
  const [data, taxonomy, media] = await Promise.all([
    apiGet<Authoring>(`/teacher/courses/${id}`),
    apiGet<TaxNode[]>('/taxonomy'),
    apiGet<MediaItem[]>('/teacher/media'),
  ]);
  if (!data) notFound();
  return (
    <AppShell me={me} active="/giao-vien">
      <CourseEditor
        initial={data}
        taxonomy={taxonomy ?? []}
        media={media ?? []}
        canReview={me.roles.includes('editor') || me.roles.includes('admin')}
      />
    </AppShell>
  );
}
