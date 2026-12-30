import type { AppLocale } from './app-edition';
import { fromCnWireModelId } from './cn-model-compliance';
import {
  isPinnedPublicStyleReference,
  isPublicStyleKey,
} from './public-style-assets';
import type { ImageModelPriceEntry } from './pricing';
import { quoteIdentityGenerationCredits } from './pricing';
import type {
  IdentityAspectRatio,
  IdentityFraming,
  IdentityModelVersion,
  IdentityResolution,
  Selection,
  StylingCapabilityOptions,
  StylingModelOption,
  StylingPromptMode,
  StylingRefSlot,
  StylingReferenceInput,
  StylingTaxonomyCategory,
  StylingTaxonomyData,
} from './types';
import {
  DEFAULT_STYLING_MODELS,
  FALLBACK_STYLING_TAXONOMY,
  STUDIO_SHEET_LOCKED_ASPECT_RATIO,
  STYLING_REF_SLOTS,
  getStylingOutputViewModeLabel,
  isSlotAllowedInThreeView,
  isStudioSheetViewMode,
  isSystemTemplateReference,
  isTrustedTemplateOrCdnUrl,
  isValidIdentityAspectRatio,
  isVisualReferenceAccepted,
  truncateRunes,
  type StylingGenerationTierId,
  type StylingOutputViewMode,
  type StylingTierOptionSpec,
} from './styling-taxonomy';

export const MAX_STYLING_TOTAL_IMAGES = 10;

export interface StylingImageBudget {
  maxTotalImages: number;
  maxSubjectImages: number;
  maxRetouchReferences: number;
  retouchSupportsMultipleReferences: boolean;
  allowedSubjectMax: number;
  remainingSubjectSlots: number;
  allowedRetouchReferenceMax: number;
  remainingRetouchReferenceSlots: number;
  totalCount: number;
  hasOverflow: boolean;
  overflowCount: number;
}

export interface StylingCompileInput {
  mediaBaseUrl?: string;
  mode?: StylingPromptMode;
  outputViewMode?: StylingOutputViewMode;
  subjectImages: string[];
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  retouchReferences?: readonly StylingReferenceInput[];
  maxSubjectImages?: number;
  maxRetouchReferences?: number;
  maxTotalImages?: number;
  retouchSupportsMultipleReferences?: boolean;
  presetId?: string;
  prompt?: string;
  aspectRatio: IdentityAspectRatio;
  framing?: IdentityFraming;
  modelId: string;
  modelVersion?: IdentityModelVersion;
  resolution: IdentityResolution;
  taxonomy?: StylingTaxonomyData;
  models?: StylingModelOption[];
  supportedReferenceSlots?: readonly StylingRefSlot[];
  /**
   * Advertised server modes for `/api/influencer/v1/styling`. When provided (including `[]`),
   * `mode: 'retouch'` is omitted from the compiled payload unless `'retouch'` is advertised,
   * while retouch validation semantics (empty `selection`, retouch error reason) stay active.
   */
  supportedModes?: readonly StylingPromptMode[];
  locale?: AppLocale;
}

export interface CompiledStylingRequest {
  mode?: StylingPromptMode;
  model: string;
  model_version?: IdentityModelVersion;
  resolution: IdentityResolution;
  aspect_ratio: IdentityAspectRatio;
  framing?: IdentityFraming;
  subject_images: string[];
  references: (Omit<StylingReferenceInput, 'url'> & { url?: string })[];
  selection: Selection;
  preset_id?: string;
  prompt?: string;
}


export function resolveStylingTierSpec(
  tierId: StylingGenerationTierId | 'natural',
  capabilities?: StylingCapabilityOptions,
): StylingTierOptionSpec {
  const catalog = capabilities?.models?.length ? capabilities.models : DEFAULT_STYLING_MODELS;
  const hasAnyAvailable = catalog.some((m) => m.available);
  const availableList = hasAnyAvailable ? catalog.filter((m) => m.available) : catalog;
  const gpt =
    availableList.find((m) => m.id === 'gpt-image-2.6') ??
    catalog.find((m) => m.id === 'gpt-image-2.6') ??
    DEFAULT_STYLING_MODELS[0];
  const modelVersion: IdentityModelVersion =
    !gpt.versions?.length || gpt.versions.includes('sunburst')
      ? 'sunburst'
      : (gpt.defaultVersion ?? 'sunburst');

  if (tierId === 'fast') {
    return {
      id: 'fast',
      label: '快速 1K',
      modelId: 'gpt-image-2.6',
      modelVersion,
      resolution: gpt.resolutions.includes('1K') ? '1K' : gpt.defaultResolution,
    };
  }

  return {
    id: 'studio',
    label: '精修 2K',
    modelId: 'gpt-image-2.6',
    modelVersion,
    resolution: gpt.resolutions.includes('2K') ? '2K' : gpt.defaultResolution,
  };
}

