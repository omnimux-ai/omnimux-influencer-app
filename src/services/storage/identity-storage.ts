import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { countCapturedShots, SHOT_SLOT_ORDER } from '@/domain/influencer/identity-design';
import {
  filterIdentitiesForScope,
  getIdentityStorageFileName,
  LEGACY_IDENTITY_STORAGE_KEY,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  ALBUM_SHOT_SLOTS,
  PERSISTED_IDENTITY_DIR_NAME,
  reanchorPersistedIdentityUri,
  type AlbumPhotoCandidate,
} from '@/domain/influencer/identity-import';
import type { IdentityShots, ShotSlotId, StreamerIdentity } from '@/domain/influencer/types';
import { STUDIO_MAKEUPS } from '@/services/api/starmiro-catalog';
import { readWebStorage, removeWebStorage, writeWebStorage } from '@/services/web/web-storage';

export interface PersistedIdentityState {
  identities: StreamerIdentity[];
  defaultIdentityId: string | null;
}

function getStorageFile(scope: IdentityStorageScope): File {
  return new File(Paths.document, getIdentityStorageFileName(scope));
}

export async function clearLegacyUnscopedIdentityStorage(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      removeWebStorage(LEGACY_IDENTITY_STORAGE_KEY);
      return;
    }
    const legacy = new File(Paths.document, LEGACY_IDENTITY_STORAGE_KEY);
    if (legacy.exists) {
      legacy.delete();
    }
  } catch {
    // Cleanup is best-effort so offline/web contexts never crash on file I/O.
  }
}

function getIdentityImagesDir(): Directory {
  return new Directory(Paths.document, PERSISTED_IDENTITY_DIR_NAME);
}

function inferImageExtension(mimeType: string | undefined, uri: string): 'png' | 'webp' | 'jpg' {
  const cleanMime = (mimeType ?? '').trim().toLowerCase();
  const cleanUri = uri.split('?')[0].split('#')[0].toLowerCase();
  if (cleanMime === 'image/png' || cleanUri.endsWith('.png')) return 'png';
  if (cleanMime === 'image/webp' || cleanUri.endsWith('.webp')) return 'webp';
  return 'jpg';
}

/**
 * Copies picked local `file://` photos into the persistent app documents folder
 * so imported identities survive system cache eviction.
 */
export async function persistLocalIdentityImages(
  identityId: string,
  photos: readonly AlbumPhotoCandidate[],
): Promise<AlbumPhotoCandidate[]> {
  const limited = photos.slice(0, ALBUM_SHOT_SLOTS.length);
  if (Platform.OS === 'web') {
    return limited.map((p) => ({ ...p }));
  }
  const dir = getIdentityImagesDir();

  try {
    dir.create({ intermediates: true, idempotent: true });
  } catch {
    return limited.map((p) => ({ ...p }));
  }

  const persisted: AlbumPhotoCandidate[] = [];
  for (let idx = 0; idx < limited.length; idx += 1) {
    const photo = limited[idx];
    const slot = ALBUM_SHOT_SLOTS[idx];
    if (!slot || !photo.uri.startsWith('file://')) {
      persisted.push({ ...photo });
      continue;
    }

    const ext = inferImageExtension(photo.mimeType, photo.uri);
    const destFile = new File(dir, `${identityId}-${slot}.${ext}`);
    try {
      await new File(photo.uri).copy(destFile, { overwrite: true });
      persisted.push({ ...photo, uri: destFile.uri });
    } catch {
      persisted.push({ ...photo });
    }
  }

  return persisted;
}

function sanitizeShotsForStorage(
  shots: IdentityShots,
  reanchorDirUri?: string,
): Partial<Record<ShotSlotId, string>> {
  const out: Partial<Record<ShotSlotId, string>> = {};
  SHOT_SLOT_ORDER.forEach((slot) => {
    const val = shots[slot];
    if (typeof val === 'string' && val.length > 0) {
      out[slot] = reanchorDirUri ? reanchorPersistedIdentityUri(val, reanchorDirUri) : val;
    }
  });
  return out;
}

