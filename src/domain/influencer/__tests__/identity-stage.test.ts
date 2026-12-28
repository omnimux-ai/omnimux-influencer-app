import { describe, expect, it } from 'bun:test';
import {
  computeIdentityStageMetrics,
  resolveIdentityStageIndex,
  resolveSnappedStageIndex,
} from '../identity-stage';

describe('identity stage geometry & indexing', () => {
  it('computes bounded stage card metrics across SE, standard, and Pro Max viewports', () => {
    const viewports = [
      { windowWidth: 375, windowHeight: 667, topInset: 20, bottomInset: 0 },
      { windowWidth: 390, windowHeight: 844, topInset: 59, bottomInset: 34 },
      { windowWidth: 430, windowHeight: 932, topInset: 59, bottomInset: 34 },
    ];

    for (const vp of viewports) {
      const m = computeIdentityStageMetrics(vp);
      expect(m.snapInterval).toBe(m.cardWidth + m.cardGap);
      expect(m.cardWidth).toBeLessThan(vp.windowWidth);
      expect(m.cardWidth).toBeLessThanOrEqual(360);
      expect(m.sideInset).toBeGreaterThanOrEqual(16);
      expect(m.cardHeight).toBeGreaterThanOrEqual(240);
      expect(m.cardHeight).toBeLessThanOrEqual(Math.round(m.cardWidth * (4 / 3)));
      const chromeReserved = vp.topInset + 56 + 56 + 74 + vp.bottomInset + 76 + 32;
      expect(m.cardHeight).toBeLessThanOrEqual(Math.max(240, vp.windowHeight - chromeReserved));
    }
  });

  it('guards non-finite and tiny viewport inputs safely', () => {
    const invalid = computeIdentityStageMetrics({
      windowWidth: Number.NaN,
      windowHeight: -100,
      topInset: Number.NaN,
      bottomInset: -10,
    });
    expect(invalid.cardWidth).toBe(314);
    expect(invalid.snapInterval).toBe(invalid.cardWidth + invalid.cardGap);
    expect(invalid.cardHeight).toBeGreaterThanOrEqual(240);

    const tiny = computeIdentityStageMetrics({
      windowWidth: 280,
      windowHeight: 400,
      topInset: 0,
      bottomInset: 0,
    });
    expect(tiny.cardWidth).toBe(244);
    expect(tiny.cardHeight).toBe(266);
  });

  it('resolves preferred identity index with clamped fallbacks', () => {
    const ids = ['a', 'b', 'c'];
    expect(resolveIdentityStageIndex([], 'a', 2)).toBe(0);
    expect(resolveIdentityStageIndex(ids, 'b', 0)).toBe(1);
    expect(resolveIdentityStageIndex(ids, 'missing', 1)).toBe(1);
    expect(resolveIdentityStageIndex(ids, 'missing', 99)).toBe(2);
    expect(resolveIdentityStageIndex(ids, null, -3)).toBe(0);
    expect(resolveIdentityStageIndex(ids, undefined, Number.NaN)).toBe(0);
  });

  it('maps scroll offsets to clamped snapped stage indices', () => {
    expect(resolveSnappedStageIndex(0, 346, 0)).toBe(0);
    expect(resolveSnappedStageIndex(100, 346, 1)).toBe(0);
    expect(resolveSnappedStageIndex(-120, 346, 4)).toBe(0);
    expect(resolveSnappedStageIndex(0, 346, 4)).toBe(0);
    expect(resolveSnappedStageIndex(170, 346, 4)).toBe(0);
    expect(resolveSnappedStageIndex(174, 346, 4)).toBe(1);
    expect(resolveSnappedStageIndex(692, 346, 4)).toBe(2);
    expect(resolveSnappedStageIndex(5000, 346, 4)).toBe(3);
    expect(resolveSnappedStageIndex(Number.NaN, 346, 4)).toBe(0);
    expect(resolveSnappedStageIndex(346, 0, 4)).toBe(0);
  });
});
