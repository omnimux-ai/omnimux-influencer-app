import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type {
  VideoContainerInspection,
  VideoNormalizationResult,
} from '../../../../modules/starmiro-video-normalizer';

void mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
}));

void mock.module('expo-modules-core', () => ({
  requireOptionalNativeModule: () => null,
}));

void mock.module('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///tmp/starmiro-test-cache' } },
  File: class MockFile {
    uri: string;
    name: string;
    constructor(first: string | { uri: string }, ...segments: string[]) {
      if (typeof first === 'string') {
        const normalized = first.startsWith('file://') ? first : `file://${first}`;
        this.uri = segments.length > 0 ? `${normalized.replace(/\/$/, '')}/${segments.join('/')}` : normalized;
      } else {
        this.uri = `${first.uri.replace(/\/$/, '')}/${segments.join('/')}`;
      }
      const parts = this.uri.split('/');
      this.name = parts[parts.length - 1] ?? '';
    }
    info() {
      return { exists: true, size: 1024 };
    }
  },
}));

const {
  inspectLocalVideoGatewayCompliance,
  normalizeReferenceVideoForGateway,
  resetVideoNormalizerCachesForTest,
} = await import('../video-normalizer');

function makeRuntime(opts: {
  available?: boolean;
  inspect?: (uri: string) => Promise<VideoContainerInspection | null>;
  normalize?: (uri: string, options?: { force?: boolean }) => Promise<VideoNormalizationResult>;
}) {
  return {
    isNativeAvailable: () => opts.available ?? true,
    inspectVideo: opts.inspect ?? (async () => null),
    normalizeVideo:
      opts.normalize ??
      (async (uri: string) => ({
        normalized: false,
        uri,
        mimeType: 'video/mp4',
        bytes: 1024,
        width: 720,
        height: 1280,
        durationSec: 10,
        fps: 30,
        reason: 'ok',
      })),
  };
}

describe('video-normalizer service', () => {
  beforeEach(() => {
    resetVideoNormalizerCachesForTest();
  });

  it('returns null from inspectLocalVideoGatewayCompliance for non-file URIs or unavailable runtime', async () => {
    const unavailable = makeRuntime({ available: false });
    expect(await inspectLocalVideoGatewayCompliance('file:///a.mp4', unavailable)).toBeNull();

    const available = makeRuntime({
      inspect: async () => ({
        compliant: false,
        needsNormalization: true,
        reason: 'elst_multi_entry',
        width: 720,
        height: 1280,
        durationSec: 10,
        fps: 30,
        sizeBytes: 1024,
      }),
    });
    expect(await inspectLocalVideoGatewayCompliance('https://files.omnimux.ai/a.mp4', available)).toBeNull();
    expect(await inspectLocalVideoGatewayCompliance('file:///a.mp4', available)).toEqual({
      compliant: false,
      reason: 'elst_multi_entry',
    });
  });

  it('returns original video params when native module is unavailable or URI is remote', async () => {
    const unavailable = makeRuntime({ available: false });
    const res = await normalizeReferenceVideoForGateway(
      {
        localUri: 'file:///clip.mov',
        fileName: 'clip.mov',
        mimeType: 'video/quicktime',
        bytes: 2048,
      },
      unavailable,
    );
    expect(res).toEqual({
      uri: 'file:///clip.mov',
      fileName: 'clip.mov',
      container: 'mov',
      mimeType: 'video/quicktime',
      bytes: 2048,
      normalized: false,
    });
  });

  it('rewrites container, mimeType, and filename extension to MP4 after normalization and caches the result', async () => {
    let calls = 0;
    const runtime = makeRuntime({
      normalize: async () => {
        calls += 1;
        await Promise.resolve();
        return {
          normalized: true,
          mode: 'passthrough',
          uri: 'file:///cache/norm-1.mp4',
          fileName: 'norm-1.mp4',
          mimeType: 'video/mp4',
          bytes: 4096,
          width: 720,
          height: 1280,
          durationSec: 12,
          fps: 30,
          reason: 'dref_non_url',
        };
      },
    });

    const input = {
      localUri: 'file:///photos/IMG_0001.MOV',
      fileName: 'IMG_0001.MOV',
      mimeType: 'video/quicktime',
      bytes: 8192,
    };

    const [first, second] = await Promise.all([
      normalizeReferenceVideoForGateway(input, runtime, () => true),
      normalizeReferenceVideoForGateway(input, runtime, () => true),
    ]);

    expect(calls).toBe(1);
    expect(first).toEqual({
      uri: 'file:///cache/norm-1.mp4',
      fileName: 'IMG_0001.mp4',
      container: 'mp4',
      mimeType: 'video/mp4',
      bytes: 4096,
      normalized: true,
      mode: 'passthrough',
      reason: 'dref_non_url',
    });
    expect(second).toEqual(first);

    const third = await normalizeReferenceVideoForGateway(input, runtime, () => true);
    expect(calls).toBe(1);
    expect(third.uri).toBe('file:///cache/norm-1.mp4');

    // If the cached output file is evicted from disk, the service re-normalizes cleanly.
    await normalizeReferenceVideoForGateway(input, runtime, () => false);
    expect(calls).toBe(2);
  });

  it('uses separate cache keys for auto vs force normalization', async () => {
    const seenForces: boolean[] = [];
    const runtime = makeRuntime({
      normalize: async (uri, opts) => {
        seenForces.push(Boolean(opts?.force));
        return {
          normalized: Boolean(opts?.force),
          mode: opts?.force ? 'transcode' : undefined,
          uri: opts?.force ? 'file:///cache/forced.mp4' : uri,
          mimeType: 'video/mp4',
          bytes: 2048,
          width: 720,
          height: 1280,
          durationSec: 10,
          fps: 30,
          reason: opts?.force ? 'elst_multi_entry' : 'ok',
        };
      },
    });

    const autoRes = await normalizeReferenceVideoForGateway(
      { localUri: 'file:///clip.mp4', fileName: 'clip.mp4' },
      runtime,
      () => true,
    );
    const forceRes = await normalizeReferenceVideoForGateway(
      { localUri: 'file:///clip.mp4', fileName: 'clip.mp4', force: true },
      runtime,
      () => true,
    );

    expect(seenForces).toEqual([false, true]);
    expect(autoRes.normalized).toBe(false);
    expect(forceRes.normalized).toBe(true);
    expect(forceRes.uri).toBe('file:///cache/forced.mp4');
  });
});
