'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';
import { dateTime } from '@/lib/format';

export function ProfileForm({ displayName, grade }: { displayName: string; grade: number | null }) {
  const router = useRouter();
  const [name, setName] = useState(displayName);
  const [g, setG] = useState(grade ? String(grade) : '');
  const save = useAction(async () => {
    await api('/me', { method: 'PATCH', body: { displayName: name, grade: g ? Number(g) : null } });
    save.setDone('Đã lưu.');
    router.refresh();
  });
  return (
    <form
      className="col g12"
      onSubmit={(e) => {
        e.preventDefault();
        void save.run();
      }}
    >
      <label className="field">
        <span className="lbl">Họ và tên</span>
        <input
          className="input"
          value={name}
          minLength={2}
          maxLength={60}
          required
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="field">
        <span className="lbl">Lớp</span>
        <select className="input" value={g} onChange={(e) => setG(e.target.value)}>
          <option value="">Không chọn</option>
          {[6, 7, 8, 9, 10, 11, 12].map((x) => (
            <option key={x} value={x}>
              Lớp {x}
            </option>
          ))}
        </select>
      </label>
      <Alert>{save.error}</Alert>
      <Alert kind="ok">{save.done}</Alert>
      <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={save.busy}>
        Lưu
      </button>
    </form>
  );
}

export function PasswordForm() {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const save = useAction(async () => {
    await api('/me/password', { body: { currentPassword: cur, newPassword: next } });
    setCur('');
    setNext('');
    save.setDone('Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.');
  });
  return (
    <form
      className="col g12"
      onSubmit={(e) => {
        e.preventDefault();
        void save.run();
      }}
    >
      <label className="field">
        <span className="lbl">Mật khẩu hiện tại</span>
        <input
          className="input"
          type="password"
          autoComplete="current-password"
          required
          value={cur}
          onChange={(e) => setCur(e.target.value)}
        />
      </label>
      <label className="field">
        <span className="lbl">Mật khẩu mới</span>
        <input
          className="input"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
      </label>
      <Alert>{save.error}</Alert>
      <Alert kind="ok">{save.done}</Alert>
      <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={save.busy}>
        Đổi mật khẩu
      </button>
    </form>
  );
}

export function SessionList({
  sessions,
}: {
  sessions: {
    id: string;
    deviceLabel: string | null;
    ip: string | null;
    createdAt: string;
    current: boolean;
  }[];
}) {
  const router = useRouter();
  const revoke = useAction(async (id: string) => {
    await api(`/me/sessions/${id}`, { method: 'DELETE' });
    router.refresh();
  });
  return (
    <div className="col g8">
      {sessions.map((s) => (
        <div
          key={s.id}
          className="row between g12"
          style={{ borderBottom: '1px solid var(--line)', paddingBottom: 8 }}
        >
          <div className="col g4" style={{ minWidth: 0 }}>
            <span
              className="sm b"
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: 260,
              }}
            >
              {(s.deviceLabel ?? 'Thiết bị không rõ').slice(0, 60)}
            </span>
            <span className="xs muted">
              {s.ip ?? ''} · {dateTime(s.createdAt)}
            </span>
          </div>
          {s.current ? (
            <span className="badge b-ok">Thiết bị này</span>
          ) : (
            <button
              type="button"
              className="btn dangerg sm"
              disabled={revoke.busy}
              onClick={() => void revoke.run(s.id)}
            >
              Đăng xuất
            </button>
          )}
        </div>
      ))}
      <Alert>{revoke.error}</Alert>
    </div>
  );
}

type Link = { id: string; name: string; status: string };

