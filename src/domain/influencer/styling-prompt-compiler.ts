import { buildHairstyleTransferPromptFragment } from './hairstyles';
import { buildMakeupTransferPromptFragment, type MakeupIntensityId } from './makeups';
import { isPinnedPublicStyleReference } from './public-style-assets';
import {
  STYLING_PROMPT_CATEGORY_ORDER,
  getStylingOptionPromptFragment,
} from './styling-prompt-catalog';
import type { Selection, StylingRefSlot, StylingReferenceInput, StylingTaxonomyData } from './types';
import {
  NON_PHOTOREAL_ART_STYLE_SUBCATEGORIES,
  STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR,
  STYLING_MENU_CATEGORY_BY_ID,
  STYLING_REF_SLOTS,
  STYLING_STYLIZED_IDENTITY_ANCHOR,
  appendOptionPromptFragments,
  buildCustomReferenceSlotPromptDirective,
  findStylingOption,
  getStylingCategoryLabel,
  getStylingOptionLabel,
  isCustomReferenceSlot,
  sameSelectionPicks,
  truncateRunes,
  type StylingCloudArtStyle,
  type StylingOutputViewMode,
} from './styling-taxonomy';
import type { StylingCustomUploadMap } from './styling-retouch';
import { STYLING_PRESET_BY_ID } from './styling-presets';
import {
  compileSixViewStylingPrompt,
  compileThreeViewStylingPrompt,
} from './styling-studio-sheet-prompt';

export const STYLING_IDENTITY_FIDELITY_ANCHOR =
  '保留参考图人物的真实五官比例、骨相结构与个人辨识度，呈现未经磨皮的真实年轻女性皮肤肌理：鼻梁与面中可见细微毛孔、下颌极细绒毛、T区自然微油光与脸颊细腻哑光分区、眼下与嘴角保留真实肌肤折痕，脸、颈与手保持统一自然肤色底色与冷暖阴影衔接；完全摒弃美颜磨皮、假白塑料光、大眼瘦脸形变、HDR 过度锐化、商业精修假面感与多余手部动作';

export const STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR =
  '自然手机或 35mm 实拍光学质感，单向柔和自然光在面部形成立体明暗衰减，保留暗部轻微自然颗粒感与生活实拍景深，摒弃影楼均光精修与 HDR 锐化';

export const STYLING_BACKGROUND_FUSION_ANCHOR =
  '保持手机或实拍镜头真实适度景深，背景墙面、陈设与环境结构保留柔和可辨轮廓而非假单反奶油大虚化；环境光方向与色温自然反色晕染到近光侧脸颊、碎发边缘与衣领，深色衣物边缘自然融入环境阴影，严禁人物周边出现独立白边或抠图轮廓光；人物面部与背景环境共享同一层相机 CMOS 细腻数码颗粒与一致暗部黑位，杜绝脸部精修磨皮与背景噪点割裂';

export const STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR =
  '严格保持基准原片人物原有的衣服款式、颜色、领口与面料纹理完全不变，严禁更换服装、增减穿搭细节或改变衣着配色';

export const STYLING_PRESERVE_ORIGINAL_SCENE_ANCHOR =
  '严格保持基准原片原有的背景环境、墙面质感与原始光线角度不变，严禁重绘背景或凭空添加陈设、家具、窗景与杂物';

const EXPLICIT_COSTUME_INTENT_RE =
  /服装|衣服|穿搭|换装|外套|上衣|裙|裤|衬衫|毛衣|针织|西装|风衣|礼服|汉服|旗袍|吊带|牛仔|卫衣|T恤|短袖|长袖/i;

const EXPLICIT_SCENE_INTENT_RE =
  /背景|场景|环境|室外|户外|室内|咖啡馆|街道|街景|街拍|海边|海岸|沙滩|庭院|卧室|酒店|走廊|美术馆|书店|舞台|后台|雪景|窗边|墙面|换到|置身/i;

function hasSelectedCategoryOption(picks: string[] | undefined): boolean {
  return Boolean(
    picks?.some((p) => {
      const t = p.trim();
      return Boolean(t && t !== 'keep_original');
    }),
  );
}


const NON_PHOTOREAL_STYLE_RE =
  /油画|漫画|动漫|二次元|插画|手绘|水彩|素描|赛博|像素|3D|盲盒|黏土|粘土|皮克斯|迪士尼|卡通|雕塑|浮世绘|水墨画/i;

