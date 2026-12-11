import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';

/**
 * Money is bigint in code (BR-PAY-01). JSON has no bigint, so responses carry integer numbers.
 * VND amounts are far below Number.MAX_SAFE_INTEGER; anything larger fails loudly instead of rounding.
 */
export function toJsonSafe(value: unknown): unknown {
  if (typeof value === 'bigint') {
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
      throw new Error('bigint out of JSON safe range');
    }
    return Number(value);
  }
  if (value instanceof Date || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(toJsonSafe);
  if (Buffer.isBuffer(value)) return undefined;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toJsonSafe(v)]));
}

@Injectable()
export class BigIntInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map(toJsonSafe));
  }
}
