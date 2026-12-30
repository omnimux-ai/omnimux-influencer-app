import { buildHairstyleTransferPromptFragment } from './hairstyles';
import { buildMakeupTransferPromptFragment, type MakeupIntensityId } from './makeups';
import { isPinnedPublicStyleReference } from './public-style-assets';
import { getStylingOptionPromptFragment } from './styling-prompt-catalog';
import type { Selection, StylingRefSlot, StylingReferenceInput, StylingTaxonomyData } from './types';
import {
  STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR,
  appendOptionPromptFragments,
  buildCustomReferenceSlotPromptDirective,
  findStylingOption,
  getStylingCategoryLabel,
  getStylingOptionLabel,
  isCustomReferenceSlot,
  sameSelectionPicks,
  truncateRunes,
} from './styling-taxonomy';
import type { StylingCustomUploadMap } from './styling-retouch';
import { STYLING_PRESET_BY_ID } from './styling-presets';

export const IDENTITY_MULTIVIEW_REALISM_ANCHOR =
  '干净纯色中性影棚漫射自然光，面部特写视角严格保持同一位女性的五官骨相与发际线，全部视角保持统一自然肤色、真实身材比例、未磨皮皮肤肌理与服装织物真实褶皱，摒弃塑料磨皮、假面精修与 HDR 锐化';

export function buildHeadlessFullBodyRule(backdropZh: '纯灰' | '纯白'): string {
  return `全身格隐形人台规范（completely headless ghost mannequin: no head, no face, no neck above collar, zero trailing hair on shoulders, chest, or back）：不出现头部、面部与垂落发丝；开放领口于颈根以平整水平肤色平面收束，立领高领保持中空领口（empty hollow collar）；按完整站姿自然人体比例居中，颈根上方留完整空头位${backdropZh}留白（generous empty backdrop headroom above neck base），鞋底下方留清晰边距，绝不纵向拉长或放大身体填满留白（natural unstretched body proportions, never vertically stretch or enlarge the body to fill headroom），肩线与鞋底等高对齐。`;
}

export const STUDIO_SHEET_HEADLESS_FULL_BODY_RULE = buildHeadlessFullBodyRule('纯灰');

const THREE_VIEW_BARE_INTRO =
  '基于参考图生成横向三格人物设定图（左中右并排，纯白细竖线分隔）。严格保持同一人物面容、发型发色、身材比例与基础服装；自动移除全部配饰、手持物与杂物，外露皮肤素净，衣物鞋履无标志。';

const THREE_VIEW_STYLED_INTRO =
  '基于参考图生成横向三格人物设定图（左中右并排，纯白细竖线分隔）。严格保持同一人物面部骨相与辨识度；按下方【目标妆造设定】应用妆容、发型、身形与主体服装（未提及项沿用原貌，光影背景服从灰棚规范）。无论是否提及，耳饰、项链、发饰、耳返、腰链、包袋及手持物一律省略，衣物鞋履无标志。';

const THREE_VIEW_LEFT_PANEL =
  '左格（BODY FRONT, HEADLESS）：正面全身，仅颈根至鞋底入镜，双臂自然垂放、双手放松张开、重心均匀，胸肩不留发丝。';

const THREE_VIEW_MIDDLE_PANEL =
  '中格（BODY BACK, HEADLESS）：背面全身，仅颈根至鞋底入镜，站姿笔直、双臂垂放、双手放松、双脚对齐，后背外侧无垂落发丝或发尾，背面构造与鞋跟完整，与左格等高对齐。';

const THREE_VIEW_RIGHT_PANEL_BARE =
  '右格（PORTRAIT FRONT, WITH HEAD）：齐胸近景特写锁脸，头顶略上至锁骨下方仅露衣领上缘，居中平视，眉眼唇与发型轮廓清晰，耳颈无配饰。';

const THREE_VIEW_RIGHT_PANEL_STYLED =
  '右格（PORTRAIT FRONT, WITH HEAD）：齐胸近景特写锁脸，头顶略上至锁骨下方仅露目标服装上缘，居中平视，眉眼唇与发型轮廓清晰，耳颈无配饰。';

