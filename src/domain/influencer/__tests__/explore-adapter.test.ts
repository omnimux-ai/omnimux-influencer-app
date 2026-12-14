import { describe, expect, it } from 'bun:test';
import {
  extractExploreCategories,
  filterTemplatesByCategory,
  getExploreCategoryLabel,
  mapExploreSnapshotToTemplates,
  shouldAutoLoadExplore,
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
    expect(shouldAutoLoadExplore({ ...base, exploreError: true })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, loadingExplore: true })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, exploreLoaded: true })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, templateCount: 1 })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, dataMode: 'mock' })).toBe(false);
    expect(shouldAutoLoadExplore({ ...base, focused: false })).toBe(false);
  });
});
