import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Short lived access token (01-conventions.md: 15 minutes), HMAC-SHA256 signed, stored in an HttpOnly cookie. */
export interface AccessClaims {
  sub: string;
  sid: string;
  roles: string[];
  /** 2FA enabled on the account (BR-SEC-09). */
  mfa?: boolean;
  exp: number; // unix seconds
}

const b64 = (buf: Buffer | string) => Buffer.from(buf).toString('base64url');

export function signAccessToken(claims: AccessClaims, secret: string): string {
  const body = b64(JSON.stringify(claims));
  const sig = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyAccessToken(
  token: string,
  secret: string,
  now = Date.now(),
): AccessClaims | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', secret).update(body).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AccessClaims;
    if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now) return null;
    if (typeof claims.sub !== 'string' || !Array.isArray(claims.roles)) return null;
    return claims;
  } catch {
    return null;
  }
}

/** Opaque random token; only its SHA-256 is stored (BR-SEC-03, email tokens). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Short-lived signed URL parameters for media (BR-ACC-06), bound to the user. */
export function signMediaUrl(
  path: string,
  userId: string,
  expiresAt: number,
  secret: string,
): string {
  const sig = createHmac('sha256', secret)
    .update(`${path}|${userId}|${expiresAt}`)
    .digest('base64url');
  return `${path}?u=${userId}&exp=${expiresAt}&sig=${sig}`;
}

export function verifyMediaSignature(
  path: string,
  userId: string,
  expiresAt: number,
  sig: string,
  secret: string,
  now = Date.now(),
): boolean {
  if (!Number.isFinite(expiresAt) || expiresAt * 1000 <= now) return false;
  const expected = createHmac('sha256', secret).update(`${path}|${userId}|${expiresAt}`).digest();
  const given = Buffer.from(sig, 'base64url');
  return given.length === expected.length && timingSafeEqual(given, expected);
}
