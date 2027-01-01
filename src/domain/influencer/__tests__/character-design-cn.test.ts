import { describe, expect, it } from 'bun:test';
import {
  CN_CHARACTER_CLOUD_SLOTS,
  CN_CHARACTER_DESIGN_PRESETS,
  CN_CHARACTER_DESIGN_TAXONOMY,
  CN_CHARACTER_SQUARE_CATEGORY_IDS,
  buildCnCharacterDesignPayload,
  compileCnCharacterDesignPrompt,
  getCnCharacterCategoryThumbRatio,
  getCnCharacterLocalOptionAssetKey,
  isCnCharacterCloudSlot,
  isCnCloudPlaceholderOptionId,
  isCnCloudRefVisualEligible,
  quoteCnCharacterDesignCredits,
  resolveCnCharacterDesignModel,
  usesCnDomesticCharacterDesign,
  type CharacterDesignCloudRef,
} from '../character-design-cn';
import {
  applyCharacterDesignPreset,
  applyCharacterDesignReference,
  canSubmitCharacterDesign,
  clearCharacterDesignCategory,
  countSelectedCharacterTraits,
  createInitialCharacterDesignState,
  createInitialCnCharacterDesignState,
  isDraftCompatibleWithTaxonomy,
  rollUnlockedCharacterDesign,
  toggleCharacterDesignCloudRef,
} from '../character-design-state';
import { getOrderedCategoriesForCharacterTier } from '../character-design-taxonomy';
import { parseGatewayCapabilities } from '../live-adapters';

const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

const SAMPLE_CLOUD_REFS: Record<(typeof CN_CHARACTER_CLOUD_SLOTS)[number], CharacterDesignCloudRef> = {
  hair: {
    slot: 'hair',
    assetId: 'hair-butterfly-layers',
    revision: 'r1',
    variant: 'full',
    market: 'cn',
    title: '蝴蝶高层次剪',
    imageUrl: 'https://media.shuangziyun.cn/asset-catalog/v1/hair-butterfly-layers.webp',
    width: 1024,
    height: 1024,
  },
  makeup: {
    slot: 'makeup',
    assetId: 'makeup-pure-peach',
    revision: 'r1',
    variant: 'full',
    market: 'cn',
    title: '纯欲白桃妆',
    imageUrl: 'https://media.shuangziyun.cn/asset-catalog/v1/makeup-pure-peach.webp',
    width: 1024,
    height: 1024,
  },
  costume: {
    slot: 'costume',
    assetId: 'costume-new-chinese',
    revision: 'r1',
    variant: 'full',
    market: 'cn',
    title: '新中式丝绸外套 AUT-0149',
    description: '米白色真丝盘扣上衣与垂感长裤',
    imageUrl: 'https://media.shuangziyun.cn/asset-catalog/v1/costume-new-chinese.webp',
    width: 1024,
    height: 1280,
  },
  accessory: {
    slot: 'accessory',
    assetId: 'acc-earring-french-pearl-stud',
    revision: 'r1',
    variant: 'full',
    market: 'cn',
    title: '法式金边珍珠耳钉',
    imageUrl: 'https://media.shuangziyun.cn/asset-catalog/v1/acc-earring-french-pearl-stud.webp',
    width: 800,
    height: 800,
  },
};