export function quoteStylingGenerationCredits(params: {
  tierSpec: StylingTierOptionSpec;
  groupRatio?: number;
  imageModelPricesUsd?: Record<string, ImageModelPriceEntry>;
  imageModelVersionPricesUsd?: Record<
    string,
    Partial<Record<string, Partial<Record<IdentityResolution, number>>>>
  >;
}): number {
  return quoteIdentityGenerationCredits({
    modelId: params.tierSpec.modelId,
    modelVersion: params.tierSpec.modelVersion,
    resolution: params.tierSpec.resolution,
    groupRatio: params.groupRatio,
    imageModelPricesUsd: params.imageModelPricesUsd,
    imageModelVersionPricesUsd: params.imageModelVersionPricesUsd,
  });
}

export function hasSubstantiveStylingChange(params: {
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prompt?: string;
}): boolean {
  if ((params.prompt ?? '').trim().length > 0) return true;
  if (params.references) {
    for (const slot of STYLING_REF_SLOTS) {
      if (params.references[slot]?.url?.trim()) return true;
    }
  }
  for (const picks of Object.values(params.selection)) {
    if (!Array.isArray(picks)) continue;
    for (const pick of picks) {
      const trimmed = pick.trim();
      if (trimmed && trimmed !== 'keep_original') {
        return true;
      }
    }
  }
  return false;
}


export function resolveStylingImageBudget(params: {
  mode: 'styling' | 'retouch';
  dataMode: 'mock' | 'live';
  capabilities?: StylingCapabilityOptions;
  modelSpec?: Pick<StylingModelOption, 'maxReferenceImages'>;
  subjectCount: number;
  customUploadCount?: number;
  retouchReferenceCount?: number;
  hasRetouchRefSlot?: boolean;
}): StylingImageBudget {
  const modelCap =
    typeof params.modelSpec?.maxReferenceImages === 'number' &&
    params.modelSpec.maxReferenceImages >= 0
      ? params.modelSpec.maxReferenceImages
      : MAX_STYLING_TOTAL_IMAGES;
  const modeTotalCap =
    params.mode === 'retouch' &&
    params.dataMode === 'live' &&
    params.capabilities?.retouchMaxTotalImages
      ? Math.min(MAX_STYLING_TOTAL_IMAGES, params.capabilities.retouchMaxTotalImages)
      : MAX_STYLING_TOTAL_IMAGES;
  const maxTotalImages = Math.max(0, Math.min(modeTotalCap, modelCap));
  const maxSubjectImages = Math.max(
    0,
    Math.min(
      maxTotalImages,
      params.dataMode === 'live'
        ? (params.capabilities?.maxSubjectImages ?? 3)
        : MAX_STYLING_TOTAL_IMAGES,
    ),
  );
  const retouchSupportsMultipleReferences =
    params.dataMode !== 'live' || params.capabilities?.retouchSupportsMultipleReferences === true;
  const subjectCount = Math.max(0, Math.floor(params.subjectCount));
  const retouchRefCount = Math.max(0, Math.floor(params.retouchReferenceCount ?? 0));
  const customUploadCount = Math.max(0, Math.floor(params.customUploadCount ?? 0));
  const activeRefCount = params.mode === 'retouch' ? retouchRefCount : customUploadCount;
  const allowedSubjectMax = Math.max(0, Math.min(maxSubjectImages, maxTotalImages - activeRefCount));
  const remainingSubjectSlots = Math.max(0, allowedSubjectMax - subjectCount);
  const retouchCapByMode = retouchSupportsMultipleReferences
    ? params.dataMode === 'live' &&
      typeof params.capabilities?.retouchMaxReferenceImages === 'number' &&
      params.capabilities.retouchMaxReferenceImages >= 0
      ? Math.min(MAX_STYLING_TOTAL_IMAGES - 1, params.capabilities.retouchMaxReferenceImages)
      : MAX_STYLING_TOTAL_IMAGES - 1
    : 1;
  const allowedRetouchReferenceMax =
    params.hasRetouchRefSlot === false
      ? 0
      : Math.max(
          0,
          Math.min(retouchCapByMode, maxTotalImages - Math.max(1, subjectCount)),
        );
  const remainingRetouchReferenceSlots = Math.max(0, allowedRetouchReferenceMax - retouchRefCount);
  const totalCount = subjectCount + activeRefCount;
  const subjectOverflow = Math.max(0, subjectCount - maxSubjectImages);
  const totalOverflow = Math.max(0, totalCount - maxTotalImages);
  const retouchMaxOverflow =
    params.mode === 'retouch' ? Math.max(0, retouchRefCount - retouchCapByMode) : 0;
  const overflowCount = Math.max(subjectOverflow, totalOverflow, retouchMaxOverflow);
  return {
    maxTotalImages,
    maxSubjectImages,
    maxRetouchReferences: retouchCapByMode,
    retouchSupportsMultipleReferences,
    allowedSubjectMax,
    remainingSubjectSlots,
    allowedRetouchReferenceMax,
    remainingRetouchReferenceSlots,
    totalCount,
    hasOverflow: overflowCount > 0,
    overflowCount,
  };
}

