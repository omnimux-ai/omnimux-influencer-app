import { describe, expect, it } from 'bun:test';
import {
  EN_MESSAGES,
  ZH_MESSAGES,
  formatAcceptLanguageHeader,
  formatGemsCount,
  formatHtmlLang,
  normalizeSystemLocale,
  parseStoredLocalePreference,
  resolveEffectiveLocale,
  translate,
} from '@/domain/i18n';
import {
  formatPlanCardTitle,
  formatShortResetDate,
} from '@/domain/influencer/app-billing';
import {
  getAppAboutCopy,
} from '@/domain/influencer/app-update';
import {
  formatNativeAuthErrorMessage,
  resolveLoginGateCopy,
} from '@/domain/influencer/auth-gate';
import {
  getExploreCategoryLabel,
  getExploreTemplateTitle,
} from '@/domain/influencer/explore-adapter';
import { getPublicStyleAssetTitle } from '@/domain/influencer/public-style-assets';
import { getRemakeQualityTierLabel } from '@/domain/influencer/remake-quality';
import { resolveStyleTemplateFooterSummary } from '@/domain/influencer/style-extract';
import {
  formatStylingAspectRatioLabel,
  getRetouchCloudPickCategories,
  getStylingMenuCategories,
  getStylingPresetCategoryLabel,
} from '@/domain/influencer/styling';
import { getRunningTaskStageIndex } from '@/domain/influencer/task-lifecycle';
import { formatShareAppUnavailableMessage } from '@/domain/influencer/template-share';
import { getThemeAccentLabel } from '@/domain/influencer/theme-accent';
import {
  getImageUpscaleModelLabel,
  getVideoUpscaleBitrateLabel,
  getVideoUpscaleModelLabel,
  getVideoUpscaleSceneLabel,
  getVideoUpscaleStyleLabel,
} from '@/domain/influencer/upscale';
import { resolveWorksFilterOptionLabel } from '@/domain/influencer/works-filter';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

function extractPlaceholders(template: string): string[] {
  return Array.from(template.matchAll(/\{([A-Za-z0-9_]+)\}/g), (m) => m[1]!).sort();
}

describe('i18n message catalogs and native locales', () => {
  it('maintains 1:1 key parity, non-empty text, and matching placeholders between ZH and EN', () => {
    const zhKeys = Object.keys(ZH_MESSAGES).sort();
    const enKeys = Object.keys(EN_MESSAGES).sort();
    expect(enKeys).toEqual(zhKeys);

    for (const key of zhKeys as (keyof typeof ZH_MESSAGES)[]) {
      const zh = ZH_MESSAGES[key];
      const en = EN_MESSAGES[key];
      expect(zh.trim().length).toBeGreaterThan(0);
      expect(en.trim().length).toBeGreaterThan(0);
      expect(extractPlaceholders(en)).toEqual(extractPlaceholders(zh));
    }
  });

  it('contains zero middle dots or decorative stars in either locale catalog', () => {
    for (const [key, value] of Object.entries(ZH_MESSAGES)) {
      expect(value, `ZH ${key}`).not.toContain('·');
      expect(value, `ZH ${key}`).not.toContain('✦');
    }
    for (const [key, value] of Object.entries(EN_MESSAGES)) {
      expect(value, `EN ${key}`).not.toContain('·');
      expect(value, `EN ${key}`).not.toContain('✦');
    }
  });

  it('contains no unintended CJK, credit jargon, or non-women-only terms in EN messages', () => {
    const cjkAllowlist = new Set(['common.languageZh']);
    const cjkRegex = /[\u4e00-\u9fff]/;
    const forbiddenEnTerms = [
      /\bcredits?\b/i,
      /\bmenswear\b/i,
      /\bman\b/i,
      /\bmen\b/i,
      /\bunisex\b/i,
      /\ball genders\b/i,
    ];

    for (const [key, value] of Object.entries(EN_MESSAGES)) {
      if (cjkAllowlist.has(key)) {
        expect(value).toBe('简体中文');
        continue;
      }
      expect(cjkRegex.test(value), `Unexpected CJK in EN ${key}: ${value}`).toBe(false);
      const literalText = value.replace(/\{[A-Za-z0-9_]+\}/g, ' ');
      for (const regex of forbiddenEnTerms) {
        expect(regex.test(literalText), `Forbidden term ${regex} in EN ${key}: ${value}`).toBe(
          false,
        );
      }
    }
  });

  it('keeps native locale JSON files valid with matching keys and required iOS strings', async () => {
    const [enRaw, zhRaw] = await Promise.all([
      bunRuntime.file(new URL('locales/en.json', REPO_ROOT_URL)).text(),
      bunRuntime.file(new URL('locales/zh-Hans.json', REPO_ROOT_URL)).text(),
    ]);
    const enJson = JSON.parse(enRaw) as {
      ios: Record<string, string>;
      android: Record<string, string>;
    };
    const zhJson = JSON.parse(zhRaw) as {
      ios: Record<string, string>;
      android: Record<string, string>;
    };

    expect(Object.keys(enJson.ios).sort()).toEqual(Object.keys(zhJson.ios).sort());
    expect(Object.keys(enJson.android).sort()).toEqual(Object.keys(zhJson.android).sort());
    expect(enJson.ios.CFBundleDisplayName).toBe('Starmiro');
    expect(zhJson.ios.CFBundleDisplayName).toBe('星镜拍');
    expect(enJson.android.app_name).toBe('Starmiro');
    expect(zhJson.android.app_name).toBe('星镜拍');

    for (const key of [
      'NSPhotoLibraryUsageDescription',
      'NSCameraUsageDescription',
      'NSPhotoLibraryAddUsageDescription',
    ]) {
      expect((enJson.ios[key] ?? '').trim().length).toBeGreaterThan(0);
      expect((zhJson.ios[key] ?? '').trim().length).toBeGreaterThan(0);
    }
  });
});

