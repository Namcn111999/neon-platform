import type { Metadata } from 'next';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { apiGet } from '@/lib/api';
import { vnd } from '@/lib/format';
import { requireRoles } from './guard';

export const metadata: Metadata = { title: 'Quản trị', robots: { index: false } };

export default async function AdminHome() {
  const me = await requireRoles('/quan-tri', ['admin', 'finance', 'editor']);
  const finance = me.roles.includes('admin') || me.roles.includes('finance');
  const [overview, revenue] = await Promise.all([
    apiGet<{
      users: number;
      publishedCourses: number;
      pendingReview: number;
      bankNeedsAttention: number;
    }>('/admin/overview'),
    finance
      ? apiGet<{
          gross: number;
          refunded: number;
          net: number;
          paidCount: number;
          pendingCount: number;
        }>('/admin/reports/revenue?days=30')
      : null,
  ]);
  const kpis: [string, string, string | null][] = [
    [
      'Người dùng',
      String(overview?.users ?? 0),
      me.roles.includes('admin') ? '/quan-tri/nguoi-dung' : null,
    ],
    ['Khóa đã xuất bản', String(overview?.publishedCourses ?? 0), null],
    ['Khóa chờ duyệt', String(overview?.pendingReview ?? 0), '/quan-tri/duyet-khoa'],
  ];
  if (finance && revenue) {
    kpis.push(['Doanh thu thuần 30 ngày', vnd(revenue.net), '/quan-tri/don-hang']);
    kpis.push(['Đơn đã thanh toán 30 ngày', String(revenue.paidCount), '/quan-tri/don-hang']);
    kpis.push([
      'Giao dịch cần xử lý',
      String(overview?.bankNeedsAttention ?? 0),
      '/quan-tri/giao-dich',
    ]);
  }
  return (
    <AppShell me={me} active="/quan-tri">
      <div className="head">
        <div className="col g4">
          <h1 style={{ fontSize: 30 }}>Tổng quan</h1>
          <p className="muted">Số liệu lấy trực tiếp từ hệ thống.</p>
        </div>
      </div>
      <div
        className="grid"
        style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 16 }}
      >
        {kpis.map(([label, value, href]) => {
          const body = (
            <div className="card kpi" key={label}>
              <span className="d">{label}</span>
              <span className="v">{value}</span>
            </div>
          );
          return href ? (
            <Link key={label} href={href} style={{ color: 'inherit', textDecoration: 'none' }}>
              {body}
            </Link>
          ) : (
            body
          );
        })}
      </div>
      {finance && (overview?.bankNeedsAttention ?? 0) > 0 ? (
        <div className="callout c-warn" style={{ marginTop: 20 }}>
          <span className="ic ic-alert sm" />
          <div className="sm">
            Có {overview?.bankNeedsAttention} giao dịch ngân hàng thiếu tiền, thừa tiền, đến muộn
            hoặc không khớp đơn. <Link href="/quan-tri/giao-dich">Xử lý ngay</Link>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
