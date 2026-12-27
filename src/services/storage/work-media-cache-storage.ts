import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { getApiBaseUrl } from '@/config/env';
import {
  getWorkMediaCacheFileName,
  isLiveAccountScope,
  type AccountStorageScope,
} from '@/domain/influencer/identity-scope';
import { shouldAttachGatewayAuth } from '@/domain/influencer/media-save';
import { hasValidIsoBmffHeader } from '@/domain/influencer/media-validation';
import type { InfluencerTask } from '@/domain/influencer/types';
import { isImageTaskKind, isVideoTaskKind } from '@/domain/influencer/upscale';
import {
  WORK_MEDIA_CACHE_DIR_NAME,
  WORK_MEDIA_CACHE_MAX_SINGLE_FILE_BYTES,
  attachCachedMediaToTasks,
  buildWorkCacheFileName,
  extractWorkCacheFileName,
  reanchorWorkCacheFileUri,
  serializeCachedTasksSnapshot,
  type WorkCacheSlot,
  type WorkMediaCacheEntry,
  type WorkMediaCacheFileRecord,
  type WorkMediaCacheJob,
  type WorkMediaCacheManifest,
} from '@/domain/influencer/work-media-cache';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';

const EMPTY_MANIFEST: WorkMediaCacheManifest = {
  version: 1,
  entries: {},
  cachedTasks: [],
};

const inFlightDownloads = new Map<string, Promise<WorkMediaCacheFileRecord | null>>();
const manifestWriteChains = new Map<string, Promise<void>>();

function getScopeCacheDir(scope: AccountStorageScope): Directory {
  return new Directory(Paths.cache, WORK_MEDIA_CACHE_DIR_NAME, scope);
}

function getManifestFile(scope: AccountStorageScope): File {
  return new File(Paths.cache, getWorkMediaCacheFileName(scope));
}

async function readVideoHeaderBytes(file: File): Promise<Uint8Array> {
  if (typeof file.open === 'function') {
    const handle = file.open(FileMode.ReadOnly);
    try {
      return await handle.readBytes(12);
    } finally {
      try {
        handle.close();
      } catch {
        // Ignore close errors on already-released handles.
      }
    }
  }
  const buf = await file.slice(0, 12).arrayBuffer();
  return new Uint8Array(buf);
}

async function isValidCachedMediaFile(
  file: File,
  mediaKind: 'video' | 'image',
): Promise<{ valid: boolean; bytes: number }> {
  try {
    const info = file.info();
    const bytes =
      typeof info.size === 'number' && info.size > 0 ? info.size : file.size;
    if (
      !info.exists ||
      bytes <= 0 ||
      bytes > WORK_MEDIA_CACHE_MAX_SINGLE_FILE_BYTES
    ) {
      return { valid: false, bytes: 0 };
    }
    if (mediaKind === 'video') {
      const header = await readVideoHeaderBytes(file);
      if (!hasValidIsoBmffHeader(header)) {
        return { valid: false, bytes: 0 };
      }
    }
    return { valid: true, bytes };
  } catch {
    return { valid: false, bytes: 0 };
  }
}

export function verifyCachedWorkFileExists(uri?: string | null): boolean {
  if (Platform.OS === 'web' || typeof uri !== 'string') {
    return false;
  }
  const trimmed = uri.trim();
  if (!trimmed.startsWith('file://')) {
    return false;
  }
  try {
    const file = new File(trimmed);
    const info = file.info();
    const bytes =
      typeof info.size === 'number' && info.size > 0 ? info.size : file.size;
    return Boolean(info.exists && bytes > 0);
  } catch {
    return false;
  }
}

function sweepOrphanedTempFiles(scopeDir: Directory): void {
  try {
    if (!scopeDir.exists) return;
    for (const item of scopeDir.list()) {
      if (item instanceof File && item.name.includes('.tmp-')) {
        try {
          item.delete();
        } catch {
          // Best-effort orphaned temp file sweep.
        }
      }
    }
  } catch {
    // Ignore directory listing failures on restricted sandboxes.
  }
}

function parsePersistedCachedTasks(rawTasks: unknown): InfluencerTask[] {
  if (!Array.isArray(rawTasks)) return [];
  const valid: InfluencerTask[] = [];
  for (const item of rawTasks) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<InfluencerTask>;
    if (typeof obj.task_id !== 'string' || !obj.task_id.trim()) continue;
    if (
      typeof obj.kind !== 'string' ||
      (!isVideoTaskKind(obj.kind) && !isImageTaskKind(obj.kind))
    ) {
      continue;
    }
    if (obj.status !== 'succeeded') continue;
    if (typeof obj.title !== 'string' || !obj.title.trim()) continue;
    valid.push(obj as InfluencerTask);
  }
  return serializeCachedTasksSnapshot(valid);
}

