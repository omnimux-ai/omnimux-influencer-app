import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { VideoThumbnail } from 'expo-video';
import {
  MOCK_CACHE_DIR_URI as CACHE_DIR_URI,
  createMockExpoFsModule,
  mockFsStore as fsStore,
  resetMockExpoFs,
} from './mock-expo-fs';

type ListenerFn = (payload?: unknown) => void;

interface MockPlayerInstance {
  uri: string;
  muted: boolean;
  audioMixingMode?: string;
  status: string;
  released: boolean;
  listeners: Map<string, Set<ListenerFn>>;
  emit: (event: string, payload?: unknown) => void;
  generateCalls: number[][];
}

let createdPlayers: MockPlayerInstance[] = [];
let activeGenerateCalls = 0;
let maxConcurrentGenerateCalls = 0;
let playerFactoryBehavior: (
  instance: MockPlayerInstance,
  times: number[],
) => Promise<VideoThumbnail[]> = async () => [];
let onPlayerCreated: ((instance: MockPlayerInstance) => void) | null = null;
let thumbReleaseCount = 0;

void mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
}));

void mock.module('expo-file-system', createMockExpoFsModule);

void mock.module('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
  ImageManipulator: {
    manipulate() {
      return {
        async renderAsync() {
          return {
            async saveAsync() {
              const outUri = 'file:///tmp/manip-thumb.jpg';
              fsStore.set(outUri, new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));
              return { uri: outUri, width: 480, height: 640 };
            },
            release() {
              // no-op
            },
          };
        },
        release() {
          // no-op
        },
      };
    },
  },
}));

void mock.module('expo-video', () => ({
  createVideoPlayer(source: string | { uri: string }) {
    const uri = typeof source === 'string' ? source : source.uri;
    const listeners = new Map<string, Set<ListenerFn>>();
    const instance: MockPlayerInstance = {
      uri,
      muted: false,
      status: 'loading',
      released: false,
      listeners,
      generateCalls: [],
      emit(event: string, payload?: unknown) {
        const set = listeners.get(event);
        if (!set) return;
        for (const fn of Array.from(set)) {
          fn(payload);
        }
      },
    };
    createdPlayers.push(instance);
    if (onPlayerCreated) {
      queueMicrotask(() => onPlayerCreated?.(instance));
    }
    return {
      get status() {
        return instance.status;
      },
      get muted() {
        return instance.muted;
      },
      set muted(val: boolean) {
        instance.muted = val;
      },
      get audioMixingMode() {
        return instance.audioMixingMode;
      },
      set audioMixingMode(val: string | undefined) {
        instance.audioMixingMode = val;
      },
      addListener(event: string, fn: ListenerFn) {
        let set = listeners.get(event);
        if (!set) {
          set = new Set();
          listeners.set(event, set);
        }
        set.add(fn);
        return {
          remove() {
            set?.delete(fn);
          },
        };
      },
      async generateThumbnailsAsync(times: number[]) {
        instance.generateCalls.push([...times]);
        activeGenerateCalls += 1;
        maxConcurrentGenerateCalls = Math.max(maxConcurrentGenerateCalls, activeGenerateCalls);
        try {
          return await playerFactoryBehavior(instance, times);
        } finally {
          activeGenerateCalls = Math.max(0, activeGenerateCalls - 1);
        }
      },
      release() {
        instance.released = true;
      },
    };
  },
}));

const {
  MAX_THUMBNAIL_CACHE,
  THUMBNAIL_MAX_CONCURRENCY,
  THUMBNAIL_RETRY_TIMES_SEC,
  acquireThumbnailExtractionPause,
  buildThumbnailDiskFileName,
  buildThumbnailDiskScope,
  cacheThumbnail,
  clearFailedThumbnailMemory,
  clearMemoryThumbnailCache,
  getCachedThumbnailResult,
  requestVideoThumbnail,
  resolveCachedVideoPosterSync,
  selectThumbnailExtractionOrder,
  thumbnailCache,
} = await import('../video-thumbnail-service');

