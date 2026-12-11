import { NextRequest, NextResponse } from 'next/server';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

/**
 * Transparent session refresh (BR-SEC-03): when the 15 minute access cookie is gone but a refresh
 * cookie exists, rotate it before server components render, so pages never flash "signed out".
 */
export async function middleware(req: NextRequest) {
  if (req.cookies.get('neon_at') || !req.cookies.get('neon_rt')) return NextResponse.next();
  try {
    const res = await fetch(`${API}/v1/auth/refresh`, {
      method: 'POST',
      headers: {
        cookie: req.headers.get('cookie') ?? '',
        'x-forwarded-for': req.headers.get('x-forwarded-for') ?? '',
      },
      cache: 'no-store',
    });
    const setCookies = res.headers.getSetCookie();
    if (setCookies.length === 0) return NextResponse.next();
    // Pass the new cookies to this render and to the browser.
    const jar = new Map(req.cookies.getAll().map((c) => [c.name, c.value]));
    for (const sc of setCookies) {
      const [pair] = sc.split(';');
      const eq = pair!.indexOf('=');
      const name = pair!.slice(0, eq).trim();
      const value = pair!.slice(eq + 1).trim();
      if (value) jar.set(name, decodeURIComponent(value));
      else jar.delete(name);
    }
    const headers = new Headers(req.headers);
    headers.set('cookie', [...jar].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; '));
    const next = NextResponse.next({ request: { headers } });
    for (const sc of setCookies) next.headers.append('set-cookie', sc);
    return next;
  } catch {
    return NextResponse.next();
  }
}

export const config = {
  matcher: ['/((?!_next/|v1/|api/|icon.svg|robots.txt|sitemap.xml|demo/).*)'],
};
