import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { CurrentUser, Public, Roles, SkipCsrf, User } from '../../platform/auth/public.decorator';
import { APP_CONFIG, AppConfig } from '../../platform/config';
import { AppError } from '../../platform/http/errors';
import { Idempotency } from '../../platform/http/idempotency';
import { ZodPipe, zText, zUuid } from '../../platform/http/zod';
import { BankService } from './bank.service';
import { EntitlementService } from './entitlement.service';
import { OrdersService } from './orders.service';
import { PricingService } from './pricing.service';
import { SepayPayload, toIncomingTransfer, verifySepayRequest } from './sepay';

const zMoney = z.coerce.bigint().min(0n).max(1_000_000_000n);
const OrderCode = z.string().regex(/^DH-[0-9]{3,10}$/);
const CheckoutBody = z
  .object({
    items: z
      .array(z.object({ productId: zUuid, beneficiaryId: zUuid.optional() }).strict())
      .min(1)
      .max(10),
    couponCode: z
      .string()
      .regex(/^[A-Za-z0-9]{4,24}$/)
      .optional(),
  })
  .strict();
const CouponCheckBody = z
  .object({
    code: z.string().regex(/^[A-Za-z0-9]{4,24}$/),
    productIds: z.array(zUuid).min(1).max(10),
  })
  .strict();
const ProductBody = z
  .object({
    courseId: zUuid.optional(),
    documentId: zUuid.optional(),
    name: zText(3, 120),
    accessDays: z.number().int().min(1).max(3650).nullable(),
  })
  .strict()
  .refine((b) => !!b.courseId !== !!b.documentId, {
    message: 'Give exactly one of courseId or documentId',
  });
const ProductStatusBody = z.object({ status: z.enum(['active', 'archived', 'draft']) }).strict();
const PriceBody = z
  .object({
    amount: zMoney,
    listAmount: zMoney.nullable().default(null),
    reason: zText(3, 300),
    password: z.string().max(128).optional(),
  })
  .strict();
const BankAccountBody = z
  .object({
    bankBin: z.string().regex(/^[0-9]{6}$/),
    bankName: zText(2, 80),
    accountNo: z.string().regex(/^[0-9]{6,19}$/),
    accountName: zText(3, 60),
  })
  .strict();
const PasswordBody = z.object({ password: z.string().max(128).optional() }).strict();
const CouponBody = z
  .object({
    code: z.string().regex(/^[A-Za-z0-9]{4,24}$/),
    kind: z.enum(['percent', 'fixed']),
    value: z.coerce.bigint().min(1n).max(1_000_000_000n),
    maxUses: z.number().int().min(1).nullable().default(null),
    perUserLimit: z.number().int().min(1).max(100).default(1),
    minOrder: zMoney.default(0n),
    startsAt: z.coerce.date().nullable().default(null),
    endsAt: z.coerce.date().nullable().default(null),
  })
  .strict()
  .refine((c) => c.kind !== 'percent' || c.value <= 100n, {
    message: 'Percent must be 1-100',
    path: ['value'],
  });
const CouponStatusBody = z.object({ status: z.enum(['active', 'paused']) }).strict();
const GrantBody = z
  .object({
    email: z.string().email().toLowerCase(),
    productId: zUuid,
    days: z.number().int().min(1).max(3650).nullable(),
    reason: zText(5, 300),
  })
  .strict();
const MatchBody = z.object({ orderCode: OrderCode, reason: zText(5, 300) }).strict();
const SimulateBody = z
  .object({ content: zText(3, 200), amount: z.coerce.bigint().min(1n).max(1_000_000_000n) })
  .strict();
const RefundBody = z
  .object({
    amount: z.coerce.bigint().min(1n),
    reason: zText(5, 300),
    reference: zText(3, 80),
    overridePolicy: z.boolean().default(false),
  })
  .strict();
const AdminOrdersQuery = z
  .object({
    status: z
      .enum(['pending', 'paid', 'expired', 'cancelled', 'refunded', 'partially_refunded'])
      .optional(),
    q: z.string().max(80).optional(),
    days: z.coerce.number().int().min(1).max(90).default(30),
  })
  .strict();
const BankTxQuery = z
  .object({
    status: z.string().max(20).optional(),
    days: z.coerce.number().int().min(1).max(90).default(30),
  })
  .strict();
const DaysQuery = z.object({ days: z.coerce.number().int().min(1).max(366).default(30) }).strict();

