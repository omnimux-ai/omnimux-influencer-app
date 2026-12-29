import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  extractHomeFeedCategories,
  filterTemplatesByCategory,
  mapExploreFeedResponseToTemplates,
} from '../explore-adapter';
import {
  buildImpressionDedupeKey,
  classifyPreviewWatchOutcome,
  compactSessionSignals,
  createFeedEvent,
} from '../recommendation-events';
import {
  createDefaultUserPreferences,
  rankTemplatesLocallyByPreferences,
} from '../user-preferences';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

describe('home recommendation feed and preview signals contract', () => {
  it('wires HomeScreen with personalized recommended feed, pagination, refresh, and viewability tracking', async () => {
    const homeSrc = await readRepoText('app/index.tsx');
    expect(homeSrc).toContain("<Text style={styles.sectionTitle}>{t('home.templatesTitle')}</Text>");
    expect(ZH_CN_MESSAGES['home.templatesTitle']).toBe('爆款模板');
    expect(EN_MESSAGES['home.templatesTitle']).toBeTruthy();
    expect(EN_MESSAGES['home.templatesTitle']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(homeSrc).toContain("'recommended'");
    expect(homeSrc).toContain('extractHomeFeedCategories');
    expect(homeSrc).toContain('rankTemplatesLocallyByPreferences');
    expect(homeSrc).toContain('LazyLoadFooter');
    expect(homeSrc).toContain('RefreshControl');
    expect(homeSrc).toContain('buildImpressionDedupeKey');
    expect(homeSrc).toContain('onViewableItemsChanged');
    expect(homeSrc).toContain('onTemplateOpen={handleTemplateOpen}');
    expect(homeSrc).toContain('onPreviewOutcome={handlePreviewOutcome}');
    expect(homeSrc).toContain('onDislikeTemplate={handleDislikeTemplate}');
    expect(homeSrc).toContain('if (previewTemplate?.id === tpl.id)');
    expect(homeSrc).toContain('setPreviewTemplate(');
    expect(homeSrc).toContain('SpringPressable');
    expect(homeSrc).toContain('GlassSurface');
    expect(homeSrc).toContain('useThemeAccent');
    expect(homeSrc).toContain('formatTemplateDurationSec');
    expect(homeSrc).toContain('styles.templateMetaRow');
    expect(homeSrc).toContain('styles.templateDuration');
    expect(homeSrc).toMatch(/templateDuration:\s*\{[\s\S]*?tabular-nums/);
    expect(homeSrc).not.toContain('durationPill');
    expect(homeSrc).not.toContain('durPill');
    expect(homeSrc).not.toContain('·');
    expect(homeSrc).not.toContain('✦');
  });

  it('wires TemplateVideoPreviewModal with watch outcome tracking and dislike action menu', async () => {
    const modalSrc = await readRepoText('src/components/ui/TemplateVideoPreviewModal.tsx');
    expect(modalSrc).toContain('classifyPreviewWatchOutcome');
    expect(modalSrc).toContain('onTemplateOpen');
    expect(modalSrc).toContain('onPreviewOutcome');
    expect(modalSrc).toContain('onDislikeTemplate');
    expect(modalSrc).toContain('MoreHorizontal');
    expect(modalSrc).toContain('EyeOff');
    expect(modalSrc).toContain("t('viewer.dislikeTemplate')");
    expect(ZH_CN_MESSAGES['viewer.dislikeTemplate']).toBe('减少此类推荐');
    expect(EN_MESSAGES['viewer.dislikeTemplate']).toBeTruthy();
    expect(EN_MESSAGES['viewer.dislikeTemplate']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(modalSrc).toContain('playToEnd');
    expect(modalSrc).toContain('timeUpdate');
    expect(modalSrc).not.toContain('metaPill');
    expect(modalSrc).not.toContain('·');
    expect(modalSrc).not.toContain('✦');
  });

  it('wires workbench store with loadExploreFeed, explicit 404 fallback, feedEventQueue, dislikeTemplate, and rec_trace_id', async () => {
    const storeSrc = await readModuleOrSplitSource('src/stores/workbench-store.ts');
    expect(storeSrc).toContain('loadExploreFeed(');
    expect(storeSrc).toContain('gatewayApi.fetchExploreFeed(');
    expect(storeSrc).toContain('err instanceof GatewayError && err.status === 404');
    expect(storeSrc).toContain('gatewayApi.fetchExplore(token)');
    expect(storeSrc).toContain('rankTemplatesLocallyByPreferences(');
    expect(storeSrc).toContain('feedEventQueue.configureSession(');
    expect(storeSrc).toContain('feedEventQueue.enqueue(');
    expect(storeSrc).toContain('feedEventQueue.clear()');
    expect(storeSrc).toContain('dislikeTemplate(');
    expect(storeSrc).toContain('rec_trace_id: snapshotRecTraceId');
    expect(storeSrc).toContain('exploreFeedRequestEpoch');
    expect(storeSrc).toContain('exploreTemplatesCategory: string | null;');
    expect(storeSrc).toContain('shouldResetExploreTemplatesOnCategoryLoad(');
    expect(storeSrc).toContain('liveExploreTemplates: [],');
    expect(storeSrc).toContain('exploreTemplatesCategory: targetCategory,');
    expect(storeSrc).toContain('exploreTemplatesCategory: EXPLORE_ALL_CATEGORIES_KEY,');
    expect(storeSrc).toMatch(/loadingExplore:\s*!cachedCategory,\s*loadingMoreExplore:\s*false/);

    const homeSrc = await readRepoText('app/index.tsx');
    expect(homeSrc).toContain('exploreTemplatesCategory');
    expect(homeSrc).toContain('isLiveExploreCategoryStale');
    expect(homeSrc).toContain('resolveVisibleLiveExploreTemplates');
    expect(homeSrc).toContain('categoryMismatch: isCategoryStale');
  });

  it('promotes matching women-only templates to the top row and hides disliked templates immediately', () => {
    const mockCatalog = [
      { id: 'vt_gala', category: 'jazz', aestheticStyle: 'old_money_gala', actionType: 'slow_lookback', tags: ['old_money_gala'] },
      { id: 'vt_knit', category: 'gesture', aestheticStyle: 'pure_desire', actionType: 'gesture_dance', tags: ['pure_desire'] },
      { id: 'vt_kpop', category: 'kpop', aestheticStyle: 'kpop_idol', actionType: 'kpop_beat', tags: ['kpop_idol'] },
      { id: 'vt_beach', category: 'vibe_transform', aestheticStyle: 'island_sunset', actionType: 'outfit_transition', tags: ['island_sunset'] },
      { id: 'vt_cn', category: 'guofeng', aestheticStyle: 'cool_guofeng', actionType: 'slow_lookback', tags: ['cool_guofeng'] },
      { id: 'vt_street', category: 'ootd', aestheticStyle: 'quiet_luxury', actionType: 'street_walk', tags: ['quiet_luxury'] },
    ];
    const prefs = {
      ...createDefaultUserPreferences(1000),
      creatorRole: 'short_video_creator' as const,
      styleTags: ['pure_desire', 'cool_guofeng'] as ('pure_desire' | 'cool_guofeng')[],
      onboardingStatus: 'completed' as const,
    };

    const ranked = rankTemplatesLocallyByPreferences(mockCatalog, { preferences: prefs });
    const topTwoIds = ranked.slice(0, 2).map((item) => item.id).sort();
    expect(topTwoIds).toEqual(['vt_cn', 'vt_knit']);

    const afterDislike = rankTemplatesLocallyByPreferences(mockCatalog, {
      preferences: prefs,
      dislikedTemplateIds: ['vt_cn'],
    });
    expect(afterDislike.some((item) => item.id === 'vt_cn')).toBe(false);
    expect(afterDislike[0]?.id).toBe('vt_knit');

    const categories = extractHomeFeedCategories(ranked);
    expect(categories[0]).toEqual({ id: 'recommended', label: '推荐' });
    expect(filterTemplatesByCategory(ranked, 'recommended').length).toBe(6);
    expect(filterTemplatesByCategory(ranked, 'guofeng').map((x) => x.id)).toEqual(['vt_cn']);
  });

  it('dedupes impressions per session/category/template and keeps only non-impression session signals', () => {
    const key1 = buildImpressionDedupeKey('sess_a', 'vt_cn', 'recommended');
    const key2 = buildImpressionDedupeKey('sess_a', 'vt_cn', 'recommended');
    const key3 = buildImpressionDedupeKey('sess_a', 'vt_cn', 'guofeng');
    expect(key1).toBe(key2);
    expect(key1).not.toBe(key3);

    const signals = compactSessionSignals([
      createFeedEvent({ event_type: 'template_impression', template_id: 'vt_cn', category: 'recommended' }),
      createFeedEvent({ event_type: 'template_open', template_id: 'vt_cn', category: 'guofeng' }),
      createFeedEvent({ event_type: 'preview_loop_ge2', template_id: 'vt_knit', category: 'gesture', tags: ['pure_desire'] }),
    ]);
    expect(signals.length).toBe(2);
    expect(signals[0]?.event_type).toBe('template_open');
    expect(signals[1]?.event_type).toBe('preview_loop_ge2');

    expect(classifyPreviewWatchOutcome({ watchMs: 800, durationMs: 12000, loopCount: 0 })).toBe('quick_skip');
    expect(classifyPreviewWatchOutcome({ watchMs: 800, durationMs: 12000, loopCount: 0, clickedRemake: true })).toBeNull();
    expect(classifyPreviewWatchOutcome({ watchMs: 11000, durationMs: 12000, loopCount: 0 })).toBe('preview_complete');
    expect(classifyPreviewWatchOutcome({ watchMs: 25000, durationMs: 12000, loopCount: 2 })).toBe('preview_loop_ge2');
  });

  it('normalizes explore feed pagination and rec_trace_id safely', () => {
    const mapped = mapExploreFeedResponseToTemplates(
      {
        feed_mode: 'personalized',
        rec_trace_id: 'tr_abc123',
        next_cursor: 'cur_2',
        has_more: true,
        categories: [{ id: 'guofeng', label: '国风' }],
        items: [
          {
            id: 'tpl_1',
            title: '清冷新中式回眸',
            mode: 'motion',
            videoUrl: 'https://example.com/v1.mp4',
            thumbPath: 'https://example.com/t1.jpg',
            durationSec: 12,
            category: 'guofeng',
            tags: ['cool_guofeng'],
          },
        ],
      },
      'https://example.com',
    );
    expect(mapped.feedMode).toBe('personalized');
    expect(mapped.hasMore).toBe(true);
    expect(mapped.nextCursor).toBe('cur_2');
    expect(mapped.items[0]?.recTraceId).toBe('tr_abc123');
    expect(mapped.categories[0]).toEqual({ id: 'recommended', label: '推荐' });
  });
});
