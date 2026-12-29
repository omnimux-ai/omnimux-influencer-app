import { File, Paths } from 'expo-file-system';
import {
  ImageManipulator,
  SaveFormat,
  type ImageManipulatorContext,
  type ImageRef,
} from 'expo-image-manipulator';
import type { VideoPlayer, VideoThumbnail } from 'expo-video';
import { Platform } from 'react-native';
import {
  STYLE_FILMSTRIP_COUNT,
  buildFilmstripSampleTimes,
  clampFrameTimeSec,
} from '@/domain/influencer/style-extract';

export interface FilmstripFrame {
  timeSec: number;
  thumbnail?: VideoThumbnail;
  uri?: string;
}

export interface CapturedFrameFile {
  uri: string;
  fileName: string;
  mimeType: string;
  bytes: number;
  timeSec: number;
}

function makeFrameCacheKey(): string {
  const token = Math.random().toString(16).slice(2, 8);
  return `starmiro-frame-${Date.now()}-${token}`;
}

export function releaseFilmstripFrames(frames: readonly FilmstripFrame[]): void {
  for (const frame of frames) {
    try {
      frame.thumbnail?.release?.();
    } catch {
      // Best-effort native thumbnail handle cleanup.
    }
  }
}

export function cleanupCapturedFrameFile(uri?: string | null): void {
  if (!uri || typeof uri !== 'string') return;
  if (Platform.OS === 'web') {
    if (uri.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(uri);
      } catch {
        // Ignore already-revoked object URLs.
      }
    }
    return;
  }
  if (uri.startsWith('file://') && uri.includes('starmiro-frame-')) {
    try {
      const f = new File(uri);
      if (f.exists) {
        f.delete();
      }
    } catch {
      // Cache cleanup is best-effort.
    }
  }
}

export async function generateNativeFilmstrip(
  player: VideoPlayer,
  durationSec: number,
  count: number = STYLE_FILMSTRIP_COUNT,
): Promise<FilmstripFrame[]> {
  const times = buildFilmstripSampleTimes(durationSec, count);
  if (times.length === 0) return [];
  const thumbnails = await player.generateThumbnailsAsync(times, { maxWidth: 160 });
  return thumbnails.map((thumbnail, index) => ({
    timeSec: times[index] ?? clampFrameTimeSec(thumbnail.requestedTime ?? 0, durationSec),
    thumbnail,
  }));
}

export async function captureNativeVideoFrameToFile(
  player: VideoPlayer,
  timeSec: number,
  durationSec: number,
  maxWidth: number = 1080,
): Promise<CapturedFrameFile> {
  const safeTime = clampFrameTimeSec(timeSec, durationSec);
  const thumbs = await player.generateThumbnailsAsync([safeTime], { maxWidth });
  const thumb = thumbs[0];
  if (!thumb) {
    throw new Error('当前时间点暂未截取到画面，请拖动滑块到其他时刻重试');
  }

  const cacheKey = makeFrameCacheKey();
  let context: ImageManipulatorContext | null = null;
  let rendered: ImageRef | null = null;
  let intermediateFile: File | null = null;
  let destUri: string | null = null;
  try {
    // VideoThumbnail extends SharedRef<'image'>; render & save via ExpoImageManipulator rather than
    // Image.writeToCacheAsync, whose native signature only accepts ExpoImage's internal Image subclass.
    context = ImageManipulator.manipulate(thumb);
    rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.92,
    });
    if (!saved?.uri) {
      throw new Error('截取画面写入缓存失败，请重试');
    }
    const srcUri = saved.uri.startsWith('file://') ? saved.uri : `file://${saved.uri}`;
    const srcFile = new File(srcUri);
    intermediateFile = srcFile;
    const srcInfo = srcFile.info();
    const byteLength =
      typeof srcInfo.size === 'number' && srcInfo.size > 0 ? srcInfo.size : srcFile.size;
    if (!srcInfo.exists || byteLength <= 0) {
      throw new Error('截取画面为空，请更换时间点重试');
    }
    const destFile = new File(Paths.cache, `${cacheKey}.jpg`);
    destUri = destFile.uri;
    await srcFile.move(destFile, { overwrite: true });
    intermediateFile = null;
    return {
      uri: destFile.uri,
      fileName: destFile.name,
      mimeType: 'image/jpeg',
      bytes: byteLength,
      timeSec: safeTime,
    };
  } finally {
    if (intermediateFile && (!destUri || intermediateFile.uri !== destUri)) {
      try {
        if (intermediateFile.exists) {
          intermediateFile.delete();
        }
      } catch {
        // Best-effort cleanup of intermediate manipulator temp file.
      }
    }
    try {
      rendered?.release?.();
    } catch {
      // Ignore native release error after save.
    }
    try {
      context?.release?.();
    } catch {
      // Ignore native release error after render.
    }
    try {
      thumb.release?.();
    } catch {
      // Ignore native release error after transfer.
    }
  }
}

async function loadWebVideoElement(sourceUri: string): Promise<{
  video: HTMLVideoElement;
  cleanup: () => void;
}> {
  if (typeof document === 'undefined') {
    throw new Error('当前环境不支持浏览器截帧');
  }
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.style.position = 'fixed';
  video.style.left = '-9999px';
  video.style.top = '-9999px';
  video.style.width = '1px';
  video.style.height = '1px';
  video.src = sourceUri;
  document.body.appendChild(video);

  const cleanup = () => {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
    } catch {
      // Ignore cleanup errors.
    }
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('视频加载超时，请重试或直接上传图片'));
      }, 12000);
      const onLoaded = () => {
        clearTimeout(timer);
        cleanupListeners();
        resolve();
      };
      const onError = () => {
        clearTimeout(timer);
        cleanupListeners();
        reject(new Error('当前视频跨域受限或无法解码，请从相册选取图片或视频'));
      };
      const cleanupListeners = () => {
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
      };
      video.addEventListener('loadeddata', onLoaded);
      video.addEventListener('error', onError);
      if (video.readyState >= 2) {
        onLoaded();
      }
    });
    return { video, cleanup };
  } catch (err) {
    cleanup();
    throw err;
  }
}

