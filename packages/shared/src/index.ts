export * from './money';
export * from './text';
export * from './commerce';
export * from './vietqr';
export * from './progress';
export * from './roles';

/** API health payload shared by api, worker checks and the web status page. */
export interface HealthReport {
  status: 'ok' | 'degraded';
  version: string;
  checks: Record<string, 'up' | 'down'>;
  time: string;
}
