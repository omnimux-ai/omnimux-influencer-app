import { File, Paths } from 'expo-file-system';
import { countCapturedShots, SHOT_SLOT_ORDER } from '@/domain/influencer/identity-design';
import type { IdentityShots, ShotSlotId, StreamerIdentity } from '@/domain/influencer/types';
import { STUDIO_MAKEUPS } from '@/services/api/starmiro-catalog';

export interface PersistedIdentityState {
  identities: StreamerIdentity[];
  defaultIdentityId: string | null;
}

const STORAGE_FILE_NAME = 'starmiro-identities-v1.json';

function getStorageFile(): File {
  return new File(Paths.document, STORAGE_FILE_NAME);
}

function sanitizeShotsForStorage(shots: IdentityShots): Partial<Record<ShotSlotId, string>> {
  const out: Partial<Record<ShotSlotId, string>> = {};
  SHOT_SLOT_ORDER.forEach((slot) => {
    const val = shots[slot];
    if (typeof val === 'string' && val.length > 0) {
      out[slot] = val;
    }
  });
  return out;
}

function resolveMakeupPreviewAsset(makeupId: string): number {
  const found = STUDIO_MAKEUPS.find((m) => m.id === makeupId);
  return (found ?? STUDIO_MAKEUPS[0]).asset;
}

export async function loadPersistedIdentities(): Promise<PersistedIdentityState> {
  try {
    const file = getStorageFile();
    if (!file.exists) {
      return { identities: [], defaultIdentityId: null };
    }
    const raw = await file.text();
    if (!raw) {
      return { identities: [], defaultIdentityId: null };
    }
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
        const shots = sanitizeShotsForStorage(obj.shots ?? {});
        const remoteShots = sanitizeShotsForStorage(obj.remoteShots ?? {});
        const previewAsset =
          typeof obj.previewAsset === 'string' && obj.previewAsset
            ? obj.previewAsset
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
  } catch {
    return { identities: [], defaultIdentityId: null };
  }
}

export async function savePersistedIdentities(
  identities: StreamerIdentity[],
  defaultIdentityId: string | null,
): Promise<void> {
  try {
    const serializable = identities
      .filter((item) => !item.isDemo)
      .map((item) => ({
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

    const file = getStorageFile();
    file.create({ intermediates: true, overwrite: true });
    await file.write(
      JSON.stringify({
        identities: serializable,
        defaultIdentityId,
      }),
    );
  } catch {
    // Persistence is best-effort so offline/web contexts never crash on file I/O.
  }
}