function sanitizeShotMetaForStorage(
  shotMeta: StreamerIdentity['shotMeta'],
): StreamerIdentity['shotMeta'] | undefined {
  if (!shotMeta || typeof shotMeta !== 'object') return undefined;
  const out: Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>> = {};
  SHOT_SLOT_ORDER.forEach((slot) => {
    const raw = shotMeta[slot];
    if (!raw || typeof raw !== 'object') return;
    const bytes =
      typeof raw.bytes === 'number' && Number.isFinite(raw.bytes) && raw.bytes > 0
        ? Math.round(raw.bytes)
        : undefined;
    const mimeType =
      typeof raw.mimeType === 'string' && raw.mimeType.trim() ? raw.mimeType.trim() : undefined;
    if (bytes !== undefined || mimeType !== undefined) {
      out[slot] = {
        ...(bytes !== undefined ? { bytes } : {}),
        ...(mimeType !== undefined ? { mimeType } : {}),
      };
    }
  });
  return Object.keys(out).length > 0 ? out : undefined;
}

function resolveMakeupPreviewAsset(makeupId: string): number {
  const found = STUDIO_MAKEUPS.find((m) => m.id === makeupId);
  return (found ?? STUDIO_MAKEUPS[0]).asset;
}

function parsePersistedIdentityPayload(
  raw: string,
  currentDirUri?: string,
): PersistedIdentityState {
  const parsed = JSON.parse(raw) as {
    identities?: unknown[];
    defaultIdentityId?: unknown;
  };
  const items: StreamerIdentity[] = [];
  if (Array.isArray(parsed.identities)) {
    for (const entry of parsed.identities) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Partial<StreamerIdentity>;
      if (!obj.id || !obj.name) continue;
      const shots = sanitizeShotsForStorage(obj.shots ?? {}, currentDirUri);
      const remoteShots = sanitizeShotsForStorage(obj.remoteShots ?? {});
      const shotMeta = sanitizeShotMetaForStorage(obj.shotMeta);
      const previewAsset =
        typeof obj.previewAsset === 'string' && obj.previewAsset
          ? currentDirUri
            ? reanchorPersistedIdentityUri(obj.previewAsset, currentDirUri)
            : obj.previewAsset
          : shots.front ?? resolveMakeupPreviewAsset(obj.makeupId ?? 'knit');
      const measuredCount = countCapturedShots(shots);

      items.push({
        id: String(obj.id),
        kind: obj.kind === 'virtual' ? 'virtual' : 'self',
        name: String(obj.name),
        shotsCount:
          measuredCount > 0
            ? measuredCount
            : typeof obj.shotsCount === 'number'
              ? obj.shotsCount
              : 1,
        has360: Boolean(obj.has360),
        polishLevel: obj.polishLevel ?? 'studio',
        polishLabel: obj.polishLabel ?? '网感精修',
        makeupId: obj.makeupId ?? 'knit',
        makeupLabel: obj.makeupLabel ?? '纯欲水光',
        previewAsset,
        shots,
        ...(shotMeta ? { shotMeta } : {}),
        ...(Object.keys(remoteShots).length > 0 ? { remoteShots } : {}),
        ...(obj.gatewayTaskId ? { gatewayTaskId: obj.gatewayTaskId } : {}),
        ...(typeof obj.multiviewAsset === 'string' && obj.multiviewAsset
          ? { multiviewAsset: obj.multiviewAsset }
          : {}),
        ...(obj.sourceType === 'generated' || obj.sourceType === 'photo'
          ? { sourceType: obj.sourceType }
          : {}),
        ...(obj.viewMode ? { viewMode: obj.viewMode } : {}),
        ...(obj.modelId ? { modelId: obj.modelId } : {}),
        ...(obj.prompt ? { prompt: obj.prompt } : {}),
        ...(obj.aspectRatio ? { aspectRatio: obj.aspectRatio } : {}),
        ...(obj.framing ? { framing: obj.framing } : {}),
        ...(obj.resolution ? { resolution: obj.resolution } : {}),
        ...(typeof obj.identityLock === 'boolean' ? { identityLock: obj.identityLock } : {}),
        isDemo: false,
      });
    }
  }
  return {
    identities: items,
    defaultIdentityId: typeof parsed.defaultIdentityId === 'string' ? parsed.defaultIdentityId : null,
  };
}

