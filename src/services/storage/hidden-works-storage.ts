import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  getHiddenWorksStorageFileName,
  isLiveAccountScope,
  LEGACY_HIDDEN_WORKS_STORAGE_KEY,
  type AccountStorageScope,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import { normalizeHiddenWorkIds } from '@/domain/influencer/network-resilience';
import { readWebStorage, removeWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { writeAtomicJsonFile } from './atomic-json-file';

function getStorageFile(scope: AccountStorageScope): File {
  return new File(Paths.document, getHiddenWorksStorageFileName(scope));
}

export async function clearLegacyUnscopedHiddenWorksStorage(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      removeWebStorage(LEGACY_HIDDEN_WORKS_STORAGE_KEY);
      return;
    }
    const legacy = new File(Paths.document, LEGACY_HIDDEN_WORKS_STORAGE_KEY);
    if (legacy.exists) {
      legacy.delete();
    }
  } catch {
    // Cleanup is best-effort across storage sandboxes.
  }
}

function parseHiddenWorkPayload(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return normalizeHiddenWorkIds(parsed);
    }
    if (typeof parsed === 'object' && parsed !== null && 'hiddenWorkIds' in parsed) {
      const candidate = (parsed as { hiddenWorkIds?: unknown }).hiddenWorkIds;
      return Array.isArray(candidate) ? normalizeHiddenWorkIds(candidate) : [];
    }
    return [];
  } catch {
    return [];
  }
}

export async function loadHiddenWorkIds(
  scope: IdentityStorageScope | null,
): Promise<string[]> {
  if (!isLiveAccountScope(scope)) {
    return [];
  }
  try {
    if (Platform.OS === 'web') {
      const raw = readWebStorage(getHiddenWorksStorageFileName(scope));
      return raw ? parseHiddenWorkPayload(raw) : [];
    }
    const file = getStorageFile(scope);
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    return raw ? parseHiddenWorkPayload(raw) : [];
  } catch {
    return [];
  }
}

export async function saveHiddenWorkIds(
  scope: IdentityStorageScope | null,
  hiddenWorkIds: readonly string[],
): Promise<void> {
  if (!isLiveAccountScope(scope)) {
    return;
  }
  try {
    const normalized = normalizeHiddenWorkIds(hiddenWorkIds);
    const payload = JSON.stringify({ hiddenWorkIds: normalized });

    if (Platform.OS === 'web') {
      writeWebStorage(getHiddenWorksStorageFileName(scope), payload);
      return;
    }

    const file = getStorageFile(scope);
    await writeAtomicJsonFile(file, payload);
  } catch {
    // Persistence is best-effort so delete actions remain responsive across storage sandboxes.
  }
}
