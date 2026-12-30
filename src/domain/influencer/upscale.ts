import type { DataMode } from '@/config/env';
import type { AppLocale } from './app-edition';
import { fromCnWireModelId } from './cn-model-compliance';
import {
  inferLocalWorkFileExtension,
  isLocalImportedTask,
  isLocalWorkMediaUpscalable,
} from './local-works';
import { CREDITS_PER_USD, type CreditQuote } from './pricing';
import type {
  ImageUpscaleCapabilityOptions,
  ImageUpscaleModelOption,
  InfluencerTask,
  TaskKind,
  UpscaleBillingQuote,
  UpscaleBillingQuoteGroup,
  UpscaleBillingQuoteGroupTier,
  UpscaleBillingQuoteTier,
  UpscaleImageSource,
  UpscaleVideoSource,
  VideoUpscaleCapabilityOptions,
  VideoUpscaleModelOption,
} from './types';

function buildTieredVideoQuoteFixture(rates: Record<string, number>): UpscaleBillingQuote {
  const specs: { key: string; res: string; fpsTier: string }[] = [
    { key: '720p_30', res: '720p', fpsTier: 'lte30' },
    { key: '720p_60', res: '720p', fpsTier: '30_60' },
    { key: '720p_120', res: '720p', fpsTier: '60_120' },
    { key: '1080p_30', res: '1080p', fpsTier: 'lte30' },
    { key: '1080p_60', res: '1080p', fpsTier: '30_60' },
    { key: '1080p_120', res: '1080p', fpsTier: '60_120' },
    { key: '2k_30', res: '2k', fpsTier: 'lte30' },
    { key: '2k_60', res: '2k', fpsTier: '30_60' },
    { key: '2k_120', res: '2k', fpsTier: '60_120' },
    { key: '4k_30', res: '4k', fpsTier: 'lte30' },
    { key: '4k_60', res: '4k', fpsTier: '30_60' },
    { key: '4k_120', res: '4k', fpsTier: '60_120' },
  ];
  return {
    kind: 'tiered',
    unit: 'second',
    quantity_field: 'seconds',
    dimensions: ['fps_tier', 'resolution'],
    tiers: specs.map(({ key, res, fpsTier }) => ({
      tier: key,
      when: { resolution: res, fps_tier: fpsTier },
      base_usd: rates[key],
    })),
    groups: {
      default: {
        ratio: 1,
        tiers: specs.map(({ key, res, fpsTier }) => ({
          tier: key,
          when: { resolution: res, fps_tier: fpsTier },
          unit_usd: rates[key],
        })),
      },
    },
  };
}

export const VIDEO_UPSCALE_MODEL_LABELS: Record<string, string> = {
  'volc-video-upscale-gen': '细节精修',
  'volc-video-upscale-standard': '标准高清',
  'volc-video-upscale-fast': '快速高清',
};

export const VIDEO_UPSCALE_MODEL_LABELS_EN: Record<string, string> = {
  'volc-video-upscale-gen': 'Detail',
  'volc-video-upscale-standard': 'Standard',
  'volc-video-upscale-fast': 'Fast',
};

export const IMAGE_UPSCALE_MODEL_LABELS: Record<string, string> = {
  'nano-banana-3': '细节精修',
  'volc-image-upscale': '快速高清',
};

export const IMAGE_UPSCALE_MODEL_LABELS_EN: Record<string, string> = {
  'nano-banana-3': 'Detail',
  'volc-image-upscale': 'Fast',
};

export const VIDEO_UPSCALE_SCENE_LABELS: Record<string, string> = {
  common: '通用',
  ugc: '日常随拍',
  short_series: '短剧',
  aigc: 'AI 视频',
  old_film: '老电影',
};

export const VIDEO_UPSCALE_SCENE_LABELS_EN: Record<string, string> = {
  common: 'General',
  ugc: 'Daily Clip',
  short_series: 'Short Drama',
  aigc: 'AI Video',
  old_film: 'Vintage',
};

export const VIDEO_UPSCALE_STYLE_LABELS: Record<string, string> = {
  hd: '高清',
  natural: '自然',
};

export const VIDEO_UPSCALE_STYLE_LABELS_EN: Record<string, string> = {
  hd: 'Crisp HD',
  natural: 'Natural',
};

export const VIDEO_UPSCALE_BITRATE_LABELS: Record<string, string> = {
  low: '省空间',
  medium: '均衡',
  high: '高画质',
};

export const VIDEO_UPSCALE_BITRATE_LABELS_EN: Record<string, string> = {
  low: 'Compact',
  medium: 'Balanced',
  high: 'High',
};

export function getVideoUpscaleModelOptionLabel(id: string, locale: AppLocale = 'zh-CN'): string {
  const table = locale === 'en' ? VIDEO_UPSCALE_MODEL_LABELS_EN : VIDEO_UPSCALE_MODEL_LABELS;
  return table[id] ?? id;
}

export function getImageUpscaleModelOptionLabel(id: string, locale: AppLocale = 'zh-CN'): string {
  const table = locale === 'en' ? IMAGE_UPSCALE_MODEL_LABELS_EN : IMAGE_UPSCALE_MODEL_LABELS;
  return table[id] ?? id;
}

export function getVideoUpscaleSceneLabel(scene: string, locale: AppLocale = 'zh-CN'): string {
  const table = locale === 'en' ? VIDEO_UPSCALE_SCENE_LABELS_EN : VIDEO_UPSCALE_SCENE_LABELS;
  return table[scene] ?? scene;
}

export function getVideoUpscaleStyleLabel(style: string, locale: AppLocale = 'zh-CN'): string {
  const table = locale === 'en' ? VIDEO_UPSCALE_STYLE_LABELS_EN : VIDEO_UPSCALE_STYLE_LABELS;
  return table[style] ?? style;
}

export function getVideoUpscaleBitrateLabel(level: string, locale: AppLocale = 'zh-CN'): string {
  const table = locale === 'en' ? VIDEO_UPSCALE_BITRATE_LABELS_EN : VIDEO_UPSCALE_BITRATE_LABELS;
  return table[level] ?? level;
}

