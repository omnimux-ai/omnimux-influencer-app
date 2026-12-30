import type { AppLocale } from './app-edition';
import { CN_MODEL_DISPLAY_BY_ID, fromCnWireModelId } from './cn-model-compliance';
import type {
  IdentityImageModelId,
  IdentityModelVersion,
  IdentityResolution,
  VideoGenerationResolution,
  VideoQualityTier,
} from './types';

export const CREDITS_PER_USD = 10;
export const RAW_QUOTA_PER_USD = 500_000;
export const RAW_QUOTA_PER_CREDIT = RAW_QUOTA_PER_USD / CREDITS_PER_USD;
export const MIN_VIDEO_SECONDS = 4;
export const MAX_VIDEO_SECONDS = 30;

export const VIDEO_GENERATION_RESOLUTIONS: readonly VideoGenerationResolution[] = [
  '480p',
  '720p',
  '1080p',
];

export const VIDEO_QUALITY_TIERS: readonly VideoQualityTier[] = ['fast', 'pro'];

export const DEFAULT_VIDEO_RESOLUTION_PRICES_USD: Record<VideoGenerationResolution, number> = {
  '480p': 0.125,
  '720p': 0.2132352,
  '1080p': 0.3014704,
};

export const DEFAULT_VIDEO_QUALITY_TIER_PRICES_USD: Record<VideoQualityTier, number> = {
  fast: 0.125,
  pro: 0.2132352,
};

export interface CreditQuote {
  usd: number;
  credits: number;
}

export function rawQuotaToCredits(rawQuota: number): number {
  if (!Number.isFinite(rawQuota) || rawQuota <= 0) return 0;
  return Math.round((rawQuota / RAW_QUOTA_PER_CREDIT) * 100) / 100;
}

export function quoteVideoCredits(
  durationSec: number,
  pricePerSecondUsd: number | null | undefined,
  groupRatio: number | null | undefined = 1,
): CreditQuote | null {
  if (
    !Number.isInteger(durationSec) ||
    durationSec < MIN_VIDEO_SECONDS ||
    durationSec > MAX_VIDEO_SECONDS
  ) {
    return null;
  }
  if (
    pricePerSecondUsd == null ||
    !Number.isFinite(pricePerSecondUsd) ||
    pricePerSecondUsd <= 0
  ) {
    return null;
  }
  if (groupRatio == null || !Number.isFinite(groupRatio) || groupRatio <= 0) {
    return null;
  }
  const usd = pricePerSecondUsd * groupRatio * durationSec;
  if (!Number.isFinite(usd) || usd <= 0) return null;
  return {
    usd,
    credits: Math.round(usd * CREDITS_PER_USD * 100) / 100,
  };
}

export function quoteCharacterCredits(
  unitPriceUsd: number | null | undefined,
  groupRatio: number | null | undefined = 1,
): CreditQuote | null {
  if (unitPriceUsd == null || !Number.isFinite(unitPriceUsd) || unitPriceUsd <= 0) {
    return null;
  }
  if (groupRatio == null || !Number.isFinite(groupRatio) || groupRatio <= 0) {
    return null;
  }
  const usd = unitPriceUsd * groupRatio;
  if (!Number.isFinite(usd) || usd <= 0) return null;
  return {
    usd,
    credits: Math.round(usd * CREDITS_PER_USD * 100) / 100,
  };
}

export interface ImageModelPriceEntry {
  defaultUsd: number;
  byResolution?: Partial<Record<IdentityResolution, number>>;
}

const MODEL_META_BY_ID: Record<
  IdentityImageModelId,
  { label: string; tag: string; fallbackUsd: Partial<Record<IdentityResolution, number>> & { default: number } }
