import { describe, expect, it } from 'bun:test';
import {
  CURATED_WOMEN_HOT_SEARCH_KEYWORDS,
  MAX_RECENT_SEARCH_QUERIES,
  mapGatewayExploreSearchResponse,
  mapGatewayHotSearchResponse,
  normalizeTemplateSearchQuery,
  parseStoredRecentSearches,
  parseTemplateSearchMode,
  removeRecentSearchItem,
  resolveHotSearchDisplayList,
  resolveTemplateSearchPreviewActionLabel,
  searchTemplatesLocally,
  serializeStoredRecentSearches,
  upsertRecentSearchList,
} from '../template-search';
import type { ExploreCatalogTemplate } from '../explore-adapter';

const bunFile = (
  globalThis as unknown as {
    Bun: { file: (u: URL) => { text: () => Promise<string> } };
  }
).Bun.file;

function readRepoText(relPath: string): Promise<string> {
  return bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
}

const SAMPLE_TEMPLATES: ExploreCatalogTemplate[] = [
  {
    id: 'vt_guofeng',
    title: '清冷新中式回眸',
    duration: 14,
    coverAsset: 'https://cdn.example.com/gf.webp',
    remoteVideoUrl: 'https://cdn.example.com/gf.mp4',
    category: 'guofeng',
    tags: ['cool_guofeng', 'slow_lookback', 'hanfu'],
    actionType: 'slow_lookback',
    aestheticStyle: 'cool_guofeng',
  },
  {
    id: 'vt_knit',
    title: '纯欲针织手势舞',
    duration: 10,
    coverAsset: 'https://cdn.example.com/knit.webp',
    remoteVideoUrl: 'https://cdn.example.com/knit.mp4',
    category: 'gesture',
    tags: ['pure_desire', 'gesture_dance', 'knit'],
    actionType: 'gesture_dance',
    aestheticStyle: 'pure_desire',
  },
  {
    id: 'vt_kpop',
    title: '韩系女团卡点热舞',
    duration: 15,
    coverAsset: 'https://cdn.example.com/kpop.webp',
    remoteVideoUrl: 'https://cdn.example.com/kpop.mp4',
    category: 'kpop',
    tags: ['kpop_idol', 'kpop_beat'],
    actionType: 'kpop_beat',
    aestheticStyle: 'kpop_idol',
  },
];

