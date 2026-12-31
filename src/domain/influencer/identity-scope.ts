import type { DataMode } from '@/config/env';
import { isHttpSchemeUrl, isPublicHttpsMediaUrl } from './remote-media-expiry';
import type { IdentityShots, ShotSlotId, StreamerIdentity } from './types';

export type AccountStorageScope = `user_${string}`;
export type IdentityStorageScope = 'mock' | 'guest' | AccountStorageScope;

export const LEGACY_IDENTITY_STORAGE_KEY = 'starmiro-identities-v1.json';
export const LEGACY_HIDDEN_WORKS_STORAGE_KEY = 'starmiro-hidden-works-v1.json';

const VALID_ACCOUNT_KEY_RE = /^user_[a-zA-Z0-9_-]{1,64}$/;
const HOST_SCOPED_ACCOUNT_KEY_RE = /^user_h_([0-9a-f]{8})_(?:[1-9]\d{0,18}|u_[0-9a-f]{16})$/;
const LEGACY_ACCOUNT_KEY_RE = /^user_(?:[1-9]\d{0,18}|u_[0-9a-f]{16})$/;
const POSITIVE_INT_STR_RE = /^[1-9]\d{0,18}$/;

export function normalizeAccountOrigin(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function getAccountOriginTag(apiOrigin: string | null | undefined): string | null {
  const normalized = normalizeAccountOrigin(apiOrigin);
  if (!normalized) return null;
  return hashString64Hex(normalized).slice(0, 8);
}

export function isHostScopedAccountKey(
  key: string | null | undefined,
  expectedApiOrigin?: string | null,
): key is AccountStorageScope {
  if (typeof key !== 'string') return false;
  const match = HOST_SCOPED_ACCOUNT_KEY_RE.exec(key.trim());
  if (!match) return false;
  if (expectedApiOrigin === undefined || expectedApiOrigin === null || !expectedApiOrigin.trim()) {
    return true;
  }
  const expectedTag = getAccountOriginTag(expectedApiOrigin);
  return expectedTag !== null && match[1] === expectedTag;
}

export function isLegacyUnscopedAccountKey(
  key: string | null | undefined,
): key is AccountStorageScope {
  if (typeof key !== 'string') return false;
  return LEGACY_ACCOUNT_KEY_RE.test(key.trim());
}

export function shouldRejectCrossOriginStoredToken(
  storedTokenOrigin: string | null | undefined,
  currentApiOrigin: string | null | undefined,
): boolean {
  const storedNorm = normalizeAccountOrigin(storedTokenOrigin);
  const currentNorm = normalizeAccountOrigin(currentApiOrigin);
  if (!storedNorm || !currentNorm) {
    return false;
  }
  return storedNorm !== currentNorm;
}

export function shouldOptimisticallyPreHydrate(
  storedAccountKey: string | null | undefined,
  storedTokenOrigin: string | null | undefined,
  currentApiOrigin: string | null | undefined,
): boolean {
  if (shouldRejectCrossOriginStoredToken(storedTokenOrigin, currentApiOrigin)) {
    return false;
  }
  return isHostScopedAccountKey(storedAccountKey, currentApiOrigin);
}

function hashString64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export function normalizeStoredAccountKey(
  raw: string | null | undefined,
): AccountStorageScope | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!VALID_ACCOUNT_KEY_RE.test(trimmed)) return null;
  return trimmed as AccountStorageScope;
}

export function resolveLegacyAccountKeyFromSelf(
  self: { id?: unknown; username?: unknown } | null | undefined,
): AccountStorageScope | null {
  if (!self || typeof self !== 'object') return null;
  if (typeof self.id === 'number' && Number.isSafeInteger(self.id) && self.id > 0) {
    return `user_${self.id}`;
  }
  if (typeof self.id === 'string') {
    const trimmedId = self.id.trim();
    if (POSITIVE_INT_STR_RE.test(trimmedId)) {
      return `user_${trimmedId}`;
    }
  }
  if (typeof self.username === 'string') {
    const norm = self.username.trim().toLowerCase();
    if (norm.length > 0) {
      return `user_u_${hashString64Hex(norm)}`;
    }
  }
  return null;
}

export function resolveAccountKeyFromSelf(
  self: { id?: unknown; username?: unknown } | null | undefined,
  apiOrigin?: string | null,
): AccountStorageScope | null {
  const legacy = resolveLegacyAccountKeyFromSelf(self);
  if (!legacy) return null;
  const tag = getAccountOriginTag(apiOrigin);
  if (!tag) {
    return legacy;
  }
  return `user_h_${tag}_${legacy.slice('user_'.length)}` as AccountStorageScope;
}

