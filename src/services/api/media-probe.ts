import { getActiveLocale } from '@/domain/i18n';
import { Asset as ExpoAsset } from 'expo-asset';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { normalizeUploadMimeType } from '@/domain/influencer/media-validation';
import {
  DEFAULT_MEDIA_PROBE_TIMEOUT_MS,
  fetchWithTimeout,
} from '@/domain/influencer/network-resilience';

export function inferMimeFromUri(uri: string, fallback: string): string {
  const clean = uri.split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.bmp')) return 'image/bmp';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.mov')) return 'video/quicktime';
  if (clean.endsWith('.mp4')) return 'video/mp4';
  if (clean.endsWith('.mkv')) return 'video/x-matroska';
  if (clean.endsWith('.avi')) return 'video/x-msvideo';
  if (clean.endsWith('.ts')) return 'video/mp2t';
  if (clean.endsWith('.flv')) return 'video/x-flv';
  if (clean.endsWith('.wmv')) return 'video/x-ms-wmv';
  if (clean.endsWith('.m4v')) return 'video/x-m4v';
  return fallback;
}

export async function resolveBundledAssetToLocalFile(
  assetModule: number | string | { uri?: string },
  baseName: string,
): Promise<{ localUri: string; fileName: string; mimeType: string }> {
  let localUri = '';
  let rawType = '';

  if (typeof assetModule === 'string') {
    localUri = assetModule;
  } else if (assetModule && typeof assetModule === 'object' && typeof assetModule.uri === 'string') {
    localUri = assetModule.uri;
  } else if (typeof assetModule === 'number') {
    const asset = ExpoAsset.fromModule(assetModule);
    await asset.downloadAsync();
    localUri = asset.localUri ?? asset.uri ?? '';
    rawType = asset.type?.trim().toLowerCase() ?? '';
  }

  if (!localUri) {
    throw new Error(
      getActiveLocale() === 'en' ? 'Could not load reference image' : '参考图片资源加载失败',
    );
  }
  const inferred = inferMimeFromUri(localUri, rawType ? `image/${rawType === 'jpg' ? 'jpeg' : rawType}` : 'image/webp');
  const ext =
    inferred === 'image/png'
      ? 'png'
      : inferred === 'image/jpeg'
        ? 'jpg'
        : inferred === 'image/webp'
          ? 'webp'
          : inferred === 'image/bmp'
            ? 'bmp'
            : rawType || 'webp';
  const fileName = `${baseName}.${ext}`;
  return {
    localUri,
    fileName,
    mimeType: normalizeUploadMimeType(inferred, fileName),
  };
}

export async function resolveLocalFileMeta(params: {
  uri: string;
  knownBytes?: number;
  knownMime?: string;
  fallbackMime: string;
}): Promise<{ bytes: number; mimeType: string }> {
  const mimeType = (params.knownMime && params.knownMime.trim()) || inferMimeFromUri(params.uri, params.fallbackMime);

  if (params.knownBytes != null && Number.isFinite(params.knownBytes) && params.knownBytes > 0) {
    return { bytes: Math.round(params.knownBytes), mimeType };
  }

  if (Platform.OS !== 'web') {
    try {
      const info = new File(params.uri).info();
      if (info.exists && typeof info.size === 'number' && info.size > 0) {
        return { bytes: Math.round(info.size), mimeType };
      }
    } catch {
      // Fallback to fetch blob inspection when File.info() cannot read URI directly.
    }
  }

  try {
    const res = await fetchWithTimeout(params.uri, {}, DEFAULT_MEDIA_PROBE_TIMEOUT_MS);
    if (!res.ok) {
      return { bytes: 0, mimeType };
    }
    const blob = await res.blob();
    if (blob && typeof blob.size === 'number' && blob.size > 0) {
      return { bytes: Math.round(blob.size), mimeType: blob.type || mimeType };
    }
  } catch {
    // Let caller handle 0 byte count via explicit validation.
  }

  return { bytes: 0, mimeType };
}
