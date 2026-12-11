/** Typed, validated environment configuration. Fails fast on boot when required values are missing. */
export interface AppConfig {
  port: number;
  databaseUrl: string;
  redisUrl: string;
  webOrigins: string[];
  logLevel: string;
  version: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const missing = ['DATABASE_URL', 'REDIS_URL'].filter((k) => !env[k]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
  const port = Number(env.API_PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0) throw new Error('API_PORT must be a positive integer');
  return {
    port,
    databaseUrl: env.DATABASE_URL as string,
    redisUrl: env.REDIS_URL as string,
    webOrigins: (env.WEB_ORIGINS ?? 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    logLevel: env.LOG_LEVEL ?? 'info',
    version: env.APP_VERSION ?? '0.0.0',
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