function makeThumb(width = 480, height = 640): VideoThumbnail {
  return {
    width,
    height,
    requestedTime: 0,
    actualTime: 0,
    release() {
      thumbReleaseCount += 1;
    },
  } as unknown as VideoThumbnail;
}

describe('video thumbnail service', () => {
  beforeEach(() => {
    resetMockExpoFs();
    thumbnailCache.clear();
    clearFailedThumbnailMemory();
    createdPlayers = [];
    activeGenerateCalls = 0;
    maxConcurrentGenerateCalls = 0;
    thumbReleaseCount = 0;
    onPlayerCreated = null;
    playerFactoryBehavior = async () => [makeThumb()];
  });

  it('sanitizes disk scope, generates single-segment hashed filenames, and sorts queue by priority then FIFO', () => {
    expect(buildThumbnailDiskScope('user_42')).toBe('user_42');
    expect(buildThumbnailDiskScope('mock')).toBe('mock');
    expect(buildThumbnailDiskScope('../evil' as 'guest')).toBe('guest');
    expect(buildThumbnailDiskScope(null)).toBe('guest');

    const f1 = buildThumbnailDiskFileName('task_1:https://files.omnimux.ai/v1.mp4');
    expect(f1).toMatch(/^thumb-[0-9a-f]{16}\.jpg$/);
    expect(f1).not.toContain('/');
    expect(f1).not.toContain('..');

    const ordered = selectThumbnailExtractionOrder([
      { id: 'a', priority: 0, order: 0 },
      { id: 'b', priority: 10, order: 1 },
      { id: 'c', priority: 0, order: 2 },
      { id: 'd', priority: 10, order: 3 },
    ]);
    expect(ordered.map((x) => x.id)).toEqual(['b', 'd', 'a', 'c']);
  });

  it('extracts immediately on sourceChange while status stays loading (iOS buffer-empty fix)', async () => {
    onPlayerCreated = (inst) => {
      // Status stays 'loading' — mimics paused unattached iOS AVPlayer.
      inst.emit('sourceChange', { source: { uri: inst.uri } });
    };

    const result = await requestVideoThumbnail({
      uri: 'https://files.omnimux.ai/out/live.mp4?access=tok',
      cacheKey: 't_live:https://files.omnimux.ai/out/live.mp4',
      scope: 'user_1',
    });

    expect(result).not.toBeNull();
    expect(result?.width).toBe(480);
    expect(result?.height).toBe(640);
    expect(createdPlayers).toHaveLength(1);
    expect(createdPlayers[0].released).toBe(true);
    // Live VideoThumbnail in memory LRU must NOT be prematurely released.
    expect(thumbReleaseCount).toBe(0);
  });

  it('retries [0.1] and [0.5] when t=0 yields empty thumbnails', async () => {
    expect(THUMBNAIL_RETRY_TIMES_SEC).toEqual([0, 0.1, 0.5]);
    onPlayerCreated = (inst) => {
      inst.emit('sourceChange', { source: { uri: inst.uri } });
    };
    playerFactoryBehavior = async (_inst, times) => {
      if (times[0] === 0 || times[0] === 0.1) return [];
      return [makeThumb(720, 1280)];
    };

    const result = await requestVideoThumbnail({
      uri: 'https://files.omnimux.ai/out/pts-offset.mp4',
      cacheKey: 't_pts',
      scope: 'user_1',
    });

    expect(result?.width).toBe(720);
    expect(createdPlayers[0].generateCalls).toEqual([[0], [0.1], [0.5]]);
  });

  it('falls back from stale local file:// to remote fallbackUri and calls onCacheInvalidated', async () => {
    let invalidated = 0;
    onPlayerCreated = (inst) => {
      if (inst.uri.startsWith('file://')) {
        inst.emit('statusChange', { status: 'error' });
      } else {
        inst.emit('sourceChange', { source: { uri: inst.uri } });
      }
    };

    const result = await requestVideoThumbnail({
      uri: 'file:///Caches/stale.mp4',
      fallbackUri: 'https://files.omnimux.ai/out/remote.mp4',
      cacheKey: 't_fallback',
      scope: 'user_1',
      onCacheInvalidated: () => {
        invalidated += 1;
      },
    });

    expect(result).not.toBeNull();
    expect(invalidated).toBe(1);
    expect(createdPlayers.map((p) => p.uri)).toEqual([
      'file:///Caches/stale.mp4',
      'https://files.omnimux.ai/out/remote.mp4',
    ]);
  });

  it('caps concurrent extractions, coalesces duplicate keys, and honors forceRetry after failure', async () => {
    onPlayerCreated = (inst) => {
      inst.emit('sourceChange', { source: { uri: inst.uri } });
    };
    playerFactoryBehavior = async () => {
      await new Promise((r) => setTimeout(r, 15));
      return [makeThumb()];
    };

    const p1 = requestVideoThumbnail({ uri: 'https://files.omnimux.ai/1.mp4', cacheKey: 'k1', scope: 'user_1' });
    const p1Dup = requestVideoThumbnail({ uri: 'https://files.omnimux.ai/1.mp4', cacheKey: 'k1', scope: 'user_1', priority: true });
    const p2 = requestVideoThumbnail({ uri: 'https://files.omnimux.ai/2.mp4', cacheKey: 'k2', scope: 'user_1' });
    const p3 = requestVideoThumbnail({ uri: 'https://files.omnimux.ai/3.mp4', cacheKey: 'k3', scope: 'user_1' });
    const p4 = requestVideoThumbnail({ uri: 'https://files.omnimux.ai/4.mp4', cacheKey: 'k4', scope: 'user_1' });

    await Promise.all([p1, p1Dup, p2, p3, p4]);
    expect(maxConcurrentGenerateCalls).toBeLessThanOrEqual(THUMBNAIL_MAX_CONCURRENCY);
    expect(createdPlayers).toHaveLength(4);

    // Failure memory blocks repeated auto requests until forceRetry is set.
    let shouldFail = true;
    playerFactoryBehavior = async () => (shouldFail ? [] : [makeThumb()]);
    const failed = await requestVideoThumbnail({
      uri: 'https://files.omnimux.ai/fail.mp4',
      cacheKey: 'k_fail',
      scope: 'user_1',
    });
    expect(failed).toBeNull();
    const skipped = await requestVideoThumbnail({
      uri: 'https://files.omnimux.ai/fail.mp4',
      cacheKey: 'k_fail',
      scope: 'user_1',
    });
    expect(skipped).toBeNull();
    expect(createdPlayers).toHaveLength(5);

    shouldFail = false;
    const recovered = await requestVideoThumbnail({
      uri: 'https://files.omnimux.ai/fail.mp4',
      cacheKey: 'k_fail',
      scope: 'user_1',
      forceRetry: true,
    });
    expect(recovered).not.toBeNull();
    expect(createdPlayers).toHaveLength(6);
  });

  it('serves cached disk poster immediately without spinning up a VideoPlayer', async () => {
    const fileName = buildThumbnailDiskFileName('k_disk');
    const diskUri = `${CACHE_DIR_URI}/starmiro-video-thumbs/user_9/${fileName}`;
    fsStore.set(diskUri, new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));

    const result = await requestVideoThumbnail({
      uri: 'https://files.omnimux.ai/disk.mp4',
      cacheKey: 'k_disk',
      scope: 'user_9',
    });

    expect(result?.diskUri).toBe(diskUri);
    expect(createdPlayers).toHaveLength(0);
  });

  it('releases evicted and cleared native VideoThumbnail handles only once no cache key references them', () => {
    const shared = makeThumb();
    cacheThumbnail('shared_a', shared);
    cacheThumbnail('shared_b', shared);
    expect(thumbReleaseCount).toBe(0);

    // Replacing one of two keys leaves the shared handle alive.
    cacheThumbnail('shared_a', { uri: 'file:///disk/shared.jpg' });
    expect(thumbReleaseCount).toBe(0);

    // Replacing the last key releases the native handle.
    cacheThumbnail('shared_b', { uri: 'file:///disk/shared.jpg' });
    expect(thumbReleaseCount).toBe(1);

    // Evicting the oldest handle via LRU cap releases it immediately.
    const oldest = makeThumb();
    cacheThumbnail('evict_0', oldest);
    for (let i = 1; i <= MAX_THUMBNAIL_CACHE; i += 1) {
      cacheThumbnail(`fill_${i}`, { uri: `file:///disk/${i}.jpg` });
    }
    expect(thumbReleaseCount).toBe(2);

    // clearMemoryThumbnailCache releases native handles while keeping disk URI refs.
    const memThumb = makeThumb();
    cacheThumbnail('mem_only', memThumb);
    clearMemoryThumbnailCache();
    expect(thumbReleaseCount).toBe(3);
    expect(thumbnailCache.has('mem_only')).toBe(false);
    expect(thumbnailCache.has(`fill_${MAX_THUMBNAIL_CACHE}`)).toBe(true);
  });

  it('uses raised 48-slot LRU with URI aliases, hydrates disk posters synchronously, and pauses extractions cleanly', async () => {
    expect(MAX_THUMBNAIL_CACHE).toBe(48);

    // Single slot stored under cacheKey while primaryUri resolves via alias map.
    onPlayerCreated = (inst) => {
      inst.emit('sourceChange', { source: { uri: inst.uri } });
    };
    const res = await requestVideoThumbnail({
      uri: 'https://files.omnimux.ai/out/alias.mp4?access=1',
      cacheKey: 't_alias:https://files.omnimux.ai/out/alias.mp4',
      scope: 'user_7',
    });
    expect(res).not.toBeNull();
    expect(thumbnailCache.size).toBe(1);
    expect(getCachedThumbnailResult('https://files.omnimux.ai/out/alias.mp4?access=1')).not.toBeNull();

    // Clear RAM cache and verify synchronous disk hydration recovers the persisted JPEG poster.
    const fileName = buildThumbnailDiskFileName('k_sync_disk');
    const diskUri = `${CACHE_DIR_URI}/starmiro-video-thumbs/user_7/${fileName}`;
    fsStore.set(diskUri, new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));
    clearMemoryThumbnailCache({ dropDiskUris: true });
    const hydrated = resolveCachedVideoPosterSync({
      cacheKey: 'k_sync_disk',
      uri: 'https://files.omnimux.ai/sync.mp4',
      scope: 'user_7',
    });
    expect(hydrated).toEqual({ uri: diskUri });
    expect(getCachedThumbnailResult('k_sync_disk')?.source).toEqual({ uri: diskUri });

    // Pause lease holds queued extractions while allowing disk hits, then drains on release.
    const countBeforePause = createdPlayers.length;
    const releasePause = acquireThumbnailExtractionPause();
    const pendingPromise = requestVideoThumbnail({
      uri: 'https://files.omnimux.ai/paused.mp4',
      cacheKey: 'k_paused',
      scope: 'user_7',
    });
    const diskHitWhilePaused = await requestVideoThumbnail({
      uri: 'https://files.omnimux.ai/sync.mp4',
      cacheKey: 'k_sync_disk',
      scope: 'user_7',
    });
    expect(diskHitWhilePaused?.source).toEqual({ uri: diskUri });
    expect(createdPlayers.length).toBe(countBeforePause);

    releasePause();
    releasePause(); // idempotent second release
    const resumed = await pendingPromise;
    expect(resumed).not.toBeNull();
    expect(createdPlayers.length).toBe(countBeforePause + 1);
  });
});
