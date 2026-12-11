import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

/** Business error with a stable code the UI translates (01-conventions.md "Định dạng lỗi"). */
export class AppError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super({ code, message, details }, status);
  }
}

export const notFound = (what = 'Resource') =>
  new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${what} not found`);
export const forbidden = (message = 'Forbidden') =>
  new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', message);
export const conflict = (code: string, message: string, details?: Record<string, unknown>) =>
  new AppError(HttpStatus.CONFLICT, code, message, details);
export const rule = (code: string, message: string, details?: Record<string, unknown>) =>
  new AppError(HttpStatus.UNPROCESSABLE_ENTITY, code, message, details);

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { id?: string }>();
    const requestId = String(req.id ?? res.getHeader('x-request-id') ?? '');

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Unexpected error';
    let details: Record<string, unknown> = {};

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse() as string | Record<string, unknown>;
      if (typeof body === 'object' && typeof body.code === 'string') {
        code = body.code;
        message = String(body.message ?? message);
        details = (body.details as Record<string, unknown>) ?? {};
      } else {
        const codes: Record<number, string> = {
          400: 'BAD_REQUEST',
          401: 'AUTH_REQUIRED',
          403: 'FORBIDDEN',
          404: 'NOT_FOUND',
          429: 'RATE_LIMITED',
        };
        code = codes[status] ?? 'HTTP_ERROR';
        message = typeof body === 'string' ? body : String(body.message ?? exception.message);
      }
    } else {
      this.logger.error(exception);
    }
    res.status(status).json({ error: { code, message, details, requestId } });
  }
}
