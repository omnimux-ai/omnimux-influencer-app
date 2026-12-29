import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import { extractHomeFeedCategories } from '../explore-adapter';
import { getTemplateFavoritesStorageFileName } from '../identity-scope';
import {
  buildFavoriteTemplateRecord,
  mergeFavoriteTemplateLists,
  parseGatewayFavoritesResponse,
  parseStoredTemplateFavorites,
  resolveFavoriteCatalogTemplates,
  serializeStoredTemplateFavorites,
  toggleFavoriteTemplateList,
} from '../template-favorites';
import { rankTemplatesLocallyByPreferences } from '../user-preferences';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

describe('template favorites domain rules and UI/store contracts', () => {
  it('validates template favorites storage file names by scope', () => {
    expect(getTemplateFavoritesStorageFileName('mock')).toBe('starmiro-favorites-v1-mock.json');
    expect(getTemplateFavoritesStorageFileName('guest')).toBe('starmiro-favorites-v1-guest.json');
    expect(getTemplateFavoritesStorageFileName('user_88')).toBe('starmiro-favorites-v1-user_88.json');
    expect(() => getTemplateFavoritesStorageFileName('bad scope' as 'mock')).toThrow(
      /Invalid template favorites storage scope/,
    );
  });

  it('builds, serializes, and parses favorite records defensively while stripping numeric local assets and enforcing 200 cap', () => {
    const localRecord = buildFavoriteTemplateRecord(
      {
        id: 'vt_cn',
        title: '清冷新中式回眸',
        duration: 14,
        coverAsset: 12345,
        remoteVideoUrl: 'http://insecure.example.com/video.mp4',
        category: 'guofeng',
        tags: ['Cool_Guofeng', 'slow_lookback', 'bad tag'],
        aestheticStyle: 'cool_guofeng',
        actionType: 'slow_lookback',
      },
      1_700_000_000_000,
    );
    expect(localRecord).toEqual({
      id: 'vt_cn',
      title: '清冷新中式回眸',
      duration: 14,
      category: 'guofeng',
      tags: ['cool_guofeng', 'slow_lookback'],
      aestheticStyle: 'cool_guofeng',
      actionType: 'slow_lookback',
      savedAt: 1_700_000_000_000,
    });

    expect(buildFavoriteTemplateRecord({ id: '', title: 'x', duration: 10 })).toBeNull();
    expect(parseStoredTemplateFavorites('{corrupt')).toEqual([]);

    const serialized = serializeStoredTemplateFavorites([localRecord!]);
    expect(parseStoredTemplateFavorites(serialized)).toEqual([localRecord!]);

    const many = Array.from({ length: 240 }, (_, i) =>
      buildFavoriteTemplateRecord(
        { id: `tpl_${i}`, title: `模板 ${i}`, duration: 10 },
        1_700_000_000_000 + i,
      )!,
    );
    const parsedMany = parseStoredTemplateFavorites(serializeStoredTemplateFavorites(many));
    expect(parsedMany).toHaveLength(200);
    expect(parsedMany[0]?.id).toBe('tpl_239');
  });

  it('toggles, merges, parses Gateway favorites responses, and resolves Mock/Live catalog lists cleanly', () => {
    const tplCn = {
      id: 'vt_cn',
      title: '清冷新中式回眸',
      duration: 14,
      coverAsset: 99,
      category: 'guofeng',
      aestheticStyle: 'cool_guofeng',
      actionType: 'slow_lookback',
    };
    const added = toggleFavoriteTemplateList([], tplCn, 1000);
    expect(added.favorited).toBe(true);
    expect(added.next.map((item) => item.id)).toEqual(['vt_cn']);

    const removed = toggleFavoriteTemplateList(added.next, tplCn, 2000);
    expect(removed.favorited).toBe(false);
    expect(removed.next).toEqual([]);

    const remote = parseGatewayFavoritesResponse(
      {
        items: [
          {
            id: 'tpl_live_2',
            title: '港风夜街漫步',
            durationSec: 12,
            thumbPath: '/media/t2.jpg',
            videoUrl: 'https://cdn.example.com/v2.mp4',
            category: 'ootd',
            tags: ['hk_retro'],
            saved_at: 5000,
          },
          {
            id: 'tpl_bad_url',
            title: '无效地址',
            durationSec: 10,
            thumbPath: 'http://cdn.example.com/bad.jpg',
            videoUrl: 'https://cdn.example.com/v.mp4',
            saved_at: 500,
          },
        ],
      },
      'https://cdn.example.com',
    );
    expect(remote).toHaveLength(2);
    expect(remote[0]?.coverAsset).toBe('https://cdn.example.com/media/t2.jpg');
    expect(remote[1]?.coverAsset).toBeUndefined();

    const merged = mergeFavoriteTemplateLists(added.next, remote);
    expect(merged.map((item) => item.id)).toEqual(['tpl_live_2', 'vt_cn', 'tpl_bad_url']);

    expect(resolveFavoriteCatalogTemplates(merged, [tplCn], 'mock').map((x) => x.id)).toEqual([
      'vt_cn',
    ]);
    expect(
      resolveFavoriteCatalogTemplates(merged, [] as typeof tplCn[], 'live').map((x) => x.id),
    ).toEqual(['tpl_live_2']);
  });

  it('inserts 收藏 tab at index 1 only when hasFavorites is true', () => {
    const sample = [{ category: 'guofeng' }, { category: 'gesture' }];
    expect(extractHomeFeedCategories(sample).map((c) => c.id)).toEqual([
      'recommended',
      'gesture',
      'guofeng',
    ]);
    expect(
      extractHomeFeedCategories(sample, [{ id: 'favorites', label: '收藏' }], {
        hasFavorites: false,
      }).map((c) => c.id),
    ).toEqual(['recommended', 'gesture', 'guofeng']);
    expect(
      extractHomeFeedCategories(sample, [{ id: 'favorites', label: '收藏' }], {
        hasFavorites: true,
      }),
    ).toEqual([
      { id: 'recommended', label: '推荐' },
      { id: 'favorites', label: '收藏' },
      { id: 'gesture', label: '手势舞' },
      { id: 'guofeng', label: '国风' },
    ]);
  });

  it('boosts fresh templates sharing style/action with favorites while self-deduping already saved items and keeping net state idempotent', () => {
    const catalog = [
      { id: 'vt_gala', category: 'jazz', aestheticStyle: 'old_money_gala', actionType: 'slow_lookback', tags: ['viral_transform'] },
      { id: 'vt_knit', category: 'gesture', aestheticStyle: 'pure_desire', actionType: 'gesture_dance', tags: ['pre_live_warmup'] },
      { id: 'vt_kpop', category: 'kpop', aestheticStyle: 'kpop_idol', actionType: 'kpop_beat', tags: ['fan_reward'] },
      { id: 'vt_beach', category: 'vibe_transform', aestheticStyle: 'island_sunset', actionType: 'outfit_transition', tags: ['viral_transform'] },
      { id: 'vt_cn', category: 'guofeng', aestheticStyle: 'cool_guofeng', actionType: 'slow_lookback', tags: ['viral_transform'] },
      { id: 'vt_street', category: 'ootd', aestheticStyle: 'quiet_luxury', actionType: 'street_walk', tags: ['outfit_testing'] },
    ];

    const ranked = rankTemplatesLocallyByPreferences(catalog, {
      favoriteTemplates: [catalog[4]], // vt_cn
    });
    expect(ranked[0]?.id).toBe('vt_gala');
    expect(ranked.indexOf(catalog[4])).toBeGreaterThan(ranked.indexOf(catalog[0]));

    // Repeated toggle on/off/on via sessionSignals must not inflate score beyond single favorite.
    const toggledOnce = rankTemplatesLocallyByPreferences(catalog, {
      sessionSignals: [
        { event_type: 'template_favorite', ts_ms: 1, template_id: 'vt_cn', category: 'guofeng', tags: ['slow_lookback', 'viral_transform'] },
      ],
    });
    const toggledMany = rankTemplatesLocallyByPreferences(catalog, {
      sessionSignals: [
        { event_type: 'template_favorite', ts_ms: 1, template_id: 'vt_cn', category: 'guofeng', tags: ['slow_lookback', 'viral_transform'] },
        { event_type: 'template_unfavorite', ts_ms: 2, template_id: 'vt_cn', category: 'guofeng', tags: ['slow_lookback', 'viral_transform'] },
        { event_type: 'template_favorite', ts_ms: 3, template_id: 'vt_cn', category: 'guofeng', tags: ['slow_lookback', 'viral_transform'] },
      ],
    });
    expect(toggledMany.map((x) => x.id)).toEqual(toggledOnce.map((x) => x.id));

    const unfavorited = rankTemplatesLocallyByPreferences(catalog, {
      sessionSignals: [
        { event_type: 'template_favorite', ts_ms: 1, template_id: 'vt_cn', category: 'guofeng', tags: ['slow_lookback'] },
        { event_type: 'template_unfavorite', ts_ms: 2, template_id: 'vt_cn', category: 'guofeng', tags: ['slow_lookback'] },
      ],
    });
    expect(unfavorited.map((x) => x.id)).toEqual(catalog.map((x) => x.id));
  });

  it('wires preview bookmark button, Home 收藏 tab, and scoped store persistence cleanly', async () => {
    const [modalSrc, homeSrc, storeSrc, docSrc] = await Promise.all([
      readRepoText('src/components/ui/TemplateVideoPreviewModal.tsx'),
      readRepoText('app/index.tsx'),
      readModuleOrSplitSource('src/stores/workbench-store.ts'),
      readRepoText('docs/home-recommendation-and-supply-loop.md'),
    ]);

    expect(modalSrc).toContain('Bookmark');
    expect(modalSrc).toContain("t('viewer.favoriteTemplate')");
    expect(ZH_CN_MESSAGES['viewer.favoriteTemplate']).toBe('收藏模板');
    expect(EN_MESSAGES['viewer.favoriteTemplate']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(modalSrc).toContain("t('viewer.unfavoriteTemplate')");
    expect(ZH_CN_MESSAGES['viewer.unfavoriteTemplate']).toBe('取消收藏模板');
    expect(EN_MESSAGES['viewer.unfavoriteTemplate']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(modalSrc).toContain('bottomActionsRow');
    expect(modalSrc).toContain('favoriteTemplateIds: props.favoriteTemplateIds');
    expect(modalSrc).not.toContain('metaPill');
    expect(modalSrc).not.toContain('·');
    expect(modalSrc).not.toContain('✦');

    expect(homeSrc).toContain('FAVORITE_TEMPLATE_FEED_CATEGORY_ID');
    expect(homeSrc).toContain('resolveFavoriteCatalogTemplates');
    expect(homeSrc).toContain('onToggleFavorite={handleToggleFavoriteTemplate}');
    expect(homeSrc).toContain('hasFavorites: favoriteCatalogTemplates.length > 0');
    expect(homeSrc).toContain('previewSessionTemplates');
    expect(homeSrc).toContain('handleOpenTemplatePreview');
    expect(homeSrc).toContain('templates={previewSessionTemplates ?? filteredTemplates}');
    expect(homeSrc).not.toContain('Bookmark');

    expect(storeSrc).toContain('toggleFavoriteTemplate');
    expect(storeSrc).toContain('loadStoredTemplateFavorites');
    expect(storeSrc).toContain('saveStoredTemplateFavorites');
    expect(storeSrc).toContain("'template_favorite'");
    expect(storeSrc).toContain("'template_unfavorite'");

    expect(docSrc).toContain('template_favorite');
    expect(docSrc).toContain('template_unfavorite');
    expect(docSrc).toContain('/api/influencer/v1/explore/favorites');
    expect(docSrc).not.toContain('·');
  });
});
