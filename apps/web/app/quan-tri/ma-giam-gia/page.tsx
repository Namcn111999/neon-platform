import { AppShell } from '@/components/AppShell';
import { ActionButton } from '@/components/admin/Actions';
import { apiGet } from '@/lib/api';
import { date, vnd } from '@/lib/format';
import { requireRoles } from '../guard';

export const metadata = { title: 'Mã giảm giá', robots: { index: false } };

interface Coupon {
  id: string;
  code: string;
  kind: string;
  value: number;
  maxUses: number | null;
  perUserLimit: number;
  minOrder: number;
  startsAt: string | null;
  endsAt: string | null;
  status: string;
  used: number;
}

export default async function CouponsPage() {
  const me = await requireRoles('/quan-tri/ma-giam-gia', ['admin', 'finance']);
  const list = (await apiGet<Coupon[]>('/admin/coupons')) ?? [];
  return (
    <AppShell me={me} active="/quan-tri/ma-giam-gia">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Mã giảm giá</h1>
          <p className="muted">
            Lượt dùng được giữ chỗ khi tạo đơn và trả lại khi đơn hết hạn hoặc hủy (BR-PAY-10).
          </p>
        </div>
      </div>
      <div className="card" style={{ marginBottom: 20 }}>
        <ActionButton
          label="Tạo mã mới"
          path="/admin/coupons"
          fields={[
            { name: 'code', label: 'Mã (4-24 chữ, số)', required: true },
            {
              name: 'kind',
              label: 'Loại',
              type: 'select',
              required: true,
              options: [
                ['percent', 'Phần trăm'],
                ['fixed', 'Số tiền'],
              ],
            },
            { name: 'value', label: 'Giá trị (% hoặc đồng)', type: 'number', required: true },
            { name: 'maxUses', label: 'Tổng số lượt (để trống = không giới hạn)', type: 'number' },
            { name: 'perUserLimit', label: 'Lượt mỗi người', type: 'number', defaultValue: '1' },
            { name: 'minOrder', label: 'Đơn tối thiểu (đồng)', type: 'number', defaultValue: '0' },
            { name: 'startsAt', label: 'Bắt đầu', type: 'datetime-local' },
            { name: 'endsAt', label: 'Kết thúc', type: 'datetime-local' },
          ]}
        />
      </div>
      <div className="card pad0" style={{ overflowX: 'auto' }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Mã</th>
              <th>Giảm</th>
              <th>Đã dùng</th>
              <th>Hiệu lực</th>
              <th>Trạng thái</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <td className="mono b">{c.code}</td>
                <td>
                  {c.kind === 'percent' ? `${c.value}%` : vnd(c.value)}
                  {c.minOrder > 0 ? <div className="xs muted">Đơn từ {vnd(c.minOrder)}</div> : null}
                </td>
                <td className="num">
                  {c.used}
                  {c.maxUses ? `/${c.maxUses}` : ''}
                </td>
                <td className="sm muted">
                  {c.startsAt ? date(c.startsAt) : 'ngay'} →{' '}
                  {c.endsAt ? date(c.endsAt) : 'không hạn'}
                </td>
                <td>
                  <span className={`badge ${c.status === 'active' ? 'b-ok' : 'b-mute'}`}>
                    {c.status === 'active' ? 'Đang chạy' : 'Tạm dừng'}
                  </span>
                </td>
                <td>
                  <ActionButton
                    label={c.status === 'active' ? 'Tạm dừng' : 'Chạy lại'}
                    method="PATCH"
                    path={`/admin/coupons/${c.id}`}
                    fixed={{ status: c.status === 'active' ? 'paused' : 'active' }}
                    variant="btn ghost sm"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
