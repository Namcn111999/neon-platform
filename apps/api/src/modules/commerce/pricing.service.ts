import { Inject, Injectable } from '@nestjs/common';
import { audit, sql, type Db } from '@neon/db';
import { isLargePriceChange, stripDiacritics } from '@neon/shared';
import { DB } from '../../platform/database/database.module';
import { conflict, notFound, rule } from '../../platform/http/errors';
import { IdentityService } from '../identity/identity.service';

/** Only admin and finance set prices (BR-PAY-16, PAY-12/13), product setup and receiving accounts. */
@Injectable()
export class PricingService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly identity: IdentityService,
  ) {}

  products() {
    return this.db
      .selectFrom('products as p')
      .leftJoin('currentPrices as cp', 'cp.productId', 'p.id')
      .select([
        'p.id',
        'p.type',
        'p.name',
        'p.status',
        'p.accessDays',
        'p.createdAt',
        'cp.amount as price',
        'cp.listAmount',
        'cp.startsAt as priceSince',
        sql<{ type: string; id: string; title: string | null }[]>`coalesce((
          select json_agg(json_build_object('type', pi.item_type, 'id', pi.item_id,
            'title', coalesce((select v.title from courses c join course_versions v on v.id = coalesce(c.current_version_id,
                     (select id from course_versions where course_id = c.id order by version_no desc limit 1)) where c.id = pi.item_id),
                     (select d.title from documents d where d.id = pi.item_id))))
          from product_items pi where pi.product_id = p.id), '[]')`.as('items'),
      ])
      .orderBy('p.createdAt', 'desc')
      .limit(200)
      .execute();
  }

  priceHistory(productId: string) {
    return this.db
      .selectFrom('prices as pr')
      .leftJoin('users as u', 'u.id', 'pr.createdBy')
      .select([
        'pr.id',
        'pr.amount',
        'pr.listAmount',
        'pr.startsAt',
        'pr.endsAt',
        'pr.reason',
        'u.displayName as setBy',
      ])
      .where('pr.productId', '=', productId)
      .orderBy('pr.startsAt', 'desc')
      .limit(50)
      .execute();
  }

  /** Courses without a product yet, so admin can put them on sale. */
  unsoldCourses() {
    return this.db
      .selectFrom('courses as c')
      .innerJoin('courseVersions as v', 'v.id', 'c.currentVersionId')
      .select(['c.id', 'v.title', 'c.status'])
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom('productItems as pi')
              .select('pi.productId')
              .whereRef('pi.itemId', '=', 'c.id')
              .where('pi.itemType', '=', 'course'),
          ),
        ),
      )
      .orderBy('v.title')
      .execute();
  }

  /** Published documents not sold separately yet (DOC-01 "trả phí riêng"). */
  unsoldDocuments() {
    return this.db
      .selectFrom('documents')
      .select(['id', 'title'])
      .where('status', '=', 'published')
      .where('productId', 'is', null)
      .orderBy('title')
      .limit(500)
      .execute();
  }

  /** Sell a document on its own: creates the product and switches the document to 'paid'. */
  async createDocumentProduct(
    actorId: string,
    input: { documentId: string; name: string; accessDays: number | null },
    ip?: string,
  ) {
    return this.db.transaction().execute(async (tx) => {
      const doc = await tx
        .selectFrom('documents')
        .select(['id', 'productId', 'status'])
        .where('id', '=', input.documentId)
        .forUpdate()
        .executeTakeFirst();
      if (!doc) throw notFound('Document');
      if (doc.productId) throw conflict('PRODUCT_EXISTS', 'This document already has a product');
      const product = await tx
        .insertInto('products')
        .values({
          type: 'document',
          name: input.name,
          accessDays: input.accessDays,
          status: 'draft',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await tx
        .insertInto('productItems')
        .values({ productId: product.id, itemType: 'document', itemId: doc.id })
        .execute();
      await tx
        .updateTable('documents')
        .set({ accessLevel: 'paid', productId: product.id })
        .where('id', '=', doc.id)
        .execute();
      await audit(tx, {
        actorId,
        actorIp: ip,
        action: 'product.create',
        objectType: 'product',
        objectId: product.id,
        after: input,
      });
      return { id: product.id };
    });
  }

  async createCourseProduct(
    actorId: string,
    input: { courseId: string; name: string; accessDays: number | null },
    ip?: string,
  ) {
    return this.db.transaction().execute(async (tx) => {
      const course = await tx
        .selectFrom('courses')
        .select('id')
        .where('id', '=', input.courseId)
        .executeTakeFirst();
      if (!course) throw notFound('Course');
      const existing = await tx
        .selectFrom('productItems')
        .select('productId')
        .where('itemType', '=', 'course')
        .where('itemId', '=', input.courseId)
        .executeTakeFirst();
      if (existing) throw conflict('PRODUCT_EXISTS', 'This course already has a product');
      const product = await tx
        .insertInto('products')
        .values({ type: 'course', name: input.name, accessDays: input.accessDays, status: 'draft' })
        .returning('id')
        .executeTakeFirstOrThrow();
      await tx
        .insertInto('productItems')
        .values({ productId: product.id, itemType: 'course', itemId: input.courseId })
        .execute();
      await audit(tx, {
        actorId,
        actorIp: ip,
        action: 'product.create',
        objectType: 'product',
        objectId: product.id,
        after: input,
      });
      return { id: product.id };
    });
  }

  async setProductStatus(
    actorId: string,
    productId: string,
    status: 'active' | 'archived' | 'draft',
    ip?: string,
  ) {
    await this.db.transaction().execute(async (tx) => {
      const before = await tx
        .selectFrom('products')
        .select('status')
        .where('id', '=', productId)
        .executeTakeFirst();
      if (!before) throw notFound('Product');
      if (status === 'active') {
        const price = await tx
          .selectFrom('currentPrices')
          .select('amount')
          .where('productId', '=', productId)
          .executeTakeFirst();
        if (!price) throw rule('PRICE_REQUIRED', 'Set a price before selling (BR-PAY-16)');
      }
      await tx.updateTable('products').set({ status }).where('id', '=', productId).execute();
      await audit(tx, {
        actorId,
        actorIp: ip,
        action: 'product.status',
        objectType: 'product',
        objectId: productId,
        before,
        after: { status },
      });
    });
  }

  /**
   * New price period from now (BR-PAY-23): close the current period, append the new one.
   * Prices are never edited or deleted (DB trigger). >30% change needs the password (PAY-13).
   */
  async setPrice(
    actorId: string,
    productId: string,
    input: { amount: bigint; listAmount: bigint | null; reason: string; password?: string },
    ip?: string,
  ) {
    if (input.listAmount !== null && input.listAmount < input.amount) {
      throw rule('LIST_PRICE_BELOW_PRICE', 'List price must be at least the selling price');
    }
    const current = await this.db
      .selectFrom('currentPrices')
      .select(['amount'])
      .where('productId', '=', productId)
      .executeTakeFirst();
    if (isLargePriceChange(current?.amount ?? null, input.amount)) {
      await this.identity.verifyPassword(actorId, input.password);
    }
    await this.db.transaction().execute(async (tx) => {
      const product = await tx
        .selectFrom('products')
        .select('id')
        .where('id', '=', productId)
        .forUpdate()
        .executeTakeFirst();
      if (!product) throw notFound('Product');
      const now = new Date();
      await tx
        .updateTable('prices')
        .set({ endsAt: now })
        .where('productId', '=', productId)
        .where('startsAt', '<=', now)
        .where((eb) => eb.or([eb('endsAt', 'is', null), eb('endsAt', '>', now)]))
        .execute();
      await tx
        .insertInto('prices')
        .values({
          productId,
          amount: input.amount,
          listAmount: input.listAmount,
          startsAt: now,
          createdBy: actorId,
          reason: input.reason,
        })
        .execute();
      await audit(tx, {
        actorId,
        actorIp: ip,
        action: 'price.set',
        objectType: 'product',
        objectId: productId,
        before: current ?? null,
        after: { amount: input.amount, listAmount: input.listAmount },
        reason: input.reason,
      });
    });
  }

  bankAccounts() {
    return this.db.selectFrom('bankAccounts').selectAll().orderBy('createdAt', 'desc').execute();
  }

  async addBankAccount(
    actorId: string,
    input: { bankBin: string; bankName: string; accountNo: string; accountName: string },
    ip?: string,
  ) {
    const accountName = stripDiacritics(input.accountName)
      .toUpperCase()
      .replace(/[^A-Z ]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return this.db.transaction().execute(async (tx) => {
      const row = await tx
        .insertInto('bankAccounts')
        .values({ ...input, accountName })
        .returning('id')
        .executeTakeFirstOrThrow();
      await audit(tx, {
        actorId,
        actorIp: ip,
        action: 'bank_account.create',
        objectType: 'bank_account',
        objectId: row.id,
        after: { ...input, accountName },
      });
      return row;
    });
  }

  async activateBankAccount(
    actorId: string,
    id: string,
    password: string | undefined,
    ip?: string,
  ) {
    await this.identity.verifyPassword(actorId, password); // sensitive: money destination
    await this.db.transaction().execute(async (tx) => {
      const account = await tx
        .selectFrom('bankAccounts')
        .select('id')
        .where('id', '=', id)
        .executeTakeFirst();
      if (!account) throw notFound('Bank account');
      await tx
        .updateTable('bankAccounts')
        .set({ isActive: false })
        .where('isActive', '=', true)
        .execute();
      await tx.updateTable('bankAccounts').set({ isActive: true }).where('id', '=', id).execute();
      await audit(tx, {
        actorId,
        actorIp: ip,
        action: 'bank_account.activate',
        objectType: 'bank_account',
        objectId: id,
      });
    });
  }

  coupons() {
    return this.db
      .selectFrom('coupons as c')
      .select([
        'c.id',
        'c.code',
        'c.kind',
        'c.value',
        'c.maxUses',
        'c.perUserLimit',
        'c.minOrder',
        'c.startsAt',
        'c.endsAt',
        'c.status',
        sql<number>`(select count(*)::int from coupon_redemptions r where r.coupon_id = c.id and r.released_at is null)`.as(
          'used',
        ),
      ])
      .orderBy('c.code')
      .limit(200)
      .execute();
  }

  async createCoupon(
    actorId: string,
    input: {
      code: string;
      kind: 'percent' | 'fixed';
      value: bigint;
      maxUses: number | null;
      perUserLimit: number;
      minOrder: bigint;
      startsAt: Date | null;
      endsAt: Date | null;
    },
    ip?: string,
  ) {
    return this.db.transaction().execute(async (tx) => {
      const exists = await tx
        .selectFrom('coupons')
        .select('id')
        .where('code', '=', input.code)
        .executeTakeFirst();
      if (exists) throw conflict('COUPON_EXISTS', 'Coupon code already exists');
      const row = await tx
        .insertInto('coupons')
        .values(input)
        .returning('id')
        .executeTakeFirstOrThrow();
      await audit(tx, {
        actorId,
        actorIp: ip,
        action: 'coupon.create',
        objectType: 'coupon',
        objectId: row.id,
        after: input,
      });
      return row;
    });
  }

  async setCouponStatus(actorId: string, id: string, status: 'active' | 'paused', ip?: string) {
    await this.db.transaction().execute(async (tx) => {
      const res = await tx
        .updateTable('coupons')
        .set({ status })
        .where('id', '=', id)
        .executeTakeFirst();
      if (Number(res.numUpdatedRows) === 0) throw notFound('Coupon');
      await audit(tx, {
        actorId,
        actorIp: ip,
        action: 'coupon.status',
        objectType: 'coupon',
        objectId: id,
        after: { status },
      });
    });
  }
}
