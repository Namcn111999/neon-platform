import { AppShell } from '@/components/AppShell';
import { ActionButton } from '@/components/admin/Actions';
import { apiGet } from '@/lib/api';
import { date } from '@/lib/format';
import { requireRoles } from '../guard';

export const metadata = { title: 'Tài khoản nhận tiền', robots: { index: false } };

export default async function BankAccountsPage() {
  const me = await requireRoles('/quan-tri/tai-khoan-nhan-tien', ['admin', 'finance']);
  const list =
    (await apiGet<
      {
        id: string;
        bankBin: string;
        bankName: string;
        accountNo: string;
        accountName: string;
        isActive: boolean;
        createdAt: string;
      }[]
    >('/admin/bank-accounts')) ?? [];
  return (
    <AppShell me={me} active="/quan-tri/tai-khoan-nhan-tien">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Tài khoản nhận tiền</h1>
          <p className="muted">
            Mã QR của đơn mới dùng tài khoản đang hoạt động. Đơn đang chờ giữ tài khoản cũ đến khi
            hết hạn (BR-PAY-18). Đổi tài khoản cần nhập mật khẩu.
          </p>
        </div>
      </div>
      <div className="card" style={{ marginBottom: 20 }}>
        <ActionButton
          label="Thêm tài khoản"
          path="/admin/bank-accounts"
          fields={[
            {
              name: 'bankBin',
              label: 'Mã BIN ngân hàng (6 số, theo danh sách NAPAS)',
              required: true,
              placeholder: '970436',
            },
            { name: 'bankName', label: 'Tên ngân hàng', required: true },
            { name: 'accountNo', label: 'Số tài khoản', required: true },
            { name: 'accountName', label: 'Tên chủ tài khoản (không dấu)', required: true },
          ]}
        />
      </div>
      <div className="card pad0" style={{ overflowX: 'auto' }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Ngân hàng</th>
              <th>Số tài khoản</th>
              <th>Chủ tài khoản</th>
              <th>Thêm ngày</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id}>
                <td>
                  {a.bankName}
                  <div className="xs muted">BIN {a.bankBin}</div>
                </td>
                <td className="mono">{a.accountNo}</td>
                <td>{a.accountName}</td>
                <td className="sm muted">{date(a.createdAt)}</td>
                <td>
                  {a.isActive ? (
                    <span className="badge b-ok">Đang dùng</span>
                  ) : (
                    <ActionButton
                      label="Dùng tài khoản này"
                      path={`/admin/bank-accounts/${a.id}/activate`}
                      fields={[
                        {
                          name: 'password',
                          label: 'Mật khẩu của bạn',
                          type: 'password',
                          required: true,
                        },
                      ]}
                      variant="btn ghost sm"
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