describe('i18n core locale helpers', () => {
  it('normalizes system locales and resolves effective preference', () => {
    expect(normalizeSystemLocale('zh-Hans-CN')).toBe('zh-CN');
    expect(normalizeSystemLocale('zh_TW')).toBe('zh-CN');
    expect(normalizeSystemLocale('zh')).toBe('zh-CN');
    expect(normalizeSystemLocale('en-US')).toBe('en');
    expect(normalizeSystemLocale('ja-JP')).toBe('en');
    expect(normalizeSystemLocale('fr-FR')).toBe('en');
    expect(normalizeSystemLocale('')).toBe('zh-CN');
    expect(normalizeSystemLocale(null)).toBe('zh-CN');

    expect(resolveEffectiveLocale('system', 'en')).toBe('en');
    expect(resolveEffectiveLocale('system', 'zh-CN')).toBe('zh-CN');
    expect(resolveEffectiveLocale('zh-CN', 'en')).toBe('zh-CN');
    expect(resolveEffectiveLocale('en', 'zh-CN')).toBe('en');
  });

  it('parses stored preference strings safely and formats headers/gems', () => {
    expect(parseStoredLocalePreference(null)).toBe('system');
    expect(parseStoredLocalePreference('en')).toBe('en');
    expect(parseStoredLocalePreference('{"preference":"zh-CN"}')).toBe('zh-CN');
    expect(parseStoredLocalePreference('{"preference":"invalid"}')).toBe('system');
    expect(parseStoredLocalePreference('not-json')).toBe('system');

    expect(formatAcceptLanguageHeader('en')).toBe('en-US,en;q=0.9');
    expect(formatAcceptLanguageHeader('zh-CN')).toBe('zh-CN,zh;q=0.9');
    expect(formatHtmlLang('en')).toBe('en');
    expect(formatHtmlLang('zh-CN')).toBe('zh-CN');

    expect(formatGemsCount(1, 'en')).toBe('1 Gem');
    expect(formatGemsCount(35, 'en')).toBe('35 Gems');
    expect(formatGemsCount(35, 'zh-CN')).toBe('35 星钻');
    expect(translate('common.processingCount', { count: 2 }, 'en')).toBe('2 running');
    expect(translate('common.processingCount', { count: 2 }, 'zh-CN')).toBe('处理中 2');
  });
});

