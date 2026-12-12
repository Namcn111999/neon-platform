import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { apiGet, getMe } from '@/lib/api';
import { dateTime, ORDER_STATUS, vnd } from '@/lib/format';
import { FamilyPanel, MfaPanel, PasswordForm, ProfileForm, SessionList } from './forms';

export const metadata: Metadata = { title: 'Tài khoản', robots: { index: false } };

export default async function AccountPage() {
  const me = await getMe();
  if (!me) redirect('/dang-nhap?next=/tai-khoan');
  const [orders, sessions, children, parents] = await Promise.all([
    apiGet<{ code: string; status: string; total: number; createdAt: string; items: string[] }[]>(
      '/orders',
    ),
    apiGet<
      {
        id: string;
        deviceLabel: string | null;
        ip: string | null;
        createdAt: string;
        current: boolean;
      }[]
    >('/me/sessions'),
    apiGet<{ linkId: string; displayName: string; status: string }[]>('/family/children'),
    apiGet<{ linkId: string; displayName: string; status: string }[]>('/family/parents'),
  ]);
  return (
    <AppShell me={me} active="/tai-khoan">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Tài khoản</h1>
          <p className="muted">{me.email}</p>
        </div>
      </div>
      <div
        className="grid"
        style={{
          gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))',
          gap: 20,
          alignItems: 'start',
        }}
      >
        <section className="card col g16">
          <h3>Hồ sơ</h3>
          <ProfileForm displayName={me.displayName} grade={me.grade} />
        </section>
        <section className="card col g12" id="bao-mat">
          <h3>Xác thực hai lớp (2FA)</h3>
          <MfaPanel
            enabled={me.mfaEnabled}
            required={
              me.mfaRequired ||
              me.roles.some((r) => ['admin', 'finance', 'editor', 'moderator'].includes(r))
            }
          />
        </section>
        <section className="card col g16">
          <h3>Đổi mật khẩu</h3>
          <PasswordForm />
        </section>
        <section className="card col g12">
          <h3>Gia đình</h3>
          <FamilyPanel
            isParent={me.roles.includes('parent')}
            isStudent={me.roles.includes('student')}
            kids={(children ?? []).map((c) => ({
              id: c.linkId,
              name: c.displayName,
              status: c.status,
            }))}
            parents={(parents ?? []).map((c) => ({
              id: c.linkId,
              name: c.displayName,
              status: c.status,
            }))}
          />
        </section>
        <section className="card col g12">
          <h3>Thiết bị đang đăng nhập</h3>
          <SessionList sessions={sessions ?? []} />
        </section>
      </div>
      <section className="col g12" style={{ marginTop: 24 }}>
        <h2 style={{ fontSize: 22 }}>Đơn hàng</h2>
        {orders && orders.length > 0 ? (
          <div className="card pad0" style={{ overflowX: 'auto' }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Nội dung</th>
                  <th>Thời gian</th>
                  <th>Trạng thái</th>
                  <th className="r">Tổng</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const [t, c] = ORDER_STATUS[o.status] ?? [o.status, 'b-mute'];
                  return (
                    <tr key={o.code}>
                      <td>
                        <Link href={`/don-hang/${o.code}`}>{o.code}</Link>
                      </td>
                      <td>{o.items?.join(', ')}</td>
                      <td className="sm muted">{dateTime(o.createdAt)}</td>
                      <td>
                        <span className={`badge ${c}`}>{t}</span>
                      </td>
                      <td className="r num">{vnd(o.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">Chưa có đơn hàng.</p>
        )}
      </section>
    </AppShell>
  );
}