/** Returns true when user prompt explicitly requests a non-photorealistic artistic style. */
export function isNonPhotorealStylePrompt(prompt: string | undefined): boolean {
  return Boolean(prompt && NON_PHOTOREAL_STYLE_RE.test(prompt));
}


export function hasNonStudioSceneSelection(params: {
  selection?: Selection;
  presetId?: string;
}): boolean {
  const scenePicks = params.selection?.scene;
  if (Array.isArray(scenePicks)) {
    for (const raw of scenePicks) {
      const id = raw.trim();
      if (id && id !== 'keep_original' && id !== 'clean_studio') {
        return true;
      }
    }
  }
  if (params.presetId) {
    const preset = STYLING_PRESET_BY_ID.get(params.presetId);
    if (preset && preset.category !== 'studio_portrait') {
      return true;
    }
  }
  return false;
}

/** Returns true when styling selections, preset, or user prompt explicitly specify an outfit. */
export function hasExplicitCostumeSelection(params: {
  selection?: Selection;
  presetId?: string;
  userPrompt?: string;
}): boolean {
  if (hasSelectedCategoryOption(params.selection?.costume)) {
    return true;
  }
  if (params.presetId) {
    const preset = STYLING_PRESET_BY_ID.get(params.presetId);
    if (
      preset &&
      preset.promptSlots.costume.trim().length > 0 &&
      (params.selection?.costume === undefined ||
        sameSelectionPicks(params.selection.costume, preset.selection.costume))
    ) {
      return true;
    }
  }
  const trimmedUser = params.userPrompt?.trim() ?? '';
  return Boolean(trimmedUser && EXPLICIT_COSTUME_INTENT_RE.test(trimmedUser));
}


/**
 * Compiles a structured photorealistic prompt for styling generation from system presets/taxonomy
 * options while substituting category-scoped isolation directives when user custom uploads are present.
 */
