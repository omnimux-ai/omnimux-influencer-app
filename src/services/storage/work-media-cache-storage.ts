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
  parsePendingTemplateMetadata,
  serializePendingTemplateMetadata,
  serializeCachedTasksSnapshot,
  type WorkCacheSlot,
  type WorkMediaCacheEntry,
  type WorkMediaCacheFileRecord,
  type WorkMediaCacheJob,
  type WorkMediaCacheManifest,
} from '@/domain/influencer/work-media-cache';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { writeAtomicJsonFile } from './atomic-json-file';

const EMPTY_MANIFEST: WorkMediaCacheManifest = {
  version: 1,
  entries: {},
  cachedTasks: [],
};

const IMAGE_DOWNLOAD_TIMEOUT_MS = 60_000;
const VIDEO_DOWNLOAD_TIMEOUT_MS = 120_000;
const MANIFEST_DEBOUNCE_MS = 800;

const inFlightDownloads = new Map<string, Promise<WorkMediaCacheFileRecord | null>>();
const pendingManifestTimers = new Map<AccountStorageScope, ReturnType<typeof setTimeout>>();
type ManifestWrite = Required<WorkMediaCacheManifest>;
const pendingManifestBuilders = new Map<AccountStorageScope, () => ManifestWrite>();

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
    const info = file.info();
    const diskBytes =
      typeof info.size === 'number' && info.size > 0 ? info.size : file.size;
    if (!info.exists || diskBytes <= 0) {
      return undefined;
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
      const parsed = JSON.parse(raw) as { cachedTasks?: unknown; pendingTemplates?: unknown };
      return {
        version: 1,
        entries: {},
        cachedTasks: parsePersistedCachedTasks(parsed?.cachedTasks),
        pendingTemplateMetadata: parsePendingTemplateMetadata(parsed?.pendingTemplates),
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
      pendingTemplates?: unknown;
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
      pendingTemplateMetadata: parsePendingTemplateMetadata(parsed?.pendingTemplates),
    };
  } catch {
    return { version: 1, entries: {}, cachedTasks: [] };
  }
}

export async function saveWorkMediaCacheManifest(
  scope: AccountStorageScope,
  manifest: ManifestWrite,
): Promise<void> {
  if (!isLiveAccountScope(scope)) {
    return;
  }
  cancelScheduledWorkMediaCacheManifest(scope);
  try {
    const cachedTasks = serializeCachedTasksSnapshot(manifest.cachedTasks);
    const payload = JSON.stringify({
      version: 1,
      entries: manifest.entries,
      cachedTasks,
      pendingTemplates: serializePendingTemplateMetadata(
        manifest.cachedTasks, manifest.pendingTemplateMetadata, cachedTasks,
      ),
    });

    if (Platform.OS === 'web') {
      writeWebStorage(getWorkMediaCacheFileName(scope), payload);
      return;
    }

    const file = getManifestFile(scope);
    await writeAtomicJsonFile(file, payload);
  } catch {
    // Persistence is best-effort so playback and task sync stay resilient.
  }
}

export function scheduleSaveWorkMediaCacheManifest(
  scope: AccountStorageScope,
  buildManifest: () => ManifestWrite,
  delayMs: number = MANIFEST_DEBOUNCE_MS,
): void {
  if (!isLiveAccountScope(scope)) {
    return;
  }
  pendingManifestBuilders.set(scope, buildManifest);
  if (pendingManifestTimers.has(scope)) {
    return;
  }
  const timer = setTimeout(() => {
    pendingManifestTimers.delete(scope);
    const builder = pendingManifestBuilders.get(scope);
    pendingManifestBuilders.delete(scope);
    if (!builder) return;
    void saveWorkMediaCacheManifest(scope, builder());
  }, delayMs);
  if (typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
    (timer as unknown as { unref: () => void }).unref();
  }
  pendingManifestTimers.set(scope, timer);
}

export function flushScheduledWorkMediaCacheManifest(scope?: AccountStorageScope): void {
  const scopes: AccountStorageScope[] = scope ? [scope] : Array.from(pendingManifestBuilders.keys());
  for (const s of scopes) {
    const timer = pendingManifestTimers.get(s);
    if (timer) {
      clearTimeout(timer);
      pendingManifestTimers.delete(s);
    }
    const builder = pendingManifestBuilders.get(s);
    pendingManifestBuilders.delete(s);
    if (builder) {
      void saveWorkMediaCacheManifest(s, builder());
    }
  }
}

export function cancelScheduledWorkMediaCacheManifest(scope: AccountStorageScope): void {
  const timer = pendingManifestTimers.get(scope);
  if (timer) {
    clearTimeout(timer);
    pendingManifestTimers.delete(scope);
  }
  pendingManifestBuilders.delete(scope);
}

export async function downloadWorkMediaToCache(params: {
  scope: AccountStorageScope;
  job: WorkMediaCacheJob;
  token: string | null;
  signal?: AbortSignal;
}): Promise<WorkMediaCacheFileRecord | null> {
  const { scope, job, token, signal } = params;
  if (Platform.OS === 'web' || !isLiveAccountScope(scope)) {
    return null;
  }
  if (signal?.aborted) {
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

    const controller = new AbortController();
    const timeoutMs =
      job.mediaKind === 'video' ? VIDEO_DOWNLOAD_TIMEOUT_MS : IMAGE_DOWNLOAD_TIMEOUT_MS;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    if (typeof (timeoutId as unknown as { unref?: () => void }).unref === 'function') {
      (timeoutId as unknown as { unref: () => void }).unref();
    }
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        controller.abort();
      } else {
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    try {
      const headers =
        token && shouldAttachGatewayAuth(job.remoteUrl, getApiBaseUrl())
          ? { Authorization: `Bearer ${token}` }
          : undefined;

      const downloaded = await File.downloadFileAsync(job.remoteUrl, tempFile, {
        idempotent: true,
        signal: controller.signal,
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
    } finally {
      clearTimeout(timeoutId);
      if (signal) {
        signal.removeEventListener('abort', onExternalAbort);
      }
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
