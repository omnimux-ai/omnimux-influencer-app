import type { AppLocale } from './app-edition';
import { formatTemplateDurationSec } from './explore-adapter';
import { CREDITS_PER_USD } from './pricing';
import type {
  RefImageItem,
  StyleCustomImages,
  StyleDimensionId,
  StyleExtractRecord,
  StyleExtractStatus,
  StyleOverrides,
} from './types';

export type StyleReferenceSheetPhase =
  | 'source'
  | 'link'
  | 'template'
  | 'scrubber'
  | 'ready'
  | 'compare'
  | 'error';

export type StyleScrubberOrigin = 'current' | 'album' | 'link' | 'template';

export type StyleReferenceVideoContainer = 'mp4' | 'mov' | 'm4v' | 'other';

export const STYLE_EXTRACT_MODEL = 'gpt-image-2.6';
export const STYLE_EXTRACT_MODEL_VERSION = 'flare';
export const STYLE_EXTRACT_RESOLUTION = '1K';
export const STYLE_EXTRACT_QUALITY = 'medium';
export const STYLE_EXTRACT_ASPECT_RATIO = '3:4';
export const STYLE_EXTRACT_UNIT_USD = 0.011;
export const STYLE_EXTRACT_DEFAULT_CREDITS = 0.11;
export const STYLE_EXTRACT_MIN_POLL_MS = 5000;
export const STYLE_EXTRACT_MAX_POLL_MS = 20000;
export const STYLE_FILMSTRIP_COUNT = 8;

const CUSTOM_OVERRIDE_ID = 'custom';

export const STYLE_EXTRACT_DIMENSIONS: readonly StyleDimensionId[] = [
  'outfit',
  'hair',
  'accessory',
  'scene',
];

export interface StyleExtractDimMeta {
  id: StyleDimensionId;
  label: string;
  title: string;
  extractBtnLabel: string;
  loadingLabel: string;
  resultLabel: string;
  summaryHint: string;
}

export const STYLE_EXTRACT_DIM_META: Record<StyleDimensionId, StyleExtractDimMeta> = {
  outfit: {
    id: 'outfit',
    label: '服装',
    title: '服装参考',
    extractBtnLabel: '提取服装',
    loadingLabel: '提取服装中',
    resultLabel: '服装参考图',
    summaryHint: '保留整套穿搭剪裁与面料，去除人物与背景',
  },
  hair: {
    id: 'hair',
    label: '发型',
    title: '发型参考',
    extractBtnLabel: '提取发型',
    loadingLabel: '提取发型中',
    resultLabel: '发型参考图',
    summaryHint: '仅保留发色、发丝轮廓与刘海结构',
  },
  accessory: {
    id: 'accessory',
    label: '配饰',
    title: '配饰参考',
    extractBtnLabel: '提取配饰',
    loadingLabel: '提取配饰中',
    resultLabel: '配饰参考图',
    summaryHint: '平铺提取墨镜、包袋、耳饰与首饰等关键配饰',
  },
  scene: {
    id: 'scene',
    label: '场景',
    title: '场景参考',
    extractBtnLabel: '提取场景',
    loadingLabel: '提取场景中',
    resultLabel: '场景参考图',
    summaryHint: '移除人物保留光影结构与空镜空间背景',
  },
};

const STYLE_EXTRACT_DIM_META_EN: Record<StyleDimensionId, StyleExtractDimMeta> = {
  outfit: {
    id: 'outfit',
    label: 'Outfit',
    title: 'Outfit Ref',
    extractBtnLabel: 'Extract Outfit',
    loadingLabel: 'Extracting outfit',
    resultLabel: 'Outfit reference',
    summaryHint: 'Keeps garment cut and fabric while removing person and background.',
  },
  hair: {
    id: 'hair',
    label: 'Hair',
    title: 'Hair Ref',
    extractBtnLabel: 'Extract Hair',
    loadingLabel: 'Extracting hair',
    resultLabel: 'Hair reference',
    summaryHint: 'Preserves color, texture, and bangs silhouette only.',
  },
  accessory: {
    id: 'accessory',
    label: 'Accessory',
    title: 'Accessory Ref',
    extractBtnLabel: 'Extract Accessory',
    loadingLabel: 'Extracting accessory',
    resultLabel: 'Accessory reference',
    summaryHint: 'Isolates glasses, bags, earrings, and jewelry neatly.',
  },
  scene: {
    id: 'scene',
    label: 'Scene',
    title: 'Scene Ref',
    extractBtnLabel: 'Extract Scene',
    loadingLabel: 'Extracting scene',
    resultLabel: 'Scene reference',
    summaryHint: 'Removes the subject and preserves lighting and empty room.',
  },
};