describe('CN domestic character design taxonomy & presets', () => {
  it('enables CN domestic mode only for cn edition', () => {
    expect(usesCnDomesticCharacterDesign('cn')).toBe(true);
    expect(usesCnDomesticCharacterDesign('global')).toBe(false);
  });

  it('ships 14 women-only categories with zero overseas URLs, male options, or banned symbols', () => {
    expect(CN_CHARACTER_DESIGN_TAXONOMY.tiers.map((t) => t.id)).toEqual(['normal']);
    expect(CN_CHARACTER_DESIGN_TAXONOMY.categories.length).toBe(14);

    const catIds = CN_CHARACTER_DESIGN_TAXONOMY.categories.map((c) => c.id);
    expect(catIds.slice(0, 5)).toEqual(['hair', 'makeup', 'costume', 'accessory', 'body_type']);
    expect(catIds).not.toContain('gender');
    expect(catIds).not.toContain('facial_hair');
    expect(catIds).not.toContain('animal_breed');
    expect(catIds).not.toContain('coat_color');
    expect(catIds).not.toContain('coat_pattern');

    for (const cat of CN_CHARACTER_DESIGN_TAXONOMY.categories) {
      expect(CJK_RE.test(cat.labelEn)).toBe(false);
      expect(CJK_RE.test(cat.shortLabelEn)).toBe(false);
      expect(`${cat.labelZh}${cat.labelEn}`).not.toContain('·');
      expect(`${cat.labelZh}${cat.labelEn}`).not.toContain('✦');
      for (const opt of cat.options) {
        expect(opt.imageUrl).toBeUndefined();
        expect(CJK_RE.test(opt.labelEn)).toBe(false);
        expect(`${opt.labelZh}${opt.labelEn}`).not.toContain('·');
        expect(`${opt.labelZh}${opt.labelEn}`).not.toContain('✦');
        if (isCnCharacterCloudSlot(cat.id)) {
          expect(isCnCloudPlaceholderOptionId(opt.id)).toBe(true);
        } else {
          expect(isCnCloudPlaceholderOptionId(opt.id)).toBe(false);
        }
      }
    }
  });

  it('opens the domestic editor on face shape and keeps related traits together', () => {
    const categories = getOrderedCategoriesForCharacterTier('normal', CN_CHARACTER_DESIGN_TAXONOMY);
    expect(categories.map((cat) => cat.id)).toEqual([
      'face_shape', 'eye_shape', 'eye_color', 'face_details', 'skin_tone', 'age',
      'hair', 'hair_colour', 'makeup', 'body_type', 'height', 'proportions',
      'costume', 'accessory',
    ]);
  });

  it('validates every CN preset against CN taxonomy visibility', () => {
    const ordered = getOrderedCategoriesForCharacterTier('normal', CN_CHARACTER_DESIGN_TAXONOMY);
    const validByCat = new Map(ordered.map((c) => [c.id, new Set(c.options.map((o) => o.id))]));
    expect(CN_CHARACTER_DESIGN_PRESETS.length).toBe(4);
    for (const preset of CN_CHARACTER_DESIGN_PRESETS) {
      expect(preset.tier).toBe('normal');
      expect(preset.presetPromptHintZh?.length).toBeGreaterThan(0);
      for (const [catId, vals] of Object.entries(preset.selection)) {
        const allowed = validByCat.get(catId);
        expect(allowed).toBeDefined();
        for (const val of vals) {
          expect(allowed?.has(val)).toBe(true);
        }
      }
    }
  });
});

