import type { DataMode } from '@/config/env';
import { getViewModeSpec, isMultiPanelViewMode } from './identity-design';
import { isValidResearchImportId } from './link-telemetry';
import { resolveLocale, type AppLocale } from '@/domain/i18n';
import { isLocalImportedTask } from './local-works';
import { resolvePickedVideoContainer } from './media-validation';
import type { InfluencerTask, MediaVideoMeta, StreamerIdentity } from './types';
import { isVideoTaskKind } from './upscale';
import { normalizeRemoteCacheKeyUrl } from './work-media-cache';

export type MediaOrientation = 'landscape' | 'square' | 'portrait';

export type AdaptiveGridRow<T> =
  | { kind: 'wide'; key: string; item: T; aspectRatio: number }
  | { kind: 'pair'; key: string; items: [T] | [T, T] };

export const LANDSCAPE_RATIO_THRESHOLD = 1.15;
export const SQUARE_MIN_RATIO = 0.9;
export const DEFAULT_WIDE_CARD_RATIO = 16 / 9;
export const MIN_WIDE_CARD_RATIO = 4 / 3;
export const MAX_WIDE_CARD_RATIO = 21 / 9;
export const DEFAULT_MAX_BACKFILL_WIDE_SPAN = 2;

export interface WorkCardMediaPlan {
  posterSource: string | number | null;
  videoPreviewUri: string | null;
}

export type RemakeFromTaskPlan =
  | { needsLiveVideoPicker: true }
  | { needsLiveVideoPicker: false; video: MediaVideoMeta };

function isPositiveRatio(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

function parsePositiveNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return isPositiveRatio(parsed) ? parsed : null;
}

/**
 * Parses aspect ratio descriptors such as `"16:9"`, `"3/4"`, or `"1.777"`.
 */
export function parseAspectRatioString(raw?: string | null): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.includes(':') || trimmed.includes('/')) {
    const parts = trimmed.split(/[:/]/);
    if (parts.length !== 2) return null;
    const width = parsePositiveNumber(parts[0]);
    const height = parsePositiveNumber(parts[1]);
    if (width === null || height === null) return null;
    const ratio = width / height;
    return isPositiveRatio(ratio) ? ratio : null;
  }

  return parsePositiveNumber(trimmed);
}

/**
 * Classifies a media width/height ratio into landscape, square, or portrait.
 * Unknown or invalid ratios default to portrait so standard vertical cards stay stable.
 */
export function classifyMediaOrientation(ratio?: number | null): MediaOrientation {
  if (!isPositiveRatio(ratio)) return 'portrait';
  if (ratio > LANDSCAPE_RATIO_THRESHOLD) return 'landscape';
  if (ratio >= SQUARE_MIN_RATIO) return 'square';
  return 'portrait';
}

/**
 * Clamps full-width landscape card aspect ratios to `[4/3, 21/9]` (default `16/9`).
 */
export function clampWideCardAspectRatio(ratio?: number | null): number {
  if (!isPositiveRatio(ratio)) return DEFAULT_WIDE_CARD_RATIO;
  return Math.min(Math.max(ratio, MIN_WIDE_CARD_RATIO), MAX_WIDE_CARD_RATIO);
}

function resolveAspectRatioWithFallbacks(
  measuredRatio: number | null | undefined,
  explicitRatioRaw: string | null | undefined,
  viewMode: StreamerIdentity['viewMode'] | undefined,
  fallbackRatio: number | null = null,
): number | null {
  if (isPositiveRatio(measuredRatio)) {
    return measuredRatio;
  }
  const explicitRatio = parseAspectRatioString(explicitRatioRaw);
  if (explicitRatio !== null) {
    return explicitRatio;
  }
  if (viewMode) {
    const viewModeRatio = parseAspectRatioString(getViewModeSpec(viewMode).defaultRatio);
    if (viewModeRatio !== null) {
      return viewModeRatio;
    }
  }
  return fallbackRatio;
}

/**
 * Resolves a task's media width/height ratio, prioritizing measured image dimensions
 * before falling back to gateway input metadata and multiview defaults.
 */