export function getStyleExtractDimMeta(
  dim: StyleDimensionId,
  locale: AppLocale = 'zh-CN',
): StyleExtractDimMeta {
  return locale === 'en' ? STYLE_EXTRACT_DIM_META_EN[dim] : STYLE_EXTRACT_DIM_META[dim];
}

export function isStyleExtractDimension(value: unknown): value is StyleDimensionId {
  return typeof value === 'string' && value in STYLE_EXTRACT_DIM_META;
}

export function quoteStyleExtractCredits(
  unitUsd: number = STYLE_EXTRACT_UNIT_USD,
  groupRatio: number = 1,
  overrideCredits?: number | null,
): number {
  if (typeof overrideCredits === 'number' && Number.isFinite(overrideCredits) && overrideCredits > 0) {
    return Math.round(overrideCredits * 100) / 100;
  }
  const safeUsd = Number.isFinite(unitUsd) && unitUsd > 0 ? unitUsd : STYLE_EXTRACT_UNIT_USD;
  const safeRatio = Number.isFinite(groupRatio) && groupRatio > 0 ? groupRatio : 1;
  return Math.round(safeUsd * safeRatio * CREDITS_PER_USD * 100) / 100;
}

export function formatStyleExtractCredits(credits: number): string {
  if (!Number.isFinite(credits) || credits <= 0) return '0.11';
  if (Number.isInteger(credits)) return String(credits);
  const rounded = Math.round(credits * 100) / 100;
  return rounded.toFixed(2).replace(/(\.\d)0$/, '$1');
}

export function isStyleExtractActiveStatus(status?: StyleExtractStatus | null): boolean {
  return status === 'submitting' || status === 'running';
}

export interface StyleExtractSubmitGate {
  blocked: boolean;
  generatingDims: StyleDimensionId[];
  failedActiveDims: StyleDimensionId[];
  activeDim?: StyleDimensionId;
  reason?: 'extracting' | 'failed';
}

/**
 * Evaluates whether the remake workbench submit CTA must stay locked.
 * Blocks whenever any style dimension extraction is actively running (including
 * accessory & scene) or an active custom dimension failed without a resolved fallback.
 */
export function isRemakeSubmitBlockedByStyleExtracts(params: {
  overrides: StyleOverrides;
  styleExtracts: Partial<Record<StyleDimensionId, StyleExtractRecord>>;
  customImages?: StyleCustomImages;
}): StyleExtractSubmitGate {
  const generatingDims: StyleDimensionId[] = [];
  const failedActiveDims: StyleDimensionId[] = [];

  for (const dim of STYLE_EXTRACT_DIMENSIONS) {
    const rec = params.styleExtracts[dim];
    if (isStyleExtractActiveStatus(rec?.status)) {
      generatingDims.push(dim);
      continue;
    }
    if (
      params.overrides[dim] === CUSTOM_OVERRIDE_ID &&
      rec?.status === 'failed' &&
      !params.customImages?.[dim]?.uri
    ) {
      failedActiveDims.push(dim);
    }
  }

  const activeDim = generatingDims[0] ?? failedActiveDims[0];
  const reason =
    generatingDims.length > 0
      ? 'extracting'
      : failedActiveDims.length > 0
        ? 'failed'
        : undefined;

  return {
    blocked: generatingDims.length > 0 || failedActiveDims.length > 0,
    generatingDims,
    failedActiveDims,
    ...(activeDim ? { activeDim } : {}),
    ...(reason ? { reason } : {}),
  };
}

