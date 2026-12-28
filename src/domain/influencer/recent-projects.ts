import type { DataMode } from '@/config/env';
import type { AppLocale } from './app-edition';
import { MAX_VIDEO_SECONDS, MIN_VIDEO_SECONDS } from './pricing';

export type ReferencePickerPrimaryTab = 'album' | 'templates' | 'link';

export const REFERENCE_PICKER_PRIMARY_TABS: readonly {
  id: ReferencePickerPrimaryTab;
  label: string;
}[] = [
  { id: 'album', label: '相册' },
  { id: 'templates', label: '模板推荐' },
  { id: 'link', label: '链接导入' },
];

export function getReferencePickerPrimaryTabLabel(
  id: ReferencePickerPrimaryTab,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale === 'en') {
    switch (id) {
      case 'album':
        return 'Photos';
      case 'templates':
        return 'Templates';
      case 'link':
        return 'Link';
    }
  }
  return REFERENCE_PICKER_PRIMARY_TABS.find((item) => item.id === id)?.label ?? id;
}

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
  locale: AppLocale = 'zh-CN',
): RecentVideoEligibility {
  const isEn = locale === 'en';
  if (durationSec == null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return { eligible: true };
  }
  if (durationSec < MIN_VIDEO_SECONDS) {
    return {
      eligible: false,
      reason: isEn
        ? 'Reference video must be at least 4 seconds long'
        : '参考视频时长不能少于 4 秒',
    };
  }
  if (durationSec > MAX_VIDEO_SECONDS) {
    if (dataMode === 'live') {
      return {
        eligible: false,
        reason: isEn
          ? 'Trim the video to 4 to 30 seconds in Photos first'
          : 'Live 模式请先在系统相册将视频裁剪至 4 至 30 秒',
      };
    }
    return {
      eligible: true,
      needsMockTrimNotice: true,
    };
  }
  return { eligible: true };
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
 * Builds sorted album media items without leaking mock fixtures into Live mode.
 */
export function buildRecentProjectItems(params: {
  albumVideos: readonly AlbumVideoSummary[];
  dataMode: DataMode;
  demoVideos?: readonly DemoVideoCandidate[];
  locale?: AppLocale;
}): RecentProjectItem[] {
  const isEn = params.locale === 'en';
  const albumEntries: RecentProjectItem[] =
    params.albumVideos.length > 0
      ? params.albumVideos.map((album) => ({
          key: `album:${album.id}`,
          kind: 'album',
          album,
          durationSec: album.durationSec,
          sortTimeMs: album.createdAtMs,
          title: album.fileName?.trim() || (isEn ? 'Album Video' : '相册视频'),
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

  return stableSortByTimeDesc(albumEntries);
}

/**
 * Formats the bottom summary label for the reference video picker footer.
 */
export function resolveReferencePickerFooterSummary(params: {
  primaryTab: ReferencePickerPrimaryTab;
  hasSelection: boolean;
  selectedDurationLabel: string;
  selectedTitle?: string | null;
  locale?: AppLocale;
}): string {
  const isEn = params.locale === 'en';
  if (!params.hasSelection) {
    if (isEn) {
      return params.primaryTab === 'templates'
        ? 'Select a template as reference'
        : 'Select a 4 to 30s video';
    }
    return params.primaryTab === 'templates'
      ? '选择推荐模板作为参考视频'
      : '选择 4 至 30 秒参考视频';
  }
  const durSuffix = params.selectedDurationLabel ? ` ${params.selectedDurationLabel}` : '';
  if (params.primaryTab === 'templates') {
    const title = params.selectedTitle?.trim();
    if (isEn) {
      return title ? `Selected ${title}${durSuffix}` : `1 template selected${durSuffix}`;
    }
    return title ? `已选 ${title}${durSuffix}` : `已选 1 个模板${durSuffix}`;
  }
  return isEn ? `1 video selected${durSuffix}` : `已选 1 个视频${durSuffix}`;
}

/**
 * Determines whether `/remake` should automatically open the reference-video picker on focus.
 */
export function shouldAutoOpenRecentProjectPicker(params: {
  focused: boolean;
  remakeAutoOpenPicker: boolean;
}): boolean {
  return Boolean(params.focused && params.remakeAutoOpenPicker);
}
