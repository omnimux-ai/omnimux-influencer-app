import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  REFERENCE_PICKER_PRIMARY_TABS,
  buildRecentProjectItems,
  evaluateRecentVideoEligibility,
  formatPickerDuration,
  getReferencePickerPrimaryTabLabel,
  normalizeEpochMs,
  normalizeMediaLibraryDurationSec,
  resolveReferencePickerFooterSummary,
  shouldAutoOpenRecentProjectPicker,
  type AlbumVideoSummary,
  type DemoVideoCandidate,
} from '../recent-projects';

const bunFile = (
  globalThis as unknown as {
    Bun: { file: (u: URL) => { text: () => Promise<string>; exists: () => Promise<boolean> } };
  }
).Bun.file;

function readRepoText(relPath: string): Promise<string> {
  return bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
}

function repoFileExists(relPath: string): Promise<boolean> {
  return bunFile(new URL(`../../../../${relPath}`, import.meta.url)).exists();
}

describe('recent-projects domain rules', () => {
  it('exposes the 3 level-1 primary tabs in expected order', () => {
    expect(REFERENCE_PICKER_PRIMARY_TABS).toEqual([
      { id: 'templates', label: '模板' },
      { id: 'album', label: '相册' },
      { id: 'link', label: '链接导入' },
    ]);
    expect(getReferencePickerPrimaryTabLabel('templates', 'zh-CN')).toBe('模板');
    expect(getReferencePickerPrimaryTabLabel('album', 'zh-CN')).toBe('相册');
    expect(getReferencePickerPrimaryTabLabel('link', 'zh-CN')).toBe('链接导入');
    expect(getReferencePickerPrimaryTabLabel('templates', 'en')).toBe('Templates');
    expect(getReferencePickerPrimaryTabLabel('album', 'en')).toBe('Photos');
    expect(getReferencePickerPrimaryTabLabel('link', 'en')).toBe('Link');
  });

  it('formats picker footer summaries cleanly across album and templates primary tabs', () => {
    expect(
      resolveReferencePickerFooterSummary({
        primaryTab: 'album',
        hasSelection: false,
        selectedDurationLabel: '',
      }),
    ).toBe('选择 4 至 30 秒参考视频');
    expect(
      resolveReferencePickerFooterSummary({
        primaryTab: 'album',
        hasSelection: true,
        selectedDurationLabel: '00:12',
      }),
    ).toBe('已选 1 个视频 00:12');
    expect(
      resolveReferencePickerFooterSummary({
        primaryTab: 'album',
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
        selectedDurationLabel: '15s',
        selectedTitle: '韩系女团卡点热舞',
      }),
    ).toBe('已选 韩系女团卡点热舞 15s');
    expect(
      resolveReferencePickerFooterSummary({
        primaryTab: 'templates',
        hasSelection: true,
        selectedDurationLabel: '12s',
        selectedTitle: '   ',
      }),
    ).toBe('已选 1 个模板 12s');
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

  it('sorts album videos newest-first and enforces Mock vs Live isolation', () => {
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

    const demos: DemoVideoCandidate[] = [
      { id: 'demo_0', title: '演示视频', durationSec: 12, coverAsset: 101 },
    ];

    const liveAlbum = buildRecentProjectItems({
      albumVideos,
      dataMode: 'live',
      demoVideos: demos,
    });
    expect(liveAlbum.map((x) => x.key)).toEqual(['album:ph://newer', 'album:ph://older']);

    // Live mode NEVER fabricates demo items when album is empty
    const liveEmptyAlbum = buildRecentProjectItems({
      albumVideos: [],
      dataMode: 'live',
      demoVideos: demos,
    });
    expect(liveEmptyAlbum).toEqual([]);

    // Mock mode falls back to demo videos when album is empty
    const mockEmptyAlbum = buildRecentProjectItems({
      albumVideos: [],
      dataMode: 'mock',
      demoVideos: demos,
    });
    expect(mockEmptyAlbum.map((x) => x.key)).toEqual(['demo:demo_0']);

    // Mock mode prefers real album videos when available instead of demo fallback
    const mockRealAlbum = buildRecentProjectItems({
      albumVideos,
      dataMode: 'mock',
      demoVideos: demos,
    });
    expect(mockRealAlbum.map((x) => x.key)).toEqual(['album:ph://newer', 'album:ph://older']);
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
      readModuleOrSplitSource('src/stores/workbench-store.ts'),
      readRepoText('app/remake.tsx'),
    ]);

    expect(storeSrc).toContain('openVideoPicker?: boolean;');
    expect(storeSrc).toContain('remakeAutoOpenPicker: opts.openVideoPicker ?? !opts.video');
    expect(storeSrc).toContain('clearRemakeAutoOpenPicker()');

    expect(remakeSrc).toContain(
      'shouldAutoOpenRecentProjectPicker({ focused, remakeAutoOpenPicker })',
    );
    expect(remakeSrc).toContain('clearRemakeAutoOpenPicker()');
    expect(remakeSrc).toContain('<RecentProjectPickerSheet');
    expect(remakeSrc).toContain("useState<ReferencePickerPrimaryTab>('templates')");
    expect(remakeSrc).toContain("autoOpenPicker\n    ? 'templates'");
    expect(remakeSrc).toContain("openRecentProjectPicker('templates')");
    expect(remakeSrc).not.toContain("openRecentProjectPicker('album')");
    expect(remakeSrc).toContain('initialPrimaryTab={resolvedRecentPickerPrimaryTab}');
    expect(remakeSrc).not.toContain('ReferenceTemplateCarousel');
    expect(remakeSrc).not.toContain('carouselPlaceholder');
    expect(await repoFileExists('src/components/ui/ReferenceTemplateCarousel.tsx')).toBe(false);
    expect(remakeSrc).toMatch(
      /const items: UpperGridSlotId\[] = \[\s*'video',\s*'identity',/,
    );
    expect(remakeSrc).not.toContain('onSyncWorks=');
    expect(remakeSrc).not.toContain('works={works}');
    expect(remakeSrc).not.toContain('linkImportOpen');
    expect(remakeSrc).toContain("t('remake.selectVideo')");
    expect(ZH_CN_MESSAGES['remake.selectVideo']).toBe('选择视频');
    expect(EN_MESSAGES['remake.selectVideo']).not.toMatch(/[\u4e00-\u9fff·✦]/);
  });

  it('enforces overlay presentation, 3 level-1 tabs, recommendation feed, typography, touch targets, and neutral link rules in RecentProjectPickerSheet', async () => {
    const [sheetSrc, modalSrc] = await Promise.all([
      readRepoText('src/components/remake/RecentProjectPickerSheet.tsx'),
      readRepoText('src/components/ui/TemplateVideoPreviewModal.tsx'),
    ]);

    expect(sheetSrc).toContain("initialPrimaryTab = 'templates'");
    expect(sheetSrc).toContain('REFERENCE_PICKER_PRIMARY_TABS');
    expect(sheetSrc).not.toContain('RECENT_PROJECT_TABS');
    expect(sheetSrc).not.toContain('最近项目');
    expect(sheetSrc).not.toContain('worksPagination');
    expect(sheetSrc).toContain('resolveReferencePickerFooterSummary');
    expect(sheetSrc).toContain('formatTemplateDurationSec(item.duration)');
    expect(sheetSrc).toContain('formatTemplateDurationSec(selectedTemplate.duration)');
    expect(sheetSrc).not.toContain('formatPickerDuration(item.duration)');
    expect(sheetSrc).not.toContain('formatPickerDuration(selectedTemplate.duration)');
    expect(sheetSrc).toMatch(/templateDuration:\s*\{[\s\S]*?flexShrink:\s*0[\s\S]*?tabular-nums/);
    expect(sheetSrc).toContain("t('refPicker.closeA11y')");
    expect(ZH_CN_MESSAGES['refPicker.closeA11y']).toBe('关闭参考视频选择');
    expect(EN_MESSAGES['refPicker.closeA11y']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain("t('refPicker.limitedBanner')");
    expect(ZH_CN_MESSAGES['refPicker.limitedBanner']).toBe('仅可访问部分相册视频');
    expect(EN_MESSAGES['refPicker.limitedBanner']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain("t('refPicker.pickMore')");
    expect(ZH_CN_MESSAGES['refPicker.pickMore']).toBe('选择更多');
    expect(EN_MESSAGES['refPicker.pickMore']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain("primaryTab === 'templates'");
    expect(sheetSrc).toContain("primaryTab === 'link'");
    expect(sheetSrc).toContain("primaryTab === 'album'");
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
    expect(sheetSrc).toContain("primaryActionLabel={t('refPicker.useReference')}");
    expect(ZH_CN_MESSAGES['refPicker.useReference']).toBe('选用参考');
    expect(EN_MESSAGES['refPicker.useReference']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain('RefreshControl');
    expect(sheetSrc).toContain('LazyLoadFooter');
    expect(sheetSrc).toContain('key="templates-feed-list"');
    expect(sheetSrc).toContain('key="recent-grid-list"');
    expect(sheetSrc).toContain('StyleSheet.absoluteFill');
    expect(sheetSrc).not.toContain('<Modal');
    expect(sheetSrc).toContain('TOUCH_TARGET_MIN');
    expect(sheetSrc).toContain('insets.bottom');
    expect(sheetSrc).toContain('accessibilityRole="checkbox"');
    for (const [key, expectedZh] of [
      ['workImport.linkPlaceholder', '支持链接导入'],
      ['workImport.rightsLabel', '我已获得使用该链接内容的必要授权，且依法有权对其进行使用。'],
      ['refPicker.nextStep', '下一步'],
      ['common.import', '导入'],
    ] as const) {
      expect(sheetSrc).toContain(`t('${key}')`);
      expect(ZH_CN_MESSAGES[key]).toBe(expectedZh);
      expect(EN_MESSAGES[key]).toBeTruthy();
      expect(EN_MESSAGES[key]).not.toMatch(/[\u4e00-\u9fff·✦]/);
    }
    expect(sheetSrc).toMatch(/linkInput:\s*\{[\s\S]*?fontSize:\s*16/);

    expect(modalSrc).toContain('primaryActionLabel?: string;');
    expect(modalSrc).toContain("props.primaryActionLabel ?? t('viewer.remakeCta')");
    expect(ZH_CN_MESSAGES['viewer.remakeCta']).toBe('做同款');
    expect(EN_MESSAGES['viewer.remakeCta']).not.toMatch(/[\u4e00-\u9fff·✦]/);

    expect(sheetSrc).not.toContain('·');
    expect(sheetSrc).not.toContain('✦');
    expect(sheetSrc).not.toMatch(/无水印|视频提取|链接提取|抖音|小红书|视频号|TikTok|B站|快手/);

    const fontMatches = sheetSrc.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g);
    for (const match of fontMatches) {
      expect(Number(match[1])).toBeGreaterThanOrEqual(12);
    }
  });

  it('resets template and album FlatList scroll offsets to top on category/tab switch', async () => {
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
      /useEffect\(\(\) => \{\s*if \(primaryTab === 'album'\) \{\s*recentListRef\.current\?\.scrollToOffset\(\{ offset: 0, animated: false \}\);\s*\}\s*\}, \[primaryTab\]\);/,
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

  it('docks template search entry on the category bar and preserves picker tab state across /search?mode=pick', async () => {
    const [sheetSrc, remakeSrc, storeSrc] = await Promise.all([
      readRepoText('src/components/remake/RecentProjectPickerSheet.tsx'),
      readRepoText('app/remake.tsx'),
      readModuleOrSplitSource('src/stores/workbench-store.ts'),
    ]);

    expect(sheetSrc).toContain("accessibilityLabel={t('home.searchTemplatesA11y')}");
    expect(ZH_CN_MESSAGES['home.searchTemplatesA11y']).toBe('搜索模板');
    expect(EN_MESSAGES['home.searchTemplatesA11y']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(sheetSrc).toContain('props.onOpenTemplateSearch');
    expect(sheetSrc).toContain('templateTabBarRow');
    expect(sheetSrc).toContain("if (Platform.OS === 'web' || !active) return;");
    expect(sheetSrc).toContain('isTemplatesActive: active && primaryTab === \'templates\'');

    expect(remakeSrc).toContain('active={focused}');
    expect(remakeSrc).toContain('onOpenTemplateSearch={handleOpenTemplateSearch}');
    expect(remakeSrc).toContain("setRecentPickerInitialPrimaryTab('templates');");
    expect(remakeSrc).toContain('setRecentPickerOpen(true);');
    expect(remakeSrc).toContain("router.push('/search?mode=pick');");
    expect(remakeSrc).toContain('remakeSearchPickSeq');

    expect(storeSrc).toContain('commitPickedRefVideoFromSearch');
    expect(storeSrc).toContain('remakeSearchPickSeq: state.remakeSearchPickSeq + 1');
  });
});