export function resolveTaskMediaAspectRatio(
  task: Pick<InfluencerTask, 'kind' | 'input'> | null | undefined,
  measuredRatio?: number | null,
): number | null {
  if (!task) {
    return isPositiveRatio(measuredRatio) ? measuredRatio : null;
  }
  return resolveAspectRatioWithFallbacks(
    measuredRatio,
    task.input?.aspect_ratio,
    task.input?.view_mode,
    task.kind === 'multiview' ? DEFAULT_WIDE_CARD_RATIO : null,
  );
}

/**
 * Resolves an identity's media width/height ratio from measured dimensions or stored metadata.
 */
export function resolveIdentityMediaAspectRatio(
  identity: Pick<StreamerIdentity, 'aspectRatio' | 'viewMode'> | null | undefined,
  measuredRatio?: number | null,
): number | null {
  if (!identity) {
    return isPositiveRatio(measuredRatio) ? measuredRatio : null;
  }
  return resolveAspectRatioWithFallbacks(
    measuredRatio,
    identity.aspectRatio,
    identity.viewMode,
  );
}

/**
 * Determines whether a task's image should render uncropped (`contain` centered)
 * to preserve multi-panel character sheets, square grids, and landscape frames.
 */
export function shouldContainTaskImage(
  task: Pick<InfluencerTask, 'kind' | 'input'> | null | undefined,
  options?: { showingMultiView?: boolean; measuredRatio?: number | null },
): boolean {
  if (
    options?.showingMultiView ||
    task?.kind === 'multiview' ||
    isMultiPanelViewMode(task?.input?.view_mode)
  ) {
    return true;
  }
  return (
    classifyMediaOrientation(resolveTaskMediaAspectRatio(task, options?.measuredRatio)) !==
    'portrait'
  );
}

/**
 * Determines whether an identity's image should render uncropped (`contain` centered).
 */
export function shouldContainIdentityImage(
  identity: Pick<StreamerIdentity, 'aspectRatio' | 'viewMode'> | null | undefined,
  options?: { showingMultiView?: boolean; measuredRatio?: number | null },
): boolean {
  if (options?.showingMultiView) {
    return true;
  }
  if (isMultiPanelViewMode(identity?.viewMode)) {
    return true;
  }
  return (
    classifyMediaOrientation(
      resolveIdentityMediaAspectRatio(identity, options?.measuredRatio),
    ) !== 'portrait'
  );
}

/**
 * Groups items into full-width landscape rows and 2-column portrait/square rows
 * using bounded local backfill so a lone left-half card can pair with the next
 * portrait/square item across up to `maxBackfillWideSpan` deferrable wide items
 * (default `2`). Passing `canDeferWide: () => false` treats a wide item as a
 * chronological barrier; passing `maxBackfillWideSpan: 0` disables backfill.
 */
