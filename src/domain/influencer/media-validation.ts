import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS } from './pricing';

export const MAX_REFERENCE_IMAGES = 10;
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
  if (input.container === 'other') {
    return { status: 'invalid', reason: '仅支持 MP4 或 MOV 格式视频' };
  }
  if (
    input.width < VIDEO_MIN_DIM ||
    input.height < VIDEO_MIN_DIM ||
    input.width > VIDEO_MAX_DIM ||
    input.height > VIDEO_MAX_DIM
  ) {
    return { status: 'invalid', reason: '视频分辨率需在 300 至 6000 像素之间' };
  }
  const pixels = input.width * input.height;
  if (pixels < VIDEO_MIN_PIXELS || pixels > VIDEO_MAX_PIXELS) {
    return { status: 'invalid', reason: '视频总像素超出支持范围' };
  }
  const aspect = input.width / input.height;
  if (aspect < VIDEO_MIN_ASPECT || aspect > VIDEO_MAX_ASPECT) {
    return { status: 'invalid', reason: '视频画面宽高比需在 0.4 至 2.5 之间' };
  }
  if (input.fps != null && (input.fps < VIDEO_MIN_FPS || input.fps > VIDEO_MAX_FPS)) {
    return { status: 'invalid', reason: '视频帧率需在 24 至 60 帧之间' };
  }
  if (input.durationSec < MIN_VIDEO_SECONDS) {
    return { status: 'invalid', reason: '参考视频时长不能少于 4 秒' };
  }
  if (input.durationSec > MAX_VIDEO_SECONDS) {
    return {
      status: 'needs_trim',
      maxAllowedSec: MAX_VIDEO_SECONDS,
      reason: '参考视频超过 30 秒，请裁剪至 4 至 30 秒',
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
  const mime = input.mimeType.toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    return { ok: false, reason: '仅支持 JPG、PNG 或 WebP 格式图片' };
  }
  if (!Number.isFinite(input.bytes) || input.bytes <= 0 || input.bytes > MAX_REFERENCE_IMAGE_BYTES) {
    return { ok: false, reason: '单张参考图不能超过 5 MB' };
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
