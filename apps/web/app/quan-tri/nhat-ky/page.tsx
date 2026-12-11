import { AppShell } from '@/components/AppShell';
import { apiGet } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { requireRoles } from '../guard';

export const metadata = { title: 'Nhật ký thao tác', robots: { index: false } };

const ACTIONS: Record<string, string> = {
  'course.publish': 'Xuất bản khóa',
  'course.reject': 'Trả lại khóa',
  'course.archive': 'Gỡ khóa',
  'price.set': 'Đặt giá',
  'product.create': 'Tạo sản phẩm',
  'product.status': 'Đổi trạng thái bán',
  'bank_account.create': 'Thêm tài khoản nhận tiền',
  'bank_account.activate': 'Đổi tài khoản nhận tiền',
  'bank_tx.manual_match': 'Khớp tay giao dịch',
  'order.refund': 'Hoàn tiền',
  'coupon.create': 'Tạo mã giảm giá',
  'coupon.status': 'Đổi trạng thái mã',
  'entitlement.grant': 'Cấp quyền thủ công',
  'user.roles': 'Đổi vai trò',
  'user.status': 'Khóa/mở tài khoản',
};

export default async function AuditPage() {
  const me = await requireRoles('/quan-tri/nhat-ky', ['admin', 'finance']);
  const rows =
    (await apiGet<
      {
        id: string;
        createdAt: string;
        action: string;
        objectType: string;
        objectId: string | null;
        after: unknown;
        reason: string | null;
        actor: string | null;
      }[]
    >('/admin/audit-logs?days=30')) ?? [];
  return (
    <AppShell me={me} active="/quan-tri/nhat-ky">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Nhật ký thao tác</h1>
          <p className="muted">
            Chỉ thêm, không sửa, không xóa (BR-SEC-05).{' '}
            {me.roles.includes('admin') ? '' : 'Kế toán chỉ thấy mục liên quan thanh toán.'}
          </p>
        </div>
      </div>
      <div className="card pad0" style={{ overflowX: 'auto' }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>Người thực hiện</th>
              <th>Thao tác</th>
              <th>Chi tiết</th>
              <th>Lý do</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="sm">{dateTime(r.createdAt)}</td>
                <td className="sm">{r.actor ?? 'Hệ thống'}</td>
                <td className="sm b">{ACTIONS[r.action] ?? r.action}</td>
                <td className="mono xs" style={{ maxWidth: 320, wordBreak: 'break-word' }}>
                  {r.after ? JSON.stringify(r.after).slice(0, 200) : ''}
                </td>
                <td className="sm">{r.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
