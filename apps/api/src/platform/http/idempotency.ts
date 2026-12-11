import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '@neon/db';
import { createHash } from 'node:crypto';
import { DB } from '../database/database.module';
import { toJsonSafe } from './bigint.interceptor';
import { AppError } from './errors';

/**
 * Idempotency-Key handling (01-conventions.md): same key + same body -> first response;
 * same key + different body -> 422 IDEMPOTENCY_KEY_REUSED. Keys live 24 hours.
 */
@Injectable()
export class Idempotency {
  constructor(@Inject(DB) private readonly db: Db) {}

  async run<T>(
    scope: string,
    key: string | undefined,
    body: unknown,
    work: () => Promise<T>,
  ): Promise<T | unknown> {
    if (!key || !/^[A-Za-z0-9-]{8,64}$/.test(key)) {
      throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required');
    }
    const hash = createHash('sha256')
      .update(JSON.stringify(body ?? null))
      .digest();
    const existing = await this.db
      .selectFrom('idempotencyKeys')
      .selectAll()
      .where('scope', '=', scope)
      .where('key', '=', key)
      .where('createdAt', '>', new Date(Date.now() - 86_400_000))
      .executeTakeFirst();
    if (existing) {
      if (!Buffer.from(existing.requestHash).equals(hash)) {
        throw new AppError(
          422,
          'IDEMPOTENCY_KEY_REUSED',
          'Idempotency key reused with a different body',
        );
      }
      if (existing.responseBody !== null) return existing.responseBody;
      throw new AppError(409, 'REQUEST_IN_PROGRESS', 'The same request is still being processed');
    }
    await this.db
      .insertInto('idempotencyKeys')
      .values({ scope, key, requestHash: hash })
      .onConflict((oc) =>
        oc
          .columns(['scope', 'key'])
          .doUpdateSet({ requestHash: hash, responseBody: null, createdAt: new Date() }),
      )
      .execute();
    try {
      const result = await work();
      await this.db
        .updateTable('idempotencyKeys')
        .set({ responseStatus: 200, responseBody: JSON.stringify(toJsonSafe(result)) })
        .where('scope', '=', scope)
        .where('key', '=', key)
        .execute();
      return result;
    } catch (err) {
      await this.db
        .deleteFrom('idempotencyKeys')
        .where('scope', '=', scope)
        .where('key', '=', key)
        .execute();
      throw err;
    }
  }
}
