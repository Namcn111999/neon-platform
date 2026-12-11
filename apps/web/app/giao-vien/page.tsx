import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { apiGet, getMe } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { CreateCourse } from './CreateCourse';

export const metadata: Metadata = { title: 'Soạn khóa học', robots: { index: false } };

const STATUS: Record<string, [string, string]> = {
  draft: ['Nháp', 'b-mute'],
  in_review: ['Chờ duyệt', 'b-warn'],
  published: ['Đã xuất bản', 'b-ok'],
  archived: ['Đã gỡ', 'b-mute'],
};

export default async function TeacherHome() {
  const me = await getMe();
  if (!me) redirect('/dang-nhap?next=/giao-vien');
  if (!me.roles.some((r) => ['teacher', 'editor', 'admin'].includes(r))) redirect('/hoc');
  const courses =
    (await apiGet<
      {
        id: string;
        slug: string;
        status: string;
        title: string;
        draftState: string | null;
        updatedAt: string;
      }[]
    >('/teacher/courses')) ?? [];
  return (
    <AppShell me={me} active="/giao-vien">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Soạn khóa học</h1>
          <p className="muted">
            Sửa ở bản nháp; học viên chỉ thấy bản đã được biên tập duyệt và xuất bản.
          </p>
        </div>
      </div>
      <CreateCourse />
      {courses.length > 0 ? (
        <div className="card pad0" style={{ marginTop: 20, overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Khóa học</th>
                <th>Trạng thái</th>
                <th>Bản nháp</th>
                <th>Cập nhật</th>
              </tr>
            </thead>
            <tbody>
              {courses.map((c) => {
                const [t, cls] = STATUS[c.status] ?? [c.status, 'b-mute'];
                return (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/giao-vien/khoa/${c.id}`}>
                        <b>{c.title}</b>
                      </Link>
                    </td>
                    <td>
                      <span className={`badge ${cls}`}>{t}</span>
                    </td>
                    <td className="sm">
                      {c.draftState === 'draft'
                        ? 'Đang sửa'
                        : c.draftState === 'in_review'
                          ? 'Đã gửi duyệt'
                          : '—'}
                    </td>
                    <td className="sm muted">{dateTime(c.updatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty" style={{ marginTop: 20 }}>
          <div className="ico">
            <span className="ic ic-edit lg" />
          </div>
          <h3>Chưa có khóa học</h3>
          <p className="muted sm">Đặt tên khóa ở trên để bắt đầu soạn.</p>
        </div>
      )}
    </AppShell>
  );
}
