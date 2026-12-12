import { AppShell } from '@/components/AppShell';
import { ActionButton } from '@/components/admin/Actions';
import { apiGet } from '@/lib/api';
import { dateTime, ORDER_STATUS, vnd } from '@/lib/format';
import { requireRoles } from '../guard';

export const metadata = { title: 'Đơn hàng', robots: { index: false } };

interface Row {
  id: string;
  code: string;
  status: string;
  total: number;
  discount: number;
  createdAt: string;
  paidAt: string | null;
  payerEmail: string;
  payerName: string;
  items: string[];
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const me = await requireRoles('/quan-tri/don-hang', ['admin', 'finance']);
  const sp = await searchParams;
  const params = new URLSearchParams({ days: '30' });
  if (sp.status && ORDER_STATUS[sp.status]) params.set('status', sp.status);
  if (sp.q) params.set('q', sp.q.slice(0, 80));
  const [rows, revenue] = await Promise.all([
    apiGet<Row[]>(`/admin/orders?${params}`),
    apiGet<{
      gross: number;
      refunded: number;
      net: number;
      paidCount: number;
      pendingCount: number;
      expiredCount: number;
    }>('/admin/reports/revenue?days=30'),
  ]);
  return (
    <AppShell me={me} active="/quan-tri/don-hang">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Đơn hàng</h1>
          <p className="muted">
            30 ngày gần nhất. Hoàn tiền chuyển khoản do kế toán chuyển trả và ghi mã tham chiếu
            (BR-PAY-12); hoàn toàn phần sẽ thu hồi quyền học.
          </p>
        </div>
        <div className="row g8">
          {[30, 90, 365].map((d) => (
            <a
              key={d}
              className="btn ghost sm"
              href={`/v1/admin/reports/orders.csv?days=${d}`}
              download
            >
              Xuất CSV {d} ngày
            </a>
          ))}
        </div>
      </div>
      {revenue ? (
        <div
          className="grid"
          style={{
            gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))',
            gap: 12,
            marginBottom: 20,
          }}
        >
          {(
            [
              ['Doanh thu', vnd(revenue.gross)],
              ['Đã hoàn', vnd(revenue.refunded)],
              ['Thuần', vnd(revenue.net)],
              ['Đã thanh toán', String(revenue.paidCount)],
              ['Đang chờ', String(revenue.pendingCount)],
              ['Hết hạn', String(revenue.expiredCount)],
            ] as const
          ).map(([l, v]) => (
            <div key={l} className="card kpi" style={{ padding: 16 }}>
              <span className="d">{l}</span>
              <span className="v" style={{ fontSize: 22 }}>
                {v}
              </span>
            </div>
          ))}
        </div>
      ) : null}
      <form className="row g8 wrap" style={{ marginBottom: 16 }}>
        <input
          className="input"
          name="q"
          defaultValue={sp.q ?? ''}
          placeholder="Mã đơn hoặc email người mua"
          style={{ maxWidth: 280 }}
        />
        <select
          className="input"
          name="status"
          defaultValue={sp.status ?? ''}
          style={{ maxWidth: 200 }}
        >
          <option value="">Mọi trạng thái</option>
          {Object.entries(ORDER_STATUS).map(([k, [l]]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <button className="btn ghost">Lọc</button>
      </form>
      <div className="card pad0" style={{ overflowX: 'auto' }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Mã</th>
              <th>Người mua</th>
              <th>Nội dung</th>
              <th>Tạo lúc</th>
              <th>Trạng thái</th>
              <th className="r">Tổng</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((o) => {
              const [t, c] = ORDER_STATUS[o.status] ?? [o.status, 'b-mute'];
              return (
                <tr key={o.id}>
                  <td className="mono sm">{o.code}</td>
                  <td className="sm">
                    {o.payerName}
                    <div className="xs muted">{o.payerEmail}</div>
                  </td>
                  <td className="sm">{o.items?.join(', ')}</td>
                  <td className="sm muted">{dateTime(o.createdAt)}</td>
                  <td>
                    <span className={`badge ${c}`}>{t}</span>
                  </td>
                  <td className="r num">{vnd(o.total)}</td>
                  <td style={{ minWidth: 160 }}>
                    {o.status === 'paid' || o.status === 'partially_refunded' ? (
                      <ActionButton
                        label="Hoàn tiền"
                        variant="btn dangerg sm"
                        idempotent
                        path={`/admin/orders/${o.code}/refund`}
                        fields={[
                          {
                            name: 'amount',
                            label: 'Số tiền hoàn (đồng)',
                            type: 'number',
                            required: true,
                            defaultValue: String(o.total),
                          },
                          { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
                          { name: 'reference', label: 'Mã giao dịch chuyển trả', required: true },
                          {
                            name: 'overridePolicy',
                            label: 'Ngoại lệ ngoài thời hạn hoàn tiền (đã được duyệt)',
                            type: 'checkbox',
                          },
                        ]}
                      />
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