export function FamilyPanel({
  isParent,
  isStudent,
  kids,
  parents,
}: {
  isParent: boolean;
  isStudent: boolean;
  kids: Link[];
  parents: Link[];
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const invite = useAction(async () => {
    const r = await api<{ code: string }>('/family-links/invite', { body: { childEmail: email } });
    invite.setDone(
      `Đã gửi lời mời nếu email là tài khoản học sinh. Mã xác nhận: ${r.code} (con nhập mã này ở trang Tài khoản).`,
    );
    router.refresh();
  });
  const accept = useAction(async () => {
    await api('/family-links/accept', { body: { code } });
    accept.setDone('Đã liên kết với phụ huynh.');
    router.refresh();
  });
  const revoke = useAction(async (id: string) => {
    await api(`/family-links/${id}`, { method: 'DELETE' });
    router.refresh();
  });
  const list = [
    ...kids.map((k) => ({ ...k, rel: 'Con' })),
    ...parents.map((p) => ({ ...p, rel: 'Phụ huynh' })),
  ];
  return (
    <div className="col g12">
      {list.length > 0 ? (
        list.map((l) => (
          <div key={l.id} className="row between g8">
            <span>
              {l.rel}: <b>{l.name}</b>{' '}
              {l.status === 'invited' ? <span className="badge b-warn">Chờ xác nhận</span> : null}
            </span>
            <button type="button" className="btn plain sm" onClick={() => void revoke.run(l.id)}>
              Hủy liên kết
            </button>
          </div>
        ))
      ) : (
        <p className="sm muted">Chưa có liên kết gia đình.</p>
      )}
      {isParent ? (
        <form
          className="col g8"
          onSubmit={(e) => {
            e.preventDefault();
            void invite.run();
          }}
        >
          <label className="field">
            <span className="lbl">Mời con liên kết (email tài khoản học sinh)</span>
            <input
              className="input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <button
            className="btn ghost sm"
            style={{ alignSelf: 'flex-start' }}
            disabled={invite.busy}
          >
            Gửi lời mời
          </button>
          <Alert>{invite.error}</Alert>
          <Alert kind="ok">{invite.done}</Alert>
        </form>
      ) : null}
      {isStudent ? (
        <form
          className="col g8"
          onSubmit={(e) => {
            e.preventDefault();
            void accept.run();
          }}
        >
          <label className="field">
            <span className="lbl">Nhập mã phụ huynh gửi</span>
            <input
              className="input mono"
              required
              minLength={6}
              maxLength={12}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </label>
          <button
            className="btn ghost sm"
            style={{ alignSelf: 'flex-start' }}
            disabled={accept.busy}
          >
            Xác nhận liên kết
          </button>
          <Alert>{accept.error}</Alert>
          <Alert kind="ok">{accept.done}</Alert>
        </form>
      ) : null}
      <Alert>{revoke.error}</Alert>
    </div>
  );
}

/** BR-SEC-09: TOTP setup with QR, confirmation code and one-time recovery codes. */
export function MfaPanel({ enabled, required }: { enabled: boolean; required: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<'idle' | 'setup' | 'codes' | 'disable'>('idle');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const start = useAction(async () => {
    const r = await api<{ otpauthUri: string; secret: string }>('/me/mfa/setup', {
      body: { password },
    });
    const QR = (await import('qrcode')).default;
    setSetup({ qr: await QR.toDataURL(r.otpauthUri, { margin: 1, width: 220 }), secret: r.secret });
    setPassword('');
    setStep('setup');
  });
  const enable = useAction(async () => {
    const r = await api<{ recoveryCodes: string[] }>('/me/mfa/enable', { body: { code } });
    setCodes(r.recoveryCodes);
    setCode('');
    setStep('codes');
    // Refresh the session so the new access token carries the 2FA flag.
    // Through the client helper so the CSRF header is sent (the refresh route requires it).
    await api('/auth/refresh', { method: 'POST' });
  });
  const disable = useAction(async () => {
    await api('/me/mfa/disable', { body: { password, code } });
    setStep('idle');
    setPassword('');
    setCode('');
    // Through the client helper so the CSRF header is sent (the refresh route requires it).
    await api('/auth/refresh', { method: 'POST' });
    router.refresh();
  });

  if (step === 'codes') {
    return (
      <div className="col g12">
        <Alert kind="ok">Đã bật xác thực hai lớp.</Alert>
        <p className="sm">
          Lưu 10 mã khôi phục này ở nơi an toàn. Mỗi mã dùng được một lần khi bạn mất điện thoại. Mã
          chỉ hiện một lần.
        </p>
        <pre className="mono card flat" style={{ padding: 12, columns: 2, margin: 0 }}>
          {codes.join('\n')}
        </pre>
        <button
          type="button"
          className="btn"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => (setStep('idle'), router.refresh())}
        >
          Tôi đã lưu các mã
        </button>
      </div>
    );
  }
  if (enabled) {
    return step === 'disable' ? (
      <form
        className="col g8"
        onSubmit={(e) => {
          e.preventDefault();
          void disable.run();
        }}
      >
        <input
          className="input"
          type="password"
          placeholder="Mật khẩu"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <input
          className="input mono"
          inputMode="numeric"
          placeholder="Mã 6 số"
          required
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
        <div className="row g8">
          <button className="btn danger sm" disabled={disable.busy}>
            Tắt 2FA
          </button>
          <button type="button" className="btn plain sm" onClick={() => setStep('idle')}>
            Hủy
          </button>
        </div>
        <Alert>{disable.error}</Alert>
      </form>
    ) : (
      <div className="col g8">
        <span className="badge b-ok" style={{ alignSelf: 'flex-start' }}>
          Đang bật
        </span>
        {required ? (
          <p className="xs muted">
            Vai trò của bạn bắt buộc 2FA, tắt đi sẽ khóa các chức năng quản trị.
          </p>
        ) : null}
        <button
          type="button"
          className="btn ghost sm"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setStep('disable')}
        >
          Tắt xác thực hai lớp
        </button>
      </div>
    );
  }
  if (step === 'setup' && setup) {
    return (
      <form
        className="col g12"
        onSubmit={(e) => {
          e.preventDefault();
          void enable.run();
        }}
      >
        <p className="sm">
          1. Quét mã bằng Google Authenticator, Microsoft Authenticator hoặc ứng dụng tương tự.
        </p>
        <img
          src={setup.qr}
          alt="Mã QR cài đặt xác thực hai lớp"
          width={180}
          height={180}
          style={{ border: '1px solid var(--line)', borderRadius: 12 }}
        />
        <p className="xs muted">
          Không quét được? Nhập khóa: <span className="mono">{setup.secret}</span>
        </p>
        <label className="field">
          <span className="lbl">2. Nhập mã 6 số đang hiện</span>
          <input
            className="input mono"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </label>
        <Alert>{enable.error}</Alert>
        <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={enable.busy}>
          Bật xác thực hai lớp
        </button>
      </form>
    );
  }
  return (
    <form
      className="col g8"
      onSubmit={(e) => {
        e.preventDefault();
        void start.run();
      }}
    >
      {required ? (
        <Alert kind="warn">
          Tài khoản quản trị, kế toán, biên tập bắt buộc bật xác thực hai lớp.
        </Alert>
      ) : (
        <p className="sm muted">Thêm một lớp bảo vệ: ngoài mật khẩu, cần mã từ điện thoại.</p>
      )}
      <input
        className="input"
        type="password"
        placeholder="Nhập mật khẩu để bắt đầu"
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <button className="btn sm" style={{ alignSelf: 'flex-start' }} disabled={start.busy}>
        Bật xác thực hai lớp
      </button>
      <Alert>{start.error}</Alert>
    </form>
  );
}
