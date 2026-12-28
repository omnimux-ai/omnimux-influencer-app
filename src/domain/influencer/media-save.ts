import { resolveLocale, type AppLocale } from '@/domain/i18n';
import { DEFAULT_MEDIA_BASE_URL } from './media-url';
import { isLocalImportedTask } from './local-works';
import { RESEARCH_MEDIA_PATH } from './research-video';
import type { InfluencerTask, StreamerIdentity } from './types';
import { isVideoTaskKind } from './upscale';

export type MediaSaveKind = 'image' | 'video';
export type MediaSaveDelivery = 'photo_library' | 'download' | 'opened_tab';
export type MediaSavePhase = 'idle' | 'downloading' | 'saving' | 'saved';
export type MediaSaveErrorCode =
  | 'permission_denied'
  | 'missing_source'
  | 'network_timeout'
  | 'save_failed';
export type MediaSaveNoticeActionKind = 'open_settings' | 'retry';

export interface MediaSaveFeedbackNotice {
  tone: 'warning' | 'error' | 'info' | 'success';
  message: string;
  actionKind?: MediaSaveNoticeActionKind;
}

export const MEDIA_SAVE_MIN_BUSY_MS = 300;
export const MEDIA_SAVE_SUCCESS_HOLD_MS = 2200;

export interface ResolvedSaveTarget {
  source: string | number;
  mediaKind: MediaSaveKind;
  label: string;
  isFallbackCover?: boolean;
}

export function computeMediaSaveProgressPercent(
  bytesWritten: number,
  totalBytes: number,
): number | null {
  if (
    !Number.isFinite(bytesWritten) ||
    !Number.isFinite(totalBytes) ||
    totalBytes <= 0 ||
    bytesWritten < 0
  ) {
    return null;
  }
  return Math.max(0, Math.min(100, Math.round((bytesWritten / totalBytes) * 100)));
}

export function formatMediaSaveButtonLabel(
  phase: MediaSavePhase,
  progressPct: number | null,
  idleLabel?: string,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  const fallbackIdle = idleLabel ?? (isEn ? 'Save' : '保存相册');
  switch (phase) {
    case 'downloading':
      return progressPct !== null
        ? isEn
          ? `Saving ${progressPct}%`
          : `下载中 ${progressPct}%`
        : isEn
          ? 'Saving'
          : '下载中';
    case 'saving':
      return isEn ? 'Saving' : '保存中';
    case 'saved':
      return isEn ? 'Saved' : '已存相册';
    case 'idle':
    default:
      return fallbackIdle;
  }
}

export function shouldShowPostSaveNotice(
  target: Pick<ResolvedSaveTarget, 'isFallbackCover'>,
  delivery: MediaSaveDelivery,
): boolean {
  if (delivery === 'photo_library' && !target.isFallbackCover) {
    return false;
  }
  return true;
}

const CJK_CHAR_RE = /[\u4e00-\u9fff]/;

export function classifyMediaSaveError(
  err: unknown,
  locale?: AppLocale,
): {
  code: MediaSaveErrorCode;
  message: string;
  actionKind?: MediaSaveNoticeActionKind;
} {
  const isEn = resolveLocale(locale) === 'en';
  const errObj =
    typeof err === 'object' && err !== null ? (err as { code?: unknown; name?: unknown; message?: unknown }) : null;
  const rawCode = typeof errObj?.code === 'string' ? errObj.code : '';
  const rawName = typeof errObj?.name === 'string' ? errObj.name : '';
  const rawMessage =
    err instanceof Error
      ? err.message.trim()
      : typeof errObj?.message === 'string'
        ? errObj.message.trim()
        : '';

  if (
    rawCode === 'permission_denied' ||
    /相册写入权限|permission|not authorized|authorization/i.test(rawMessage)
  ) {
    return {
      code: 'permission_denied',
      message: isEn ? 'Photos permission is turned off' : '未开启相册写入权限',
      actionKind: 'open_settings',
    };
  }

  if (
    rawCode === 'network_timeout' ||
    rawName === 'AbortError' ||
    /timeout|timed out|abort|超时/i.test(rawMessage)
  ) {
    return {
      code: 'network_timeout',
      message: isEn ? 'Download timed out. Not saved.' : '下载超时，未保存到相册',
      actionKind: 'retry',
    };
  }

  if (rawCode === 'missing_source' || /暂无可保存/.test(rawMessage)) {
    return {
      code: 'missing_source',
      message: isEn
        ? 'No media file available to save'
        : rawMessage || '当前素材暂无可保存的真实文件',
    };
  }

  if (/network|offline|internet|failed to download|fetch/i.test(rawMessage)) {
    return {
      code: 'save_failed',
      message: isEn ? 'Network error. Not saved to Photos.' : '网络连接异常，未保存到相册',
      actionKind: 'retry',
    };
  }

  if (/space|storage|disk|enospc/i.test(rawMessage)) {
    return {
      code: 'save_failed',
      message: isEn ? 'Not enough storage space. Free up space and retry.' : '本机存储空间不足，请清理后重试',
      actionKind: 'retry',
    };
  }

  if (!isEn && rawMessage && CJK_CHAR_RE.test(rawMessage)) {
    return {
      code: 'save_failed',
      message: rawMessage,
      actionKind: 'retry',
    };
  }

  return {
    code: 'save_failed',
    message: isEn ? 'Could not save. Please try again.' : '保存失败，请重试',
    actionKind: 'retry',
  };
}

