import type { DataMode } from '@/config/env';
import { normalizeExploreTags } from './recommendation-taxonomy';
import type { MotionMode } from './types';

export const TEMPLATE_FAVORITES_SCHEMA_VERSION = 1;
export const MAX_FAVORITE_TEMPLATES = 200;
export const FAVORITE_TEMPLATE_FEED_CATEGORY_ID = 'favorites';

export interface FavoriteTemplateRecord {
  id: string;
  title: string;
  duration: number;
  coverAsset?: string;
  remoteVideoUrl?: string;
  width?: number;
  height?: number;
  fps?: number;
  category?: string;
  tags?: string[];
  actionType?: string;
  aestheticStyle?: string;
  useCases?: string[];
  savedAt: number;
}

export interface FavoriteTemplateInput {
  id: string;
  title: string;
  duration: number;
  coverAsset?: string | number;
  remoteVideoUrl?: string;
  width?: number;
  height?: number;
  fps?: number;
  category?: string;
  tags?: string[];
  actionType?: string;
  aestheticStyle?: string;
  useCases?: string[];
  mode?: MotionMode;
}

function normalizeHttpsUrl(raw: unknown, apiBaseUrl?: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const candidate =
    trimmed.startsWith('/') && apiBaseUrl ? `${apiBaseUrl.trim().replace(/\/+$/, '')}${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '') {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function normalizeTimestampMs(raw: unknown, fallbackMs: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed);
    }
  }
  return fallbackMs;
}

function sortAndCapFavorites(items: readonly FavoriteTemplateRecord[]): FavoriteTemplateRecord[] {
  const byId = new Map<string, FavoriteTemplateRecord>();
  for (const item of items) {
    const existing = byId.get(item.id);
    if (!existing || item.savedAt >= existing.savedAt) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX_FAVORITE_TEMPLATES);
}

/**
 * Builds a serializable favorite template record, retaining only safe HTTPS media URLs
 * and stripping numeric local bundle IDs so snapshots stay valid across app rebuilds.
 */
export function buildFavoriteTemplateRecord(
  template: FavoriteTemplateInput,
  savedAt: number = Date.now(),
): FavoriteTemplateRecord | null {
  if (!template || typeof template !== 'object') return null;
  const id = typeof template.id === 'string' ? template.id.trim() : '';
  const title = typeof template.title === 'string' ? template.title.trim() : '';
  const duration =
    typeof template.duration === 'number' && Number.isFinite(template.duration) && template.duration > 0
      ? Math.round(template.duration)
      : 0;
  if (!id || !title || duration <= 0) return null;

  const coverAsset = normalizeHttpsUrl(template.coverAsset);
  const remoteVideoUrl = normalizeHttpsUrl(template.remoteVideoUrl);
  const category = typeof template.category === 'string' && template.category.trim() ? template.category.trim() : undefined;
  const tags = normalizeExploreTags(template.tags);
  const useCases = normalizeExploreTags(template.useCases);
  const actionType =
    typeof template.actionType === 'string' && template.actionType.trim()
      ? template.actionType.trim().toLowerCase()
      : undefined;
  const aestheticStyle =
    typeof template.aestheticStyle === 'string' && template.aestheticStyle.trim()
      ? template.aestheticStyle.trim().toLowerCase()
      : undefined;

  return {
    id,
    title,
    duration,
    ...(coverAsset ? { coverAsset } : {}),
    ...(remoteVideoUrl ? { remoteVideoUrl } : {}),
    ...(typeof template.width === 'number' && Number.isFinite(template.width) && template.width > 0
      ? { width: Math.round(template.width) }
      : {}),
    ...(typeof template.height === 'number' && Number.isFinite(template.height) && template.height > 0
      ? { height: Math.round(template.height) }
      : {}),
    ...(typeof template.fps === 'number' && Number.isFinite(template.fps) && template.fps > 0
      ? { fps: Math.round(template.fps) }
      : {}),
    ...(category ? { category } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(actionType ? { actionType } : {}),
    ...(aestheticStyle ? { aestheticStyle } : {}),
    ...(useCases.length > 0 ? { useCases } : {}),
    savedAt: normalizeTimestampMs(savedAt, Date.now()),
  };
}

export function parseStoredTemplateFavorites(raw: string | null | undefined): FavoriteTemplateRecord[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    const rawItems = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
        ? ((parsed as { items: unknown[] }).items)
        : [];
    const normalized: FavoriteTemplateRecord[] = [];
    for (const entry of rawItems) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const obj = entry as Record<string, unknown>;
      const record = buildFavoriteTemplateRecord(
        {
          id: typeof obj.id === 'string' ? obj.id : '',
          title: typeof obj.title === 'string' ? obj.title : '',
          duration: typeof obj.duration === 'number' ? obj.duration : 0,
          coverAsset: typeof obj.coverAsset === 'string' ? obj.coverAsset : undefined,
          remoteVideoUrl: typeof obj.remoteVideoUrl === 'string' ? obj.remoteVideoUrl : undefined,
          width: typeof obj.width === 'number' ? obj.width : undefined,
          height: typeof obj.height === 'number' ? obj.height : undefined,
          fps: typeof obj.fps === 'number' ? obj.fps : undefined,
          category: typeof obj.category === 'string' ? obj.category : undefined,
          tags: Array.isArray(obj.tags) ? (obj.tags as string[]) : undefined,
          actionType: typeof obj.actionType === 'string' ? obj.actionType : undefined,
          aestheticStyle: typeof obj.aestheticStyle === 'string' ? obj.aestheticStyle : undefined,
          useCases: Array.isArray(obj.useCases) ? (obj.useCases as string[]) : undefined,
        },
        normalizeTimestampMs(obj.savedAt, Date.now()),
      );
      if (record) {
        normalized.push(record);
      }
    }
    return sortAndCapFavorites(normalized);
  } catch {
    return [];
  }
}

export function serializeStoredTemplateFavorites(items: readonly FavoriteTemplateRecord[]): string {
  return JSON.stringify({
    version: TEMPLATE_FAVORITES_SCHEMA_VERSION,
    items: sortAndCapFavorites(items),
  });
}

export function toggleFavoriteTemplateList(
  current: readonly FavoriteTemplateRecord[],
  template: FavoriteTemplateInput,
  nowMs: number = Date.now(),
): { next: FavoriteTemplateRecord[]; favorited: boolean; record: FavoriteTemplateRecord | null } {
  const id = typeof template?.id === 'string' ? template.id.trim() : '';
  if (!id) {
    return { next: [...current], favorited: false, record: null };
  }
  const exists = current.some((item) => item.id === id);
  if (exists) {
    return {
      next: current.filter((item) => item.id !== id),
      favorited: false,
      record: null,
    };
  }
  const record = buildFavoriteTemplateRecord(template, nowMs);
  if (!record) {
    return { next: [...current], favorited: false, record: null };
  }
  return {
    next: sortAndCapFavorites([record, ...current]),
    favorited: true,
    record,
  };
}

export function mergeFavoriteTemplateLists(
  local: readonly FavoriteTemplateRecord[],
  remote: readonly FavoriteTemplateRecord[],
): FavoriteTemplateRecord[] {
  const byId = new Map<string, FavoriteTemplateRecord>();
  for (const item of [...local, ...remote]) {
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    const winner = item.savedAt >= existing.savedAt ? item : existing;
    const other = winner === item ? existing : item;
    byId.set(item.id, {
      ...winner,
      ...(!winner.coverAsset && other.coverAsset ? { coverAsset: other.coverAsset } : {}),
      ...(!winner.remoteVideoUrl && other.remoteVideoUrl ? { remoteVideoUrl: other.remoteVideoUrl } : {}),
    });
  }
  return sortAndCapFavorites(Array.from(byId.values()));
}

export function parseGatewayFavoritesResponse(
  dto: unknown,
  apiBaseUrl: string,
): FavoriteTemplateRecord[] {
  if (!dto || typeof dto !== 'object' || Array.isArray(dto)) return [];
  const rawItems = (dto as { items?: unknown }).items;
  if (!Array.isArray(rawItems)) return [];

  const now = Date.now();
  const parsed: FavoriteTemplateRecord[] = [];
  for (let idx = 0; idx < rawItems.length; idx += 1) {
    const entry = rawItems[idx];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const meta =
      obj.videoMetadata && typeof obj.videoMetadata === 'object'
        ? (obj.videoMetadata as Record<string, unknown>)
        : undefined;
    const durationRaw =
      meta?.video_duration ?? meta?.duration ?? obj.durationSec ?? obj.duration;
    const coverAsset = normalizeHttpsUrl(obj.thumbPath ?? obj.coverAsset, apiBaseUrl);
    const remoteVideoUrl = normalizeHttpsUrl(obj.videoUrl ?? obj.remoteVideoUrl, apiBaseUrl);
    const savedAt = normalizeTimestampMs(obj.saved_at ?? obj.savedAt, now - idx);

    const record = buildFavoriteTemplateRecord(
      {
        id: typeof obj.id === 'string' ? obj.id : '',
        title: typeof obj.title === 'string' ? obj.title : '',
        duration: typeof durationRaw === 'number' ? durationRaw : 0,
        coverAsset,
        remoteVideoUrl,
        width:
          typeof meta?.width === 'number'
            ? meta.width
            : typeof obj.width === 'number'
              ? obj.width
              : undefined,
        height:
          typeof meta?.height === 'number'
            ? meta.height
            : typeof obj.height === 'number'
              ? obj.height
              : undefined,
        fps:
          typeof meta?.frame_rate === 'number'
            ? meta.frame_rate
            : typeof obj.fps === 'number'
              ? obj.fps
              : undefined,
        category: typeof obj.category === 'string' ? obj.category : undefined,
        tags: Array.isArray(obj.tags) ? (obj.tags as string[]) : undefined,
        actionType: typeof obj.actionType === 'string' ? obj.actionType : undefined,
        aestheticStyle: typeof obj.aestheticStyle === 'string' ? obj.aestheticStyle : undefined,
        useCases: Array.isArray(obj.useCases) ? (obj.useCases as string[]) : undefined,
      },
      savedAt,
    );
    if (record) {
      parsed.push(record);
    }
  }
  return sortAndCapFavorites(parsed);
}

/**
 * Resolves saved favorite records against the active catalog in `savedAt` descending order.
 * In Live mode, records outside the current page remain renderable when both HTTPS media URLs exist.
 */
export function resolveFavoriteCatalogTemplates<
  T extends FavoriteTemplateInput & { coverAsset: string | number },
>(
  favorites: readonly FavoriteTemplateRecord[],
  catalog: readonly T[],
  dataMode: DataMode,
): T[] {
  if (favorites.length === 0) return [];
  const catalogById = new Map<string, T>();
  for (const item of catalog) {
    if (!catalogById.has(item.id)) {
      catalogById.set(item.id, item);
    }
  }
  const ordered = sortAndCapFavorites(favorites);
  const resolved: T[] = [];
  for (const fav of ordered) {
    const matched = catalogById.get(fav.id);
    if (matched) {
      resolved.push(matched);
      continue;
    }
    if (dataMode === 'live' && fav.coverAsset && fav.remoteVideoUrl) {
      resolved.push({
        id: fav.id,
        title: fav.title,
        duration: fav.duration,
        coverAsset: fav.coverAsset,
        remoteVideoUrl: fav.remoteVideoUrl,
        mode: 'motion',
        ...(fav.width ? { width: fav.width } : {}),
        ...(fav.height ? { height: fav.height } : {}),
        ...(fav.fps ? { fps: fav.fps } : {}),
        ...(fav.category ? { category: fav.category } : {}),
        ...(fav.tags ? { tags: fav.tags } : {}),
        ...(fav.actionType ? { actionType: fav.actionType } : {}),
        ...(fav.aestheticStyle ? { aestheticStyle: fav.aestheticStyle } : {}),
        ...(fav.useCases ? { useCases: fav.useCases } : {}),
      } as T);
    }
  }
  return resolved;
}