export const DEFAULT_VIDEO_UPSCALE_OPTIONS: VideoUpscaleCapabilityOptions = {
  defaultModel: 'volc-video-upscale-gen',
  maxInputBytes: 200 * 1024 * 1024,
  maxInputSeconds: 600,
  containers: ['mp4', 'mov', 'mkv', 'avi', 'ts', 'flv', 'wmv', 'm4v'],
  models: [
    {
      id: 'volc-video-upscale-gen',
      available: true,
      resolutions: ['720p', '1080p', '2k', '4k'],
      defaultResolution: '720p',
      supportsResolutionLimit: false,
      fpsMin: 15,
      fpsMax: 120,
      bitrateLevels: ['low', 'medium', 'high'],
      bitrateMinKbps: 10,
      bitrateMaxKbps: 150000,
      scenes: [],
      enhanceStyles: [],
      requireSdr: true,
      minShortEdge: 360,
      maxShortEdge: 1080,
      minLongEdge: 360,
      maxLongEdge: 1920,
      billingQuote: buildTieredVideoQuoteFixture({
        '720p_30': 0.006127,
        '720p_60': 0.012255,
        '720p_120': 0.02451,
        '1080p_30': 0.012255,
        '1080p_60': 0.02451,
        '1080p_120': 0.04902,
        '2k_30': 0.02451,
        '2k_60': 0.04902,
        '2k_120': 0.098039,
        '4k_30': 0.04902,
        '4k_60': 0.098039,
        '4k_120': 0.196078,
      }),
    },
    {
      id: 'volc-video-upscale-standard',
      available: true,
      resolutions: ['240p', '360p', '480p', '540p', '720p', '1080p', '2k', '4k'],
      defaultResolution: '1080p',
      supportsResolutionLimit: true,
      resolutionLimitMin: 128,
      resolutionLimitMax: 2160,
      fpsMin: 15,
      fpsMax: 120,
      bitrateLevels: ['low', 'medium', 'high'],
      bitrateMinKbps: 10,
      bitrateMaxKbps: 150000,
      scenes: ['common', 'ugc', 'short_series', 'aigc', 'old_film'],
      enhanceStyles: ['hd', 'natural'],
      requireSdr: false,
      minShortEdge: 360,
      maxShortEdge: 1440,
      minLongEdge: 360,
      maxLongEdge: 2560,
      billingQuote: buildTieredVideoQuoteFixture({
        '720p_30': 0.001838,
        '720p_60': 0.003676,
        '720p_120': 0.007353,
        '1080p_30': 0.003676,
        '1080p_60': 0.007353,
        '1080p_120': 0.014706,
        '2k_30': 0.007353,
        '2k_60': 0.014706,
        '2k_120': 0.029412,
        '4k_30': 0.014706,
        '4k_60': 0.029412,
        '4k_120': 0.058824,
      }),
    },
    {
      id: 'volc-video-upscale-fast',
      available: true,
      resolutions: ['240p', '360p', '480p', '540p', '720p', '1080p', '2k', '4k'],
      defaultResolution: '1080p',
      supportsResolutionLimit: true,
      resolutionLimitMin: 128,
      resolutionLimitMax: 2160,
      fpsMin: 15,
      fpsMax: 120,
      bitrateLevels: ['low', 'medium', 'high'],
      bitrateMinKbps: 10,
      bitrateMaxKbps: 150000,
      scenes: [],
      enhanceStyles: [],
      requireSdr: false,
      minShortEdge: 360,
      maxShortEdge: 1440,
      minLongEdge: 360,
      maxLongEdge: 2560,
      billingQuote: buildTieredVideoQuoteFixture({
        '720p_30': 0.00049,
        '720p_60': 0.00098,
        '720p_120': 0.001961,
        '1080p_30': 0.00098,
        '1080p_60': 0.001961,
        '1080p_120': 0.003922,
        '2k_30': 0.001961,
        '2k_60': 0.003922,
        '2k_120': 0.007843,
        '4k_30': 0.003922,
        '4k_60': 0.007843,
        '4k_120': 0.015686,
      }),
    },
  ],
};

export const DEFAULT_IMAGE_UPSCALE_OPTIONS: ImageUpscaleCapabilityOptions = {
  defaultModel: 'volc-image-upscale',
  models: [
    {
      id: 'volc-image-upscale',
      available: true,
      maxImages: 1,
      resolutions: [],
      outputFormats: [],
      formats: ['jpeg', 'png', 'bmp'],
      maxBytes: 5 * 1024 * 1024,
      scaleFactor: 2,
      minWidth: 50,
      maxWidth: 2128,
      minHeight: 50,
      maxHeight: 4064,
      billingQuote: {
        kind: 'linear',
        unit: 'image',
        quantity_field: 'image_count',
        base_usd: 0.006 / 6.8,
        groups: {
          default: {
            ratio: 1,
            unit_usd: 0.006 / 6.8,
          },
        },
      },
    },
    {
      id: 'nano-banana-3',
      available: true,
      maxImages: 14,
      resolutions: ['2K', '4K', '8K'],
      defaultResolution: '2K',
      outputFormats: ['png', 'jpeg'],
      formats: ['png', 'jpg', 'jpeg', 'webp'],
      maxBytes: 10 * 1024 * 1024,
    },
  ],
};

export function getVideoUpscaleModelLabel(id?: string): string {
  if (!id) return '超清视频';
  return VIDEO_UPSCALE_MODEL_LABELS[id] ?? id;
}

export function getImageUpscaleModelLabel(id?: string): string {
  if (!id) return '超清图片';
  return IMAGE_UPSCALE_MODEL_LABELS[id] ?? id;
}

export function isVideoTaskKind(kind?: TaskKind | string | null): boolean {
  return kind === 'video' || kind === 'video_upscale';
}

export function isImageTaskKind(kind?: TaskKind | string | null): boolean {
  return (
    kind === 'character' ||
    kind === 'styling' ||
    kind === 'multiview' ||
    kind === 'image_upscale'
  );
}

export function isUpscalableVideoTask(
  task:
    | Pick<InfluencerTask, 'task_id' | 'kind' | 'status' | 'video_uri' | 'storage_origin'>
    | null
    | undefined,
  dataMode: DataMode,
): boolean {
  if (isLocalImportedTask(task)) {
    return false;
  }
  if (!task || !isVideoTaskKind(task.kind) || task.status !== 'succeeded') {
    return false;
  }
  if (!task.task_id?.trim()) return false;
  if (dataMode === 'live') {
    const raw = typeof task.video_uri === 'string' ? task.video_uri.trim() : '';
    return raw.length > 0 && /^https?:\/\//i.test(raw);
  }
  return true;
}

export function isUpscalableImageTask(
  task:
    | Pick<InfluencerTask, 'task_id' | 'kind' | 'status' | 'image_uri' | 'storage_origin'>
    | null
    | undefined,
  dataMode: DataMode,
): boolean {
  if (isLocalImportedTask(task)) {
    return false;
  }
  if (!task || !isImageTaskKind(task.kind) || task.status !== 'succeeded') {
    return false;
  }
  if (!task.task_id?.trim()) return false;
  if (dataMode === 'live') {
    const raw = typeof task.image_uri === 'string' ? task.image_uri.trim() : '';
    return raw.length > 0 && /^https?:\/\//i.test(raw);
  }
  return task.image_uri !== undefined && task.image_uri !== null && task.image_uri !== '';
}

/**
 * Checks whether a work item (cloud task or locally imported video) can be selected in the video upscale picker.
 */
export function isSelectableUpscaleVideoWork(
  task: InfluencerTask | null | undefined,
  dataMode: DataMode,
): boolean {
  return (
    isUpscalableVideoTask(task, dataMode) ||
    (Boolean(task && isVideoTaskKind(task.kind)) && isLocalWorkMediaUpscalable(task, dataMode))
  );
}

/**
 * Checks whether a work item (cloud task or locally imported image) can be selected in the image upscale picker.
 */
export function isSelectableUpscaleImageWork(
  task: InfluencerTask | null | undefined,
  dataMode: DataMode,
): boolean {
  return (
    isUpscalableImageTask(task, dataMode) ||
    (Boolean(task && isImageTaskKind(task.kind)) && isLocalWorkMediaUpscalable(task, dataMode))
  );
}

/**
 * Builds the `UpscaleVideoSource` handoff for either a cloud video task or a locally imported video work.
 */
