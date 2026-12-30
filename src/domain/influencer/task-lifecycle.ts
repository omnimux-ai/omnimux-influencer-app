import { isActiveTaskStatus } from './live-adapters';
import type { AppLocale } from './locale';
import type { InfluencerTask } from './types';
import { isImageTaskKind, isVideoTaskKind } from './upscale';

export type TaskWorksFilter = 'all' | 'character' | 'video' | 'running';

export const ACTIVE_POLL_INTERVAL_FAST_MS = 2500;
export const ACTIVE_POLL_INTERVAL_NORMAL_MS = 3500;
export const ACTIVE_POLL_INTERVAL_AGED_MS = 5000;
export const ACTIVE_POLL_INTERVAL_LONG_MS = 8000;
export const ACTIVE_POLL_AGED_THRESHOLD_MS = 60_000;
export const ACTIVE_POLL_LONG_THRESHOLD_MS = 150_000;
export const FRESH_TASK_SYNC_COALESCE_MS = 1500;
export const IDLE_TASK_SYNC_STALE_MS = 15_000;
export const POLL_ERROR_BACKOFF_MAX_MS = 10_000;

/**
 * Coalesces back-to-back `{ fresh: true }` task sync requests (e.g. cold-start race or
 * foreground resume) inside a short window without delaying explicit manual refreshes.
 */
export function shouldCoalesceFreshTaskSync(params: {
  lastFreshSyncAtMs: number;
  nowMs: number;
  windowMs?: number;
  showLoading?: boolean;
}): boolean {
  if (params.showLoading) return false;
  if (!Number.isFinite(params.lastFreshSyncAtMs) || params.lastFreshSyncAtMs <= 0) return false;
  const windowMs =
    typeof params.windowMs === 'number' && Number.isFinite(params.windowMs)
      ? Math.max(0, params.windowMs)
      : FRESH_TASK_SYNC_COALESCE_MS;
  return params.nowMs - params.lastFreshSyncAtMs < windowMs;
}

/**
 * Returns true when an idle tab switch can skip an automatic `/tasks` refetch because
 * the last successful sync is still fresh inside `staleTimeMs`.
 */
export function shouldSkipIdleTaskSync(params: {
  tasksLoadedOnce: boolean;
  hasActiveTasks: boolean;
  lastSyncAtMs: number;
  nowMs: number;
  staleTimeMs?: number;
}): boolean {
  if (!params.tasksLoadedOnce || params.hasActiveTasks) return false;
  if (!Number.isFinite(params.lastSyncAtMs) || params.lastSyncAtMs <= 0) return false;
  const staleTimeMs =
    typeof params.staleTimeMs === 'number' && Number.isFinite(params.staleTimeMs)
      ? Math.max(0, params.staleTimeMs)
      : IDLE_TASK_SYNC_STALE_MS;
  return params.nowMs - params.lastSyncAtMs < staleTimeMs;
}
export const COMPLETION_HIGHLIGHT_TTL_MS = 10 * 60 * 1000;

export interface TaskCompletionNotice {
  id: string;
  kind: 'succeeded' | 'failed';
  tasks: InfluencerTask[];
  primaryTask: InfluencerTask;
  createdAt: number;
}

export interface TaskLifecycleTransitions {
  newlySucceeded: InfluencerTask[];
  newlyFailed: InfluencerTask[];
  anySettled: boolean;
}

export interface TaskCompletionFeedbackPlan {
  haptic: 'success' | 'error' | 'none';
  announcement: string | null;
  showFloatingBanner: boolean;
  bannerKind: 'succeeded' | 'failed' | null;
  bannerMessage: string | null;
  primaryTask: InfluencerTask | null;
}

const FAST_POLL_STATUSES = new Set<string>([
  'running',
  'reconciling',
  'submitting',
  'analyzing',
  'unknown',
]);

