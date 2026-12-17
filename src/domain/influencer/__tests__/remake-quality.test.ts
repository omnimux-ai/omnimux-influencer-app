import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_PRICING_CONFIG,
  extractGatewayVideoResolutionPrices,
  type GatewayCapabilities,
} from '../live-adapters';
import { mergeRefreshedLivePricing } from '../network-resilience';
import {
  DEFAULT_VIDEO_RESOLUTION_PRICES_USD,
  normalizeBillableVideoDurationSec,
  quoteRemakeVideoCredits,
} from '../pricing';
import {
  buildRemakeQualityOptions,
  isVideoResolutionAvailable,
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
      readRepoText('src/stores/workbench-store.ts'),
    ]);

    expect(remakeSrc).not.toContain('showCredits');
    expect(remakeSrc).not.toContain('onCreditsPress');
    expect(remakeSrc).toContain('rightAccessory=');
    expect(remakeSrc).toContain('>生成<');
    expect(remakeSrc).toContain('accessibilityLabel="生成视频"');
    expect(remakeSrc).not.toContain('styles.footer');
    expect(remakeSrc).toContain('paddingBottom: Math.max(insets.bottom');
    expect(remakeSrc).toContain('<RemakeGenerateSheet');
    expect(remakeSrc).toContain('resolution: effectiveResolution');

    expect(sheetSrc).toContain('presentation="overlay"');
    expect(sheetSrc).toContain('title="选择视频质量"');
    expect(sheetSrc).toContain('accessibilityRole="radio"');
    expect(sheetSrc).toContain('checked: selected');
    expect(sheetSrc).toContain('label="确认生成"');
    expect(sheetSrc).toContain("fontVariant: ['tabular-nums']");
    expect(sheetSrc).toContain('minHeight: 56');
    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');

    expect(storeSrc).toContain('videoResolutionPricesUsd');
    expect(storeSrc).toContain('resolution?: VideoGenerationResolution');
    expect(storeSrc).toContain('resolution: targetResolution');
  });
});
