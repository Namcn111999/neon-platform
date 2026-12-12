/**
 * Payment gateway adapters behind one interface (PAY-03). Signatures follow the official docs,
 * checked on 2026-12-12:
 *  - VNPay 2.1.0 (sandbox.vnpayment.vn/apis/docs): HMAC-SHA512 over params sorted by name,
 *    values encoded like the official Node demo (encodeURIComponent, %20 -> '+'); querydr uses
 *    a '|' joined string.
 *  - MoMo v3 (developers.momo.vn): HMAC-SHA256 over "key=value" pairs in the documented order;
 *    IPN must be answered with HTTP 204.
 *  - payOS (payos.vn/docs + official @payos/node SDK source): create signature over
 *    amount, cancelUrl, description, orderCode, returnUrl; webhook signature over data sorted by
 *    key, null -> ''.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { MomoConfig, PayosConfig, VnpayConfig } from '../../platform/config';

export type GatewayId = 'vnpay' | 'momo' | 'payos';

export interface CreateInput {
  ref: string; // our provider_ref
  amount: bigint;
  orderCode: string;
  description: string; // ASCII, short
  returnUrl: string;
  ipnUrl: string;
  ip: string;
  expiresAt: Date;
}
export interface Callback {
  ref: string;
  amount: bigint;
  success: boolean;
  providerTxnId: string | null;
  reason: string | null;
  raw: unknown;
}
export interface QueryResult {
  status: 'paid' | 'failed' | 'pending' | 'unknown';
  amount: bigint | null;
  providerTxnId: string | null;
}

export interface PaymentGateway {
  id: GatewayId;
  create(
    input: CreateInput,
    fetchImpl?: typeof fetch,
  ): Promise<{ checkoutUrl: string; providerRef?: string }>;
  query(ref: string, createdAt: Date, fetchImpl?: typeof fetch): Promise<QueryResult>;
}

const hmac = (alg: 'sha256' | 'sha512', key: string, data: string) =>
  createHmac(alg, key).update(data, 'utf8').digest('hex');

export function safeHexEqual(a: string, b: string): boolean {
  const x = Buffer.from(a.toLowerCase());
  const y = Buffer.from(b.toLowerCase());
  return x.length === y.length && timingSafeEqual(x, y);
}

/** yyyyMMddHHmmss in GMT+7 (VNPay requires Vietnam time). */
export function vnTime(d: Date): string {
  const t = new Date(d.getTime() + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}${p(t.getUTCMonth() + 1)}${p(t.getUTCDate())}${p(t.getUTCHours())}${p(t.getUTCMinutes())}${p(t.getUTCSeconds())}`;
}

// ------------------------------- VNPay -------------------------------

export function vnpayEncode(params: Record<string, string>): string {
  return Object.keys(params)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k]!).replace(/%20/g, '+')}`)
    .join('&');
}

export function vnpaySign(params: Record<string, string>, secret: string): string {
  return hmac('sha512', secret, vnpayEncode(params));
}

export function vnpayVerify(query: Record<string, unknown>, secret: string): boolean {
  const given = String(query.vnp_SecureHash ?? '');
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(query)) {
    if (
      k.startsWith('vnp_') &&
      k !== 'vnp_SecureHash' &&
      k !== 'vnp_SecureHashType' &&
      typeof v === 'string' &&
      v !== ''
    )
      params[k] = v;
  }
  return given.length > 0 && safeHexEqual(vnpaySign(params, secret), given);
}

export function vnpayParseIpn(query: Record<string, string>): Callback {
  return {
    ref: query.vnp_TxnRef ?? '',
    amount: BigInt(query.vnp_Amount ?? '0') / 100n,
    success: query.vnp_ResponseCode === '00' && query.vnp_TransactionStatus === '00',
    providerTxnId: query.vnp_TransactionNo || null,
    reason: query.vnp_ResponseCode === '00' ? null : `vnp_ResponseCode=${query.vnp_ResponseCode}`,
    raw: query,
  };
}

export class VnpayGateway implements PaymentGateway {
  readonly id = 'vnpay' as const;
  constructor(private readonly cfg: VnpayConfig) {}

