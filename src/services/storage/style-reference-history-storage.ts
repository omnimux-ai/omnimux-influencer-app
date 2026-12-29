import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  getStyleReferenceHistoryStorageFileName,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  PERSISTED_STYLE_REF_HISTORY_DIR_NAME,
  createEmptyStyleReferenceHistory,
  extractPersistedStyleRefFileName,
  filterStyleReferenceHistoryForScope,
  inferStyleRefFileExtension,
  parseStyleReferenceHistoryPayloadRaw,
  reanchorPersistedStyleRefUri,
  serializeStyleReferenceHistoryPayload,
} from '@/domain/influencer/style-reference-history';
import { STYLE_EXTRACT_DIMENSIONS } from '@/domain/influencer/style-extract';
import type {
  StyleReferenceHistoryByDim,
  StyleReferenceHistoryItem,
} from '@/domain/influencer/types';
import { readWebStorage, removeWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { deleteAtomicJsonFile, writeAtomicJsonFile } from './atomic-json-file';

function getStorageFile(scope: IdentityStorageScope): File {
  return new File(Paths.document, getStyleReferenceHistoryStorageFileName(scope));
}

function getStyleRefHistoryDir(): Directory {
  return new Directory(Paths.document, PERSISTED_STYLE_REF_HISTORY_DIR_NAME);
}

function isHistoryEmpty(history: StyleReferenceHistoryByDim): boolean {
  return STYLE_EXTRACT_DIMENSIONS.every((dim) => (history[dim]?.length ?? 0) === 0);
}

/**
 * Copies a local `file://` reference image into the persistent documents folder
 * so imported style history survives cache eviction.
 */
export async function persistStyleReferenceFile(params: {
  itemId: string;
  role: 'src' | 'ext';
  sourceUri: string;
  mimeType?: string;
}): Promise<string> {
  const cleanSource = params.sourceUri.trim();
  if (
    Platform.OS === 'web' ||
    !cleanSource.startsWith('file://') ||
    extractPersistedStyleRefFileName(cleanSource)
  ) {
    return cleanSource;
  }

  const dir = getStyleRefHistoryDir();
  try {
    dir.create({ intermediates: true, idempotent: true });
  } catch {
    return cleanSource;
  }

  const ext = inferStyleRefFileExtension(params.mimeType, cleanSource);
  const destFile = new File(dir, `${params.itemId}-${params.role}.${ext}`);
  if (cleanSource === destFile.uri) {
    return destFile.uri;
  }

  try {
    await new File(cleanSource).copy(destFile, { overwrite: true });
    return destFile.uri;
  } catch {
    return cleanSource;
  }
}

export function deletePersistedStyleReferenceFiles(
  items: readonly Pick<StyleReferenceHistoryItem, 'uri' | 'sourceUri' | 'extractedUri'>[],
  keepFileNames: ReadonlySet<string>,
): void {
  if (Platform.OS === 'web' || items.length === 0) return;
  const dir = getStyleRefHistoryDir();
  const seen = new Set<string>();

  for (const item of items) {
    for (const candidate of [item.uri, item.sourceUri, item.extractedUri]) {
      if (!candidate) continue;
      const fileName = extractPersistedStyleRefFileName(candidate);
      if (!fileName || keepFileNames.has(fileName) || seen.has(fileName)) continue;
      seen.add(fileName);
      try {
        const target = new File(dir, fileName);
        if (target.exists) {
          target.delete();
        }
      } catch {
        // Best-effort cleanup so removal stays responsive.
      }
    }
  }
}

export async function loadPersistedStyleReferenceHistory(
  scope: IdentityStorageScope | null,
): Promise<StyleReferenceHistoryByDim> {
  if (!scope) {
    return createEmptyStyleReferenceHistory();
  }
  try {
    if (Platform.OS === 'web') {
      const raw = readWebStorage(getStyleReferenceHistoryStorageFileName(scope));
      if (!raw) return createEmptyStyleReferenceHistory();
      const parsed = parseStyleReferenceHistoryPayloadRaw(raw, {
        allowBlobUris: false,
      });
      return filterStyleReferenceHistoryForScope(parsed, scope);
    }

    const file = getStorageFile(scope);
    if (!file.exists) {
      return createEmptyStyleReferenceHistory();
    }
    const raw = await file.text();
    if (!raw) return createEmptyStyleReferenceHistory();
    const dirUri = getStyleRefHistoryDir().uri;
    const parsed = parseStyleReferenceHistoryPayloadRaw(raw, {
      reanchorUri: (uri) => reanchorPersistedStyleRefUri(uri, dirUri),
      fileExists: (uri) => !extractPersistedStyleRefFileName(uri) || new File(uri).exists,
      allowBlobUris: true,
    });
    return filterStyleReferenceHistoryForScope(parsed, scope);
  } catch {
    return createEmptyStyleReferenceHistory();
  }
}

export async function savePersistedStyleReferenceHistory(
  scope: IdentityStorageScope | null,
  history: StyleReferenceHistoryByDim,
): Promise<void> {
  if (!scope) {
    return;
  }
  try {
    const filtered = filterStyleReferenceHistoryForScope(history, scope);
    const fileName = getStyleReferenceHistoryStorageFileName(scope);

    if (Platform.OS === 'web') {
      if (isHistoryEmpty(filtered)) {
        removeWebStorage(fileName);
        return;
      }
      const serialized = serializeStyleReferenceHistoryPayload(filtered, {
        stripBlobUris: true,
      });
      writeWebStorage(fileName, serialized);
      return;
    }

    const file = getStorageFile(scope);
    if (isHistoryEmpty(filtered)) {
      await deleteAtomicJsonFile(file);
      return;
    }

    const serialized = serializeStyleReferenceHistoryPayload(filtered, {
      stripBlobUris: false,
    });
    await writeAtomicJsonFile(file, serialized);
  } catch {
    // Persistence is best-effort so offline/web contexts never crash on file I/O.
  }
}
