/**
 * R1 integration tests against real PostgreSQL + Redis (CLAUDE.md: money, entitlement and
 * permissions must be tested before merge; tests reference BR codes).
 * Runs when TEST_DATABASE_URL and TEST_REDIS_URL point at a migrated, disposable database.
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createDb, createPool, sql, type Db } from '@neon/db';
import { createHmac } from 'node:crypto';
import Redis from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadConfig } from '../src/platform/config';
import { seedDemo, seedTaxonomy } from '../src/scripts/seed';

const DB_URL = process.env.TEST_DATABASE_URL;
const REDIS_URL = process.env.TEST_REDIS_URL;
const run = DB_URL && REDIS_URL ? describe : describe.skip;
const PASSWORD = 'Test#Password1';
const WEBHOOK_SECRET = 'integration-secret';

type Agent = { agent: ReturnType<typeof request.agent>; csrf: string; id: string };

run('R1 integration', () => {
  let app: INestApplication;
  let db: Db;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let redis: Redis;
  let key = 0;
  const idem = () => `it-key-${Date.now()}-${key++}`;

  async function login(email: string): Promise<Agent> {
    // Tests log in far more often than a person; clear the IP-wide window (the per-account limit stays tested below).
    const keys = await redis.keys('rl:login*');
    if (keys.length) await redis.del(...keys);
    const agent = request.agent(server);
    const res = await agent.post('/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    const cookies = res.headers['set-cookie'] as unknown as string[];
    const csrf = cookies
      .find((c) => c.startsWith('neon_csrf='))!
      .split(';')[0]!
      .split('=')[1]!;
    return { agent, csrf: decodeURIComponent(csrf), id: res.body.user.id };
  }

  async function product(slug: string): Promise<string> {
    const r = await request(server).get(`/v1/courses/${slug}`).expect(200);
    return r.body.product.id;
  }

  function checkout(u: Agent, productId: string, extra: Record<string, unknown> = {}) {
    return u.agent
      .post('/v1/checkout')
      .set('x-csrf-token', u.csrf)
      .set('idempotency-key', idem())
      .send({ items: [{ productId }], ...extra });
  }

  function sepay(body: Record<string, unknown>, secret = WEBHOOK_SECRET) {
    const raw = JSON.stringify(body);
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = 'sha256=' + createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex');
    return request(server)
      .post('/v1/webhooks/bank/sepay')
      .set('content-type', 'application/json')
      .set('x-sepay-timestamp', ts)
      .set('x-sepay-signature', sig)
      .send(raw);
  }

  let txId = 1_000_000;
  const transfer = (content: string, amount: number) =>
    sepay({
      id: txId++,
      gateway: 'VCB',
      transactionDate: '2026-12-11 10:00:00',
      accountNumber: '000000000000',
      content,
      transferType: 'in',
      transferAmount: amount,
      referenceCode: 'FT',
      description: '',
    });

  beforeAll(async () => {
    redis = new Redis(REDIS_URL!);
    await redis.flushdb();
    const pool = createPool(DB_URL!, 4);
    db = createDb(pool);
    await sql`TRUNCATE users, courses, products, orders, bank_transactions, outbox_events, idempotency_keys, media_assets, bank_accounts, coupons, taxonomy_nodes, audit_logs CASCADE`
      .execute(db)
      .catch(() => undefined);
    const tax = await seedTaxonomy(db);
    await seedDemo(db, tax, PASSWORD);
    const config = {
      ...loadConfig({
        DATABASE_URL: DB_URL!,
        REDIS_URL: REDIS_URL!,
        APP_ENV: 'development',
        BANK_SIMULATOR: 'true',
        SEPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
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
  });

  describe('identity and sessions', () => {
    it('BR-SEC-10: register does not reveal whether the email exists', async () => {
      const body = {
        email: 'hocsinh@neon.test',
        password: PASSWORD,
        displayName: 'Ai đó',
        role: 'student',
      };
      const a = await request(server).post('/v1/auth/register').send(body);
      const b = await request(server)
        .post('/v1/auth/register')
        .send({ ...body, email: 'moi-hoan-toan@neon.test' });
      expect(a.status).toBe(202);
      expect(b.status).toBe(202);
      expect(a.body).toEqual(b.body);
    });

    it('BR-SEC-07: unknown fields are rejected (no mass assignment of roles)', async () => {
      const r = await request(server)
        .post('/v1/auth/register')
        .send({
          email: 'x1@neon.test',
          password: PASSWORD,
          displayName: 'X Một',
          role: 'student',
          roles: ['admin'],
        });
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION_FAILED');
    });

    it('BR-SEC-07: self sign-up cannot pick a staff role', async () => {
      const r = await request(server)
        .post('/v1/auth/register')
        .send({ email: 'x2@neon.test', password: PASSWORD, displayName: 'X Hai', role: 'admin' });
      expect(r.status).toBe(400);
    });

    it('BR-SEC-03: reusing a rotated refresh token revokes the whole session family', async () => {
      const first = await request(server)
        .post('/v1/auth/login')
        .send({ email: 'phuhuynh@neon.test', password: PASSWORD })
        .expect(200);
      const rt = (first.headers['set-cookie'] as unknown as string[])
        .find((c) => c.startsWith('neon_rt='))!
        .split(';')[0]!;
      const rotated = await request(server).post('/v1/auth/refresh').set('cookie', rt).expect(200);
      const rt2 = (rotated.headers['set-cookie'] as unknown as string[])
        .find((c) => c.startsWith('neon_rt='))!
        .split(';')[0]!;
      const reuse = await request(server).post('/v1/auth/refresh').set('cookie', rt);
      expect(reuse.status).toBe(401);
      expect(reuse.body.error.code).toBe('SESSION_REUSED');
      // The newer token from the same family is now revoked too.
      expect((await request(server).post('/v1/auth/refresh').set('cookie', rt2)).status).toBe(401);
    });

    it('BR-SEC-02: login is rate limited per IP and email', async () => {
      await login('hocsinh@neon.test'); // resets the window first
      const statuses: number[] = [];
      for (let i = 0; i < 7; i++) {
        statuses.push(
          (
            await request(server)
              .post('/v1/auth/login')
              .send({ email: 'giaovien@neon.test', password: 'wrong-password' })
          ).status,
        );
      }
      expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
      expect(statuses).toContain(429);
    });

    it('CSRF: cookie-authenticated writes need the double-submit header', async () => {
      const u = await login('hocsinh@neon.test');
      const r = await u.agent.patch('/v1/me').send({ displayName: 'Học sinh mẫu' });
      expect(r.status).toBe(403);
      expect(r.body.error.code).toBe('CSRF_FAILED');
      await u.agent
        .patch('/v1/me')
        .set('x-csrf-token', u.csrf)
        .send({ displayName: 'Học sinh mẫu' })
        .expect(200);
    });
  });

  describe('permissions matrix (03-roles-permissions.md)', () => {
    it('student cannot reach finance or admin endpoints', async () => {
      const u = await login('hocsinh@neon.test');
      expect((await u.agent.get('/v1/admin/products')).status).toBe(403);
      expect((await u.agent.get('/v1/admin/users')).status).toBe(403);
      expect((await u.agent.get('/v1/editor/review-queue')).status).toBe(403);
    });

    it('BR-PAY-16: teachers and editors cannot set prices', async () => {
      const pid = await product('chat-va-phan-ung-hoa-hoc-khoa-mau');
      for (const email of ['giaovien@neon.test', 'bientap@neon.test']) {
        const u = await login(email);
        const r = await u.agent
          .post(`/v1/admin/products/${pid}/prices`)
          .set('x-csrf-token', u.csrf)
          .send({ amount: 1, reason: 'thử đổi giá' });
        expect(r.status).toBe(403);
      }
    });

    it('teachers cannot publish; editors cannot approve their own course', async () => {
      const t = await login('giaovien@neon.test');
      const c = await t.agent
        .post('/v1/teacher/courses')
        .set('x-csrf-token', t.csrf)
        .send({ title: 'Khóa kiểm thử quyền' })
        .expect(201);
      expect(
        (await t.agent.post(`/v1/editor/courses/${c.body.id}/publish`).set('x-csrf-token', t.csrf))
          .status,
      ).toBe(403);
      const e = await login('bientap@neon.test');
      const own = await e.agent
        .post('/v1/teacher/courses')
        .set('x-csrf-token', e.csrf)
        .send({ title: 'Khóa của biên tập' })
        .expect(201);
      await db
        .updateTable('courseVersions')
        .set({ state: 'in_review' })
        .where('courseId', '=', own.body.id)
        .execute();
      const r = await e.agent
        .post(`/v1/editor/courses/${own.body.id}/publish`)
        .set('x-csrf-token', e.csrf);
      expect(r.status).toBe(403);
    });

    it("BR-SEC-08: a teacher sees 404 for another author's course", async () => {
      const e = await login('bientap@neon.test');
      const c = await e.agent
        .post('/v1/teacher/courses')
        .set('x-csrf-token', e.csrf)
        .send({ title: 'Khóa riêng của biên tập' })
        .expect(201);
      const t = await login('giaovien@neon.test');
      expect((await t.agent.get(`/v1/teacher/courses/${c.body.id}`)).status).toBe(404);
    });
  });

  describe('commerce and bank transfer matching', () => {
    it('BR-PAY-17/18: order gets generated transfer content and a VietQR payload with the exact amount', async () => {
      const u = await login('hocsinh@neon.test');
      const r = await checkout(u, await product('chat-va-phan-ung-hoa-hoc-khoa-mau')).expect(201);
      const o = await u.agent.get(`/v1/orders/${r.body.orderCode}`).expect(200);
      expect(o.body.transferContent).toMatch(/^NEON DH\d+ CHAT VA PHAN UNG HOA HOC$/);
      expect(o.body.qrPayload).toContain(
        `54${String(o.body.total).length.toString().padStart(2, '0')}${o.body.total}`,
      );
      expect(o.body.qrPayload).toContain(o.body.transferContent);
    });

    it('idempotency: the same key returns the same order, a different body is refused', async () => {
      const u = await login('hocsinh@neon.test');
      const pid = await product('chat-va-phan-ung-hoa-hoc-khoa-mau');
      const k = idem();
      const a = await u.agent
        .post('/v1/checkout')
        .set('x-csrf-token', u.csrf)
        .set('idempotency-key', k)
        .send({ items: [{ productId: pid }] });
      const b = await u.agent
        .post('/v1/checkout')
        .set('x-csrf-token', u.csrf)
        .set('idempotency-key', k)
        .send({ items: [{ productId: pid }] });
      expect(a.body.orderCode).toBe(b.body.orderCode);
      const c = await u.agent
        .post('/v1/checkout')
        .set('x-csrf-token', u.csrf)
        .set('idempotency-key', k)
        .send({ items: [{ productId: pid }], couponCode: 'NEONTHU10' });
      expect(c.status).toBe(422);
    });

    it('BR-SEC-08: another user gets 404 for my order', async () => {
      const u = await login('hocsinh@neon.test');
      const r = await checkout(u, await product('chat-va-phan-ung-hoa-hoc-khoa-mau')).expect(201);
      const other = await login('giaovien@neon.test');
      expect((await other.agent.get(`/v1/orders/${r.body.orderCode}`)).status).toBe(404);
    });

    it('BR-PAY-19 + BR-ACC-01: short payment keeps the order pending; the rest completes it and grants access once', async () => {
      const u = await login('hocsinh@neon.test');
      const slug = 'kim-loai-kiem-va-hop-chat-khoa-mau';
      const r = await checkout(u, await product(slug)).expect(201);
      const order = (await u.agent.get(`/v1/orders/${r.body.orderCode}`)).body;
      expect((await u.agent.get(`/v1/learn/courses/${slug}`)).body.access).toBe(false);

      await transfer(`IBFT ${order.transferContent.toLowerCase()}`, 100_000).expect(200, {
        success: true,
      });
      let s = (await u.agent.get(`/v1/payments/${order.code}/status`)).body;
      expect(s).toMatchObject({ status: 'pending', amountDue: order.total - 100_000 });

      await transfer(order.transferContent, order.total - 100_000).expect(200);
      s = (await u.agent.get(`/v1/payments/${order.code}/status`)).body;
      expect(s.status).toBe('paid');
      expect((await u.agent.get(`/v1/learn/courses/${slug}`)).body.access).toBe(true);
      const ents = await db
        .selectFrom('entitlements as e')
        .innerJoin('orderItems as oi', 'oi.id', 'e.orderItemId')
        .innerJoin('orders as o', 'o.id', 'oi.orderId')
        .select('e.id')
        .where('o.code', '=', order.code)
        .execute();
      expect(ents).toHaveLength(1);
      // BR-ACC-02: 365 day product -> expiry set from the payment time.
      const ent = await db
        .selectFrom('entitlements')
        .select(['expiresAt', 'startsAt'])
        .where('id', '=', ents[0]!.id)
        .executeTakeFirstOrThrow();
      expect(Math.round((ent.expiresAt!.getTime() - ent.startsAt.getTime()) / 86_400_000)).toBe(
        365,
      );
    });

    it('BR-PAY-06/22: a replayed webhook is processed once', async () => {
      const u = await login('phuhuynh@neon.test');
      const r = await checkout(u, await product('chat-va-phan-ung-hoa-hoc-khoa-mau')).expect(201);
      const order = (await u.agent.get(`/v1/orders/${r.body.orderCode}`)).body;
      const body = {
        id: 777_001,
        gateway: 'VCB',
        transactionDate: '2026-12-11 10:00:00',
        accountNumber: '000000000000',
        content: order.transferContent,
        transferType: 'in',
        transferAmount: order.total,
      };
      await sepay(body).expect(200);
      await sepay(body).expect(200);
      const payments = await db
        .selectFrom('payments as p')
        .innerJoin('orders as o', 'o.id', 'p.orderId')
        .select('p.id')
        .where('o.code', '=', order.code)
        .execute();
      const txs = await db
        .selectFrom('bankTransactions')
        .select('id')
        .where('bankTxnRef', '=', 'sepay:777001')
        .execute();
      expect(payments).toHaveLength(1);
      expect(txs).toHaveLength(1);
    });

    it('BR-PAY-22: a wrong webhook signature is rejected', async () => {
      const r = await sepay(
        {
          id: 1,
          transactionDate: '2026-12-11 10:00:00',
          accountNumber: '000000000000',
          content: 'x',
          transferType: 'in',
          transferAmount: 1,
        },
        'wrong-secret',
      );
      expect(r.status).toBe(401);
    });

    it('BR-PAY-21: unmatched transfer is matched manually with a reason; the payer cannot match their own order', async () => {
      const fin = await login('ketoan@neon.test');
      await transfer('chuyen tien hoc cho chau', 490_000).expect(200);
      const list = await fin.agent.get('/v1/admin/bank-transactions?status=unmatched').expect(200);
      const tx = list.body[0];
      expect(tx.status).toBe('unmatched');
      // Finance user's own order:
      const own = await checkout(fin, await product('chat-va-phan-ung-hoa-hoc-khoa-mau'));
      if (own.status === 201) {
        const self = await fin.agent
          .post(`/v1/admin/bank-transactions/${tx.id}/match`)
          .set('x-csrf-token', fin.csrf)
          .send({ orderCode: own.body.orderCode, reason: 'thử tự khớp' });
        expect(self.status).toBe(422);
      }
      const u = await login('phuhuynh@neon.test');
      const r = await checkout(u, await product('chat-va-phan-ung-hoa-hoc-khoa-mau')).expect(201);
      await fin.agent
        .post(`/v1/admin/bank-transactions/${tx.id}/match`)
        .set('x-csrf-token', fin.csrf)
        .send({ orderCode: r.body.orderCode, reason: 'Phụ huynh gọi điện xác nhận' })
        .expect(204);
      expect((await u.agent.get(`/v1/payments/${r.body.orderCode}/status`)).body.status).toBe(
        'paid',
      );
      const audits = await db
        .selectFrom('auditLogs')
        .select('reason')
        .where('action', '=', 'bank_tx.manual_match')
        .execute();
      expect(audits.some((a) => a.reason === 'Phụ huynh gọi điện xác nhận')).toBe(true);
    });

    it('BR-PAY-16/23: archived products cannot be ordered; a new price applies to new orders only', async () => {
      const fin = await login('admin@neon.test');
      const pid = await product('chat-va-phan-ung-hoa-hoc-khoa-mau');
      const u = await login('hocsinh@neon.test');
      const before = await checkout(u, pid).expect(201);
      await fin.agent
        .post(`/v1/admin/products/${pid}/prices`)
        .set('x-csrf-token', fin.csrf)
        .send({ amount: 450_000, reason: 'Điều chỉnh nhỏ' })
        .expect(204);
      const after = await checkout(u, pid).expect(201);
      const [o1, o2] = await Promise.all([
        u.agent.get(`/v1/orders/${before.body.orderCode}`),
        u.agent.get(`/v1/orders/${after.body.orderCode}`),
      ]);
      expect(o1.body.total).toBe(490_000);
      expect(o2.body.total).toBe(450_000);
      // PAY-13: a >30% change needs the password.
      const big = await fin.agent
        .post(`/v1/admin/products/${pid}/prices`)
        .set('x-csrf-token', fin.csrf)
        .send({ amount: 100_000, reason: 'Giảm sâu' });
      expect(big.status).toBe(403);
      expect(big.body.error.code).toBe('REAUTH_REQUIRED');
      await fin.agent
        .patch(`/v1/admin/products/${pid}`)
        .set('x-csrf-token', fin.csrf)
        .send({ status: 'archived' })
        .expect(204);
      const blocked = await checkout(u, pid);
      expect(blocked.status).toBe(422);
      expect(blocked.body.error.code).toBe('PRODUCT_NOT_SELLABLE');
      await fin.agent
        .patch(`/v1/admin/products/${pid}`)
        .set('x-csrf-token', fin.csrf)
        .send({ status: 'active' })
        .expect(204);
    });

    it('BR-PAY-14: a parent buys for a linked child; access goes to the child, not the parent', async () => {
      const parent = await login('phuhuynh@neon.test');
      const child = await login('hocsinh@neon.test');
      const slug = 'kim-loai-kiem-va-hop-chat-khoa-mau';
      const r = await parent.agent
        .post('/v1/checkout')
        .set('x-csrf-token', parent.csrf)
        .set('idempotency-key', idem())
        .send({ items: [{ productId: await product(slug), beneficiaryId: child.id }] })
        .expect(201);
      const o = (await parent.agent.get(`/v1/orders/${r.body.orderCode}`)).body;
      await transfer(o.transferContent, o.total).expect(200);
      expect((await parent.agent.get(`/v1/learn/courses/${slug}`)).body.access).toBe(false);
      expect((await child.agent.get(`/v1/learn/courses/${slug}`)).body.access).toBe(true);
      const stranger = await login('giaovien@neon.test');
      const bad = await stranger.agent
        .post('/v1/checkout')
        .set('x-csrf-token', stranger.csrf)
        .set('idempotency-key', idem())
        .send({ items: [{ productId: await product(slug), beneficiaryId: child.id }] });
      expect(bad.status).toBe(422);
      expect(bad.body.error.code).toBe('BENEFICIARY_NOT_LINKED');
    });
  });

  describe('learning', () => {
    it('BR-SEC-08 / SEO-06: paid lessons are 404 without access; free previews are open to guests', async () => {
      const course = (
        await request(server).get('/v1/learn/courses/chat-va-phan-ung-hoa-hoc-khoa-mau').expect(200)
      ).body;
      const lessons = course.sections.flatMap(
        (s: { lessons: { id: string; locked: boolean; isFreePreview: boolean }[] }) => s.lessons,
      );
      const paid = lessons.find((l: { locked: boolean }) => l.locked);
      const free = lessons.find((l: { isFreePreview: boolean }) => l.isFreePreview);
      expect((await request(server).get(`/v1/learn/lessons/${paid.id}`)).status).toBe(404);
      expect((await request(server).get(`/v1/learn/lessons/${free.id}`)).status).toBe(200);
    });
  });
});
