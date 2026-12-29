import { describe, expect, it } from 'bun:test';
import {
  getPrefetchPolicyForTier,
  markPrefetchUrlSeen,
  resolveNetworkPrefetchMode,
  selectNextPrefetchUrls,
} from '../image-prefetch-policy';

describe('image-prefetch-policy', () => {
  it('classifies network snapshots into offline, cellular, and unrestricted modes', () => {
    expect(resolveNetworkPrefetchMode(null)).toBe('unrestricted');
    expect(
      resolveNetworkPrefetchMode({ isSatisfied: false, isExpensive: false, isConstrained: false }),
    ).toBe('offline');
    expect(
      resolveNetworkPrefetchMode({ isSatisfied: true, isExpensive: true, isConstrained: false }),
    ).toBe('cellular');
    expect(
      resolveNetworkPrefetchMode({ isSatisfied: true, isExpensive: false, isConstrained: true }),
    ).toBe('cellular');
    expect(
      resolveNetworkPrefetchMode({ isSatisfied: true, isExpensive: false, isConstrained: false }),
    ).toBe('unrestricted');
  });

  it('disables idle warmup on cellular and blocks all prefetch when offline', () => {
    expect(getPrefetchPolicyForTier('immediate', 'offline').allowed).toBe(false);
    expect(getPrefetchPolicyForTier('adjacent', 'offline').allowed).toBe(false);
    expect(getPrefetchPolicyForTier('idle', 'offline').allowed).toBe(false);

    expect(getPrefetchPolicyForTier('immediate', 'cellular')).toEqual({
      allowed: true,
      maxUrls: 8,
      batchSize: 4,
    });
    expect(getPrefetchPolicyForTier('adjacent', 'cellular')).toEqual({
      allowed: true,
      maxUrls: 4,
      batchSize: 2,
    });
    expect(getPrefetchPolicyForTier('idle', 'cellular').allowed).toBe(false);

    expect(getPrefetchPolicyForTier('immediate', 'unrestricted').batchSize).toBe(6);
    expect(getPrefetchPolicyForTier('idle', 'unrestricted').allowed).toBe(true);
  });

  it('deduplicates, filters non-https sources, skips in-flight and cooling-down URLs, and bounds seen LRU', () => {
    const seen = new Set<string>(['https://cdn.example.com/seen.webp']);
    const inFlight = new Set<string>(['https://cdn.example.com/inflight.webp']);
    const failedUntil = new Map<string, number>([
      ['https://cdn.example.com/cooldown.webp', 2_000],
      ['https://cdn.example.com/expired.webp', 500],
    ]);

    const picked = selectNextPrefetchUrls(
      [
        123,
        'file:///tmp/local.webp',
        'http://insecure.example.com/a.webp',
        'https://cdn.example.com/seen.webp',
        'https://cdn.example.com/inflight.webp',
        'https://cdn.example.com/cooldown.webp',
        'https://cdn.example.com/expired.webp',
        { uri: 'https://cdn.example.com/fresh.webp' },
        'https://cdn.example.com/fresh.webp',
        'https://cdn.example.com/third.webp',
      ],
      seen,
      inFlight,
      2,
      { failedUntilMs: failedUntil, nowMs: 1_000 },
    );

    expect(picked).toEqual([
      'https://cdn.example.com/expired.webp',
      'https://cdn.example.com/fresh.webp',
    ]);

    const lru = new Set<string>();
    markPrefetchUrlSeen(lru, 'https://a', 2);
    markPrefetchUrlSeen(lru, 'https://b', 2);
    markPrefetchUrlSeen(lru, 'https://a', 2);
    markPrefetchUrlSeen(lru, 'https://c', 2);
    expect([...lru]).toEqual(['https://a', 'https://c']);
  });
});