async function renderWebVideoFrameCanvas(
  video: HTMLVideoElement,
  timeSec: number,
  maxWidth: number,
): Promise<HTMLCanvasElement> {
  if (typeof document === 'undefined') {
    throw new Error('当前环境不支持浏览器截帧');
  }
  await new Promise<void>((resolve, reject) => {
    const target = Math.max(0, timeSec);
    if (Math.abs(video.currentTime - target) < 0.008 && video.readyState >= 2) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      video.removeEventListener('seeked', onSeeked);
      resolve();
    }, 3000);
    const onSeeked = () => {
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      resolve();
    };
    video.addEventListener('seeked', onSeeked);
    try {
      video.currentTime = target;
    } catch (err) {
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      reject(err);
    }
  });

  const vw = video.videoWidth || maxWidth;
  const vh = video.videoHeight || Math.round((vw * 16) / 9);
  const scale = vw > maxWidth ? maxWidth / vw : 1;
  const width = Math.max(2, Math.round(vw * scale));
  const height = Math.max(2, Math.round(vh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法初始化画布进行截帧');
  }
  try {
    ctx.drawImage(video, 0, 0, width, height);
  } catch {
    throw new Error('当前视频受跨域限制，请从相册选取图片或视频');
  }
  return canvas;
}

function resolveReusableWebVideo(
  sourceUri: string,
  sourceVideo?: HTMLVideoElement | null,
): HTMLVideoElement | null {
  if (
    sourceVideo &&
    sourceVideo.readyState >= 2 &&
    sourceVideo.videoWidth > 0 &&
    sourceVideo.videoHeight > 0
  ) {
    return sourceVideo;
  }
  if (typeof document === 'undefined') return null;
  const candidates = document.querySelectorAll('video');
  for (const candidate of candidates) {
    const src = candidate.currentSrc || candidate.src || '';
    if (
      src === sourceUri &&
      candidate.readyState >= 2 &&
      candidate.videoWidth > 0 &&
      candidate.videoHeight > 0
    ) {
      return candidate;
    }
  }
  return null;
}

export async function generateWebFilmstrip(
  sourceUri: string,
  durationSec: number,
  count: number = STYLE_FILMSTRIP_COUNT,
  sourceVideo?: HTMLVideoElement | null,
): Promise<FilmstripFrame[]> {
  const times = buildFilmstripSampleTimes(durationSec, count);
  if (times.length === 0) return [];
  const reusable = resolveReusableWebVideo(sourceUri, sourceVideo);
  const owned = reusable ? null : await loadWebVideoElement(sourceUri);
  const video = reusable ?? owned!.video;
  const prevTime = reusable ? video.currentTime : 0;
  const wasPaused = reusable ? video.paused : true;
  if (reusable && !wasPaused) {
    video.pause();
  }
  try {
    const resolvedDur =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : durationSec;
    const frames: FilmstripFrame[] = [];
    for (const rawTime of times) {
      const safeTime = clampFrameTimeSec(rawTime, resolvedDur);
      const canvas = await renderWebVideoFrameCanvas(video, safeTime, 180);
      frames.push({
        timeSec: safeTime,
        uri: canvas.toDataURL('image/jpeg', 0.78),
      });
    }
    return frames;
  } finally {
    if (owned) {
      owned.cleanup();
    } else if (reusable) {
      try {
        video.currentTime = prevTime;
        if (!wasPaused) {
          void video.play().catch(() => undefined);
        }
      } catch {
        // Ignore restore errors on detached video nodes.
      }
    }
  }
}

export async function captureWebVideoFrameToFile(
  sourceUri: string,
  timeSec: number,
  durationSec: number,
  maxWidth: number = 1080,
  sourceVideo?: HTMLVideoElement | null,
): Promise<CapturedFrameFile> {
  const reusable = resolveReusableWebVideo(sourceUri, sourceVideo);
  const owned = reusable ? null : await loadWebVideoElement(sourceUri);
  const video = reusable ?? owned!.video;
  const prevTime = reusable ? video.currentTime : 0;
  const wasPaused = reusable ? video.paused : true;
  if (reusable && !wasPaused) {
    video.pause();
  }
  try {
    const resolvedDur =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : durationSec;
    const safeTime = clampFrameTimeSec(timeSec, resolvedDur);
    const canvas = await renderWebVideoFrameCanvas(video, safeTime, maxWidth);
    const blob = await new Promise<Blob>((resolve, reject) => {
      try {
        canvas.toBlob(
          (result) => {
            if (result && result.size > 0) {
              resolve(result);
            } else {
              reject(new Error('生成截图失败，请重试'));
            }
          },
          'image/jpeg',
          0.92,
        );
      } catch {
        reject(new Error('当前视频受跨域限制，请从相册选取图片或视频'));
      }
    });
    const uri = URL.createObjectURL(blob);
    return {
      uri,
      fileName: `${makeFrameCacheKey()}.jpg`,
      mimeType: 'image/jpeg',
      bytes: blob.size,
      timeSec: safeTime,
    };
  } finally {
    if (owned) {
      owned.cleanup();
    } else if (reusable) {
      try {
        video.currentTime = prevTime;
        if (!wasPaused) {
          void video.play().catch(() => undefined);
        }
      } catch {
        // Ignore restore errors on detached video nodes.
      }
    }
  }
}
