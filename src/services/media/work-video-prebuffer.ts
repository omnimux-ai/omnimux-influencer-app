import { createVideoPlayer, type VideoPlayer } from 'expo-video';
import { Platform } from 'react-native';
import type { IdentityStorageScope } from '@/domain/influencer/identity-scope';
import type { NetworkPrefetchMode } from '@/domain/influencer/image-prefetch-policy';
import { resolveTaskVideoBufferOptions } from '@/domain/influencer/video-viewer';
import { normalizeRemoteCacheKeyUrl } from '@/domain/influencer/work-media-cache';
import {
  WORKS_PREBUFFER_IDLE_TTL_MS,
  WORKS_VIEWPORT_CELLULAR_PREBUFFER_LIMIT,
  WORKS_VIEWPORT_WIFI_PREBUFFER_LIMIT,
} from '@/domain/influencer/works-video-prewarm';
import { buildVideoCardSource } from './video-thumbnail-service';

interface PrebufferEntry {
  scopedKey: string;
  scope: string;
  normalizedUri: string;
  player: VideoPlayer;
  statusSub: { remove: () => void } | null;
  ttlTimer: ReturnType<typeof setTimeout> | null;
}

const prebufferPool = new Map<string, PrebufferEntry>();

function normalizeScopeKey(scope?: IdentityStorageScope | null): string {
  return typeof scope === 'string' && scope.trim().length > 0 ? scope.trim() : 'guest';
}

function buildScopedKey(scope: string, cacheKey: string): string {
  return `${scope}:${cacheKey}`;
}

export function resolvePrebufferPoolCap(networkMode: NetworkPrefetchMode): number {
  if (Platform.OS === 'web') return 0;
  if (networkMode === 'offline') return 0;
  if (networkMode === 'cellular') return WORKS_VIEWPORT_CELLULAR_PREBUFFER_LIMIT;
  return WORKS_VIEWPORT_WIFI_PREBUFFER_LIMIT;
}

function disposeEntryResources(entry: PrebufferEntry, releasePlayer: boolean): void {
  if (entry.ttlTimer) {
    clearTimeout(entry.ttlTimer);
    entry.ttlTimer = null;
  }
  if (entry.statusSub) {
    try {
      entry.statusSub.remove();
    } catch {
      // Ignore listener removal errors on already-released players.
    }
    entry.statusSub = null;
  }
  if (releasePlayer) {
    try {
      entry.player.pause();
    } catch {
      // Ignore pause errors on already-released players.
    }
    try {
      entry.player.release?.();
    } catch {
      // Ignore native release errors on already-released players.
    }
  }
}

function evictEntry(scopedKey: string): void {
  const entry = prebufferPool.get(scopedKey);
  if (!entry) return;
  prebufferPool.delete(scopedKey);
  disposeEntryResources(entry, true);
}

function scheduleEntryTtl(entry: PrebufferEntry): void {
  if (entry.ttlTimer) {
    clearTimeout(entry.ttlTimer);
  }
  entry.ttlTimer = setTimeout(() => {
    const current = prebufferPool.get(entry.scopedKey);
    if (current === entry) {
      evictEntry(entry.scopedKey);
    }
  }, WORKS_PREBUFFER_IDLE_TTL_MS);
  if (typeof (entry.ttlTimer as unknown as { unref?: () => void }).unref === 'function') {
    (entry.ttlTimer as unknown as { unref: () => void }).unref();
  }
}

function enforcePoolCap(cap: number): void {
  while (prebufferPool.size > cap) {
    const oldestKey = prebufferPool.keys().next().value;
    if (oldestKey === undefined) break;
    evictEntry(oldestKey);
  }
}

/**
 * Prebuffers the head of a remote work video using a paused, muted native `VideoPlayer`
 * inside a bounded, account-scoped LRU pool.
 */