> = {
  'nano-banana-3': {
    label: 'Om Banana 3',
    tag: '旗舰均衡',
    fallbackUsd: { default: 0.04, '1K': 0.04, '2K': 0.08 },
  },
  'gpt-image-2.6': {
    label: 'Om Image 2.6',
    tag: '强排版',
    fallbackUsd: { default: 0.04, '1K': 0.04, '2K': 0.08 },
  },
  'nano-banana-2-lite': {
    label: 'Om Banana 2 Lite',
    tag: '轻量锁脸',
    fallbackUsd: { default: 0.0336, '1K': 0.0336 },
  },
  'nano-banana-2-1': {
    label: 'Om Banana 2.1',
    tag: '高清文生',
    fallbackUsd: { default: 0.034, '1K': 0.034, '2K': 0.051 },
  },
  'nano-banana-2': {
    label: 'Om Banana 2',
    tag: '快速试妆',
    fallbackUsd: { default: 0.04, '1K': 0.04, '2K': 0.04 },
  },
  'nano-banana-pro': {
    label: 'Om Banana Pro',
    tag: '高清写实',
    fallbackUsd: { default: 0.06, '1K': 0.06, '2K': 0.06 },
  },
  'seedream-5-5': {
    label: 'Seedream 5.5',
    tag: '东亚审美',
    fallbackUsd: { default: 0.02, '1K': 0.02, '1.5K': 0.02, '2K': 0.035 },
  },
  'gpt-image-2.5-sunburst': {
    label: 'Om Image 2.5 Classic',
    tag: '双图标准',
    fallbackUsd: { default: 0.4, '1K': 0.4 },
  },
};

const MODEL_META_EN_BY_ID: Record<
  IdentityImageModelId,
  { label: string; tag: string }
> = {
  'nano-banana-3': { label: 'Nano Banana 3', tag: 'Flagship' },
  'gpt-image-2.6': { label: 'Studio Image 2.6', tag: 'Layout Pro' },
  'nano-banana-2-lite': { label: 'Nano Banana 2 Lite', tag: 'Face Lock' },
  'nano-banana-2-1': { label: 'Nano Banana 2.1', tag: 'HD Detail' },
  'nano-banana-2': { label: 'Nano Banana 2', tag: 'Fast Try-On' },
  'nano-banana-pro': { label: 'Nano Banana Pro', tag: 'Photoreal HD' },
  'seedream-5-5': { label: 'Seedream 5.5', tag: 'Soft Portrait' },
  'gpt-image-2.5-sunburst': { label: 'Studio Image 2.5 Classic', tag: 'Dual Ref' },
};

export function getIdentityModelMeta(
  modelId?: string,
  locale: AppLocale = 'zh-CN',
): {
  label: string;
  tag: string;
  fallbackUsd: Partial<Record<IdentityResolution, number>> & { default: number };
} {
  const raw = modelId ? fromCnWireModelId(modelId.trim()) : '';
  const atIdx = raw.lastIndexOf('@');
  const base = atIdx > 0 && atIdx < raw.length - 1 ? raw.slice(0, atIdx).trim() : raw;
  const lower = base.toLowerCase();
  if (lower && Object.hasOwn(MODEL_META_BY_ID, lower)) {
    const id = lower as IdentityImageModelId;
    const baseMeta = MODEL_META_BY_ID[id];
    if (locale === 'en') {
      return { ...baseMeta, ...MODEL_META_EN_BY_ID[id] };
    }
    return baseMeta;
  }
  if (lower === 'gpt-image-2.5') {
    return {
      label: locale === 'en' ? 'Studio Image 2.5' : 'Om Image 2.5',
      tag: locale === 'en' ? 'Image Model' : '生图模型',
      fallbackUsd: { default: 0.04, '1K': 0.04, '2K': 0.08 },
    };
  }
  const mappedCnLabel =
    locale !== 'en' && lower && Object.hasOwn(CN_MODEL_DISPLAY_BY_ID, lower)
      ? CN_MODEL_DISPLAY_BY_ID[lower]
      : undefined;
  return {
    label: mappedCnLabel || base || (locale === 'en' ? 'Studio Image 2.6' : 'Om Image 2.6'),
    tag: locale === 'en' ? 'Image Model' : '生图模型',
    fallbackUsd: { default: 0.04, '1K': 0.04, '2K': 0.08 },
  };
}

