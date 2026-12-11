import { Inject, Injectable, Logger } from '@nestjs/common';
import { audit, emitEvent, sql, type Db, type Tx } from '@neon/db';
import { classifyBankTransaction, extractOrderCode } from '@neon/shared';
import type { CurrentUser } from '../../platform/auth/public.decorator';
import { DB } from '../../platform/database/database.module';
import { conflict, notFound, rule } from '../../platform/http/errors';
import { EntitlementService } from './entitlement.service';
import { OrdersService } from './orders.service';

export interface IncomingTransfer {
  accountNo: string;
  bankTxnRef: string;
  amount: bigint;
  content: string;
  receivedAt: Date;
  raw: unknown;
}

/** Bank transfer matching and fulfilment (PAY-14..16, BR-PAY-19..22, ADR-17). */
@Injectable()
export class BankService {
  private readonly logger = new Logger('Bank');

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly entitlements: EntitlementService,
    private readonly orders: OrdersService,
  ) {}

  /** Idempotent ingestion: the same bank reference is processed once (BR-PAY-22). */
  async ingest(t: IncomingTransfer): Promise<{ status: string; orderCode: string | null }> {
    return this.db.transaction().execute(async (tx) => {
      const account = await tx
        .selectFrom('bankAccounts')
        .select('id')
        .where('accountNo', '=', t.accountNo)
        .executeTakeFirst();
      if (!account) {
        this.logger.warn(
          { accountNo: t.accountNo.slice(-4) },
          'transfer to unknown account ignored',
        );
        return { status: 'ignored', orderCode: null };
      }
      // Serialise per bank reference so concurrent webhook retries cannot double process.
      await sql`select pg_advisory_xact_lock(hashtext(${account.id + ':' + t.bankTxnRef}))`.execute(
        tx,
      );
      const seen = await tx
        .selectFrom('bankTransactions')
        .select(['status', 'matchedOrderId'])
        .where('accountId', '=', account.id)
        .where('bankTxnRef', '=', t.bankTxnRef)
        .executeTakeFirst();
      if (seen) return { status: 'duplicate', orderCode: null };

      const code = extractOrderCode(t.content);
      const order = code
        ? await tx
            .selectFrom('orders')
            .selectAll()
            .where('code', '=', code)
            .forUpdate()
            .executeTakeFirst()
        : undefined;
      const paidSoFar = order ? await this.orders.receivedFor(order.id, tx) : 0n;
      const sellable = order ? await this.stillSellableAtSamePrice(tx, order.id) : false;
      const outcome = classifyBankTransaction({
        order: order
          ? {
              status: order.status,
              total: order.total as bigint,
              paidSoFar,
              expiresAt: order.expiresAt,
            }
          : null,
        amount: t.amount,
        now: new Date(),
        alreadySeenRef: false,
        stillSellableAtSamePrice: sellable,
      });

      await tx
        .insertInto('bankTransactions')
        .values({
          receivedAt: t.receivedAt,
          accountId: account.id,
          bankTxnRef: t.bankTxnRef,
          amount: t.amount,
          content: t.content.slice(0, 500),
          status: outcome.status,
          matchedOrderId: order && outcome.status !== 'unmatched' ? order.id : null,
          raw: JSON.stringify(t.raw ?? null),
        })
        .execute();

      if (!order) {
        await emitEvent(tx, 'finance.alert', {
          kind: 'unmatched_transfer',
          amount: t.amount.toString(),
          ref: t.bankTxnRef,
        });
        return { status: outcome.status, orderCode: null };
      }
      const alreadyPaid = order.status === 'paid';
      if (
        outcome.status === 'matched' ||
        (outcome.status === 'amount_over' && !alreadyPaid) ||
        (outcome.status === 'late' && outcome.restorable)
      ) {
        await this.fulfil(
          tx,
          order.id,
          order.code,
          t.bankTxnRef,
          account.id,
          order.total as bigint,
        );
      }
      if (outcome.status !== 'matched') {
        await emitEvent(tx, 'finance.alert', {
          kind: outcome.status,
          orderCode: order.code,
          amount: t.amount.toString(),
          ...('missing' in outcome ? { missing: outcome.missing.toString() } : {}),
          ...('excess' in outcome ? { excess: outcome.excess.toString() } : {}),
          ...('restorable' in outcome ? { restorable: outcome.restorable } : {}),
        });
      }
      return { status: outcome.status, orderCode: order.code };
    });
  }

  /** BR-PAY-20: a late payment restores the order only if the product is still sold at the same price. */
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

  /** BR-PAY-09: payment, order state, entitlements and the outbox event in one transaction. */
  private async fulfil(
    tx: Tx,
    orderId: string,
    code: string,
    ref: string,
    accountId: string,
    total: bigint,
  ): Promise<void> {
    const now = new Date();
    const updated = await tx
      .updateTable('orders')
      .set({ status: 'paid', paidAt: now })
      .where('id', '=', orderId)
      .where('status', 'in', ['pending', 'expired'])
      .returning('id')
      .executeTakeFirst();
    if (!updated) return; // already paid: excess is handled by finance (BR-PAY-08)
    await tx
      .insertInto('payments')
      .values({
        orderId,
        provider: 'bank_qr',
        providerTxnId: `${accountId}:${ref}`,
        amount: total,
        status: 'succeeded',
        succeededAt: now,
      })
      .execute();
    await this.entitlements.grantForOrder(tx, orderId, now);
    await emitEvent(tx, 'order.paid', { orderId, code }, orderId);
  }

  list(filter: { status?: string; days: number }) {
    let q = this.db
      .selectFrom('bankTransactions as t')
      .leftJoin('orders as o', 'o.id', 't.matchedOrderId')
      .leftJoin('users as m', 'm.id', 't.matchedBy')
      .select([
        't.id',
        't.receivedAt',
        't.bankTxnRef',
        't.amount',
        't.content',
        't.status',
        't.matchReason',
        'o.code as orderCode',
        'o.total as orderTotal',
        'o.status as orderStatus',
        'm.displayName as matchedBy',
      ])
      .where('t.receivedAt', '>', new Date(Date.now() - filter.days * 86_400_000));
    if (filter.status === 'attention')
      q = q.where('t.status', 'in', ['unmatched', 'amount_short', 'amount_over', 'late']);
    else if (filter.status) q = q.where('t.status', '=', filter.status);
    return q.orderBy('t.receivedAt', 'desc').limit(200).execute();
  }

  /**
   * BR-PAY-21: finance links an unmatched transfer to an order with a reason; audited. The person
   * matching cannot be the payer of the order.
   */
  async manualMatch(
    actor: CurrentUser,
    id: string,
    orderCode: string,
    reason: string,
    ip?: string,
  ) {
    await this.db.transaction().execute(async (tx) => {
      const t = await tx
        .selectFrom('bankTransactions')
        .selectAll()
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!t) throw notFound('Transaction');
      if (t.status !== 'unmatched')
        throw conflict('ALREADY_MATCHED', 'Transaction is already handled');
      const order = await tx
        .selectFrom('orders')
        .selectAll()
        .where('code', '=', orderCode.toUpperCase())
        .forUpdate()
        .executeTakeFirst();
      if (!order) throw notFound('Order');
      if (order.payerId === actor.id)
        throw rule('SELF_APPROVAL', 'You cannot match a transfer to your own order');
      await tx
        .updateTable('bankTransactions')
        .set({
          status: 'manual',
          matchedOrderId: order.id,
          matchedBy: actor.id,
          matchReason: reason,
        })
        .where('id', '=', id)
        .where('receivedAt', '=', t.receivedAt)
        .execute();
      const received = await this.orders.receivedFor(order.id, tx);
      if (received >= (order.total as bigint) && order.status !== 'paid') {
        await this.fulfil(
          tx,
          order.id,
          order.code,
          t.bankTxnRef,
          t.accountId,
          order.total as bigint,
        );
      }
      await audit(tx, {
        actorId: actor.id,
        actorIp: ip,
        action: 'bank_tx.manual_match',
        objectType: 'bank_transaction',
        objectId: id,
        after: { orderCode: order.code, received },
        reason,
      });
    });
  }
}
