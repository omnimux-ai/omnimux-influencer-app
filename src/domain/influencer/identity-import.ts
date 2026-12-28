import type { AppLocale } from './app-edition';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  normalizeUploadMimeType,
  validateImageCandidate,
} from './media-validation';
import type { IdentityShots, ShotSlotId, StreamerIdentity } from './types';

export const MAX_ALBUM_IDENTITY_SHOTS = 3;
export const ALBUM_SHOT_SLOTS: readonly ShotSlotId[] = ['front', 'half', 'full'];
export const ALBUM_IMPORT_POLISH_LABEL = '相册导入';
export const ALBUM_IMPORT_MAKEUP_LABEL = '原图妆容';
export const PERSISTED_IDENTITY_DIR_NAME = 'starmiro-identities';

export interface AlbumPhotoCandidate {
  uri: string;
  bytes: number;
  mimeType: string;
  width?: number;
  height?: number;
}

export interface AlbumCandidateValidationResult {
  accepted: AlbumPhotoCandidate[];
  rejectedCount: number;
  firstError?: string;
}

/**
 * Validates and deduplicates candidate album photos against gateway image rules,
 * capping accepted photos at `maxCount` without treating overflow items as format errors.
 */
export function validateAlbumIdentityCandidates(
  candidates: readonly AlbumPhotoCandidate[],
  maxCount: number = MAX_ALBUM_IDENTITY_SHOTS,
  locale: AppLocale = 'zh-CN',
): AlbumCandidateValidationResult {
  const isEn = locale === 'en';
  const cap = Math.max(0, maxCount);
  const accepted: AlbumPhotoCandidate[] = [];
  const seenUris = new Set<string>();
  let rejectedCount = 0;
  let firstError: string | undefined;

  for (const item of candidates) {
    if (accepted.length >= cap) break;
    const uri = item.uri.trim();
    if (!uri || seenUris.has(uri)) continue;
    seenUris.add(uri);

    const mimeType = normalizeUploadMimeType(item.mimeType, uri);
    const bytes = Number.isFinite(item.bytes) && item.bytes > 0 ? Math.round(item.bytes) : 0;

    if (bytes > 0) {
      const check = validateImageCandidate({ bytes, mimeType }, locale);
      if (!check.ok) {
        rejectedCount += 1;
        firstError ??=
          check.reason ||
          (isEn ? 'Unsupported image format or file size' : '图片格式或大小不符合要求');
        continue;
      }
    } else if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      rejectedCount += 1;
      firstError ??= isEn
        ? 'Only JPG, PNG, or WebP images are supported'
        : '仅支持 JPG、PNG 或 WebP 格式图片';
      continue;
    }

    accepted.push({
      uri,
      bytes,
      mimeType,
      ...(item.width !== undefined ? { width: item.width } : {}),
      ...(item.height !== undefined ? { height: item.height } : {}),
    });
  }

  return {
    accepted,
    rejectedCount,
    ...(firstError ? { firstError } : {}),
  };
}

/**
 * Appends unique incoming photo candidates onto an existing draft up to `maxCount`.
 */
export function mergeAlbumPhotoDrafts(
  existing: readonly AlbumPhotoCandidate[],
  incoming: readonly AlbumPhotoCandidate[],
  maxCount: number = MAX_ALBUM_IDENTITY_SHOTS,
): AlbumPhotoCandidate[] {
  const cap = Math.max(0, maxCount);
  const merged = existing.slice(0, cap);
  const seenUris = new Set(merged.map((item) => item.uri.trim()));

  for (const item of incoming) {
    if (merged.length >= cap) break;
    const uri = item.uri.trim();
    if (!uri || seenUris.has(uri)) continue;
    seenUris.add(uri);
    merged.push({ ...item, uri });
  }

  return merged;
}

/**
 * Promotes the photo at `index` to slot 0 (primary portrait) while keeping the rest in order.
 */