export function evaluateBootstrapScopeMigration(params: {
  storedAccountKey: string | null | undefined;
  storedTokenOrigin: string | null | undefined;
  currentApiOrigin: string | null | undefined;
  self: { id?: unknown; username?: unknown } | null | undefined;
}): {
  targetKey: AccountStorageScope | null;
  legacyKey: AccountStorageScope | null;
  shouldMigrateLegacy: boolean;
} {
  const legacyKey = resolveLegacyAccountKeyFromSelf(params.self);
  const targetKey = resolveAccountKeyFromSelf(params.self, params.currentApiOrigin);
  const storedKey = normalizeStoredAccountKey(params.storedAccountKey);
  const shouldMigrateLegacy = Boolean(
    legacyKey &&
      targetKey &&
      legacyKey !== targetKey &&
      storedKey === legacyKey &&
      !shouldRejectCrossOriginStoredToken(params.storedTokenOrigin, params.currentApiOrigin),
  );
  return { targetKey, legacyKey, shouldMigrateLegacy };
}

export function isLiveAccountScope(
  scope: IdentityStorageScope | null | undefined,
): scope is AccountStorageScope {
  return typeof scope === 'string' && VALID_ACCOUNT_KEY_RE.test(scope);
}

export function resolveIdentityStorageScope(session: {
  dataMode: DataMode;
  isGuest: boolean;
  token: string | null;
  accountKey: string | null;
}): IdentityStorageScope | null {
  if (session.dataMode === 'mock') {
    return 'mock';
  }
  if (session.isGuest || !session.token) {
    return 'guest';
  }
  return normalizeStoredAccountKey(session.accountKey);
}

export function isGatewayBackedIdentity(
  identity: Pick<StreamerIdentity, 'id' | 'gatewayTaskId'>,
): boolean {
  if (typeof identity.gatewayTaskId === 'string' && identity.gatewayTaskId.trim().length > 0) {
    return true;
  }
  return typeof identity.id === 'string' && identity.id.startsWith('gw_');
}

export function filterIdentitiesForScope(
  identities: readonly StreamerIdentity[],
  scope: IdentityStorageScope | null,
): StreamerIdentity[] {
  if (scope === null) {
    return [];
  }
  if (scope === 'guest') {
    return identities.filter((item) => !item.isDemo && !isGatewayBackedIdentity(item));
  }
  if (scope === 'mock') {
    return [...identities];
  }
  if (isLiveAccountScope(scope)) {
    return identities.filter((item) => !item.isDemo);
  }
  return [];
}

export function getIdentityStorageFileName(scope: IdentityStorageScope): string {
  if (scope !== 'mock' && scope !== 'guest' && !VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid identity storage scope: ${String(scope)}`);
  }
  return `starmiro-identities-v2-${scope}.json`;
}

export function getHiddenWorksStorageFileName(scope: AccountStorageScope): string {
  if (!VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid hidden works storage scope: ${String(scope)}`);
  }
  return `starmiro-hidden-works-v2-${scope}.json`;
}

export function getLocalWorksStorageFileName(scope: IdentityStorageScope): string {
  if (scope !== 'mock' && scope !== 'guest' && !VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid local works storage scope: ${String(scope)}`);
  }
  return `starmiro-local-works-v1-${scope}.json`;
}

export function getWorkMediaCacheFileName(scope: AccountStorageScope): string {
  if (!VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid work media cache scope: ${String(scope)}`);
  }
  return `starmiro-work-cache-v1-${scope}.json`;
}

export function getExploreFeedCacheFileName(scope: IdentityStorageScope): string {
  if (scope !== 'mock' && scope !== 'guest' && !VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid explore feed cache scope: ${String(scope)}`);
  }
  return `starmiro-explore-cache-v1-${scope}.json`;
}

export function getUserPreferencesStorageFileName(scope: IdentityStorageScope): string {
  if (scope !== 'mock' && scope !== 'guest' && !VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid user preferences storage scope: ${String(scope)}`);
  }
  return `starmiro-user-prefs-v1-${scope}.json`;
}

export function getTemplateFavoritesStorageFileName(scope: IdentityStorageScope): string {
  if (scope !== 'mock' && scope !== 'guest' && !VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid template favorites storage scope: ${String(scope)}`);
  }
  return `starmiro-favorites-v1-${scope}.json`;
}

export function getTemplateSearchHistoryStorageFileName(scope: IdentityStorageScope): string {
  if (scope !== 'mock' && scope !== 'guest' && !VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid template search history storage scope: ${String(scope)}`);
  }
  return `starmiro-search-history-v1-${scope}.json`;
}

