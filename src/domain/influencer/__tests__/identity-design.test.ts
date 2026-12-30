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
  compileIdentitySubmissionPrompt,
  countCapturedShots,
  filterIdentityPromptPresetsByCategory,
  getViewModeSpec,
  isIdentityDesignReady,
  isMultiPanelViewMode,
  pickDefaultIdentityModel,
  quoteIdentityGenerationCredits,
  resolveDefaultResolutionForSelection,
  resolveSelectableIdentityModels,
  suggestIdentityName,
} from '../identity-design';
import { getIdentityModelMeta } from '../pricing';
import {
  IDENTITY_MULTIVIEW_REALISM_ANCHOR,
  STYLING_BACKGROUND_FUSION_ANCHOR,
  STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR,
  STYLING_IDENTITY_FIDELITY_ANCHOR,
  STYLING_PRESETS,
} from '../styling';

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
    expect(pickDefaultIdentityModel(liveMix, 'nano-banana-3')).toBeNull();
    expect(pickDefaultIdentityModel(liveMix, 'nano-banana-2-1')).toBeNull();
    expect(pickDefaultIdentityModel(liveMix, 'nano-banana-2-lite')?.id).toBe('nano-banana-2-lite');

    // Keeps disabled models visible with reason if zero models are available
    const allUnavailable = resolveSelectableIdentityModels({
      gatewayModels: liveMix.map((m) => ({ ...m, available: false })),
      refCount: 0,
      viewMode: 'dual_sheet',
    });
    expect(allUnavailable).toHaveLength(2);
    expect(allUnavailable.every((m) => !m.eligible && m.disabledReason === '当前不可用')).toBe(true);
  });

  it('uses Om compliance aliases for foreign image models while keeping domestic names unchanged', () => {
    const models = resolveSelectableIdentityModels({ refCount: 0, viewMode: 'turnaround_3' });
    const labels = Object.fromEntries(models.map((m) => [m.id, m.label]));
    expect(labels['gpt-image-2.6']).toBe('Om Image 2.6');
    expect(labels['nano-banana-3']).toBe('Om Banana 3');
    expect(labels['nano-banana-2-lite']).toBe('Om Banana 2 Lite');
    expect(labels['nano-banana-2-1']).toBe('Om Banana 2.1');
    expect(labels['nano-banana-2']).toBe('Om Banana 2');
    expect(labels['nano-banana-pro']).toBe('Om Banana Pro');
    expect(labels['seedream-5-5']).toBe('Seedream 5.5');
    for (const label of Object.values(labels)) {
      expect(label).not.toMatch(/GPT Image|Nano Banana|Gemini|Sunburst|全能生图|香蕉生图/i);
    }
    expect(getIdentityModelMeta('gpt-image-2.5-sunburst').label).toBe('Om Image 2.5 Classic');
    expect(getIdentityModelMeta('gpt-image-2.5').label).toBe('Om Image 2.5');
    expect(getIdentityModelMeta(undefined).label).toBe('Om Image 2.6');
  });

  it('supports nano-banana-2-lite (1K with refs) and nano-banana-2-1 (1K/2K text-only) resolution & credit quotes', () => {
    const models = resolveSelectableIdentityModels({ refCount: 0, viewMode: 'turnaround_3' });
    const lite = models.find((m) => m.id === 'nano-banana-2-lite')!;
    const nb21 = models.find((m) => m.id === 'nano-banana-2-1')!;
    expect(lite.label).toBe('Om Banana 2 Lite');
    expect(lite.tag).toBe('轻量锁脸');
    expect(lite.supportsReference).toBe(true);
    expect(lite.maxReferenceImages).toBe(4);
    expect(resolveDefaultResolutionForSelection('turnaround_3', lite)).toBe('1K');

    expect(nb21.label).toBe('Om Banana 2.1');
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
        prompt: '纯欲居家暖光',
        identityLock: true,
        hasRefs: false,
      }),
    ).toBe('纯欲居家暖光');
    expect(
      suggestIdentityName({
        viewMode: 'turnaround_3',
        prompt: '自定义造型',
        identityLock: true,
        hasRefs: true,
      }),
    ).toBe('锁脸三视图');
  });

  it('syncs 17 female recipes with styling presets, filters categories, and compiles mode-aware prompts', () => {
    expect(IDENTITY_PROMPT_PRESETS).toHaveLength(17);
    const keys = IDENTITY_PROMPT_PRESETS.map((p) => p.previewAssetKey);
    expect(new Set(keys).size).toBe(17);
    expect(IDENTITY_PROMPT_PRESETS.map((p) => p.id)).toEqual(
      STYLING_PRESETS.map((p) => p.id),
    );
    for (let i = 0; i < STYLING_PRESETS.length; i++) {
      expect(IDENTITY_PROMPT_PRESETS[i].label).toBe(STYLING_PRESETS[i].label);
      expect(IDENTITY_PROMPT_PRESETS[i].category).toBe(STYLING_PRESETS[i].category);
      expect(IDENTITY_PROMPT_PRESETS[i].previewAssetKey).toBe(STYLING_PRESETS[i].previewAssetKey);
      expect(IDENTITY_PROMPT_PRESETS[i].snippet).toBe(STYLING_PRESETS[i].summaryZh);
      expect(IDENTITY_PROMPT_PRESETS[i].id).not.toContain('cat');
      expect(IDENTITY_PROMPT_PRESETS[i].label).not.toContain('萌宠');
      expect(IDENTITY_PROMPT_PRESETS[i].label).not.toContain('男');
    }

    expect(filterIdentityPromptPresetsByCategory('all')).toHaveLength(17);
    expect(filterIdentityPromptPresetsByCategory('live_warmup')).toHaveLength(3);
    expect(filterIdentityPromptPresetsByCategory('post_cover')).toHaveLength(4);
    expect(filterIdentityPromptPresetsByCategory('editorial_mood')).toHaveLength(5);
    expect(filterIdentityPromptPresetsByCategory('ootd_fashion')).toHaveLength(4);
    expect(filterIdentityPromptPresetsByCategory('studio_portrait')).toHaveLength(1);

    const sweet = IDENTITY_PROMPT_PRESETS.find((p) => p.id === 'styling-sweet-home-knit')!;
    const hkRetro = IDENTITY_PROMPT_PRESETS.find((p) => p.id === 'styling-hk-retro')!;
    const gala = IDENTITY_PROMPT_PRESETS.find((p) => p.id === 'styling-evening-editorial')!;

    // Empty prompt -> selects persona preset
    const step1 = applyIdentityPromptPreset('', sweet.id);
    expect(step1).toBe(sweet.snippet);

    // Selecting another preset replaces previous preset cleanly without concatenation
    const step2 = applyIdentityPromptPreset(step1, hkRetro.id);
    expect(step2).toBe(hkRetro.snippet);
    expect(step2.includes(sweet.snippet)).toBe(false);
    expect(
      suggestIdentityName({
        viewMode: 'dual_sheet',
        prompt: step2,
        identityLock: true,
        hasRefs: false,
      }),
    ).toBe('90s 港风胶片');

    // Tapping active preset deselects cleanly
    expect(applyIdentityPromptPreset(step2, hkRetro.id)).toBe('');

    // Preserves custom user text across switches and toggles
    const withCustom = applyIdentityPromptPreset(
      `黑长直齐刘海，${sweet.snippet}，微距特写`,
      hkRetro.id,
    );
    expect(withCustom).toContain('黑长直齐刘海');
    expect(withCustom).toContain(hkRetro.snippet);
    expect(withCustom).toContain('微距特写');
    expect(withCustom).not.toContain(sweet.snippet);

    // Tapping active preset leaves custom text without double commas or leading/trailing separators
    expect(applyIdentityPromptPreset(withCustom, hkRetro.id)).toBe('黑长直齐刘海，微距特写');

    // Legacy prompt with two presets is deduplicated when switching to a third
    const legacyDouble = `${sweet.snippet}，${hkRetro.snippet}`;
    expect(applyIdentityPromptPreset(legacyDouble, gala.id)).toBe(gala.snippet);

    // Unknown preset ID returns original prompt unchanged
    expect(applyIdentityPromptPreset('自定义', 'nonexistent_preset')).toBe('自定义');

    // Portrait mode expands all 6 slots + fidelity anchor when locked with refs
    const portraitLocked = compileIdentitySubmissionPrompt({
      prompt: `${hkRetro.snippet}，保留左眼下泪痣`,
      viewMode: 'portrait',
      hasRefs: true,
      identityLock: true,
    });
    expect(portraitLocked).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(portraitLocked).toContain(hkRetro.promptSlots.makeup);
    expect(portraitLocked).toContain(hkRetro.promptSlots.hair);
    expect(portraitLocked).toContain(hkRetro.promptSlots.costume);
    expect(portraitLocked).toContain(hkRetro.promptSlots.pose);
    expect(portraitLocked).toContain(hkRetro.promptSlots.scene);
    expect(portraitLocked).toContain(hkRetro.promptSlots.style);
    expect(portraitLocked).toContain(STYLING_BACKGROUND_FUSION_ANCHOR);
    expect(portraitLocked).toContain('保留左眼下泪痣');

    // Portrait without refs omits reference-image fidelity anchor
    const portraitNoRefs = compileIdentitySubmissionPrompt({
      prompt: hkRetro.snippet,
      viewMode: 'portrait',
      hasRefs: false,
      identityLock: true,
    });
    expect(portraitNoRefs).not.toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(portraitNoRefs).toContain(hkRetro.promptSlots.scene);

    // Multi-panel modes omit outdoor pose/scene clutter and enforce clean neutral studio backdrop
    for (const multiMode of ['dual_sheet', 'turnaround_3', 'multiview_8'] as const) {
      const compiledMulti = compileIdentitySubmissionPrompt({
        prompt: `${hkRetro.snippet}，补充耳饰细节`,
        viewMode: multiMode,
        hasRefs: true,
        identityLock: true,
      });
      expect(compiledMulti).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
      expect(compiledMulti).toContain(hkRetro.promptSlots.makeup);
      expect(compiledMulti).toContain(hkRetro.promptSlots.hair);
      expect(compiledMulti).toContain(hkRetro.promptSlots.costume);
      expect(compiledMulti).toContain(hkRetro.promptSlots.style);
      expect(compiledMulti).not.toContain(hkRetro.promptSlots.pose);
      expect(compiledMulti).not.toContain(hkRetro.promptSlots.scene);
      expect(compiledMulti).toContain('干净纯色影棚中性背景');
      expect(compiledMulti).not.toContain(STYLING_BACKGROUND_FUSION_ANCHOR);
      expect(compiledMulti).toContain('completely headless ghost mannequin');
      expect(compiledMulti).toContain('never vertically stretch or enlarge the body to fill headroom');
      for (const bad of ['无头', '无血迹', '无解剖细节', '切口', '·']) {
        expect(compiledMulti).not.toContain(bad);
      }
      expect(compiledMulti).toContain('补充耳饰细节');
    }

    // Free-text without preset passes through cleanly when not identity-locked
    expect(
      compileIdentitySubmissionPrompt({
        prompt: '  定制极简摄影棚白衬衫造型  ',
        viewMode: 'dual_sheet',
        hasRefs: false,
        identityLock: false,
      }),
    ).toBe('定制极简摄影棚白衬衫造型');

    // Empty prompt with locked refs still injects photorealistic skin & lighting anchors
    for (const multiMode of ['dual_sheet', 'turnaround_3', 'multiview_8'] as const) {
      const emptyMulti = compileIdentitySubmissionPrompt({
        prompt: '',
        viewMode: multiMode,
        hasRefs: true,
        identityLock: true,
      });
      expect(emptyMulti).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
      expect(emptyMulti).toContain(IDENTITY_MULTIVIEW_REALISM_ANCHOR);
    }

    const emptyPortrait = compileIdentitySubmissionPrompt({
      prompt: '',
      viewMode: 'portrait',
      hasRefs: true,
      identityLock: true,
    });
    expect(emptyPortrait).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(emptyPortrait).toContain(STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR);

    // Custom photorealistic text with locked refs prepends fidelity anchor while preserving user text
    const customLocked = compileIdentitySubmissionPrompt({
      prompt: '保留右颊小梨涡',
      viewMode: 'dual_sheet',
      hasRefs: true,
      identityLock: true,
    });
    expect(customLocked).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(customLocked).toContain(IDENTITY_MULTIVIEW_REALISM_ANCHOR);
    expect(customLocked).toContain('保留右颊小梨涡');

    // Non-photorealistic custom text bypasses photorealistic skin anchors
    expect(
      compileIdentitySubmissionPrompt({
        prompt: '二次元动漫风格',
        viewMode: 'portrait',
        hasRefs: true,
        identityLock: true,
      }),
    ).toBe('二次元动漫风格');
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
    expect(pickDefaultIdentityModel(liveWithout26, DEFAULT_IDENTITY_MODEL_ID)).toBeNull();
    expect(pickDefaultIdentityModel(liveWithout26)).toBeNull();

    const liveWith26Unavailable = resolveSelectableIdentityModels({
      gatewayModels: liveOtherFirst.map((m) =>
        m.id === 'gpt-image-2.6' ? { ...m, available: false } : m,
      ),
      refCount: 0,
      viewMode: 'dual_sheet',
    });
    expect(
      pickDefaultIdentityModel(liveWith26Unavailable, DEFAULT_IDENTITY_MODEL_ID),
    ).toBeNull();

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

  it('normalizes CN wire model IDs so nano-banana aliases cannot bypass anti-downgrade guards', () => {
    const wireModelsOnlyNano = resolveSelectableIdentityModels({
      gatewayModels: [
        {
          id: 'om-banana-3-cn' as unknown as (typeof DEFAULT_IDENTITY_MODELS)[number]['id'],
          label: 'Om Banana 3',
          tag: '旗舰均衡',
          available: true,
          supportsReference: true,
          maxReferenceImages: 4,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9', '3:4'],
        },
        {
          id: 'om-banana-2-lite-cn' as unknown as (typeof DEFAULT_IDENTITY_MODELS)[number]['id'],
          label: 'Om Banana 2 Lite',
          tag: '轻量锁脸',
          available: true,
          supportsReference: true,
          maxReferenceImages: 4,
          resolutions: ['1K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9', '3:4'],
        },
      ],
      refCount: 1,
      viewMode: 'dual_sheet',
    });
    expect(pickDefaultIdentityModel(wireModelsOnlyNano, DEFAULT_IDENTITY_MODEL_ID)).toBeNull();

    const wireModelsWith26 = resolveSelectableIdentityModels({
      gatewayModels: [
        {
          id: 'om-banana-3-cn' as unknown as (typeof DEFAULT_IDENTITY_MODELS)[number]['id'],
          label: 'Om Banana 3',
          tag: '旗舰均衡',
          available: true,
          supportsReference: true,
          maxReferenceImages: 4,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9', '3:4'],
        },
        {
          id: 'om-image-2.6-cn' as unknown as (typeof DEFAULT_IDENTITY_MODELS)[number]['id'],
          label: 'Om Image 2.6',
          tag: '强排版',
          available: true,
          versions: ['flare', 'sunburst'],
          defaultVersion: 'flare',
          supportsReference: true,
          maxReferenceImages: 4,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['16:9', '3:4'],
        },
      ],
      refCount: 1,
      viewMode: 'dual_sheet',
    });
    expect(pickDefaultIdentityModel(wireModelsWith26, DEFAULT_IDENTITY_MODEL_ID)?.id).toBe(
      'om-image-2.6-cn',
    );
  });
});
