'use client';

import { errorMessage } from './errors';

export class ClientApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: Record<string, unknown>,
  ) {
    super(errorMessage(code, details));
  }
}

function csrf(): string {
  const m = /(?:^|;\s*)neon_csrf=([^;]+)/.exec(document.cookie);
  return m ? decodeURIComponent(m[1]!) : '';
}

/**
 * Browser call to the API on the same origin (/v1 is proxied by Next).
 * Sends the CSRF header on writes; on 401 refreshes the session once and retries.
 */
export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown; idempotencyKey?: string } = {},
  retried = false,
): Promise<T> {
  const method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET') headers['x-csrf-token'] = csrf();
  if (init.idempotencyKey) headers['idempotency-key'] = init.idempotencyKey;
  const res = await fetch(`/v1${path}`, {
    method,
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: 'same-origin',
  });
  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    const r = await fetch('/v1/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'x-csrf-token': csrf() },
    });
    if (r.ok) return api<T>(path, init, true);
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as {
    error?: { code: string; details?: Record<string, unknown> };
  };
  if (!res.ok)
    throw new ClientApiError(
      res.status,
      data.error?.code ?? 'HTTP_ERROR',
      data.error?.details ?? {},
    );
  return data as T;
}

export function newKey(): string {
  return crypto.randomUUID();
}
