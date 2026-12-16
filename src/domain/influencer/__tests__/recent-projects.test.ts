import { describe, expect, it } from 'bun:test';
import {
  RECENT_PROJECT_TABS,
  buildRecentProjectItems,
  evaluateRecentVideoEligibility,
  formatPickerDuration,
  normalizeEpochMs,
  normalizeMediaLibraryDurationSec,
  shouldAutoOpenRecentProjectPicker,
  type AlbumVideoSummary,
  type DemoVideoCandidate,
} from '../recent-projects';
import type { InfluencerTask } from '../types';

const bunFile = (
  globalThis as unknown as {
    Bun: { file: (u: URL) => { text: () => Promise<string> } };
  }
).Bun.file;

function readRepoText(relPath: string): Promise<string> {
  return bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
}

describe('recent-projects domain rules', () => {
  it('exposes the 4 category tabs in expected order', () => {
    expect(RECENT_PROJECT_TABS).toEqual([
      { id: 'all', label: '全部' },
      { id: 'album', label: '相册' },
      { id: 'works', label: '作品' },
      { id: 'link', label: '链接导入' },
    ]);
  });

  it('normalizes expo-media-library millisecond durations to whole seconds', () => {
    expect(normalizeMediaLibraryDurationSec(12_000)).toBe(12);
    expect(normalizeMediaLibraryDurationSec(12_600)).toBe(13);
    expect(normalizeMediaLibraryDurationSec(300)).toBe(1);
    expect(normalizeMediaLibraryDurationSec(0)).toBeNull();
    expect(normalizeMediaLibraryDurationSec(-1500)).toBeNull();
    expect(normalizeMediaLibraryDurationSec(null)).toBeNull();
    expect(normalizeMediaLibraryDurationSec(undefined)).toBeNull();
    expect(normalizeMediaLibraryDurationSec(Number.NaN)).toBeNull();
  });

  it('normalizes epoch timestamps in seconds or milliseconds', () => {
    expect(normalizeEpochMs(1_765_000_000)).toBe(1_765_000_000_000);
    expect(normalizeEpochMs(1_765_000_000_123)).toBe(1_765_000_000_123);
    expect(normalizeEpochMs(0)).toBe(0);
    expect(normalizeEpochMs(-5)).toBe(0);
    expect(normalizeEpochMs(null)).toBe(0);
    expect(normalizeEpochMs(undefined)).toBe(0);
    expect(normalizeEpochMs(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('formats picker durations as mm:ss and hides unknown durations', () => {
    expect(formatPickerDuration(12)).toBe('00:12');
    expect(formatPickerDuration(81)).toBe('01:21');
    expect(formatPickerDuration(336)).toBe('05:36');
    expect(formatPickerDuration(0.4)).toBe('00:01');
    expect(formatPickerDuration(0)).toBe('');
    expect(formatPickerDuration(-3)).toBe('');
    expect(formatPickerDuration(null)).toBe('');
    expect(formatPickerDuration(undefined)).toBe('');
  });

  it('evaluates video eligibility across Mock and Live modes', () => {
    expect(evaluateRecentVideoEligibility(null, 'live')).toEqual({ eligible: true });
    expect(evaluateRecentVideoEligibility(undefined, 'mock')).toEqual({ eligible: true });

    expect(evaluateRecentVideoEligibility(3, 'mock')).toEqual({
      eligible: false,
      reason: '参考视频时长不能少于 4 秒',
    });
    expect(evaluateRecentVideoEligibility(3, 'live')).toEqual({
      eligible: false,
      reason: '参考视频时长不能少于 4 秒',
    });

    expect(evaluateRecentVideoEligibility(4, 'live')).toEqual({ eligible: true });
    expect(evaluateRecentVideoEligibility(30, 'live')).toEqual({ eligible: true });

    expect(evaluateRecentVideoEligibility(45, 'live')).toEqual({
      eligible: false,
      reason: 'Live 模式请先在系统相册将视频裁剪至 4 至 30 秒',
    });
    expect(evaluateRecentVideoEligibility(45, 'mock')).toEqual({
      eligible: true,
      needsMockTrimNotice: true,
    });
  });

  it('merges album and completed video works newest-first and enforces Mock vs Live isolation', () => {
    const albumVideos: AlbumVideoSummary[] = [
      {
        id: 'ph://older',
        thumbnailUri: 'ph://older',
        fileName: 'older.mp4',
        durationSec: 12,
        width: 1080,
        height: 1920,
        createdAtMs: 1_765_000_100_000,
      },
      {
        id: 'ph://newer',
        thumbnailUri: 'ph://newer',
        fileName: 'newer.mp4',
        durationSec: 18,
        width: 1080,
        height: 1920,
        createdAtMs: 1_765_000_300_000,
      },
    ];

    const works: InfluencerTask[] = [
      {
        task_id: 'w_running',
        kind: 'video',
        status: 'running',
        progress: 50,
        title: '进行中视频',
        duration_sec: 10,
        video_uri: 'https://cdn.example.com/running.mp4',
        created_at: 1_765_000_500,
      },
      {
        task_id: 'w_failed',
        kind: 'video',
        status: 'failed',
        progress: 0,
        title: '失败视频',
        duration_sec: 10,
        video_uri: 'https://cdn.example.com/failed.mp4',
        created_at: 1_765_000_500,
      },
      {
        task_id: 'w_char',
        kind: 'character',
        status: 'succeeded',
        progress: 100,
        title: '形象作品',
        image_uri: 'https://cdn.example.com/char.png',
        created_at: 1_765_000_500,
      },
      {
        task_id: 'w_done_no_url',
        kind: 'video',
        status: 'succeeded',
        progress: 100,
        title: '缺少链接的成片',
        duration_sec: 12,
        created_at: 1_765_000_400,
      },
      {
        task_id: 'w_done_ok',
        kind: 'video',
        status: 'succeeded',
        progress: 100,
        title: '已完成视频',
        duration_sec: 15,
        video_uri: 'https://cdn.example.com/done.mp4',
        finished_at: 1_765_000_200,
      },
    ];

    const demos: DemoVideoCandidate[] = [
      { id: 'demo_0', title: '演示视频', durationSec: 12, coverAsset: 101 },
    ];

    // Live mode: merges album + eligible works (excludes running/failed/character/url-less works)
    const liveAll = buildRecentProjectItems({
      tab: 'all',
      albumVideos,
      works,
      dataMode: 'live',
      demoVideos: demos,
    });
    expect(liveAll.map((x) => x.key)).toEqual([
      'album:ph://newer',
      'work:w_done_ok',
      'album:ph://older',
    ]);

    const liveWorks = buildRecentProjectItems({
      tab: 'works',
      albumVideos,
      works,
      dataMode: 'live',
      demoVideos: demos,
    });
    expect(liveWorks.map((x) => x.key)).toEqual(['work:w_done_ok']);

    const liveAlbum = buildRecentProjectItems({
      tab: 'album',
      albumVideos,
      works,
      dataMode: 'live',
      demoVideos: demos,
    });
    expect(liveAlbum.map((x) => x.key)).toEqual(['album:ph://newer', 'album:ph://older']);

    // Live mode NEVER fabricates demo items when album is empty
    const liveEmptyAlbum = buildRecentProjectItems({
      tab: 'album',
      albumVideos: [],
      works,
      dataMode: 'live',
      demoVideos: demos,
    });
    expect(liveEmptyAlbum).toEqual([]);

    // Mock mode falls back to demo videos when album is empty
    const mockEmptyAlbum = buildRecentProjectItems({
      tab: 'album',
      albumVideos: [],
      works,
      dataMode: 'mock',
      demoVideos: demos,
    });
    expect(mockEmptyAlbum.map((x) => x.key)).toEqual(['demo:demo_0']);

    // Mock mode prefers real album videos when available instead of demo fallback
    const mockRealAlbum = buildRecentProjectItems({
      tab: 'album',
      albumVideos,
      works,
      dataMode: 'mock',
      demoVideos: demos,
    });
    expect(mockRealAlbum.map((x) => x.key)).toEqual(['album:ph://newer', 'album:ph://older']);

    // Mock mode allows mock works without HTTP video_uri
    const mockWorks = buildRecentProjectItems({
      tab: 'works',
      albumVideos: [],
      works,
      dataMode: 'mock',
      demoVideos: demos,
    });
    expect(mockWorks.map((x) => x.key)).toEqual(['work:w_done_no_url', 'work:w_done_ok']);
  });

  it('determines auto-open picker eligibility strictly from focus + store flag', () => {
    expect(shouldAutoOpenRecentProjectPicker({ focused: true, remakeAutoOpenPicker: true })).toBe(
      true,
    );
    expect(shouldAutoOpenRecentProjectPicker({ focused: false, remakeAutoOpenPicker: true })).toBe(
      false,
    );
    expect(shouldAutoOpenRecentProjectPicker({ focused: true, remakeAutoOpenPicker: false })).toBe(
      false,
    );
  });
});

describe('recent project picker architectural and UI contracts', () => {
  it('wires remakeAutoOpenPicker into workbench-store and app/remake.tsx without flash', async () => {
    const [storeSrc, remakeSrc] = await Promise.all([
      readRepoText('src/stores/workbench-store.ts'),
      readRepoText('app/remake.tsx'),
    ]);

    expect(storeSrc).toContain('openVideoPicker?: boolean;');
    expect(storeSrc).toContain('remakeAutoOpenPicker: opts.openVideoPicker ?? !opts.video');
    expect(storeSrc).toContain('clearRemakeAutoOpenPicker()');

    expect(remakeSrc).toContain(
      'shouldAutoOpenRecentProjectPicker({ focused, remakeAutoOpenPicker })',
    );
    expect(remakeSrc).toContain('clearRemakeAutoOpenPicker()');
    expect(remakeSrc).toContain('!isRecentPickerVisible');
    expect(remakeSrc).toContain('<RecentProjectPickerSheet');
    expect(remakeSrc).toContain("openRecentProjectPicker('all')");
  });

  it('enforces overlay presentation, tabs, typography, touch targets, and neutral link rules in RecentProjectPickerSheet', async () => {
    const sheetSrc = await readRepoText('src/components/remake/RecentProjectPickerSheet.tsx');

    expect(sheetSrc).toContain('最新项目');
    expect(sheetSrc).toContain('RECENT_PROJECT_TABS');
    expect(sheetSrc).toContain('StyleSheet.absoluteFill');
    expect(sheetSrc).not.toContain('<Modal');
    expect(sheetSrc).toContain('TOUCH_TARGET_MIN');
    expect(sheetSrc).toContain('insets.bottom');
    expect(sheetSrc).toContain('accessibilityRole="checkbox"');
    expect(sheetSrc).toContain('支持链接导入');
    expect(sheetSrc).toContain('我已获得使用该链接内容的必要授权，且依法有权对其进行使用。');
    expect(sheetSrc).toContain('选择 4 至 30 秒参考视频');
    expect(sheetSrc).toContain('label="下一步"');
    expect(sheetSrc).toContain('label="导入"');
    expect(sheetSrc).toMatch(/linkInput:\s*\{[\s\S]*?fontSize:\s*16/);

    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');
    expect(sheetSrc).not.toMatch(/无水印|视频提取|链接提取|抖音|小红书|视频号|TikTok|B站|快手/);

    const fontMatches = sheetSrc.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g);
    for (const match of fontMatches) {
      expect(Number(match[1])).toBeGreaterThanOrEqual(12);
    }
  });
});
