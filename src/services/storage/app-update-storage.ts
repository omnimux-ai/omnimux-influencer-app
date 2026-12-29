import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  APP_UPDATE_PREFS_STORAGE_KEY,
  parseStoredAppUpdatePrefs,
  type StoredAppUpdatePrefs,
} from '@/domain/influencer/app-update';
import { readWebStorage, removeWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { deleteAtomicJsonFile, writeAtomicJsonFile } from './atomic-json-file';

function getPrefsFile(): File {
  return new File(Paths.document, `${APP_UPDATE_PREFS_STORAGE_KEY}.json`);
}

/**
 * Loads device-local update prompt preferences without throwing on missing or corrupt storage.
 */
export async function loadAppUpdatePrefs(): Promise<StoredAppUpdatePrefs> {
  try {
    if (Platform.OS === 'web') {
      const raw = readWebStorage(APP_UPDATE_PREFS_STORAGE_KEY);
      return parseStoredAppUpdatePrefs(raw);
    }
    const file = getPrefsFile();
    if (!file.exists) {
      return { dismissedReleaseKey: null };
    }
    const raw = await file.text();
    return parseStoredAppUpdatePrefs(raw);
  } catch {
    return { dismissedReleaseKey: null };
  }
}

/**
 * Persists or clears device-local update prompt preferences best-effort.
 */
export async function saveAppUpdatePrefs(prefs: StoredAppUpdatePrefs): Promise<void> {
  try {
    const dismissedReleaseKey = prefs.dismissedReleaseKey?.trim() || null;
    if (Platform.OS === 'web') {
      if (!dismissedReleaseKey) {
        removeWebStorage(APP_UPDATE_PREFS_STORAGE_KEY);
      } else {
        writeWebStorage(
          APP_UPDATE_PREFS_STORAGE_KEY,
          JSON.stringify({ dismissedReleaseKey }),
        );
      }
      return;
    }

    const file = getPrefsFile();
    if (!dismissedReleaseKey) {
      await deleteAtomicJsonFile(file);
      return;
    }
    await writeAtomicJsonFile(file, JSON.stringify({ dismissedReleaseKey }));
  } catch {
    // Persistence is best-effort across storage sandboxes.
  }
}
