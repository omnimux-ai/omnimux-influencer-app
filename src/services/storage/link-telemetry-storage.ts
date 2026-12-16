import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  DEFAULT_LINK_TELEMETRY_ENABLED,
  LINK_TELEMETRY_STORAGE_KEY,
  parseLinkTelemetryPreference,
} from '@/domain/influencer/link-telemetry';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';

function getPreferenceFile(): File {
  return new File(Paths.document, LINK_TELEMETRY_STORAGE_KEY);
}

export async function loadLinkTelemetryEnabled(): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      return parseLinkTelemetryPreference(readWebStorage(LINK_TELEMETRY_STORAGE_KEY));
    }
    const file = getPreferenceFile();
    if (!file.exists) {
      return DEFAULT_LINK_TELEMETRY_ENABLED;
    }
    const raw = await file.text();
    return parseLinkTelemetryPreference(raw);
  } catch {
    return DEFAULT_LINK_TELEMETRY_ENABLED;
  }
}

export async function saveLinkTelemetryEnabled(enabled: boolean): Promise<void> {
  try {
    const payload = JSON.stringify({ enabled });
    if (Platform.OS === 'web') {
      writeWebStorage(LINK_TELEMETRY_STORAGE_KEY, payload);
      return;
    }
    const file = getPreferenceFile();
    file.create({ intermediates: true, overwrite: true });
    await file.write(payload);
  } catch {
    // Preference writes are best-effort so settings toggles never stall UI interactions.
  }
}