export function groupAdaptiveGridRows<T>(
  items: readonly T[],
  options: {
    getKey: (item: T) => string;
    getAspectRatio: (item: T) => number | null;
    isLandscape?: (item: T) => boolean;
    maxBackfillWideSpan?: number;
    canDeferWide?: (item: T) => boolean;
  },
): AdaptiveGridRow<T>[] {
  const rawMaxSpan = options.maxBackfillWideSpan ?? DEFAULT_MAX_BACKFILL_WIDE_SPAN;
  const maxSpan =
    rawMaxSpan === Number.POSITIVE_INFINITY
      ? Number.POSITIVE_INFINITY
      : Number.isFinite(rawMaxSpan)
        ? Math.max(0, Math.floor(rawMaxSpan))
        : DEFAULT_MAX_BACKFILL_WIDE_SPAN;

  const { getKey, getAspectRatio, isLandscape, canDeferWide } = options;
  const rows: AdaptiveGridRow<T>[] = [];
  let pendingPortrait: T | null = null;
  const deferredWides: { item: T; aspectRatio: number }[] = [];

  const flushDeferredWides = () => {
    for (let i = 0; i < deferredWides.length; i += 1) {
      const entry = deferredWides[i];
      rows.push({
        kind: 'wide',
        key: `wide:${getKey(entry.item)}`,
        item: entry.item,
        aspectRatio: entry.aspectRatio,
      });
    }
    deferredWides.length = 0;
  };

  const flushPendingWithDeferred = () => {
    if (pendingPortrait !== null) {
      rows.push({
        kind: 'pair',
        key: `pair:${getKey(pendingPortrait)}`,
        items: [pendingPortrait],
      });
      pendingPortrait = null;
    }
    flushDeferredWides();
  };

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const ratio = getAspectRatio(item);
    const wide = isLandscape
      ? isLandscape(item)
      : typeof ratio === 'number' && Number.isFinite(ratio) && ratio > LANDSCAPE_RATIO_THRESHOLD;

    if (wide) {
      const clampedRatio = clampWideCardAspectRatio(ratio);
      if (pendingPortrait === null) {
        rows.push({
          kind: 'wide',
          key: `wide:${getKey(item)}`,
          item,
          aspectRatio: clampedRatio,
        });
        continue;
      }
      const deferAllowed = canDeferWide ? canDeferWide(item) : true;
      if (deferAllowed && deferredWides.length < maxSpan) {
        deferredWides.push({ item, aspectRatio: clampedRatio });
        continue;
      }
      flushPendingWithDeferred();
      rows.push({
        kind: 'wide',
        key: `wide:${getKey(item)}`,
        item,
        aspectRatio: clampedRatio,
      });
      continue;
    }

    if (pendingPortrait === null) {
      pendingPortrait = item;
    } else {
      rows.push({
        kind: 'pair',
        key: `pair:${getKey(pendingPortrait)}:${getKey(item)}`,
        items: [pendingPortrait, item],
      });
      pendingPortrait = null;
      flushDeferredWides();
    }
  }

  flushPendingWithDeferred();
  return rows;
}

/**
 * Resolves the canonical remote/local `video_uri` on a task for video kinds,
 * rejecting mock placeholders, empty strings, and non-video task kinds.
 */
export function resolveRemoteTaskVideoUri(
  task: Pick<InfluencerTask, 'kind' | 'video_uri'> | null | undefined,
): string | null {
  if (!task || !isVideoTaskKind(task.kind) || typeof task.video_uri !== 'string') {
    return null;
  }
  const trimmed = task.video_uri.trim();
  if (!trimmed) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('file://')) {
    return trimmed;
  }
  return null;
}

/**
 * Resolves a playable local or remote video URI for completed/active video tasks,
 * preferring cached local files (`cached_video_uri`) and rejecting mock placeholders.
 */
export function resolvePlayableTaskVideoUri(
  task:
    | Pick<InfluencerTask, 'kind' | 'video_uri' | 'cached_video_uri'>
    | null
    | undefined,
): string | null {
  if (!task || !isVideoTaskKind(task.kind)) {
    return null;
  }
  if (typeof task.cached_video_uri === 'string') {
    const cached = task.cached_video_uri.trim();
    if (cached.startsWith('file://')) {
      return cached;
    }
  }
  return resolveRemoteTaskVideoUri(task);
}

/**
 * Returns true when a completed non-local video work has a playable video URI
 * whose actual first frame should be used for preview instead of any input/identity cover.
 */
export function shouldPreferVideoFirstFramePreview(
  task:
    | (Pick<
        InfluencerTask,
        'kind' | 'status' | 'storage_origin' | 'video_uri' | 'cached_video_uri'
      > & { task_id?: string })
    | null
    | undefined,
): boolean {
  if (!task || !isVideoTaskKind(task.kind)) {
    return false;
  }
  if (
    isLocalImportedTask({
      task_id: task.task_id ?? '',
      storage_origin: task.storage_origin,
    })
  ) {
    return false;
  }
  if (task.status !== undefined && task.status !== 'succeeded') {
    return false;
  }
  return resolvePlayableTaskVideoUri(task) !== null;
}

