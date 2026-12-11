import { Controller, Get, HttpCode, Inject, Res } from '@nestjs/common';
import type { HealthReport } from '@neon/shared';
import type { Response } from 'express';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { Public } from '../auth/public.decorator';
import { APP_CONFIG, AppConfig } from '../config';
import { PG_POOL, REDIS } from '../database/database.module';

async function probe(fn: () => Promise<unknown>, timeoutMs = 1500): Promise<'up' | 'down'> {
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ]);
    return 'up';
  } catch {
    return 'down';
  }
}

@Controller('health')
export class HealthController {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Liveness: the process is running. */
  @Public()
  @Get('live')
  @HttpCode(200)
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** Readiness: dependencies reachable. Returns 503 when degraded so load balancers drain it. */
  @Public()
  @Get()
  async ready(@Res({ passthrough: true }) res: Response): Promise<HealthReport> {
    const [database, redis] = await Promise.all([
      probe(() => this.pool.query('SELECT 1')),
      probe(async () => {
        if (this.redis.status === 'wait') await this.redis.connect();
        return this.redis.ping();
      }),
    ]);
    const checks = { database, redis };
    const status = Object.values(checks).every((c) => c === 'up') ? 'ok' : 'degraded';
    res.status(status === 'ok' ? 200 : 503);
    return { status, version: this.config.version, checks, time: new Date().toISOString() };
  }
}