/**
 * Returns true while a task has not yet reached a terminal state with retrievable artifacts.
 * Treats `unknown` and `succeeded` with `artifact_status === 'pending'` as still pending so
 * polling stays active until final URLs or failure settle.
 */
export function isTaskPendingCompletion(task: InfluencerTask | null | undefined): boolean {
  if (!task) return false;
  if (isActiveTaskStatus(task.status)) return true;
  if (task.multiview_status === 'running') return true;
  if (task.status === 'unknown') return true;
  if (task.status === 'succeeded' && task.artifact_status === 'pending') return true;
  return false;
}

export function hasPendingWorkTasks(
  tasks: readonly InfluencerTask[],
  pendingMultiviewTaskIds?: Record<string, boolean>,
): boolean {
  if (pendingMultiviewTaskIds && Object.keys(pendingMultiviewTaskIds).length > 0) {
    return true;
  }
  return tasks.some((task) => isTaskPendingCompletion(task));
}

export function countPendingWorkTasks(tasks: readonly InfluencerTask[]): number {
  let count = 0;
  for (const task of tasks) {
    if (isTaskPendingCompletion(task)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Computes the next adaptive poll interval, or `null` when no tasks are pending.
 * Applies bounded exponential backoff on consecutive transient sync errors.
 */
export function resolveTaskPollingIntervalMs(
  tasks: readonly InfluencerTask[],
  opts?: { hasPendingMultiview?: boolean; consecutiveErrors?: number; nowMs?: number },
): number | null {
  let hasAnyPending = Boolean(opts?.hasPendingMultiview);
  let needsFastPoll = Boolean(opts?.hasPendingMultiview);
  let oldestPendingAgeMs = 0;
  const nowMs =
    typeof opts?.nowMs === 'number' && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();

  for (const task of tasks) {
    if (!isTaskPendingCompletion(task)) continue;
    hasAnyPending = true;
    if (
      FAST_POLL_STATUSES.has(task.status) ||
      task.artifact_status === 'pending' ||
      task.submission_phase === 'creating' ||
      task.multiview_status === 'running'
    ) {
      needsFastPoll = true;
    }
    if (typeof task.created_at === 'number' && Number.isFinite(task.created_at) && task.created_at > 0) {
      const createdAtMs = task.created_at < 1e12 ? task.created_at * 1000 : task.created_at;
      if (nowMs > createdAtMs) {
        oldestPendingAgeMs = Math.max(oldestPendingAgeMs, nowMs - createdAtMs);
      }
    }
  }

  if (!hasAnyPending) return null;

  let base = needsFastPoll ? ACTIVE_POLL_INTERVAL_FAST_MS : ACTIVE_POLL_INTERVAL_NORMAL_MS;
  if (oldestPendingAgeMs >= ACTIVE_POLL_LONG_THRESHOLD_MS) {
    base = Math.max(base, ACTIVE_POLL_INTERVAL_LONG_MS);
  } else if (oldestPendingAgeMs >= ACTIVE_POLL_AGED_THRESHOLD_MS) {
    base = Math.max(base, ACTIVE_POLL_INTERVAL_AGED_MS);
  }
  const errors =
    typeof opts?.consecutiveErrors === 'number' && Number.isFinite(opts.consecutiveErrors)
      ? Math.max(0, Math.floor(opts.consecutiveErrors))
      : 0;
  if (errors === 0) return base;
  return Math.min(POLL_ERROR_BACKOFF_MAX_MS, base * 2 ** Math.min(errors, 2));
}

/**
 * Detects tasks that transitioned from pending (including optimistic submissions matched by
 * `request_id`) to settled succeeded (with non-pending artifacts) or failed states.
 */
export function detectTaskLifecycleTransitions(
  prevWorks: readonly InfluencerTask[],
  nextWorks: readonly InfluencerTask[],
  opts?: { prevOptimistic?: readonly InfluencerTask[] },
): TaskLifecycleTransitions {
  const pendingTaskIds = new Set<string>();
  const pendingRequestIds = new Set<string>();

  const collectPending = (items: readonly InfluencerTask[]) => {
    for (const task of items) {
      if (!isTaskPendingCompletion(task)) continue;
      if (task.task_id) pendingTaskIds.add(task.task_id);
      const reqId = typeof task.request_id === 'string' ? task.request_id.trim() : '';
      if (reqId) pendingRequestIds.add(reqId);
    }
  };

  collectPending(prevWorks);
  if (opts?.prevOptimistic) {
    collectPending(opts.prevOptimistic);
  }

  if (pendingTaskIds.size === 0 && pendingRequestIds.size === 0) {
    return { newlySucceeded: [], newlyFailed: [], anySettled: false };
  }

  const newlySucceeded: InfluencerTask[] = [];
  const newlyFailed: InfluencerTask[] = [];
  const seenTaskIds = new Set<string>();

  for (const task of nextWorks) {
    if (!task.task_id || seenTaskIds.has(task.task_id)) continue;
    const reqId = typeof task.request_id === 'string' ? task.request_id.trim() : '';
    const wasPending =
      pendingTaskIds.has(task.task_id) || (reqId.length > 0 && pendingRequestIds.has(reqId));
    if (!wasPending) continue;

    if (task.status === 'succeeded' && task.artifact_status !== 'pending') {
      seenTaskIds.add(task.task_id);
      newlySucceeded.push(task);
    } else if (task.status === 'failed' || task.status === 'failed_credits') {
      seenTaskIds.add(task.task_id);
      newlyFailed.push(task);
    }
  }

  return {
    newlySucceeded,
    newlyFailed,
    anySettled: newlySucceeded.length > 0 || newlyFailed.length > 0,
  };
}

function buildBatchNoticeMessage(
  tasks: readonly InfluencerTask[],
  kind: 'succeeded' | 'failed',
  locale: AppLocale = 'zh-CN',
): string {
  const isEn = locale === 'en';
  if (tasks.length === 1) {
    const title = tasks[0].title.trim() || (isEn ? 'Creation' : '作品');
    if (isEn) {
      return kind === 'succeeded' ? `"${title}" is ready` : `"${title}" failed`;
    }
    return kind === 'succeeded' ? `「${title}」已完成` : `「${title}」生成失败`;
  }
  if (isEn) {
    return kind === 'succeeded'
      ? `${tasks.length} creations ready`
      : `${tasks.length} tasks failed`;
  }
  return kind === 'succeeded' ? `${tasks.length} 个作品已完成` : `${tasks.length} 个任务生成失败`;
}

function allMatchWorksFilter(tasks: readonly InfluencerTask[], filter: TaskWorksFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'video') return tasks.every((t) => isVideoTaskKind(t.kind));
  if (filter === 'character') return tasks.every((t) => isImageTaskKind(t.kind));
  return false;
}

/**
 * Decides haptics, VoiceOver announcements, and whether to display a floating completion pill
 * following DESIGN.md §7.5 ("Show, Don't Tell"): suppress redundant banners when the settled
 * cards remain directly visible on `/works` under the active filter.
 */
export function resolveTaskCompletionFeedbackPlan(params: {
  pathname: string;
  worksFilter: TaskWorksFilter;
  newlySucceeded: readonly InfluencerTask[];
  newlyFailed: readonly InfluencerTask[];
  locale?: AppLocale;
}): TaskCompletionFeedbackPlan {
  const { pathname, worksFilter, newlySucceeded, newlyFailed, locale = 'zh-CN' } = params;
  const hasSucceeded = newlySucceeded.length > 0;
  const hasFailed = newlyFailed.length > 0;

  if (!hasSucceeded && !hasFailed) {
    return {
      haptic: 'none',
      announcement: null,
      showFloatingBanner: false,
      bannerKind: null,
      bannerMessage: null,
      primaryTask: null,
    };
  }

  const bannerKind: 'succeeded' | 'failed' = hasSucceeded ? 'succeeded' : 'failed';
  const focusTasks = hasSucceeded ? newlySucceeded : newlyFailed;
  const primaryTask = focusTasks[0] ?? null;
  const message = buildBatchNoticeMessage(focusTasks, bannerKind, locale);

  const settledAll = [...newlySucceeded, ...newlyFailed];
  const visibleInPlaceOnWorks =
    pathname === '/works' &&
    worksFilter !== 'running' &&
    allMatchWorksFilter(settledAll, worksFilter);

  return {
    haptic: hasSucceeded ? 'success' : 'error',
    announcement: message,
    showFloatingBanner: !visibleInPlaceOnWorks,
    bannerKind,
    bannerMessage: !visibleInPlaceOnWorks ? message : null,
    primaryTask,
  };
}

export interface RunningTaskStageMeta {
  stageIndex: 0 | 1 | 2;
  steps: readonly [string, string, string];
  hint: string;
}

export const RUNNING_TASK_STAGE_STEPS = ['素材准备', '云端生成', '成片输出'] as const;
export const RUNNING_TASK_STAGE_STEPS_EN = ['Preparing', 'Generating', 'Finishing'] as const;

export function getRunningTaskStageIndex(
  task: Pick<InfluencerTask, 'status' | 'submission_phase' | 'stage' | 'artifact_status'>,
  locale: AppLocale = 'zh-CN',
): RunningTaskStageMeta {
  let stageIndex: 0 | 1 | 2 = 1;
  if (
    task.submission_phase === 'uploading' ||
    task.submission_phase === 'creating' ||
    task.status === 'waiting' ||
    task.status === 'queued'
  ) {
    stageIndex = 0;
  } else if (
    task.stage === 'upscaling' ||
    task.status === 'reconciling' ||
    (task.status === 'succeeded' && task.artifact_status === 'pending')
  ) {
    stageIndex = 2;
  } else {
    stageIndex = 1;
  }

  const isReconciling = task.status === 'reconciling';
  return {
    stageIndex,
    steps: locale === 'en' ? RUNNING_TASK_STAGE_STEPS_EN : RUNNING_TASK_STAGE_STEPS,
    hint: isReconciling
      ? locale === 'en'
        ? 'Verifying submission result. No duplicate charge or auto resend will happen; reserved Gems refund automatically if unconfirmed.'
        : '正在核对提交结果，不会自动重发或重复扣费；超时未确认将自动退回预留星钻'
      : locale === 'en'
        ? 'Generating in the background. It updates automatically when ready.'
        : '后台生成中，完成后会自动更新',
  };
}

/**
 * Normalizes progress ratio for active task progress bars so in-flight work stays visibly
 * underway (`>= 6%`) and never hits `100%` before completion.
 */
export function resolveTaskProgressRatio(
  task: Pick<InfluencerTask, 'status' | 'progress'>,
): number {
  if (task.status === 'succeeded') return 1;
  if (task.status === 'failed' || task.status === 'failed_credits') return 0;
  const raw = Number.isFinite(task.progress) ? task.progress : 0;
  const normalized = raw / 100;
  return Math.min(0.96, Math.max(0.06, normalized));
}

export function pruneRecentlyCompletedMap(
  map: Record<string, number>,
  nowMs: number = Date.now(),
  ttlMs: number = COMPLETION_HIGHLIGHT_TTL_MS,
): Record<string, number> {
  let changed = false;
  const next: Record<string, number> = {};
  for (const [taskId, completedAt] of Object.entries(map)) {
    if (typeof completedAt === 'number' && Number.isFinite(completedAt) && nowMs - completedAt < ttlMs) {
      next[taskId] = completedAt;
    } else {
      changed = true;
    }
  }
  return changed ? next : map;
}
