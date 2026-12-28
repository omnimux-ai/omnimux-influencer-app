import { getActiveLocale } from '@/domain/i18n';
import { File, FileMode, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { hasValidIsoBmffHeader } from '@/domain/influencer/media-validation';
import { fetchWithTimeout } from '@/domain/influencer/network-resilience';
import {
  MAX_EXTRACTED_VIDEO_BYTES,
  isResearchMediaExpired,
} from '@/domain/influencer/research-video';

export interface CachedExtractedVideo {
  localUri: string;
  bytes: number;
  mimeType: string;
}

const inFlightDownloads = new Map<string, Promise<CachedExtractedVideo>>();

async function readVideoHeaderBytes(file: File): Promise<Uint8Array> {
  if (typeof file.open === 'function') {
    const handle = file.open(FileMode.ReadOnly);
    try {
      return await handle.readBytes(12);
    } finally {
      try {
        handle.close();
      } catch {
        // Ignore close errors on already-released handles.
      }
    }
  }
  const buf = await file.slice(0, 12).arrayBuffer();
  return new Uint8Array(buf);
}

function translateDownloadError(err: unknown): string {
  const isEn = getActiveLocale() === 'en';
  const msg = err instanceof Error ? err.message : '';
  if (!isEn && /[\u4e00-\u9fff]/.test(msg)) {
    return msg;
  }
  if (isEn && msg && !/[\u4e00-\u9fff]/.test(msg) && !/\b(403|404|410|413|429|502|503|504)\b/.test(msg)) {
    return msg;
  }
  if (/\b(403|404|410)\b/.test(msg)) {
    return isEn ? 'Link expired. Please extract again.' : '提取链接已过期，请重新提取';
  }
  if (/\b429\b/.test(msg)) {
    return isEn ? 'Too many downloads right now. Try again shortly.' : '当前下载任务较多，请稍后再试';
  }
  if (/\b413\b/.test(msg)) {
    return isEn ? 'Video exceeds the 200 MB limit.' : '视频超过 200 MB 大小上限';
  }
  if (/\b(502|503|504)\b/.test(msg)) {
    return isEn ? 'Source site unavailable. Please try again later.' : '视频源站暂不可用，请稍后重试';
  }
  return isEn ? 'Video download failed. Please try again.' : '视频下载失败，请稍后重试';
}

/**
 * Streams a gateway-signed /api/research/v1/media video (or direct MP4/MOV URL)
 * into Paths.cache, reusing valid local cache and deduplicating concurrent fetches.
 */
export async function downloadExtractedVideoToCache(params: {
  downloadUrl: string;
  expiresAt?: string;
  existingLocalUri?: string;
  container?: 'mp4' | 'mov';
  cacheKey?: string;
}): Promise<CachedExtractedVideo> {
  const ext = params.container === 'mov' ? 'mov' : 'mp4';
  const mimeType = ext === 'mov' ? 'video/quicktime' : 'video/mp4';

  if (params.existingLocalUri?.startsWith('file://')) {
    try {
      const existing = new File(params.existingLocalUri);
      const info = existing.info();
      const size = typeof info.size === 'number' ? info.size : existing.size;
      if (info.exists && size > 0 && size <= MAX_EXTRACTED_VIDEO_BYTES) {
        return {
          localUri: existing.uri,
          bytes: size,
          mimeType,
        };
      }
    } catch {
      // Cache lookup failed; fall through to fresh download.
    }
  }

  if (isResearchMediaExpired(params.expiresAt)) {
    throw new Error(getActiveLocale() === 'en' ? 'Link expired. Please extract again.' : '提取链接已过期，请重新提取');
  }

  const downloadUrl = params.downloadUrl.trim();
  if (!downloadUrl) {
    throw new Error(getActiveLocale() === 'en' ? 'Video download URL unavailable' : '视频下载地址不可用');
  }

  if (Platform.OS === 'web') {
    let bytes = 0;
    try {
      const head = await fetchWithTimeout(downloadUrl, { method: 'HEAD' }, 8_000);
      const rawLen = head.headers.get('content-length');
      const parsed = rawLen ? Number(rawLen) : 0;
      if (Number.isFinite(parsed) && parsed > 0) {
        bytes = Math.round(parsed);
      }
    } catch {
      // Cross-origin HEAD may be blocked; caller uses direct stream URL on Web.
    }
    return {
      localUri: downloadUrl,
      bytes,
      mimeType,
    };
  }

  const existingInFlight = inFlightDownloads.get(downloadUrl);
  if (existingInFlight) {
    return existingInFlight;
  }

  const task = (async (): Promise<CachedExtractedVideo> => {
    const safeSlug =
      (params.cacheKey ?? 'video').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 32) || 'video';
    const destFile = new File(
      Paths.cache,
      `starmiro-extract-${safeSlug}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}.${ext}`,
    );

    try {
      const downloaded = await File.downloadFileAsync(downloadUrl, destFile, { idempotent: true });
      const info = downloaded.info();
      const bytes = typeof info.size === 'number' && info.size > 0 ? info.size : downloaded.size;
      if (!info.exists || bytes <= 0) {
        throw new Error(
          getActiveLocale() === 'en' ? 'Downloaded video is empty. Please extract again.' : '下载的视频文件为空，请重新提取',
        );
      }
      if (bytes > MAX_EXTRACTED_VIDEO_BYTES) {
        throw new Error(getActiveLocale() === 'en' ? 'Video exceeds the 200 MB limit.' : '视频超过 200 MB 大小上限');
      }

      const header = await readVideoHeaderBytes(downloaded);
      if (!hasValidIsoBmffHeader(header)) {
        throw new Error(
          getActiveLocale() === 'en'
            ? 'Downloaded content is not a valid video file. Please extract again.'
            : '下载内容不是有效的视频文件，请重新提取',
        );
      }

      return {
        localUri: downloaded.uri,
        bytes,
        mimeType,
      };
    } catch (err) {
      try {
        if (destFile.exists) {
          destFile.delete();
        }
      } catch {
        // Best-effort temp cleanup.
      }
      throw new Error(translateDownloadError(err));
    }
  })();

  inFlightDownloads.set(downloadUrl, task);
  try {
    return await task;
  } finally {
    inFlightDownloads.delete(downloadUrl);
  }
}