export function buildUpscaleVideoSourceFromTask(
  task: InfluencerTask,
  dataMode: DataMode,
): UpscaleVideoSource | null {
  if (isLocalImportedTask(task)) {
    if (!isVideoTaskKind(task.kind) || !isLocalWorkMediaUpscalable(task, dataMode)) {
      return null;
    }
    const rawUri = typeof task.video_uri === 'string' ? task.video_uri.trim() : '';
    if (dataMode === 'live' && !rawUri) {
      return null;
    }
    const resolvedUri = rawUri || `mock://local-work-${task.task_id}.mp4`;
    const ext = inferLocalWorkFileExtension('video', task.media_mime_type, resolvedUri);
    return {
      kind: 'local',
      uri: resolvedUri,
      fileName: `${task.title}.${ext}`,
      container: ext,
      durationSec: task.duration_sec,
      width: task.media_width,
      height: task.media_height,
      bytes: task.media_bytes,
      mimeType: task.media_mime_type,
      cover: task.image_uri,
      isMock: dataMode === 'mock' && !resolvedUri.startsWith('file://'),
    };
  }
  if (!isUpscalableVideoTask(task, dataMode)) {
    return null;
  }
  const playableCached =
    typeof task.cached_video_uri === 'string' &&
    task.cached_video_uri.trim().startsWith('file://')
      ? task.cached_video_uri.trim()
      : undefined;
  const rawRemote = typeof task.video_uri === 'string' ? task.video_uri.trim() : '';
  const hasRealVideo = Boolean(
    playableCached || /^https?:\/\//i.test(rawRemote) || rawRemote.startsWith('file://'),
  );
  return {
    kind: 'task',
    taskId: task.task_id,
    title: task.title,
    videoUri: playableCached ?? task.video_uri,
    cover: hasRealVideo ? undefined : task.image_uri,
    durationSec: task.duration_sec,
    isMock: dataMode === 'mock',
  };
}

/**
 * Builds the `UpscaleImageSource` handoff for either a cloud image task or a locally imported image work.
 */
export function buildUpscaleImageSourceFromTask(
  task: InfluencerTask,
  dataMode: DataMode,
): UpscaleImageSource | null {
  if (isLocalImportedTask(task)) {
    if (
      !isImageTaskKind(task.kind) ||
      !isLocalWorkMediaUpscalable(task, dataMode) ||
      task.image_uri === undefined ||
      task.image_uri === null
    ) {
      return null;
    }
    const ext = inferLocalWorkFileExtension(
      'image',
      task.media_mime_type,
      typeof task.image_uri === 'string' ? task.image_uri : undefined,
    );
    return {
      kind: 'local',
      items: [
        {
          id: task.task_id,
          uri: task.image_uri,
          fileName: `${task.title}.${ext}`,
          bytes: task.media_bytes,
          mimeType: task.media_mime_type,
          width: task.media_width,
          height: task.media_height,
          isMock: dataMode === 'mock' && typeof task.image_uri === 'number',
        },
      ],
    };
  }
  if (
    !isUpscalableImageTask(task, dataMode) ||
    task.image_uri === undefined ||
    task.image_uri === null
  ) {
    return null;
  }
  return {
    kind: 'task',
    taskId: task.task_id,
    title: task.title,
    imageUri: task.image_uri,
    isMock: dataMode === 'mock',
  };
}

function readNum(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

function readStrArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
}

