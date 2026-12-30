import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type {
  VideoContainerInspection,
  VideoNormalizationResult,
} from '../../../../modules/starmiro-video-normalizer';
import { createMockExpoFsModule, resetMockExpoFs, setMockFsDefaultInfo } from './mock-expo-fs';

void mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
}));

void mock.module('expo-modules-core', () => ({
  requireOptionalNativeModule: () => null,
}));

void mock.module('expo-file-system', createMockExpoFsModule);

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
    resetMockExpoFs();
    setMockFsDefaultInfo({ exists: true, size: 1024 });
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

  it('re-stages cached passthrough results when the staged sandbox file is evicted', async () => {
    let calls = 0;
    const runtime = makeRuntime({
      normalize: async () => {
        calls += 1;
        return {
          normalized: false,
          uri: `file:///cache/starmiro-normalized-videos/src-${calls}.mov`,
          fileName: 'IMG_2409.MOV',
          mimeType: 'video/quicktime',
          bytes: 2048,
          width: 720,
          height: 1280,
          durationSec: 8,
          fps: 30,
          reason: 'ok',
        };
      },
    });

    const input = {
      localUri: 'file:///var/mobile/Media/DCIM/IMG_2409.MOV',
      fileName: 'IMG_2409.MOV',
      mimeType: 'video/quicktime',
      bytes: 2048,
    };

    const first = await normalizeReferenceVideoForGateway(input, runtime, () => true);
    expect(first.uri).toBe('file:///cache/starmiro-normalized-videos/src-1.mov');
    expect(first.normalized).toBe(false);
    expect(calls).toBe(1);

    const second = await normalizeReferenceVideoForGateway(input, runtime, () => true);
    expect(second.uri).toBe(first.uri);
    expect(calls).toBe(1);

    // Distinct staged sandbox URI with normalized=false must still be re-staged if evicted.
    const third = await normalizeReferenceVideoForGateway(input, runtime, () => false);
    expect(third.uri).toBe('file:///cache/starmiro-normalized-videos/src-2.mov');
    expect(calls).toBe(2);
  });

  it('skips existsCheck for un-staged original passthrough and infers mov container from mimeType', async () => {
    let existsChecks = 0;
    const runtime = makeRuntime({
      normalize: async () => ({
        normalized: false,
        uri: 'file:///local/rawclip',
        fileName: 'rawclip',
        mimeType: 'video/quicktime',
        bytes: 2048,
        width: 720,
        height: 1280,
        durationSec: 8,
        fps: 30,
        reason: 'ok',
      }),
    });

    const input = {
      localUri: 'file:///local/rawclip',
      fileName: 'rawclip',
      bytes: 2048,
    };
    const first = await normalizeReferenceVideoForGateway(input, runtime, () => {
      existsChecks += 1;
      return false;
    });
    const second = await normalizeReferenceVideoForGateway(input, runtime, () => {
      existsChecks += 1;
      return false;
    });
    expect(first.container).toBe('mov');
    expect(first.mimeType).toBe('video/quicktime');
    expect(second.container).toBe('mov');
    expect(existsChecks).toBe(0);
  });

  it('stages out-of-sandbox videos before reading track facts, protects active input from pruning, and surfaces AVAsset load errors', async () => {
    const src = await (
      globalThis as unknown as {
        Bun: { file: (u: URL) => { text: () => Promise<string> } };
      }
    ).Bun.file(
      new URL(
        '../../../../modules/starmiro-video-normalizer/ios/StarmiroVideoNormalizerModule.swift',
        import.meta.url,
      ),
    ).text();

    const inspectIdx = src.indexOf('static func inspectVideo(url: URL)');
    const normalizeIdx = src.indexOf('static func normalizeVideo(');
    expect(inspectIdx).toBeGreaterThan(-1);
    expect(normalizeIdx).toBeGreaterThan(inspectIdx);

    const inspectBody = src.slice(inspectIdx, normalizeIdx);
    expect(inspectBody.indexOf('stageSourceIfNeeded(')).toBeGreaterThan(-1);
    expect(inspectBody.indexOf('stageSourceIfNeeded(')).toBeLessThan(
      inspectBody.indexOf('inspectIsoBmffBoxes('),
    );
    expect(inspectBody.indexOf('stageSourceIfNeeded(')).toBeLessThan(
      inspectBody.indexOf('readTrackFacts('),
    );

    const normalizeBody = src.slice(normalizeIdx, src.indexOf('private static func prepareCacheDirectory'));
    expect(normalizeBody.indexOf('stageSourceIfNeeded(')).toBeGreaterThan(-1);
    expect(normalizeBody.indexOf('stageSourceIfNeeded(')).toBeLessThan(
      normalizeBody.indexOf('inspectIsoBmffBoxes('),
    );
    expect(normalizeBody.indexOf('stageSourceIfNeeded(')).toBeLessThan(
      normalizeBody.indexOf('readTrackFacts('),
    );
    expect(normalizeBody).toContain('keepStagedOutput = true');
    expect(normalizeBody).toContain('pruneCacheDirectory(cacheDir, excluding: url)');

    // Async non-blocking contract (zero DispatchSemaphore or group.wait), APFS clone first,
    // cache alignment, progress events, cancellation, and PR 1 NetworkCostMonitor preserved.
    expect(src).toContain('asset.load(.tracks, .duration)');
    expect(src).toContain('asset.cancelLoading()');
    expect(src).toContain('tracks_load');
    expect(src).not.toContain('DispatchSemaphore');
    expect(src).not.toContain('group.wait()');
    expect(src).toContain('await writer.finishWriting()');
    expect(src).toContain('static let maxCachedFiles = 12');
    expect(src).toContain('Events("onNormalizationProgress")');
    expect(src).toContain('AsyncFunction("cancelNormalization")');
    expect(src).toContain('NetworkCostMonitor');
    expect(src).toContain('getNetworkCostStatus');
    expect(src).toContain('let canPass1 = !force &&');
    expect(src).toContain('videoOutput.alwaysCopiesSampleData = lowFpsNeedsDup');
    expect(src).toContain('min(8_000_000, estimated)');
    expect(src).toContain('autoreleasepool');

    const stageStart = src.indexOf('private static func stageSourceIfNeeded(');
    const stageEnd = src.indexOf('private static func pruneCacheDirectory(', stageStart);
    const stageBody = src.slice(stageStart, stageEnd);
    expect(stageBody.indexOf('fm.copyItem(at: url, to: stagedURL)')).toBeGreaterThan(-1);
    expect(stageBody.indexOf('fm.copyItem(at: url, to: stagedURL)')).toBeLessThan(
      stageBody.indexOf('FileHandle(forReadingFrom: url)'),
    );
  });

  it('forwards progress events, triggers native cancellation on AbortSignal, and enforces 12-entry LRU cache', async () => {
    const progressEvents: { uri: string; phase: string; progress: number }[] = [];
    const cancelledUris: (string | undefined)[] = [];
    let listenerCb: ((ev: { uri: string; phase: 'inspect' | 'pass1' | 'pass2'; progress: number }) => void) | null = null;
    let removed = false;
    const controller = new AbortController();

    const runtime = {
      isNativeAvailable: () => true,
      inspectVideo: async () => null,
      addNormalizationProgressListener: (cb: typeof listenerCb extends infer T ? Exclude<T, null> : never) => {
        listenerCb = cb;
        return {
          remove: () => {
            removed = true;
            listenerCb = null;
          },
        };
      },
      cancelNormalization: async (uri?: string) => {
        cancelledUris.push(uri);
        return true;
      },
      normalizeVideo: async (uri: string) => {
        listenerCb?.({ uri: 'file:///other.mp4', phase: 'pass1', progress: 0.2 });
        listenerCb?.({ uri, phase: 'pass2', progress: 0.5 });
        controller.abort();
        return {
          normalized: true,
          mode: 'transcode' as const,
          uri: `file:///cache/${encodeURIComponent(uri)}.mp4`,
          mimeType: 'video/mp4',
          bytes: 2048,
          width: 720,
          height: 1280,
          durationSec: 10,
          fps: 30,
          reason: 'elst_multi_entry',
        };
      },
    };

    const res = await normalizeReferenceVideoForGateway(
      {
        localUri: 'file:///clip-progress.mov',
        fileName: 'clip-progress.mov',
        onProgress: (ev) => progressEvents.push(ev),
        signal: controller.signal,
      },
      runtime,
      () => true,
    );
    expect(res.normalized).toBe(true);
    expect(progressEvents).toEqual([
      { uri: 'file:///clip-progress.mov', phase: 'pass2', progress: 0.5 },
    ]);
    expect(cancelledUris).toEqual(['file:///clip-progress.mov']);
    expect(removed).toBe(true);

    // Pre-aborted signal fails fast before invoking native module.
    const preAborted = new AbortController();
    preAborted.abort();
    await expect(
      normalizeReferenceVideoForGateway(
        { localUri: 'file:///aborted.mp4', fileName: 'aborted.mp4', signal: preAborted.signal },
        runtime,
        () => true,
      ),
    ).rejects.toThrow();

    // Cache holds 12 entries before evicting the oldest.
    let normCalls = 0;
    const cacheRuntime = makeRuntime({
      normalize: async (uri) => {
        normCalls += 1;
        return {
          normalized: true,
          mode: 'passthrough',
          uri: `file:///cache/norm-${normCalls}-${uri.split('/').pop()}`,
          mimeType: 'video/mp4',
          bytes: 1024,
          width: 720,
          height: 1280,
          durationSec: 6,
          fps: 30,
          reason: 'dref_non_url',
        };
      },
    });
    for (let i = 0; i < 13; i += 1) {
      await normalizeReferenceVideoForGateway(
        { localUri: `file:///clip-${i}.mov`, fileName: `clip-${i}.mov` },
        cacheRuntime,
        () => true,
      );
    }
    expect(normCalls).toBe(13);
    await normalizeReferenceVideoForGateway(
      { localUri: 'file:///clip-12.mov', fileName: 'clip-12.mov' },
      cacheRuntime,
      () => true,
    );
    expect(normCalls).toBe(13);
    await normalizeReferenceVideoForGateway(
      { localUri: 'file:///clip-0.mov', fileName: 'clip-0.mov' },
      cacheRuntime,
      () => true,
    );
    expect(normCalls).toBe(14);
  });

  it('declares NormalizationCancelToken with internal visibility for internal StarmiroVideoNormalizerCore.normalizeVideo', async () => {
    const bunFile = (
      globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }
    ).Bun.file;
    const swiftSource = await bunFile(
      new URL(
        '../../../../modules/starmiro-video-normalizer/ios/StarmiroVideoNormalizerModule.swift',
        import.meta.url,
      ),
    ).text();
    expect(swiftSource).toMatch(/^\s*internal\s+final\s+class\s+NormalizationCancelToken\b/m);
    expect(swiftSource).not.toMatch(/^\s*private\s+final\s+class\s+NormalizationCancelToken\b/m);
  });

  it('returns inspect_error and logs redacted warning when inspectVideo throws', async () => {
    const warnings: unknown[][] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    try {
      const throwingRuntime = makeRuntime({
        inspect: async () => {
          throw new Error('AVErrorSandboxExtensionDenied token=secret_abc');
        },
      });
      const result = await inspectLocalVideoGatewayCompliance(
        'file:///photos/clip.mov',
        throwingRuntime,
      );
      expect(result).toEqual({
        compliant: false,
        reason: 'inspect_error',
      });
      expect(warnings).toHaveLength(1);
      const serialized = JSON.stringify(warnings[0]);
      expect(serialized).toContain('AVErrorSandboxExtensionDenied');
      expect(serialized).toContain('token=[REDACTED]');
      expect(serialized).not.toContain('secret_abc');
    } finally {
      console.warn = origWarn;
    }
  });
});
