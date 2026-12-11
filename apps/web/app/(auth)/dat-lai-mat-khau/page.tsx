'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';

function Reset() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [done, setDone] = useState(false);
  const reset = useAction(async () => {
    await api('/auth/reset-password', { body: { token, password } });
    setDone(true);
  });
  if (done) {
    return (
      <div className="col g12">
        <Alert kind="ok">Đã đặt mật khẩu mới. Các thiết bị khác đã được đăng xuất.</Alert>
        <Link className="btn block" href="/dang-nhap">
          Đăng nhập
        </Link>
      </div>
    );
  }
  return (
    <form
      className="col g16"
      onSubmit={(e) => {
        e.preventDefault();
        if (password !== again) return reset.setError('Hai mật khẩu chưa khớp.');
        void reset.run();
      }}
    >
      <h1 style={{ fontSize: 26 }}>Đặt mật khẩu mới</h1>
      <label className="field">
        <span className="lbl">Mật khẩu mới</span>
        <input
          className="input"
          type="password"
          minLength={8}
          maxLength={128}
          required
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <label className="field">
        <span className="lbl">Nhập lại</span>
        <input
          className="input"
          type="password"
          minLength={8}
          maxLength={128}
          required
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
        />
      </label>
      <Alert>{reset.error}</Alert>
      <button className="btn lg block" disabled={reset.busy}>
        Lưu mật khẩu
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <Reset />
    </Suspense>
  );
}
