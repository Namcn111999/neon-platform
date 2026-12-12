import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { emitEvent, getSetting, sql, type Db, type Tx } from '@neon/db';
import { compactOrderCode } from '@neon/shared';
import type { Pool } from 'pg';
import type { CurrentUser } from '../../platform/auth/public.decorator';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { DB, PG_POOL } from '../../platform/database/database.module';
import { conflict, notFound, rule } from '../../platform/http/errors';
import { EntitlementService } from '../commerce/entitlement.service';
import { OrdersService } from '../commerce/orders.service';
import {
  Callback,
  GatewayId,
  MomoGateway,
  PaymentGateway,
  PayosGateway,
  VnpayGateway,
} from './gateways';

export type CallbackOutcome = 'ok' | 'failed_recorded' | 'already' | 'not_found' | 'invalid_amount';

const GATEWAY_NAMES: Record<GatewayId, string> = {
  vnpay: 'VNPay',
  momo: 'Ví MoMo',
  payos: 'payOS (VietQR)',
};
const RECONCILE_LOCK = 7101;

/** PAY-03/04/06: gateway payments, confirmation only from signed callbacks, periodic reconciliation. */
@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Payments');
  readonly gateways = new Map<GatewayId, PaymentGateway>();
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly orders: OrdersService,
    private readonly entitlements: EntitlementService,
  ) {
    if (config.vnpay) this.gateways.set('vnpay', new VnpayGateway(config.vnpay));
    if (config.momo) this.gateways.set('momo', new MomoGateway(config.momo));
    if (config.payos) this.gateways.set('payos', new PayosGateway(config.payos));
  }

  onModuleInit(): void {
    if (this.gateways.size === 0 || process.env.JEST_WORKER_ID) return;
    // PAY-06: every 10 minutes ask gateways about payments that never got a callback.
    this.timer = setInterval(
      () => void this.reconcileExclusive().catch((err) => this.logger.error(err)),
      10 * 60_000,
    );
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async methods() {
    const bank = await this.db
      .selectFrom('bankAccounts')
      .select('id')
      .where('isActive', '=', true)
      .executeTakeFirst();
    return [
      ...(bank ? [{ id: 'bank_qr', name: 'Chuyển khoản QR (VietQR)' }] : []),
      ...[...this.gateways.keys()].map((id) => ({ id, name: GATEWAY_NAMES[id] })),
    ];
  }

  /** Starts a gateway payment for a pending order the user owns; returns where to send the browser. */
  async start(user: CurrentUser, orderCode: string, provider: GatewayId, ip: string) {
    const gateway = this.gateways.get(provider);
    if (!gateway) throw rule('GATEWAY_NOT_AVAILABLE', 'This payment method is not available');
    const order = await this.db
      .selectFrom('orders')
      .selectAll()
      .where('code', '=', orderCode)
      .executeTakeFirst();
    if (!order || order.payerId !== user.id) throw notFound('Order');
    if (order.status !== 'pending' || order.expiresAt <= new Date())
      throw conflict('ORDER_NOT_PENDING', 'Order is not waiting for payment');
    if ((await this.orders.receivedFor(order.id)) > 0n)
      throw conflict('ORDER_PARTIALLY_PAID', 'Money already received for this order');
    const total = order.total as bigint;
    if (total <= 0n) throw conflict('ORDER_NOT_PENDING', 'Nothing to pay');

    const ttl = Number(await getSetting(this.db, 'gateway_payment_ttl_minutes', 15));
    const expiresAt = new Date(
      Math.min(
        Date.now() + ttl * 60_000,
        Math.max(order.expiresAt.getTime(), Date.now() + 5 * 60_000),
      ),
    );
    const ref =
      provider === 'payos'
        ? (
            await sql<{ n: string }>`select nextval('payos_order_code_seq')::text as n`.execute(
              this.db,
            )
          ).rows[0]!.n
        : `${compactOrderCode(order.code)}T${Date.now().toString(36).toUpperCase()}`;
    const payment = await this.db
      .insertInto('payments')
      .values({ orderId: order.id, provider, providerRef: ref, amount: total, status: 'initiated' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const base = this.config.webUrl.replace(/\/$/, '');
    try {
      const r = await gateway.create({
        ref,
        amount: total,
        orderCode: order.code,
        description: `Thanh toan don ${compactOrderCode(order.code)}`,
        returnUrl: `${base}/don-hang/${order.code}?cong=${provider}`,
        ipnUrl: `${base}/v1/webhooks/${provider}`,
        ip: ip.replace(/^::ffff:/, '') || '127.0.0.1',
        expiresAt,
      });
      await this.db
        .updateTable('payments')
        .set({ checkoutUrl: r.checkoutUrl })
        .where('id', '=', payment.id)
        .execute();
      return { checkoutUrl: r.checkoutUrl };
    } catch (err) {
      this.logger.error({ err, provider, orderCode }, 'gateway create failed');
      await this.db
        .updateTable('payments')
        .set({ status: 'failed', failedReason: 'create_failed' })
        .where('id', '=', payment.id)
        .execute();
      throw rule(
        'GATEWAY_UNAVAILABLE',
        'The payment gateway is not responding, please try another method',
      );
    }
  }

  private async stillSellableAtSamePrice(tx: Tx, orderId: string): Promise<boolean> {
    const rows = await tx
      .selectFrom('orderItems as oi')
      .leftJoin('sellableProducts as sp', 'sp.id', 'oi.productId')
      .select(['oi.unitPrice', 'sp.price'])
      .where('oi.orderId', '=', orderId)
      .execute();
    return (
      rows.length > 0 &&
      rows.every((r) => r.price !== null && (r.price as bigint) === (r.unitPrice as bigint))
    );
  }

  /**
   * Applies a verified callback. Idempotent: replays end as 'already' (BR-PAY-06). Access is granted in
   * the same transaction as the payment and order change, with an outbox event (BR-PAY-09).
   */
  async applyCallback(provider: GatewayId, cb: Callback): Promise<CallbackOutcome> {
    return this.db.transaction().execute(async (tx) => {
      const payment = await tx
        .selectFrom('payments')
        .selectAll()
        .where('provider', '=', provider)
        .where('providerRef', '=', cb.ref)
        .forUpdate()
        .executeTakeFirst();
      if (!payment) return 'not_found';
      if (payment.status !== 'initiated') return 'already';
      const raw = JSON.stringify(cb.raw ?? null);
      if (cb.amount !== (payment.amount as bigint)) {
        await emitEvent(tx, 'finance.alert', {
          kind: 'gateway_amount_mismatch',
          provider,
          ref: cb.ref,
          expected: String(payment.amount),
          got: cb.amount.toString(),
        });
        return 'invalid_amount';
      }
      if (!cb.success) {
        await tx
          .updateTable('payments')
          .set({ status: 'failed', failedReason: cb.reason?.slice(0, 200) ?? 'failed', raw })
          .where('id', '=', payment.id)
          .execute();
        return 'failed_recorded';
      }
      const order = await tx
        .selectFrom('orders')
        .selectAll()
        .where('id', '=', payment.orderId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const now = new Date();
      const paidOther =
        order.status === 'paid' ||
        order.status === 'refunded' ||
        order.status === 'partially_refunded';
      if (paidOther) {
        // Paid twice (e.g. QR and gateway): keep the record, finance refunds the second payment.
        await tx
          .updateTable('payments')
          .set({
            status: 'failed',
            failedReason: 'order_already_paid_refund_needed',
            providerTxnId: cb.providerTxnId,
            raw,
          })
          .where('id', '=', payment.id)
          .execute();
        await emitEvent(tx, 'finance.alert', {
          kind: 'duplicate_payment',
          provider,
          orderCode: order.code,
          amount: cb.amount.toString(),
        });
        return 'ok';
      }
      const late = order.status !== 'pending' || order.expiresAt <= now;
      // BR-PAY-20: a late payment restores the order only if it is still sold at the same price.
      const restorable = !late || (await this.stillSellableAtSamePrice(tx, order.id));
      await tx
        .updateTable('payments')
        .set({ status: 'succeeded', succeededAt: now, providerTxnId: cb.providerTxnId, raw })
        .where('id', '=', payment.id)
        .execute();
      if (restorable && (order.status === 'pending' || order.status === 'expired')) {
        await tx
          .updateTable('orders')
          .set({ status: 'paid', paidAt: now })
          .where('id', '=', order.id)
          .execute();
        await this.entitlements.grantForOrder(tx, order.id, now);
        await emitEvent(tx, 'order.paid', { orderId: order.id, code: order.code }, order.id);
        if (late)
          await emitEvent(tx, 'finance.alert', {
            kind: 'late',
            provider,
            orderCode: order.code,
            restorable: true,
          });
      } else {
        // BR-PAY-20: late and no longer sold at that price -> finance refunds or re-prices by hand.
        await emitEvent(tx, 'finance.alert', {
          kind: 'late',
          provider,
          orderCode: order.code,
          restorable: false,
          amount: cb.amount.toString(),
        });
      }
      return 'ok';
    });
  }

  /** PAY-06: ask the gateway about payments that never got a callback; alert on mismatch. */
  async reconcile(
    limit = 50,
  ): Promise<{ checked: number; paid: number; failed: number; mismatched: number }> {
    const due = await this.db
      .selectFrom('payments')
      .select(['id', 'provider', 'providerRef', 'amount', 'createdAt'])
      .where('status', '=', 'initiated')
      .where('provider', 'in', [...this.gateways.keys()])
      .where('providerRef', 'is not', null)
      .where('createdAt', '<', new Date(Date.now() - 10 * 60_000))
      .where('createdAt', '>', new Date(Date.now() - 3 * 86_400_000))
      .where((eb) =>
        eb.or([
          eb('checkedAt', 'is', null),
          eb('checkedAt', '<', new Date(Date.now() - 30 * 60_000)),
        ]),
      )
      .orderBy('createdAt')
      .limit(limit)
      .execute();
    const stats = { checked: 0, paid: 0, failed: 0, mismatched: 0 };
    for (const p of due) {
      const gw = this.gateways.get(p.provider as GatewayId);
      if (!gw) continue;
      stats.checked++;
      try {
        const q = await gw.query(p.providerRef!, p.createdAt);
        await this.db
          .updateTable('payments')
          .set({ checkedAt: new Date() })
          .where('id', '=', p.id)
          .execute();
        if (q.status === 'paid') {
          const outcome = await this.applyCallback(p.provider as GatewayId, {
            ref: p.providerRef!,
            amount: q.amount ?? (p.amount as bigint),
            success: true,
            providerTxnId: q.providerTxnId,
            reason: null,
            raw: { reconciled: true },
          });
          if (outcome === 'invalid_amount') stats.mismatched++;
          else stats.paid++;
          await emitEvent(this.db, 'finance.alert', {
            kind: 'reconciled_missing_callback',
            provider: p.provider,
            ref: p.providerRef,
          });
        } else if (q.status === 'failed' || Date.now() - p.createdAt.getTime() > 86_400_000) {
          await this.db
            .updateTable('payments')
            .set({
              status: 'failed',
              failedReason: q.status === 'failed' ? 'gateway_failed' : 'expired_no_result',
            })
            .where('id', '=', p.id)
            .where('status', '=', 'initiated')
            .execute();
          stats.failed++;
        }
      } catch (err) {
        this.logger.warn({ err, provider: p.provider }, 'reconcile query failed');
      }
    }
    return stats;
  }

  private async reconcileExclusive() {
    const client = await this.pool.connect();
    try {
      const { rows } = await client.query<{ ok: boolean }>(
        'SELECT pg_try_advisory_lock($1) AS ok',
        [RECONCILE_LOCK],
      );
      if (!rows[0]?.ok) return;
      try {
        await this.reconcile();
      } finally {
        await client.query('SELECT pg_advisory_unlock($1)', [RECONCILE_LOCK]);
      }
    } finally {
      client.release();
    }
  }

  list(filter: { provider?: string; status?: string; days: number }) {
    let q = this.db
      .selectFrom('payments as p')
      .innerJoin('orders as o', 'o.id', 'p.orderId')
      .select([
        'p.id',
        'p.provider',
        'p.providerRef',
        'p.providerTxnId',
        'p.amount',
        'p.status',
        'p.failedReason',
        'p.createdAt',
        'p.succeededAt',
        'p.checkedAt',
        'o.code as orderCode',
        'o.status as orderStatus',
      ])
      .where('p.createdAt', '>', new Date(Date.now() - filter.days * 86_400_000));
    if (filter.provider) q = q.where('p.provider', '=', filter.provider);
    if (filter.status) q = q.where('p.status', '=', filter.status);
    return q.orderBy('p.createdAt', 'desc').limit(200).execute();
  }
}
