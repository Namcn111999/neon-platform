import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { ActionButton } from '@/components/admin/Actions';
import { apiGet } from '@/lib/api';
import { dateTime, vnd } from '@/lib/format';
import { requireRoles } from '../guard';

export const metadata = { title: 'Thanh toán qua cổng', robots: { index: false } };

interface Row {
  id: string;
  provider: string;
  providerRef: string | null;
  providerTxnId: string | null;
  amount: number;
  status: string;
  failedReason: string | null;
  createdAt: string;
  succeededAt: string | null;
  checkedAt: string | null;
  orderCode: string;
  orderStatus: string;
}

const PROVIDERS: Record<string, string> = {
  vnpay: 'VNPay',
  momo: 'MoMo',
  payos: 'payOS',
  bank_qr: 'Chuyển khoản',
};
const STATUS: Record<string, [string, string]> = {
  initiated: ['Đang chờ', 'b-warn'],
  succeeded: ['Thành công', 'b-ok'],
  failed: ['Thất bại', 'b-err'],
  refunded: ['Đã hoàn', 'b-mute'],
};

/** PAY-03/04/06: gateway payments with reconciliation status; finance can trigger a reconcile run. */
export default async function GatewayPayments({
  searchParams,
}: {
  searchParams: Promise<{ provider?: string; status?: string }>;
}) {
  const me = await requireRoles('/quan-tri/thanh-toan-cong', ['admin', 'finance']);
  const sp = await searchParams;
  const params = new URLSearchParams({ days: '30' });
  if (sp.provider && PROVIDERS[sp.provider]) params.set('provider', sp.provider);
  if (sp.status && STATUS[sp.status]) params.set('status', sp.status);
  const [rows, methods] = await Promise.all([
    apiGet<Row[]>(`/admin/payments?${params}`),
    apiGet<{ id: string; name: string }[]>('/payments/methods'),
  ]);
  const link = (patch: Record<string, string>) => {
    const p = new URLSearchParams({
      ...(sp.provider ? { provider: sp.provider } : {}),
      ...(sp.status ? { status: sp.status } : {}),
      ...patch,
    });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    const s = p.toString();
    return s ? `/quan-tri/thanh-toan-cong?${s}` : '/quan-tri/thanh-toan-cong';
  };
  return (
    <AppShell me={me} active="/quan-tri/thanh-toan-cong">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Thanh toán qua cổng</h1>
          <p className="muted">
            Kết quả nhận qua IPN/webhook có chữ ký. Giao dịch chưa có kết quả được đối soát tự động
            mỗi 10 phút bằng API tra cứu của cổng (PAY-06). Cổng đang bật:{' '}
            {(methods ?? [])
              .filter((m) => m.id !== 'bank_qr')
              .map((m) => m.name)
              .join(', ') || 'chưa cấu hình'}
            .
          </p>
        </div>
        <ActionButton
          label="Đối soát ngay"
          path="/admin/payments/reconcile"
          successText="Đã đối soát các giao dịch đang chờ."
        />
      </div>
      <nav className="row wrap g8" style={{ marginBottom: 16 }} aria-label="Lọc">
        {([['', 'Mọi cổng'], ...Object.entries(PROVIDERS)] as [string, string][]).map(([k, v]) => (
          <Link
            key={k}
            className={`chip${(sp.provider ?? '') === k ? ' on' : ''}`}
            href={link({ provider: k })}
          >
            {v}
          </Link>
        ))}
        <span style={{ width: 16 }} />
        {(
          [['', 'Mọi trạng thái'], ...Object.entries(STATUS).map(([k, [v]]) => [k, v])] as [
            string,
            string,
          ][]
        ).map(([k, v]) => (
          <Link
            key={k}
            className={`chip${(sp.status ?? '') === k ? ' on' : ''}`}
            href={link({ status: k })}
          >
            {v}
          </Link>
        ))}
      </nav>
      {(rows ?? []).length === 0 ? (
        <div className="empty">
          <div className="ico">
            <span className="ic ic-wallet lg" />
          </div>
          <h3>Chưa có giao dịch qua cổng trong 30 ngày</h3>
        </div>
      ) : (
        <div className="card pad0" style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Đơn</th>
                <th>Cổng</th>
                <th>Mã tham chiếu</th>
                <th className="num">Số tiền</th>
                <th>Trạng thái</th>
                <th>Đối soát lần cuối</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((r) => {
                const [t, cls] = STATUS[r.status] ?? [r.status, 'b-mute'];
                return (
                  <tr key={r.id}>
                    <td className="sm">{dateTime(r.createdAt)}</td>
                    <td>
                      <b>{r.orderCode}</b>
                    </td>
                    <td>{PROVIDERS[r.provider] ?? r.provider}</td>
                    <td className="sm mono">
                      {r.providerRef ?? '—'}
                      {r.providerTxnId ? (
                        <div className="xs muted">GD: {r.providerTxnId}</div>
                      ) : null}
                    </td>
                    <td className="num">{vnd(r.amount)}</td>
                    <td>
                      <span className={`badge ${cls}`}>{t}</span>
                      {r.failedReason ? <div className="xs muted">{r.failedReason}</div> : null}
                    </td>
                    <td className="sm muted">{r.checkedAt ? dateTime(r.checkedAt) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
