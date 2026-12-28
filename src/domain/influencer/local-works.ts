import { getActiveLocale } from '@/domain/i18n';
import type { DataMode } from '@/config/env';
import type { IdentityStorageScope } from './identity-scope';
import { isValidResearchImportId } from './link-telemetry';
import { MAX_EXTRACTED_VIDEO_BYTES } from './research-video';
import type {
  ExtractSourceKind,
  InfluencerTask,
  LocalWorkImportSource,
} from './types';

export const LOCAL_WORK_TASK_PREFIX = 'local_work_';
export const PERSISTED_LOCAL_WORKS_DIR_NAME = 'starmiro-local-works';
export const MAX_LOCAL_ALBUM_IMPORT_ITEMS = 6;
export const MAX_LOCAL_WORK_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_LOCAL_WORK_VIDEO_BYTES = MAX_EXTRACTED_VIDEO_BYTES;

export type LocalWorkMediaType = 'video' | 'image';

export interface LocalWorkAlbumCandidate {
  uri: string;
  mediaType: LocalWorkMediaType;
  fileName?: string | null;
  mimeType?: string | null;
  bytes?: number;
  width?: number;
  height?: number;
  durationSec?: number;
}

export interface ValidatedLocalWorkAlbumItem {
  uri: string;
  mediaType: LocalWorkMediaType;
  fileName: string;
  mimeType: string;
  bytes: number;
  width?: number;
  height?: number;
  durationSec?: number;
}

const ALLOWED_LOCAL_VIDEO_EXTS = new Set(['mp4', 'mov', 'm4v']);
const ALLOWED_LOCAL_VIDEO_MIMES = new Set(['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/m4v']);
const ALLOWED_LOCAL_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);
const ALLOWED_LOCAL_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);
const TRAILING_MEDIA_EXT_RE = /\.(mp4|mov|m4v|jpg|jpeg|png|webp|heic|heif)$/i;
const UUID_TITLE_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const LONG_HEX_TITLE_RE = /^[0-9a-f]{24,}$/i;

function isVideoKind(kind?: string | null): boolean {
  return kind === 'video' || kind === 'video_upscale';
}

function isImageKind(kind?: string | null): boolean {
  return (
    kind === 'character' ||
    kind === 'styling' ||
    kind === 'multiview' ||
    kind === 'image_upscale'
  );
}

function extractCleanExtension(fileNameOrUri?: string | null): string {
  if (!fileNameOrUri) return '';
  const clean = fileNameOrUri.split('?')[0].split('#')[0].trim().toLowerCase();
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx < 0) return '';
  return clean.slice(dotIdx + 1);
}

function normalizeLocalCandidateMime(
  mediaType: LocalWorkMediaType,
  rawMime: string | null | undefined,
  fileNameOrUri: string,
): string {
  const stripped = (rawMime ?? '').split(';')[0].trim().toLowerCase();
  if (stripped === 'image/jpg') return 'image/jpeg';
  if (stripped === 'image/heic' || stripped === 'image/heif') return stripped;
  if (stripped === 'video/x-m4v' || stripped === 'video/m4v') return 'video/x-m4v';
  if (stripped === 'video/x-quicktime') return 'video/quicktime';
  if (stripped && stripped !== 'application/octet-stream') {
    return stripped;
  }

  const ext = extractCleanExtension(fileNameOrUri);
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'heic':
      return 'image/heic';
    case 'heif':
      return 'image/heif';
    case 'mov':
      return 'video/quicktime';
    case 'mp4':
      return 'video/mp4';
    case 'm4v':
      return 'video/x-m4v';
    default:
      return mediaType === 'video' ? 'video/mp4' : 'image/jpeg';
  }
}

export function isLocalImportedTask(
  task: Pick<InfluencerTask, 'task_id' | 'storage_origin'> | null | undefined,
): boolean {
  if (!task) return false;
  return (
    task.storage_origin === 'local' ||
    (typeof task.task_id === 'string' && task.task_id.startsWith(LOCAL_WORK_TASK_PREFIX))
  );
}

export function isLocalWorkMediaUpscalable(
  task: InfluencerTask | null | undefined,
  dataMode: DataMode,
): boolean {
  if (!task || !isLocalImportedTask(task) || task.status !== 'succeeded') {
    return false;
  }
  if (isVideoKind(task.kind)) {
    if (dataMode === 'live') {
      const raw = typeof task.video_uri === 'string' ? task.video_uri.trim() : '';
      return raw.length > 0 && raw.startsWith('file://');
    }
    return true;
  }
  if (isImageKind(task.kind)) {
    if (dataMode === 'live') {
      const raw = typeof task.image_uri === 'string' ? task.image_uri.trim() : '';
      return raw.length > 0 && raw.startsWith('file://');
    }
    return task.image_uri !== undefined && task.image_uri !== null && task.image_uri !== '';
  }
  return false;
}

