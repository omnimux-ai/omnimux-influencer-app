import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  getUserPreferencesStorageFileName,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  parseStoredUserPreferences,
  type UserCreatorPreferences,
} from '@/domain/influencer/user-preferences';
import { readWebStorage, removeWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { deleteAtomicJsonFile, writeAtomicJsonFile } from './atomic-json-file';

function getStorageFile(scope: IdentityStorageScope): File {
  return new File(Paths.document, getUserPreferencesStorageFileName(scope));
}

/**
 * Loads scoped creator preferences without throwing on missing or corrupt storage.
 */
export async function loadStoredUserPreferences(
  scope: IdentityStorageScope | null,
): Promise<UserCreatorPreferences | null> {
  if (!scope) {
    return null;
  }
  try {
    if (Platform.OS === 'web') {
      const raw = readWebStorage(getUserPreferencesStorageFileName(scope));
      return parseStoredUserPreferences(raw);
    }
    const file = getStorageFile(scope);
    if (!file.exists) {
      return null;
    }
    const raw = await file.text();
    return parseStoredUserPreferences(raw);
  } catch {
    return null;
  }
}

/**
 * Persists or clears scoped creator preferences best-effort.
 */
export async function saveStoredUserPreferences(
  scope: IdentityStorageScope | null,
  prefs: UserCreatorPreferences | null,
): Promise<void> {
  if (!scope) {
    return;
  }
  try {
    const fileName = getUserPreferencesStorageFileName(scope);
    if (Platform.OS === 'web') {
      if (!prefs) {
        removeWebStorage(fileName);
      } else {
        writeWebStorage(fileName, JSON.stringify(prefs));
      }
      return;
    }

    const file = getStorageFile(scope);
    if (!prefs) {
      await deleteAtomicJsonFile(file);
      return;
    }
    await writeAtomicJsonFile(file, JSON.stringify(prefs));
  } catch {
    // Persistence is best-effort across storage sandboxes.
  }
}
