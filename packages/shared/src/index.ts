export * from './money';

/** API health payload shared by api, worker checks and the web status page. */
export interface HealthReport {
  status: 'ok' | 'degraded';
  version: string;
  checks: Record<string, 'up' | 'down'>;
  time: string;
}
