import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingTransfer } from './bank.service';

/**
 * SePay webhook adapter (one candidate for C23). Checked against developer.sepay.vn (2026-12-11):
 * - HMAC: header `X-SePay-Signature: sha256={hex}` over `{X-SePay-Timestamp}.{raw body}` with the secret key,
 * - or API key: `Authorization: Apikey {key}`,
 * - success response must be HTTP 200/201 with body exactly {"success": true}.
 * Payload fields: id, gateway, transactionDate ("YYYY-MM-DD HH:mm:ss" Vietnam time), accountNumber,
 * code, content, transferType ("in"|"out"), transferAmount, accumulated, subAccount, referenceCode, description.
 */
export interface SepayPayload {
  id: number;
  gateway?: string;
  transactionDate: string;
  accountNumber: string;
  content: string;
  transferType: 'in' | 'out';
  transferAmount: number;
  referenceCode?: string | null;
  description?: string | null;
}

const MAX_SKEW_SECONDS = 300;

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function verifySepayRequest(
  headers: Record<string, string | string[] | undefined>,
  rawBody: Buffer,
  secret: string | null,
  apiKey: string | null,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const sig = headers['x-sepay-signature'];
  const ts = headers['x-sepay-timestamp'];
  if (secret && typeof sig === 'string' && typeof ts === 'string') {
    const t = Number(ts);
    if (!Number.isFinite(t) || Math.abs(nowSeconds - t) > MAX_SKEW_SECONDS) return false;
    const expected =
      'sha256=' + createHmac('sha256', secret).update(`${ts}.`).update(rawBody).digest('hex');
    return safeEqual(sig, expected);
  }
  const auth = headers.authorization;
  if (apiKey && typeof auth === 'string' && auth.startsWith('Apikey ')) {
    return safeEqual(auth.slice(7).trim(), apiKey);
  }
  return false;
}

/** "2026-12-11 15:04:05" in Asia/Ho_Chi_Minh -> Date (UTC stored). */
export function parseVietnamTime(s: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(s);
  if (!m) return new Date();
  return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+07:00`);
}

export function toIncomingTransfer(p: SepayPayload): IncomingTransfer | null {
  if (p.transferType !== 'in' || !Number.isSafeInteger(p.transferAmount) || p.transferAmount <= 0)
    return null;
  return {
    accountNo: String(p.accountNumber),
    bankTxnRef: `sepay:${p.id}`,
    amount: BigInt(p.transferAmount),
    content: String(p.content ?? p.description ?? ''),
    receivedAt: parseVietnamTime(p.transactionDate),
    raw: p,
  };
}
