import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_IDENTITY_VIEW_MODE,
  IDENTITY_VIEW_MODES,
  SHOT_SLOT_ORDER,
  appendPromptChip,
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
    expect(fallback?.id).toBe('nano-banana-3');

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
});