function parseEntryRecord(
  rawRecord: unknown,
  expectedTaskId: string,
  expectedSlot: WorkCacheSlot,
  scope: AccountStorageScope,
  scopeDirUri: string,
): WorkMediaCacheFileRecord | undefined {
  if (!rawRecord || typeof rawRecord !== 'object') return undefined;
  const obj = rawRecord as Partial<WorkMediaCacheFileRecord>;
  if (
    typeof obj.localUri !== 'string' ||
    typeof obj.remoteUrl !== 'string' ||
    !obj.remoteUrl.trim()
  ) {
    return undefined;
  }

  const reanchoredUri = reanchorWorkCacheFileUri(
    obj.localUri.trim(),
    scopeDirUri,
    scope,
  );
  const safeFileName =
    extractWorkCacheFileName(reanchoredUri, scope) ??
    (typeof obj.fileName === 'string' ? obj.fileName.trim() : '');
  if (!safeFileName || safeFileName.includes('/') || safeFileName.includes('..')) {
    return undefined;
  }

  try {
    const file = new File(reanchoredUri);
    const manifestBytes =
      typeof obj.bytes === 'number' && Number.isFinite(obj.bytes) && obj.bytes > 0
        ? Math.round(obj.bytes)
        : 0;
    let diskBytes = manifestBytes;
    if (diskBytes <= 0) {
      const info = file.info();
      diskBytes =
        typeof info.size === 'number' && info.size > 0 ? info.size : file.size;
      if (!info.exists || diskBytes <= 0) {
        return undefined;
      }
    }
    const now = Date.now();
    return {
      taskId: expectedTaskId,
      slot: expectedSlot,
      fileName: safeFileName,
      localUri: file.uri,
      remoteUrl: obj.remoteUrl.trim(),
      bytes: Math.round(diskBytes),
      cachedAt:
        typeof obj.cachedAt === 'number' && Number.isFinite(obj.cachedAt)
          ? obj.cachedAt
          : now,
      lastAccessedAt:
        typeof obj.lastAccessedAt === 'number' &&
        Number.isFinite(obj.lastAccessedAt)
          ? obj.lastAccessedAt
          : now,
    };
  } catch {
    return undefined;
  }
}

export async function loadWorkMediaCache(
  scope: AccountStorageScope,
): Promise<WorkMediaCacheManifest> {
  if (!isLiveAccountScope(scope)) {
    return { version: 1, entries: {}, cachedTasks: [] };
  }

  try {
    if (Platform.OS === 'web') {
      const raw = readWebStorage(getWorkMediaCacheFileName(scope));
      if (!raw) return { ...EMPTY_MANIFEST, entries: {}, cachedTasks: [] };
      const parsed = JSON.parse(raw) as { cachedTasks?: unknown };
      return {
        version: 1,
        entries: {},
        cachedTasks: parsePersistedCachedTasks(parsed?.cachedTasks),
      };
    }

    const scopeDir = getScopeCacheDir(scope);
    const sweepTimer = setTimeout(() => {
      sweepOrphanedTempFiles(scopeDir);
    }, 2500);
    if (typeof (sweepTimer as unknown as { unref?: () => void }).unref === 'function') {
      (sweepTimer as unknown as { unref: () => void }).unref();
    }

    const file = getManifestFile(scope);
    if (!file.exists) {
      return { version: 1, entries: {}, cachedTasks: [] };
    }

    const raw = await file.text();
    if (!raw) {
      return { version: 1, entries: {}, cachedTasks: [] };
    }

    const parsed = JSON.parse(raw) as {
      entries?: Record<string, unknown>;
      cachedTasks?: unknown;
    };

    const verifiedEntries: Record<string, WorkMediaCacheEntry> = {};
    if (parsed?.entries && typeof parsed.entries === 'object') {
      const slots: WorkCacheSlot[] = ['video', 'image', 'multiview'];
      for (const [taskId, rawEntry] of Object.entries(parsed.entries)) {
        if (!taskId || !rawEntry || typeof rawEntry !== 'object') continue;
        const entryObj = rawEntry as Record<string, unknown>;
        const verifiedEntry: WorkMediaCacheEntry = {};
        for (const slot of slots) {
          const rec = parseEntryRecord(
            entryObj[slot],
            taskId,
            slot,
            scope,
            scopeDir.uri,
          );
          if (rec) {
            verifiedEntry[slot] = rec;
          }
        }
        if (verifiedEntry.video || verifiedEntry.image || verifiedEntry.multiview) {
          verifiedEntries[taskId] = verifiedEntry;
        }
      }
    }

    const tasks = attachCachedMediaToTasks(
      parsePersistedCachedTasks(parsed?.cachedTasks),
      verifiedEntries,
    );

    return {
      version: 1,
      entries: verifiedEntries,
      cachedTasks: tasks,
    };
  } catch {
    return { version: 1, entries: {}, cachedTasks: [] };
  }
}