export function quoteIdentityGenerationCredits(params: {
  modelId: string;
  modelVersion?: IdentityModelVersion;
  resolution: IdentityResolution;
  groupRatio?: number;
  imageModelPricesUsd?: Record<string, ImageModelPriceEntry>;
  imageModelVersionPricesUsd?: Record<string, Partial<Record<string, Partial<Record<IdentityResolution, number>>>>>;
  characterUnitPriceUsd?: number;
}): number {
  const ratio =
    params.groupRatio && Number.isFinite(params.groupRatio) && params.groupRatio > 0
      ? params.groupRatio
      : 1;
  const liveEntry = params.imageModelPricesUsd?.[params.modelId];
  const versionEntry =
    params.modelVersion
      ? params.imageModelVersionPricesUsd?.[params.modelId]?.[params.modelVersion]
      : undefined;
  const meta = getIdentityModelMeta(params.modelId);
  const unitUsd =
    versionEntry?.[params.resolution] ??
    liveEntry?.byResolution?.[params.resolution] ??
    liveEntry?.defaultUsd ??
    (params.modelId === 'gpt-image-2.5-sunburst' &&
    params.characterUnitPriceUsd &&
    params.characterUnitPriceUsd > 0
      ? params.characterUnitPriceUsd
      : meta.fallbackUsd[params.resolution] ?? meta.fallbackUsd.default);

  const quoted = quoteCharacterCredits(unitUsd, ratio);
  return quoted ? Math.round(quoted.credits * 100) / 100 : 0.4;
}

export interface RemakeVideoCreditQuote extends CreditQuote {
  resolution: VideoGenerationResolution;
  durationSec: number;
  pricePerSecondUsd: number;
  displayCredits: number;
}

export function normalizeBillableVideoDurationSec(
  durationSec: number | null | undefined,
  fallbackSec: number = 10,
): number {
  const safeFallback = Math.min(
    MAX_VIDEO_SECONDS,
    Math.max(MIN_VIDEO_SECONDS, Math.round(Number.isFinite(fallbackSec) ? fallbackSec : 10)),
  );
  if (durationSec == null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return safeFallback;
  }
  return Math.min(MAX_VIDEO_SECONDS, Math.max(MIN_VIDEO_SECONDS, Math.round(durationSec)));
}

export function formatRemakeCreditsNumber(credits: number): number {
  if (!Number.isFinite(credits) || credits <= 0) return 0;
  if (credits >= 1) {
    return Math.round(credits);
  }
  return Math.round(credits * 100) / 100;
}

export function resolveVideoResolutionPricePerSecUsd(params: {
  resolution: VideoGenerationResolution;
  dataMode: 'mock' | 'live';
  pricingConfig: { videoPricePerSecUsd: number; isLiveSynced: boolean };
  videoResolutionPricesUsd?: Partial<Record<VideoGenerationResolution, number>>;
}): number | null {
  if (params.dataMode === 'mock') {
    return DEFAULT_VIDEO_RESOLUTION_PRICES_USD[params.resolution];
  }

  const explicit = params.videoResolutionPricesUsd?.[params.resolution];
  if (explicit != null && Number.isFinite(explicit) && explicit > 0) {
    return explicit;
  }

  if (!params.pricingConfig.isLiveSynced) {
    return DEFAULT_VIDEO_RESOLUTION_PRICES_USD[params.resolution];
  }

  const hasOtherResolutionPrice = VIDEO_GENERATION_RESOLUTIONS.some((res) => {
    if (res === params.resolution) return false;
    const candidate = params.videoResolutionPricesUsd?.[res];
    return candidate != null && Number.isFinite(candidate) && candidate > 0;
  });
  if (hasOtherResolutionPrice) {
    return null;
  }

  const flat = params.pricingConfig.videoPricePerSecUsd;
  return Number.isFinite(flat) && flat > 0 ? flat : null;
}

