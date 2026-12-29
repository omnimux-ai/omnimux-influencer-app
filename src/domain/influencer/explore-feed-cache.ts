import type {
  ExploreCatalogTemplate,
  ExploreCategoryOption,
  ExploreFeedMode,
} from './explore-adapter';
import { normalizeAccountOrigin } from './identity-scope';
import { isValidTemplateFraming } from './recommendation-taxonomy';
import type { MotionMode } from './types';

export const EXPLORE_FEED_CACHE_TTL_MS = 15 * 60 * 1000;
export const EXPLORE_FEED_CACHE_SOFT_STALE_MS = EXPLORE_FEED_CACHE_TTL_MS;
export const EXPLORE_FEED_CACHE_HARD_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const EXPLORE_FEED_CACHE_MAX_ITEMS = 20;

export interface ExploreFeedCacheSnapshot {
  version: 1;
  savedAt: number;
  apiOrigin?: string;
  category: 'recommended';
  feedMode: ExploreFeedMode;
  categories: ExploreCategoryOption[];
  templates: ExploreCatalogTemplate[];
  isStale?: boolean;
}

export function isExploreFeedCacheSoftStale(
  savedAt: number,
  nowMs: number = Date.now(),
  softStaleMs: number = EXPLORE_FEED_CACHE_SOFT_STALE_MS,
): boolean {
  if (!Number.isFinite(savedAt)) return true;
  return nowMs - savedAt > softStaleMs;
}

function isValidMotionMode(value: unknown): value is MotionMode {
  return value === 'recreate' || value === 'remix' || value === 'dance' || value === 'custom';
}

export function sanitizeCachedExploreTemplate(raw: unknown): ExploreCatalogTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<ExploreCatalogTemplate>;
  if (typeof item.id !== 'string' || !item.id.trim()) return null;
  if (typeof item.title !== 'string' || !item.title.trim()) return null;
  if (typeof item.coverAsset !== 'string' || !item.coverAsset.startsWith('http')) return null;
  const duration =
    typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0
      ? item.duration
      : 0;
  return {
    id: item.id,
    title: item.title,
    duration,
    coverAsset: item.coverAsset,
    ...(typeof item.remoteVideoUrl === 'string' && item.remoteVideoUrl.startsWith('http')
      ? { remoteVideoUrl: item.remoteVideoUrl }
      : {}),
    ...(typeof item.width === 'number' && Number.isFinite(item.width) ? { width: item.width } : {}),
    ...(typeof item.height === 'number' && Number.isFinite(item.height)
      ? { height: item.height }
      : {}),
    ...(typeof item.fps === 'number' && Number.isFinite(item.fps) ? { fps: item.fps } : {}),
    ...(typeof item.category === 'string' ? { category: item.category } : {}),
    ...(Array.isArray(item.tags) ? { tags: item.tags.filter((t) => typeof t === 'string') } : {}),
    ...(typeof item.actionType === 'string' ? { actionType: item.actionType } : {}),
    ...(typeof item.aestheticStyle === 'string' ? { aestheticStyle: item.aestheticStyle } : {}),
    ...(isValidTemplateFraming(item.framing) ? { framing: item.framing } : {}),
    ...(Array.isArray(item.useCases)
      ? { useCases: item.useCases.filter((t) => typeof t === 'string') }
      : {}),
    ...(typeof item.recTraceId === 'string' ? { recTraceId: item.recTraceId } : {}),
    ...(item.poolStage === 'cold_start' || item.poolStage === 'active'
      ? { poolStage: item.poolStage }
      : {}),
    ...(isValidMotionMode(item.mode) ? { mode: item.mode } : {}),
  };
}

export function parseExploreFeedCachePayload(
  raw: string | null | undefined,
  nowMs: number = Date.now(),
  expectedApiOrigin?: string,
  opts?: { maxAgeMs?: number },
): ExploreFeedCacheSnapshot | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ExploreFeedCacheSnapshot> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    if (parsed.category !== 'recommended') return null;
    const expectedNorm = normalizeAccountOrigin(expectedApiOrigin);
    const cachedOrigin = normalizeAccountOrigin(parsed.apiOrigin);
    if (expectedNorm && cachedOrigin !== expectedNorm) {
      return null;
    }
    const maxAgeMs =
      typeof opts?.maxAgeMs === 'number' && Number.isFinite(opts.maxAgeMs) && opts.maxAgeMs > 0
        ? opts.maxAgeMs
        : EXPLORE_FEED_CACHE_TTL_MS;
    if (
      typeof parsed.savedAt !== 'number' ||
      !Number.isFinite(parsed.savedAt) ||
      nowMs - parsed.savedAt > maxAgeMs ||
      parsed.savedAt > nowMs + 60_000
    ) {
      return null;
    }
    if (!Array.isArray(parsed.templates) || parsed.templates.length === 0) return null;
    const templates: ExploreCatalogTemplate[] = [];
    for (const entry of parsed.templates) {
      const clean = sanitizeCachedExploreTemplate(entry);
      if (clean) templates.push(clean);
      if (templates.length >= EXPLORE_FEED_CACHE_MAX_ITEMS) break;
    }
    if (templates.length === 0) return null;
    const categories: ExploreCategoryOption[] = Array.isArray(parsed.categories)
      ? parsed.categories
          .filter(
            (c): c is ExploreCategoryOption =>
              Boolean(c) &&
              typeof c.id === 'string' &&
              c.id.trim().length > 0 &&
              typeof c.label === 'string' &&
              c.label.trim().length > 0,
          )
          .slice(0, 24)
      : [];
    const feedMode: ExploreFeedMode =
      parsed.feedMode === 'personalized' ||
      parsed.feedMode === 'cold_start' ||
      parsed.feedMode === 'fallback_popular'
        ? parsed.feedMode
        : 'fallback_popular';
    return {
      version: 1,
      savedAt: parsed.savedAt,
      ...(cachedOrigin ? { apiOrigin: cachedOrigin } : {}),
      category: 'recommended',
      feedMode,
      categories,
      templates,
      isStale: isExploreFeedCacheSoftStale(parsed.savedAt, nowMs),
    };
  } catch {
    return null;
  }
}
