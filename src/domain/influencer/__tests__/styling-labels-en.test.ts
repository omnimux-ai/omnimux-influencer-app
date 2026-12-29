import { describe, expect, it } from 'bun:test';
import { formatRemainingBindWindow } from '../app-referral';
import { FEMALE_BODY_PRESETS } from '../body-presets';
import { FEMALE_PROPS } from '../female-props';
import { FEMALE_HAIRSTYLES } from '../hairstyles';
import { FEMALE_MAKEUPS, MAKEUP_INTENSITY_OPTIONS } from '../makeups';
import { compileStylingRequestPayload, RETOUCH_PROMPT_SUGGESTIONS, STYLING_MENU_CATEGORIES, STYLING_OPTION_LABELS_ZH, STYLING_PRESETS, STYLING_PRESET_CATEGORIES } from '../styling';
import {
  DEFAULT_IMAGE_UPSCALE_OPTIONS,
  DEFAULT_VIDEO_UPSCALE_OPTIONS,
  IMAGE_UPSCALE_MODEL_LABELS_EN,
  VIDEO_UPSCALE_MODEL_LABELS_EN,
  compileImageUpscaleRequest,
  compileVideoUpscaleRequest,
  validateUpscaleImageCandidate,
  validateUpscaleVideoCandidate,
} from '../upscale';
import { classifyExtractUrl, validateExtractedVideoForRemake } from '../research-video';
import { formatWeeklyEquivalentCny, type AppBillingProduct } from '../app-billing';
import {
  getStyleDimLabel,
  localizeIdentityName,
  localizeTaskTitle,
  localizeTemplateTitle,
} from '../mock-catalog-en';
import {
  getBodyPresetLabelLocalized,
  getMakeupIntensityLabelLocalized,
  getMockRetouchAssetLabelLocalized,
  getMockStylePresetLabelLocalized,
  getRetouchSuggestionLabelLocalized,
  getStylingAspectRatioLabelLocalized,
  getStylingCategoryLabelLocalized,
  getStylingOptionLabelLocalized,
  getStylingPresetCategoryLabelLocalized,
  getStylingPresetLabelLocalized,
  STYLING_OPTION_LABELS_EN,
} from '../styling-labels-en';
import {
  CURATED_WOMEN_HOT_SEARCH_KEYWORDS,
  CURATED_WOMEN_HOT_SEARCH_KEYWORDS_EN,
  localizeHotSearchKeyword,
  resolveHotSearchDisplayList,
  searchTemplatesLocally,
} from '../template-search';
import { formatActiveTaskStatusLabel } from '../work-preview';

interface BunFileReader {
  file: (u: URL) => { text: () => Promise<string> };
}

const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

function assertCleanEnglishLabel(label: string, context: string): void {
  expect(label.trim().length, `${context} must be non-empty`).toBeGreaterThan(0);
  expect(label, `${context} must not contain CJK`).not.toMatch(CJK_RE);
  expect(label, `${context} must not contain middle dot`).not.toContain('·');
  expect(label, `${context} must not contain decorative star`).not.toContain('✦');
}

