'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';
import { errorMessage } from '@/lib/errors';

function safeNext(next: string | null): string | null {
  // Only same-site relative paths (no open redirect).
  return next && /^\/(?!\/)[\w\-/.?=&%]*$/.test(next) ? next : null;
}

function homeFor(roles: string[]): string {
  if (roles.includes('admin') || roles.includes('finance')) return '/quan-tri';
  if (roles.includes('teacher') || roles.includes('editor')) return '/giao-vien';
  return '/hoc';
}

type LoginResult = { user: { roles: string[] } } | { mfaRequired: true; challengeId: string };

function LoginForm() {
  const sp = useSearchParams();
  const next = safeNext(sp.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<string | null>(sp.get('mfa'));
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [google, setGoogle] = useState(false);
  const oauthError = sp.get('loi');

  useEffect(() => {
    api<{ google: boolean }>('/auth/providers')
      .then((p) => setGoogle(p.google))
      .catch(() => undefined);
  }, []);

  const finish = (roles: string[]) => {
    window.location.href = next ?? homeFor(roles);
  };
  const login = useAction(async () => {
    const r = await api<LoginResult>('/auth/login', { body: { email, password } });
    if ('mfaRequired' in r) setChallenge(r.challengeId);
    else finish(r.user.roles);
  });
  const second = useAction(async () => {
    const r = await api<{ user: { roles: string[] } }>('/auth/login/mfa', {
      body: {
        challengeId: challenge,
        ...(useRecovery ? { recoveryCode: code.trim() } : { code: code.trim() }),
      },
    });
    finish(r.user.roles);
  });

  if (challenge) {
    return (
      <form
        className="col g16"
        onSubmit={(e) => {
          e.preventDefault();
          void second.run();
        }}
      >
        <div className="col g4">
          <h1 style={{ fontSize: 28 }}>Xác thực hai lớp</h1>
          <p className="muted sm">
            {useRecovery
              ? 'Nhập một mã khôi phục (mỗi mã dùng một lần).'
              : 'Nhập mã 6 số trong ứng dụng xác thực của bạn.'}
          </p>
        </div>
        <label className="field">
          <span className="lbl">{useRecovery ? 'Mã khôi phục' : 'Mã xác thực'}</span>
          <input
            className="input mono"
            inputMode={useRecovery ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            autoFocus
            required
            maxLength={useRecovery ? 20 : 6}
            value={code}
            onChange={(e) =>
              setCode(
                useRecovery ? e.target.value.toUpperCase() : e.target.value.replace(/\D/g, ''),
              )
            }
          />
        </label>
        <Alert>{second.error}</Alert>
        <button className="btn lg block" disabled={second.busy}>
          Xác nhận
        </button>
        <button
          type="button"
          className="linklike sm"
          onClick={() => (setUseRecovery(!useRecovery), setCode(''))}
        >
          {useRecovery ? 'Dùng mã từ ứng dụng' : 'Không có điện thoại? Dùng mã khôi phục'}
        </button>
      </form>
    );
  }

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
      {oauthError ? (
        <Alert>{errorMessage(oauthError === 'google' ? 'OAUTH_FAILED' : oauthError)}</Alert>
      ) : null}
      {google ? (
        <>
          <a
            className="btn ghost lg block"
            href={`/v1/auth/google/start${next ? `?next=${encodeURIComponent(next)}` : ''}`}
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#FFC107"
                d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
              />
              <path
                fill="#FF3D00"
                d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
              />
              <path
                fill="#4CAF50"
                d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
              />
              <path
                fill="#1976D2"
                d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
              />
            </svg>
            Đăng nhập bằng Google
          </a>
          <div className="row g8 xs muted" style={{ justifyContent: 'center' }}>
            hoặc dùng email
          </div>
        </>
      ) : null}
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
