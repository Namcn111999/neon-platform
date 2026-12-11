import { describe, expect, it } from 'vitest';
import { indicatorColor, mediumOf } from './ph';

describe('pH indicator', () => {
  it('returns the exact stop colours', () => {
    expect(indicatorColor(0)).toBe('rgb(200,30,58)');
    expect(indicatorColor(7)).toBe('rgb(63,174,90)');
    expect(indicatorColor(14)).toBe('rgb(106,31,168)');
  });

  it('clamps out-of-range values', () => {
    expect(indicatorColor(-3)).toBe(indicatorColor(0));
    expect(indicatorColor(20)).toBe(indicatorColor(14));
  });

  it('classifies the medium', () => {
    expect(mediumOf(1)).toBe('acid');
    expect(mediumOf(7)).toBe('neutral');
    expect(mediumOf(13)).toBe('base');
  });
});