@Controller()
export class CommerceController {
  constructor(
    private readonly orders: OrdersService,
    private readonly pricing: PricingService,
    private readonly bank: BankService,
    private readonly entitlements: EntitlementService,
    private readonly idempotency: Idempotency,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ----- buyer -----
  @Post('checkout')
  checkout(
    @User() user: CurrentUser,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodPipe(CheckoutBody)) body: z.infer<typeof CheckoutBody>,
  ) {
    return this.idempotency.run(`${user.id}:checkout`, key, body, () =>
      this.orders.checkout(user, body, key!),
    );
  }

  @Post('coupons/validate')
  @HttpCode(200)
  validateCoupon(
    @User() user: CurrentUser,
    @Body(new ZodPipe(CouponCheckBody)) body: z.infer<typeof CouponCheckBody>,
  ) {
    return this.orders.validateCoupon(user, body.code, body.productIds);
  }

  @Get('orders')
  myOrders(@User() user: CurrentUser) {
    return this.orders.mine(user);
  }

  @Get('orders/:code')
  order(@User() user: CurrentUser, @Param('code', new ZodPipe(OrderCode)) code: string) {
    return this.orders.detail(user, code);
  }

  @Post('orders/:code/cancel')
  @HttpCode(204)
  async cancel(@User() user: CurrentUser, @Param('code', new ZodPipe(OrderCode)) code: string) {
    await this.orders.cancel(user, code);
  }

  /** Polled by the QR page; the result is decided only by the bank webhook (BR-PAY-05). */
  @Get('payments/:code/status')
  status(@User() user: CurrentUser, @Param('code', new ZodPipe(OrderCode)) code: string) {
    return this.orders.status(user, code);
  }

  @Get('me/entitlements')
  myEntitlements(@User() user: CurrentUser) {
    return this.entitlements.listForUser(user.id);
  }

  // ----- bank webhook (C23 candidate: SePay) -----
  @Public()
  @SkipCsrf()
  @Post('webhooks/bank/sepay')
  @HttpCode(200)
  async sepay(
    @Req() req: Request & { rawBody?: Buffer },
    @Res({ passthrough: true }) res: Response,
  ) {
    const ok = verifySepayRequest(
      req.headers,
      req.rawBody ?? Buffer.alloc(0),
      this.config.sepayWebhookSecret,
      this.config.sepayApiKey,
    );
    if (!ok) {
      // BR-PAY-22: wrong signature is rejected (and logged by the error filter).
      throw new AppError(401, 'WEBHOOK_SIGNATURE_INVALID', 'Invalid webhook signature');
    }
    const transfer = toIncomingTransfer(req.body as SepayPayload);
    if (transfer) await this.bank.ingest(transfer);
    res.status(200);
    return { success: true };
  }

  // ----- finance / admin -----
  @Roles('finance', 'admin')
  @Get('admin/products')
  products() {
    return this.pricing.products();
  }

  @Roles('finance', 'admin')
  @Get('admin/products/unsold-courses')
  unsold() {
    return this.pricing.unsoldCourses();
  }

  @Roles('finance', 'admin')
  @Post('admin/products')
  createProduct(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Body(new ZodPipe(ProductBody)) body: z.infer<typeof ProductBody>,
  ) {
    return body.documentId
      ? this.pricing.createDocumentProduct(
          user.id,
          { documentId: body.documentId, name: body.name, accessDays: body.accessDays },
          req.ip,
        )
      : this.pricing.createCourseProduct(
          user.id,
          { courseId: body.courseId!, name: body.name, accessDays: body.accessDays },
          req.ip,
        );
  }

