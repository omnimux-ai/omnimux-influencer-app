import { getActiveLocale } from '@/domain/i18n';
import { File } from 'expo-file-system';
import { shouldCheckLocalVideoForNormalization } from '@/domain/influencer/video-container-check';
import {
  StarmiroVideoNormalizer,
  type VideoContainerInspection,
  type VideoNormalizationResult,
} from '../../../modules/starmiro-video-normalizer';

export interface NormalizedReferenceVideo {
  uri: string;
  fileName: string;
  container: 'mp4' | 'mov';
  mimeType: string;
  bytes?: number;
  normalized: boolean;
  mode?: 'passthrough' | 'transcode';
  reason?: string;
}

interface NormalizerRuntime {
  isNativeAvailable(): boolean;
  inspectVideo(localUri: string): Promise<VideoContainerInspection | null>;
  normalizeVideo(localUri: string, opts?: { force?: boolean }): Promise<VideoNormalizationResult>;
}

const MAX_CACHE_ENTRIES = 12;
const resolvedCache = new Map<string, NormalizedReferenceVideo>();
const inFlightCache = new Map<string, Promise<NormalizedReferenceVideo>>();

function cacheKeyFor(localUri: string, force: boolean): string {
  return `${force ? 'force' : 'auto'}:${localUri.trim()}`;
}

function replaceWithMp4Extension(fileName: string): string {
  const trimmed = fileName.trim();
  if (!trimmed) return 'reference.mp4';
  if (/\.mp4$/i.test(trimmed)) return trimmed;
  if (/\.(mov|m4v|mkv|avi|ts|flv|wmv)$/i.test(trimmed)) {
    return trimmed.replace(/\.[^.]+$/, '.mp4');
  }
  return `${trimmed}.mp4`;
}

function verifyCachedOutputExists(uri: string): boolean {
  if (!uri.trim().toLowerCase().startsWith('file://')) return false;
  try {
    const info = new File(uri).info();
    return Boolean(info.exists && (typeof info.size !== 'number' || info.size > 0));
  } catch {
    return false;
  }
}

function rememberNormalized(key: string, value: NormalizedReferenceVideo): void {
  if (resolvedCache.has(key)) {
    resolvedCache.delete(key);
  }
  resolvedCache.set(key, value);
  while (resolvedCache.size > MAX_CACHE_ENTRIES) {
    const oldest = resolvedCache.keys().next().value;
    if (oldest === undefined) break;
    resolvedCache.delete(oldest);
  }
}

function inferContainer(fileName: string, mimeType?: string): 'mp4' | 'mov' {
  const mime = (mimeType ?? '').split(';')[0].trim().toLowerCase();
  if (mime === 'video/quicktime' || mime === 'video/x-quicktime') return 'mov';
  if (/\.mov$/i.test(fileName.trim())) return 'mov';
  return 'mp4';
}

export function resetVideoNormalizerCachesForTest(): void {
  resolvedCache.clear();
  inFlightCache.clear();
}

export function isVideoNormalizerAvailable(
  runtime: NormalizerRuntime = StarmiroVideoNormalizer,
): boolean {
  return runtime.isNativeAvailable();
}

/**
 * Runs the native ISOBMFF compliance probe on a local `file://` video.
 * Returns `null` when the native module is unavailable or the URI is non-local.
 */
export async function inspectLocalVideoGatewayCompliance(
  localUri: string,
  runtime: NormalizerRuntime = StarmiroVideoNormalizer,
): Promise<{ compliant: boolean; reason: string } | null> {
  if (!shouldCheckLocalVideoForNormalization(localUri) || !runtime.isNativeAvailable()) {
    return null;
  }
  try {
    const result = await runtime.inspectVideo(localUri);
    if (!result) return null;
    return {
      compliant: Boolean(result.compliant),
      reason: result.reason,
    };
  } catch {
    return null;
  }
}

/**
 * Normalizes a local reference video into a Gateway-compliant H.264/AAC MP4 on iOS.
 * Deduplicates concurrent/repeat calls and verifies cached output files still exist.
 */