export function promoteAlbumPhotoToPrimary<T>(photos: readonly T[], index: number): T[] {
  if (index <= 0 || index >= photos.length) {
    return [...photos];
  }
  const target = photos[index];
  return [target, ...photos.slice(0, index), ...photos.slice(index + 1)];
}

/**
 * Maps ordered album photos onto front / half / full identity slots and preserves metadata.
 */
export function mapAlbumPhotosToShots(photos: readonly AlbumPhotoCandidate[]): {
  shots: IdentityShots;
  shotMeta: Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>>;
  shotsCount: number;
} {
  const limited = photos.slice(0, MAX_ALBUM_IDENTITY_SHOTS);
  const shots: IdentityShots = {};
  const shotMeta: Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>> = {};

  limited.forEach((photo, idx) => {
    const slot = ALBUM_SHOT_SLOTS[idx];
    if (!slot) return;
    shots[slot] = photo.uri;
    shotMeta[slot] = {
      ...(photo.bytes > 0 ? { bytes: photo.bytes } : {}),
      ...(photo.mimeType ? { mimeType: photo.mimeType } : {}),
    };
  });

  return {
    shots,
    shotMeta,
    shotsCount: limited.length,
  };
}

/**
 * Picks the smallest unused sequential default name (`相册形象 N`).
 */
export function buildDefaultAlbumIdentityName(
  existingNames: readonly string[],
  locale: AppLocale = 'zh-CN',
): string {
  const prefix = locale === 'en' ? 'My Look' : '相册形象';
  const taken = new Set(existingNames.map((n) => n.trim()).filter(Boolean));
  let idx = 1;
  while (taken.has(`${prefix} ${idx}`)) {
    idx += 1;
  }
  return `${prefix} ${idx}`;
}

export function buildAlbumImportedIdentity(params: {
  id: string;
  name: string;
  existingNames: readonly string[];
  photos: readonly AlbumPhotoCandidate[];
}): StreamerIdentity {
  if (params.photos.length === 0) {
    throw new Error('请至少选择一张照片');
  }
  const trimmedName = params.name.trim().slice(0, 16).trim();
  const resolvedName =
    trimmedName || buildDefaultAlbumIdentityName(params.existingNames);
  const { shots, shotMeta, shotsCount } = mapAlbumPhotosToShots(params.photos);

  return {
    id: params.id,
    name: resolvedName,
    shotsCount,
    has360: false,
    polishLevel: 'natural',
    polishLabel: ALBUM_IMPORT_POLISH_LABEL,
    makeupId: 'raw',
    makeupLabel: ALBUM_IMPORT_MAKEUP_LABEL,
    previewAsset: shots.front!,
    shots,
    shotMeta,
    sourceType: 'photo',
    isDemo: false,
  };
}

/**
 * Extracts a safe single-segment filename from a local `file://.../starmiro-identities/<name>` URI.
 */
export function extractPersistedIdentityFileName(uri: string): string | null {
  const trimmed = uri.trim();
  if (!trimmed.startsWith('file://')) return null;
  const clean = trimmed.split('?')[0].split('#')[0];
  const marker = `/${PERSISTED_IDENTITY_DIR_NAME}/`;
  const idx = clean.lastIndexOf(marker);
  if (idx < 0) return null;

  const fileName = clean.slice(idx + marker.length);
  if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
    return null;
  }

  try {
    const decoded = decodeURIComponent(fileName);
    if (
      !decoded ||
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('..')
    ) {
      return null;
    }
  } catch {
    return null;
  }

  return fileName;
}

/**
 * Re-anchors persisted identity image URIs to the current sandbox document directory
 * so local photos survive iOS container UUID rotations across app updates/reinstalls.
 */
export function reanchorPersistedIdentityUri(uri: string, currentDirUri: string): string {
  const fileName = extractPersistedIdentityFileName(uri);
  if (!fileName) return uri;
  const baseDir = currentDirUri.replace(/\/+$/, '');
  return `${baseDir}/${fileName}`;
}
