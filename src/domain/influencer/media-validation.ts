import { resolveLocale } from '@/domain/i18n';
import {
  DEFAULT_MUTATION_TIMEOUT_MS,
  fetchWithTimeout,
} from './network-resilience';
import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS } from './pricing';

export const MAX_REFERENCE_IMAGES = 10;
export const MIN_REFERENCE_IMAGE_DIM = 300;
export const MAX_REFERENCE_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const VIDEO_MIN_DIM = 300;
export const VIDEO_MAX_DIM = 6000;
export const VIDEO_MIN_PIXELS = 407_696;
export const VIDEO_MAX_PIXELS = 8_295_044;
export const VIDEO_MIN_FPS = 24;
export const VIDEO_MAX_FPS = 60;
export const VIDEO_MIN_ASPECT = 0.4;
export const VIDEO_MAX_ASPECT = 2.5;

const VALID_ISOBMFF_BOX_TYPES = new Set(['ftyp', 'moov', 'mdat', 'free', 'wide', 'skip']);

export function hasValidIsoBmffHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  const boxType = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
  return VALID_ISOBMFF_BOX_TYPES.has(boxType);
}

export function normalizePickedVideoDurationSec(
  rawDuration: number | null | undefined,
  platformOS: string,
): number | undefined {
  if (rawDuration == null || !Number.isFinite(rawDuration) || rawDuration <= 0) {
    return undefined;
  }
  const seconds = platformOS === 'web' ? rawDuration : rawDuration / 1000;
  return Math.max(1, Math.round(seconds));
}

export function resolvePickedVideoContainer(input: {
  uri?: string;
  fileName?: string | null;
  mimeType?: string | null;
}): 'mp4' | 'mov' | 'other' {
  const strippedMime = (input.mimeType ?? '').split(';')[0].trim().toLowerCase();
  if (strippedMime === 'video/quicktime' || strippedMime === 'video/x-quicktime') {
    return 'mov';
  }
  if (strippedMime === 'video/mp4') {
    return 'mp4';
  }
  for (const candidate of [input.fileName, input.uri]) {
    const clean = (candidate ?? '').split('?')[0].split('#')[0].trim().toLowerCase();
    if (clean.endsWith('.mov')) return 'mov';
    if (clean.endsWith('.mp4')) return 'mp4';
  }
  return 'other';
}

export async function readValidatedUploadBlob(params: {
  localUri: string;
  fileName: string;
  mimeType?: string;
  fileSize?: number;
  maxBytes: number;
}): Promise<{ blob: Blob; actualSize: number; normalizedMime: string }> {
  const isEn = resolveLocale() === 'en';
  const fileBlobRes = await fetchWithTimeout(params.localUri, {}, DEFAULT_MUTATION_TIMEOUT_MS);
  if (!fileBlobRes.ok) {
    if (fileBlobRes.status === 403 || fileBlobRes.status === 404 || fileBlobRes.status === 410) {
      throw new Error(
        isEn
          ? 'Reference media link expired. Please pick or import it again.'
          : '参考媒体链接已过期，请重新导入或选取',
      );
    }
    throw new Error(
      isEn
        ? `Could not read media file (${fileBlobRes.status})`
        : `无法读取待上传媒体文件 (${fileBlobRes.status})`,
    );
  }
  const blob = await fileBlobRes.blob();
  const actualSize = blob.size > 0 ? blob.size : (params.fileSize ?? 0);
  if (!Number.isFinite(actualSize) || actualSize <= 0) {
    throw new Error(
      isEn ? 'Could not read local media file size. Please pick again.' : '无法读取本地媒体文件大小，请重新选择',
    );
  }
  if (actualSize > params.maxBytes) {
    throw new Error(isEn ? 'File exceeds the 200 MB limit.' : '文件大小超过 200 MB 上限');
  }
  const normalizedMime = normalizeUploadMimeType(params.mimeType || blob.type, params.fileName);
  if (
    (normalizedMime === 'video/mp4' || normalizedMime === 'video/quicktime') &&
    typeof blob.slice === 'function'
  ) {
    const headerSlice = blob.slice(0, 12);
    if (typeof headerSlice.arrayBuffer === 'function') {
      const headerBuf = await headerSlice.arrayBuffer();
      if (!hasValidIsoBmffHeader(new Uint8Array(headerBuf))) {
        throw new Error(
          isEn
            ? 'Video file appears corrupted or unsupported. Please pick another.'
            : '视频文件内容损坏或格式不受支持，请重新选取或导入',
        );
      }
    }
  }
  return { blob, actualSize, normalizedMime };
}

export interface VideoCandidateInput {
  container: 'mp4' | 'mov' | 'other';
  durationSec: number;
  width: number;
  height: number;
  fps?: number;
}

export type VideoValidationResult =
  | { status: 'valid' }
  | { status: 'needs_trim'; maxAllowedSec: number; reason: string }
  | { status: 'invalid'; reason: string };

