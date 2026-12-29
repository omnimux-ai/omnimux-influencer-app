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
  '干净纯色中性影棚漫射自然光，所有视角严格保持同一位女性的五官骨相、发际线、脸颈手统一肤色与未磨皮真实皮肤肌理，保留细微毛孔与服装织物真实褶皱，摒弃塑料磨皮、假面精修与 HDR 锐化';


const THREE_VIEW_BARE_INTRO =
  '基于所附参考图，生成一张横向三格人物设定参考图（three-panel character reference sheet），画面分为左、中、右三个并排的竖直分格，格与格之间为干净纤细的纯白竖直分隔线。严格保持参考图中人物的面部特征、自然神态、发型发色、身材比例与基础主体服装一致，三格为同一人物、同一套造型。自动移除参考图中原有的一切配饰、佩戴物品、手持物与背景杂物，最终三格画面中均不包含任何配饰或佩戴物品，人物外露皮肤区域干净素净，衣物与鞋履保持简洁无标志。';

const THREE_VIEW_STYLED_INTRO =
  '基于所附参考图，生成一张横向三格人物设定参考图（three-panel character reference sheet），画面分为左、中、右三个并排的竖直分格，格与格之间为干净纤细的纯白竖直分隔线。严格保持参考图中人物的面部骨相、五官比例与个人辨识度完全一致，三格为同一人物、同一套目标造型；仅按下方【目标妆造设定】应用妆容、发型、身形与主体服装（未提及的维度保持参考图原貌；姿势、场景、光影与背景仍严格服从下方三格中灰影棚规范）。注意：无论参考图还是下方造型描述中是否提及耳饰、项链、发饰、发簪、耳返、腰链、包袋或手持物，一律完全省略，仅保留妆容、发型轮廓与主体服装版型，最终三格画面中均不包含任何配饰、佩戴物品、包袋或手持物，外露皮肤区域干净素净，衣物与鞋履简洁无标志。';

const THREE_VIEW_LEFT_PANEL =
  '左格 —— 正面全身服装与身形展示（采用服装电商隐形人台构图，肩颈以上留空，不出现头部与面部）。人物身体正对镜头，从颈根以下直到鞋底完整入镜，双臂自然垂放身侧，双手放松张开，重心均匀落在双脚。胸前与肩上不垂落头发；若为立领或高领服装则保持立体领口中空形态，若为开放领口则在喉部根部以干净平整的水平肤色平面利落收束，不模糊、不虚化、不渐隐、无残影，平面上方为完整空白背景。上方留出完整头顶空白空间、鞋底下方保留清晰灰底边距，使整体身高比例与脚底水平线与中格完全一致。';

const THREE_VIEW_MIDDLE_PANEL_BARE =
  '中格 —— 背面全身，完整人物。同一人物从正后方拍摄，站姿笔直，头部与后颈完整自然（绝无任何水平切线或断层），头发从背后自然垂落，服装背面构造、下装版型与鞋履清晰可见，双臂自然垂放身侧，双手放松，重心均匀落在双脚，从头顶到鞋底完整入镜，上下均保留清晰灰底边距。';

const THREE_VIEW_MIDDLE_PANEL_STYLED =
  '中格 —— 背面全身，完整人物。同一人物从正后方拍摄，站姿笔直，头部与后颈完整自然（绝无任何水平切线或断层），头发从背后按目标发型自然呈现，服装背面构造、下装版型与鞋履清晰可见，双臂自然垂放身侧，双手放松，重心均匀落在双脚，从头顶到鞋底完整入镜，上下均保留清晰灰底边距。';

const THREE_VIEW_RIGHT_PANEL_BARE =
  '右格 —— 齐胸近景大特写，身份锁定。同一人物从头顶略上方到锁骨下方、仅露出服装最上缘的紧凑构图，脸部占据画面主体。身体正对镜头，头部平视，眉眼、睫毛、唇部质感与个人面部辨识特征在近距离下清晰可辨；耳部、颈部与锁骨区域干净素净，不包含任何配饰或佩戴物品。';

const THREE_VIEW_RIGHT_PANEL_STYLED =
  '右格 —— 齐胸近景大特写，身份锁定。同一人物从头顶略上方到锁骨下方、仅露出目标服装最上缘的紧凑构图，脸部占据画面主体。身体正对镜头，头部平视，眉眼、睫毛、唇部质感与个人面部辨识特征在近距离下清晰可辨；耳部、颈部与锁骨区域干净素净，不包含任何配饰或佩戴物品。';

const THREE_VIEW_STUDIO_LIGHTING =
  '三格统一背景与光照：平坦均匀的 18% 中灰无缝背景，单一色值，无渐变无衰减（flat 18% gray seamless）。无方向无阴影的正面均匀照明，四周补光一致，无主光侧、无阴影侧、无轮廓光与边缘光（shadowless frontal illumination），背景无任何投影，脚下无接触阴影（zero cast shadow），三格光照与肤色完全一致。画面中不包含任何文字、标签或水印。';

