import Link from 'next/link';
import type { Me } from '@/lib/api';
import { initials, ROLE_NAMES } from '@/lib/format';
import { Logo } from './Logo';
import { LogoutButton } from './LogoutButton';

type Item = { href: string; label: string; icon: string; roles?: string[] };

const LEARNER: Item[] = [
  { href: '/hoc', label: 'Khóa của tôi', icon: 'play' },
  { href: '/khoa-hoc', label: 'Tìm khóa học', icon: 'search' },
  { href: '/thu-vien', label: 'Thư viện tài liệu', icon: 'file' },
];
const TEACHING: Item[] = [
  {
    href: '/giao-vien',
    label: 'Soạn khóa học',
    icon: 'edit',
    roles: ['teacher', 'editor', 'admin'],
  },
  {
    href: '/giao-vien/tai-lieu',
    label: 'Tài liệu',
    icon: 'file',
    roles: ['teacher', 'editor', 'admin'],
  },
];
const ADMIN: Item[] = [
  { href: '/quan-tri', label: 'Tổng quan', icon: 'home', roles: ['admin', 'finance', 'editor'] },
  {
    href: '/quan-tri/duyet-khoa',
    label: 'Duyệt khóa học',
    icon: 'check',
    roles: ['admin', 'editor'],
  },
  {
    href: '/quan-tri/duyet-tai-lieu',
    label: 'Duyệt tài liệu',
    icon: 'file',
    roles: ['admin', 'editor'],
  },
  { href: '/quan-tri/gia', label: 'Sản phẩm và giá', icon: 'tag', roles: ['admin', 'finance'] },
  {
    href: '/quan-tri/giao-dich',
    label: 'Giao dịch ngân hàng',
    icon: 'wallet',
    roles: ['admin', 'finance'],
  },
  {
    href: '/quan-tri/thanh-toan-cong',
    label: 'Thanh toán qua cổng',
    icon: 'wallet',
    roles: ['admin', 'finance'],
  },
  {
    href: '/quan-tri/don-hang',
    label: 'Đơn hàng, hoàn tiền',
    icon: 'cart',
    roles: ['admin', 'finance'],
  },
  { href: '/quan-tri/ma-giam-gia', label: 'Mã giảm giá', icon: 'tag', roles: ['admin', 'finance'] },
  {
    href: '/quan-tri/cap-quyen',
    label: 'Cấp quyền học',
    icon: 'lock',
    roles: ['admin', 'finance'],
  },
  {
    href: '/quan-tri/tai-khoan-nhan-tien',
    label: 'Tài khoản nhận tiền',
    icon: 'shield',
    roles: ['admin', 'finance'],
  },
  { href: '/quan-tri/nguoi-dung', label: 'Người dùng, vai trò', icon: 'user', roles: ['admin'] },
  {
    href: '/quan-tri/nhat-ky',
    label: 'Nhật ký thao tác',
    icon: 'list',
    roles: ['admin', 'finance'],
  },
];

function visible(items: Item[], me: Me) {
  return items.filter((i) => !i.roles || i.roles.some((r) => me.roles.includes(r)));
}

/** Signed-in layout with role based navigation (design: StudentHome, AdminHome). Hiding links is not security; the API checks. */
export function AppShell({
  me,
  active,
  children,
}: {
  me: Me;
  active: string;
  children: React.ReactNode;
}) {
  const groups: [string, Item[]][] = [
    ['Học tập', LEARNER],
    ['Giảng dạy', visible(TEACHING, me)],
    ['Quản trị', visible(ADMIN, me)],
    ['Tài khoản', [{ href: '/tai-khoan', label: 'Hồ sơ, đơn hàng', icon: 'sliders' }]],
  ];
  return (
    <div className="shell">
      <aside className="side" aria-label="Điều hướng">
        <Link className="logo" href="/">
          <Logo />
        </Link>
        {groups
          .filter(([, items]) => items.length > 0)
          .map(([title, items]) => (
            <div key={title} className="col">
              <div className="grp">{title}</div>
              {items.map((i) => (
                <Link key={i.href} className={`it${active === i.href ? ' on' : ''}`} href={i.href}>
                  <span className={`ic ic-${i.icon}`} />
                  {i.label}
                </Link>
              ))}
            </div>
          ))}
        <div className="me">
          <span className="avatar">{initials(me.displayName)}</span>
          <div className="col g4 grow">
            <b className="sm">{me.displayName}</b>
            <span className="xs muted">{me.roles.map((r) => ROLE_NAMES[r] ?? r).join(', ')}</span>
          </div>
          <LogoutButton className="btn plain sm" />
        </div>
      </aside>
      <main className="main">
        {me.mfaRequired ? (
          <div className="callout c-warn" style={{ marginBottom: 16 }}>
            <span className="ic ic-shield sm" />
            <div className="sm">
              Vai trò của bạn bắt buộc bật xác thực hai lớp trước khi dùng chức năng quản trị.{' '}
              <Link href="/tai-khoan#bao-mat">Bật ngay</Link>
            </div>
          </div>
        ) : null}
        {children}
      </main>
    </div>
  );
}
