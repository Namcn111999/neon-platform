import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Logger,
  Param,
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
import { ZodPipe } from '../../platform/http/zod';
import {
  momoParseIpn,
  momoVerifyIpn,
  payosParseWebhook,
  payosVerifyWebhook,
  vnpayParseIpn,
  vnpayVerify,
} from './gateways';
import { PaymentsService } from './payments.service';

const OrderCode = z.string().regex(/^DH-[0-9]{3,10}$/);
const PayBody = z.object({ provider: z.enum(['vnpay', 'momo', 'payos']) }).strict();
const ListQuery = z
  .object({
    provider: z.enum(['vnpay', 'momo', 'payos', 'bank_qr']).optional(),
    status: z.enum(['initiated', 'succeeded', 'failed', 'refunded']).optional(),
    days: z.coerce.number().int().min(1).max(90).default(30),
  })
  .strict();

const VNPAY_RSP: Record<string, { RspCode: string; Message: string }> = {
  ok: { RspCode: '00', Message: 'Confirm Success' },
  failed_recorded: { RspCode: '00', Message: 'Confirm Success' },
  already: { RspCode: '02', Message: 'Order already confirmed' },
  not_found: { RspCode: '01', Message: 'Order not found' },
  invalid_amount: { RspCode: '04', Message: 'invalid amount' },
};

@Controller()
export class PaymentsController {
  private readonly logger = new Logger('PaymentWebhooks');

  constructor(
    private readonly payments: PaymentsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Get('payments/methods')
  methods() {
    return this.payments.methods();
  }

  @Post('orders/:code/pay')
  @HttpCode(200)
  pay(
    @User() user: CurrentUser,
    @Req() req: Request,
    @Param('code', new ZodPipe(OrderCode)) code: string,
    @Body(new ZodPipe(PayBody)) body: z.infer<typeof PayBody>,
  ) {
    return this.payments.start(user, code, body.provider, req.ip ?? '127.0.0.1');
  }

  /** VNPay IPN (GET). Answer codes follow the VNPay table; 00 and 02 stop its retries. */
  @Public()
  @SkipCsrf()
  @Get('webhooks/vnpay')
  async vnpay(@Query() query: Record<string, string>) {
    if (!this.config.vnpay) return { RspCode: '99', Message: 'Unknow error' };
    if (!vnpayVerify(query, this.config.vnpay.hashSecret)) {
      this.logger.warn('VNPay IPN with invalid signature');
      return { RspCode: '97', Message: 'Invalid signature' };
    }
    try {
      return VNPAY_RSP[await this.payments.applyCallback('vnpay', vnpayParseIpn(query))]!;
    } catch (err) {
      this.logger.error(err);
      return { RspCode: '99', Message: 'Unknow error' };
    }
  }

  /** MoMo IPN: verified, applied, answered with HTTP 204 (MoMo docs). */
  @Public()
  @SkipCsrf()
  @Post('webhooks/momo')
  async momo(@Body() body: Record<string, unknown>, @Res() res: Response) {
    if (!this.config.momo || !momoVerifyIpn(body ?? {}, this.config.momo)) {
      throw new AppError(401, 'WEBHOOK_SIGNATURE_INVALID', 'Invalid signature');
    }
    await this.payments.applyCallback('momo', momoParseIpn(body));
    res.status(204).end();
  }

  /** payOS webhook: verified with the checksum key; unknown order codes (the dashboard test) are acknowledged. */
  @Public()
  @SkipCsrf()
  @Post('webhooks/payos')
  @HttpCode(200)
  async payos(
    @Body()
    body: {
      code?: string;
      success?: boolean;
      data?: Record<string, unknown>;
      signature?: string;
    },
  ) {
    if (!this.config.payos || !payosVerifyWebhook(body ?? {}, this.config.payos.checksumKey)) {
      throw new AppError(401, 'WEBHOOK_SIGNATURE_INVALID', 'Invalid signature');
    }
    const outcome = await this.payments.applyCallback('payos', payosParseWebhook(body));
    return { success: true, outcome };
  }

  @Roles('finance', 'admin')
  @Get('admin/payments')
  list(@Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return this.payments.list(q);
  }

  @Roles('finance', 'admin')
  @Post('admin/payments/reconcile')
  @HttpCode(200)
  reconcile() {
    return this.payments.reconcile();
  }
}
