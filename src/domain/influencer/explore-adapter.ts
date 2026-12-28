import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS } from './pricing';
import {
  HOME_FEED_CATEGORY_ORDER,
  isValidTemplateFraming,
  normalizeExploreTags,
  type TemplateFramingTag,
} from './recommendation-taxonomy';
import { resolveLocale, type AppLocale } from '@/domain/i18n';
import type { MediaVideoMeta, MotionMode } from './types';

export interface GatewayExploreVideoMetadata {
  duration?: number;
  video_duration?: number;
  width?: number;
  height?: number;
  frame_rate?: number;
  video_codec?: string;
  audio_codec?: string;
  container?: string;
}

export interface GatewayExploreItem {
  id: string;
  title: string;
  title_en?: string;
  titleEn?: string;
  description?: string;
  prompt?: string;
  mode: string;
  videoUrl: string;
  thumbPath: string;
  thumbKey?: string;
  durationSec: number;
  category?: string;
  tags?: string[];
  actionType?: string;
  aestheticStyle?: string;
  framing?: string;
  useCases?: string[];
  recTraceId?: string;
  poolStage?: 'cold_start' | 'active';
  videoMetadata?: GatewayExploreVideoMetadata;
}

export type ExploreFeedMode = 'personalized' | 'cold_start' | 'fallback_popular';

export interface GatewayExploreFeedResponse {
  version?: number;
  surface?: string;
  feed_mode?: ExploreFeedMode;
  rec_trace_id?: string;
  updated_at?: string;
  hero?: string[];
  categories?: ExploreCategoryOption[];
  items?: GatewayExploreItem[];
  next_cursor?: string | null;
  has_more?: boolean;
}

export interface GatewayExploreSnapshot {
  version?: number;
  surface?: string;
  updated_at?: string;
  hero?: string[];
  presets?: GatewayExploreItem[];
  community?: GatewayExploreItem[];
}

export interface ExploreCatalogTemplate {
  id: string;
  title: string;
  titleEn?: string;
  duration: number;
  coverAsset: string | number;
  remoteVideoUrl?: string;
  width?: number;
  height?: number;
  fps?: number;
  category?: string;
  tags?: string[];
  actionType?: string;
  aestheticStyle?: string;
  framing?: TemplateFramingTag;
  useCases?: string[];
  recTraceId?: string;
  poolStage?: 'cold_start' | 'active';
  mode?: MotionMode;
}

export interface ExploreCategoryOption {
  id: string;
  label: string;
}

export const EXPLORE_CATEGORY_ORDER = ['guofeng', 'gesture', 'jazz', 'kpop'] as const;
export const EXPLORE_ALL_CATEGORIES_KEY = 'all';

const EXPLORE_CATEGORY_LABELS: Record<string, string> = {
  all: '全部',
  recommended: '推荐',
  favorites: '收藏',
  guofeng: '国风',
  gesture: '手势舞',
  jazz: '爵士',
  kpop: '女团',
  vibe_transform: '氛围变装',
  ootd: '穿搭街拍',
};

const EXPLORE_CATEGORY_LABELS_EN: Record<string, string> = {
  all: 'All',
  recommended: 'For You',
  favorites: 'Saved',
  guofeng: 'Guofeng',
  gesture: 'Hand Dance',
  jazz: 'Jazz',
  kpop: 'K-Pop',
  vibe_transform: 'Transitions',
  ootd: 'Street Style',
};

export function getExploreCategoryLabel(category: string, locale?: AppLocale): string {
  const key = category.trim();
  if (!key) return '';
  if (resolveLocale(locale) === 'en') {
    return EXPLORE_CATEGORY_LABELS_EN[key] ?? EXPLORE_CATEGORY_LABELS[key] ?? key;
  }
  return EXPLORE_CATEGORY_LABELS[key] ?? key;
}

export function getExploreTemplateTitle(
  item: Pick<ExploreCatalogTemplate, 'title' | 'titleEn'>,
  locale?: AppLocale,
): string {
  if (resolveLocale(locale) === 'en' && item.titleEn?.trim()) {
    return item.titleEn.trim();
  }
  return item.title;
}

