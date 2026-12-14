import { describe, expect, it } from 'bun:test';
import {
  HERO_BASE_HEIGHT,
  HERO_BODY_OVERLAP,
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
    it('sizes hero to ~1/3 viewport visible height plus body overlap on standard and tall phones', () => {
      expect(resolveHeroHeight(47, 844) - HERO_BODY_OVERLAP).toBe(281);
      expect(resolveHeroHeight(47, 844)).toBe(313);
      expect(resolveHeroHeight(59, 852)).toBe(316);
      expect(resolveHeroHeight(62, 874)).toBe(323);
      expect(resolveHeroHeight(59, 932)).toBe(343);
    });

    it('preserves compact screen floor and navbar portrait clearance', () => {
      expect(resolveHeroHeight(20, 667)).toBe(256);
      expect(resolveHeroHeight(47, 700)).toBe(265);
    });

    it('clamps hero height safely across extreme or invalid inputs', () => {
      expect(resolveHeroHeight(0, 844)).toBe(313);
      expect(resolveHeroHeight(-10, 844)).toBe(313);
      expect(resolveHeroHeight(90, 1200)).toBe(360);
      expect(resolveHeroHeight(Number.NaN, 844)).toBe(313);
    });

    it('falls back to HERO_BASE_HEIGHT with safe-area compensation when windowHeight is omitted', () => {
      expect(resolveHeroHeight(0)).toBe(HERO_BASE_HEIGHT);
      expect(resolveHeroHeight(47)).toBe(312);
      expect(resolveHeroHeight(59)).toBe(324);
      expect(resolveHeroHeight(90)).toBe(327);
    });
  });
});
