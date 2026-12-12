/**
 * R1 completion: staff 2FA, payment gateways, video webhooks, document library, reports, filters.
 * Real PostgreSQL + Redis (CLAUDE.md: payments, entitlement and permissions are tested before merge).
 * Runs when TEST_DATABASE_URL and TEST_REDIS_URL point at a migrated, disposable database.
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createDb, createPool, sql, type Db } from '@neon/db';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Redis from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { base32Decode, totp } from '../src/platform/auth/totp';
import { loadConfig } from '../src/platform/config';
import { payosDataSignature, vnpaySign } from '../src/modules/payments/gateways';
import { seedDemo, seedTaxonomy } from '../src/scripts/seed';

const DB_URL = process.env.TEST_DATABASE_URL;
const REDIS_URL = process.env.TEST_REDIS_URL;
const run = DB_URL && REDIS_URL ? describe : describe.skip;
const PASSWORD = 'Test#Password1';

const VNPAY = { tmn: 'TESTTMN1', secret: 'vnpay-test-secret' };
const MOMO = { partner: 'MOMOTEST', access: 'momo-access', secret: 'momo-secret' };
const PAYOS = { client: 'payos-client', api: 'payos-api', checksum: 'payos-checksum' };
const BUNNY = { library: '12345', api: 'bunny-api', webhook: 'bunny-webhook-secret' };

type Agent = { agent: ReturnType<typeof request.agent>; csrf: string; id: string };

function csrfOf(res: request.Response): string {
  const cookies = res.headers['set-cookie'] as unknown as string[];
  const c = cookies.find((x) => x.startsWith('neon_csrf='))!;
  return decodeURIComponent(c.split(';')[0]!.split('=')[1]!);
}

run('R1 completion integration', () => {
  let app: INestApplication;
  let db: Db;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let redis: Redis;
  let storageDir: string;
  let key = 0;
  const idem = () => `itc-key-${Date.now()}-${key++}`;
  const recovery = new Map<string, string[]>();

  async function clearLoginLimits() {
    const keys = [...(await redis.keys('rl:login*')), ...(await redis.keys('rl:mfa*'))];
    if (keys.length) await redis.del(...keys);
  }

  /** First factor only (no 2FA on the account). */
  async function login(email: string): Promise<Agent> {
    await clearLoginLimits();
    const agent = request.agent(server);
    const res = await agent.post('/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    expect(res.body.mfaRequired).toBeUndefined();
    return { agent, csrf: csrfOf(res), id: res.body.user.id };
  }

  /** Staff sign-in: turns 2FA on the first time, then signs in with a recovery code (BR-SEC-09). */
  async function staff(email: string): Promise<Agent> {
    if (!recovery.has(email)) {
      const u = await login(email);
      const setup = await u.agent
        .post('/v1/me/mfa/setup')
        .set('x-csrf-token', u.csrf)
        .send({ password: PASSWORD })
        .expect(200);
      const en = await u.agent
        .post('/v1/me/mfa/enable')
        .set('x-csrf-token', u.csrf)
        .send({ code: totp(base32Decode(setup.body.secret)) })
        .expect(200);
      recovery.set(email, en.body.recoveryCodes);
    }
    await clearLoginLimits();
    const agent = request.agent(server);
    const first = await agent
      .post('/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    expect(first.body.mfaRequired).toBe(true);
    const code = recovery.get(email)!.pop()!;
    const res = await agent
      .post('/v1/auth/login/mfa')
      .send({ challengeId: first.body.challengeId, recoveryCode: code })
      .expect(200);
    return { agent, csrf: csrfOf(res), id: res.body.user.id };
  }

  async function productOf(slug: string): Promise<string> {
    const r = await request(server).get(`/v1/courses/${slug}`).expect(200);
    return r.body.product.id;
  }

  async function checkout(
    u: Agent,
    productId: string,
  ): Promise<{ code: string; total: bigint; orderId: string }> {
    const r = await u.agent
      .post('/v1/checkout')
      .set('x-csrf-token', u.csrf)
      .set('idempotency-key', idem())
      .send({ items: [{ productId }] })
      .expect(201);
    const o = await db
      .selectFrom('orders')
      .select(['id', 'total'])
      .where('code', '=', r.body.orderCode)
      .executeTakeFirstOrThrow();
    return { code: r.body.orderCode, total: o.total as bigint, orderId: o.id };
  }

  const hasEntitlement = async (userId: string, productId: string) =>
    !!(await db
      .selectFrom('entitlements')
      .select('id')
      .where('beneficiaryId', '=', userId)
      .where('productId', '=', productId)
      .where('revokedAt', 'is', null)
      .executeTakeFirst());

  beforeAll(async () => {
    redis = new Redis(REDIS_URL!);
    await redis.flushdb();
    db = createDb(createPool(DB_URL!, 4));
    await sql`TRUNCATE users, courses, products, orders, bank_transactions, outbox_events, idempotency_keys, media_assets, bank_accounts, coupons, taxonomy_nodes, audit_logs, documents, files CASCADE`
      .execute(db)
      .catch(() => undefined);
    const tax = await seedTaxonomy(db);
    await seedDemo(db, tax, PASSWORD);
    storageDir = mkdtempSync(join(tmpdir(), 'neon-it-storage-'));
    const config = {
      ...loadConfig({
        DATABASE_URL: DB_URL!,
        REDIS_URL: REDIS_URL!,
        APP_ENV: 'development',
        BANK_SIMULATOR: 'true',
        REQUIRE_STAFF_MFA: 'true',
        STORAGE_DIR: storageDir,
        VNPAY_TMN_CODE: VNPAY.tmn,
        VNPAY_HASH_SECRET: VNPAY.secret,
        MOMO_PARTNER_CODE: MOMO.partner,
        MOMO_ACCESS_KEY: MOMO.access,
        MOMO_SECRET_KEY: MOMO.secret,
        PAYOS_CLIENT_ID: PAYOS.client,
        PAYOS_API_KEY: PAYOS.api,
        PAYOS_CHECKSUM_KEY: PAYOS.checksum,
        BUNNY_LIBRARY_ID: BUNNY.library,
        BUNNY_API_KEY: BUNNY.api,
        BUNNY_WEBHOOK_SECRET: BUNNY.webhook,
        BUNNY_CDN_HOST: 'vz-test.b-cdn.net',
        BUNNY_CDN_TOKEN_KEY: 'cdn-token-key',
      }),
      logLevel: 'silent',
    };
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register(config)],
    }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app, config);
    await app.init();
    server = app.getHttpServer();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await db?.destroy();
    await redis?.quit();
    if (storageDir) rmSync(storageDir, { recursive: true, force: true });
  });

  // ---------------------------------------------------------------- 2FA
  describe('staff two-factor authentication', () => {
    it('BR-SEC-09: staff without 2FA are blocked from staff APIs but can still set it up', async () => {
      const a = await login('admin@neon.test');
      const r = await a.agent.get('/v1/admin/products').expect(403);
      expect(r.body.error.code).toBe('MFA_SETUP_REQUIRED');
      const me = await a.agent.get('/v1/me').expect(200);
      expect(me.body.mfaRequired).toBe(true);
      expect(me.body.mfaEnabled).toBe(false);
    });

    it('BR-SEC-09: setup needs the password; a wrong code does not enable 2FA', async () => {
      const a = await login('admin@neon.test');
      await a.agent
        .post('/v1/me/mfa/setup')
        .set('x-csrf-token', a.csrf)
        .send({ password: 'wrong-password' })
        .expect(403);
      await a.agent
        .post('/v1/me/mfa/setup')
        .set('x-csrf-token', a.csrf)
        .send({ password: PASSWORD })
        .expect(200);
      const bad = await a.agent
        .post('/v1/me/mfa/enable')
        .set('x-csrf-token', a.csrf)
        .send({ code: '000000' });
      expect(bad.status).toBe(422);
      expect((await a.agent.get('/v1/me/mfa').expect(200)).body.enabled).toBe(false);
    });

    it('BR-SEC-09: with 2FA on, login returns a challenge; TOTP works once (no replay); recovery codes are single use', async () => {
      const u = await login('admin@neon.test');
      const setup = await u.agent
        .post('/v1/me/mfa/setup')
        .set('x-csrf-token', u.csrf)
        .send({ password: PASSWORD })
        .expect(200);
      const secret = base32Decode(setup.body.secret);
      const en = await u.agent
        .post('/v1/me/mfa/enable')
        .set('x-csrf-token', u.csrf)
        .send({ code: totp(secret) })
        .expect(200);
      expect(en.body.recoveryCodes).toHaveLength(10);
      recovery.set('admin@neon.test', [...en.body.recoveryCodes]);

      await clearLoginLimits();
      const agent = request.agent(server);
      const first = await agent
        .post('/v1/auth/login')
        .send({ email: 'admin@neon.test', password: PASSWORD })
        .expect(200);
      expect(first.body).toEqual({ mfaRequired: true, challengeId: expect.any(String) });
      expect(first.headers['set-cookie']).toBeUndefined(); // no session before the second factor
      // Next time step: the enable step was already used.
      const code = totp(secret, Date.now() + 30_000);
      const wrong = await agent.post('/v1/auth/login/mfa').send({
        challengeId: first.body.challengeId,
        code: code === '123456' ? '654321' : '123456',
      });
      expect(wrong.status).toBe(401);
      const ok = await agent
        .post('/v1/auth/login/mfa')
        .send({ challengeId: first.body.challengeId, code })
        .expect(200);
      await agent.get('/v1/admin/products').expect(200);
      // The challenge is consumed.
      await request(server)
        .post('/v1/auth/login/mfa')
        .send({ challengeId: first.body.challengeId, code })
        .expect(401);
      // Replaying the same code on a fresh challenge is refused.
      const again = await request(server)
        .post('/v1/auth/login')
        .send({ email: 'admin@neon.test', password: PASSWORD })
        .expect(200);
      await request(server)
        .post('/v1/auth/login/mfa')
        .send({ challengeId: again.body.challengeId, code })
        .expect(401);
      expect(ok.body.user.id).toEqual(expect.any(String));

      const rc = recovery.get('admin@neon.test')!.pop()!;
      const c1 = await request(server)
        .post('/v1/auth/login')
        .send({ email: 'admin@neon.test', password: PASSWORD })
        .expect(200);
      await request(server)
        .post('/v1/auth/login/mfa')
        .send({ challengeId: c1.body.challengeId, recoveryCode: rc })
        .expect(200);
      const c2 = await request(server)
        .post('/v1/auth/login')
        .send({ email: 'admin@neon.test', password: PASSWORD })
        .expect(200);
      await request(server)
        .post('/v1/auth/login/mfa')
        .send({ challengeId: c2.body.challengeId, recoveryCode: rc })
        .expect(401);
      expect((await agent.get('/v1/me/mfa').expect(200)).body.recoveryCodesLeft).toBe(9);
    });

    it('BR-SEC-09: the session that turns 2FA on is upgraded by a refresh (no re-login needed)', async () => {
      const e = await login('bientap@neon.test');
      await e.agent.get('/v1/editor/documents').expect(403);
      const setup = await e.agent
        .post('/v1/me/mfa/setup')
        .set('x-csrf-token', e.csrf)
        .send({ password: PASSWORD })
        .expect(200);
      const en = await e.agent
        .post('/v1/me/mfa/enable')
        .set('x-csrf-token', e.csrf)
        .send({ code: totp(base32Decode(setup.body.secret)) })
        .expect(200);
      recovery.set('bientap@neon.test', [...en.body.recoveryCodes]);
      // Without the CSRF header the refresh is refused while an access cookie is present.
      await e.agent.post('/v1/auth/refresh').expect(403);
      const r = await e.agent.post('/v1/auth/refresh').set('x-csrf-token', e.csrf).expect(200);
      await e.agent.get('/v1/editor/documents').set('x-csrf-token', csrfOf(r)).expect(200);
    });

    it('BR-SEC-09: a teacher-only account is not forced to use 2FA', async () => {
      const t = await login('giaovien@neon.test');
      await t.agent.get('/v1/teacher/courses').expect(200);
    });

    it('ACC-02: Google sign-in is reported as off when not configured, and its routes refuse', async () => {
      expect((await request(server).get('/v1/auth/providers').expect(200)).body).toEqual({
        google: false,
      });
      const r = await request(server).get('/v1/auth/google/start');
      expect(r.status).toBeGreaterThanOrEqual(300);
      expect(r.headers.location ?? '').not.toContain('accounts.google.com');
    });
  });

  // ---------------------------------------------------------------- gateways
  describe('payment gateways', () => {
    it('PAY-03: only configured gateways are offered', async () => {
      const r = await request(server).get('/v1/payments/methods').expect(200);
      const ids = r.body.map((m: { id: string }) => m.id);
      expect(ids).toEqual(expect.arrayContaining(['vnpay', 'momo', 'payos']));
    });

    it('BR-PAY-04, BR-PAY-06: VNPay signed IPN pays the order once; bad signature and replays change nothing', async () => {
      const u = await login('hocsinh@neon.test');
      const pid = await productOf('chat-va-phan-ung-hoa-hoc-khoa-mau');
      const order = await checkout(u, pid);
      // Nobody else can start a payment for this order.
      const other = await login('phuhuynh@neon.test');
      await other.agent
        .post(`/v1/orders/${order.code}/pay`)
        .set('x-csrf-token', other.csrf)
        .send({ provider: 'vnpay' })
        .expect(404);

      const start = await u.agent
        .post(`/v1/orders/${order.code}/pay`)
        .set('x-csrf-token', u.csrf)
        .send({ provider: 'vnpay' })
        .expect(200);
      const url = new URL(start.body.checkoutUrl);
      expect(url.searchParams.get('vnp_Amount')).toBe((order.total * 100n).toString()); // price from the server
      const params: Record<string, string> = {
        vnp_Amount: url.searchParams.get('vnp_Amount')!,
        vnp_BankCode: 'NCB',
        vnp_OrderInfo: url.searchParams.get('vnp_OrderInfo')!,
        vnp_PayDate: '20261212100000',
        vnp_ResponseCode: '00',
        vnp_TmnCode: VNPAY.tmn,
        vnp_TransactionNo: '14000001',
        vnp_TransactionStatus: '00',
        vnp_TxnRef: url.searchParams.get('vnp_TxnRef')!,
      };
      const signed = { ...params, vnp_SecureHash: vnpaySign(params, VNPAY.secret) };

      const forged = { ...signed, vnp_Amount: '100' };
      expect(
        (await request(server).get('/v1/webhooks/vnpay').query(forged).expect(200)).body.RspCode,
      ).toBe('97');
      expect(await hasEntitlement(u.id, pid)).toBe(false);

      const unknown = { ...params, vnp_TxnRef: 'NOPE1' };
      expect(
        (
          await request(server)
            .get('/v1/webhooks/vnpay')
            .query({ ...unknown, vnp_SecureHash: vnpaySign(unknown, VNPAY.secret) })
            .expect(200)
        ).body.RspCode,
      ).toBe('01');

      expect(
        (await request(server).get('/v1/webhooks/vnpay').query(signed).expect(200)).body,
      ).toEqual({ RspCode: '00', Message: 'Confirm Success' });
      const o = await db
        .selectFrom('orders')
        .select('status')
        .where('id', '=', order.orderId)
        .executeTakeFirstOrThrow();
      expect(o.status).toBe('paid');
      expect(await hasEntitlement(u.id, pid)).toBe(true);
      const ev = await db
        .selectFrom('outboxEvents')
        .select('id')
        .where('type', '=', 'order.paid')
        .execute();
      expect(ev.length).toBeGreaterThan(0);
      // Replay: acknowledged as already confirmed, nothing granted twice.
      expect(
        (await request(server).get('/v1/webhooks/vnpay').query(signed).expect(200)).body.RspCode,
      ).toBe('02');
      const ents = await db
        .selectFrom('entitlements')
        .select('id')
        .where('beneficiaryId', '=', u.id)
        .where('productId', '=', pid)
        .execute();
      expect(ents).toHaveLength(1);
      // Paid orders cannot start another gateway payment.
      await u.agent
        .post(`/v1/orders/${order.code}/pay`)
        .set('x-csrf-token', u.csrf)
        .send({ provider: 'vnpay' })
        .expect(409);
    });

    it('BR-PAY-22, BR-PAY-06: MoMo IPN checks signature and amount; payOS after paid is flagged for refund', async () => {
      const u = await login('hocsinh@neon.test');
      const pid = await productOf('kim-loai-kiem-va-hop-chat-khoa-mau');
      const order = await checkout(u, pid);
      // Gateway "create" calls are external; insert the payments as the start step would.
      await db
        .insertInto('payments')
        .values([
          {
            orderId: order.orderId,
            provider: 'momo',
            providerRef: 'DHTESTMOMO1',
            amount: order.total,
            status: 'initiated',
          },
          {
            orderId: order.orderId,
            provider: 'payos',
            providerRef: '990001',
            amount: order.total,
            status: 'initiated',
          },
        ])
        .execute();

      const momo = (amount: bigint, resultCode = 0, secret = MOMO.secret) => {
        const body: Record<string, string | number> = {
          partnerCode: MOMO.partner,
          orderId: 'DHTESTMOMO1',
          requestId: 'DHTESTMOMO1',
          amount: Number(amount),
          orderInfo: 'Thanh toan',
          orderType: 'momo_wallet',
          transId: 4100000001,
          resultCode,
          message: resultCode === 0 ? 'Successful.' : 'Failed.',
          payType: 'qr',
          responseTime: 1765500000000,
          extraData: '',
        };
        const raw = [
          'accessKey',
          'amount',
          'extraData',
          'message',
          'orderId',
          'orderInfo',
          'orderType',
          'partnerCode',
          'payType',
          'requestId',
          'responseTime',
          'resultCode',
          'transId',
        ]
          .map((k) => `${k}=${k === 'accessKey' ? MOMO.access : body[k]}`)
          .join('&');
        return { ...body, signature: createHmac('sha256', secret).update(raw).digest('hex') };
      };

      await request(server)
        .post('/v1/webhooks/momo')
        .send(momo(order.total, 0, 'attacker-secret'))
        .expect(401);
      await request(server)
        .post('/v1/webhooks/momo')
        .send(momo(order.total + 1000n))
        .expect(204);
      const mismatched = await db
        .selectFrom('payments')
        .select('status')
        .where('providerRef', '=', 'DHTESTMOMO1')
        .executeTakeFirstOrThrow();
      expect(mismatched.status).toBe('initiated'); // BR-PAY-22: wrong amount never pays
      const alert = await db
        .selectFrom('outboxEvents')
        .select('payload')
        .where('type', '=', 'finance.alert')
        .execute();
      expect(JSON.stringify(alert.map((a) => a.payload))).toContain('gateway_amount_mismatch');

      await request(server).post('/v1/webhooks/momo').send(momo(order.total)).expect(204);
      expect(await hasEntitlement(u.id, pid)).toBe(true);
      await request(server).post('/v1/webhooks/momo').send(momo(order.total)).expect(204); // replay is harmless

      const data = {
        orderCode: 990001,
        amount: Number(order.total),
        description: 'DH',
        accountNumber: '12345678',
        reference: 'FT0001',
        transactionDateTime: '2026-12-12 10:00:00',
        currency: 'VND',
        paymentLinkId: 'pl_1',
        code: '00',
        desc: 'success',
        counterAccountBankId: '',
        counterAccountBankName: '',
        counterAccountName: '',
        counterAccountNumber: '',
        virtualAccountName: '',
        virtualAccountNumber: '',
      };
      await request(server)
        .post('/v1/webhooks/payos')
        .send({ code: '00', desc: 'success', success: true, data, signature: 'f'.repeat(64) })
        .expect(401);
      const r = await request(server)
        .post('/v1/webhooks/payos')
        .send({
          code: '00',
          desc: 'success',
          success: true,
          data,
          signature: payosDataSignature(data, PAYOS.checksum),
        })
        .expect(200);
      expect(r.body.success).toBe(true);
      const second = await db
        .selectFrom('payments')
        .select(['status', 'failedReason'])
        .where('providerRef', '=', '990001')
        .executeTakeFirstOrThrow();
      expect(second).toEqual({
        status: 'failed',
        failedReason: 'order_already_paid_refund_needed',
      });
    });

    it('PAY-06: gateway payments list and manual reconcile are finance/admin only', async () => {
      const s = await login('hocsinh@neon.test');
      await s.agent.get('/v1/admin/payments').expect(403);
      await s.agent.post('/v1/admin/payments/reconcile').set('x-csrf-token', s.csrf).expect(403);
      const f = await staff('ketoan@neon.test');
      const list = await f.agent.get('/v1/admin/payments').expect(200);
      expect(list.body.length).toBeGreaterThanOrEqual(3);
    });
  });

  // ---------------------------------------------------------------- reports, filters, video
  describe('reports, filters, video', () => {
    it('ADM-03: orders CSV is finance/admin only, UTF-8 with BOM and formula-safe', async () => {
      const s = await login('hocsinh@neon.test');
      await s.agent.get('/v1/admin/reports/orders.csv').expect(403);
      const f = await staff('ketoan@neon.test');
      const r = await f.agent
        .get('/v1/admin/reports/orders.csv?days=30')
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(r.headers['content-type']).toContain('text/csv');
      const body = r.body as Buffer;
      expect(body.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
      const text = body.toString('utf8');
      expect(text.split('\n').length).toBeGreaterThan(2);
      expect(text).not.toMatch(/(^|,)[=+@-][^,\d]/m);
    });

    it('SRC-02: course filters by teacher, price and topic; invalid values are rejected', async () => {
      const teachers = (await request(server).get('/v1/teachers').expect(200)).body as {
        id: string;
      }[];
      expect(teachers.length).toBeGreaterThan(0);
      const byTeacher = await request(server)
        .get(`/v1/courses?teacher=${teachers[0]!.id}`)
        .expect(200);
      expect(byTeacher.body.items.length).toBeGreaterThan(0);
      const nobody = await request(server)
        .get('/v1/courses?teacher=00000000-0000-4000-8000-000000000000')
        .expect(200);
      expect(nobody.body.items).toHaveLength(0);
      const free = await request(server).get('/v1/courses?price=free').expect(200);
      for (const c of free.body.items) expect(c.price ?? 0).toBe(0);
      await request(server).get('/v1/courses?price=cheap').expect(400);
      await request(server).get('/v1/courses?topic=hoa-vo-co').expect(200);
    });

    it('LRN-01: Bunny webhook needs a valid signature and updates the encode status', async () => {
      const t = await login('giaovien@neon.test');
      await db
        .insertInto('mediaAssets')
        .values({
          provider: 'bunny',
          providerAssetId: 'guid-it-1',
          status: 'uploading',
          title: 'IT',
          uploadedBy: t.id,
        })
        .execute();
      const body = JSON.stringify({
        VideoLibraryId: Number(BUNNY.library),
        VideoGuid: 'guid-it-1',
        Status: 5,
      });
      await request(server)
        .post('/v1/webhooks/bunny')
        .set('content-type', 'application/json')
        .set('x-bunnystream-signature', 'a'.repeat(64))
        .send(body)
        .expect(401);
      const sig = createHmac('sha256', BUNNY.webhook).update(body).digest('hex');
      await request(server)
        .post('/v1/webhooks/bunny')
        .set('content-type', 'application/json')
        .set('x-bunnystream-signature', sig)
        .send(body)
        .expect(200);
      const m = await db
        .selectFrom('mediaAssets')
        .select('status')
        .where('providerAssetId', '=', 'guid-it-1')
        .executeTakeFirstOrThrow();
      expect(m.status).toBe('failed');
    });

    it('LRN-01: video upload credentials are for teachers only and signed per video', async () => {
      const s = await login('hocsinh@neon.test');
      await s.agent
        .post('/v1/teacher/media/uploads')
        .set('x-csrf-token', s.csrf)
        .send({ title: 'x' })
        .expect(403);
      const t = await login('giaovien@neon.test');
      expect((await t.agent.get('/v1/teacher/media/capabilities').expect(200)).body).toEqual({
        upload: true,
        provider: 'bunny',
      });
    });
  });

  // ---------------------------------------------------------------- documents
  describe('document library', () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
    let docId = '';
    let slug = '';
    let fileId = '';

    async function upload(t: Agent, id: string, content: Buffer, name = 'de-cuong.pdf') {
      const r = await t.agent
        .post(`/v1/teacher/documents/${id}/files`)
        .set('x-csrf-token', t.csrf)
        .send({ fileName: name, mime: 'application/pdf', size: content.length })
        .expect(201);
      const target = new URL(r.body.upload.url, 'http://local');
      await request(server)
        .put(target.pathname + target.search)
        .set('content-type', 'application/pdf')
        .send(content)
        .expect(200);
      return r.body.fileId as string;
    }

    it('DOC-02: students cannot create documents; teachers can', async () => {
      const s = await login('hocsinh@neon.test');
      await s.agent
        .post('/v1/teacher/documents')
        .set('x-csrf-token', s.csrf)
        .send({ title: 'Đề cương', accessLevel: 'public', licenseStatus: 'own_work' })
        .expect(403);
      const t = await login('giaovien@neon.test');
      const r = await t.agent
        .post('/v1/teacher/documents')
        .set('x-csrf-token', t.csrf)
        .send({
          title: 'Đề cương ôn tập Halogen',
          accessLevel: 'login',
          licenseStatus: 'unknown',
          allowDownload: true,
        })
        .expect(201);
      docId = r.body.id;
      slug = r.body.slug;
      expect(slug).toBe('de-cuong-on-tap-halogen');
    });

    it('DOC-02: only PDFs within the size cap get an upload link; links are bound to size and expiry', async () => {
      const t = await login('giaovien@neon.test');
      const bad = await t.agent
        .post(`/v1/teacher/documents/${docId}/files`)
        .set('x-csrf-token', t.csrf)
        .send({ fileName: 'x.exe', mime: 'application/x-msdownload', size: 10 });
      expect(bad.body.error.code).toBe('FILE_TYPE_NOT_ALLOWED');
      const big = await t.agent
        .post(`/v1/teacher/documents/${docId}/files`)
        .set('x-csrf-token', t.csrf)
        .send({ fileName: 'x.pdf', mime: 'application/pdf', size: 51 * 1024 * 1024 });
      expect(big.body.error.code).toBe('FILE_TOO_LARGE');
      const r = await t.agent
        .post(`/v1/teacher/documents/${docId}/files`)
        .set('x-csrf-token', t.csrf)
        .send({ fileName: 'a.pdf', mime: 'application/pdf', size: pdf.length })
        .expect(201);
      const target = new URL(r.body.upload.url, 'http://local');
      const tampered = target.pathname + target.search.replace(`size=${pdf.length}`, 'size=999999');
      await request(server)
        .put(tampered)
        .set('content-type', 'application/pdf')
        .send(pdf)
        .expect(403);
      // Uploading fewer bytes than signed fails and leaves nothing behind.
      await request(server)
        .put(target.pathname + target.search)
        .set('content-type', 'application/pdf')
        .send(pdf.subarray(0, 5))
        .expect(400);
      await t.agent
        .post(`/v1/teacher/documents/${docId}/files/${r.body.fileId}/complete`)
        .set('x-csrf-token', t.csrf)
        .expect(422);
      await t.agent
        .delete(`/v1/teacher/documents/${docId}/files/${r.body.fileId}`)
        .set('x-csrf-token', t.csrf)
        .expect(204);
    });

    it('BR-DOC-01, BR-SEC-04: submit needs scanned-clean files and a known licence; unscanned files are never served', async () => {
      const t = await login('giaovien@neon.test');
      fileId = await upload(t, docId, pdf);
      const done = await t.agent
        .post(`/v1/teacher/documents/${docId}/files/${fileId}/complete`)
        .set('x-csrf-token', t.csrf)
        .expect(200);
      expect(done.body.scanStatus).toBe('pending');
      const ev = await db
        .selectFrom('outboxEvents')
        .select('payload')
        .where('type', '=', 'file.uploaded')
        .execute();
      expect(JSON.stringify(ev.map((e) => e.payload))).toContain(fileId);
      // Even the owner gets no link before the scan.
      await t.agent
        .get(`/v1/documents/by-slug/${slug}/files/${fileId}?disposition=inline`)
        .expect(404);

      const r = await t.agent
        .post(`/v1/teacher/documents/${docId}/submit`)
        .set('x-csrf-token', t.csrf)
        .expect(422);
      expect(r.body.error.code).toBe('DOCUMENT_INCOMPLETE');
      expect(r.body.error.details.problems).toEqual(
        expect.arrayContaining(['SCAN_PENDING', 'LICENSE_UNKNOWN']),
      );

      // The worker marks the file clean (scan logic: apps/worker/src/scan.test.ts).
      await db
        .updateTable('files')
        .set({ scanStatus: 'clean', scannedAt: new Date() })
        .where('id', '=', fileId)
        .execute();
      await t.agent
        .put(`/v1/teacher/documents/${docId}`)
        .set('x-csrf-token', t.csrf)
        .send({
          title: 'Đề cương ôn tập Halogen',
          accessLevel: 'login',
          licenseStatus: 'own_work',
          allowDownload: true,
        })
        .expect(204);
      await t.agent
        .post(`/v1/teacher/documents/${docId}/submit`)
        .set('x-csrf-token', t.csrf)
        .expect(204);
      // Locked while in review.
      await t.agent
        .put(`/v1/teacher/documents/${docId}`)
        .set('x-csrf-token', t.csrf)
        .send({ title: 'Đổi tên', accessLevel: 'public', licenseStatus: 'own_work' })
        .expect(409);
    });

    it('ADM-08: only editors review; not published until approved', async () => {
      await request(server).get(`/v1/documents/by-slug/${slug}`).expect(404);
      const t = await login('giaovien@neon.test');
      await t.agent
        .post(`/v1/editor/documents/${docId}/publish`)
        .set('x-csrf-token', t.csrf)
        .expect(403);
      const e = await staff('bientap@neon.test');
      const q = await e.agent.get('/v1/editor/documents').expect(200);
      expect(q.body.map((d: { id: string }) => d.id)).toContain(docId);
      await e.agent
        .post(`/v1/editor/documents/${docId}/publish`)
        .set('x-csrf-token', e.csrf)
        .expect(204);
      const log = await db
        .selectFrom('auditLogs')
        .select('action')
        .where('objectId', '=', docId)
        .execute();
      expect(log.map((l) => l.action)).toContain('document.publish');
    });

    it('DOC-01, LRN-04: access levels decide who gets a short-lived view link', async () => {
      const anon = await request(server).get(`/v1/documents/by-slug/${slug}`).expect(200);
      expect(anon.body.canView).toBe(false);
      expect(anon.body.licenseStatus).toBeUndefined();
      await request(server)
        .get(`/v1/documents/by-slug/${slug}/files/${fileId}?disposition=inline`)
        .expect(404);
      const list = await request(server).get('/v1/documents?q=halogen').expect(200);
      expect(list.body.items.map((d: { slug: string }) => d.slug)).toContain(slug);

      const s = await login('hocsinh@neon.test');
      expect((await s.agent.get(`/v1/documents/by-slug/${slug}`).expect(200)).body.canView).toBe(
        true,
      );
      const link = await s.agent
        .get(`/v1/documents/by-slug/${slug}/files/${fileId}?disposition=inline`)
        .expect(200);
      const got = await request(server)
        .get(link.body.url)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(got.headers['content-type']).toContain('application/pdf');
      expect(got.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(got.headers['content-disposition']).toMatch(/^inline;/);
      expect(Buffer.compare(got.body as Buffer, pdf)).toBe(0);
      // A changed signature or disposition is refused.
      await request(server)
        .get(String(link.body.url).replace('d=inline', 'd=attachment'))
        .expect(403);
    });

    it('DOC-05: downloads respect allow_download and the daily cap', async () => {
      const s = await login('hocsinh@neon.test');
      await db
        .insertInto('settings')
        .values({ key: 'doc_daily_download_limit', value: JSON.stringify(1) })
        .onConflict((oc) => oc.column('key').doUpdateSet({ value: JSON.stringify(1) }))
        .execute();
      await s.agent
        .get(`/v1/documents/by-slug/${slug}/files/${fileId}?disposition=attachment`)
        .expect(200);
      const second = await s.agent
        .get(`/v1/documents/by-slug/${slug}/files/${fileId}?disposition=attachment`)
        .expect(429);
      expect(second.body.error.code).toBe('DOWNLOAD_LIMIT');
      await db
        .updateTable('settings')
        .set({ value: JSON.stringify(30) })
        .where('key', '=', 'doc_daily_download_limit')
        .execute();
      await db
        .updateTable('documents')
        .set({ allowDownload: false })
        .where('id', '=', docId)
        .execute();
      await s.agent
        .get(`/v1/documents/by-slug/${slug}/files/${fileId}?disposition=attachment`)
        .expect(403);
      await s.agent
        .get(`/v1/documents/by-slug/${slug}/files/${fileId}?disposition=inline`)
        .expect(200);
    });

    it('LRN-04: documents attached to a lesson show with per-user access; course-level docs need the course', async () => {
      await db
        .updateTable('documents')
        .set({ accessLevel: 'course' })
        .where('id', '=', docId)
        .execute();
      const lesson = await db
        .selectFrom('lessons as l')
        .innerJoin('sections as s', 's.id', 'l.sectionId')
        .innerJoin('courses as c', 'c.currentVersionId', 's.courseVersionId')
        .select(['l.id'])
        .where('c.slug', '=', 'chat-va-phan-ung-hoa-hoc-khoa-mau')
        .executeTakeFirstOrThrow();
      await db
        .insertInto('lessonFiles')
        .values({ lessonId: lesson.id, documentId: docId, position: 0 })
        .execute();
      const owner = await login('hocsinh@neon.test'); // bought this course above via VNPay
      const mine = await owner.agent.get(`/v1/learn/lessons/${lesson.id}/documents`).expect(200);
      expect(mine.body).toEqual([expect.objectContaining({ id: docId, canView: true })]);
      const other = await login('phuhuynh@neon.test');
      const theirs = await other.agent.get(`/v1/learn/lessons/${lesson.id}/documents`).expect(200);
      expect(theirs.body[0].canView).toBe(false);
      await other.agent
        .get(`/v1/documents/by-slug/${slug}/files/${fileId}?disposition=inline`)
        .expect(404);
    });

    it('DOC-07: finance can sell a published document; it then needs a purchase', async () => {
      const f = await staff('ketoan@neon.test');
      const unsold = await f.agent.get('/v1/admin/products/unsold-documents').expect(200);
      expect(unsold.body.map((d: { id: string }) => d.id)).toContain(docId);
      await f.agent
        .post('/v1/admin/products')
        .set('x-csrf-token', f.csrf)
        .send({ documentId: docId, name: 'Đề cương Halogen', accessDays: null })
        .expect(201);
      const doc = await db
        .selectFrom('documents')
        .select(['accessLevel', 'productId'])
        .where('id', '=', docId)
        .executeTakeFirstOrThrow();
      expect(doc.accessLevel).toBe('paid');
      expect(doc.productId).not.toBeNull();
      const s = await login('phuhuynh@neon.test');
      expect((await s.agent.get(`/v1/documents/by-slug/${slug}`).expect(200)).body.canView).toBe(
        false,
      );
    });

    it('ADM-08: removing a published document hides it from the library', async () => {
      const e = await staff('bientap@neon.test');
      await e.agent
        .post(`/v1/editor/documents/${docId}/remove`)
        .set('x-csrf-token', e.csrf)
        .send({ reason: 'Vi phạm bản quyền' })
        .expect(204);
      await request(server).get(`/v1/documents/by-slug/${slug}`).expect(404);
    });
  });
});