const SIX_VIEW_BARE_INTRO =
  '基于参考图生成横向 3:2 六格人物设定图（3x2 等分，纯白细线分隔）。严格保持同一人物骨相、发型发色、比例与基础服装；自动移除全部配饰、包袋与手持物，衣物鞋履无标志（未露下装鞋履时补全简洁纯色款且下排一致）。';

const SIX_VIEW_STYLED_INTRO =
  '基于参考图生成横向 3:2 六格人物设定图（3x2 等分，纯白细线分隔）。严格保持同一人物骨相辨识度；按下方【目标妆造设定】应用妆容、发型、身形与主体服装（未提及项沿用原貌，光影背景服从灰棚规范）。无论是否提及，耳饰、项链、发饰、耳返、腰链、包袋及手持物一律省略，衣物鞋履无标志。';

const SIX_VIEW_CORE_RULE =
  '构图：上排三格带头齐胸近景；下排三格（BODY FRONT, HEADLESS / BODY RIGHT SIDE 90°, HEADLESS / BODY BACK, HEADLESS）全为隐形人台全身。';

const SIX_VIEW_TOP_ROW_BARE =
  '上排三格：\n- 上左：正脸齐胸特写，头顶略上至锁骨下仅露衣领上缘，平视清晰无配饰。\n- 上中：纯 90° 右侧脸齐胸特写，面朝右平视，额鼻唇下颌、耳朵与侧面发丝清晰。\n- 上右：正后脑勺齐胸特写，后脑头型、发流层次与背面衣领完整。';

const SIX_VIEW_TOP_ROW_STYLED =
  '上排三格：\n- 上左：正脸齐胸特写，头顶略上至锁骨下仅露目标服装上缘，平视清晰无配饰。\n- 上中：纯 90° 右侧脸齐胸特写，面朝右平视，额鼻唇下颌、耳朵与目标发型侧面清晰。\n- 上右：正后脑勺齐胸特写，后脑头型、目标发型后部发流与背面衣领完整。';

const SIX_VIEW_BOTTOM_ROW =
  '下排三格（肩线、颈根高度与鞋底等高对齐）：\n- 下左（BODY FRONT, HEADLESS）：正面全身，仅颈根至鞋底入镜，双臂垂放、双手放松、重心均匀，胸肩不留发丝。\n- 下中（BODY RIGHT SIDE 90°, HEADLESS）：纯 90° 右侧面全身，仅颈根至鞋底入镜，站姿笔直、双臂垂放、双脚对齐，胸前及后背外侧无垂落发丝或发尾。\n- 下右（BODY BACK, HEADLESS）：正后方全身，仅颈根至鞋底入镜，站姿笔直、双臂垂放、双手放松、双脚对齐，后背外侧无垂落发丝或发尾，背面构造与鞋跟完整。';

const STUDIO_SHEET_FOOTER =
  '背景与质感：平坦 18% 中灰无缝背景（flat 18% gray seamless），无阴影正面均匀照明（shadowless frontal illumination），无投影与脚底阴影，各格肤色光照一致；严禁任何中英文文字、格标或水印（no on-image text or panel labels）。真实相机实拍质感（photorealistic），自然肌肤微纹理、发丝分明、织物清晰、轻微胶片颗粒，绝非塑料感、3D 或过度磨皮。';

interface StudioSheetPromptParams {
  presetId?: string;
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploadSlots?: StylingCustomUploadMap;
  makeupIntensity?: MakeupIntensityId;
  retouchReferenceCount?: number;
  userPrompt?: string;
  taxonomy?: StylingTaxonomyData;
  maxRunes?: number;
}

interface StudioSheetStylingOverrides {
  stylingLines: string[];
  userLine: string;
  hasCustomAllowedRef: boolean;
}

