import { describe, expect, it } from 'bun:test';
import {
  HERO_BASE_HEIGHT,
  HERO_COMPACT_HEIGHT,
  resolveHeroContentPosition,
  resolveHeroHeight,
} from '../hero-framing';

describe('hero framing helpers', () => {
  describe('resolveHeroContentPosition', () => {
    it('shifts 9:16 live vertical videos upward to avoid excess ceiling headroom', () => {
      expect(resolveHeroContentPosition({ width: 480, height: 854 })).toEqual({
        top: '26%',
        left: '50%',
      });
      expect(resolveHeroContentPosition({ width: 1080, height: 1920 })).toEqual({
        top: '26%',
        left: '50%',
      });
      expect(resolveHeroContentPosition({ width: 1440, height: 2560 })).toEqual({
        top: '26%',
        left: '50%',
      });
    });

    it('keeps 3:4 and 4:5 close-up portraits near the top so eyes stay below navbar', () => {
      expect(resolveHeroContentPosition({ width: 1080, height: 1440 })).toEqual({
        top: '4%',
        left: '50%',
      });
      expect(resolveHeroContentPosition({ width: 1080, height: 1350 })).toEqual({
        top: '4%',
        left: '50%',
      });
    });

    it('centers square and landscape media vertically', () => {
      expect(resolveHeroContentPosition({ width: 1080, height: 1080 })).toEqual({
        top: '50%',
        left: '50%',
      });
      expect(resolveHeroContentPosition({ width: 1920, height: 1080 })).toEqual({
        top: '50%',
        left: '50%',
      });
    });

    it('falls back to remoteVideoUrl presence when dimensions are missing or invalid', () => {
      expect(
        resolveHeroContentPosition({
          remoteVideoUrl: 'https://files.omnimux.ai/clip.mp4',
        }),
      ).toEqual({
        top: '26%',
        left: '50%',
      });
      expect(
        resolveHeroContentPosition({
          width: 0,
          height: -10,
          remoteVideoUrl: 'https://files.omnimux.ai/clip.mp4',
        }),
      ).toEqual({
        top: '26%',
        left: '50%',
      });
      expect(
        resolveHeroContentPosition({
          width: Number.NaN,
          height: 1920,
          remoteVideoUrl: '   ',
        }),
      ).toEqual({
        top: '4%',
        left: '50%',
      });
      expect(resolveHeroContentPosition({})).toEqual({
        top: '4%',
        left: '50%',
      });
      expect(resolveHeroContentPosition(undefined)).toEqual({
        top: '4%',
        left: '50%',
      });
      expect(resolveHeroContentPosition(null)).toEqual({
        top: '4%',
        left: '50%',
      });
    });
  });

  describe('resolveHeroHeight', () => {
    it('keeps compact screens at 264pt so actions and templates stay visible above the fold', () => {
      expect(resolveHeroHeight(20, 667)).toBe(HERO_COMPACT_HEIGHT);
      expect(resolveHeroHeight(47, 700)).toBe(HERO_COMPACT_HEIGHT);
    });

    it('compensates for Dynamic Island and notch top safe-area insets on tall phones', () => {
      expect(resolveHeroHeight(47, 844)).toBe(331);
      expect(resolveHeroHeight(59, 852)).toBe(340);
      expect(resolveHeroHeight(62, 874)).toBe(340);
    });

    it('clamps safe-area compensation between 0 and 36pt', () => {
      expect(resolveHeroHeight(0, 844)).toBe(HERO_BASE_HEIGHT);
      expect(resolveHeroHeight(-10, 844)).toBe(HERO_BASE_HEIGHT);
      expect(resolveHeroHeight(90, 932)).toBe(HERO_BASE_HEIGHT + 36);
      expect(resolveHeroHeight(Number.NaN, 844)).toBe(HERO_BASE_HEIGHT);
    });

    it('handles omitted windowHeight', () => {
      expect(resolveHeroHeight(0)).toBe(HERO_BASE_HEIGHT);
      expect(resolveHeroHeight(59)).toBe(340);
    });
  });
});
