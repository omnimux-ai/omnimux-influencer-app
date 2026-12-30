import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  DEFAULT_PRICING_CONFIG,
  type GatewayCapabilities,
  type LivePricingConfig,
} from '../live-adapters';
import { mergeRefreshedLivePricing } from '../network-resilience';

interface BunRuntimeHelpers {
  file: (u: URL) => {
    text: () => Promise<string>;
    exists: () => Promise<boolean>;
  };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntimeHelpers }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

const readRepoFile = (relPath: string) =>
  bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();

const repoFileExists = (relPath: string) =>
  bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).exists();

describe('Batch 4 bundle trim, pricing preservation, and polish contracts', () => {
  it('preserves previously loaded capabilities and pricing across transient/partial refresh failures', () => {
    const initialCaps: GatewayCapabilities = {
      creationEnabled: true,
      video1080pAvailable: true,
      characterAvailable: true,
      referenceImageAvailable: true,
      multiviewAvailable: true,
      videoUpscaleAvailable: true,
      imageUpscaleAvailable: true,
    };
    const initialPricing: LivePricingConfig = {
      videoPricePerSecUsd: 0.14,
      characterUnitPriceUsd: 0.55,
      groupRatio: 0.85,
      isLiveSynced: true,
    };
    const initialImagePrices = {
      'gpt-image-2.6': { defaultUsd: 0.08, byResolution: { '1K': 0.08, '2K': 0.12 } },
    };
    const initialVersionPrices = {
      'gpt-image-2.6': {
        flare: { '1K': 0.08 },
      },
    };
    const current = {
      pricingConfig: initialPricing,
      imageModelPricesUsd: initialImagePrices,
      imageModelVersionPricesUsd: initialVersionPrices,
      gatewayCapabilities: initialCaps,
    };

    const totalFailure = mergeRefreshedLivePricing(current, {
      pricingData: null,
      groupsData: null,
      optionsData: null,
      hasToken: true,
    });
    expect(totalFailure.ok).toBe(false);
    expect(totalFailure.gatewayCapabilities).toBe(initialCaps);
    expect(totalFailure.pricingConfig).toBe(initialPricing);
    expect(totalFailure.imageModelPricesUsd).toBe(initialImagePrices);
    expect(totalFailure.imageModelVersionPricesUsd).toBe(initialVersionPrices);

    const partialFailure = mergeRefreshedLivePricing(current, {
      pricingData: { video_per_second_usd: 0.16, character_usd: 0.6 },
      groupsData: { default: { ratio: 0.9 } },
      optionsData: null,
      hasToken: true,
    });
    expect(partialFailure.ok).toBe(false);
    expect(partialFailure.gatewayCapabilities).toBe(initialCaps);
    expect(partialFailure.pricingConfig.videoPricePerSecUsd).toBe(0.16);
    expect(partialFailure.pricingConfig.characterUnitPriceUsd).toBe(0.6);
    expect(partialFailure.pricingConfig.groupRatio).toBe(0.9);
    expect(partialFailure.pricingConfig.isLiveSynced).toBe(true);

    const guestPricingSuccess = mergeRefreshedLivePricing(current, {
      pricingData: { video_per_second_usd: 0.12 },
      groupsData: null,
      optionsData: null,
      hasToken: false,
    });
    expect(guestPricingSuccess.ok).toBe(true);
    expect(guestPricingSuccess.gatewayCapabilities).toBe(initialCaps);
    expect(guestPricingSuccess.pricingConfig.videoPricePerSecUsd).toBe(0.12);

    const fullSuccess = mergeRefreshedLivePricing(
      {
        pricingConfig: DEFAULT_PRICING_CONFIG,
        imageModelPricesUsd: {},
        imageModelVersionPricesUsd: {},
        gatewayCapabilities: {
          creationEnabled: null,
          video1080pAvailable: null,
          characterAvailable: null,
          referenceImageAvailable: null,
          multiviewAvailable: null,
        },
      },
      {
        pricingData: { video_per_second_usd: 0.13 },
        groupsData: { default: { ratio: 1 } },
        optionsData: {
          creation_enabled: true,
          availability: {
            video_upscale: true,
            image_upscale: false,
          },
        },
        hasToken: true,
      },
    );
    expect(fullSuccess.ok).toBe(true);
    expect(fullSuccess.gatewayCapabilities.creationEnabled).toBe(true);
    expect(fullSuccess.gatewayCapabilities.videoUpscaleAvailable).toBe(true);
    expect(fullSuccess.gatewayCapabilities.imageUpscaleAvailable).toBe(false);
    expect(fullSuccess.pricingConfig.videoPricePerSecUsd).toBe(0.13);

    const optionsOnlySuccess = mergeRefreshedLivePricing(
      {
        pricingConfig: DEFAULT_PRICING_CONFIG,
        imageModelPricesUsd: {},
        imageModelVersionPricesUsd: {},
        gatewayCapabilities: initialCaps,
      },
      {
        pricingData: null,
        groupsData: { default: { ratio: 0.8 } },
        optionsData: {
          creation_enabled: true,
          character: {
            models: [
              {
                id: 'gpt-image-2.6',
                available: true,
                billing_quote: {
                  kind: 'tiered',
                  unit: 'image',
                  groups: {
                    default: {
                      ratio: 0.9,
                      tiers: [
                        { tier: '1k', when: { resolution: '1K' }, unit_usd: 0.036 },
                        { tier: '2k', when: { resolution: '2K' }, unit_usd: 0.072 },
                      ],
                    },
                  },
                },
              },
            ],
          },
          video: {
            resolutions: {
              '720p': {
                available: true,
                billing_quote: {
                  kind: 'linear',
                  unit: 'second',
                  groups: { default: { ratio: 0.25, unit_usd: 0.2 } },
                },
              },
            },
          },
        },
        hasToken: true,
      },
    );
    expect(optionsOnlySuccess.ok).toBe(true);
    expect(optionsOnlySuccess.pricingConfig).toEqual({
      videoPricePerSecUsd: 0.2,
      characterUnitPriceUsd: 0.072,
      groupRatio: 1,
      isLiveSynced: true,
    });
    expect(optionsOnlySuccess.imageModelPricesUsd['gpt-image-2.6']).toEqual({
      defaultUsd: 0.036,
      byResolution: { '1K': 0.036, '2K': 0.072 },
    });

    // Dynamic / unparseable options billing_quote does not overwrite cached pricing when /api/pricing transiently returns null.
    const unparseableOptionsKeepCached = mergeRefreshedLivePricing(optionsOnlySuccess, {
      pricingData: null,
      groupsData: null,
      optionsData: {
        creation_enabled: true,
        character: {
          models: [{ id: 'gpt-image-2.6', available: true, billing_quote: { kind: 'dynamic', groups: {} } }],
        },
      },
      hasToken: true,
    });
    expect(unparseableOptionsKeepCached.pricingConfig).toEqual(optionsOnlySuccess.pricingConfig);
    expect(unparseableOptionsKeepCached.imageModelPricesUsd).toEqual(optionsOnlySuccess.imageModelPricesUsd);

    // Video-only options quotes do not clear previously synced imageModelPricesUsd when /api/pricing is transiently null.
    const videoOnlyPreservesImageMap = mergeRefreshedLivePricing(optionsOnlySuccess, {
      pricingData: null,
      groupsData: null,
      optionsData: {
        creation_enabled: true,
        video: {
          resolutions: {
            '720p': {
              available: true,
              billing_quote: {
                kind: 'linear',
                unit: 'second',
                groups: { default: { ratio: 0.25, unit_usd: 0.25 } },
              },
            },
          },
        },
      },
      hasToken: true,
    });
    expect(videoOnlyPreservesImageMap.pricingConfig.videoPricePerSecUsd).toBe(0.25);
    expect(videoOnlyPreservesImageMap.imageModelPricesUsd).toEqual(optionsOnlySuccess.imageModelPricesUsd);
  });

  it('removes unused i18n dependencies and unused splash-icon asset', async () => {
    const [pkgJsonText, splashExists] = await Promise.all([
      readRepoFile('package.json'),
      repoFileExists('assets/splash-icon.png'),
    ]);
    const pkg = JSON.parse(pkgJsonText) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    expect(pkg.dependencies?.i18next).toBeUndefined();
    expect(pkg.dependencies?.['react-i18next']).toBeUndefined();
    expect(pkg.devDependencies?.i18next).toBeUndefined();
    expect(pkg.devDependencies?.['react-i18next']).toBeUndefined();
    expect(splashExists).toBe(false);
  });

  it('wires refresh loading/failure feedback and 44pt targets across upscale screens', async () => {
    const [videoSrc, imageSrc] = await Promise.all([
      readRepoFile('app/upscale-video.tsx'),
      readRepoFile('app/upscale-image.tsx'),
    ]);

    for (const src of [videoSrc, imageSrc]) {
      expect(src).toContain('refreshingStatus');
      expect(src).toContain('handleRefreshCapabilities');
      expect(src).toContain("t('upscale.refreshFailed')");
      expect(ZH_CN_MESSAGES['upscale.refreshFailed']).toBe('刷新失败，请检查网络后重试');
      expect(EN_MESSAGES['upscale.refreshFailed']).toBeTruthy();
      expect(EN_MESSAGES['upscale.refreshFailed']).not.toMatch(/[\u4e00-\u9fff·✦]/);
      expect(src).toMatch(/refreshBtn:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);
      expect(src).toMatch(/headChipBtn:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);
      expect(src).toMatch(/changeBtn:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);
      expect(src).not.toContain('·');
      expect(src).not.toContain('✦');
    }

    expect(videoSrc).toMatch(/gridOption:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);
    expect(imageSrc).toContain('hitSlop={10}');
  });

  it('eliminates remake identity-picker modal transition race, lifts styling 44pt targets, and syncs on Me retry', async () => {
    const [remakeSrc, remakeDockSrc, stylingSrc, meSrc] = await Promise.all([
      readRepoFile('app/remake.tsx'),
      readRepoFile('src/components/remake/RemakeStyleDock.tsx'),
      readModuleOrSplitSource('src/components/identity/StylingWorkbench.tsx'),
      readRepoFile('app/me.tsx'),
    ]);

    expect(remakeSrc).toContain('closePickerAndRun');
    expect(remakeSrc).toContain('onDismiss={flushPickerPostDismiss}');
    expect(remakeDockSrc).toContain('hitSlop={11}');
    expect(remakeDockSrc).not.toContain('·');
    expect(remakeDockSrc).not.toContain('✦');
    expect(remakeSrc).toContain('hitSlop={10}');
    expect(remakeSrc).not.toContain('·');
    expect(remakeSrc).not.toContain('✦');

    expect(stylingSrc).toMatch(/miniToolBtn:\s*\{[\s\S]*?height:\s*TOUCH_TARGET_MIN/);
    expect(stylingSrc).toMatch(/miniToolPill:\s*\{[\s\S]*?width:\s*32,\s*height:\s*32/);
    expect(stylingSrc).toMatch(/subChip:\s*\{[\s\S]*?minHeight:\s*TOUCH_TARGET_MIN/);

    expect(meSrc).toContain('wb.refreshLivePricing()');
    expect(meSrc).toContain('wb.syncLiveTasks({ fresh: true })');
  });

  it('pins /api/influencer/v1/options and creation payloads to explicit app surface', async () => {
    const gwSrc = await readRepoFile('src/services/api/gateway-client.ts');
    expect(gwSrc).toContain("'/api/influencer/v1/options?surface=app'");
    expect(gwSrc).toContain("surface: 'app'");
    expect(gwSrc).toContain("surface: payload.surface ?? 'app'");
  });
});
