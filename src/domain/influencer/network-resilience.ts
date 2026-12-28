import { getActiveLocale } from '@/domain/i18n';
import type { ImageModelPriceEntry } from './identity-design';
import type {
  IdentityResolution,
  VideoGenerationResolution,
  VideoQualityTier,
} from './types';
import {
  extractGatewayImageModelPrices,
  extractGatewayPricing,
  extractGatewayVersionedImagePrices,
  extractGatewayVideoQualityTierPrices,
  extractGatewayVideoResolutionPrices,
  hasOptionsBillingQuotes,
  parseGatewayCapabilities,
  readDefaultGroupRatio,
  type GatewayCapabilities,
  type LivePricingConfig,
} from './live-adapters';

export const DEFAULT_READ_TIMEOUT_MS = 12_000;
export const DEFAULT_MUTATION_TIMEOUT_MS = 30_000;
export const DEFAULT_UPLOAD_TIMEOUT_MS = 60_000;
export const DEFAULT_MEDIA_PROBE_TIMEOUT_MS = 10_000;
export const DEFAULT_UPLOAD_CONCURRENCY = 3;
export const MAX_HIDDEN_WORK_IDS = 200;

export class RequestTimeoutError extends Error {
  readonly timeoutMs: number;
  readonly code = 'request_timeout';

