import { INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import { AppConfig } from './platform/config';

/** Shared HTTP hardening, used by main.ts and by tests so they exercise the same setup. */
export function configureApp(app: INestApplication, config: AppConfig): void {
  app.setGlobalPrefix('v1');
  app.use(helmet());
  app.enableCors({ origin: config.webOrigins, credentials: true });
  app.enableShutdownHooks();
}