  @Roles('finance', 'admin')
  @Patch('admin/products/:id')
  @HttpCode(204)
  async productStatus(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(ProductStatusBody)) body: z.infer<typeof ProductStatusBody>,
  ) {
    await this.pricing.setProductStatus(user.id, id, body.status, req.ip);
  }

  @Roles('finance', 'admin')
  @Get('admin/products/:id/prices')
  prices(@Param('id', new ZodPipe(zUuid)) id: string) {
    return this.pricing.priceHistory(id);
  }

  @Roles('finance', 'admin')
  @Post('admin/products/:id/prices')
  @HttpCode(204)
  async setPrice(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(PriceBody)) body: z.infer<typeof PriceBody>,
  ) {
    await this.pricing.setPrice(user.id, id, body, req.ip);
  }

  @Roles('finance', 'admin')
  @Get('admin/bank-accounts')
  bankAccounts() {
    return this.pricing.bankAccounts();
  }

  @Roles('finance', 'admin')
  @Post('admin/bank-accounts')
  addBankAccount(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Body(new ZodPipe(BankAccountBody)) body: z.infer<typeof BankAccountBody>,
  ) {
    return this.pricing.addBankAccount(user.id, body, req.ip);
  }

  @Roles('finance', 'admin')
  @Post('admin/bank-accounts/:id/activate')
  @HttpCode(204)
  async activate(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(PasswordBody)) body: z.infer<typeof PasswordBody>,
  ) {
    await this.pricing.activateBankAccount(user.id, id, body.password, req.ip);
  }

  @Roles('finance', 'admin')
  @Get('admin/coupons')
  coupons() {
    return this.pricing.coupons();
  }

  @Roles('finance', 'admin')
  @Post('admin/coupons')
  createCoupon(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Body(new ZodPipe(CouponBody)) body: z.infer<typeof CouponBody>,
  ) {
    return this.pricing.createCoupon(user.id, body, req.ip);
  }

  @Roles('finance', 'admin')
  @Patch('admin/coupons/:id')
  @HttpCode(204)
  async couponStatus(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(CouponStatusBody)) body: z.infer<typeof CouponStatusBody>,
  ) {
    await this.pricing.setCouponStatus(user.id, id, body.status, req.ip);
  }

  @Roles('finance', 'admin')
  @Get('admin/orders')
  adminOrders(@Query(new ZodPipe(AdminOrdersQuery)) q: z.infer<typeof AdminOrdersQuery>) {
    return this.orders.adminList(q);
  }

  @Roles('finance', 'admin')
  @Get('admin/products/unsold-documents')
  unsoldDocuments() {
    return this.pricing.unsoldDocuments();
  }

  /** ADM-03: orders with discounts and refunds as CSV (UTF-8 with BOM so Excel shows Vietnamese). */
  @Roles('finance', 'admin')
  @Get('admin/reports/orders.csv')
  async ordersCsv(
    @Query(new ZodPipe(DaysQuery)) q: z.infer<typeof DaysQuery>,
    @Res() res: Response,
  ) {
    const csv = await this.orders.ordersCsv(q.days);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="don-hang-${q.days}-ngay.csv"`);
    res.send('\uFEFF' + csv);
  }

  @Roles('finance', 'admin')
  @Get('admin/reports/revenue')
  revenue(@Query(new ZodPipe(DaysQuery)) q: z.infer<typeof DaysQuery>) {
    return this.orders.revenueSummary(q.days);
  }

  @Roles('finance', 'admin')
  @Post('admin/orders/:code/refund')
  refund(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Headers('idempotency-key') key: string | undefined,
    @Param('code', new ZodPipe(OrderCode)) code: string,
    @Body(new ZodPipe(RefundBody)) body: z.infer<typeof RefundBody>,
  ) {
    return this.idempotency.run(`${user.id}:refund:${code}`, key, body, () =>
      this.orders.refund(user, code, body, req.ip),
    );
  }

  @Roles('finance', 'admin')
  @Post('admin/entitlements/grant')
  grant(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodPipe(GrantBody)) body: z.infer<typeof GrantBody>,
  ) {
    return this.idempotency.run(`${user.id}:grant`, key, body, () =>
      this.entitlements.grantManually({ actorId: user.id, actorIp: req.ip, ...body }),
    );
  }

  @Roles('finance', 'admin')
  @Get('admin/bank-transactions')
  bankTx(@Query(new ZodPipe(BankTxQuery)) q: z.infer<typeof BankTxQuery>) {
    return this.bank.list(q);
  }

  @Roles('finance', 'admin')
  @Post('admin/bank-transactions/:id/match')
  @HttpCode(204)
  async match(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('id', new ZodPipe(zUuid)) id: string,
    @Body(new ZodPipe(MatchBody)) body: z.infer<typeof MatchBody>,
  ) {
    await this.bank.manualMatch(user, id, body.orderCode, body.reason, req.ip);
  }

  /** Staging only (BANK_SIMULATOR=true, refused in production): pretend money arrived. */
  @Roles('finance', 'admin')
  @Get('admin/bank-transactions/simulator')
  simulatorEnabled() {
    return { enabled: this.config.bankSimulator };
  }

  @Roles('finance', 'admin')
  @Post('admin/bank-transactions/simulate')
  async simulate(@Body(new ZodPipe(SimulateBody)) body: z.infer<typeof SimulateBody>) {
    if (!this.config.bankSimulator) throw new AppError(404, 'NOT_FOUND', 'Not found');
    const account = await this.pricing.bankAccounts().then((a) => a.find((x) => x.isActive));
    if (!account) throw new AppError(422, 'NO_RECEIVING_ACCOUNT', 'No active account');
    return this.bank.ingest({
      accountNo: account.accountNo,
      bankTxnRef: `sim:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      amount: body.amount,
      content: body.content,
      receivedAt: new Date(),
      raw: { simulated: true },
    });
  }
}
