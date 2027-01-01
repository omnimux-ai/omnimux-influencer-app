import type { AccountStorageScope } from './identity-scope';
import type { LocalTaskMetadata } from './live-adapters';
import { isLocalImportedTask } from './local-works';
import { inferSaveFileExtension, isDirectHttpMediaUrl } from './media-save';
import { isOptimisticTask } from './optimistic-tasks';
import type { InfluencerTask } from './types';
import { isVideoTaskKind } from './upscale';

export const WORK_MEDIA_CACHE_DIR_NAME = 'starmiro-work-cache';
export const WORK_MEDIA_CACHE_MAX_BYTES = 500 * 1024 * 1024;
export const WORK_MEDIA_CACHE_MAX_SINGLE_FILE_BYTES = 200 * 1024 * 1024;
export const WORK_MEDIA_CACHE_MAX_SNAPSHOT_TASKS = 80;
export const WORK_MEDIA_CACHE_CONCURRENCY = 2;
export const WORK_MEDIA_CACHE_AUTO_LIMIT = 24;
export const WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT = 6;
export const WORK_MEDIA_CACHE_AUTO_BUDGET_RATIO = 0.85;
export const WORK_MEDIA_CACHE_VIEWPORT_VIDEO_PRIORITY = 240;
export const WORK_MEDIA_CACHE_FAIL_COOLDOWN_MS = 5 * 60 * 1000;

export type WorkCacheSlot = 'video' | 'image' | 'multiview';

export interface WorkMediaCacheFileRecord {
  taskId: string;
  slot: WorkCacheSlot;
  fileName: string;
  localUri: string;
  remoteUrl: string;
  bytes: number;
  cachedAt: number;
  lastAccessedAt: number;
}

export interface WorkMediaCacheEntry {
  video?: WorkMediaCacheFileRecord;
  image?: WorkMediaCacheFileRecord;
  multiview?: WorkMediaCacheFileRecord;
}

export interface WorkMediaCacheManifest {
  version: 1;
  entries: Record<string, WorkMediaCacheEntry>;
  cachedTasks: InfluencerTask[];
  pendingTemplateMetadata?: Record<string, LocalTaskMetadata>;
}

// A refreshed page can omit submitted videos or mark them succeeded before
// the media is ready. Hand off to the playable snapshot only once it actually
// contains the association. A page miss is not a deletion.
export function serializePendingTemplateMetadata(
  tasks: readonly InfluencerTask[],
  byTaskId: Readonly<Record<string, LocalTaskMetadata>>,
  completed = serializeCachedTasksSnapshot(tasks),
) {
  const resolved = new Set(completed.filter((task) => task.exploreTemplate).map((task) => task.task_id));
  for (const task of tasks) {
    if (task.status === 'failed' || task.status === 'failed_credits') resolved.add(task.task_id);
  }
  return Object.entries(byTaskId)
    .filter(([id, meta]) => meta.exploreTemplate?.id && !resolved.has(id))
    .slice(-WORK_MEDIA_CACHE_MAX_SNAPSHOT_TASKS)
    .map(([id, { title, exploreTemplate }]) => ({ task_id: id, title, exploreTemplate }));
}

export function parsePendingTemplateMetadata(value: unknown): Record<string, LocalTaskMetadata> {
  if (!Array.isArray(value)) return {};
  const metadata: Record<string, LocalTaskMetadata> = {};
  for (const item of value.slice(0, WORK_MEDIA_CACHE_MAX_SNAPSHOT_TASKS)) {
    const template = item?.exploreTemplate;
    if (typeof item?.task_id !== 'string' || !item.task_id.trim() || item.task_id === '__proto__' ||
        typeof item.title !== 'string' || typeof template?.id !== 'string' || !template.id.trim() ||
        typeof template.title !== 'string') continue;
    metadata[item.task_id] = {
      title: item.title,
      exploreTemplate: {
        id: template.id,
        title: template.title,
        ...(typeof template.category === 'string' ? { category: template.category } : {}),
      },
    };
  }
  return metadata;
}

