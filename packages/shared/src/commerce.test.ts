import { describe, expect, it } from 'vitest';
import {
  buildTransferContent,
  canTransitionOrder,
  classifyBankTransaction,
  couponDiscount,
  entitlementExpiry,
  extractOrderCode,
  isLargePriceChange,
} from './commerce';
import { buildVietQrPayload, crc16ccitt } from './vietqr';
import { slugify } from './text';

describe('BR-PAY-17 transfer content', () => {
  it('builds the documented example', () => {
    expect(buildTransferContent('DH-1042', ['Khóa Hóa 9 nâng cao'])).toBe(
      'NEON DH1042 KHOA HOA 9 NANG CAO',
    );
  });

  it('summarises multi item orders and stays within 50 chars and the DB pattern', () => {
    const c = buildTransferContent('DH-1042', [
      'Khóa Hóa 9 nâng cao luyện thi học sinh giỏi cấp tỉnh rất dài',
      'Sổ tay',
    ]);
    expect(c.endsWith('VA 1 SP')).toBe(true);
    expect(c.length).toBeLessThanOrEqual(50);
    expect(c).toMatch(/^NEON DH[0-9]{3,10}( [A-Z0-9]+)*$/);
  });

  it('maps đ to D', () => {
    expect(buildTransferContent('DH-1001', ['Đề ôn'])).toBe('NEON DH1001 DE ON');
  });
});

describe('BR-PAY-19 order code extraction', () => {
  it.each([
    ['NEON DH1042 KHOA HOA 9 NANG CAO', 'DH-1042'],
    ['MBVCB.3312.neon dh1042 khoa hoa', 'DH-1042'],
    ['IBFT NEON  DH 1042', 'DH-1042'],
    ['chuyen tien DH-2001 cho con', 'DH-2001'],
    ['tien hoc thang 12', null],
  ])('%s -> %s', (content, code) => {
    expect(extractOrderCode(content)).toBe(code);
  });
});

describe('BR-PAY-19..22 bank transaction classification', () => {
  const now = new Date('2026-12-11T10:00:00Z');
  const order = (
    over: Partial<{ status: string; total: bigint; paidSoFar: bigint; expiresAt: Date }> = {},
  ) => ({
    status: 'pending',
    total: 890_000n,
    paidSoFar: 0n,
    expiresAt: new Date('2026-12-11T10:20:00Z'),
    ...over,
  });
  const base = { now, alreadySeenRef: false, stillSellableAtSamePrice: true };

  it('matches exact amount', () => {
    expect(classifyBankTransaction({ ...base, order: order(), amount: 890_000n })).toEqual({
      status: 'matched',
    });
  });
  it('short payment keeps the order pending (BR-PAY-19)', () => {
    expect(classifyBankTransaction({ ...base, order: order(), amount: 800_000n })).toEqual({
      status: 'amount_short',
      missing: 90_000n,
    });
  });
  it('completes after a second partial transfer', () => {
    expect(
      classifyBankTransaction({ ...base, order: order({ paidSoFar: 800_000n }), amount: 90_000n }),
    ).toEqual({ status: 'matched' });
  });
  it('over payment grants and flags the excess', () => {
    expect(classifyBankTransaction({ ...base, order: order(), amount: 900_000n })).toEqual({
      status: 'amount_over',
      excess: 10_000n,
    });
  });
  it('late payment is restorable only if still sellable at the same price (BR-PAY-20)', () => {
    const expired = order({ status: 'expired', expiresAt: new Date('2026-12-11T09:00:00Z') });
    expect(classifyBankTransaction({ ...base, order: expired, amount: 890_000n })).toEqual({
      status: 'late',
      restorable: true,
    });
    expect(
      classifyBankTransaction({
        ...base,
        stillSellableAtSamePrice: false,
        order: expired,
        amount: 890_000n,
      }),
    ).toEqual({ status: 'late', restorable: false });
  });
  it('unknown order is unmatched (BR-PAY-21) and repeated reference is duplicate (BR-PAY-22)', () => {
    expect(classifyBankTransaction({ ...base, order: null, amount: 1n })).toEqual({
      status: 'unmatched',
    });
    expect(
      classifyBankTransaction({ ...base, alreadySeenRef: true, order: order(), amount: 890_000n }),
    ).toEqual({
      status: 'duplicate',
    });
  });
});

describe('BR-PAY-18 VietQR payload', () => {
  it('uses CRC-16/CCITT-FALSE (check value of "123456789" is 29B1)', () => {
    expect(crc16ccitt('123456789')).toBe('29B1');
  });
  it('encodes bank, account, amount and content', () => {
    const p = buildVietQrPayload({
      bankBin: '970416',
      accountNo: '224528479',
      amount: 1_139_000n,
      content: 'NEON DH1042 KHOA HOA 9 NANG CAO',
    });
    expect(p.startsWith('000201010212')).toBe(true);
    expect(p).toContain('38530010A0000007270123000697041601092245284790208QRIBFTTA');
    expect(p).toContain('5303704');
    expect(p).toContain('54071139000');
    expect(p).toContain('5802VN');
    expect(p).toContain('62350831NEON DH1042 KHOA HOA 9 NANG CAO');
    expect(p.slice(-4)).toBe(crc16ccitt(p.slice(0, -4)));
  });
});

describe('BR-PAY-10 coupons, BR-ACC-02 expiry, PAY-13 price change, BR-PAY-03 transitions', () => {
  it('never discounts below zero and respects minimum order', () => {
    expect(couponDiscount(100_000n, { kind: 'fixed', value: 150_000n, minOrder: 0n })).toBe(
      100_000n,
    );
    expect(couponDiscount(999_999n, { kind: 'percent', value: 10n, minOrder: 0n })).toBe(99_999n);
    expect(couponDiscount(50_000n, { kind: 'percent', value: 10n, minOrder: 100_000n })).toBe(0n);
  });
  it('counts access from payment and stacks on an active entitlement', () => {
    const paid = new Date('2026-01-01T00:00:00Z');
    expect(entitlementExpiry(paid, null, null)).toBeNull();
    expect(entitlementExpiry(paid, 30, null)?.toISOString()).toBe('2026-01-31T00:00:00.000Z');
    expect(entitlementExpiry(paid, 30, new Date('2026-01-10T00:00:00Z'))?.toISOString()).toBe(
      '2026-02-09T00:00:00.000Z',
    );
  });
  it('flags price changes above 30%', () => {
    expect(isLargePriceChange(1_000_000n, 1_300_000n)).toBe(false);
    expect(isLargePriceChange(1_000_000n, 1_300_001n)).toBe(true);
    expect(isLargePriceChange(1_000_000n, 600_000n)).toBe(true);
    expect(isLargePriceChange(null, 5n)).toBe(false);
  });
  it('only allows documented order transitions', () => {
    expect(canTransitionOrder('pending', 'paid')).toBe(true);
    expect(canTransitionOrder('expired', 'paid')).toBe(true);
    expect(canTransitionOrder('paid', 'pending')).toBe(false);
    expect(canTransitionOrder('cancelled', 'paid')).toBe(false);
  });
});

describe('slugify', () => {
  it('handles Vietnamese', () => {
    expect(slugify('Hóa 9 nâng cao: Đề HSG!')).toBe('hoa-9-nang-cao-de-hsg');
  });
});
