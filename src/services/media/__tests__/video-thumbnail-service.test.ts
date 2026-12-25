import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { VideoThumbnail } from 'expo-video';

const CACHE_DIR_URI = 'file:///tmp/starmiro-thumb-test';
const fsStore = new Map<string, Uint8Array>();
const fsMtime = new Map<string, number>();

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

class MockDirectory {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    const segs = parts.map((p) => (typeof p === 'string' ? p : p.uri));
    this.uri = segs.join('/').replace(/\/+/g, '/').replace('file:/', 'file:///');
  }
  get exists(): boolean {
    const prefix = `${this.uri.replace(/\/$/, '')}/`;
    for (const k of fsStore.keys()) {
      if (k.startsWith(prefix)) return true;
    }
    return false;
  }
  create(): void {
    // no-op virtual directory
  }
  list(): MockFile[] {
    const prefix = `${this.uri.replace(/\/$/, '')}/`;
    const out: MockFile[] = [];
    for (const k of fsStore.keys()) {
      if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
        out.push(new MockFile(k));
      }
    }
    return out;
  }
}

class MockFile {
  uri: string;
  name: string;
  constructor(first: string | { uri: string }, ...segments: string[]) {
    if (typeof first === 'string') {
      const normalized = first.startsWith('file://') ? first : `file://${first}`;
      this.uri =
        segments.length > 0
          ? `${normalized.replace(/\/$/, '')}/${segments.join('/')}`
          : normalized;
    } else {
      const base = first.uri.replace(/\/$/, '');
      this.uri = `${base}/${segments.join('/')}`;
    }
    const parts = this.uri.split('/');
    this.name = parts[parts.length - 1] ?? '';
  }
  get exists(): boolean {
    return fsStore.has(this.uri);
  }
  get size(): number {
    return fsStore.get(this.uri)?.byteLength ?? 0;
  }
  info() {
    const data = fsStore.get(this.uri);
    return {
      exists: Boolean(data),
      size: data?.byteLength ?? 0,
      modificationTime: fsMtime.get(this.uri) ?? 0,
    };
  }
  create(): void {
    // no-op
  }
  async bytes(): Promise<Uint8Array> {
    return fsStore.get(this.uri) ?? new Uint8Array(0);
  }
  async write(data: Uint8Array): Promise<void> {
    fsStore.set(this.uri, new Uint8Array(data));
    fsMtime.set(this.uri, Date.now());
  }
  delete(): void {
    fsStore.delete(this.uri);
    fsMtime.delete(this.uri);
  }
}

void mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
}));

void mock.module('expo-file-system', () => ({
  Directory: MockDirectory,
  File: MockFile,
  Paths: { cache: { uri: CACHE_DIR_URI } },
}));

void mock.module('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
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
  THUMBNAIL_MAX_CONCURRENCY,
  THUMBNAIL_RETRY_TIMES_SEC,
  buildThumbnailDiskFileName,
  buildThumbnailDiskScope,
  clearFailedThumbnailMemory,
  requestVideoThumbnail,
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
    fsStore.clear();
    fsMtime.clear();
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
});