export function compileStylingRecipePrompt(params: {
  source?: 'styling' | 'retouch';
  outputViewMode?: StylingOutputViewMode;
  presetId?: string;
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  cloudArtStyle?: Pick<StylingCloudArtStyle, 'title' | 'description' | 'subCategory'> | null;
  customUploadSlots?: StylingCustomUploadMap;
  makeupIntensity?: MakeupIntensityId;
  retouchReferenceCount?: number;
  userPrompt?: string;
  taxonomy?: StylingTaxonomyData;
  maxRunes?: number;
  preserveUnselectedOriginal?: boolean;
}): string | undefined {
  if (params.outputViewMode === 'three_view' && params.source !== 'retouch') {
    return compileThreeViewStylingPrompt({
      presetId: params.presetId,
      selection: params.selection,
      references: params.references,
      customUploadSlots: params.customUploadSlots,
      makeupIntensity: params.makeupIntensity,
      userPrompt: params.userPrompt,
      taxonomy: params.taxonomy,
      maxRunes: params.maxRunes,
    });
  }
  if (params.outputViewMode === 'six_view' && params.source !== 'retouch') {
    return compileSixViewStylingPrompt({
      presetId: params.presetId,
      selection: params.selection,
      references: params.references,
      customUploadSlots: params.customUploadSlots,
      makeupIntensity: params.makeupIntensity,
      userPrompt: params.userPrompt,
      taxonomy: params.taxonomy,
      maxRunes: params.maxRunes,
    });
  }
  const maxRunes = params.maxRunes ?? 2000;
  const trimmedUser = (params.userPrompt ?? '').replace(/·/g, ' ').trim();
  const preset = params.presetId
    ? STYLING_PRESET_BY_ID.get(params.presetId)
    : undefined;

  const isCustomMakeupRef = isCustomReferenceSlot(
    'makeup',
    params.customUploadSlots,
    params.references,
  );
  const selectedMakeupId = params.selection.makeup?.[0]?.trim() || undefined;
  const makeupOption = selectedMakeupId
    ? findStylingOption(params.taxonomy, 'makeup', selectedMakeupId)
    : undefined;
  const makeupRef = params.references?.makeup;
  const isCustomHairRef = isCustomReferenceSlot('hair', params.customUploadSlots, params.references);
  const selectedHairId = params.selection.hair?.[0]?.trim() || undefined;
  const hairOption = selectedHairId
    ? findStylingOption(params.taxonomy, 'hair', selectedHairId)
    : undefined;
  const selectedHairColourId = params.selection.hair_colour?.[0]?.trim() || undefined;
  const hairColourOption = selectedHairColourId
    ? findStylingOption(params.taxonomy, 'hair_colour', selectedHairColourId)
    : undefined;
  const selectedHairColourLabel = selectedHairColourId
    ? getStylingOptionLabel(selectedHairColourId, hairColourOption?.label_en)
    : undefined;
  const selectedHairColourFragment = selectedHairColourId
    ? getStylingOptionPromptFragment(
        'hair_colour',
        selectedHairColourId,
        hairColourOption,
        selectedHairColourLabel,
        getStylingCategoryLabel('hair_colour'),
      )
    : undefined;
  const hairDirective = buildHairstyleTransferPromptFragment({
    hasHairReference: isCustomHairRef,
    hairRefTitle:
      !params.customUploadSlots?.hair && isPinnedPublicStyleReference(params.references?.hair)
        ? params.references?.hair?.title
        : undefined,
    selectedHairId,
    selectedHairColourLabel,
    selectedHairColourFragment,
    fallbackHairLabel: selectedHairId
      ? getStylingOptionLabel(selectedHairId, hairOption?.label_en)
      : undefined,
    fallbackHairFragment: hairOption?.fragment,
  });

  const activeCustomSlots = STYLING_REF_SLOTS.filter((slot) =>
    isCustomReferenceSlot(slot, params.customUploadSlots, params.references),
  );
  const customSlotSet = new Set(activeCustomSlots);

  if (!preset) {
    if (params.source === 'retouch') {
      if (trimmedUser) {
        return truncateRunes(trimmedUser, maxRunes);
      }
      if (activeCustomSlots.length > 0 || (params.retouchReferenceCount ?? 0) > 0) {
        return '参考所选参考图的风格与视觉元素对原图进行自然修图';
      }
      return undefined;
    }
    const artStyleDesc =
      params.cloudArtStyle?.description?.replace(/·/g, ' ').trim() ||
      params.cloudArtStyle?.title?.replace(/·/g, ' ').trim() ||
      '';
    const nonPhotoreal =
      isNonPhotorealStylePrompt(trimmedUser) ||
      Boolean(
        params.cloudArtStyle?.subCategory &&
          NON_PHOTOREAL_ART_STYLE_SUBCATEGORIES.has(params.cloudArtStyle.subCategory),
      ) ||
      isNonPhotorealStylePrompt(artStyleDesc);

    const directiveParts: string[] = [];
    const makeupDirective = buildMakeupTransferPromptFragment({
      hasMakeupReference: isCustomMakeupRef,
      makeupRefTitle:
        !params.customUploadSlots?.makeup && isPinnedPublicStyleReference(makeupRef)
          ? makeupRef?.title
          : undefined,
      makeupRefAssetId:
        !params.customUploadSlots?.makeup && isPinnedPublicStyleReference(makeupRef)
          ? makeupRef?.template_id
          : undefined,
      selectedMakeupId: isCustomMakeupRef ? undefined : selectedMakeupId,
      intensity: params.makeupIntensity,
      isNonPhotoreal: nonPhotoreal,
      fallbackMakeupLabel: selectedMakeupId
        ? getStylingOptionLabel(selectedMakeupId, makeupOption?.label_en)
        : undefined,
      fallbackMakeupFragment: makeupOption?.fragment,
    });
    for (const catId of STYLING_PROMPT_CATEGORY_ORDER) {
      if (catId === 'makeup') {
        if (makeupDirective) {
          directiveParts.push(makeupDirective);
        }
        continue;
      }
      if (catId === 'hair') {
        if (hairDirective) {
          directiveParts.push(hairDirective);
        }
        continue;
      }
      if (catId === 'lighting') {
        if (customSlotSet.has('style')) {
          directiveParts.push(buildCustomReferenceSlotPromptDirective('style'));
        } else {
          appendOptionPromptFragments(
            directiveParts,
            'lighting',
            params.selection.lighting,
            params.taxonomy,
          );
        }
        continue;
      }
      if (catId === 'style') {
        if (artStyleDesc) {
          directiveParts.push(`画面风格：${artStyleDesc}`);
        } else {
          appendOptionPromptFragments(
            directiveParts,
            'style',
            params.selection.style,
            params.taxonomy,
          );
        }
        continue;
      }
      const menuSlot = STYLING_MENU_CATEGORY_BY_ID.get(catId)?.slot;
      if (menuSlot && customSlotSet.has(menuSlot)) {
        directiveParts.push(buildCustomReferenceSlotPromptDirective(menuSlot));
        continue;
      }
      appendOptionPromptFragments(
        directiveParts,
        catId,
        params.selection[catId],
        params.taxonomy,
      );
    }

    if (directiveParts.length === 0) {
      return trimmedUser ? truncateRunes(trimmedUser, maxRunes) : undefined;
    }
    const hasExplicitCostume =
      customSlotSet.has('costume') ||
      hasSelectedCategoryOption(params.selection.costume) ||
      EXPLICIT_COSTUME_INTENT_RE.test(trimmedUser);
    const hasExplicitScene =
      customSlotSet.has('scene') ||
      hasSelectedCategoryOption(params.selection.scene) ||
      customSlotSet.has('furniture') ||
      hasSelectedCategoryOption(params.selection.furniture) ||
      customSlotSet.has('animal') ||
      hasSelectedCategoryOption(params.selection.animal) ||
      EXPLICIT_SCENE_INTENT_RE.test(trimmedUser);
    const preserveOriginal = params.preserveUnselectedOriginal !== false;
    if (preserveOriginal && !hasExplicitCostume) {
      directiveParts.push(STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR);
    }
    if (preserveOriginal && !hasExplicitScene) {
      directiveParts.push(STYLING_PRESERVE_ORIGINAL_SCENE_ANCHOR);
    }
    const hasExplicitStyle =
      Boolean(artStyleDesc) ||
      customSlotSet.has('style') ||
      hasSelectedCategoryOption(params.selection.style);
    if (!hasExplicitStyle && !nonPhotoreal) {
      directiveParts.push(STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR);
    }
    if (!nonPhotoreal && hasExplicitScene) {
      directiveParts.push(STYLING_BACKGROUND_FUSION_ANCHOR);
    }
    const identityAnchor = nonPhotoreal
      ? STYLING_STYLIZED_IDENTITY_ANCHOR
      : STYLING_IDENTITY_FIDELITY_ANCHOR;
    const anchorParts =
      activeCustomSlots.length > 0
        ? [STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR, identityAnchor]
        : [identityAnchor];
    const body = [...anchorParts, ...directiveParts].join('。');
    if (!trimmedUser) {
      return truncateRunes(body, maxRunes);
    }
    const suffix = `补充要求：${trimmedUser}`;
    const suffixRunes = Array.from(suffix);
    if (suffixRunes.length >= maxRunes) {
      return suffixRunes.slice(0, maxRunes).join('');
    }
    const budget = maxRunes - suffixRunes.length - 1;
    const trimmedBody = truncateRunes(body, Math.max(0, budget));
    return trimmedBody ? `${trimmedBody}。${suffix}` : suffix;
  }

  const presetArtStyleDesc =
    params.cloudArtStyle?.description?.replace(/·/g, ' ').trim() ||
    params.cloudArtStyle?.title?.replace(/·/g, ' ').trim() ||
    '';
  const presetNonPhotoreal =
    isNonPhotorealStylePrompt(trimmedUser) ||
    Boolean(
      params.cloudArtStyle?.subCategory &&
        NON_PHOTOREAL_ART_STYLE_SUBCATEGORIES.has(params.cloudArtStyle.subCategory),
    ) ||
    isNonPhotorealStylePrompt(presetArtStyleDesc);
  const presetIdentityAnchor = presetNonPhotoreal
    ? STYLING_STYLIZED_IDENTITY_ANCHOR
    : STYLING_IDENTITY_FIDELITY_ANCHOR;
  const parts: string[] =
    activeCustomSlots.length > 0
      ? [STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR, presetIdentityAnchor]
      : [presetIdentityAnchor];
  appendOptionPromptFragments(parts, 'body_type', params.selection.body_type, params.taxonomy);
  const presetMakeupDirective = buildMakeupTransferPromptFragment({
    hasMakeupReference: isCustomMakeupRef,
    makeupRefTitle:
      !params.customUploadSlots?.makeup && isPinnedPublicStyleReference(makeupRef)
        ? makeupRef?.title
        : undefined,
    makeupRefAssetId:
      !params.customUploadSlots?.makeup && isPinnedPublicStyleReference(makeupRef)
        ? makeupRef?.template_id
        : undefined,
    selectedMakeupId: isCustomMakeupRef ? undefined : selectedMakeupId,
    intensity: params.makeupIntensity,
    isNonPhotoreal: presetNonPhotoreal,
    fallbackMakeupLabel: selectedMakeupId
      ? getStylingOptionLabel(selectedMakeupId, makeupOption?.label_en)
      : undefined,
    fallbackMakeupFragment: makeupOption?.fragment,
  });
  if (
    !isCustomMakeupRef &&
    (!params.makeupIntensity || params.makeupIntensity === 'standard') &&
    sameSelectionPicks(params.selection.makeup, preset.selection.makeup)
  ) {
    parts.push(preset.promptSlots.makeup);
  } else if (presetMakeupDirective) {
    parts.push(presetMakeupDirective);
  }
  if (
    !customSlotSet.has('hair') &&
    sameSelectionPicks(params.selection.hair, preset.selection.hair) &&
    sameSelectionPicks(params.selection.hair_colour, preset.selection.hair_colour)
  ) {
    parts.push(preset.promptSlots.hair);
  } else if (hairDirective) {
    parts.push(hairDirective);
  }
  if (
    !customSlotSet.has('costume') &&
    !customSlotSet.has('accessory') &&
    sameSelectionPicks(params.selection.costume, preset.selection.costume) &&
    sameSelectionPicks(params.selection.accessory, preset.selection.accessory)
  ) {
    parts.push(preset.promptSlots.costume);
  } else {
    if (customSlotSet.has('costume')) {
      parts.push(buildCustomReferenceSlotPromptDirective('costume'));
    } else if (sameSelectionPicks(params.selection.costume, preset.selection.costume)) {
      parts.push(preset.promptSlots.costume);
    } else {
      appendOptionPromptFragments(parts, 'costume', params.selection.costume, params.taxonomy);
    }

    if (customSlotSet.has('accessory')) {
      parts.push(buildCustomReferenceSlotPromptDirective('accessory'));
    } else {
      appendOptionPromptFragments(
        parts,
        'accessory',
        params.selection.accessory,
        params.taxonomy,
      );
    }
  }
  if (customSlotSet.has('pose')) {
    parts.push(buildCustomReferenceSlotPromptDirective('pose'));
  } else if (sameSelectionPicks(params.selection.pose, preset.selection.pose)) {
    parts.push(preset.promptSlots.pose);
  } else {
    appendOptionPromptFragments(parts, 'pose', params.selection.pose, params.taxonomy);
  }
  if (customSlotSet.has('furniture')) {
    parts.push(buildCustomReferenceSlotPromptDirective('furniture'));
  } else {
    appendOptionPromptFragments(parts, 'furniture', params.selection.furniture, params.taxonomy);
  }
  if (customSlotSet.has('animal')) {
    parts.push(buildCustomReferenceSlotPromptDirective('animal'));
  } else {
    appendOptionPromptFragments(parts, 'animal', params.selection.animal, params.taxonomy);
  }
  if (customSlotSet.has('scene')) {
    parts.push(buildCustomReferenceSlotPromptDirective('scene'));
  } else if (sameSelectionPicks(params.selection.scene, preset.selection.scene)) {
    parts.push(preset.promptSlots.scene);
  } else {
    appendOptionPromptFragments(parts, 'scene', params.selection.scene, params.taxonomy);
  }
  if (customSlotSet.has('style')) {
    parts.push(buildCustomReferenceSlotPromptDirective('style'));
  } else {
    appendOptionPromptFragments(parts, 'lighting', params.selection.lighting, params.taxonomy);
  }
  if (presetArtStyleDesc) {
    parts.push(`画面风格：${presetArtStyleDesc}`);
  } else if (!customSlotSet.has('style') && sameSelectionPicks(params.selection.style, preset.selection.style)) {
    parts.push(preset.promptSlots.style);
  } else if ((params.selection.style ?? []).some((p) => p.trim() && p.trim() !== 'keep_original')) {
    appendOptionPromptFragments(parts, 'style', params.selection.style, params.taxonomy);
  } else if (!customSlotSet.has('style') && !presetNonPhotoreal) {
    parts.push(STYLING_DEFAULT_OPTICAL_REALISM_ANCHOR);
  }
  if (!presetNonPhotoreal) {
    parts.push(STYLING_BACKGROUND_FUSION_ANCHOR);
  }

  const suffix = trimmedUser ? `补充要求：${trimmedUser}` : '';
  const body = parts.join('。');
  if (!suffix) {
    return truncateRunes(body, maxRunes);
  }

  const suffixRunes = Array.from(suffix);
  if (suffixRunes.length >= maxRunes) {
    return suffixRunes.slice(0, maxRunes).join('');
  }
  const budget = maxRunes - suffixRunes.length - 1;
  const trimmedBody = truncateRunes(body, Math.max(0, budget));
  return trimmedBody ? `${trimmedBody}。${suffix}` : suffix;
}

