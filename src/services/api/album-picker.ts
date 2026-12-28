import { translate } from '@/domain/i18n';
import * as ImagePicker from 'expo-image-picker';
import {
  MAX_ALBUM_IDENTITY_SHOTS,
  validateAlbumIdentityCandidates,
  type AlbumPhotoCandidate,
} from '@/domain/influencer/identity-import';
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
        return {
          uri: asset.uri,
          bytes: meta.bytes > 0 ? meta.bytes : (asset.fileSize ?? 0),
          mimeType: meta.mimeType,
          ...(asset.width > 0 ? { width: asset.width } : {}),
          ...(asset.height > 0 ? { height: asset.height } : {}),
        };
      }),
    );

    const { accepted, rejectedCount, firstError } = validateAlbumIdentityCandidates(probed, limit);
    if (accepted.length === 0) {
      return {
        status: 'error',
        reason: firstError || translate('common.imageInvalid'),
      };
    }

    return {
      status: 'picked',
      images: accepted,
      skippedCount: rejectedCount,
      ...(firstError ? { firstError } : {}),
    };
  } catch {
    const perm = await ImagePicker.getMediaLibraryPermissionsAsync().catch(() => null);
    if (perm && perm.status === 'denied' && perm.canAskAgain === false) {
      return {
        status: 'error',
        reason: translate('error.albumPermissionDenied'),
      };
    }
    return {
      status: 'error',
      reason: translate('error.albumOpenFailed'),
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
