import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_IDENTITY_MODELS,
  DEFAULT_IDENTITY_MODEL_ID,
  DEFAULT_IDENTITY_VIEW_MODE,
  IDENTITY_PROMPT_PRESETS,
  IDENTITY_VIEW_MODES,
  SHOT_SLOT_ORDER,
  appendPromptChip,
  applyIdentityPromptPreset,
  countCapturedShots,
  getViewModeSpec,
  isIdentityDesignReady,
  isMultiPanelViewMode,
  pickDefaultIdentityModel,
  quoteIdentityGenerationCredits,
  resolveDefaultResolutionForSelection,
  resolveSelectableIdentityModels,
  suggestIdentityName,
} from '../identity-design';

describe('identity-design domain rules', () => {
  it('supports 4 shot slots including side_full and accurate counts', () => {
    expect(SHOT_SLOT_ORDER).toEqual(['front', 'half', 'full', 'side_full']);
    expect(countCapturedShots({})).toBe(0);
    expect(
      countCapturedShots({
        front: 'file:///front.jpg',
        side_full: 'file:///side.jpg',
      }),
    ).toBe(2);
    expect(
      countCapturedShots({
        front: 'file:///f.jpg',
        half: 'file:///h.jpg',
        full: 'file:///full.jpg',
        side_full: 'file:///s.jpg',
      }),
    ).toBe(4);
  });

  it('defines 5 view modes defaulting to dual_sheet and flags multi-panel sheets', () => {
    expect(DEFAULT_IDENTITY_VIEW_MODE).toBe('dual_sheet');
    expect(IDENTITY_VIEW_MODES.map((m) => m.id)).toEqual([
      'dual_sheet',
      'portrait',
      'turnaround_3',
      'expression_4',
      'multiview_8',
    ]);
    expect(getViewModeSpec('dual_sheet').defaultResolution).toBe('1K');
    expect(getViewModeSpec('portrait').supportsFraming).toBe(true);
    expect(getViewModeSpec('expression_4').defaultRatio).toBe('1:1');
    expect(getViewModeSpec('expression_4').defaultResolution).toBe('2K');
    expect(isMultiPanelViewMode('portrait')).toBe(false);
    expect(isMultiPanelViewMode('dual_sheet')).toBe(true);
    expect(isMultiPanelViewMode('turnaround_3')).toBe(true);
    expect(isMultiPanelViewMode('expression_4')).toBe(true);
    expect(isMultiPanelViewMode('multiview_8')).toBe(true);
  });

  it('filters eligible models by reference count, view mode, and gateway availability', () => {
    const textOnlyModels = resolveSelectableIdentityModels({
      refCount: 0,
      viewMode: 'dual_sheet',
    });
    const seedreamTextOnly = textOnlyModels.find((m) => m.id === 'seedream-5-5');
    expect(seedreamTextOnly?.eligible).toBe(true);

    const withRefsModels = resolveSelectableIdentityModels({
      refCount: 2,
      viewMode: 'portrait',
    });
    const seedreamWithRefs = withRefsModels.find((m) => m.id === 'seedream-5-5');
    expect(seedreamWithRefs?.eligible).toBe(false);
    expect(seedreamWithRefs?.disabledReason).toBe('仅纯描述生图');

    // Fall back away from ineligible model to eligible default
    const fallback = pickDefaultIdentityModel(withRefsModels, 'seedream-5-5');
    expect(fallback?.id).toBe('gpt-image-2.6');

    // Legacy Sunburst only allowed in dual_sheet
    const withSunburst = resolveSelectableIdentityModels({
      gatewayModels: [
        ...textOnlyModels.filter((m) => m.id === 'nano-banana-3'),
        {
          id: 'gpt-image-2.5-sunburst',
          label: 'Sunburst 经典',
          tag: '双图标准',
          available: true,
          supportsReference: true,
          maxReferenceImages: 1,
          resolutions: ['1K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9'],
        },
      ],
      refCount: 0,
      viewMode: 'expression_4',
    });
    const sunburstExpr = withSunburst.find((m) => m.id === 'gpt-image-2.5-sunburst');
    expect(sunburstExpr?.eligible).toBe(false);
    expect(sunburstExpr?.disabledReason).toBe('仅双图建档');

    // Hides unavailable legacy/unconfigured models when live gateway provides available ones
    const liveMix = resolveSelectableIdentityModels({
      gatewayModels: [
        {
          id: 'nano-banana-3',
          label: 'Nano Banana 3',
          tag: '旗舰均衡',
          available: false,
          supportsReference: true,
          maxReferenceImages: 4,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
        },
        {
          id: 'nano-banana-2-lite',
          label: 'Nano Banana 2 Lite',
          tag: '轻量锁脸',
          available: true,
          supportsReference: true,
          maxReferenceImages: 4,
          resolutions: ['1K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
        },
        {
          id: 'nano-banana-2-1',
          label: 'Nano Banana 2.1',
          tag: '高清文生',
          available: true,
          supportsReference: false,
          maxReferenceImages: 0,
          resolutions: ['1K', '2K'],
          defaultResolution: '2K',
          aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
        },
      ],
      refCount: 2,
      viewMode: 'dual_sheet',
    });
    expect(liveMix.map((m) => m.id)).toEqual(['nano-banana-2-lite', 'nano-banana-2-1']);
    expect(liveMix[0].eligible).toBe(true);
    expect(liveMix[1].eligible).toBe(false);
    expect(liveMix[1].disabledReason).toBe('仅纯描述生图');
    expect(pickDefaultIdentityModel(liveMix, 'nano-banana-3')?.id).toBe('nano-banana-2-lite');
    expect(pickDefaultIdentityModel(liveMix, 'nano-banana-2-1')?.id).toBe('nano-banana-2-lite');

    // Keeps disabled models visible with reason if zero models are available
    const allUnavailable = resolveSelectableIdentityModels({
      gatewayModels: liveMix.map((m) => ({ ...m, available: false })),
      refCount: 0,
      viewMode: 'dual_sheet',
    });
    expect(allUnavailable).toHaveLength(2);
    expect(allUnavailable.every((m) => !m.eligible && m.disabledReason === '当前不可用')).toBe(true);
  });

  it('supports nano-banana-2-lite (1K with refs) and nano-banana-2-1 (1K/2K text-only) resolution & credit quotes', () => {
    const models = resolveSelectableIdentityModels({ refCount: 0, viewMode: 'turnaround_3' });
    const lite = models.find((m) => m.id === 'nano-banana-2-lite')!;
    const nb21 = models.find((m) => m.id === 'nano-banana-2-1')!;
    expect(lite.label).toBe('Nano Banana 2 Lite');
    expect(lite.tag).toBe('轻量锁脸');
    expect(lite.supportsReference).toBe(true);
    expect(lite.maxReferenceImages).toBe(4);
    expect(resolveDefaultResolutionForSelection('turnaround_3', lite)).toBe('1K');

    expect(nb21.label).toBe('Nano Banana 2.1');
    expect(nb21.tag).toBe('高清文生');
    expect(nb21.supportsReference).toBe(false);
    expect(nb21.maxReferenceImages).toBe(0);
    expect(resolveDefaultResolutionForSelection('turnaround_3', nb21)).toBe('2K');

    expect(
      quoteIdentityGenerationCredits({ modelId: 'nano-banana-2-lite', resolution: '1K' }),
    ).toBe(0.34);
    expect(
      quoteIdentityGenerationCredits({ modelId: 'nano-banana-2-1', resolution: '1K' }),
    ).toBe(0.34);
    expect(
      quoteIdentityGenerationCredits({ modelId: 'nano-banana-2-1', resolution: '2K' }),
    ).toBe(0.51);
  });

  it('enforces supportsReference flag even if maxReferenceImages is non-zero', () => {
    const models = resolveSelectableIdentityModels({
      gatewayModels: [
        {
          id: 'custom-text-model',
          label: 'Custom Text',
          tag: '纯描述',
          available: true,
          supportsReference: false,
          maxReferenceImages: 2,
          resolutions: ['1K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9'],
        },
      ],
      refCount: 1,
      viewMode: 'dual_sheet',
    });
    expect(models[0].eligible).toBe(false);
    expect(models[0].disabledReason).toBe('仅纯描述生图');
  });

  it('resolves mode-compatible resolutions including 1.5K and 2K tiers', () => {
    const models = resolveSelectableIdentityModels({ refCount: 0, viewMode: 'turnaround_3' });
    const seedream = models.find((m) => m.id === 'seedream-5-5')!;
    expect(seedream.resolutions).toContain('1.5K');
    expect(resolveDefaultResolutionForSelection('turnaround_3', seedream)).toBe('2K');
    expect(resolveDefaultResolutionForSelection('dual_sheet', seedream)).toBe('1K');
    expect(
      resolveDefaultResolutionForSelection('portrait', {
        resolutions: ['1.5K'],
        defaultResolution: '1.5K',
      }),
    ).toBe('1.5K');
  });

  it('preserves sub-1-credit precision for image model quotes and live pricing overrides', () => {
    expect(
      quoteIdentityGenerationCredits({
        modelId: 'nano-banana-3',
        resolution: '1K',
      }),
    ).toBe(0.4);

    expect(
      quoteIdentityGenerationCredits({
        modelId: 'nano-banana-3',
        resolution: '2K',
      }),
    ).toBe(0.8);

    expect(
      quoteIdentityGenerationCredits({
        modelId: 'seedream-5-5',
        resolution: '1K',
      }),
    ).toBe(0.2);

    expect(
      quoteIdentityGenerationCredits({
        modelId: 'seedream-5-5',
        resolution: '2K',
      }),
    ).toBe(0.35);

    expect(
      quoteIdentityGenerationCredits({
        modelId: 'nano-banana-3',
        resolution: '1K',
        groupRatio: 1.5,
        imageModelPricesUsd: {
          'nano-banana-3': {
            defaultUsd: 0.05,
            byResolution: { '1K': 0.05, '2K': 0.1 },
          },
        },
      }),
    ).toBe(0.75);

    expect(
      quoteIdentityGenerationCredits({
        modelId: 'gpt-image-2.5-sunburst',
        resolution: '1K',
        characterUnitPriceUsd: 0.4,
        groupRatio: 1,
      }),
    ).toBe(4);
  });

  it('appends prompt chips without duplication and computes readiness and name suggestions', () => {
    const p1 = appendPromptChip('', '高颅顶清冷御姐');
    expect(p1).toBe('高颅顶清冷御姐');
    const p2 = appendPromptChip(p1, '高颅顶清冷御姐');
    expect(p2).toBe('高颅顶清冷御姐');
    const p3 = appendPromptChip(p1, '柔光影棚');
    expect(p3).toBe('高颅顶清冷御姐，柔光影棚');

    expect(isIdentityDesignReady({ prompt: '', shots: {} })).toBe(false);
    expect(isIdentityDesignReady({ prompt: '甜妹妆造', shots: {} })).toBe(true);
    expect(isIdentityDesignReady({ prompt: '', shots: { side_full: 'file:///s.jpg' } })).toBe(true);

    expect(
      suggestIdentityName({
        viewMode: 'expression_4',
        prompt: '纯欲甜妹',
        identityLock: true,
        hasRefs: false,
      }),
    ).toBe('纯欲甜妹');
    expect(
      suggestIdentityName({
        viewMode: 'turnaround_3',
        prompt: '自定义造型',
        identityLock: true,
        hasRefs: true,
      }),
    ).toBe('锁脸三视图');
  });

  it('assigns unique previewAssetKey values to all prompt presets and switches presets cleanly', () => {
    const keys = IDENTITY_PROMPT_PRESETS.map((p) => p.previewAssetKey);
    expect(keys).toEqual([
      'starmiroHomeKnit',
      'starmiroVirtualCool',
      'starmiroGalaVelvet',
      'starmiroChineseStyle',
      'starmiroKpopStage',
      'starmiroPetCat',
      'starmiroModelBase',
      'starmiroSunsetBeach',
      'starmiroStreetOotd',
    ]);
    expect(new Set(keys).size).toBe(IDENTITY_PROMPT_PRESETS.length);

    const sweet = IDENTITY_PROMPT_PRESETS.find((p) => p.id === 'sweet_knit')!;
    const queen = IDENTITY_PROMPT_PRESETS.find((p) => p.id === 'cool_queen')!;
    const gala = IDENTITY_PROMPT_PRESETS.find((p) => p.id === 'gala_velvet')!;
    const studio = IDENTITY_PROMPT_PRESETS.find((p) => p.id === 'studio_soft')!;
    const sunset = IDENTITY_PROMPT_PRESETS.find((p) => p.id === 'sunset_coast')!;

    // Empty prompt -> selects persona preset
    const step1 = applyIdentityPromptPreset('', 'sweet_knit');
    expect(step1).toBe(sweet.snippet);

    // Selecting another persona replaces previous persona without concatenation
    const step2 = applyIdentityPromptPreset(step1, 'cool_queen');
    expect(step2).toBe(queen.snippet);
    expect(step2.includes(sweet.snippet)).toBe(false);
    expect(
      suggestIdentityName({
        viewMode: 'dual_sheet',
        prompt: step2,
        identityLock: true,
        hasRefs: false,
      }),
    ).toBe('清冷御姐');

    // Tapping active persona deselects cleanly
    expect(applyIdentityPromptPreset(step2, 'cool_queen')).toBe('');

    // Preserves custom user text and opposite-kind scene preset across switches and toggles
    const withCustomAndScene = applyIdentityPromptPreset(
      `黑长直齐刘海，${sweet.snippet}，${studio.snippet}，微距特写`,
      'cool_queen',
    );
    expect(withCustomAndScene).toContain('黑长直齐刘海');
    expect(withCustomAndScene).toContain(queen.snippet);
    expect(withCustomAndScene).toContain(studio.snippet);
    expect(withCustomAndScene).toContain('微距特写');
    expect(withCustomAndScene).not.toContain(sweet.snippet);

    // Switching scene preset replaces only scene while preserving persona and custom text
    const withNewScene = applyIdentityPromptPreset(withCustomAndScene, 'sunset_coast');
    expect(withNewScene).toContain(queen.snippet);
    expect(withNewScene).toContain(sunset.snippet);
    expect(withNewScene).not.toContain(studio.snippet);
    expect(withNewScene).toContain('黑长直齐刘海');

    // Tapping active persona leaves custom text & scene without double commas or leading/trailing separators
    const sceneOnly = applyIdentityPromptPreset(withNewScene, 'cool_queen');
    expect(sceneOnly).toBe(`黑长直齐刘海，${sunset.snippet}，微距特写`);

    // Legacy prompt with two persona presets is deduplicated when switching to a third
    const legacyDouble = `${sweet.snippet}，${queen.snippet}`;
    expect(applyIdentityPromptPreset(legacyDouble, 'gala_velvet')).toBe(gala.snippet);

    // Unknown preset ID returns original prompt unchanged
    expect(applyIdentityPromptPreset('自定义', 'nonexistent_preset')).toBe('自定义');
  });

  it('defaults to gpt-image-2.6 across view modes and refs, with Flare/Sunburst version quotes and live fallback', () => {
    expect(DEFAULT_IDENTITY_MODEL_ID).toBe('gpt-image-2.6');
    expect(DEFAULT_IDENTITY_MODELS[0]).toMatchObject({
      id: 'gpt-image-2.6',
      versions: ['flare', 'sunburst'],
      defaultVersion: 'flare',
      resolutions: ['1K', '2K'],
    });

    const liveOtherFirst = resolveSelectableIdentityModels({
      gatewayModels: [
        {
          id: 'nano-banana-2-lite',
          label: 'Nano Banana 2 Lite',
          tag: '轻量锁脸',
          available: true,
          supportsReference: true,
          maxReferenceImages: 4,
          resolutions: ['1K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
        },
        {
          id: 'nano-banana-3',
          label: 'Nano Banana 3',
          tag: '旗舰均衡',
          available: true,
          supportsReference: true,
          maxReferenceImages: 4,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
        },
        {
          id: 'gpt-image-2.6',
          label: 'GPT Image 2.6',
          tag: '强排版',
          available: true,
          versions: ['flare', 'sunburst'],
          defaultVersion: 'flare',
          supportsReference: true,
          maxReferenceImages: 4,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9', '3:4', '9:16', '1:1'],
        },
      ],
      refCount: 2,
      viewMode: 'portrait',
    });

    expect(pickDefaultIdentityModel(liveOtherFirst)?.id).toBe('gpt-image-2.6');
    expect(pickDefaultIdentityModel(liveOtherFirst, DEFAULT_IDENTITY_MODEL_ID)?.id).toBe(
      'gpt-image-2.6',
    );

    const liveWithout26 = liveOtherFirst.filter((m) => m.id !== 'gpt-image-2.6');
    expect(pickDefaultIdentityModel(liveWithout26, DEFAULT_IDENTITY_MODEL_ID)?.id).toBe(
      'nano-banana-2-lite',
    );

    const liveWith26Unavailable = resolveSelectableIdentityModels({
      gatewayModels: liveOtherFirst.map((m) =>
        m.id === 'gpt-image-2.6' ? { ...m, available: false } : m,
      ),
      refCount: 0,
      viewMode: 'dual_sheet',
    });
    expect(
      pickDefaultIdentityModel(liveWith26Unavailable, DEFAULT_IDENTITY_MODEL_ID)?.id,
    ).toBe('nano-banana-2-lite');

    for (const mode of IDENTITY_VIEW_MODES) {
      for (const refs of [0, 1, 4]) {
        const models = resolveSelectableIdentityModels({
          refCount: refs,
          viewMode: mode.id,
        });
        const gpt26 = models.find((m) => m.id === 'gpt-image-2.6');
        expect(gpt26?.eligible).toBe(true);
        expect(pickDefaultIdentityModel(models, DEFAULT_IDENTITY_MODEL_ID)?.id).toBe(
          'gpt-image-2.6',
        );
      }
    }

    const versionPrices = {
      'gpt-image-2.6': {
        flare: { '1K': 0.011, '2K': 0.022 },
        sunburst: { '1K': 0.05, '2K': 0.1 },
      },
    };
    expect(
      quoteIdentityGenerationCredits({
        modelId: 'gpt-image-2.6',
        modelVersion: 'flare',
        resolution: '1K',
        imageModelVersionPricesUsd: versionPrices,
      }),
    ).toBe(0.11);
    expect(
      quoteIdentityGenerationCredits({
        modelId: 'gpt-image-2.6',
        modelVersion: 'flare',
        resolution: '2K',
        imageModelVersionPricesUsd: versionPrices,
      }),
    ).toBe(0.22);
    expect(
      quoteIdentityGenerationCredits({
        modelId: 'gpt-image-2.6',
        modelVersion: 'sunburst',
        resolution: '1K',
        imageModelVersionPricesUsd: versionPrices,
      }),
    ).toBe(0.5);
    expect(
      quoteIdentityGenerationCredits({
        modelId: 'gpt-image-2.6',
        modelVersion: 'sunburst',
        resolution: '2K',
        imageModelVersionPricesUsd: versionPrices,
      }),
    ).toBe(1);
  });
});