describe('CN domestic character design state transitions', () => {
  it('initializes clean defaults and rejects incompatible legacy overseas drafts', () => {
    const cnInitial = createInitialCnCharacterDesignState();
    expect(cnInitial.tier).toBe('normal');
    expect(countSelectedCharacterTraits(cnInitial, CN_CHARACTER_DESIGN_TAXONOMY)).toBe(4);
    expect(canSubmitCharacterDesign(cnInitial, CN_CHARACTER_DESIGN_TAXONOMY)).toBe(true);
    expect(isDraftCompatibleWithTaxonomy(cnInitial, CN_CHARACTER_DESIGN_TAXONOMY)).toBe(true);

    const overseasDraft = createInitialCharacterDesignState();
    expect(isDraftCompatibleWithTaxonomy(overseasDraft, CN_CHARACTER_DESIGN_TAXONOMY)).toBe(false);
  });

  it('replaces only the portrait with a picked photo or frame and drops previous upload metadata', () => {
    const draft = {
      ...toggleCharacterDesignCloudRef(createInitialCnCharacterDesignState(), SAMPLE_CLOUD_REFS.hair).state,
      selection: { face_shape: ['oval'] },
      refPhoto: { uri: 'file:///old.jpg', remoteUrl: 'https://example.org/old.jpg', remoteExpiresAt: 123 },
    };
    for (const uri of ['file:///photo.jpg', 'file:///frame.jpg', 'blob:https://example.org/frame']) {
      const meta = { mimeType: 'image/jpeg', bytes: 4096 };
      const next = applyCharacterDesignReference(draft, { uri, ...meta });
      expect(next).toEqual({ ...draft, refPhoto: { uri, meta } });
      expect(next.locks.hair).toBe(true);
      expect(next.selection.face_shape).toEqual(['oval']);
      expect(draft.refPhoto.uri).toBe('file:///old.jpg');
    }
  });

  it('toggles, locks, counts, rolls, and clears cloud refs without placeholder leaks', () => {
    let state = createInitialCnCharacterDesignState();
    const toggledOn = toggleCharacterDesignCloudRef(state, SAMPLE_CLOUD_REFS.hair);
    expect(toggledOn.selected).toBe(true);
    expect(toggledOn.state.locks.hair).toBe(true);
    expect(countSelectedCharacterTraits(toggledOn.state, CN_CHARACTER_DESIGN_TAXONOMY)).toBe(5);

    const rolled = rollUnlockedCharacterDesign(
      toggledOn.state,
      CN_CHARACTER_DESIGN_TAXONOMY,
      () => 0,
      {
        hair: [SAMPLE_CLOUD_REFS.hair],
        makeup: [SAMPLE_CLOUD_REFS.makeup],
        costume: [SAMPLE_CLOUD_REFS.costume],
      },
    );
    expect(rolled.state.cloudRefs?.hair?.assetId).toBe('hair-butterfly-layers');
    expect(rolled.state.cloudRefs?.makeup?.assetId).toBe('makeup-pure-peach');
    expect(rolled.state.cloudRefs?.costume?.assetId).toBe('costume-new-chinese');
    for (const slot of CN_CHARACTER_CLOUD_SLOTS) {
      expect(rolled.state.selection[slot]).toBeUndefined();
    }

    const cleared = clearCharacterDesignCategory(rolled.state, 'hair');
    expect(cleared.cloudRefs?.hair).toBeUndefined();
    expect(cleared.locks.hair).toBeUndefined();

    const toggledOff = toggleCharacterDesignCloudRef(toggledOn.state, SAMPLE_CLOUD_REFS.hair);
    expect(toggledOff.selected).toBe(false);
    expect(toggledOff.state.cloudRefs?.hair).toBeUndefined();
    expect(toggledOff.state.locks.hair).toBeUndefined();

    const presetApplied = applyCharacterDesignPreset(
      CN_CHARACTER_DESIGN_PRESETS[0],
      CN_CHARACTER_DESIGN_TAXONOMY,
    );
    expect(presetApplied.cloudRefs).toEqual({});
    expect(presetApplied.presetHint).toBe(CN_CHARACTER_DESIGN_PRESETS[0].presetPromptHintZh);
  });
});

