import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { Logo } from '@/components/Logo';
import { apiGet, getMe } from '@/lib/api';
import { dateTime, ORDER_STATUS, vnd } from '@/lib/format';
import { CopyButton, PaymentWatcher } from './PaymentWatcher';
import { GatewayChooser } from './GatewayChooser';

export const metadata: Metadata = { title: 'Thanh toán đơn hàng', robots: { index: false } };

interface Order {
  code: string;
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  received: number;
  amountDue: number;
  expiresAt: string;
  paidAt: string | null;
  transferContent: string | null;
  bank: { bankBin: string; bankName: string; accountNo: string; accountName: string } | null;
  qrPayload: string | null;
  items: { name: string; unitPrice: number; beneficiaryName: string; forSelf: boolean }[];
}

const GATEWAY_LABEL: Record<string, string> = { vnpay: 'VNPay', momo: 'MoMo', payos: 'payOS' };

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ cong?: string }>;
}) {
  const returnedFrom = GATEWAY_LABEL[(await searchParams).cong ?? ''];
  const { code } = await params;
  if (!/^DH-[0-9]{3,10}$/.test(code)) notFound();
  const me = await getMe();
  if (!me) redirect(`/dang-nhap?next=/don-hang/${code}`);
  const order = await apiGet<Order>(`/orders/${code}`);
  if (!order) notFound();
  // QR rendered on the server from the payload the API built (BR-PAY-18); nothing is typed by the buyer.
  const qrSvg = order.qrPayload
    ? await QRCode.toString(order.qrPayload, {
        type: 'svg',
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#16363A', light: '#FFFFFF' },
      })
    : null;
  const [statusText, statusCls] = ORDER_STATUS[order.status] ?? [order.status, 'b-mute'];
  const isDemo = process.env.NEXT_PUBLIC_APP_ENV !== 'production';
  const waiting = order.status === 'pending' || (order.status === 'expired' && order.received > 0);
  const [, shortName = ''] = (order.transferContent ?? '').match(/^NEON DH\d+ (.*)$/) ?? [];

  return (
    <div>
      <header className="nav">
        <div className="page">
          <Link className="logo" href="/">
            <Logo />
          </Link>
          <div className="right">
            <span className="row g8 sm muted">
              <span className="ic ic-lock sm" />
              Thanh toán bảo mật
            </span>
          </div>
        </div>
      </header>
      <main className="page" style={{ paddingTop: 32, paddingBottom: 56, maxWidth: 1100 }}>
        {isDemo ? (
          <div className="callout c-warn" style={{ marginBottom: 16 }}>
            <span className="ic ic-alert sm" />
            <div className="sm">
              Môi trường thử: tài khoản nhận tiền là tài khoản mẫu. Không chuyển tiền thật.
            </div>
          </div>
        ) : null}
        <div className="row between wrap g16" style={{ marginBottom: 20 }}>
          <h1 style={{ fontSize: 28 }}>Đơn {order.code}</h1>
          <span className={`badge ${statusCls}`}>{statusText}</span>
        </div>

        {order.status === 'paid' ? (
          <div className="card col g16" style={{ alignItems: 'flex-start' }}>
            <div className="callout c-ok" style={{ width: '100%' }}>
              <span className="ic ic-check sm" />
              <div>
                <b>Đã nhận thanh toán {vnd(order.total)}</b>
                <div className="sm">
                  Lúc {dateTime(order.paidAt)}. Quyền học đã được mở cho người học trong đơn.
                </div>
              </div>
            </div>
            <Link className="btn lg" href="/hoc">
              <span className="ic ic-play sm" />
              Vào học ngay
            </Link>
          </div>
        ) : null}

        {order.status === 'pending' && returnedFrom ? (
          <div className="callout c-info" style={{ marginBottom: 16 }}>
            <span className="ic ic-refresh sm" />
            <div className="sm">
              Đang chờ {returnedFrom} xác nhận giao dịch. Trang tự cập nhật khi có kết quả; nếu bạn
              đã hủy thanh toán, có thể chọn phương thức khác bên dưới.
            </div>
          </div>
        ) : null}
        {order.status === 'pending' && order.received === 0 ? (
          <GatewayChooser code={order.code} />
        ) : null}
        {order.qrPayload && order.bank ? (
          <div className="row g24 wrap" style={{ alignItems: 'flex-start' }}>
            <div
              className="card col g16"
              style={{ flex: '1 1 380px', alignItems: 'center', textAlign: 'center' }}
            >
              <h2 style={{ fontSize: 22 }}>Quét mã để chuyển khoản</h2>
              <div
                className="qr"
                dangerouslySetInnerHTML={{ __html: qrSvg! }}
                role="img"
                aria-label={`Mã VietQR chuyển ${vnd(order.amountDue)} với nội dung ${order.transferContent}`}
              />
              <span className="xs muted">
                Mở ứng dụng ngân hàng, chọn quét QR. Số tiền và nội dung được điền sẵn.
              </span>
              <PaymentWatcher
                code={order.code}
                status={order.status}
                expiresAt={order.expiresAt}
                waiting={waiting}
              />
            </div>
            <div className="col g16" style={{ flex: '1 1 420px' }}>
              <div className="card col g12">
                <h3>Thông tin chuyển khoản</h3>
                <div className="row between g16">
                  <span className="muted">Ngân hàng</span>
                  <b style={{ textAlign: 'right' }}>{order.bank.bankName}</b>
                </div>
                <div className="row between">
                  <span className="muted">Số tài khoản</span>
                  <span className="row g8">
                    <b className="num">{order.bank.accountNo}</b>
                    <CopyButton text={order.bank.accountNo} />
                  </span>
                </div>
                <div className="row between g16">
                  <span className="muted">Chủ tài khoản</span>
                  <b style={{ textAlign: 'right' }}>{order.bank.accountName}</b>
                </div>
                <hr className="divider" />
                <div className="row between" style={{ alignItems: 'baseline' }}>
                  <span className="muted">
                    {order.received > 0 ? 'Số tiền còn thiếu' : 'Số tiền'}
                  </span>
                  <span className="row g8">
                    <b className="price" style={{ fontSize: 26 }}>
                      {vnd(order.amountDue)}
                    </b>
                    <CopyButton text={String(order.amountDue)} />
                  </span>
                </div>
                {order.received > 0 ? (
                  <div className="sm muted">
                    Đã nhận {vnd(order.received)} trên tổng {vnd(order.total)}.
                  </div>
                ) : null}
                <div className="field">
                  <span className="lbl">Nội dung chuyển khoản (giữ nguyên)</span>
                  <div className="row g8">
                    <div className="input mono grow" style={{ fontWeight: 600 }}>
                      {order.transferContent}
                    </div>
                    <CopyButton text={order.transferContent ?? ''} />
                  </div>
                  <span className="hint">
                    Chuyển đúng số tiền và đúng nội dung để hệ thống tự xác nhận trong vài giây.
                  </span>
                </div>
              </div>
              <div className="card col g8">
                <h3>Nội dung này nghĩa là gì</h3>
                <div className="row g8 wrap">
                  <span className="badge b-mute">NEON · trung tâm</span>
                  <span className="badge b-brand">{order.code.replace('-', '')} · mã đơn</span>
                  {shortName ? (
                    <span className="badge b-ok">{shortName} · nội dung mua</span>
                  ) : null}
                </div>
              </div>
              <div className="callout c-warn sm">
                <span className="ic ic-alert sm" />
                <span>
                  Sai nội dung hoặc sai số tiền thì quyền học chưa được cấp ngay. Bộ phận kế toán sẽ
                  đối soát và liên hệ bạn.
                </span>
              </div>
            </div>
          </div>
        ) : null}

        <div className="card col g12" style={{ marginTop: 24 }}>
          <h3>Chi tiết đơn</h3>
          <table className="tbl">
            <tbody>
              {order.items.map((i, idx) => (
                <tr key={idx}>
                  <td>
                    <b>{i.name}</b>
                    <div className="sm muted">
                      Người học: {i.forSelf ? 'bản thân' : i.beneficiaryName}
                    </div>
                  </td>
                  <td className="r num">{vnd(i.unitPrice)}</td>
                </tr>
              ))}
              {order.discount > 0 ? (
                <tr>
                  <td className="muted">Giảm giá</td>
                  <td className="r num">−{vnd(order.discount)}</td>
                </tr>
              ) : null}
              <tr>
                <td>
                  <b>Tổng</b>
                </td>
                <td className="r">
                  <b className="price">{vnd(order.total)}</b>
                </td>
              </tr>
            </tbody>
          </table>
          {order.status === 'expired' && order.received === 0 ? (
            <p className="sm muted">
              Đơn đã hết hạn giữ chỗ. Bạn có thể đặt lại từ trang khóa học. Nếu đã chuyển tiền, hệ
              thống vẫn ghi nhận và xử lý cho bạn.
            </p>
          ) : null}
        </div>
      </main>
    </div>
  );
}
