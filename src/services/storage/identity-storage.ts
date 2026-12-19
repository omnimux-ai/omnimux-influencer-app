import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { countCapturedShots, SHOT_SLOT_ORDER } from '@/domain/influencer/identity-design';
import {
  getFemaleBodyPreset,
  isFemaleBodyPresetId,
  MODULE_CARD_LABELS,
  MODULE_CARD_ORDER,
} from '@/domain/influencer/identity-module';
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
import type {
  IdentityModuleCard,
  IdentityModuleCardSlot,
  IdentityModuleMetadata,
  IdentityShots,
  ShotSlotId,
  StreamerIdentity,
} from '@/domain/influencer/types';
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

function sanitizeModuleForStorage(
  moduleMeta: StreamerIdentity['module'],
  reanchorDirUri?: string,
): IdentityModuleMetadata | undefined {
  if (!moduleMeta || typeof moduleMeta !== 'object') return undefined;
  const preset = getFemaleBodyPreset(
    isFemaleBodyPresetId(moduleMeta.bodyPresetId) ? moduleMeta.bodyPresetId : undefined,
  );
  const cards: Partial<Record<IdentityModuleCardSlot, IdentityModuleCard>> = {};
  if (moduleMeta.cards && typeof moduleMeta.cards === 'object') {
    for (const slot of MODULE_CARD_ORDER) {
      const rawCard = moduleMeta.cards[slot];
      if (!rawCard || typeof rawCard !== 'object') continue;
      const isPreset = Boolean(rawCard.isPreset);
      const rawUri = rawCard.uri;
      const cleanUri =
        typeof rawUri === 'string' && rawUri.length > 0
          ? reanchorDirUri
            ? reanchorPersistedIdentityUri(rawUri, reanchorDirUri)
            : rawUri
          : undefined;
      const status =
        rawCard.status === 'ready' ||
        rawCard.status === 'pending' ||
        rawCard.status === 'running' ||
        rawCard.status === 'failed'
          ? rawCard.status
          : 'pending';
      cards[slot] = {
        slot,
        label: rawCard.label || MODULE_CARD_LABELS[slot],
        aspectRatio:
          rawCard.aspectRatio === '1:1'
            ? '1:1'
            : rawCard.aspectRatio === '3:4'
              ? '3:4'
              : '2:3',
        status,
        ...(isPreset ? { isPreset: true } : {}),
        ...(cleanUri ? { uri: cleanUri } : {}),
        ...(typeof rawCard.remoteUrl === 'string' && rawCard.remoteUrl.startsWith('http')
          ? { remoteUrl: rawCard.remoteUrl }
          : {}),
        ...(typeof rawCard.taskId === 'string' && rawCard.taskId ? { taskId: rawCard.taskId } : {}),
        ...(typeof rawCard.requestId === 'string' && rawCard.requestId
          ? { requestId: rawCard.requestId }
          : {}),
        ...(typeof rawCard.failReason === 'string' && rawCard.failReason
          ? { failReason: rawCard.failReason }
          : {}),
        ...(typeof rawCard.updatedAt === 'number' && Number.isFinite(rawCard.updatedAt)
          ? { updatedAt: rawCard.updatedAt }
          : {}),
      };
    }
  }

  const sourceFrontUri =
    typeof moduleMeta.sourceFrontUri === 'string' && moduleMeta.sourceFrontUri.length > 0
      ? reanchorDirUri
        ? reanchorPersistedIdentityUri(moduleMeta.sourceFrontUri, reanchorDirUri)
        : moduleMeta.sourceFrontUri
      : undefined;
  const sourceExtraUri =
    typeof moduleMeta.sourceExtraUri === 'string' && moduleMeta.sourceExtraUri.length > 0
      ? reanchorDirUri
        ? reanchorPersistedIdentityUri(moduleMeta.sourceExtraUri, reanchorDirUri)
        : moduleMeta.sourceExtraUri
      : undefined;

  return {
    bodyPresetId: preset.id,
    modelId: typeof moduleMeta.modelId === 'string' && moduleMeta.modelId ? moduleMeta.modelId : 'gpt-image-2.6',
    modelVersion: moduleMeta.modelVersion === 'flare' ? 'flare' : 'sunburst',
    resolution:
      moduleMeta.resolution === '1K' || moduleMeta.resolution === '1.5K' || moduleMeta.resolution === '2K'
        ? moduleMeta.resolution
        : '2K',
    ...(sourceFrontUri ? { sourceFrontUri } : {}),
    ...(typeof moduleMeta.sourceFrontRemoteUrl === 'string' && moduleMeta.sourceFrontRemoteUrl.startsWith('http')
      ? { sourceFrontRemoteUrl: moduleMeta.sourceFrontRemoteUrl }
      : {}),
    ...(sourceExtraUri ? { sourceExtraUri } : {}),
    ...(typeof moduleMeta.sourceExtraRemoteUrl === 'string' && moduleMeta.sourceExtraRemoteUrl.startsWith('http')
      ? { sourceExtraRemoteUrl: moduleMeta.sourceExtraRemoteUrl }
      : {}),
    cards,
  };
}

function hydrateModulePresetAssets(
  moduleMeta: IdentityModuleMetadata,
): IdentityModuleMetadata {
  const preset = getFemaleBodyPreset(moduleMeta.bodyPresetId);
  const nextCards: Partial<Record<IdentityModuleCardSlot, IdentityModuleCard>> = {
    ...moduleMeta.cards,
  };
  if (nextCards.body_mannequin?.isPreset || !nextCards.body_mannequin?.uri) {
    nextCards.body_mannequin = {
      slot: 'body_mannequin',
      label: MODULE_CARD_LABELS.body_mannequin,
      aspectRatio: '1:1',
      status: 'ready',
      isPreset: true,
      uri: MEDIA_ASSETS[preset.bodyAssetKey] as number,
    };
  }
  if (nextCards.pose_mannequin?.isPreset || !nextCards.pose_mannequin?.uri) {
    nextCards.pose_mannequin = {
      slot: 'pose_mannequin',
      label: MODULE_CARD_LABELS.pose_mannequin,
      aspectRatio: '2:3',
      status: 'ready',
      isPreset: true,
      uri: MEDIA_ASSETS[preset.poseAssetKey] as number,
    };
  }
  return { ...moduleMeta, cards: nextCards };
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
      const sanitizedModule =
        obj.assetKind === 'module' && obj.module
          ? sanitizeModuleForStorage(obj.module, currentDirUri)
          : undefined;
      const hydratedModule = sanitizedModule
        ? hydrateModulePresetAssets(sanitizedModule)
        : undefined;
      const previewAsset =
        typeof obj.previewAsset === 'string' && obj.previewAsset
          ? currentDirUri
            ? reanchorPersistedIdentityUri(obj.previewAsset, currentDirUri)
            : obj.previewAsset
          : hydratedModule?.cards.base_fullbody?.uri ??
            hydratedModule?.cards.face?.uri ??
            shots.front ??
            resolveMakeupPreviewAsset(obj.makeupId ?? 'knit');
      const measuredCount = countCapturedShots(shots);

      items.push({
        id: String(obj.id),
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
        ...(obj.assetKind === 'module' && hydratedModule
          ? { assetKind: 'module', module: hydratedModule }
          : obj.assetKind === 'single'
            ? { assetKind: 'single' }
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
      assetKind: item.assetKind,
      module: item.module ? sanitizeModuleForStorage(item.module) : undefined,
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
