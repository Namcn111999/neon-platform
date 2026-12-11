/** Typed, validated environment configuration. Fails fast on boot when required values are missing. */
export type AppEnv = 'development' | 'staging' | 'production';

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
  cookieSecure: boolean;
  mediaDir: string;
  sepayWebhookSecret: string | null;
  sepayApiKey: string | null;
  /** Staging/demo only: lets finance simulate an incoming transfer. Never enabled in production. */
  bankSimulator: boolean;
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
    cookieSecure: appEnv !== 'development',
    mediaDir: env.MEDIA_DIR ?? 'media',
    sepayWebhookSecret: env.SEPAY_WEBHOOK_SECRET || null,
    sepayApiKey: env.SEPAY_API_KEY || null,
    bankSimulator,
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
