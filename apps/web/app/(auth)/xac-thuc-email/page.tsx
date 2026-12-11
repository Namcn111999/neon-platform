'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui';
import { api, ClientApiError } from '@/lib/client';

function Verify() {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<'working' | 'ok' | 'error'>('working');
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return; // single-use token: never post twice (StrictMode)
    started.current = true;
    api('/auth/verify-email', { body: { token } })
      .then(() => setState('ok'))
      .catch((e) => {
        setState('error');
        setError(e instanceof ClientApiError ? e.message : 'Không xác nhận được.');
      });
  }, [token]);
  return (
    <div className="col g12">
      <h1 style={{ fontSize: 26 }}>Xác nhận email</h1>
      {state === 'working' ? <p className="muted">Đang xác nhận...</p> : null}
      {state === 'ok' ? (
        <Alert kind="ok">Email đã được xác nhận. Bạn có thể mua khóa học.</Alert>
      ) : null}
      <Alert>{error}</Alert>
      <Link className="btn block" href="/dang-nhap">
        Đăng nhập
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <Verify />
    </Suspense>
  );
}
