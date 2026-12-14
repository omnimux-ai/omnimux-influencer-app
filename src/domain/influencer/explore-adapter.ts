import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS } from './pricing';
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
  description?: string;
  prompt?: string;
  mode: string;
  videoUrl: string;
  thumbPath: string;
  thumbKey?: string;
  durationSec: number;
  category?: string;
  tags?: string[];
  videoMetadata?: GatewayExploreVideoMetadata;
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
  duration: number;
  coverAsset: string | number;
  remoteVideoUrl?: string;
  width?: number;
  height?: number;
  fps?: number;
  category?: string;
  mode?: MotionMode;
}

export interface ExploreCategoryOption {
  id: string;
  label: string;
}

export const EXPLORE_CATEGORY_ORDER = ['guofeng', 'gesture', 'jazz', 'kpop'] as const;

const EXPLORE_CATEGORY_LABELS: Record<string, string> = {
  all: '全部',
  guofeng: '国风',
  gesture: '手势舞',
  jazz: '爵士',
  kpop: '女团',
};

export function getExploreCategoryLabel(category: string): string {
  const key = category.trim();
  if (!key) return '';
  return EXPLORE_CATEGORY_LABELS[key] ?? key;
}

export interface ExploreAutoLoadState {
  focused: boolean;
  dataMode: 'mock' | 'live';
  exploreLoaded: boolean;
  loadingExplore: boolean;
  exploreError: boolean;
  templateCount: number;
}

export function shouldAutoLoadExplore(state: ExploreAutoLoadState): boolean {
  return (
    state.focused &&
    state.dataMode === 'live' &&
    !state.exploreLoaded &&
    !state.loadingExplore &&
    !state.exploreError &&
    state.templateCount === 0
  );
}

export function extractExploreCategories<T extends { category?: string }>(
  templates: T[],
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
    { id: 'all', label: getExploreCategoryLabel('all') },
    ...ordered.map((id) => ({ id, label: getExploreCategoryLabel(id) })),
  ];
}

export function filterTemplatesByCategory<T extends { category?: string }>(
  templates: T[],
  categoryId: string,
): T[] {
  const target = categoryId.trim();
  if (!target || target === 'all') return templates;
  return templates.filter((item) => (item.category ?? '').trim() === target);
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
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!id || !title || byId.has(id)) continue;
    if (item.mode !== 'motion') continue;

    const remoteVideoUrl = resolveHttpsMediaUrl(item.videoUrl, apiBaseUrl);
    const coverAsset = resolveHttpsMediaUrl(item.thumbPath, apiBaseUrl);
    const duration = resolveExploreDurationSec(item);
    if (!remoteVideoUrl || !coverAsset || duration === null) continue;

    const meta = item.videoMetadata;
    byId.set(id, {
      id,
      title,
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
    });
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
