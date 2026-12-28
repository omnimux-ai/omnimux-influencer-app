import type { AppLocale } from './app-edition';
import {
  getExploreCategoryLabel,
  mapGatewayExploreItem,
  type ExploreCatalogTemplate,
  type GatewayExploreItem,
} from './explore-adapter';

export const TEMPLATE_SEARCH_HISTORY_SCHEMA_VERSION = 1;
export const MAX_RECENT_SEARCH_QUERIES = 12;
export const MAX_SEARCH_QUERY_LENGTH = 24;

export type ExploreSearchSource = 'input' | 'recent' | 'hot' | 'result_click';
export type TemplateSearchMode = 'browse' | 'pick';

export function parseTemplateSearchMode(
  raw: string | string[] | null | undefined,
): TemplateSearchMode {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' && value.trim().toLowerCase() === 'pick' ? 'pick' : 'browse';
}

export function resolveTemplateSearchPreviewActionLabel(
  mode: TemplateSearchMode,
  locale: AppLocale = 'zh-CN',
): string | undefined {
  if (mode !== 'pick') return undefined;
  return locale === 'en' ? 'Use Reference' : '选用参考';
}

export interface RecentSearchRecord {
  query: string;
  searchedAt: number;
}

export interface HotSearchKeyword {
  query: string;
  searchCount: number;
  source: 'trending' | 'curated';
}

export interface GatewayExploreSearchResponse {
  surface?: string;
  query?: string;
  total?: number;
  items?: GatewayExploreItem[];
  next_cursor?: string | null;
  has_more?: boolean;
}

export interface GatewayExploreSearchHotResponse {
  surface?: string;
  items?: {
    query?: unknown;
    search_count?: unknown;
    source?: unknown;
  }[];
}

export interface GatewayRecordSearchQueryResponse {
  recorded?: boolean;
  queued_for_crawl?: boolean;
  capped?: boolean;
  query_id?: string;
  priority?: string;
  display_query?: string;
  normalized_query?: string;
}

export const CURATED_WOMEN_HOT_SEARCH_KEYWORDS: readonly string[] = [
  '手势舞',
  '清冷国风',
  '财阀千金',
  '韩系女团',
  '纯欲针织',
  '落日海岛',
  '松弛街拍',
  '氛围变装',
] as const;

export const CURATED_WOMEN_HOT_SEARCH_KEYWORDS_EN: readonly string[] = [
  'Hand Dance',
  'Modern Chic',
  'Old Money',
  'K-Pop Stage',
  'Soft Knit',
  'Sunset Beach',
  'Street OOTD',
  'Glow Up',
] as const;

export function getCuratedHotSearchKeywords(locale: AppLocale = 'zh-CN'): readonly string[] {
  return locale === 'en'
    ? CURATED_WOMEN_HOT_SEARCH_KEYWORDS_EN
    : CURATED_WOMEN_HOT_SEARCH_KEYWORDS;
}

export function localizeHotSearchKeyword(query: string, locale: AppLocale = 'zh-CN'): string {
  if (locale === 'en') {
    const idx = CURATED_WOMEN_HOT_SEARCH_KEYWORDS.indexOf(query);
    return idx >= 0 ? CURATED_WOMEN_HOT_SEARCH_KEYWORDS_EN[idx] : query;
  }
  const lower = query.trim().toLowerCase();
  const idx = CURATED_WOMEN_HOT_SEARCH_KEYWORDS_EN.findIndex((item) => item.toLowerCase() === lower);
  return idx >= 0 ? CURATED_WOMEN_HOT_SEARCH_KEYWORDS[idx] : query;
}

const TAG_SYNONYM_GROUPS: Record<string, readonly string[]> = {
  gesture_dance: ['手势舞', '手指舞', '手势', 'gesture', 'hand dance'],
  kpop_beat: ['女团舞', '女团', '卡点舞', '韩系女团', 'kpop', 'k-pop stage'],
  jazz_groove: ['爵士舞', '爵士', 'jazz'],
  slow_lookback: ['氛围回眸', '回眸', '回头', '转身', 'lookback'],
  outfit_transition: ['氛围变装', '变装', '换装', 'transition', 'glow up'],
  street_walk: ['穿搭街拍', '街拍', '走路', 'ootd', 'street', 'street ootd'],
  seated_tease: ['坐姿', '互动', 'seated'],
  lipsync_closeup: ['对口型', '特写', '表情管理', 'closeup'],
  pure_desire: ['纯欲', '清纯', '甜欲', 'pure_desire', 'soft knit'],
  old_money_gala: ['财阀千金', '老钱', '晚宴', '礼服', '名媛', 'gala', 'old money'],
  kpop_idol: ['韩系女团', '韩系', '打歌服', '爱豆', 'idol', 'k-pop stage'],
  cool_guofeng: ['清冷国风', '国风', '新中式', '汉服', '古风', '旗袍', 'guofeng', 'hanfu', 'modern chic'],
  hk_retro: ['港风', '复古港风', '港片', '复古'],
  quiet_luxury: ['静奢', '极简', '高级感', '通勤', '松弛'],
  sweet_spicy_y2k: ['甜酷', '辣妹', 'y2k', '千禧'],
  island_sunset: ['落日海岛', '海岛', '落日', '海边', '度假', 'beach', 'sunset', 'sunset beach'],
  french_chic: ['法式', '法式复古', '慵懒风', 'french'],
  knit: ['针织', '毛衣', 'knit', 'soft knit'],
  velvet: ['丝绒', '天鹅绒', 'velvet'],
  silk: ['真丝', '吊带', '缎面', 'silk'],
  hanfu: ['汉服', '宋锦', '古装', 'hanfu'],
  suit: ['西装', '廓形西装', 'suit'],
};

