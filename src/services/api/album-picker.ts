import * as ImagePicker from 'expo-image-picker';
import {
  MAX_ALBUM_IDENTITY_SHOTS,
  validateAlbumIdentityCandidates,
  type AlbumPhotoCandidate,
} from '@/domain/influencer/identity-import';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { optimizeLocalImageForUpload } from '@/services/media/image-upload-optimizer';
import { resolveLocalFileMeta } from './media-probe';

export type PickAlbumImagesResult =
  | { status: 'canceled' }
  | { status: 'picked'; images: AlbumPhotoCandidate[]; skippedCount: number; firstError?: string }
  | { status: 'error'; reason: string };

/**
 * Opens the system photo library in compatible representation mode
 * and validates selected items against gateway image constraints.
 */
export async function pickValidatedAlbumImages(opts?: {
  limit?: number;
  maxLimit?: number;
}): Promise<PickAlbumImagesResult> {
  const maxLimit = Math.max(1, opts?.maxLimit ?? MAX_ALBUM_IDENTITY_SHOTS);
  const limit = Math.max(1, Math.min(maxLimit, opts?.limit ?? maxLimit));

  try {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      allowsMultipleSelection: limit > 1,
      selectionLimit: limit,
      orderedSelection: true,
      quality: 0.9,
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });

    if (res.canceled || !res.assets?.length) {
      return { status: 'canceled' };
    }

    const pickedAssets = res.assets.slice(0, limit);
    const probed = await Promise.all(
      pickedAssets.map(async (asset): Promise<AlbumPhotoCandidate> => {
        const meta = await resolveLocalFileMeta({
          uri: asset.uri,
          knownBytes: asset.fileSize,
          knownMime: asset.mimeType,
          fallbackMime: 'image/jpeg',
        });
        const optimized = await optimizeLocalImageForUpload({
          uri: asset.uri,
          bytes: meta.bytes > 0 ? meta.bytes : (asset.fileSize ?? undefined),
          mimeType: meta.mimeType,
          width: asset.width > 0 ? asset.width : undefined,
          height: asset.height > 0 ? asset.height : undefined,
        });
        const effectiveWidth = optimized.width ?? (asset.width > 0 ? asset.width : undefined);
        const effectiveHeight = optimized.height ?? (asset.height > 0 ? asset.height : undefined);
        return {
          uri: optimized.uri,
          bytes: optimized.bytes ?? (meta.bytes > 0 ? meta.bytes : (asset.fileSize ?? 0)),
          mimeType: optimized.mimeType,
          ...(effectiveWidth ? { width: effectiveWidth } : {}),
          ...(effectiveHeight ? { height: effectiveHeight } : {}),
        };
      }),
    );

    const locale = getActiveLocaleSnapshot();
    const isEn = locale === 'en';
    const { accepted, rejectedCount, firstError } = validateAlbumIdentityCandidates(
      probed,
      limit,
      locale,
    );
    if (accepted.length === 0) {
      return {
        status: 'error',
        reason:
          firstError ||
          (isEn ? 'Unsupported image format or file size' : '图片格式或大小不符合要求'),
      };
    }

    return {
      status: 'picked',
      images: accepted,
      skippedCount: rejectedCount,
      ...(firstError ? { firstError } : {}),
    };
  } catch {
    const isEn = getActiveLocaleSnapshot() === 'en';
    const perm = await ImagePicker.getMediaLibraryPermissionsAsync().catch(() => null);
    if (perm && perm.status === 'denied' && perm.canAskAgain === false) {
      return {
        status: 'error',
        reason: isEn
          ? 'Photo library access is off. Allow Starmiro in Settings to pick photos.'
          : '未开启相册访问权限，请在系统设置中允许创造她访问照片',
      };
    }
    return {
      status: 'error',
      reason: isEn ? 'Cannot open Photos. Please try again.' : '无法打开系统相册，请稍后重试',
    };
  }
}

/**
 * Opens the system photo library (1 to 3 photos in compatible representation mode)
 * and validates selected items against gateway image constraints.
 */
export async function pickIdentityImagesFromAlbum(opts?: {
  limit?: number;
}): Promise<PickAlbumImagesResult> {
  return pickValidatedAlbumImages({
    limit: opts?.limit,
    maxLimit: MAX_ALBUM_IDENTITY_SHOTS,
  });
}
