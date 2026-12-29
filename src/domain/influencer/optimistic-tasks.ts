import { isLiveAccountScope, type IdentityStorageScope } from './identity-scope';
import { mergeWorksWithLocalImports } from './local-works';
import type {
  GatewayTaskInput,
  IdentityAspectRatio,
  IdentityFraming,
  IdentityModelVersion,
  IdentityResolution,
  InfluencerTask,
  MotionMode,
  OptimisticSubmissionPhase,
  TaskKind,
} from './types';

export const OPTIMISTIC_TASK_PREFIX = 'local_sub_';
export const LOCAL_UPLOAD_CACHE_MAX_ENTRIES = 24;
export const LOCAL_VIDEO_UPLOAD_CACHE_MAX_ENTRIES = 6;
export const EAGER_VIDEO_PREUPLOAD_MAX_BYTES = 30 * 1024 * 1024;
export const LOCAL_UPLOAD_CACHE_TTL_MS = 30 * 60 * 1000;

/** Builds a deterministic local placeholder task ID bound to an idempotent request ID. */
export function createOptimisticTaskId(requestId: string): string {
  return `${OPTIMISTIC_TASK_PREFIX}${requestId}`;
}

/** Returns true when a task ID belongs to a client-side optimistic submission card. */
export function isOptimisticTaskId(taskId: string | null | undefined): boolean {
  return typeof taskId === 'string' && taskId.startsWith(OPTIMISTIC_TASK_PREFIX);
}

/** Returns true for client-side optimistic tasks before server task replacement. */
export function isOptimisticTask(
  task: Pick<InfluencerTask, 'task_id' | 'submission_phase'> | null | undefined,
): boolean {
  return Boolean(
    task && (isOptimisticTaskId(task.task_id) || task.submission_phase !== undefined),
  );
}

export interface BuildOptimisticTaskParams {
  requestId: string;
  kind: TaskKind;
  title: string;
  imageUri?: string | number;
  mode?: MotionMode;
  durationSec?: number;
  credits?: number;
  parentTaskId?: string;
  input?: GatewayTaskInput;
  params?: string[];
  initialPhase?: OptimisticSubmissionPhase;
  createdAt?: number;
}

/** Creates an optimistic `/works` placeholder card for any asynchronous creation flow. */
export function buildOptimisticTask(params: BuildOptimisticTaskParams): InfluencerTask {
  const initialPhase: OptimisticSubmissionPhase = params.initialPhase ?? 'uploading';
  return {
    task_id: createOptimisticTaskId(params.requestId),
    request_id: params.requestId,
    kind: params.kind,
    status: 'waiting',
    submission_phase: initialPhase,
    progress: initialPhase === 'creating' ? 24 : 10,
    title: params.title,
    ...(params.imageUri !== undefined ? { image_uri: params.imageUri } : {}),
    ...(params.mode !== undefined ? { mode: params.mode } : {}),
    ...(params.durationSec !== undefined ? { duration_sec: params.durationSec } : {}),
    ...(params.credits !== undefined ? { credits: params.credits } : {}),
    ...(params.parentTaskId !== undefined ? { parent_task_id: params.parentTaskId } : {}),
    ...(params.input !== undefined ? { input: params.input } : {}),
    ...(params.params !== undefined ? { params: params.params } : {}),
    created_at: params.createdAt ?? Date.now(),
  };
}

/** Creates an optimistic `/works` task card for styling or retouch submissions. */
export function buildOptimisticStylingTask(params: {
  requestId: string;
  title: string;
  imageUri: string | number;
  source?: 'styling' | 'retouch';
  outputViewMode?: 'single' | 'three_view' | 'six_view';
  modelId: string;
  modelLabel: string;
  modelVersion?: IdentityModelVersion;
  resolution: IdentityResolution;
  aspectRatio: IdentityAspectRatio;
  framing?: IdentityFraming;
  presetId?: string;
  prompt?: string;
  initialPhase?: OptimisticSubmissionPhase;
  createdAt?: number;
}): InfluencerTask {
  return buildOptimisticTask({
    requestId: params.requestId,
    kind: 'styling',
    title: params.title,
    imageUri: params.imageUri,
    initialPhase: params.initialPhase,
    createdAt: params.createdAt,
    input: {
      ...(params.source === 'retouch' ||
      params.outputViewMode === 'three_view' ||
      params.outputViewMode === 'six_view'
        ? { mode: 'retouch' as const }
        : {}),
      model: params.modelId,
      ...(params.modelVersion ? { model_version: params.modelVersion } : {}),
      resolution: params.resolution,
      aspect_ratio: params.aspectRatio,
      ...(params.framing ? { framing: params.framing } : {}),
      ...(params.presetId ? { preset_id: params.presetId } : {}),
      ...(params.prompt ? { prompt: params.prompt } : {}),
    },
    params: [
      params.source === 'retouch'
        ? 'AI 修图'
        : params.outputViewMode === 'six_view'
          ? '六视图'
          : params.outputViewMode === 'three_view'
            ? '三视图'
            : '真人妆造',
      params.modelLabel,
      params.modelVersion || '',
      params.resolution,
    ].filter(Boolean),
  });
}

