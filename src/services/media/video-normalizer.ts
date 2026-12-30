import { File } from 'expo-file-system';
import { summarizeDiagnosticError } from '@/domain/influencer/error-observability';
import { shouldCheckLocalVideoForNormalization } from '@/domain/influencer/video-container-check';
import {
  StarmiroVideoNormalizer,
  type VideoContainerInspection,
  type VideoNormalizationProgressEvent,
  type VideoNormalizationResult,
} from '../../../modules/starmiro-video-normalizer';

export type { VideoNormalizationProgressEvent };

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
  cancelNormalization?: (localUri?: string) => Promise<boolean>;
  addNormalizationProgressListener?: (
    listener: (event: VideoNormalizationProgressEvent) => void,
  ) => { remove(): void };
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
  } catch (err) {
    console.warn('[video-normalizer] inspectVideo failed', summarizeDiagnosticError(err));
    return { compliant: false, reason: 'inspect_error' };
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
    onProgress?: (event: VideoNormalizationProgressEvent) => void;
    signal?: AbortSignal;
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

  if (params.signal?.aborted) {
    const abortErr = new Error('已取消视频格式转换');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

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

  const progressSub =
    params.onProgress && typeof runtime.addNormalizationProgressListener === 'function'
      ? runtime.addNormalizationProgressListener((event) => {
          if (event && event.uri === params.localUri) {
            params.onProgress?.(event);
          }
        })
      : null;

  const onAbort = () => {
    void runtime.cancelNormalization?.(params.localUri).catch(() => undefined);
  };
  if (params.signal) {
    params.signal.addEventListener('abort', onAbort, { once: true });
  }

  let task = inFlightCache.get(key);
  const isOwner = !task;
  if (!task) {
    task = (async (): Promise<NormalizedReferenceVideo> => {
      const res = await runtime.normalizeVideo(params.localUri, { force });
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
  }

  try {
    return await task;
  } finally {
    if (isOwner) {
      inFlightCache.delete(key);
    }
    progressSub?.remove();
    if (params.signal) {
      params.signal.removeEventListener('abort', onAbort);
    }
  }
}