/**
 * Produces a stable thumbnail/dimension cache key across signed `?access=` rotation
 * and remote-to-local (`cached_video_uri`) upgrades for the same task video.
 */
export function resolveVideoThumbnailCacheKey(
  task:
    | Pick<InfluencerTask, 'task_id' | 'kind' | 'video_uri' | 'cached_video_uri'>
    | null
    | undefined,
): string | null {
  const playable = resolvePlayableTaskVideoUri(task);
  if (!playable) return null;
  const remote = resolveRemoteTaskVideoUri(task);
  if (remote && /^https?:\/\//i.test(remote)) {
    const normalized = normalizeRemoteCacheKeyUrl(remote);
    if (normalized) {
      return `${task?.task_id ?? ''}:${normalized}`;
    }
  }
  return playable;
}

/**
 * Resolves thumbnail/poster and video-preview media sources for work cards across Home and Works.
 */
export function resolveWorkCardMedia(
  task: Pick<
    InfluencerTask,
    'kind' | 'image_uri' | 'video_uri' | 'cached_image_uri' | 'cached_video_uri'
  >,
): WorkCardMediaPlan {
  let posterSource: string | number | null = null;
  if (typeof task.cached_image_uri === 'string') {
    const cachedImg = task.cached_image_uri.trim();
    if (cachedImg.startsWith('file://')) {
      posterSource = cachedImg;
    }
  }
  if (posterSource === null) {
    if (typeof task.image_uri === 'number') {
      posterSource = task.image_uri;
    } else if (typeof task.image_uri === 'string') {
      const trimmed = task.image_uri.trim();
      if (trimmed.length > 0 && !trimmed.toLowerCase().startsWith('mock://')) {
        posterSource = trimmed;
      }
    }
  }

  return {
    posterSource,
    videoPreviewUri: resolvePlayableTaskVideoUri(task),
  };
}

/**
 * Computes the handoff payload when tapping "拍同款" from a generated work card or preview modal.
 */
