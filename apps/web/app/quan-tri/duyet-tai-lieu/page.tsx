import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { ActionButton } from '@/components/admin/Actions';
import { apiGet } from '@/lib/api';
import { ACCESS_LEVEL, fileSize, LICENSE, SCAN_STATUS } from '@/lib/docs';
import { dateTime } from '@/lib/format';
import { requireRoles } from '../guard';

export const metadata = { title: 'Duyệt tài liệu', robots: { index: false } };

type QueueItem = {
  id: string;
  slug: string;
  title: string;
  licenseStatus: string;
  accessLevel: string;
  updatedAt: string;
  uploader: string;
  files: {
    id: string;
    originalName: string;
    sizeBytes: number;
    scanStatus: string;
    scanDetail: string | null;
    duplicates: string[];
  }[];
};

/** ADM-08: document review with the automatic checks (virus scan, duplicate files by SHA-256). */
export default async function DocumentReview() {
  const me = await requireRoles('/quan-tri/duyet-tai-lieu', ['admin', 'editor']);
  const queue = (await apiGet<QueueItem[]>('/editor/documents')) ?? [];
  return (
    <AppShell me={me} active="/quan-tri/duyet-tai-lieu">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Duyệt tài liệu</h1>
          <p className="muted">
            Chỉ xuất bản được khi mọi tệp đã quét sạch. Kiểm tra bản quyền và tệp trùng trước khi
            duyệt; mọi thao tác được ghi nhật ký.
          </p>
        </div>
      </div>
      {queue.length === 0 ? (
        <div className="empty">
          <div className="ico">
            <span className="ic ic-check lg" />
          </div>
          <h3>Không có tài liệu nào chờ duyệt</h3>
        </div>
      ) : (
        <div className="col g12">
          {queue.map((d) => {
            const allClean = d.files.every((f) => f.scanStatus === 'clean');
            return (
              <div key={d.id} className="card col g12">
                <div className="row between wrap g16">
                  <div className="col g4">
                    <b>{d.title}</b>
                    <span className="sm muted">
                      {d.uploader} · gửi lúc {dateTime(d.updatedAt)} ·{' '}
                      {ACCESS_LEVEL[d.accessLevel] ?? d.accessLevel} · bản quyền:{' '}
                      {LICENSE[d.licenseStatus] ?? d.licenseStatus}
                    </span>
                    <Link className="sm" href={`/thu-vien/${d.slug}`}>
                      Xem nội dung
                    </Link>
                  </div>
                  <div className="row g8 top wrap">
                    {allClean ? (
                      <ActionButton
                        label="Xuất bản"
                        path={`/editor/documents/${d.id}/publish`}
                        confirm={`Xuất bản "${d.title}"?`}
                        successText="Đã xuất bản."
                      />
                    ) : null}
                    <ActionButton
                      label="Trả lại"
                      variant="btn dangerg sm"
                      path={`/editor/documents/${d.id}/reject`}
                      fields={[
                        {
                          name: 'reason',
                          label: 'Lý do trả lại (người tải lên sẽ thấy)',
                          type: 'textarea',
                          required: true,
                        },
                      ]}
                    />
                  </div>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Tệp</th>
                        <th>Dung lượng</th>
                        <th>Quét virus</th>
                        <th>Trùng với</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.files.map((f) => {
                        const [s, cls] = SCAN_STATUS[f.scanStatus] ?? [f.scanStatus, 'b-mute'];
                        return (
                          <tr key={f.id}>
                            <td>{f.originalName}</td>
                            <td className="num">{fileSize(f.sizeBytes)}</td>
                            <td>
                              <span className={`badge ${cls}`}>{s}</span>
                              {f.scanDetail ? <div className="xs muted">{f.scanDetail}</div> : null}
                            </td>
                            <td className="sm">
                              {f.duplicates.length > 0 ? (
                                <div className="col g4" style={{ maxWidth: 320 }}>
                                  <span
                                    className="badge b-warn"
                                    style={{ alignSelf: 'flex-start' }}
                                  >
                                    Trùng {f.duplicates.length} tài liệu
                                  </span>
                                  <span className="xs muted" style={{ whiteSpace: 'normal' }}>
                                    {f.duplicates.slice(0, 3).join('; ')}
                                    {f.duplicates.length > 3
                                      ? ` và ${f.duplicates.length - 3} tài liệu khác`
                                      : ''}
                                  </span>
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