export async function normalizeReferenceVideoForGateway(
  params: {
    localUri: string;
    fileName: string;
    mimeType?: string;
    bytes?: number;
    force?: boolean;
  },
  runtime: NormalizerRuntime = StarmiroVideoNormalizer,
  existsCheck: (uri: string) => boolean = verifyCachedOutputExists,
): Promise<NormalizedReferenceVideo> {
  const force = Boolean(params.force);
  const baseContainer = inferContainer(params.fileName, params.mimeType);
  const baseMime = params.mimeType?.trim() || (baseContainer === 'mov' ? 'video/quicktime' : 'video/mp4');
  const passthroughFallback: NormalizedReferenceVideo = {
    uri: params.localUri,
    fileName: params.fileName,
    container: baseContainer,
    mimeType: baseMime,
    ...(params.bytes && params.bytes > 0 ? { bytes: params.bytes } : {}),
    normalized: false,
  };

  if (!shouldCheckLocalVideoForNormalization(params.localUri) || !runtime.isNativeAvailable()) {
    return passthroughFallback;
  }

  const key = cacheKeyFor(params.localUri, force);
  const cached = resolvedCache.get(key);
  if (cached && ((!cached.normalized && cached.uri === params.localUri) || existsCheck(cached.uri))) {
    return cached;
  }
  if (cached) {
    resolvedCache.delete(key);
  }

  const inFlight = inFlightCache.get(key);
  if (inFlight) {
    return inFlight;
  }

const NORMALIZER_ERROR_MAP: readonly (readonly [string, string, string])[] = [
  ['参考视频路径为空', '参考视频路径为空', 'Reference video path is empty'],
  ['Reference video path is empty', '参考视频路径为空', 'Reference video path is empty'],
  ['参考视频本地地址无效', '参考视频本地地址无效', 'Invalid local reference video path'],
  ['Invalid local reference video path', '参考视频本地地址无效', 'Invalid local reference video path'],
  ['仅支持本地视频文件归一化', '仅支持本地视频文件归一化', 'Only local video files can be normalized'],
  ['Only local video files can be normalized', '仅支持本地视频文件归一化', 'Only local video files can be normalized'],
  ['参考视频文件不存在', '参考视频文件不存在，请重新选取', 'Reference video file was not found. Please pick it again.'],
  ['Reference video file was not found', '参考视频文件不存在，请重新选取', 'Reference video file was not found. Please pick it again.'],
  ['视频文件为空或超过 200 MB 上限', '视频文件为空或超过 200 MB 上限', 'Video file is empty or exceeds the 200 MB limit'],
  ['Video file is empty or exceeds the 200 MB limit', '视频文件为空或超过 200 MB 上限', 'Video file is empty or exceeds the 200 MB limit'],
  ['读取参考视频超时', '读取参考视频超时，请确认视频已下载至本地后重试', 'Timed out reading reference video. Make sure it is downloaded locally and try again.'],
  ['Timed out reading reference video', '读取参考视频超时，请确认视频已下载至本地后重试', 'Timed out reading reference video. Make sure it is downloaded locally and try again.'],
  ['无法解析参考视频画面', '无法解析参考视频画面，请尝试重新导出 MP4 后重试', 'Could not read video track. Try re-exporting as MP4.'],
  ['Could not read video track', '无法解析参考视频画面，请尝试重新导出 MP4 后重试', 'Could not read video track. Try re-exporting as MP4.'],
  ['未检测到有效视频画面', '未检测到有效视频画面', 'No valid video track found'],
  ['No valid video track found', '未检测到有效视频画面', 'No valid video track found'],
  ['参考视频格式转换失败', '参考视频格式转换失败，请尝试重新导出 MP4 后重试', 'Video conversion failed. Try re-exporting as MP4.'],
  ['Video conversion failed', '参考视频格式转换失败，请尝试重新导出 MP4 后重试', 'Video conversion failed. Try re-exporting as MP4.'],
  ['视频转换后仍不符合要求', '视频转换后仍不符合要求，请重新导出 MP4 后重试', 'Converted video still does not meet requirements. Please re-export as MP4.'],
  ['Converted video still does not meet requirements', '视频转换后仍不符合要求，请重新导出 MP4 后重试', 'Converted video still does not meet requirements. Please re-export as MP4.'],
  ['无法读取相册视频文件', '无法读取相册视频文件，请重试', 'Could not read video from Photos. Please try again.'],
  ['Could not read video from Photos', '无法读取相册视频文件，请重试', 'Could not read video from Photos. Please try again.'],
];

function localizeNormalizerError(err: unknown): unknown {
  if (!(err instanceof Error)) return err;
  const isEn = getActiveLocale() === 'en';
  for (const [needle, zhText, enText] of NORMALIZER_ERROR_MAP) {
    if (err.message.includes(needle)) {
      return new Error(isEn ? enText : zhText);
    }
  }
  return err;
}

  const task = (async (): Promise<NormalizedReferenceVideo> => {
    let res: VideoNormalizationResult;
    try {
      res = await runtime.normalizeVideo(params.localUri, { force });
    } catch (err) {
      throw localizeNormalizerError(err);
    }
    const didNormalize = Boolean(res.normalized);
    const outMime = didNormalize ? 'video/mp4' : (res.mimeType?.trim() || baseMime);
    const normalizedOutMime = outMime.split(';')[0].trim().toLowerCase();
    const outContainer: 'mp4' | 'mov' = didNormalize
      ? 'mp4'
      : normalizedOutMime === 'video/quicktime' || normalizedOutMime === 'video/x-quicktime'
        ? 'mov'
        : baseContainer;
    const outFileName = didNormalize
      ? replaceWithMp4Extension(params.fileName || res.fileName || 'reference.mp4')
      : params.fileName;
    const outBytes =
      typeof res.bytes === 'number' && Number.isFinite(res.bytes) && res.bytes > 0
        ? Math.round(res.bytes)
        : params.bytes;

    const normalized: NormalizedReferenceVideo = {
      uri: res.uri || params.localUri,
      fileName: outFileName,
      container: outContainer,
      mimeType: outMime,
      ...(outBytes && outBytes > 0 ? { bytes: outBytes } : {}),
      normalized: didNormalize,
      ...(didNormalize && res.mode ? { mode: res.mode } : {}),
      ...(res.reason ? { reason: res.reason } : {}),
    };
    rememberNormalized(key, normalized);
    return normalized;
  })();

  inFlightCache.set(key, task);
  try {
    return await task;
  } finally {
    inFlightCache.delete(key);
  }
}