const THREE_VIEW_REALISM_FOOTER =
  '真实照片级质感（photorealistic），保留真实自然的肌肤微纹理与次表面散射，发丝根根分明，织物纹理清晰（fabric weave），轻微自然胶片颗粒。真实相机实拍质感，绝非塑料感、绝非 3D 渲染、绝非 CGI、无过度平滑或假面磨皮。';

const SIX_VIEW_BARE_INTRO =
  '基于所附参考图，生成一张横向 3:2 六格人物设定参考图（six-panel character reference sheet），采用上排 3 格、下排 3 格的 3x2 等分网格，格间为干净纤细的纯白直线分隔线。严格保持参考图中人物的面部骨相、五官比例、自然神态、发型发色、身材比例与基础主体服装一致，六格为同一人物、同一套造型。自动移除参考图中原有的一切配饰、佩戴物品、手持物与背景杂物，六格均不包含任何耳饰、项链、发饰、包袋或手持物，外露皮肤素净，衣物与鞋履简洁无标志（下装与鞋履未露出时自然补全协调的简洁纯色下装与平底鞋，且下排三格服装与鞋履完全一致）。';

const SIX_VIEW_STYLED_INTRO =
  '基于所附参考图，生成一张横向 3:2 六格人物设定参考图（six-panel character reference sheet），采用上排 3 格、下排 3 格的 3x2 等分网格，格间为干净纤细的纯白直线分隔线。严格保持参考图中人物的面部骨相、五官比例与个人辨识度完全一致，六格为同一人物、同一套目标造型；仅按下方【目标妆造设定】应用妆容、发型、身形与主体服装（未提及的维度保持参考图原貌；姿势、场景、光影与背景仍严格服从下方六格中灰影棚规范）。注意：无论参考图还是下方造型描述中是否提及耳饰、项链、发饰、发簪、耳返、腰链、包袋或手持物，一律完全省略，仅保留妆容、发型轮廓与主体服装版型，最终六格画面中均不包含任何配饰、佩戴物品、包袋或手持物，外露皮肤素净，衣物与鞋履简洁无标志。';

const SIX_VIEW_CORE_RULE =
  '核心构图规则：上排三格展示完整头部齐胸近景；下左（BODY FRONT, HEADLESS）与下中（BODY RIGHT SIDE 90°, HEADLESS）必须是服装电商隐形人台全身（completely headless ghost mannequin: no head, no face, no hair above or behind collar, generous empty gray headroom above shoulders）；仅下右（BODY BACK, WITH HEAD）保留完整头部与背后长发，下排三格肩线与鞋底严格等高对齐。';

const SIX_VIEW_TOP_ROW_BARE =
  '上排三格（头部与齐胸近景特写）：\n- 上左 —— 正脸特写：头顶略上方到锁骨下方、仅露衣领最上缘，脸部居中占主体，头部端正平视镜头，眉眼唇部与面部辨识特征清晰，耳颈无配饰。\n- 上中 —— 纯 90° 右侧脸特写：面向画面右侧的纯 90 度正侧面齐胸特写，头部平视前方，清晰呈现额头、鼻梁、嘴唇、下颌线、完整耳朵、发际线与侧面发丝层次。\n- 上右 —— 正后脑勺特写：从正后方拍摄的头部与上肩齐胸特写，完整呈现后脑勺头型、后部发流层次与背面衣领。';

const SIX_VIEW_TOP_ROW_STYLED =
  '上排三格（头部与齐胸近景特写）：\n- 上左 —— 正脸特写：头顶略上方到锁骨下方、仅露目标服装最上缘，脸部居中占主体，头部端正平视镜头，眉眼唇部与面部辨识特征清晰，耳颈无配饰。\n- 上中 —— 纯 90° 右侧脸特写：面向画面右侧的纯 90 度正侧面齐胸特写，头部平视前方，清晰呈现额头、鼻梁、嘴唇、下颌线、完整耳朵、发际线与目标发型侧面层次。\n- 上右 —— 正后脑勺特写：从正后方拍摄的头部与上肩齐胸特写，完整呈现后脑勺头型、目标发型后部发流层次与背面衣领。';

