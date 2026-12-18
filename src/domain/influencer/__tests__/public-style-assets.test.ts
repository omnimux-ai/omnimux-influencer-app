import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import {
  PublicStyleCatalogError,
  buildPublicStyleCards,
  orderFeaturedStyleAssets,
  publicStyleReferenceKey,
  readPublicStyleCollections,
  readPublicStylePage,
  readResolvedPublicStyleUrls,
  selectPublicStyleAsset,
  type PublicStyleReference,
} from '../public-style-assets';
import {
  DEFAULT_STYLE_OVERRIDES,
  buildMotionReferencePlan,
  compileRemakePrompt,
  motionPromptReferences,
  prepareRemakeStyleReferences,
} from '../remake-recipe';
import { gatewayApi } from '@/services/api/gateway-client';

const apiBase = 'https://gateway.example';
const embeddedPath = '/api/reference-templates/costume-new-chinese/asset/back';
const costume = {
  id: 'costume-new-chinese',
  market: 'cn',
  revision: 'r1',
  media_type: 'image',
  title: 'New-Chinese silk jacket',
  title_zh: '新中式盘扣',
  safety: 'sfw',
  usages: ['costume', 'style'],
  surfaces: ['web', 'desktop', 'app'],
  thumb_url: 'https://media.example/thumb.webp',
  variants: [
    { key: 'front', url: 'https://media.example/front.webp', angle: 'front' },
    { key: 'back', url: embeddedPath, angle: 'back' },
  ],
  default_variant: 'front',
};
const robe = { ...costume, id: 'costume-robe', title_zh: '长袍' };
const page = { version: 'release-1', page: 1, has_more: true, items: [costume, robe] };
const appCollections = {
  version: 'release-1',
  collections: [
    {
      id: 'curated-app',
      title: '星镜拍精选',
      surfaces: ['app'],
      items: [
        { asset_id: robe.id, usage: 'costume' },
        { asset_id: costume.id, usage: 'costume', variant: 'back', title: '盘扣背面' },
        { asset_id: costume.id, usage: 'style', variant: 'front' },
        { asset_id: costume.id, usage: 'costume', variant: 'back' },
        { asset_id: costume.id, usage: 'costume', variant: 'missing' },
      ],
    },
    {
      id: 'web-featured',
      title: 'Web 精选',
      surfaces: ['web'],
      items: [{ asset_id: costume.id }],
    },
  ],
};

const frontRef: PublicStyleReference = { asset_id: costume.id, revision: 'r1', variant: 'front', usage: 'costume' };
const person = {
  id: 'creator',
  name: '主播示例',
  polishLabel: '原图质感',
  makeupLabel: '原图妆容',
  has360: false,
  shots: { front: 'https://media.example/person.webp' },
  previewAsset: 'https://media.example/person.webp',
};

