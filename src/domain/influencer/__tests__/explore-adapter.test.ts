import { describe, expect, it } from 'bun:test';
import {
  EXPLORE_ALL_CATEGORIES_KEY,
  buildTemplateRefVideo,
  chunkTemplateRows,
  extractExploreCategories,
  extractHomeFeedCategories,
  filterTemplatesByCategory,
  formatTemplateDurationSec,
  getExploreCategoryLabel,
  isLiveExploreCategoryStale,
  mapExploreFeedResponseToTemplates,
  mapExploreSnapshotToTemplates,
  resolveVisibleLiveExploreTemplates,
  shouldAutoLoadExplore,
  shouldResetExploreTemplatesOnCategoryLoad,
} from '../explore-adapter';

describe('explore catalog adapter', () => {
  it('maps surface=app motion items, keeps hero order, resolves relative paths, and filters invalid clips', () => {
    const result = mapExploreSnapshotToTemplates(
      {
        version: 1,
        surface: 'app',
        hero: ['tpl_kpop_01', 'tpl_missing', 'tpl_guofeng_01', 'tpl_kpop_01'],
        presets: [
          {
            id: 'tpl_guofeng_01',
            title: '莲花旋红袖国风舞',
            mode: 'motion',
            videoUrl: 'https://files.omnimux.ai/influencer/catalog/app/media/clip1.mp4',
            thumbPath: 'https://files.omnimux.ai/influencer/catalog/app/media/thumb1.webp',
            durationSec: 14,
            category: 'guofeng',
            videoMetadata: {
              duration: 13.83,
              video_duration: 13.83,
              width: 1080,
              height: 1920,
              frame_rate: 30,
            },
          },
        ],
        community: [
          {
            id: 'tpl_kpop_01',
            title: '女团卡点舞台',
            mode: 'motion',
            videoUrl: '/api/influencer/explore/media/app/abcdef0123456789.mp4',
            thumbPath: '/api/influencer/explore/media/app/0123456789abcdef.webp',
            durationSec: 12,
            category: 'kpop',
          },
          {
            id: 'tpl_replace_ignored',
            title: '替换模式过滤',
            mode: 'replace',
            videoUrl: 'https://files.omnimux.ai/replace.mp4',
            thumbPath: 'https://files.omnimux.ai/replace.webp',
            durationSec: 10,
          },
          {
            id: 'tpl_short_ignored',
            title: '过短过滤',
            mode: 'motion',
            videoUrl: 'https://files.omnimux.ai/short.mp4',
            thumbPath: 'https://files.omnimux.ai/short.webp',
            durationSec: 2,
          },
          {
            id: 'tpl_http_ignored',
            title: '非HTTPS过滤',
            mode: 'motion',
            videoUrl: 'http://files.omnimux.ai/insecure.mp4',
            thumbPath: 'https://files.omnimux.ai/thumb.webp',
            durationSec: 10,
          },
        ],
      },
      'https://omnimux.ai/',
    );

    expect(result.allTemplates.map((t) => t.id)).toEqual(['tpl_guofeng_01', 'tpl_kpop_01']);
    expect(result.heroTemplates.map((t) => t.id)).toEqual(['tpl_kpop_01', 'tpl_guofeng_01']);

    expect(result.heroTemplates[0]).toEqual({
      id: 'tpl_kpop_01',
      title: '女团卡点舞台',
      duration: 12,
      coverAsset: 'https://omnimux.ai/api/influencer/explore/media/app/0123456789abcdef.webp',
      remoteVideoUrl: 'https://omnimux.ai/api/influencer/explore/media/app/abcdef0123456789.mp4',
      category: 'kpop',
      mode: 'motion',
    });

    expect(result.heroTemplates[1]).toMatchObject({
      id: 'tpl_guofeng_01',
      duration: 14,
      width: 1080,
      height: 1920,
      fps: 30,
    });
  });

  it('falls back to top community templates when hero ids are absent', () => {
    const result = mapExploreSnapshotToTemplates(
      {
        community: [
          {
            id: 'c1',
            title: '模板一',
            mode: 'motion',
            videoUrl: 'https://files.omnimux.ai/c1.mp4',
            thumbPath: 'https://files.omnimux.ai/c1.webp',
            durationSec: 8,
          },
        ],
      },
      'https://omnimux.ai',
    );

    expect(result.heroTemplates).toHaveLength(1);
    expect(result.heroTemplates[0].id).toBe('c1');
  });

  it('extracts ordered category pills with 全部 first and filters templates accurately', () => {
    expect(getExploreCategoryLabel('guofeng')).toBe('国风');
    expect(getExploreCategoryLabel('gesture')).toBe('手势舞');
    expect(getExploreCategoryLabel('jazz')).toBe('爵士');
    expect(getExploreCategoryLabel('kpop')).toBe('女团');
    expect(getExploreCategoryLabel('street')).toBe('street');

    expect(extractExploreCategories([{ id: '1' }, { id: '2', category: '  ' }, { id: '3', category: 'all' }])).toEqual([]);

    const sample = [
      { id: '1', category: 'kpop' },
      { id: '2', category: 'jazz' },
      { id: '3', category: 'street' },
      { id: '4', category: 'guofeng' },
      { id: '5', category: 'gesture' },
      { id: '6', category: 'jazz' },
      { id: '7', category: 'all' },
    ];

    expect(extractExploreCategories(sample)).toEqual([
      { id: 'all', label: '全部' },
      { id: 'guofeng', label: '国风' },
      { id: 'gesture', label: '手势舞' },
      { id: 'jazz', label: '爵士' },
      { id: 'kpop', label: '女团' },
      { id: 'street', label: 'street' },
    ]);

    expect(filterTemplatesByCategory(sample, 'all').map((t) => t.id)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
    ]);
    expect(filterTemplatesByCategory(sample, 'jazz').map((t) => t.id)).toEqual(['2', '6']);
    expect(filterTemplatesByCategory(sample, 'unknown')).toEqual([]);
  });

  it('halts focus auto-load after an explore fetch error until manual retry clears it', () => {
    const base = {
      focused: true,
      dataMode: 'live' as const,
      exploreLoaded: false,
      loadingExplore: false,
      exploreError: false,
      templateCount: 0,
    };

    expect(shouldAutoLoadExplore(base)).toBe(true);
    expect(shouldAutoLoadExplore({ ...base, hydrated: false })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, hydrated: true })).toBe(true);
    expect(shouldAutoLoadExplore({ ...base, exploreError: true })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, loadingExplore: true })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, exploreLoaded: true })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, templateCount: 1 })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, dataMode: 'mock' })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, focused: false })).toBe(false);

    expect(
      shouldAutoLoadExplore({
        ...base,
        exploreLoaded: true,
        templateCount: 12,
        categoryMismatch: true,
      }),
    ).toBe(true);
    expect(
      shouldAutoLoadExplore({
        ...base,
        exploreLoaded: true,
        templateCount: 12,
        categoryMismatch: true,
        loadingExplore: true,
      }),
    ).toBe(false);
    expect(
      shouldAutoLoadExplore({
        ...base,
        exploreLoaded: true,
        templateCount: 12,
        categoryMismatch: true,
        exploreError: true,
      }),
    ).toBe(false);
    expect(
      shouldAutoLoadExplore({
        ...base,
        exploreLoaded: true,
        templateCount: 12,
        categoryMismatch: true,
        dataMode: 'mock',
      }),
    ).toBe(false);
  });

  it('clears stale explore templates across category switches while preserving same-category refresh and full snapshots', () => {
    expect(shouldResetExploreTemplatesOnCategoryLoad(null, 'recommended')).toBe(true);
    expect(shouldResetExploreTemplatesOnCategoryLoad('guofeng', 'recommended')).toBe(true);
    expect(shouldResetExploreTemplatesOnCategoryLoad('recommended', 'guofeng')).toBe(true);
    expect(shouldResetExploreTemplatesOnCategoryLoad('guofeng', 'gesture')).toBe(true);
    expect(shouldResetExploreTemplatesOnCategoryLoad('recommended', 'recommended')).toBe(false);
    expect(shouldResetExploreTemplatesOnCategoryLoad('guofeng', 'guofeng')).toBe(false);
    expect(
      shouldResetExploreTemplatesOnCategoryLoad(EXPLORE_ALL_CATEGORIES_KEY, 'guofeng'),
    ).toBe(false);

    expect(isLiveExploreCategoryStale('guofeng', 'recommended')).toBe(true);
    expect(isLiveExploreCategoryStale('guofeng', 'gesture')).toBe(true);
    expect(isLiveExploreCategoryStale('recommended', 'recommended')).toBe(false);
    expect(isLiveExploreCategoryStale('guofeng', 'favorites')).toBe(false);
    expect(isLiveExploreCategoryStale(EXPLORE_ALL_CATEGORIES_KEY, 'guofeng')).toBe(false);
    expect(isLiveExploreCategoryStale(null, 'recommended')).toBe(false);

    const sample = [{ id: 't1' }, { id: 't2' }];
    expect(resolveVisibleLiveExploreTemplates(sample, 'guofeng', 'recommended')).toEqual([]);
    expect(resolveVisibleLiveExploreTemplates(sample, 'recommended', 'recommended')).toEqual(sample);
    expect(resolveVisibleLiveExploreTemplates(sample, 'guofeng', 'favorites')).toEqual(sample);
    expect(
      resolveVisibleLiveExploreTemplates(sample, EXPLORE_ALL_CATEGORIES_KEY, 'guofeng'),
    ).toEqual(sample);
    expect(resolveVisibleLiveExploreTemplates(sample, null, 'recommended')).toEqual(sample);
  });

  it('chunks template lists into fixed-width grid rows cleanly', () => {
    expect(chunkTemplateRows([], 2)).toEqual([]);
    expect(chunkTemplateRows(['a'], 2)).toEqual([['a']]);
    expect(chunkTemplateRows(['a', 'b', 'c'], 2)).toEqual([['a', 'b'], ['c']]);
    expect(chunkTemplateRows(['a', 'b', 'c', 'd'], 2)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('builds MediaVideoMeta for Live and Mock templates while guarding missing HTTPS URLs', () => {
    const baseTemplate = {
      id: 'tpl_gala',
      title: '财阀千金晚宴回眸',
      duration: 12,
      coverAsset: 'https://omnimux.ai/thumb.webp',
      remoteVideoUrl: 'https://omnimux.ai/clip.mp4',
      width: 720,
      height: 1280,
      fps: 24,
      category: 'jazz',
      mode: 'motion' as const,
    };

    expect(buildTemplateRefVideo(baseTemplate, 'live')).toEqual({
      uri: 'https://omnimux.ai/clip.mp4',
      fileName: '财阀千金晚宴回眸',
      container: 'mp4',
      durationSec: 12,
      rawDurationSec: 12,
      width: 720,
      height: 1280,
      fps: 24,
      cover: 'https://omnimux.ai/thumb.webp',
      sourceKind: 'explore',
      exploreTemplate: { id: 'tpl_gala', title: '财阀千金晚宴回眸', category: 'jazz' },
    });

    expect(
      buildTemplateRefVideo(
        { ...baseTemplate, remoteVideoUrl: 'https://omnimux.ai/clip.MOV?sig=1' },
        'live',
      )?.container,
    ).toBe('mov');

    expect(buildTemplateRefVideo({ ...baseTemplate, remoteVideoUrl: undefined }, 'live')).toBeNull();
    expect(
      buildTemplateRefVideo({ ...baseTemplate, remoteVideoUrl: 'http://omnimux.ai/clip.mp4' }, 'live'),
    ).toBeNull();

    expect(buildTemplateRefVideo(baseTemplate, 'mock')).toEqual({
      uri: 'mock://tpl_gala.mp4',
      fileName: '财阀千金晚宴回眸',
      container: 'mp4',
      durationSec: 12,
      rawDurationSec: 12,
      width: 720,
      height: 1280,
      fps: 24,
      cover: 'https://omnimux.ai/thumb.webp',
      sourceKind: 'mock',
      exploreTemplate: { id: 'tpl_gala', title: '财阀千金晚宴回眸', category: 'jazz' },
    });

    expect(
      buildTemplateRefVideo({ ...baseTemplate, recTraceId: 'rt_abc123' }, 'live')?.recTraceId,
    ).toBe('rt_abc123');
    expect(
      buildTemplateRefVideo({ ...baseTemplate, recTraceId: 'rt_mock456' }, 'mock')?.recTraceId,
    ).toBe('rt_mock456');
  });

  it('maps paginated explore feed responses, inherits rec_trace_id, filters invalid clips, and orders 推荐 first', () => {
    const mapped = mapExploreFeedResponseToTemplates(
      {
        version: 2,
        surface: 'app',
        feed_mode: 'personalized',
        rec_trace_id: 'rt_batch_01',
        next_cursor: 'cur_page_2',
        has_more: true,
        hero: ['tpl_a'],
        categories: [
          { id: 'ootd', label: '穿搭街拍' },
          { id: 'custom_season', label: '早春特辑' },
        ],
        items: [
          {
            id: 'tpl_a',
            title: '清冷新中式回眸',
            mode: 'motion',
            videoUrl: 'https://files.omnimux.ai/a.mp4',
            thumbPath: 'https://files.omnimux.ai/a.webp',
            durationSec: 12,
            category: 'guofeng',
            tags: ['Cool_Guofeng', 'hanfu'],
            actionType: 'slow_lookback',
            aestheticStyle: 'cool_guofeng',
            useCases: ['viral_transform'],
            poolStage: 'active',
          },
          {
            id: 'tpl_b',
            title: '纯欲居家手势舞',
            mode: 'motion',
            videoUrl: 'https://files.omnimux.ai/b.mp4',
            thumbPath: 'https://files.omnimux.ai/b.webp',
            durationSec: 10,
            category: 'gesture',
            recTraceId: 'rt_item_override',
            poolStage: 'cold_start',
          },
          {
            id: 'tpl_bad_http',
            title: '非法协议过滤',
            mode: 'motion',
            videoUrl: 'http://files.omnimux.ai/bad.mp4',
            thumbPath: 'https://files.omnimux.ai/bad.webp',
            durationSec: 10,
          },
          {
            id: 'tpl_bad_dur',
            title: '过短过滤',
            mode: 'motion',
            videoUrl: 'https://files.omnimux.ai/short.mp4',
            thumbPath: 'https://files.omnimux.ai/short.webp',
            durationSec: 2,
          },
        ],
      },
      'https://omnimux.ai',
    );

    expect(mapped.feedMode).toBe('personalized');
    expect(mapped.recTraceId).toBe('rt_batch_01');
    expect(mapped.nextCursor).toBe('cur_page_2');
    expect(mapped.hasMore).toBe(true);
    expect(mapped.items.map((item) => item.id)).toEqual(['tpl_a', 'tpl_b']);
    expect(mapped.items[0]).toMatchObject({
      tags: ['cool_guofeng', 'hanfu'],
      actionType: 'slow_lookback',
      aestheticStyle: 'cool_guofeng',
      useCases: ['viral_transform'],
      recTraceId: 'rt_batch_01',
      poolStage: 'active',
    });
    expect(mapped.items[1].recTraceId).toBe('rt_item_override');
    expect(mapped.categories).toEqual([
      { id: 'recommended', label: '推荐' },
      { id: 'gesture', label: '手势舞' },
      { id: 'guofeng', label: '国风' },
      { id: 'ootd', label: '穿搭街拍' },
      { id: 'custom_season', label: '早春特辑' },
    ]);

    expect(extractHomeFeedCategories([{ category: 'jazz' }, { category: 'kpop' }])).toEqual([
      { id: 'recommended', label: '推荐' },
      { id: 'kpop', label: '女团' },
      { id: 'jazz', label: '爵士' },
    ]);
    expect(
      filterTemplatesByCategory(mapped.items, 'recommended').map((item) => item.id),
    ).toEqual(['tpl_a', 'tpl_b']);
  });

  it('formats positive finite template durations in whole seconds and hides invalid values', () => {
    expect(formatTemplateDurationSec(15)).toBe('15s');
    expect(formatTemplateDurationSec(12)).toBe('12s');
    expect(formatTemplateDurationSec(4)).toBe('4s');
    expect(formatTemplateDurationSec(13.83)).toBe('14s');
    expect(formatTemplateDurationSec(14.2)).toBe('14s');
    expect(formatTemplateDurationSec(0.4)).toBe('1s');

    expect(formatTemplateDurationSec(0)).toBe('');
    expect(formatTemplateDurationSec(-5)).toBe('');
    expect(formatTemplateDurationSec(Number.NaN)).toBe('');
    expect(formatTemplateDurationSec(Number.POSITIVE_INFINITY)).toBe('');
    expect(formatTemplateDurationSec(Number.NEGATIVE_INFINITY)).toBe('');
    expect(formatTemplateDurationSec(null)).toBe('');
    expect(formatTemplateDurationSec(undefined)).toBe('');
  });
});
