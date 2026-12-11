'use client';

import { useState } from 'react';
import { ClientApiError } from '@/lib/client';

/** Small form helpers shared by client pages. */
export function useAction<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const run = async (...args: A) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await fn(...args);
      return true;
    } catch (e) {
      setError(
        e instanceof ClientApiError ? e.message : 'Không kết nối được máy chủ, vui lòng thử lại.',
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, done, setDone, setError, run };
}

export function Alert({
  kind = 'err',
  children,
}: {
  kind?: 'err' | 'ok' | 'warn' | 'info';
  children: React.ReactNode;
}) {
  if (!children) return null;
  const icon = { err: 'alert', ok: 'check', warn: 'alert', info: 'alert' }[kind];
  return (
    <div className={`callout c-${kind}`} role={kind === 'err' ? 'alert' : 'status'}>
      <span className={`ic ic-${icon} sm`} />
      <div className="sm">{children}</div>
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span className="lbl">{label}</span>
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </label>
  );
}
