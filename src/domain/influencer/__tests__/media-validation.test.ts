import { afterEach, describe, expect, it } from 'bun:test';
import {
  hasValidIsoBmffHeader,
  normalizePickedVideoDurationSec,
  normalizeUploadMimeType,
  readValidatedUploadBlob,
  resolvePickedVideoContainer,
  validateImageCandidate,
  validatePresignUploadTarget,
  validateVideoCandidate,
} from '../media-validation';

describe('media validation and R2 presign guard', () => {
  it('flags videos over 30s as needs_trim and rejects <4s or unsupported containers', () => {
    expect(
      validateVideoCandidate({ container: 'mp4', durationSec: 12, width: 1080, height: 1920, fps: 30 }),
    ).toEqual({ status: 'valid' });

    const longClip = validateVideoCandidate({
      container: 'mov',
      durationSec: 45,
      width: 1080,
      height: 1920,
      fps: 30,
    });
    expect(longClip.status).toBe('needs_trim');

    const tooShort = validateVideoCandidate({
      container: 'mp4',
      durationSec: 3,
      width: 1080,
      height: 1920,
      fps: 30,
    });
    expect(tooShort.status).toBe('invalid');
  });

  it('rejects oversized or unsupported images', () => {
    expect(validateImageCandidate({ bytes: 1024, mimeType: 'image/webp' }).ok).toBe(true);
    expect(validateImageCandidate({ bytes: 6 * 1024 * 1024, mimeType: 'image/png' }).ok).toBe(false);
    expect(validateImageCandidate({ bytes: 1024, mimeType: 'image/gif' }).ok).toBe(false);
  });

  it('enforces R2 hostname allowlist and strips/rejects dangerous headers', () => {
    const valid = validatePresignUploadTarget(
      'https://bucket.account.r2.cloudflarestorage.com/object-key?X-Amz-Signature=abc',
      { Host: 'evil.com', 'Content-Type': 'video/mp4' },
    );
    expect(valid.ok).toBe(true);
    expect(valid.cleanHeaders).toEqual({ 'Content-Type': 'video/mp4' });

    expect(validatePresignUploadTarget('https://evil.example.com/upload').ok).toBe(false);
    expect(
      validatePresignUploadTarget('https://bucket.r2.cloudflarestorage.com/x', {
        Authorization: 'Bearer secret',
      }).ok,
    ).toBe(false);
  });

  it('normalizes mime types and resolves octet-stream from filenames', () => {
    expect(normalizeUploadMimeType('image/jpg; charset=utf-8', 'photo.jpg')).toBe('image/jpeg');
    expect(normalizeUploadMimeType('video/x-quicktime', 'clip.mov')).toBe('video/quicktime');
    expect(normalizeUploadMimeType('application/octet-stream', 'look.webp')).toBe('image/webp');
    expect(normalizeUploadMimeType(undefined, 'clip.MP4')).toBe('video/mp4');
  });

  it('normalizes picked video duration across web seconds and native milliseconds', () => {
    expect(normalizePickedVideoDurationSec(5.2, 'web')).toBe(5);
    expect(normalizePickedVideoDurationSec(4.6, 'web')).toBe(5);
    expect(normalizePickedVideoDurationSec(0.4, 'web')).toBe(1);
    expect(normalizePickedVideoDurationSec(5200, 'ios')).toBe(5);
    expect(normalizePickedVideoDurationSec(15400, 'android')).toBe(15);
    expect(normalizePickedVideoDurationSec(0, 'web')).toBeUndefined();
    expect(normalizePickedVideoDurationSec(null, 'ios')).toBeUndefined();
    expect(normalizePickedVideoDurationSec(Number.NaN, 'web')).toBeUndefined();
  });

  it('resolves mp4 and mov containers from blob URIs via fileName or mimeType', () => {
    expect(
      resolvePickedVideoContainer({
        uri: 'blob:https://app.omnimux.ai/0b47a0b0-1234',
        fileName: 'clip.MOV',
        mimeType: '',
      }),
    ).toBe('mov');
    expect(
      resolvePickedVideoContainer({
        uri: 'blob:https://app.omnimux.ai/0b47a0b0-1234',
        fileName: 'video',
        mimeType: 'video/quicktime; codecs="avc1"',
      }),
    ).toBe('mov');
    expect(
      resolvePickedVideoContainer({
        uri: 'blob:https://app.omnimux.ai/0b47a0b0-1234',
        mimeType: 'video/x-quicktime',
      }),
    ).toBe('mov');
    expect(
      resolvePickedVideoContainer({
        uri: 'blob:https://app.omnimux.ai/0b47a0b0-1234',
        fileName: 'sample.mp4',
        mimeType: 'video/mp4',
      }),
    ).toBe('mp4');
    expect(
      resolvePickedVideoContainer({
        uri: 'blob:https://app.omnimux.ai/0b47a0b0-1234',
        fileName: 'clip.mkv',
        mimeType: 'video/x-matroska',
      }),
    ).toBe('other');
  });

  it('validates ISO BMFF header box signatures for mp4/mov bytes', () => {
    const ftyp = new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const moov = new Uint8Array([0, 0, 0, 8, 0x6d, 0x6f, 0x6f, 0x76]);
    const html = new TextEncoder().encode('<html><body>502</body></html>');
    const json = new TextEncoder().encode('{"error":"upstream failed"}');

    expect(hasValidIsoBmffHeader(ftyp)).toBe(true);
    expect(hasValidIsoBmffHeader(moov)).toBe(true);
    expect(hasValidIsoBmffHeader(html)).toBe(false);
    expect(hasValidIsoBmffHeader(json)).toBe(false);
    expect(hasValidIsoBmffHeader(new Uint8Array([0, 0, 0, 8]))).toBe(false);
  });
});

describe('readValidatedUploadBlob preflight guards', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('rejects non-OK media fetches (403/502) before upload', async () => {
    for (const status of [403, 502]) {
      const requestedUrls: string[] = [];
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        requestedUrls.push(String(input));
        return new Response('forbidden or bad gateway', { status });
      }) as typeof fetch;

      await expect(
        readValidatedUploadBlob({
          localUri: 'https://omnimux.ai/api/research/v1/media?t=video',
          fileName: 'ref.mp4',
          mimeType: 'video/mp4',
          maxBytes: 200 * 1024 * 1024,
        }),
      ).rejects.toThrow(status === 403 ? '参考媒体链接已过期' : '无法读取待上传媒体文件 (502)');
      expect(requestedUrls).toEqual(['https://omnimux.ai/api/research/v1/media?t=video']);
    }
  });

  it('rejects non-ISOBMFF video blobs before upload', async () => {
    const requestedUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requestedUrls.push(String(input));
      return new Response('{"error":"not a video"}', {
        status: 200,
        headers: { 'Content-Type': 'video/mp4' },
      });
    }) as typeof fetch;

    await expect(
      readValidatedUploadBlob({
        localUri: 'blob:https://app.omnimux.ai/invalid-mp4',
        fileName: 'ref.mp4',
        mimeType: 'video/mp4',
        maxBytes: 200 * 1024 * 1024,
      }),
    ).rejects.toThrow('视频文件内容损坏或格式不受支持');
    expect(requestedUrls).toEqual(['blob:https://app.omnimux.ai/invalid-mp4']);
  });
});
