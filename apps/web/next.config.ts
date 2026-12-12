import path from 'node:path';
import type { NextConfig } from 'next';

const apiInternal = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

// Third-party origins the browser talks to directly (read at build time):
// Bunny Stream TUS uploads + HLS from the pull zone (LRN-01), and the S3 bucket for
// presigned PDF upload/view (DOC-02, LRN-04). CSP_EXTRA_ORIGINS adds e.g. the S3 endpoint
// or a custom CDN hostname, space separated.
const extraOrigins = (process.env.CSP_EXTRA_ORIGINS ?? '')
  .split(/\s+/)
  .filter((o) => /^https:\/\/[a-z0-9.*-]+(:\d+)?$/i.test(o));
const mediaOrigins = ['https://*.b-cdn.net', ...extraOrigins].join(' ');
const connectOrigins = ['https://video.bunnycdn.com', 'https://*.b-cdn.net', ...extraOrigins].join(
  ' ',
);

// Baseline security headers (05-validation-security.md, BR-SEC-13).
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      // Next.js inline bootstrap scripts; tighten to nonces when the CSP middleware lands.
      "script-src 'self' 'unsafe-inline'" +
        (process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''),
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data:",
      `media-src 'self' blob: ${mediaOrigins}`,
      `connect-src 'self' ${connectOrigins}`,
      `frame-src 'self' ${extraOrigins.join(' ')}`.trim(),
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "object-src 'none'",
    ].join('; '),
  },
];

const config: NextConfig = {
  output: 'standalone',
  // Monorepo: trace from the repo root so the standalone server is at apps/web/server.js.
  outputFileTracingRoot: path.join(__dirname, '../../'),
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@neon/shared'],
  // Web and API share one origin (ADR-11): the browser calls /v1/* here and cookies stay first-party.
  async rewrites() {
    return [{ source: '/v1/:path*', destination: `${apiInternal}/v1/:path*` }];
  },
  async headers() {
    // /v1/* is the API (proxied here in development); it sets its own headers, e.g. the
    // same-origin frame permission for the PDF viewer.
    return [{ source: '/((?!v1/).*)', headers: securityHeaders }];
  },
};

export default config;