describe('template-search domain helpers', () => {
  it('normalizes control characters, middle dots, wrapper punctuation, and length cap', () => {
    expect(normalizeTemplateSearchQuery('  #清冷·国风  ')).toBe('清冷 国风');
    expect(normalizeTemplateSearchQuery('""')).toBe('');
    expect(normalizeTemplateSearchQuery('女'.repeat(40)).length).toBe(24);
  });

  it('upserts, deduplicates case-insensitively, caps, removes, and round-trips recent searches', () => {
    let list = upsertRecentSearchList([], 'KPOP', 1000);
    list = upsertRecentSearchList(list, '清冷国风', 2000);
    list = upsertRecentSearchList(list, 'kpop', 3000);
    expect(list.map((i) => i.query)).toEqual(['kpop', '清冷国风']);

    for (let i = 0; i < 15; i += 1) {
      list = upsertRecentSearchList(list, `风格${i}`, 4000 + i);
    }
    expect(list.length).toBe(MAX_RECENT_SEARCH_QUERIES);
    expect(list[0].query).toBe('风格14');

    const serialized = serializeStoredRecentSearches(list);
    expect(parseStoredRecentSearches(serialized)).toEqual(list);
    expect(parseStoredRecentSearches('corrupt json')).toEqual([]);

    const afterRemove = removeRecentSearchItem(list, '风格14');
    expect(afterRemove.some((i) => i.query === '风格14')).toBe(false);
  });

  it('matches templates locally by Chinese title, category label, and women-only synonyms', () => {
    expect(searchTemplatesLocally(SAMPLE_TEMPLATES, '回眸').map((t) => t.id)).toEqual(['vt_guofeng']);
    expect(searchTemplatesLocally(SAMPLE_TEMPLATES, '汉服').map((t) => t.id)).toEqual(['vt_guofeng']);
    expect(searchTemplatesLocally(SAMPLE_TEMPLATES, '手势舞').map((t) => t.id)).toEqual(['vt_knit']);
    expect(searchTemplatesLocally(SAMPLE_TEMPLATES, '赛博机甲')).toEqual([]);
  });

  it('maps gateway search results with strict HTTPS and duration validation', () => {
    const mapped = mapGatewayExploreSearchResponse(
      {
        query: '清冷国风',
        total: 2,
        has_more: true,
        next_cursor: '1',
        items: [
          {
            id: 'ok_1',
            title: '清冷国风',
            mode: 'motion',
            videoUrl: '/api/influencer/explore/media/app/ok_1.mp4',
            thumbPath: '/api/influencer/explore/media/app/ok_1.webp',
            durationSec: 12,
            category: 'guofeng',
          },
          {
            id: 'bad_http',
            title: '不安全链接',
            mode: 'motion',
            videoUrl: 'http://cdn.example.com/bad.mp4',
            thumbPath: 'https://cdn.example.com/bad.webp',
            durationSec: 12,
          },
        ],
      },
      'https://api.example.com',
    );
    expect(mapped.items.map((t) => t.id)).toEqual(['ok_1']);
    expect(mapped.hasMore).toBe(true);
    expect(mapped.nextCursor).toBe('1');
  });

  it('pads hot search keywords strictly with curated women-only terms without middle dots', () => {
    const remote = mapGatewayHotSearchResponse({
      items: [
        { query: '港风复古回眸', search_count: 12, source: 'trending' },
        { query: '港风复古回眸', search_count: 10, source: 'trending' },
      ],
    });
    const list = resolveHotSearchDisplayList(remote, 8);
    expect(list.length).toBe(8);
    expect(list[0]).toEqual({ query: '港风复古回眸', searchCount: 12, source: 'trending' });
    for (const term of CURATED_WOMEN_HOT_SEARCH_KEYWORDS) {
      expect(term).not.toContain('·');
    }
  });

  it('parses browse vs pick search mode and resolves preview CTA label', () => {
    expect(parseTemplateSearchMode(undefined)).toBe('browse');
    expect(parseTemplateSearchMode('')).toBe('browse');
    expect(parseTemplateSearchMode('browse')).toBe('browse');
    expect(parseTemplateSearchMode('pick')).toBe('pick');
    expect(parseTemplateSearchMode(' PICK ')).toBe('pick');
    expect(parseTemplateSearchMode(['pick', 'browse'])).toBe('pick');
    expect(parseTemplateSearchMode(['other'])).toBe('browse');

    expect(resolveTemplateSearchPreviewActionLabel('pick')).toBe('选用参考');
    expect(resolveTemplateSearchPreviewActionLabel('browse')).toBeUndefined();
  });

  it('wires mode=pick back to /remake without duplicate stack push in app/search.tsx', async () => {
    const searchSrc = await readRepoText('app/search.tsx');
    expect(searchSrc).toContain('parseTemplateSearchMode');
    expect(searchSrc).toContain('resolveTemplateSearchPreviewActionLabel');
    expect(searchSrc).toContain('commitPickedRefVideoFromSearch');
    expect(searchSrc).toContain("safeBack('/remake')");
    expect(searchSrc).toContain('primaryActionLabel={previewPrimaryActionLabel}');
  });

  it('formats search result template card durations with whole seconds matching Home screen', async () => {
    const searchSrc = await readRepoText('app/search.tsx');
    expect(searchSrc).toContain('formatTemplateDurationSec(item.duration)');
    expect(searchSrc).toContain('styles.templateMetaRow');
    expect(searchSrc).toContain('styles.templateDuration');
    expect(searchSrc).toMatch(/templateDuration:\s*\{[\s\S]*?flexShrink:\s*0[\s\S]*?tabular-nums/);
    expect(searchSrc).not.toContain('formatPickerDuration');
    expect(searchSrc).not.toContain('durationPill');
  });
});