export function resolveActiveCustomRefMedia(params: {
  record?: StyleExtractRecord | null;
  customImage?: RefImageItem | null;
}): {
  uri: string;
  remoteUrl?: string;
  remoteUrlExpiresAt?: number;
  mimeType?: string;
  bytes?: number;
  label?: string;
} | null {
  const rec = params.record;
  if (rec) {
    if (rec.viewMode === 'extracted' && (rec.extractedUri || rec.extractedRemoteUrl)) {
      const remoteUrl = rec.extractedRemoteUrl ?? params.customImage?.remoteUrl;
      const remoteUrlExpiresAt = rec.extractedRemoteUrl
        ? rec.extractedRemoteUrlExpiresAt
        : params.customImage?.remoteUrlExpiresAt;
      return {
        uri: rec.extractedUri || rec.extractedRemoteUrl || '',
        remoteUrl,
        ...(remoteUrl && remoteUrlExpiresAt !== undefined ? { remoteUrlExpiresAt } : {}),
        mimeType: 'image/png',
        label: STYLE_EXTRACT_DIM_META[rec.dim].resultLabel,
      };
    }
    if (rec.viewMode === 'original' && (rec.sourceUri || rec.sourceRemoteUrl)) {
      const remoteUrl = rec.sourceRemoteUrl;
      const remoteUrlExpiresAt = rec.sourceRemoteUrl ? rec.sourceRemoteUrlExpiresAt : undefined;
      return {
        uri: rec.sourceUri || rec.sourceRemoteUrl || '',
        remoteUrl,
        ...(remoteUrl && remoteUrlExpiresAt !== undefined ? { remoteUrlExpiresAt } : {}),
        mimeType: rec.sourceMimeType ?? params.customImage?.mimeType,
        bytes: rec.sourceBytes ?? params.customImage?.bytes,
        label: rec.sourceLabel,
      };
    }
  }

  if (params.customImage?.uri) {
    return {
      uri: params.customImage.uri,
      remoteUrl: params.customImage.remoteUrl,
      ...(params.customImage.remoteUrl && params.customImage.remoteUrlExpiresAt !== undefined
        ? { remoteUrlExpiresAt: params.customImage.remoteUrlExpiresAt }
        : {}),
      mimeType: params.customImage.mimeType,
      bytes: params.customImage.bytes,
      label: params.customImage.label,
    };
  }

  return null;
}

/**
 * Clamps frame timestamp safely below the asset end so native thumbnail generators
 * avoid end-of-stream failures.
 */
export function clampFrameTimeSec(timeSec: number, durationSec: number): number {
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  if (safeDuration <= 0.08) return 0;
  const maxAllowed = Math.max(0.02, safeDuration - 0.08);
  const clamped = Math.max(0, Math.min(Number.isFinite(timeSec) ? timeSec : 0, maxAllowed));
  return Math.round(clamped * 100) / 100;
}

export function buildFilmstripSampleTimes(
  durationSec: number,
  count: number = STYLE_FILMSTRIP_COUNT,
): number[] {
  const total = Math.max(1, Math.round(count));
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  if (safeDuration <= 0.1) {
    return Array.from({ length: total }, () => 0);
  }
  const start = Math.min(0.08, safeDuration * 0.04);
  const end = Math.max(start, safeDuration - 0.12);
  if (total === 1 || end <= start) {
    return [clampFrameTimeSec(start, safeDuration)];
  }
  const times: number[] = [];
  for (let i = 0; i < total; i += 1) {
    const ratio = i / (total - 1);
    const t = clampFrameTimeSec(start + ratio * (end - start), safeDuration);
    times.push(t);
  }
  return times;
}

