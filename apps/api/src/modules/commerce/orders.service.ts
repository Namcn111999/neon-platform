import { Inject, Injectable } from '@nestjs/common';
import { audit, emitEvent, getSetting, sql, type Db, type Tx } from '@neon/db';
import {
  buildTransferContent,
  buildVietQrPayload,
  canTransitionOrder,
  couponDiscount,
} from '@neon/shared';
import type { CurrentUser } from '../../platform/auth/public.decorator';
import { DB } from '../../platform/database/database.module';
import { conflict, notFound, rule } from '../../platform/http/errors';
import { FamilyService } from '../identity/family.service';
import { IdentityService } from '../identity/identity.service';
import { EntitlementService } from './entitlement.service';

const FINANCE = ['finance', 'admin'];

/** Checkout and orders (PAY-01..05, PAY-09, PAY-14). Prices always come from the server (BR-SEC-07). */
@Injectable()
export class OrdersService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly identity: IdentityService,
    private readonly family: FamilyService,
    private readonly entitlements: EntitlementService,
  ) {}

  async checkout(
    user: CurrentUser,
    input: { items: { productId: string; beneficiaryId?: string }[]; couponCode?: string },
    idempotencyKey: string,
  ) {
    const me = await this.identity.me(user.id);
    const beneficiaries = new Set(input.items.map((i) => i.beneficiaryId ?? user.id));
    for (const b of beneficiaries) {
      if (b === user.id) {
        if (!me.emailVerified) throw rule('EMAIL_NOT_VERIFIED', 'Verify your email before buying');
        if (!me.canPurchase)
          throw rule('GUARDIAN_CONSENT_REQUIRED', 'A linked parent must agree before you can buy');
      } else if (!(await this.family.isActiveChild(user.id, b))) {
        throw rule('BENEFICIARY_NOT_LINKED', 'You can only buy for a linked child'); // BR-PAY-14
      }
    }
    if (!me.emailVerified) throw rule('EMAIL_NOT_VERIFIED', 'Verify your email before buying');

    const ttlMinutes = Number(await getSetting(this.db, 'order_ttl_minutes', 30));
    return this.db.transaction().execute(async (tx) => {
      const productIds = [...new Set(input.items.map((i) => i.productId))];
      const products = (
        await tx.selectFrom('sellableProducts').selectAll().where('id', 'in', productIds).execute()
      ).map((p) => ({ ...p, id: p.id!, name: p.name!, type: p.type! }));
      if (products.length !== productIds.length)
        throw rule('PRODUCT_NOT_SELLABLE', 'A product is not for sale'); // BR-PAY-16
      const account = await tx
        .selectFrom('bankAccounts')
        .selectAll()
        .where('isActive', '=', true)
        .executeTakeFirst();

      const lines = input.items.map((i) => {
        const p = products.find((x) => x.id === i.productId)!;
        return {
          product: p,
          beneficiaryId: i.beneficiaryId ?? user.id,
          unitPrice: p.price as bigint,
        };
      });
      const subtotal = lines.reduce((s, l) => s + l.unitPrice, 0n);
      if (subtotal > 0n && !account)
        throw rule('NO_RECEIVING_ACCOUNT', 'Bank transfer is not configured yet');

      let discount = 0n;
      let couponId: string | null = null;
      if (input.couponCode) {
        const c = await this.lockUsableCoupon(tx, input.couponCode, user.id);
        discount = couponDiscount(subtotal, {
          kind: c.kind as 'percent' | 'fixed',
          value: c.value as bigint,
          minOrder: c.minOrder as bigint,
        });
        if (discount === 0n)
          throw rule('COUPON_MIN_ORDER', 'Order does not reach the coupon minimum');
        couponId = c.id;
      }
      const total = subtotal - discount;
      const seq = await sql<{ n: string }>`select nextval('order_code_seq')::text as n`.execute(tx);
      const code = `DH-${seq.rows[0]!.n}`;
      const transferContent =
        total > 0n
          ? buildTransferContent(
              code,
              lines.map((l) => l.product.name),
            )
          : null;
      const order = await tx
        .insertInto('orders')
        .values({
          code,
          payerId: user.id,
          subtotal,
          discount,
          total,
          expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
          idempotencyKey,
          transferContent,
          bankAccountId: total > 0n ? account!.id : null,
        })
        .returning(['id', 'code'])
        .executeTakeFirstOrThrow();
      await tx
        .insertInto('orderItems')
        .values(
          lines.map((l) => ({
            orderId: order.id,
            productId: l.product.id,
            beneficiaryId: l.beneficiaryId,
            unitPrice: l.unitPrice,
            lineTotal: l.unitPrice,
            // BR-PAY-02: price and name frozen at order time.
            productSnapshot: JSON.stringify({
              name: l.product.name,
              type: l.product.type,
              price: l.unitPrice.toString(),
              listAmount: l.product.listAmount?.toString() ?? null,
              accessDays: l.product.accessDays,
            }),
          })),
        )
        .execute();
      if (couponId)
        await tx
          .insertInto('couponRedemptions')
          .values({ couponId, orderId: order.id, userId: user.id })
          .execute();

      if (total === 0n) {
        // Free (fully discounted) order: confirmed by the server immediately.
        const now = new Date();
        await tx
          .updateTable('orders')
          .set({ status: 'paid', paidAt: now })
          .where('id', '=', order.id)
          .execute();
        await this.entitlements.grantForOrder(tx, order.id, now);
        await emitEvent(tx, 'order.paid', { orderId: order.id, code }, order.id);
      } else {
        await emitEvent(tx, 'order.created', { orderId: order.id, code }, order.id);
      }
      return { orderCode: order.code };
    });
  }

  /** BR-PAY-10: validity, limits and per-user use are checked on the server and the use is reserved. */
  private async lockUsableCoupon(tx: Tx, code: string, userId: string) {
    const c = await tx
      .selectFrom('coupons')
      .selectAll()
      .where('code', '=', code)
      .forUpdate()
      .executeTakeFirst();
    const now = new Date();
    if (
      !c ||
      c.status !== 'active' ||
      (c.startsAt && c.startsAt > now) ||
      (c.endsAt && c.endsAt <= now)
    ) {
      throw rule('COUPON_INVALID', 'Coupon is not valid');
    }
    const counts = await tx
      .selectFrom('couponRedemptions')
      .select([
        sql<number>`count(*)::int`.as('total'),
        sql<number>`count(*) filter (where user_id = ${userId})::int`.as('mine'),
      ])
      .where('couponId', '=', c.id)
      .where('releasedAt', 'is', null)
      .executeTakeFirstOrThrow();
    if (c.maxUses !== null && counts.total >= c.maxUses)
      throw rule('COUPON_EXHAUSTED', 'Coupon has been used up');
    if (counts.mine >= c.perUserLimit)
      throw rule('COUPON_ALREADY_USED', 'You already used this coupon');
    return c;
  }

  async validateCoupon(user: CurrentUser, code: string, productIds: string[]) {
    const products = await this.db
      .selectFrom('sellableProducts')
      .select(['id', 'price'])
      .where('id', 'in', productIds)
      .execute();
    const subtotal = products.reduce((s, p) => s + (p.price as bigint), 0n);
    return this.db.transaction().execute(async (tx) => {
      const c = await this.lockUsableCoupon(tx, code, user.id);
      const discount = couponDiscount(subtotal, {
        kind: c.kind as 'percent' | 'fixed',
        value: c.value as bigint,
        minOrder: c.minOrder as bigint,
      });
      return { valid: discount > 0n, discount, subtotal, total: subtotal - discount };
    });
  }

  private async loadOrder(code: string) {
    return this.db.selectFrom('orders').selectAll().where('code', '=', code).executeTakeFirst();
  }

  private canSee(user: CurrentUser, order: { payerId: string }, beneficiaryIds: string[]) {
    return (
      order.payerId === user.id ||
      beneficiaryIds.includes(user.id) ||
      user.roles.some((r) => FINANCE.includes(r))
    );
  }

  /** Order detail with the VietQR payload generated on the server (BR-PAY-18). 404 if not yours (BR-SEC-08). */
  async detail(user: CurrentUser, code: string) {
    const order = await this.loadOrder(code);
    if (!order) throw notFound('Order');
    const items = await this.db
      .selectFrom('orderItems as oi')
      .innerJoin('users as u', 'u.id', 'oi.beneficiaryId')
      .select([
        'oi.id',
        'oi.productId',
        'oi.unitPrice',
        'oi.lineTotal',
        'oi.productSnapshot',
        'oi.beneficiaryId',
        'u.displayName as beneficiaryName',
      ])
      .where('oi.orderId', '=', order.id)
      .execute();
    if (
      !this.canSee(
        user,
        order,
        items.map((i) => i.beneficiaryId),
      )
    )
      throw notFound('Order');
    const received = await this.receivedFor(order.id);
    const account = order.bankAccountId
      ? await this.db
          .selectFrom('bankAccounts')
          .select(['bankBin', 'bankName', 'accountNo', 'accountName'])
          .where('id', '=', order.bankAccountId)
          .executeTakeFirst()
      : undefined;
    const due = (order.total as bigint) - received;
    const showQr =
      account &&
      order.transferContent &&
      (order.status === 'pending' || order.status === 'expired') &&
      due > 0n;
    return {
      code: order.code,
      status: order.status,
      subtotal: order.subtotal,
      discount: order.discount,
      total: order.total,
      received,
      amountDue: due > 0n ? due : 0n,
      expiresAt: order.expiresAt,
      paidAt: order.paidAt,
      createdAt: order.createdAt,
      transferContent: order.transferContent,
      bank: account ?? null,
      qrPayload: showQr
        ? buildVietQrPayload({
            bankBin: account.bankBin,
            accountNo: account.accountNo,
            amount: due,
            content: order.transferContent!,
          })
        : null,
      items: items.map((i) => ({
        productId: i.productId,
        name: (i.productSnapshot as { name?: string }).name ?? '',
        unitPrice: i.unitPrice,
        beneficiaryName: i.beneficiaryName,
        forSelf: i.beneficiaryId === order.payerId,
      })),
    };
  }

  async status(user: CurrentUser, code: string) {
    const d = await this.detail(user, code);
    return {
      status: d.status,
      amountDue: d.amountDue,
      received: d.received,
      paidAt: d.paidAt,
      expiresAt: d.expiresAt,
    };
  }

  async receivedFor(orderId: string, db: Db | Tx = this.db): Promise<bigint> {
    const r = await db
      .selectFrom('bankTransactions')
      .select(sql<string>`coalesce(sum(amount), 0)::text`.as('s'))
      .where('matchedOrderId', '=', orderId)
      .where('status', 'in', ['matched', 'amount_short', 'amount_over', 'late', 'manual'])
      .executeTakeFirstOrThrow();
    return BigInt(r.s);
  }

  mine(user: CurrentUser) {
    return this.db
      .selectFrom('orders as o')
      .select([
        'o.code',
        'o.status',
        'o.total',
        'o.createdAt',
        'o.paidAt',
        'o.expiresAt',
        sql<
          string[]
        >`(select array_agg(oi.product_snapshot->>'name') from order_items oi where oi.order_id = o.id)`.as(
          'items',
        ),
      ])
      .where('o.payerId', '=', user.id)
      .orderBy('o.createdAt', 'desc')
      .limit(100)
      .execute();
  }

  async cancel(user: CurrentUser, code: string) {
    await this.db.transaction().execute(async (tx) => {
      const order = await tx
        .selectFrom('orders')
        .select(['id', 'status', 'payerId'])
        .where('code', '=', code)
        .forUpdate()
        .executeTakeFirst();
      if (!order || order.payerId !== user.id) throw notFound('Order');
      if (!canTransitionOrder(order.status, 'cancelled'))
        throw conflict('ORDER_NOT_PENDING', 'Only pending orders can be cancelled');
      if ((await this.receivedFor(order.id, tx)) > 0n)
        throw conflict(
          'ORDER_PARTIALLY_PAID',
          'Money already received for this order; contact support',
        );
      await tx
        .updateTable('orders')
        .set({ status: 'cancelled' })
        .where('id', '=', order.id)
        .execute();
      await tx
        .updateTable('couponRedemptions')
        .set({ releasedAt: new Date() })
        .where('orderId', '=', order.id)
        .where('releasedAt', 'is', null)
        .execute();
    });
  }

  // ---------- finance ----------

  adminList(filter: { status?: string; q?: string; days: number }) {
    let q = this.db
      .selectFrom('orders as o')
      .innerJoin('users as u', 'u.id', 'o.payerId')
      .select([
        'o.id',
        'o.code',
        'o.status',
        'o.total',
        'o.discount',
        'o.createdAt',
        'o.paidAt',
        'u.email as payerEmail',
        'u.displayName as payerName',
        sql<
          string[]
        >`(select array_agg(oi.product_snapshot->>'name') from order_items oi where oi.order_id = o.id)`.as(
          'items',
        ),
      ])
      .where('o.createdAt', '>', new Date(Date.now() - filter.days * 86_400_000)); // mandatory date window (04-data-growth.md)
    if (filter.status) q = q.where('o.status', '=', filter.status);
    if (filter.q)
      q = q.where((eb) =>
        eb.or([
          eb('o.code', '=', filter.q!.toUpperCase()),
          eb('u.email', '=', filter.q!.toLowerCase()),
        ]),
      );
    return q.orderBy('o.createdAt', 'desc').limit(200).execute();
  }

  async revenueSummary(days: number) {
    const since = new Date(Date.now() - days * 86_400_000);
    const r = await this.db
      .selectFrom('orders')
      .select([
        sql<string>`coalesce(sum(total) filter (where status in ('paid','partially_refunded','refunded')), 0)::text`.as(
          'gross',
        ),
        sql<number>`count(*) filter (where status = 'paid')::int`.as('paidCount'),
        sql<number>`count(*) filter (where status = 'pending')::int`.as('pendingCount'),
        sql<number>`count(*) filter (where status = 'expired')::int`.as('expiredCount'),
      ])
      .where('createdAt', '>', since)
      .executeTakeFirstOrThrow();
    const refunded = await this.db
      .selectFrom('refunds')
      .select(sql<string>`coalesce(sum(amount), 0)::text`.as('s'))
      .where('status', '=', 'completed')
      .where('createdAt', '>', since)
      .executeTakeFirstOrThrow();
    return {
      days,
      gross: BigInt(r.gross),
      refunded: BigInt(refunded.s),
      net: BigInt(r.gross) - BigInt(refunded.s),
      paidCount: r.paidCount,
      pendingCount: r.pendingCount,
      expiredCount: r.expiredCount,
    };
  }

  /**
   * PAY-07, BR-PAY-11/12: refunds of bank transfers are paid out manually, so finance records the
   * outgoing transfer reference. Full refunds revoke access. Exceptions to the policy window are explicit.
   */
  async refund(
    actor: CurrentUser,
    code: string,
    input: { amount: bigint; reason: string; reference: string; overridePolicy: boolean },
    ip?: string,
  ) {
    return this.db.transaction().execute(async (tx) => {
      const order = await tx
        .selectFrom('orders')
        .selectAll()
        .where('code', '=', code)
        .forUpdate()
        .executeTakeFirst();
      if (!order) throw notFound('Order');
      if (order.payerId === actor.id)
        throw rule('SELF_APPROVAL', 'You cannot refund your own order');
      if (!['paid', 'partially_refunded'].includes(order.status))
        throw conflict('ORDER_NOT_PAID', 'Only paid orders can be refunded');
      const done = await tx
        .selectFrom('refunds')
        .select(sql<string>`coalesce(sum(amount),0)::text`.as('s'))
        .where('orderId', '=', order.id)
        .where('status', '=', 'completed')
        .executeTakeFirstOrThrow();
      const remaining = (order.total as bigint) - BigInt(done.s);
      if (input.amount > remaining)
        throw rule('REFUND_EXCEEDS_PAID', 'Refund exceeds the amount paid', { remaining });
      const windowDays = Number(await getSetting(tx, 'refund_window_days', 7));
      const inWindow =
        order.paidAt && Date.now() - order.paidAt.getTime() <= windowDays * 86_400_000;
      if (!inWindow && !input.overridePolicy)
        throw rule(
          'REFUND_OUTSIDE_POLICY',
          'Outside the refund window; tick override to approve an exception',
        );
      const refund = await tx
        .insertInto('refunds')
        .values({
          orderId: order.id,
          amount: input.amount,
          reason: `${input.reason} [ref: ${input.reference}]`,
          status: 'completed',
          requestedBy: actor.id,
          approvedBy: actor.id,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const full = input.amount === remaining;
      const next = full ? 'refunded' : 'partially_refunded';
      await tx.updateTable('orders').set({ status: next }).where('id', '=', order.id).execute();
      if (full) await this.entitlements.revokeForOrder(tx, order.id);
      await audit(tx, {
        actorId: actor.id,
        actorIp: ip,
        action: 'order.refund',
        objectType: 'order',
        objectId: order.id,
        before: { status: order.status },
        after: { status: next, amount: input.amount, override: input.overridePolicy },
        reason: input.reason,
      });
      await emitEvent(
        tx,
        'order.refunded',
        { orderId: order.id, code, amount: input.amount.toString(), full },
        order.id,
      );
      return { refundId: refund.id, status: next };
    });
  }

  async ordersCsv(days: number): Promise<string> {
    const rows = await this.db
      .selectFrom('orders as o')
      .innerJoin('users as u', 'u.id', 'o.payerId')
      .leftJoin('couponRedemptions as cr', 'cr.orderId', 'o.id')
      .leftJoin('coupons as c', 'c.id', 'cr.couponId')
      .select([
        'o.code',
        'o.status',
        'o.createdAt',
        'o.paidAt',
        'o.subtotal',
        'o.discount',
        'o.total',
        'u.email',
        'c.code as coupon',
        sql<string>`(select string_agg(oi.product_snapshot->>'name', '; ') from order_items oi where oi.order_id = o.id)`.as(
          'items',
        ),
        sql<string>`(select coalesce(sum(r.amount), 0)::text from refunds r where r.order_id = o.id and r.status = 'completed')`.as(
          'refunded',
        ),
        sql<string>`(select string_agg(distinct p.provider, ',') from payments p where p.order_id = o.id and p.status = 'succeeded')`.as(
          'method',
        ),
      ])
      .where('o.createdAt', '>', new Date(Date.now() - days * 86_400_000))
      .orderBy('o.createdAt', 'desc')
      .limit(50_000)
      .execute();
    const esc = (v: unknown) => {
      const t =
        v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v);
      // Prevent spreadsheet formula injection and quote every field.
      const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = [
      'Ma don',
      'Trang thai',
      'Tao luc (UTC)',
      'Thanh toan luc (UTC)',
      'Tam tinh',
      'Giam gia',
      'Tong',
      'Da hoan',
      'Ma giam gia',
      'Phuong thuc',
      'Nguoi mua',
      'San pham',
    ];
    const lines = rows.map((r) =>
      [
        r.code,
        r.status,
        r.createdAt,
        r.paidAt,
        r.subtotal,
        r.discount,
        r.total,
        r.refunded,
        r.coupon,
        r.method,
        r.email,
        r.items,
      ]
        .map(esc)
        .join(','),
    );
    return [header.map(esc).join(','), ...lines].join('\r\n') + '\r\n';
  }
}