const CONTROL_AND_DECOR_RE = /[\u0000-\u001f\u007f\u200b\ufeff·]+/g;
const WRAPPER_PUNCT_RE = /^[#@"'“”‘’`]+|[#@"'“”‘’`]+$/g;

/**
 * Strips control chars and middle-dot separators, collapses spaces, and caps length to 24 code points.
 */
export function normalizeTemplateSearchQuery(raw: string): string {
  if (typeof raw !== 'string') return '';
  const collapsed = raw
    .replace(CONTROL_AND_DECOR_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(WRAPPER_PUNCT_RE, '')
    .trim();
  if (!collapsed) return '';
  const codePoints = Array.from(collapsed);
  return codePoints.slice(0, MAX_SEARCH_QUERY_LENGTH).join('').trim();
}

export function upsertRecentSearchList(
  list: readonly RecentSearchRecord[],
  rawQuery: string,
  searchedAt: number = Date.now(),
): RecentSearchRecord[] {
  const query = normalizeTemplateSearchQuery(rawQuery);
  if (!query) return [...list];
  const lower = query.toLowerCase();
  const filtered = list.filter((item) => item.query.toLowerCase() !== lower);
  return [{ query, searchedAt: Math.round(searchedAt) }, ...filtered].slice(
    0,
    MAX_RECENT_SEARCH_QUERIES,
  );
}

export function removeRecentSearchItem(
  list: readonly RecentSearchRecord[],
  rawQuery: string,
): RecentSearchRecord[] {
  const target = normalizeTemplateSearchQuery(rawQuery).toLowerCase();
  if (!target) return [...list];
  return list.filter((item) => item.query.toLowerCase() !== target);
}

export function parseStoredRecentSearches(raw: string | null | undefined): RecentSearchRecord[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as { items?: unknown };
    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
    const out: RecentSearchRecord[] = [];
    const seen = new Set<string>();
    for (const entry of rawItems) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as { query?: unknown; searchedAt?: unknown };
      const query = normalizeTemplateSearchQuery(typeof obj.query === 'string' ? obj.query : '');
      if (!query) continue;
      const key = query.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const searchedAt =
        typeof obj.searchedAt === 'number' && Number.isFinite(obj.searchedAt) && obj.searchedAt > 0
          ? Math.round(obj.searchedAt)
          : Date.now();
      out.push({ query, searchedAt });
      if (out.length >= MAX_RECENT_SEARCH_QUERIES) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function serializeStoredRecentSearches(items: readonly RecentSearchRecord[]): string {
  return JSON.stringify({
    version: TEMPLATE_SEARCH_HISTORY_SCHEMA_VERSION,
    items: items.slice(0, MAX_RECENT_SEARCH_QUERIES),
  });
}

function collectCandidateSearchTerms(template: ExploreCatalogTemplate): string[] {
  const parts: string[] = [];
  if (template.title) parts.push(template.title.toLowerCase());
  if (template.category) {
    const cat = template.category.trim().toLowerCase();
    parts.push(cat);
    const label = getExploreCategoryLabel(cat);
    if (label) parts.push(label.toLowerCase());
  }
  const tagKeys = [
    ...(template.tags ?? []),
    ...(template.actionType ? [template.actionType] : []),
    ...(template.aestheticStyle ? [template.aestheticStyle] : []),
  ];
  for (const rawTag of tagKeys) {
    const tag = rawTag.trim().toLowerCase();
    if (!tag) continue;
    parts.push(tag);
    const synonyms = TAG_SYNONYM_GROUPS[tag];
    if (synonyms) {
      for (const word of synonyms) {
        parts.push(word.toLowerCase());
      }
    }
  }
  return parts;
}

/**
 * Performs deterministic local matching over catalog templates (used in Mock mode and as
 * a graceful fallback while the live Gateway search endpoint rolls out).
 */
export function searchTemplatesLocally<T extends ExploreCatalogTemplate>(
  templates: readonly T[],
  rawQuery: string,
): T[] {
  const query = normalizeTemplateSearchQuery(rawQuery);
  if (!query) return [];
  const lower = query.toLowerCase();
  const tokens = lower.split(/\s+/).filter(Boolean);

  const inferredTags = new Set<string>();
  for (const [tag, words] of Object.entries(TAG_SYNONYM_GROUPS)) {
    if (words.some((w) => lower.includes(w.toLowerCase()) || w.toLowerCase() === lower)) {
      inferredTags.add(tag);
    }
  }

  const scored: { item: T; score: number }[] = [];
  for (const tpl of templates) {
    const titleLower = tpl.title.trim().toLowerCase();
    const terms = collectCandidateSearchTerms(tpl);
    let score = 0;

    if (titleLower === lower) score += 120;
    else if (titleLower.startsWith(lower)) score += 95;
    else if (titleLower.includes(lower)) score += 80;

    const tagSet = new Set(
      [
        tpl.category ?? '',
        ...(tpl.tags ?? []),
        tpl.actionType ?? '',
        tpl.aestheticStyle ?? '',
      ]
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean),
    );
    if (tagSet.has(lower)) score += 60;
    if (terms.some((term) => term.includes(lower))) score += 32;
    for (const tag of inferredTags) {
      if (tagSet.has(tag)) score += 26;
    }

    if (tokens.length > 1) {
      const combined = terms.join(' ');
      let hits = 0;
      for (const tok of tokens) {
        if (combined.includes(tok)) hits += 1;
      }
      if (hits === tokens.length) score += 48;
      else if (hits > 0) score += hits * 14;
    }

    if (score > 0) {
      scored.push({ item: tpl, score });
    }
  }

  return scored
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.item.id.localeCompare(b.item.id)))
    .map((entry) => entry.item);
}