export function formatFrameTimeSec(timeSec: number, precision: 1 | 2 = 1): string {
  const safe = Number.isFinite(timeSec) && timeSec > 0 ? timeSec : 0;
  const scale = 10 ** precision;
  const ticks = Math.round(safe * scale);
  const mins = Math.floor(ticks / (60 * scale));
  const secs = (ticks % (60 * scale)) / scale;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(precision).padStart(3 + precision, '0')}`;
}

export function detectImageFormatFromHeader(bytes: Uint8Array): {
  ext: 'png' | 'jpg' | 'webp';
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
} {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }
  return { ext: 'jpg', mimeType: 'image/jpeg' };
}

export function computeNextExtractPollDelayMs(
  attempt: number,
  retryAfterSec?: number | null,
): number {
  if (typeof retryAfterSec === 'number' && Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
    const ms = Math.ceil(retryAfterSec * 1000);
    return Math.max(STYLE_EXTRACT_MIN_POLL_MS, Math.min(STYLE_EXTRACT_MAX_POLL_MS, ms));
  }
  if (attempt <= 1) return STYLE_EXTRACT_MIN_POLL_MS;
  if (attempt === 2) return 6000;
  if (attempt === 3) return 8000;
  return Math.min(STYLE_EXTRACT_MAX_POLL_MS, 10000);
}

export function inferPickedStyleMediaKind(asset: {
  type?: string | null;
  mimeType?: string | null;
  fileName?: string | null;
  uri?: string | null;
}): 'image' | 'video' {
  if (asset.type === 'video' || asset.type === 'pairedVideo') {
    return 'video';
  }
  const mime = (asset.mimeType ?? '').trim().toLowerCase();
  if (mime.startsWith('video/')) {
    return 'video';
  }
  for (const candidate of [asset.fileName, asset.uri]) {
    const clean = (candidate ?? '').split('?')[0].split('#')[0].trim().toLowerCase();
    if (clean.endsWith('.mp4') || clean.endsWith('.mov') || clean.endsWith('.m4v')) {
      return 'video';
    }
  }
  return 'image';
}

export function resolveStyleReferenceContainer(input: {
  uri?: string;
  fileName?: string | null;
  mimeType?: string | null;
}): StyleReferenceVideoContainer {
  const strippedMime = (input.mimeType ?? '').split(';')[0].trim().toLowerCase();
  if (strippedMime === 'video/quicktime' || strippedMime === 'video/x-quicktime') {
    return 'mov';
  }
  if (strippedMime === 'video/x-m4v') {
    return 'm4v';
  }
  if (strippedMime === 'video/mp4') {
    return 'mp4';
  }
  for (const candidate of [input.fileName, input.uri]) {
    const clean = (candidate ?? '').split('?')[0].split('#')[0].trim().toLowerCase();
    if (clean.endsWith('.mov')) return 'mov';
    if (clean.endsWith('.m4v')) return 'm4v';
    if (clean.endsWith('.mp4')) return 'mp4';
  }
  return 'other';
}

/**
 * Validates videos selected solely for local single-frame capture in style references.
 * Deliberately omits min/max duration bounds because the full video is never uploaded or billed.
 */
export function validateStyleFrameVideoCandidate(
  input: {
    container: StyleReferenceVideoContainer;
    durationSec?: number | null;
  },
  locale: AppLocale = 'zh-CN',
): { ok: true; durationSec: number } | { ok: false; reason: string } {
  if (input.container === 'other') {
    return {
      ok: false,
      reason:
        locale === 'en' ? 'Only MP4 or MOV videos are supported' : '仅支持 MP4 或 MOV 格式视频',
    };
  }
  const durationSec =
    typeof input.durationSec === 'number' &&
    Number.isFinite(input.durationSec) &&
    input.durationSec > 0
      ? input.durationSec
      : 10;
  return { ok: true, durationSec };
}

export function resolveStyleTemplateFooterSummary(
  selectedTemplate: { title: string; duration?: number | null } | null,
  locale: AppLocale = 'zh-CN',
): string {
  const isEn = locale === 'en';
  if (!selectedTemplate) {
    return isEn ? 'Pick a template to capture frame' : '选择模板截取画面';
  }
  const dur = formatTemplateDurationSec(selectedTemplate.duration);
  const durSuffix = dur ? ` ${dur}` : '';
  const title = selectedTemplate.title.trim();
  if (isEn) {
    return title ? `Selected ${title}${durSuffix}` : `1 template selected${durSuffix}`;
  }
  return title ? `已选 ${title}${durSuffix}` : `已选 1 个模板${durSuffix}`;
}

export function resolveStyleSheetBackPhase(params: {
  phase: StyleReferenceSheetPhase;
  scrubberOrigin: StyleScrubberOrigin;
  draftFromVideo: boolean;
}): StyleReferenceSheetPhase | null {
  switch (params.phase) {
    case 'link':
    case 'template':
      return 'source';
    case 'scrubber':
      if (params.scrubberOrigin === 'template') return 'template';
      if (params.scrubberOrigin === 'link') return 'link';
      return 'source';
    case 'ready':
      return params.draftFromVideo ? 'scrubber' : 'source';
    case 'source':
    case 'compare':
    case 'error':
      return null;
  }
}
