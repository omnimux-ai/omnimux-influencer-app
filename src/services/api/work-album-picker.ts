import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import {
  MAX_LOCAL_ALBUM_IMPORT_ITEMS,
  validateLocalWorkAlbumCandidate,
  type LocalWorkMediaType,
  type ValidatedLocalWorkAlbumItem,
} from '@/domain/influencer/local-works';
import { normalizePickedVideoDurationSec } from '@/domain/influencer/media-validation';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { resolveLocalFileMeta } from './media-probe';

export type PickWorkAlbumResult =
  | { status: 'canceled' }
  | {
      status: 'picked';
      items: ValidatedLocalWorkAlbumItem[];
      skippedCount: number;
      firstError?: string;
    }
  | { status: 'error'; reason: string };

function inferPickedMediaType(asset: ImagePicker.ImagePickerAsset): LocalWorkMediaType {
  if (asset.type === 'video' || asset.type === 'pairedVideo') {
    return 'video';
  }
  const mime = (asset.mimeType ?? '').toLowerCase();
  if (mime.startsWith('video/')) {
    return 'video';
  }
  const nameOrUri = (asset.fileName ?? asset.uri).split('?')[0].split('#')[0].toLowerCase();
  if (nameOrUri.endsWith('.mp4') || nameOrUri.endsWith('.mov') || nameOrUri.endsWith('.m4v')) {
    return 'video';
  }
  return 'image';
}

/**
 * Opens the system photo library (images and/or videos) and validates picked
 * items for local-only persistence in the Works list.
 */
export async function pickWorkMediaFromAlbum(opts?: {
  limit?: number;
}): Promise<PickWorkAlbumResult> {
  const limit = Math.max(
    1,
    Math.min(MAX_LOCAL_ALBUM_IMPORT_ITEMS, opts?.limit ?? MAX_LOCAL_ALBUM_IMPORT_ITEMS),
  );

  try {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsEditing: false,
      allowsMultipleSelection: true,
      selectionLimit: limit,
      orderedSelection: true,
      quality: 1,
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });

    if (res.canceled || !res.assets?.length) {
      return { status: 'canceled' };
    }

    const pickedAssets = res.assets.slice(0, limit);
    const results = await Promise.all(
      pickedAssets.map(async (asset) => {
        const mediaType = inferPickedMediaType(asset);
        const meta = await resolveLocalFileMeta({
          uri: asset.uri,
          knownBytes: asset.fileSize,
          knownMime: asset.mimeType ?? undefined,
          fallbackMime: mediaType === 'video' ? 'video/mp4' : 'image/jpeg',
        });
        const durationSec =
          mediaType === 'video'
            ? normalizePickedVideoDurationSec(asset.duration, Platform.OS)
            : undefined;
        const resolvedBytes =
          meta.bytes > 0
            ? meta.bytes
            : typeof asset.fileSize === 'number' && asset.fileSize > 0
              ? asset.fileSize
              : undefined;

        return validateLocalWorkAlbumCandidate(
          {
            uri: asset.uri,
            mediaType,
            fileName: asset.fileName,
            mimeType: meta.mimeType,
            bytes: resolvedBytes,
            width: asset.width,
            height: asset.height,
            durationSec,
          },
          getActiveLocaleSnapshot(),
        );
      }),
    );

    const accepted: ValidatedLocalWorkAlbumItem[] = [];
    let skippedCount = 0;
    let firstError: string | undefined;

    for (const entry of results) {
      if (entry.ok) {
        accepted.push(entry.item);
      } else {
        skippedCount += 1;
        firstError ??= entry.reason;
      }
    }

    if (accepted.length === 0) {
      const isEn = getActiveLocaleSnapshot() === 'en';
      return {
        status: 'error',
        reason:
          firstError ||
          (isEn
            ? 'Selected media format or file size is not supported'
            : '所选媒体格式或大小不符合要求'),
      };
    }

    return {
      status: 'picked',
      items: accepted,
      skippedCount,
      ...(firstError ? { firstError } : {}),
    };
  } catch {
    const isEn = getActiveLocaleSnapshot() === 'en';
    const perm = await ImagePicker.getMediaLibraryPermissionsAsync().catch(() => null);
    if (perm && perm.status === 'denied' && perm.canAskAgain === false) {
      return {
        status: 'error',
        reason: isEn
          ? 'Photo library access is off. Allow Starmiro in Settings to import photos or videos.'
          : '未开启相册访问权限，请在系统设置中允许星镜拍访问照片',
      };
    }
    return {
      status: 'error',
      reason: isEn ? 'Cannot open Photos. Please try again.' : '无法打开系统相册，请稍后重试',
    };
  }
}
