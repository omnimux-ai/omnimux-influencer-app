import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  LOCALE_PREFERENCE_STORAGE_KEY,
  parseStoredLocalePreference,
  type LocalePreference,
} from '@/domain/influencer/locale';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { writeAtomicJsonFile } from './atomic-json-file';

function getLocaleFile(): File {
  return new File(Paths.document, `${LOCALE_PREFERENCE_STORAGE_KEY}.json`);
}

/**
 * Loads the persisted device-local language preference without throwing on missing or corrupt storage.
 */
export async function loadLocalePreference(): Promise<LocalePreference> {
  try {
    if (Platform.OS === 'web') {
      return parseStoredLocalePreference(readWebStorage(LOCALE_PREFERENCE_STORAGE_KEY));
    }
    const file = getLocaleFile();
    if (!file.exists) {
      return 'system';
    }
    return parseStoredLocalePreference(await file.text());
  } catch {
    return 'system';
  }
}

/**
 * Persists the selected language preference best-effort across native and web sandboxes.
 */
export async function saveLocalePreference(preference: LocalePreference): Promise<void> {
  try {
    const payload = JSON.stringify({ preference });
    if (Platform.OS === 'web') {
      writeWebStorage(LOCALE_PREFERENCE_STORAGE_KEY, payload);
      return;
    }
    const file = getLocaleFile();
    await writeAtomicJsonFile(file, payload);
  } catch {
    // Persistence is best-effort across storage sandboxes.
  }
}
