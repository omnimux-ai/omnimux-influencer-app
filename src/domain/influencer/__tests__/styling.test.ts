import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_STYLING_PRESET,
  FALLBACK_STYLING_TAXONOMY,
  STYLING_MENU_CATEGORIES,
  STYLING_PRESETS,
  applyGalleryTemplateToDraft,
  applyStylingOptionToDraft,
  applyPresetToStylingDraft,
  buildMultiviewHandoffFromStyling,
  compileStylingRequestPayload,
  getGalleryTemplateDisplayTitle,
  getGalleryVariantLabel,
  getStylingCategoryLabel,
  hasSubstantiveStylingChange,
  isStylingPreviewSelected,
  isTrustedTemplateOrCdnUrl,
  quoteStylingGenerationCredits,
  randomizeUnlockedStylingDraft,
  resolveStylingPresetPreview,
  resolveStylingPreviewActionLabel,
  resolveStylingPreviewSource,
  resolveStylingStageDisplayMode,
  resolveStylingTierSpec,
} from '../styling';
import type { StylingCapabilityOptions } from '../types';

describe('styling domain compiler and presets', () => {
  it('validates all built-in styling presets against fallback taxonomy and trusted URLs', () => {
    const catMap = new Map(FALLBACK_STYLING_TAXONOMY.categories.map((c) => [c.id, c]));
    expect(STYLING_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(STYLING_MENU_CATEGORIES.length).toBe(11);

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

  it('uses 套装 naming and resolves default preset stage preview across Mock and Live modes', () => {
    expect(STYLING_MENU_CATEGORIES[0]).toEqual({ id: 'preset', label: '套装' });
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
    expect(resolveStylingPreviewActionLabel({ catId: 'costume', isSelected: false })).toBe('选用此模板');
  });
});
