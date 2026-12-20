import type { DataMode } from '@/config/env';
import { isLocalImportedTask } from './local-works';
import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS } from './pricing';
import type { InfluencerTask, MediaVideoMeta } from './types';
import { isUpscalableVideoTask, isVideoTaskKind } from './upscale';

export type ReferencePickerPrimaryTab = 'recent' | 'templates';

export const REFERENCE_PICKER_PRIMARY_TABS: readonly {
  id: ReferencePickerPrimaryTab;
  label: string;
}[] = [
  { id: 'recent', label: '最近项目' },
  { id: 'templates', label: '模板推荐' },
];

export type RecentProjectTab = 'all' | 'album' | 'works' | 'link';

export const RECENT_PROJECT_TABS: readonly { id: RecentProjectTab; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'album', label: '相册' },
  { id: 'works', label: '作品' },
  { id: 'link', label: '链接导入' },
];

export interface AlbumVideoSummary {
  id: string;
  thumbnailUri: string;
  fileName: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  createdAtMs: number;
}

export interface DemoVideoCandidate {
  id: string;
  title: string;
  durationSec: number;
  coverAsset: number;
}

export type RecentProjectItem =
  | {
      key: string;
      kind: 'album';
      album: AlbumVideoSummary;
      durationSec: number | null;
      sortTimeMs: number;
      title: string;
    }
  | {
      key: string;
      kind: 'work';
      task: InfluencerTask;
      durationSec: number | null;
      sortTimeMs: number;
      title: string;
    }
  | {
      key: string;
      kind: 'demo';
      demo: DemoVideoCandidate;
      durationSec: number;
      sortTimeMs: number;
      title: string;
    };

export interface RecentVideoEligibility {
  eligible: boolean;
  reason?: string;
  needsMockTrimNotice?: boolean;
}

/**
 * Normalizes expo-media-library `next` API video duration (milliseconds) to whole seconds.
 */
export function normalizeMediaLibraryDurationSec(
  rawDurationMs: number | null | undefined,
): number | null {
  if (rawDurationMs == null || !Number.isFinite(rawDurationMs) || rawDurationMs <= 0) {
    return null;
  }
  return Math.max(1, Math.round(rawDurationMs / 1000));
}

/**
 * Normalizes epoch timestamps (seconds or milliseconds) to milliseconds.
 */
export function normalizeEpochMs(rawTs: number | null | undefined): number {
  if (rawTs == null || !Number.isFinite(rawTs) || rawTs <= 0) {
    return 0;
  }
  return rawTs < 1e11 ? Math.round(rawTs * 1000) : Math.round(rawTs);
}

/**
 * Formats seconds as `mm:ss` for media picker thumbnails, returning empty string when unknown.
 */