export function inferLocalWorkFileExtension(
  mediaType: LocalWorkMediaType,
  mimeType?: string | null,
  fileNameOrUri?: string | null,
): string {
  const mime = (mimeType ?? '').split(';')[0].trim().toLowerCase();
  const ext = extractCleanExtension(fileNameOrUri);

  if (mediaType === 'video') {
    if (mime === 'video/quicktime' || mime === 'video/x-quicktime' || ext === 'mov') return 'mov';
    if (mime === 'video/x-m4v' || mime === 'video/m4v' || ext === 'm4v') return 'm4v';
    return 'mp4';
  }

  if (mime === 'image/png' || ext === 'png') return 'png';
  if (mime === 'image/webp' || ext === 'webp') return 'webp';
  if (mime === 'image/heic' || ext === 'heic') return 'heic';
  if (mime === 'image/heif' || ext === 'heif') return 'heic';
  return 'jpg';
}

export function sanitizeImportedWorkTitle(
  rawTitle: string | null | undefined,
  importSource: LocalWorkImportSource,
  mediaType: LocalWorkMediaType,
  platformLabel?: string,
): string {
  const cleaned = (rawTitle ?? '')
    .trim()
    .replace(TRAILING_MEDIA_EXT_RE, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned && !UUID_TITLE_RE.test(cleaned) && !LONG_HEX_TITLE_RE.test(cleaned)) {
    return cleaned.slice(0, 40).trim();
  }

  if (importSource === 'link') {
    return getActiveLocale() === 'en' ? (platformLabel && platformLabel !== 'Direct' ? `${platformLabel} Video` : 'Imported Video') : (platformLabel && platformLabel !== '直链' ? `${platformLabel}导入视频` : '链接导入视频');
  }
  return getActiveLocale() === 'en' ? (mediaType === 'video' ? 'Imported Video' : 'Imported Photo') : (mediaType === 'video' ? '相册导入视频' : '相册导入图片');
}

export function extractDirectVideoTitleFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const segments = parsed.pathname.split('/').filter(Boolean);
    const lastSegment = segments[segments.length - 1] ?? '';
    let decoded = lastSegment;
    try {
      decoded = decodeURIComponent(lastSegment);
    } catch {
      // Keep raw segment if percent-encoding is malformed.
    }
    const base = decoded.replace(/\.(mp4|mov)$/i, '');
    return sanitizeImportedWorkTitle(base, 'link', 'video');
  } catch {
    return getActiveLocale() === 'en' ? 'Imported Video' : '链接导入视频';
  }
}

