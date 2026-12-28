import { resolveLocale, type AppLocale } from '@/domain/i18n';
import {
  resolvePreferredVideoResolution,
  type GatewayCapabilities,
  type LivePricingConfig,
} from './live-adapters';
import {
  VIDEO_GENERATION_RESOLUTIONS,
  VIDEO_QUALITY_TIERS,
  normalizeBillableVideoDurationSec,
  quoteRemakeVideoCredits,
  quoteRemakeVideoTierCredits,
} from './pricing';
import type { VideoGenerationResolution, VideoQualityTier } from './types';

export const REMAKE_QUALITY_META: Record<
  VideoGenerationResolution,
  { label: string; tierName: string; tierNameEn: string }
> = {
  '480p': { label: '480P', tierName: '标清', tierNameEn: 'SD' },
  '720p': { label: '720P', tierName: '高清', tierNameEn: 'HD' },
  '1080p': { label: '1080P', tierName: '超清', tierNameEn: 'Full HD' },
};

export const REMAKE_QUALITY_TIER_META: Record<
  VideoQualityTier,
  { label: string; labelEn: string; resolutionLabel: string; resolution: '720p' }
> = {
  fast: { label: '快速', labelEn: 'Fast', resolutionLabel: '720P', resolution: '720p' },
  pro: { label: '精修', labelEn: 'Studio', resolutionLabel: '720P', resolution: '720p' },
};

export function getRemakeQualityTierLabel(tier: VideoQualityTier, locale?: AppLocale): string {
  const meta = REMAKE_QUALITY_TIER_META[tier];
  return resolveLocale(locale) === 'en' ? meta.labelEn : meta.label;
}

export interface RemakeQualityOption {
  resolution: VideoGenerationResolution;
  label: string;
  tierName: string;
  available: boolean;
  credits: number | null;
  exactCredits: number | null;
  durationSec: number;
}

export interface RemakeQualityTierOption {
  tier: VideoQualityTier;
  label: string;
  resolutionLabel: string;
  resolution: '720p';
  available: boolean;
  credits: number | null;
  exactCredits: number | null;
  durationSec: number;
}

export function isVideoResolutionAvailable(
  resolution: VideoGenerationResolution,
  dataMode: 'mock' | 'live',
  capabilities: Pick<GatewayCapabilities, 'videoResolutions'>,
): boolean {
  if (dataMode === 'mock') {
    return true;
  }
  const resolutions = capabilities.videoResolutions;
  if (resolutions && Object.keys(resolutions).length > 0) {
    return resolutions[resolution] === true;
  }
  return true;
}

export function isVideoQualityTierAvailable(
  tier: VideoQualityTier,
  dataMode: 'mock' | 'live',
  capabilities: Pick<GatewayCapabilities, 'videoQualityTiers' | 'videoResolutions'>,
): boolean {
  if (dataMode === 'mock') {
    return true;
  }
  const tiers = capabilities.videoQualityTiers;
  if (tiers && Object.keys(tiers).length > 0) {
    return tiers[tier] === true;
  }
  // Older live Gateways without video.quality_tiers only expose the existing 720p route (pro).
  if (tier === 'pro') {
    return isVideoResolutionAvailable('720p', 'live', capabilities);
  }
  return false;
}

export function resolveSelectedRemakeResolution(
  current: VideoGenerationResolution | null | undefined,
  dataMode: 'mock' | 'live',
  capabilities: Pick<
    GatewayCapabilities,
    'video1080pAvailable' | 'videoDefaultResolution' | 'videoResolutions'
  >,
): VideoGenerationResolution | null {
  if (current && isVideoResolutionAvailable(current, dataMode, capabilities)) {
    return current;
  }
  if (dataMode === 'mock') {
    return '720p';
  }
  return resolvePreferredVideoResolution(capabilities);
}

