import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_STYLING_PRESET,
  FALLBACK_STYLING_TAXONOMY,
  RETOUCH_PROMPT_SUGGESTIONS,
  STYLING_BODY_TYPE_ASSET_KEYS,
  STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES,
  STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR,
  STYLING_IDENTITY_FIDELITY_ANCHOR,
  STYLING_MENU_CATEGORIES,
  STYLING_PRESETS,
  STYLING_PRESET_CATEGORIES,
  STYLING_REF_SLOTS,
  STYLING_RETOUCH_CATEGORY_ID,
  applyCustomUploadToDraft,
  applyGalleryTemplateToDraft,
  applyRetouchPromptSuggestion,
  applyStylingOptionToDraft,
  applyPresetToStylingDraft,
  buildCustomReferenceSlotPromptDirective,
  buildMultiviewHandoffFromStyling,
  buildRetouchTaskTitle,
  clearStylingCategoryDraft,
  compileStylingRecipePrompt,
  compileStylingRequestPayload,
  computeCompareSplitCardSize,
  filterStylingPresetsByCategory,
  findStylingOption,
  getAvailablePresetCategories,
  getGalleryTemplateDisplayTitle,
  getGalleryVariantLabel,
  getMergedStylingCategory,
  getStylingCategoryLabel,
  hasAnyStylingDraftSelection,
  hasRetouchDraftInput,
  hasStylingCategorySelection,
  hasSubstantiveStylingChange,
  isPublicCatalogCardPicked,
  isPublicCatalogCardPreviewing,
  isRetouchPromptSuggestionActive,
  isStylingPreviewSelected,
  isStylingSlotSupported,
  isTrustedTemplateOrCdnUrl,
  quoteStylingGenerationCredits,
  randomizeUnlockedStylingDraft,
  resolveLiveStylingRailMode,
  resolveRetouchOverlayLayout,
  resolveRetouchReferenceSlot,
  resolveStylingBodyTypeAssetKey,
  resolveStylingPresetPreview,
  resolveStylingPreviewActionLabel,
  resolveStylingPreviewSource,
  resolveStylingStageDisplayMode,
  resolveStylingTierSpec,
} from '../styling';
import {
  FEMALE_HAIRSTYLES,
  FEMALE_HAIRSTYLE_CATEGORIES,
  matchesFemaleHairstyleQuery,
} from '../hairstyles';
import { readPublicStylePage } from '../public-style-assets';
import type { StylingCapabilityOptions } from '../types';

