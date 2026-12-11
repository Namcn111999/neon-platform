'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';

function safeNext(next: string | null): string | null {
  // Only same-site relative paths (no open redirect).
  return next && /^\/(?!\/)[\w\-/.?=&%]*$/.test(next) ? next : null;
}

function LoginForm() {
  const sp = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useAction(async () => {
    const r = await api<{ user: { roles: string[] } }>('/auth/login', {
      body: { email, password },
    });
    const roles = r.user.roles;
    const home =
      roles.includes('admin') || roles.includes('finance')
        ? '/quan-tri'
        : roles.includes('teacher') || roles.includes('editor')
          ? '/giao-vien'
          : '/hoc';
    window.location.href = safeNext(sp.get('next')) ?? home;
  });
  return (
    <form
      className="col g16"
      onSubmit={(e) => {
        e.preventDefault();
        void login.run();
      }}
    >
      <div className="col g4">
        <h1 style={{ fontSize: 28 }}>Đăng nhập</h1>
        <p className="muted sm">
          Chưa có tài khoản? <Link href="/dang-ky">Đăng ký</Link>
        </p>
      </div>
      <label className="field">
        <span className="lbl">Email</span>
        <input
          className="input"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className="field">
        <span className="lbl">Mật khẩu</span>
        <input
          className="input"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <Alert>{login.error}</Alert>
      <button className="btn lg block" disabled={login.busy}>
        {login.busy ? 'Đang đăng nhập...' : 'Đăng nhập'}
      </button>
      <Link className="sm" href="/quen-mat-khau">
        Quên mật khẩu?
      </Link>
    </form>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
