import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { apiGet, getMe } from '@/lib/api';
import { DOC_STATUS, ACCESS_LEVEL } from '@/lib/docs';
import { dateTime } from '@/lib/format';
import { CreateDocument } from './CreateDocument';

export const metadata: Metadata = { title: 'Tài liệu của tôi', robots: { index: false } };

export default async function TeacherDocuments() {
  const me = await getMe();
  if (!me) redirect('/dang-nhap?next=/giao-vien/tai-lieu');
  if (!me.roles.some((r) => ['teacher', 'editor', 'admin'].includes(r))) redirect('/hoc');
  const docs =
    (await apiGet<
      {
        id: string;
        slug: string;
        title: string;
        status: string;
        accessLevel: string;
        updatedAt: string;
        fileCount: number;
      }[]
    >('/teacher/documents')) ?? [];
  return (
    <AppShell me={me} active="/giao-vien/tai-lieu">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Tài liệu</h1>
          <p className="muted">
            Tải lên tệp PDF, hệ thống quét virus rồi biên tập viên duyệt trước khi xuất bản vào thư
            viện (DOC-02, DOC-03).
          </p>
        </div>
      </div>
      <CreateDocument />
      {docs.length > 0 ? (
        <div className="card pad0" style={{ marginTop: 20, overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Tài liệu</th>
                <th>Trạng thái</th>
                <th>Quyền xem</th>
                <th>Tệp</th>
                <th>Cập nhật</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => {
                const [t, cls] = DOC_STATUS[d.status] ?? [d.status, 'b-mute'];
                return (
                  <tr key={d.id}>
                    <td>
                      <Link href={`/giao-vien/tai-lieu/${d.slug}`}>{d.title}</Link>
                    </td>
                    <td>
                      <span className={`badge ${cls}`}>{t}</span>
                    </td>
                    <td className="sm">{ACCESS_LEVEL[d.accessLevel] ?? d.accessLevel}</td>
                    <td className="num">{d.fileCount}</td>
                    <td className="sm muted">{dateTime(d.updatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </AppShell>
  );
}
