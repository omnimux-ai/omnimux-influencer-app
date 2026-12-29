import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  getTemplateSearchHistoryStorageFileName,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  parseStoredRecentSearches,
  serializeStoredRecentSearches,
  type RecentSearchRecord,
} from '@/domain/influencer/template-search';
import { readWebStorage, removeWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { deleteAtomicJsonFile, writeAtomicJsonFile } from './atomic-json-file';

function getStorageFile(scope: IdentityStorageScope): File {
  return new File(Paths.document, getTemplateSearchHistoryStorageFileName(scope));
}

/**
 * Loads scoped recent search queries without throwing on missing or corrupt storage.
 */
export async function loadStoredRecentSearches(
  scope: IdentityStorageScope | null,
): Promise<RecentSearchRecord[]> {
  if (!scope) {
    return [];
  }
  try {
    if (Platform.OS === 'web') {
      const raw = readWebStorage(getTemplateSearchHistoryStorageFileName(scope));
      return parseStoredRecentSearches(raw);
    }
    const file = getStorageFile(scope);
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    return parseStoredRecentSearches(raw);
  } catch {
    return [];
  }
}

/**
 * Persists or clears scoped recent search queries best-effort.
 */
export async function saveStoredRecentSearches(
  scope: IdentityStorageScope | null,
  items: readonly RecentSearchRecord[],
): Promise<void> {
  if (!scope) {
    return;
  }
  try {
    const fileName = getTemplateSearchHistoryStorageFileName(scope);
    if (Platform.OS === 'web') {
      if (items.length === 0) {
        removeWebStorage(fileName);
      } else {
        writeWebStorage(fileName, serializeStoredRecentSearches(items));
      }
      return;
    }
    const file = getStorageFile(scope);
    if (items.length === 0) {
      await deleteAtomicJsonFile(file);
      return;
    }
    await writeAtomicJsonFile(file, serializeStoredRecentSearches(items));
  } catch {
    // Persistence is best-effort across storage sandboxes.
  }
}
