import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS } from './pricing';
import type { MotionMode } from './types';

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