export interface WorkMediaCacheJob {
  taskId: string;
  slot: WorkCacheSlot;
  remoteUrl: string;
  mediaKind: 'video' | 'image';
  priority: number;
}

function hashTaskIdHex8(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function isValidWorkCacheFileUri(uri: unknown): uri is string {
  return typeof uri === 'string' && uri.trim().startsWith('file://');
}

/**
 * Strips signed query/hash params from HTTP(S) URLs so signature rotation on
 * immutable completed artifacts does not trigger redundant re-downloads.
 */
export function normalizeRemoteCacheKeyUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return `${parsed.origin.toLowerCase()}${parsed.pathname}`;
  } catch {
    return trimmed.split('?')[0].split('#')[0];
  }
}

export function buildWorkCacheFileName(
  taskId: string,
  slot: WorkCacheSlot,
  remoteUrl: string,
): string {
  const cleanId =
    taskId
      .trim()
      .replace(/[^A-Za-z0-9_-]+/g, '_')
      .slice(0, 32) || 'work';
  const digest = hashTaskIdHex8(taskId);
  const mediaKind = slot === 'video' ? 'video' : 'image';
  const ext = inferSaveFileExtension(remoteUrl, mediaKind);
  return `${cleanId}-${digest}-${slot}.${ext}`;
}

/**
 * Extracts a safe single-segment filename from
 * `file://.../starmiro-work-cache/<scope>/<fileName>`.
 */
export function extractWorkCacheFileName(
  uri: string,
  scope: AccountStorageScope,
): string | null {
  const trimmed = uri.trim();
  if (!trimmed.startsWith('file://')) return null;
  const clean = trimmed.split('?')[0].split('#')[0];
  const marker = `/${WORK_MEDIA_CACHE_DIR_NAME}/${scope}/`;
  const idx = clean.lastIndexOf(marker);
  if (idx < 0) return null;

  const fileName = clean.slice(idx + marker.length);
  if (
    !fileName ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('..')
  ) {
    return null;
  }

  try {
    const decoded = decodeURIComponent(fileName);
    if (
      !decoded ||
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('..')
    ) {
      return null;
    }
  } catch {
    return null;
  }

  return fileName;
}

/**
 * Re-anchors cached `file://` URIs to the current sandbox cache directory
 * across iOS container UUID rotations.
 */
export function reanchorWorkCacheFileUri(
  uri: string,
  currentScopeDirUri: string,
  scope: AccountStorageScope,
): string {
  const fileName = extractWorkCacheFileName(uri, scope);
  if (!fileName) return uri;
  const baseDir = currentScopeDirUri.replace(/\/+$/, '');
  return `${baseDir}/${fileName}`;
}

export function doesCacheRecordMatchRemoteUrl(
  record: WorkMediaCacheFileRecord | undefined,
  remoteUrl?: string | null,
): boolean {
  if (!record || !isValidWorkCacheFileUri(record.localUri)) {
    return false;
  }
  if (!remoteUrl) {
    return true;
  }
  const cleanRemote = remoteUrl.trim();
  if (!cleanRemote) {
    return true;
  }
  return (
    normalizeRemoteCacheKeyUrl(record.remoteUrl) ===
    normalizeRemoteCacheKeyUrl(cleanRemote)
  );
}

export function isCacheableGatewayWork(task: InfluencerTask | null | undefined): boolean {
  if (!task || !task.task_id) return false;
  if (isLocalImportedTask(task) || isOptimisticTask(task)) return false;
  if (task.kind === 'style_extract') return false;
  return task.status === 'succeeded';
}

function computeEntriesTotalBytes(entries: Record<string, WorkMediaCacheEntry>): number {
  let total = 0;
  for (const entry of Object.values(entries)) {
    if (!entry || typeof entry !== 'object') continue;
    for (const slot of ['video', 'image', 'multiview'] as const) {
      const rec = entry[slot];
      if (rec && Number.isFinite(rec.bytes) && rec.bytes > 0) {
        total += rec.bytes;
      }
    }
  }
  return total;
}