export interface ExploreAutoLoadState {
  focused: boolean;
  dataMode: 'mock' | 'live';
  exploreLoaded: boolean;
  loadingExplore: boolean;
  exploreError: boolean;
  templateCount: number;
  categoryMismatch?: boolean;
}

export function shouldAutoLoadExplore(state: ExploreAutoLoadState): boolean {
  if (!state.focused || state.dataMode !== 'live' || state.loadingExplore || state.exploreError) {
    return false;
  }
  if (state.categoryMismatch) {
    return true;
  }
  return !state.exploreLoaded && state.templateCount === 0;
}

export function shouldResetExploreTemplatesOnCategoryLoad(
  loadedCategory: string | null | undefined,
  targetCategory: string,
): boolean {
  const loaded = typeof loadedCategory === 'string' ? loadedCategory.trim() : '';
  const target = targetCategory.trim() || 'recommended';
  if (loaded === EXPLORE_ALL_CATEGORIES_KEY) return false;
  return loaded !== target;
}

export function isLiveExploreCategoryStale(
  loadedCategory: string | null | undefined,
  activeCategory: string,
): boolean {
  const active = activeCategory.trim();
  if (!active || active === 'favorites') return false;
  const loaded = typeof loadedCategory === 'string' ? loadedCategory.trim() : '';
  if (!loaded || loaded === EXPLORE_ALL_CATEGORIES_KEY) return false;
  return loaded !== active;
}

export function resolveVisibleLiveExploreTemplates<T>(
  templates: readonly T[],
  loadedCategory: string | null | undefined,
  activeCategory: string,
): T[] {
  if (isLiveExploreCategoryStale(loadedCategory, activeCategory)) {
    return [];
  }
  return [...templates];
}

export function extractExploreCategories<T extends { category?: string }>(
  templates: T[],
  locale?: AppLocale,
): ExploreCategoryOption[] {
  const seen: string[] = [];
  const seenSet = new Set<string>();

  for (const item of templates) {
    const key = typeof item?.category === 'string' ? item.category.trim() : '';
    if (!key || key === 'all' || seenSet.has(key)) continue;
    seenSet.add(key);
    seen.push(key);
  }

  if (seen.length === 0) return [];

  const ordered: string[] = [];
  for (const known of EXPLORE_CATEGORY_ORDER) {
    if (seenSet.has(known)) {
      ordered.push(known);
    }
  }
  const knownSet = new Set<string>(EXPLORE_CATEGORY_ORDER);
  for (const key of seen) {
    if (!knownSet.has(key)) {
      ordered.push(key);
    }
  }

  return [
    { id: 'all', label: getExploreCategoryLabel('all', locale) },
    ...ordered.map((id) => ({ id, label: getExploreCategoryLabel(id, locale) })),
  ];
}

const KNOWN_HOME_FEED_CATEGORY_SET = new Set<string>(HOME_FEED_CATEGORY_ORDER);

