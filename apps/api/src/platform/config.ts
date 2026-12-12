/** Typed, validated environment configuration. Fails fast on boot when required values are missing. */
export type AppEnv = 'development' | 'staging' | 'production';

export interface VnpayConfig {
  tmnCode: string;
  hashSecret: string;
  payUrl: string;
  /** querydr/refund API. Empty = same host as payUrl (true for the sandbox; VNPay gives the live URL). */
  apiUrl: string;
}
export interface MomoConfig {
  partnerCode: string;
  accessKey: string;
  secretKey: string;
  endpoint: string;
}
export interface PayosConfig {
  clientId: string;
  apiKey: string;
  checksumKey: string;
  endpoint: string;
}
export interface BunnyConfig {
  libraryId: string;
  apiKey: string;
  /** Library Read-Only API key: Bunny signs webhooks with it. */
  webhookSecret: string;
  /** Pull zone host serving HLS, e.g. vz-xxxx.b-cdn.net */
  cdnHost: string;
  /** Pull zone token authentication key. */
  cdnTokenKey: string;
}
export interface S3Config {
  endpoint: string | null;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}
export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
}

export interface AppConfig {
  env: AppEnv;
  port: number;
  databaseUrl: string;
  redisUrl: string;
  webOrigins: string[];
  webUrl: string;
  logLevel: string;
  version: string;
  authSecret: string;
  /** Key for encrypting 2FA secrets at rest (falls back to a key derived from AUTH_SECRET). */
  mfaEncKey: string;
  /** BR-SEC-09: staff roles must have 2FA before using staff APIs. On by default in production. */
  requireStaffMfa: boolean;
  cookieSecure: boolean;
  mediaDir: string;
  storageDir: string;
  sepayWebhookSecret: string | null;
  sepayApiKey: string | null;
  /** Staging/demo only: lets finance simulate an incoming transfer. Never enabled in production. */
  bankSimulator: boolean;
  vnpay: VnpayConfig | null;
  momo: MomoConfig | null;
  payos: PayosConfig | null;
  bunny: BunnyConfig | null;
  s3: S3Config | null;
  google: GoogleConfig | null;
}

/** All-or-nothing groups: a half configured integration is a deployment mistake, so fail on boot. */
function group<T>(
  env: NodeJS.ProcessEnv,
  name: string,
  keys: Record<keyof T, string>,
  defaults: Partial<Record<keyof T, string>> = {},
): T | null {
  const entries = Object.entries(keys) as [keyof T, string][];
  const required = entries.filter(([k]) => defaults[k] === undefined);
  const present = required.filter(([, envKey]) => !!env[envKey]);
  if (present.length === 0) return null;
  if (present.length !== required.length) {
    const missing = required.filter(([, envKey]) => !env[envKey]).map(([, e]) => e);
    throw new Error(`${name} is partially configured; missing ${missing.join(', ')}`);
  }
  return Object.fromEntries(entries.map(([k, envKey]) => [k, env[envKey] || defaults[k]])) as T;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const missing = ['DATABASE_URL', 'REDIS_URL'].filter((k) => !env[k]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
  const appEnv = (env.APP_ENV ?? 'development') as AppEnv;
  if (!['development', 'staging', 'production'].includes(appEnv)) {
    throw new Error('APP_ENV must be development, staging or production');
  }
  const authSecret =
    env.AUTH_SECRET ??
    (appEnv === 'development' ? 'dev-only-secret-change-me-0123456789abcdef' : '');
  if (authSecret.length < 32) throw new Error('AUTH_SECRET must be at least 32 characters');
  const port = Number(env.API_PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0) throw new Error('API_PORT must be a positive integer');
  const bankSimulator = env.BANK_SIMULATOR === 'true';
  if (bankSimulator && appEnv === 'production') {
    throw new Error('BANK_SIMULATOR must not be enabled in production');
  }
  const production = appEnv === 'production';
  const s3 = group<Omit<S3Config, 'forcePathStyle' | 'endpoint'> & { endpoint: string }>(
    env,
    'S3 storage',
    {
      endpoint: 'S3_ENDPOINT',
      region: 'S3_REGION',
      bucket: 'S3_BUCKET',
      accessKeyId: 'S3_ACCESS_KEY_ID',
      secretAccessKey: 'S3_SECRET_ACCESS_KEY',
    },
    { endpoint: '', region: 'auto' },
  );
  return {
    env: appEnv,
    port,
    databaseUrl: env.DATABASE_URL as string,
    redisUrl: env.REDIS_URL as string,
    webOrigins: (env.WEB_ORIGINS ?? 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    webUrl: env.WEB_URL ?? 'http://localhost:3000',
    logLevel: env.LOG_LEVEL ?? 'info',
    version: env.APP_VERSION ?? '0.0.0',
    authSecret,
    mfaEncKey: env.MFA_ENC_KEY ?? '',
    requireStaffMfa: env.REQUIRE_STAFF_MFA ? env.REQUIRE_STAFF_MFA === 'true' : production,
    cookieSecure: appEnv !== 'development',
    mediaDir: env.MEDIA_DIR ?? 'media',
    storageDir: env.STORAGE_DIR ?? 'storage',
    sepayWebhookSecret: env.SEPAY_WEBHOOK_SECRET || null,
    sepayApiKey: env.SEPAY_API_KEY || null,
    bankSimulator,
    vnpay: group<VnpayConfig>(
      env,
      'VNPay',
      {
        tmnCode: 'VNPAY_TMN_CODE',
        hashSecret: 'VNPAY_HASH_SECRET',
        payUrl: 'VNPAY_PAY_URL',
        apiUrl: 'VNPAY_API_URL',
      },
      { payUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html', apiUrl: '' },
    ),
    momo: group<MomoConfig>(
      env,
      'MoMo',
      {
        partnerCode: 'MOMO_PARTNER_CODE',
        accessKey: 'MOMO_ACCESS_KEY',
        secretKey: 'MOMO_SECRET_KEY',
        endpoint: 'MOMO_ENDPOINT',
      },
      { endpoint: 'https://test-payment.momo.vn' },
    ),
    payos: group<PayosConfig>(
      env,
      'PayOS',
      {
        clientId: 'PAYOS_CLIENT_ID',
        apiKey: 'PAYOS_API_KEY',
        checksumKey: 'PAYOS_CHECKSUM_KEY',
        endpoint: 'PAYOS_ENDPOINT',
      },
      { endpoint: 'https://api-merchant.payos.vn' },
    ),
    bunny: group<BunnyConfig>(env, 'Bunny Stream', {
      libraryId: 'BUNNY_LIBRARY_ID',
      apiKey: 'BUNNY_API_KEY',
      webhookSecret: 'BUNNY_WEBHOOK_SECRET',
      cdnHost: 'BUNNY_CDN_HOST',
      cdnTokenKey: 'BUNNY_CDN_TOKEN_KEY',
    }),
    s3: s3
      ? { ...s3, endpoint: s3.endpoint || null, forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true' }
      : null,
    google: group<GoogleConfig>(env, 'Google sign-in', {
      clientId: 'GOOGLE_CLIENT_ID',
      clientSecret: 'GOOGLE_CLIENT_SECRET',
    }),
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