export function selectPendingWorkCacheJobs(
  tasks: readonly InfluencerTask[],
  entries: Record<string, WorkMediaCacheEntry>,
  opts?: {
    maxTasks?: number;
    maxAutoVideos?: number;
    allowAutoVideo?: boolean;
    maxBytes?: number;
    priorityTaskIds?: ReadonlySet<string>;
    viewportVideoTaskIds?: ReadonlySet<string>;
  },
): WorkMediaCacheJob[] {
  const maxTasks = opts?.maxTasks ?? WORK_MEDIA_CACHE_AUTO_LIMIT;
  const maxAutoVideos = opts?.maxAutoVideos ?? WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT;
  const allowAutoVideo = opts?.allowAutoVideo ?? true;
  const maxBytes = opts?.maxBytes ?? WORK_MEDIA_CACHE_MAX_BYTES;
  const autoBudgetCeiling = Math.floor(maxBytes * WORK_MEDIA_CACHE_AUTO_BUDGET_RATIO);
  const currentTotalBytes = computeEntriesTotalBytes(entries);
  const canEnqueueAutoVideo = allowAutoVideo && currentTotalBytes < autoBudgetCeiling;
  const priorityTaskIds = opts?.priorityTaskIds;
  const viewportVideoTaskIds = opts?.viewportVideoTaskIds;

  const eligible: InfluencerTask[] = [];
  const addedTaskIds = new Set<string>();
  let autoCount = 0;

  for (const task of tasks) {
    if (!isCacheableGatewayWork(task)) continue;
    const isPriority = Boolean(priorityTaskIds?.has(task.task_id));
    const isViewportVideo = Boolean(viewportVideoTaskIds?.has(task.task_id));
    if (!isPriority && !isViewportVideo && autoCount >= maxTasks) continue;
    if (addedTaskIds.has(task.task_id)) continue;
    addedTaskIds.add(task.task_id);
    eligible.push(task);
    if (!isPriority && !isViewportVideo) {
      autoCount += 1;
    }
  }

  const jobsWithOrder: { job: WorkMediaCacheJob; order: number }[] = [];
  const seenJobKey = new Set<string>();
  let autoVideoWindowCount = 0;

  for (const task of eligible) {
    const isPriority = Boolean(priorityTaskIds?.has(task.task_id));
    const isViewportVideo = Boolean(viewportVideoTaskIds?.has(task.task_id));
    const entry = entries[task.task_id];

    const hasRemoteVideo =
      isVideoTaskKind(task.kind) &&
      typeof task.video_uri === 'string' &&
      isDirectHttpMediaUrl(task.video_uri);
    const hasCachedMatchingVideo =
      hasRemoteVideo && doesCacheRecordMatchRemoteUrl(entry?.video, task.video_uri);

    if (hasRemoteVideo) {
      if (isPriority) {
        if (!hasCachedMatchingVideo) {
          const key = `${task.task_id}:video`;
          if (!seenJobKey.has(key)) {
            seenJobKey.add(key);
            jobsWithOrder.push({
              job: {
                taskId: task.task_id,
                slot: 'video',
                remoteUrl: task.video_uri!.trim(),
                mediaKind: 'video',
                priority: 300,
              },
              order: jobsWithOrder.length,
            });
          }
        }
      } else if (isViewportVideo) {
        if (!hasCachedMatchingVideo && canEnqueueAutoVideo) {
          const key = `${task.task_id}:video`;
          if (!seenJobKey.has(key)) {
            seenJobKey.add(key);
            jobsWithOrder.push({
              job: {
                taskId: task.task_id,
                slot: 'video',
                remoteUrl: task.video_uri!.trim(),
                mediaKind: 'video',
                priority: WORK_MEDIA_CACHE_VIEWPORT_VIDEO_PRIORITY,
              },
              order: jobsWithOrder.length,
            });
          }
        }
      } else {
        // Count both already-cached and queued recent videos so the auto window
        // stays strictly capped at `maxAutoVideos` instead of cascading down the list.
        const withinAutoVideoWindow = autoVideoWindowCount < maxAutoVideos;
        autoVideoWindowCount += 1;
        if (!hasCachedMatchingVideo && canEnqueueAutoVideo && withinAutoVideoWindow) {
          const key = `${task.task_id}:video`;
          if (!seenJobKey.has(key)) {
            seenJobKey.add(key);
            jobsWithOrder.push({
              job: {
                taskId: task.task_id,
                slot: 'video',
                remoteUrl: task.video_uri!.trim(),
                mediaKind: 'video',
                priority: 120,
              },
              order: jobsWithOrder.length,
            });
          }
        }
      }
    }

    if (
      typeof task.image_uri === 'string' &&
      isDirectHttpMediaUrl(task.image_uri) &&
      !doesCacheRecordMatchRemoteUrl(entry?.image, task.image_uri)
    ) {
      const key = `${task.task_id}:image`;
      if (!seenJobKey.has(key)) {
        seenJobKey.add(key);
        jobsWithOrder.push({
          job: {
            taskId: task.task_id,
            slot: 'image',
            remoteUrl: task.image_uri.trim(),
            mediaKind: 'image',
            priority: isPriority ? 320 : 200,
          },
          order: jobsWithOrder.length,
        });
      }
    }

    if (
      typeof task.multiview_uri === 'string' &&
      isDirectHttpMediaUrl(task.multiview_uri) &&
      !doesCacheRecordMatchRemoteUrl(entry?.multiview, task.multiview_uri)
    ) {
      const key = `${task.task_id}:multiview`;
      if (!seenJobKey.has(key)) {
        seenJobKey.add(key);
        jobsWithOrder.push({
          job: {
            taskId: task.task_id,
            slot: 'multiview',
            remoteUrl: task.multiview_uri.trim(),
            mediaKind: 'image',
            priority: isPriority ? 260 : 160,
          },
          order: jobsWithOrder.length,
        });
      }
    }
  }

  jobsWithOrder.sort((a, b) => {
    if (b.job.priority !== a.job.priority) {
      return b.job.priority - a.job.priority;
    }
    return a.order - b.order;
  });

  return jobsWithOrder.map((item) => item.job);
}

