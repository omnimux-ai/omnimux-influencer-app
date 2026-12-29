import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { getPublicAssetMarket } from '@/config/env';
import {
  getStyleDefaultsStorageFileName,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  filterStyleDefaultsForScope,
  isStyleDefaultsEmpty,
  parseStyleDefaultsPayloadRaw,
  serializeStyleDefaultsPayload,
  type StyleDefaultsByDim,
} from '@/domain/influencer/style-defaults';
import { readWebStorage, removeWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { deleteAtomicJsonFile, writeAtomicJsonFile } from './atomic-json-file';

function getStorageFile(scope: IdentityStorageScope): File {
  return new File(Paths.document, getStyleDefaultsStorageFileName(scope));
}

export async function loadPersistedStyleDefaults(
  scope: IdentityStorageScope | null,
): Promise<StyleDefaultsByDim> {
  if (!scope) {
    return {};
  }
  try {
    if (Platform.OS === 'web') {
      const raw = readWebStorage(getStyleDefaultsStorageFileName(scope));
      if (!raw) return {};
      const parsed = parseStyleDefaultsPayloadRaw(raw, getPublicAssetMarket());
      return filterStyleDefaultsForScope(parsed, scope, getPublicAssetMarket());
    }

    const file = getStorageFile(scope);
    if (!file.exists) {
      return {};
    }
    const raw = await file.text();
    if (!raw) return {};
    const parsed = parseStyleDefaultsPayloadRaw(raw, getPublicAssetMarket());
    return filterStyleDefaultsForScope(parsed, scope, getPublicAssetMarket());
  } catch {
    return {};
  }
}

export async function savePersistedStyleDefaults(
  scope: IdentityStorageScope | null,
  defaults: StyleDefaultsByDim,
): Promise<void> {
  if (!scope) {
    return;
  }
  try {
    const filtered = filterStyleDefaultsForScope(defaults, scope, getPublicAssetMarket());
    const fileName = getStyleDefaultsStorageFileName(scope);

    if (Platform.OS === 'web') {
      if (isStyleDefaultsEmpty(filtered)) {
        removeWebStorage(fileName);
        return;
      }
      writeWebStorage(fileName, serializeStyleDefaultsPayload(filtered));
      return;
    }

    const file = getStorageFile(scope);
    if (isStyleDefaultsEmpty(filtered)) {
      await deleteAtomicJsonFile(file);
      return;
    }

    await writeAtomicJsonFile(file, serializeStyleDefaultsPayload(filtered));
  } catch {
    // Persistence is best-effort so offline/web contexts never crash on file I/O.
  }
}