describe('localized domain helpers in English', () => {
  const cjkRegex = /[\u4e00-\u9fff]/;

  it('returns English labels across billing, auth, explore, styling, upscale, and works helpers', () => {
    expect(formatShortResetDate(1798675200, false, 'en')).not.toMatch(cjkRegex);
    expect(
      formatPlanCardTitle(
        {
          sku: 'addon_100',
          title: '100 星钻',
          product_type: 'addon_pack',
          grant_credits: 100,
          price_cny_cents: 1200,
          billing_period: 'one_time',
          benefits: {
            tier_code: 'addon',
          },
        } as unknown as Parameters<typeof formatPlanCardTitle>[0],
        'en',
      ),
    ).toBe('100 Gems');
    expect(
      formatPlanCardTitle(
        {
          sku: 'weekly_monthly',
          title: '周更包月',
          product_type: 'subscription',
          grant_credits: 1000,
          price_cny_cents: 9900,
          billing_period: 'monthly',
          benefits: {
            tier_code: 'weekly',
          },
        } as unknown as Parameters<typeof formatPlanCardTitle>[0],
        'en',
      ),
    ).toBe('Weekly Mo');

    expect(formatNativeAuthErrorMessage(new Error('network timeout'), 'en')).not.toMatch(cjkRegex);
    expect(resolveLoginGateCopy('session_expired', 'en').title).not.toMatch(cjkRegex);

    expect(getExploreCategoryLabel('recommended', 'en')).not.toMatch(cjkRegex);
    expect(
      getExploreTemplateTitle({ title: '温柔针织', titleEn: 'Soft Knit' }, 'en'),
    ).toBe('Soft Knit');
    expect(
      getPublicStyleAssetTitle(
        { title: '法式茶歇裙', titleEn: 'French Tea Dress' },
        'en',
      ),
    ).toBe('French Tea Dress');

    expect(formatStylingAspectRatioLabel('auto', 'en')).toBe('Auto');
    expect(formatStylingAspectRatioLabel('auto', 'zh-CN')).toBe('自动');
    expect(getStylingPresetCategoryLabel('all', 'en')).toBe('All');
    for (const cat of getStylingMenuCategories('en')) {
      expect(cat.label).not.toMatch(cjkRegex);
    }
    for (const cat of getRetouchCloudPickCategories('mock', undefined, 'en')) {
      expect(cat.label).not.toMatch(cjkRegex);
    }

    expect(getVideoUpscaleModelLabel('topaz', 'en')).not.toMatch(cjkRegex);
    expect(getImageUpscaleModelLabel('magnific', 'en')).not.toMatch(cjkRegex);
    expect(getVideoUpscaleSceneLabel('ugc', 'en')).not.toMatch(cjkRegex);
    expect(getVideoUpscaleStyleLabel('natural', 'en')).not.toMatch(cjkRegex);
    expect(getVideoUpscaleBitrateLabel('high', 'en')).not.toMatch(cjkRegex);

    expect(resolveWorksFilterOptionLabel('all', 'en')).not.toMatch(cjkRegex);
    expect(getAppAboutCopy('en').description).not.toMatch(cjkRegex);
    expect(getThemeAccentLabel('studio-rose', 'en')).toBe('Studio Rose');
    expect(formatShareAppUnavailableMessage('WeChat', 'en')).not.toMatch(cjkRegex);
    expect(getRemakeQualityTierLabel('fast', 'en')).not.toMatch(cjkRegex);
    expect(
      resolveStyleTemplateFooterSummary(
        { title: '复古胶片', titleEn: 'Retro Film', duration: 8 },
        'en',
      ),
    ).not.toMatch(cjkRegex);
    const runningMeta = getRunningTaskStageIndex({ status: 'running' }, 'en');
    expect(runningMeta.hint).not.toMatch(cjkRegex);
    expect(runningMeta.steps.every((s) => !cjkRegex.test(s))).toBe(true);
  });

  it('uses localized display-title helpers across works cards, upscale pickers, and template picker grids', async () => {
    const [worksSrc, upscaleVideoSrc, upscaleImageSrc, pickerGridSrc] = await Promise.all([
      bunRuntime.file(new URL('app/works.tsx', REPO_ROOT_URL)).text(),
      bunRuntime.file(new URL('app/upscale-video.tsx', REPO_ROOT_URL)).text(),
      bunRuntime.file(new URL('app/upscale-image.tsx', REPO_ROOT_URL)).text(),
      bunRuntime
        .file(new URL('src/components/ui/ExploreTemplatePickerGrid.tsx', REPO_ROOT_URL))
        .text(),
    ]);

    expect(worksSrc).not.toMatch(/\{item\.title\}/);
    expect(worksSrc).toContain('getLocalizedDemoWorkTitle(item, locale)');
    expect(upscaleVideoSrc).not.toMatch(/\{item\.title\}/);
    expect(upscaleVideoSrc).toContain('getLocalizedDemoWorkTitle(item, locale)');
    expect(upscaleImageSrc).not.toMatch(/\{item\.title\}/);
    expect(upscaleImageSrc).toContain('getLocalizedDemoWorkTitle(item, locale)');
    expect(pickerGridSrc).not.toMatch(/\{item\.title\}/);
    expect(pickerGridSrc).toContain('getExploreTemplateTitle(item, locale)');
  });
});
