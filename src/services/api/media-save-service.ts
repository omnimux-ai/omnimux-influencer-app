import { Asset as ExpoAsset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { Asset as MediaLibraryAsset, requestPermissionsAsync } from 'expo-media-library';
import { getApiBaseUrl } from '@/config/env';
import {
  hasSupportedMediaExtension,
  inferSaveFileExtension,
  isDirectHttpMediaUrl,
  shouldAttachGatewayAuth,
  type MediaSaveKind,
} from '@/domain/influencer/media-save';

function makeTempCacheFile(ext: string): File {
  const token = Math.random().toString(16).slice(2, 8);
  return new File(Paths.cache, `starmiro-save-${Date.now()}-${token}.${ext}`);
}

export async function saveMediaToPhotoLibrary(params: {
  source: string | number;
  mediaKind: MediaSaveKind;
  token?: string | null;
}): Promise<void> {
  const perm = await requestPermissionsAsync(true);
  if (!perm.granted) {
    throw new Error('未开启相册写入权限，请在系统设置中允许星镜拍保存照片和视频');
  }

  let tempFile: File | null = null;
  let localUri = '';

  try {
    const { source, mediaKind, token } = params;

    if (typeof source === 'number') {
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
        throw new Error('本地素材加载失败，请重试');
      }
    } else if (typeof source === 'string' && isDirectHttpMediaUrl(source)) {
      const ext = inferSaveFileExtension(source, mediaKind);
      tempFile = makeTempCacheFile(ext);
      const headers =
        token && shouldAttachGatewayAuth(source, getApiBaseUrl())
          ? { Authorization: `Bearer ${token}` }
          : undefined;
      const downloaded = await File.downloadFileAsync(source, tempFile, {
        idempotent: true,
        ...(headers ? { headers } : {}),
      });
      localUri = downloaded.uri;
    } else if (typeof source === 'string' && source.trim().startsWith('file://')) {
      const cleanUri = source.trim();
      if (hasSupportedMediaExtension(cleanUri, mediaKind)) {
        localUri = cleanUri;
      } else {
        tempFile = makeTempCacheFile(inferSaveFileExtension(cleanUri, mediaKind));
        await new File(cleanUri).copy(tempFile);
        localUri = tempFile.uri;
      }
    } else {
      throw new Error('当前素材暂无可保存的真实文件');
    }

    if (!localUri) {
      throw new Error('媒体文件准备失败，请重试');
    }

    await MediaLibraryAsset.create(localUri);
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