describe('styling domain compiler and presets', () => {
  it('validates all built-in styling presets against fallback taxonomy and trusted URLs', () => {
    const catMap = new Map(FALLBACK_STYLING_TAXONOMY.categories.map((c) => [c.id, c]));
    expect(STYLING_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(STYLING_MENU_CATEGORIES.length).toBe(12);

    for (const preset of STYLING_PRESETS) {
      for (const [catId, picks] of Object.entries(preset.selection)) {
        const cat = catMap.get(catId);
        expect(cat).toBeDefined();
        for (const id of picks) {
          expect(cat!.options.some((o) => o.id === id)).toBe(true);
        }
      }
      for (const ref of Object.values(preset.references)) {
        expect(ref).toBeDefined();
        expect(isTrustedTemplateOrCdnUrl(ref!.url)).toBe(true);
      }
    }
  });

  it('enforces subject_images bounds, rejects template subjects, and separates refs vs selection', () => {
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

    // UI preview thumbnail under /influencer/options/ must never leak into references[].
    const uiThumbLeak = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: {
        makeup: ['soft_glam'],
        costume: ['new_chinese'],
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
      },
      presetId: 'styling-new-chinese-chic',
      prompt: '  Preserve mole under left eye.  ',
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
    });

    expect(uiThumbLeak.ok).toBe(true);
    if (!uiThumbLeak.ok) return;
    expect(uiThumbLeak.payload.model).toBe('gpt-image-2.6');
    expect(uiThumbLeak.payload.model_version).toBe('sunburst');
    expect(uiThumbLeak.payload.resolution).toBe('2K');
    // costume reference omits duplicate costume from selection; makeup remains; legacy keys dropped.
    expect(uiThumbLeak.payload.selection).toEqual({ makeup: ['soft_glam'] });
    expect(uiThumbLeak.payload.references.map((r) => r.slot)).toEqual(['costume', 'furniture']);
    expect(uiThumbLeak.payload.prompt).toBe('Preserve mole under left eye.');
    expect(uiThumbLeak.payload.preset_id).toBe('styling-new-chinese-chic');
  });

  it('preserves a Gallery variant pin without sending its preview URL or replacing the subject', () => {
    const ref = {
      catId: 'costume',
      slot: 'costume' as const,
      templateId: 'costume-new-chinese',
      market: 'cn' as const,
      revision: 'revision-1',
      variantKey: 'back',
      url: 'https://media.example/coats/back.webp',
      title: '新中式盘扣',
      prevSelection: { makeup: ['soft_glam'], costume: ['new_chinese'] },
      prevReferences: {},
      prevCustomUploads: { costume: { uri: 'file:///sample.jpg' } },
    };
    const applied = applyGalleryTemplateToDraft(ref);
    expect(applied.references.costume).toMatchObject({ url: ref.url, revision: ref.revision, market: 'cn' });
    expect(applied.selection).toEqual({ makeup: ['soft_glam'] });
    expect(applied.customUploads).toEqual({});
    const subject = 'https://images.example/portrait.jpg';
    const payload = compileStylingRequestPayload({
      subjectImages: [subject],
      selection: { ...applied.selection, makeup: ['fresh_daily'] },
      references: { costume: { ...applied.references.costume!, sourcePresetId: DEFAULT_STYLING_PRESET.id } },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      resolution: '1K',
    });
    expect(payload).toMatchObject({
      ok: true,
      payload: {
        subject_images: [subject],
        references: [{
          slot: 'costume', template_id: ref.templateId, revision: ref.revision, variant: 'back', title: ref.title,
        }],
      },
    });
    if (payload.ok) {
      expect(payload.payload.references[0]).not.toHaveProperty('url');
      expect(payload.payload.references[0]).not.toHaveProperty('sourcePresetId');
    }
    expect(isStylingPreviewSelected({
      previewTarget: {
        catId: 'costume', itemId: ref.templateId, activeVariantKey: 'back',
        revision: 'revision-2', slot: 'costume', isGalleryTemplate: true,
      },
      references: applied.references,
      selection: applied.selection,
    })).toBe(false);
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
      ],
    };

    const fastSpec = resolveStylingTierSpec('fast', caps);
    expect(fastSpec).toEqual({
      id: 'fast',
      label: '快速 1K',
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '1K',
    });

    const natSpec = resolveStylingTierSpec('natural', caps);
    expect(natSpec).toEqual({
      id: 'natural',
      label: '写实 2K',
      modelId: 'nano-banana-3',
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

    const handoff = buildMultiviewHandoffFromStyling({
      requestId: 'char_mv_12345678',
      styledResultUrl: 'https://omnimux.ai/api/influencer/v1/media/styl_out_1',
    });
    expect(handoff).toEqual({
      request_id: 'char_mv_12345678',
      model: 'gpt-image-2.6',
      model_version: 'sunburst',
      view_mode: 'multiview_8',
      aspect_ratio: '16:9',
      resolution: '2K',
      identity_lock: true,
      reference_images: [
        { slot: 'front', url: 'https://omnimux.ai/api/influencer/v1/media/styl_out_1' },
      ],
    });
  });

  it('tracks gallery template variants without corrupting selection or labels and clears stale custom uploads', () => {
    const initialDraft = applyGalleryTemplateToDraft({
      catId: 'pose',
      slot: 'pose',
      templateId: 'pose-stand-front',
      variantKey: 'mannequin',
      url: '/api/reference-templates/pose-stand-front/asset/mannequin',
      title: '正视站姿',
      prevSelection: { pose: ['relaxed_stand'], makeup: ['soft_glam'] },
      prevReferences: {},
      prevCustomUploads: {
        pose: { uri: 'file:///pose-custom.jpg' },
        costume: { uri: 'file:///costume-locked.jpg' },
      },
    });
    expect(initialDraft.selection).toEqual({ makeup: ['soft_glam'] });
    expect(initialDraft.customUploads.pose).toBeUndefined();
    expect(initialDraft.customUploads.costume).toEqual({ uri: 'file:///costume-locked.jpg' });
    expect(initialDraft.references.pose).toEqual({
      slot: 'pose',
      url: '/api/reference-templates/pose-stand-front/asset/mannequin',
      template_id: 'pose-stand-front',
      variant: 'mannequin',
      title: '正视站姿',
    });

    expect(
      isStylingPreviewSelected({
        previewTarget: {
          catId: 'pose',
          itemId: 'pose-stand-front',
          slot: 'pose',
          isGalleryTemplate: true,
          activeVariantKey: 'mannequin',
        },
        selection: initialDraft.selection,
        references: initialDraft.references,
      }),
    ).toBe(true);

    // Switching variant in preview marks the new variant unselected until applied.
    expect(
      isStylingPreviewSelected({
        previewTarget: {
          catId: 'pose',
          itemId: 'pose-stand-front',
          slot: 'pose',
          isGalleryTemplate: true,
          activeVariantKey: 'depth',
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
    expect(resolveStylingPreviewActionLabel({ catId: 'costume', isSelected: false })).toBe('选用此模板');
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

  it('provides 16 unique female recipes across 5 categories and compiles slot-aware prompts', () => {
    expect(STYLING_PRESETS).toHaveLength(16);
    expect(STYLING_PRESET_CATEGORIES.map((c) => c.id)).toEqual([
      'all',
      'live_warmup',
      'post_cover',
      'editorial_mood',
      'ootd_fashion',
      'studio_portrait',
    ]);

    const previewKeys = STYLING_PRESETS.map((p) => p.previewAssetKey);
    expect(new Set(previewKeys).size).toBe(16);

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
    ];
    const realismCuePattern = /毛孔|肤质|唇纹|噪点|颗粒|原相机|直闪|自然光|窗光|实拍|肌理/;
    expect(STYLING_IDENTITY_FIDELITY_ANCHOR).toContain('毛孔');
    expect(STYLING_IDENTITY_FIDELITY_ANCHOR).toContain('绒毛');
    expect(STYLING_IDENTITY_FIDELITY_ANCHOR).toContain('多余手部动作');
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

    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'all')).toHaveLength(16);
    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'live_warmup')).toHaveLength(3);
    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'post_cover')).toHaveLength(4);
    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'editorial_mood')).toHaveLength(5);
    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'ootd_fashion')).toHaveLength(3);
    expect(filterStylingPresetsByCategory(STYLING_PRESETS, 'studio_portrait')).toHaveLength(1);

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
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.makeup);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.hair);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.costume);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.pose);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.scene);
    expect(fullHkPrompt).toContain(hkPreset.promptSlots.style);
    expect(fullHkPrompt).toContain('补充要求：保留眼下小痣');

    // Suppresses slots overridden by taxonomy picks, gallery references, or custom uploads
    const overriddenHkPrompt = compileStylingRecipePrompt({
      presetId: hkPreset.id,
      selection: {
        ...hkPreset.selection,
        makeup: ['no_makeup'],
        hair_colour: ['hc_caramel'],
        pose: ['seated_poise'],
      },
      references: {
        scene: {
          slot: 'scene',
          url: '/api/reference-templates/scene-warm-cafe/asset/default',
          template_id: 'scene-warm-cafe',
        },
        style: {
          slot: 'style',
          url: '/api/reference-templates/style-mono-editorial/asset/default',
          template_id: 'style-mono-editorial',
        },
      },
      customUploadSlots: {
        costume: { uri: 'file:///custom-dress.jpg' },
      },
    });
    expect(overriddenHkPrompt).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.makeup);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.hair);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.costume);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.pose);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.scene);
    expect(overriddenHkPrompt).not.toContain(hkPreset.promptSlots.style);

    // Preserves legacy preset's own costume/pose references while suppressing if changed
    const cnPreset = STYLING_PRESETS[0];
    const untouchedCn = compileStylingRecipePrompt({
      presetId: cnPreset.id,
      selection: cnPreset.selection,
      references: cnPreset.references,
    });
    expect(untouchedCn).toContain(cnPreset.promptSlots.costume);
    expect(untouchedCn).toContain(cnPreset.promptSlots.pose);

    const swappedCnCostume = compileStylingRecipePrompt({
      presetId: cnPreset.id,
      selection: cnPreset.selection,
      references: {
        ...cnPreset.references,
        costume: {
          slot: 'costume',
          url: '/api/reference-templates/costume-streetwear/asset/front',
          template_id: 'costume-streetwear',
        },
      },
    });
    expect(swappedCnCostume).not.toContain(cnPreset.promptSlots.costume);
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

  it('supports 32 female hairstyles, hair reference slot gating, and anti-identity-leakage hair prompt compilation', () => {
    expect(STYLING_REF_SLOTS).toContain('hair');
    const hairMenu = STYLING_MENU_CATEGORIES.find((m) => m.id === 'hair');
    expect(hairMenu).toEqual({
      id: 'hair',
      label: '发型',
      slot: 'hair',
      subCategoryId: 'hair_colour',
    });

    expect(FEMALE_HAIRSTYLE_CATEGORIES).toHaveLength(6);
    expect(FEMALE_HAIRSTYLES).toHaveLength(32);
    expect(new Set(FEMALE_HAIRSTYLES.map((h) => h.id)).size).toBe(32);
    expect(FEMALE_HAIRSTYLES.filter((h) => h.isExistingStylingId)).toHaveLength(8);
    for (const hair of FEMALE_HAIRSTYLES) {
      expect(hair.titleZh).not.toContain('·');
      expect(hair.titleZh).not.toContain('✦');
      expect(hair.stylingFragment.trim().length).toBeGreaterThan(20);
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

    // Merges legacy 8-option gateway taxonomy with all 32 female hairstyles cleanly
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
    expect(mergedHairCat?.options.length).toBeGreaterThanOrEqual(32);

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

    // Extended female hairstyle ID compiles into prompt & strips unknown enum ID against legacy Gateway taxonomy
    const extendedPrompt = compileStylingRecipePrompt({
      selection: { hair: ['butterfly_layers'], hair_colour: ['hc_darkbrown'] },
      userPrompt: '保留眉峰弧度',
      taxonomy: legacyGatewayTaxonomy,
    });
    expect(extendedPrompt).toContain('蝴蝶高层次剪');
    expect(extendedPrompt).toContain('butterfly layered haircut');
    expect(extendedPrompt).toContain('深黑茶');
    expect(extendedPrompt).toContain('保留眉峰弧度');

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

    // Hair reference strips selection.hair even when Gateway taxonomy lacks template_slot on hair
    const compiledWithHairRef = compileStylingRequestPayload({
      subjectImages: ['https://omnimux.ai/api/influencer/v1/media/subj_1'],
      selection: { hair: ['sleek_straight'], makeup: ['soft_glam'] },
      references: {
        hair: {
          slot: 'hair',
          template_id: 'hair-butterfly-layers',
          revision: 'rev1',
          variant: 'front',
          market: 'cn',
          url: 'https://omnimux.ai/api/reference-templates/hair-butterfly-layers/asset/front',
          title: '蝴蝶高层次剪',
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

    // Randomize preserves locked hair ref even when Gateway taxonomy lacks template_slot, and picks across all 32 unlocked hairstyles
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

  it('resolves docked styling rail modes and CN catalog card selection/preview states', () => {
    expect(
      resolveLiveStylingRailMode({
        activeCat: 'preset',
        dataMode: 'live',
        slotSupported: false,
        catalogLoading: false,
        catalogError: false,
        catalogCardCount: 0,
        hasTaxonomyOptions: false,
      }),
    ).toBe('preset');

    expect(
      resolveLiveStylingRailMode({
        activeCat: 'costume',
        dataMode: 'mock',
        slotSupported: true,
        catalogLoading: true,
        catalogError: false,
        catalogCardCount: 5,
        hasTaxonomyOptions: true,
      }),
    ).toBe('taxonomy_options');

    // Unsupported hair slot falls back to 32 female hairstyles text options in Live mode
    expect(
      resolveLiveStylingRailMode({
        activeCat: 'hair',
        dataMode: 'live',
        slotSupported: false,
        catalogLoading: false,
        catalogError: false,
        catalogCardCount: 0,
        hasTaxonomyOptions: true,
      }),
    ).toBe('taxonomy_options');

    // Supported hair slot before CN hair items are published: loading -> fallback taxonomy options
    expect(
      resolveLiveStylingRailMode({
        activeCat: 'hair',
        dataMode: 'live',
        slotSupported: true,
        catalogLoading: true,
        catalogError: false,
        catalogCardCount: 0,
        hasTaxonomyOptions: true,
      }),
    ).toBe('public_catalog_loading');

    expect(
      resolveLiveStylingRailMode({
        activeCat: 'hair',
        dataMode: 'live',
        slotSupported: true,
        catalogLoading: false,
        catalogError: false,
        catalogCardCount: 0,
        hasTaxonomyOptions: true,
      }),
    ).toBe('taxonomy_options');

    // Supported slot with published CN catalog cards (even if featured collection errored)
    expect(
      resolveLiveStylingRailMode({
        activeCat: 'costume',
        dataMode: 'live',
        slotSupported: true,
        catalogLoading: false,
        catalogError: true,
        catalogCardCount: 4,
        hasTaxonomyOptions: true,
      }),
    ).toBe('public_catalog_cards');

    expect(
      resolveLiveStylingRailMode({
        activeCat: 'costume',
        dataMode: 'live',
        slotSupported: true,
        catalogLoading: false,
        catalogError: true,
        catalogCardCount: 0,
        hasTaxonomyOptions: true,
      }),
    ).toBe('public_catalog_error');

    expect(
      resolveLiveStylingRailMode({
        activeCat: 'scene',
        dataMode: 'live',
        slotSupported: true,
        catalogLoading: false,
        catalogError: false,
        catalogCardCount: 0,
        hasTaxonomyOptions: false,
      }),
    ).toBe('public_catalog_cards');

    const activeRef = {
      slot: 'costume' as const,
      market: 'cn' as const,
      template_id: 'costume-new-chinese',
      revision: 'rev1',
      variant: 'front',
      url: 'https://omnimux.ai/api/reference-templates/costume-new-chinese/asset/front',
    };

    // Featured card with explicit variant must match exact variant
    expect(
      isPublicCatalogCardPicked({
        activeRef,
        assetId: 'costume-new-chinese',
        revision: 'rev1',
        cardVariant: 'front',
        defaultVariant: 'front',
        market: 'cn',
      }),
    ).toBe(true);
    expect(
      isPublicCatalogCardPicked({
        activeRef,
        assetId: 'costume-new-chinese',
        revision: 'rev1',
        cardVariant: 'back',
        defaultVariant: 'front',
        market: 'cn',
      }),
    ).toBe(false);

    // Ordinary card without cardVariant matches any variant at the same revision
    expect(
      isPublicCatalogCardPicked({
        activeRef: { ...activeRef, variant: 'back' },
        assetId: 'costume-new-chinese',
        revision: 'rev1',
        defaultVariant: 'front',
        market: 'cn',
      }),
    ).toBe(true);

    // Stale revision or non-cn reference does not highlight
    expect(
      isPublicCatalogCardPicked({
        activeRef: { ...activeRef, revision: 'rev0' },
        assetId: 'costume-new-chinese',
        revision: 'rev1',
        defaultVariant: 'front',
        market: 'cn',
      }),
    ).toBe(false);

    const previewTarget = {
      catId: 'costume',
      itemId: 'costume-new-chinese',
      isGalleryTemplate: true,
      revision: 'rev1',
      activeVariantKey: 'back',
    };
    expect(
      isPublicCatalogCardPreviewing({
        previewTarget,
        activeCat: 'costume',
        assetId: 'costume-new-chinese',
        revision: 'rev1',
        cardVariant: 'back',
      }),
    ).toBe(true);
    expect(
      isPublicCatalogCardPreviewing({
        previewTarget,
        activeCat: 'costume',
        assetId: 'costume-new-chinese',
        revision: 'rev1',
        cardVariant: 'front',
      }),
    ).toBe(false);
    expect(
      isPublicCatalogCardPreviewing({
        previewTarget,
        activeCat: 'costume',
        assetId: 'costume-new-chinese',
        revision: 'rev1',
      }),
    ).toBe(true);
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
    expect(presetWithCustom).toContain(STYLING_IDENTITY_FIDELITY_ANCHOR);
    expect(presetWithCustom).not.toContain(hkPreset.promptSlots.costume);
    expect(presetWithCustom).toContain(hkPreset.promptSlots.scene);
    expect(presetWithCustom).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.costume);
    expect(presetWithCustom).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.animal);

    // Uploaded user URL in references (no template_id/revision) gets isolation directive; catalog refs do not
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
      },
    });
    expect(uploadedUrlPrompt).toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.costume);
    expect(uploadedUrlPrompt).not.toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.scene);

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
    expect(
      resolveLiveStylingRailMode({
        activeCat: 'retouch',
        dataMode: 'live',
        slotSupported: false,
        catalogLoading: false,
        catalogError: false,
        catalogCardCount: 0,
        hasTaxonomyOptions: false,
      }),
    ).toBe('retouch');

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

    // compileStylingRecipePrompt in AI 修图 mode: preserves subject anchor + user prompt without injecting contradictory style isolation directive
    const retouchPromptOnly = compileStylingRecipePrompt({
      source: 'retouch',
      selection: {},
      userPrompt: '柔和窗光淡妆，保留肤质',
    });
    expect(retouchPromptOnly).toBe('柔和窗光淡妆，保留肤质');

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
    expect(retouchPromptWithRef).toContain(STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR);
    expect(retouchPromptWithRef).toContain('换午后咖啡馆背景并保留穿搭');
    expect(retouchPromptWithRef).not.toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.style);
    expect(retouchPromptWithRef).not.toContain('忽略该参考图中的人物五官、发型、服饰');

    const retouchRefOnly = compileStylingRecipePrompt({
      source: 'retouch',
      selection: {},
      customUploadSlots: { style: { uri: 'file:///retouch-ref.jpg' } },
    });
    expect(retouchRefOnly).toContain(STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR);
    expect(retouchRefOnly).toContain('整体氛围');
    expect(retouchRefOnly).not.toContain(STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES.style);

    // Payload compilation for prompt-only, reference-only, and prompt + reference
    const subject = 'https://omnimux.ai/api/influencer/v1/media/subj_1';
    const refUrl = 'https://omnimux.ai/api/influencer/v1/media/retouch_ref_1';

    const promptOnly = compileStylingRequestPayload({
      subjectImages: [subject],
      selection: {},
      prompt: '柔和窗光淡妆，保留肤质',
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '1K',
    });
    expect(promptOnly).toMatchObject({
      ok: true,
      payload: {
        subject_images: [subject],
        selection: {},
        references: [],
        prompt: '柔和窗光淡妆，保留肤质',
      },
    });

    const refOnly = compileStylingRequestPayload({
      subjectImages: [subject],
      selection: {},
      references: { style: { slot: 'style', url: refUrl, title: '修图参考图' } },
      aspectRatio: '3:4',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '1K',
    });
    expect(refOnly).toMatchObject({
      ok: true,
      payload: {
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
      aspectRatio: '9:16',
      framing: 'closeup',
      modelId: 'nano-banana-3',
      resolution: '2K',
    });
    expect(promptAndRef).toMatchObject({
      ok: true,
      payload: {
        model: 'nano-banana-3',
        resolution: '2K',
        aspect_ratio: '9:16',
        framing: 'closeup',
        subject_images: [subject],
        selection: {},
        references: [{ slot: 'style', url: refUrl, title: '修图参考图' }],
        prompt: s0.prompt,
      },
    });
  });
});

function s2TitleInput(): string {
  return RETOUCH_PROMPT_SUGGESTIONS[2].prompt;
}
