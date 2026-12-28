import { getActiveLocale, translate } from '@/domain/i18n';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import {
  Asset,
  AssetField,
  MediaType,
  Query,
  addListener,
  getPermissionsAsync,
  presentPermissionsPicker,
  requestPermissionsAsync,
} from 'expo-media-library';
import { Platform } from 'react-native';
import type { DataMode } from '@/config/env';
import {
  normalizePickedVideoDurationSec,
  resolvePickedVideoContainer,
  validateVideoCandidate,
} from '@/domain/influencer/media-validation';
import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS } from '@/domain/influencer/pricing';
import {
  normalizeEpochMs,
  normalizeMediaLibraryDurationSec,
  type AlbumVideoSummary,
} from '@/domain/influencer/recent-projects';
import type { MediaVideoMeta } from '@/domain/influencer/types';
import { clampTrimDuration } from '@/native/video-trimmer';
import { resolveLocalFileMeta } from '@/services/api/media-probe';

export type AlbumPermissionState = 'loading' | 'granted' | 'limited' | 'denied' | 'unavailable';

export const RECENT_ALBUM_PAGE_SIZE = 45;

export type ResolveAlbumVideoResult =
  | { ok: true; video: MediaVideoMeta; trimmedNotice: boolean }
  | { ok: false; reason: string };

export type PickSystemAlbumVideoResult =
  | { status: 'picked'; video: MediaVideoMeta; trimmedNotice: boolean }
  | { status: 'canceled' }
  | { status: 'error'; reason: string };

function mapPermissionResult(perm: {
  granted: boolean;
  canAskAgain: boolean;
  accessPrivileges?: 'all' | 'limited' | 'none';
}): { state: AlbumPermissionState; canAskAgain: boolean } {
  if (perm.granted) {
    return {
      state: perm.accessPrivileges === 'limited' ? 'limited' : 'granted',
      canAskAgain: Boolean(perm.canAskAgain),
    };
  }
  return {
    state: 'denied',
    canAskAgain: Boolean(perm.canAskAgain),
  };
}

/**
 * Checks and optionally requests read access to the device video library.
 */
export async function ensureAlbumVideoReadPermission(opts: {
  requestIfUndetermined: boolean;
}): Promise<{ state: AlbumPermissionState; canAskAgain: boolean }> {
  if (Platform.OS === 'web') {
    return { state: 'unavailable', canAskAgain: false };
  }
  try {
    const current = await getPermissionsAsync(false, ['video']);
    if (current.granted) {
      return mapPermissionResult(current);
    }
    if (opts.requestIfUndetermined && current.status === 'undetermined' && current.canAskAgain) {
      const requested = await requestPermissionsAsync(false, ['video']);
      return mapPermissionResult(requested);
    }
    return mapPermissionResult(current);
  } catch {
    return { state: 'unavailable', canAskAgain: false };
  }
}

/**
 * Fetches a page of recent videos from the system media library ordered newest-first.
 */
export async function fetchRecentAlbumVideoPage(params: {
  offset: number;
  limit?: number;
}): Promise<{ items: AlbumVideoSummary[]; hasMore: boolean }> {
  if (Platform.OS === 'web') {
    return { items: [], hasMore: false };
  }
  const limit = Math.max(1, params.limit ?? RECENT_ALBUM_PAGE_SIZE);
  const raw = await new Query()
    .eq(AssetField.MEDIA_TYPE, MediaType.VIDEO)
    .orderBy({ key: AssetField.CREATION_TIME, ascending: false })
    .offset(Math.max(0, params.offset))
    .limit(limit + 1)
    .exeForMetadata();

  const hasMore = raw.length > limit;
  const page = hasMore ? raw.slice(0, limit) : raw;
  const items: AlbumVideoSummary[] = page.map((meta) => ({
    id: meta.id,
    thumbnailUri: meta.id,
    fileName: meta.filename,
    durationSec: normalizeMediaLibraryDurationSec(meta.duration),
    width: meta.width && meta.width > 0 ? meta.width : null,
    height: meta.height && meta.height > 0 ? meta.height : null,
    createdAtMs: normalizeEpochMs(meta.creationTime ?? meta.modificationTime),
  }));

  return { items, hasMore };
}

/**
 * Opens iOS/Android limited photo library selection sheet to grant access to additional videos.
 */
export async function openLimitedAlbumVideoPicker(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await presentPermissionsPicker(['video']);
  } catch {
    // Ignore when platform permissions picker cannot be opened.
  }
}

/**
 * Opens OS app settings when photo library permission is permanently denied.
 */
export async function openAlbumPermissionSettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch {
    // Ignore if settings URL cannot open on host.
  }
}

/**
 * Subscribes to photo library changes and returns an unsubscribe cleanup callback.
 */
export function subscribeAlbumLibraryChanges(onChange: () => void): () => void {
  if (Platform.OS === 'web') {
    return () => undefined;
  }
  try {
    const sub = addListener(() => {
      onChange();
    });
    return () => {
      try {
        sub.remove();
      } catch {
        // Ignore listener removal errors on unmount.
      }
    };
  } catch {
    return () => undefined;
  }
}

