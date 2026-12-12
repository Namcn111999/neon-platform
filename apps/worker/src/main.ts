import { createDb, createPool, sql, type Db } from '@neon/db';
import { formatVnd } from '@neon/shared';
import { Job, Worker } from 'bullmq';
import IORedis from 'ioredis';
import nodemailer from 'nodemailer';
import pino from 'pino';
import { renderEmail } from './emails';
import { QUEUES, QueueName, concurrencyFor } from './queues';
import { createStorage } from '@neon/storage';
import { scanFile } from './scan';

const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const { REDIS_URL, DATABASE_URL } = process.env;
if (!REDIS_URL || !DATABASE_URL) {
  logger.fatal('REDIS_URL and DATABASE_URL are required');
  process.exit(1);
}
const WEB_URL = process.env.WEB_URL ?? 'http://localhost:3000';
const MAIL_FROM = process.env.MAIL_FROM ?? 'Neon <no-reply@localhost>';

const pool = createPool(DATABASE_URL, 5);
const db: Db = createDb(pool);
// The app role has DML rights only; creating partitions needs the owner role (05-validation-security.md).
const maintenanceDb: Db = process.env.DATABASE_MAINTENANCE_URL
  ? createDb(createPool(process.env.DATABASE_MAINTENANCE_URL, 1))
  : db;
// BullMQ requires maxRetriesPerRequest: null on worker connections.
const connection = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });

// Email provider is not chosen yet: SMTP when SMTP_URL is set, otherwise log (development/staging).
const transport = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;

async function sendEmail(
  to: string,
  type: string,
  data: Record<string, string | undefined>,
): Promise<void> {
  const email = renderEmail(type, data);
  if (!email) return;
  if (!transport) {
    logger.info(
      { to, subject: email.subject, body: email.text },
      'email (not sent: SMTP_URL not configured)',
    );
    return;
  }
  await transport.sendMail({ from: MAIL_FROM, to, subject: email.subject, text: email.text });
}

async function userContact(id: string) {
  return db
    .selectFrom('users')
    .select(['email', 'displayName'])
    .where('id', '=', id)
    .executeTakeFirst();
}

type Payload = Record<string, string | undefined>;

/** Outbox consumers (ADR-04). Each handler must be idempotent; processed_events guards replays. */
// DOC-02/03: same storage as the API (S3 when configured, otherwise the shared local directory).
const s3Configured = !!(
  process.env.S3_BUCKET &&
  process.env.S3_ACCESS_KEY_ID &&
  process.env.S3_SECRET_ACCESS_KEY
);
const storage = createStorage({
  s3: s3Configured
    ? {
        endpoint: process.env.S3_ENDPOINT || null,
        region: process.env.S3_REGION || 'auto',
        bucket: process.env.S3_BUCKET!,
        accessKeyId: process.env.S3_ACCESS_KEY_ID!,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
        forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
      }
    : null,
  localDir: process.env.STORAGE_DIR ?? 'storage',
  secret: process.env.AUTH_SECRET ?? 'dev-only-secret-change-me-0123456789abcdef',
});
const scanConfig = {
  appEnv: process.env.APP_ENV ?? 'development',
  clamd: process.env.CLAMD_HOST
    ? { host: process.env.CLAMD_HOST, port: Number(process.env.CLAMD_PORT ?? 3310) }
    : null,
};

