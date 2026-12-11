/**
 * Money is always an integer amount of VND stored as bigint (CLAUDE.md, schema.sql).
 * Never represent prices as floating point numbers.
 */
export type Vnd = bigint & { readonly __brand: 'VND' };

/** Parse an integer VND amount from a bigint, safe integer number, or digit string. */
export function vnd(value: bigint | number | string): Vnd {
  let parsed: bigint;
  if (typeof value === 'bigint') {
    parsed = value;
  } else if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`VND amount must be a safe integer, got ${value}`);
    }
    parsed = BigInt(value);
  } else {
    if (!/^-?\d+$/.test(value.trim())) {
      throw new RangeError(`VND amount must be an integer string, got "${value}"`);
    }
    parsed = BigInt(value.trim());
  }
  return parsed as Vnd;
}

/** Format as Vietnamese currency text, e.g. 1190000n -> "1.190.000đ". */
export function formatVnd(amount: bigint): string {
  const negative = amount < 0n;
  const digits = (negative ? -amount : amount).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}${grouped}đ`;
}