export function getStyleReferenceHistoryStorageFileName(scope: IdentityStorageScope): string {
  if (scope !== 'mock' && scope !== 'guest' && !VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid style reference history storage scope: ${String(scope)}`);
  }
  return `starmiro-style-ref-history-v1-${scope}.json`;
}

export function getStyleDefaultsStorageFileName(scope: IdentityStorageScope): string {
  if (scope !== 'mock' && scope !== 'guest' && !VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid style defaults storage scope: ${String(scope)}`);
  }
  return `starmiro-style-defaults-v1-${scope}.json`;
}

export function getLikenessConsentStorageFileName(scope: IdentityStorageScope): string {
  if (scope !== 'mock' && scope !== 'guest' && !VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid likeness consent storage scope: ${String(scope)}`);
  }
  return `starmiro-likeness-consent-v1-${scope}.json`;
}

export function getReferralPrefsStorageKey(scope: IdentityStorageScope): string {
  if (scope !== 'mock' && scope !== 'guest' && !VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid referral prefs storage scope: ${String(scope)}`);
  }
  return `starmiro-referral-prefs-v1-${scope}`;
}

export function getReferralPrefsStorageFileName(scope: IdentityStorageScope): string {
  return `${getReferralPrefsStorageKey(scope)}.json`;
}

export interface AccountMigrationFileDescriptor {
  id: string;
  webKey: string;
  nativeFileName: string;
}

/**
 * Single source of truth for all document-scoped user storage files migrated
 * when upgrading a same-host legacy `user_<id>` scope to `user_h_<originTag>_<id>`.
 */
export function getAccountMigrationFileDescriptors(
  scope: AccountStorageScope,
): AccountMigrationFileDescriptor[] {
  if (!VALID_ACCOUNT_KEY_RE.test(scope)) {
    throw new Error(`Invalid migration storage scope: ${String(scope)}`);
  }
  return [
    {
      id: 'identities',
      webKey: getIdentityStorageFileName(scope),
      nativeFileName: getIdentityStorageFileName(scope),
    },
    {
      id: 'hiddenWorks',
      webKey: getHiddenWorksStorageFileName(scope),
      nativeFileName: getHiddenWorksStorageFileName(scope),
    },
    {
      id: 'localWorks',
      webKey: getLocalWorksStorageFileName(scope),
      nativeFileName: getLocalWorksStorageFileName(scope),
    },
    {
      id: 'userPreferences',
      webKey: getUserPreferencesStorageFileName(scope),
      nativeFileName: getUserPreferencesStorageFileName(scope),
    },
    {
      id: 'favorites',
      webKey: getTemplateFavoritesStorageFileName(scope),
      nativeFileName: getTemplateFavoritesStorageFileName(scope),
    },
    {
      id: 'searchHistory',
      webKey: getTemplateSearchHistoryStorageFileName(scope),
      nativeFileName: getTemplateSearchHistoryStorageFileName(scope),
    },
    {
      id: 'styleRefHistory',
      webKey: getStyleReferenceHistoryStorageFileName(scope),
      nativeFileName: getStyleReferenceHistoryStorageFileName(scope),
    },
    {
      id: 'styleDefaults',
      webKey: getStyleDefaultsStorageFileName(scope),
      nativeFileName: getStyleDefaultsStorageFileName(scope),
    },
    {
      id: 'likenessConsent',
      webKey: getLikenessConsentStorageFileName(scope),
      nativeFileName: getLikenessConsentStorageFileName(scope),
    },
    {
      id: 'referralPrefs',
      webKey: getReferralPrefsStorageKey(scope),
      nativeFileName: getReferralPrefsStorageFileName(scope),
    },
  ];
}

const PERSISTED_SHOT_SLOTS: readonly ShotSlotId[] = ['front', 'half', 'full', 'side_full'];

interface LegacyPersistedModuleCard {
  status?: unknown;
  uri?: unknown;
  remoteUrl?: unknown;
}

interface LegacyPersistedModulePayload {
  sourceFrontUri?: unknown;
  sourceFrontRemoteUrl?: unknown;
  cards?: {
    face?: LegacyPersistedModuleCard;
    base_fullbody?: LegacyPersistedModuleCard;
  };
}

interface LegacyPersistedIdentityEntry extends Partial<StreamerIdentity> {
  assetKind?: unknown;
  module?: LegacyPersistedModulePayload;
}

export interface PersistedIdentityPayloadResult {
  identities: StreamerIdentity[];
  defaultIdentityId: string | null;
}

