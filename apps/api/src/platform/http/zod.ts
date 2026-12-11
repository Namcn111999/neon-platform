import { HttpStatus, PipeTransform } from '@nestjs/common';
import { z, ZodTypeAny } from 'zod';
import { AppError } from './errors';

/**
 * One strict schema per endpoint (05-validation-security.md §1, BR-SEC-07).
 * Object schemas must be declared with .strict() so unknown fields are rejected (mass assignment).
 */
export class ZodPipe<T extends ZodTypeAny> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Invalid input', {
        issues: result.error.issues.map((i) => ({
          path: i.path.join('.'),
          code: i.code,
          message: i.message,
        })),
      });
    }
    return result.data;
  }
}

export const zUuid = z.string().uuid();
export const zLimit = z.coerce.number().int().min(1).max(100).default(20);
/** Plain text without control characters or bidi overrides (ck_users_name style). */
export const zText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
    .refine((s) => !/[<>\u202E\u0000-\u001F]/.test(s), 'Contains forbidden characters');
export const zMarkdown = (max: number) =>
  z
    .string()
    .max(max)
    // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
    .refine((s) => !/[\u202E\u0000-\u0008]/.test(s), 'Contains forbidden characters');
