import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  DEFAULT_THEME_ACCENT_ID,
  THEME_ACCENT_STORAGE_KEY,
  parseStoredThemeAccent,
  type ThemeAccentId,
} from '@/domain/influencer/theme-accent';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { writeAtomicJsonFile } from './atomic-json-file';

function getThemeFile(): File {
  return new File(Paths.document, `${THEME_ACCENT_STORAGE_KEY}.json`);
}

/**
 * Loads the persisted device-local accent palette without throwing on missing or corrupt storage.
 */
export async function loadThemeAccent(): Promise<ThemeAccentId> {
  try {
    if (Platform.OS === 'web') {
      return parseStoredThemeAccent(readWebStorage(THEME_ACCENT_STORAGE_KEY));
    }
    const file = getThemeFile();
    if (!file.exists) {
      return DEFAULT_THEME_ACCENT_ID;
    }
    return parseStoredThemeAccent(await file.text());
  } catch {
    return DEFAULT_THEME_ACCENT_ID;
  }
}

/**
 * Persists the selected accent palette best-effort across native and web sandboxes.
 */
export async function saveThemeAccent(accentId: ThemeAccentId): Promise<void> {
  try {
    const payload = JSON.stringify({ accentId });
    if (Platform.OS === 'web') {
      writeWebStorage(THEME_ACCENT_STORAGE_KEY, payload);
      return;
    }
    const file = getThemeFile();
    await writeAtomicJsonFile(file, payload);
  } catch {
    // Persistence is best-effort across storage sandboxes.
  }
}