function normalizePersistedUri(
  raw: unknown,
  reanchorUri?: (uri: string) => string,
): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (isHttpSchemeUrl(trimmed) && !isPublicHttpsMediaUrl(trimmed)) return undefined;
  return reanchorUri ? reanchorUri(trimmed) : trimmed;
}

function normalizePersistedRemoteUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !isPublicHttpsMediaUrl(raw)) return undefined;
  return raw.trim();
}

function sanitizePersistedShots(
  shots: IdentityShots,
  reanchorUri?: (uri: string) => string,
): Partial<Record<ShotSlotId, string>> {
  const out: Partial<Record<ShotSlotId, string>> = {};
  for (const slot of PERSISTED_SHOT_SLOTS) {
    const val = shots[slot];
    if (typeof val === 'string' && val.length > 0) {
      const trimmed = val.trim();
      if (!trimmed) continue;
      if (isHttpSchemeUrl(trimmed) && !isPublicHttpsMediaUrl(trimmed)) continue;
      out[slot] = reanchorUri ? reanchorUri(trimmed) : trimmed;
    }
  }
  return out;
}

function sanitizePersistedRemoteShots(
  remoteShots: Partial<Record<ShotSlotId, string>>,
): Partial<Record<ShotSlotId, string>> {
  const out: Partial<Record<ShotSlotId, string>> = {};
  for (const slot of PERSISTED_SHOT_SLOTS) {
    const val = remoteShots[slot];
    if (typeof val === 'string' && isPublicHttpsMediaUrl(val)) {
      out[slot] = val.trim();
    }
  }
  return out;
}