export function attachCachedMediaToTasks(
  tasks: readonly InfluencerTask[],
  entries: Record<string, WorkMediaCacheEntry>,
): InfluencerTask[] {
  let anyChanged = false;

  const next = tasks.map((task) => {
    if (!isCacheableGatewayWork(task)) {
      if (
        task.cached_video_uri !== undefined ||
        task.cached_image_uri !== undefined ||
        task.cached_multiview_uri !== undefined
      ) {
        anyChanged = true;
        const {
          cached_video_uri: _cv,
          cached_image_uri: _ci,
          cached_multiview_uri: _cm,
          ...rest
        } = task;
        return rest;
      }
      return task;
    }

    const entry = entries[task.task_id];
    const nextCachedVideo =
      isVideoTaskKind(task.kind) &&
      entry?.video &&
      doesCacheRecordMatchRemoteUrl(
        entry.video,
        typeof task.video_uri === 'string' ? task.video_uri : undefined,
      )
        ? entry.video.localUri.trim()
        : undefined;

    const nextCachedImage =
      entry?.image &&
      doesCacheRecordMatchRemoteUrl(
        entry.image,
        typeof task.image_uri === 'string' ? task.image_uri : undefined,
      )
        ? entry.image.localUri.trim()
        : undefined;

    const nextCachedMultiview =
      entry?.multiview &&
      doesCacheRecordMatchRemoteUrl(
        entry.multiview,
        typeof task.multiview_uri === 'string' ? task.multiview_uri : undefined,
      )
        ? entry.multiview.localUri.trim()
        : undefined;

    if (
      task.cached_video_uri === nextCachedVideo &&
      task.cached_image_uri === nextCachedImage &&
      task.cached_multiview_uri === nextCachedMultiview
    ) {
      return task;
    }

    anyChanged = true;
    const {
      cached_video_uri: _oldVideo,
      cached_image_uri: _oldImage,
      cached_multiview_uri: _oldMultiview,
      ...base
    } = task;

    return {
      ...base,
      ...(nextCachedVideo !== undefined ? { cached_video_uri: nextCachedVideo } : {}),
      ...(nextCachedImage !== undefined ? { cached_image_uri: nextCachedImage } : {}),
      ...(nextCachedMultiview !== undefined
        ? { cached_multiview_uri: nextCachedMultiview }
        : {}),
    };
  });

  return anyChanged ? next : (tasks as InfluencerTask[]);
}

