import { Directory, File, Paths } from 'expo-file-system';
import {
  ImageManipulator,
  SaveFormat,
  type ImageManipulatorContext,
  type ImageRef,
} from 'expo-image-manipulator';
import { createVideoPlayer, type VideoSource, type VideoThumbnail } from 'expo-video';
import { Platform } from 'react-native';
import { getApiBaseUrl } from '@/config/env';
import type { IdentityStorageScope } from '@/domain/influencer/identity-scope';
import { isDirectHttpMediaUrl, shouldAttachGatewayAuth } from '@/domain/influencer/media-save';

export const THUMBNAIL_MAX_CONCURRENCY = 2;
export const THUMBNAIL_EXTRACT_TIMEOUT_MS = 12_000;
export const THUMBNAIL_RETRY_TIMES_SEC: readonly number[] = [0, 0.1, 0.5];
export const MAX_THUMBNAIL_CACHE = 48;
export const MAX_THUMBNAIL_ALIASES = 96;
export const VIDEO_THUMB_DISK_DIR_NAME = 'starmiro-video-thumbs';
export const VIDEO_THUMB_DISK_MAX_FILES = 120;
const INITIAL_PROBE_DELAY_MS = 120;

export type CachedThumbnailMedia = VideoThumbnail | { uri: string };

export interface ThumbnailResult {
  source: CachedThumbnailMedia;
  width?: number;
  height?: number;
  diskUri?: string;
}

export interface VideoThumbnailRequest {
  uri: string;
  fallbackUri?: string | null;
  cacheKey?: string | null;
  authToken?: string | null;
  scope?: IdentityStorageScope | null;
  priority?: boolean;
  forceRetry?: boolean;
  onCacheInvalidated?: () => void;
}

interface QueueEntry {
  cacheKey: string;
  request: VideoThumbnailRequest;
  priority: number;
  order: number;
  promise: Promise<ThumbnailResult | null>;
  resolve: (result: ThumbnailResult | null) => void;
}

const VALID_SCOPE_RE = /^(?:mock|guest|user_[a-zA-Z0-9_-]{1,64})$/;

export const thumbnailCache = new Map<string, CachedThumbnailMedia>();
const thumbnailDimensionCache = new Map<string, { width: number; height: number }>();
const thumbnailUriAliasMap = new Map<string, string>();
const failedThumbnailKeys = new Set<string>();
const inFlightRequests = new Map<string, QueueEntry>();
const pendingQueue: QueueEntry[] = [];
const persistingThumbs = new Set<VideoThumbnail>();
const pendingPruneTimers = new Map<string, ReturnType<typeof setTimeout>>();
const POSTER_PRUNE_DEBOUNCE_MS = 2000;
let activeWorkers = 0;
let thumbnailExtractionPauseCount = 0;
let enqueueOrder = 0;

function setThumbnailAlias(aliasKey: string, targetKey: string): void {
  if (!aliasKey || !targetKey || aliasKey === targetKey) return;
  if (thumbnailUriAliasMap.has(aliasKey)) {
    thumbnailUriAliasMap.delete(aliasKey);
  } else if (thumbnailUriAliasMap.size >= MAX_THUMBNAIL_ALIASES) {
    const oldest = thumbnailUriAliasMap.keys().next().value;
    if (oldest !== undefined) {
      thumbnailUriAliasMap.delete(oldest);
    }
  }
  thumbnailUriAliasMap.set(aliasKey, targetKey);
}

function isNativeVideoThumbnail(value: unknown): value is VideoThumbnail {
  return (
    typeof value === 'object' &&
    value !== null &&
    !('uri' in value) &&
    typeof (value as { release?: unknown }).release === 'function'
  );
}

function isThumbnailStillReferenced(thumb: VideoThumbnail): boolean {
  if (persistingThumbs.has(thumb)) return true;
  for (const val of thumbnailCache.values()) {
    if (val === thumb) return true;
  }
  return false;
}