export function mapGatewayExploreSearchResponse(
  response: GatewayExploreSearchResponse | null | undefined,
  apiBaseUrl: string,
): {
  query: string;
  total: number;
  items: ExploreCatalogTemplate[];
  nextCursor: string | null;
  hasMore: boolean;
} {
  if (!response || typeof response !== 'object') {
    return { query: '', total: 0, items: [], nextCursor: null, hasMore: false };
  }
  const byId = new Map<string, ExploreCatalogTemplate>();
  for (const rawItem of Array.isArray(response.items) ? response.items : []) {
    const mapped = mapGatewayExploreItem(rawItem, apiBaseUrl);
    if (!mapped || byId.has(mapped.id)) continue;
    byId.set(mapped.id, mapped);
  }
  const items = Array.from(byId.values());
  const nextCursor =
    typeof response.next_cursor === 'string' && response.next_cursor.trim()
      ? response.next_cursor.trim()
      : null;
  const total =
    typeof response.total === 'number' && Number.isFinite(response.total) && response.total >= 0
      ? Math.round(response.total)
      : items.length;
  return {
    query: normalizeTemplateSearchQuery(response.query ?? ''),
    total,
    items,
    nextCursor,
    hasMore: Boolean(response.has_more && nextCursor),
  };
}

export function mapGatewayHotSearchResponse(
  response: GatewayExploreSearchHotResponse | null | undefined,
): HotSearchKeyword[] {
  if (!response || typeof response !== 'object' || !Array.isArray(response.items)) {
    return [];
  }
  const out: HotSearchKeyword[] = [];
  const seen = new Set<string>();
  for (const entry of response.items) {
    if (!entry || typeof entry !== 'object') continue;
    const query = normalizeTemplateSearchQuery(typeof entry.query === 'string' ? entry.query : '');
    if (!query) continue;
    const key = query.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const searchCount =
      typeof entry.search_count === 'number' && Number.isFinite(entry.search_count)
        ? Math.max(0, Math.round(entry.search_count))
        : 0;
    const source = entry.source === 'trending' ? 'trending' : 'curated';
    out.push({ query, searchCount, source });
  }
  return out;
}

export function resolveHotSearchDisplayList(
  remoteItems: readonly HotSearchKeyword[],
  limit: number = 8,
  locale: AppLocale = 'zh-CN',
): HotSearchKeyword[] {
  const cap = Math.max(1, Math.min(20, Math.round(limit)));
  const out: HotSearchKeyword[] = [];
  const seen = new Set<string>();
  for (const item of remoteItems) {
    if (out.length >= cap) break;
    const query = normalizeTemplateSearchQuery(item.query);
    if (!query) continue;
    const key = query.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...item, query });
  }
  for (const curated of getCuratedHotSearchKeywords(locale)) {
    if (out.length >= cap) break;
    const key = curated.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ query: curated, searchCount: 0, source: 'curated' });
  }
  return out;
}