export function pruneWorkCacheEntriesLru(
  entries: Record<string, WorkMediaCacheEntry>,
  opts: {
    maxBytes?: number;
    protectedTaskIds?: ReadonlySet<string>;
    hiddenTaskIds?: ReadonlySet<string>;
  } = {},
): {
  nextEntries: Record<string, WorkMediaCacheEntry>;
  removedRecords: WorkMediaCacheFileRecord[];
  totalBytes: number;
} {
  const maxBytes = opts.maxBytes ?? WORK_MEDIA_CACHE_MAX_BYTES;
  const protectedTaskIds = opts.protectedTaskIds;
  const hiddenTaskIds = opts.hiddenTaskIds;

  const nextEntries: Record<string, WorkMediaCacheEntry> = {};
  const removedRecords: WorkMediaCacheFileRecord[] = [];
  const activeRecords: WorkMediaCacheFileRecord[] = [];
  let totalBytes = 0;

  for (const [taskId, entry] of Object.entries(entries)) {
    if (!entry || typeof entry !== 'object') continue;
    const isHidden = Boolean(hiddenTaskIds?.has(taskId));
    const slots: WorkCacheSlot[] = ['video', 'image', 'multiview'];
    const copied: WorkMediaCacheEntry = {};

    for (const slot of slots) {
      const rec = entry[slot];
      if (!rec) continue;
      if (isHidden) {
        removedRecords.push(rec);
        continue;
      }
      copied[slot] = rec;
      activeRecords.push(rec);
      totalBytes += Math.max(0, rec.bytes);
    }

    if (!isHidden && (copied.video || copied.image || copied.multiview)) {
      nextEntries[taskId] = copied;
    }
  }

  if (totalBytes > maxBytes) {
    activeRecords.sort((a, b) => {
      if (a.lastAccessedAt !== b.lastAccessedAt) {
        return a.lastAccessedAt - b.lastAccessedAt;
      }
      return a.cachedAt - b.cachedAt;
    });

    for (const rec of activeRecords) {
      if (totalBytes <= maxBytes) break;
      if (protectedTaskIds?.has(rec.taskId)) continue;
      const entry = nextEntries[rec.taskId];
      if (!entry || entry[rec.slot] !== rec) continue;

      delete entry[rec.slot];
      if (!entry.video && !entry.image && !entry.multiview) {
        delete nextEntries[rec.taskId];
      }
      totalBytes = Math.max(0, totalBytes - Math.max(0, rec.bytes));
      removedRecords.push(rec);
    }
  }

  return {
    nextEntries,
    removedRecords,
    totalBytes,
  };
}

function isValidPersistedRemoteOrNothing(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.trim().toLowerCase().startsWith('mock://')
  );
}

/**
 * Serializes succeeded gateway works for offline/cold-start hydration while stripping
 * mock placeholders, bundled numeric assets, and transient `cached_*_uri` pointers.
 */
