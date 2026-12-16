import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { VideoPlayer, VideoThumbnail } from 'expo-video';

const CACHE_DIR_URI = 'file:///tmp/starmiro-test-cache';
const fsStore = new Map<string, Uint8Array>();

const manipulateCalls: unknown[] = [];
const saveAsyncCalls: unknown[] = [];
let mockSavedUri = 'file:///tmp/manipulator-cache/output.jpg';
let mockRenderError: Error | null = null;
let mockSaveError: Error | null = null;

let thumbReleaseCount = 0;
let contextReleaseCount = 0;
let renderedReleaseCount = 0;

class MockFile {
  uri: string;
  name: string;

  constructor(first: string | { uri: string }, ...segments: string[]) {
    if (typeof first === 'string') {
      const normalized = first.startsWith('file://') ? first : `file://${first}`;
      this.uri = segments.length > 0 ? `${normalized.replace(/\/$/, '')}/${segments.join('/')}` : normalized;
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

  async bytes(): Promise<Uint8Array> {
    return fsStore.get(this.uri) ?? new Uint8Array(0);
  }

  async write(data: Uint8Array): Promise<void> {
    fsStore.set(this.uri, new Uint8Array(data));
  }

  delete(): void {
    fsStore.delete(this.uri);
  }
}

void mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
}));

void mock.module('expo-file-system', () => ({
  File: MockFile,
  Paths: { cache: { uri: CACHE_DIR_URI } },
}));

void mock.module('expo-image-manipulator', () => ({
  SaveFormat: {
    JPEG: 'jpeg',
    PNG: 'png',
    WEBP: 'webp',
  },
  ImageManipulator: {
    manipulate(source: unknown) {
      manipulateCalls.push(source);
      return {
        async renderAsync() {
          if (mockRenderError) {
            throw mockRenderError;
          }
          return {
            async saveAsync(options?: unknown) {
              saveAsyncCalls.push(options);
              if (mockSaveError) {
                throw mockSaveError;
              }
              return { uri: mockSavedUri, width: 1080, height: 1440 };
            },
            release() {
              renderedReleaseCount += 1;
            },
          };
        },
        release() {
          contextReleaseCount += 1;
        },
      };
    },
  },
}));

const { captureNativeVideoFrameToFile } = await import('../video-frame-capture');

const SAMPLE_JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

describe('captureNativeVideoFrameToFile', () => {
  beforeEach(() => {
    fsStore.clear();
    manipulateCalls.length = 0;
    saveAsyncCalls.length = 0;
    mockSavedUri = 'file:///tmp/manipulator-cache/output.jpg';
    mockRenderError = null;
    mockSaveError = null;
    thumbReleaseCount = 0;
    contextReleaseCount = 0;
    renderedReleaseCount = 0;
  });

  it('exports VideoThumbnail via ImageManipulator, writes cache file, removes temp file, and releases handles', async () => {
    const thumb = {
      width: 1080,
      height: 1920,
      requestedTime: 1.2,
      actualTime: 1.2,
      release: () => {
        thumbReleaseCount += 1;
      },
    } as unknown as VideoThumbnail;

    const generateCalls: { times: number[]; options?: { maxWidth?: number } }[] = [];
    const player = {
      generateThumbnailsAsync: async (times: number[], options?: { maxWidth?: number }) => {
        generateCalls.push({ times, options });
        fsStore.set(mockSavedUri, SAMPLE_JPEG_BYTES);
        return [thumb];
      },
    } as unknown as VideoPlayer;

    const captured = await captureNativeVideoFrameToFile(player, 1.24, 13.8, 1080);

    expect(generateCalls).toEqual([{ times: [1.24], options: { maxWidth: 1080 } }]);
    expect(manipulateCalls).toEqual([thumb]);
    expect(saveAsyncCalls).toEqual([{ format: 'jpeg', compress: 0.92 }]);
    expect(captured.uri).toMatch(/^file:\/\/\/tmp\/starmiro-test-cache\/starmiro-frame-.*\.jpg$/);
    expect(captured.fileName).toMatch(/^starmiro-frame-.*\.jpg$/);
    expect(captured.mimeType).toBe('image/jpeg');
    expect(captured.bytes).toBe(SAMPLE_JPEG_BYTES.byteLength);
    expect(captured.timeSec).toBeCloseTo(1.24, 3);
    expect(fsStore.has(captured.uri)).toBe(true);
    expect(fsStore.has(mockSavedUri)).toBe(false);
    expect(renderedReleaseCount).toBe(1);
    expect(contextReleaseCount).toBe(1);
    expect(thumbReleaseCount).toBe(1);
  });

  it('throws clear error when generateThumbnailsAsync returns empty thumbnails', async () => {
    const player = {
      generateThumbnailsAsync: async () => [],
    } as unknown as VideoPlayer;

    await expect(captureNativeVideoFrameToFile(player, 1.2, 10, 1080)).rejects.toThrow(
      '当前时间点暂未截取到画面',
    );
    expect(manipulateCalls).toHaveLength(0);
  });

  it('releases native context/thumbnail handles even when manipulator save fails', async () => {
    mockSaveError = new Error('disk full');
    const thumb = {
      release: () => {
        thumbReleaseCount += 1;
      },
    } as unknown as VideoThumbnail;
    const player = {
      generateThumbnailsAsync: async () => [thumb],
    } as unknown as VideoPlayer;

    await expect(captureNativeVideoFrameToFile(player, 2.0, 10, 1080)).rejects.toThrow('disk full');
    expect(renderedReleaseCount).toBe(1);
    expect(contextReleaseCount).toBe(1);
    expect(thumbReleaseCount).toBe(1);
  });

  it('cleans up intermediate temp file and releases handles when saved frame is empty', async () => {
    fsStore.set(mockSavedUri, new Uint8Array(0));
    const thumb = {
      release: () => {
        thumbReleaseCount += 1;
      },
    } as unknown as VideoThumbnail;
    const player = {
      generateThumbnailsAsync: async () => [thumb],
    } as unknown as VideoPlayer;

    await expect(captureNativeVideoFrameToFile(player, 2.0, 10, 1080)).rejects.toThrow('截取画面为空');
    expect(fsStore.has(mockSavedUri)).toBe(false);
    expect(renderedReleaseCount).toBe(1);
    expect(contextReleaseCount).toBe(1);
    expect(thumbReleaseCount).toBe(1);
  });
});
