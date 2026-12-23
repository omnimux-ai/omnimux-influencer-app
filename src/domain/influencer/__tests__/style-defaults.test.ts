import { describe, expect, it } from 'bun:test';
import { getStyleDefaultsStorageFileName } from '../identity-scope';
import {
  APP_PUBLIC_ASSET_MARKET,
  publicStyleReferenceKey,
  type PublicStyleAsset,
  type PublicStyleCard,
  type PublicStyleSelection,
} from '../public-style-assets';
import { CUSTOM_STYLE_OVERRIDE_ID, DEFAULT_STYLE_OVERRIDES } from '../remake-recipe';
import {
  applyStyleDefaultsToDraft,
  canSetActiveStyleAsDefault,
  filterStyleDefaultsForScope,
  getStyleDefaultHistoryId,
  getStyleDefaultKey,
  isActiveStyleSelectionDefault,
  isHistoryItemDefault,
  isMockPresetDefault,
  isPublicCardDefault,
  isStyleDefaultsEmpty,
  parseStyleDefaultsPayloadRaw,
  pinDefaultHistoryFirst,
  pinDefaultLiveCardFirst,
  pinDefaultMockPresetFirst,
  resolveDefaultStyleEntryFromActive,
  serializeStyleDefaultsPayload,
  validateStyleDefaults,
  type StyleDefaultsByDim,
} from '../style-defaults';
import {
  createEmptyStyleReferenceHistory,
  createStyleRefHistoryId,
  upsertStyleReferenceHistoryItem,
} from '../style-reference-history';
import type { StyleReferenceHistoryItem } from '../types';

function makeHistoryItem(
  overrides: Partial<StyleReferenceHistoryItem> = {},
): StyleReferenceHistoryItem {
  const dim = overrides.dim ?? 'outfit';
  const id = overrides.id ?? createStyleRefHistoryId(dim, 'h1');
  return {
    id,
    dim,
    label: '自选服装',
    sourceKind: 'album',
    uri: `file:///docs/starmiro-style-ref-history/${id}-src.jpg`,
    sourceUri: `file:///docs/starmiro-style-ref-history/${id}-src.jpg`,
    mimeType: 'image/jpeg',
    viewMode: 'original',
    createdAt: 1000,
    lastUsedAt: 1000,
    ...overrides,
  };
}

function makePublicAsset(overrides: Partial<PublicStyleAsset> = {}): PublicStyleAsset {
  return {
    id: 'dress_velvet',
    market: APP_PUBLIC_ASSET_MARKET,
    usage: 'costume',
    revision: 'r1',
    title: '黑色丝绒礼服',
    defaultVariant: 'front',
    variants: [
      { key: 'front', imageUrl: 'https://files.example.com/dress-front.jpg' },
      { key: 'side', imageUrl: 'https://files.example.com/dress-side.jpg' },
    ],
    ...overrides,
  };
}

function makePublicSelection(
  asset: PublicStyleAsset = makePublicAsset(),
  variantKey: string = asset.defaultVariant,
): PublicStyleSelection {
  const variant = asset.variants.find((v) => v.key === variantKey) ?? asset.variants[0];
  return {
    market: APP_PUBLIC_ASSET_MARKET,
    ref: {
      asset_id: asset.id,
      revision: asset.revision,
      variant: variant.key,
      usage: asset.usage,
    },
    title: asset.title,
    imageUrl: variant.imageUrl,
  };
}