export function compileStylingRequestPayload(
  input: StylingCompileInput,
): { ok: true; payload: CompiledStylingRequest } | { ok: false; reason: string } {
  const isEn = input.locale === 'en';
  const subjects = input.subjectImages
    .map((u) => u.trim())
    .filter(Boolean);
  if (subjects.length === 0) {
    return {
      ok: false,
      reason: isEn ? 'Upload a bare-face photo first' : '请先上传素颜原片',
    };
  }
  const subjectCap = Math.max(
    1,
    Math.min(
      input.maxSubjectImages ?? MAX_STYLING_TOTAL_IMAGES,
      input.maxTotalImages ?? MAX_STYLING_TOTAL_IMAGES,
    ),
  );
  if (subjects.length > subjectCap) {
    return {
      ok: false,
      reason: isEn
        ? `Up to ${subjectCap} source photos allowed. Remove extras to continue.`
        : `原片最多支持 ${subjectCap} 张，请移除多余原片`,
    };
  }
  for (const subUrl of subjects) {
    if (isTrustedTemplateOrCdnUrl(subUrl, input.mediaBaseUrl)) {
      return {
        ok: false,
        reason: isEn
          ? 'Use your own real photo instead of an official template image'
          : '原片仅限本人实拍照片，不能使用官方模板图片',
      };
    }
  }

  const taxonomy = input.taxonomy?.categories?.length ? input.taxonomy : FALLBACK_STYLING_TAXONOMY;
  const validCategories = new Map<string, StylingTaxonomyCategory>();
  for (const cat of taxonomy.categories) {
    validCategories.set(cat.id, cat);
  }

  const isStudioSheet = isStudioSheetViewMode(input.outputViewMode) && input.mode !== 'retouch';
  const effectiveAspectRatio: IdentityAspectRatio = isStudioSheet
    ? STUDIO_SHEET_LOCKED_ASPECT_RATIO
    : input.aspectRatio;

  const references: CompiledStylingRequest['references'] = [];
  const usedRefSlots = new Set<StylingRefSlot>();
  if (input.mode === 'retouch' && input.retouchReferences?.length) {
    const filteredRetouchRefs = input.retouchReferences.filter(
      (ref) => ref && (Boolean(ref.revision) || !isSystemTemplateReference(ref, input.mediaBaseUrl)),
    );
    if (input.retouchSupportsMultipleReferences === false && filteredRetouchRefs.length > 1) {
      return {
        ok: false,
        reason: isEn
          ? 'Only 1 retouch reference image is supported right now. Remove extras to continue.'
          : '当前服务端暂仅支持 1 张修图参考图，请移除多余参考图',
      };
    }
    if (
      typeof input.maxRetouchReferences === 'number' &&
      input.maxRetouchReferences >= 0 &&
      filteredRetouchRefs.length > input.maxRetouchReferences
    ) {
      return {
        ok: false,
        reason: isEn
          ? `Up to ${input.maxRetouchReferences} retouch references allowed. Remove extras to continue.`
          : `修图参考图最多支持 ${input.maxRetouchReferences} 张，请移除多余参考图`,
      };
    }
    for (const ref of filteredRetouchRefs) {
      const slot = ref.slot;
      if (input.supportedReferenceSlots?.length && !input.supportedReferenceSlots.includes(slot)) {
        return {
          ok: false,
          reason: isEn
            ? 'This reference slot is unavailable right now. Use built-in options or prompt details instead.'
            : '当前服务端暂未开启该参考图槽位，请改用内置选项或补充描述',
        };
      }
      if (ref.revision) {
        if (
          !isPublicStyleKey(ref.template_id) ||
          !isPublicStyleKey(ref.revision) ||
          !isPublicStyleKey(ref.variant)
        ) {
          return {
            ok: false,
            reason: isEn
              ? 'This reference asset is no longer available. Please pick another.'
              : '参考素材已不可用，请重新选择',
          };
        }
        references.push({
          slot,
          revision: ref.revision,
          template_id: ref.template_id,
          variant: ref.variant,
          ...(ref.title?.trim() ? { title: ref.title.trim() } : {}),
        });
      } else {
        references.push({
          slot,
          url: ref.url.trim(),
          ...(ref.title?.trim() ? { title: ref.title.trim() } : {}),
        });
      }
      usedRefSlots.add(slot);
    }
  } else if (input.references) {
    for (const slot of STYLING_REF_SLOTS) {
      if (isStudioSheet && !isSlotAllowedInThreeView(slot)) continue;
      const ref = input.references[slot];
      if (!ref || !isVisualReferenceAccepted(ref)) continue;
      const url = ref.url.trim();
      if (input.supportedReferenceSlots?.length && !input.supportedReferenceSlots.includes(slot)) {
        return {
          ok: false,
          reason: isEn
            ? 'This reference slot is unavailable right now. Use built-in options or prompt details instead.'
            : '当前服务端暂未开启该参考图槽位，请改用内置选项或补充描述',
        };
      }
      if (isPinnedPublicStyleReference(ref)) {
        references.push({
          slot,
          url,
          template_id: ref.template_id,
          revision: ref.revision,
          variant: ref.variant,
          ...(ref.title?.trim() ? { title: ref.title.trim() } : {}),
        });
      } else {
        references.push({
          slot,
          url,
          ...(ref.title?.trim() ? { title: ref.title.trim() } : {}),
        });
      }
      usedRefSlots.add(slot);
    }
  }

  const models = input.models?.length ? input.models : DEFAULT_STYLING_MODELS;
  const canonicalModelId = fromCnWireModelId(input.modelId.trim());
  const modelSpec =
    models.find((m) => fromCnWireModelId(m.id.trim()) === canonicalModelId) ??
    DEFAULT_STYLING_MODELS.find((m) => m.id === canonicalModelId) ??
    DEFAULT_STYLING_MODELS[0];
  const resolvedModelId = fromCnWireModelId(modelSpec.id.trim());
  const effectiveTotalCap = Math.max(
    1,
    Math.min(input.maxTotalImages ?? MAX_STYLING_TOTAL_IMAGES, modelSpec.maxReferenceImages),
  );
  if (subjects.length + references.length > effectiveTotalCap) {
    return {
      ok: false,
      reason: isEn
        ? `Source photos and references combined cannot exceed ${effectiveTotalCap} images.`
        : `原片与参考图合计最多 ${effectiveTotalCap} 张，请先移除部分图片`,
    };
  }

  const cleanSelection: Selection = {};
  if (input.mode !== 'retouch' && !isStudioSheet) {
    for (const [catId, rawPicks] of Object.entries(input.selection)) {
      const catSpec = validCategories.get(catId);
      if (!catSpec || !Array.isArray(rawPicks)) continue;
      const slotForCat =
        catSpec.template_slot ?? (catId === 'hair' || catId === 'makeup' ? catId : undefined);
      if (slotForCat && usedRefSlots.has(slotForCat)) {
        continue;
      }
      const validIds = new Set(catSpec.options.map((o) => o.id));
      const maxN = Math.max(1, catSpec.max || 1);
      const filtered: string[] = [];
      for (const pick of rawPicks) {
        const id = pick.trim();
        if (!id || id === 'keep_original' || !validIds.has(id) || filtered.includes(id)) continue;
        filtered.push(id);
        if (filtered.length >= maxN) break;
      }
      if (filtered.length > 0) {
        cleanSelection[catId] = filtered;
      }
    }
  }

  const trimmedPrompt = truncateRunes(input.prompt ?? '', 2000);
  if (
    !isStudioSheet &&
    references.length === 0 &&
    !hasSubstantiveStylingChange({
      selection: cleanSelection,
      prompt: trimmedPrompt,
    })
  ) {
    return {
      ok: false,
      reason:
        input.mode === 'retouch'
          ? isEn
            ? 'Enter retouch instructions or add a reference image'
            : '请输入修图要求或上传参考图'
          : isEn
            ? 'Choose at least one styling option, preset, or prompt description'
            : '请至少选择一项妆造参数、模板或补充描述',
    };
  }
  if (isStudioSheet && !trimmedPrompt) {
    const viewLabel =
      input.outputViewMode === 'six_view'
        ? isEn
          ? '6-View Sheet'
          : '六视图'
        : input.outputViewMode === 'three_view'
          ? isEn
            ? '3-View Sheet'
            : '三视图'
          : getStylingOutputViewModeLabel(input.outputViewMode);
    return {
      ok: false,
      reason: isEn
        ? `Could not prepare ${viewLabel} prompt. Please retry.`
        : `${viewLabel}提示词生成失败，请重试`,
    };
  }

  if (
    !isValidIdentityAspectRatio(effectiveAspectRatio) ||
    (modelSpec.aspectRatios.length > 0 && !modelSpec.aspectRatios.includes(effectiveAspectRatio))
  ) {
    return {
      ok: false,
      reason: isEn
        ? 'The selected model does not support this aspect ratio. Choose another ratio or tier.'
        : '当前出图模型不支持所选画面比例，请切换比例或档位',
    };
  }
  let resolvedResolution: IdentityResolution = modelSpec.resolutions.includes(input.resolution)
    ? input.resolution
    : modelSpec.defaultResolution;
  if (resolvedModelId === 'nano-banana-2-lite') {
    resolvedResolution = '1K';
  }

  const resolvedModelVersion =
    resolvedModelId === 'gpt-image-2.6' &&
    input.modelVersion &&
    (modelSpec.versions ?? ['flare', 'sunburst']).includes(input.modelVersion)
      ? input.modelVersion
      : undefined;

  const trimmedPresetId =
    !isStudioSheet && input.presetId ? truncateRunes(input.presetId, 64) : undefined;
  const emitRetouchMode =
    (input.mode === 'retouch' || isStudioSheet) &&
    (input.supportedModes === undefined || input.supportedModes.includes('retouch'));

  return {
    ok: true,
    payload: {
      ...(emitRetouchMode ? { mode: 'retouch' as const } : {}),
      model: resolvedModelId,
      ...(resolvedModelVersion ? { model_version: resolvedModelVersion } : {}),
      resolution: resolvedResolution,
      aspect_ratio: effectiveAspectRatio,
      ...(input.framing && !isStudioSheet ? { framing: input.framing } : {}),
      subject_images: subjects,
      references,
      selection: cleanSelection,
      ...(trimmedPresetId ? { preset_id: trimmedPresetId } : {}),
      ...(trimmedPrompt ? { prompt: trimmedPrompt } : {}),
    },
  };
}