describe('public style asset catalog for App', () => {
  it('keeps the App creative-image subset and the chosen variant’s revision and URL', () => {
    const parsed = readPublicStylePage({
      ...page,
      items: [
        costume,
        { ...costume, id: 'web-only', surfaces: ['web'] },
        { ...costume, id: 'preview-only', usages: ['preview'] },
        { ...costume, id: 'a-video', media_type: 'video' },
        { ...costume, id: 'pending', safety: 'pending' },
        { ...costume, id: 'outside-cn', market: 'non-cn' },
        { ...costume, id: 'unmarked', market: undefined },
        { ...costume, id: 'invalid-market', market: 'other' },
      ],
    }, 'costume', apiBase);
    expect(parsed).toMatchObject({ version: 'release-1', page: 1, hasMore: true });
    expect(parsed.assets.map((item) => item.id)).toEqual([costume.id]);
    expect(parsed.assets[0]).toMatchObject({
      title: '新中式盘扣',
      titleEn: 'New-Chinese silk jacket',
    });
    expect(parsed.assets[0].description).toBeUndefined();
    expect(parsed.assets[0].tags).toBeUndefined();

    const hairParsed = readPublicStylePage({
      ...page,
      items: [{
        ...costume,
        id: 'hair-test',
        usages: ['hair'],
        title: 'Hair Test',
        title_zh: 'Hair Test',
        description: 'Female hairstyle reference: layered bangs',
        tags: ['分层', '分层', ''],
      }],
    }, 'hair', apiBase);
    expect(hairParsed.assets[0]).toMatchObject({
      title: 'Hair Test',
      description: 'Female hairstyle reference: layered bangs',
      tags: ['分层'],
    });
    expect(hairParsed.assets[0].titleEn).toBeUndefined();

    const back = selectPublicStyleAsset(parsed.assets[0], 'costume', 'back');
    expect(back).toEqual({
      title: '新中式盘扣',
      market: 'cn',
      imageUrl: apiBase + embeddedPath,
      ref: { ...frontRef, variant: 'back' },
    });
    expect(() => selectPublicStyleAsset(parsed.assets[0], 'costume', 'missing'))
      .toThrow(PublicStyleCatalogError);
    expect(() => selectPublicStyleAsset(parsed.assets[0], 'style', 'front')).toThrow(PublicStyleCatalogError);
    expect(() => readPublicStylePage({ version: 'missing-items' }, 'costume', apiBase))
      .toThrow(PublicStyleCatalogError);
  });

  it('excludes assets marked facets.gender=male while keeping female, unisex, and untagged items', () => {
    const parsed = readPublicStylePage({
      ...page,
      items: [
        { ...costume, id: 'costume-female', facets: { gender: 'female' } },
        { ...costume, id: 'costume-male', facets: { gender: 'male' } },
        { ...costume, id: 'costume-male-upper', facets: { gender: ' Male ' } },
        { ...costume, id: 'costume-unisex', facets: { gender: 'unisex' } },
        { ...costume, id: 'costume-no-gender', facets: { category: 'modern' } },
        { ...costume, id: 'costume-no-facets' },
      ],
    }, 'costume', apiBase);
    expect(parsed.assets.map((item) => item.id)).toEqual([
      'costume-female',
      'costume-unisex',
      'costume-no-gender',
      'costume-no-facets',
    ]);
  });

  it('omits list thumbnails that would fetch a source image', () => {
    const parsed = readPublicStylePage({
      ...page, items: [
        { ...costume, thumb_url: costume.variants[0].url },
        { ...robe, thumb_url: undefined },
      ],
    }, 'costume', apiBase);
    expect(parsed.assets.map((item) => item.imageUrl)).toEqual([undefined, undefined]);
    expect(selectPublicStyleAsset(parsed.assets[0], 'costume', 'back').imageUrl)
      .toBe(apiBase + embeddedPath);
  });

  it('keeps authorized ordinary results when the curated list or its assets are unavailable', () => {
    const { assets } = readPublicStylePage(page, 'costume', apiBase);
    const { collections } = readPublicStyleCollections(appCollections);
    const expected = [
      { key: costume.id, title: '新中式盘扣' },
      { key: robe.id, title: '长袍' },
    ];
    expect(buildPublicStyleCards(assets, [], [], 'costume')).toMatchObject(expected);
    expect(buildPublicStyleCards(assets, [], collections, 'costume')).toMatchObject(expected);
  });

  it('uses the collection order, title and explicit variant without exposing other surfaces', () => {
    const { collections } = readPublicStyleCollections(appCollections);
    const { assets } = readPublicStylePage(page, 'costume', apiBase);
    expect(collections.map((collection) => collection.id)).toEqual(['curated-app']);
    expect(orderFeaturedStyleAssets(assets, collections, 'costume').map((item) => [
      item.ref.asset_id,
      item.ref.variant,
      item.title,
    ])).toEqual([
      [robe.id, 'front', '长袍'],
      [costume.id, 'back', '盘扣背面'],
    ]);
  });

  it('resolves curated aliases to canonical pins and gives canonical IDs priority', () => {
    const { assets } = readPublicStylePage({
      ...page, items: [{ ...costume, aliases: ['old-coat', robe.id, '../invalid'] }, robe],
    }, 'costume', apiBase);
    const { collections } = readPublicStyleCollections({
      ...appCollections,
      collections: [{
        ...appCollections.collections[0],
        items: [
          { asset_id: 'old-coat', variant: 'back', title: '盘扣背面' },
          { asset_id: costume.id, variant: 'back', title: '重复条目' },
          { asset_id: robe.id, variant: 'front' },
        ],
      }],
    });

    expect(assets[0].aliases).toEqual(['old-coat', robe.id]);
    expect(buildPublicStyleCards(assets, assets, collections, 'costume')).toMatchObject([
      { asset: { id: costume.id }, key: `${costume.id}@r1/back`, title: '盘扣背面', variant: 'back' },
      { asset: { id: robe.id }, key: `${robe.id}@r1/front`, title: '长袍', variant: 'front' },
    ]);
  });

  it('loads over 24 featured items at one revision, preserving labels and multiple variants', async () => {
    const extra = Array.from({ length: 26 }, (_, index) => ({
      ...costume, id: 'costume-' + index, title_zh: '服饰 ' + index,
    }));
    const assets = [costume, ...extra];
    const collection = {
      id: 'app-featured', title: '星镜拍精选', items: [
        { assetId: extra[25].id, title: '精选 26' },
        { assetId: costume.id, title: '盘扣背面', variant: 'back' },
        ...extra.slice(0, -1).map((item) => ({ assetId: item.id })),
        { assetId: costume.id, title: '盘扣正面', variant: 'front' },
      ],
    };
    const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input));
      expect(url.searchParams.get('collection')).toBe(collection.id);
      expect(url.searchParams.get('version')).toBe('release-1');
      const page = Number(url.searchParams.get('page'));
      return Response.json({ success: true, data: {
        version: 'release-1',
        page,
        has_more: page === 1,
        items: assets.slice((page - 1) * 24, page * 24),
      } });
    });
    const fetched = await gatewayApi.fetchFeaturedStyleAssets('costume', collection, 'release-1');
    expect(fetch).toHaveBeenCalledTimes(2);
    const cards = buildPublicStyleCards(fetched, fetched, [collection], 'costume');
    expect(cards.map((item) => item.asset.id)).toEqual(collection.items.map((item) => item.assetId));
    expect(cards.slice(0, 2).map((item) => item.title)).toEqual(['精选 26', '盘扣背面']);
    const last = cards.at(-1);
    expect(last).toMatchObject({ title: '盘扣正面', variant: 'front' });
    expect(cards[1].key).not.toBe(last?.key);
  });

  it('accepts a canonical alias response and stores it under the original pin', () => {
    const ref = { ...frontRef, asset_id: 'costume-previous', variant: 'back' };
    const response = { version: 'release-2', items: [{
      ...ref,
      market: 'cn',
      asset_id: costume.id,
      requested_asset_id: ref.asset_id,
      url: embeddedPath,
    }] };
    const resolved = readResolvedPublicStyleUrls(response, [ref], apiBase);
    expect(resolved.get(publicStyleReferenceKey(ref))).toBe(apiBase + embeddedPath);
    expect(resolved.size).toBe(1);

    for (const wrong of [
      { ...response.items[0], requested_asset_id: 'different-asset' },
      { ...response.items[0], requested_asset_id: undefined },
      { ...response.items[0], revision: 'wrong-revision' },
      { ...response.items[0], variant: 'front' },
    ]) {
      expect(() => readResolvedPublicStyleUrls({ ...response, items: [wrong] }, [ref], apiBase))
        .toThrow(PublicStyleCatalogError);
    }
  });

  it('requires the resolver to preserve the selected asset, variant, revision and request order', () => {
    const back = { ...frontRef, variant: 'back' };
    const packed = { version: 'release-2', items: [
      { ...frontRef, market: 'cn', url: 'https://media.example/front.webp' },
      { ...back, market: 'cn', url: embeddedPath },
    ] };
    const requested = [frontRef, back];
    const urls = readResolvedPublicStyleUrls(packed, requested, apiBase);
    expect(urls.get(publicStyleReferenceKey(back))).toBe(apiBase + embeddedPath);

    for (const items of [
      [packed.items[0]],
      [...packed.items].reverse(),
      [{ ...packed.items[0], revision: 'r2' }, packed.items[1]],
      [{ ...packed.items[0], market: 'non-cn' }, packed.items[1]],
      [{ ...packed.items[0], market: undefined }, packed.items[1]],
      [{ ...packed.items[0], market: 'unknown' }, packed.items[1]],
      [{ ...packed.items[0], usage: 'scene' }, packed.items[1]],
      [{ ...packed.items[0], usage: undefined }, packed.items[1]],
      [packed.items[0], { ...packed.items[1], url: '//media.example/back.webp' }],
      [packed.items[0], { ...packed.items[1], url: '/api/user/self' }],
      [packed.items[0], { ...packed.items[1], url: 'https://account@media.example/back.webp' }],
    ]) {
      expect(() => readResolvedPublicStyleUrls({ ...packed, items }, requested, apiBase))
        .toThrow(PublicStyleCatalogError);
    }
  });

  it('keeps Mock presets and Live catalog selections prompt-only while preserving manual custom images', () => {
    const mockPresets = {
      outfit: [{ id: 'sample-outfit', name: '示例服装', prompt: '利落西装剪裁', asset: 1 }],
      scene: [],
      hair: [],
      accessory: [],
      style: [],
    };
    const overrides = { ...DEFAULT_STYLE_OVERRIDES, outfit: 'sample-outfit', scene: 'custom' };
    const customImages = {
      scene: { id: 'private-scene', label: '自选场景', dim: 'scene' as const, uri: 'file:///private/scene.webp' },
    };
    const mock = prepareRemakeStyleReferences({ mode: 'mock', overrides, mockPresets, customImages });
    const live = prepareRemakeStyleReferences({ mode: 'live', overrides, mockPresets, customImages });
    expect(mock.presetLabels.outfit).toBe('示例服装（利落西装剪裁）');
    expect(mock.styleRefs).toEqual([
      { dim: 'scene', label: '自选场景', localUri: customImages.scene.uri, remoteUrl: undefined, bytes: undefined, mimeType: undefined },
    ]);
    expect(live.unavailableDims).toEqual(['outfit']);
    expect(live.styleRefs).toHaveLength(1);
    expect(live.styleRefs[0]).toMatchObject({ dim: 'scene', localUri: customImages.scene.uri });

    const asset = readPublicStylePage({
      ...page,
      items: [{ ...costume, tags: ['costume', 'new_chinese', 'silk', 'stand_collar'] }],
    }, 'costume', apiBase).assets[0];
    const selected = selectPublicStyleAsset(asset, 'costume', 'back');
    const current = prepareRemakeStyleReferences({
      mode: 'live',
      overrides: { ...overrides, outfit: publicStyleReferenceKey(selected.ref) },
      publicSelections: { outfit: selected },
      publicAssets: { outfit: asset },
      mockPresets,
      customImages,
    });
    expect(current.unavailableDims).toEqual([]);
    expect(current.presetLabels.outfit).toBe('新中式盘扣（New-Chinese silk jacket，stand collar）');
    expect(current.styleRefs).toHaveLength(1);
    expect(current.styleRefs[0]).toMatchObject({ dim: 'scene', localUri: customImages.scene.uri });
  });

  it('excludes catalog selections from buildMotionReferencePlan and keeps manual image refs only', () => {
    const asset = readPublicStylePage(page, 'costume', apiBase).assets[0];
    const selected = selectPublicStyleAsset(asset, 'costume', 'back');
    const sceneSelected = selectPublicStyleAsset(
      readPublicStylePage({
        ...page,
        items: [{
          id: 'scene-warm-cafe',
          market: 'cn',
          revision: 'r2',
          media_type: 'image',
          title: 'Afternoon window cafe',
          title_zh: '午后咖啡厅',
          tags: ['scene', 'cafe', 'warm', 'indoor'],
          safety: 'sfw',
          usages: ['scene'],
          surfaces: ['app'],
          variants: [{ key: 'default', url: 'https://media.example/cafe.webp' }],
          default_variant: 'default',
        }],
      }, 'scene', apiBase).assets[0],
      'scene',
      'default',
    );
    const overrides = {
      ...DEFAULT_STYLE_OVERRIDES,
      outfit: publicStyleReferenceKey(selected.ref),
      scene: publicStyleReferenceKey(sceneSelected.ref),
      hair: 'custom',
    };
    const prepared = prepareRemakeStyleReferences({
      mode: 'live',
      overrides,
      publicSelections: { outfit: selected, scene: sceneSelected },
      publicAssets: { outfit: asset },
      customImages: {
        hair: { id: 'h-custom', dim: 'hair', label: '自选发型', uri: 'file:///hair-custom.png' },
      },
    });
    expect(prepared.styleRefs).toHaveLength(1);

    const plan = buildMotionReferencePlan({
      identity: person,
      styleRefs: prepared.styleRefs,
    });
    expect(plan.map((item) => [item.imageIndex, item.kind, item.dim])).toEqual([
      [1, 'identity', undefined],
      [2, 'style', 'hair'],
    ]);

    const promptRefs = motionPromptReferences(plan.map((item) => ({ item, imageIndex: item.imageIndex })));
    const prompt = compileRemakePrompt(person, overrides, prepared.presetLabels, promptRefs);
    expect(prompt).toContain('发型参考 @图片2（自选发型）');
    expect(prompt).toContain('发型以 @图片2 为准');
    expect(prompt).toContain('服装采用 新中式盘扣（New-Chinese silk jacket）');
    expect(prompt).toContain('场景采用 午后咖啡厅');
    expect(prompt).not.toContain('服装参考 @图片');
    expect(prompt).not.toContain('场景参考 @图片');
  });
});