export function formatMediaSaveSuccessMessage(
  target: Pick<ResolvedSaveTarget, 'label' | 'isFallbackCover'>,
  delivery: MediaSaveDelivery,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  if (isEn) {
    if (delivery === 'download') {
      return target.isFallbackCover
        ? 'Started downloading demo cover image'
        : `Started downloading ${target.label}`;
    }
    if (delivery === 'opened_tab') {
      return target.isFallbackCover
        ? 'Opened cover image in a new tab to save'
        : `Opened ${target.label} in a new tab to save`;
    }
    return target.isFallbackCover
      ? 'Saved demo cover image to Photos'
      : `Saved ${target.label} to Photos`;
  }
  if (delivery === 'download') {
    return target.isFallbackCover
      ? '演示视频已开始下载封面图'
      : `已开始下载${target.label}`;
  }
  if (delivery === 'opened_tab') {
    return target.isFallbackCover
      ? '已在新标签页打开封面图，长按或点击下载即可保存'
      : `已打开${target.label}，请长按或点击下载保存`;
  }
  return target.isFallbackCover
    ? '演示视频已将封面图保存至系统相册'
    : `已将${target.label}保存至系统相册`;
}

const VIDEO_EXTS = new Set(['mp4', 'mov', 'm4v']);
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic']);

export function isDirectHttpMediaUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

export function isDirectVideoDownloadUrl(url: string): boolean {
  return /^https?:\/\/.+\.(mp4|mov)(\?|#|$)/i.test(url.trim());
}

function extractPathWithoutQuery(sourceUrl: string): string {
  const trimmed = sourceUrl.trim();
  if (isDirectHttpMediaUrl(trimmed)) {
    try {
      return new URL(trimmed).pathname;
    } catch {
      return trimmed.split('?')[0].split('#')[0];
    }
  }
  return trimmed.split('?')[0].split('#')[0];
}

export function hasSupportedMediaExtension(sourceUrl: string, mediaKind: MediaSaveKind): boolean {
  const path = extractPathWithoutQuery(sourceUrl).toLowerCase();
  const dotIdx = path.lastIndexOf('.');
  if (dotIdx < 0) return false;
  const ext = path.slice(dotIdx + 1);
  return mediaKind === 'video' ? VIDEO_EXTS.has(ext) : IMAGE_EXTS.has(ext);
}

export function inferSaveFileExtension(sourceUrl: string, mediaKind: MediaSaveKind): string {
  const path = extractPathWithoutQuery(sourceUrl).toLowerCase();
  const dotIdx = path.lastIndexOf('.');
  if (dotIdx >= 0) {
    const ext = path.slice(dotIdx + 1);
    if (mediaKind === 'video' && VIDEO_EXTS.has(ext)) {
      return ext;
    }
    if (mediaKind === 'image' && IMAGE_EXTS.has(ext)) {
      return ext === 'jpeg' ? 'jpg' : ext;
    }
  }
  return mediaKind === 'video' ? 'mp4' : 'jpg';
}

/**
 * Only sends Bearer authorization to the configured OmniMux gateway origin.
 * Never attaches auth tokens to signed R2, third-party CDN URLs, or capability-signed /api/research/v1/media links.
 */
export function shouldAttachGatewayAuth(targetUrl: string, apiBaseUrl: string): boolean {
  try {
    const target = new URL(targetUrl.trim());
    if (target.searchParams.has('access')) {
      return false;
    }
    const base = new URL(apiBaseUrl.trim());
    if (target.pathname === RESEARCH_MEDIA_PATH) return false;
    return target.origin === base.origin;
  } catch {
    return false;
  }
}

const GATEWAY_TASK_ARTIFACT_PATH_RE = /\/v1\/tasks\/[^/]+\/artifacts\/[^/]+\/content$/;
const GATEWAY_EXPLORE_MEDIA_PREFIX = '/api/influencer/explore/media/';

/**
 * Checks whether a reference video URL is already an owned gateway-hosted file,
 * explore catalog video, or task artifact (never a transient /api/research/v1/media proxy URL or third-party CDN link).
 */
export function isOwnedGatewayReferenceUrl(
  targetUrl: string,
  apiBaseUrl: string,
  mediaBaseUrl: string = DEFAULT_MEDIA_BASE_URL,
): boolean {
  try {
    const target = new URL(targetUrl.trim());
    if ((target.protocol !== 'http:' && target.protocol !== 'https:') || target.username !== '' || target.password !== '') {
      return false;
    }
    if (target.pathname === RESEARCH_MEDIA_PATH) {
      return false;
    }
    if (target.protocol === 'https:') {
      try {
        const media = new URL(mediaBaseUrl.trim());
        if (media.protocol === 'https:' && target.origin.toLowerCase() === media.origin.toLowerCase()) {
          return true;
        }
      } catch {
        // Ignore invalid mediaBaseUrl and fall through to gateway origin checks.
      }
    }
    const base = new URL(apiBaseUrl.trim());
    return (
      target.origin === base.origin &&
      (GATEWAY_TASK_ARTIFACT_PATH_RE.test(target.pathname) ||
        target.pathname.startsWith(GATEWAY_EXPLORE_MEDIA_PREFIX))
    );
  } catch {
    return false;
  }
}

function isUsableSource(val: string | number | undefined): val is string | number {
  if (typeof val === 'number') return true;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length > 0 && !trimmed.startsWith('mock://');
  }
  return false;
}