export function validateVideoCandidate(input: VideoCandidateInput): VideoValidationResult {
  const isEn = resolveLocale() === 'en';
  if (input.container === 'other') {
    return { status: 'invalid', reason: isEn ? 'Only MP4 or MOV videos are supported.' : '仅支持 MP4 或 MOV 格式视频' };
  }
  if (
    input.width < VIDEO_MIN_DIM ||
    input.height < VIDEO_MIN_DIM ||
    input.width > VIDEO_MAX_DIM ||
    input.height > VIDEO_MAX_DIM
  ) {
    return {
      status: 'invalid',
      reason: isEn ? 'Video resolution must be 300 to 6000 px.' : '视频分辨率需在 300 至 6000 像素之间',
    };
  }
  const pixels = input.width * input.height;
  if (pixels < VIDEO_MIN_PIXELS || pixels > VIDEO_MAX_PIXELS) {
    return { status: 'invalid', reason: isEn ? 'Video pixel count is out of range.' : '视频总像素超出支持范围' };
  }
  const aspect = input.width / input.height;
  if (aspect < VIDEO_MIN_ASPECT || aspect > VIDEO_MAX_ASPECT) {
    return {
      status: 'invalid',
      reason: isEn ? 'Aspect ratio must be between 0.4 and 2.5.' : '视频画面宽高比需在 0.4 至 2.5 之间',
    };
  }
  if (input.fps != null && (input.fps < VIDEO_MIN_FPS || input.fps > VIDEO_MAX_FPS)) {
    return { status: 'invalid', reason: isEn ? 'Frame rate must be 24 to 60 fps.' : '视频帧率需在 24 至 60 帧之间' };
  }
  if (input.durationSec < MIN_VIDEO_SECONDS) {
    return {
      status: 'invalid',
      reason: isEn ? 'Reference video must be at least 4 seconds.' : '参考视频时长不能少于 4 秒',
    };
  }
  if (input.durationSec > MAX_VIDEO_SECONDS) {
    return {
      status: 'needs_trim',
      maxAllowedSec: MAX_VIDEO_SECONDS,
      reason: isEn ? 'Trim reference video to 4 to 30 seconds.' : '参考视频超过 30 秒，请裁剪至 4 至 30 秒',
    };
  }
  return { status: 'valid' };
}

export function normalizeUploadMimeType(
  rawMime: string | undefined,
  fileName: string,
): string {
  const stripped = (rawMime ?? '').split(';')[0].trim().toLowerCase();
  if (stripped === 'image/jpg') return 'image/jpeg';
  if (stripped === 'video/x-quicktime') return 'video/quicktime';
  if (stripped && stripped !== 'application/octet-stream') {
    return stripped;
  }

  const cleanName = fileName.split('?')[0].split('#')[0].toLowerCase();
  if (cleanName.endsWith('.png')) return 'image/png';
  if (cleanName.endsWith('.webp')) return 'image/webp';
  if (cleanName.endsWith('.bmp')) return 'image/bmp';
  if (cleanName.endsWith('.jpg') || cleanName.endsWith('.jpeg')) return 'image/jpeg';
  if (cleanName.endsWith('.mov')) return 'video/quicktime';
  if (cleanName.endsWith('.mp4')) return 'video/mp4';
  if (cleanName.endsWith('.mkv')) return 'video/x-matroska';
  if (cleanName.endsWith('.avi')) return 'video/x-msvideo';
  if (cleanName.endsWith('.ts')) return 'video/mp2t';
  if (cleanName.endsWith('.flv')) return 'video/x-flv';
  if (cleanName.endsWith('.wmv')) return 'video/x-ms-wmv';
  if (cleanName.endsWith('.m4v')) return 'video/x-m4v';
  return 'application/octet-stream';
}

export function validateImageCandidate(input: {
  bytes: number;
  mimeType: string;
}): { ok: boolean; reason?: string } {
  const isEn = resolveLocale() === 'en';
  const mime = input.mimeType.toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      reason: isEn ? 'Only JPG, PNG, or WebP images are supported.' : '仅支持 JPG、PNG 或 WebP 格式图片',
    };
  }
  if (!Number.isFinite(input.bytes) || input.bytes <= 0 || input.bytes > MAX_REFERENCE_IMAGE_BYTES) {
    return {
      ok: false,
      reason: isEn ? 'Each image must be 5 MB or smaller.' : '单张参考图不能超过 5 MB',
    };
  }
  return { ok: true };
}

/**
 * Mirrors web/src/features/influencer/api.ts R2 presign target guard:
 * enforces HTTPS, no embedded credentials, R2 host allowlist, and no sensitive headers.
 */
export function validatePresignUploadTarget(
  uploadUrl: string,
  headers: Record<string, string> = {},
): { ok: boolean; cleanHeaders: Record<string, string>; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(uploadUrl);
  } catch {
    return { ok: false, cleanHeaders: {}, reason: '上传会话地址无效' };
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    !parsed.hostname.endsWith('.r2.cloudflarestorage.com')
  ) {
    return { ok: false, cleanHeaders: {}, reason: '上传目标域名不受信任' };
  }

  const cleanHeaders: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    const lower = name.toLowerCase();
    if (lower === 'host' || lower === 'content-length') continue;
    if (lower === 'authorization' || lower === 'cookie') {
      return { ok: false, cleanHeaders: {}, reason: '上传签名头包含禁止字段' };
    }
    cleanHeaders[name] = value;
  }

  return { ok: true, cleanHeaders };
}