  constructor(timeoutMs: number, message = getActiveLocale() === 'en' ? 'Request timed out. Please try again.' : '请求超时，请稍后重试') {
    super(message);
    this.name = 'RequestTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

export function isRequestTimeoutError(error: unknown): error is RequestTimeoutError {
  if (error instanceof RequestTimeoutError) {
    return true;
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'request_timeout'
  );
}

/**
 * Only explicit auth rejections (401/403) justify discarding stored credentials on bootstrap.
 * Network drops, timeouts, and 5xx errors must preserve the session so transient failures recover.
 */
export function shouldClearTokenOnBootstrapError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const maybeAuth = error as { status?: unknown; isAuthOrScopeError?: unknown };
  if (maybeAuth.isAuthOrScopeError === true) {
    return true;
  }
  return maybeAuth.status === 401 || maybeAuth.status === 403;
}

/**
 * Wraps `fetch` with a deterministic deadline while keeping caller-initiated aborts distinct
 * so cancellation is never misreported as a network timeout.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_READ_TIMEOUT_MS,
): Promise<Response> {
  if (!timeoutMs || timeoutMs <= 0) {
    return fetch(input, init);
  }

  const controller = new AbortController();
  const externalSignal = init.signal;
  let timedOut = false;

  const forwardAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      forwardAbort();
    } else {
      externalSignal.addEventListener('abort', forwardAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) {
      throw new RequestTimeoutError(timeoutMs);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', forwardAbort);
  }
}

/**
 * Runs async work over `items` with a fixed concurrency cap while preserving exact index order
 * in the returned result array and failing fast before starting additional queued items.
 */
export async function runWithConcurrencyLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }

  const normalizedLimit = Number.isFinite(limit) ? Math.floor(limit) : 1;
  const workerCount = Math.max(1, Math.min(normalizedLimit, items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let abortedByFailure = false;

  async function runWorker(): Promise<void> {
    while (true) {
      if (abortedByFailure) {
        return;
      }
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) {
        return;
      }
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        abortedByFailure = true;
        throw error;
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

export function normalizeHiddenWorkIds(
  ids: readonly unknown[],
  maxCount: number = MAX_HIDDEN_WORK_IDS,
): string[] {
  const limit = Math.max(0, Math.floor(maxCount));
  if (limit === 0) {
    return [];
  }

  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== 'string') {
      continue;
    }
    const id = raw.trim();
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    normalized.push(id);
    if (normalized.length >= limit) {
      break;
    }
  }
  return normalized;
}

export function addHiddenWorkId(
  existingIds: readonly string[],
  taskId: string,
  maxCount: number = MAX_HIDDEN_WORK_IDS,
): string[] {
  return normalizeHiddenWorkIds([taskId, ...existingIds], maxCount);
}

export function filterHiddenTasks<T extends { task_id: string }>(
  tasks: readonly T[],
  hiddenIds: readonly string[],
): T[] {
  if (hiddenIds.length === 0) {
    return [...tasks];
  }
  const hiddenSet = new Set(hiddenIds);
  return tasks.filter((task) => !hiddenSet.has(task.task_id));
}

export interface RefreshedLivePricingState {
  pricingConfig: LivePricingConfig;
  imageModelPricesUsd: Record<string, ImageModelPriceEntry>;
  imageModelVersionPricesUsd: Record<
    string,
    Partial<Record<string, Partial<Record<IdentityResolution, number>>>>
  >;
  videoResolutionPricesUsd?: Partial<Record<VideoGenerationResolution, number>>;
  videoQualityTierPricesUsd?: Partial<Record<VideoQualityTier, number>>;
  gatewayCapabilities: GatewayCapabilities;
}

export interface RefreshedLivePricingPayload {
  pricingData: Record<string, unknown> | unknown[] | null;
  groupsData: Record<string, { ratio: number; desc?: string }> | null;
  optionsData: Record<string, unknown> | null;
  hasToken: boolean;
}

export interface RefreshedLivePricingResult extends RefreshedLivePricingState {
  ok: boolean;
  videoResolutionPricesUsd: Partial<Record<VideoGenerationResolution, number>>;
  videoQualityTierPricesUsd: Partial<Record<VideoQualityTier, number>>;
}

/**
 * Merges refreshed Live pricing and capability payloads into the current store
 * snapshot, preserving previously valid values across partial or transient
 * upstream failures instead of resetting to empty/default capabilities.
 */
export function mergeRefreshedLivePricing(
  current: RefreshedLivePricingState,
  fetched: RefreshedLivePricingPayload,
): RefreshedLivePricingResult {
  const hasPricing = fetched.pricingData !== null;
  const hasOptions = fetched.optionsData !== null;
  const optionsHasQuotes = hasOptions && hasOptionsBillingQuotes(fetched.optionsData);
  const shouldRefreshPricing = hasPricing || optionsHasQuotes;
  const fallbackRatio = optionsHasQuotes ? (readDefaultGroupRatio(fetched.groupsData) ?? 1) : 1;
  const currentVideoPrices = current.videoResolutionPricesUsd ?? {};
  const currentTierPrices = current.videoQualityTierPricesUsd ?? {};
  const nextImagePrices = shouldRefreshPricing
    ? extractGatewayImageModelPrices(fetched.pricingData, fetched.optionsData, fallbackRatio)
    : current.imageModelPricesUsd;
  const nextVersionPrices = shouldRefreshPricing
    ? extractGatewayVersionedImagePrices(fetched.pricingData, fetched.optionsData, fallbackRatio)
    : current.imageModelVersionPricesUsd;
  const nextVideoPrices = shouldRefreshPricing
    ? extractGatewayVideoResolutionPrices(fetched.pricingData, fetched.optionsData, fallbackRatio)
    : currentVideoPrices;
  const mergedVideoPrices =
    !hasPricing && Object.keys(nextVideoPrices).length === 0
      ? currentVideoPrices
      : nextVideoPrices;
  const videoSection =
    fetched.optionsData &&
    typeof fetched.optionsData === 'object' &&
    fetched.optionsData.video &&
    typeof fetched.optionsData.video === 'object' &&
    !Array.isArray(fetched.optionsData.video)
      ? (fetched.optionsData.video as Record<string, unknown>)
      : null;
  const hasQualityTiersSection = Boolean(
    videoSection &&
      videoSection.quality_tiers &&
      typeof videoSection.quality_tiers === 'object' &&
      !Array.isArray(videoSection.quality_tiers) &&
      Object.keys(videoSection.quality_tiers as Record<string, unknown>).length > 0,
  );
  const nextTierPrices = shouldRefreshPricing
    ? extractGatewayVideoQualityTierPrices(fetched.optionsData, mergedVideoPrices, fallbackRatio)
    : currentTierPrices;
  const shouldPreserveTierPrices =
    !hasOptions ||
    !videoSection ||
    (hasQualityTiersSection && Object.keys(nextTierPrices).length === 0) ||
    (!optionsHasQuotes && Object.keys(nextTierPrices).length === 0);
  return {
    ok: fetched.hasToken ? hasOptions : hasPricing,
    pricingConfig: shouldRefreshPricing
      ? extractGatewayPricing(fetched.pricingData, fetched.groupsData, fetched.optionsData)
      : current.pricingConfig,
    imageModelPricesUsd:
      !hasPricing && Object.keys(nextImagePrices).length === 0
        ? current.imageModelPricesUsd
        : nextImagePrices,
    imageModelVersionPricesUsd:
      !hasPricing && Object.keys(nextVersionPrices).length === 0
        ? current.imageModelVersionPricesUsd
        : nextVersionPrices,
    videoResolutionPricesUsd: mergedVideoPrices,
    videoQualityTierPricesUsd: shouldPreserveTierPrices ? currentTierPrices : nextTierPrices,
    gatewayCapabilities: hasOptions
      ? parseGatewayCapabilities(fetched.optionsData)
      : current.gatewayCapabilities,
  };
}
