import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import ts from 'typescript';
import {
  EXPLORE_FEED_CACHE_HARD_TTL_MS,
  EXPLORE_FEED_CACHE_MAX_ITEMS,
  EXPLORE_FEED_CACHE_SOFT_STALE_MS,
  EXPLORE_FEED_CACHE_TTL_MS,
  isExploreFeedCacheSoftStale,
  parseExploreFeedCachePayload,
} from '../explore-feed-cache';
import { getExploreFeedCacheFileName } from '../identity-scope';
import { selectHomeRecentWorks } from '../live-adapters';
import { buildPublicStyleCards, type PublicStyleAsset } from '../public-style-assets';
import type { SessionRealtimeSignal } from '../recommendation-events';
import { normalizeExploreTags } from '../recommendation-taxonomy';
import { compileStylingRecipePrompt } from '../styling';
import type { InfluencerTask } from '../types';
import {
  rankTemplatesLocallyByPreferences,
  type RankableExploreTemplate,
} from '../user-preferences';
import { groupAdaptiveGridRows } from '../work-preview';

interface BunRuntime {
  file: (u: URL) => {
    text: () => Promise<string>;
    exists: () => Promise<boolean>;
  };
  fileURLToPath: (u: URL) => string;
  Glob: new (pattern: string) => {
    scanSync: (opts: { cwd: string }) => Iterable<string>;
  };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);
const REPO_ROOT_PATH = bunRuntime.fileURLToPath(REPO_ROOT_URL);

function naiveRankTemplates<T extends RankableExploreTemplate>(
  templates: readonly T[],
  opts: {
    favoriteTemplates: readonly RankableExploreTemplate[];
    dislikedTemplateIds?: readonly string[];
    sessionSignals?: readonly SessionRealtimeSignal[];
  },
): T[] {
  const disliked = new Set((opts.dislikedTemplateIds ?? []).map((id) => id.trim()).filter(Boolean));
  const signalTagWeights = new Map<string, number>();
  const signalCatWeights = new Map<string, number>();
  for (const sig of opts.sessionSignals ?? []) {
    if (sig.event_type === 'dislike_template' && sig.template_id) {
      disliked.add(sig.template_id.trim());
      continue;
    }
    const w =
      sig.event_type === 'remake_click'
        ? 4
        : sig.event_type === 'template_open'
          ? 1.5
          : sig.event_type === 'quick_skip'
            ? -1.5
            : 0;
    if (w === 0) continue;
    if (sig.category) {
      const cat = sig.category.trim().toLowerCase();
      if (cat) signalCatWeights.set(cat, (signalCatWeights.get(cat) ?? 0) + w);
    }
    for (const tag of normalizeExploreTags(sig.tags ?? [])) {
      signalTagWeights.set(tag, (signalTagWeights.get(tag) ?? 0) + w);
    }
  }

  const favById = new Map<string, RankableExploreTemplate>();
  for (const fav of opts.favoriteTemplates) {
    if (fav.id.trim()) favById.set(fav.id.trim(), fav);
  }

  const visible = templates.filter((item) => !disliked.has(item.id));
  const scored = visible.map((item, idx) => {
    let score = 0;
    const itemCat = (item.category ?? '').trim().toLowerCase();
    const itemAesthetic = (item.aestheticStyle ?? '').trim().toLowerCase();
    const itemAction = (item.actionType ?? '').trim().toLowerCase();
    const tagSet = new Set(normalizeExploreTags(item.tags ?? []));
    if (itemAesthetic) tagSet.add(itemAesthetic);
    if (itemAction) tagSet.add(itemAction);

    if (itemCat) score += signalCatWeights.get(itemCat) ?? 0;
    for (const tag of tagSet) {
      score += signalTagWeights.get(tag) ?? 0;
    }

    if (favById.size > 0) {
      let catMatches = 0;
      const tagAffinity = new Map<string, number>();
      for (const [favId, fav] of favById.entries()) {
        if (favId === item.id) continue;
        const favCat = (fav.category ?? '').trim().toLowerCase();
        const favAesthetic = (fav.aestheticStyle ?? '').trim().toLowerCase();
        const favAction = (fav.actionType ?? '').trim().toLowerCase();
        if (itemCat && favCat === itemCat) catMatches += 1;
        if (favAesthetic && tagSet.has(favAesthetic)) {
          tagAffinity.set(favAesthetic, (tagAffinity.get(favAesthetic) ?? 0) + 5);
        }
        if (favAction && favAction !== favAesthetic && tagSet.has(favAction)) {
          tagAffinity.set(favAction, (tagAffinity.get(favAction) ?? 0) + 5);
        }
        for (const tag of normalizeExploreTags(fav.tags ?? [])) {
          if (tag === favAesthetic || tag === favAction) continue;
          if (tagSet.has(tag)) {
            tagAffinity.set(tag, (tagAffinity.get(tag) ?? 0) + 2);
          }
        }
      }
      if (catMatches > 0) score += Math.min(6, catMatches * 2);
      for (const val of tagAffinity.values()) {
        score += Math.min(10, val);
      }
      if (favById.has(item.id)) score -= 0.4;
    }

    return { item, score, idx, aesthetic: itemAesthetic, action: itemAction };
  });

  scored.sort((a, b) => (a.score !== b.score ? b.score - a.score : a.idx - b.idx));

  const remaining = scored.slice();
  const output: T[] = [];
  const windowAesthetics: string[] = [];
  const windowActions: string[] = [];
  while (remaining.length > 0) {
    let pickIdx = 0;
    if (output.length >= 2) {
      const recentAes = windowAesthetics.slice(-3);
      const recentAct = windowActions.slice(-3);
      for (let i = 0; i < remaining.length; i += 1) {
        const cand = remaining[i];
        const aesCount = cand.aesthetic
          ? recentAes.filter((x) => x === cand.aesthetic).length
          : 0;
        const actCount = cand.action ? recentAct.filter((x) => x === cand.action).length : 0;
        if (aesCount < 2 && actCount < 2) {
          pickIdx = i;
          break;
        }
      }
    }
    const [chosen] = remaining.splice(pickIdx, 1);
    output.push(chosen.item);
    windowAesthetics.push(chosen.aesthetic);
    windowActions.push(chosen.action);
  }
  return output;
}