function normalizeImageOutputFormats(raw: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of readStrArray(raw)) {
    const lower = item.trim().toLowerCase();
    const norm = lower === 'jpg' ? 'jpeg' : lower;
    if ((norm === 'png' || norm === 'jpeg') && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

function parseUpscaleBillingQuote(raw: unknown): UpscaleBillingQuote | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const kind = typeof obj.kind === 'string' ? obj.kind.trim().toLowerCase() : '';
  if (!kind || kind === 'dynamic') return undefined;

  const groupsRaw = obj.groups;
  const groups: Record<string, UpscaleBillingQuoteGroup> = {};
  if (groupsRaw && typeof groupsRaw === 'object' && !Array.isArray(groupsRaw)) {
    for (const [groupKey, groupVal] of Object.entries(groupsRaw as Record<string, unknown>)) {
      if (!groupVal || typeof groupVal !== 'object') continue;
      const gObj = groupVal as Record<string, unknown>;
      const ratio = readNum(gObj.ratio);
      if (ratio === undefined || ratio < 0) continue;
      const unitUsd = readNum(gObj.unit_usd);
      const parsedTiers: UpscaleBillingQuoteGroupTier[] = [];
      if (Array.isArray(gObj.tiers)) {
        for (const t of gObj.tiers) {
          if (!t || typeof t !== 'object') continue;
          const tObj = t as Record<string, unknown>;
          const tUnit = readNum(tObj.unit_usd);
          const when =
            tObj.when && typeof tObj.when === 'object' && !Array.isArray(tObj.when)
              ? (tObj.when as Record<string, unknown>)
              : {};
          if (tUnit === undefined || tUnit < 0) continue;
          parsedTiers.push({
            ...(typeof tObj.tier === 'string' && tObj.tier ? { tier: tObj.tier } : {}),
            when,
            unit_usd: tUnit,
          });
        }
      }
      groups[groupKey] = {
        ratio,
        ...(unitUsd !== undefined && unitUsd >= 0 ? { unit_usd: unitUsd } : {}),
        ...(parsedTiers.length > 0 ? { tiers: parsedTiers } : {}),
      };
    }
  }

  const topTiers: UpscaleBillingQuoteTier[] = [];
  if (Array.isArray(obj.tiers)) {
    for (const t of obj.tiers) {
      if (!t || typeof t !== 'object') continue;
      const tObj = t as Record<string, unknown>;
      const base = readNum(tObj.base_usd);
      const when =
        tObj.when && typeof tObj.when === 'object' && !Array.isArray(tObj.when)
          ? (tObj.when as Record<string, unknown>)
          : {};
      if (base === undefined || base < 0) continue;
      topTiers.push({
        ...(typeof tObj.tier === 'string' && tObj.tier ? { tier: tObj.tier } : {}),
        when,
        base_usd: base,
      });
    }
  }

  const baseUsd = readNum(obj.base_usd);
  return {
    kind,
    ...(typeof obj.unit === 'string' && obj.unit ? { unit: obj.unit } : {}),
    ...(typeof obj.quantity_field === 'string' && obj.quantity_field
      ? { quantity_field: obj.quantity_field }
      : {}),
    ...(baseUsd !== undefined && baseUsd >= 0 ? { base_usd: baseUsd } : {}),
    ...(Array.isArray(obj.dimensions) ? { dimensions: readStrArray(obj.dimensions) } : {}),
    ...(topTiers.length > 0 ? { tiers: topTiers } : {}),
    groups,
  };
}

export function parseUpscaleCapabilities(
  optionsPayload: Record<string, unknown> | null | undefined,
): {
  videoUpscaleAvailable?: boolean;
  imageUpscaleAvailable?: boolean;
  videoUpscale?: VideoUpscaleCapabilityOptions;
  imageUpscale?: ImageUpscaleCapabilityOptions;
} {
  if (!optionsPayload || typeof optionsPayload !== 'object') {
    return {};
  }

  const availability =
    optionsPayload.availability && typeof optionsPayload.availability === 'object'
      ? (optionsPayload.availability as Record<string, unknown>)
      : null;

  const videoUpscaleAvailable =
    availability && typeof availability.video_upscale === 'boolean'
      ? availability.video_upscale
      : undefined;
  const imageUpscaleAvailable =
    availability && typeof availability.image_upscale === 'boolean'
      ? availability.image_upscale
      : undefined;

  const upscaleObj =
    optionsPayload.upscale && typeof optionsPayload.upscale === 'object'
      ? (optionsPayload.upscale as Record<string, unknown>)
      : null;

  let videoUpscale: VideoUpscaleCapabilityOptions | undefined;
  const rawVideo =
    upscaleObj?.video && typeof upscaleObj.video === 'object'
      ? (upscaleObj.video as Record<string, unknown>)
      : null;
  if (rawVideo) {
    const rawModels = Array.isArray(rawVideo.models) ? rawVideo.models : [];
    const models: VideoUpscaleModelOption[] = [];
    for (const row of rawModels) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
      const id = fromCnWireModelId(rawId);
      if (!id) continue;
      const fallback = DEFAULT_VIDEO_UPSCALE_OPTIONS.models.find((m) => m.id === id);
      const resolutions = readStrArray(obj.resolutions);
      const bitrateLevels = readStrArray(obj.bitrate_levels);
      const billingQuote = parseUpscaleBillingQuote(obj.billing_quote);
      models.push({
        id,
        available: typeof obj.available === 'boolean' ? obj.available : false,
        resolutions: resolutions.length > 0 ? resolutions : (fallback?.resolutions ?? ['720p', '1080p', '2k', '4k']),
        defaultResolution:
          typeof obj.default_resolution === 'string' && obj.default_resolution
            ? obj.default_resolution
            : fallback?.defaultResolution,
        supportsResolutionLimit:
          typeof obj.supports_resolution_limit === 'boolean'
            ? obj.supports_resolution_limit
            : (fallback?.supportsResolutionLimit ?? false),
        resolutionLimitMin: readNum(obj.resolution_limit_min) ?? fallback?.resolutionLimitMin,
        resolutionLimitMax: readNum(obj.resolution_limit_max) ?? fallback?.resolutionLimitMax,
        fpsMin: readNum(obj.fps_min) ?? fallback?.fpsMin ?? 15,
        fpsMax: readNum(obj.fps_max) ?? fallback?.fpsMax ?? 120,
        bitrateLevels: bitrateLevels.length > 0 ? bitrateLevels : (fallback?.bitrateLevels ?? ['low', 'medium', 'high']),
        bitrateMinKbps: readNum(obj.bitrate_min_kbps) ?? fallback?.bitrateMinKbps ?? 10,
        bitrateMaxKbps: readNum(obj.bitrate_max_kbps) ?? fallback?.bitrateMaxKbps ?? 150000,
        scenes: readStrArray(obj.scenes),
        enhanceStyles: readStrArray(obj.enhance_styles),
        requireSdr: typeof obj.require_sdr === 'boolean' ? obj.require_sdr : (fallback?.requireSdr ?? false),
        minShortEdge: readNum(obj.min_short_edge) ?? fallback?.minShortEdge,
        maxShortEdge: readNum(obj.max_short_edge) ?? fallback?.maxShortEdge,
        minLongEdge: readNum(obj.min_long_edge) ?? fallback?.minLongEdge,
        maxLongEdge: readNum(obj.max_long_edge) ?? fallback?.maxLongEdge,
        ...(billingQuote ? { billingQuote } : {}),
      });
    }
    const containers = readStrArray(rawVideo.containers);
    videoUpscale = {
      defaultModel:
        typeof rawVideo.default_model === 'string' && rawVideo.default_model
          ? fromCnWireModelId(rawVideo.default_model)
          : DEFAULT_VIDEO_UPSCALE_OPTIONS.defaultModel,
      maxInputBytes: readNum(rawVideo.max_input_bytes) ?? DEFAULT_VIDEO_UPSCALE_OPTIONS.maxInputBytes,
      maxInputSeconds: readNum(rawVideo.max_input_seconds) ?? DEFAULT_VIDEO_UPSCALE_OPTIONS.maxInputSeconds,
      containers: containers.length > 0 ? containers : DEFAULT_VIDEO_UPSCALE_OPTIONS.containers,
      models: models.length > 0 ? models : DEFAULT_VIDEO_UPSCALE_OPTIONS.models.map((m) => ({ ...m, available: false })),
    };
  }

  let imageUpscale: ImageUpscaleCapabilityOptions | undefined;
  const rawImage =
    upscaleObj?.image && typeof upscaleObj.image === 'object'
      ? (upscaleObj.image as Record<string, unknown>)
      : null;
  if (rawImage) {
    const rawModels = Array.isArray(rawImage.models) ? rawImage.models : [];
    const models: ImageUpscaleModelOption[] = [];
    for (const row of rawModels) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
      const id = fromCnWireModelId(rawId);
      if (!id) continue;
      const fallback = DEFAULT_IMAGE_UPSCALE_OPTIONS.models.find((m) => m.id === id);
      const resolutions = readStrArray(obj.resolutions);
      const outputFormats = normalizeImageOutputFormats(obj.output_formats);
      const formats = readStrArray(obj.formats).map((f) => f.toLowerCase());
      const billingQuote = parseUpscaleBillingQuote(obj.billing_quote);
      models.push({
        id,
        available: typeof obj.available === 'boolean' ? obj.available : false,
        maxImages: readNum(obj.max_images) ?? fallback?.maxImages ?? 1,
        resolutions: resolutions.length > 0 ? resolutions : (fallback?.resolutions ?? []),
        defaultResolution:
          typeof obj.default_resolution === 'string' && obj.default_resolution
            ? obj.default_resolution
            : fallback?.defaultResolution,
        outputFormats: outputFormats.length > 0 ? outputFormats : (fallback?.outputFormats ?? []),
        formats: formats.length > 0 ? formats : (fallback?.formats ?? ['png', 'jpeg', 'webp']),
        maxBytes: readNum(obj.max_bytes) ?? fallback?.maxBytes ?? 10 * 1024 * 1024,
        scaleFactor: readNum(obj.scale_factor) ?? fallback?.scaleFactor,
        minWidth: readNum(obj.min_width) ?? fallback?.minWidth,
        maxWidth: readNum(obj.max_width) ?? fallback?.maxWidth,
        minHeight: readNum(obj.min_height) ?? fallback?.minHeight,
        maxHeight: readNum(obj.max_height) ?? fallback?.maxHeight,
        ...(billingQuote ? { billingQuote } : {}),
      });
    }
    imageUpscale = {
      defaultModel:
        typeof rawImage.default_model === 'string' && rawImage.default_model
          ? fromCnWireModelId(rawImage.default_model)
          : DEFAULT_IMAGE_UPSCALE_OPTIONS.defaultModel,
      models: models.length > 0 ? models : DEFAULT_IMAGE_UPSCALE_OPTIONS.models.map((m) => ({ ...m, available: false })),
    };
  }

  return {
    ...(videoUpscaleAvailable !== undefined ? { videoUpscaleAvailable } : {}),
    ...(imageUpscaleAvailable !== undefined ? { imageUpscaleAvailable } : {}),
    ...(videoUpscale ? { videoUpscale } : {}),
    ...(imageUpscale ? { imageUpscale } : {}),
  };
}

export function resolveActiveVideoUpscaleModel(
  models: readonly VideoUpscaleModelOption[],
  preferredId?: string,
  defaultId?: string,
): VideoUpscaleModelOption {
  const preferred = preferredId ? models.find((m) => m.id === preferredId) : undefined;
  if (preferred?.available) return preferred;
  const def = defaultId ? models.find((m) => m.id === defaultId) : undefined;
  if (def?.available) return def;
  const firstAvail = models.find((m) => m.available);
  return firstAvail ?? preferred ?? def ?? models[0] ?? DEFAULT_VIDEO_UPSCALE_OPTIONS.models[0];
}

