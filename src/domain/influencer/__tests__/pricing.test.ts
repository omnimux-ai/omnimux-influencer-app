import { describe, expect, it } from 'bun:test';
import {
  quoteCharacterCredits,
  quoteVideoCredits,
  rawQuotaToCredits,
} from '../pricing';

describe('influencer pricing', () => {
  it('converts raw quota using 1 USD = 10 credits (50,000 raw = 1 credit)', () => {
    expect(rawQuotaToCredits(500_000)).toBe(10);
    expect(rawQuotaToCredits(2_400_000)).toBe(48);
    expect(rawQuotaToCredits(-100)).toBe(0);
  });

  it('quotes video credits strictly inside [4, 30] integer seconds', () => {
    expect(quoteVideoCredits(3, 0.35, 1)).toBeNull();
    expect(quoteVideoCredits(31, 0.35, 1)).toBeNull();
    expect(quoteVideoCredits(10.5, 0.35, 1)).toBeNull();

    const quote = quoteVideoCredits(10, 0.35, 1);
    expect(quote?.credits).toBe(35);
  });

  it('returns null when catalog price or group ratio is unavailable', () => {
    expect(quoteCharacterCredits(undefined, 1)).toBeNull();
    expect(quoteCharacterCredits(0.4, 0)).toBeNull();
    expect(quoteCharacterCredits(0.4, 1)?.credits).toBe(4);
  });
});
