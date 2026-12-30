import { describe, expect, it } from 'bun:test';
import { normalizeTaxonomyMediaUrls, rewriteLegacyMediaUrl } from '../media-url';
import {
  DEFAULT_STYLING_ASPECT_RATIO,
  DEFAULT_STYLING_PRESET,
  FALLBACK_STYLING_TAXONOMY,
  IDENTITY_MULTIVIEW_REALISM_ANCHOR,
  MAX_STYLING_TOTAL_IMAGES,
  RETOUCH_PROMPT_SUGGESTIONS,
  STYLING_ART_STYLE_SUBCATEGORY_FILTERS,
  STYLING_ASPECT_RATIOS,
  STYLING_BACKGROUND_FUSION_ANCHOR,
  STYLING_BODY_TYPE_ASSET_KEYS,
  STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES,
  STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR,
  STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR,
  STYLING_IDENTITY_FIDELITY_ANCHOR,
  STYLING_STYLIZED_IDENTITY_ANCHOR,
  STYLING_MENU_CATEGORIES,
  STYLING_PRESETS,
  STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR,
  STYLING_PRESERVE_ORIGINAL_SCENE_ANCHOR,
  STYLING_PRESET_CATEGORIES,
  STYLING_REF_SLOTS,
  STYLING_RETOUCH_CATEGORY_ID,
  applyCloudReferenceToDraft,
  applyCustomUploadToDraft,
  applyRetouchPromptSuggestion,
  applyStylingOptionToDraft,
  applyPresetToStylingDraft,
  buildCustomReferenceSlotPromptDirective,
  buildRetouchTaskTitle,
  clearStylingCategoryDraft,
  compileStylingRecipePrompt,
  compileStylingRequestPayload,
  computeAspectRatioIconSize,
  computeCompareSplitCardSize,
  filterStylingPresetsByCategory,
  findStylingOption,
  formatStylingAspectRatioLabel,
  getAvailablePresetCategories,
  getGalleryTemplateDisplayTitle,
  getGalleryVariantLabel,
  getMergedStylingCategory,
  getRetouchCloudPickCategories,
  getRetouchReferenceKey,
  getStylingCategoryLabel,
  getStylingOptionLabel,
  hasAnyStylingDraftSelection,
  hasExplicitCostumeSelection,
  hasNonStudioSceneSelection,
  hasRetouchDraftInput,
  hasStylingCategorySelection,
  hasSubstantiveStylingChange,
  isRetouchPromptSuggestionActive,
  isStylingPreviewSelected,
  isStylingSlotSupported,
  isSystemTemplateReference,
  isTrustedTemplateOrCdnUrl,
  isValidIdentityAspectRatio,
  quoteStylingGenerationCredits,
  randomizeUnlockedStylingDraft,
  resolveRetouchOverlayLayout,
  resolveRetouchReferenceSlot,
  resolveStylingBodyTypeAssetKey,
  resolveStylingImageBudget,
  resolveStylingPresetPreview,
  resolveStylingPreviewActionLabel,
  resolveStylingPreviewSource,
  resolveStylingRailMode,
  resolveStylingStageDisplayMode,
  resolveStylingSupportedModes,
  resolveStylingTierSpec,
  supportsStylingRetouchMode,
  toggleRetouchCloudReference,
} from '../styling';
import {
  FEMALE_PROPS,
  FEMALE_PROP_CATEGORIES,
  FEMALE_PROP_TAXONOMY_OPTIONS,
  filterFemalePropOptions,
  getFemalePropById,
  isFemalePropId,
  type FemalePropCategoryId,
} from '../female-props';
import {
  FEMALE_HAIRSTYLES,
  FEMALE_HAIRSTYLE_CATEGORIES,
  buildHairstyleTransferPromptFragment,
  matchesFemaleHairstyleQuery,
} from '../hairstyles';
import {
  STYLING_OPTION_PROMPT_FRAGMENTS,
  STYLING_PROMPT_CATEGORY_ORDER,
  getStylingOptionPromptFragment,
} from '../styling-prompt-catalog';
import { readPublicStylePage } from '../public-style-assets';
import { FORBIDDEN_MOTION_EDIT_WORDS } from '../remake-recipe';
import type { StylingCapabilityOptions } from '../types';

interface StylingTestBunRuntime {
  file: (u: URL) => {
    text: () => Promise<string>;
    exists: () => Promise<boolean>;
    size: number;
  };
}

const stylingBunRuntime = (globalThis as unknown as { Bun: StylingTestBunRuntime }).Bun;
const STYLING_TEST_REPO_ROOT = new URL('../../../../', import.meta.url);

