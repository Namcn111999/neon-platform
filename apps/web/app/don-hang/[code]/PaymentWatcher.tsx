'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn ghost sm"
      onClick={async () => {
        await navigator.clipboard?.writeText(text).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? 'Đã chép' : 'Sao chép'}
    </button>
  );
}

/**
 * Polls the order status while waiting (PAY-14: "tự cập nhật khi tiền về"). The result is decided by the
 * bank webhook on the server (BR-PAY-05); this only refreshes the page.
 */
export function PaymentWatcher({
  code,
  status,
  expiresAt,
  waiting,
}: {
  code: string;
  status: string;
  expiresAt: string;
  waiting: boolean;
}) {
  const router = useRouter();
  const [left, setLeft] = useState(() => Math.max(0, new Date(expiresAt).getTime() - Date.now()));
  const cancel = useAction(async () => {
    await api(`/orders/${code}/cancel`, { method: 'POST' });
    router.refresh();
  });

  useEffect(() => {
    const t = setInterval(
      () => setLeft(Math.max(0, new Date(expiresAt).getTime() - Date.now())),
      1000,
    );
    return () => clearInterval(t);
  }, [expiresAt]);

  useEffect(() => {
    if (!waiting) return;
    let last = status;
    const poll = setInterval(async () => {
      if (document.hidden) return;
      try {
        const s = await api<{ status: string; amountDue: number }>(`/payments/${code}/status`);
        if (s.status !== last) {
          last = s.status;
          router.refresh();
        }
      } catch {
        /* transient network error: keep polling */
      }
    }, 4000);
    return () => clearInterval(poll);
  }, [code, status, waiting, router]);

  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000);
  return (
    <div className="col g8" style={{ width: '100%' }}>
      {status === 'pending' ? (
        <div
          className={`callout ${left < 5 * 60000 ? 'c-warn' : 'c-info'}`}
          style={{ textAlign: 'left' }}
        >
          <span className="ic ic-clock sm" />
          <div className="sm">
            {left > 0 ? (
              <>
                Đơn được giữ trong <b className="num">{`${mm}:${String(ss).padStart(2, '0')}`}</b>.
                Trang tự cập nhật khi tiền về.
              </>
            ) : (
              'Hết thời gian giữ đơn. Nếu bạn đã chuyển tiền, hệ thống vẫn ghi nhận và xử lý.'
            )}
          </div>
        </div>
      ) : (
        <div className="callout c-info sm" style={{ textAlign: 'left' }}>
          <span className="ic ic-refresh sm" />
          <div>Đang chờ phần tiền còn lại. Trang tự cập nhật khi tiền về.</div>
        </div>
      )}
      {status === 'pending' ? (
        <button
          type="button"
          className="btn plain sm"
          disabled={cancel.busy}
          onClick={() => void cancel.run()}
        >
          Hủy đơn
        </button>
      ) : null}
      <Alert>{cancel.error}</Alert>
    </div>
  );
}