function releaseThumbnailIfUnused(thumb: CachedThumbnailMedia | undefined): void {
  if (!isNativeVideoThumbnail(thumb)) return;
  if (isThumbnailStillReferenced(thumb)) return;
  try {
    thumb.release();
  } catch {
    // Ignore native release errors on already-disposed thumbnail handles.
  }
}

export function buildThumbnailDiskScope(scope?: IdentityStorageScope | null): string {
  if (typeof scope === 'string' && VALID_SCOPE_RE.test(scope)) {
    return scope;
  }
  return 'guest';
}

export function hashThumbnailCacheKey(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildThumbnailDiskFileName(cacheKey: string): string {
  return `thumb-${hashThumbnailCacheKey(cacheKey)}.jpg`;
}

export function selectThumbnailExtractionOrder<T extends { priority: number; order: number }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.order - b.order;
  });
}

export function buildVideoCardSource(uri: string, authToken?: string | null): VideoSource {
  if (
    Platform.OS !== 'web' &&
    authToken &&
    isDirectHttpMediaUrl(uri) &&
    shouldAttachGatewayAuth(uri, getApiBaseUrl())
  ) {
    return {
      uri,
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    };
  }
  return uri;
}

export function cacheThumbnail(
  key: string,
  thumb: CachedThumbnailMedia,
  dimensions?: { width?: number; height?: number },
  opts?: { skipReleaseReplaced?: boolean },
): void {
  if (!key) return;
  let displaced: CachedThumbnailMedia | undefined;
  if (thumbnailCache.has(key)) {
    const prev = thumbnailCache.get(key);
    if (prev !== thumb) {
      displaced = prev;
    }
    thumbnailCache.delete(key);
  } else if (thumbnailCache.size >= MAX_THUMBNAIL_CACHE) {
    const oldestKey = thumbnailCache.keys().next().value;
    if (oldestKey !== undefined) {
      displaced = thumbnailCache.get(oldestKey);
      thumbnailCache.delete(oldestKey);
      thumbnailDimensionCache.delete(oldestKey);
    }
  }
  thumbnailCache.set(key, thumb);
  failedThumbnailKeys.delete(key);
  if (displaced && !(opts?.skipReleaseReplaced && isNativeVideoThumbnail(displaced))) {
    releaseThumbnailIfUnused(displaced);
  }

  const w =
    dimensions?.width ??
    ('width' in thumb && typeof thumb.width === 'number' ? thumb.width : undefined);
  const h =
    dimensions?.height ??
    ('height' in thumb && typeof thumb.height === 'number' ? thumb.height : undefined);
  if (typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0) {
    thumbnailDimensionCache.set(key, { width: w, height: h });
  }
}

export function getCachedThumbnailResult(key: string): ThumbnailResult | null {
  if (!key) return null;
  let resolvedKey = key;
  let cached = thumbnailCache.get(resolvedKey);
  if (!cached) {
    const aliasedKey = thumbnailUriAliasMap.get(key);
    if (aliasedKey) {
      resolvedKey = aliasedKey;
      cached = thumbnailCache.get(resolvedKey);
    }
  }
  if (!cached) return null;
  const dims = thumbnailDimensionCache.get(resolvedKey);
  return {
    source: cached,
    ...(dims ? { width: dims.width, height: dims.height } : {}),
  };
}

/**
 * Resolves a cached video poster synchronously from RAM first, then disk JPEG cache on native.
 * Intended for modal-open transitions (avoid calling inside FlatList scroll render paths).
 */
