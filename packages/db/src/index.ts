import { CamelCasePlugin, Kysely, PostgresDialect, Transaction, sql } from 'kysely';
import pg from 'pg';
import type { DB } from './schema';

export type { DB } from './schema';
export * as tables from './schema';
export { sql };
export type Db = Kysely<DB>;
export type Tx = Transaction<DB>;

// Money columns are bigint (BR-PAY-01): parse int8 as BigInt, never as a JS float.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => BigInt(v));
// Calendar dates stay strings (no timezone shifts on birth dates).
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

export function createPool(connectionString: string, max = 10): pg.Pool {
  return new pg.Pool({
    connectionString,
    max,
    // Query budget (04-data-growth.md): API queries are cancelled after 5 seconds.
    statement_timeout: 5000,
  });
}

export function createDb(pool: pg.Pool): Db {
  return new Kysely<DB>({
    dialect: new PostgresDialect({ pool }),
    plugins: [new CamelCasePlugin()],
  });
}

/**
 * Transactional outbox (ADR-04, BR-PAY-09): write the event in the same transaction as the change.
 */
export async function emitEvent(
  tx: Tx | Db,
  type: string,
  payload: Record<string, unknown>,
  aggregateId?: string | null,
): Promise<void> {
  await tx
    .insertInto('outboxEvents')
    .values({
      type,
      aggregateId: aggregateId ?? null,
      payload: JSON.stringify(payload, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)),
    })
    .execute();
}

/** Append-only audit log (BR-SEC-05). */
export async function audit(
  tx: Tx | Db,
  entry: {
    actorId: string | null;
    actorIp?: string | null;
    action: string;
    objectType: string;
    objectId?: string | null;
    before?: unknown;
    after?: unknown;
    reason?: string | null;
  },
): Promise<void> {
  const json = (v: unknown) =>
    v === undefined ? null : JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));
  await tx
    .insertInto('auditLogs')
    .values({
      actorId: entry.actorId,
      actorIp: entry.actorIp ?? null,
      action: entry.action,
      objectType: entry.objectType,
      objectId: entry.objectId ?? null,
      before: json(entry.before),
      after: json(entry.after),
      reason: entry.reason ?? null,
    })
    .execute();
}

/** Read a typed setting (thresholds are configuration, not code). */
export async function getSetting<T>(db: Db | Tx, key: string, fallback: T): Promise<T> {
  const row = await db.selectFrom('settings').select('value').where('key', '=', key).executeTakeFirst();
  return row ? (row.value as T) : fallback;
}