  /** Merchant web API: VNPAY_API_URL when set, else derived from the payment URL host (sandbox). */
  private apiUrl(): string {
    if (this.cfg.apiUrl) return this.cfg.apiUrl;
    const u = new URL(this.cfg.payUrl);
    return `${u.origin}/merchant_webapi/api/transaction`;
  }

  async create(input: CreateInput) {
    const params: Record<string, string> = {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: this.cfg.tmnCode,
      vnp_Amount: (input.amount * 100n).toString(),
      vnp_CurrCode: 'VND',
      vnp_TxnRef: input.ref,
      vnp_OrderInfo: input.description,
      vnp_OrderType: 'other',
      vnp_Locale: 'vn',
      vnp_ReturnUrl: input.returnUrl,
      vnp_IpAddr: input.ip,
      vnp_CreateDate: vnTime(new Date()),
      vnp_ExpireDate: vnTime(input.expiresAt),
    };
    const query = vnpayEncode(params);
    return {
      checkoutUrl: `${this.cfg.payUrl}?${query}&vnp_SecureHash=${vnpaySign(params, this.cfg.hashSecret)}`,
    };
  }

  async query(ref: string, createdAt: Date, fetchImpl: typeof fetch = fetch): Promise<QueryResult> {
    const body = {
      vnp_RequestId: randomBytes(8).toString('hex'),
      vnp_Version: '2.1.0',
      vnp_Command: 'querydr',
      vnp_TmnCode: this.cfg.tmnCode,
      vnp_TxnRef: ref,
      vnp_OrderInfo: `Truy van ${ref}`,
      vnp_TransactionDate: vnTime(createdAt),
      vnp_CreateDate: vnTime(new Date()),
      vnp_IpAddr: '127.0.0.1',
    };
    const data = [
      body.vnp_RequestId,
      body.vnp_Version,
      body.vnp_Command,
      body.vnp_TmnCode,
      body.vnp_TxnRef,
      body.vnp_TransactionDate,
      body.vnp_CreateDate,
      body.vnp_IpAddr,
      body.vnp_OrderInfo,
    ].join('|');
    const res = await fetchImpl(this.apiUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, vnp_SecureHash: hmac('sha512', this.cfg.hashSecret, data) }),
    });
    const r = (await res.json()) as Record<string, string>;
    const respData = [
      r.vnp_ResponseId,
      r.vnp_Command,
      r.vnp_ResponseCode,
      r.vnp_Message,
      r.vnp_TmnCode,
      r.vnp_TxnRef,
      r.vnp_Amount,
      r.vnp_BankCode,
      r.vnp_PayDate,
      r.vnp_TransactionNo,
      r.vnp_TransactionType,
      r.vnp_TransactionStatus,
      r.vnp_OrderInfo,
      r.vnp_PromotionCode,
      r.vnp_PromotionAmount,
    ]
      .map((x) => x ?? '')
      .join('|');
    if (
      !r.vnp_SecureHash ||
      !safeHexEqual(hmac('sha512', this.cfg.hashSecret, respData), r.vnp_SecureHash)
    )
      return { status: 'unknown', amount: null, providerTxnId: null };
    if (r.vnp_ResponseCode !== '00')
      return { status: 'unknown', amount: null, providerTxnId: null };
    const amount = r.vnp_Amount ? BigInt(r.vnp_Amount) / 100n : null;
    if (r.vnp_TransactionStatus === '00')
      return { status: 'paid', amount, providerTxnId: r.vnp_TransactionNo ?? null };
    if (r.vnp_TransactionStatus === '01') return { status: 'pending', amount, providerTxnId: null };
    return { status: 'failed', amount, providerTxnId: null };
  }
}

// ------------------------------- MoMo -------------------------------

const MOMO_IPN_KEYS = [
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
] as const;

