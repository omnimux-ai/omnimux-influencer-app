import { getActiveLocale, translate } from '@/domain/i18n';
import { Asset as ExpoAsset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { Asset as MediaLibraryAsset, requestPermissionsAsync } from 'expo-media-library';
import { Platform } from 'react-native';
import { getApiBaseUrl } from '@/config/env';
import {
  DEFAULT_MUTATION_TIMEOUT_MS,
  fetchWithTimeout,
} from '@/domain/influencer/network-resilience';
import {
  computeMediaSaveProgressPercent,
  hasSupportedMediaExtension,
  inferSaveFileExtension,
  isDirectHttpMediaUrl,
  shouldAttachGatewayAuth,
  type MediaSaveDelivery,
  type MediaSaveErrorCode,
  type MediaSaveKind,
} from '@/domain/influencer/media-save';
import { openWebUrl } from '@/services/web/web-storage';

const NATIVE_VIDEO_DOWNLOAD_TIMEOUT_MS = 60_000;
const NATIVE_IMAGE_DOWNLOAD_TIMEOUT_MS = 30_000;

export class MediaSaveError extends Error {
  readonly code: MediaSaveErrorCode;
  readonly canAskAgain?: boolean;

  constructor(
    code: MediaSaveErrorCode,
    message: string,
    opts?: { canAskAgain?: boolean },
  ) {
    super(message);
    this.name = 'MediaSaveError';
    this.code = code;
    this.canAskAgain = opts?.canAskAgain;
  }
}

function makeTempCacheFile(ext: string): File {
  const token = Math.random().toString(16).slice(2, 8);
  return new File(Paths.cache, `starmiro-save-${Date.now()}-${token}.${ext}`);
}

async function resolveWebMediaUrl(source: string | number): Promise<string> {
  if (typeof source === 'number') {
    const asset = ExpoAsset.fromModule(source);
    await asset.downloadAsync().catch(() => undefined);
    const resolved = asset.localUri ?? asset.uri;
    if (!resolved) {
      throw new Error(
        getActiveLocale() === 'en' ? 'Failed to load local asset. Please try again.' : '本地素材加载失败，请重试',
      );
    }
    return resolved;
  }
  if (typeof source === 'string') {
    const trimmed = source.trim();
    if (trimmed) return trimmed;
  }
  throw new MediaSaveError('missing_source', translate('common.noSavableMedia'));
}

function triggerWebBlobDownload(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }
}

async function saveMediaOnWeb(params: {
  source: string | number;
  mediaKind: MediaSaveKind;
  token?: string | null;
}): Promise<MediaSaveDelivery> {
  const targetUrl = await resolveWebMediaUrl(params.source);
  const ext = inferSaveFileExtension(targetUrl, params.mediaKind);
  const fileName = `starmiro-${params.mediaKind}-${Date.now()}.${ext}`;

  if (typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const headers =
        params.token && isDirectHttpMediaUrl(targetUrl) && shouldAttachGatewayAuth(targetUrl, getApiBaseUrl())
          ? { Authorization: `Bearer ${params.token}` }
          : undefined;
      const res = await fetchWithTimeout(
        targetUrl,
        headers ? { headers } : undefined,
        DEFAULT_MUTATION_TIMEOUT_MS,
      );
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0) {
          triggerWebBlobDownload(blob, fileName);
          return 'download';
        }
      }
    } catch {
      // Cross-origin CDN URL without CORS headers: fall back to opening in a new tab.
    }
  }

  if (openWebUrl(targetUrl)) {
    return 'opened_tab';
  }
  throw new Error(
    getActiveLocale() === 'en'
      ? 'Download popup blocked. Allow popups or long-press to save.'
      : '浏览器拦截了下载窗口，请允许弹窗或长按媒体保存',
  );
}

