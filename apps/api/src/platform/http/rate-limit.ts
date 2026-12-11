import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS } from '../database/database.module';
import { AppError } from './errors';

/** Fixed-window limiter in Redis (01-conventions.md "Giới hạn tốc độ"). */
@Injectable()
export class RateLimiter {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async hit(key: string, limit: number, windowSeconds: number): Promise<void> {
    if (this.redis.status === 'wait') await this.redis.connect();
    const k = `rl:${key}`;
    const count = await this.redis.incr(k);
    if (count === 1) await this.redis.expire(k, windowSeconds);
    if (count > limit) {
      const ttl = await this.redis.ttl(k);
      throw new AppError(429, 'RATE_LIMITED', 'Too many requests', {
        retryAfter: Math.max(ttl, 1),
      });
    }
  }

  async reset(key: string): Promise<void> {
    await this.redis.del(`rl:${key}`);
  }
}
