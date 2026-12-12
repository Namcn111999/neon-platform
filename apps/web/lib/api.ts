import 'server-only';
import { cookies, headers } from 'next/headers';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Server-side GET to the API, forwarding the visitor's cookies. Returns null on 401/404. */
export async function apiGet<T>(
  path: string,
  opts: { revalidate?: number; anonymous?: boolean } = {},
): Promise<T | null> {
  const headerList: Record<string, string> = { accept: 'application/json' };
  if (!opts.anonymous) {
    const jar = await cookies();
    headerList.cookie = jar.toString();
    const h = await headers();
    const fwd = h.get('x-forwarded-for');
    if (fwd) headerList['x-forwarded-for'] = fwd;
  }
  const res = await fetch(`${API}/v1${path}`, {
    headers: headerList,
    ...(opts.anonymous && opts.revalidate !== undefined
      ? { next: { revalidate: opts.revalidate } }
      : { cache: 'no-store' }),
  });
  if (res.status === 401 || res.status === 404 || res.status === 403) return null;
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: { code?: string; message?: string };
    };
    throw new ApiError(
      res.status,
      body.error?.code ?? 'HTTP_ERROR',
      body.error?.message ?? res.statusText,
    );
  }
  return (await res.json()) as T;
}

export interface Me {
  id: string;
  email: string;
  displayName: string;
  grade: number | null;
  roles: string[];
  emailVerified: boolean;
  needsGuardianConsent: boolean;
  canPurchase: boolean;
  locale: 'vi' | 'en';
  mfaEnabled: boolean;
  mfaRequired: boolean;
  hasPassword: boolean;
}

export function getMe(): Promise<Me | null> {
  return apiGet<Me>('/me');
}

export const STAFF = ['teacher', 'editor', 'finance', 'admin', 'moderator'];
export const isStaff = (me: Me | null) => !!me?.roles.some((r) => STAFF.includes(r));
