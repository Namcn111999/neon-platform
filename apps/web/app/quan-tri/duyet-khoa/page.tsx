import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { ActionButton } from '@/components/admin/Actions';
import { apiGet } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { requireRoles } from '../guard';

export const metadata = { title: 'Duyệt khóa học', robots: { index: false } };

export default async function ReviewQueue() {
  const me = await requireRoles('/quan-tri/duyet-khoa', ['admin', 'editor']);
  const queue =
    (await apiGet<
      {
        id: string;
        slug: string;
        title: string;
        versionNo: number;
        createdAt: string;
        isUpdate: boolean;
      }[]
    >('/editor/review-queue')) ?? [];
  return (
    <AppShell me={me} active="/quan-tri/duyet-khoa">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Duyệt khóa học</h1>
          <p className="muted">
            Xuất bản tạo phiên bản cố định cho học viên (CAT-03, CAT-04). Mọi thao tác được ghi nhật
            ký.
          </p>
        </div>
      </div>
      {queue.length === 0 ? (
        <div className="empty">
          <div className="ico">
            <span className="ic ic-check lg" />
          </div>
          <h3>Không có khóa nào chờ duyệt</h3>
        </div>
      ) : (
        <div className="col g12">
          {queue.map((c) => (
            <div key={c.id} className="card row between wrap g16">
              <div className="col g4">
                <b>{c.title}</b>
                <span className="sm muted">
                  Phiên bản {c.versionNo} · {c.isUpdate ? 'Cập nhật khóa đang bán' : 'Khóa mới'} ·
                  gửi lúc {dateTime(c.createdAt)}
                </span>
                <Link className="sm" href={`/giao-vien/khoa/${c.id}`}>
                  Xem nội dung bản chờ duyệt
                </Link>
              </div>
              <div className="row g8 top wrap">
                <ActionButton
                  label="Xuất bản"
                  path={`/editor/courses/${c.id}/publish`}
                  confirm={`Xuất bản "${c.title}"?`}
                  successText="Đã xuất bản."
                />
                <ActionButton
                  label="Trả lại"
                  variant="btn dangerg sm"
                  path={`/editor/courses/${c.id}/reject`}
                  fields={[
                    {
                      name: 'reason',
                      label: 'Lý do trả lại (giáo viên sẽ thấy)',
                      type: 'textarea',
                      required: true,
                    },
                  ]}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
