'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';

export default function SignupPage() {
  const [form, setForm] = useState({
    displayName: '',
    email: '',
    password: '',
    role: 'student' as 'student' | 'parent',
    birthDate: '',
    grade: '',
  });
  const [sent, setSent] = useState(false);
  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm({ ...form, [k]: e.target.value });
  const signup = useAction(async () => {
    await api('/auth/register', {
      body: {
        email: form.email,
        password: form.password,
        displayName: form.displayName,
        role: form.role,
        ...(form.role === 'student' && form.birthDate ? { birthDate: form.birthDate } : {}),
        ...(form.role === 'student' && form.grade ? { grade: Number(form.grade) } : {}),
      },
    });
    setSent(true);
  });

  if (sent) {
    return (
      <div className="col g12">
        <h1 style={{ fontSize: 26 }}>Kiểm tra hộp thư</h1>
        <p className="muted">
          Nếu email hợp lệ, chúng tôi đã gửi liên kết xác nhận tới <b>{form.email}</b>. Liên kết có
          hạn 48 giờ.
        </p>
        <Link className="btn block" href="/dang-nhap">
          Đến trang đăng nhập
        </Link>
      </div>
    );
  }
  return (
    <form
      className="col g16"
      onSubmit={(e) => {
        e.preventDefault();
        void signup.run();
      }}
    >
      <div className="col g4">
        <h1 style={{ fontSize: 28 }}>Tạo tài khoản</h1>
        <p className="muted sm">
          Đã có tài khoản? <Link href="/dang-nhap">Đăng nhập</Link>
        </p>
      </div>
      <div className="row g8" role="radiogroup" aria-label="Bạn là">
        {(
          [
            ['student', 'Học sinh'],
            ['parent', 'Phụ huynh'],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={form.role === v}
            className={`chip${form.role === v ? ' on' : ''}`}
            onClick={() => setForm({ ...form, role: v })}
          >
            {l}
          </button>
        ))}
      </div>
      <label className="field">
        <span className="lbl">Họ và tên</span>
        <input
          className="input"
          required
          minLength={2}
          maxLength={60}
          autoComplete="name"
          value={form.displayName}
          onChange={set('displayName')}
        />
      </label>
      <label className="field">
        <span className="lbl">Email</span>
        <input
          className="input"
          type="email"
          required
          autoComplete="email"
          value={form.email}
          onChange={set('email')}
        />
      </label>
      <label className="field">
        <span className="lbl">Mật khẩu</span>
        <input
          className="input"
          type="password"
          required
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
        />
        <span className="hint">Ít nhất 8 ký tự.</span>
      </label>
      {form.role === 'student' ? (
        <div className="row g12 wrap">
          <label className="field grow">
            <span className="lbl">Ngày sinh</span>
            <input
              className="input"
              type="date"
              value={form.birthDate}
              onChange={set('birthDate')}
              max={new Date().toISOString().slice(0, 10)}
            />
          </label>
          <label className="field grow">
            <span className="lbl">Lớp</span>
            <select className="input" value={form.grade} onChange={set('grade')}>
              <option value="">Chọn lớp</option>
              {[6, 7, 8, 9, 10, 11, 12].map((g) => (
                <option key={g} value={g}>
                  Lớp {g}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      {form.role === 'student' ? (
        <p className="xs muted">
          Học sinh dưới 16 tuổi cần phụ huynh liên kết tài khoản trước khi tự mua khóa học.
        </p>
      ) : null}
      <Alert>{signup.error}</Alert>
      <button className="btn lg block" disabled={signup.busy}>
        {signup.busy ? 'Đang tạo...' : 'Tạo tài khoản'}
      </button>
    </form>
  );
}