/** Drops optimistic cards whose task ID or idempotent request ID already landed from the server. */
export function filterUnreplacedOptimisticTasks(
  optimisticTasks: readonly InfluencerTask[],
  serverTasks: readonly InfluencerTask[],
): InfluencerTask[] {
  if (optimisticTasks.length === 0) return [];
  if (serverTasks.length === 0) return [...optimisticTasks];

  const serverTaskIds = new Set<string>();
  const serverRequestIds = new Set<string>();
  for (const task of serverTasks) {
    if (isOptimisticTask(task)) continue;
    if (task.task_id) {
      serverTaskIds.add(task.task_id);
    }
    if (typeof task.request_id === 'string' && task.request_id.trim()) {
      serverRequestIds.add(task.request_id.trim());
    }
  }

  return optimisticTasks.filter((opt) => {
    if (!opt.task_id || serverTaskIds.has(opt.task_id)) {
      return false;
    }
    const reqId = typeof opt.request_id === 'string' ? opt.request_id.trim() : '';
    if (reqId && serverRequestIds.has(reqId)) {
      return false;
    }
    return true;
  });
}

function toEpochMs(ts: number | undefined): number | null {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) {
    return null;
  }
  return ts < 1e12 ? ts * 1000 : ts;
}

/**
 * Merges unreplaced optimistic tasks, locally imported works, and server/base works,
 * pinning optimistic submissions at the top so clock skew or polling cannot hide them.
 */
export function mergeWorksWithOptimisticTasks(
  optimisticTasks: readonly InfluencerTask[],
  localWorks: readonly InfluencerTask[],
  baseWorks: readonly InfluencerTask[],
): InfluencerTask[] {
  const unreplacedRaw = filterUnreplacedOptimisticTasks(optimisticTasks, baseWorks);
  const seenOptimistic = new Set<string>();
  const dedupedOptimistic: { task: InfluencerTask; idx: number }[] = [];
  for (const task of unreplacedRaw) {
    if (!task?.task_id || seenOptimistic.has(task.task_id)) continue;
    seenOptimistic.add(task.task_id);
    dedupedOptimistic.push({ task, idx: dedupedOptimistic.length });
  }
  dedupedOptimistic.sort((a, b) => {
    const aMs = toEpochMs(a.task.created_at);
    const bMs = toEpochMs(b.task.created_at);
    if (aMs !== null && bMs !== null) {
      if (bMs !== aMs) return bMs - aMs;
      return a.idx - b.idx;
    }
    if (aMs !== null && bMs === null) return -1;
    if (aMs === null && bMs !== null) return 1;
    return a.idx - b.idx;
  });
  const orderedOptimistic = dedupedOptimistic.map((entry) => entry.task);

  const cleanedBaseWorks = baseWorks.filter((task) => !isOptimisticTask(task));
  const mergedRest = mergeWorksWithLocalImports(localWorks, cleanedBaseWorks).filter(
    (task) => !seenOptimistic.has(task.task_id),
  );

  return [...orderedOptimistic, ...mergedRest];
}

/** Builds an account-scoped upload cache key only for live local file URIs. */
export function buildScopedLocalUploadCacheKey(
  scope: IdentityStorageScope | null,
  source: string | number,
): string | null {
  if (!isLiveAccountScope(scope) || typeof source !== 'string') {
    return null;
  }
  const trimmed = source.trim();
  if (
    !trimmed ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('mock://')
  ) {
    return null;
  }
  return `${scope}::${trimmed}`;
}

/**
 * Builds an account-scoped upload cache key for video sources requiring upload
 * (both local device files and extracted external HTTP streams downloaded on demand).
 */
export function buildScopedVideoSourceCacheKey(
  scope: IdentityStorageScope | null,
  sourceUri: string | null | undefined,
): string | null {
  if (!isLiveAccountScope(scope) || typeof sourceUri !== 'string') {
    return null;
  }
  const trimmed = sourceUri.trim();
  if (!trimmed || trimmed.startsWith('mock://')) {
    return null;
  }
  return `${scope}::vid::${trimmed}`;
}

/** Limits automatic post-pick video pre-upload to compact clips to avoid wasted cellular data. */
export function shouldEagerPreuploadLocalVideo(bytes: number | undefined | null): boolean {
  return typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0 && bytes <= EAGER_VIDEO_PREUPLOAD_MAX_BYTES;
}

