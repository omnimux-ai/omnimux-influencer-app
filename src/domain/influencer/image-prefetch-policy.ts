export type ImagePrefetchPriority = 'immediate' | 'adjacent' | 'idle';

export type NetworkPrefetchMode = 'unrestricted' | 'cellular' | 'offline';

export interface NetworkCostSnapshot {
  isSatisfied: boolean;
  isExpensive: boolean;
  isConstrained: boolean;
}

export interface PrefetchTierPolicy {
  allowed: boolean;
  maxUrls: number;
  batchSize: number;
}

export const MAX_GLOBAL_PREFETCH_SEEN = 800;
export const PREFETCH_FAILURE_COOLDOWN_MS = 60_000;

export const PREFETCH_PRIORITY_ORDER: readonly ImagePrefetchPriority[] = [
  'immediate',
  'adjacent',
  'idle',
];

/**
 * Classifies current network conditions for tiered image prefetching.
 * Null snapshots (unsupported runtimes such as Expo Go/Android) default to unrestricted.
 */
export function resolveNetworkPrefetchMode(
  status: NetworkCostSnapshot | null,
): NetworkPrefetchMode {
  if (!status) return 'unrestricted';
  if (!status.isSatisfied) return 'offline';
  if (status.isExpensive || status.isConstrained) return 'cellular';
  return 'unrestricted';
}

export function getPrefetchPolicyForTier(
  priority: ImagePrefetchPriority,
  mode: NetworkPrefetchMode,
): PrefetchTierPolicy {
  if (mode === 'offline') {
    return { allowed: false, maxUrls: 0, batchSize: 0 };
  }
  if (mode === 'cellular') {
    switch (priority) {
      case 'immediate':
        return { allowed: true, maxUrls: 8, batchSize: 4 };
      case 'adjacent':
        return { allowed: true, maxUrls: 4, batchSize: 2 };
      case 'idle':
        return { allowed: false, maxUrls: 0, batchSize: 0 };
    }
  }
  switch (priority) {
    case 'immediate':
      return { allowed: true, maxUrls: 16, batchSize: 6 };
    case 'adjacent':
      return { allowed: true, maxUrls: 16, batchSize: 6 };
    case 'idle':
      return { allowed: true, maxUrls: 12, batchSize: 4 };
  }
}

export function extractRemotePrefetchUrl(source: unknown): string | null {
  if (typeof source === 'string') {
    const trimmed = source.trim();
    return trimmed.startsWith('https://') ? trimmed : null;
  }
  if (source && typeof source === 'object' && 'uri' in source) {
    const uri = (source as { uri?: unknown }).uri;
    if (typeof uri === 'string') {
      const trimmed = uri.trim();
      return trimmed.startsWith('https://') ? trimmed : null;
    }
  }
  return null;
}

export function markPrefetchUrlSeen(
  seen: Set<string>,
  url: string,
  maxSize: number = MAX_GLOBAL_PREFETCH_SEEN,
): void {
  if (seen.has(url)) {
    seen.delete(url);
  }
  seen.add(url);
  while (seen.size > maxSize) {
    const oldest = seen.values().next().value;
    if (oldest === undefined) break;
    seen.delete(oldest);
  }
}

/**
 * Selects up to `limit` deduplicated remote `https://` URLs not already cached, in-flight,
 * or cooling down after a recent prefetch failure.
 */
export function selectNextPrefetchUrls(
  sources: readonly unknown[],
  seen: ReadonlySet<string>,
  inFlight: ReadonlySet<string>,
  limit: number,
  options?: {
    failedUntilMs?: ReadonlyMap<string, number>;
    nowMs?: number;
  },
): string[] {
  if (limit <= 0 || sources.length === 0) return [];
  const failedUntilMs = options?.failedUntilMs;
  const nowMs = options?.nowMs ?? Date.now();
  const batch: string[] = [];
  const localSeen = new Set<string>();

  for (const source of sources) {
    if (batch.length >= limit) break;
    const url = extractRemotePrefetchUrl(source);
    if (!url || localSeen.has(url) || seen.has(url) || inFlight.has(url)) continue;
    const retryAt = failedUntilMs?.get(url);
    if (retryAt !== undefined && retryAt > nowMs) continue;
    localSeen.add(url);
    batch.push(url);
  }
  return batch;
}