export function extractHomeFeedCategories<T extends { category?: string }>(
  templates: readonly T[],
  serverCategories?: readonly ExploreCategoryOption[],
  opts?: { hasFavorites?: boolean; locale?: AppLocale },
): ExploreCategoryOption[] {
  const effectiveLocale = resolveLocale(opts?.locale);
  const seen = new Set<string>();
  const hasServerCats = Boolean(serverCategories && serverCategories.length > 0);
  const serverLabelById = hasServerCats ? new Map<string, string>() : null;

  if (serverCategories && serverLabelById) {
    for (let i = 0; i < serverCategories.length; i += 1) {
      const cat = serverCategories[i];
      const id = typeof cat?.id === 'string' ? cat.id.trim() : '';
      if (!id || id === 'all' || id === 'recommended' || id === 'favorites') continue;
      seen.add(id);
      if (typeof cat.label === 'string') {
        const trimmedLabel = cat.label.trim();
        if (trimmedLabel) {
          serverLabelById.set(id, trimmedLabel);
        }
      }
    }
  }
  for (let i = 0; i < templates.length; i += 1) {
    const rawCat = templates[i]?.category;
    if (typeof rawCat !== 'string') continue;
    const id = rawCat.trim();
    if (!id || id === 'all' || id === 'recommended' || id === 'favorites') continue;
    seen.add(id);
  }

  const result: ExploreCategoryOption[] = [
    { id: 'recommended', label: getExploreCategoryLabel('recommended', effectiveLocale) },
  ];
  if (opts?.hasFavorites) {
    result.push({ id: 'favorites', label: getExploreCategoryLabel('favorites', effectiveLocale) });
  }
  for (let i = 0; i < HOME_FEED_CATEGORY_ORDER.length; i += 1) {
    const known = HOME_FEED_CATEGORY_ORDER[i];
    if (known === 'recommended' || !seen.has(known)) continue;
    const knownEn = effectiveLocale === 'en' ? EXPLORE_CATEGORY_LABELS_EN[known] : undefined;
    result.push({
      id: known,
      label:
        knownEn ??
        serverLabelById?.get(known) ??
        getExploreCategoryLabel(known, effectiveLocale),
    });
  }
  for (const id of seen) {
    if (KNOWN_HOME_FEED_CATEGORY_SET.has(id)) continue;
    const knownEn = effectiveLocale === 'en' ? EXPLORE_CATEGORY_LABELS_EN[id] : undefined;
    result.push({
      id,
      label:
        knownEn ??
        serverLabelById?.get(id) ??
        getExploreCategoryLabel(id, effectiveLocale),
    });
  }
  return result;
}

export function filterTemplatesByCategory<T extends { category?: string }>(
  templates: T[],
  categoryId: string,
): T[] {
  const target = categoryId.trim();
  if (!target || target === 'all' || target === 'recommended') return templates;
  const out: T[] = [];
  for (let i = 0; i < templates.length; i += 1) {
    const item = templates[i];
    const cat = item.category;
    if (cat === target || (cat !== undefined && cat.trim() === target)) {
      out.push(item);
    }
  }
  return out;
}

/**
 * Formats a positive finite template video duration in whole seconds (e.g. `15s`),
 * returning an empty string when duration is unavailable or invalid.
 */
export function formatTemplateDurationSec(durationSec: number | null | undefined): string {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0) {
    return '';
  }
  return `${Math.max(1, Math.round(durationSec))}s`;
}

/**
 * Groups items into fixed-size rows for multi-column grids while preserving order.
 */
export function chunkTemplateRows<T>(items: T[], columns: number = 2): T[][] {
  const width = Number.isFinite(columns) ? Math.max(1, Math.floor(columns)) : 1;
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += width) {
    rows.push(items.slice(i, i + width));
  }
  return rows;
}

/**
 * Converts an Explore or Mock catalog template into a Remake `MediaVideoMeta`
 * input, returning `null` in Live mode when a valid HTTPS remote video URL is absent.
 */
