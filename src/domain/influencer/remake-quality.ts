import {
  resolvePreferredVideoResolution,
  type GatewayCapabilities,
  type LivePricingConfig,
} from './live-adapters';
import {
  VIDEO_GENERATION_RESOLUTIONS,
  normalizeBillableVideoDurationSec,
  quoteRemakeVideoCredits,
} from './pricing';
import type { VideoGenerationResolution } from './types';

export const REMAKE_QUALITY_META: Record<
  VideoGenerationResolution,
  { label: string; tierName: string }
> = {
  '480p': { label: '480P', tierName: '标清' },
  '720p': { label: '720P', tierName: '高清' },
  '1080p': { label: '1080P', tierName: '超清' },
};

export interface RemakeQualityOption {
  resolution: VideoGenerationResolution;
  label: string;
  tierName: string;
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

export function buildRemakeQualityOptions(params: {
  durationSec: number | null | undefined;
  dataMode: 'mock' | 'live';
  pricingConfig: Pick<LivePricingConfig, 'videoPricePerSecUsd' | 'groupRatio' | 'isLiveSynced'>;
  videoResolutionPricesUsd?: Partial<Record<VideoGenerationResolution, number>>;
  capabilities: Pick<GatewayCapabilities, 'videoResolutions'>;
}): RemakeQualityOption[] {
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
      tierName: meta.tierName,
      available,
      credits: quote ? quote.displayCredits : null,
      exactCredits: quote ? quote.credits : null,
      durationSec: billableDurationSec,
    };
  });
}
