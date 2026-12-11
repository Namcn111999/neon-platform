import { describe, expect, it } from 'vitest';
import { renderEmail } from './emails';

describe('NTF-01 transactional emails', () => {
  it('includes the single-use link for verification and reset', () => {
    expect(renderEmail('email.verify', { link: 'https://x/verify?token=abc' })?.text).toContain(
      'token=abc',
    );
    expect(renderEmail('email.reset_password', { link: 'https://x/r?token=def' })?.text).toContain(
      'token=def',
    );
  });

  it('does not reveal anything for unknown event types', () => {
    expect(renderEmail('order.created', {})).toBeNull();
  });
});