export function formatPickerDuration(durationSec: number | null | undefined): string {
  if (durationSec == null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return '';
  }
  const total = Math.max(1, Math.round(durationSec));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Checks whether a candidate video duration is eligible for remake in the current mode.
 */
export function evaluateRecentVideoEligibility(
  durationSec: number | null | undefined,
  dataMode: DataMode,
): RecentVideoEligibility {
  if (durationSec == null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return { eligible: true };
  }
  if (durationSec < MIN_VIDEO_SECONDS) {
    return {
      eligible: false,
      reason: '参考视频时长不能少于 4 秒',
    };
  }
  if (durationSec > MAX_VIDEO_SECONDS) {
    if (dataMode === 'live') {
      return {
        eligible: false,
        reason: 'Live 模式请先在系统相册将视频裁剪至 4 至 30 秒',
      };
    }
    return {
      eligible: true,
      needsMockTrimNotice: true,
    };
  }
  return { eligible: true };
}

/**
 * Checks whether a work task is a completed video usable as a remake reference video.
 */
export function isRemakeEligibleWorkVideo(
  task:
    | Pick<InfluencerTask, 'task_id' | 'kind' | 'status' | 'video_uri' | 'storage_origin'>
    | null
    | undefined,
  dataMode: DataMode,
): boolean {
  if (!task || !isVideoTaskKind(task.kind) || task.status !== 'succeeded') {
    return false;
  }
  if (!task.task_id?.trim()) return false;
  if (isLocalImportedTask(task)) {
    if (dataMode === 'live') {
      const raw = typeof task.video_uri === 'string' ? task.video_uri.trim() : '';
      return raw.length > 0 && /^(?:file:\/\/|https?:\/\/|blob:)/i.test(raw);
    }
    return true;
  }
  return isUpscalableVideoTask(task, dataMode);
}

/**
 * Selects completed video works usable as remake reference videos.
 */
export function selectEligibleWorkVideos(
  works: readonly InfluencerTask[],
  dataMode: DataMode,
): InfluencerTask[] {
  return works.filter((task) => isRemakeEligibleWorkVideo(task, dataMode));
}

/**
 * Clamps duration to `MAX_VIDEO_SECONDS` when Mock mode allows selecting a >30s work video.
 */
export function normalizeRecentSelectedWorkVideo(
  video: MediaVideoMeta,
  eligibility: RecentVideoEligibility,
): MediaVideoMeta {
  if (!eligibility.needsMockTrimNotice) {
    return video;
  }
  return {
    ...video,
    durationSec: Math.min(video.durationSec, MAX_VIDEO_SECONDS),
  };
}

function stableSortByTimeDesc(items: readonly RecentProjectItem[]): RecentProjectItem[] {
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      if (a.item.sortTimeMs !== b.item.sortTimeMs) {
        return b.item.sortTimeMs - a.item.sortTimeMs;
      }
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

/**
 * Builds sorted media items for `全部`, `相册`, and `作品` tabs without leaking mock fixtures into Live mode.
 */
export function buildRecentProjectItems(params: {
  tab: Exclude<RecentProjectTab, 'link'>;
  albumVideos: readonly AlbumVideoSummary[];
  works: readonly InfluencerTask[];
  dataMode: DataMode;
  demoVideos?: readonly DemoVideoCandidate[];
}): RecentProjectItem[] {
  const albumEntries: RecentProjectItem[] =
    params.albumVideos.length > 0
      ? params.albumVideos.map((album) => ({
          key: `album:${album.id}`,
          kind: 'album',
          album,
          durationSec: album.durationSec,
          sortTimeMs: album.createdAtMs,
          title: album.fileName?.trim() || '相册视频',
        }))
      : params.dataMode === 'mock' && params.demoVideos?.length
        ? params.demoVideos.map((demo) => ({
            key: `demo:${demo.id}`,
            kind: 'demo',
            demo,
            durationSec: demo.durationSec,
            sortTimeMs: 0,
            title: demo.title,
          }))
        : [];

  const workEntries: RecentProjectItem[] = selectEligibleWorkVideos(
    params.works,
    params.dataMode,
  ).map((task) => ({
    key: `work:${task.task_id}`,
    kind: 'work',
    task,
    durationSec: task.duration_sec ?? null,
    sortTimeMs: normalizeEpochMs(task.finished_at ?? task.created_at),
    title: task.title,
  }));

  if (params.tab === 'album') {
    return stableSortByTimeDesc(albumEntries);
  }
  if (params.tab === 'works') {
    return stableSortByTimeDesc(workEntries);
  }
  return stableSortByTimeDesc([...albumEntries, ...workEntries]);
}

/**
 * Formats the bottom summary label for the reference video picker footer.
 */
export function resolveReferencePickerFooterSummary(params: {
  primaryTab: ReferencePickerPrimaryTab;
  hasSelection: boolean;
  selectedDurationLabel: string;
  selectedTitle?: string | null;
}): string {
  if (!params.hasSelection) {
    return params.primaryTab === 'templates'
      ? '选择推荐模板作为参考视频'
      : '选择 4 至 30 秒参考视频';
  }
  const durSuffix = params.selectedDurationLabel ? ` ${params.selectedDurationLabel}` : '';
  if (params.primaryTab === 'templates') {
    const title = params.selectedTitle?.trim();
    return title ? `已选 ${title}${durSuffix}` : `已选 1 个模板${durSuffix}`;
  }
  return `已选 1 个视频${durSuffix}`;
}

/**
 * Determines whether `/remake` should automatically open the `最近项目` picker on focus.
 */
export function shouldAutoOpenRecentProjectPicker(params: {
  focused: boolean;
  remakeAutoOpenPicker: boolean;
}): boolean {
  return Boolean(params.focused && params.remakeAutoOpenPicker);
}
