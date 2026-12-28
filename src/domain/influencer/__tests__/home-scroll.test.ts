import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  HOME_STICKY_BAR_TOP_INSET_EXTRA,
  HOME_STICKY_BAR_TOP_MIN,
  clampHomeScrollY,
  resolveCategorySwitchScrollTarget,
  resolveHomeScrollChromeState,
  resolveHomeStickyThresholdY,
  resolveHomeStickyTopPadding,
} from '../home-scroll';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

describe('home scroll sticky tabs & back-to-top helpers', () => {
  describe('resolveHomeStickyTopPadding', () => {
    it('adds top inset clearance matching OverlayHeader and Home navbar', () => {
      expect(resolveHomeStickyTopPadding(47)).toBe(47 + HOME_STICKY_BAR_TOP_INSET_EXTRA);
      expect(resolveHomeStickyTopPadding(59)).toBe(65);
      expect(resolveHomeStickyTopPadding(62)).toBe(68);
      expect(resolveHomeStickyTopPadding(47.4)).toBe(53);
    });

    it('enforces the minimum floor on zero, negative, or non-finite insets', () => {
      expect(resolveHomeStickyTopPadding(0)).toBe(HOME_STICKY_BAR_TOP_MIN);
      expect(resolveHomeStickyTopPadding(8)).toBe(HOME_STICKY_BAR_TOP_MIN);
      expect(resolveHomeStickyTopPadding(-12)).toBe(HOME_STICKY_BAR_TOP_MIN);
      expect(resolveHomeStickyTopPadding(Number.NaN)).toBe(HOME_STICKY_BAR_TOP_MIN);
      expect(resolveHomeStickyTopPadding(Number.POSITIVE_INFINITY)).toBe(HOME_STICKY_BAR_TOP_MIN);
    });
  });

  describe('resolveHomeStickyThresholdY', () => {
    it('computes bodyY + sectionY + categoryBarY - stickyTopPadding when category bar exists', () => {
      expect(
        resolveHomeStickyThresholdY(
          { bodyY: 281, sectionY: 340, categoryBarY: 56 },
          53,
          true,
        ),
      ).toBe(624);
    });

    it('clamps negative threshold results to 0', () => {
      expect(
        resolveHomeStickyThresholdY({ bodyY: 10, sectionY: 10, categoryBarY: 5 }, 60, true),
      ).toBe(0);
    });

    it('returns null when required layout measurements are incomplete or invalid', () => {
      expect(
        resolveHomeStickyThresholdY({ bodyY: null, sectionY: 340, categoryBarY: 56 }, 53, true),
      ).toBeNull();
      expect(
        resolveHomeStickyThresholdY({ bodyY: 281, sectionY: null, categoryBarY: 56 }, 53, true),
      ).toBeNull();
      expect(
        resolveHomeStickyThresholdY({ bodyY: 281, sectionY: 340, categoryBarY: null }, 53, true),
      ).toBeNull();
      expect(
        resolveHomeStickyThresholdY({ bodyY: Number.NaN, sectionY: 340, categoryBarY: 56 }, 53, true),
      ).toBeNull();
      expect(
        resolveHomeStickyThresholdY(
          { bodyY: 281, sectionY: 340, categoryBarY: 56 },
          Number.NaN,
          true,
        ),
      ).toBeNull();
    });

    it('falls back to section top when only one category exists', () => {
      expect(
        resolveHomeStickyThresholdY({ bodyY: 281, sectionY: 340, categoryBarY: null }, 53, false),
      ).toBe(568);
    });
  });

  describe('resolveHomeScrollChromeState', () => {
    const anchor = { bodyY: 281, sectionY: 340, categoryBarY: 56 };

    it('stays hidden below threshold and reveals both sticky bar and back-to-top at or past threshold', () => {
      expect(
        resolveHomeScrollChromeState({
          scrollY: 623,
          anchor,
          stickyTopPadding: 53,
          hasCategoryBar: true,
        }),
      ).toEqual({
        stickyCategoryBar: false,
        showBackToTop: false,
        stickyThresholdY: 624,
      });

      expect(
        resolveHomeScrollChromeState({
          scrollY: 624,
          anchor,
          stickyTopPadding: 53,
          hasCategoryBar: true,
        }),
      ).toEqual({
        stickyCategoryBar: true,
        showBackToTop: true,
        stickyThresholdY: 624,
      });

      expect(
        resolveHomeScrollChromeState({
          scrollY: 980,
          anchor,
          stickyTopPadding: 53,
          hasCategoryBar: true,
        }),
      ).toEqual({
        stickyCategoryBar: true,
        showBackToTop: true,
        stickyThresholdY: 624,
      });
    });

    it('shows back-to-top without an empty sticky bar when hasCategoryBar is false', () => {
      expect(
        resolveHomeScrollChromeState({
          scrollY: 600,
          anchor: { bodyY: 281, sectionY: 340, categoryBarY: null },
          stickyTopPadding: 53,
          hasCategoryBar: false,
        }),
      ).toEqual({
        stickyCategoryBar: false,
        showBackToTop: true,
        stickyThresholdY: 568,
      });
    });

    it('returns both false when scrollY is non-finite or layout is incomplete', () => {
      expect(
        resolveHomeScrollChromeState({
          scrollY: Number.NaN,
          anchor,
          stickyTopPadding: 53,
          hasCategoryBar: true,
        }),
      ).toEqual({
        stickyCategoryBar: false,
        showBackToTop: false,
        stickyThresholdY: 624,
      });

      expect(
        resolveHomeScrollChromeState({
          scrollY: 800,
          anchor: { bodyY: 281, sectionY: 340, categoryBarY: null },
          stickyTopPadding: 53,
          hasCategoryBar: true,
        }),
      ).toEqual({
        stickyCategoryBar: false,
        showBackToTop: false,
        stickyThresholdY: null,
      });
    });
  });

  describe('resolveCategorySwitchScrollTarget', () => {
    it('jumps to stickyThresholdY only when pinned and scrolled below it', () => {
      expect(
        resolveCategorySwitchScrollTarget({
          scrollY: 920,
          stickyThresholdY: 624,
          isSticky: true,
        }),
      ).toBe(624);

      expect(
        resolveCategorySwitchScrollTarget({
          scrollY: 624,
          stickyThresholdY: 624,
          isSticky: true,
        }),
      ).toBeNull();

      expect(
        resolveCategorySwitchScrollTarget({
          scrollY: 480,
          stickyThresholdY: 624,
          isSticky: true,
        }),
      ).toBeNull();

      expect(
        resolveCategorySwitchScrollTarget({
          scrollY: 920,
          stickyThresholdY: 624,
          isSticky: false,
        }),
      ).toBeNull();

      expect(
        resolveCategorySwitchScrollTarget({
          scrollY: 920,
          stickyThresholdY: null,
          isSticky: true,
        }),
      ).toBeNull();
    });
  });

  describe('clampHomeScrollY', () => {
    it('clamps scrollY when content shrinks after switching to a sparse category', () => {
      expect(clampHomeScrollY(1200, 1400, 844)).toBe(556);
      expect(clampHomeScrollY(900, 700, 844)).toBe(0);
      expect(clampHomeScrollY(300, 2000, 844)).toBe(300);
      expect(clampHomeScrollY(-20, 2000, 844)).toBe(0);
      expect(clampHomeScrollY(Number.NaN, 2000, 844)).toBe(0);
    });
  });

  describe('HomeScreen wiring contract', () => {
    it('wires sticky chrome GlassSurface, opacity-0-safe back-to-top button, and reduced-motion handling', async () => {
      const homeSrc = await readRepoText('app/index.tsx');

      expect(homeSrc).toContain('resolveHomeScrollChromeState');
      expect(homeSrc).toContain('resolveHomeStickyTopPadding');
      expect(homeSrc).toContain('resolveCategorySwitchScrollTarget');
      expect(homeSrc).toContain('clampHomeScrollY');
      expect(homeSrc).toContain('variant="chrome"');
      expect(homeSrc).toContain('variant="floating"');
      expect(homeSrc).toContain('allowLiquidGlass={false}');
      expect(homeSrc).toContain('ArrowUp');
      expect(homeSrc).toContain("accessibilityLabel={t('home.scrollToTopA11y')}");
      expect(ZH_CN_MESSAGES['home.scrollToTopA11y']).toBe('回到顶部');
      expect(EN_MESSAGES['home.scrollToTopA11y']).toBeTruthy();
      expect(EN_MESSAGES['home.scrollToTopA11y']).not.toMatch(/[\u4e00-\u9fff·✦]/);
      expect(homeSrc).toContain('scrollToOffset({ offset: 0, animated: !reduceMotion })');
      expect(homeSrc).toContain('MOTION_SPRINGS.toast');
      expect(homeSrc).toContain('useAccessibilityPrefs');
      expect(homeSrc).toContain('inlineCategoryHidden');
      expect(homeSrc).toContain('onContentSizeChange={handleListContentSizeChange}');
      expect(homeSrc).not.toContain('·');
      expect(homeSrc).not.toContain('✦');
    });
  });
});
