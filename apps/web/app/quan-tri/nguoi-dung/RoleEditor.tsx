'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, useAction } from '@/components/ui';
import { api } from '@/lib/client';
import { ROLE_NAMES } from '@/lib/format';

export function RoleEditor({ userId, roles }: { userId: string; roles: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string[]>(roles);
  const [password, setPassword] = useState('');
  const save = useAction(async () => {
    await api(`/admin/users/${userId}/roles`, { method: 'PUT', body: { roles: sel, password } });
    setOpen(false);
    setPassword('');
    router.refresh();
  });
  if (!open) {
    return (
      <button type="button" className="btn ghost sm" onClick={() => setOpen(true)}>
        Sửa vai trò
      </button>
    );
  }
  return (
    <form
      className="col g8 action-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save.run();
      }}
    >
      <div className="row g8 wrap">
        {Object.entries(ROLE_NAMES).map(([r, n]) => (
          <label key={r} className="row g4 sm">
            <input
              type="checkbox"
              checked={sel.includes(r)}
              onChange={(e) => setSel(e.target.checked ? [...sel, r] : sel.filter((x) => x !== r))}
            />
            {n}
          </label>
        ))}
      </div>
      <input
        className="input"
        type="password"
        placeholder="Mật khẩu của bạn"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="current-password"
      />
      <div className="row g8">
        <button className="btn sm" disabled={save.busy}>
          Lưu
        </button>
        <button type="button" className="btn plain sm" onClick={() => setOpen(false)}>
          Hủy
        </button>
      </div>
      <Alert>{save.error}</Alert>
    </form>
  );
}