describe('styling domain compiler and presets', () => {
  it('validates all built-in styling presets against fallback taxonomy and trusted URLs', () => {
    const catMap = new Map(FALLBACK_STYLING_TAXONOMY.categories.map((c) => [c.id, c]));
    expect(STYLING_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(STYLING_MENU_CATEGORIES.length).toBe(13);

    for (const preset of STYLING_PRESETS) {
      expect(preset).not.toHaveProperty('framing');
      expect(preset).not.toHaveProperty('aspectRatio');
      for (const [catId, picks] of Object.entries(preset.selection)) {
        const cat = catMap.get(catId);
        expect(cat).toBeDefined();
        for (const id of picks) {
          expect(cat!.options.some((o) => o.id === id)).toBe(true);
        }
      }
      expect(Object.keys(preset.references)).toEqual([]);
    }
  });

  it('enforces subject_images bounds, rejects template subjects, and strips system references while keeping user uploads', () => {
    const emptySubject = compileStylingRequestPayload({
      subjectImages: [],
      selection: { makeup: ['soft_glam'] },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
    });
    expect(emptySubject.ok).toBe(false);

    const templateSubject = compileStylingRequestPayload({
      subjectImages: ['/api/reference-templates/costume-new-chinese/asset/front'],
      selection: { makeup: ['soft_glam'] },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(templateSubject.ok).toBe(false);

    const cdnSubject = compileStylingRequestPayload({
      subjectImages: ['https://files.omnimux.ai/reference-templates/shisei/v1/furniture/grey/w900/furniture_F024_front.webp'],
      selection: { makeup: ['soft_glam'] },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(cdnSubject.ok).toBe(false);

    // System/template/CDN/UI-thumb references must all be stripped, while user-uploaded URLs pass through.
    const refFilterResult = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: {
        makeup: ['soft_glam'],
        costume: ['new_chinese'],
        pose: ['relaxed_stand'],
        // Invalid/legacy keys must be stripped before dispatch.
        makeup_intensity: ['stage'],
        unknown_cat: ['x'],
      },
      references: {
        costume: {
          slot: 'costume',
          url: '/api/reference-templates/costume-new-chinese/asset/front',
          title: '新中式丝绸立领',
        },
        accessory: {
          slot: 'accessory',
          url: 'https://files.omnimux.ai/influencer/options/544390f109b8405d.webp',
        },
        furniture: {
          slot: 'furniture',
          url: 'https://files.omnimux.ai/reference-templates/shisei/v1/furniture/grey/w900/furniture_F024_front.webp',
        },
        pose: {
          slot: 'pose',
          url: 'https://omnimux.ai/api/influencer/v1/media/custom_pose_1',
          title: '自选姿势',
        },
      },
      presetId: 'styling-new-chinese-chic',
      prompt: '  Preserve mole under left eye.  ',
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
    });

    expect(refFilterResult.ok).toBe(true);
    if (!refFilterResult.ok) return;
    expect(refFilterResult.payload.model).toBe('gpt-image-2.6');
    expect(refFilterResult.payload.model_version).toBe('sunburst');
    expect(refFilterResult.payload.resolution).toBe('2K');
    // Stripped system costume ref leaves selection.costume intact; user pose upload deduplicates selection.pose.
    expect(refFilterResult.payload.selection).toEqual({
      makeup: ['soft_glam'],
      costume: ['new_chinese'],
    });
    expect(refFilterResult.payload.references).toEqual([
      {
        slot: 'pose',
        url: 'https://omnimux.ai/api/influencer/v1/media/custom_pose_1',
        title: '自选姿势',
      },
    ]);
    expect(refFilterResult.payload.prompt).toBe('Preserve mole under left eye.');
    expect(refFilterResult.payload.preset_id).toBe('styling-new-chinese-chic');

    const pinnedCloudResult = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { makeup: ['soft_glam'], costume: ['new_chinese'] },
      references: {
        costume: {
          slot: 'costume',
          url: 'https://files.omnimux.ai/reference-templates/opc-costume/v1/front.webp',
          market: 'cn',
          template_id: 'opc-costume-001',
          revision: 'r1',
          variant: 'front',
          title: '米白针织开衫',
        },
        furniture: {
          slot: 'furniture',
          url: 'https://files.omnimux.ai/reference-templates/starmiro-props/v1/prop.png',
          market: 'cn',
          template_id: 'prop-iced-latte',
          revision: 'r1',
          variant: 'default',
          title: '冰拿铁',
        },
      },
      prompt: '',
      aspectRatio: '3:4',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '1K',
    });
    expect(pinnedCloudResult.ok).toBe(true);
    if (pinnedCloudResult.ok) {
      expect(pinnedCloudResult.payload.selection).toEqual({ makeup: ['soft_glam'] });
      expect(pinnedCloudResult.payload.references).toEqual([
        {
          slot: 'costume',
          url: 'https://files.omnimux.ai/reference-templates/opc-costume/v1/front.webp',
          template_id: 'opc-costume-001',
          revision: 'r1',
          variant: 'front',
          title: '米白针织开衫',
        },
        {
          slot: 'furniture',
          url: 'https://files.omnimux.ai/reference-templates/starmiro-props/v1/prop.png',
          template_id: 'prop-iced-latte',
          revision: 'r1',
          variant: 'default',
          title: '冰拿铁',
        },
      ]);
    }

    const cloudDraft = applyCloudReferenceToDraft({
      catId: 'costume',
      slot: 'costume',
      reference: {
        slot: 'costume',
        url: 'https://files.omnimux.ai/reference-templates/opc-costume/v1/front.webp',
        market: 'cn',
        template_id: 'opc-costume-001',
        revision: 'r1',
        variant: 'front',
        title: '米白针织开衫',
      },
      prevSelection: { costume: ['new_chinese'], makeup: ['soft_glam'] },
      prevReferences: {},
      prevCustomUploads: { costume: { uri: 'file:///old-costume.jpg' } },
    });
    expect(cloudDraft.selection).toEqual({ makeup: ['soft_glam'] });
    expect(cloudDraft.customUploads.costume).toBeUndefined();
    expect(
      isStylingPreviewSelected({
        previewTarget: {
          catId: 'costume',
          slot: 'costume',
          itemId: 'opc-costume-001@r1/front',
        },
        selection: cloudDraft.selection,
        references: cloudDraft.references,
        customUploads: cloudDraft.customUploads,
      }),
    ).toBe(true);
  });

  it('classifies system template/catalog references vs user uploads and compiles pure prompt taxonomy picks', () => {
    expect(
      isSystemTemplateReference({
        slot: 'costume',
        url: 'https://media.example/coats/back.webp',
        template_id: 'costume-new-chinese',
        market: 'cn',
        revision: 'revision-1',
        variant: 'back',
      }),
    ).toBe(true);
    expect(
      isSystemTemplateReference({
        slot: 'costume',
        url: '/api/reference-templates/costume-new-chinese/asset/front',
      }),
    ).toBe(true);
    expect(
      isSystemTemplateReference({
        slot: 'scene',
        url: 'https://files.omnimux.ai/influencer/options/abc.webp',
      }),
    ).toBe(true);
    expect(
      isSystemTemplateReference({
        slot: 'costume',
        url: 'https://omnimux.ai/api/influencer/v1/media/custom_costume_1',
        title: '自选服饰',
      }),
    ).toBe(false);

    const draft = applyStylingOptionToDraft({
      catId: 'costume',
      optionId: 'smart_casual',
      slot: 'costume',
      prevSelection: { costume: ['new_chinese'] },
      prevReferences: {},
      prevCustomUploads: { costume: { uri: 'file:///sample.jpg' } },
    });
    expect(draft.selection.costume).toEqual(['smart_casual']);
    expect(draft.customUploads.costume).toBeUndefined();

    const prompt = compileStylingRecipePrompt({
      selection: draft.selection,
      references: draft.references,
    });
    expect(prompt).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(prompt).toContain('针织');

    const payload = compileStylingRequestPayload({
      subjectImages: ['https://images.example/portrait.jpg'],
      selection: draft.selection,
      references: draft.references,
      prompt,
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(payload).toMatchObject({
      ok: true,
      payload: {
        selection: { costume: ['smart_casual'] },
        references: [],
      },
    });
    if (payload.ok) {
      expect(payload.payload.prompt).toContain('针织');
    }
  });

  it('compiles a standalone Mock gallery option as a parameter without a network reference', () => {
    const draft = applyStylingOptionToDraft({
      catId: 'costume', optionId: 'smart_casual', slot: 'costume',
      prevSelection: {}, prevReferences: {}, prevCustomUploads: {},
    });
    const compiled = compileStylingRequestPayload({
      subjectImages: ['https://placeholder.invalid/subject.jpg'],
      selection: draft.selection,
      references: draft.references,
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(compiled).toMatchObject({ ok: true, payload: { selection: { costume: ['smart_casual'] }, references: [] } });
  });

  it('rejects no-op styling submissions and caps nano-banana-2-lite resolution to 1K', () => {
    const noopRes = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: {
        makeup: ['keep_original'],
        accessory: ['nonexistent_option'],
      },
      references: {
        accessory: {
          slot: 'accessory',
          url: 'https://files.omnimux.ai/influencer/options/544390f109b8405d.webp',
        },
      },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'nano-banana-3',
      resolution: '2K',
    });
    expect(noopRes.ok).toBe(false);
    expect(hasSubstantiveStylingChange({ selection: { makeup: ['keep_original'] } })).toBe(false);

    const liteRes = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { makeup: ['fresh_daily'] },
      presetId: 'a'.repeat(80),
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'nano-banana-2-lite',
      modelVersion: 'sunburst',
      resolution: '2K',
    });
    expect(liteRes.ok).toBe(true);
    if (!liteRes.ok) return;
    expect(liteRes.payload.resolution).toBe('1K');
    expect(liteRes.payload.model_version).toBeUndefined();

    const missingPrimaryRes = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { makeup: ['fresh_daily'] },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '1K',
      models: [
        {
          id: 'nano-banana-3',
          available: true,
          maxReferenceImages: 14,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['3:4', '9:16', '1:1'],
        },
      ],
    });
    expect(missingPrimaryRes.ok).toBe(true);
    if (!missingPrimaryRes.ok) return;
    expect(missingPrimaryRes.payload.model).toBe('gpt-image-2.6');

    const wire26Res = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { makeup: ['fresh_daily'] },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'om-image-2.6-cn',
      modelVersion: 'flare',
      resolution: '1K',
    });
    expect(wire26Res.ok).toBe(true);
    if (!wire26Res.ok) return;
    expect(wire26Res.payload.model).toBe('gpt-image-2.6');
    expect(wire26Res.payload.model_version).toBe('flare');

    const wireLiteRes = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { makeup: ['fresh_daily'] },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'om-banana-2-lite-cn',
      resolution: '2K',
    });
    expect(wireLiteRes.ok).toBe(true);
    if (!wireLiteRes.ok) return;
    expect(wireLiteRes.payload.model).toBe('nano-banana-2-lite');
    expect(wireLiteRes.payload.resolution).toBe('1K');
    expect(wireLiteRes.payload.model_version).toBeUndefined();

    expect(Array.from(liteRes.payload.preset_id ?? '').length).toBe(64);
  });

  it('resolves styling tiers, live versioned prices, preview URLs, and 360 multiview handoff', () => {
    const caps: StylingCapabilityOptions = {
      defaultModel: 'gpt-image-2.6',
      aspectRatios: ['3:4', '9:16', '1:1'],
      defaultAspectRatio: '3:4',
      framings: ['closeup', 'half_body', 'full_body'],
      defaultFraming: 'half_body',
      referenceSlots: ['costume', 'pose', 'scene', 'style', 'accessory', 'furniture', 'animal'],
      maxSubjectImages: 3,
      maxReferenceImages: 7,
      maxPromptCharacters: 2000,
      models: [
        {
          id: 'gpt-image-2.6',
          available: true,
          versions: ['flare', 'sunburst'],
          defaultVersion: 'flare',
          maxReferenceImages: 16,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['3:4', '9:16', '1:1'],
        },
        {
          id: 'nano-banana-3',
          available: true,
          maxReferenceImages: 14,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['3:4', '9:16', '1:1'],
        },
        {
          id: 'nano-banana-2-lite',
          available: true,
          maxReferenceImages: 14,
          resolutions: ['1K'],
          defaultResolution: '1K',
          aspectRatios: ['3:4', '9:16', '1:1'],
        },
        {
          id: 'nano-banana-pro',
          available: true,
          maxReferenceImages: 14,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['3:4', '9:16', '1:1'],
        },
      ],
    };

    const fastSpec = resolveStylingTierSpec('fast', caps);
    expect(fastSpec).toEqual({
      id: 'fast',
      label: '快速 1K',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '1K',
    });

    const natSpec = resolveStylingTierSpec('natural', caps);
    expect(natSpec).toEqual({
      id: 'studio',
      label: '精修 2K',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
    });

    const studioSpec = resolveStylingTierSpec('studio', caps);
    expect(studioSpec).toEqual({
      id: 'studio',
      label: '精修 2K',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
    });

    const studioCredits = quoteStylingGenerationCredits({
      tierSpec: studioSpec,
      groupRatio: 1,
      imageModelPricesUsd: { 'gpt-image-2.6': { defaultUsd: 0.04, byResolution: { '1K': 0.04, '2K': 0.08 } } },
      imageModelVersionPricesUsd: { 'gpt-image-2.6': { flare: { '2K': 0.08 }, sunburst: { '2K': 0.16 } } },
    });
    expect(studioCredits).toBe(1.6);

    expect(
      resolveStylingPreviewSource('/api/reference-templates/costume-new-chinese/asset/front', 'https://omnimux.ai/'),
    ).toBe('https://omnimux.ai/api/reference-templates/costume-new-chinese/asset/front');
  });

  it('clears stale custom uploads when picking taxonomy options or presets, while preserving locked custom uploads', () => {
    const initialDraft = applyStylingOptionToDraft({
      catId: 'pose',
      optionId: 'editorial_lean',
      slot: 'pose',
      prevSelection: { pose: ['relaxed_stand'], makeup: ['soft_glam'] },
      prevReferences: {},
      prevCustomUploads: {
        pose: { uri: 'file:///pose-custom.jpg' },
        costume: { uri: 'file:///costume-locked.jpg' },
      },
    });
    expect(initialDraft.selection).toEqual({ makeup: ['soft_glam'], pose: ['editorial_lean'] });
    expect(initialDraft.customUploads.pose).toBeUndefined();
    expect(initialDraft.customUploads.costume).toEqual({ uri: 'file:///costume-locked.jpg' });

    expect(
      isStylingPreviewSelected({
        previewTarget: {
          catId: 'pose',
          itemId: 'editorial_lean',
          slot: 'pose',
        },
        selection: initialDraft.selection,
        references: initialDraft.references,
      }),
    ).toBe(true);
    expect(
      isStylingPreviewSelected({
        previewTarget: {
          catId: 'pose',
          itemId: 'seated_poise',
          slot: 'pose',
        },
        selection: initialDraft.selection,
        references: initialDraft.references,
      }),
    ).toBe(false);

    // Preset clears unlocked customUploads while preserving locked slots.
    const afterPreset = applyPresetToStylingDraft({
      preset: STYLING_PRESETS[1],
      prevSelection: initialDraft.selection,
      prevReferences: initialDraft.references,
      prevCustomUploads: {
        costume: { uri: 'file:///costume-locked.jpg' },
        scene: { uri: 'file:///scene-stale.jpg' },
      },
      locks: { costume: true },
    });
    expect(afterPreset.customUploads.costume).toEqual({ uri: 'file:///costume-locked.jpg' });
    expect(afterPreset.customUploads.scene).toBeUndefined();

    // Randomize clears unlocked customUploads too.
    const afterRandom = randomizeUnlockedStylingDraft({
      taxonomy: FALLBACK_STYLING_TAXONOMY,
      prevSelection: afterPreset.selection,
      prevReferences: afterPreset.references,
      prevCustomUploads: {
        costume: { uri: 'file:///costume-locked.jpg' },
        accessory: { uri: 'file:///acc-stale.jpg' },
      },
      locks: { costume: true },
      pickIndex: () => 0,
    });
    expect(afterRandom.customUploads.costume).toEqual({ uri: 'file:///costume-locked.jpg' });
    expect(afterRandom.customUploads.accessory).toBeUndefined();

    expect(
      getGalleryTemplateDisplayTitle({
        id: 'costume-new-chinese',
        title_key: 'template.costume.new-chinese',
      }),
    ).toBe('新中式盘扣');
    expect(getGalleryVariantLabel({ key: 'depth', label_key: 'variant.depth' })).toBe('深度');
  });

  it('places AI 修图 to the left of 套装 and resolves default preset stage preview across Mock and Live modes', () => {
    expect(STYLING_MENU_CATEGORIES[0]).toEqual({ id: 'retouch', label: 'AI 修图' });
    expect(STYLING_MENU_CATEGORIES[1]).toEqual({ id: 'preset', label: '套装' });
    expect(getStylingCategoryLabel('retouch')).toBe('AI 修图');
    expect(getStylingCategoryLabel('preset')).toBe('套装');

    expect(DEFAULT_STYLING_PRESET.id).toBe(STYLING_PRESETS[0].id);
    expect(resolveStylingPresetPreview(DEFAULT_STYLING_PRESET.id)).toEqual({
      catId: 'preset',
      itemId: 'styling-new-chinese-chic',
      title: '清冷新中式',
      previewAssetKey: 'starmiroChineseStyle',
      isContain: false,
    });
    expect(resolveStylingPresetPreview(undefined)).toBeNull();
    expect(resolveStylingPresetPreview('unknown-preset')).toBeNull();

    expect(
      resolveStylingStageDisplayMode({
        viewModeStage: 'result',
        hasResultEntry: true,
        hasSubject: true,
        hasPreviewTarget: true,
      }),
    ).toBe('result');
    expect(
      resolveStylingStageDisplayMode({
        viewModeStage: 'edit',
        hasResultEntry: false,
        hasSubject: true,
        hasPreviewTarget: true,
      }),
    ).toBe('preview');
    expect(
      resolveStylingStageDisplayMode({
        viewModeStage: 'edit',
        hasResultEntry: false,
        hasSubject: false,
        hasPreviewTarget: true,
      }),
    ).toBe('preview');
    expect(
      resolveStylingStageDisplayMode({
        viewModeStage: 'edit',
        hasResultEntry: false,
        hasSubject: true,
        hasPreviewTarget: false,
      }),
    ).toBe('subject');
    expect(
      resolveStylingStageDisplayMode({
        viewModeStage: 'edit',
        hasResultEntry: false,
        hasSubject: false,
        hasPreviewTarget: false,
      }),
    ).toBe('empty');

    expect(resolveStylingPreviewActionLabel({ catId: 'preset', isSelected: true })).toBe('已选用');
    expect(resolveStylingPreviewActionLabel({ catId: 'preset', isSelected: false })).toBe('选用此套装');
    expect(resolveStylingPreviewActionLabel({ catId: 'body_type', isSelected: false })).toBe('选用此身形');
    expect(resolveStylingPreviewActionLabel({ catId: 'body_type', isSelected: true })).toBe('已选用');
    expect(resolveStylingPreviewActionLabel({ catId: 'costume', isSelected: false })).toBe('选用此服饰');
    expect(resolveStylingPreviewActionLabel({ catId: 'hair', isSelected: false })).toBe('选用此发型');
    expect(resolveStylingPreviewActionLabel({ catId: 'accessory', isSelected: false })).toBe('选用此饰品');
    expect(resolveStylingPreviewActionLabel({ catId: 'scene', isSelected: false })).toBe('选用此场景');
    expect(resolveStylingPreviewActionLabel({ catId: 'pose', isSelected: false })).toBe('选用此姿势');
    expect(resolveStylingPreviewActionLabel({ catId: 'lighting', isSelected: false })).toBe('选用此光影');
    expect(resolveStylingPreviewActionLabel({ catId: 'style', isSelected: false })).toBe('选用此风格');
    expect(resolveStylingPreviewActionLabel({ catId: 'animal', isSelected: false })).toBe('选用此动物');
    expect(resolveStylingPreviewActionLabel({ catId: 'furniture', isSelected: false })).toBe('选用此道具');
    expect(resolveStylingPreviewActionLabel({ catId: 'unknown', isSelected: false })).toBe('选用此模板');
  });

  it('localizes all server angle, modality, and compound gallery variant keys to Chinese without middle dots', () => {
    const cases: {
      input: Parameters<typeof getGalleryVariantLabel>[0];
      expected: string;
    }[] = [
      { input: { key: 'default', label_key: 'Standard' }, expected: '标准' },
      { input: { key: 'front', label_key: 'Front' }, expected: '正面' },
      { input: { key: 'back', label_key: 'Back view' }, expected: '背面' },
      { input: { key: 'side', label_key: 'Side profile' }, expected: '侧面' },
      { input: { key: 'diag', label_key: 'Three-quarter' }, expected: '微侧' },
      { input: { key: 'three_quarter' }, expected: '微侧' },
      { input: { key: '3/4' }, expected: '微侧' },
      { input: { key: 'eye', label_key: 'Eye level' }, expected: '平视' },
      { input: { key: 'above', label_key: 'High angle' }, expected: '俯拍' },
      { input: { key: 'below', label_key: 'Low angle' }, expected: '仰拍' },
      { input: { key: 'mannequin', label_key: 'Mannequin' }, expected: '人偶' },
      { input: { key: 'depth', label_key: 'Depth map' }, expected: '深度' },
      {
        input: { key: 'clay_diag', modality: 'clay', angle: 'diag', label_key: 'Three-quarter' },
        expected: '白模微侧',
      },
      { input: { key: 'line_front', label_key: 'Front' }, expected: '线稿正面' },
      { input: { key: 'line_art_front' }, expected: '线稿正面' },
      { input: { key: 'depth_map_diag' }, expected: '深度图微侧' },
      { input: { key: 'clay_default' }, expected: '白模' },
      { input: { key: 'v1', modality: 'clay', label_key: 'Front' }, expected: '白模正面' },
      { input: { key: 'depth_above', label_key: 'High angle' }, expected: '深度俯拍' },
      { input: { key: 'photo_below', label_key: 'Low angle' }, expected: '实拍仰拍' },
      { input: { key: 'v_custom', label_key: 'Three-quarter' }, expected: '微侧' },
      { input: { key: 'diag', label: 'Three-quarter' }, expected: '微侧' },
      { input: { key: 'diag', label: 'Clay three-quarter' }, expected: '白模微侧' },
      { input: { key: 'diag', label: '盘扣斜侧' }, expected: '盘扣斜侧' },
      { input: { key: 'custom_angle' }, expected: 'custom_angle' },
    ];

    for (const tc of cases) {
      const actual = getGalleryVariantLabel(tc.input);
      expect(actual).toBe(tc.expected);
      expect(actual).not.toContain('·');
    }

    const parsed = readPublicStylePage(
      {
        version: 'release-1',
        page: 1,
        has_more: false,
        items: [
          {
            id: 'pose-clay-check',
            market: 'cn',
            revision: 'r1',
            media_type: 'image',
            title: 'Pose Clay',
            title_zh: '站姿参考',
            safety: 'sfw',
            usages: ['pose'],
            surfaces: ['app'],
            default_variant: 'clay_diag',
            variants: [
              {
                key: 'clay_diag',
                url: 'https://media.example/clay-diag.webp',
                label_key: 'Three-quarter',
                modality: 'clay',
                angle: 'diag',
              },
            ],
          },
        ],
      },
      'pose',
      'https://gateway.example',
    );
    expect(parsed.assets[0]?.variants[0]).toMatchObject({
      key: 'clay_diag',
      modality: 'clay',
      angle: 'diag',
      label_key: 'Three-quarter',
    });
    expect(getGalleryVariantLabel(parsed.assets[0]!.variants[0]!)).toBe('白模微侧');
  });

  it('sizes twin portrait comparison cards to fit narrow and standard stages without vertical clipping', () => {
    // 390pt iPhone viewport: container ~358px wide, 320px tall
    const narrow = computeCompareSplitCardSize({
      containerWidth: 358,
      containerHeight: 320,
      gap: 10,
    });
    expect(narrow.cardWidth).toBe(174);
    expect(narrow.cardHeight).toBe(261);
    expect(narrow.cardWidth * 2 + 10).toBeLessThanOrEqual(358);
    expect(narrow.cardHeight).toBeLessThanOrEqual(320);

    // Height-constrained stage clamps width proportionally at 2:3
    const shortStage = computeCompareSplitCardSize({
      containerWidth: 408,
      containerHeight: 240,
      gap: 10,
    });
    expect(shortStage.cardWidth).toBe(160);
    expect(shortStage.cardHeight).toBe(240);

    // Zero or negative bounds degrade to zero safely
    expect(computeCompareSplitCardSize({ containerWidth: 0, containerHeight: 300 })).toEqual({
      cardWidth: 0,
      cardHeight: 0,
    });
  });

  it('provides 17 unique female recipes across 5 categories and compiles slot-aware prompts', async () => {
    expect(STYLING_PRESETS).toHaveLength(17);
    expect(STYLING_PRESET_CATEGORIES.map((c) => c.id)).toEqual([
      'all',
      'live_warmup',
      'post_cover',
      'editorial_mood',
      'ootd_fashion',
      'studio_portrait',
    ]);

    const previewKeys = STYLING_PRESETS.map((p) => p.previewAssetKey);
    expect(new Set(previewKeys).size).toBe(17);

    const legacyIds = new Set([
      'styling-new-chinese-chic',
      'styling-cafe-film',
      'styling-evening-editorial',
      'styling-urban-minimal',
    ]);
    const bannedAiCliches = [
      '冷白皮',
      '冷白',
      '瓷白',
      '奶油肌',
      '水光肌',
      '嘟嘟',
      '碎钻卧蚕',
      '天鹅颈',
      '蝴蝶光',
      '柔光箱',
      '杂志棚拍',
      '杂志级',
      '奶油柔焦',
      '璀璨',
      '分毫毕现',
      '通透健康',
      '纯净通透',
      '奶油虚化',
      '大光圈虚化',
      '模糊行人',
      '其余食客',
      '车灯散景',
    ];
    const realismCuePattern = /毛孔|肤质|唇纹|噪点|颗粒|原相机|直闪|自然光|窗光|实拍|肌理/;
    expect(STYLING_IDENTITY_FIDELITY_ANCHOR).toContain('毛孔');
    expect(STYLING_IDENTITY_FIDELITY_ANCHOR).toContain('绒毛');
    expect(STYLING_IDENTITY_FIDELITY_ANCHOR).toContain('多余手部动作');
    expect(STYLING_IDENTITY_FIDELITY_ANCHOR).toContain('脸、颈与手');
    expect(STYLING_IDENTITY_FIDELITY_ANCHOR).toContain('HDR 过度锐化');
    expect(STYLING_BACKGROUND_FUSION_ANCHOR).toContain('景深');
    expect(STYLING_BACKGROUND_FUSION_ANCHOR).toContain('反色');
    expect(STYLING_BACKGROUND_FUSION_ANCHOR).toContain('CMOS');
    expect(STYLING_BACKGROUND_FUSION_ANCHOR).toContain('暗部黑位');
    expect(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.scene).toContain('反色');
    expect(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.scene).toContain('暗部黑位');
    const bgBannedTerms = ['奶油虚化', '大光圈虚化', '模糊行人', '其余食客', '车灯散景'];
    for (const [catId, entries] of Object.entries(STYLING_OPTION_PROMPT_FRAGMENTS)) {
      for (const [optId, frag] of Object.entries(entries)) {
        for (const bad of bgBannedTerms) {
          expect(frag, `${catId}.${optId} contains ${bad}`).not.toContain(bad);
        }
      }
    }
    for (const anchor of [
      STYLING_IDENTITY_FIDELITY_ANCHOR,
  STYLING_STYLIZED_IDENTITY_ANCHOR,
      STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR,
      STYLING_BACKGROUND_FUSION_ANCHOR,
      IDENTITY_MULTIVIEW_REALISM_ANCHOR,
    ]) {
      expect(anchor).not.toContain('·');
      expect(anchor).not.toContain('✦');
      for (const cliche of bannedAiCliches) {
        expect(anchor).not.toContain(cliche);
      }
    }
    for (const preset of STYLING_PRESETS) {
      expect(preset.label).not.toContain('·');
      expect(preset.label).not.toContain('✦');
      expect(preset.summaryZh).not.toContain('·');
      expect(preset.summaryZh).not.toContain('✦');
      for (const cliche of bannedAiCliches) {
        expect(preset.summaryZh).not.toContain(cliche);
      }
      expect(realismCuePattern.test(preset.summaryZh)).toBe(true);
      const joinedSlots = Object.values(preset.promptSlots).join('。');
      expect(realismCuePattern.test(joinedSlots)).toBe(true);
      for (const slotText of Object.values(preset.promptSlots)) {
        expect(slotText.trim().length).toBeGreaterThan(10);
        expect(slotText).not.toContain('·');
        expect(slotText).not.toContain('✦');
        for (const cliche of bannedAiCliches) {
          expect(slotText).not.toContain(cliche);
        }
      }
      if (!legacyIds.has(preset.id)) {
        expect(Object.keys(preset.references)).toHaveLength(0);
      }
    }

    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'all')).toHaveLength(17);
    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'live_warmup')).toHaveLength(3);
    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'post_cover')).toHaveLength(4);
    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'editorial_mood')).toHaveLength(5);
    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'ootd_fashion')).toHaveLength(4);
    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'studio_portrait')).toHaveLength(1);

    const asphaltPreset = STYLING_PRESETS.find((p) => p.id === 'styling-asphalt-05x')!;
    expect(asphaltPreset).toBeDefined();
    expect(asphaltPreset.category).toBe('ootd_fashion');
    expect(asphaltPreset.label).toBe('0.5x 柏油街拍');
    expect(asphaltPreset.previewAssetKey).toBe('starmiroAsphaltStreet');
    const bunFile = (globalThis as unknown as { Bun: { file: (u: URL) => { size: number; exists: () => Promise<boolean> } } }).Bun.file(
      new URL('../../../../assets/starmiro/look_asphalt_05x.webp', import.meta.url),
    );
    expect(await bunFile.exists()).toBe(true);
    expect(bunFile.size).toBeGreaterThan(1024);
    expect(bunFile.size).toBeLessThanOrEqual(300 * 1024);

    expect(hasNonStudioSceneSelection({ selection: { scene: ['sunlit_cafe'] } })).toBe(true);
    expect(hasNonStudioSceneSelection({ selection: { scene: ['clean_studio'] } })).toBe(false);
    expect(hasNonStudioSceneSelection({ presetId: 'styling-sweet-home-knit' })).toBe(true);
    expect(hasNonStudioSceneSelection({ presetId: 'styling-kr-portrait' })).toBe(false);

    expect(getAvailablePresetCategories(STYLING_PRESETS)).toHaveLength(6);
    expect(getAvailablePresetCategories(STYLING_PRESETS.slice(0, 1))).toEqual([]);
    expect(
      getAvailablePresetCategories(
        STYLING_PRESETS.filter((p) => p.category === 'live_warmup'),
      ),
    ).toEqual([]);

    // Full 6-slot recipe prompt compilation for prompt-first recipe
    const hkPreset = STYLING_PRESETS.find((p) => p.id === 'styling-hk-retro')!;
    const fullHkPrompt = compileStylingRecipePrompt({
      presetId: hkPreset.id,
      selection: hkPreset.selection,
      userPrompt: '保留眼下小痣',
    });
    expect(fullHkPrompt).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(fullHkPrompt).toContain(STYLING_BACKGROUND_FUSION_ANCHOR);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.makeup);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.hair);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.costume);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.pose);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.scene);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.style);
    expect(fullHkPrompt).toContain('补充要求：保留眼下小痣');

    // Replaces slots overridden by taxonomy picks or custom uploads with new fragments, while dropping cleared preset slots
    const overriddenHkPrompt = compileStylingRecipePrompt({
      presetId: hkPreset.id,
      selection: {
        ...hkPreset.selection,
        makeup: ['no_makeup'],
        hair_colour: ['hc_caramel'],
        pose: ['seated_poise'],
        scene: ['sunlit_cafe'],
        style: [],
      },
      customUploadSlots: {
        costume: { uri: 'file:///custom-dress.jpg' },
      },
    });
    expect(overriddenHkPrompt).toContain(STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR);
    expect(overriddenHkPrompt).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(overriddenHkPrompt).toContain(STYLING_BACKGROUND_FUSION_ANCHOR);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.makeup);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.hair);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.costume);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.pose);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.scene);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.style);
    expect(overriddenHkPrompt).toContain('咖啡馆');
    expect(overriddenHkPrompt).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.costume);

    // Untouched preset compiles full prompt prose; changing costume swaps costume prose while keeping pose prose
    const cnPreset = STYLING_PRESETS[0];
    const untouchedCn = compileStylingRecipePrompt({
      presetId: cnPreset.id,
      selection: cnPreset.selection,
    });
    expect(untouchedCn).toContain(cnPreset.promptSlots.costume);
    expect(untouchedCn).toContain(cnPreset.promptSlots.pose);

    const swappedCnCostume = compileStylingRecipePrompt({
      presetId: cnPreset.id,
      selection: {
        ...cnPreset.selection,
        costume: ['streetwear'],
      },
    });
    expect(swappedCnCostume).not.toContain(cnPreset.promptSlots.costume);
    expect(swappedCnCostume).toContain('街头机能潮搭');
    expect(swappedCnCostume).toContain(cnPreset.promptSlots.pose);

    // Truncates cleanly while preserving user suffix and handles missing/unknown presetId
    const truncated = compileStylingRecipePrompt({
      presetId: hkPreset.id,
      selection: hkPreset.selection,
      userPrompt: '保留左颊酒窝',
      maxRunes: 48,
    });
    expect(Array.from(truncated ?? '').length).toBeLessThanOrEqual(48);
    expect(truncated).toContain('补充要求：保留左颊酒窝');

    expect(
      compileStylingRecipePrompt({
        selection: { scene: ['sunlit_cafe'] },
        userPrompt: '二次元动漫风格',
      }),
    ).not.toContain(STYLING_BACKGROUND_FUSION_ANCHOR);
    expect(
      compileStylingRecipePrompt({
        source: 'retouch',
        selection: { scene: ['sunlit_cafe'] },
        userPrompt: '保留原图光线',
      }),
    ).toBe('保留原图光线');
    expect(
      compileStylingRecipePrompt({
        selection: { scene: ['city_street'] },
      }),
    ).toContain(STYLING_BACKGROUND_FUSION_ANCHOR);

    // Locks unselected original costume and scene without injecting background-fusion furnishings
    const hairOnlyLocked = compileStylingRecipePrompt({
      selection: { hair: ['classic_high_bun'], hair_colour: ['hc_silver'] },
    });
    expect(hairOnlyLocked).toContain(STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR);
    expect(hairOnlyLocked).toContain(STYLING_PRESERVE_ORIGINAL_SCENE_ANCHOR);
    expect(hairOnlyLocked).not.toContain(STYLING_BACKGROUND_FUSION_ANCHOR);

    const costumeOnlyLocked = compileStylingRecipePrompt({
      selection: { costume: ['smart_casual'] },
    });
    expect(costumeOnlyLocked).not.toContain(STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR);
    expect(costumeOnlyLocked).toContain(STYLING_PRESERVE_ORIGINAL_SCENE_ANCHOR);
    expect(costumeOnlyLocked).not.toContain(STYLING_BACKGROUND_FUSION_ANCHOR);

    const sceneOnlyLocked = compileStylingRecipePrompt({
      selection: { scene: ['city_street'] },
    });
    expect(sceneOnlyLocked).toContain(STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR);
    expect(sceneOnlyLocked).not.toContain(STYLING_PRESERVE_ORIGINAL_SCENE_ANCHOR);
    expect(sceneOnlyLocked).toContain(STYLING_BACKGROUND_FUSION_ANCHOR);

    const costumeAndScene = compileStylingRecipePrompt({
      selection: { costume: ['smart_casual'], scene: ['sunlit_cafe'] },
    });
    expect(costumeAndScene).not.toContain(STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR);
    expect(costumeAndScene).not.toContain(STYLING_PRESERVE_ORIGINAL_SCENE_ANCHOR);
    expect(costumeAndScene).toContain(STYLING_BACKGROUND_FUSION_ANCHOR);

    const userCostumeIntent = compileStylingRecipePrompt({
      selection: { hair: ['classic_high_bun'] },
      userPrompt: '换上黑色西装外套',
    });
    expect(userCostumeIntent).not.toContain(STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR);
    expect(userCostumeIntent).toContain(STYLING_PRESERVE_ORIGINAL_SCENE_ANCHOR);

    const userSceneIntent = compileStylingRecipePrompt({
      selection: { hair: ['classic_high_bun'] },
      userPrompt: '背景放到咖啡馆窗边',
    });
    expect(userSceneIntent).toContain(STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR);
    expect(userSceneIntent).not.toContain(STYLING_PRESERVE_ORIGINAL_SCENE_ANCHOR);
    expect(userSceneIntent).toContain(STYLING_BACKGROUND_FUSION_ANCHOR);

    const moduleCompositeBypass = compileStylingRecipePrompt({
      selection: { hair: ['classic_high_bun'] },
      preserveUnselectedOriginal: false,
    });
    expect(moduleCompositeBypass).not.toContain(STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR);
    expect(moduleCompositeBypass).not.toContain(STYLING_PRESERVE_ORIGINAL_SCENE_ANCHOR);
    expect(moduleCompositeBypass).not.toContain(STYLING_BACKGROUND_FUSION_ANCHOR);

    expect(hasExplicitCostumeSelection({ selection: { costume: ['minimal_office'] } })).toBe(true);
    expect(hasExplicitCostumeSelection({ selection: { hair: ['classic_high_bun'] } })).toBe(false);
    expect(hasExplicitCostumeSelection({ presetId: STYLING_PRESETS[0].id })).toBe(true);
    expect(
      hasExplicitCostumeSelection({
        presetId: STYLING_PRESETS[0].id,
        selection: { costume: [] },
      }),
    ).toBe(false);
    expect(
      hasExplicitCostumeSelection({
        selection: { hair: ['classic_high_bun'] },
        userPrompt: '换穿黑色风衣',
      }),
    ).toBe(true);

    expect(
      compileStylingRecipePrompt({
        selection: {},
        userPrompt: '  自由描述  ',
      }),
    ).toBe('自由描述');
    expect(
      compileStylingRecipePrompt({
        presetId: 'unknown-recipe',
        selection: {},
      }),
    ).toBeUndefined();
  });

  it('supports 38 female hairstyles, hair reference slot gating, and anti-identity-leakage hair prompt compilation', () => {
    expect(STYLING_REF_SLOTS).toContain('hair');
    const hairMenu = STYLING_MENU_CATEGORIES.find((m) => m.id === 'hair');
    expect(hairMenu).toEqual({
      id: 'hair',
      label: '发型',
      slot: 'hair',
      subCategoryId: 'hair_colour',
    });

    expect(FEMALE_HAIRSTYLE_CATEGORIES).toHaveLength(6);
    expect(FEMALE_HAIRSTYLES).toHaveLength(38);
    expect(new Set(FEMALE_HAIRSTYLES.map((h) => h.id)).size).toBe(38);
    expect(new Set(FEMALE_HAIRSTYLES.map((h) => h.assetId)).size).toBe(38);
    expect(FEMALE_HAIRSTYLES.filter((h) => h.isExistingStylingId)).toHaveLength(8);
    const hardcodedHairColorRe = /深黑|乌黑|黑色|深棕|棕色|金色|酒红/;
    for (const hair of FEMALE_HAIRSTYLES) {
      expect(hair.titleZh).not.toContain('·');
      expect(hair.titleZh).not.toContain('✦');
      expect(hair.stylingFragment.trim().length).toBeGreaterThan(20);
      expect(hair.stylingFragment).not.toContain('·');
      expect(hair.stylingFragment).not.toContain('✦');
      expect(hair.promptZh.trim().length).toBeGreaterThan(25);
      expect(hair.promptZh).not.toContain('·');
      expect(hair.promptZh).not.toContain('✦');
      expect(hardcodedHairColorRe.test(hair.promptZh)).toBe(false);
      for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
        expect(hair.promptZh).not.toContain(word);
      }
      expect(STYLING_OPTION_PROMPT_FRAGMENTS.hair[hair.id]).toBe(hair.promptZh);
      expect(matchesFemaleHairstyleQuery(hair, hair.titleZh, hair.titleEn, hair.titleZh)).toBe(true);
    }
    expect(
      matchesFemaleHairstyleQuery(
        FEMALE_HAIRSTYLES.find((h) => h.id === 'clavicle_layered'),
        '层次锁骨发',
        'Clavicle Graduated Layered Cut',
        '辛芷蕾',
      ),
    ).toBe(true);

    const collectedHairQueries: [string, string][] = [
      ['高马尾', 'high_ponytail'],
      ['公主切', 'classic_hime_cut'],
      ['大波浪', 'soft_waves'],
      ['半扎发', 'classic_half_up'],
      ['超短发', 'chin_inward_short_bob'],
      ['麻花辫', 'side_loose_braid'],
      ['黑长直', 'sleek_straight'],
      ['丸子头', 'classic_high_bun'],
      ['水波纹', 'side_part_water_waves'],
    ];
    for (const [query, expectedId] of collectedHairQueries) {
      const target = FEMALE_HAIRSTYLES.find((h) => h.id === expectedId);
      expect(target).toBeDefined();
      expect(
        matchesFemaleHairstyleQuery(target, target!.titleZh, target!.titleEn, query),
      ).toBe(true);
    }

    // Capability gating for hair reference slot in Mock vs Live
    expect(isStylingSlotSupported('hair', 'mock')).toBe(true);
    expect(isStylingSlotSupported('hair', 'live')).toBe(false);
    expect(
      isStylingSlotSupported('hair', 'live', {
        defaultModel: 'gpt-image-2.6',
        aspectRatios: ['3:4'],
        defaultAspectRatio: '3:4',
        framings: ['half_body'],
        defaultFraming: 'half_body',
        referenceSlots: ['costume', 'pose', 'scene', 'style', 'accessory', 'furniture', 'animal'],
        maxSubjectImages: 3,
        maxReferenceImages: 7,
        maxPromptCharacters: 2000,
        models: [],
      }),
    ).toBe(false);
    expect(
      isStylingSlotSupported('hair', 'live', {
        defaultModel: 'gpt-image-2.6',
        aspectRatios: ['3:4'],
        defaultAspectRatio: '3:4',
        framings: ['half_body'],
        defaultFraming: 'half_body',
        referenceSlots: ['hair', 'costume', 'pose'],
        maxSubjectImages: 3,
        maxReferenceImages: 7,
        maxPromptCharacters: 2000,
        models: [],
      }),
    ).toBe(true);

    // Merges legacy 8-option gateway taxonomy with all 38 female hairstyles cleanly
    const legacyIds = new Set([
      'sleek_straight',
      'soft_waves',
      'french_bob',
      'short_crop',
      'high_ponytail',
      'low_bun',
      'wolf_cut',
      'braided_updo',
    ]);
    const legacyGatewayTaxonomy = {
      ...FALLBACK_STYLING_TAXONOMY,
      categories: FALLBACK_STYLING_TAXONOMY.categories.map((cat) =>
        cat.id === 'hair'
          ? {
              ...cat,
              template_slot: undefined,
              options: cat.options.filter((o) => legacyIds.has(o.id)),
            }
          : cat,
      ),
    };
    const mergedHairCat = getMergedStylingCategory(legacyGatewayTaxonomy, 'hair');
    expect(mergedHairCat?.template_slot).toBe('hair');
    expect(mergedHairCat?.options.length).toBeGreaterThanOrEqual(38);

    // Preset hair slot is suppressed and replaced with hair-transfer directive + hair_colour override
    const cnPreset = STYLING_PRESETS[0];
    const refOverridePrompt = compileStylingRecipePrompt({
      presetId: cnPreset.id,
      selection: { ...cnPreset.selection, hair_colour: ['hc_caramel'] },
      customUploadSlots: { hair: { uri: 'file:///custom-hair.jpg' } },
      taxonomy: legacyGatewayTaxonomy,
    });
    expect(refOverridePrompt).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(refOverridePrompt).not.toContain(cnPreset.promptSlots.hair);
    expect(refOverridePrompt).toContain('忽略参考图中的五官、肤色、妆容、服饰与背景');
    expect(refOverridePrompt).toContain('焦糖棕');

    // Extended female hairstyle ID compiles into Chinese prompt & strips unknown enum ID against legacy Gateway taxonomy
    const extendedPrompt = compileStylingRecipePrompt({
      selection: { hair: ['butterfly_layers'], hair_colour: ['hc_darkbrown'] },
      userPrompt: '保留眉峰弧度',
      taxonomy: legacyGatewayTaxonomy,
    });
    expect(extendedPrompt).toContain('蝴蝶高层次剪');
    expect(extendedPrompt).toContain('高层次蝴蝶剪长发');
    expect(extendedPrompt).toContain('颧骨');
    expect(extendedPrompt).toContain('深黑茶');
    expect(extendedPrompt).toContain('保留眉峰弧度');

    // All 6 newly added + 3 enriched collected hairstyles compile with hair_colour override and strip unknown IDs cleanly
    const collectedNewIds = new Set([
      'classic_hime_cut',
      'side_part_water_waves',
      'chin_inward_short_bob',
      'classic_half_up',
      'side_loose_braid',
      'classic_high_bun',
    ]);
    for (const [, hairId] of collectedHairQueries) {
      const spec = FEMALE_HAIRSTYLES.find((h) => h.id === hairId)!;
      const compiledPrompt = compileStylingRecipePrompt({
        selection: { hair: [hairId], hair_colour: ['hc_caramel'] },
        taxonomy: legacyGatewayTaxonomy,
      });
      expect(compiledPrompt).toContain(spec.titleZh);
      expect(compiledPrompt).toContain(spec.promptZh);
      expect(compiledPrompt).toContain('焦糖棕');

      const compiledPayload = compileStylingRequestPayload({
        subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
        selection: { hair: [hairId], hair_colour: ['hc_caramel'] },
        prompt: compiledPrompt,
        aspectRatio: '3:4',
        framing: 'half_body',
        modelId: 'gpt-image-2.6',
        resolution: '1K',
        taxonomy: legacyGatewayTaxonomy,
      });
      expect(compiledPayload.ok).toBe(true);
      if (compiledPayload.ok) {
        if (collectedNewIds.has(hairId)) {
          expect(compiledPayload.payload.selection.hair).toBeUndefined();
        } else {
          expect(compiledPayload.payload.selection.hair).toEqual([hairId]);
        }
        expect(compiledPayload.payload.selection.hair_colour).toEqual(['hc_caramel']);
        expect(compiledPayload.payload.prompt).toContain(spec.promptZh);
      }
    }

    // Sharpened geometric anchors for hime cut bangs, water-ripple waves, and sleek straight half-up
    const himePrompt = compileStylingRecipePrompt({ selection: { hair: ['classic_hime_cut'] } });
    expect(himePrompt).toContain('厚实平切齐眉刘海');
    expect(himePrompt).toContain('阶梯式公主切发束');

    const waterWavePrompt = compileStylingRecipePrompt({
      selection: { hair: ['side_part_water_waves'] },
    });
    expect(waterWavePrompt).toContain('平行等距的连续细密S形水波纹蛋卷烫纹理');
    expect(waterWavePrompt).toContain('发尾随波纹明显自然外翻');

    const halfUpPrompt = compileStylingRecipePrompt({ selection: { hair: ['classic_half_up'] } });
    expect(halfUpPrompt).toContain('顺滑垂坠的直发质感');
    expect(halfUpPrompt).toContain('整洁服帖');

    const compiledExtended = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { hair: ['butterfly_layers'], hair_colour: ['hc_darkbrown'] },
      prompt: extendedPrompt,
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      taxonomy: legacyGatewayTaxonomy,
    });
    expect(compiledExtended.ok).toBe(true);
    if (compiledExtended.ok) {
      expect(compiledExtended.payload.selection.hair).toBeUndefined();
      expect(compiledExtended.payload.selection.hair_colour).toEqual(['hc_darkbrown']);
      expect(compiledExtended.payload.prompt).toContain('蝴蝶高层次剪');
    }

    // User-uploaded hair reference strips selection.hair even when Gateway taxonomy lacks template_slot on hair
    const compiledWithHairRef = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { hair: ['sleek_straight'], makeup: ['soft_glam'] },
      references: {
        hair: {
          slot: 'hair',
          url: 'https://omnimux.ai/api/influencer/v1/media/custom_hair_1',
          title: '自选发型',
        },
      },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      taxonomy: legacyGatewayTaxonomy,
      supportedReferenceSlots: ['hair', 'costume'],
    });
    expect(compiledWithHairRef.ok).toBe(true);
    if (compiledWithHairRef.ok) {
      expect(compiledWithHairRef.payload.references).toHaveLength(1);
      expect(compiledWithHairRef.payload.references[0]?.slot).toBe('hair');
      expect(compiledWithHairRef.payload.selection).toEqual({ makeup: ['soft_glam'] });
    }

    // Rejects hair reference when Gateway supportedReferenceSlots omits hair
    const rejectedUnsupportedHairRef = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { makeup: ['soft_glam'] },
      references: {
        hair: {
          slot: 'hair',
          url: 'https://omnimux.ai/api/influencer/v1/media/custom_hair',
        },
      },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      supportedReferenceSlots: ['costume', 'pose', 'scene'],
    });
    expect(rejectedUnsupportedHairRef.ok).toBe(false);

    // Merged option lookup resolves extended female hairstyles against legacy Gateway taxonomy
    expect(findStylingOption(legacyGatewayTaxonomy, 'hair', 'butterfly_layers')?.id).toBe(
      'butterfly_layers',
    );

    // Fallback taxonomy omits extended hair enum IDs and preserves compiled hair prompt text
    const fallbackPrompt = compileStylingRecipePrompt({
      selection: { hair: ['butterfly_layers'] },
    });
    const compiledWithFallbackTaxonomy = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { hair: ['butterfly_layers'] },
      prompt: fallbackPrompt,
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      taxonomy: undefined,
    });
    expect(compiledWithFallbackTaxonomy.ok).toBe(true);
    if (compiledWithFallbackTaxonomy.ok) {
      expect(compiledWithFallbackTaxonomy.payload.selection.hair).toBeUndefined();
      expect(compiledWithFallbackTaxonomy.payload.prompt).toContain('蝴蝶高层次剪');
    }

    // Randomize preserves locked hair ref even when Gateway taxonomy lacks template_slot, and picks across all 38 unlocked hairstyles
    const lockedHairRef = {
      slot: 'hair' as const,
      url: 'https://omnimux.ai/api/influencer/v1/media/custom_hair',
      title: '自定义发型',
    };
    const randomizedLocked = randomizeUnlockedStylingDraft({
      taxonomy: legacyGatewayTaxonomy,
      prevSelection: { hair: ['butterfly_layers'] },
      prevReferences: { hair: lockedHairRef },
      prevCustomUploads: {},
      locks: { hair: true },
    });
    expect(randomizedLocked.selection.hair).toEqual(['butterfly_layers']);
    expect(randomizedLocked.references.hair).toEqual(lockedHairRef);

    const randomizedUnlocked = randomizeUnlockedStylingDraft({
      taxonomy: legacyGatewayTaxonomy,
      prevSelection: {},
      prevReferences: {},
      prevCustomUploads: {},
      locks: {},
      pickIndex: (len) => len - 1,
      includeTemplateUrls: false,
    });
    expect(randomizedUnlocked.selection.hair).toEqual(['boxer_braids']);
  });

  it('resolves prompt-only styling rail modes, covers all 10 non-hair categories + 38 hairstyles, and compiles mix-and-match prompts', () => {
    expect(resolveStylingRailMode('retouch')).toBe('retouch');
    expect(resolveStylingRailMode('preset')).toBe('preset');
    expect(resolveStylingRailMode('costume')).toBe('taxonomy_options');
    expect(resolveStylingRailMode('hair')).toBe('taxonomy_options');
    expect(resolveStylingRailMode('scene')).toBe('taxonomy_options');

    // Every non-hair category option in FALLBACK_STYLING_TAXONOMY (including hair_colour) resolves a clean Chinese fragment
    for (const catId of [...STYLING_PROMPT_CATEGORY_ORDER, 'hair_colour']) {
      if (catId === 'hair') continue;
      const cat = FALLBACK_STYLING_TAXONOMY.categories.find((c) => c.id === catId);
      expect(cat).toBeDefined();
      for (const opt of cat!.options) {
        if (opt.id === 'keep_original') continue;
        const fragment = getStylingOptionPromptFragment(
          catId,
          opt.id,
          opt,
          getStylingOptionLabel(opt.id, opt.label_en),
          getStylingCategoryLabel(catId),
        );
        expect(fragment).toBeTruthy();
        expect(fragment).not.toContain('·');
        expect(fragment).not.toContain('✦');
        if (catId === 'animal') {
          expect(fragment).toContain('女性');
          expect(fragment).toContain('同框合拍');
        }
      }
    }
    expect(Object.keys(STYLING_OPTION_PROMPT_FRAGMENTS).length).toBeGreaterThanOrEqual(10);

    // Every one of the 38 female hairstyles compiles into a structured Chinese prompt fragment
    for (const hairSpec of FEMALE_HAIRSTYLES) {
      const fragment = buildHairstyleTransferPromptFragment({
        hasHairReference: false,
        selectedHairId: hairSpec.id,
      });
      expect(fragment).toContain(hairSpec.titleZh);
      expect(fragment).toContain(hairSpec.promptZh);
      expect(fragment).not.toContain('·');
    }

    // Hair-colour-only directive (no hair shape picked) + Gateway fallback support
    expect(
      buildHairstyleTransferPromptFragment({
        hasHairReference: false,
        selectedHairColourLabel: '焦糖棕',
        selectedHairColourFragment: STYLING_OPTION_PROMPT_FRAGMENTS.hair_colour.hc_caramel,
      }),
    ).toContain('焦糖棕发色');
    expect(
      buildHairstyleTransferPromptFragment({
        hasHairReference: false,
        selectedHairId: 'gateway_exclusive_bob',
        fallbackHairLabel: '法式一刀切',
        fallbackHairFragment: 'clean chin-length blunt bob',
      }),
    ).toContain('法式一刀切');

    // Pure mix-and-match compile prepends identity fidelity anchor and joins fragments across categories
    const mixPrompt = compileStylingRecipePrompt({
      selection: {
        body_type: ['curvy'],
        makeup: ['retro_red_lip'],
        hair_colour: ['hc_burgundy'],
        costume: ['french_chic'],
        accessory: ['silk_scarf'],
        pose: ['over_shoulder'],
        furniture: ['marble_table'],
        animal: ['sitting_cat'],
        scene: ['art_gallery'],
        style: ['film_35mm'],
      },
      userPrompt: '保留左颊酒窝',
    });
    expect(mixPrompt).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(mixPrompt).not.toContain(STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR);
    expect(mixPrompt).toContain('丰盈圆润');
    expect(mixPrompt).toContain('港风');
    expect(mixPrompt).toContain('波尔多红');
    expect(mixPrompt).toContain('沙色长风衣');
    expect(mixPrompt).toContain('真丝小丝巾');
    expect(mixPrompt).toContain('回眸');
    expect(mixPrompt).toContain('大理石圆桌');
    expect(mixPrompt).toContain('同框合拍');
    expect(mixPrompt).toContain('美术馆');
    expect(mixPrompt).toContain('Portra 胶片');
    expect(mixPrompt).toContain('补充要求：保留左颊酒窝');

    // Free-mix without explicit style slot appends default optical realism anchor
    const freeMixNoStyle = compileStylingRecipePrompt({
      selection: { costume: ['smart_casual'], scene: ['sunlit_cafe'] },
    });
    expect(freeMixNoStyle).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(freeMixNoStyle).toContain(STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR);
  });

  it('detects active category picks and clears active category or unlocked preset selections cleanly', () => {
    expect(
      hasAnyStylingDraftSelection({
        selection: {},
        references: {},
        customUploads: {},
      }),
    ).toBe(false);
    expect(
      hasAnyStylingDraftSelection({
        selection: { makeup: ['keep_original'] },
        references: {},
        customUploads: {},
      }),
    ).toBe(false);
    expect(
      hasAnyStylingDraftSelection({
        selection: { makeup: ['soft_glam'] },
        references: {},
        customUploads: {},
      }),
    ).toBe(true);
    expect(
      hasAnyStylingDraftSelection({
        selection: {},
        references: {
          costume: {
            slot: 'costume',
            url: '',
            template_id: 'costume-new-chinese',
          },
        },
        customUploads: {},
      }),
    ).toBe(true);
    expect(
      hasAnyStylingDraftSelection({
        selection: {},
        references: {},
        customUploads: { scene: { uri: 'file:///scene.jpg' } },
      }),
    ).toBe(true);

    // Preset selection check
    expect(
      hasStylingCategorySelection({
        catId: 'preset',
        selection: {},
        references: {},
        customUploads: {},
      }),
    ).toBe(false);
    expect(
      hasStylingCategorySelection({
        catId: 'preset',
        selectedPresetId: DEFAULT_STYLING_PRESET.id,
        selection: {},
        references: {},
        customUploads: {},
      }),
    ).toBe(true);
    expect(
      hasStylingCategorySelection({
        catId: 'preset',
        baseRecipeId: DEFAULT_STYLING_PRESET.id,
        selection: {},
        references: {},
        customUploads: {},
      }),
    ).toBe(true);
    expect(
      hasStylingCategorySelection({
        catId: 'preset',
        applyingPresetId: DEFAULT_STYLING_PRESET.id,
        selection: {},
        references: {},
        customUploads: {},
      }),
    ).toBe(true);

    // Hair includes hair_colour, references.hair, and customUploads.hair
    expect(
      hasStylingCategorySelection({
        catId: 'hair',
        slot: 'hair',
        subCategoryId: 'hair_colour',
        selection: { hair_colour: ['hc_caramel'] },
        references: {},
        customUploads: {},
      }),
    ).toBe(true);
    expect(
      hasStylingCategorySelection({
        catId: 'costume',
        slot: 'costume',
        selection: {},
        references: {
          costume: {
            slot: 'costume',
            url: '/api/reference-templates/costume-new-chinese/asset/front',
          },
        },
        customUploads: {},
      }),
    ).toBe(true);
    expect(
      hasStylingCategorySelection({
        catId: 'scene',
        slot: 'scene',
        selection: {},
        references: {},
        customUploads: { scene: { uri: 'file:///scene.jpg' } },
      }),
    ).toBe(true);

    // Clearing makeup when costume remains keeps baseRecipeId, drops selectedPresetId
    const clearedMakeup = clearStylingCategoryDraft({
      catId: 'makeup',
      prevSelection: { makeup: ['soft_glam'], costume: ['new_chinese'] },
      prevReferences: {},
      prevCustomUploads: {},
      locks: {},
      prevSelectedPresetId: 'styling-new-chinese-chic',
      prevBaseRecipeId: 'styling-new-chinese-chic',
    });
    expect(clearedMakeup).toEqual({
      selection: { costume: ['new_chinese'] },
      references: {},
      customUploads: {},
      cloudArtStyle: null,
      selectedPresetId: undefined,
      baseRecipeId: 'styling-new-chinese-chic',
    });

    // Clearing hair removes hair, hair_colour, references.hair, and customUploads.hair; resets baseRecipeId when nothing remains
    const clearedHair = clearStylingCategoryDraft({
      catId: 'hair',
      slot: 'hair',
      subCategoryId: 'hair_colour',
      prevSelection: { hair: ['low_bun'], hair_colour: ['hc_black'] },
      prevReferences: {
        hair: {
          slot: 'hair',
          url: '/api/reference-templates/hair-low-bun/asset/front',
        },
      },
      prevCustomUploads: { hair: { uri: 'file:///custom-hair.jpg' } },
      locks: {},
      prevSelectedPresetId: 'styling-new-chinese-chic',
      prevBaseRecipeId: 'styling-new-chinese-chic',
    });
    expect(clearedHair).toEqual({
      selection: {},
      references: {},
      customUploads: {},
      cloudArtStyle: null,
      selectedPresetId: undefined,
      baseRecipeId: undefined,
    });

    // Clearing preset drops selectedPresetId + baseRecipeId + unlocked slots while preserving locked slots (including locked hair + hair_colour)
    const clearedPreset = clearStylingCategoryDraft({
      catId: 'preset',
      prevSelection: {
        makeup: ['soft_glam'],
        hair: ['low_bun'],
        hair_colour: ['hc_black'],
      },
      prevReferences: {
        hair: { slot: 'hair', url: '/api/reference-templates/hair-low-bun/asset/front' },
        costume: { slot: 'costume', url: '/api/reference-templates/costume-new-chinese/asset/front' },
      },
      prevCustomUploads: {
        hair: { uri: 'file:///locked-hair.jpg' },
        scene: { uri: 'file:///unlocked-scene.jpg' },
      },
      locks: { hair: true },
      prevSelectedPresetId: 'styling-new-chinese-chic',
      prevBaseRecipeId: 'styling-new-chinese-chic',
    });
    expect(clearedPreset).toEqual({
      selection: { hair: ['low_bun'], hair_colour: ['hc_black'] },
      references: {
        hair: { slot: 'hair', url: '/api/reference-templates/hair-low-bun/asset/front' },
      },
      customUploads: {
        hair: { uri: 'file:///locked-hair.jpg' },
      },
      cloudArtStyle: null,
      selectedPresetId: undefined,
      baseRecipeId: undefined,
    });
  });

  it('applies album custom uploads cleanly, tracks preview selection, and compiles category-scoped anti-contamination prompts', () => {
    const customUpload = {
      uri: 'file:///album-costume.jpg',
      bytes: 123456,
      mimeType: 'image/jpeg',
    };

    // applyCustomUploadToDraft clears conflicting selection[catId] and references[slot] while preserving other categories
    const appliedCostume = applyCustomUploadToDraft({
      catId: 'costume',
      slot: 'costume',
      upload: customUpload,
      prevSelection: { costume: ['new_chinese'], makeup: ['soft_glam'], hair_colour: ['hc_black'] },
      prevReferences: {
        costume: {
          slot: 'costume',
          url: '/api/reference-templates/costume-new-chinese/asset/front',
          template_id: 'costume-new-chinese',
        },
        scene: {
          slot: 'scene',
          url: '/api/reference-templates/scene-warm-cafe/asset/default',
          template_id: 'scene-warm-cafe',
        },
      },
      prevCustomUploads: {},
    });
    expect(appliedCostume.selection).toEqual({ makeup: ['soft_glam'], hair_colour: ['hc_black'] });
    expect(appliedCostume.references.costume).toBeUndefined();
    expect(appliedCostume.references.scene).toBeDefined();
    expect(appliedCostume.customUploads.costume).toEqual(customUpload);

    // applyCustomUploadToDraft on hair preserves hair_colour while clearing hair selection
    const customHairUpload = { uri: 'file:///album-hair.jpg' };
    const appliedHair = applyCustomUploadToDraft({
      catId: 'hair',
      slot: 'hair',
      upload: customHairUpload,
      prevSelection: { hair: ['low_bun'], hair_colour: ['hc_caramel'] },
      prevReferences: {
        hair: { slot: 'hair', url: '/api/reference-templates/hair-low-bun/asset/front' },
      },
      prevCustomUploads: {},
    });
    expect(appliedHair.selection).toEqual({ hair_colour: ['hc_caramel'] });
    expect(appliedHair.references.hair).toBeUndefined();
    expect(appliedHair.customUploads.hair).toEqual(customHairUpload);

    // Preview selection & action label for custom album imports
    const previewTarget = {
      catId: 'costume',
      itemId: customUpload.uri,
      slot: 'costume' as const,
      isCustomUpload: true,
    };
    expect(
      isStylingPreviewSelected({
        previewTarget,
        selection: appliedCostume.selection,
        references: appliedCostume.references,
        customUploads: appliedCostume.customUploads,
      }),
    ).toBe(true);
    expect(
      resolveStylingPreviewActionLabel({
        catId: 'costume',
        isSelected: true,
        isCustomUpload: true,
      }),
    ).toBe('已选用');
    expect(
      isStylingPreviewSelected({
        previewTarget,
        selection: appliedCostume.selection,
        references: appliedCostume.references,
        customUploads: {},
      }),
    ).toBe(false);
    expect(
      resolveStylingPreviewActionLabel({
        catId: 'costume',
        isSelected: false,
        isCustomUpload: true,
      }),
    ).toBe('选用此图');

    // Every reference slot directive has anti-contamination isolation, zero banned clichés, and preserves female-only boundary
    const bannedAiCliches = [
      '冷白皮',
      '冷白',
      '瓷白',
      '奶油肌',
      '水光肌',
      '嘟嘟',
      '碎钻卧蚕',
      '天鹅颈',
      '蝴蝶光',
      '柔光箱',
      '杂志棚拍',
      '杂志级',
      '奶油柔焦',
      '璀璨',
      '分毫毕现',
      '通透健康',
      '纯净通透',
    ];
    for (const slot of STYLING_REF_SLOTS) {
      const directive = buildCustomReferenceSlotPromptDirective(slot);
      expect(directive).toBe(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES[slot]);
      expect(directive.length).toBeGreaterThan(20);
      expect(directive).toContain('忽略');
      expect(directive).not.toContain('·');
      expect(directive).not.toContain('✦');
      for (const cliche of bannedAiCliches) {
        expect(directive).not.toContain(cliche);
      }
    }
    expect(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.animal).toContain('女性');
    expect(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.animal).toContain('同框合拍');
    expect(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.animal).toContain('绝不替代人物主体');

    // No preset + single custom upload (costume)
    const costumeOnlyPrompt = compileStylingRecipePrompt({
      selection: {},
      customUploadSlots: { costume: customUpload },
    });
    expect(costumeOnlyPrompt).toContain(STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR);
    expect(costumeOnlyPrompt).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.costume);

    // No preset + multi-slot custom uploads + userPrompt
    const multiCustomPrompt = compileStylingRecipePrompt({
      selection: {},
      customUploadSlots: {
        costume: customUpload,
        scene: { uri: 'file:///album-scene.jpg' },
        accessory: { uri: 'file:///album-acc.jpg' },
      },
      userPrompt: '保持柔和自然光',
    });
    expect(multiCustomPrompt).toContain(STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR);
    expect(multiCustomPrompt).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.costume);
    expect(multiCustomPrompt).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.accessory);
    expect(multiCustomPrompt).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.scene);
    expect(multiCustomPrompt).toContain('补充要求：保持柔和自然光');

    // Truncation preserves userPrompt suffix
    const truncatedMulti = compileStylingRecipePrompt({
      selection: {},
      customUploadSlots: {
        costume: customUpload,
        scene: { uri: 'file:///album-scene.jpg' },
      },
      userPrompt: '保留左颊酒窝',
      maxRunes: 48,
    });
    expect(Array.from(truncatedMulti ?? '').length).toBeLessThanOrEqual(48);
    expect(truncatedMulti).toContain('补充要求：保留左颊酒窝');

    // No preset + custom hair + hair_colour avoids duplicating hair or leaking raw `(hair)` title
    const customHairPrompt = compileStylingRecipePrompt({
      selection: { hair_colour: ['hc_darkbrown'] },
      references: {
        hair: {
          slot: 'hair',
          url: 'https://omnimux.ai/api/influencer/v1/media/ref_hair_1',
          title: 'hair',
        },
      },
      customUploadSlots: { hair: customHairUpload },
    });
    expect(customHairPrompt).toContain(STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR);
    expect(customHairPrompt).toContain('忽略参考图中的五官、肤色、妆容、服饰与背景');
    expect(customHairPrompt).toContain('深黑茶');
    expect(customHairPrompt).not.toContain('（hair）');
    expect(customHairPrompt?.match(/发型严格参考所选发型参考图/g)).toHaveLength(1);

    // Preset + custom costume & animal suppresses preset costume slot while keeping untouched slots and adding isolation directives
    const hkPreset = STYLING_PRESETS.find((p) => p.id === 'styling-hk-retro')!;
    const presetWithCustom = compileStylingRecipePrompt({
      presetId: hkPreset.id,
      selection: hkPreset.selection,
      customUploadSlots: {
        costume: customUpload,
        animal: { uri: 'file:///album-cat.jpg' },
      },
    });
    expect(presetWithCustom).toContain(STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR);
    expect(presetWithCustom).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(presetWithCustom).not.toContain(hkPreset.promptSlots.costume);
    expect(presetWithCustom).toContain(hkPreset.promptSlots.scene);
    expect(presetWithCustom).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.costume);
    expect(presetWithCustom).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.animal);

    // Uploaded user URL and pinned CN catalog refs get isolation directives; unpinned system refs do not
    const uploadedUrlPrompt = compileStylingRecipePrompt({
      selection: {},
      references: {
        costume: {
          slot: 'costume',
          url: 'https://omnimux.ai/api/influencer/v1/media/custom_ref_1',
          title: '自选服饰',
        },
        scene: {
          slot: 'scene',
          url: 'https://media.example/cn/scene.webp',
          template_id: 'scene-warm-cafe',
          revision: 'r1',
          market: 'cn',
          variant: 'default',
        },
        pose: {
          slot: 'pose',
          url: '/api/reference-templates/pose-legacy/asset/front',
          title: '旧版未锁定姿势',
        },
      },
    });
    expect(uploadedUrlPrompt).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.costume);
    expect(uploadedUrlPrompt).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.scene);
    expect(uploadedUrlPrompt).not.toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.pose);

    // Payload compilation carries uploaded custom reference + compiled anti-contamination prompt
    const compiledPayload = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: appliedCostume.selection,
      references: {
        costume: {
          slot: 'costume',
          url: 'https://omnimux.ai/api/influencer/v1/media/custom_ref_1',
          title: '自选服饰',
        },
      },
      prompt: uploadedUrlPrompt,
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(compiledPayload.ok).toBe(true);
    if (compiledPayload.ok) {
      expect(compiledPayload.payload.references).toEqual([
        {
          slot: 'costume',
          url: 'https://omnimux.ai/api/influencer/v1/media/custom_ref_1',
          title: '自选服饰',
        },
      ]);
      expect(compiledPayload.payload.prompt).toContain(
        STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.costume,
      );
    }
  });

  it('maps every body_type option to a unique optimized WebP clay mannequin asset and compiles selection cleanly', async () => {
    const bodyCategory = getMergedStylingCategory(FALLBACK_STYLING_TAXONOMY, 'body_type');
    expect(bodyCategory).toBeDefined();
    expect(bodyCategory!.options.map((opt) => opt.id)).toEqual([
      'slim',
      'athletic',
      'muscular',
      'curvy',
      'tall_slender',
      'petite',
    ]);

    const resolvedKeys = new Set<string>();
    const bunFile = (
      globalThis as unknown as {
        Bun: {
          file: (u: URL) => {
            exists: () => Promise<boolean>;
            size: number;
            arrayBuffer: () => Promise<ArrayBuffer>;
          };
        };
      }
    ).Bun.file;

    for (const opt of bodyCategory!.options) {
      const assetKey = resolveStylingBodyTypeAssetKey(opt.id);
      expect(assetKey).toBeDefined();
      expect(assetKey).toBe(STYLING_BODY_TYPE_ASSET_KEYS[opt.id]);
      resolvedKeys.add(assetKey!);

      const assetFile = bunFile(new URL(`../../../../assets/starmiro/body_type_${opt.id}.webp`, import.meta.url));
      expect(await assetFile.exists()).toBe(true);
      expect(assetFile.size).toBeGreaterThan(0);
      expect(assetFile.size).toBeLessThanOrEqual(30 * 1024);

      const header = new Uint8Array(await assetFile.arrayBuffer()).slice(0, 12);
      const riff = String.fromCharCode(...header.slice(0, 4));
      const webp = String.fromCharCode(...header.slice(8, 12));
      expect(riff).toBe('RIFF');
      expect(webp).toBe('WEBP');
    }

    expect(resolvedKeys.size).toBe(6);
    expect(resolveStylingBodyTypeAssetKey('unknown_shape')).toBeUndefined();
    expect(resolveStylingBodyTypeAssetKey(undefined)).toBeUndefined();

    const compiledBody = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { body_type: ['curvy'] },
      aspectRatio: '3:4',
      framing: 'full_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(compiledBody).toMatchObject({
      ok: true,
      payload: {
        selection: { body_type: ['curvy'] },
        references: [],
      },
    });
  });

  it('supports AI 修图 prompt suggestions, reference slot resolution, adaptive chip layout, and direct payload compilation', () => {
    expect(STYLING_RETOUCH_CATEGORY_ID).toBe('retouch');
    expect(RETOUCH_PROMPT_SUGGESTIONS).toHaveLength(3);

    const bannedAiCliches = [
      '冷白皮',
      '冷白',
      '瓷白',
      '奶油肌',
      '水光肌',
      '嘟嘟',
      '碎钻卧蚕',
      '天鹅颈',
      '蝴蝶光',
      '柔光箱',
      '杂志棚拍',
      '杂志级',
      '奶油柔焦',
      '璀璨',
      '分毫毕现',
      '通透健康',
      '纯净通透',
    ];
    for (const item of RETOUCH_PROMPT_SUGGESTIONS) {
      expect(item.label).not.toContain('·');
      expect(item.label).not.toContain('✦');
      expect(item.prompt).not.toContain('·');
      expect(item.prompt).not.toContain('✦');
      for (const cliche of bannedAiCliches) {
        expect(item.label).not.toContain(cliche);
        expect(item.prompt).not.toContain(cliche);
      }
    }

    // Suggestion insert, toggle off, switch, and append onto custom user text
    const s0 = RETOUCH_PROMPT_SUGGESTIONS[0];
    const s1 = RETOUCH_PROMPT_SUGGESTIONS[1];
    const pInserted = applyRetouchPromptSuggestion('', s0.id);
    expect(pInserted).toBe(s0.prompt);
    expect(isRetouchPromptSuggestionActive(pInserted, s0.id)).toBe(true);
    expect(isRetouchPromptSuggestionActive(pInserted, s1.id)).toBe(false);

    const pDeselected = applyRetouchPromptSuggestion(pInserted, s0.id);
    expect(pDeselected).toBe('');

    const pWithCustom = applyRetouchPromptSuggestion('保留左眼角泪痣', s0.id);
    expect(pWithCustom).toBe(`保留左眼角泪痣，${s0.prompt}`);
    const pSwitched = applyRetouchPromptSuggestion(pWithCustom, s1.id);
    expect(pSwitched).toBe(`保留左眼角泪痣，${s1.prompt}`);
    const pCustomClearedChip = applyRetouchPromptSuggestion(pSwitched, s1.id);
    expect(pCustomClearedChip).toBe('保留左眼角泪痣');
    expect(applyRetouchPromptSuggestion('保留左眼角泪痣，', s0.id)).toBe(`保留左眼角泪痣，${s0.prompt}`);

    // Draft readiness and dot detection
    expect(hasRetouchDraftInput({ prompt: '   ', reference: null })).toBe(false);
    expect(hasRetouchDraftInput({ prompt: '背景虚化自然一点', reference: null })).toBe(true);
    expect(hasRetouchDraftInput({ prompt: '', reference: { uri: 'file:///ref.jpg' } })).toBe(true);
    expect(
      hasStylingCategorySelection({
        catId: 'retouch',
        retouchHasDraft: true,
        selection: {},
        references: {},
        customUploads: {},
      }),
    ).toBe(true);
    expect(
      hasStylingCategorySelection({
        catId: 'retouch',
        retouchHasDraft: false,
        selection: {},
        references: {},
        customUploads: {},
      }),
    ).toBe(false);

    // Rail mode and reference slot selection
    expect(resolveStylingRailMode('retouch')).toBe('retouch');

    expect(resolveRetouchReferenceSlot('mock')).toBe('style');
    expect(resolveRetouchReferenceSlot('live')).toBe('style');
    expect(
      resolveRetouchReferenceSlot('live', {
        defaultModel: 'gpt-image-2.6',
        aspectRatios: ['3:4'],
        defaultAspectRatio: '3:4',
        framings: ['half_body'],
        defaultFraming: 'half_body',
        referenceSlots: ['costume', 'scene'],
        maxSubjectImages: 3,
        maxReferenceImages: 7,
        maxPromptCharacters: 2000,
        models: [],
      }),
    ).toBe('costume');

    // Task title formatting
    expect(buildRetouchTaskTitle(s2TitleInput(), false)).toBe(RETOUCH_PROMPT_SUGGESTIONS[2].label);
    expect(buildRetouchTaskTitle('把背景·改成柔和夕阳海岸线氛围感', false)).toBe('把背景 改成柔和夕阳');
    expect(buildRetouchTaskTitle('', true)).toBe('AI 修图');

    // Adaptive chips layout
    expect(resolveRetouchOverlayLayout({ stageHeight: 540, hasSubject: true, keyboardVisible: false })).toBe('stacked');
    expect(resolveRetouchOverlayLayout({ stageHeight: 330, hasSubject: true, keyboardVisible: true })).toBe('horizontal');
    expect(resolveRetouchOverlayLayout({ stageHeight: 210, hasSubject: true, keyboardVisible: true })).toBe('hidden');
    expect(resolveRetouchOverlayLayout({ stageHeight: 480, hasSubject: false, keyboardVisible: false })).toBe('horizontal');
    expect(resolveRetouchOverlayLayout({ stageHeight: 280, hasSubject: false, keyboardVisible: true })).toBe('hidden');

    // compileStylingRecipePrompt in AI 修图 mode: passes user prompt verbatim without injecting
    // portrait/skin/framing wrappers so direct edit commands like 提取服饰 work cleanly.
    const retouchExtractGarment = compileStylingRecipePrompt({
      source: 'retouch',
      selection: {},
      userPrompt: '  提取服饰  ',
    });
    expect(retouchExtractGarment).toBe('提取服饰');

    const retouchPromptOnly = compileStylingRecipePrompt({
      source: 'retouch',
      selection: {},
      userPrompt: '柔和窗光淡妆，保留肤质',
    });
    expect(retouchPromptOnly).toBe('柔和窗光淡妆，保留肤质');

    const retouchNonPhotoreal = compileStylingRecipePrompt({
      source: 'retouch',
      selection: {},
      userPrompt: '转成油画风格',
    });
    expect(retouchNonPhotoreal).toBe('转成油画风格');

    const retouchPromptWithRef = compileStylingRecipePrompt({
      source: 'retouch',
      selection: {},
      customUploadSlots: { style: { uri: 'file:///retouch-ref.jpg' } },
      references: {
        style: {
          slot: 'style',
          url: 'https://omnimux.ai/api/influencer/v1/media/retouch_ref_1',
          title: '修图参考图',
        },
      },
      userPrompt: '换午后咖啡馆背景并保留穿搭',
    });
    expect(retouchPromptWithRef).toBe('换午后咖啡馆背景并保留穿搭');
    expect(retouchPromptWithRef).not.toContain(STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR);
    expect(retouchPromptWithRef).not.toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.style);

    const retouchRefOnly = compileStylingRecipePrompt({
      source: 'retouch',
      selection: {},
      customUploadSlots: { style: { uri: 'file:///retouch-ref.jpg' } },
    });
    expect(retouchRefOnly).toBe('参考所选参考图的风格与视觉元素对原图进行自然修图');

    // Extended aspect ratios & icon geometry helpers (auto + all 10 gpt-image-2.6 explicit ratios)
    expect(DEFAULT_STYLING_ASPECT_RATIO).toBe('auto');
    expect(STYLING_ASPECT_RATIOS.map((item) => item.value)).toEqual([
      'auto',
      '1:1',
      '3:4',
      '4:3',
      '9:16',
      '16:9',
      '2:3',
      '3:2',
      '4:5',
      '5:4',
      '21:9',
    ]);
    expect(formatStylingAspectRatioLabel('auto')).toBe('自动');
    expect(formatStylingAspectRatioLabel('21:9')).toBe('21:9');
    expect(isValidIdentityAspectRatio('auto')).toBe(true);
    expect(isValidIdentityAspectRatio('21:9')).toBe(true);
    expect(isValidIdentityAspectRatio('32:9')).toBe(false);

    const squareIcon = computeAspectRatioIconSize('1:1');
    const portraitIcon = computeAspectRatioIconSize('9:16');
    const wideIcon = computeAspectRatioIconSize('21:9');
    expect(squareIcon.width).toBe(squareIcon.height);
    expect(portraitIcon.height).toBeGreaterThan(portraitIcon.width);
    expect(wideIcon.width).toBeGreaterThan(wideIcon.height);
    for (const item of STYLING_ASPECT_RATIOS) {
      if (item.value === 'auto') continue;
      const box = computeAspectRatioIconSize(item.value);
      expect(box.width).toBeGreaterThanOrEqual(8);
      expect(box.height).toBeGreaterThanOrEqual(8);
      expect(box.width).toBeLessThanOrEqual(22);
      expect(box.height).toBeLessThanOrEqual(18);
    }

    // Payload compilation for retouch direct mode, all ratios, reference-only, and prompt + reference
    const subject = 'https://omnimux.ai/api/influencer/v1/media/subj_1';
    const refUrl = 'https://omnimux.ai/api/influencer/v1/media/retouch_ref_1';

    const promptOnly = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject],
      selection: {},
      prompt: '提取服饰',
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '1K',
    });
    expect(promptOnly).toMatchObject({
      ok: true,
      payload: {
        mode: 'retouch',
        aspect_ratio: 'auto',
        subject_images: [subject],
        selection: {},
        references: [],
        prompt: '提取服饰',
      },
    });
    if (promptOnly.ok) {
      expect(promptOnly.payload).not.toHaveProperty('framing');
    }

    const refOnly = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject],
      selection: {},
      references: { style: { slot: 'style', url: refUrl, title: '修图参考图' } },
      aspectRatio: '4:5',
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '1K',
    });
    expect(refOnly).toMatchObject({
      ok: true,
      payload: {
        mode: 'retouch',
        aspect_ratio: '4:5',
        subject_images: [subject],
        selection: {},
        references: [{ slot: 'style', url: refUrl, title: '修图参考图' }],
      },
    });

    const promptAndRef = compileStylingRequestPayload({
      subjectImages: [subject],
      selection: {},
      references: { style: { slot: 'style', url: refUrl, title: '修图参考图' } },
      prompt: s0.prompt,
      aspectRatio: '21:9',
      modelId: 'nano-banana-3',
      resolution: '2K',
    });
    expect(promptAndRef).toMatchObject({
      ok: true,
      payload: {
        model: 'nano-banana-3',
        resolution: '2K',
        aspect_ratio: '21:9',
        subject_images: [subject],
        selection: {},
        references: [{ slot: 'style', url: refUrl, title: '修图参考图' }],
        prompt: s0.prompt,
      },
    });
    if (promptAndRef.ok) {
      expect(promptAndRef.payload).not.toHaveProperty('mode');
      expect(promptAndRef.payload).not.toHaveProperty('framing');
    }

    const retouchSelectionOnlyRejected = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject],
      selection: { makeup: ['soft_glam'] },
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(retouchSelectionOnlyRejected.ok).toBe(false);

    const retouchDropsSelection = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject],
      selection: { makeup: ['soft_glam'] },
      prompt: '提取服饰',
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(retouchDropsSelection).toMatchObject({
      ok: true,
      payload: {
        mode: 'retouch',
        selection: {},
        prompt: '提取服饰',
      },
    });

    const unsupportedModelRatio = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject],
      selection: {},
      prompt: '提取服饰',
      aspectRatio: '4:5',
      modelId: 'nano-banana-2-lite',
      resolution: '1K',
    });
    expect(unsupportedModelRatio.ok).toBe(false);

    // Gateway mode capability gating for retouch submissions
    expect(supportsStylingRetouchMode(undefined)).toBe(false);
    expect(supportsStylingRetouchMode({ modes: ['styling'] })).toBe(false);
    expect(supportsStylingRetouchMode({ modes: ['styling', 'retouch'] })).toBe(true);
    expect(resolveStylingSupportedModes('mock', undefined)).toBeUndefined();
    expect(resolveStylingSupportedModes('live', undefined)).toEqual([]);
    expect(resolveStylingSupportedModes('live', { modes: ['styling'] })).toEqual(['styling']);
    expect(resolveStylingSupportedModes('live', { modes: ['styling', 'retouch'] })).toEqual([
      'styling',
      'retouch',
    ]);

    const gatedPromptOnly = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject],
      selection: {},
      prompt: '提取服饰',
      aspectRatio: '3:4',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
      supportedModes: [],
    });
    expect(gatedPromptOnly).toMatchObject({
      ok: true,
      payload: {
        aspect_ratio: '3:4',
        subject_images: [subject],
        selection: {},
        references: [],
        prompt: '提取服饰',
      },
    });
    if (gatedPromptOnly.ok) {
      expect('mode' in gatedPromptOnly.payload).toBe(false);
    }

    const gatedRefOnly = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject],
      selection: {},
      references: { style: { slot: 'style', url: refUrl, title: '修图参考图' } },
      aspectRatio: '3:4',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
      supportedModes: [],
    });
    expect(gatedRefOnly).toMatchObject({
      ok: true,
      payload: {
        subject_images: [subject],
        selection: {},
        references: [{ slot: 'style', url: refUrl, title: '修图参考图' }],
      },
    });
    if (gatedRefOnly.ok) {
      expect('mode' in gatedRefOnly.payload).toBe(false);
    }

    const gatedDropsSelection = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject],
      selection: { makeup: ['soft_glam'] },
      prompt: '提取服饰',
      aspectRatio: '3:4',
      modelId: 'gpt-image-2.6',
      resolution: '2K',
      supportedModes: [],
    });
    expect(gatedDropsSelection).toMatchObject({
      ok: true,
      payload: {
        selection: {},
        prompt: '提取服饰',
      },
    });
    if (gatedDropsSelection.ok) {
      expect('mode' in gatedDropsSelection.payload).toBe(false);
    }

    const gatedEmptyRejected = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject],
      selection: {},
      aspectRatio: '3:4',
      modelId: 'gpt-image-2.6',
      resolution: '2K',
      supportedModes: [],
    });
    expect(gatedEmptyRejected).toEqual({
      ok: false,
      reason: '请输入修图要求或上传参考图',
    });

    const advertisedRetouchEmitsMode = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject],
      selection: {},
      prompt: '提取服饰',
      aspectRatio: '3:4',
      modelId: 'gpt-image-2.6',
      resolution: '2K',
      supportedModes: ['styling', 'retouch'],
    });
    expect(advertisedRetouchEmitsMode).toMatchObject({
      ok: true,
      payload: {
        mode: 'retouch',
        selection: {},
        prompt: '提取服饰',
      },
    });
  });

  it('integrates all 60 female styling props with verbatim prompts, bundled assets, category filtering, and payload parity', async () => {
    expect(FEMALE_PROP_CATEGORIES.map((c) => c.id)).toEqual([
      'all',
      'cafe_floral',
      'retro_lifestyle',
      'streamer_bedroom',
      'studio_seating_ootd',
      'talent_new_chinese',
    ]);
    expect(FEMALE_PROPS).toHaveLength(60);
    expect(new Set(FEMALE_PROPS.map((p) => p.id)).size).toBe(60);

    const expectedCounts: Record<Exclude<FemalePropCategoryId, 'all'>, number> = {
      cafe_floral: 18,
      retro_lifestyle: 9,
      streamer_bedroom: 9,
      studio_seating_ootd: 16,
      talent_new_chinese: 8,
    };
    expect(filterFemalePropOptions(FEMALE_PROP_TAXONOMY_OPTIONS, 'all')).toHaveLength(60);
    for (const [catId, expectedCount] of Object.entries(expectedCounts)) {
      const filtered = filterFemalePropOptions(
        FEMALE_PROP_TAXONOMY_OPTIONS,
        catId as FemalePropCategoryId,
      );
      expect(filtered).toHaveLength(expectedCount);
    }

    const catalogRaw = await stylingBunRuntime
      .file(new URL('scripts/props/female-props-catalog.json', STYLING_TEST_REPO_ROOT))
      .text();
    const catalogJson = JSON.parse(catalogRaw) as {
      items: { id: string; submit_prompt_zh: string }[];
    };
    expect(catalogJson.items).toHaveLength(60);
    const catalogById = new Map(catalogJson.items.map((item) => [item.id, item]));

    const propMediaSrc = await stylingBunRuntime
      .file(new URL('src/assets/female-prop-media.ts', STYLING_TEST_REPO_ROOT))
      .text();

    for (const prop of FEMALE_PROPS) {
      expect(isFemalePropId(prop.id)).toBe(true);
      expect(getFemalePropById(prop.id)?.titleZh).toBe(prop.titleZh);
      expect(prop.titleZh.length).toBeGreaterThanOrEqual(2);
      expect(prop.titleZh.length).toBeLessThanOrEqual(6);
      expect(prop.titleZh).not.toContain('·');
      expect(prop.titleZh).not.toContain('✦');
      expect(prop.promptZh).not.toContain('·');
      expect(prop.promptZh).not.toContain('✦');

      const catalogEntry = catalogById.get(prop.id);
      expect(catalogEntry).toBeDefined();
      expect(String(prop.promptZh)).toBe(catalogEntry!.submit_prompt_zh);
      expect(propMediaSrc).toContain(
        `require('../../assets/starmiro/props/${prop.id}.webp')`,
      );

      const webpFile = stylingBunRuntime.file(
        new URL(`assets/starmiro/props/${prop.id}.webp`, STYLING_TEST_REPO_ROOT),
      );
      expect(await webpFile.exists()).toBe(true);
      expect(webpFile.size).toBeGreaterThan(0);
      expect(webpFile.size).toBeLessThanOrEqual(300 * 1024);
    }

    const legacyGatewayTaxonomy = {
      ...FALLBACK_STYLING_TAXONOMY,
      categories: FALLBACK_STYLING_TAXONOMY.categories.map((cat) =>
        cat.id === 'furniture'
          ? {
              ...cat,
              options: [
                { id: 'ming_armchair', label_en: 'Ming armchair' },
                { id: 'marble_table', label_en: 'Marble bistro table' },
              ],
            }
          : cat,
      ),
    };
    const mergedFurnitureCat = getMergedStylingCategory(legacyGatewayTaxonomy, 'furniture');
    expect(mergedFurnitureCat?.template_slot).toBe('furniture');
    expect(mergedFurnitureCat?.options).toHaveLength(60);
    expect(mergedFurnitureCat?.options[0]?.id).toBe('prop_iced_latte');

    // Standalone prop compiles into prompt and strips client-extended ID against legacy Gateway taxonomy
    const standalonePropPrompt = compileStylingRecipePrompt({
      selection: { furniture: ['prop_iced_latte'] },
      taxonomy: legacyGatewayTaxonomy,
    });
    expect(standalonePropPrompt).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(standalonePropPrompt).toContain('冰拿铁');
    expect(standalonePropPrompt).toContain(getFemalePropById('prop_iced_latte')!.promptZh);

    const standalonePropPayload = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { furniture: ['prop_iced_latte'] },
      prompt: standalonePropPrompt,
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      taxonomy: legacyGatewayTaxonomy,
    });
    expect(standalonePropPayload.ok).toBe(true);
    if (standalonePropPayload.ok) {
      expect(standalonePropPayload.payload.references).toEqual([]);
      expect(standalonePropPayload.payload.selection.furniture).toBeUndefined();
      expect(standalonePropPayload.payload.prompt).toContain('冰拿铁');
    }

    // Preset + female prop combination keeps both preset recipe and prop interaction prompt
    const cnPreset = STYLING_PRESETS[0];
    const presetPlusPropPrompt = compileStylingRecipePrompt({
      presetId: cnPreset.id,
      selection: { ...cnPreset.selection, furniture: ['prop_cream_boucle_armchair'] },
      taxonomy: FALLBACK_STYLING_TAXONOMY,
    });
    expect(presetPlusPropPrompt).toContain(cnPreset.promptSlots.costume);
    expect(presetPlusPropPrompt).toContain(
      getFemalePropById('prop_cream_boucle_armchair')!.promptZh,
    );

    // Legacy furniture ID still compiles cleanly
    const legacyPrompt = compileStylingRecipePrompt({
      selection: { furniture: ['marble_table'] },
    });
    expect(legacyPrompt).toContain('大理石圆桌');

    // User-uploaded furniture reference overrides prop selection; selecting a built-in prop clears custom upload
    const customFurniturePrompt = compileStylingRecipePrompt({
      selection: { furniture: ['prop_iced_latte'] },
      customUploadSlots: { furniture: { uri: 'file:///custom-prop.jpg' } },
      references: {
        furniture: {
          slot: 'furniture',
          url: 'https://omnimux.ai/api/influencer/v1/media/custom_prop_1',
          title: '自选道具',
        },
      },
    });
    expect(customFurniturePrompt).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.furniture);
    expect(customFurniturePrompt).not.toContain(getFemalePropById('prop_iced_latte')!.promptZh);

    const clearedCustomDraft = applyStylingOptionToDraft({
      catId: 'furniture',
      optionId: 'prop_lace_parasol',
      slot: 'furniture',
      prevSelection: {},
      prevReferences: {},
      prevCustomUploads: { furniture: { uri: 'file:///custom-prop.jpg' } },
    });
    expect(clearedCustomDraft.selection.furniture).toEqual(['prop_lace_parasol']);
    expect(clearedCustomDraft.customUploads.furniture).toBeUndefined();

    // Preview CTA label for furniture props
    expect(resolveStylingPreviewActionLabel({ catId: 'furniture', isSelected: false })).toBe(
      '选用此道具',
    );
    expect(resolveStylingPreviewActionLabel({ catId: 'furniture', isSelected: true })).toBe(
      '已选用',
    );
  });

  it('enforces multi-subject and multi-retouch reference budgets up to 10 total images with Live fail-closed gating', () => {
    expect(MAX_STYLING_TOTAL_IMAGES).toBe(10);

    const subject = (i: number) => `https://omnimux.ai/api/influencer/v1/media/subj_${i}`;
    const ref = (i: number) => ({
      slot: 'style' as const,
      url: `https://omnimux.ai/api/influencer/v1/media/retouch_ref_${i}`,
      title: '修图参考图',
    });

    const mockRetouchBudget = resolveStylingImageBudget({
      mode: 'retouch',
      dataMode: 'mock',
      subjectCount: 3,
      retouchReferenceCount: 2,
      hasRetouchRefSlot: true,
    });
    expect(mockRetouchBudget).toMatchObject({
      maxTotalImages: 10,
      maxSubjectImages: 10,
      retouchSupportsMultipleReferences: true,
      allowedSubjectMax: 8,
      remainingSubjectSlots: 5,
      allowedRetouchReferenceMax: 7,
      remainingRetouchReferenceSlots: 5,
      totalCount: 5,
      hasOverflow: false,
      overflowCount: 0,
    });

    const legacyLiveCaps: StylingCapabilityOptions = {
      defaultModel: 'gpt-image-2.6',
      modes: ['styling', 'retouch'],
      aspectRatios: ['auto', '3:4'],
      defaultAspectRatio: 'auto',
      framings: ['half_body'],
      defaultFraming: 'half_body',
      referenceSlots: ['style'],
      maxSubjectImages: 3,
      maxReferenceImages: 8,
      maxPromptCharacters: 2000,
      models: [
        {
          id: 'gpt-image-2.6',
          available: true,
          maxReferenceImages: 16,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['auto', '3:4'],
        },
      ],
    };
    const legacyLiveBudget = resolveStylingImageBudget({
      mode: 'retouch',
      dataMode: 'live',
      capabilities: legacyLiveCaps,
      modelSpec: legacyLiveCaps.models[0],
      subjectCount: 1,
      retouchReferenceCount: 2,
      hasRetouchRefSlot: true,
    });
    expect(legacyLiveBudget).toMatchObject({
      retouchSupportsMultipleReferences: false,
      maxSubjectImages: 3,
      allowedRetouchReferenceMax: 1,
      remainingRetouchReferenceSlots: 0,
      hasOverflow: true,
      overflowCount: 1,
    });

    const upgradedLiveCaps: StylingCapabilityOptions = {
      ...legacyLiveCaps,
      maxSubjectImages: 10,
      retouchSupportsMultipleReferences: true,
      retouchMaxReferenceImages: 9,
      retouchMaxTotalImages: 10,
    };
    const upgradedOverflow = resolveStylingImageBudget({
      mode: 'retouch',
      dataMode: 'live',
      capabilities: upgradedLiveCaps,
      modelSpec: upgradedLiveCaps.models[0],
      subjectCount: 4,
      retouchReferenceCount: 7,
      hasRetouchRefSlot: true,
    });
    expect(upgradedOverflow).toMatchObject({
      retouchSupportsMultipleReferences: true,
      maxSubjectImages: 10,
      maxTotalImages: 10,
      allowedRetouchReferenceMax: 6,
      totalCount: 11,
      hasOverflow: true,
      overflowCount: 1,
    });

    const tenSubjectsRes = compileStylingRequestPayload({
      subjectImages: Array.from({ length: 10 }, (_, i) => subject(i)),
      selection: { makeup: ['soft_glam'] },
      aspectRatio: '3:4',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      maxSubjectImages: 10,
      maxTotalImages: 10,
    });
    expect(tenSubjectsRes.ok).toBe(true);
    if (tenSubjectsRes.ok) {
      expect(tenSubjectsRes.payload.subject_images).toHaveLength(10);
    }

    const elevenSubjectsRes = compileStylingRequestPayload({
      subjectImages: Array.from({ length: 11 }, (_, i) => subject(i)),
      selection: { makeup: ['soft_glam'] },
      aspectRatio: '3:4',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      maxSubjectImages: 10,
      maxTotalImages: 10,
    });
    expect(elevenSubjectsRes.ok).toBe(false);

    const retouchThreePlusSeven = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: Array.from({ length: 3 }, (_, i) => subject(i)),
      selection: {},
      retouchReferences: Array.from({ length: 7 }, (_, i) => ref(i)),
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      maxSubjectImages: 10,
      maxTotalImages: 10,
      retouchSupportsMultipleReferences: true,
    });
    expect(retouchThreePlusSeven.ok).toBe(true);
    if (retouchThreePlusSeven.ok) {
      expect(retouchThreePlusSeven.payload.subject_images).toHaveLength(3);
      expect(retouchThreePlusSeven.payload.references).toHaveLength(7);
    }

    const retouchElevenRejected = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: Array.from({ length: 4 }, (_, i) => subject(i)),
      selection: {},
      retouchReferences: Array.from({ length: 7 }, (_, i) => ref(i)),
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      maxSubjectImages: 10,
      maxTotalImages: 10,
      retouchSupportsMultipleReferences: true,
    });
    expect(retouchElevenRejected.ok).toBe(false);

    const retouchLegacyMultiRejected = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject(0)],
      selection: {},
      retouchReferences: [ref(0), ref(1)],
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      retouchSupportsMultipleReferences: false,
    });
    expect(retouchLegacyMultiRejected.ok).toBe(false);

    const stylingTotalCapRejected = compileStylingRequestPayload({
      subjectImages: Array.from({ length: 9 }, (_, i) => subject(i)),
      selection: {},
      references: {
        costume: { slot: 'costume', url: ref(0).url },
        scene: { slot: 'scene', url: ref(1).url },
      },
      aspectRatio: '3:4',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      maxSubjectImages: 10,
      maxTotalImages: 10,
    });
    expect(stylingTotalCapRejected.ok).toBe(false);

    expect(
      hasRetouchDraftInput({
        prompt: '',
        references: [{ uri: 'file:///ref-1.jpg' }],
      }),
    ).toBe(true);
    expect(
      compileStylingRecipePrompt({
        source: 'retouch',
        selection: {},
        retouchReferenceCount: 2,
      }),
    ).toBe('参考所选参考图的风格与视觉元素对原图进行自然修图');
    expect(
      resolveRetouchOverlayLayout({
        stageHeight: 340,
        hasSubject: true,
        hasSubjectStrip: true,
        keyboardVisible: false,
      }),
    ).toBe('horizontal');
    expect(
      resolveRetouchOverlayLayout({
        stageHeight: 280,
        hasSubject: true,
        hasSubjectStrip: true,
        keyboardVisible: false,
      }),
    ).toBe('hidden');
    expect(
      resolveRetouchOverlayLayout({
        stageHeight: 640,
        hasSubject: true,
        hasSubjectStrip: true,
        keyboardVisible: false,
      }),
    ).toBe('horizontal');

    const cappedMultiCaps: StylingCapabilityOptions = {
      ...upgradedLiveCaps,
      retouchMaxReferenceImages: 3,
      retouchMaxTotalImages: 10,
    };
    const retouchOwnCapOverflow = resolveStylingImageBudget({
      mode: 'retouch',
      dataMode: 'live',
      capabilities: cappedMultiCaps,
      modelSpec: cappedMultiCaps.models[0],
      subjectCount: 1,
      retouchReferenceCount: 4,
      hasRetouchRefSlot: true,
    });
    expect(retouchOwnCapOverflow).toMatchObject({
      maxRetouchReferences: 3,
      allowedRetouchReferenceMax: 3,
      hasOverflow: true,
      overflowCount: 1,
    });

    const retouchOwnCapRejected = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: [subject(0)],
      selection: {},
      retouchReferences: [ref(0), ref(1), ref(2), ref(3)],
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      maxSubjectImages: 10,
      maxRetouchReferences: 3,
      maxTotalImages: 10,
      retouchSupportsMultipleReferences: true,
    });
    expect(retouchOwnCapRejected).toEqual({
      ok: false,
      reason: '修图参考图最多支持 3 张，请移除多余参考图',
    });

    const zeroModelCapBudget = resolveStylingImageBudget({
      mode: 'styling',
      dataMode: 'live',
      capabilities: upgradedLiveCaps,
      modelSpec: { maxReferenceImages: 0 },
      subjectCount: 1,
    });
    expect(zeroModelCapBudget).toMatchObject({
      maxTotalImages: 0,
      maxSubjectImages: 0,
      allowedSubjectMax: 0,
      hasOverflow: true,
    });
  });

  it('supports AI retouch cloud-asset categories, deduplication, cap enforcement, and pinned public-asset payloads across retouch and styling modes', () => {
    const mockCats = getRetouchCloudPickCategories('mock');
    expect(mockCats.map((c) => c.slot)).toEqual([
      'makeup',
      'costume',
      'scene',
      'furniture',
      'hair',
      'accessory',
      'style',
      'pose',
      'animal',
    ]);

    const liveCats = getRetouchCloudPickCategories('live', {
      defaultModel: 'gpt-image-2.6',
      aspectRatios: ['auto'],
      defaultAspectRatio: 'auto',
      framings: ['half_body'],
      defaultFraming: 'half_body',
      maxSubjectImages: 10,
      maxReferenceImages: 9,
      maxPromptCharacters: 2000,
      referenceSlots: ['costume', 'scene'],
      models: [],
    });
    expect(liveCats.map((c) => c.slot)).toEqual(['costume', 'scene']);

    const cloudCostume = {
      uri: 'https://cdn.example.com/costume.webp',
      title: '新中式盘扣',
      source: 'cloud' as const,
      publicAsset: {
        asset_id: 'costume-new-chinese',
        revision: 'rev-1',
        variant: 'front',
        usage: 'costume' as const,
      },
    };
    const cloudScene = {
      uri: 'https://cdn.example.com/scene.webp',
      title: '暖木咖啡窗',
      source: 'cloud' as const,
      publicAsset: {
        asset_id: 'scene-cafe',
        revision: 'rev-2',
        variant: 'eye',
        usage: 'scene' as const,
      },
    };
    expect(getRetouchReferenceKey(cloudCostume)).toBe('public:costume-new-chinese@rev-1/front');

    const added1 = toggleRetouchCloudReference({
      current: [],
      candidate: cloudCostume,
      maxReferences: 1,
      supportsMultipleReferences: false,
      maxTotalImages: 10,
    });
    expect(added1.action).toBe('added');
    if (added1.action !== 'added') return;

    const blocked = toggleRetouchCloudReference({
      current: added1.next,
      candidate: cloudScene,
      maxReferences: 1,
      supportsMultipleReferences: false,
      maxTotalImages: 10,
    });
    expect(blocked).toEqual({
      action: 'limit_reached',
      reason: '当前服务端暂仅支持 1 张修图参考图',
    });

    const removed = toggleRetouchCloudReference({
      current: added1.next,
      candidate: cloudCostume,
      maxReferences: 1,
      supportsMultipleReferences: false,
      maxTotalImages: 10,
    });
    expect(removed).toEqual({ action: 'removed', next: [] });

    const mixedRetouchPayload = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: {},
      retouchReferences: [
        {
          slot: 'costume',
          url: 'https://cdn.example.com/costume.webp',
          market: 'cn',
          template_id: 'costume-new-chinese',
          revision: 'rev-1',
          variant: 'front',
          title: '新中式盘扣',
        },
        {
          slot: 'style',
          url: 'https://omnimux.ai/api/influencer/v1/media/user_album_1',
          title: '修图参考图',
        },
        {
          slot: 'scene',
          url: 'https://files.omnimux.ai/influencer/options/unpinned.webp',
          title: '未固定系统缩略图',
        },
      ],
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      maxSubjectImages: 10,
      maxRetouchReferences: 9,
      maxTotalImages: 10,
      retouchSupportsMultipleReferences: true,
    });
    expect(mixedRetouchPayload.ok).toBe(true);
    if (!mixedRetouchPayload.ok) return;
    expect(mixedRetouchPayload.payload.references).toEqual([
      {
        slot: 'costume',
        revision: 'rev-1',
        template_id: 'costume-new-chinese',
        variant: 'front',
        title: '新中式盘扣',
      },
      {
        slot: 'style',
        url: 'https://omnimux.ai/api/influencer/v1/media/user_album_1',
        title: '修图参考图',
      },
    ]);

    const invalidKeyPayload = compileStylingRequestPayload({
      mode: 'retouch',
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: {},
      retouchReferences: [
        {
          slot: 'costume',
          url: 'https://cdn.example.com/costume.webp',
          market: 'cn',
          template_id: '../invalid',
          revision: 'rev-1',
          variant: 'front',
        },
      ],
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      maxSubjectImages: 10,
      maxRetouchReferences: 9,
      maxTotalImages: 10,
      retouchSupportsMultipleReferences: true,
    });
    expect(invalidKeyPayload).toEqual({
      ok: false,
      reason: '参考素材已不可用，请重新选择',
    });

    const stylingPinsCloudAndStripsUnpinned = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { makeup: ['soft_glam'] },
      references: {
        costume: {
          slot: 'costume',
          url: 'https://cdn.example.com/costume.webp',
          market: 'cn',
          template_id: 'costume-new-chinese',
          revision: 'rev-1',
          variant: 'front',
        },
        pose: {
          slot: 'pose',
          url: '/api/reference-templates/legacy-pose/asset/front',
          title: '未锁定旧版姿势',
        },
      },
      aspectRatio: 'auto',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(stylingPinsCloudAndStripsUnpinned.ok).toBe(true);
    if (!stylingPinsCloudAndStripsUnpinned.ok) return;
    expect(stylingPinsCloudAndStripsUnpinned.payload.references).toEqual([
      {
        slot: 'costume',
        url: 'https://cdn.example.com/costume.webp',
        template_id: 'costume-new-chinese',
        revision: 'rev-1',
        variant: 'front',
      },
    ]);
  });

  it('splits lighting (image AssetRef) and art style (prompt-only) orthogonally and swaps identity anchor for non-photoreal styles', () => {
    expect(STYLING_ART_STYLE_SUBCATEGORY_FILTERS.map((c) => c.id)).toEqual([
      'all',
      'film_retro',
      'editorial_photo',
      'anime_illustration',
      'traditional_art',
      'stylized_3d',
    ]);
    expect(STYLING_MENU_CATEGORIES.find((c) => c.id === 'lighting')).toEqual({
      id: 'lighting',
      label: '光影',
      slot: 'style',
    });
    expect(STYLING_MENU_CATEGORIES.find((c) => c.id === 'style')).toEqual({
      id: 'style',
      label: '风格',
    });

    const animeStyle = {
      key: 'style-art-jp-translucent-cel@r1/default',
      assetId: 'style-art-jp-translucent-cel',
      title: '日系透明赛璐珞',
      description: '现代日系高清透明赛璐珞平涂插画，纤细干净线稿，通透眸光与清亮逆光发丝',
      imageUrl: 'https://files.omnimux.ai/asset-catalog/v1/media/style-art-jp-translucent-cel/abc.png',
      subCategory: 'anime_illustration',
    };
    const lightingRef = {
      slot: 'style' as const,
      url: 'https://files.omnimux.ai/reference-templates/shisei/v1/light/plain/w900/light_L013_front.webp',
      market: 'cn' as const,
      template_id: 'shisei-light-l013',
      revision: 'r1',
      variant: 'front',
      title: '北窗柔光（标准）',
    };

    const animeStacked = compileStylingRecipePrompt({
      selection: {},
      references: { style: lightingRef },
      cloudArtStyle: animeStyle,
    });
    expect(animeStacked).toContain(STYLING_STYLIZED_IDENTITY_ANCHOR);
    expect(animeStacked).not.toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(animeStacked).toContain('画面风格：现代日系高清透明赛璐珞平涂插画');
    expect(animeStacked).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.style);
    expect(animeStacked).not.toContain(STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR);
    expect(animeStacked).not.toContain(STYLING_BACKGROUND_FUSION_ANCHOR);

    const filmPrompt = compileStylingRecipePrompt({
      selection: {},
      cloudArtStyle: {
        title: '35mm 暖调胶片',
        description: '35mm 模拟暖调胶片摄影，细腻有机颗粒，温润琥珀肤色',
        subCategory: 'film_retro',
      },
    });
    expect(filmPrompt).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(filmPrompt).toContain('画面风格：35mm 模拟暖调胶片摄影');

    expect(
      hasAnyStylingDraftSelection({
        selection: {},
        references: {},
        customUploads: {},
        cloudArtStyle: animeStyle,
      }),
    ).toBe(true);
    expect(
      hasStylingCategorySelection({
        catId: 'style',
        selection: {},
        references: { style: lightingRef },
        customUploads: {},
        cloudArtStyle: null,
      }),
    ).toBe(false);
    expect(
      hasStylingCategorySelection({
        catId: 'lighting',
        slot: 'style',
        selection: {},
        references: { style: lightingRef },
        customUploads: {},
        cloudArtStyle: animeStyle,
      }),
    ).toBe(true);
    expect(
      isStylingPreviewSelected({
        previewTarget: { catId: 'style', itemId: animeStyle.key },
        selection: {},
        references: { style: lightingRef },
        cloudArtStyle: animeStyle,
      }),
    ).toBe(true);

    const clearedStyle = clearStylingCategoryDraft({
      catId: 'style',
      prevSelection: {},
      prevReferences: { style: lightingRef },
      prevCustomUploads: {},
      prevCloudArtStyle: animeStyle,
      locks: {},
    });
    expect(clearedStyle.cloudArtStyle).toBeNull();
    expect(clearedStyle.references.style).toEqual(lightingRef);

    const clearedLighting = clearStylingCategoryDraft({
      catId: 'lighting',
      slot: 'style',
      prevSelection: {},
      prevReferences: { style: lightingRef },
      prevCustomUploads: {},
      prevCloudArtStyle: animeStyle,
      locks: {},
    });
    expect(clearedLighting.references.style).toBeUndefined();
    expect(clearedLighting.cloudArtStyle).toEqual(animeStyle);

    const clearedPresetLocked = clearStylingCategoryDraft({
      catId: 'preset',
      prevSelection: {},
      prevReferences: { style: lightingRef },
      prevCustomUploads: {},
      prevCloudArtStyle: animeStyle,
      locks: { lighting: true },
    });
    expect(clearedPresetLocked.cloudArtStyle).toBeNull();
    expect(clearedPresetLocked.references.style).toEqual(lightingRef);

    const clearedPresetStyleLocked = clearStylingCategoryDraft({
      catId: 'preset',
      prevSelection: {},
      prevReferences: { style: lightingRef },
      prevCustomUploads: {},
      prevCloudArtStyle: animeStyle,
      locks: { style: true },
    });
    expect(clearedPresetStyleLocked.cloudArtStyle).toEqual(animeStyle);
    expect(clearedPresetStyleLocked.references.style).toBeUndefined();

    const randomizedWithLightingLock = randomizeUnlockedStylingDraft({
      taxonomy: FALLBACK_STYLING_TAXONOMY,
      prevSelection: { style: ['natural_photo'] },
      prevReferences: { style: lightingRef },
      prevCustomUploads: {},
      locks: { lighting: true },
      pickIndex: () => 0,
    });
    expect(randomizedWithLightingLock.references.style).toEqual(lightingRef);
    expect(randomizedWithLightingLock.selection.style).toHaveLength(1);

    const orthogonalPrompt = compileStylingRecipePrompt({
      selection: { style: ['film_35mm'] },
      references: { style: lightingRef },
    });
    expect(orthogonalPrompt).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.style);
    expect(orthogonalPrompt).toContain('35mm');
  });

  it('supports regional media CDN origins for templates and legacy preset URL rewriting', () => {
    const cnOrigin = 'https://media.shuangziyun.cn';
    expect(
      isTrustedTemplateOrCdnUrl(
        'https://media.shuangziyun.cn/reference-templates/shisei/v1/costume/grey/w900/costume_C127_front.webp',
        cnOrigin,
      ),
    ).toBe(true);
    expect(
      rewriteLegacyMediaUrl(
        'https://files.omnimux.ai/influencer/options/14004bb552d183e1.webp',
        cnOrigin,
      ),
    ).toBe('https://media.shuangziyun.cn/influencer/options/14004bb552d183e1.webp');
    expect(
      rewriteLegacyMediaUrl(
        'https://files.omnimux.ai/reference-templates/shisei/v1/clay/w900/std_P015_front.webp',
        cnOrigin,
      ),
    ).toBe('https://media.shuangziyun.cn/reference-templates/shisei/v1/clay/w900/std_P015_front.webp');
    expect(
      rewriteLegacyMediaUrl(
        'https://files.omnimux.ai/asset-catalog/v1/thumbs/style-art-jp-clean-film/abc.webp',
        cnOrigin,
      ),
    ).toBe('https://media.shuangziyun.cn/asset-catalog/v1/thumbs/style-art-jp-clean-film/abc.webp');
    expect(
      rewriteLegacyMediaUrl('https://cdn.example.com/influencer/options/x.webp', cnOrigin),
    ).toBe('https://cdn.example.com/influencer/options/x.webp');
    expect(
      rewriteLegacyMediaUrl(
        'https://files.omnimux.ai/influencer/options/14004bb552d183e1.webp',
        'https://files.omnimux.ai',
      ),
    ).toBe('https://files.omnimux.ai/influencer/options/14004bb552d183e1.webp');

    const normalized = normalizeTaxonomyMediaUrls(FALLBACK_STYLING_TAXONOMY, cnOrigin);
    const hasLegacy = normalized.categories.some((c) =>
      c.options.some((o) => o.imageUrl?.includes('files.omnimux.ai')),
    );
    expect(hasLegacy).toBe(false);
    const mergedHair = getMergedStylingCategory(normalized, 'hair', cnOrigin);
    expect(mergedHair?.options.some((o) => o.imageUrl?.includes('files.omnimux.ai'))).toBe(false);
    expect(
      mergedHair?.options.some((o) =>
        o.imageUrl?.startsWith('https://media.shuangziyun.cn/influencer/options/'),
      ),
    ).toBe(true);
  });

  it('keeps makeup cloud slot parity with hair across capability gating, merging, labels, compile, and randomize', () => {
    const legacyTaxonomy = {
      ...FALLBACK_STYLING_TAXONOMY,
      categories: FALLBACK_STYLING_TAXONOMY.categories.map((cat) =>
        cat.id === 'makeup' ? { ...cat, template_slot: undefined } : cat,
      ),
    };

    expect(isStylingSlotSupported('makeup', 'mock')).toBe(true);
    expect(isStylingSlotSupported('makeup', 'live')).toBe(false);
    expect(
      isStylingSlotSupported('makeup', 'live', {
        defaultModel: 'gpt-image-2.6',
        aspectRatios: ['auto', '3:4'],
        defaultAspectRatio: 'auto',
        framings: ['half_body'],
        defaultFraming: 'half_body',
        referenceSlots: ['costume', 'pose', 'scene'],
        maxSubjectImages: 3,
        maxReferenceImages: 7,
        maxPromptCharacters: 2000,
        models: [],
      }),
    ).toBe(false);
    expect(
      isStylingSlotSupported('makeup', 'live', {
        defaultModel: 'gpt-image-2.6',
        aspectRatios: ['auto', '3:4'],
        defaultAspectRatio: 'auto',
        framings: ['half_body'],
        defaultFraming: 'half_body',
        referenceSlots: ['costume', 'makeup'],
        maxSubjectImages: 3,
        maxReferenceImages: 7,
        maxPromptCharacters: 2000,
        models: [],
      }),
    ).toBe(true);

    expect(getMergedStylingCategory(legacyTaxonomy, 'makeup')?.template_slot).toBe('makeup');
    expect(resolveStylingPreviewActionLabel({ catId: 'makeup', isSelected: false })).toBe(
      '选用此妆容',
    );

    const compiledWithMakeupRef = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { makeup: ['soft_glam'], costume: ['smart_casual'] },
      references: {
        makeup: {
          slot: 'makeup',
          url: 'https://omnimux.ai/api/influencer/v1/media/custom_makeup_1',
          title: '自选妆容',
        },
      },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
      taxonomy: legacyTaxonomy,
      supportedReferenceSlots: ['makeup', 'costume'],
    });
    expect(compiledWithMakeupRef.ok).toBe(true);
    if (compiledWithMakeupRef.ok) {
      expect(compiledWithMakeupRef.payload.references).toHaveLength(1);
      expect(compiledWithMakeupRef.payload.references[0]?.slot).toBe('makeup');
      expect(compiledWithMakeupRef.payload.selection).toEqual({ costume: ['smart_casual'] });
    }

    const lockedMakeupRef = {
      slot: 'makeup' as const,
      url: 'https://omnimux.ai/api/influencer/v1/media/custom_makeup_1',
      title: '自选妆容',
    };
    const randomizedLocked = randomizeUnlockedStylingDraft({
      taxonomy: legacyTaxonomy,
      prevSelection: { makeup: ['fresh_daily'] },
      prevReferences: { makeup: lockedMakeupRef },
      prevCustomUploads: {},
      locks: { makeup: true },
    });
    expect(randomizedLocked.selection.makeup).toEqual(['fresh_daily']);
    expect(randomizedLocked.references.makeup).toEqual(lockedMakeupRef);
  });
});

function s2TitleInput(): string {
  return RETOUCH_PROMPT_SUGGESTIONS[2].prompt;
}