function readRepoText(relPath: string): Promise<string> {
  return (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();
}

describe('styling-labels-en display label coverage', () => {
  it('resolves every active styling category, preset, retouch suggestion, intensity, and body preset in English', () => {
    for (const cat of STYLING_MENU_CATEGORIES) {
      assertCleanEnglishLabel(
        getStylingCategoryLabelLocalized(cat.id, cat.label, 'en'),
        `category:${cat.id}`,
      );
      expect(getStylingCategoryLabelLocalized(cat.id, cat.label, 'zh-CN')).toBe(cat.label);
    }

    for (const presetCat of STYLING_PRESET_CATEGORIES) {
      assertCleanEnglishLabel(
        getStylingPresetCategoryLabelLocalized(presetCat.id, presetCat.label, 'en'),
        `presetCategory:${presetCat.id}`,
      );
    }

    for (const preset of STYLING_PRESETS) {
      const summarySnapshot = preset.summaryZh;
      const selectionSnapshot = JSON.stringify(preset.selection);
      const enLabel = getStylingPresetLabelLocalized(preset.id, preset.label, 'en');
      assertCleanEnglishLabel(enLabel, `preset:${preset.id}`);
      expect(preset.summaryZh).toBe(summarySnapshot);
      expect(JSON.stringify(preset.selection)).toBe(selectionSnapshot);
    }

    for (const suggestion of RETOUCH_PROMPT_SUGGESTIONS) {
      const promptSnapshot = suggestion.prompt;
      assertCleanEnglishLabel(
        getRetouchSuggestionLabelLocalized(suggestion.id, suggestion.label, 'en'),
        `retouchSuggestion:${suggestion.id}`,
      );
      expect(suggestion.prompt).toBe(promptSnapshot);
    }

    for (const intensity of MAKEUP_INTENSITY_OPTIONS) {
      assertCleanEnglishLabel(
        getMakeupIntensityLabelLocalized(intensity.id, intensity.labelZh, 'en'),
        `makeupIntensity:${intensity.id}`,
      );
    }

    for (const bodyPreset of FEMALE_BODY_PRESETS) {
      assertCleanEnglishLabel(
        getBodyPresetLabelLocalized(bodyPreset.id, bodyPreset.label, 'en'),
        `bodyPreset:${bodyPreset.id}`,
      );
    }
  });

  it('resolves every STYLING_OPTION_LABELS_ZH entry in English without CJK or middle dots', () => {
    const entries = Object.entries(STYLING_OPTION_LABELS_ZH);
    expect(entries.length).toBeGreaterThanOrEqual(190);
    for (const [optionId, zhLabel] of entries) {
      assertCleanEnglishLabel(
        getStylingOptionLabelLocalized(optionId, zhLabel, 'en'),
        `option:${optionId}`,
      );
      expect(getStylingOptionLabelLocalized(optionId, zhLabel, 'zh-CN')).toBe(zhLabel);
    }
  });

  it('resolves every STYLE_PRESETS and MOCK_RETOUCH_CLOUD_ASSETS item from starmiro-catalog.ts in English', async () => {
    const catalogSrc = await readRepoText('src/services/api/starmiro-catalog.ts');

    const styleStart = catalogSrc.indexOf('export const STYLE_PRESETS:');
    const styleEnd = catalogSrc.indexOf('export function ', styleStart);
    expect(styleStart).toBeGreaterThan(-1);
    expect(styleEnd).toBeGreaterThan(styleStart);
    const styleBlock = catalogSrc.slice(styleStart, styleEnd);
    const styleEntries = Array.from(
      styleBlock.matchAll(/id:\s*'([^']+)'[\s\S]{0,160}?name:\s*'([^']+)'/g),
      (m) => ({ id: m[1], name: m[2] }),
    );
    expect(styleEntries.length).toBeGreaterThanOrEqual(20);
    for (const item of styleEntries) {
      assertCleanEnglishLabel(
        getMockStylePresetLabelLocalized(item.id, item.name, 'en'),
        `stylePreset:${item.id}`,
      );
    }

    const retouchStart = catalogSrc.indexOf('export const MOCK_RETOUCH_CLOUD_ASSETS:');
    expect(retouchStart).toBeGreaterThan(-1);
    const retouchBlock = catalogSrc.slice(retouchStart);
    const retouchEntries = Array.from(
      retouchBlock.matchAll(/id:\s*'([^']+)'[\s\S]{0,200}?label:\s*'([^']+)'/g),
      (m) => ({ id: m[1], label: m[2] }),
    );
    expect(retouchEntries.length).toBeGreaterThanOrEqual(25);
    for (const item of retouchEntries) {
      assertCleanEnglishLabel(
        getMockRetouchAssetLabelLocalized(item.id, item.label, 'en'),
        `retouchAsset:${item.id}`,
      );
    }
  });

  it('localizes every Mock identity, task, and template from starmiro-catalog.ts in English', async () => {
    const catalogSrc = await readRepoText('src/services/api/starmiro-catalog.ts');

    const identities = Array.from(
      catalogSrc.matchAll(/id:\s*'(id_[^']+)'[\s\S]{0,120}?name:\s*'([^']+)'/g),
      (m) => ({ id: m[1], name: m[2] }),
    );
    expect(identities.length).toBeGreaterThanOrEqual(3);
    for (const identity of identities) {
      assertCleanEnglishLabel(
        localizeIdentityName(identity.id, identity.name, 'en'),
        `identity:${identity.id}`,
      );
    }

    const tasks = Array.from(
      catalogSrc.matchAll(/task_id:\s*'([^']+)'[\s\S]{0,200}?title:\s*'([^']+)'/g),
      (m) => ({ id: m[1], title: m[2] }),
    );
    expect(tasks.length).toBeGreaterThanOrEqual(5);
    for (const task of tasks) {
      assertCleanEnglishLabel(localizeTaskTitle(task.title, 'en'), `task:${task.id}`);
    }

    const templates = Array.from(
      catalogSrc.matchAll(/id:\s*'((?:vt|tpl)_[^']+)'[\s\S]{0,160}?title:\s*'([^']+)'/g),
      (m) => ({ id: m[1], title: m[2] }),
    );
    expect(templates.length).toBeGreaterThanOrEqual(10);
    for (const tpl of templates) {
      assertCleanEnglishLabel(
        localizeTemplateTitle(tpl.id, tpl.title, 'en'),
        `template:${tpl.id}`,
      );
    }
  });

  it('localizes hot searches, task status, invite countdown, and keeps compact 390pt English tabs', () => {
    const hotEn = resolveHotSearchDisplayList([], 8, 'en');
    expect(hotEn).toHaveLength(8);
    for (const item of hotEn) {
      assertCleanEnglishLabel(item.query, `hotSearch:${item.query}`);
    }

    for (let i = 0; i < CURATED_WOMEN_HOT_SEARCH_KEYWORDS.length; i += 1) {
      const zh = CURATED_WOMEN_HOT_SEARCH_KEYWORDS[i];
      const en = CURATED_WOMEN_HOT_SEARCH_KEYWORDS_EN[i];
      expect(localizeHotSearchKeyword(zh, 'en')).toBe(en);
      expect(localizeHotSearchKeyword(en, 'zh-CN')).toBe(zh);
    }

    const sampleCatalog = [
      { id: 'vt_1', title: '手势舞', category: 'dance', duration: 10, coverAsset: 0, tags: ['gesture_dance', 'pure_desire', 'knit'] },
      { id: 'vt_2', title: '国风', category: 'guofeng', duration: 10, coverAsset: 0, tags: ['cool_guofeng'] },
      { id: 'vt_3', title: '晚宴', category: 'gala', duration: 10, coverAsset: 0, tags: ['old_money_gala'] },
      { id: 'vt_4', title: '女团', category: 'dance', duration: 10, coverAsset: 0, tags: ['kpop_beat', 'kpop_idol'] },
      { id: 'vt_5', title: '海岛', category: 'travel', duration: 10, coverAsset: 0, tags: ['island_sunset'] },
      { id: 'vt_6', title: '街拍', category: 'ootd', duration: 10, coverAsset: 0, tags: ['street_walk'] },
      { id: 'vt_7', title: '变装', category: 'transform', duration: 10, coverAsset: 0, tags: ['outfit_transition'] },
    ];
    for (const enTerm of CURATED_WOMEN_HOT_SEARCH_KEYWORDS_EN) {
      expect(
        searchTemplatesLocally(sampleCatalog, enTerm).length,
        `English hot search "${enTerm}" must match templates locally`,
      ).toBeGreaterThan(0);
    }

    assertCleanEnglishLabel(
      formatActiveTaskStatusLabel({ status: 'running', progress: 45 }, { locale: 'en' }),
      'taskStatus:en',
    );
    const now = 1_700_000_000;
    const windowEn = formatRemainingBindWindow(now + 7200, now, 'en');
    expect(windowEn).not.toBeNull();
    assertCleanEnglishLabel(windowEn!, 'bindWindow:en');

    for (const dim of ['outfit', 'hair', 'accessory', 'scene'] as const) {
      const label = getStyleDimLabel(dim, 'en');
      assertCleanEnglishLabel(label, `styleDim:${dim}`);
      expect(label.length).toBeLessThanOrEqual(8);
    }

    for (const [id, label] of Object.entries(VIDEO_UPSCALE_MODEL_LABELS_EN)) {
      assertCleanEnglishLabel(label, `videoUpscaleModel:${id}`);
      expect(label.length).toBeLessThanOrEqual(10);
    }
    for (const [id, label] of Object.entries(IMAGE_UPSCALE_MODEL_LABELS_EN)) {
      assertCleanEnglishLabel(label, `imageUpscaleModel:${id}`);
      expect(label.length).toBeLessThanOrEqual(10);
    }
  });

  it('eliminates CJK leaks across domain validators, weekly pricing, aspect ratio, and Global addon naming', async () => {
    // 1. Single source of truth for all 122 makeup/hair/prop titleEn entries.
    for (const item of [...FEMALE_MAKEUPS, ...FEMALE_HAIRSTYLES, ...FEMALE_PROPS]) {
      expect(STYLING_OPTION_LABELS_EN[item.id]).toBe(item.titleEn);
      assertCleanEnglishLabel(item.titleEn, `titleEn:${item.id}`);
    }

    // 2. Aspect ratio auto label localized.
    expect(getStylingAspectRatioLabelLocalized('auto', '自动', 'en')).toBe('Auto');
    expect(getStylingAspectRatioLabelLocalized('auto', '自动', 'zh-CN')).toBe('自动');

    // 3. Global billing pack copy uses Gems consistently and weekly pricing localizes cleanly.
    const catalogSrc = await readRepoText('src/services/api/starmiro-catalog.ts');
    const globalAddonStart = catalogSrc.indexOf('export const GLOBAL_ADDON_PACK_PRODUCTS:');
    const globalAddonEnd = catalogSrc.indexOf('];', globalAddonStart);
    expect(globalAddonStart).toBeGreaterThan(-1);
    const globalAddonBlock = catalogSrc.slice(globalAddonStart, globalAddonEnd);
    const addonTitles = Array.from(globalAddonBlock.matchAll(/\btitle:\s*'([^']+)'/g), (m) => m[1]);
    expect(addonTitles.length).toBeGreaterThanOrEqual(3);
    for (const title of addonTitles) {
      expect(title).toContain('Gems');
      expect(title).not.toContain('Credits');
    }
    const sampleSub: AppBillingProduct = {
      id: 1,
      sku_code: 'sub_weekly_monthly',
      product_type: 'subscription',
      billing_period: 'monthly',
      title: 'Creator Monthly',
      subtitle: '300 Gems monthly',
      currency: 'USD',
      apple_product_id: 'com.starmiro.app.sub.weekly.monthly',
      price_cents: 1999,
      intro_price_cents: 0,
      intro_period: '',
      grant_quota: 15_000_000,
      grant_credits: 300,
      allowance_reset_interval: 'monthly',
      status: 'active',
      sort_order: 1,
      version: 1,
      benefits: {
        daily_free_styling_1k: 1,
        unlimited_image_upscale: true,
        image_upscale_daily_soft_cap: 50,
        max_identities: 10,
        quarterly_free_multiview: 1,
        priority_queue: false,
      },
    };
    assertCleanEnglishLabel(
      formatWeeklyEquivalentCny(sampleSub, null, 'en', 'USD'),
      'weeklyEquivalent:en',
    );
    expect(formatWeeklyEquivalentCny(sampleSub, null, 'zh-CN', 'CNY')).toContain('折合 ');

    // 4. Styling payload validation errors contain no CJK in en locale.
    const stylingErr = compileStylingRequestPayload({
      subjectImages: [],
      selection: {},
      aspectRatio: '3:4',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      locale: 'en',
    });
    expect(stylingErr.ok).toBe(false);
    if (!stylingErr.ok) {
      assertCleanEnglishLabel(stylingErr.reason, 'compileStylingRequestPayload:en');
    }

    // 5. Upscale validators and compilers contain no CJK in en locale.
    const videoModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[0];
    const imageModel = DEFAULT_IMAGE_UPSCALE_OPTIONS.models[0];
    const vErr = validateUpscaleVideoCandidate(
      { fileNameOrUri: 'clip.webm' },
      DEFAULT_VIDEO_UPSCALE_OPTIONS,
      videoModel,
      'en',
    );
    expect(vErr.ok).toBe(false);
    if (!vErr.ok) assertCleanEnglishLabel(vErr.reason, 'validateUpscaleVideoCandidate:en');

    const vDurErr = validateUpscaleVideoCandidate(
      { fileNameOrUri: 'clip.mp4', durationSec: 9999 },
      DEFAULT_VIDEO_UPSCALE_OPTIONS,
      videoModel,
      'en',
    );
    expect(vDurErr.ok).toBe(false);
    if (!vDurErr.ok) assertCleanEnglishLabel(vDurErr.reason, 'validateUpscaleVideoCandidate:dur:en');

    const iErr = validateUpscaleImageCandidate(
      { fileNameOrUri: 'photo.gif' },
      imageModel,
      'en',
    );
    expect(iErr.ok).toBe(false);
    if (!iErr.ok) assertCleanEnglishLabel(iErr.reason, 'validateUpscaleImageCandidate:en');

    const cvErr = compileVideoUpscaleRequest({
      model: videoModel,
      form: {
        modelId: videoModel.id,
        resolution: '',
        resolutionLimit: 'bad',
        fps: '999',
        bitrateLevel: '',
        bitrate: 'bad',
        scene: '',
        enhanceStyle: '',
      },
      locale: 'en',
    });
    expect(cvErr.ok).toBe(false);
    if (!cvErr.ok) assertCleanEnglishLabel(cvErr.message, 'compileVideoUpscaleRequest:en');

    const ciErr = compileImageUpscaleRequest({
      model: imageModel,
      form: { modelId: imageModel.id, resolution: '', outputFormat: '' },
      locale: 'en',
    });
    expect(ciErr.ok).toBe(false);
    if (!ciErr.ok) assertCleanEnglishLabel(ciErr.message, 'compileImageUpscaleRequest:en');

    // 6. Research video validators & CN platform classifyExtractUrl branches stay CJK-free in en locale.
    for (const url of [
      'https://www.douyin.com/not-a-video',
      'https://weixin.qq.com/invalid',
      'https://www.xiaohongshu.com/invalid',
      'https://www.kuaishou.com/invalid',
      'https://b23.tv/',
      'https://www.bilibili.com/video/BV1xx411c7mD?p=9999',
    ]) {
      const classified = classifyExtractUrl(url, { locale: 'en' });
      expect(classified.ok).toBe(false);
      if (!classified.ok) assertCleanEnglishLabel(classified.reason, `classifyExtractUrl:${url}`);
    }
    const rvErr = validateExtractedVideoForRemake(
      {
        id: 'rv_1',
        url: 'https://www.tiktok.com/@a/video/1',
        canonicalUrl: 'https://www.tiktok.com/@a/video/1',
        platformKey: 'tiktok',
        platform: 'TikTok',
        title: 't',
        codec: 'av1',
        durationSec: 2,
        coverAsset: 0,
        selectedQuality: 'hd',
        variants: [],
        warnings: [],
        savedToAlbum: false,
        isMock: false,
      },
      'live',
      Date.now(),
      'en',
    );
    expect(rvErr.ok).toBe(false);
    if (!rvErr.ok) assertCleanEnglishLabel(rvErr.reason, 'validateExtractedVideoForRemake:en');
  });
});