export function resolveActiveImageUpscaleModel(
  models: readonly ImageUpscaleModelOption[],
  preferredId?: string,
  defaultId?: string,
): ImageUpscaleModelOption {
  const preferred = preferredId ? models.find((m) => m.id === preferredId) : undefined;
  if (preferred?.available) return preferred;
  const def = defaultId ? models.find((m) => m.id === defaultId) : undefined;
  if (def?.available) return def;
  const firstAvail = models.find((m) => m.available);
  return firstAvail ?? preferred ?? def ?? models[0] ?? DEFAULT_IMAGE_UPSCALE_OPTIONS.models[0];
}

export interface VideoUpscaleFormState {
  modelId: string;
  resolution: string;
  resolutionLimit: string;
  fps: string;
  bitrateLevel: string;
  bitrate: string;
  scene: string;
  enhanceStyle: string;
}

export function resolveRecommendedVideoUpscaleDefaults(
  source: Pick<UpscaleVideoSource, 'kind'> | null | undefined,
  model: Pick<VideoUpscaleModelOption, 'scenes' | 'enhanceStyles'>,
): { scene: string; enhanceStyle: string } {
  let scene = '';
  if (source?.kind === 'task' && model.scenes.includes('aigc')) {
    scene = 'aigc';
  } else if (source?.kind === 'local' && model.scenes.includes('ugc')) {
    scene = 'ugc';
  }
  const enhanceStyle = model.enhanceStyles.includes('natural') ? 'natural' : '';
  return { scene, enhanceStyle };
}

export function applyRecommendedVideoUpscaleDefaults(
  form: VideoUpscaleFormState,
  source: Pick<UpscaleVideoSource, 'kind'> | null | undefined,
  model: VideoUpscaleModelOption,
): VideoUpscaleFormState {
  const coerced = coerceVideoUpscaleForm(form, model);
  const rec = resolveRecommendedVideoUpscaleDefaults(source, model);
  return {
    ...coerced,
    scene: coerced.scene || rec.scene,
    enhanceStyle: coerced.enhanceStyle || rec.enhanceStyle,
  };
}

export function coerceVideoUpscaleForm(
  form: VideoUpscaleFormState,
  model: VideoUpscaleModelOption,
): VideoUpscaleFormState {
  const resolutionLimit = model.supportsResolutionLimit ? form.resolutionLimit : '';
  const hasLimit = resolutionLimit.trim().length > 0;
  let resolution = form.resolution;
  if (!hasLimit) {
    if (!model.resolutions.includes(resolution)) {
      resolution = model.defaultResolution ?? model.resolutions[0] ?? '720p';
    }
  } else if (resolution && !model.resolutions.includes(resolution)) {
    resolution = '';
  }
  const bitrateLevel = model.bitrateLevels.includes(form.bitrateLevel) ? form.bitrateLevel : '';
  const scene = model.scenes.includes(form.scene) ? form.scene : '';
  const enhanceStyle = model.enhanceStyles.includes(form.enhanceStyle) ? form.enhanceStyle : '';
  return {
    modelId: model.id,
    resolution,
    resolutionLimit,
    fps: form.fps,
    bitrateLevel,
    bitrate: form.bitrate,
    scene,
    enhanceStyle,
  };
}

export interface ImageUpscaleFormState {
  modelId: string;
  resolution: string;
  outputFormat: string;
}

export function coerceImageUpscaleForm(
  form: ImageUpscaleFormState,
  model: ImageUpscaleModelOption,
): ImageUpscaleFormState {
  const resolution =
    model.resolutions.length > 0
      ? model.resolutions.includes(form.resolution)
        ? form.resolution
        : (model.defaultResolution ?? model.resolutions[0] ?? '')
      : '';
  const outputFormat =
    model.outputFormats.length > 0
      ? model.outputFormats.includes(form.outputFormat)
        ? form.outputFormat
        : (model.outputFormats[0] ?? '')
      : '';
  return {
    modelId: model.id,
    resolution,
    outputFormat,
  };
}

export function extractFileExtension(fileNameOrUri: string): string {
  const clean = fileNameOrUri.split('?')[0].split('#')[0];
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx < 0) return '';
  return clean.slice(dotIdx + 1).trim().toLowerCase();
}

export function validateUpscaleVideoCandidate(
  input: {
    fileNameOrUri: string;
    mimeType?: string;
    bytes?: number;
    durationSec?: number;
    width?: number;
    height?: number;
  },
  options: VideoUpscaleCapabilityOptions,
  activeModel: VideoUpscaleModelOption,
  locale: AppLocale = 'zh-CN',
): { ok: true } | { ok: false; reason: string } {
  const isEn = locale === 'en';
  const ext = extractFileExtension(input.fileNameOrUri);
  const allowedContainers = options.containers.map((c) => c.toLowerCase());
  const mime = (input.mimeType ?? '').toLowerCase();
  const mimeContainer =
    mime === 'video/quicktime'
      ? 'mov'
      : mime === 'video/mp4'
        ? 'mp4'
        : mime === 'video/x-matroska'
          ? 'mkv'
          : mime === 'video/x-msvideo'
            ? 'avi'
            : mime === 'video/mp2t'
              ? 'ts'
              : mime === 'video/x-flv'
                ? 'flv'
                : mime === 'video/x-ms-wmv'
                  ? 'wmv'
                  : mime === 'video/x-m4v'
                    ? 'm4v'
                    : '';
  const resolvedExt = ext || mimeContainer;
  if (!resolvedExt || !allowedContainers.includes(resolvedExt)) {
    const allowedText = options.containers.map((c) => c.toUpperCase()).join(' / ');
    return {
      ok: false,
      reason: isEn
        ? `Unsupported video format. Choose ${allowedText}.`
        : `不支持该视频格式，请选择 ${allowedText}`,
    };
  }

  if (input.bytes !== undefined) {
    if (!Number.isFinite(input.bytes) || input.bytes <= 0) {
      return {
        ok: false,
        reason: isEn ? 'The selected video file is empty. Please choose another.' : '所选视频文件为空，请重新选择',
      };
    }
    if (options.maxInputBytes > 0 && input.bytes > options.maxInputBytes) {
      const mb = Math.max(1, Math.round(options.maxInputBytes / (1024 * 1024)));
      return {
        ok: false,
        reason: isEn ? `Video must be ${mb} MB or smaller` : `视频大小不能超过 ${mb} MB`,
      };
    }
  }

  if (
    input.durationSec !== undefined &&
    Number.isFinite(input.durationSec) &&
    input.durationSec > 0 &&
    options.maxInputSeconds > 0 &&
    input.durationSec > options.maxInputSeconds
  ) {
    return {
      ok: false,
      reason: isEn
        ? `Video must be ${options.maxInputSeconds} seconds or shorter`
        : `视频时长不能超过 ${options.maxInputSeconds} 秒`,
    };
  }

  if (
    input.width !== undefined &&
    input.height !== undefined &&
    Number.isFinite(input.width) &&
    Number.isFinite(input.height) &&
    input.width > 0 &&
    input.height > 0
  ) {
    const shortEdge = Math.min(input.width, input.height);
    const longEdge = Math.max(input.width, input.height);
    if (
      (activeModel.minShortEdge !== undefined && shortEdge < activeModel.minShortEdge) ||
      (activeModel.maxShortEdge !== undefined && shortEdge > activeModel.maxShortEdge) ||
      (activeModel.minLongEdge !== undefined && longEdge < activeModel.minLongEdge) ||
      (activeModel.maxLongEdge !== undefined && longEdge > activeModel.maxLongEdge)
    ) {
      const minS = activeModel.minShortEdge ?? 360;
      const maxS = activeModel.maxShortEdge ?? 1440;
      const minL = activeModel.minLongEdge ?? 360;
      const maxL = activeModel.maxLongEdge ?? 2560;
      return {
        ok: false,
        reason: isEn
          ? `${getVideoUpscaleModelOptionLabel(activeModel.id, 'en')} supports short edge ${minS}-${maxS}px and long edge ${minL}-${maxL}px`
          : `${getVideoUpscaleModelLabel(activeModel.id)}支持原片短边 ${minS}–${maxS}px、长边 ${minL}–${maxL}px`,
      };
    }
  }

  return { ok: true };
}

