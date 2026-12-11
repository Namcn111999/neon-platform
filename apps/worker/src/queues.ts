/**
 * Queue names and retry policy (01-architecture.md §5): retries with exponential backoff,
 * then the job stays in the failed set (dead-letter) for alerting and manual replay.
 */
export const QUEUES = {
  /** Money and grading side effects: payments, entitlement grants, auto-submit. */
  critical: 'critical',
  /** Email, search indexing, reports. */
  default: 'default',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 2000 },
  removeOnComplete: { age: 24 * 3600, count: 10_000 },
  // Keep failed jobs (dead-letter) for 14 days so they can be inspected and replayed.
  removeOnFail: { age: 14 * 24 * 3600 },
};

/** Concurrency per queue; critical stays low to keep DB transactions short and ordered. */
export function concurrencyFor(queue: QueueName): number {
  return queue === QUEUES.critical ? 4 : 10;
}