export function validateLocalWorkAlbumCandidate(
  candidate: LocalWorkAlbumCandidate,
): { ok: true; item: ValidatedLocalWorkAlbumItem } | { ok: false; reason: string } {
  const uri = candidate.uri.trim();
  if (!uri) {
    return { ok: false, reason: getActiveLocale() === 'en' ? 'Invalid media file path' : '未获取到有效的媒体文件路径' };
  }

  const nameOrUri = candidate.fileName?.trim() || uri;
  const ext = extractCleanExtension(nameOrUri) || extractCleanExtension(uri);
  const rawMime = (candidate.mimeType ?? '').split(';')[0].trim().toLowerCase();
  const resolvedMime = normalizeLocalCandidateMime(candidate.mediaType, candidate.mimeType, nameOrUri);

  if (candidate.mediaType === 'video') {
    const hasSpecificMime = Boolean(rawMime && rawMime !== 'application/octet-stream');
    const mimeOk = hasSpecificMime
      ? ALLOWED_LOCAL_VIDEO_MIMES.has(resolvedMime)
      : ALLOWED_LOCAL_VIDEO_MIMES.has(resolvedMime) && ALLOWED_LOCAL_VIDEO_EXTS.has(ext);
    const extOk = !ext || ALLOWED_LOCAL_VIDEO_EXTS.has(ext);
    if (!mimeOk || !extOk) {
      return { ok: false, reason: getActiveLocale() === 'en' ? 'Only MP4, MOV, or M4V videos are supported' : '仅支持导入 MP4、MOV 或 M4V 格式视频' };
    }
    if (candidate.bytes !== undefined) {
      if (!Number.isFinite(candidate.bytes) || candidate.bytes <= 0) {
        return { ok: false, reason: getActiveLocale() === 'en' ? 'Selected video file is empty' : '所选视频文件为空，请重新选择' };
      }
      if (candidate.bytes > MAX_LOCAL_WORK_VIDEO_BYTES) {
        return { ok: false, reason: getActiveLocale() === 'en' ? 'Video must be 200 MB or smaller' : '单个视频不能超过 200 MB' };
      }
    }
  } else {
    const hasSpecificMime = Boolean(rawMime && rawMime !== 'application/octet-stream');
    const mimeOk = hasSpecificMime
      ? ALLOWED_LOCAL_IMAGE_MIMES.has(resolvedMime)
      : ALLOWED_LOCAL_IMAGE_MIMES.has(resolvedMime) && ALLOWED_LOCAL_IMAGE_EXTS.has(ext);
    const extOk = !ext || ALLOWED_LOCAL_IMAGE_EXTS.has(ext);
    if (!mimeOk || !extOk) {
      return { ok: false, reason: getActiveLocale() === 'en' ? 'Only JPG, PNG, WebP, or HEIC images are supported' : '仅支持导入 JPG、PNG、WebP 或 HEIC 格式图片' };
    }
    if (candidate.bytes !== undefined) {
      if (!Number.isFinite(candidate.bytes) || candidate.bytes <= 0) {
        return { ok: false, reason: getActiveLocale() === 'en' ? 'Selected image file is empty' : '所选图片文件为空，请重新选择' };
      }
      if (candidate.bytes > MAX_LOCAL_WORK_IMAGE_BYTES) {
        return { ok: false, reason: getActiveLocale() === 'en' ? 'Image must be 25 MB or smaller' : '单张图片不能超过 25 MB' };
      }
    }
  }

  const fallbackName =
    candidate.mediaType === 'video'
      ? `${getActiveLocale() === 'en' ? 'Imported Video' : '相册导入视频'}.${inferLocalWorkFileExtension('video', resolvedMime, nameOrUri)}`
      : `${getActiveLocale() === 'en' ? 'Imported Photo' : '相册导入图片'}.${inferLocalWorkFileExtension('image', resolvedMime, nameOrUri)}`;

  return {
    ok: true,
    item: {
      uri,
      mediaType: candidate.mediaType,
      fileName: candidate.fileName?.trim() || fallbackName,
      mimeType: resolvedMime,
      bytes:
        typeof candidate.bytes === 'number' && Number.isFinite(candidate.bytes) && candidate.bytes > 0
          ? Math.round(candidate.bytes)
          : 0,
      ...(typeof candidate.width === 'number' && Number.isFinite(candidate.width) && candidate.width > 0
        ? { width: Math.round(candidate.width) }
        : {}),
      ...(typeof candidate.height === 'number' && Number.isFinite(candidate.height) && candidate.height > 0
        ? { height: Math.round(candidate.height) }
        : {}),
      ...(typeof candidate.durationSec === 'number' &&
      Number.isFinite(candidate.durationSec) &&
      candidate.durationSec > 0
        ? { durationSec: Math.round(candidate.durationSec) }
        : {}),
    },
  };
}

export function buildLocalImportedWorkTask(params: {
  taskId: string;
  mediaType: LocalWorkMediaType;
  importSource: LocalWorkImportSource;
  title: string;
  videoUri?: string;
  imageUri?: string | number;
  durationSec?: number;
  width?: number;
  height?: number;
  bytes?: number;
  mimeType?: string;
  sourceUrl?: string;
  sourcePlatform?: ExtractSourceKind;
  sourceImportId?: string;
  platformLabel?: string;
  mockCoverKey?: 'kpop' | 'knit' | 'beach' | 'gala';
  createdAt?: number;
}): InfluencerTask {
  const hasDimensions =
    typeof params.width === 'number' &&
    Number.isFinite(params.width) &&
    params.width > 0 &&
    typeof params.height === 'number' &&
    Number.isFinite(params.height) &&
    params.height > 0;

  return {
    task_id: params.taskId,
    kind: params.mediaType === 'video' ? 'video' : 'styling',
    status: 'succeeded',
    progress: 100,
    title: sanitizeImportedWorkTitle(
      params.title,
      params.importSource,
      params.mediaType,
      params.platformLabel,
    ),
    storage_origin: 'local',
    import_source: params.importSource,
    created_at: params.createdAt ?? Date.now(),
    ...(params.videoUri ? { video_uri: params.videoUri } : {}),
    ...(params.imageUri !== undefined ? { image_uri: params.imageUri } : {}),
    ...(typeof params.durationSec === 'number' && Number.isFinite(params.durationSec) && params.durationSec > 0
      ? { duration_sec: Math.round(params.durationSec) }
      : {}),
    ...(hasDimensions
      ? {
          media_width: Math.round(params.width!),
          media_height: Math.round(params.height!),
          input: {
            aspect_ratio: `${Math.round(params.width!)}:${Math.round(params.height!)}`,
          },
        }
      : {}),
    ...(typeof params.bytes === 'number' && Number.isFinite(params.bytes) && params.bytes > 0
      ? { media_bytes: Math.round(params.bytes) }
      : {}),
    ...(params.mimeType ? { media_mime_type: params.mimeType } : {}),
    ...(params.sourceUrl ? { source_url: params.sourceUrl } : {}),
    ...(params.sourcePlatform ? { source_platform: params.sourcePlatform } : {}),
    ...(isValidResearchImportId(params.sourceImportId)
      ? { source_import_id: params.sourceImportId.trim() }
      : {}),
    ...(params.mockCoverKey ? { mock_cover_key: params.mockCoverKey } : {}),
  };
}

