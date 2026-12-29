import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  DEFAULT_PRICING_CONFIG,
  extractGatewayVideoQualityTierPrices,
  extractGatewayVideoResolutionPrices,
  parseGatewayCapabilities,
  type GatewayCapabilities,
} from '../live-adapters';
import { mergeRefreshedLivePricing } from '../network-resilience';
import {
  DEFAULT_VIDEO_QUALITY_TIER_PRICES_USD,
  DEFAULT_VIDEO_RESOLUTION_PRICES_USD,
  normalizeBillableVideoDurationSec,
  quoteRemakeVideoCredits,
  quoteRemakeVideoTierCredits,
} from '../pricing';
import {
  buildRemakeQualityOptions,
  buildRemakeQualityTierOptions,
  isVideoQualityTierAvailable,
  isVideoResolutionAvailable,
  resolveSelectedRemakeQualityTier,
  resolveSelectedRemakeResolution,
} from '../remake-quality';

interface BunRuntimeHelpers {
  file: (u: URL) => { text: () => Promise<string> };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntimeHelpers }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

describe('remake video quality pricing, availability, and UI contracts', () => {
  it('extracts per-resolution video quotes from options and /api/pricing without double-multiplying group ratio', () => {
    const pricingRows = [
      {
        model_name: 'seedance-2-5',
        billing_quote: {
          kind: 'linear',
          unit: 'second',
          base_usd: 0.8,
          groups: {
            'seedance-2-5-480p-eco': { ratio: 0.0625, unit_usd: 0.05 },
            'seedance-2-5-480p-plus': { ratio: 0.15625, unit_usd: 0.125 },
            'seedance-2-5-720p': { ratio: 0.193015, unit_usd: 0.154412 },
            'seedance-2-5-720p-plus': { ratio: 0.266544, unit_usd: 0.2132352 },
            'seedance-2-5-1080p-plus': { ratio: 0.376838, unit_usd: 0.3014704 },
          },
        },
      },
      {
        model_name: 'magi-2',
        billing_quote: {
          kind: 'linear',
          unit: 'second',
          base_usd: 0.11,
          groups: { default: { ratio: 1, unit_usd: 0.11 } },
        },
      },
    ];

    expect(extractGatewayVideoResolutionPrices(pricingRows, null, 1)).toEqual({
      '480p': 0.125,
      '720p': 0.2132352,
      '1080p': 0.3014704,
    });

    // When /api/pricing has a resolution-keyed linear model missing 1080p, do not copy another resolution's group or base_usd.
    const missing1080Rows = [
      {
        model_name: 'seedance-2-5',
        billing_quote: {
          kind: 'linear',
          unit: 'second',
          base_usd: 0.8,
          groups: {
            'seedance-2-5-480p-plus': { ratio: 0.15625, unit_usd: 0.125 },
            'seedance-2-5-720p-plus': { ratio: 0.266544, unit_usd: 0.2132352 },
          },
        },
      },
    ];
    expect(extractGatewayVideoResolutionPrices(missing1080Rows, null, 1)).toEqual({
      '480p': 0.125,
      '720p': 0.2132352,
    });

    // Tiered pricing (with_input preferred) and non-resolution linear models (magi-2).
    const tieredRows = [
      {
        model_name: 'seedance-2-0',
        billing_quote: {
          kind: 'tiered',
          unit: 'second',
          tiers: [
            { tier: '480p', when: { input_media: 'none', resolution: '480p' }, base_usd: 0.0971 },
            { tier: '480p_in', when: { input_media: 'with_input', resolution: '480p' }, base_usd: 0.058848 },
            { tier: '720p_in', when: { input_media: 'with_input', resolution: '720p' }, base_usd: 0.126289 },
          ],
        },
      },
    ];
    expect(extractGatewayVideoResolutionPrices(tieredRows, null, 1)).toEqual({
      '480p': 0.058848,
      '720p': 0.126289,
    });

    expect(
      extractGatewayVideoResolutionPrices(
        [
          {
            model_name: 'magi-2',
            billing_quote: {
              kind: 'linear',
              unit: 'second',
              base_usd: 0.11,
              groups: { default: { ratio: 1, unit_usd: 0.11 } },
            },
          },
        ],
        null,
        1,
      ),
    ).toEqual({
      '480p': 0.11,
      '720p': 0.11,
      '1080p': 0.11,
    });

    // Authoritative options.video.resolutions[res].billing_quote overrides /api/pricing without double-multiplying,
    // while fallbackGroupRatio scales /api/pricing rows not covered by options quotes.
    const optionsPayload = {
      defaults: { resolution: '720p' },
      video: {
        resolutions: {
          '720p': {
            available: true,
            billing_quote: {
              kind: 'linear',
              unit: 'second',
              base_usd: 0.8,
              groups: { default: { ratio: 0.25, unit_usd: 0.2 } },
            },
          },
          '1080p': {
            available: true,
            billing_quote: {
              kind: 'tiered',
              unit: 'second',
              tiers: [
                { tier: '1080p_in', when: { input_media: 'with_input', resolution: '1080p' }, base_usd: 0.32 },
              ],
            },
          },
        },
      },
    };
    const merged = mergeRefreshedLivePricing(
      {
        pricingConfig: DEFAULT_PRICING_CONFIG,
        imageModelPricesUsd: {},
        imageModelVersionPricesUsd: {},
        videoResolutionPricesUsd: {},
        gatewayCapabilities: {
          creationEnabled: null,
          video1080pAvailable: null,
          characterAvailable: null,
          referenceImageAvailable: null,
          multiviewAvailable: null,
        },
      },
      {
        pricingData: pricingRows,
        groupsData: { default: { ratio: 0.5 } },
        optionsData: optionsPayload,
        hasToken: true,
      },
    );
    expect(merged.pricingConfig.groupRatio).toBe(1);
    expect(merged.videoResolutionPricesUsd['480p']).toBeCloseTo(0.0625, 6);
    expect(merged.videoResolutionPricesUsd['720p']).toBeCloseTo(0.2, 6);
    expect(merged.videoResolutionPricesUsd['1080p']).toBeCloseTo(0.16, 6);

    // Transient image-only options refresh preserves cached videoResolutionPricesUsd when /api/pricing is null.
    const imageOnlyRefresh = mergeRefreshedLivePricing(merged, {
      pricingData: null,
      groupsData: null,
      optionsData: {
        creation_enabled: true,
        character: {
          models: [
            {
              id: 'gpt-image-2.6',
              available: true,
              billing_quote: {
                kind: 'linear',
                unit: 'image',
                groups: { default: { ratio: 1, unit_usd: 0.04 } },
              },
            },
          ],
        },
      },
      hasToken: true,
    });
    expect(imageOnlyRefresh.videoResolutionPricesUsd).toEqual(merged.videoResolutionPricesUsd);
  });

  it('calculates distinct mock credits across durations and resolutions', () => {
    expect(normalizeBillableVideoDurationSec(2)).toBe(4);
    expect(normalizeBillableVideoDurationSec(12.4)).toBe(12);
    expect(normalizeBillableVideoDurationSec(45)).toBe(30);
    expect(normalizeBillableVideoDurationSec(undefined)).toBe(10);

    for (const durationSec of [4, 10, 12.4, 15]) {
      const options = buildRemakeQualityOptions({
        durationSec,
        dataMode: 'mock',
        pricingConfig: { ...DEFAULT_PRICING_CONFIG, groupRatio: 0.5 },
        capabilities: { videoResolutions: { '480p': false, '720p': true, '1080p': false } },
      });
      expect(options.map((o) => o.resolution)).toEqual(['480p', '720p', '1080p']);
      expect(options.every((o) => o.available)).toBe(true);
      const [q480, q720, q1080] = options;
      expect(q480.credits).not.toBeNull();
      expect(q720.credits).not.toBeNull();
      expect(q1080.credits).not.toBeNull();
      expect(q480.credits!).toBeLessThan(q720.credits!);
      expect(q720.credits!).toBeLessThan(q1080.credits!);
    }

    const q10 = quoteRemakeVideoCredits({
      durationSec: 10,
      resolution: '720p',
      dataMode: 'mock',
      pricingConfig: DEFAULT_PRICING_CONFIG,
    });
    expect(q10?.pricePerSecondUsd).toBe(DEFAULT_VIDEO_RESOLUTION_PRICES_USD['720p']);
    expect(q10?.displayCredits).toBe(21);
  });

  it('respects live availability and avoids fabricating prices for omitted resolutions', () => {
    const capsPartial: GatewayCapabilities = {
      creationEnabled: true,
      video1080pAvailable: false,
      videoDefaultResolution: '720p',
      videoResolutions: { '480p': true, '720p': true, '1080p': false },
      characterAvailable: true,
      referenceImageAvailable: true,
      multiviewAvailable: true,
    };

    expect(isVideoResolutionAvailable('480p', 'live', capsPartial)).toBe(true);
    expect(isVideoResolutionAvailable('1080p', 'live', capsPartial)).toBe(false);
    expect(resolveSelectedRemakeResolution('1080p', 'live', capsPartial)).toBe('720p');
    expect(resolveSelectedRemakeResolution('480p', 'live', capsPartial)).toBe('480p');

    const capsAllOff: GatewayCapabilities = {
      ...capsPartial,
      videoResolutions: { '480p': false, '720p': false, '1080p': false },
    };
    expect(resolveSelectedRemakeResolution('720p', 'live', capsAllOff)).toBeNull();

    const options = buildRemakeQualityOptions({
      durationSec: 12,
      dataMode: 'live',
      pricingConfig: {
        videoPricePerSecUsd: 0.2,
        groupRatio: 1,
        isLiveSynced: true,
      },
      videoResolutionPricesUsd: {
        '480p': 0.1,
        '720p': 0.2,
      },
      capabilities: capsPartial,
    });

    expect(options[0]).toMatchObject({ resolution: '480p', available: true, credits: 12 });
    expect(options[1]).toMatchObject({ resolution: '720p', available: true, credits: 24 });
    expect(options[2]).toMatchObject({ resolution: '1080p', available: false, credits: null });
  });

  it('enforces header CTA, bottom space reclamation, and quality sheet accessibility contracts', async () => {
    const [remakeSrc, sheetSrc, storeSrc] = await Promise.all([
      readRepoText('app/remake.tsx'),
      readRepoText('src/components/remake/RemakeGenerateSheet.tsx'),
      readModuleOrSplitSource('src/stores/workbench-store.ts'),
    ]);

    expect(remakeSrc).not.toContain('showCredits');
    expect(remakeSrc).not.toContain('onCreditsPress');
    expect(remakeSrc).toContain('rightAccessory=');
    expect(remakeSrc).toContain("{t('common.generate')}");
    expect(ZH_CN_MESSAGES['common.generate']).toBe('生成');
    expect(EN_MESSAGES['common.generate']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(remakeSrc).toContain("accessibilityLabel={t('remake.generateVideoA11y')}");
    expect(ZH_CN_MESSAGES['remake.generateVideoA11y']).toBe('生成视频');
    expect(EN_MESSAGES['remake.generateVideoA11y']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(remakeSrc).not.toContain('styles.footer');
    expect(remakeSrc).toContain('paddingBottom: Math.max(insets.bottom');
    expect(remakeSrc).toContain('<RemakeGenerateSheet');
    expect(remakeSrc).toContain("resolution: '720p'");
    expect(remakeSrc).toContain('qualityTier: effectiveQualityTier');

    expect(sheetSrc).toContain('presentation="overlay"');
    expect(sheetSrc).toContain("title={t('remakeSheet.chooseQuality')}");
    expect(ZH_CN_MESSAGES['remakeSheet.chooseQuality']).toBe('选择视频质量');
    expect(EN_MESSAGES['remakeSheet.chooseQuality']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain('accessibilityRole="radio"');
    expect(sheetSrc).toContain('checked: selected');
    expect(sheetSrc).toContain("t('remakeSheet.confirmGenerate')");
    expect(ZH_CN_MESSAGES['remakeSheet.confirmGenerate']).toBe('确认生成');
    expect(EN_MESSAGES['remakeSheet.confirmGenerate']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain("fontVariant: ['tabular-nums']");
    expect(sheetSrc).toContain('minHeight: 56');
    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');

    expect(storeSrc).toContain('videoResolutionPricesUsd');
    expect(storeSrc).toContain('videoQualityTierPricesUsd');
    expect(storeSrc).toContain('qualityTier?: VideoQualityTier');
    expect(storeSrc).toContain('resolution: targetResolution');
    expect(storeSrc).toContain('quality_tier: targetQualityTier');
  });

  it('supports two-tier 720P fast/pro pricing, availability, and legacy gateway fallback without fabricating fast', () => {
    const mockTiers = buildRemakeQualityTierOptions({
      durationSec: 10,
      dataMode: 'mock',
      pricingConfig: DEFAULT_PRICING_CONFIG,
      capabilities: {},
    });
    expect(mockTiers.map((t) => [t.tier, t.label, t.resolutionLabel, t.available])).toEqual([
      ['fast', '快速', '720P', true],
      ['pro', '精修', '720P', true],
    ]);
    expect(mockTiers[0].credits).toBe(13);
    expect(mockTiers[1].credits).toBe(21);
    expect(resolveSelectedRemakeQualityTier(null, 'mock', {})).toBe('fast');
    expect(
      quoteRemakeVideoTierCredits({
        durationSec: 10,
        tier: 'fast',
        dataMode: 'mock',
        pricingConfig: DEFAULT_PRICING_CONFIG,
      })?.pricePerSecondUsd,
    ).toBe(DEFAULT_VIDEO_QUALITY_TIER_PRICES_USD.fast);

    const optionsWithTiers = {
      defaults: { resolution: '720p', quality_tier: 'fast' },
      video: {
        default_quality_tier: 'fast',
        resolutions: { '720p': { available: true } },
        quality_tiers: {
          fast: {
            resolution: '720p',
            available: true,
            billing_quote: {
              kind: 'linear',
              unit: 'second',
              groups: { default: { ratio: 0.625, unit_usd: 0.125 } },
            },
          },
          pro: {
            resolution: '720p',
            available: true,
            billing_quote: {
              kind: 'linear',
              unit: 'second',
              groups: { default: { ratio: 0.682673, unit_usd: 0.2132352 } },
            },
          },
        },
      },
    };
    const parsedCaps = parseGatewayCapabilities(optionsWithTiers);
    expect(parsedCaps.videoDefaultQualityTier).toBe('fast');
    expect(parsedCaps.videoQualityTiers).toEqual({ fast: true, pro: true });
    expect(extractGatewayVideoQualityTierPrices(optionsWithTiers, {}, 1)).toEqual({
      fast: 0.125,
      pro: 0.2132352,
    });

    const liveMerged = mergeRefreshedLivePricing(
      {
        pricingConfig: DEFAULT_PRICING_CONFIG,
        imageModelPricesUsd: {},
        imageModelVersionPricesUsd: {},
        videoResolutionPricesUsd: {},
        videoQualityTierPricesUsd: {},
        gatewayCapabilities: parsedCaps,
      },
      {
        pricingData: null,
        groupsData: { default: { ratio: 1 } },
        optionsData: optionsWithTiers,
        hasToken: true,
      },
    );
    expect(liveMerged.videoQualityTierPricesUsd).toEqual({
      fast: 0.125,
      pro: 0.2132352,
    });
    const liveTiers = buildRemakeQualityTierOptions({
      durationSec: 10,
      dataMode: 'live',
      pricingConfig: liveMerged.pricingConfig,
      videoQualityTierPricesUsd: liveMerged.videoQualityTierPricesUsd,
      videoResolutionPricesUsd: liveMerged.videoResolutionPricesUsd,
      capabilities: liveMerged.gatewayCapabilities,
    });
    expect(liveTiers[0]).toMatchObject({ tier: 'fast', available: true, credits: 13 });
    expect(liveTiers[1]).toMatchObject({ tier: 'pro', available: true, credits: 21 });

    // Legacy live Gateway without quality_tiers: fast stays unavailable (not fabricated), pro maps from 720p.
    const legacyCaps: GatewayCapabilities = {
      creationEnabled: true,
      video1080pAvailable: false,
      videoDefaultResolution: '720p',
      videoResolutions: { '720p': true },
      characterAvailable: true,
      referenceImageAvailable: true,
      multiviewAvailable: true,
    };
    expect(isVideoQualityTierAvailable('fast', 'live', legacyCaps)).toBe(false);
    expect(isVideoQualityTierAvailable('pro', 'live', legacyCaps)).toBe(true);
    expect(resolveSelectedRemakeQualityTier('fast', 'live', legacyCaps)).toBe('pro');
    expect(extractGatewayVideoQualityTierPrices({ video: { resolutions: { '720p': { available: true } } } }, { '720p': 0.2132352 }, 1)).toEqual({
      pro: 0.2132352,
    });
  });

  it('preserves cached quality tier prices on partial options refreshes and empty quality_tiers', () => {
    const cachedCaps = parseGatewayCapabilities({
      defaults: { resolution: '720p', quality_tier: 'fast' },
      video: {
        default_quality_tier: 'fast',
        resolutions: { '720p': { available: true } },
        quality_tiers: {
          fast: { resolution: '720p', available: true },
          pro: { resolution: '720p', available: true },
        },
      },
    });
    const baseline = {
      pricingConfig: DEFAULT_PRICING_CONFIG,
      imageModelPricesUsd: {},
      imageModelVersionPricesUsd: {},
      videoResolutionPricesUsd: { '720p': 0.2132352 },
      videoQualityTierPricesUsd: { fast: 0.125, pro: 0.2132352 },
      gatewayCapabilities: cachedCaps,
    };

    const imageOnlyRefresh = mergeRefreshedLivePricing(baseline, {
      pricingData: null,
      groupsData: null,
      optionsData: {
        creation_enabled: true,
        character: {
          models: [
            {
              id: 'gpt-image-2.6',
              available: true,
              billing_quote: {
                kind: 'linear',
                unit: 'image',
                groups: { default: { ratio: 1, unit_usd: 0.04 } },
              },
            },
          ],
        },
      },
      hasToken: true,
    });
    expect(imageOnlyRefresh.videoQualityTierPricesUsd).toEqual({
      fast: 0.125,
      pro: 0.2132352,
    });

    const quotelessTiersOptions = {
      defaults: { resolution: '720p', quality_tier: 'fast' },
      video: {
        default_quality_tier: 'fast',
        resolutions: { '720p': { available: true } },
        quality_tiers: {
          fast: { resolution: '720p', available: true },
          pro: { resolution: '720p', available: true },
        },
      },
    };
    const quotelessNullPricing = mergeRefreshedLivePricing(baseline, {
      pricingData: null,
      groupsData: null,
      optionsData: quotelessTiersOptions,
      hasToken: true,
    });
    expect(quotelessNullPricing.videoQualityTierPricesUsd).toEqual({
      fast: 0.125,
      pro: 0.2132352,
    });

    const quotelessWithPricing = mergeRefreshedLivePricing(baseline, {
      pricingData: [
        {
          model_name: 'seedance-2-5',
          billing_quote: {
            kind: 'linear',
            unit: 'second',
            base_usd: 0.8,
            groups: { 'seedance-2-5-720p-plus': { ratio: 0.266544, unit_usd: 0.2132352 } },
          },
        },
      ],
      groupsData: { default: { ratio: 1 } },
      optionsData: quotelessTiersOptions,
      hasToken: true,
    });
    expect(quotelessWithPricing.videoQualityTierPricesUsd).toEqual({
      fast: 0.125,
      pro: 0.2132352,
    });

    expect(
      extractGatewayVideoQualityTierPrices(
        { video: { quality_tiers: {} } },
        { '720p': 0.2132352 },
        1,
      ),
    ).toEqual({ pro: 0.2132352 });
  });
});
