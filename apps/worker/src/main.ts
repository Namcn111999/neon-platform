import { Job, Worker } from 'bullmq';
import IORedis from 'ioredis';
import pino from 'pino';
import { QUEUES, QueueName, concurrencyFor } from './queues';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
  logger.fatal('REDIS_URL is required');
  process.exit(1);
}

// BullMQ requires maxRetriesPerRequest: null on worker connections.
const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });

/** Job handlers are registered by modules from M1 onward. Unknown jobs fail loudly (no silent drop). */
type Handler = (job: Job) => Promise<unknown>;
const handlers: Record<string, Handler> = {
  'system.ping': async () => ({ pong: new Date().toISOString() }),
};

function startWorker(queue: QueueName): Worker {
  const worker = new Worker(
    queue,
    async (job) => {
      const handler = handlers[job.name];
      if (!handler) throw new Error(`No handler for job "${job.name}" on queue "${queue}"`);
      return handler(job);
    },
    { connection, concurrency: concurrencyFor(queue) },
  );
  worker.on('failed', (job, err) =>
    logger.error(
      { queue, jobId: job?.id, name: job?.name, attempts: job?.attemptsMade, err },
      'job failed',
    ),
  );
  worker.on('error', (err) => logger.error({ queue, err }, 'worker error'));
  return worker;
}

const workers = Object.values(QUEUES).map(startWorker);
logger.info({ queues: Object.values(QUEUES) }, 'worker started');

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'shutting down worker');
  await Promise.allSettled(workers.map((w) => w.close()));
  await connection.quit();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