function sanitizePersistedShotExpiry(
  rawExpiry: StreamerIdentity['remoteShotExpiresAt'],
  remoteShots: Partial<Record<ShotSlotId, string>>,
): Partial<Record<ShotSlotId, number>> | undefined {
  if (!rawExpiry || typeof rawExpiry !== 'object') return undefined;
  const out: Partial<Record<ShotSlotId, number>> = {};
  for (const slot of PERSISTED_SHOT_SLOTS) {
    if (!remoteShots[slot]) continue;
    const val = rawExpiry[slot];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[slot] = Math.round(val);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizePersistedShotFileIds(
  rawFileIds: StreamerIdentity['remoteShotFileIds'],
  remoteShots: Partial<Record<ShotSlotId, string>>,
): Partial<Record<ShotSlotId, string>> | undefined {
  if (!rawFileIds || typeof rawFileIds !== 'object') return undefined;
  const out: Partial<Record<ShotSlotId, string>> = {};
  for (const slot of PERSISTED_SHOT_SLOTS) {
    if (!remoteShots[slot]) continue;
    const val = rawFileIds[slot];
    if (typeof val === 'string' && val.trim()) {
      out[slot] = val.trim();
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizePersistedShotMeta(
  shotMeta: StreamerIdentity['shotMeta'],
): StreamerIdentity['shotMeta'] | undefined {
  if (!shotMeta || typeof shotMeta !== 'object') return undefined;
  const out: Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>> = {};
  for (const slot of PERSISTED_SHOT_SLOTS) {
    const raw = shotMeta[slot];
    if (!raw || typeof raw !== 'object') continue;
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
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function countPersistedShots(shots: IdentityShots): number {
  let count = 0;
  for (const slot of PERSISTED_SHOT_SLOTS) {
    if (shots[slot]) count += 1;
  }
  return count;
}

/**
 * Migrates legacy persisted `assetKind: 'module'` entries into standard portrait identities,
 * preserving generated human face/full-body assets while dropping removed mannequin metadata.
 */
function migrateLegacyModuleEntry(
  rawModule: LegacyPersistedModulePayload | undefined,
  existingShots: Partial<Record<ShotSlotId, string>>,
  existingRemoteShots: Partial<Record<ShotSlotId, string>>,
  reanchorUri?: (uri: string) => string,
): {
  shots: Partial<Record<ShotSlotId, string>>;
  remoteShots: Partial<Record<ShotSlotId, string>>;
  preferredPreview?: string;
} {
  if (!rawModule || typeof rawModule !== 'object') {
    return { shots: existingShots, remoteShots: existingRemoteShots };
  }
  const faceCard = rawModule.cards?.face;
  const fullCard = rawModule.cards?.base_fullbody;

  const readyFaceUri =
    faceCard?.status === 'ready' ? normalizePersistedUri(faceCard.uri, reanchorUri) : undefined;
  const readyFaceRemote =
    faceCard?.status === 'ready' ? normalizePersistedRemoteUrl(faceCard.remoteUrl) : undefined;
  const readyFullUri =
    fullCard?.status === 'ready' ? normalizePersistedUri(fullCard.uri, reanchorUri) : undefined;
  const readyFullRemote =
    fullCard?.status === 'ready' ? normalizePersistedRemoteUrl(fullCard.remoteUrl) : undefined;
  const sourceFrontUri = normalizePersistedUri(rawModule.sourceFrontUri, reanchorUri);
  const sourceFrontRemote = normalizePersistedRemoteUrl(rawModule.sourceFrontRemoteUrl);

  const nextShots: Partial<Record<ShotSlotId, string>> = { ...existingShots };
  const nextRemoteShots: Partial<Record<ShotSlotId, string>> = { ...existingRemoteShots };

  const frontUri =
    nextShots.front ?? readyFaceUri ?? readyFaceRemote ?? sourceFrontUri ?? sourceFrontRemote;
  if (frontUri) {
    nextShots.front = frontUri;
  }
  const fullUri = nextShots.full ?? readyFullUri ?? readyFullRemote;
  if (fullUri) {
    nextShots.full = fullUri;
  }
  const frontRemote = nextRemoteShots.front ?? readyFaceRemote ?? sourceFrontRemote;
  if (frontRemote) {
    nextRemoteShots.front = frontRemote;
  }
  const fullRemote = nextRemoteShots.full ?? readyFullRemote;
  if (fullRemote) {
    nextRemoteShots.full = fullRemote;
  }

  const preferredPreview =
    readyFullUri ??
    readyFullRemote ??
    readyFaceUri ??
    readyFaceRemote ??
    sourceFrontUri ??
    sourceFrontRemote ??
    nextShots.front;

  return { shots: nextShots, remoteShots: nextRemoteShots, preferredPreview };
}

/** Parses persisted identities JSON and migrates any legacy module entries losslessly. */
export function parsePersistedIdentityPayloadRaw(
  raw: string,
  options?: {
    reanchorUri?: (uri: string) => string;
    resolveFallbackPreview?: (makeupId: string) => string | number;
  },
): PersistedIdentityPayloadResult {
  const reanchorUri = options?.reanchorUri;
  const resolveFallbackPreview = options?.resolveFallbackPreview ?? (() => '');
  const parsed = JSON.parse(raw) as {
    identities?: unknown[];
    defaultIdentityId?: unknown;
  };
  const items: StreamerIdentity[] = [];
  if (Array.isArray(parsed.identities)) {
    for (const entry of parsed.identities) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as LegacyPersistedIdentityEntry;
      if (!obj.id || !obj.name) continue;
      const baseShots = sanitizePersistedShots(obj.shots ?? {}, reanchorUri);
      const baseRemoteShots = sanitizePersistedRemoteShots(obj.remoteShots ?? {});
      const shotMeta = sanitizePersistedShotMeta(obj.shotMeta);
      const migrated =
        obj.assetKind === 'module'
          ? migrateLegacyModuleEntry(obj.module, baseShots, baseRemoteShots, reanchorUri)
          : { shots: baseShots, remoteShots: baseRemoteShots, preferredPreview: undefined };
      const shots = { ...migrated.shots };
      const remoteShots = { ...migrated.remoteShots };
      const rawPreview = normalizePersistedUri(obj.previewAsset, reanchorUri);
      const healedRemoteFront =
        !shots.front &&
        Boolean(rawPreview && isPublicHttpsMediaUrl(rawPreview)) &&
        !remoteShots.front;
      if (!shots.front && rawPreview && isPublicHttpsMediaUrl(rawPreview)) {
        shots.front = rawPreview;
        if (!remoteShots.front) {
          remoteShots.front = rawPreview;
        }
      }
      const persistedMetadataSlots = healedRemoteFront
        ? { ...remoteShots, front: undefined }
        : remoteShots;
      const remoteShotFileIds = sanitizePersistedShotFileIds(
        obj.remoteShotFileIds,
        persistedMetadataSlots,
      );
      const remoteShotExpiresAt = sanitizePersistedShotExpiry(
        obj.remoteShotExpiresAt,
        persistedMetadataSlots,
      );
      const previewAsset =
        obj.assetKind === 'module'
          ? (migrated.preferredPreview ??
            rawPreview ??
            shots.front ??
            resolveFallbackPreview(obj.makeupId ?? 'knit'))
          : (rawPreview ?? shots.front ?? resolveFallbackPreview(obj.makeupId ?? 'knit'));
      const measuredCount = countPersistedShots(shots);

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
        ...(remoteShotFileIds ? { remoteShotFileIds } : {}),
        ...(remoteShotExpiresAt ? { remoteShotExpiresAt } : {}),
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
