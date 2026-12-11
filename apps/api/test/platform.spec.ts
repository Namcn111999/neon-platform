import 'reflect-metadata';
import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadConfig } from '../src/platform/config';
import { PG_POOL, REDIS } from '../src/platform/database/database.module';

/** A route without @Public() — must be rejected by the global default-deny guard. */
@Controller('probe-private')
class PrivateProbeController {
  @Get()
  secret(): string {
    return 'should never be returned';
  }
}

describe('platform', () => {
  let app: INestApplication;
  const dbUp = { query: jest.fn().mockResolvedValue({ rows: [] }), end: jest.fn() };
  const redisUp = { status: 'ready', ping: jest.fn().mockResolvedValue('PONG'), quit: jest.fn() };

  beforeAll(async () => {
    const config = loadConfig({ DATABASE_URL: 'postgres://x', REDIS_URL: 'redis://x' });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ ...config, logLevel: 'silent' })],
      controllers: [PrivateProbeController],
    })
      .overrideProvider(PG_POOL)
      .useValue(dbUp)
      .overrideProvider(REDIS)
      .useValue(redisUp)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app, config);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /v1/health/live is public', async () => {
    await request(app.getHttpServer()).get('/v1/health/live').expect(200, { status: 'ok' });
  });

  it('GET /v1/health reports dependencies up', async () => {
    const res = await request(app.getHttpServer()).get('/v1/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', checks: { database: 'up', redis: 'up' } });
  });

  it('GET /v1/health returns 503 when the database is down', async () => {
    dbUp.query.mockRejectedValueOnce(new Error('down'));
    const res = await request(app.getHttpServer()).get('/v1/health').expect(503);
    expect(res.body.checks.database).toBe('down');
  });

  it('denies routes that are not explicitly public (default deny)', async () => {
    const res = await request(app.getHttpServer()).get('/v1/probe-private').expect(401);
    expect(res.body.error.code).toBe('AUTH_REQUIRED');
    expect(JSON.stringify(res.body)).not.toContain('should never be returned');
  });

  it('sets security headers and echoes a request id', async () => {
    const res = await request(app.getHttpServer()).get('/v1/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('fails fast when required configuration is missing', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});
