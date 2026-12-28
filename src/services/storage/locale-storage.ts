import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  DEFAULT_LOCALE_PREFERENCE,
  LOCALE_STORAGE_KEY,
  parseStoredLocalePreference,
  type LocalePreference,
} from '@/domain/i18n';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';

function getLocaleFile(): File {
  return new File(Paths.document, `${LOCALE_STORAGE_KEY}.json`);
}

/**
 * Loads the persisted device-local language preference without throwing on missing or corrupt storage.
 */
export async function loadLocalePreference(): Promise<LocalePreference> {
  try {
    if (Platform.OS === 'web') {
      return parseStoredLocalePreference(readWebStorage(LOCALE_STORAGE_KEY));
    }
    const file = getLocaleFile();
    if (!file.exists) {
      return DEFAULT_LOCALE_PREFERENCE;
    }
    return parseStoredLocalePreference(await file.text());
  } catch {
    return DEFAULT_LOCALE_PREFERENCE;
  }
}

/**
 * Persists the selected language preference best-effort across native and web sandboxes.
 */
export async function saveLocalePreference(preference: LocalePreference): Promise<void> {
  try {
    const payload = JSON.stringify({ preference });
    if (Platform.OS === 'web') {
      writeWebStorage(LOCALE_STORAGE_KEY, payload);
      return;
    }
    const file = getLocaleFile();
    file.create({ intermediates: true, overwrite: true });
    await file.write(payload);
  } catch {
    // Persistence is best-effort across storage sandboxes.
  }
}
