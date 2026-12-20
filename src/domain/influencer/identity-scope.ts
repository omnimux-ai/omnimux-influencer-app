import type { DataMode } from '@/config/env';
import type { StreamerIdentity } from './types';

export type AccountStorageScope = `user_${string}`;
export type IdentityStorageScope = 'mock' | 'guest' | AccountStorageScope;

export const LEGACY_IDENTITY_STORAGE_KEY = 'starmiro-identities-v1.json';
export const LEGACY_HIDDEN_WORKS_STORAGE_KEY = 'starmiro-hidden-works-v1.json';

const VALID_ACCOUNT_KEY_RE = /^user_[a-zA-Z0-9_-]{1,64}$/;
const POSITIVE_INT_STR_RE = /^[1-9]\d{0,18}$/;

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

export function resolveAccountKeyFromSelf(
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