export function validateStylingReadiness(params: {
  subjectCount: number;
  activeReferenceCount: number;
  maxSubjectImages: number;
  maxTotalImages: number;
  aspectRatio?: IdentityAspectRatio;
  outputViewMode?: StylingOutputViewMode;
  locale?: AppLocale;
}): { ok: boolean; reason?: string } {
  const isEn = params.locale === 'en';
  if (params.subjectCount <= 0) {
    return {
      ok: false,
      reason: isEn ? 'Upload a subject photo first' : '请先上传人像主图',
    };
  }
  if (params.subjectCount > params.maxSubjectImages) {
    return {
      ok: false,
      reason: isEn
        ? `Up to ${params.maxSubjectImages} subject photos allowed`
        : `主图最多支持 ${params.maxSubjectImages} 张`,
    };
  }
  if (params.subjectCount + params.activeReferenceCount > params.maxTotalImages) {
    return {
      ok: false,
      reason: isEn
        ? `Up to ${params.maxTotalImages} total images allowed`
        : `参考图总数最多支持 ${params.maxTotalImages} 张`,
    };
  }
  if (params.outputViewMode && !['single', 'three_view', 'six_view'].includes(params.outputViewMode)) {
    return {
      ok: false,
      reason: isEn ? 'Unsupported view mode' : '当前视图模式不可用',
    };
  }
  return { ok: true };
}