export function validateUpscaleImageCandidate(
  input: {
    fileNameOrUri: string;
    mimeType?: string;
    bytes?: number;
    width?: number;
    height?: number;
  },
  activeModel: ImageUpscaleModelOption,
  locale: AppLocale = 'zh-CN',
): { ok: true } | { ok: false; reason: string } {
  const isEn = locale === 'en';
  const ext = extractFileExtension(input.fileNameOrUri);
  const mime = (input.mimeType ?? '').split(';')[0].trim().toLowerCase();
  const normalizedExt =
    ext === 'jpg' || ext === 'jpeg' || mime === 'image/jpeg' || mime === 'image/jpg'
      ? 'jpeg'
      : ext === 'png' || mime === 'image/png'
        ? 'png'
        : ext === 'webp' || mime === 'image/webp'
          ? 'webp'
          : ext === 'bmp' || mime === 'image/bmp'
            ? 'bmp'
            : ext;

  const allowedFormats = activeModel.formats.map((f) => (f.toLowerCase() === 'jpg' ? 'jpeg' : f.toLowerCase()));
  if (!normalizedExt || !allowedFormats.includes(normalizedExt)) {
    return {
      ok: false,
      reason: isEn
        ? activeModel.id === 'volc-image-upscale'
          ? `${getImageUpscaleModelOptionLabel('volc-image-upscale', 'en')} supports PNG, JPEG, or BMP images only`
          : 'Supports PNG, JPEG, or WebP images only'
        : activeModel.id === 'volc-image-upscale'
          ? `${getImageUpscaleModelLabel('volc-image-upscale')}仅支持 PNG、JPEG 或 BMP 格式图片`
          : '仅支持 PNG、JPEG 或 WebP 格式图片',
    };
  }

  if (input.bytes !== undefined) {
    if (!Number.isFinite(input.bytes) || input.bytes <= 0) {
      return {
        ok: false,
        reason: isEn ? 'The selected image file is empty. Please choose another.' : '所选图片文件为空，请重新选择',
      };
    }
    if (activeModel.maxBytes > 0 && input.bytes > activeModel.maxBytes) {
      const mb = Math.max(1, Math.round(activeModel.maxBytes / (1024 * 1024)));
      return {
        ok: false,
        reason: isEn ? `Each image must be ${mb} MB or smaller` : `单张图片不能超过 ${mb} MB`,
      };
    }
  }

  if (
    input.width !== undefined &&
    input.height !== undefined &&
    Number.isFinite(input.width) &&
    Number.isFinite(input.height) &&
    input.width > 0 &&
    input.height > 0
  ) {
    if (
      (activeModel.minWidth !== undefined && input.width < activeModel.minWidth) ||
      (activeModel.maxWidth !== undefined && input.width > activeModel.maxWidth) ||
      (activeModel.minHeight !== undefined && input.height < activeModel.minHeight) ||
      (activeModel.maxHeight !== undefined && input.height > activeModel.maxHeight)
    ) {
      const minW = activeModel.minWidth ?? 50;
      const maxW = activeModel.maxWidth ?? 2128;
      const minH = activeModel.minHeight ?? 50;
      const maxH = activeModel.maxHeight ?? 4064;
      return {
        ok: false,
        reason: isEn
          ? `Image dimensions must be within ${minW}-${maxW} x ${minH}-${maxH} px`
          : `图片尺寸需在 ${minW}–${maxW} × ${minH}–${maxH} 像素内`,
      };
    }
  }

  return { ok: true };
}

export interface CompiledVideoUpscalePayload {
  media_type: 'video';
  model: string;
  source_task_id?: string;
  video_url?: string;
  resolution?: string;
  resolution_limit?: number;
  fps?: number;
  bitrate_level?: string;
  bitrate?: number;
  scene?: string;
  enhance_style?: string;
}

export type VideoUpscaleFieldErrorKey = 'resolutionLimit' | 'fps' | 'bitrate';

function parseStrictInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^-?\d+$/.test(trimmed)) return Number.NaN;
  return Number.parseInt(trimmed, 10);
}

function parseStrictFloat(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number.NaN;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : Number.NaN;
}

