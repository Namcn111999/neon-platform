import { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { json } from 'express';
import helmet from 'helmet';
import { AppConfig } from './platform/config';

/** Shared HTTP hardening, used by main.ts and by tests so they exercise the same setup. */
export function configureApp(app: INestApplication, config: AppConfig): void {
  const express = app as NestExpressApplication;
  express.set('trust proxy', 1); // behind Caddy/Cloudflare: req.ip is the client address
  app.setGlobalPrefix('v1');
  app.use(helmet());
  app.use(cookieParser());
  // Keep the raw body for webhook signature checks (SePay signs the exact bytes).
  app.use(
    json({
      limit: '200kb',
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody: Buffer }).rawBody = buf;
      },
    }),
  );
  app.enableCors({ origin: config.webOrigins, credentials: true });
  app.enableShutdownHooks();
}