const handlers: Record<string, (p: Payload) => Promise<void>> = {
  async 'file.uploaded'(p) {
    const result = await scanFile(db, storage, scanConfig, p.fileId!);
    logger.info({ fileId: p.fileId, result }, 'file scanned');
  },
  async 'email.verify'(p) {
    const u = await userContact(p.userId!);
    if (u) await sendEmail(u.email, 'email.verify', { name: u.displayName, link: p.link });
  },
  async 'email.reset_password'(p) {
    const u = await userContact(p.userId!);
    if (u) await sendEmail(u.email, 'email.reset_password', { name: u.displayName, link: p.link });
  },
  async 'email.account_exists'(p) {
    const u = await userContact(p.userId!);
    if (u) await sendEmail(u.email, 'email.account_exists', { name: u.displayName });
  },
  async 'email.family_invite'(p) {
    const [child, parent] = await Promise.all([userContact(p.userId!), userContact(p.parentId!)]);
    if (child)
      await sendEmail(child.email, 'email.family_invite', {
        name: child.displayName,
        parentName: parent?.displayName,
        code: p.code,
      });
  },
  async 'order.paid'(p) {
    const order = await db
      .selectFrom('orders')
      .select(['payerId', 'code'])
      .where('id', '=', p.orderId!)
      .executeTakeFirst();
    const u = order && (await userContact(order.payerId));
    if (order && u)
      await sendEmail(u.email, 'order.paid', {
        name: u.displayName,
        code: order.code,
        link: `${WEB_URL}/don-hang/${order.code}`,
      });
  },
  async 'order.refunded'(p) {
    const order = await db
      .selectFrom('orders')
      .select(['payerId', 'code'])
      .where('id', '=', p.orderId!)
      .executeTakeFirst();
    const u = order && (await userContact(order.payerId));
    if (order && u)
      await sendEmail(u.email, 'order.refunded', {
        name: u.displayName,
        code: order.code,
        amount: formatVnd(BigInt(p.amount ?? '0')),
      });
  },
  async 'entitlement.granted'(p) {
    const u = await userContact(p.userId!);
    if (u)
      await sendEmail(u.email, 'entitlement.granted', {
        name: u.displayName,
        productName: p.productName,
      });
  },
  /** BR-PAY-19..21: anything needing a human goes to finance and admins as in-app notifications. */
  async 'finance.alert'(p) {
    const staff = await db
      .selectFrom('userRoles')
      .select('userId')
      .distinct()
      .where('role', 'in', ['finance', 'admin'])
      .execute();
    if (staff.length === 0) return;
    await db
      .insertInto('notifications')
      .values(
        staff.map((s) => ({ userId: s.userId, type: 'finance.alert', payload: JSON.stringify(p) })),
      )
      .execute();
    logger.warn({ alert: p }, 'finance alert');
  },
  async 'order.created'() {},
};

const MAX_ATTEMPTS = 8;

async function drainOutbox(): Promise<number> {
  return db.transaction().execute(async (tx) => {
    const events = await tx
      .selectFrom('outboxEvents')
      .select(['id', 'createdAt', 'type', 'payload', 'attempts'])
      .where('status', '=', 'pending')
      .where('availableAt', '<=', new Date())
      .orderBy('availableAt')
      .limit(50)
      .forUpdate()
      .skipLocked()
      .execute();
    for (const e of events) {
      const consumer = `worker:${e.type}`;
      try {
        const seen = await tx
          .selectFrom('processedEvents')
          .select('eventId')
          .where('consumer', '=', consumer)
          .where('eventId', '=', e.id)
          .executeTakeFirst();
        if (!seen) {
          const handler = handlers[e.type];
          if (!handler) throw new Error(`No handler for ${e.type}`);
          await handler(e.payload as Payload);
          await tx.insertInto('processedEvents').values({ consumer, eventId: e.id }).execute();
        }
        await tx
          .updateTable('outboxEvents')
          .set({ status: 'sent' })
          .where('id', '=', e.id)
          .where('createdAt', '=', e.createdAt)
          .execute();
      } catch (err) {
        const attempts = e.attempts + 1;
        logger.error({ err, eventId: e.id, type: e.type, attempts }, 'outbox event failed');
        await tx
          .updateTable('outboxEvents')
          .set({
            attempts,
            status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending', // failed = dead letter, alert
            availableAt: new Date(Date.now() + 2 ** attempts * 1000),
          })
          .where('id', '=', e.id)
          .where('createdAt', '=', e.createdAt)
          .execute();
      }
    }
    return events.length;
  });
}