export function momoCreateSignature(
  cfg: MomoConfig,
  b: {
    amount: string;
    extraData: string;
    ipnUrl: string;
    orderId: string;
    orderInfo: string;
    redirectUrl: string;
    requestId: string;
    requestType: string;
  },
): string {
  const raw = `accessKey=${cfg.accessKey}&amount=${b.amount}&extraData=${b.extraData}&ipnUrl=${b.ipnUrl}&orderId=${b.orderId}&orderInfo=${b.orderInfo}&partnerCode=${cfg.partnerCode}&redirectUrl=${b.redirectUrl}&requestId=${b.requestId}&requestType=${b.requestType}`;
  return hmac('sha256', cfg.secretKey, raw);
}

export function momoVerifyIpn(body: Record<string, unknown>, cfg: MomoConfig): boolean {
  const values: Record<string, unknown> = { ...body, accessKey: cfg.accessKey };
  const raw = MOMO_IPN_KEYS.map((k) => `${k}=${values[k] ?? ''}`).join('&');
  return (
    typeof body.signature === 'string' &&
    body.partnerCode === cfg.partnerCode &&
    safeHexEqual(hmac('sha256', cfg.secretKey, raw), body.signature)
  );
}

export function momoParseIpn(body: Record<string, unknown>): Callback {
  const code = Number(body.resultCode);
  return {
    ref: String(body.orderId ?? ''),
    amount: BigInt(String(body.amount ?? '0')),
    success: code === 0,
    providerTxnId: body.transId !== undefined ? String(body.transId) : null,
    reason: code === 0 ? null : `resultCode=${code} ${String(body.message ?? '')}`.trim(),
    raw: body,
  };
}

export class MomoGateway implements PaymentGateway {
  readonly id = 'momo' as const;
  constructor(private readonly cfg: MomoConfig) {}

  async create(input: CreateInput, fetchImpl: typeof fetch = fetch) {
    const b = {
      amount: input.amount.toString(),
      extraData: '',
      ipnUrl: input.ipnUrl,
      orderId: input.ref,
      orderInfo: input.description,
      redirectUrl: input.returnUrl,
      requestId: input.ref,
      requestType: 'captureWallet',
    };
    const res = await fetchImpl(`${this.cfg.endpoint}/v2/gateway/api/create`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        partnerCode: this.cfg.partnerCode,
        ...b,
        amount: Number(input.amount),
        lang: 'vi',
        autoCapture: true,
        signature: momoCreateSignature(this.cfg, b),
      }),
    });
    const r = (await res.json()) as { resultCode?: number; payUrl?: string; message?: string };
    if (r.resultCode !== 0 || !r.payUrl)
      throw new Error(`MoMo create failed: ${r.resultCode} ${r.message ?? ''}`);
    return { checkoutUrl: r.payUrl };
  }

  async query(
    ref: string,
    _createdAt: Date,
    fetchImpl: typeof fetch = fetch,
  ): Promise<QueryResult> {
    const requestId = randomBytes(8).toString('hex');
    const raw = `accessKey=${this.cfg.accessKey}&orderId=${ref}&partnerCode=${this.cfg.partnerCode}&requestId=${requestId}`;
    const res = await fetchImpl(`${this.cfg.endpoint}/v2/gateway/api/query`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        partnerCode: this.cfg.partnerCode,
        requestId,
        orderId: ref,
        lang: 'vi',
        signature: hmac('sha256', this.cfg.secretKey, raw),
      }),
    });
    const r = (await res.json()) as { resultCode?: number; amount?: number; transId?: number };
    if (r.resultCode === 0)
      return {
        status: 'paid',
        amount: r.amount !== undefined ? BigInt(r.amount) : null,
        providerTxnId: r.transId !== undefined ? String(r.transId) : null,
      };
    // 1000: initiated, waiting for the user; 7000/7002: processing (MoMo result code list).
    if (r.resultCode === 1000 || r.resultCode === 7000 || r.resultCode === 7002)
      return { status: 'pending', amount: null, providerTxnId: null };
    return {
      status: r.resultCode === undefined ? 'unknown' : 'failed',
      amount: null,
      providerTxnId: null,
    };
  }
}

// ------------------------------- payOS -------------------------------

function payosSortValue(v: unknown): unknown {
  if (Array.isArray(v))
    return JSON.stringify(
      v.map((x) =>
        x && typeof x === 'object'
          ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
          : x,
      ),
    );
  return v;
}

