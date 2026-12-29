import { Image } from 'expo-image';
import {
  PREFETCH_FAILURE_COOLDOWN_MS,
  PREFETCH_PRIORITY_ORDER,
  getPrefetchPolicyForTier,
  markPrefetchUrlSeen,
  selectNextPrefetchUrls,
  type ImagePrefetchPriority,
} from '@/domain/influencer/image-prefetch-policy';
import { getPrefetchNetworkMode } from './network-cost';

interface QueuedPrefetchItem {
  url: string;
  cachePolicy: 'memory-disk' | 'disk';
}

const seenUrls = new Set<string>();
const inFlightUrls = new Set<string>();
const failedUntilMs = new Map<string, number>();

const queues: Record<ImagePrefetchPriority, QueuedPrefetchItem[]> = {
  immediate: [],
  adjacent: [],
  idle: [],
};

let draining = false;

function hasQueuedUrl(url: string): boolean {
  for (const priority of PREFETCH_PRIORITY_ORDER) {
    if (queues[priority].some((item) => item.url === url)) return true;
  }
  return false;
}

function recordFailureCooldown(urls: readonly string[], nowMs: number): void {
  const retryAt = nowMs + PREFETCH_FAILURE_COOLDOWN_MS;
  for (const url of urls) {
    failedUntilMs.set(url, retryAt);
  }
  if (failedUntilMs.size > 400) {
    for (const [key, ts] of failedUntilMs) {
      if (ts <= nowMs || failedUntilMs.size > 300) {
        failedUntilMs.delete(key);
      }
    }
  }
}

function promoteOrEnqueue(
  url: string,
  priority: ImagePrefetchPriority,
  cachePolicy: 'memory-disk' | 'disk',
): void {
  const targetRank = PREFETCH_PRIORITY_ORDER.indexOf(priority);
  for (let i = 0; i < PREFETCH_PRIORITY_ORDER.length; i += 1) {
    const p = PREFETCH_PRIORITY_ORDER[i];
    const idx = queues[p].findIndex((item) => item.url === url);
    if (idx !== -1) {
      if (i <= targetRank) return;
      queues[p].splice(idx, 1);
      queues[priority].push({ url, cachePolicy });
      return;
    }
  }
  queues[priority].push({ url, cachePolicy });
}

function pickNextBatch(): {
  priority: ImagePrefetchPriority;
  batch: QueuedPrefetchItem[];
} | null {
  const mode = getPrefetchNetworkMode();
  if (mode === 'offline') {
    return null;
  }
  for (const priority of PREFETCH_PRIORITY_ORDER) {
    const queue = queues[priority];
    if (queue.length === 0) continue;
    const policy = getPrefetchPolicyForTier(priority, mode);
    if (!policy.allowed) {
      if (priority === 'idle') {
        queues.idle.length = 0;
      }
      continue;
    }
    const batch = queue.splice(0, policy.batchSize);
    if (batch.length > 0) {
      return { priority, batch };
    }
  }
  return null;
}

function drainQueues(): void {
  if (draining) return;
  if (typeof Image?.prefetch !== 'function') return;

  const picked = pickNextBatch();
  if (!picked) return;

  draining = true;
  const { batch } = picked;
  const cachePolicy = batch.some((item) => item.cachePolicy === 'memory-disk')
    ? 'memory-disk'
    : 'disk';
  const urls = batch.map((item) => item.url);
  for (const url of urls) {
    inFlightUrls.add(url);
  }

  void Image.prefetch(urls, cachePolicy)
    .then((ok) => {
      const nowMs = Date.now();
      if (ok === false) {
        recordFailureCooldown(urls, nowMs);
      } else {
        for (const url of urls) {
          failedUntilMs.delete(url);
          markPrefetchUrlSeen(seenUrls, url);
        }
      }
    })
    .catch(() => {
      recordFailureCooldown(urls, Date.now());
    })
    .finally(() => {
      for (const url of urls) {
        inFlightUrls.delete(url);
      }
      draining = false;
      drainQueues();
    });
}

/**
 * Schedules remote `https://` image URLs onto the global priority-tiered prefetch queue.
 * Skips bundled/local assets, deduplicates across screens, and adapts batch sizes to network cost.
 */
export function scheduleImagePrefetch(
  sources: readonly unknown[],
  opts?: {
    priority?: ImagePrefetchPriority;
    limit?: number;
    cachePolicy?: 'memory-disk' | 'disk';
  },
): void {
  if (sources.length === 0 || typeof Image?.prefetch !== 'function') return;
  const priority = opts?.priority ?? 'adjacent';
  const cachePolicy = opts?.cachePolicy ?? 'memory-disk';
  const mode = getPrefetchNetworkMode();
  const policy = getPrefetchPolicyForTier(priority, mode);
  if (!policy.allowed) return;

  const cap = Math.min(policy.maxUrls, Math.max(0, opts?.limit ?? policy.maxUrls));
  if (cap <= 0) return;

  const candidates = selectNextPrefetchUrls(sources, seenUrls, inFlightUrls, cap, {
    failedUntilMs,
    nowMs: Date.now(),
  });
  if (candidates.length === 0) return;

  for (const url of candidates) {
    if (!hasQueuedUrl(url) || priority !== 'idle') {
      promoteOrEnqueue(url, priority, cachePolicy);
    }
  }
  drainQueues();
}

/** Drops queued idle warmup prefetches when the app enters background or becomes inactive. */
export function cancelIdleImagePrefetch(): void {
  queues.idle.length = 0;
}

/** Clears scheduler queues, dedupe state, and failure cooldowns (used on sign-out / tests). */
export function resetImagePrefetchState(): void {
  queues.immediate.length = 0;
  queues.adjacent.length = 0;
  queues.idle.length = 0;
  seenUrls.clear();
  inFlightUrls.clear();
  failedUntilMs.clear();
}
