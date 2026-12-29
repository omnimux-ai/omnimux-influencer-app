import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  getAccountMigrationFileDescriptors,
  getWorkMediaCacheFileName,
  isHostScopedAccountKey,
  isLegacyUnscopedAccountKey,
  type AccountStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  WORK_MEDIA_CACHE_DIR_NAME,
  rewriteWorkCacheManifestScope,
} from '@/domain/influencer/work-media-cache';
import {
  readWebStorage,
  removeWebStorage,
  writeWebStorage,
} from '@/services/web/web-storage';
import { deleteAtomicJsonFile, writeAtomicJsonFile } from './atomic-json-file';

const inFlightMigrations = new Map<string, Promise<void>>();

async function migrateDocumentDescriptors(
  fromScope: AccountStorageScope,
  toScope: AccountStorageScope,
): Promise<void> {
  const fromDescriptors = getAccountMigrationFileDescriptors(fromScope);
  const toDescriptors = getAccountMigrationFileDescriptors(toScope);

  for (let i = 0; i < fromDescriptors.length; i += 1) {
    const srcDesc = fromDescriptors[i];
    const dstDesc = toDescriptors[i];
    if (!srcDesc || !dstDesc) continue;
    try {
      if (Platform.OS === 'web') {
        const existingTarget = readWebStorage(dstDesc.webKey);
        if (existingTarget !== null && existingTarget !== '') {
          continue;
        }
        const sourceValue = readWebStorage(srcDesc.webKey);
        if (sourceValue === null || sourceValue === '') {
          continue;
        }
        writeWebStorage(dstDesc.webKey, sourceValue);
        removeWebStorage(srcDesc.webKey);
        continue;
      }

      const dstFile = new File(Paths.document, dstDesc.nativeFileName);
      if (dstFile.exists) {
        continue;
      }
      const srcFile = new File(Paths.document, srcDesc.nativeFileName);
      if (!srcFile.exists) {
        continue;
      }
      const raw = await srcFile.text();
      if (!raw) {
        continue;
      }
      await writeAtomicJsonFile(dstFile, raw);
      await deleteAtomicJsonFile(srcFile);
    } catch {
      // Best-effort per-file migration so one corrupt file cannot block other user data.
    }
  }
}

async function migrateWorkMediaCache(
  fromScope: AccountStorageScope,
  toScope: AccountStorageScope,
): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      const fromKey = getWorkMediaCacheFileName(fromScope);
      const toKey = getWorkMediaCacheFileName(toScope);
      const existingTarget = readWebStorage(toKey);
      if (existingTarget !== null && existingTarget !== '') {
        return;
      }
      const raw = readWebStorage(fromKey);
      if (!raw) return;
      const rewritten = rewriteWorkCacheManifestScope(raw, fromScope, toScope);
      writeWebStorage(toKey, rewritten);
      removeWebStorage(fromKey);
    } catch {
      // Best-effort web cache migration.
    }
    return;
  }

  try {
    const srcDir = new Directory(Paths.cache, WORK_MEDIA_CACHE_DIR_NAME, fromScope);
    const dstDir = new Directory(Paths.cache, WORK_MEDIA_CACHE_DIR_NAME, toScope);
    if (srcDir.exists) {
      dstDir.create({ intermediates: true, idempotent: true });
      for (const entry of srcDir.list()) {
        if (!(entry instanceof File) || entry.name.includes('.tmp-')) {
          continue;
        }
        try {
          const dstFile = new File(dstDir, entry.name);
          if (!dstFile.exists) {
            await entry.copy(dstFile, { overwrite: false });
          }
          if (entry.exists) {
            entry.delete();
          }
        } catch {
          // Best-effort per-media file copy.
        }
      }
    }
  } catch {
    // Best-effort cache directory migration.
  }

  try {
    const dstManifest = new File(Paths.cache, getWorkMediaCacheFileName(toScope));
    if (dstManifest.exists) {
      return;
    }
    const srcManifest = new File(Paths.cache, getWorkMediaCacheFileName(fromScope));
    if (!srcManifest.exists) {
      return;
    }
    const raw = await srcManifest.text();
    if (!raw) {
      return;
    }
    const rewritten = rewriteWorkCacheManifestScope(raw, fromScope, toScope);
    await writeAtomicJsonFile(dstManifest, rewritten);
    await deleteAtomicJsonFile(srcManifest);
  } catch {
    // Best-effort manifest migration.
  }
}

/**
 * Migrates verified same-host legacy `user_<id>` persisted files and work media
 * cache into the host-scoped `user_h_<originTag>_<id>` namespace without
 * overwriting existing target data.
 */
export function migrateLegacyAccountStorageScope(
  fromScope: AccountStorageScope,
  toScope: AccountStorageScope,
): Promise<void> {
  if (
    !isLegacyUnscopedAccountKey(fromScope) ||
    !isHostScopedAccountKey(toScope) ||
    fromScope === toScope
  ) {
    return Promise.resolve();
  }
  const migrationKey = `${fromScope}->${toScope}`;
  const existing = inFlightMigrations.get(migrationKey);
  if (existing) {
    return existing;
  }

  const run = (async () => {
    await migrateDocumentDescriptors(fromScope, toScope);
    await migrateWorkMediaCache(fromScope, toScope);
  })().finally(() => {
    inFlightMigrations.delete(migrationKey);
  });

  inFlightMigrations.set(migrationKey, run);
  return run;
}