export function resolveRemakeFromTaskPlan(
  task: InfluencerTask,
  dataMode: DataMode,
  fallbackCover: number,
): RemakeFromTaskPlan {
  const rawVideo = typeof task.video_uri === 'string' ? task.video_uri.trim() : '';
  const rawImage = typeof task.image_uri === 'string' ? task.image_uri.trim() : '';

  const candidateUri =
    rawVideo && !rawVideo.toLowerCase().startsWith('mock://')
      ? rawVideo
      : rawImage && /^https?:\/\//i.test(rawImage) && isVideoTaskKind(task.kind)
        ? rawImage
        : '';

  if (dataMode === 'live' && !candidateUri) {
    return { needsLiveVideoPicker: true };
  }

  const rawCachedImage =
    typeof task.cached_image_uri === 'string' && task.cached_image_uri.trim().startsWith('file://')
      ? task.cached_image_uri.trim()
      : '';
  const explicitCover: string | number | undefined =
    rawCachedImage ||
    (typeof task.image_uri === 'number'
      ? task.image_uri
      : rawImage && !rawImage.toLowerCase().startsWith('mock://')
        ? rawImage
        : undefined);
  const cover = explicitCover ?? fallbackCover;

  if (isLocalImportedTask(task)) {
    if (candidateUri) {
      const pickedContainer = resolvePickedVideoContainer({
        uri: candidateUri,
        mimeType: task.media_mime_type,
      });
      const container: 'mp4' | 'mov' = pickedContainer === 'mov' ? 'mov' : 'mp4';
      return {
        needsLiveVideoPicker: false,
        video: {
          uri: candidateUri,
          fileName: task.title,
          container,
          durationSec: task.duration_sec ?? 10,
          rawDurationSec: task.duration_sec ?? 10,
          width: task.media_width ?? 1080,
          height: task.media_height ?? 1920,
          ...(task.media_bytes ? { bytes: task.media_bytes } : {}),
          ...(task.media_mime_type ? { mimeType: task.media_mime_type } : {}),
          ...(explicitCover !== undefined ? { cover: explicitCover } : {}),
          sourceKind: task.import_source === 'album' ? 'album' : 'extract',
          ...(task.source_url ? { sourceUrl: task.source_url } : {}),
          ...(task.source_platform ? { sourcePlatform: task.source_platform } : {}),
          ...(isValidResearchImportId(task.source_import_id)
            ? { sourceImportId: task.source_import_id.trim() }
            : {}),
        },
      };
    }
    return {
      needsLiveVideoPicker: false,
      video: {
        uri: `mock://work-${task.task_id}.mp4`,
        fileName: task.title,
        container: 'mp4',
        durationSec: task.duration_sec ?? 10,
        rawDurationSec: task.duration_sec ?? 10,
        width: task.media_width ?? 1080,
        height: task.media_height ?? 1920,
        cover,
        sourceKind: 'mock',
        ...(isValidResearchImportId(task.source_import_id)
          ? { sourceImportId: task.source_import_id.trim() }
          : {}),
      },
    };
  }

  const cachedVideoUri =
    typeof task.cached_video_uri === 'string' && task.cached_video_uri.trim().startsWith('file://')
      ? task.cached_video_uri.trim()
      : '';
  const hasCachedRemote = Boolean(cachedVideoUri && /^https?:\/\//i.test(candidateUri));

  return {
    needsLiveVideoPicker: false,
    video: {
      uri: (hasCachedRemote ? cachedVideoUri : candidateUri) || `mock://work-${task.task_id}.mp4`,
      fileName: task.title,
      container: 'mp4',
      durationSec: task.duration_sec ?? 10,
      rawDurationSec: task.duration_sec ?? 10,
      width: 1080,
      height: 1920,
      ...(candidateUri
        ? explicitCover !== undefined
          ? { cover: explicitCover }
          : {}
        : { cover }),
      sourceKind: candidateUri ? 'work' : 'mock',
      ...(hasCachedRemote ? { uploadedGatewayUrl: candidateUri } : {}),
    },
  };
}

/**
 * Formats localized active progress labels for running tasks in Works and Home recent strip.
 */
export function formatActiveTaskStatusLabel(
  task: Pick<InfluencerTask, 'status' | 'progress' | 'submission_phase' | 'stage'>,
  opts?: { compact?: boolean; locale?: AppLocale },
): string {
  const isEn = resolveLocale(opts?.locale) === 'en';
  if (task.submission_phase === 'uploading') {
    return isEn ? (opts?.compact ? 'Uploading' : 'Uploading media') : opts?.compact ? '上传中' : '上传素材中';
  }
  if (task.submission_phase === 'creating') {
    return isEn ? (opts?.compact ? 'Submitting' : 'Submitting task') : opts?.compact ? '提交中' : '提交任务中';
  }
  if (task.stage === 'upscaling') {
    return isEn ? (opts?.compact ? 'Enhancing' : 'Enhancing quality') : opts?.compact ? '超清增强' : '超清增强中';
  }
  const rawProgress = Number.isFinite(task.progress) ? Math.round(task.progress) : 0;
  const progress = Math.min(100, Math.max(0, rawProgress));
  if (task.status === 'queued' || task.status === 'waiting') {
    return isEn ? 'Queued' : '排队中';
  }
  if (task.status === 'analyzing') {
    return isEn ? `Analyzing ${progress}%` : `拆解中 ${progress}%`;
  }
  if (task.status === 'submitting') {
    return isEn
      ? opts?.compact
        ? `Preparing ${progress}%`
        : `Analyzing ${progress}%`
      : opts?.compact
        ? `解析中 ${progress}%`
        : `深度解析 ${progress}%`;
  }
  if (task.status === 'reconciling') {
    return isEn
      ? opts?.compact
        ? `Checking ${progress}%`
        : `Finalizing ${progress}%`
      : opts?.compact
        ? `核对中 ${progress}%`
        : `结果核对 ${progress}%`;
  }
  return isEn ? `Creating ${progress}%` : `生成中 ${progress}%`;
}
