import { Inject, Injectable } from '@nestjs/common';
import { audit, emitEvent, sql, type Db, type Tx } from '@neon/db';
import { entitlementExpiry } from '@neon/shared';
import { DB } from '../../platform/database/database.module';
import { notFound } from '../../platform/http/errors';

/** Entitlements are separate from orders (ADR-10). Content modules only ask canAccessCourse. */
@Injectable()
export class EntitlementService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** BR-ACC-01: active, not expired, not revoked entitlement on a product containing the course. */
  async canAccessCourse(userId: string, courseId: string, db: Db | Tx = this.db): Promise<boolean> {
    const row = await db
      .selectFrom('entitlements as e')
      .innerJoin('productItems as pi', 'pi.productId', 'e.productId')
      .select('e.id')
      .where('e.beneficiaryId', '=', userId)
      .where('pi.itemType', '=', 'course')
      .where('pi.itemId', '=', courseId)
      .where('e.revokedAt', 'is', null)
      .where('e.startsAt', '<=', new Date())
      .where((eb) => eb.or([eb('e.expiresAt', 'is', null), eb('e.expiresAt', '>', new Date())]))
      .executeTakeFirst();
    return !!row;
  }

  private async currentExpiry(
    tx: Tx,
    beneficiaryId: string,
    productId: string,
  ): Promise<{ hasLifetime: boolean; latest: Date | null }> {
    const rows = await tx
      .selectFrom('entitlements')
      .select(['expiresAt'])
      .where('beneficiaryId', '=', beneficiaryId)
      .where('productId', '=', productId)
      .where('revokedAt', 'is', null)
      .where((eb) => eb.or([eb('expiresAt', 'is', null), eb('expiresAt', '>', new Date())]))
      .execute();
    return {
      hasLifetime: rows.some((r) => r.expiresAt === null),
      latest: rows.reduce<Date | null>(
        (m, r) => (r.expiresAt && (!m || r.expiresAt > m) ? r.expiresAt : m),
        null,
      ),
    };
  }

  /**
   * Fulfil a paid order inside the caller's transaction (BR-PAY-09): one entitlement per order item,
   * idempotent through the unique index on order_item_id; expiry counted from payment (BR-ACC-02).
   */
  async grantForOrder(tx: Tx, orderId: string, paidAt: Date): Promise<void> {
    const items = await tx
      .selectFrom('orderItems as oi')
      .innerJoin('products as p', 'p.id', 'oi.productId')
      .select(['oi.id', 'oi.productId', 'oi.beneficiaryId', 'p.accessDays'])
      .where('oi.orderId', '=', orderId)
      .execute();
    for (const item of items) {
      const { latest } = await this.currentExpiry(tx, item.beneficiaryId, item.productId);
      const expiresAt = entitlementExpiry(paidAt, item.accessDays, latest);
      await tx
        .insertInto('entitlements')
        .values({
          beneficiaryId: item.beneficiaryId,
          productId: item.productId,
          source: 'purchase',
          orderItemId: item.id,
          startsAt: paidAt,
          expiresAt,
        })
        .onConflict((oc) =>
          oc.column('orderItemId').where('orderItemId', 'is not', null).doNothing(),
        )
        .execute();
    }
  }

  async revokeForOrder(tx: Tx, orderId: string): Promise<void> {
    await tx
      .updateTable('entitlements')
      .set({ revokedAt: new Date() })
      .where(
        'orderItemId',
        'in',
        tx.selectFrom('orderItems').select('id').where('orderId', '=', orderId),
      )
      .where('revokedAt', 'is', null)
      .execute();
  }

  /** ADM-06 / BR-PAY-15: manual grant with reason, granter and optional expiry; audited. */
  async grantManually(input: {
    actorId: string;
    actorIp?: string;
    email: string;
    productId: string;
    days: number | null;
    reason: string;
  }) {
    return this.db.transaction().execute(async (tx) => {
      const user = await tx
        .selectFrom('users')
        .select('id')
        .where('email', '=', input.email)
        .executeTakeFirst();
      if (!user) throw notFound('User');
      const product = await tx
        .selectFrom('products')
        .select(['id', 'name'])
        .where('id', '=', input.productId)
        .executeTakeFirst();
      if (!product) throw notFound('Product');
      const ent = await tx
        .insertInto('entitlements')
        .values({
          beneficiaryId: user.id,
          productId: product.id,
          source: 'manual_grant',
          grantReason: input.reason,
          grantedBy: input.actorId,
          expiresAt: input.days ? new Date(Date.now() + input.days * 86_400_000) : null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await audit(tx, {
        actorId: input.actorId,
        actorIp: input.actorIp,
        action: 'entitlement.grant',
        objectType: 'entitlement',
        objectId: ent.id,
        after: { userId: user.id, productId: product.id, days: input.days },
        reason: input.reason,
      });
      await emitEvent(tx, 'entitlement.granted', {
        entitlementId: ent.id,
        userId: user.id,
        productName: product.name,
      });
      return { id: ent.id };
    });
  }

  listForUser(userId: string) {
    return this.db
      .selectFrom('entitlements as e')
      .innerJoin('products as p', 'p.id', 'e.productId')
      .select([
        'e.id',
        'e.source',
        'e.startsAt',
        'e.expiresAt',
        'e.revokedAt',
        'p.name as productName',
        sql<boolean>`e.revoked_at is null and (e.expires_at is null or e.expires_at > now())`.as(
          'active',
        ),
      ])
      .where('e.beneficiaryId', '=', userId)
      .orderBy('e.createdAt', 'desc')
      .limit(100)
      .execute();
  }
}