describe('perf optimizations equivalence & safety', () => {
  it('resolves every lucide-react-native named import to an existing ESM icon file', async () => {
    const pluginPath = bunRuntime.fileURLToPath(
      new URL('scripts/babel/lucide-direct-import.cjs', REPO_ROOT_URL),
    );
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { toLucideKebabCase } = require(pluginPath) as {
      toLucideKebabCase: (name: string) => string;
    };
    const files = [
      ...Array.from(new bunRuntime.Glob('app/**/*.ts*').scanSync({ cwd: REPO_ROOT_PATH })),
      ...Array.from(new bunRuntime.Glob('src/**/*.ts*').scanSync({ cwd: REPO_ROOT_PATH })),
    ].filter((rel) => !rel.includes('__tests__/'));

    const missing: string[] = [];
    const nonNamed: string[] = [];
    let checkedCount = 0;

    for (const rel of files) {
      const content = await bunRuntime.file(new URL(rel, REPO_ROOT_URL)).text();
      if (!content.includes('lucide-react-native')) continue;
      const sf = ts.createSourceFile(
        rel,
        content,
        ts.ScriptTarget.Latest,
        true,
        rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      );
      ts.forEachChild(sf, (node) => {
        if (!ts.isImportDeclaration(node)) return;
        if (!ts.isStringLiteral(node.moduleSpecifier)) return;
        if (node.moduleSpecifier.text !== 'lucide-react-native') return;
        if (node.importClause?.isTypeOnly) return;
        const bindings = node.importClause?.namedBindings;
        if (node.importClause?.name || !bindings || !ts.isNamedImports(bindings)) {
          nonNamed.push(rel);
          return;
        }
        const pendingChecks: { importedName: string; kebab: string }[] = [];
        for (const spec of bindings.elements) {
          if (spec.isTypeOnly) continue;
          const importedName = (spec.propertyName ?? spec.name).text;
          const kebab = toLucideKebabCase(importedName);
          checkedCount += 1;
          pendingChecks.push({ importedName, kebab });
        }
        for (const item of pendingChecks) {
          // Recorded via deferred promise list below so AST visitor stays synchronous.
          missing.push(`${rel}:__CHECK__:${item.importedName}:${item.kebab}`);
        }
      });
    }

    const candidates = missing.splice(0, missing.length);
    for (const entry of candidates) {
      const markerIdx = entry.indexOf(':__CHECK__:');
      const rel = entry.slice(0, markerIdx);
      const [importedName, kebab] = entry.slice(markerIdx + ':__CHECK__:'.length).split(':');
      const exists = await bunRuntime
        .file(new URL(`node_modules/lucide-react-native/dist/esm/icons/${kebab}.mjs`, REPO_ROOT_URL))
        .exists();
      if (!exists) {
        missing.push(`${rel}: ${importedName} -> ${kebab}.mjs`);
      }
    }

    expect(checkedCount).toBeGreaterThan(20);
    expect(nonNamed).toEqual([]);
    expect(missing).toEqual([]);
  });

  it('matches naive preference ranking exactly with favorites self-exclusion, caps, dislikes, ties, and diversity', () => {
    const categories = ['dance', 'fashion', 'beauty', 'campus'] as const;
    const aesthetics = ['korean_soft', 'glam', 'vintage', 'minimal'] as const;
    const actions = ['hair_flip', 'turn_around', 'catwalk', 'hand_dance'] as const;
    const templates: RankableExploreTemplate[] = Array.from({ length: 40 }, (_, i) => ({
      id: `tpl_${i}`,
      category: categories[i % categories.length],
      aestheticStyle: aesthetics[i % aesthetics.length],
      actionType: actions[(i * 3) % actions.length],
      tags: [`tag_${i % 5}`, aesthetics[i % aesthetics.length], i % 7 === 0 ? 'hot' : 'daily'],
    }));
    const favorites = templates.filter((_, i) => i % 4 === 0 || i === 1 || i === 5);
    const dislikedTemplateIds = ['tpl_2', 'tpl_11'];
    const signals: SessionRealtimeSignal[] = [
      {
        event_type: 'remake_click',
        template_id: 'tpl_3',
        category: 'beauty',
        tags: ['tag_1', 'glam'],
        ts_ms: 1,
      },
      {
        event_type: 'dislike_template',
        template_id: 'tpl_13',
        ts_ms: 2,
      },
    ];

    const actual = rankTemplatesLocallyByPreferences(templates, {
      favoriteTemplates: favorites,
      dislikedTemplateIds,
      sessionSignals: signals,
    });
    const expected = naiveRankTemplates(templates, {
      favoriteTemplates: favorites,
      dislikedTemplateIds,
      sessionSignals: signals,
    });

    expect(actual.map((t) => t.id)).toEqual(expected.map((t) => t.id));
    expect(actual.some((t) => t.id === 'tpl_2' || t.id === 'tpl_11' || t.id === 'tpl_13')).toBe(
      false,
    );
  });

  it('keeps normalizeExploreTags, selectHomeRecentWorks, groupAdaptiveGridRows, and buildPublicStyleCards accurate', () => {
    expect(normalizeExploreTags(['Glam', ' glam ', 'K-Pop', 'k-pop', ''])).toEqual([
      'glam',
      'k-pop',
    ]);
    expect(normalizeExploreTags(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'a'])).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
    ]);

    const makeTask = (
      id: string,
      status: InfluencerTask['status'],
      kind: InfluencerTask['kind'] = 'video',
    ): InfluencerTask => ({
      task_id: id,
      kind,
      status,
      title: id,
      progress: 0,
      created_at: 1,
    });

    const works = [
      makeTask('s1', 'succeeded', 'style_extract'),
      makeTask('c1', 'succeeded'),
      makeTask('a1', 'running'),
      makeTask('c2', 'succeeded'),
      makeTask('a2', 'queued'),
      makeTask('c3', 'succeeded'),
    ];
    expect(selectHomeRecentWorks(works, 4).map((w) => w.task_id)).toEqual([
      'a1',
      'a2',
      'c1',
      'c2',
    ]);

    const rows = groupAdaptiveGridRows(
      [
        { id: 'p1', ratio: 0.75 },
        { id: 'w1', ratio: 16 / 9 },
        { id: 'p2', ratio: 0.75 },
        { id: 'p3', ratio: 0.75 },
      ],
      {
        getKey: (x) => x.id,
        getAspectRatio: (x) => x.ratio,
      },
    );
    expect(rows.map((r) => (r.kind === 'wide' ? `W:${r.item.id}` : `P:${r.items.map((x) => x.id).join(',')}`))).toEqual([
      'P:p1,p2',
      'W:w1',
      'P:p3',
    ]);

    const sampleAssets: PublicStyleAsset[] = [
      {
        id: 'asset_1',
        revision: '1',
        market: 'cn',
        usage: 'costume',
        title: '裙装',
        tags: [],
        defaultVariant: 'orig',
        variants: [{ key: 'orig', imageUrl: 'https://example.com/1.jpg', width: 600, height: 800 }],
      },
      {
        id: 'asset_2',
        revision: '1',
        market: 'cn',
        usage: 'costume',
        title: '风衣',
        tags: [],
        defaultVariant: 'orig',
        variants: [{ key: 'orig', imageUrl: 'https://example.com/2.jpg', width: 600, height: 800 }],
      },
    ];
    const cards = buildPublicStyleCards(
      sampleAssets,
      [sampleAssets[0]],
      [{ id: 'col_1', title: '精选', items: [{ assetId: 'asset_1' }, { assetId: 'asset_1' }] }],
      'costume',
    );
    expect(cards.map((c) => c.asset.id)).toEqual(['asset_1', 'asset_2']);
  });

  it('produces deterministic styling prompts across repeated cached calls', () => {
    const input = {
      source: 'styling' as const,
      selection: {
        hair: ['fh_french_wave'],
        costume: ['fc_velvet_gown'],
      },
    };
    const first = compileStylingRecipePrompt(input);
    const second = compileStylingRecipePrompt(input);
    expect(second).toBe(first);
    expect(typeof first).toBe('string');
    expect((first ?? '').length).toBeGreaterThan(20);
  });

  it('validates explore feed cache TTL, clock skew, item cap, entry sanitization, and account scoping', () => {
    const now = 1_700_000_000_000;
    const validItem = (idx: number) => ({
      id: `tpl_${idx}`,
      title: `模板 ${idx}`,
      duration: 12,
      coverAsset: `https://example.com/cover_${idx}.jpg`,
      remoteVideoUrl: `https://example.com/video_${idx}.mp4`,
      framing: 'full_body',
      mode: 'recreate',
    });

    const expiredPayload = JSON.stringify({
      version: 1,
      savedAt: now - EXPLORE_FEED_CACHE_TTL_MS - 1,
      category: 'recommended',
      feedMode: 'personalized',
      categories: [],
      templates: [validItem(0)],
    });
    expect(parseExploreFeedCachePayload(expiredPayload, now)).toBeNull();

    const futurePayload = JSON.stringify({
      version: 1,
      savedAt: now + 120_000,
      category: 'recommended',
      feedMode: 'personalized',
      categories: [],
      templates: [validItem(0)],
    });
    expect(parseExploreFeedCachePayload(futurePayload, now)).toBeNull();

    const cappedAndMixed = JSON.stringify({
      version: 1,
      savedAt: now - 1000,
      category: 'recommended',
      feedMode: 'cold_start',
      categories: [{ id: 'recommended', label: '推荐' }, { id: '', label: 'bad' }],
      templates: [
        { id: 'bad_http', title: 'Bad', duration: 5, coverAsset: 'file:///tmp/x.jpg' },
        ...Array.from({ length: EXPLORE_FEED_CACHE_MAX_ITEMS + 5 }, (_, i) => ({
          ...validItem(i),
          framing: i === 0 ? 'invalid_framing' : 'full_body',
          mode: i === 0 ? 'invalid_mode' : 'recreate',
        })),
      ],
    });
    const parsed = parseExploreFeedCachePayload(cappedAndMixed, now);
    expect(parsed).not.toBeNull();
    expect(parsed?.templates.length).toBe(EXPLORE_FEED_CACHE_MAX_ITEMS);
    expect(parsed?.templates[0].id).toBe('tpl_0');
    expect(parsed?.templates[0].framing).toBeUndefined();
    expect(parsed?.templates[0].mode).toBeUndefined();
    expect(parsed?.templates[1].framing).toBe('full_body');
    expect(parsed?.templates[1].mode).toBe('recreate');
    expect(parsed?.categories).toEqual([{ id: 'recommended', label: '推荐' }]);

    expect(getExploreFeedCacheFileName('guest')).not.toBe(
      getExploreFeedCacheFileName('user_alice'),
    );
    expect(getExploreFeedCacheFileName('user_alice')).not.toBe(
      getExploreFeedCacheFileName('user_bob'),
    );

    const originPayload = JSON.stringify({
      version: 1,
      savedAt: now - 1000,
      apiOrigin: 'https://api.shuangziyun.cn',
      category: 'recommended',
      feedMode: 'personalized',
      categories: [],
      templates: [validItem(0)],
    });
    expect(
      parseExploreFeedCachePayload(originPayload, now, 'https://api.shuangziyun.cn')?.apiOrigin,
    ).toBe('https://api.shuangziyun.cn');
    expect(parseExploreFeedCachePayload(originPayload, now, 'https://omnimux.ai')).toBeNull();
    expect(
      parseExploreFeedCachePayload(cappedAndMixed, now, 'https://api.shuangziyun.cn'),
    ).toBeNull();

    // Soft-stale SWR: >15m but <=7d loads immediately flagged isStale=true; >7d hard-evicts.
    const softStalePayload = JSON.stringify({
      version: 1,
      savedAt: now - EXPLORE_FEED_CACHE_SOFT_STALE_MS - 60_000,
      apiOrigin: 'https://omnimux.ai',
      category: 'recommended',
      feedMode: 'personalized',
      categories: [],
      templates: [validItem(0)],
    });
    const swr = parseExploreFeedCachePayload(softStalePayload, now, 'https://omnimux.ai', {
      maxAgeMs: EXPLORE_FEED_CACHE_HARD_TTL_MS,
    });
    expect(swr).not.toBeNull();
    expect(swr?.isStale).toBe(true);
    expect(isExploreFeedCacheSoftStale(now - 60_000, now)).toBe(false);
    expect(isExploreFeedCacheSoftStale(now - EXPLORE_FEED_CACHE_SOFT_STALE_MS - 1, now)).toBe(true);

    const hardExpiredPayload = JSON.stringify({
      version: 1,
      savedAt: now - EXPLORE_FEED_CACHE_HARD_TTL_MS - 1,
      apiOrigin: 'https://omnimux.ai',
      category: 'recommended',
      feedMode: 'personalized',
      categories: [],
      templates: [validItem(0)],
    });
    expect(
      parseExploreFeedCachePayload(hardExpiredPayload, now, 'https://omnimux.ai', {
        maxAgeMs: EXPLORE_FEED_CACHE_HARD_TTL_MS,
      }),
    ).toBeNull();
  });

  it('guards cold-start auto-load, single-read session storage, and Live empty init', async () => {
    const readRepoText = (relPath: string) =>
      bunRuntime.file(new URL(`../../../../${relPath}`, import.meta.url)).text();
    const [wbSrc, sessionSrc, authSrc, localeSrc, catalogSrc, indexSrc, splashPluginSrc] =
      await Promise.all([
        readModuleOrSplitSource('src/stores/workbench-store.ts'),
        readRepoText('src/services/auth/secure-session.ts'),
        readRepoText('src/stores/auth-store.ts'),
        readRepoText('src/stores/locale-store.ts'),
        readRepoText('src/services/api/starmiro-catalog.ts'),
        readRepoText('app/index.tsx'),
        readRepoText('scripts/expo/with-dark-splash.cjs'),
      ]);
    expect(wbSrc).toContain('const IS_INITIAL_LIVE = getInitialDataMode() === \'live\';');
    expect(wbSrc).toContain("const DEMO_WORK_IDS = new Set(['w1', 'w2', 'w3', 'w4', 'w5']);");
    expect(wbSrc).toContain('exploreCategoryCache.clear()');
    expect(wbSrc).toContain('rememberExploreCategoryCache(');
    expect(sessionSrc).toContain('export async function readStoredSession()');
    expect(sessionSrc).toContain("const SESSION_KEY = 'xingjingpai_session_v1';");
    expect(authSrc).toContain('await readStoredSession()');
    expect(localeSrc).toContain("if (getAppEdition() === 'cn')");
    expect(catalogSrc).toContain('get furniture():');
    expect(indexSrc).toContain('hydrated: initialized && hydratedScope !== null');
    expect(splashPluginSrc).toContain('appearance="dark"');
    expect(splashPluginSrc).not.toContain('SplashScreenLogo');
  });
});