export function compileVideoUpscaleRequest(params: {
  sourceTaskId?: string;
  videoUrl?: string;
  model: VideoUpscaleModelOption;
  form: VideoUpscaleFormState;
  locale?: AppLocale;
}):
  | { ok: true; payload: CompiledVideoUpscalePayload }
  | { ok: false; message: string; fieldErrors: Partial<Record<VideoUpscaleFieldErrorKey, string>> } {
  const isEn = params.locale === 'en';
  const sourceTaskId = params.sourceTaskId?.trim() || undefined;
  const videoUrl = params.videoUrl?.trim() || undefined;
  if (Boolean(sourceTaskId) === Boolean(videoUrl)) {
    return {
      ok: false,
      message:
        sourceTaskId && videoUrl
          ? isEn
            ? 'Conflicting video source. Please choose again.'
            : '原片来源冲突，请重新选择'
          : isEn
            ? 'Add a source video to enhance first'
            : '请先添加需要提升画质的原片视频',
      fieldErrors: {},
    };
  }

  const { model, form } = params;
  const fieldErrors: Partial<Record<VideoUpscaleFieldErrorKey, string>> = {};

  const payload: CompiledVideoUpscalePayload = {
    media_type: 'video',
    model: model.id,
    ...(sourceTaskId ? { source_task_id: sourceTaskId } : { video_url: videoUrl }),
  };

  const limitRaw = form.resolutionLimit.trim();
  if (limitRaw !== '') {
    if (!model.supportsResolutionLimit) {
      fieldErrors.resolutionLimit = isEn
        ? 'Custom short edge is not supported in this mode'
        : '当前模式不支持自定义短边';
    } else {
      const parsedLimit = parseStrictInt(limitRaw);
      const minLim = model.resolutionLimitMin ?? 128;
      const maxLim = model.resolutionLimitMax ?? 2160;
      if (parsedLimit === null || Number.isNaN(parsedLimit) || parsedLimit < minLim || parsedLimit > maxLim) {
        fieldErrors.resolutionLimit = isEn
          ? `Short edge must be between ${minLim} and ${maxLim} px`
          : `自定义短边需为 ${minLim} 至 ${maxLim} 像素`;
      } else {
        payload.resolution_limit = parsedLimit;
      }
    }
  } else if (form.resolution.trim() !== '') {
    const res = form.resolution.trim().toLowerCase();
    if (!model.resolutions.includes(res)) {
      return {
        ok: false,
        message: isEn ? 'Selected resolution is not supported in this mode' : '当前画质模式不支持所选清晰度',
        fieldErrors,
      };
    }
    payload.resolution = res;
  }

  const fpsRaw = form.fps.trim();
  if (fpsRaw !== '') {
    const parsedFps = parseStrictFloat(fpsRaw);
    if (
      parsedFps === null ||
      Number.isNaN(parsedFps) ||
      parsedFps < model.fpsMin ||
      parsedFps > model.fpsMax
    ) {
      fieldErrors.fps = isEn
        ? `Frame rate must be between ${model.fpsMin} and ${model.fpsMax} fps`
        : `画面帧率需在 ${model.fpsMin} 至 ${model.fpsMax} 之间`;
    } else {
      payload.fps = parsedFps;
    }
  }

  const bitrateLevel = form.bitrateLevel.trim().toLowerCase();
  if (bitrateLevel !== '') {
    if (!model.bitrateLevels.includes(bitrateLevel)) {
      return {
        ok: false,
        message: isEn ? 'Selected quality preset is not supported' : '不支持所选画质档位',
        fieldErrors,
      };
    }
    payload.bitrate_level = bitrateLevel;
  }

  const bitrateRaw = form.bitrate.trim();
  if (bitrateRaw !== '') {
    const parsedBitrate = parseStrictInt(bitrateRaw);
    if (
      parsedBitrate === null ||
      Number.isNaN(parsedBitrate) ||
      parsedBitrate < model.bitrateMinKbps ||
      parsedBitrate > model.bitrateMaxKbps
    ) {
      fieldErrors.bitrate = isEn
        ? `Bitrate must be between ${model.bitrateMinKbps} and ${model.bitrateMaxKbps} kbps`
        : `自定义码率需在 ${model.bitrateMinKbps} 至 ${model.bitrateMaxKbps} kbps 之间`;
    } else {
      payload.bitrate = parsedBitrate;
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    const firstMsg =
      fieldErrors.resolutionLimit ??
      fieldErrors.fps ??
      fieldErrors.bitrate ??
      (isEn ? 'Check your enhancement settings' : '请检查参数设置');
    return {
      ok: false,
      message: firstMsg,
      fieldErrors,
    };
  }

  const scene = form.scene.trim().toLowerCase();
  if (scene !== '' && model.scenes.includes(scene)) {
    payload.scene = scene;
  }

  const enhanceStyle = form.enhanceStyle.trim().toLowerCase();
  if (enhanceStyle !== '' && model.enhanceStyles.includes(enhanceStyle)) {
    payload.enhance_style = enhanceStyle;
  }

  return { ok: true, payload };
}

export interface CompiledImageUpscalePayload {
  media_type: 'image';
  model: string;
  source_task_id?: string;
  image_url?: string;
  image_urls?: string[];
  resolution?: string;
  output_format?: string;
}

export function compileImageUpscaleRequest(params: {
  sourceTaskId?: string;
  imageUrls?: readonly string[];
  model: ImageUpscaleModelOption;
  form: ImageUpscaleFormState;
  locale?: AppLocale;
}): { ok: true; payload: CompiledImageUpscalePayload } | { ok: false; message: string } {
  const isEn = params.locale === 'en';
  const sourceTaskId = params.sourceTaskId?.trim() || undefined;
  const cleanedUrls = (params.imageUrls ?? []).map((u) => u.trim()).filter(Boolean);

  if (sourceTaskId && cleanedUrls.length > 0) {
    return {
      ok: false,
      message: isEn ? 'Conflicting image source. Please choose again.' : '原图来源冲突，请重新选择',
    };
  }
  if (!sourceTaskId && cleanedUrls.length === 0) {
    return {
      ok: false,
      message: isEn ? 'Add a source image to enhance first' : '请先添加需要提升画质的原图',
    };
  }

  const { model, form } = params;
  if (cleanedUrls.length > model.maxImages) {
    return {
      ok: false,
      message: isEn
        ? model.maxImages <= 1
          ? `${getImageUpscaleModelOptionLabel(model.id, 'en')} supports 1 image per run`
          : `Select up to ${model.maxImages} images at once`
        : model.maxImages <= 1
          ? `${getImageUpscaleModelLabel(model.id)}每次仅支持 1 张图片`
          : `最多一次选择 ${model.maxImages} 张图片`,
    };
  }

  const payload: CompiledImageUpscalePayload = {
    media_type: 'image',
    model: model.id,
    ...(sourceTaskId
      ? { source_task_id: sourceTaskId }
      : cleanedUrls.length === 1
        ? { image_url: cleanedUrls[0] }
        : { image_urls: cleanedUrls }),
  };

  if (model.id !== 'volc-image-upscale') {
    const res = form.resolution.trim().toUpperCase();
    if (res && model.resolutions.length > 0) {
      if (!model.resolutions.includes(res)) {
        return {
          ok: false,
          message: isEn ? 'Selected resolution is not supported in this mode' : '当前画质模式不支持所选清晰度',
        };
      }
      payload.resolution = res;
    }

    const fmtRaw = form.outputFormat.trim().toLowerCase();
    const fmt = fmtRaw === 'jpg' ? 'jpeg' : fmtRaw;
    if (fmt && model.outputFormats.length > 0) {
      if (!model.outputFormats.includes(fmt)) {
        return {
          ok: false,
          message: isEn ? 'Selected output format is not supported in this mode' : '当前画质模式不支持所选图片格式',
        };
      }
      payload.output_format = fmt;
    }
  }

  return { ok: true, payload };
}

export function getUpscaleVideoSourceLabel(source: UpscaleVideoSource | null): string {
  if (!source) return '';
  return source.kind === 'task' ? source.title : source.fileName;
}

export function getUpscaleImageSourceCount(source: UpscaleImageSource | null): number {
  if (!source) return 0;
  return source.kind === 'task' ? 1 : source.items.length;
}

export function shouldRefreshUpscaleCapabilitiesOnFocus(
  available: boolean | null | undefined,
  hasOptions: boolean,
): boolean {
  return available !== true || !hasOptions;
}

export function formatUpscaleCredits(credits: number): string {
  if (!Number.isFinite(credits) || credits < 0) return '0';
  const abs = Math.abs(credits);
  const maxFractionDigits = abs > 0 && abs < 1 ? 4 : abs < 100 ? 2 : 0;
  const factor = 10 ** maxFractionDigits;
  const rounded = Math.round(credits * factor) / factor;
  if (rounded <= 0 && credits > 0) {
    return String(Number(credits.toPrecision(2)));
  }
  if (maxFractionDigits === 0) {
    return String(Math.round(rounded));
  }
  const fixed = rounded.toFixed(maxFractionDigits);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}

function readPositiveQuoteNum(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function resolveScopedQuoteGroup(billingQuote: UpscaleBillingQuote): UpscaleBillingQuoteGroup | null {
  const entries = Object.entries(billingQuote.groups ?? {}).filter(
    ([, entry]) => Boolean(entry && Number.isFinite(entry.ratio) && entry.ratio >= 0),
  );
  if (entries.length === 0) return null;
  if (entries.length === 1) return entries[0][1];
  return billingQuote.groups.default ?? null;
}

function resolveScalarUnitUsd(
  bq: UpscaleBillingQuote,
  group: UpscaleBillingQuoteGroup | null,
): number | null {
  if (group && group.unit_usd != null) {
    return readPositiveQuoteNum(group.unit_usd);
  }
  const base = readPositiveQuoteNum(bq.base_usd);
  if (base === null) return null;
  if (group) {
    return Number.isFinite(group.ratio) && group.ratio > 0 ? base * group.ratio : null;
  }
  return base;
}

function resolveTierUnitUsd(
  tier: { unit_usd?: number; base_usd?: number },
  fallbackRatio?: number,
): number | null {
  if (tier.unit_usd != null) {
    return readPositiveQuoteNum(tier.unit_usd);
  }
  const base = readPositiveQuoteNum(tier.base_usd);
  if (base === null) return null;
  if (fallbackRatio != null && Number.isFinite(fallbackRatio) && fallbackRatio > 0) {
    return base * fallbackRatio;
  }
  return null;
}

function pickUniqueUpscaleTierUnitUsd(
  matchedTiers: { unit_usd?: number; base_usd?: number }[],
  fallbackRatio?: number,
): number | null {
  if (matchedTiers.length === 0) return null;
  let picked: number | null = null;
  for (const tier of matchedTiers) {
    const unitUsd = resolveTierUnitUsd(tier, fallbackRatio);
    if (unitUsd === null) return null;
    if (picked !== null && Math.abs(picked - unitUsd) > 1e-12) {
      return null;
    }
    picked = unitUsd;
  }
  return picked;
}

export function shortEdgeToBillingTier(shortEdge?: number): string {
  if (shortEdge == null || !Number.isFinite(shortEdge) || shortEdge <= 0) {
    return '';
  }
  if (shortEdge <= 720) return '720p';
  if (shortEdge <= 1080) return '1080p';
  if (shortEdge <= 1440) return '2k';
  return '4k';
}

export function resolutionToBillingTier(params: {
  resolution?: string;
  resolutionLimit?: string;
  defaultResolution?: string;
  sourceShortEdge?: number;
}): string {
  const limitRaw = (params.resolutionLimit ?? '').trim();
  if (limitRaw) {
    const parsedLimit = Number(limitRaw);
    if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
      return '';
    }
    return shortEdgeToBillingTier(parsedLimit);
  }
  const token = (params.resolution ?? '').trim().toLowerCase();
  if (token) {
    if (
      token === '240p' ||
      token === '360p' ||
      token === '480p' ||
      token === '540p' ||
      token === '720p'
    ) {
      return '720p';
    }
    if (token === '1080p' || token === '2k' || token === '4k') return token;
    return '';
  }
  const defToken = (params.defaultResolution ?? '').trim().toLowerCase();
  if (defToken) {
    return resolutionToBillingTier({ resolution: defToken });
  }
  return shortEdgeToBillingTier(params.sourceShortEdge);
}

export function fpsToBillingTier(fpsRaw?: string): 'lte30' | '30_60' | '60_120' {
  const trimmed = (fpsRaw ?? '').trim();
  if (!trimmed) return 'lte30';
  const fps = Number(trimmed);
  if (!Number.isFinite(fps) || fps <= 0 || fps <= 30) return 'lte30';
  if (fps <= 60) return '30_60';
  return '60_120';
}

export function quoteImageUpscaleCredits(
  model: ImageUpscaleModelOption,
  form: Pick<ImageUpscaleFormState, 'resolution'>,
  imageCount: number,
): CreditQuote | null {
  const bq = model.billingQuote;
  if (!model.available || !bq || bq.kind === 'dynamic') return null;
  const count = Number.isInteger(imageCount) && imageCount > 0 ? imageCount : 1;
  const group = resolveScopedQuoteGroup(bq);
  if (!group) return null;

  if (bq.kind === 'fixed') {
    const unitUsd = resolveScalarUnitUsd(bq, group);
    if (unitUsd === null) return null;
    return { usd: unitUsd, credits: unitUsd * CREDITS_PER_USD };
  }

  if (bq.kind === 'linear') {
    const unitUsd = resolveScalarUnitUsd(bq, group);
    if (unitUsd === null) return null;
    const usd = unitUsd * count;
    return Number.isFinite(usd) && usd > 0 ? { usd, credits: usd * CREDITS_PER_USD } : null;
  }

  if (bq.kind === 'tiered') {
    const resKey = (form.resolution || model.defaultResolution || '').trim().toLowerCase();
    if (!resKey) return null;
    const tiers = group?.tiers?.length ? group.tiers : (bq.tiers ?? []);
    const matched = tiers.filter((t) => {
      const whenRes = String(t.when?.resolution ?? '').trim().toLowerCase();
      const tierName = String(t.tier ?? '').trim().toLowerCase();
      return whenRes === resKey || tierName === resKey;
    });
    const unitUsd = pickUniqueUpscaleTierUnitUsd(matched, group?.ratio);
    if (unitUsd === null) return null;
    const usd = unitUsd * count;
    return Number.isFinite(usd) && usd > 0 ? { usd, credits: usd * CREDITS_PER_USD } : null;
  }

  return null;
}

export function quoteVideoUpscaleCredits(
  model: VideoUpscaleModelOption,
  form: Pick<VideoUpscaleFormState, 'resolution' | 'resolutionLimit' | 'fps'>,
  source: UpscaleVideoSource | null,
): CreditQuote | null {
  const bq = model.billingQuote;
  if (!model.available || !bq || bq.kind === 'dynamic' || !source) return null;

  const trimmedFps = form.fps.trim();
  if (trimmedFps !== '') {
    const parsedFps = parseStrictFloat(trimmedFps);
    if (
      parsedFps === null ||
      Number.isNaN(parsedFps) ||
      parsedFps < model.fpsMin ||
      parsedFps > model.fpsMax
    ) {
      return null;
    }
  }

  const group = resolveScopedQuoteGroup(bq);
  if (!group) return null;
  if (bq.kind === 'fixed') {
    const unitUsd = resolveScalarUnitUsd(bq, group);
    if (unitUsd === null) return null;
    return { usd: unitUsd, credits: unitUsd * CREDITS_PER_USD };
  }

  const durationSec = source.durationSec;
  if (durationSec == null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return null;
  }
  const sourceShortEdge =
    source.kind === 'local' && source.width && source.height
      ? Math.min(source.width, source.height)
      : undefined;

  if (bq.kind === 'linear') {
    const unitUsd = resolveScalarUnitUsd(bq, group);
    if (unitUsd === null) return null;
    const usd = unitUsd * durationSec;
    return Number.isFinite(usd) && usd > 0 ? { usd, credits: usd * CREDITS_PER_USD } : null;
  }

  if (bq.kind === 'tiered') {
    const limitRaw = form.resolutionLimit.trim();
    if (limitRaw !== '') {
      if (!model.supportsResolutionLimit) return null;
      const parsedLimit = parseStrictInt(limitRaw);
      const minLim = model.resolutionLimitMin ?? 128;
      const maxLim = model.resolutionLimitMax ?? 2160;
      if (parsedLimit === null || parsedLimit < minLim || parsedLimit > maxLim) {
        return null;
      }
    }
    const resTier = resolutionToBillingTier({
      resolution: form.resolution,
      resolutionLimit: form.resolutionLimit,
      defaultResolution: model.defaultResolution,
      sourceShortEdge,
    });
    if (!resTier) return null;
    const fpsTier = fpsToBillingTier(form.fps);
    const tiers = group?.tiers?.length ? group.tiers : (bq.tiers ?? []);
    const matched = tiers.filter((t) => {
      const whenRes = String(t.when?.resolution ?? '').trim().toLowerCase();
      const whenFps = String(t.when?.fps_tier ?? '').trim().toLowerCase();
      return whenRes === resTier && (!whenFps || whenFps === fpsTier);
    });
    const unitUsd = pickUniqueUpscaleTierUnitUsd(matched, group?.ratio);
    if (unitUsd === null) return null;
    const usd = unitUsd * durationSec;
    return Number.isFinite(usd) && usd > 0 ? { usd, credits: usd * CREDITS_PER_USD } : null;
  }

  return null;
}
