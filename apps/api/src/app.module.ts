import { DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { AdminController } from './modules/admin/admin.controller';
import { CatalogController } from './modules/catalog/catalog.controller';
import { CatalogService } from './modules/catalog/catalog.service';
import { BankService } from './modules/commerce/bank.service';
import { CommerceController } from './modules/commerce/commerce.controller';
import { EntitlementService } from './modules/commerce/entitlement.service';
import { OrdersService } from './modules/commerce/orders.service';
import { PricingService } from './modules/commerce/pricing.service';
import { FamilyService } from './modules/identity/family.service';
import { IdentityController } from './modules/identity/identity.controller';
import { IdentityService } from './modules/identity/identity.service';
import { LearningController } from './modules/learning/learning.controller';
import { LearningService } from './modules/learning/learning.service';
import { createStorage } from '@neon/storage';
import { DocumentsController } from './modules/documents/documents.controller';
import { DocumentsService, STORAGE } from './modules/documents/documents.service';
import { GoogleService } from './modules/identity/google.service';
import { MfaService } from './modules/identity/mfa.service';
import { MediaController } from './modules/media/media.controller';
import { MediaService } from './modules/media/media.service';
import { PaymentsController } from './modules/payments/payments.controller';
import { PaymentsService } from './modules/payments/payments.service';
import { DefaultDenyGuard } from './platform/auth/default-deny.guard';
import { APP_CONFIG, AppConfig } from './platform/config';
import { DatabaseModule } from './platform/database/database.module';
import { HealthController } from './platform/health/health.controller';
import { BigIntInterceptor } from './platform/http/bigint.interceptor';
import { ErrorFilter } from './platform/http/errors';
import { Idempotency } from './platform/http/idempotency';
import { RateLimiter } from './platform/http/rate-limit';

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            level: config.logLevel,
            genReqId: (req, res) => {
              const incoming = req.headers['x-request-id'];
              const id =
                typeof incoming === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(incoming)
                  ? incoming
                  : randomUUID();
              res.setHeader('x-request-id', id);
              return id;
            },
            // Never log credentials, session tokens or webhook signatures.
            redact: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.headers["x-csrf-token"]',
              'req.headers["x-sepay-signature"]',
              'res.headers["set-cookie"]',
            ],
          },
        }),
        DatabaseModule,
      ],
      controllers: [
        HealthController,
        IdentityController,
        CatalogController,
        CommerceController,
        LearningController,
        AdminController,
        PaymentsController,
        MediaController,
        DocumentsController,
      ],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: APP_GUARD, useClass: DefaultDenyGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
        { provide: APP_INTERCEPTOR, useClass: BigIntInterceptor },
        RateLimiter,
        Idempotency,
        IdentityService,
        FamilyService,
        CatalogService,
        EntitlementService,
        PricingService,
        OrdersService,
        BankService,
        LearningService,
        MfaService,
        GoogleService,
        PaymentsService,
        MediaService,
        DocumentsService,
        {
          provide: STORAGE,
          useValue: createStorage({
            s3: config.s3,
            localDir: config.storageDir,
            secret: config.authSecret,
          }),
        },
      ],
      exports: [APP_CONFIG],
    };
  }
}
