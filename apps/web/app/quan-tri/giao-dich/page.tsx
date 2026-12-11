import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { ActionButton } from '@/components/admin/Actions';
import { apiGet } from '@/lib/api';
import { dateTime, ORDER_STATUS, vnd } from '@/lib/format';
import { requireRoles } from '../guard';

export const metadata = { title: 'Giao dịch ngân hàng', robots: { index: false } };

const TX: Record<string, [string, string]> = {
  matched: ['Đã khớp', 'b-ok'],
  manual: ['Khớp tay', 'b-ok'],
  unmatched: ['Không khớp đơn', 'b-err'],
  amount_short: ['Thiếu tiền', 'b-warn'],
  amount_over: ['Thừa tiền', 'b-warn'],
  late: ['Đến muộn', 'b-warn'],
  duplicate: ['Trùng', 'b-mute'],
};

interface Tx {
  id: string;
  receivedAt: string;
  bankTxnRef: string;
  amount: number;
  content: string;
  status: string;
  matchReason: string | null;
  orderCode: string | null;
  orderTotal: number | null;
  orderStatus: string | null;
  matchedBy: string | null;
}

export default async function BankTxPage({
  searchParams,
}: {
  searchParams: Promise<{ f?: string }>;
}) {
  const me = await requireRoles('/quan-tri/giao-dich', ['admin', 'finance']);
  const f = (await searchParams).f === 'all' ? 'all' : 'attention';
  const [list, sim] = await Promise.all([
    apiGet<Tx[]>(`/admin/bank-transactions?days=30${f === 'attention' ? '&status=attention' : ''}`),
    apiGet<{ enabled: boolean }>('/admin/bank-transactions/simulator'),
  ]);
  return (
    <AppShell me={me} active="/quan-tri/giao-dich">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Giao dịch ngân hàng</h1>
          <p className="muted">
            Tiền về được khớp tự động theo mã đơn trong nội dung (BR-PAY-19). Giao dịch không khớp
            được khớp tay có lý do và ghi nhật ký (BR-PAY-21).
          </p>
        </div>
      </div>
      <div className="tabs" style={{ marginBottom: 16 }}>
        <Link className={f === 'attention' ? 'on' : ''} href="/quan-tri/giao-dich">
          Cần xử lý
        </Link>
        <Link className={f === 'all' ? 'on' : ''} href="/quan-tri/giao-dich?f=all">
          Tất cả 30 ngày
        </Link>
      </div>
      {sim?.enabled ? (
        <div className="card col g8" style={{ marginBottom: 16, borderColor: 'var(--warn)' }}>
          <b>Giả lập tiền về (chỉ môi trường thử)</b>
          <span className="sm muted">
            Dùng để thử luồng mà không chuyển tiền thật. Bị tắt bắt buộc ở môi trường chính thức.
          </span>
          <ActionButton
            label="Giả lập giao dịch"
            path="/admin/bank-transactions/simulate"
            fields={[
              {
                name: 'content',
                label: 'Nội dung chuyển khoản',
                required: true,
                placeholder: 'NEON DH1001 ...',
              },
              { name: 'amount', label: 'Số tiền (đồng)', type: 'number', required: true },
            ]}
          />
        </div>
      ) : null}
      {list && list.length > 0 ? (
        <div className="card pad0" style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Nội dung</th>
                <th className="r">Số tiền</th>
                <th>Trạng thái</th>
                <th>Đơn</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((t) => {
                const [label, cls] = TX[t.status] ?? [t.status, 'b-mute'];
                return (
                  <tr key={t.id}>
                    <td className="sm">{dateTime(t.receivedAt)}</td>
                    <td className="mono sm" style={{ maxWidth: 280, wordBreak: 'break-word' }}>
                      {t.content}
                    </td>
                    <td className="r num">{vnd(t.amount)}</td>
                    <td>
                      <span className={`badge ${cls}`}>{label}</span>
                      {t.matchReason ? <div className="xs muted">{t.matchReason}</div> : null}
                    </td>
                    <td className="sm">
                      {t.orderCode ? (
                        <>
                          {t.orderCode}
                          <div className="xs muted">
                            {vnd(t.orderTotal)} ·{' '}
                            {ORDER_STATUS[t.orderStatus ?? '']?.[0] ?? t.orderStatus}
                          </div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={{ minWidth: 180 }}>
                      {t.status === 'unmatched' ? (
                        <ActionButton
                          label="Khớp tay"
                          path={`/admin/bank-transactions/${t.id}/match`}
                          fields={[
                            { name: 'orderCode', label: 'Mã đơn (DH-xxxx)', required: true },
                            { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
                          ]}
                          variant="btn ghost sm"
                        />
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          <div className="ico">
            <span className="ic ic-check lg" />
          </div>
          <h3>{f === 'attention' ? 'Không có giao dịch cần xử lý' : 'Chưa có giao dịch'}</h3>
        </div>
      )}
    </AppShell>
  );
}