describe('style-defaults domain rules', () => {
  it('generates distinct scoped storage file names and rejects invalid scopes', () => {
    expect(getStyleDefaultsStorageFileName('mock')).toBe('starmiro-style-defaults-v1-mock.json');
    expect(getStyleDefaultsStorageFileName('guest')).toBe('starmiro-style-defaults-v1-guest.json');
    expect(getStyleDefaultsStorageFileName('user_42')).toBe(
      'starmiro-style-defaults-v1-user_42.json',
    );
    expect(() => getStyleDefaultsStorageFileName('../bad' as never)).toThrow();
  });

  it('serializes, parses, and drops corrupt or unsafe entries without throwing', () => {
    const asset = makePublicAsset();
    const sel = makePublicSelection(asset, 'side');
    const historyId = createStyleRefHistoryId('hair', 'abc');

    const defaults: StyleDefaultsByDim = {
      outfit: { kind: 'public', selection: sel, asset, updatedAt: 12345 },
      hair: { kind: 'history', historyId, updatedAt: 23456 },
      scene: { kind: 'mock', presetId: 'studio', updatedAt: 34567 },
    };

    expect(isStyleDefaultsEmpty({})).toBe(true);
    expect(isStyleDefaultsEmpty(defaults)).toBe(false);
    expect(getStyleDefaultHistoryId(defaults.hair)).toBe(historyId);
    expect(getStyleDefaultHistoryId(defaults.outfit)).toBeNull();
    expect(getStyleDefaultKey(defaults.hair)).toBe(`h:${historyId}`);
    expect(getStyleDefaultKey(defaults.scene)).toBe('m:studio');
    expect(getStyleDefaultKey(defaults.outfit)).toBe(`p:${publicStyleReferenceKey(sel.ref)}`);
    expect(getStyleDefaultKey(null)).toBe('');

    const raw = serializeStyleDefaultsPayload(defaults);
    expect(parseStyleDefaultsPayloadRaw(raw)).toEqual(defaults);

    expect(parseStyleDefaultsPayloadRaw('{bad json')).toEqual({});
    expect(parseStyleDefaultsPayloadRaw(JSON.stringify({ version: 2, defaults }))).toEqual({});

    // Corrupt optional asset should be dropped while keeping valid public selection;
    // unsafe URL / wrong usage / follow preset / invalid history ID must be dropped.
    const mixedRaw = JSON.stringify({
      version: 1,
      defaults: {
        outfit: {
          kind: 'public',
          selection: sel,
          asset: { ...asset, variants: [{ key: 'front', imageUrl: 'http://evil.example.com/a.jpg' }] },
          updatedAt: 100,
        },
        hair: { kind: 'history', historyId: 'not-a-history-id', updatedAt: 100 },
        accessory: { kind: 'mock', presetId: 'follow', updatedAt: 100 },
        scene: {
          kind: 'public',
          selection: {
            ...sel,
            imageUrl: 'https://files.example.com/a.jpg?sig=1',
          },
          updatedAt: 100,
        },
      },
    });
    const parsedMixed = parseStyleDefaultsPayloadRaw(mixedRaw);
    expect(parsedMixed.outfit).toEqual({
      kind: 'public',
      selection: sel,
      updatedAt: 100,
    });
    expect(parsedMixed.hair).toBeUndefined();
    expect(parsedMixed.accessory).toBeUndefined();
    expect(parsedMixed.scene).toBeUndefined();
  });

  it('filters defaults by scope and prunes missing history or mock presets', () => {
    const hairHist = makeHistoryItem({
      dim: 'hair',
      id: createStyleRefHistoryId('hair', 'keep'),
      label: '自选发型',
    });
    const history = upsertStyleReferenceHistoryItem(
      createEmptyStyleReferenceHistory(),
      hairHist,
    ).nextHistory;
    const pubSel = makePublicSelection();

    const defaults: StyleDefaultsByDim = {
      outfit: { kind: 'mock', presetId: 'knit', updatedAt: 1 },
      hair: { kind: 'history', historyId: hairHist.id, updatedAt: 2 },
      accessory: { kind: 'history', historyId: createStyleRefHistoryId('accessory', 'gone'), updatedAt: 3 },
      scene: { kind: 'public', selection: pubSel, updatedAt: 4 },
    };

    expect(filterStyleDefaultsForScope(defaults, null)).toEqual({});
    expect(Object.keys(filterStyleDefaultsForScope(defaults, 'mock')).sort()).toEqual([
      'accessory',
      'hair',
      'outfit',
    ]);
    expect(Object.keys(filterStyleDefaultsForScope(defaults, 'guest')).sort()).toEqual([
      'accessory',
      'hair',
    ]);

    const mockValidated = validateStyleDefaults({
      defaults,
      scope: 'mock',
      history,
      mockPresetIdsByDim: { outfit: ['velvet'], hair: ['wave'] },
    });
    expect(mockValidated.validDefaults).toEqual({
      hair: { kind: 'history', historyId: hairHist.id, updatedAt: 2 },
    });
    expect(mockValidated.prunedDims.sort()).toEqual(['accessory', 'outfit', 'scene']);

    const outfitPub = makePublicSelection(makePublicAsset({ usage: 'costume' }));
    const liveValidated = validateStyleDefaults({
      defaults: {
        outfit: { kind: 'public', selection: outfitPub, updatedAt: 10 },
        hair: { kind: 'mock', presetId: 'wave', updatedAt: 11 },
      },
      scope: 'user_7',
      history,
    });
    expect(Object.keys(liveValidated.validDefaults)).toEqual(['outfit']);
    expect(liveValidated.prunedDims).toEqual(['hair']);
  });

  it('applies defaults only to unselected dims when onlyUnselectedDims is true and respects history viewMode', () => {
    const extHair = makeHistoryItem({
      dim: 'hair',
      id: createStyleRefHistoryId('hair', 'ext1'),
      label: '提取发型',
      sourceUri: 'file:///docs/starmiro-style-ref-history/sref_hair_ext1-src.jpg',
      extractedUri: 'https://cdn.example.com/hair-ext.png',
      extractedRemoteUrl: 'https://cdn.example.com/hair-ext.png',
      uri: 'https://cdn.example.com/hair-ext.png',
      remoteUrl: 'https://cdn.example.com/hair-ext.png',
      viewMode: 'extracted',
    });
    const history = upsertStyleReferenceHistoryItem(
      createEmptyStyleReferenceHistory(),
      extHair,
    ).nextHistory;

    const outfitAsset = makePublicAsset();
    const outfitSel = makePublicSelection(outfitAsset);
    const defaults: StyleDefaultsByDim = {
      outfit: { kind: 'public', selection: outfitSel, asset: outfitAsset, updatedAt: 1 },
      hair: { kind: 'history', historyId: extHair.id, updatedAt: 2 },
      scene: { kind: 'mock', presetId: 'studio', updatedAt: 3 },
    };

    const existingSceneSel: PublicStyleSelection = {
      market: APP_PUBLIC_ASSET_MARKET,
      ref: { asset_id: 'scene_now', revision: 'r1', variant: 'main', usage: 'scene' },
      title: '当前场景',
      imageUrl: 'https://files.example.com/scene-now.jpg',
    };

    const applied = applyStyleDefaultsToDraft({
      defaults,
      history,
      currentOverrides: {
        ...DEFAULT_STYLE_OVERRIDES,
        scene: publicStyleReferenceKey(existingSceneSel.ref),
      },
      currentCustomImages: {},
      currentExtracts: {},
      currentPublicSelections: { scene: existingSceneSel },
      currentPublicAssets: {},
      currentSelectionOrder: ['scene'],
      onlyUnselectedDims: true,
    });

    expect(applied.appliedDims).toEqual(['outfit', 'hair']);
    expect(applied.styleOverrides.outfit).toBe(publicStyleReferenceKey(outfitSel.ref));
    expect(applied.publicStyleSelections.outfit).toEqual(outfitSel);
    expect(applied.publicStyleAssets.outfit).toEqual(outfitAsset);
    expect(applied.styleOverrides.hair).toBe(CUSTOM_STYLE_OVERRIDE_ID);
    expect(applied.styleCustomImages.hair?.uri).toBe('https://cdn.example.com/hair-ext.png');
    expect(applied.styleExtracts.hair?.viewMode).toBe('extracted');
    expect(applied.styleOverrides.scene).toBe(publicStyleReferenceKey(existingSceneSel.ref));
    expect(applied.styleSelectionOrder).toEqual(['scene', 'outfit', 'hair']);
  });

  it('matches active selections, multi-variant live cards, and resolves entries', () => {
    const asset = makePublicAsset();
    const selFront = makePublicSelection(asset, 'front');
    const selSide = makePublicSelection(asset, 'side');
    const cardFront: PublicStyleCard = {
      asset,
      variant: 'front',
      title: asset.title,
      key: publicStyleReferenceKey(selFront.ref),
    };
    const cardSide: PublicStyleCard = {
      asset,
      variant: 'side',
      title: asset.title,
      key: publicStyleReferenceKey(selSide.ref),
    };

    const pubDefault = { kind: 'public' as const, selection: selSide, asset, updatedAt: 100 };
    expect(isPublicCardDefault(pubDefault, cardSide)).toBe(true);
    expect(isPublicCardDefault(pubDefault, cardFront)).toBe(false);
    expect(
      isActiveStyleSelectionDefault({
        dim: 'outfit',
        mode: 'live',
        defaultEntry: pubDefault,
        overrideId: publicStyleReferenceKey(selSide.ref),
        publicSelection: selSide,
      }),
    ).toBe(true);
    expect(
      isActiveStyleSelectionDefault({
        dim: 'outfit',
        mode: 'live',
        defaultEntry: pubDefault,
        overrideId: publicStyleReferenceKey(selFront.ref),
        publicSelection: selFront,
      }),
    ).toBe(false);

    const h1 = makeHistoryItem({ id: createStyleRefHistoryId('outfit', 'h1') });
    expect(
      isHistoryItemDefault({ kind: 'history', historyId: h1.id, updatedAt: 1 }, h1.id),
    ).toBe(true);
    expect(
      isMockPresetDefault({ kind: 'mock', presetId: 'knit', updatedAt: 1 }, 'knit'),
    ).toBe(true);

    expect(
      canSetActiveStyleAsDefault({
        dim: 'outfit',
        mode: 'mock',
        overrideId: 'follow',
        historyItems: [h1],
      }),
    ).toBe(false);
    expect(
      canSetActiveStyleAsDefault({
        dim: 'outfit',
        mode: 'mock',
        overrideId: CUSTOM_STYLE_OVERRIDE_ID,
        customImage: { id: 'unsaved-tmp', dim: 'outfit', label: '临时', uri: 'file:///tmp.jpg' },
        historyItems: [h1],
      }),
    ).toBe(false);
    expect(
      resolveDefaultStyleEntryFromActive({
        dim: 'outfit',
        mode: 'mock',
        overrideId: CUSTOM_STYLE_OVERRIDE_ID,
        customImage: { id: h1.id, dim: 'outfit', label: h1.label, uri: h1.uri },
        historyItems: [h1],
        now: 999,
      }),
    ).toEqual({
      kind: 'history',
      historyId: h1.id,
      updatedAt: 999,
    });
  });

  it('pins default history, mock presets, and live cards first without mutating inputs, synthesizing off-page live defaults', () => {
    const h1 = makeHistoryItem({ id: createStyleRefHistoryId('outfit', '1') });
    const h2 = makeHistoryItem({ id: createStyleRefHistoryId('outfit', '2') });
    const hList = [h1, h2];
    expect(
      pinDefaultHistoryFirst(hList, { kind: 'history', historyId: h2.id, updatedAt: 1 }).map(
        (x) => x.id,
      ),
    ).toEqual([h2.id, h1.id]);
    expect(hList.map((x) => x.id)).toEqual([h1.id, h2.id]);

    const mocks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(
      pinDefaultMockPresetFirst(mocks, { kind: 'mock', presetId: 'c', updatedAt: 1 }).map(
        (x) => x.id,
      ),
    ).toEqual(['c', 'a', 'b']);
    expect(mocks.map((x) => x.id)).toEqual(['a', 'b', 'c']);

    const asset1 = makePublicAsset({ id: 'a1' });
    const asset2 = makePublicAsset({ id: 'a2' });
    const sel1 = makePublicSelection(asset1);
    const sel2 = makePublicSelection(asset2);
    const cards: PublicStyleCard[] = [
      { asset: asset1, variant: 'front', title: '一', key: publicStyleReferenceKey(sel1.ref) },
    ];

    // Off-page default is synthesized and prepended
    const pinnedOffPage = pinDefaultLiveCardFirst(cards, {
      kind: 'public',
      selection: sel2,
      updatedAt: 1,
    });
    expect(pinnedOffPage.map((c) => c.asset.id)).toEqual(['a2', 'a1']);
    expect(pinnedOffPage[0].asset.variants[0].imageUrl).toBe(sel2.imageUrl);
    expect(cards).toHaveLength(1);
  });

  it('preserves optional width and height on persisted public style selections and assets', () => {
    const asset = makePublicAsset({
      id: 'hair_bob',
      usage: 'hair',
      variants: [
        { key: 'front', imageUrl: 'https://files.example.com/hair-front.png', width: 556, height: 744 },
        { key: 'diag', imageUrl: 'https://files.example.com/hair-diag.png', width: 558, height: 746 },
      ],
      defaultVariant: 'front',
    });
    const selection: PublicStyleSelection = {
      ...makePublicSelection(asset, 'front'),
      width: 556,
      height: 744,
    };
    const serialized = serializeStyleDefaultsPayload({
      hair: {
        kind: 'public',
        selection,
        asset,
        updatedAt: 12345,
      },
    });
    const parsed = parseStyleDefaultsPayloadRaw(serialized);
    expect(parsed.hair?.kind).toBe('public');
    if (parsed.hair?.kind === 'public') {
      expect(parsed.hair.selection.width).toBe(556);
      expect(parsed.hair.selection.height).toBe(744);
      expect(parsed.hair.asset?.variants[0].width).toBe(556);
      expect(parsed.hair.asset?.variants[0].height).toBe(744);
      expect(parsed.hair.asset?.variants[1].width).toBe(558);
      expect(parsed.hair.asset?.variants[1].height).toBe(746);
    }

    const pinned = pinDefaultLiveCardFirst([], {
      kind: 'public',
      selection,
      updatedAt: 12345,
    });
    expect(pinned[0].asset.variants[0].width).toBe(556);
    expect(pinned[0].asset.variants[0].height).toBe(744);
  });
});
