import type { NetworkPrefetchMode } from './image-prefetch-policy';
import { isActiveTaskStatus } from './live-adapters';
import type { InfluencerTask } from './types';
import { isVideoTaskKind } from './upscale';
import {
  doesCacheRecordMatchRemoteUrl,
  isCacheableGatewayWork,
  type WorkMediaCacheEntry,
} from './work-media-cache';
import {
  resolvePlayableTaskVideoUri,
  resolveRemoteTaskVideoUri,
  resolveWorkCardMedia,
} from './work-preview';

export const WORKS_VIEWPORT_WIFI_VIDEO_CACHE_LIMIT = 4;
export const WORKS_VIEWPORT_WIFI_PREBUFFER_LIMIT = 2;
export const WORKS_VIEWPORT_CELLULAR_PREBUFFER_LIMIT = 1;
export const WORKS_PREBUFFER_IDLE_TTL_MS = 20_000;

/**
 * Extracts succeeded, deduplicated video tasks with a playable local or remote URI,
 * preserving display order for fullscreen horizontal swipe paging.
 */
export function extractPlayableVideoGalleryTasks(
  tasks: readonly InfluencerTask[],
): InfluencerTask[] {
  const result: InfluencerTask[] = [];
  const seen = new Set<string>();
  for (const task of tasks) {
    if (!task?.task_id || seen.has(task.task_id)) continue;
    if (
      task.status !== 'succeeded' ||
      isActiveTaskStatus(task.status)
    ) {
      continue;
    }
    if (!resolvePlayableTaskVideoUri(task)) continue;
    seen.add(task.task_id);
    result.push(task);
  }
  return result;
}

/**
 * Extracts succeeded, deduplicated image tasks (excluding playable videos) with a valid poster,
 * preserving display order for fullscreen horizontal swipe paging.
 */
export function extractImageGalleryTasks(
  tasks: readonly InfluencerTask[],
): InfluencerTask[] {
  const result: InfluencerTask[] = [];
  const seen = new Set<string>();
  for (const task of tasks) {
    if (!task?.task_id || seen.has(task.task_id)) continue;
    if (task.status !== 'succeeded') continue;
    if (resolvePlayableTaskVideoUri(task)) continue;
    if (resolveWorkCardMedia(task).posterSource === null) continue;
    seen.add(task.task_id);
    result.push(task);
  }
  return result;
}

/**
 * Resolves the active gallery index anchored strictly by `task_id` key so background
 * sync prepends or pagination appends never jump the user to another work.
 */
export function resolveWorkPreviewActiveIndex(
  items: readonly { key: string }[],
  activeTaskId?: string | null,
): number {
  if (!activeTaskId || items.length === 0) return 0;
  const idx = items.findIndex((item) => item.key === activeTaskId);
  return idx >= 0 ? idx : 0;
}

/**
 * Selects viewport-following work video prewarm actions:
 * - Wi-Fi (`unrestricted`): full-file cache for up to 4 visible uncached videos and
 *   lightweight head prebuffer for the first 2.
 * - Cellular (`cellular`): zero full-file downloads, lightweight head prebuffer for 1.
 * - Offline (`offline`): no network activity.
 */
export function selectViewportWorkVideoPrewarmPlan(params: {
  visibleTasks: readonly InfluencerTask[];
  entries: Record<string, WorkMediaCacheEntry>;
  networkMode: NetworkPrefetchMode;
  maxWifiCache?: number;
  maxPrebuffer?: number;
}): { wifiCacheTaskIds: string[]; headPrebufferTasks: InfluencerTask[] } {
  const { visibleTasks, entries, networkMode } = params;
  if (networkMode === 'offline' || visibleTasks.length === 0) {
    return { wifiCacheTaskIds: [], headPrebufferTasks: [] };
  }

  const uncachedRemoteVideos: InfluencerTask[] = [];
  const seen = new Set<string>();

  for (const task of visibleTasks) {
    if (!task?.task_id || seen.has(task.task_id)) continue;
    if (!isCacheableGatewayWork(task) || !isVideoTaskKind(task.kind)) continue;
    const remoteUri = resolveRemoteTaskVideoUri(task);
    if (!remoteUri || !/^https?:\/\//i.test(remoteUri)) continue;
    if (
      typeof task.cached_video_uri === 'string' &&
      task.cached_video_uri.trim().startsWith('file://')
    ) {
      continue;
    }
    if (doesCacheRecordMatchRemoteUrl(entries[task.task_id]?.video, remoteUri)) {
      continue;
    }
    seen.add(task.task_id);
    uncachedRemoteVideos.push(task);
  }

  if (networkMode === 'cellular') {
    const prebufferCap = Math.max(
      0,
      params.maxPrebuffer ?? WORKS_VIEWPORT_CELLULAR_PREBUFFER_LIMIT,
    );
    return {
      wifiCacheTaskIds: [],
      headPrebufferTasks: uncachedRemoteVideos.slice(0, prebufferCap),
    };
  }

  const wifiCacheCap = Math.max(
    0,
    params.maxWifiCache ?? WORKS_VIEWPORT_WIFI_VIDEO_CACHE_LIMIT,
  );
  const prebufferCap = Math.max(
    0,
    params.maxPrebuffer ?? WORKS_VIEWPORT_WIFI_PREBUFFER_LIMIT,
  );
  return {
    wifiCacheTaskIds: uncachedRemoteVideos
      .slice(0, wifiCacheCap)
      .map((task) => task.task_id),
    headPrebufferTasks: uncachedRemoteVideos.slice(0, prebufferCap),
  };
}