export function resolveCachedVideoPosterSync(params: {
  cacheKey?: string | null;
  uri?: string | null;
  remoteUri?: string | null;
  scope?: IdentityStorageScope | null;
}): CachedThumbnailMedia | null {
  const cleanCacheKey = params.cacheKey?.trim() || '';
  const cleanUri = params.uri?.trim() || '';
  const cleanRemoteUri = params.remoteUri?.trim() || '';
  const candidates: string[] = [];
  for (const key of [cleanCacheKey, cleanUri, cleanRemoteUri]) {
    if (key && !candidates.includes(key)) {
      candidates.push(key);
    }
  }
  for (const key of candidates) {
    const memHit = getCachedThumbnailResult(key);
    if (memHit) {
      return memHit.source;
    }
  }
  if (Platform.OS === 'web') {
    return null;
  }
  for (const key of candidates) {
    const diskUri = readDiskPosterUri(key, params.scope);
    if (diskUri) {
      const diskSource = { uri: diskUri };
      const primaryKey = cleanCacheKey || key;
      cacheThumbnail(primaryKey, diskSource);
      if (key !== primaryKey) setThumbnailAlias(key, primaryKey);
      if (cleanUri && cleanUri !== primaryKey) setThumbnailAlias(cleanUri, primaryKey);
      if (cleanRemoteUri && cleanRemoteUri !== primaryKey) setThumbnailAlias(cleanRemoteUri, primaryKey);
      return diskSource;
    }
  }
  return null;
}

/**
 * Temporarily pauses queued background thumbnail extractions while a foreground video plays.
 * RAM and disk cache hits continue resolving immediately. Returns an idempotent release function.
 */
export function acquireThumbnailExtractionPause(): () => void {
  thumbnailExtractionPauseCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    thumbnailExtractionPauseCount = Math.max(0, thumbnailExtractionPauseCount - 1);
    if (thumbnailExtractionPauseCount === 0) {
      pumpQueue();
    }
  };
}

export function hasFailedThumbnailMemory(key: string): boolean {
  return failedThumbnailKeys.has(key);
}

export function clearFailedThumbnailMemory(cacheKey?: string): void {
  if (cacheKey) {
    failedThumbnailKeys.delete(cacheKey);
    return;
  }
  failedThumbnailKeys.clear();
}

/**
 * Evicts decoded native `VideoThumbnail` handles from RAM on backgrounding or
 * memory pressure while preserving lightweight disk poster `{ uri }` entries.
 */
export function clearMemoryThumbnailCache(opts?: { dropDiskUris?: boolean }): void {
  const evicted: CachedThumbnailMedia[] = [];
  if (opts?.dropDiskUris) {
    for (const value of thumbnailCache.values()) {
      evicted.push(value);
    }
    thumbnailCache.clear();
    thumbnailDimensionCache.clear();
    thumbnailUriAliasMap.clear();
    for (const value of evicted) {
      releaseThumbnailIfUnused(value);
    }
    return;
  }
  for (const [key, value] of thumbnailCache.entries()) {
    const isLightweightDiskRef =
      typeof value === 'object' &&
      value !== null &&
      'uri' in value &&
      typeof (value as { uri?: unknown }).uri === 'string' &&
      !('width' in value && typeof (value as { width?: unknown }).width === 'number' && !('uri' in value));
    if (!isLightweightDiskRef) {
      evicted.push(value);
      thumbnailCache.delete(key);
    }
  }
  for (const value of evicted) {
    releaseThumbnailIfUnused(value);
  }
}

function getScopeDiskDir(scope?: IdentityStorageScope | null): Directory {
  return new Directory(Paths.cache, VIDEO_THUMB_DISK_DIR_NAME, buildThumbnailDiskScope(scope));
}

function getDiskPosterFile(cacheKey: string, scope?: IdentityStorageScope | null): File {
  return new File(getScopeDiskDir(scope), buildThumbnailDiskFileName(cacheKey));
}

function readDiskPosterUri(cacheKey: string, scope?: IdentityStorageScope | null): string | null {
  if (Platform.OS === 'web') return null;
  try {
    const file = getDiskPosterFile(cacheKey, scope);
    const info = file.info();
    const bytes = typeof info.size === 'number' && info.size > 0 ? info.size : file.size;
    if (info.exists && bytes > 0) {
      return file.uri;
    }
  } catch {
    // Ignore cache directory errors on restricted sandboxes.
  }
  return null;
}