async function buildValidatedLocalRefVideo(
  input: {
    uri: string;
    fileName?: string | null;
    mimeType?: string | null;
    knownBytes?: number;
    width: number;
    height: number;
    rawDurationSec: number;
    cover?: string | number;
  },
  dataMode: DataMode,
): Promise<ResolveAlbumVideoResult> {
  const container = resolvePickedVideoContainer({
    uri: input.uri,
    fileName: input.fileName,
    mimeType: input.mimeType,
  });
  const check = validateVideoCandidate({
    container,
    durationSec: input.rawDurationSec,
    width: input.width,
    height: input.height,
  });
  if (check.status === 'invalid') {
    return { ok: false, reason: check.reason };
  }
  if (check.status === 'needs_trim' && dataMode === 'live') {
    return {
      ok: false,
      reason:
        getActiveLocale() === 'en'
          ? 'In Live mode, trim the video to 4-30s in Photos first.'
          : 'Live 模式请先在系统相册将视频裁剪至 4 至 30 秒',
    };
  }

  const clamped = clampTrimDuration(Math.max(MIN_VIDEO_SECONDS, input.rawDurationSec));
  const fallbackMime = container === 'mov' ? 'video/quicktime' : 'video/mp4';
  const videoMetaInfo = await resolveLocalFileMeta({
    uri: input.uri,
    knownBytes: input.knownBytes,
    knownMime: input.mimeType ?? undefined,
    fallbackMime,
  });
  const resolvedBytes = videoMetaInfo.bytes > 0 ? videoMetaInfo.bytes : input.knownBytes;
  const isEn = getActiveLocale() === 'en';
  const fallbackName =
    container === 'mov'
      ? isEn ? 'album-video.mov' : '相册参考视频.mov'
      : isEn ? 'album-video.mp4' : '相册参考视频.mp4';

  return {
    ok: true,
    trimmedNotice: input.rawDurationSec > MAX_VIDEO_SECONDS,
    video: {
      uri: input.uri,
      fileName: input.fileName?.trim() || fallbackName,
      container: container === 'mov' ? 'mov' : 'mp4',
      durationSec: clamped,
      rawDurationSec: input.rawDurationSec,
      width: input.width,
      height: input.height,
      ...(resolvedBytes && resolvedBytes > 0 ? { bytes: resolvedBytes } : {}),
      mimeType: videoMetaInfo.mimeType,
      sourceKind: 'album',
      ...(input.cover !== undefined ? { cover: input.cover } : {}),
    },
  };
}

/**
 * Resolves a device album video summary into a validated `MediaVideoMeta` payload.
 */
export async function resolveAlbumVideoToRefMeta(
  item: AlbumVideoSummary,
  dataMode: DataMode,
): Promise<ResolveAlbumVideoResult> {
  if (Platform.OS === 'web') {
    return {
      ok: false,
      reason:
        getActiveLocale() === 'en'
          ? 'Tap Choose from Photos to pick a video file'
          : '请点击系统相册选取视频文件',
    };
  }
  try {
    const asset = new Asset(item.id);
    const uri = await asset.getUri();
    if (!uri) {
      return {
        ok: false,
        reason:
          getActiveLocale() === 'en'
            ? 'Could not read video. Make sure it is downloaded locally and retry.'
            : '无法读取所选视频文件，请确认视频已下载至本地后重试',
      };
    }

    let width = item.width ?? 0;
    let height = item.height ?? 0;
    if (!(width > 0 && height > 0)) {
      const shape = await asset.getShape().catch(() => null);
      if (shape && shape.width > 0 && shape.height > 0) {
        width = shape.width;
        height = shape.height;
      }
    }
    if (!(width > 0)) width = 1080;
    if (!(height > 0)) height = 1920;

    let fileName = item.fileName;
    if (!fileName) {
      fileName = await asset.getFilename().catch(() => null);
    }

    let rawDurationSec = item.durationSec;
    if (rawDurationSec == null) {
      const durMs = await asset.getDuration().catch(() => null);
      rawDurationSec = normalizeMediaLibraryDurationSec(durMs);
    }

    return await buildValidatedLocalRefVideo(
      {
        uri,
        fileName,
        width,
        height,
        rawDurationSec: rawDurationSec ?? 10,
        cover: Platform.OS === 'ios' ? item.thumbnailUri : undefined,
      },
      dataMode,
    );
  } catch {
    return {
      ok: false,
      reason:
        getActiveLocale() === 'en'
          ? 'Could not read selected video. Please try again.'
          : '无法读取所选视频文件，请重试',
    };
  }
}

/**
 * Opens the OS video picker (used on Web or when photo library grid permission is unavailable/denied).
 */
export async function pickSystemAlbumVideoToRefMeta(
  dataMode: DataMode,
): Promise<PickSystemAlbumVideoResult> {
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsEditing: false,
      quality: 1,
      videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (result.canceled || !result.assets?.[0]) {
      return { status: 'canceled' };
    }
    const asset = result.assets[0];
    const rawSec = normalizePickedVideoDurationSec(asset.duration, Platform.OS) ?? 10;
    const width = asset.width && asset.width > 0 ? asset.width : 1080;
    const height = asset.height && asset.height > 0 ? asset.height : 1920;

    const built = await buildValidatedLocalRefVideo(
      {
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        knownBytes: asset.fileSize,
        width,
        height,
        rawDurationSec: rawSec,
      },
      dataMode,
    );
    if (!built.ok) {
      return { status: 'error', reason: built.reason };
    }
    return {
      status: 'picked',
      video: built.video,
      trimmedNotice: built.trimmedNotice,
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