export function saveWorkMediaCacheManifest(
  scope: AccountStorageScope,
  manifest: WorkMediaCacheManifest,
): Promise<void> {
  if (!isLiveAccountScope(scope)) {
    return Promise.resolve();
  }

  const previous = manifestWriteChains.get(scope) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      try {
        const payload = JSON.stringify({
          version: 1,
          entries: manifest.entries,
          cachedTasks: serializeCachedTasksSnapshot(manifest.cachedTasks),
        });

        if (Platform.OS === 'web') {
          writeWebStorage(getWorkMediaCacheFileName(scope), payload);
          return;
        }

        const file = getManifestFile(scope);
        file.create({ intermediates: true, overwrite: true });
        await file.write(payload);
      } catch {
        // Persistence is best-effort so playback and task sync stay resilient.
      }
    });

  const tracked = next.finally(() => {
    if (manifestWriteChains.get(scope) === tracked) {
      manifestWriteChains.delete(scope);
    }
  });
  manifestWriteChains.set(scope, tracked);
  return tracked;
}

export async function downloadWorkMediaToCache(params: {
  scope: AccountStorageScope;
  job: WorkMediaCacheJob;
  token: string | null;
}): Promise<WorkMediaCacheFileRecord | null> {
  const { scope, job, token } = params;
  if (Platform.OS === 'web' || !isLiveAccountScope(scope)) {
    return null;
  }

  const inflightKey = `${scope}:${job.taskId}:${job.slot}`;
  const existingInflight = inFlightDownloads.get(inflightKey);
  if (existingInflight) {
    return existingInflight;
  }

  const task = (async (): Promise<WorkMediaCacheFileRecord | null> => {
    const scopeDir = getScopeCacheDir(scope);
    try {
      scopeDir.create({ intermediates: true, idempotent: true });
    } catch {
      return null;
    }

    const fileName = buildWorkCacheFileName(job.taskId, job.slot, job.remoteUrl);
    const finalFile = new File(scopeDir, fileName);

    if (finalFile.exists) {
      const existingCheck = await isValidCachedMediaFile(finalFile, job.mediaKind);
      if (existingCheck.valid) {
        const now = Date.now();
        return {
          taskId: job.taskId,
          slot: job.slot,
          fileName,
          localUri: finalFile.uri,
          remoteUrl: job.remoteUrl,
          bytes: existingCheck.bytes,
          cachedAt: now,
          lastAccessedAt: now,
        };
      }
      try {
        finalFile.delete();
      } catch {
        // Ignore stale file deletion failures.
      }
    }

    const dotIdx = fileName.lastIndexOf('.');
    const ext = dotIdx >= 0 ? fileName.slice(dotIdx + 1) : 'dat';
    const tempFile = new File(
      scopeDir,
      `${fileName}.tmp-${Date.now()}-${Math.random().toString(16).slice(2, 6)}.${ext}`,
    );

    try {
      const headers =
        token && shouldAttachGatewayAuth(job.remoteUrl, getApiBaseUrl())
          ? { Authorization: `Bearer ${token}` }
          : undefined;

      const downloaded = await File.downloadFileAsync(job.remoteUrl, tempFile, {
        idempotent: true,
        ...(headers ? { headers } : {}),
      });

      const validation = await isValidCachedMediaFile(downloaded, job.mediaKind);
      if (!validation.valid) {
        try {
          if (downloaded.exists) downloaded.delete();
        } catch {
          // Best-effort invalid download cleanup.
        }
        return null;
      }

      await downloaded.move(finalFile, { overwrite: true });
      const now = Date.now();
      return {
        taskId: job.taskId,
        slot: job.slot,
        fileName,
        localUri: finalFile.uri,
        remoteUrl: job.remoteUrl,
        bytes: validation.bytes,
        cachedAt: now,
        lastAccessedAt: now,
      };
    } catch {
      try {
        if (tempFile.exists) {
          tempFile.delete();
        }
      } catch {
        // Best-effort temp file cleanup.
      }
      return null;
    }
  })();

  inFlightDownloads.set(inflightKey, task);
  try {
    return await task;
  } finally {
    inFlightDownloads.delete(inflightKey);
  }
}

export function deleteCachedWorkFiles(
  scope: AccountStorageScope,
  records: readonly WorkMediaCacheFileRecord[],
): void {
  if (Platform.OS === 'web' || !isLiveAccountScope(scope) || records.length === 0) {
    return;
  }

  const scopeDir = getScopeCacheDir(scope);
  for (const record of records) {
    const safeName =
      extractWorkCacheFileName(record.localUri, scope) ?? record.fileName;
    if (
      !safeName ||
      safeName.includes('/') ||
      safeName.includes('\\') ||
      safeName.includes('..')
    ) {
      continue;
    }
    try {
      const target = new File(scopeDir, safeName);
      if (target.exists) {
        target.delete();
      }
    } catch {
      // Deletion is best-effort so delete/eviction never blocks UI.
    }
  }
}