function pruneScopeDiskPosters(scope?: IdentityStorageScope | null): void {
  if (Platform.OS === 'web') return;
  try {
    const dir = getScopeDiskDir(scope);
    if (!dir.exists) return;
    const files: { file: File; mtime: number }[] = [];
    for (const item of dir.list()) {
      if (!(item instanceof File) || !item.name.endsWith('.jpg') || item.name.includes('.tmp-')) {
        continue;
      }
      const info = item.info();
      const mtime =
        typeof info.modificationTime === 'number' && Number.isFinite(info.modificationTime)
          ? info.modificationTime
          : 0;
      files.push({ file: item, mtime });
    }
    if (files.length <= VIDEO_THUMB_DISK_MAX_FILES) return;
    files.sort((a, b) => a.mtime - b.mtime);
    const toRemove = files.length - VIDEO_THUMB_DISK_MAX_FILES;
    for (let i = 0; i < toRemove; i += 1) {
      try {
        files[i].file.delete();
      } catch {
        // Best-effort LRU eviction.
      }
    }
  } catch {
    // Ignore pruning failures.
  }
}

function schedulePruneScopeDiskPosters(scope?: IdentityStorageScope | null): void {
  if (Platform.OS === 'web') return;
  const scopeKey = buildThumbnailDiskScope(scope);
  const existing = pendingPruneTimers.get(scopeKey);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    pendingPruneTimers.delete(scopeKey);
    pruneScopeDiskPosters(scope);
  }, POSTER_PRUNE_DEBOUNCE_MS);
  pendingPruneTimers.set(scopeKey, timer);
}

async function persistThumbnailToDisk(
  thumb: VideoThumbnail,
  cacheKey: string,
  scope?: IdentityStorageScope | null,
): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  let context: ImageManipulatorContext | null = null;
  let rendered: ImageRef | null = null;
  let tempFile: File | null = null;
  persistingThumbs.add(thumb);
  try {
    const dir = getScopeDiskDir(scope);
    dir.create({ intermediates: true, idempotent: true });
    const destFile = getDiskPosterFile(cacheKey, scope);

    context = ImageManipulator.manipulate(thumb);
    rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.84,
    });
    if (!saved?.uri) return null;

    const srcUri = saved.uri.startsWith('file://') ? saved.uri : `file://${saved.uri}`;
    tempFile = new File(srcUri);
    const srcInfo = tempFile.info();
    const byteLength =
      typeof srcInfo.size === 'number' && srcInfo.size > 0 ? srcInfo.size : tempFile.size;
    if (!srcInfo.exists || byteLength <= 0) return null;

    await tempFile.move(destFile, { overwrite: true });
    tempFile = null;
    schedulePruneScopeDiskPosters(scope);
    return destFile.uri;
  } catch {
    return null;
  } finally {
    persistingThumbs.delete(thumb);
    if (tempFile) {
      try {
        if (tempFile.exists) {
          tempFile.delete();
        }
      } catch {
        // Best-effort cleanup of intermediate manipulator temp file.
      }
    }
    try {
      rendered?.release?.();
    } catch {
      // Ignore release errors on already-disposed manipulator refs.
    }
    try {
      context?.release?.();
    } catch {
      // Ignore release errors on already-disposed manipulator refs.
    }
  }
}

