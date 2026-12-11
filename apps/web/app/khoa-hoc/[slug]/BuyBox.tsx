'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api, newKey } from '@/lib/client';
import { vnd } from '@/lib/format';

/** PAY-02: buy for yourself or for a linked child (BR-PAY-14); price always computed by the server. */
export function BuyBox(props: {
  productId: string;
  productName: string;
  price: number;
  canPurchase: boolean;
  emailVerified: boolean;
  kids: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [beneficiary, setBeneficiary] = useState(
    props.canPurchase ? 'self' : (props.kids[0]?.id ?? 'self'),
  );
  const [coupon, setCoupon] = useState('');
  const [quote, setQuote] = useState<{ discount: number; total: number } | null>(null);
  const key = useMemo(() => newKey(), []);
  const check = useAction(async () => {
    const r = await api<{ valid: boolean; discount: number; total: number }>('/coupons/validate', {
      body: { code: coupon.trim(), productIds: [props.productId] },
    });
    setQuote(r.valid ? r : null);
  });
  const buy = useAction(async () => {
    const r = await api<{ orderCode: string }>('/checkout', {
      body: {
        items: [
          {
            productId: props.productId,
            ...(beneficiary !== 'self' ? { beneficiaryId: beneficiary } : {}),
          },
        ],
        ...(coupon.trim() ? { couponCode: coupon.trim() } : {}),
      },
      idempotencyKey: key,
    });
    router.push(`/don-hang/${r.orderCode}`);
  });

  if (!props.emailVerified) {
    return <Alert kind="warn">Hãy xác nhận email (kiểm tra hộp thư) trước khi mua khóa học.</Alert>;
  }
  const blocked = beneficiary === 'self' && !props.canPurchase;
  return (
    <div className="col g12">
      {props.kids.length > 0 ? (
        <label className="field">
          <span className="lbl">Mua cho</span>
          <select
            className="input"
            value={beneficiary}
            onChange={(e) => setBeneficiary(e.target.value)}
          >
            <option value="self">Bản thân</option>
            {props.kids.map((c) => (
              <option key={c.id} value={c.id}>
                Con: {c.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {props.price > 0 ? (
        <div className="row g8">
          <input
            className="input"
            placeholder="Mã giảm giá"
            value={coupon}
            onChange={(e) => setCoupon(e.target.value.toUpperCase())}
            aria-label="Mã giảm giá"
            maxLength={24}
          />
          <button
            type="button"
            className="btn ghost sm"
            disabled={!coupon.trim() || check.busy}
            onClick={() => void check.run()}
          >
            Áp dụng
          </button>
        </div>
      ) : null}
      {quote ? (
        <div className="row between sm">
          <span className="muted">Giảm {vnd(quote.discount)}</span>
          <b>Còn {vnd(quote.total)}</b>
        </div>
      ) : null}
      <Alert>{check.error}</Alert>
      {blocked ? (
        <Alert kind="warn">
          Tài khoản học sinh dưới 16 tuổi cần phụ huynh liên kết trước khi tự mua. Phụ huynh có thể
          mua giúp từ tài khoản của mình.
        </Alert>
      ) : null}
      <button
        type="button"
        className="btn lg block"
        disabled={buy.busy || blocked}
        onClick={() => void buy.run()}
      >
        {buy.busy ? 'Đang tạo đơn...' : 'Mua khóa học'}
      </button>
      <Alert>{buy.error}</Alert>
    </div>
  );
}
