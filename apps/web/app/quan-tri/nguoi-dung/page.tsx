import { AppShell } from '@/components/AppShell';
import { apiGet } from '@/lib/api';
import { date, ROLE_NAMES } from '@/lib/format';
import { requireRoles } from '../guard';
import { RoleEditor } from './RoleEditor';
import { ActionButton } from '@/components/admin/Actions';

export const metadata = { title: 'Người dùng', robots: { index: false } };

interface U {
  id: string;
  email: string;
  displayName: string;
  status: string;
  emailVerifiedAt: string | null;
  createdAt: string;
  roles: string[];
}

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const me = await requireRoles('/quan-tri/nguoi-dung', ['admin']);
  const q = (await searchParams).q?.slice(0, 80) ?? '';
  const users = (await apiGet<U[]>(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`)) ?? [];
  return (
    <AppShell me={me} active="/quan-tri/nguoi-dung">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Người dùng và vai trò</h1>
          <p className="muted">
            Đổi vai trò cần nhập mật khẩu và được ghi nhật ký. Vai trò mới có hiệu lực trong tối đa
            15 phút.
          </p>
        </div>
      </div>
      <form className="row g8" style={{ marginBottom: 16 }}>
        <input
          className="input"
          name="q"
          defaultValue={q}
          placeholder="Tìm theo email hoặc tên"
          style={{ maxWidth: 320 }}
        />
        <button className="btn ghost">Tìm</button>
      </form>
      <div className="card pad0" style={{ overflowX: 'auto' }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Người dùng</th>
              <th>Vai trò</th>
              <th>Trạng thái</th>
              <th>Tạo ngày</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <b>{u.displayName}</b>
                  <div className="xs muted">
                    {u.email} {u.emailVerifiedAt ? '' : '· chưa xác nhận email'}
                  </div>
                </td>
                <td className="sm">{u.roles.map((r) => ROLE_NAMES[r] ?? r).join(', ') || '—'}</td>
                <td>
                  <span
                    className={`badge ${u.status === 'active' ? 'b-ok' : u.status === 'suspended' ? 'b-err' : 'b-mute'}`}
                  >
                    {u.status === 'active'
                      ? 'Hoạt động'
                      : u.status === 'suspended'
                        ? 'Bị khóa'
                        : 'Chờ xác nhận'}
                  </span>
                </td>
                <td className="sm muted">{date(u.createdAt)}</td>
                <td style={{ minWidth: 220 }}>
                  <div className="col g8">
                    <RoleEditor userId={u.id} roles={u.roles} />
                    {u.id !== me.id ? (
                      <ActionButton
                        label={u.status === 'suspended' ? 'Mở khóa' : 'Khóa tài khoản'}
                        method="PATCH"
                        path={`/admin/users/${u.id}/status`}
                        fixed={{ status: u.status === 'suspended' ? 'active' : 'suspended' }}
                        fields={[
                          { name: 'reason', label: 'Lý do', type: 'textarea', required: true },
                        ]}
                        variant={u.status === 'suspended' ? 'btn ghost sm' : 'btn dangerg sm'}
                      />
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
