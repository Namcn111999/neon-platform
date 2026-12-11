import { describe, expect, it } from 'vitest';
import { DEFAULT_JOB_OPTIONS, QUEUES, concurrencyFor } from './queues';

describe('queue policy', () => {
  it('retries with exponential backoff and keeps failed jobs as dead-letter', () => {
    expect(DEFAULT_JOB_OPTIONS.attempts).toBeGreaterThanOrEqual(3);
    expect(DEFAULT_JOB_OPTIONS.backoff.type).toBe('exponential');
    expect(DEFAULT_JOB_OPTIONS.removeOnFail.age).toBeGreaterThanOrEqual(7 * 24 * 3600);
  });

  it('keeps the critical queue concurrency below the default queue', () => {
    expect(concurrencyFor(QUEUES.critical)).toBeLessThan(concurrencyFor(QUEUES.default));
  });
});