function extractStudioSheetStylingOverrides(
  params: StudioSheetPromptParams,
): StudioSheetStylingOverrides {
  const trimmedUser = (params.userPrompt ?? '').replace(/·/g, ' ').trim();
  const preset = params.presetId
    ? STYLING_PRESET_BY_ID.get(params.presetId)
    : undefined;

  const isCustomMakeupRef = isCustomReferenceSlot(
    'makeup',
    params.customUploadSlots,
    params.references,
  );
  const isCustomHairRef = isCustomReferenceSlot('hair', params.customUploadSlots, params.references);
  const isCustomCostumeRef = isCustomReferenceSlot(
    'costume',
    params.customUploadSlots,
    params.references,
  );
  const hasCustomAllowedRef = isCustomMakeupRef || isCustomHairRef || isCustomCostumeRef;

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

  const stylingLines: string[] = [];

  const bodyParts: string[] = [];
  appendOptionPromptFragments(bodyParts, 'body_type', params.selection.body_type, params.taxonomy);
  if (bodyParts.length > 0) {
    stylingLines.push(`- 身形：${bodyParts.join('，')}`);
  }

  const selectedMakeupId = params.selection.makeup?.[0]?.trim() || undefined;
  const makeupOption = selectedMakeupId
    ? findStylingOption(params.taxonomy, 'makeup', selectedMakeupId)
    : undefined;
  const makeupRef = params.references?.makeup;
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
    isStudioSheet: true,
    fallbackMakeupLabel: selectedMakeupId
      ? getStylingOptionLabel(selectedMakeupId, makeupOption?.label_en)
      : undefined,
    fallbackMakeupFragment: makeupOption?.fragment,
  });
  if (
    !isCustomMakeupRef &&
    (!params.makeupIntensity || params.makeupIntensity === 'standard') &&
    preset &&
    sameSelectionPicks(params.selection.makeup, preset.selection.makeup)
  ) {
    const slotText = preset.promptSlots.makeup.trim();
    if (slotText) stylingLines.push(`- 妆容：${slotText}`);
  } else if (makeupDirective) {
    stylingLines.push(`- ${makeupDirective}`);
  }

  if (
    !isCustomHairRef &&
    preset &&
    sameSelectionPicks(params.selection.hair, preset.selection.hair) &&
    sameSelectionPicks(params.selection.hair_colour, preset.selection.hair_colour)
  ) {
    const slotText = preset.promptSlots.hair.trim();
    if (slotText) stylingLines.push(`- 发型：${slotText}`);
  } else if (hairDirective) {
    stylingLines.push(`- 发型：${hairDirective}`);
  }

  if (isCustomCostumeRef) {
    stylingLines.push(
      `- 服装：${buildCustomReferenceSlotPromptDirective('costume')}（若下装与鞋履未指定，自然补全与上衣风格协调的简洁纯色下装与平底鞋履）`,
    );
  } else if (preset && sameSelectionPicks(params.selection.costume, preset.selection.costume)) {
    const slotText = preset.promptSlots.costume.trim();
    if (slotText) {
      stylingLines.push(
        `- 服装：${slotText}（若下装与鞋履未指定，自然补全与上衣风格协调的简洁纯色下装与平底鞋履）`,
      );
    }
  } else {
    const costumeParts: string[] = [];
    appendOptionPromptFragments(costumeParts, 'costume', params.selection.costume, params.taxonomy);
    if (costumeParts.length > 0) {
      stylingLines.push(
        `- 服装：${costumeParts.join('，')}（若下装与鞋履未指定，自然补全与上衣风格协调的简洁纯色下装与平底鞋履）`,
      );
    }
  }

  return {
    stylingLines,
    userLine: trimmedUser ? `- 补充要求：${trimmedUser}` : '',
    hasCustomAllowedRef,
  };
}