export function resolveSelectedRemakeQualityTier(
  current: VideoQualityTier | null | undefined,
  dataMode: 'mock' | 'live',
  capabilities: Pick<
    GatewayCapabilities,
    'videoDefaultQualityTier' | 'videoQualityTiers' | 'videoResolutions'
  >,
): VideoQualityTier | null {
  if (current && isVideoQualityTierAvailable(current, dataMode, capabilities)) {
    return current;
  }
  if (dataMode === 'mock') {
    return 'fast';
  }
  const preferred = capabilities.videoDefaultQualityTier ?? 'fast';
  if (isVideoQualityTierAvailable(preferred, 'live', capabilities)) {
    return preferred;
  }
  for (const candidate of VIDEO_QUALITY_TIERS) {
    if (isVideoQualityTierAvailable(candidate, 'live', capabilities)) {
      return candidate;
    }
  }
  return null;
}

export function buildRemakeQualityOptions(params: {
  durationSec: number | null | undefined;
  dataMode: 'mock' | 'live';
  pricingConfig: Pick<LivePricingConfig, 'videoPricePerSecUsd' | 'groupRatio' | 'isLiveSynced'>;
  videoResolutionPricesUsd?: Partial<Record<VideoGenerationResolution, number>>;
  capabilities: Pick<GatewayCapabilities, 'videoResolutions'>;
  locale?: AppLocale;
}): RemakeQualityOption[] {
  const isEn = resolveLocale(params.locale) === 'en';
  const billableDurationSec = normalizeBillableVideoDurationSec(params.durationSec);
  return VIDEO_GENERATION_RESOLUTIONS.map((resolution) => {
    const meta = REMAKE_QUALITY_META[resolution];
    const available = isVideoResolutionAvailable(
      resolution,
      params.dataMode,
      params.capabilities,
    );
    const quote = quoteRemakeVideoCredits({
      durationSec: billableDurationSec,
      resolution,
      dataMode: params.dataMode,
      pricingConfig: params.pricingConfig,
      videoResolutionPricesUsd: params.videoResolutionPricesUsd,
    });
    return {
      resolution,
      label: meta.label,
      tierName: isEn ? meta.tierNameEn : meta.tierName,
      available,
      credits: quote ? quote.displayCredits : null,
      exactCredits: quote ? quote.credits : null,
      durationSec: billableDurationSec,
    };
  });
}

export function buildRemakeQualityTierOptions(params: {
  durationSec: number | null | undefined;
  dataMode: 'mock' | 'live';
  pricingConfig: Pick<LivePricingConfig, 'videoPricePerSecUsd' | 'groupRatio' | 'isLiveSynced'>;
  videoQualityTierPricesUsd?: Partial<Record<VideoQualityTier, number>>;
  videoResolutionPricesUsd?: Partial<Record<VideoGenerationResolution, number>>;
  capabilities: Pick<GatewayCapabilities, 'videoQualityTiers' | 'videoResolutions'>;
  locale?: AppLocale;
}): RemakeQualityTierOption[] {
  const isEn = resolveLocale(params.locale) === 'en';
  const billableDurationSec = normalizeBillableVideoDurationSec(params.durationSec);
  return VIDEO_QUALITY_TIERS.map((tier) => {
    const meta = REMAKE_QUALITY_TIER_META[tier];
    const available = isVideoQualityTierAvailable(tier, params.dataMode, params.capabilities);
    const quote = available
      ? quoteRemakeVideoTierCredits({
          durationSec: billableDurationSec,
          tier,
          dataMode: params.dataMode,
          pricingConfig: params.pricingConfig,
          videoQualityTierPricesUsd: params.videoQualityTierPricesUsd,
          videoResolutionPricesUsd: params.videoResolutionPricesUsd,
        })
      : null;
    return {
      tier,
      label: isEn ? meta.labelEn : meta.label,
      resolutionLabel: meta.resolutionLabel,
      resolution: meta.resolution,
      available,
      credits: quote ? quote.displayCredits : null,
      exactCredits: quote ? quote.credits : null,
      durationSec: billableDurationSec,
    };
  });
}