export async function saveMediaToPhotoLibrary(params: {
  source: string | number;
  mediaKind: MediaSaveKind;
  token?: string | null;
  onStageChange?: (stage: 'downloading' | 'saving') => void;
  onDownloadProgress?: (percent: number | null) => void;
}): Promise<MediaSaveDelivery> {
  if (Platform.OS === 'web') {
    params.onStageChange?.('saving');
    return await saveMediaOnWeb(params);
  }

  const perm = await requestPermissionsAsync(true);
  if (!perm.granted) {
    throw new MediaSaveError(
      'permission_denied',
      getActiveLocale() === 'en' ? 'Photos write permission is turned off' : '未开启相册写入权限',
      {
        canAskAgain: perm.canAskAgain,
      },
    );
  }

  let tempFile: File | null = null;
  let localUri = '';

  try {
    const { source, mediaKind, token } = params;

    if (typeof source === 'number') {
      params.onStageChange?.('saving');
      const asset = ExpoAsset.fromModule(source);
      await asset.downloadAsync();
      const rawExt = asset.type?.trim().toLowerCase() ?? '';
      const fallbackExt = inferSaveFileExtension(rawExt ? `asset.${rawExt}` : '', mediaKind);

      if (asset.localUri?.startsWith('file://')) {
        if (hasSupportedMediaExtension(asset.localUri, mediaKind)) {
          localUri = asset.localUri;
        } else {
          tempFile = makeTempCacheFile(fallbackExt);
          await new File(asset.localUri).copy(tempFile);
          localUri = tempFile.uri;
        }
      } else if (asset.uri && isDirectHttpMediaUrl(asset.uri)) {
        tempFile = makeTempCacheFile(fallbackExt);
        const downloaded = await File.downloadFileAsync(asset.uri, tempFile, { idempotent: true });
        localUri = downloaded.uri;
      } else {
        throw new MediaSaveError(
          'save_failed',
          getActiveLocale() === 'en' ? 'Failed to load local asset. Please try again.' : '本地素材加载失败，请重试',
        );
      }
    } else if (typeof source === 'string' && isDirectHttpMediaUrl(source)) {
      params.onStageChange?.('downloading');
      const ext = inferSaveFileExtension(source, mediaKind);
      tempFile = makeTempCacheFile(ext);
      const headers =
        token && shouldAttachGatewayAuth(source, getApiBaseUrl())
          ? { Authorization: `Bearer ${token}` }
          : undefined;
      let lastPct: number | null | undefined;
      const controller = new AbortController();
      const timeoutMs =
        mediaKind === 'video' ? NATIVE_VIDEO_DOWNLOAD_TIMEOUT_MS : NATIVE_IMAGE_DOWNLOAD_TIMEOUT_MS;
      const timeoutTimer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const downloaded = await File.downloadFileAsync(source, tempFile, {
          idempotent: true,
          signal: controller.signal,
          ...(headers ? { headers } : {}),
          ...(params.onDownloadProgress
            ? {
                onProgress: ({ bytesWritten, totalBytes }) => {
                  const nextPct = computeMediaSaveProgressPercent(bytesWritten, totalBytes);
                  if (nextPct !== lastPct) {
                    lastPct = nextPct;
                    params.onDownloadProgress?.(nextPct);
                  }
                },
              }
            : {}),
        });
        localUri = downloaded.uri;
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          throw new MediaSaveError(
            'network_timeout',
            getActiveLocale() === 'en' ? 'Download timed out. Not saved.' : '下载超时，未保存到相册',
          );
        }
        throw err;
      } finally {
        clearTimeout(timeoutTimer);
      }
      params.onStageChange?.('saving');
    } else if (typeof source === 'string' && source.trim().startsWith('file://')) {
      params.onStageChange?.('saving');
      const cleanUri = source.trim();
      if (hasSupportedMediaExtension(cleanUri, mediaKind)) {
        localUri = cleanUri;
      } else {
        tempFile = makeTempCacheFile(inferSaveFileExtension(cleanUri, mediaKind));
        await new File(cleanUri).copy(tempFile);
        localUri = tempFile.uri;
      }
    } else {
      throw new MediaSaveError('missing_source', translate('common.noSavableMedia'));
    }

    if (!localUri) {
      throw new MediaSaveError(
        'save_failed',
        getActiveLocale() === 'en' ? 'Could not prepare media file. Please try again.' : '媒体文件准备失败，请重试',
      );
    }

    await MediaLibraryAsset.create(localUri);
    return 'photo_library';
  } finally {
    try {
      if (tempFile?.exists) {
        tempFile.delete();
      }
    } catch {
      // Cache cleanup is best-effort.
    }
  }
}
