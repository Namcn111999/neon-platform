'use client';

import { api } from '@/lib/client';

export function LogoutButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      className={className ?? 'linklike'}
      onClick={async () => {
        await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
        window.location.href = '/';
      }}
    >
      Đăng xuất
    </button>
  );
}
