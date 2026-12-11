import { describe, expect, it } from 'vitest';
import { formatVnd, vnd } from './money';

describe('money (integer VND)', () => {
  it('formats with dot thousand separators and đ suffix', () => {
    expect(formatVnd(0n)).toBe('0đ');
    expect(formatVnd(890000n)).toBe('890.000đ');
    expect(formatVnd(1190000n)).toBe('1.190.000đ');
    expect(formatVnd(-50000n)).toBe('-50.000đ');
  });

  it('accepts integers and rejects fractional or unsafe values', () => {
    expect(vnd('1490000')).toBe(1490000n);
    expect(vnd(42)).toBe(42n);
    expect(() => vnd(10.5)).toThrow(RangeError);
    expect(() => vnd('10.5')).toThrow(RangeError);
    expect(() => vnd(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });
});