/** Same algorithm as the official SDK's createSignatureFromObj. */
export function payosDataSignature(data: Record<string, unknown>, checksumKey: string): string {
  const str = Object.keys(data)
    .sort()
    .filter((k) => data[k] !== undefined)
    .map((k) => {
      let v = payosSortValue(data[k]);
      if (v === null || v === undefined || v === 'undefined' || v === 'null') v = '';
      return `${k}=${v as string}`;
    })
    .join('&');
  return hmac('sha256', checksumKey, str);
}

export function payosCreateSignature(
  d: {
    amount: number;
    cancelUrl: string;
    description: string;
    orderCode: number;
    returnUrl: string;
  },
  checksumKey: string,
): string {
  return hmac(
    'sha256',
    checksumKey,
    `amount=${d.amount}&cancelUrl=${d.cancelUrl}&description=${d.description}&orderCode=${d.orderCode}&returnUrl=${d.returnUrl}`,
  );
}

export function payosVerifyWebhook(
  body: { data?: Record<string, unknown>; signature?: string },
  checksumKey: string,
): boolean {
  return (
    !!body.data &&
    typeof body.signature === 'string' &&
    safeHexEqual(payosDataSignature(body.data, checksumKey), body.signature)
  );
}

export function payosParseWebhook(body: {
  code?: string;
  success?: boolean;
  data?: Record<string, unknown>;
}): Callback {
  const d = body.data ?? {};
  const ok = body.code === '00' && d.code === '00';
  return {
    ref: String(d.orderCode ?? ''),
    amount: BigInt(String(d.amount ?? '0')),
    success: ok,
    providerTxnId: d.reference ? String(d.reference) : null,
    reason: ok ? null : `code=${String(d.code ?? body.code)}`,
    raw: body,
  };
}

export class PayosGateway implements PaymentGateway {
  readonly id = 'payos' as const;
  constructor(private readonly cfg: PayosConfig) {}

  private headers() {
    return {
      'content-type': 'application/json',
      'x-client-id': this.cfg.clientId,
      'x-api-key': this.cfg.apiKey,
    };
  }

  async create(input: CreateInput, fetchImpl: typeof fetch = fetch) {
    const orderCode = Number(input.ref);
    const d = {
      orderCode,
      amount: Number(input.amount),
      // Banks not linked through payOS allow only 9 characters (payOS docs).
      description: input.orderCode.replace('-', '').slice(0, 9),
      cancelUrl: input.returnUrl,
      returnUrl: input.returnUrl,
    };
    const res = await fetchImpl(`${this.cfg.endpoint}/v2/payment-requests`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        ...d,
        expiredAt: Math.floor(input.expiresAt.getTime() / 1000),
        signature: payosCreateSignature(d, this.cfg.checksumKey),
      }),
    });
    const r = (await res.json()) as {
      code?: string;
      desc?: string;
      data?: { checkoutUrl?: string };
    };
    if (r.code !== '00' || !r.data?.checkoutUrl)
      throw new Error(`payOS create failed: ${r.code} ${r.desc ?? ''}`);
    return { checkoutUrl: r.data.checkoutUrl };
  }

  async query(
    ref: string,
    _createdAt: Date,
    fetchImpl: typeof fetch = fetch,
  ): Promise<QueryResult> {
    const res = await fetchImpl(
      `${this.cfg.endpoint}/v2/payment-requests/${encodeURIComponent(ref)}`,
      { headers: this.headers() },
    );
    const r = (await res.json()) as {
      code?: string;
      data?: { status?: string; amountPaid?: number; transactions?: { reference?: string }[] };
    };
    if (r.code !== '00' || !r.data) return { status: 'unknown', amount: null, providerTxnId: null };
    const s = r.data.status;
    if (s === 'PAID')
      return {
        status: 'paid',
        amount: BigInt(r.data.amountPaid ?? 0),
        providerTxnId: r.data.transactions?.[0]?.reference ?? null,
      };
    if (s === 'CANCELLED' || s === 'EXPIRED')
      return { status: 'failed', amount: null, providerTxnId: null };
    return { status: 'pending', amount: null, providerTxnId: null };
  }
}