export function serializeCachedTasksSnapshot(
  tasks: readonly InfluencerTask[],
  maxTasks: number = WORK_MEDIA_CACHE_MAX_SNAPSHOT_TASKS,
): InfluencerTask[] {
  const result: InfluencerTask[] = [];
  const seen = new Set<string>();

  for (const task of tasks) {
    if (!isCacheableGatewayWork(task)) continue;
    if (seen.has(task.task_id)) continue;

    const cleanVideoUri = isValidPersistedRemoteOrNothing(task.video_uri)
      ? task.video_uri.trim()
      : undefined;
    const cleanImageUri = isValidPersistedRemoteOrNothing(task.image_uri)
      ? task.image_uri.trim()
      : undefined;
    const cleanMultiviewUri = isValidPersistedRemoteOrNothing(task.multiview_uri)
      ? task.multiview_uri.trim()
      : undefined;

    if (
      cleanVideoUri === undefined &&
      cleanImageUri === undefined &&
      cleanMultiviewUri === undefined
    ) {
      continue;
    }

    seen.add(task.task_id);
    const {
      cached_video_uri: _cv,
      cached_image_uri: _ci,
      cached_multiview_uri: _cm,
      artifacts: _artifacts,
      image_uri: _img,
      video_uri: _vid,
      multiview_uri: _mv,
      ...rest
    } = task;

    result.push({
      ...rest,
      ...(cleanImageUri !== undefined ? { image_uri: cleanImageUri } : {}),
      ...(cleanVideoUri !== undefined ? { video_uri: cleanVideoUri } : {}),
      ...(cleanMultiviewUri !== undefined
        ? { multiview_uri: cleanMultiviewUri }
        : {}),
    });

    if (result.length >= maxTasks) break;
  }

  return result;
}

/**
 * Rewrites `starmiro-work-cache/<fromScope>/` paths inside a persisted manifest
 * JSON string when migrating a verified same-host legacy scope to a host-scoped key.
 * Returns `raw` unchanged on malformed or non-v1 JSON.
 */
export function rewriteWorkCacheManifestScope(
  raw: string,
  fromScope: AccountStorageScope,
  toScope: AccountStorageScope,
): string {
  if (!raw || fromScope === toScope) return raw;
  const fromMarker = `/${WORK_MEDIA_CACHE_DIR_NAME}/${fromScope}/`;
  const toMarker = `/${WORK_MEDIA_CACHE_DIR_NAME}/${toScope}/`;
  const rewriteUri = (value: unknown): unknown =>
    typeof value === 'string' && value.includes(fromMarker)
      ? value.split(fromMarker).join(toMarker)
      : value;

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return raw;
    }
    const manifest = parsed as Record<string, unknown>;
    if (manifest.version !== 1) {
      return raw;
    }

    if (manifest.entries && typeof manifest.entries === 'object' && !Array.isArray(manifest.entries)) {
      const entries = manifest.entries as Record<string, unknown>;
      for (const taskEntry of Object.values(entries)) {
        if (!taskEntry || typeof taskEntry !== 'object' || Array.isArray(taskEntry)) continue;
        const entryObj = taskEntry as Record<string, unknown>;
        for (const slot of ['video', 'image', 'multiview'] as const) {
          const rec = entryObj[slot];
          if (rec && typeof rec === 'object' && !Array.isArray(rec)) {
            const recObj = rec as Record<string, unknown>;
            if (typeof recObj.localUri === 'string') {
              recObj.localUri = rewriteUri(recObj.localUri);
            }
          }
        }
      }
    }

    if (Array.isArray(manifest.cachedTasks)) {
      for (const task of manifest.cachedTasks) {
        if (!task || typeof task !== 'object' || Array.isArray(task)) continue;
        const taskObj = task as Record<string, unknown>;
        for (const field of [
          'video_uri',
          'image_uri',
          'multiview_uri',
          'cached_video_uri',
          'cached_image_uri',
          'cached_multiview_uri',
        ] as const) {
          if (typeof taskObj[field] === 'string') {
            taskObj[field] = rewriteUri(taskObj[field]);
          }
        }
      }
    }

    return JSON.stringify(manifest);
  } catch {
    return raw;
  }
}
