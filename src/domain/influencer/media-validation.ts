import type { AppLocale } from './locale';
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

export function isPickerCacheCopy(uri: string, cacheUri: string): boolean {
  if (!cacheUri.startsWith('file:///')) return false;
  // iOS may spell the same sandbox path with or without /private.
  const normalizeCacheUri = (value: string) =>
    value.replace(/^file:\/\/\/private\/var\//, 'file:///var/');
  const pickerCachePrefix = `${normalizeCacheUri(cacheUri).replace(/\/$/, '')}/ImagePicker/`;
  const normalizedUri = normalizeCacheUri(uri);
  if (!normalizedUri.startsWith(pickerCachePrefix)) return false;
  const fileName = normalizedUri.slice(pickerCachePrefix.length);
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:\.[a-z0-9]+)?$/i.test(fileName);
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
  const fileBlobRes = await fetchWithTimeout(params.localUri, {}, DEFAULT_MUTATION_TIMEOUT_MS);
  if (!fileBlobRes.ok) {
    if (fileBlobRes.status === 403 || fileBlobRes.status === 404 || fileBlobRes.status === 410) {
      throw new Error('参考媒体链接已过期，请重新导入或选取');
    }
    throw new Error(`无法读取待上传媒体文件 (${fileBlobRes.status})`);
  }
  const blob = await fileBlobRes.blob();
  const actualSize = blob.size > 0 ? blob.size : (params.fileSize ?? 0);
  if (!Number.isFinite(actualSize) || actualSize <= 0) {
    throw new Error('无法读取本地媒体文件大小，请重新选择');
  }
  if (actualSize > params.maxBytes) {
    throw new Error('文件大小超过 200 MB 上限');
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
        throw new Error('视频文件内容损坏或格式不受支持，请重新选取或导入');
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

export function validateVideoCandidate(
  input: VideoCandidateInput,
  locale: AppLocale = 'zh-CN',
): VideoValidationResult {
  const isEn = locale === 'en';
  if (input.container === 'other') {
    return {
      status: 'invalid',
      reason: isEn ? 'Only MP4 or MOV videos are supported' : '仅支持 MP4 或 MOV 格式视频',
    };
  }
  if (
    input.width < VIDEO_MIN_DIM ||
    input.height < VIDEO_MIN_DIM ||
    input.width > VIDEO_MAX_DIM ||
    input.height > VIDEO_MAX_DIM
  ) {
    return {
      status: 'invalid',
      reason: isEn
        ? 'Video resolution must be between 300 and 6000 px'
        : '视频分辨率需在 300 至 6000 像素之间',
    };
  }
  const pixels = input.width * input.height;
  if (pixels < VIDEO_MIN_PIXELS || pixels > VIDEO_MAX_PIXELS) {
    return {
      status: 'invalid',
      reason: isEn ? 'Video pixel count is outside the supported range' : '视频总像素超出支持范围',
    };
  }
  const aspect = input.width / input.height;
  if (aspect < VIDEO_MIN_ASPECT || aspect > VIDEO_MAX_ASPECT) {
    return {
      status: 'invalid',
      reason: isEn
        ? 'Video aspect ratio must be between 0.4 and 2.5'
        : '视频画面宽高比需在 0.4 至 2.5 之间',
    };
  }
  if (input.fps != null && (input.fps < VIDEO_MIN_FPS || input.fps > VIDEO_MAX_FPS)) {
    return {
      status: 'invalid',
      reason: isEn ? 'Video frame rate must be between 24 and 60 fps' : '视频帧率需在 24 至 60 帧之间',
    };
  }
  if (input.durationSec < MIN_VIDEO_SECONDS) {
    return {
      status: 'invalid',
      reason: isEn ? 'Reference video must be at least 4 seconds long' : '参考视频时长不能少于 4 秒',
    };
  }
  if (input.durationSec > MAX_VIDEO_SECONDS) {
    return {
      status: 'needs_trim',
      maxAllowedSec: MAX_VIDEO_SECONDS,
      reason: isEn
        ? 'Reference video exceeds 30s. Trim it to 4 to 30 seconds.'
        : '参考视频超过 30 秒，请裁剪至 4 至 30 秒',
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

export function validateImageCandidate(
  input: {
    bytes: number;
    mimeType: string;
  },
  locale: AppLocale = 'zh-CN',
): { ok: boolean; reason?: string } {
  const isEn = locale === 'en';
  const mime = input.mimeType.toLowerCase().trim();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      reason: isEn ? 'Only JPG, PNG, or WebP images are supported' : '仅支持 JPG、PNG 或 WebP 格式图片',
    };
  }
  if (!Number.isFinite(input.bytes) || input.bytes <= 0 || input.bytes > MAX_REFERENCE_IMAGE_BYTES) {
    return {
      ok: false,
      reason: isEn ? 'Each reference image must be 5 MB or smaller' : '单张参考图不能超过 5 MB',
    };
  }
  return { ok: true };
}

const HOST_LABEL_CHARS_RE = /^[a-z0-9-]+$/;
const IPV4_LITERAL_RE = /^\d+(?:\.\d+){3}$/;
const R2_SUFFIX_LABELS = ['r2', 'cloudflarestorage', 'com'] as const;
const VOLC_TOS_S3_PREFIX = 'tos-s3-';

function isValidHostLabel(label: string): boolean {
  return (
    label.length >= 1 &&
    label.length <= 63 &&
    label[0] !== '-' &&
    label[label.length - 1] !== '-' &&
    HOST_LABEL_CHARS_RE.test(label)
  );
}

function parseValidMultiLabelHostname(hostname: string): string[] | null {
  if (!hostname || hostname.length > 253 || IPV4_LITERAL_RE.test(hostname)) {
    return null;
  }
  const labels = hostname.split('.');
  if (labels.length < 2 || !labels.every((label) => isValidHostLabel(label))) {
    return null;
  }
  return labels;
}

function isR2PresignHostLabels(labels: readonly string[]): boolean {
  if (labels.length < 4) return false;
  const offset = labels.length - R2_SUFFIX_LABELS.length;
  return R2_SUFFIX_LABELS.every((expected, idx) => labels[offset + idx] === expected);
}

function isVolcTosS3PresignHostLabels(labels: readonly string[]): boolean {
  if (labels.length !== 3 && labels.length !== 4) return false;
  if (labels[labels.length - 2] !== 'volces' || labels[labels.length - 1] !== 'com') {
    return false;
  }
  const endpointLabel = labels[labels.length - 3];
  if (!endpointLabel.startsWith(VOLC_TOS_S3_PREFIX)) return false;
  const region = endpointLabel.slice(VOLC_TOS_S3_PREFIX.length);
  return region.length > 0 && region[0] !== '-';
}

export function isTrustedPresignUploadHostname(
  hostname: string,
  extraAllowedHosts: readonly string[] = [],
): boolean {
  const host = hostname.trim().toLowerCase();
  const labels = parseValidMultiLabelHostname(host);
  if (!labels) {
    return false;
  }
  if (isR2PresignHostLabels(labels) || isVolcTosS3PresignHostLabels(labels)) {
    return true;
  }
  for (const rawEntry of extraAllowedHosts) {
    const entry = rawEntry.trim().toLowerCase();
    if (!entry) continue;
    if (entry.startsWith('.')) {
      const suffixHost = entry.slice(1);
      if (parseValidMultiLabelHostname(suffixHost) && host.endsWith(entry) && host.length > entry.length) {
        return true;
      }
      continue;
    }
    if (parseValidMultiLabelHostname(entry) && host === entry) {
      return true;
    }
  }
  return false;
}

/**
 * Enforces HTTPS without credentials or custom ports, a trusted object-storage
 * presign hostname allowlist (Cloudflare R2, public Volcengine TOS S3 endpoints,
 * or configured exact/.suffix hosts), and strips or rejects unsafe headers.
 */
export function validatePresignUploadTarget(
  uploadUrl: string,
  headers: Record<string, string> = {},
  options?: { extraAllowedHosts?: readonly string[] },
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
    parsed.port !== '' ||
    !isTrustedPresignUploadHostname(parsed.hostname, options?.extraAllowedHosts)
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