interface UploadCacheEntry<T> {
  promise: Promise<T>;
  resolvedValue?: T;
  settledAt?: number;
}

export interface ScopedUploadCache<T = string> {
  peekResolved: (key: string) => T | undefined;
  getOrStart: (key: string, factory: () => Promise<T>) => Promise<T>;
  setResolved: (key: string, value: T) => void;
  transferKey: (fromKey: string, toKey: string) => void;
  deleteKey: (key: string) => void;
  clearScope: (scope: string) => void;
  clearAll: () => void;
}

/**
 * In-memory LRU + TTL cache that coalesces in-flight uploads and reuses recently
 * uploaded gateway file URLs across pre-upload, concurrent submit, and retries.
 */
export function createScopedUploadCache<T = string>(opts?: {
  maxEntries?: number;
  ttlMs?: number;
  now?: () => number;
}): ScopedUploadCache<T> {
  const maxEntries = Math.max(1, opts?.maxEntries ?? LOCAL_UPLOAD_CACHE_MAX_ENTRIES);
  const ttlMs = Math.max(1, opts?.ttlMs ?? LOCAL_UPLOAD_CACHE_TTL_MS);
  const now = opts?.now ?? (() => Date.now());
  const entries = new Map<string, UploadCacheEntry<T>>();

  const isExpired = (entry: UploadCacheEntry<T>): boolean => {
    if (entry.settledAt === undefined) return false;
    return now() - entry.settledAt > ttlMs;
  };

  const touchLru = (key: string, entry: UploadCacheEntry<T>) => {
    entries.delete(key);
    entries.set(key, entry);
  };

  const trimOldest = () => {
    while (entries.size > maxEntries) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey === undefined) break;
      entries.delete(oldestKey);
    }
  };

  return {
    peekResolved(key) {
      const existing = entries.get(key);
      if (!existing) return undefined;
      if (isExpired(existing)) {
        entries.delete(key);
        return undefined;
      }
      if (existing.resolvedValue === undefined) return undefined;
      touchLru(key, existing);
      return existing.resolvedValue;
    },

    getOrStart(key, factory) {
      const existing = entries.get(key);
      if (existing && !isExpired(existing)) {
        touchLru(key, existing);
        return existing.promise;
      }
      if (existing) {
        entries.delete(key);
      }

      const entry: UploadCacheEntry<T> = {
        promise: Promise.resolve(undefined as T),
      };
      const taskPromise = factory().then(
        (value) => {
          if (entries.get(key) === entry) {
            entry.resolvedValue = value;
            entry.settledAt = now();
            touchLru(key, entry);
            trimOldest();
          }
          return value;
        },
        (err) => {
          if (entries.get(key) === entry) {
            entries.delete(key);
          }
          throw err;
        },
      );
      entry.promise = taskPromise;
      entries.set(key, entry);
      trimOldest();
      return taskPromise;
    },

    setResolved(key, value) {
      const entry: UploadCacheEntry<T> = {
        promise: Promise.resolve(value),
        resolvedValue: value,
        settledAt: now(),
      };
      entries.delete(key);
      entries.set(key, entry);
      trimOldest();
    },

    transferKey(fromKey, toKey) {
      if (!fromKey || !toKey || fromKey === toKey) return;
      const existing = entries.get(fromKey);
      if (!existing) return;
      if (isExpired(existing)) {
        entries.delete(fromKey);
        return;
      }
      if (entries.has(toKey)) {
        return;
      }
      const targetEntry: UploadCacheEntry<T> = {
        promise: existing.promise,
        ...(existing.resolvedValue !== undefined ? { resolvedValue: existing.resolvedValue } : {}),
        ...(existing.settledAt !== undefined ? { settledAt: existing.settledAt } : {}),
      };
      if (existing.resolvedValue === undefined) {
        targetEntry.promise = existing.promise.then(
          (value) => {
            if (entries.get(toKey) === targetEntry) {
              targetEntry.resolvedValue = value;
              targetEntry.settledAt = now();
              touchLru(toKey, targetEntry);
              trimOldest();
            }
            return value;
          },
          (err) => {
            if (entries.get(toKey) === targetEntry) {
              entries.delete(toKey);
            }
            throw err;
          },
        );
      }
      entries.delete(fromKey);
      entries.set(toKey, targetEntry);
      trimOldest();
    },

    deleteKey(key) {
      entries.delete(key);
    },

    clearScope(scope) {
      const prefix = `${scope}::`;
      for (const key of Array.from(entries.keys())) {
        if (key.startsWith(prefix)) {
          entries.delete(key);
        }
      }
    },

    clearAll() {
      entries.clear();
    },
  };
}
