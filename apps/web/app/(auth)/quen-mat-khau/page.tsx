'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const send = useAction(async () => {
    await api('/auth/forgot-password', { body: { email } });
    setSent(true);
  });
  return (
    <form
      className="col g16"
      onSubmit={(e) => {
        e.preventDefault();
        void send.run();
      }}
    >
      <h1 style={{ fontSize: 26 }}>Quên mật khẩu</h1>
      {sent ? (
        // BR-SEC-10: the same message whether or not the email exists.
        <Alert kind="ok">
          Nếu email có tài khoản, chúng tôi đã gửi liên kết đặt lại mật khẩu (hết hạn sau 1 giờ).
        </Alert>
      ) : (
        <>
          <label className="field">
            <span className="lbl">Email đã đăng ký</span>
            <input
              className="input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <Alert>{send.error}</Alert>
          <button className="btn lg block" disabled={send.busy}>
            Gửi liên kết
          </button>
        </>
      )}
      <Link className="sm" href="/dang-nhap">
        ← Quay lại đăng nhập
      </Link>
    </form>
  );
}