async function extractFromSingleUri(
  targetUri: string,
  authToken?: string | null,
): Promise<VideoThumbnail | null> {
  let player: ReturnType<typeof createVideoPlayer> | null = null;
  let settled = false;
  let extracting = false;
  let pendingRetry = false;
  let assetReady = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let probeTimer: ReturnType<typeof setTimeout> | null = null;
  const subs: { remove: () => void }[] = [];

  try {
    const source = buildVideoCardSource(targetUri, authToken);
    player = createVideoPlayer(source);
    player.muted = true;
    try {
      player.audioMixingMode = 'mixWithOthers';
    } catch {
      // Ignore platform differences when setting audio mixing mode.
    }

    const activePlayer = player;

    return await new Promise<VideoThumbnail | null>((resolve) => {
      const finish = (thumb: VideoThumbnail | null) => {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        if (probeTimer) {
          clearTimeout(probeTimer);
          probeTimer = null;
        }
        resolve(thumb);
      };

      const runExtractionPass = async (isAssetConfirmed: boolean) => {
        if (settled) return;
        if (extracting) {
          if (isAssetConfirmed) pendingRetry = true;
          return;
        }
        extracting = true;
        if (isAssetConfirmed) {
          assetReady = true;
        }

        try {
          if (!isAssetConfirmed && !assetReady) {
            const probeThumbs = await activePlayer.generateThumbnailsAsync([0], {
              maxWidth: 480,
            });
            if (settled) return;
            if (probeThumbs[0]) {
              finish(probeThumbs[0]);
              return;
            }
            // Empty probe before sourceChange/sourceLoad means asset is not attached yet.
            return;
          }

          for (const timeSec of THUMBNAIL_RETRY_TIMES_SEC) {
            if (settled) return;
            try {
              const thumbs = await activePlayer.generateThumbnailsAsync([timeSec], {
                maxWidth: 480,
              });
              if (settled) return;
              if (thumbs[0]) {
                finish(thumbs[0]);
                return;
              }
            } catch {
              // Retry subsequent sample timestamps for files whose first PTS > 0.
            }
          }
          finish(null);
        } catch {
          if (isAssetConfirmed || assetReady) {
            finish(null);
          }
        } finally {
          extracting = false;
          if (!settled && pendingRetry) {
            pendingRetry = false;
            void runExtractionPass(true);
          }
        }
      };

      timer = setTimeout(() => finish(null), THUMBNAIL_EXTRACT_TIMEOUT_MS);

      subs.push(
        activePlayer.addListener('sourceChange', ({ source: nextSource }) => {
          if (nextSource != null) {
            void runExtractionPass(true);
          }
        }),
      );
      subs.push(
        activePlayer.addListener('sourceLoad', () => {
          void runExtractionPass(true);
        }),
      );
      subs.push(
        activePlayer.addListener('videoTrackChange', ({ videoTrack }) => {
          if (videoTrack) {
            void runExtractionPass(true);
          }
        }),
      );
      subs.push(
        activePlayer.addListener('statusChange', ({ status }) => {
          if (status === 'readyToPlay') {
            void runExtractionPass(true);
          } else if (status === 'error') {
            finish(null);
          }
        }),
      );

      if (activePlayer.status === 'readyToPlay') {
        void runExtractionPass(true);
      } else if (activePlayer.status === 'error') {
        finish(null);
      } else {
        // Probe once after mount in case local file:// attached before JS listeners bound.
        probeTimer = setTimeout(() => {
          if (!settled && !assetReady) {
            void runExtractionPass(false);
          }
        }, INITIAL_PROBE_DELAY_MS);
      }
    });
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
    if (probeTimer) clearTimeout(probeTimer);
    for (const sub of subs) {
      try {
        sub.remove();
      } catch {
        // Ignore teardown listener removal errors.
      }
    }
    try {
      player?.release?.();
    } catch {
      // Ignore native player release errors during rapid transitions.
    }
  }
}