/** PAY-09 / BR-PAY-04: expire unpaid orders and release reserved coupon uses (BR-PAY-10). */
async function expireOrders(): Promise<void> {
  await db.transaction().execute(async (tx) => {
    const expired = await tx
      .updateTable('orders')
      .set({ status: 'expired' })
      .where('status', '=', 'pending')
      .where('expiresAt', '<', new Date())
      .returning('id')
      .execute();
    if (expired.length > 0) {
      await tx
        .updateTable('couponRedemptions')
        .set({ releasedAt: new Date() })
        .where(
          'orderId',
          'in',
          expired.map((o) => o.id),
        )
        .where('releasedAt', 'is', null)
        .execute();
      logger.info({ count: expired.length }, 'orders expired');
    }
  });
}

/** 04-data-growth.md: keep partitions ahead and drop short-lived housekeeping rows. */
async function dailyMaintenance(): Promise<void> {
  await sql`SELECT create_month_partitions('audit_logs', current_date, 4),
                   create_month_partitions('notifications', current_date, 4),
                   create_month_partitions('bank_transactions', current_date, 4),
                   create_month_partitions('document_downloads', current_date, 4),
                   create_day_partitions('outbox_events', current_date, 7)`.execute(maintenanceDb);
  await db
    .deleteFrom('idempotencyKeys')
    .where('createdAt', '<', new Date(Date.now() - 86_400_000))
    .execute();
  await db
    .deleteFrom('processedEvents')
    .where('processedAt', '<', new Date(Date.now() - 30 * 86_400_000))
    .execute();
  logger.info('daily maintenance done');
}

/** Only one worker instance runs a given periodic task at a time (advisory lock). */
async function exclusively(lockKey: number, task: () => Promise<unknown>): Promise<void> {
  const client = await pool.connect();
  try {
    const { rows } = await client.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [
      lockKey,
    ]);
    if (!rows[0]?.ok) return;
    try {
      await task();
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [lockKey]);
    }
  } finally {
    client.release();
  }
}

function every(ms: number, name: string, fn: () => Promise<unknown>): NodeJS.Timeout {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await fn();
    } catch (err) {
      logger.error({ err, task: name }, 'periodic task failed');
    } finally {
      running = false;
    }
  };
  void tick();
  return setInterval(() => void tick(), ms);
}

// BullMQ queues stay available for heavier jobs added later (imports, reports).
type Handler = (job: Job) => Promise<unknown>;
const jobHandlers: Record<string, Handler> = {
  'system.ping': async () => ({ pong: new Date().toISOString() }),
};
function startWorker(queue: QueueName): Worker {
  const worker = new Worker(
    queue,
    async (job) => {
      const handler = jobHandlers[job.name];
      if (!handler) throw new Error(`No handler for job "${job.name}" on queue "${queue}"`);
      return handler(job);
    },
    { connection, concurrency: concurrencyFor(queue) },
  );
  worker.on('failed', (job, err) =>
    logger.error({ queue, jobId: job?.id, name: job?.name, err }, 'job failed'),
  );
  worker.on('error', (err) => logger.error({ queue, err }, 'worker error'));
  return worker;
}

const workers = Object.values(QUEUES).map(startWorker);
const timers = [
  every(2000, 'outbox', async () => {
    while ((await drainOutbox()) === 50);
  }),
  every(60_000, 'expire-orders', () => exclusively(7001, expireOrders)),
  every(6 * 3600_000, 'maintenance', () => exclusively(7002, dailyMaintenance)),
];
logger.info({ queues: Object.values(QUEUES), mail: transport ? 'smtp' : 'log' }, 'worker started');

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'shutting down worker');
  timers.forEach(clearInterval);
  await Promise.allSettled(workers.map((w) => w.close()));
  await Promise.allSettled([
    connection.quit(),
    db.destroy(),
    maintenanceDb === db ? Promise.resolve() : maintenanceDb.destroy(),
  ]);
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
