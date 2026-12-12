'use client';

import { useEffect, useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';

/** PAY-03: pay the same order through a gateway instead of the bank QR (only configured gateways are listed). */
export function GatewayChooser({ code }: { code: string }) {
  const [methods, setMethods] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    api<{ id: string; name: string }[]>('/payments/methods')
      .then((m) => setMethods(m.filter((x) => x.id !== 'bank_qr')))
      .catch(() => undefined);
  }, []);
  const pay = useAction(async (provider: string) => {
    const r = await api<{ checkoutUrl: string }>(`/orders/${code}/pay`, { body: { provider } });
    window.location.href = r.checkoutUrl;
  });
  if (methods.length === 0) return null;
  return (
    <div className="card col g12" style={{ marginBottom: 20 }}>
      <h3>Hoặc thanh toán qua cổng</h3>
      <div className="row g8 wrap">
        {methods.map((m) => (
          <button
            key={m.id}
            type="button"
            className="btn ghost"
            disabled={pay.busy}
            onClick={() => void pay.run(m.id)}
          >
            {m.name}
          </button>
        ))}
      </div>
      <span className="xs muted">
        Quyền học chỉ được mở sau khi cổng thanh toán xác nhận với hệ thống, không dựa vào trang trả
        về.
      </span>
      <Alert>{pay.error}</Alert>
    </div>
  );
}