describe('CN domestic character design payload & pricing compiler', () => {
  it('passes up to 4 cloud refs with unique valid slots when no selfie is attached', () => {
    const modelSpec = resolveCnCharacterDesignModel([
      {
        id: 'gpt-image-2.6',
        label: 'Om Image 2.6',
        tag: '',
        available: true,
        versions: ['flare', 'sunburst'],
        defaultVersion: 'flare',
        supportsReference: true,
        maxReferenceImages: 4,
        resolutions: ['1K', '2K'],
        defaultResolution: '1K',
        aspectRatios: ['16:9'],
      },
    ]);
    expect(modelSpec).toEqual({
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '1K',
    });

    const resolvedUrls = new Map([
      ['hair', 'https://media.shuangziyun.cn/asset-catalog/v1/hair.webp'],
      ['makeup', 'https://media.shuangziyun.cn/asset-catalog/v1/makeup.webp'],
      ['costume', 'https://media.shuangziyun.cn/asset-catalog/v1/costume.webp'],
      ['accessory', 'https://media.shuangziyun.cn/asset-catalog/v1/acc.webp'],
    ] as const);

    const payload = buildCnCharacterDesignPayload({
      requestId: 'char_cn_1',
      selection: {
        body_type: ['slim'],
        face_shape: ['oval'],
        eye_shape: ['almond'],
        face_details: ['dimples', 'tear_mole'],
      },
      cloudRefs: SAMPLE_CLOUD_REFS,
      resolvedCloudUrls: resolvedUrls,
      modelSpec,
    });

    expect(payload.view_mode).toBe('dual_sheet');
    expect(payload.aspect_ratio).toBe('16:9');
    expect(payload.tier).toBe('normal');
    expect(payload.identity_lock).toBe(false);
    expect(payload.selection).toEqual({
      gender: ['female'],
      ethnicity_origin_base: ['east_asian'],
    });
    expect(payload.reference_images).toEqual([
      { url: 'https://media.shuangziyun.cn/asset-catalog/v1/hair.webp', slot: 'half' },
      { url: 'https://media.shuangziyun.cn/asset-catalog/v1/makeup.webp' },
      { url: 'https://media.shuangziyun.cn/asset-catalog/v1/costume.webp', slot: 'full' },
      { url: 'https://media.shuangziyun.cn/asset-catalog/v1/acc.webp' },
    ]);
    expect(payload.prompt).toContain('蝴蝶高层次剪');
    expect(payload.prompt).toContain('纯欲白桃妆');
    expect(payload.prompt).toContain('新中式丝绸外套');
    expect(payload.prompt).not.toContain('AUT-0149');
    expect(payload.prompt).toContain('参考图1仅作发型参考');
    expect(payload.prompt).not.toContain('·');
    expect(payload.prompt.length).toBeLessThanOrEqual(3800);
  });

  it('sends only the selfie front reference when selfie is uploaded (anti-face-leakage)', () => {
    const resolvedUrls = new Map([
      ['hair', 'https://media.shuangziyun.cn/asset-catalog/v1/hair.webp'],
      ['costume', 'https://media.shuangziyun.cn/asset-catalog/v1/costume.webp'],
    ] as const);

    const payload = buildCnCharacterDesignPayload({
      requestId: 'char_cn_2',
      selection: { body_type: ['slim'] },
      cloudRefs: {
        hair: SAMPLE_CLOUD_REFS.hair,
        costume: SAMPLE_CLOUD_REFS.costume,
      },
      resolvedCloudUrls: resolvedUrls,
      uploadedSelfieUrl: 'https://media.shuangziyun.cn/photos/selfie.jpg',
      modelSpec: { modelId: 'gpt-image-2.6', modelVersion: 'flare', resolution: '1K' },
    });

    expect(payload.identity_lock).toBe(true);
    expect(payload.reference_images).toEqual([
      { url: 'https://media.shuangziyun.cn/photos/selfie.jpg', slot: 'front' },
    ]);
    expect(payload.prompt).toContain('蝴蝶高层次剪');
    expect(payload.prompt).not.toContain('参考图1仅作发型参考');
  });

  it('excludes undersized cloud variants (<300px) from visual references while keeping prompt fallback', () => {
    const tinyRef: CharacterDesignCloudRef = {
      ...SAMPLE_CLOUD_REFS.accessory,
      width: 240,
      height: 240,
    };
    expect(isCnCloudRefVisualEligible(tinyRef)).toBe(false);

    const payload = buildCnCharacterDesignPayload({
      requestId: 'char_cn_3',
      selection: { body_type: ['slim'] },
      cloudRefs: { accessory: tinyRef },
      resolvedCloudUrls: new Map([['accessory', 'https://media.shuangziyun.cn/tiny.webp']]),
      modelSpec: { modelId: 'gpt-image-2.6', modelVersion: 'flare', resolution: '1K' },
    });

    expect(payload.reference_images).toBeUndefined();
    expect(payload.prompt).toContain('法式金边珍珠耳钉');

    const promptOnly = compileCnCharacterDesignPrompt({
      selection: { body_type: ['petite'] },
      hasSelfieRef: false,
      presetHint: '温柔日常穿搭',
    });
    expect(promptOnly).toContain('温柔日常穿搭');
    expect(promptOnly).toContain('左图齐胸近景特写锁定面部五官');
    expect(promptOnly).toContain('completely headless ghost mannequin');
    expect(promptOnly).toContain('zero trailing hair on shoulders, chest, or back');
    expect(promptOnly).toContain('empty hollow collar');
    expect(promptOnly).toContain('纯白留白');
    expect(promptOnly).toContain('never vertically stretch or enlarge the body to fill headroom');
    expect(promptOnly).not.toContain('左右两图人物面部五官');
    for (const bad of ['无头', '无血迹', '无解剖细节', '切口', '·']) {
      expect(promptOnly).not.toContain(bad);
    }
  });

  it('quotes CN character credits from live gpt-image-2.6 1K pricing', () => {
    const liveCredits = quoteCnCharacterDesignCredits({
      dataMode: 'live',
      pricingConfig: { characterUnitPriceUsd: 0.4, groupRatio: 1 },
      imageModelPricesUsd: {
        'gpt-image-2.6': {
          byResolution: { '1K': 0.011, '2K': 0.039 },
          defaultUsd: 0.011,
        },
      },
    });
    expect(liveCredits).toBeCloseTo(0.11, 2);
  });

  it('never falls back to nano-banana models when gpt-image-2.6 is absent or unavailable', () => {
    const onlyNano = resolveCnCharacterDesignModel([
      {
        id: 'nano-banana-3',
        label: 'Om Banana 3',
        tag: '',
        available: true,
        supportsReference: true,
        maxReferenceImages: 4,
        resolutions: ['1K', '2K'],
        defaultResolution: '1K',
        aspectRatios: ['16:9'],
      },
      {
        id: 'nano-banana-2-lite',
        label: 'Om Banana 2 Lite',
        tag: '',
        available: true,
        supportsReference: true,
        maxReferenceImages: 4,
        resolutions: ['1K'],
        defaultResolution: '1K',
        aspectRatios: ['16:9'],
      },
      {
        id: 'gpt-image-2.6',
        label: 'Om Image 2.6',
        tag: '',
        available: false,
        versions: ['flare', 'sunburst'],
        defaultVersion: 'flare',
        supportsReference: true,
        maxReferenceImages: 4,
        resolutions: ['1K', '2K'],
        defaultResolution: '1K',
        aspectRatios: ['16:9'],
      },
    ]);
    expect(onlyNano).toEqual({
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '1K',
    });
  });

  it('recognizes unnormalized CN wire ID om-image-2.6-cn and defaults omitted version to flare via parseGatewayCapabilities', () => {
    const caps = parseGatewayCapabilities({
      character: {
        models: [
          {
            id: 'om-image-2.6-cn',
            available: true,
            versions: ['sunburst', 'flare'],
            supports_reference: true,
            max_reference_images: 4,
            resolutions: ['1K', '2K'],
            default_resolution: '2K',
            aspect_ratios: ['16:9'],
          },
        ],
      },
    });
    expect(resolveCnCharacterDesignModel(caps.identityModels)).toEqual({
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '1K',
    });
    expect(
      resolveCnCharacterDesignModel([
        {
          id: 'om-image-2.6-cn' as unknown as 'gpt-image-2.6',
          label: 'Om Image 2.6',
          tag: '',
          available: true,
          versions: ['sunburst', 'flare'],
          supportsReference: true,
          maxReferenceImages: 4,
          resolutions: ['2K'],
          defaultResolution: '2K',
          aspectRatios: ['16:9'],
        },
      ]),
    ).toEqual({
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '2K',
    });
  });

  it('keeps Character Design thumbnails free of studio backdrop bars and inner border halos', async () => {
    const bunRuntime = (globalThis as unknown as {
      Bun: { file: (u: URL) => { text: () => Promise<string> } };
    }).Bun;
    const read = (rel: string) =>
      bunRuntime.file(new URL(`../../../../${rel}`, import.meta.url)).text();

    const [dockSrc, stageSrc, sheetsSrc, stylesSrc] = await Promise.all([
      read('src/components/character-design/CharacterDesignDock.tsx'),
      read('src/components/character-design/CharacterDesignStage.tsx'),
      read('src/components/character-design/CharacterDesignSheets.tsx'),
      read('src/components/character-design/styles.ts'),
    ]);

    expect(dockSrc).not.toContain('studioBackgroundColor');
    expect(stageSrc).not.toContain('studioBackgroundColor');
    expect(sheetsSrc).not.toContain('studioBackgroundColor');
    expect(dockSrc).not.toContain('useStudioContain');
    expect(stageSrc).toContain("fit={localPreviewSource ? 'cover' : 'ambient-contain'}");
    expect(stylesSrc).not.toContain('optThumbStudio');

    for (const styleName of [
      'tierThumb',
      'optThumb',
      'optThumbSquare',
      'miniPickCard',
      'miniPickCardSquare',
      'confirmThumb',
      'confirmThumbSquare',
      'previewMediaBox',
      'previewMediaBoxSquare',
    ]) {
      const blockMatch = new RegExp(`${styleName}:\\s*\\{([\\s\\S]*?)\\n\\s*\\},`).exec(stylesSrc);
      expect(blockMatch).not.toBeNull();
      const body = blockMatch?.[1] ?? '';
      expect(body).not.toContain('borderWidth');
      expect(body).not.toContain("borderColor: 'transparent'");
    }
  });

  it('backs all 14 CN categories with media thumbnails, square/portrait ratios, color swatches, and bounded bundled WebP files', async () => {
    const bunRuntime = (globalThis as unknown as {
      Bun: {
        file: (u: URL) => {
          readonly size: number;
          exists: () => Promise<boolean>;
          text: () => Promise<string>;
        };
      };
    }).Bun;
    const loaderSrc = await bunRuntime
      .file(new URL('../../../../src/assets/character-design-cn-media.ts', import.meta.url))
      .text();

    const expectedSquare = new Set<string>([
      'hair_colour',
      'skin_tone',
      'face_shape',
      'eye_shape',
      'eye_color',
      'face_details',
      'proportions',
      'age',
    ]);
    const expectedPortrait = new Set<string>([
      'hair',
      'makeup',
      'costume',
      'accessory',
      'body_type',
      'height',
    ]);
    const colorCatIds = new Set<string>(['hair_colour', 'skin_tone', 'eye_color']);

    expect(new Set<string>(CN_CHARACTER_SQUARE_CATEGORY_IDS)).toEqual(expectedSquare);

    const mappedKeys = new Set<string>();
    let colorSwatchCount = 0;
    let totalBytes = 0;

    for (const cat of CN_CHARACTER_DESIGN_TAXONOMY.categories) {
      expect(cat.kind).toBe('media');
      if (expectedSquare.has(cat.id)) {
        expect(getCnCharacterCategoryThumbRatio(cat.id)).toBe('square');
      } else {
        expect(expectedPortrait.has(cat.id)).toBe(true);
        expect(getCnCharacterCategoryThumbRatio(cat.id)).toBe('portrait');
      }

      if (isCnCharacterCloudSlot(cat.id) || cat.id === 'body_type') continue;

      for (const opt of cat.options) {
        if (colorCatIds.has(cat.id)) {
          expect(opt.swatch).toMatch(/^#[0-9a-fA-F]{6}$/);
          colorSwatchCount += 1;
        }
        const key = getCnCharacterLocalOptionAssetKey(cat.id, opt.id);
        expect(key).toBeDefined();
        expect(mappedKeys.has(key!)).toBe(false);
        mappedKeys.add(key!);
        expect(loaderSrc).toContain(
          `require('../../assets/character-design-cn/${key}.webp')`,
        );

        const assetFile = bunRuntime.file(
          new URL(`../../../../assets/character-design-cn/${key}.webp`, import.meta.url),
        );
        expect(await assetFile.exists()).toBe(true);
        expect(assetFile.size).toBeGreaterThanOrEqual(100);
        expect(assetFile.size).toBeLessThanOrEqual(50 * 1024);
        totalBytes += assetFile.size;
      }
    }

    expect(colorSwatchCount).toBe(25);
    expect(mappedKeys.size).toBe(55);
    expect(totalBytes).toBeLessThanOrEqual(800 * 1024);
  });

  it('converges selected traits into one scrollable thumbnail bar and routes submit directly to /works with save-as-identity parity', async () => {
    const bunRuntime = (globalThis as unknown as {
      Bun: { file: (u: URL) => { text: () => Promise<string> } };
    }).Bun;
    const read = (rel: string) =>
      bunRuntime.file(new URL(`../../../../${rel}`, import.meta.url)).text();

    const [workbenchSrc, stageSrc, stageStylesSrc, dockSrc, previewModalSrc] = await Promise.all([
      read('src/components/character-design/CharacterDesignWorkbench.tsx'),
      read('src/components/character-design/CharacterDesignStage.tsx'),
      read('src/components/character-design/styles.ts'),
      read('src/components/character-design/CharacterDesignDock.tsx'),
      read('src/components/ui/WorkPreviewModal.tsx'),
    ]);

    expect(workbenchSrc).toContain("router.dismissTo('/works')");
    expect(workbenchSrc).toContain('onRetrySubmitted: navigateToWorks');
    expect(workbenchSrc).not.toContain('isResultMode');
    expect(workbenchSrc).not.toContain('setCharacterDesignActiveTaskId');
    expect(dockSrc).not.toContain('isResultMode');
    expect(dockSrc).toContain('styles.subcatScroll');
    expect(dockSrc).toContain('styles.subcatRailInline');
    expect(dockSrc).not.toContain('styles.clearBtnText');
    expect(dockSrc).not.toContain('charDesign.singleSelected');
    expect(dockSrc).not.toContain('charDesign.multiSelected');
    expect(stageSrc).not.toContain('overviewPicksRow');
    expect(stageSrc).not.toContain('.slice(0, 5)');
    expect(stageSrc).toContain('selectedBarItems.map');
    expect(stageSrc).toContain('<Text style={styles.selectedMoreText}>{totalSelectedCount}</Text>');
    expect(stageSrc).toContain("t('charDesign.selectedCount', { count: totalSelectedCount })");
    expect(stageStylesSrc).toMatch(/selectedMoreBtn:\s*\{[^}]*minWidth:\s*TOUCH_TARGET_MIN/);
    expect(stageStylesSrc).toMatch(/dockIconBtn:\s*\{[^}]*height:\s*TOUCH_TARGET_MIN/);
    expect(stageStylesSrc).toMatch(/dockIconPill:\s*\{[^}]*width:\s*32,\s*height:\s*32/);
    expect(stageStylesSrc).toMatch(/subcatChip:\s*\{[^}]*minHeight:\s*TOUCH_TARGET_MIN/);
    expect(stageStylesSrc).toMatch(/subcatChipPill:\s*\{[^}]*height:\s*32/);
    expect(stageStylesSrc).toMatch(/bottomDock:\s*\{[^}]*\.\.\.SQUIRCLE[^}]*borderTopLeftRadius:\s*RADII\.sheet[^}]*borderTopRightRadius:\s*RADII\.sheet[^}]*overflow:\s*'hidden'/);
    expect(stageStylesSrc).not.toContain('clearBtnText:');
    expect(stageStylesSrc).not.toContain('subcatRail:');
    expect(previewModalSrc).toContain("task.kind === 'styling' || task.kind === 'character'");
  });

  it('rejects localhost and plain HTTP cloud ref URLs in isCnCloudRefVisualEligible', () => {
    expect(
      isCnCloudRefVisualEligible({
        ...SAMPLE_CLOUD_REFS.hair,
        imageUrl: 'https://localhost/asset.webp',
      }),
    ).toBe(false);
    expect(
      isCnCloudRefVisualEligible({
        ...SAMPLE_CLOUD_REFS.hair,
        imageUrl: 'http://media.example.cn/asset.webp',
      }),
    ).toBe(false);
  });
});
