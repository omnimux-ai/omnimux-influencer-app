import { describe, expect, it } from 'bun:test';
import { LOCAL_WORK_TASK_PREFIX, buildLocalImportedWorkTask } from '../local-works';
import {
  RECENT_PROJECT_TABS,
  REFERENCE_PICKER_PRIMARY_TABS,
  buildRecentProjectItems,
  evaluateRecentVideoEligibility,
  formatPickerDuration,
  isRemakeEligibleWorkVideo,
  normalizeEpochMs,
  normalizeMediaLibraryDurationSec,
  normalizeRecentSelectedWorkVideo,
  resolveReferencePickerFooterSummary,
  selectEligibleWorkVideos,
  shouldAutoOpenRecentProjectPicker,
  type AlbumVideoSummary,
  type DemoVideoCandidate,
} from '../recent-projects';
import type { InfluencerTask, MediaVideoMeta } from '../types';

const bunFile = (
  globalThis as unknown as {
    Bun: { file: (u: URL) => { text: () => Promise<string> } };
  }
).Bun.file;

function readRepoText(relPath: string): Promise<string> {
  return bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
}

describe('recent-projects domain rules', () => {
  it('exposes the 2 level-1 primary tabs and 4 recent category tabs in expected order', () => {
    expect(REFERENCE_PICKER_PRIMARY_TABS).toEqual([
      { id: 'recent', label: '最近项目' },
      { id: 'templates', label: '模板推荐' },
    ]);
    expect(RECENT_PROJECT_TABS).toEqual([
      { id: 'all', label: '全部' },
      { id: 'album', label: '相册' },
      { id: 'works', label: '作品' },
      { id: 'link', label: '链接导入' },
    ]);
  });

  it('formats picker footer summaries cleanly across recent and templates primary tabs', () => {
    expect(
      resolveReferencePickerFooterSummary({
        primaryTab: 'recent',
        hasSelection: false,
        selectedDurationLabel: '',
      }),
    ).toBe('选择 4 至 30 秒参考视频');
    expect(
      resolveReferencePickerFooterSummary({
        primaryTab: 'recent',
        hasSelection: true,
        selectedDurationLabel: '00:12',
      }),
    ).toBe('已选 1 个视频 00:12');
    expect(
      resolveReferencePickerFooterSummary({
        primaryTab: 'recent',
        hasSelection: true,
        selectedDurationLabel: '',
      }),
    ).toBe('已选 1 个视频');
    expect(
      resolveReferencePickerFooterSummary({
        primaryTab: 'templates',
        hasSelection: false,
        selectedDurationLabel: '',
      }),
    ).toBe('选择推荐模板作为参考视频');
    expect(
      resolveReferencePickerFooterSummary({
        primaryTab: 'templates',
        hasSelection: true,
        selectedDurationLabel: '00:15',
        selectedTitle: '韩系女团卡点热舞',
      }),
    ).toBe('已选 韩系女团卡点热舞 00:15');
    expect(
      resolveReferencePickerFooterSummary({
        primaryTab: 'templates',
        hasSelection: true,
        selectedDurationLabel: '00:12',
        selectedTitle: '   ',
      }),
    ).toBe('已选 1 个模板 00:12');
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

  it('includes locally imported album/link videos in both works and all tabs while enforcing Live/Mock rules', () => {
    const albumLocalVideo = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}album_1`,
      mediaType: 'video',
      importSource: 'album',
      title: '相册导入参考',
      videoUri: 'file:///Documents/starmiro-local-works/album_1.mp4',
      durationSec: 14,
      createdAt: 1_765_000_400_000,
    });
    const linkLocalVideo = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}link_1`,
      mediaType: 'video',
      importSource: 'link',
      title: '链接导入参考',
      videoUri: 'file:///Documents/starmiro-local-works/link_1.mp4',
      imageUri: 'file:///Documents/starmiro-local-works/link_1-cover.jpg',
      durationSec: 18,
      createdAt: 1_765_000_250_000,
    });
    const webHttpsLocalVideo = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}web_https`,
      mediaType: 'video',
      importSource: 'link',
      title: 'Web直链导入',
      videoUri: 'https://cdn.example.com/clip.mp4',
      durationSec: 12,
      createdAt: 1_765_000_220_000,
    });
    const webBlobLocalVideo = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}web_blob`,
      mediaType: 'video',
      importSource: 'album',
      title: 'Web相册导入',
      videoUri: 'blob:https://app.example.com/1234',
      durationSec: 10,
      createdAt: 1_765_000_210_000,
    });
    const mockOnlyLinkVideo = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}mock_link`,
      mediaType: 'video',
      importSource: 'link',
      title: '演示链接视频',
      videoUri: 'mock://local-import-douyin.mp4',
      imageUri: 102,
      durationSec: 15,
      createdAt: 1_765_000_350_000,
    });
    const localImage = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}img_1`,
      mediaType: 'image',
      importSource: 'album',
      title: '本地造型图',
      imageUri: 'file:///Documents/starmiro-local-works/img_1.jpg',
      createdAt: 1_765_000_450_000,
    });
    const missingUriLocalVideo: InfluencerTask = {
      ...albumLocalVideo,
      task_id: `${LOCAL_WORK_TASK_PREFIX}missing_uri`,
      video_uri: '   ',
    };
    const runningLocalVideo: InfluencerTask = {
      ...albumLocalVideo,
      task_id: `${LOCAL_WORK_TASK_PREFIX}running`,
      status: 'running',
    };
    const cloudVideo: InfluencerTask = {
      task_id: 'gw_vid_1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '云端视频',
      duration_sec: 11,
      video_uri: 'https://cdn.example.com/cloud.mp4',
      finished_at: 1_765_000_300,
    };

    const albumVideos: AlbumVideoSummary[] = [
      {
        id: 'ph://album_mid',
        thumbnailUri: 'ph://album_mid',
        fileName: 'album_mid.mp4',
        durationSec: 9,
        width: 1080,
        height: 1920,
        createdAtMs: 1_765_000_320_000,
      },
    ];

    const mixedWorks: InfluencerTask[] = [
      albumLocalVideo,
      linkLocalVideo,
      webHttpsLocalVideo,
      webBlobLocalVideo,
      mockOnlyLinkVideo,
      localImage,
      missingUriLocalVideo,
      runningLocalVideo,
      cloudVideo,
    ];

    expect(isRemakeEligibleWorkVideo(albumLocalVideo, 'live')).toBe(true);
    expect(isRemakeEligibleWorkVideo(linkLocalVideo, 'live')).toBe(true);
    expect(isRemakeEligibleWorkVideo(webHttpsLocalVideo, 'live')).toBe(true);
    expect(isRemakeEligibleWorkVideo(webBlobLocalVideo, 'live')).toBe(true);
    expect(isRemakeEligibleWorkVideo(mockOnlyLinkVideo, 'live')).toBe(false);
    expect(isRemakeEligibleWorkVideo(mockOnlyLinkVideo, 'mock')).toBe(true);
    expect(isRemakeEligibleWorkVideo(localImage, 'live')).toBe(false);
    expect(isRemakeEligibleWorkVideo(localImage, 'mock')).toBe(false);
    expect(isRemakeEligibleWorkVideo(missingUriLocalVideo, 'live')).toBe(false);
    expect(isRemakeEligibleWorkVideo(runningLocalVideo, 'live')).toBe(false);
    expect(isRemakeEligibleWorkVideo(runningLocalVideo, 'mock')).toBe(false);

    expect(selectEligibleWorkVideos(mixedWorks, 'live').map((t) => t.task_id)).toEqual([
      `${LOCAL_WORK_TASK_PREFIX}album_1`,
      `${LOCAL_WORK_TASK_PREFIX}link_1`,
      `${LOCAL_WORK_TASK_PREFIX}web_https`,
      `${LOCAL_WORK_TASK_PREFIX}web_blob`,
      'gw_vid_1',
    ]);

    const liveWorksTab = buildRecentProjectItems({
      tab: 'works',
      albumVideos,
      works: mixedWorks,
      dataMode: 'live',
    });
    expect(liveWorksTab.map((x) => x.key)).toEqual([
      `work:${LOCAL_WORK_TASK_PREFIX}album_1`,
      'work:gw_vid_1',
      `work:${LOCAL_WORK_TASK_PREFIX}link_1`,
      `work:${LOCAL_WORK_TASK_PREFIX}web_https`,
      `work:${LOCAL_WORK_TASK_PREFIX}web_blob`,
    ]);

    const liveAllTab = buildRecentProjectItems({
      tab: 'all',
      albumVideos,
      works: mixedWorks,
      dataMode: 'live',
    });
    expect(liveAllTab.map((x) => x.key)).toEqual([
      `work:${LOCAL_WORK_TASK_PREFIX}album_1`,
      'album:ph://album_mid',
      'work:gw_vid_1',
      `work:${LOCAL_WORK_TASK_PREFIX}link_1`,
      `work:${LOCAL_WORK_TASK_PREFIX}web_https`,
      `work:${LOCAL_WORK_TASK_PREFIX}web_blob`,
    ]);

    const mockWorksTab = buildRecentProjectItems({
      tab: 'works',
      albumVideos: [],
      works: [albumLocalVideo, mockOnlyLinkVideo, localImage],
      dataMode: 'mock',
    });
    expect(mockWorksTab.map((x) => x.key)).toEqual([
      `work:${LOCAL_WORK_TASK_PREFIX}album_1`,
      `work:${LOCAL_WORK_TASK_PREFIX}mock_link`,
    ]);

    const mockAllTab = buildRecentProjectItems({
      tab: 'all',
      albumVideos: [],
      works: [mockOnlyLinkVideo, localImage],
      dataMode: 'mock',
    });
    expect(mockAllTab.map((x) => x.key)).toEqual([`work:${LOCAL_WORK_TASK_PREFIX}mock_link`]);
  });

  it('clamps >30s work videos to 30s in Mock mode while preserving rawDurationSec', () => {
    const longVideo: MediaVideoMeta = {
      uri: 'file:///Documents/starmiro-local-works/long.mp4',
      fileName: '长视频',
      container: 'mp4',
      durationSec: 45,
      rawDurationSec: 45,
      width: 1080,
      height: 1920,
      sourceKind: 'album',
    };
    const mockEligibility = evaluateRecentVideoEligibility(45, 'mock');
    expect(normalizeRecentSelectedWorkVideo(longVideo, mockEligibility)).toEqual({
      ...longVideo,
      durationSec: 30,
      rawDurationSec: 45,
    });

    const normalVideo: MediaVideoMeta = {
      ...longVideo,
      durationSec: 16,
      rawDurationSec: 16,
    };
    expect(
      normalizeRecentSelectedWorkVideo(normalVideo, evaluateRecentVideoEligibility(16, 'live')),
    ).toBe(normalVideo);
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

  it('enforces overlay presentation, level-1 tabs, recommendation feed, typography, touch targets, and neutral link rules in RecentProjectPickerSheet', async () => {
    const [sheetSrc, modalSrc] = await Promise.all([
      readRepoText('src/components/remake/RecentProjectPickerSheet.tsx'),
      readRepoText('src/components/ui/TemplateVideoPreviewModal.tsx'),
    ]);

    expect(sheetSrc).toContain('REFERENCE_PICKER_PRIMARY_TABS');
    expect(sheetSrc).toContain('RECENT_PROJECT_TABS');
    expect(sheetSrc).toContain('resolveReferencePickerFooterSummary');
    expect(sheetSrc).toContain('关闭最近项目');
    expect(sheetSrc).toContain('extractHomeFeedCategories');
    expect(sheetSrc).toContain('filterTemplatesByCategory');
    expect(sheetSrc).toContain('rankTemplatesLocallyByPreferences');
    expect(sheetSrc).toContain('resolveFavoriteCatalogTemplates');
    expect(sheetSrc).toContain('buildTemplateRefVideo');
    expect(sheetSrc).toContain('loadExploreFeed');
    expect(sheetSrc).toContain('recordFeedEvent');
    expect(sheetSrc).toContain('dislikeTemplate');
    expect(sheetSrc).toContain('toggleFavoriteTemplate');
    expect(sheetSrc).toContain('TemplateVideoPreviewModal');
    expect(sheetSrc).toContain('primaryActionLabel="选用参考"');
    expect(sheetSrc).toContain('RefreshControl');
    expect(sheetSrc).toContain('LazyLoadFooter');
    expect(sheetSrc).toContain('key="templates-feed-list"');
    expect(sheetSrc).toContain('key="recent-grid-list"');
    expect(sheetSrc).toContain('StyleSheet.absoluteFill');
    expect(sheetSrc).not.toContain('<Modal');
    expect(sheetSrc).toContain('TOUCH_TARGET_MIN');
    expect(sheetSrc).toContain('insets.bottom');
    expect(sheetSrc).toContain('accessibilityRole="checkbox"');
    expect(sheetSrc).toContain('支持链接导入');
    expect(sheetSrc).toContain('我已获得使用该链接内容的必要授权，且依法有权对其进行使用。');
    expect(sheetSrc).toContain('label="下一步"');
    expect(sheetSrc).toContain('label="导入"');
    expect(sheetSrc).toMatch(/linkInput:\s*\{[\s\S]*?fontSize:\s*16/);

    expect(modalSrc).toContain('primaryActionLabel?: string;');
    expect(modalSrc).toContain("props.primaryActionLabel ?? '做同款'");

    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');
    expect(sheetSrc).not.toMatch(/无水印|视频提取|链接提取|抖音|小红书|视频号|TikTok|B站|快手/);

    const fontMatches = sheetSrc.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g);
    for (const match of fontMatches) {
      expect(Number(match[1])).toBeGreaterThanOrEqual(12);
    }
  });

  it('resets template and recent FlatList scroll offsets to top on category/sub-tab switch', async () => {
    const sheetSrc = await readRepoText('src/components/remake/RecentProjectPickerSheet.tsx');

    expect(sheetSrc).toContain(
      'const templateListRef = useRef<FlatList<HeroTemplateItem[]> | null>(null);',
    );
    expect(sheetSrc).toContain(
      'const recentListRef = useRef<FlatList<RecentProjectItem> | null>(null);',
    );
    expect(sheetSrc).toContain('ref={templateListRef}');
    expect(sheetSrc).toContain('ref={recentListRef}');
    expect(sheetSrc).toContain(
      'templateListRef.current?.scrollToOffset({ offset: 0, animated: false });',
    );
    expect(sheetSrc).toContain(
      'recentListRef.current?.scrollToOffset({ offset: 0, animated: false });',
    );
    expect(sheetSrc).toMatch(
      /useEffect\(\(\) => \{\s*if \(primaryTab === 'templates'\) \{\s*templateListRef\.current\?\.scrollToOffset\(\{ offset: 0, animated: false \}\);\s*\}\s*\}, \[primaryTab, activeTemplateCategory\]\);/,
    );
    expect(sheetSrc).toMatch(
      /useEffect\(\(\) => \{\s*if \(primaryTab === 'recent' && activeTab !== 'link'\) \{\s*recentListRef\.current\?\.scrollToOffset\(\{ offset: 0, animated: false \}\);\s*\}\s*\}, \[primaryTab, activeTab\]\);/,
    );
  });

  it('guards against displaying stale cross-category templates while switching Live feed categories', async () => {
    const sheetSrc = await readRepoText('src/components/remake/RecentProjectPickerSheet.tsx');

    expect(sheetSrc).toContain('exploreTemplatesCategory');
    expect(sheetSrc).toContain('isLiveExploreCategoryStale');
    expect(sheetSrc).toContain('resolveVisibleLiveExploreTemplates');
    expect(sheetSrc).toContain('categoryMismatch: isTemplateCategoryStale');
    expect(sheetSrc).toContain('loadingExplore || (isTemplateCategoryStale && !exploreError)');
  });
});