export async function loadPersistedIdentities(
  scope: IdentityStorageScope | null,
): Promise<PersistedIdentityState> {
  if (!scope) {
    return { identities: [], defaultIdentityId: null };
  }
  try {
    let parsed: PersistedIdentityState | null = null;
    if (Platform.OS === 'web') {
      const raw = readWebStorage(getIdentityStorageFileName(scope));
      if (!raw) {
        return { identities: [], defaultIdentityId: null };
      }
      parsed = parsePersistedIdentityPayload(raw);
    } else {
      const file = getStorageFile(scope);
      if (!file.exists) {
        return { identities: [], defaultIdentityId: null };
      }
      const raw = await file.text();
      if (!raw) {
        return { identities: [], defaultIdentityId: null };
      }
      parsed = parsePersistedIdentityPayload(raw, getIdentityImagesDir().uri);
    }

    const scoped = filterIdentitiesForScope(parsed.identities, scope).filter((x) => !x.isDemo);
    const validDefaultId =
      parsed.defaultIdentityId && scoped.some((x) => x.id === parsed.defaultIdentityId)
        ? parsed.defaultIdentityId
        : null;
    return {
      identities: scoped,
      defaultIdentityId: validDefaultId,
    };
  } catch {
    return { identities: [], defaultIdentityId: null };
  }
}

export async function savePersistedIdentities(
  scope: IdentityStorageScope | null,
  identities: StreamerIdentity[],
  defaultIdentityId: string | null,
): Promise<void> {
  if (!scope) {
    return;
  }
  try {
    const scoped = filterIdentitiesForScope(identities, scope).filter((item) => !item.isDemo);
    const validDefaultId =
      defaultIdentityId && scoped.some((x) => x.id === defaultIdentityId)
        ? defaultIdentityId
        : null;
    const serializable = scoped.map((item) => ({
      id: item.id,
      kind: item.kind,
      name: item.name,
      shotsCount: item.shotsCount,
      has360: item.has360,
      polishLevel: item.polishLevel,
      polishLabel: item.polishLabel,
      makeupId: item.makeupId,
      makeupLabel: item.makeupLabel,
      previewAsset: typeof item.previewAsset === 'string' ? item.previewAsset : undefined,
      shots: sanitizeShotsForStorage(item.shots),
      shotMeta: sanitizeShotMetaForStorage(item.shotMeta),
      remoteShots: item.remoteShots ? sanitizeShotsForStorage(item.remoteShots) : undefined,
      gatewayTaskId: item.gatewayTaskId,
      multiviewAsset: typeof item.multiviewAsset === 'string' ? item.multiviewAsset : undefined,
      sourceType: item.sourceType,
      viewMode: item.viewMode,
      modelId: item.modelId,
      prompt: item.prompt,
      aspectRatio: item.aspectRatio,
      framing: item.framing,
      resolution: item.resolution,
      identityLock: item.identityLock,
    }));

    const payload = JSON.stringify({
      identities: serializable,
      defaultIdentityId: validDefaultId,
    });

    if (Platform.OS === 'web') {
      writeWebStorage(getIdentityStorageFileName(scope), payload);
      return;
    }

    const file = getStorageFile(scope);
    file.create({ intermediates: true, overwrite: true });
    await file.write(payload);
  } catch {
    // Persistence is best-effort so offline/web contexts never crash on file I/O.
  }
}