export function quoteRemakeVideoCredits(params: {
  durationSec: number | null | undefined;
  resolution: VideoGenerationResolution;
  dataMode: 'mock' | 'live';
  pricingConfig: {
    videoPricePerSecUsd: number;
    groupRatio: number;
    isLiveSynced: boolean;
  };
  videoResolutionPricesUsd?: Partial<Record<VideoGenerationResolution, number>>;
}): RemakeVideoCreditQuote | null {
  const billableDurationSec = normalizeBillableVideoDurationSec(params.durationSec);
  const pricePerSecondUsd = resolveVideoResolutionPricePerSecUsd({
    resolution: params.resolution,
    dataMode: params.dataMode,
    pricingConfig: params.pricingConfig,
    videoResolutionPricesUsd: params.videoResolutionPricesUsd,
  });
  if (pricePerSecondUsd == null) {
    return null;
  }
  const ratio = params.dataMode === 'mock' ? 1 : params.pricingConfig.groupRatio;
  const quote = quoteVideoCredits(billableDurationSec, pricePerSecondUsd, ratio);
  if (!quote) {
    return null;
  }
  return {
    resolution: params.resolution,
    durationSec: billableDurationSec,
    pricePerSecondUsd,
    usd: quote.usd,
    credits: quote.credits,
    displayCredits: formatRemakeCreditsNumber(quote.credits),
  };
}

export interface RemakeVideoTierCreditQuote extends CreditQuote {
  tier: VideoQualityTier;
  resolution: '720p';
  durationSec: number;
  pricePerSecondUsd: number;
  displayCredits: number;
}

export function resolveVideoQualityTierPricePerSecUsd(params: {
  tier: VideoQualityTier;
  dataMode: 'mock' | 'live';
  pricingConfig: { videoPricePerSecUsd: number; isLiveSynced: boolean };
  videoQualityTierPricesUsd?: Partial<Record<VideoQualityTier, number>>;
  videoResolutionPricesUsd?: Partial<Record<VideoGenerationResolution, number>>;
}): number | null {
  if (params.dataMode === 'mock') {
    return DEFAULT_VIDEO_QUALITY_TIER_PRICES_USD[params.tier];
  }

  const explicit = params.videoQualityTierPricesUsd?.[params.tier];
  if (explicit != null && Number.isFinite(explicit) && explicit > 0) {
    return explicit;
  }

  if (params.tier === 'pro') {
    const res720p = params.videoResolutionPricesUsd?.['720p'];
    if (res720p != null && Number.isFinite(res720p) && res720p > 0) {
      return res720p;
    }
  }

  if (!params.pricingConfig.isLiveSynced) {
    return DEFAULT_VIDEO_QUALITY_TIER_PRICES_USD[params.tier];
  }

  return null;
}

export function quoteRemakeVideoTierCredits(params: {
  durationSec: number | null | undefined;
  tier: VideoQualityTier;
  dataMode: 'mock' | 'live';
  pricingConfig: {
    videoPricePerSecUsd: number;
    groupRatio: number;
    isLiveSynced: boolean;
  };
  videoQualityTierPricesUsd?: Partial<Record<VideoQualityTier, number>>;
  videoResolutionPricesUsd?: Partial<Record<VideoGenerationResolution, number>>;
}): RemakeVideoTierCreditQuote | null {
  const billableDurationSec = normalizeBillableVideoDurationSec(params.durationSec);
  const pricePerSecondUsd = resolveVideoQualityTierPricePerSecUsd({
    tier: params.tier,
    dataMode: params.dataMode,
    pricingConfig: params.pricingConfig,
    videoQualityTierPricesUsd: params.videoQualityTierPricesUsd,
    videoResolutionPricesUsd: params.videoResolutionPricesUsd,
  });
  if (pricePerSecondUsd == null) {
    return null;
  }
  const ratio = params.dataMode === 'mock' ? 1 : params.pricingConfig.groupRatio;
  const quote = quoteVideoCredits(billableDurationSec, pricePerSecondUsd, ratio);
  if (!quote) {
    return null;
  }
  return {
    tier: params.tier,
    resolution: '720p',
    durationSec: billableDurationSec,
    pricePerSecondUsd,
    usd: quote.usd,
    credits: quote.credits,
    displayCredits: formatRemakeCreditsNumber(quote.credits),
  };
}