export function buildTemplateRefVideo(
  template: ExploreCatalogTemplate,
  dataMode: 'mock' | 'live',
): MediaVideoMeta | null {
  if (dataMode === 'live') {
    const remoteUrl = typeof template.remoteVideoUrl === 'string' ? template.remoteVideoUrl.trim() : '';
    if (!remoteUrl.startsWith('https://')) {
      return null;
    }
    const isMov = /\.mov(\?|#|$)/i.test(remoteUrl);
    return {
      uri: remoteUrl,
      fileName: template.title,
      container: isMov ? 'mov' : 'mp4',
      durationSec: template.duration,
      rawDurationSec: template.duration,
      width: template.width ?? 1080,
      height: template.height ?? 1920,
      fps: template.fps ?? 30,
      cover: template.coverAsset,
      sourceKind: 'explore',
      ...(template.recTraceId?.trim() ? { recTraceId: template.recTraceId.trim() } : {}),
    };
  }

  return {
    uri: `mock://${template.id}.mp4`,
    fileName: template.title,
    container: 'mp4',
    durationSec: template.duration,
    rawDurationSec: template.duration,
    width: template.width ?? 1080,
    height: template.height ?? 1920,
    fps: template.fps ?? 30,
    cover: template.coverAsset,
    sourceKind: 'mock',
    ...(template.recTraceId?.trim() ? { recTraceId: template.recTraceId.trim() } : {}),
  };
}

function resolveHttpsMediaUrl(raw: string | undefined, apiBaseUrl: string): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return null;

  const base = apiBaseUrl.trim().replace(/\/+$/, '');
  const candidate = trimmed.startsWith('/') ? `${base}${trimmed}` : trimmed;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function resolveExploreDurationSec(item: GatewayExploreItem): number | null {
  const raw =
    item.videoMetadata?.video_duration ??
    item.videoMetadata?.duration ??
    item.durationSec;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const rounded = Math.round(raw);
  if (rounded < MIN_VIDEO_SECONDS || rounded > MAX_VIDEO_SECONDS) {
    return null;
  }
  return rounded;
}

export function mapGatewayExploreItem(
  item: GatewayExploreItem,
  apiBaseUrl: string,
  fallbackRecTraceId?: string,
): ExploreCatalogTemplate | null {
  if (!item || typeof item !== 'object') return null;
  const id = typeof item.id === 'string' ? item.id.trim() : '';
  const title = typeof item.title === 'string' ? item.title.trim() : '';
  const rawTitleEn =
    typeof item.title_en === 'string'
      ? item.title_en.trim()
      : typeof item.titleEn === 'string'
        ? item.titleEn.trim()
        : '';
  const titleEn = rawTitleEn && rawTitleEn !== title ? rawTitleEn : undefined;
  if (!id || !title) return null;
  if (item.mode !== 'motion') return null;

  const remoteVideoUrl = resolveHttpsMediaUrl(item.videoUrl, apiBaseUrl);
  const coverAsset = resolveHttpsMediaUrl(item.thumbPath, apiBaseUrl);
  const duration = resolveExploreDurationSec(item);
  if (!remoteVideoUrl || !coverAsset || duration === null) return null;

  const meta = item.videoMetadata;
  const tags = normalizeExploreTags(item.tags);
  const useCases = normalizeExploreTags(item.useCases);
  const actionType = typeof item.actionType === 'string' ? item.actionType.trim().toLowerCase() : '';
  const aestheticStyle =
    typeof item.aestheticStyle === 'string' ? item.aestheticStyle.trim().toLowerCase() : '';
  const framing = isValidTemplateFraming(item.framing)
    ? (item.framing.trim() as TemplateFramingTag)
    : undefined;
  const recTraceId =
    (typeof item.recTraceId === 'string' && item.recTraceId.trim()) ||
    (typeof fallbackRecTraceId === 'string' && fallbackRecTraceId.trim()) ||
    '';
  const poolStage =
    item.poolStage === 'cold_start' || item.poolStage === 'active' ? item.poolStage : undefined;

  return {
    id,
    title,
    ...(titleEn ? { titleEn } : {}),
    duration,
    coverAsset,
    remoteVideoUrl,
    mode: 'motion',
    ...(typeof meta?.width === 'number' && meta.width > 0 ? { width: meta.width } : {}),
    ...(typeof meta?.height === 'number' && meta.height > 0 ? { height: meta.height } : {}),
    ...(typeof meta?.frame_rate === 'number' && meta.frame_rate > 0
      ? { fps: Math.round(meta.frame_rate) }
      : {}),
    ...(typeof item.category === 'string' && item.category.trim()
      ? { category: item.category.trim() }
      : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(actionType ? { actionType } : {}),
    ...(aestheticStyle ? { aestheticStyle } : {}),
    ...(framing ? { framing } : {}),
    ...(useCases.length > 0 ? { useCases } : {}),
    ...(recTraceId ? { recTraceId } : {}),
    ...(poolStage ? { poolStage } : {}),
  };
}

/**
 * Normalizes public `GET /api/influencer/explore?surface=app` items into
 * validated `motion` templates safe for direct submission as `video_url`.
 */
export function mapExploreSnapshotToTemplates(
  snapshot: GatewayExploreSnapshot | null | undefined,
  apiBaseUrl: string,
): { heroTemplates: ExploreCatalogTemplate[]; allTemplates: ExploreCatalogTemplate[] } {
  if (!snapshot || typeof snapshot !== 'object') {
    return { heroTemplates: [], allTemplates: [] };
  }

  const combined = [
    ...(Array.isArray(snapshot.presets) ? snapshot.presets : []),
    ...(Array.isArray(snapshot.community) ? snapshot.community : []),
  ];

  const byId = new Map<string, ExploreCatalogTemplate>();

  for (const item of combined) {
    const mapped = mapGatewayExploreItem(item, apiBaseUrl);
    if (!mapped || byId.has(mapped.id)) continue;
    byId.set(mapped.id, mapped);
  }

  const allTemplates = Array.from(byId.values());
  const heroIds = Array.isArray(snapshot.hero) ? snapshot.hero : [];
  const heroTemplates: ExploreCatalogTemplate[] = [];
  const seenHero = new Set<string>();

  for (const rawHeroId of heroIds) {
    const heroId = typeof rawHeroId === 'string' ? rawHeroId.trim() : '';
    if (!heroId || seenHero.has(heroId)) continue;
    const matched = byId.get(heroId);
    if (matched) {
      seenHero.add(heroId);
      heroTemplates.push(matched);
    }
  }

  return {
    heroTemplates: heroTemplates.length > 0 ? heroTemplates : allTemplates.slice(0, 5),
    allTemplates,
  };
}

/**
 * Normalizes paginated `GET /api/influencer/v1/explore/feed` responses with strict URL/duration guards.
 */
export function mapExploreFeedResponseToTemplates(
  response: GatewayExploreFeedResponse | null | undefined,
  apiBaseUrl: string,
): {
  heroTemplates: ExploreCatalogTemplate[];
  items: ExploreCatalogTemplate[];
  categories: ExploreCategoryOption[];
  nextCursor: string | null;
  hasMore: boolean;
  feedMode: ExploreFeedMode;
  recTraceId: string | null;
} {
  if (!response || typeof response !== 'object') {
    return {
      heroTemplates: [],
      items: [],
      categories: extractHomeFeedCategories([]),
      nextCursor: null,
      hasMore: false,
      feedMode: 'fallback_popular',
      recTraceId: null,
    };
  }

  const recTraceId =
    typeof response.rec_trace_id === 'string' && response.rec_trace_id.trim()
      ? response.rec_trace_id.trim()
      : null;

  const byId = new Map<string, ExploreCatalogTemplate>();
  const rawItems = Array.isArray(response.items) ? response.items : [];
  for (const item of rawItems) {
    const mapped = mapGatewayExploreItem(item, apiBaseUrl, recTraceId ?? undefined);
    if (!mapped || byId.has(mapped.id)) continue;
    byId.set(mapped.id, mapped);
  }

  const items = Array.from(byId.values());
  const heroIds = Array.isArray(response.hero) ? response.hero : [];
  const heroTemplates: ExploreCatalogTemplate[] = [];
  const seenHero = new Set<string>();
  for (const rawHeroId of heroIds) {
    const heroId = typeof rawHeroId === 'string' ? rawHeroId.trim() : '';
    if (!heroId || seenHero.has(heroId)) continue;
    const matched = byId.get(heroId);
    if (matched) {
      seenHero.add(heroId);
      heroTemplates.push(matched);
    }
  }

  const nextCursor =
    typeof response.next_cursor === 'string' && response.next_cursor.trim()
      ? response.next_cursor.trim()
      : null;
  const hasMore = Boolean(response.has_more && nextCursor);
  const feedMode: ExploreFeedMode =
    response.feed_mode === 'personalized' ||
    response.feed_mode === 'cold_start' ||
    response.feed_mode === 'fallback_popular'
      ? response.feed_mode
      : 'fallback_popular';

  return {
    heroTemplates: heroTemplates.length > 0 ? heroTemplates : items.slice(0, 5),
    items,
    categories: extractHomeFeedCategories(items, response.categories),
    nextCursor,
    hasMore,
    feedMode,
    recTraceId,
  };
}