/**
 * Extracts a safe single-segment filename from a local `file://.../starmiro-local-works/<name>` URI.
 */
export function extractPersistedLocalWorkFileName(uri: string): string | null {
  const trimmed = uri.trim();
  if (!trimmed.startsWith('file://')) return null;
  const clean = trimmed.split('?')[0].split('#')[0];
  const marker = `/${PERSISTED_LOCAL_WORKS_DIR_NAME}/`;
  const idx = clean.lastIndexOf(marker);
  if (idx < 0) return null;

  const fileName = clean.slice(idx + marker.length);
  if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
    return null;
  }

  try {
    const decoded = decodeURIComponent(fileName);
    if (
      !decoded ||
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('..')
    ) {
      return null;
    }
  } catch {
    return null;
  }

  return fileName;
}

/**
 * Re-anchors persisted local work URIs to the current sandbox document directory
 * across iOS container UUID rotations.
 */
export function reanchorPersistedLocalWorkUri(uri: string, currentDirUri: string): string {
  const fileName = extractPersistedLocalWorkFileName(uri);
  if (!fileName) return uri;
  const baseDir = currentDirUri.replace(/\/+$/, '');
  return `${baseDir}/${fileName}`;
}

export function filterLocalWorksForScope(
  tasks: readonly InfluencerTask[],
  scope: IdentityStorageScope | null,
): InfluencerTask[] {
  if (scope === null) {
    return [];
  }
  const localOnly = tasks.filter((task) => isLocalImportedTask(task));
  if (scope === 'mock') {
    return localOnly;
  }
  return localOnly.filter((task) => {
    if (typeof task.video_uri === 'string' && task.video_uri.startsWith('mock://')) {
      return false;
    }
    if (typeof task.image_uri === 'number') {
      return false;
    }
    if (typeof task.image_uri === 'string' && task.image_uri.startsWith('mock://')) {
      return false;
    }
    if (
      task.mock_cover_key &&
      (!task.video_uri ||
        (!task.video_uri.startsWith('file://') && !task.video_uri.startsWith('http')))
    ) {
      return false;
    }
    return true;
  });
}

function toEpochMs(ts: number | undefined): number | null {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) {
    return null;
  }
  return ts < 1e12 ? ts * 1000 : ts;
}

export function mergeWorksWithLocalImports(
  localWorks: readonly InfluencerTask[],
  baseWorks: readonly InfluencerTask[],
): InfluencerTask[] {
  const seen = new Set<string>();
  const deduped: { task: InfluencerTask; idx: number }[] = [];

  const pushUnique = (list: readonly InfluencerTask[]) => {
    for (const task of list) {
      if (!task?.task_id || seen.has(task.task_id)) continue;
      seen.add(task.task_id);
      deduped.push({ task, idx: deduped.length });
    }
  };

  pushUnique(localWorks);
  pushUnique(baseWorks);

  deduped.sort((a, b) => {
    const aMs = toEpochMs(a.task.created_at);
    const bMs = toEpochMs(b.task.created_at);
    if (aMs !== null && bMs !== null) {
      if (bMs !== aMs) return bMs - aMs;
      return a.idx - b.idx;
    }
    if (aMs !== null && bMs === null) return -1;
    if (aMs === null && bMs !== null) return 1;
    return a.idx - b.idx;
  });

  return deduped.map((entry) => entry.task);
}

export function resolveNextWorksFilterAfterImport<
  F extends 'all' | 'character' | 'video' | 'running',
>(currentFilter: F, importedTasks: readonly InfluencerTask[]): F | 'all' {
  if (currentFilter === 'all' || importedTasks.length === 0) {
    return currentFilter;
  }
  if (currentFilter === 'running') {
    return 'all';
  }
  if (currentFilter === 'video' && importedTasks.some((t) => !isVideoKind(t.kind))) {
    return 'all';
  }
  if (currentFilter === 'character' && importedTasks.some((t) => !isImageKind(t.kind))) {
    return 'all';
  }
  return currentFilter;
}
