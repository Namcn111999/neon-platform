import {
  base32Decode,
  base32Encode,
  hashRecoveryCode,
  hotp,
  newRecoveryCodes,
  openSecret,
  sealSecret,
  totp,
  verifyTotp,
} from './totp';

describe('BR-SEC-09 TOTP (RFC 4226 / 6238)', () => {
  const rfcSecret = Buffer.from('12345678901234567890');

  it('matches the RFC 4226 HOTP test vectors', () => {
    const expected = [
      '755224',
      '287082',
      '359152',
      '969429',
      '338314',
      '254676',
      '287922',
      '162583',
      '399871',
      '520489',
    ];
    expected.forEach((code, counter) => expect(hotp(rfcSecret, counter)).toBe(code));
  });

  it('matches the RFC 6238 SHA1 vectors (8 digits)', () => {
    expect(totp(rfcSecret, 59_000, 8)).toBe('94287082');
    expect(totp(rfcSecret, 1111111109_000, 8)).toBe('07081804');
    expect(totp(rfcSecret, 2000000000_000, 8)).toBe('69279037');
  });

  it('accepts ±1 step of clock drift and returns the step for replay protection', () => {
    const now = 1_700_000_000_000;
    const prev = totp(rfcSecret, now - 30_000);
    expect(verifyTotp(rfcSecret, prev, now)).toBe(Math.floor(now / 30_000) - 1);
    expect(verifyTotp(rfcSecret, totp(rfcSecret, now - 90_000), now)).toBeNull();
    expect(verifyTotp(rfcSecret, 'abcdef', now)).toBeNull();
  });

  it('base32 round trips', () => {
    const b = Buffer.from('hello world, neon');
    expect(base32Decode(base32Encode(b)).equals(b)).toBe(true);
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  });

  it('seals secrets with AES-GCM and rejects a wrong key', () => {
    const sealed = sealSecret(rfcSecret, 'key-a');
    expect(openSecret(sealed, 'key-a').equals(rfcSecret)).toBe(true);
    expect(() => openSecret(sealed, 'key-b')).toThrow();
  });

  it('recovery codes are unique and normalised before hashing', () => {
    const codes = newRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    expect(
      hashRecoveryCode(codes[0]!.toLowerCase()).equals(
        hashRecoveryCode(codes[0]!.replace(/-/g, '')),
      ),
    ).toBe(true);
  });
});