describe('Gateway public style API adapter', () => {
  let restoreFetch: (() => void) | undefined;
  afterEach(() => restoreFetch?.());

  const presetCostume = { slot: 'costume', template_id: costume.id, variant: 'back', url: 'https://example.invalid/preset.webp' } as const;
  const presetScene = { slot: 'scene', template_id: 'old-scene', variant: 'back', url: 'https://example.invalid/scene.webp' } as const;
  const scene = {
    ...costume, id: 'scene-park', aliases: ['old-scene'], usages: ['scene'], revision: 'r2', title_zh: '公园',
  };

  it('pins exact outfit variants from App detail, keeping locked and unopened inputs out of the request', async () => {
    const fetch = spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({
      success: true, data: { version: 'release-1', item: scene },
    }));
    restoreFetch = () => fetch.mockRestore();
    fetch.mockClear();

    const references = await gatewayApi.fetchStylingPresetReferences({ costume: presetCostume, scene: presetScene }, { costume: true });
    expect(references).toEqual({
      scene: { slot: 'scene', market: 'cn', template_id: scene.id, revision: 'r2', variant: 'back', title: '公园', url: expect.stringMatching(/\/asset\/back$/) },
    });
    const paths = fetch.mock.calls.map(([input]) => new URL(String(input)));
    expect(paths.map((url) => url.pathname + url.search)).toEqual(['/api/assets/v1/items/old-scene?surface=app&market=cn']);
  });

  it('rejects missing outfit variants, forbidden assets and mixed releases without falling back to preset URLs', async () => {
    let sceneData = { version: 'release-1', item: scene };
    const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input) => Response.json({
      success: true,
      data: new URL(String(input)).pathname.endsWith('/old-scene')
        ? sceneData : { version: 'release-1', item: costume },
    }));
    restoreFetch = () => fetch.mockRestore();

    await expect(gatewayApi.fetchStylingPresetReferences({ scene: { ...presetScene, variant: 'missing' } }, {}))
      .rejects.toThrow(PublicStyleCatalogError);
    sceneData = { version: 'release-1', item: { ...scene, surfaces: ['web'] } };
    await expect(gatewayApi.fetchStylingPresetReferences({ scene: presetScene }, {}))
      .rejects.toThrow(PublicStyleCatalogError);
    for (const market of ['non-cn', 'unknown', undefined]) {
      const item = { ...scene, market };
      fetch.mockImplementationOnce(async () => Response.json({ success: true, data: { version: 'release-1', item } }));
      await expect(gatewayApi.fetchStylingPresetReferences({ scene: presetScene }, {}))
        .rejects.toThrow(PublicStyleCatalogError);
    }
    sceneData = { version: 'release-2', item: scene };
    await expect(gatewayApi.fetchStylingPresetReferences({ costume: presetCostume, scene: presetScene }, {}))
      .rejects.toThrow(PublicStyleCatalogError);
  });

  it('lists an App image usage with a pinned release and resolves the exact selected revision', async () => {
    const calls: { url: URL; init: RequestInit | undefined }[] = [];
    const fakeFetch = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      calls.push({ url, init });
      const data = url.pathname.endsWith('/items')
        ? { ...page, page: 2 }
        : url.pathname.endsWith('/collections')
          ? appCollections
          : { version: 'release-1', items: [{ ...frontRef, market: 'cn', url: 'https://media.example/front.webp' }] };
      return Response.json({ success: true, data });
    });
    restoreFetch = () => fakeFetch.mockRestore();

    const result = await gatewayApi.fetchPublicStyleAssets('costume', {
      page: 2,
      version: 'release-1',
      q: ' 盘扣 ',
      collection: 'curated-app',
      shuffleSeed: 'visit-first',
    });
    expect(result.page).toBe(2);
    expect(await gatewayApi.fetchPublicStyleCollections())
      .toMatchObject({ version: 'release-1', collections: [{ id: 'curated-app' }] });
    const urls = await gatewayApi.resolvePublicStyleReferences([frontRef]);
    expect(urls.get(publicStyleReferenceKey(frontRef))).toBe('https://media.example/front.webp');
    expect(calls.map((call) => call.url.pathname)).toEqual([
      '/api/assets/v1/items', '/api/assets/v1/collections', '/api/assets/v1/resolve',
    ]);
    expect(Object.fromEntries(calls[0].url.searchParams)).toEqual({
      surface: 'app', market: 'cn', usage: 'costume', media_type: 'image', page: '2',
      page_size: '24', version: 'release-1', q: '盘扣', collection: 'curated-app',
    });
    expect(calls[1].url.searchParams.get('surface')).toBe('app');
    expect(calls[1].url.searchParams.get('market')).toBe('cn');
    expect(calls[2].url.searchParams.get('market')).toBe('cn');
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({ surface: 'app', items: [frontRef] });
  });

  it('carries the browse seed through paging while search and collections use catalog order', async () => {
    const requests: URLSearchParams[] = [];
    const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const query = new URL(String(input)).searchParams;
      requests.push(query);
      return Response.json({ success: true, data: { ...page, page: Number(query.get('page')) } });
    });
    restoreFetch = () => fetch.mockRestore();

    const first = await gatewayApi.fetchPublicStyleAssets('costume', { shuffleSeed: 'visit-first' });
    await gatewayApi.fetchPublicStyleAssets('costume', {
      page: first.page + 1, version: first.version, shuffleSeed: 'visit-first',
    });
    await gatewayApi.fetchPublicStyleAssets('costume', { shuffleSeed: 'visit-next' });
    await gatewayApi.fetchPublicStyleAssets('costume', { shuffleSeed: 'visit-next', q: '盘扣' });
    await gatewayApi.fetchPublicStyleAssets('costume', { shuffleSeed: 'visit-next', collection: 'curated-app' });

    expect(requests.map((query) => [
      query.get('page'), query.get('version'), query.get('shuffle_seed'), query.get('q'), query.get('collection'),
    ])).toEqual([
      ['1', null, 'visit-first', null, null],
      ['2', 'release-1', 'visit-first', null, null],
      ['1', null, 'visit-next', null, null],
      ['1', null, null, '盘扣', null],
      ['1', null, null, null, 'curated-app'],
    ]);
    expect(requests.every((query) => query.get('surface') === 'app' && query.get('market') === 'cn')).toBe(true);
  });
});
