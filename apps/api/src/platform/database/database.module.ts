import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { createDb, createPool, type Db } from '@neon/db';
import Redis from 'ioredis';
import type { Pool } from 'pg';
import { APP_CONFIG, AppConfig } from '../config';

export const PG_POOL = Symbol('PG_POOL');
export const DB = Symbol('DB');
export const REDIS = Symbol('REDIS');

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => createPool(config.databaseUrl, 10),
    },
    {
      provide: DB,
      inject: [PG_POOL],
      useFactory: (pool: Pool) => createDb(pool),
    },
    {
      provide: REDIS,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        new Redis(config.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 }),
    },
  ],
  exports: [PG_POOL, DB, REDIS],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled([this.db.destroy(), this.redis.quit()]);
  }
}