function assembleStudioSheetPrompt(config: {
  bareSegments: readonly string[];
  styledIntro: string;
  styledTailSegments: readonly string[];
  overrides: StudioSheetStylingOverrides;
  maxRunes: number;
}): string {
  const { stylingLines, userLine, hasCustomAllowedRef } = config.overrides;
  const hasStyledOverrides = stylingLines.length > 0 || Boolean(userLine);

  if (!hasStyledOverrides) {
    return truncateRunes(config.bareSegments.join('\n\n'), config.maxRunes);
  }

  const introBlock = hasCustomAllowedRef
    ? `${config.styledIntro}${STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR}。`
    : config.styledIntro;
  const scaffoldTail = config.styledTailSegments.join('\n\n');

  const headerPrefix = `${introBlock}\n\n【目标妆造设定】\n`;
  const fixedLength =
    Array.from(headerPrefix).length + Array.from(`\n\n${scaffoldTail}`).length;
  const middleBudget = Math.max(0, config.maxRunes - fixedLength);

  let middleLines = [...stylingLines, ...(userLine ? [userLine] : [])];
  let middleText = middleLines.join('\n').replace(/·/g, ' ');
  if (Array.from(middleText).length > middleBudget) {
    if (userLine) {
      const clampedUser = truncateRunes(userLine, middleBudget);
      const remainingForSlots = Math.max(
        0,
        middleBudget - Array.from(clampedUser).length - 1,
      );
      const slotsText = truncateRunes(
        stylingLines.join('\n').replace(/·/g, ' '),
        remainingForSlots,
      );
      middleLines = [slotsText, clampedUser].filter(Boolean);
      middleText = middleLines.join('\n');
    } else {
      middleText = truncateRunes(middleText, middleBudget);
    }
  }

  return `${headerPrefix}${middleText}\n\n${scaffoldTail}`;
}

/**
 * Compiles the safety-verified horizontal 3:2 three-panel studio master prompt.
 * Only body_type, makeup, hair/hair_colour, costume, and userPrompt are allowed;
 * pose, scene, style, accessory, furniture, and animal are stripped so the 18% gray
 * shadowless backdrop remains uncontaminated.
 */
export function compileThreeViewStylingPrompt(params: StudioSheetPromptParams): string {
  return assembleStudioSheetPrompt({
    bareSegments: [
      THREE_VIEW_BARE_INTRO,
      STUDIO_SHEET_HEADLESS_FULL_BODY_RULE,
      THREE_VIEW_LEFT_PANEL,
      THREE_VIEW_MIDDLE_PANEL,
      THREE_VIEW_RIGHT_PANEL_BARE,
      STUDIO_SHEET_FOOTER,
    ],
    styledIntro: THREE_VIEW_STYLED_INTRO,
    styledTailSegments: [
      STUDIO_SHEET_HEADLESS_FULL_BODY_RULE,
      THREE_VIEW_LEFT_PANEL,
      THREE_VIEW_MIDDLE_PANEL,
      THREE_VIEW_RIGHT_PANEL_STYLED,
      STUDIO_SHEET_FOOTER,
    ],
    overrides: extractStudioSheetStylingOverrides(params),
    maxRunes: params.maxRunes ?? 2000,
  });
}

/**
 * Compiles the horizontal 3:2 six-panel (3x2 grid) studio master prompt.
 * Top row captures front, 90° right profile, and back-of-head close-ups; all three
 * bottom-row full-body panels use the shared headless ghost-mannequin rule with empty
 * headroom and natural unstretched proportions. Only body_type, makeup, hair/hair_colour,
 * costume, and userPrompt are allowed.
 */
export function compileSixViewStylingPrompt(params: StudioSheetPromptParams): string {
  return assembleStudioSheetPrompt({
    bareSegments: [
      SIX_VIEW_BARE_INTRO,
      SIX_VIEW_CORE_RULE,
      STUDIO_SHEET_HEADLESS_FULL_BODY_RULE,
      SIX_VIEW_TOP_ROW_BARE,
      SIX_VIEW_BOTTOM_ROW,
      STUDIO_SHEET_FOOTER,
    ],
    styledIntro: SIX_VIEW_STYLED_INTRO,
    styledTailSegments: [
      SIX_VIEW_CORE_RULE,
      STUDIO_SHEET_HEADLESS_FULL_BODY_RULE,
      SIX_VIEW_TOP_ROW_STYLED,
      SIX_VIEW_BOTTOM_ROW,
      STUDIO_SHEET_FOOTER,
    ],
    overrides: extractStudioSheetStylingOverrides(params),
    maxRunes: params.maxRunes ?? 2000,
  });
}