export function resolveTaskSaveTarget(
  task: InfluencerTask,
  showingMultiView: boolean,
): ResolvedSaveTarget | null {
  const isLocal = isLocalImportedTask(task);
  const cachedVideo =
    typeof task.cached_video_uri === 'string' && task.cached_video_uri.trim().startsWith('file://')
      ? task.cached_video_uri.trim()
      : '';
  const cachedImage =
    typeof task.cached_image_uri === 'string' && task.cached_image_uri.trim().startsWith('file://')
      ? task.cached_image_uri.trim()
      : '';
  const cachedMultiview =
    typeof task.cached_multiview_uri === 'string' &&
    task.cached_multiview_uri.trim().startsWith('file://')
      ? task.cached_multiview_uri.trim()
      : '';

  if (isVideoTaskKind(task.kind)) {
    if (cachedVideo) {
      return {
        source: cachedVideo,
        mediaKind: 'video',
        label: isLocal
          ? '导入视频'
          : task.kind === 'video_upscale'
            ? '超清视频'
            : '成片视频',
      };
    }
    if (
      typeof task.video_uri === 'string' &&
      (isDirectHttpMediaUrl(task.video_uri) || task.video_uri.trim().startsWith('file://'))
    ) {
      return {
        source: task.video_uri.trim(),
        mediaKind: 'video',
        label: isLocal
          ? '导入视频'
          : task.kind === 'video_upscale'
            ? '超清视频'
            : '成片视频',
      };
    }
    if (cachedImage || isUsableSource(task.image_uri)) {
      return {
        source:
          cachedImage ||
          (typeof task.image_uri === 'string' ? task.image_uri.trim() : task.image_uri!),
        mediaKind: 'image',
        label: '封面图',
        isFallbackCover: true,
      };
    }
    return null;
  }

  if (showingMultiView && (cachedMultiview || isUsableSource(task.multiview_uri))) {
    return {
      source:
        cachedMultiview ||
        (typeof task.multiview_uri === 'string'
          ? task.multiview_uri.trim()
          : task.multiview_uri!),
      mediaKind: 'image',
      label: '360° 定妆图',
    };
  }
  if (cachedImage || isUsableSource(task.image_uri)) {
    return {
      source:
        cachedImage ||
        (typeof task.image_uri === 'string' ? task.image_uri.trim() : task.image_uri!),
      mediaKind: 'image',
      label: isLocal
        ? '导入图片'
        : task.kind === 'image_upscale'
          ? '超清图片'
          : '形象主图',
    };
  }
  return null;
}

export function resolveIdentitySaveTarget(
  identity: StreamerIdentity,
  showingMultiView: boolean,
  override?: { source: string | number; label: string },
): ResolvedSaveTarget | null {
  if (override && isUsableSource(override.source)) {
    return {
      source: typeof override.source === 'string' ? override.source.trim() : override.source,
      mediaKind: 'image',
      label: override.label,
    };
  }
  if (showingMultiView && isUsableSource(identity.multiviewAsset)) {
    return {
      source:
        typeof identity.multiviewAsset === 'string'
          ? identity.multiviewAsset.trim()
          : identity.multiviewAsset,
      mediaKind: 'image',
      label: '360° 定妆图',
    };
  }
  if (isUsableSource(identity.previewAsset)) {
    return {
      source:
        typeof identity.previewAsset === 'string'
          ? identity.previewAsset.trim()
          : identity.previewAsset,
      mediaKind: 'image',
      label: '形象照',
    };
  }
  return null;
}
