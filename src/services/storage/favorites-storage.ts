import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  getTemplateFavoritesStorageFileName,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  parseStoredTemplateFavorites,
  serializeStoredTemplateFavorites,
  type FavoriteTemplateRecord,
} from '@/domain/influencer/template-favorites';
import { readWebStorage, removeWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { deleteAtomicJsonFile, writeAtomicJsonFile } from './atomic-json-file';

function getStorageFile(scope: IdentityStorageScope): File {
  return new File(Paths.document, getTemplateFavoritesStorageFileName(scope));
}

/**
 * Loads scoped template favorites without throwing on missing or corrupt storage.
 */
export async function loadStoredTemplateFavorites(
  scope: IdentityStorageScope | null,
): Promise<FavoriteTemplateRecord[]> {
  if (!scope) {
    return [];
  }
  try {
    if (Platform.OS === 'web') {
      const raw = readWebStorage(getTemplateFavoritesStorageFileName(scope));
      return parseStoredTemplateFavorites(raw);
    }
    const file = getStorageFile(scope);
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    return parseStoredTemplateFavorites(raw);
  } catch {
    return [];
  }
}

/**
 * Persists or clears scoped template favorites best-effort.
 */
export async function saveStoredTemplateFavorites(
  scope: IdentityStorageScope | null,
  items: readonly FavoriteTemplateRecord[],
): Promise<void> {
  if (!scope) {
    return;
  }
  try {
    const fileName = getTemplateFavoritesStorageFileName(scope);
    if (Platform.OS === 'web') {
      if (items.length === 0) {
        removeWebStorage(fileName);
      } else {
        writeWebStorage(fileName, serializeStoredTemplateFavorites(items));
      }
      return;
    }

    const file = getStorageFile(scope);
    if (items.length === 0) {
      await deleteAtomicJsonFile(file);
      return;
    }
    await writeAtomicJsonFile(file, serializeStoredTemplateFavorites(items));
  } catch {
    // Persistence is best-effort across storage sandboxes.
  }
}