const SIX_VIEW_BOTTOM_ROW_BARE =
  '下排三格（全身居中适度缩小，上下留足灰底边距，头顶与鞋底绝不贴边，肩线与脚底对齐）：\n- 下左（BODY FRONT, HEADLESS）：正面隐形人台全身，仅从颈根至鞋底入镜，双臂自然垂放、双手放松张开、重心均匀。胸肩背后不留发丝；开放领口在喉根以平整水平肤色平面收束，立领高领保持中空领口（empty hollow collar）；肩上方留与下右头部等高的纯灰空白（full headroom preserved）。\n- 下中（BODY RIGHT SIDE 90°, HEADLESS）：面向右侧纯 90 度隐形人台全身，站姿笔直、双臂垂放、双脚对齐。肩颈胸前及整个后背外侧完全清空，绝无垂落发丝或发尾（zero trailing hair on back or shoulders）；同以喉根水平肤色平面或中空领口收束，肩上方留与下左等高的纯灰空白（full headroom preserved）。\n- 下右（BODY BACK, WITH HEAD）：正后方完整人物全身像，头颈完整自然、头顶留清晰灰底边距，头发从背后自然垂落，服装背面、下装版型与鞋跟清晰完整，鞋底下方留足灰底边距。';

const SIX_VIEW_BOTTOM_ROW_STYLED =
  '下排三格（全身居中适度缩小，上下留足灰底边距，头顶与鞋底绝不贴边，肩线与脚底对齐）：\n- 下左（BODY FRONT, HEADLESS）：正面隐形人台全身，仅从颈根至鞋底入镜，双臂自然垂放、双手放松张开、重心均匀。胸肩背后不留发丝；开放领口在喉根以平整水平肤色平面收束，立领高领保持中空领口（empty hollow collar）；肩上方留与下右头部等高的纯灰空白（full headroom preserved）。\n- 下中（BODY RIGHT SIDE 90°, HEADLESS）：面向右侧纯 90 度隐形人台全身，站姿笔直、双臂垂放、双脚对齐。肩颈胸前及整个后背外侧完全清空，绝无垂落发丝或发尾（zero trailing hair on back or shoulders）；同以喉根水平肤色平面或中空领口收束，肩上方留与下左等高的纯灰空白（full headroom preserved）。\n- 下右（BODY BACK, WITH HEAD）：正后方完整人物全身像，头颈完整自然、头顶留清晰灰底边距，头发从背后按目标发型自然呈现，服装背面、下装版型与鞋跟清晰完整，鞋底下方留足灰底边距。';

const SIX_VIEW_STUDIO_FOOTER =
  '统一背景与质感：平坦均匀 18% 中灰无缝背景，无渐变无墙地线（flat 18% gray seamless）；无阴影正面均匀照明（shadowless frontal illumination），无背景投影与脚底阴影，六格肤色光照一致；画面严禁出现任何中英文文字、格标或水印（no on-image text or panel labels）。真实相机实拍质感（photorealistic），自然肌肤微纹理、发丝分明、织物清晰、轻微胶片颗粒，绝非塑料感、3D 渲染、CGI 或过度磨皮。';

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
      THREE_VIEW_LEFT_PANEL,
      THREE_VIEW_MIDDLE_PANEL_BARE,
      THREE_VIEW_RIGHT_PANEL_BARE,
      THREE_VIEW_STUDIO_LIGHTING,
      THREE_VIEW_REALISM_FOOTER,
    ],
    styledIntro: THREE_VIEW_STYLED_INTRO,
    styledTailSegments: [
      THREE_VIEW_LEFT_PANEL,
      THREE_VIEW_MIDDLE_PANEL_STYLED,
      THREE_VIEW_RIGHT_PANEL_STYLED,
      THREE_VIEW_STUDIO_LIGHTING,
      THREE_VIEW_REALISM_FOOTER,
    ],
    overrides: extractStudioSheetStylingOverrides(params),
    maxRunes: params.maxRunes ?? 2000,
  });
}

/**
 * Compiles the horizontal 3:2 six-panel (3x2 grid) studio master prompt.
 * Top row captures front, 90° right profile, and back-of-head close-ups; bottom-left and
 * bottom-middle render as ghost-mannequin full-body views with empty headroom, while
 * bottom-right keeps the full rear head and hair. Only body_type, makeup, hair/hair_colour,
 * costume, and userPrompt are allowed.
 */
export function compileSixViewStylingPrompt(params: StudioSheetPromptParams): string {
  return assembleStudioSheetPrompt({
    bareSegments: [
      SIX_VIEW_BARE_INTRO,
      SIX_VIEW_CORE_RULE,
      SIX_VIEW_TOP_ROW_BARE,
      SIX_VIEW_BOTTOM_ROW_BARE,
      SIX_VIEW_STUDIO_FOOTER,
    ],
    styledIntro: SIX_VIEW_STYLED_INTRO,
    styledTailSegments: [
      SIX_VIEW_CORE_RULE,
      SIX_VIEW_TOP_ROW_STYLED,
      SIX_VIEW_BOTTOM_ROW_STYLED,
      SIX_VIEW_STUDIO_FOOTER,
    ],
    overrides: extractStudioSheetStylingOverrides(params),
    maxRunes: params.maxRunes ?? 2000,
  });
}