async function executeThumbnailJob(entry: QueueEntry): Promise<ThumbnailResult | null> {
  const { request, cacheKey } = entry;
  const primaryUri = request.uri.trim();
  if (!primaryUri) return null;

  let thumb = await extractFromSingleUri(primaryUri, request.authToken);
  if (
    !thumb &&
    primaryUri.startsWith('file://') &&
    request.fallbackUri &&
    request.fallbackUri !== primaryUri
  ) {
    request.onCacheInvalidated?.();
    thumb = await extractFromSingleUri(request.fallbackUri, request.authToken);
  }

  if (!thumb) {
    failedThumbnailKeys.add(cacheKey);
    return null;
  }

  const width =
    typeof thumb.width === 'number' && Number.isFinite(thumb.width) && thumb.width > 0
      ? thumb.width
      : undefined;
  const height =
    typeof thumb.height === 'number' && Number.isFinite(thumb.height) && thumb.height > 0
      ? thumb.height
      : undefined;

  cacheThumbnail(cacheKey, thumb, { width, height });
  if (primaryUri !== cacheKey) {
    setThumbnailAlias(primaryUri, cacheKey);
  }

  // Persist JPEG poster asynchronously without blocking immediate UI render or releasing
  // the live VideoThumbnail handle that active views may still hold. Once written, promote
  // the cache slot to the immutable disk JPEG URI so subsequent mounts recycle reliably.
  void persistThumbnailToDisk(thumb, cacheKey, request.scope)
    .then((diskUri) => {
      if (!diskUri) return;
      const diskSource = { uri: diskUri };
      cacheThumbnail(cacheKey, diskSource, { width, height }, { skipReleaseReplaced: true });
      if (primaryUri !== cacheKey) {
        setThumbnailAlias(primaryUri, cacheKey);
      }
    })
    .catch(() => null);

  return {
    source: thumb,
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
  };
}

function pumpQueue(): void {
  if (thumbnailExtractionPauseCount > 0) return;
  while (activeWorkers < THUMBNAIL_MAX_CONCURRENCY && pendingQueue.length > 0) {
    const ordered = selectThumbnailExtractionOrder(pendingQueue);
    const next = ordered[0];
    const idx = pendingQueue.indexOf(next);
    if (idx >= 0) pendingQueue.splice(idx, 1);
    activeWorkers += 1;

    void (async () => {
      let result: ThumbnailResult | null = null;
      try {
        result = await executeThumbnailJob(next);
      } catch {
        result = null;
      } finally {
        inFlightRequests.delete(next.cacheKey);
        activeWorkers = Math.max(0, activeWorkers - 1);
      }
      next.resolve(result);
      pumpQueue();
    })();
  }
}

export function requestVideoThumbnail(
  request: VideoThumbnailRequest,
): Promise<ThumbnailResult | null> {
  if (Platform.OS === 'web') {
    return Promise.resolve(null);
  }

  const primaryUri = request.uri.trim();
  const cacheKey = request.cacheKey?.trim() || primaryUri;
  if (!primaryUri || !cacheKey) {
    return Promise.resolve(null);
  }

  if (request.forceRetry) {
    failedThumbnailKeys.delete(cacheKey);
  } else {
    const memHit = getCachedThumbnailResult(cacheKey) ?? getCachedThumbnailResult(primaryUri);
    if (memHit) {
      return Promise.resolve(memHit);
    }

    const diskUri = readDiskPosterUri(cacheKey, request.scope);
    if (diskUri) {
      const diskSource = { uri: diskUri };
      cacheThumbnail(cacheKey, diskSource);
      if (primaryUri !== cacheKey) {
        setThumbnailAlias(primaryUri, cacheKey);
      }
      return Promise.resolve({ source: diskSource, diskUri });
    }

    if (failedThumbnailKeys.has(cacheKey)) {
      return Promise.resolve(null);
    }
  }

  const priorityScore = request.priority ? 10 : 0;
  const existing = inFlightRequests.get(cacheKey);
  if (existing) {
    if (priorityScore > existing.priority) {
      existing.priority = priorityScore;
    }
    return existing.promise;
  }

  let resolveFn!: (result: ThumbnailResult | null) => void;
  const promise = new Promise<ThumbnailResult | null>((resolve) => {
    resolveFn = resolve;
  });

  const entry: QueueEntry = {
    cacheKey,
    request: { ...request, uri: primaryUri, cacheKey },
    priority: priorityScore,
    order: enqueueOrder,
    promise,
    resolve: resolveFn,
  };
  enqueueOrder += 1;
  inFlightRequests.set(cacheKey, entry);
  pendingQueue.push(entry);
  pumpQueue();
  return promise;
}

export function prefetchVideoThumbnail(request: VideoThumbnailRequest): void {
  if (Platform.OS === 'web') return;
  void requestVideoThumbnail({ ...request, priority: true }).catch(() => null);
}
