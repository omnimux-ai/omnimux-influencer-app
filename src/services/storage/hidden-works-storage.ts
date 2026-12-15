import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { normalizeHiddenWorkIds } from '@/domain/influencer/network-resilience';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';

const STORAGE_FILE_NAME = 'starmiro-hidden-works-v1.json';

function getStorageFile(): File {
  return new File(Paths.document, STORAGE_FILE_NAME);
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

export async function loadHiddenWorkIds(): Promise<string[]> {
  try {
    if (Platform.OS === 'web') {
      const raw = readWebStorage(STORAGE_FILE_NAME);
      return raw ? parseHiddenWorkPayload(raw) : [];
    }
    const file = getStorageFile();
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    return raw ? parseHiddenWorkPayload(raw) : [];
  } catch {
    return [];
  }
}

export async function saveHiddenWorkIds(hiddenWorkIds: readonly string[]): Promise<void> {
  try {
    const normalized = normalizeHiddenWorkIds(hiddenWorkIds);
    const payload = JSON.stringify({ hiddenWorkIds: normalized });

    if (Platform.OS === 'web') {
      writeWebStorage(STORAGE_FILE_NAME, payload);
      return;
    }

    const file = getStorageFile();
    file.create({ intermediates: true, overwrite: true });
    await file.write(payload);
  } catch {
    // Persistence is best-effort so delete actions remain responsive across storage sandboxes.
  }
}