export function prebufferWorkVideo(params: {
  uri: string;
  authToken?: string | null;
  cacheKey?: string | null;
  scope?: IdentityStorageScope | null;
  networkMode: NetworkPrefetchMode;
}): boolean {
  const cap = resolvePrebufferPoolCap(params.networkMode);
  if (cap <= 0) return false;

  const cleanUri = typeof params.uri === 'string' ? params.uri.trim() : '';
  if (!cleanUri || cleanUri.startsWith('file://') || !/^https?:\/\//i.test(cleanUri)) {
    return false;
  }

  const normalizedUri = normalizeRemoteCacheKeyUrl(cleanUri);
  if (!normalizedUri) return false;

  const scope = normalizeScopeKey(params.scope);
  const effectiveCacheKey = params.cacheKey?.trim() || normalizedUri;
  const scopedKey = buildScopedKey(scope, effectiveCacheKey);

  const existing = prebufferPool.get(scopedKey);
  if (existing && existing.normalizedUri === normalizedUri) {
    let healthy = true;
    try {
      healthy = existing.player.status !== 'error';
    } catch {
      healthy = false;
    }
    if (healthy) {
      prebufferPool.delete(scopedKey);
      prebufferPool.set(scopedKey, existing);
      scheduleEntryTtl(existing);
      enforcePoolCap(cap);
      return true;
    }
    evictEntry(scopedKey);
  } else if (existing) {
    evictEntry(scopedKey);
  }

  let player: VideoPlayer;
  try {
    const source = buildVideoCardSource(cleanUri, params.authToken);
    player = createVideoPlayer(source);
    player.loop = true;
    player.muted = true;
    player.timeUpdateEventInterval = 0;
    try {
      player.audioMixingMode = 'mixWithOthers';
    } catch {
      // Ignore platform differences for audio mixing mode.
    }
    try {
      player.bufferOptions = resolveTaskVideoBufferOptions({
        isLocalFile: false,
        phase: 'prebuffer',
        networkMode: params.networkMode,
      });
    } catch {
      // Ignore unsupported buffer options on older runtimes.
    }
    try {
      player.pause();
    } catch {
      // Ignore pause errors during initialization.
    }
  } catch {
    return false;
  }

  const entry: PrebufferEntry = {
    scopedKey,
    scope,
    normalizedUri,
    player,
    statusSub: null,
    ttlTimer: null,
  };

  try {
    entry.statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'error' && prebufferPool.get(scopedKey) === entry) {
        evictEntry(scopedKey);
      }
    });
  } catch {
    entry.statusSub = null;
  }

  prebufferPool.set(scopedKey, entry);
  scheduleEntryTtl(entry);
  enforcePoolCap(cap);
  return true;
}

/**
 * Transfers ownership of a healthy prebuffered `VideoPlayer` to the caller (which must call `.release()`).
 * Returns `null` when unavailable, errored, or belonging to another account scope.
 */
export function claimPrebufferedWorkVideo(params: {
  uri: string;
  cacheKey?: string | null;
  scope?: IdentityStorageScope | null;
}): VideoPlayer | null {
  if (Platform.OS === 'web') return null;

  const cleanUri = typeof params.uri === 'string' ? params.uri.trim() : '';
  if (!cleanUri) return null;
  const normalizedUri = normalizeRemoteCacheKeyUrl(cleanUri);
  if (!normalizedUri) return null;

  const scope = normalizeScopeKey(params.scope);
  const effectiveCacheKey = params.cacheKey?.trim() || normalizedUri;
  const scopedKey = buildScopedKey(scope, effectiveCacheKey);

  const entry = prebufferPool.get(scopedKey);
  if (!entry) return null;

  if (entry.normalizedUri !== normalizedUri) {
    evictEntry(scopedKey);
    return null;
  }

  let healthy = true;
  try {
    healthy = entry.player.status !== 'error';
  } catch {
    healthy = false;
  }
  if (!healthy) {
    evictEntry(scopedKey);
    return null;
  }

  prebufferPool.delete(scopedKey);
  disposeEntryResources(entry, false);
  return entry.player;
}

/**
 * Releases pooled prebuffer players for a specific scope, or all scopes when omitted.
 */
export function clearPrebufferedWorkVideos(scope?: IdentityStorageScope | null): void {
  if (scope === undefined) {
    for (const key of Array.from(prebufferPool.keys())) {
      evictEntry(key);
    }
    return;
  }
  const targetScope = normalizeScopeKey(scope);
  for (const [key, entry] of Array.from(prebufferPool.entries())) {
    if (entry.scope === targetScope) {
      evictEntry(key);
    }
  }
}

export function getPrebufferedWorkVideoCountForTest(): number {
  return prebufferPool.size;
}
