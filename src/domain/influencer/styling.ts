import { resolveLocale, type AppLocale } from '@/domain/i18n';
import { normalizeMediaBaseUrl, rewriteLegacyMediaUrl } from './media-url';
import {
  FEMALE_PROP_LABELS_ZH,
  FEMALE_PROP_TAXONOMY_OPTIONS,
} from './female-props';
import {
  isPinnedPublicStyleReference,
  isPublicStyleKey,
  publicStyleReferenceKey,
  type PublicStyleReference,
} from './public-style-assets';
import {
  FEMALE_HAIRSTYLE_CORE_TAXONOMY_OPTIONS,
  FEMALE_HAIRSTYLE_LABELS_ZH,
  buildHairstyleTransferPromptFragment,
  mergeFemaleHairstyleOptions,
} from './hairstyles';
import {
  FEMALE_MAKEUP_LABELS_ZH,
  FEMALE_MAKEUP_TAXONOMY_OPTIONS,
  buildMakeupTransferPromptFragment,
  mergeFemaleMakeupOptions,
  type MakeupIntensityId,
} from './makeups';
import type { ImageModelPriceEntry } from './pricing';
import { quoteIdentityGenerationCredits } from './pricing';
import {
  STYLING_PROMPT_CATEGORY_ORDER,
  getStylingOptionPromptFragment,
} from './styling-prompt-catalog';
import type {
  IdentityAspectRatio,
  IdentityFraming,
  IdentityModelVersion,
  IdentityResolution,
  ReferenceTemplateItem,
  ReferenceTemplateVariant,
  Selection,
  StylingCapabilityOptions,
  StylingModelOption,
  StylingPromptMode,
  StylingRefSlot,
  StylingReferenceInput,
  StylingTaxonomyCategory,
  StylingTaxonomyData,
  StylingTaxonomyOption,
} from './types';

export type StylingGenerationTierId = 'fast' | 'studio';

export type StylingOutputViewMode = 'single' | 'three_view' | 'six_view';

export const DEFAULT_STYLING_OUTPUT_VIEW_MODE: StylingOutputViewMode = 'single';

export const THREE_VIEW_LOCKED_ASPECT_RATIO: IdentityAspectRatio = '3:2';

export const STUDIO_SHEET_LOCKED_ASPECT_RATIO: IdentityAspectRatio = THREE_VIEW_LOCKED_ASPECT_RATIO;

export const THREE_VIEW_ALLOWED_CATEGORIES = [
  'body_type',
  'makeup',
  'hair',
  'hair_colour',
  'costume',
] as const;

export const THREE_VIEW_ALLOWED_REF_SLOTS: readonly StylingRefSlot[] = ['makeup', 'hair', 'costume'];

const THREE_VIEW_ALLOWED_CATEGORY_SET = new Set<string>(THREE_VIEW_ALLOWED_CATEGORIES);
const THREE_VIEW_ALLOWED_REF_SLOT_SET = new Set<StylingRefSlot>(THREE_VIEW_ALLOWED_REF_SLOTS);

/** Checks whether a styling taxonomy category applies in three-view studio master mode. */
export function isCategoryAllowedInThreeView(categoryId: string): boolean {
  return THREE_VIEW_ALLOWED_CATEGORY_SET.has(categoryId);
}

/** Checks whether a custom reference upload slot applies in three-view studio master mode. */
export function isSlotAllowedInThreeView(slot: StylingRefSlot): boolean {
  return THREE_VIEW_ALLOWED_REF_SLOT_SET.has(slot);
}

/** Returns true when outputViewMode renders a locked 3:2 18%-gray studio reference sheet. */
export function isStudioSheetViewMode(
  mode?: StylingOutputViewMode,
): mode is 'three_view' | 'six_view' {
  return mode === 'three_view' || mode === 'six_view';
}

/** Maps an output view mode to its controlled localized label. */
export function getStylingOutputViewModeLabel(
  mode?: StylingOutputViewMode,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  if (mode === 'six_view') return isEn ? '6-View' : '六视图';
  if (mode === 'three_view') return isEn ? '3-View' : '三视图';
  return isEn ? 'Single' : '单视图';
}

/** Parses the optional `?view=` route parameter into a validated StylingOutputViewMode. */
export function parseStylingOutputViewModeParam(view?: string | null): StylingOutputViewMode {
  if (view === 'three_view') return 'three_view';
  if (view === 'six_view') return 'six_view';
  return 'single';
}

export const ONBOARDING_LIVE_SCREENSHOT_PROMPT =
  '保留人物形象一致，保持画面干净，白灰色背景' as const;

export type StylingGuideMode = 'onboarding_live_portrait';

export type OnboardingStudioGuideStep = 'pick_photo' | 'ready_to_generate';

/** Parses the optional `?guide=` route parameter into a supported studio guide mode. */
export function parseStylingGuideParam(guide?: string | null): StylingGuideMode | undefined {
  if (guide === 'onboarding_live_portrait') return 'onboarding_live_portrait';
  return undefined;
}

/** Keeps the bottom styling tray collapsed when entering via the onboarding live-portrait guide. */
export function resolveInitialStylingActiveCategory(
  guideMode?: StylingGuideMode,
): string | null {
  return guideMode === 'onboarding_live_portrait' ? null : 'preset';
}

/** Returns the initial studio prompt text for the given guide mode. */
export function resolveInitialStylingPrompt(guideMode?: StylingGuideMode): string {
  return guideMode === 'onboarding_live_portrait' ? ONBOARDING_LIVE_SCREENSHOT_PROMPT : '';
}

/** Computes the active inline guide step for the onboarding live-portrait studio flow. */
export function resolveOnboardingStudioGuideStep(input: {
  guideMode?: StylingGuideMode;
  dismissed: boolean;
  hasSubject: boolean;
  isResultMode: boolean;
  isRetouchMode: boolean;
  isGenerating: boolean;
  hasActiveCategoryTray: boolean;
}): OnboardingStudioGuideStep | null {
  if (
    input.guideMode !== 'onboarding_live_portrait' ||
    input.dismissed ||
    input.isResultMode ||
    input.isRetouchMode ||
    input.isGenerating ||
    input.hasActiveCategoryTray
  ) {
    return null;
  }
  return input.hasSubject ? 'ready_to_generate' : 'pick_photo';
}

export const STYLING_RETOUCH_CATEGORY_ID = 'retouch' as const;

export interface StylingMenuCategorySpec {
  id: 'retouch' | 'preset' | string;
  label: string;
  slot?: StylingRefSlot;
  subCategoryId?: string;
}

export interface RetouchPromptSuggestion {
  id: string;
  label: string;
  prompt: string;
}

export const RETOUCH_PROMPT_SUGGESTIONS: readonly RetouchPromptSuggestion[] = [
  {
    id: 'retouch-window-light',
    label: '自然窗光淡妆',
    prompt: '柔和自然窗光，保留真实肤质与清透日常淡妆，画面更干净',
  },
  {
    id: 'retouch-retro-film',
    label: '复古胶片人像',
    prompt: '35mm 复古胶片质感，温暖柔和侧光与细腻胶片颗粒，保留真实五官',
  },
  {
    id: 'retouch-cafe-scene',
    label: '换午后咖啡馆背景',
    prompt: '保留人物五官、发型与穿搭不变，背景换成午后暖木窗边咖啡馆，光线自然融合',
  },
];

const RETOUCH_PROMPT_SUGGESTION_LABELS_EN: Record<string, string> = {
  'retouch-window-light': 'Soft window light',
  'retouch-retro-film': '35mm retro film',
  'retouch-cafe-scene': 'Afternoon cafe',
};

export function getRetouchPromptSuggestionLabel(
  suggestion: Pick<RetouchPromptSuggestion, 'id' | 'label'>,
  locale?: AppLocale,
): string {
  if (resolveLocale(locale) === 'en') {
    return RETOUCH_PROMPT_SUGGESTION_LABELS_EN[suggestion.id] ?? suggestion.label;
  }
  return suggestion.label;
}

export type RetouchChipsLayoutMode = 'stacked' | 'horizontal' | 'hidden';

export type StylingPresetAssetKey =
  | 'starmiroChineseStyle'
  | 'starmiroHomeKnit'
  | 'starmiroKpopStage'
  | 'starmiroNightFlash'
  | 'starmiroBareClean'
  | 'starmiroCafeFilm'
  | 'starmiroJpWindow'
  | 'starmiroPolaroidDiary'
  | 'starmiroGalaVelvet'
  | 'starmiroSunsetBeach'
  | 'starmiroHkRetro'
  | 'starmiroWinterSnow'
  | 'starmiroStreetOotd'
  | 'starmiroQuietLuxury'
  | 'starmiroY2kStreet'
  | 'starmiroAsphaltStreet'
  | 'starmiroKrPortrait';

export type StylingPresetCategoryId =
  | 'live_warmup'
  | 'post_cover'
  | 'editorial_mood'
  | 'ootd_fashion'
  | 'studio_portrait';

export type StylingPresetFilterId = 'all' | StylingPresetCategoryId;

export interface StylingPresetCategorySpec {
  id: StylingPresetFilterId;
  label: string;
}

export const STYLING_PRESET_CATEGORIES: readonly StylingPresetCategorySpec[] = [
  { id: 'all', label: '全部' },
  { id: 'live_warmup', label: '开播预热' },
  { id: 'post_cover', label: '图文封面' },
  { id: 'editorial_mood', label: '氛围大片' },
  { id: 'ootd_fashion', label: '穿搭测款' },
  { id: 'studio_portrait', label: '形象肖像' },
];

const STYLING_PRESET_CATEGORY_LABELS_EN: Record<StylingPresetFilterId, string> = {
  all: 'All',
  live_warmup: 'Stream',
  post_cover: 'Covers',
  editorial_mood: 'Mood',
  ootd_fashion: 'Outfits',
  studio_portrait: 'Portrait',
};

export function getStylingPresetCategoryLabel(
  id: StylingPresetFilterId,
  locale?: AppLocale,
): string {
  if (resolveLocale(locale) === 'en') {
    return STYLING_PRESET_CATEGORY_LABELS_EN[id] ?? id;
  }
  return STYLING_PRESET_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

const STYLING_PRESET_LABELS_EN: Record<string, string> = {
  'styling-new-chinese-chic': 'New Chinese Chic',
  'styling-sweet-home-knit': 'Soft Knit Warm',
  'styling-kpop-stage': 'K-Pop Stage',
  'styling-night-flash': 'Night Flash',
  'styling-bare-clean': 'Fresh Natural',
  'styling-cafe-film': 'Cafe Film',
  'styling-jp-window': 'Soft Window',
  'styling-polaroid-diary': 'Instant Diary',
  'styling-evening-editorial': 'Evening Gala',
  'styling-sunset-coast': 'Sunset Coast',
  'styling-hk-retro': '90s HK Film',
  'styling-winter-snow': 'First Snow',
  'styling-urban-minimal': 'Minimal Street',
  'styling-quiet-luxury': 'Quiet Luxury',
  'styling-y2k-street': 'Y2K Street',
  'styling-asphalt-05x': '0.5x Asphalt',
  'styling-kr-portrait': 'Soft Portrait',
};

export function getStylingPresetLabel(
  preset: Pick<StylingPresetSpec, 'id' | 'label'>,
  locale?: AppLocale,
): string {
  if (resolveLocale(locale) === 'en') {
    return STYLING_PRESET_LABELS_EN[preset.id] ?? preset.label;
  }
  return preset.label;
}

export interface StylingRecipePromptSlots {
  makeup: string;
  hair: string;
  costume: string;
  pose: string;
  scene: string;
  style: string;
}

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

export const IDENTITY_MULTIVIEW_REALISM_ANCHOR =
  '干净纯色中性影棚漫射自然光，所有视角严格保持同一位女性的五官骨相、发际线、脸颈手统一肤色与未磨皮真实皮肤肌理，保留细微毛孔与服装织物真实褶皱，摒弃塑料磨皮、假面精修与 HDR 锐化';

const NON_PHOTOREAL_STYLE_RE =
  /油画|漫画|动漫|二次元|插画|手绘|水彩|素描|赛博|像素|3D|盲盒|黏土|粘土|皮克斯|迪士尼|卡通|雕塑|浮世绘|水墨画/i;

/** Returns true when user prompt explicitly requests a non-photorealistic artistic style. */
export function isNonPhotorealStylePrompt(prompt: string | undefined): boolean {
  return Boolean(prompt && NON_PHOTOREAL_STYLE_RE.test(prompt));
}

export const STYLING_CUSTOM_REFERENCE_SUBJECT_ANCHOR =
  '严格保留基准原片人物的真实五官、骨相与身份特征，避免被参考图中的其他人物覆盖';

export const STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES: Record<StylingRefSlot, string> = {
  hair:
    '发型严格参考所选发型参考图，仅迁移参考图的发型轮廓、长度、层次、刘海、颅顶蓬松度与卷度纹理，忽略参考图中的五官、肤色、妆容、服饰与背景，严格保持本人面部骨相与五官一致，完整替换原发型避免颈肩残留发丝',
  costume:
    '服饰仅参考服饰参考图中的服装款式、版型剪裁、配色图案、面料质感与穿搭层次，自然穿戴在基准原片人物身上；忽略该参考图中的人物五官、发型、妆容、姿势、背景环境与无关杂物，避免其他元素污染',
  accessory:
    '饰品仅提取饰品参考图中的配饰主体造型、材质色泽与佩戴位置并自然搭配在基准原片人物身上；忽略该参考图中的人物五官、发型、妆容、服装、姿势与背景环境，避免引入无关元素',
  scene:
    '场景仅参考场景参考图中的空间布局、环境陈设、建筑景物与自然环境光氛围，将基准原片人物自然融入该环境；采样场景参考图的暗部黑位、对比度与噪点基底，将附近光源的方向与环境色温自然反色晕染到人物近光侧脸颊、碎发边缘与衣领，深色衣物边缘自然沉入环境阴影，严禁人物边缘出现抠图白边或独立轮廓光；忽略该参考图中可能出现的人物、穿搭、姿势与无关前景元素，严禁带入参考图内的人物',
  style:
    '视觉风格仅参考风格参考图的色彩基调、光影层次、质感纹理与镜头氛围并应用于成片；严格忽略该参考图中的人物五官、发型、服饰、姿势、道具与具体背景内容，避免画面内容污染',
  pose:
    '姿势仅参考姿势参考图中的人物肢体动作、头肩朝向、手部姿态与重心节奏，完整套用于基准原片人物；严格忽略该参考图中的人物五官、发型、妆容、服饰、背景与光影风格，保持本人面部身份不变',
  furniture:
    '道具仅提取道具参考图中的主体家具或物件造型、材质纹理与配色，按真实比例自然融入基准原片人物画面；忽略该参考图中的人物、服装、原背景空间与其他无关杂物',
  animal:
    '动物仅提取动物参考图中的动物品种、毛色纹理与自然姿态，作为基准原片女性人物身旁的同框合拍元素自然入镜，绝不替代人物主体；忽略该参考图中的其他人物、服饰与原背景环境',
  makeup:
    '妆容严格参考所选妆容参考图，仅迁移参考图中的底妆质地、眉形毛流、眼影晕染、眼线睫毛、卧蚕提亮、腮红落位与色相、骨相修容及唇色唇质；严格保留本人原始五官骨相、发型发色、衣服穿搭、饰品与背景，忽略参考图模特的脸型五官、发型、衣物与配饰',
};

/** Returns the category-scoped anti-contamination directive for a custom slot reference image. */
export function buildCustomReferenceSlotPromptDirective(slot: StylingRefSlot): string {
  return STYLING_CUSTOM_REFERENCE_SLOT_DIRECTIVES[slot];
}

/** Returns true when a reference entry represents a system template or catalog asset rather than a user upload. */
export function isSystemTemplateReference(
  ref: StylingReferenceInput,
  mediaBaseUrl?: string,
): boolean {
  if (ref.template_id?.trim() || ref.revision?.trim() || ref.market) return true;
  const url = ref.url.trim();
  if (!url || isTrustedTemplateOrCdnUrl(url, mediaBaseUrl) || url.includes('/influencer/options/')) {
    return true;
  }
  return false;
}

/** Accepts either user-uploaded references or pinned CN public catalog AssetRef entries. */
export function isVisualReferenceAccepted(ref: StylingReferenceInput | undefined): boolean {
  if (!ref) return false;
  return !isSystemTemplateReference(ref) || isPinnedPublicStyleReference(ref);
}

function isCustomReferenceSlot(
  slot: StylingRefSlot,
  customUploadSlots?: StylingCustomUploadMap,
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>,
): boolean {
  if (customUploadSlots?.[slot]) return true;
  return isVisualReferenceAccepted(references?.[slot]);
}

export interface StylingPresetSpec {
  id: string;
  label: string;
  category: StylingPresetCategoryId;
  scenario: 'short_video' | 'graphic_post' | 'both';
  summaryZh: string;
  previewAssetKey: StylingPresetAssetKey;
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  promptSlots: StylingRecipePromptSlots;
}

export interface StylingTierOptionSpec {
  id: StylingGenerationTierId;
  label: string;
  modelId: string;
  modelVersion?: IdentityModelVersion;
  resolution: IdentityResolution;
}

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

export const STYLING_REF_SLOTS: readonly StylingRefSlot[] = [
  'makeup',
  'hair',
  'costume',
  'accessory',
  'scene',
  'style',
  'pose',
  'furniture',
  'animal',
];

export const DEFAULT_STYLING_ASPECT_RATIO: IdentityAspectRatio = 'auto';

export const STYLING_ASPECT_RATIOS: readonly { value: IdentityAspectRatio; label: string }[] = [
  { value: 'auto', label: '自动' },
  { value: '1:1', label: '1:1' },
  { value: '3:4', label: '3:4' },
  { value: '4:3', label: '4:3' },
  { value: '9:16', label: '9:16' },
  { value: '16:9', label: '16:9' },
  { value: '2:3', label: '2:3' },
  { value: '3:2', label: '3:2' },
  { value: '4:5', label: '4:5' },
  { value: '5:4', label: '5:4' },
  { value: '21:9', label: '21:9' },
];

const VALID_IDENTITY_ASPECT_RATIO_SET = new Set<string>(
  STYLING_ASPECT_RATIOS.map((item) => item.value),
);

/** Checks whether a value is a supported styling aspect ratio (`auto` or 10 explicit ratios). */
export function isValidIdentityAspectRatio(val: unknown): val is IdentityAspectRatio {
  return typeof val === 'string' && VALID_IDENTITY_ASPECT_RATIO_SET.has(val.trim());
}

/** Formats an aspect ratio token for UI pills and accessibility labels (`auto` -> `自动` / `Auto`). */
export function formatStylingAspectRatioLabel(
  ratio: IdentityAspectRatio,
  locale?: AppLocale,
): string {
  return ratio === 'auto' ? (resolveLocale(locale) === 'en' ? 'Auto' : '自动') : ratio;
}

/** Computes optical icon box dimensions inside the aspect ratio tile grid. */
export function computeAspectRatioIconSize(
  ratio: Exclude<IdentityAspectRatio, 'auto'>,
  opts?: { targetArea?: number; maxWidth?: number; maxHeight?: number; minSide?: number },
): { width: number; height: number } {
  const targetArea = opts?.targetArea ?? 210;
  const maxWidth = opts?.maxWidth ?? 22;
  const maxHeight = opts?.maxHeight ?? 18;
  const minSide = opts?.minSide ?? 8;
  const [wStr, hStr] = ratio.split(':');
  const wPart = Number(wStr);
  const hPart = Number(hStr);
  const r = Number.isFinite(wPart) && Number.isFinite(hPart) && wPart > 0 && hPart > 0 ? wPart / hPart : 1;

  let w = Math.sqrt(targetArea * r);
  let h = Math.sqrt(targetArea / r);
  const scale = Math.min(1, maxWidth / w, maxHeight / h);
  w *= scale;
  h *= scale;

  const snap = (v: number) => Math.max(minSide, Math.round(v * 2) / 2);
  return {
    width: snap(w),
    height: snap(h),
  };
}

export interface StylingCloudSubcategorySpec {
  id: string;
  label: string;
}

export const DEFAULT_STYLING_CLOUD_SUBCATEGORY: Readonly<Partial<Record<StylingRefSlot, string>>> = {
  costume: 'modern',
};

export const STYLING_CLOUD_SUBCATEGORY_FILTERS: Readonly<
  Partial<Record<StylingRefSlot, readonly StylingCloudSubcategorySpec[]>>
> = {
  makeup: [
    { id: 'all', label: '全部' },
    { id: 'bare_daily', label: '清透伪素颜' },
    { id: 'live_camera', label: '直播上镜' },
    { id: 'mood_editorial', label: '氛围气质' },
    { id: 'stage_glam', label: '舞台辣妹' },
    { id: 'chinese_heritage', label: '国风古韵' },
  ],
  costume: [
    { id: 'modern', label: '现代日常' },
    { id: 'all', label: '全部' },
    { id: 'formal', label: '正装礼服' },
    { id: 'chinese', label: '中式国风' },
    { id: 'sport', label: '运动休闲' },
    { id: 'lounge', label: '居家' },
  ],
  accessory: [
    { id: 'all', label: '全部' },
    { id: 'earring', label: '耳饰' },
    { id: 'necklace', label: '项链' },
    { id: 'choker', label: '颈链' },
    { id: 'chinese_jewelry', label: '新中式' },
  ],
  scene: [
    { id: 'all', label: '全部' },
    { id: 'city', label: '城市街景' },
    { id: 'indoor', label: '生活室内' },
    { id: 'nature', label: '自然山水' },
    { id: 'leisure', label: '休闲娱乐' },
    { id: 'travel', label: '出行车载' },
    { id: 'workplace', label: '商务办公' },
  ],
  pose: [
    { id: 'all', label: '全部' },
    { id: 'standing', label: '站姿' },
    { id: 'sitting', label: '坐姿' },
    { id: 'gesture', label: '手势' },
    { id: 'leaning', label: '倚靠' },
    { id: 'kneeling', label: '跪姿' },
    { id: 'lying', label: '躺姿' },
    { id: 'squatting', label: '蹲姿' },
  ],
  style: [
    { id: 'all', label: '全部' },
    { id: 'portrait_light', label: '人像光' },
    { id: 'window_light', label: '窗光' },
    { id: 'time_of_day', label: '时段光' },
    { id: 'ambient_light', label: '环境光' },
    { id: 'cinematic', label: '电影感' },
  ],
  furniture: [
    { id: 'all', label: '全部' },
    { id: 'cafe_floral', label: '饮品花艺' },
    { id: 'retro_lifestyle', label: '复古生活' },
    { id: 'streamer_bedroom', label: '居家美妆' },
    { id: 'studio_seating_ootd', label: '坐具棚拍' },
    { id: 'talent_new_chinese', label: '才艺国风' },
    { id: 'chinese_furn', label: '中式家具' },
  ],
  animal: [
    { id: 'all', label: '全部' },
    { id: 'cat', label: '猫咪' },
    { id: 'dog', label: '狗狗' },
    { id: 'small_pet', label: '小宠' },
    { id: 'horse', label: '骏马' },
    { id: 'wildlife', label: '萌宠' },
  ],
};

export interface StylingCloudArtStyle {
  key: string;
  assetId: string;
  title: string;
  description: string;
  imageUrl: string;
  subCategory?: string;
}

export const NON_PHOTOREAL_ART_STYLE_SUBCATEGORIES = new Set<string>([
  'anime_illustration',
  'traditional_art',
  'stylized_3d',
]);

export const STYLING_STYLIZED_IDENTITY_ANCHOR =
  '保留基准原片女性人物的核心五官特征、脸型轮廓与个人辨识度，将其自然转译为目标画风呈现';

export const STYLING_ART_STYLE_SUBCATEGORY_FILTERS: readonly StylingCloudSubcategorySpec[] = [
  { id: 'all', label: '全部' },
  { id: 'film_retro', label: '胶片复古' },
  { id: 'editorial_photo', label: '质感摄影' },
  { id: 'anime_illustration', label: '二次元插画' },
  { id: 'traditional_art', label: '艺术绘画' },
  { id: 'stylized_3d', label: '3D 潮玩' },
];

export const STYLING_MENU_CATEGORIES: readonly StylingMenuCategorySpec[] = [
  { id: 'retouch', label: 'AI 修图' },
  { id: 'preset', label: '套装' },
  { id: 'makeup', label: '妆容', slot: 'makeup' },
  { id: 'hair', label: '发型', slot: 'hair', subCategoryId: 'hair_colour' },
  { id: 'costume', label: '服饰', slot: 'costume' },
  { id: 'accessory', label: '饰品', slot: 'accessory' },
  { id: 'scene', label: '场景', slot: 'scene' },
  { id: 'lighting', label: '光影', slot: 'style' },
  { id: 'style', label: '风格' },
  { id: 'pose', label: '姿势', slot: 'pose' },
  { id: 'body_type', label: '身形' },
  { id: 'furniture', label: '道具', slot: 'furniture' },
  { id: 'animal', label: '动物', slot: 'animal' },
];

export const STYLING_CATEGORY_LABELS_ZH: Record<string, string> = {
  retouch: 'AI 修图',
  preset: '套装',
  body_type: '身形',
  makeup: '妆容',
  hair: '发型',
  hair_colour: '发色',
  accessory: '饰品',
  costume: '服饰',
  pose: '姿势',
  scene: '场景',
  lighting: '光影',
  style: '风格',
  furniture: '道具',
  animal: '动物',
};

const STYLING_CATEGORY_LABELS_EN: Record<string, string> = {
  retouch: 'AI Retouch',
  preset: 'Looks',
  body_type: 'Build',
  makeup: 'Makeup',
  hair: 'Hair',
  hair_colour: 'Hair Color',
  accessory: 'Jewelry',
  costume: 'Outfit',
  pose: 'Pose',
  scene: 'Scene',
  lighting: 'Lighting',
  style: 'Style',
  furniture: 'Props',
  animal: 'Companion',
};

const STYLING_SUBCATEGORY_LABELS_EN: Record<string, string> = {
  all: 'All',
  bare_daily: 'Natural',
  live_camera: 'On-Cam',
  mood_editorial: 'Editorial',
  stage_glam: 'Stage',
  chinese_heritage: 'Guofeng',
  modern: 'Modern',
  formal: 'Formal',
  chinese: 'Chinese',
  sport: 'Sport',
  lounge: 'Lounge',
  earring: 'Earrings',
  necklace: 'Necklace',
  choker: 'Choker',
  chinese_jewelry: 'Classic',
  city: 'City',
  indoor: 'Indoor',
  nature: 'Nature',
  leisure: 'Leisure',
  travel: 'Travel',
  workplace: 'Office',
  standing: 'Stand',
  sitting: 'Sit',
  gesture: 'Hands',
  leaning: 'Lean',
  kneeling: 'Kneel',
  lying: 'Recline',
  squatting: 'Crouch',
  portrait_light: 'Portrait',
  window_light: 'Window',
  time_of_day: 'Golden',
  ambient_light: 'Ambient',
  cinematic: 'Cinema',
  cafe_floral: 'Cafe',
  retro_lifestyle: 'Vintage',
  streamer_bedroom: 'Vanity',
  studio_seating_ootd: 'Seating',
  talent_new_chinese: 'Classic',
  chinese_furn: 'Oriental',
  cat: 'Cats',
  dog: 'Dogs',
  small_pet: 'Small',
  horse: 'Horse',
  wildlife: 'Wild',
  film_retro: 'Film',
  editorial_photo: 'Editorial',
  anime_illustration: 'Anime',
  traditional_art: 'Painting',
  stylized_3d: '3D Toy',
};

export function getStylingSubcategoryLabel(
  spec: Pick<StylingCloudSubcategorySpec, 'id' | 'label'>,
  locale?: AppLocale,
): string {
  if (resolveLocale(locale) === 'en') {
    return STYLING_SUBCATEGORY_LABELS_EN[spec.id] ?? spec.label;
  }
  return spec.label;
}

export function getStylingMenuCategories(locale?: AppLocale): readonly StylingMenuCategorySpec[] {
  if (resolveLocale(locale) !== 'en') return STYLING_MENU_CATEGORIES;
  return STYLING_MENU_CATEGORIES.map((item) => ({
    ...item,
    label: STYLING_CATEGORY_LABELS_EN[item.id] ?? item.label,
  }));
}

export const STYLING_OPTION_LABELS_ZH: Record<string, string> = {
  // body_type
  slim: '纤细轻盈',
  athletic: '健康紧致',
  muscular: '力量线条',
  curvy: '丰盈曲线',
  tall_slender: '高挑超模',
  petite: '娇小灵动',
  // makeup
  ...FEMALE_MAKEUP_LABELS_ZH,
  // hair
  ...FEMALE_HAIRSTYLE_LABELS_ZH,
  // hair_colour
  hc_black: '曜石黑',
  hc_darkbrown: '深黑茶',
  hc_chestnut: '暖栗棕',
  hc_caramel: '焦糖棕',
  hc_blonde: '蜂蜜金',
  hc_platinum: '铂金',
  hc_rosegold: '玫瑰金',
  hc_burgundy: '波尔多红',
  hc_red: '枫叶红',
  hc_silver: '银灰',
  hc_lilac: '烟熏紫',
  hc_midnightblue: '午夜蓝',
  // accessory
  sunglasses: '金属墨镜',
  minimal_earrings: '极简耳饰',
  beret_hat: '羊毛贝雷帽',
  leather_bag: '质感斜挎包',
  silk_scarf: '真丝丝巾',
  hair_clip: '古典发簪',
  vintage_camera: '胶片相机',
  layered_necklace: '叠戴项链',
  // costume
  smart_casual: '松弛针织',
  minimal_office: '利落西装',
  french_chic: '沙色风衣',
  streetwear: '机能潮搭',
  new_chinese: '新中式盘扣',
  chinese_classic: '古典刺绣汉服',
  evening_gown: '深宵丝绒礼服',
  sporty_athleisure: '运动休闲',
  vintage_denim: '复古丹宁',
  // pose
  relaxed_stand: '松弛站姿',
  editorial_lean: '微侧大片感',
  walking_candid: '自然行进',
  seated_poise: '靠坐松弛感',
  over_shoulder: '回眸侧望',
  hand_on_chin: '托腮近景',
  // scene
  clean_studio: '日光纯底棚',
  sunlit_cafe: '暖木咖啡窗',
  city_street: '暮色都市街',
  garden_courtyard: '青瓦竹影庭',
  art_gallery: '极简美术馆',
  golden_beach: '落日海岸线',
  // style
  natural_light: '自然日光',
  window_soft: '北窗柔光',
  golden_backlight: '黄金逆光',
  warm_ambient: '暖调氛围光',
  teal_amber_cinema: '青橙电影光',
  neon_party: '霓虹派对光',
  natural_photo: '原相机纪实',
  magazine_editorial: '杂志棚拍光',
  film_35mm: '35mm 胶片',
  korean_soft: '韩系通透光',
  cinematic_moody: '电影伦勃朗',
  high_key_fashion: '高调时装片',
  // furniture
  ming_armchair: '明式圈椅',
  accent_armchair: '单人布艺椅',
  rattan_chair: '天然藤编椅',
  marble_table: '大理石圆桌',
  oak_dining_chair: '橡木餐椅',
  step_ladder: '木质摄影梯',
  ...FEMALE_PROP_LABELS_ZH,
  // animal (female portrait co-photo companions)
  sitting_cat: '乖巧坐猫',
  companion_dog: '温顺小狗',
  standing_rabbit: '蓬松小兔',
  standing_horse: '优雅骏马',
  deer_standing: '林间梅花鹿',
  sitting_fox: '灵动红狐',
};

export const FALLBACK_STYLING_TAXONOMY: StylingTaxonomyData = {
  version: 2,
  aspect_ratios: STYLING_ASPECT_RATIOS.map((r) => r.value),
  framings: [
    { id: 'closeup', label_en: 'Close-up' },
    { id: 'half_body', label_en: 'Half body' },
    { id: 'full_body', label_en: 'Full body' },
  ],
  category_priority: [
    'body_type',
    'makeup',
    'hair',
    'hair_colour',
    'accessory',
    'costume',
    'pose',
    'scene',
    'style',
    'furniture',
    'animal',
  ],
  categories: [
    {
      id: 'body_type',
      label_en: 'Build',
      kind: 'media',
      max: 1,
      default_open: true,
      options: [
        { id: 'slim', label_en: 'Slim', imageUrl: 'https://files.omnimux.ai/influencer/options/14004bb552d183e1.webp' },
        { id: 'athletic', label_en: 'Athletic', imageUrl: 'https://files.omnimux.ai/influencer/options/4d7f145aa265af04.webp' },
        { id: 'muscular', label_en: 'Muscular', imageUrl: 'https://files.omnimux.ai/influencer/options/29da01a9f2dec63e.webp' },
        { id: 'curvy', label_en: 'Curvy', imageUrl: 'https://files.omnimux.ai/influencer/options/194a1e76a6e515fc.webp' },
        { id: 'tall_slender', label_en: 'Tall', imageUrl: 'https://files.omnimux.ai/influencer/options/3c3253e73a3dd369.webp' },
        { id: 'petite', label_en: 'Petite', imageUrl: 'https://files.omnimux.ai/influencer/options/7acbd352164ca06d.webp' },
      ],
    },
    {
      id: 'makeup',
      label_en: 'Makeup',
      kind: 'media',
      max: 1,
      default_open: true,
      template_slot: 'makeup',
      options: [...FEMALE_MAKEUP_TAXONOMY_OPTIONS],
    },
    {
      id: 'hair',
      label_en: 'Hairstyle',
      kind: 'media',
      max: 1,
      default_open: false,
      template_slot: 'hair',
      options: [...FEMALE_HAIRSTYLE_CORE_TAXONOMY_OPTIONS],
    },
    {
      id: 'hair_colour',
      label_en: 'Hair Color',
      kind: 'color',
      max: 1,
      default_open: false,
      options: [
        { id: 'hc_black', label_en: 'Jet black', swatch: '#151515' },
        { id: 'hc_darkbrown', label_en: 'Dark brown', swatch: '#39281f' },
        { id: 'hc_chestnut', label_en: 'Chestnut', swatch: '#794a33' },
        { id: 'hc_caramel', label_en: 'Caramel brown', swatch: '#a66c3d' },
        { id: 'hc_blonde', label_en: 'Blonde', swatch: '#d9b774' },
        { id: 'hc_platinum', label_en: 'Platinum', swatch: '#e4d9bc' },
        { id: 'hc_rosegold', label_en: 'Rose gold', swatch: '#c28d84' },
        { id: 'hc_burgundy', label_en: 'Burgundy', swatch: '#713747' },
        { id: 'hc_red', label_en: 'Red', swatch: '#b43636' },
        { id: 'hc_silver', label_en: 'Silver', swatch: '#bcc1c8' },
        { id: 'hc_lilac', label_en: 'Lilac', swatch: '#b0a0ce' },
        { id: 'hc_midnightblue', label_en: 'Midnight blue', swatch: '#263c60' },
      ],
    },
    {
      id: 'accessory',
      label_en: 'Accessories',
      kind: 'media',
      max: 3,
      default_open: false,
      template_slot: 'accessory',
      options: [
        { id: 'sunglasses', label_en: 'Sunglasses', imageUrl: 'https://files.omnimux.ai/influencer/options/544390f109b8405d.webp' },
        { id: 'minimal_earrings', label_en: 'Minimal earrings', imageUrl: 'https://files.omnimux.ai/influencer/options/9112b7820d23f83c.webp' },
        { id: 'beret_hat', label_en: 'Beret', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C407_front.webp' },
        { id: 'leather_bag', label_en: 'Crossbody bag', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C447_front.webp' },
        { id: 'silk_scarf', label_en: 'Silk scarf', imageUrl: '/api/reference-templates/accessory-silk-scarf/asset/default' },
        { id: 'hair_clip', label_en: 'Hair clip', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C422_front.webp' },
        { id: 'vintage_camera', label_en: 'Film camera', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/prop/grey/w900/prop_T027_front.webp' },
        { id: 'layered_necklace', label_en: 'Necklace', imageUrl: 'https://files.omnimux.ai/influencer/options/9cec8e40c9fe7f8d.webp' },
      ],
    },
    {
      id: 'costume',
      label_en: 'Outfit',
      kind: 'media',
      max: 1,
      default_open: false,
      template_slot: 'costume',
      options: [
        { id: 'smart_casual', label_en: 'Smart casual', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C127_front.webp' },
        { id: 'minimal_office', label_en: 'Tailored office', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C129_front.webp' },
        { id: 'french_chic', label_en: 'French trench', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C125_front.webp' },
        { id: 'streetwear', label_en: 'Urban street', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C120_front.webp' },
        { id: 'new_chinese', label_en: 'New Chinese', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C218_front.webp' },
        { id: 'chinese_classic', label_en: 'Chinese classic', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C030_front.webp' },
        { id: 'evening_gown', label_en: 'Evening glam', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C207_front.webp' },
        { id: 'sporty_athleisure', label_en: 'Athleisure', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C225_front.webp' },
        { id: 'vintage_denim', label_en: 'Vintage denim', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/costume/grey/w900/costume_C115_front.webp' },
      ],
    },
    {
      id: 'pose',
      label_en: 'Pose',
      kind: 'media',
      max: 1,
      default_open: false,
      template_slot: 'pose',
      options: [
        { id: 'relaxed_stand', label_en: 'Relaxed stance', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/clay/w900/std_P015_front.webp' },
        { id: 'editorial_lean', label_en: 'Editorial lean', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/clay/w900/std_P018_front.webp' },
        { id: 'walking_candid', label_en: 'Candid stride', imageUrl: '/api/reference-templates/pose-editorial-walk/asset/mannequin' },
        { id: 'seated_poise', label_en: 'Seated poise', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/clay/w900/std_P002_front.webp' },
        { id: 'over_shoulder', label_en: 'Over shoulder', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/clay/w900/std_P017_front.webp' },
        { id: 'hand_on_chin', label_en: 'Chin rest', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/clay/w900/std_P012_front.webp' },
      ],
    },
    {
      id: 'scene',
      label_en: 'Scene',
      kind: 'media',
      max: 1,
      default_open: false,
      template_slot: 'scene',
      options: [
        { id: 'clean_studio', label_en: 'Daylight studio', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/scene/plain/w900/scene_E063_below.webp' },
        { id: 'sunlit_cafe', label_en: 'Warm cafe', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/scene/plain/w900/scene_E008_eye.webp' },
        { id: 'city_street', label_en: 'Dusk street', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/scene/plain/w900/scene_E007_eye.webp' },
        { id: 'garden_courtyard', label_en: 'Courtyard', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/scene/plain/w900/scene_E050_eye.webp' },
        { id: 'art_gallery', label_en: 'Art gallery', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/scene/plain/w900/scene_E012_eye.webp' },
        { id: 'golden_beach', label_en: 'Golden coast', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/scene/plain/w900/scene_E039_above.webp' },
      ],
    },
    {
      id: 'lighting',
      label_en: 'Lighting',
      kind: 'media',
      max: 1,
      default_open: false,
      template_slot: 'style',
      options: [
        { id: 'natural_light', label_en: 'Natural light' },
        { id: 'window_soft', label_en: 'Window soft' },
        { id: 'golden_backlight', label_en: 'Golden backlight' },
        { id: 'warm_ambient', label_en: 'Warm ambient' },
        { id: 'teal_amber_cinema', label_en: 'Teal & amber' },
        { id: 'neon_party', label_en: 'Neon party' },
      ],
    },
    {
      id: 'style',
      label_en: 'Visual style',
      kind: 'media',
      max: 1,
      default_open: false,
      template_slot: 'style',
      options: [
        { id: 'natural_photo', label_en: 'Natural photo', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/light/plain/w900/light_L013_front.webp' },
        { id: 'magazine_editorial', label_en: 'Editorial look', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/light/plain/w900/light_L036_front.webp' },
        { id: 'film_35mm', label_en: '35mm film', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/light/plain/w900/light_L048_front.webp' },
        { id: 'korean_soft', label_en: 'Soft glow', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/light/plain/w900/light_L016_front.webp' },
        { id: 'cinematic_moody', label_en: 'Cinematic tone', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/light/plain/w900/light_L038_front.webp' },
        { id: 'high_key_fashion', label_en: 'High-key studio', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/light/plain/w900/light_L045_front.webp' },
      ],
    },
    {
      id: 'furniture',
      label_en: 'Furniture',
      kind: 'media',
      max: 1,
      default_open: false,
      template_slot: 'furniture',
      options: [...FEMALE_PROP_TAXONOMY_OPTIONS],
    },
    {
      id: 'animal',
      label_en: 'Animals',
      kind: 'media',
      max: 1,
      default_open: false,
      template_slot: 'animal',
      options: [
        { id: 'sitting_cat', label_en: 'Sitting cat', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/animal/plain/w900/animal_A001_front.webp' },
        { id: 'companion_dog', label_en: 'Companion dog', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/animal/plain/w900/animal_A004_front.webp' },
        { id: 'standing_rabbit', label_en: 'Rabbit', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/animal/plain/w900/animal_A007_front.webp' },
        { id: 'standing_horse', label_en: 'Horse', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/animal/plain/w900/animal_A080_front.webp' },
        { id: 'deer_standing', label_en: 'Deer', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/animal/plain/w900/animal_A096_front.webp' },
        { id: 'sitting_fox', label_en: 'Fox', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/animal/plain/w900/animal_A097_front.webp' },
      ],
    },
  ],
};

export const STYLING_PRESETS: readonly StylingPresetSpec[] = [
  {
    id: 'styling-new-chinese-chic',
    label: '清冷新中式',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '35mm 胶片中式院落实拍，未磨皮真实肤质与哑光豆沙唇纹，低挽黑发碎发配素雅玉簪，藕粉提花立领盘扣上衣配阴天青砖庭院竹影',
    previewAssetKey: 'starmiroChineseStyle',
    selection: {
      makeup: ['soft_glam'],
      hair: ['low_bun'],
      hair_colour: ['hc_black'],
      costume: ['new_chinese'],
      accessory: ['hair_clip'],
      pose: ['relaxed_stand'],
      scene: ['garden_courtyard'],
      style: ['magazine_editorial'],
    },
    references: {},
    promptSlots: {
      makeup: '东亚清冷淡妆，保留未磨皮的年轻真实肤质、鼻梁与面中可见细微毛孔、自然眼下纹路及低饱和哑光豆沙唇真实唇纹，绝无过度美颜或蜡像光泽',
      hair: '乌黑发丝自然低挽发髻，额前与鬓角散落几缕真实风吹碎发，发间斜插素雅浅绿玉簪',
      costume: '浅藕粉暗花提花真丝中式立领盘扣上衣，呈现真实丝麻织物纹理、手工盘扣结体与衣袖自然弯折褶皱',
      pose: '朋友视角微偏心抓拍，侧身倚立深色木廊柱旁视线略偏离镜头，单手轻触廊柱木面，神态松弛带自然非对称感，无僵硬摆拍',
      scene: '阴天微湿青石板与深木雕花檐廊的中式老庭院，背景呈 35mm f/2.8 适度景深，屋瓦、石阶水迹与摇曳绿竹实景轮廓清晰可辨',
      style: '35mm 柯达胶片实拍人像（f/2.8），单侧阴天柔和漫射自然光在面部形成清晰暗部过渡，画面保留细腻胶片颗粒与暗部质感，拒绝影楼补光',
    },
  },
  {
    id: 'styling-sweet-home-knit',
    label: '纯欲居家暖光',
    category: 'live_warmup',
    scenario: 'short_video',
    summaryZh: '夜间 iPhone 后置原相机卧室抓拍，真实年轻肤质与细微毛孔，微乱黑茶碎发配奶油露肩针织毛衣褶皱，亚麻床榻暖调台灯生活感',
    previewAssetKey: 'starmiroHomeKnit',
    selection: {
      makeup: ['soft_glam'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['smart_casual'],
      pose: ['hand_on_chin'],
      scene: ['clean_studio'],
      style: ['korean_soft'],
    },
    references: {},
    promptSlots: {
      makeup: '居家真实感淡妆，保留未经磨皮的面部真实肤质、鼻翼与苹果肌细微毛孔、T 区自然皮脂微光与脸颊柔和红晕，自然唇纹配淡雅裸粉唇',
      hair: '深黑茶微卷长发松散披落肩前，头顶绒毛与贴颊几缕碎发真实不刻意，自然垂落修饰下颌线',
      costume: '奶白色偏一字露肩细绒毛衣，清晰可见蓬松毛海绒纤维纹理与肘部自然堆积褶皱，质感温暖真实',
      pose: '手机 26mm 朋友视角微俯拍居家聊天抓拍，斜靠揉皱亚麻床品上微侧倾身看镜头带松弛浅笑，单手自然平放床面枕旁，绝不做比心等僵硬手势',
      scene: '日常居家公寓卧室环境，普通哑光墙面、揉皱的亚麻被枕与棉质窗帘褶皱，以及暖木床头柜上的陶瓷杯与叠放书籍在 26mm 手机大景深中柔和可辨，彻底摒弃精装样板间空旷感',
      style: 'iPhone 后置 26mm 原相机夜间直出（f/2.2），床头暖黄钨丝台灯单侧照明将暖色温自然反色晕染到近光发丝与针织衣领，远侧脸颊与墙面自然落入柔和阴影，保留全图一致的室内暗部 CMOS 噪点',
    },
  },
  {
    id: 'styling-kpop-stage',
    label: '女团打歌舞台',
    category: 'live_warmup',
    scenario: 'short_video',
    summaryZh: '35mm 后台侧台手持直拍，真实肤质微毛孔与微汗光泽，微乱碎发高马尾配白色短打歌服、耳返线与金属链，演出灯架杂物实景',
    previewAssetKey: 'starmiroKpopStage',
    selection: {
      makeup: ['cool_smoky'],
      hair: ['high_ponytail'],
      hair_colour: ['hc_darkbrown'],
      costume: ['sporty_athleisure'],
      pose: ['editorial_lean'],
      style: ['high_key_fashion'],
    },
    references: {},
    promptSlots: {
      makeup: '演出后台实拍女团眼妆，锐利眼线与清晰上眼睑褶皱下保留未磨皮真实皮肤微纹理与细微毛孔，T 区带轻微热感微光与珊瑚红自然唇纹口红',
      hair: '高扎深棕长马尾，鬓角与额前因走动留有真实碎发与微汗发丝贴颊细节',
      costume: '挺括白色修身短款舞台上衣配白色百褶短裙、黑皮带、银色腰链及腰间真实黑耳返接收器与肩侧耳返线，呈现立体布料车线与褶皱',
      pose: '舞台侧幕候场步行中途微停转身看镜头，双臂自然垂落或单手轻触腰链，肩线松弛真实无摆拍感，袖摆与发尾带极轻微抓拍动态',
      scene: '真实live演出后台侧台环境，可见金属桁架灯柱、捆扎线缆、音响音箱与黑色航空设备箱（f/2.8 中等景深）',
      style: '35mm 相机侧台高感光纪实抓拍，头顶单向演出追光灯混合后台暗环境光形成真实明暗反差，画面带轻微高ISO颗粒感与胶片锐度，绝无假面柔光',
    },
  },
  {
    id: 'styling-night-flash',
    label: '微醺夜色闪拍',
    category: 'live_warmup',
    scenario: 'short_video',
    summaryZh: '28mm 夜间便利店街头直闪抓拍，真实直闪鼻梁反光与细微毛孔，单手轻撩耳后碎发配黑色露肩针织，暗砖墙硬阴影与街灯车尾灯',
    previewAssetKey: 'starmiroNightFlash',
    selection: {
      makeup: ['soft_glam'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['evening_gown'],
      pose: ['relaxed_stand'],
      scene: ['city_street'],
      style: ['cinematic_moody'],
    },
    references: {},
    promptSlots: {
      makeup: '夜拍轻熟自然淡妆，机顶闪光下鼻尖与额中呈现真实高光反光而两颊偏哑光，保留鼻周毛孔、眼下自然肌理与浆果玫瑰口红真实唇纹',
      hair: '深棕微卷长发随夜风微散，发丝在机顶硬直闪下映出清晰高光与头顶细碎绒毛',
      costume: '简洁黑色罗纹针织斜露肩修身上衣配黑色细肩带小斜挎包与银色小圆环耳饰，显露出真实针织罗纹肌理与受力褶皱',
      pose: '夜间马路牙子漫步中途微回头抓拍，单手轻抬将散落发丝拨向耳后，另一侧手臂自然垂下画面外不额外入境，眼神放松略带不经意感',
      scene: '真实夜间城市街道便利店旁与风化水泥路沿，玻璃窗内货架暖光透出并映出微弱反射，身后深灰瓷砖墙面留有一道清晰的直闪硬投影，远处夜街结构轮廓柔和可辨且无人工虚化光球或杂乱人群',
      style: '28mm 消费级口袋机与手机机顶硬直闪实拍（f/4），人物面部直闪通亮并与暗沉夜色形成强自然衰减对比，发丝与黑色针织边缘自然吃进夜色阴影无独立白边，全图共享一致高感光颗粒与暗部黑位',
    },
  },
  {
    id: 'styling-bare-clean',
    label: '白开水伪素颜',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: 'iPhone 26mm 窗边原相机直出，素颜微毛孔、下颌细绒毛与自然唇纹，微乱黑茶碎发拨至耳后，水洗白亚麻衬衫配阴天窗景',
    previewAssetKey: 'starmiroBareClean',
    selection: {
      makeup: ['no_makeup'],
      hair: ['sleek_straight'],
      hair_colour: ['hc_darkbrown'],
      costume: ['smart_casual'],
      pose: ['relaxed_stand'],
      scene: ['clean_studio'],
      style: ['natural_photo'],
    },
    references: {},
    promptSlots: {
      makeup: '近似纯素颜的真实裸感皮肤，绝不磨皮遮瑕，鼻梁与内颊可见细微毛孔、下颌极细绒毛、T 区极轻微皮脂微光与干爽双颊，自然淡粉色唇部带真实竖向唇纹',
      hair: '深棕长微卷发自然披散，额角与耳侧保留散落碎发及头顶细碎绒毛，随手质感真切',
      costume: '微带日常折痕的水洗米白纯棉亚麻纽扣衬衫，清晰呈现棉麻粗纺肌理、自然挽起的袖口与衣领皱褶',
      pose: '好友近景 Live 图随手抓拍，身体微偏坐于窗边正用单手把一缕碎发轻轻别到耳后，视线自然轻落镜头带细微非对称放松神态',
      scene: '日常明亮室内单面素纱玻璃窗边，窗台放一只玻璃半杯水与木质椅背在 f/2.2 真实景深下清晰可辨，墙面为普通哑光灰白乳胶漆',
      style: 'iPhone 后置 26mm 主摄自然窗光原图直出（IMG 实拍质感），左侧单向阴天漫射窗光让右颊自然过渡柔和暗部，轻微暗部数码噪点与零美颜磨皮',
    },
  },
  {
    id: 'styling-cafe-film',
    label: '午后咖啡胶片',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: '咖啡馆木框窗边实拍，真实肌理与微孔，杂乱碎发配燕麦麻花毛衣，前景冰美式水珠与窗外微过曝街景，无多余食客',
    previewAssetKey: 'starmiroCafeFilm',
    selection: {
      makeup: ['no_makeup'],
      hair: ['soft_waves'],
      costume: ['smart_casual'],
      pose: ['seated_poise'],
      scene: ['sunlit_cafe'],
      style: ['film_35mm'],
    },
    references: {},
    promptSlots: {
      makeup: '午后自然光下未磨皮年轻淡妆，面中及鼻周保留真实细微毛孔、双颊微暖气色、眼下轻微自然肌理与半哑光奶茶粉唇真实唇纹',
      hair: '深棕大波浪长发略显随意，几缕碎发贴在肩颈，斜射阳光照亮发丝表面真实绒毛',
      costume: '燕麦米色圆领粗棒针罗纹羊毛衫，清晰呈现毛衣针织纱线纹理、微起球感与手臂弯曲处的真实衣袖折痕',
      pose: '白天朋友坐对面交谈中用手机随手按下的抓拍瞬间，坐姿微偏靠旧木桌旁，视线望向桌对面或窗侧露自然浅笑，绝非摆拍',
      scene: '真实木框玻璃窗旁旧咖啡馆餐桌，画面底角带入半杯透明塑料杯装冰美式（可见冰块与杯壁冷凝水珠）、磨损划痕木纹桌面、扣放手机与折起餐巾纸；窗外晴朗东亚街景与绿树因室内优先保人脸测光自然轻微过曝发白，窗框与木椅轮廓柔和可辨且无多余人群',
      style: '28mm 手机主摄与 35mm 胶片质感实拍，单侧午后自然窗光柔和照亮近窗脸颊与发丝碎毛，远侧顺滑落入暖暗室内阴影，全图共享一致的细腻数码颗粒与暗部黑位',
    },
  },
  {
    id: 'styling-jp-window',
    label: '日系氧气窗光',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: '50mm 日系富士胶片清晨窗光特写，可见细微毛孔与发际绒毛，零散刘海碎发配米杏粗针织毛衣，铝合金旧磨砂窗框与真实微冷暗部过渡',
    previewAssetKey: 'starmiroJpWindow',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['wolf_cut'],
      hair_colour: ['hc_darkbrown'],
      costume: ['smart_casual'],
      scene: ['clean_studio'],
      style: ['korean_soft'],
    },
    references: {},
    promptSlots: {
      makeup: '日系清晨低彩度素淡自然妆，不遮盖鼻尖细微毛孔与轻微眼下自然折痕，下颌边缘柔细绒毛在冷天光下隐约可见，哑光蜜桃淡唇呈现真实唇纹',
      hair: '自然轻碎空气刘海配深棕层次微卷长发，发顶微蓬松带日常碎毛与散落发丝',
      costume: '厚实软糯的米杏色圆领罗纹羊绒毛衣，领口纱线与织针肌理真切自然',
      pose: '头肩近景自然静立，眼神放松微偏离镜头望向窗框外侧，呈现毫无摆拍痕迹的片刻走神神态，双手自然留在画幅外',
      scene: '普通日系公寓清晨白纱窗帘与金属锁扣旧式磨砂铝合金木沿窗边，背后米灰粉墙与角落书架绿植在 f/2.5 真实景深下保留明确层次',
      style: '50mm f/2.5 富士胶片自然窗光直出，清冷单侧晨光勾勒半张面颊并在另一侧自然衰减成柔和阴影，细腻有机胶片颗粒与玻璃微弱高光漫射',
    },
  },
  {
    id: 'styling-polaroid-diary',
    label: '拍立得日记',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: '满画幅家用口袋机直闪抓拍（无边框水印），闪光灯直照真实毛孔与鼻尖反光，杂乱黑茶发配海蓝白条纹粗针毛衣，门框挂钩等家居实景',
    previewAssetKey: 'starmiroPolaroidDiary',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['smart_casual'],
      pose: ['hand_on_chin'],
      style: ['film_35mm'],
    },
    references: {},
    promptSlots: {
      makeup: '家用室内直闪真实生活感淡妆，苹果肌微润自然红晕配真实毛孔与T区直闪微反光，蜜桃玫瑰口红清晰可见自然唇纹，保留真睫毛与眼下自然纹路',
      hair: '深棕微卷长发随性散落肩背，几缕碎发贴在脸颊旁，整体毫无刻意造型感',
      costume: '米白与深藏青横条纹粗棒针针织毛衣，宽松日常廓形下呈现实在的毛线编织纹理与手肘衣袖折痕',
      pose: '坐家中木餐桌旁略微歪头朝好友相机露出真诚舒展的笑意，单肘轻松搭在桌沿，另一只手自然垂于画外，毫无多余摆拍手势',
      scene: '真实日常起居室与餐厅角落，普通米色墙壁后方可见白色木门框、歪挂的小框画、墙上挂大衣的挂钩以及木桌上玻璃水杯与身后闪光投射阴影（f/3.5）',
      style: '满画幅复古口袋胶片机机顶直闪实拍美学（严禁白边边框或日期水印），带生活感暖黄暗调阴影与有机胶片颗粒、暗部轻微噪点',
    },
  },
  {
    id: 'styling-evening-editorial',
    label: '财阀千金晚宴',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '35mm 酒店走廊晚宴暗光纪实抓拍，真实年轻肤质保留毛孔与自然肩颈皮肤色调，黑绒珠绣礼服配小巧水滴耳饰与手包，暖钨丝壁灯走廊',
    previewAssetKey: 'starmiroGalaVelvet',
    selection: {
      makeup: ['editorial_bold'],
      hair: ['soft_waves'],
      costume: ['evening_gown'],
      pose: ['walking_candid'],
      scene: ['art_gallery'],
      style: ['cinematic_moody'],
    },
    references: {},
    promptSlots: {
      makeup: '精致夜间晚宴轻熟骨相妆，保留未经强磨皮的真实肌肤纹理、鼻周细微毛孔与锁骨自然皮肤过渡，低饱和玫瑰深唇保留真实唇纹，绝不塑料发光',
      hair: '自然浓密深黑茶微卷长发披落双肩，头顶与肩窝散落几缕真实碎发，耳畔点缀小巧极简水滴钻饰',
      costume: '黑色哑光丝绒抹胸修身晚礼服，领缘点缀细腻克制的古铜金细珠片绣线，呈现丝绒绒面倒毛光泽与收腰自然布料折痕',
      pose: '酒店长廊行走中途微回头一瞥抓拍，双肩放松自然下垂，右手拎一只黑色金属边极简晚宴手包、左手自然垂于身侧，拒绝过度造作造型',
      scene: '偏暗调的五星酒店大理石墙面走廊实景，黄铜双头布艺壁灯与暗纹地毯构成真实 f/2.8 景深空间，绝无千篇一律 CGI 宏大宫殿',
      style: '35mm Portra 高感光夜景人像胶片纪实风格，走廊壁灯单侧暖光照射下人脸与肩背呈现真实明暗反差及细腻夜拍颗粒感',
    },
  },
  {
    id: 'styling-sunset-coast',
    label: '落日海岛吊带',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '35mm 日落海边木栈道逆光实拍，海风吹乱碎发与真实日晒暖感肤质，香槟色真丝斜裁吊带裙风吹褶皱，真实海浪沙滩护栏，禁止正面假补光',
    previewAssetKey: 'starmiroSunsetBeach',
    selection: {
      makeup: ['soft_glam'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['evening_gown'],
      pose: ['over_shoulder'],
      scene: ['golden_beach'],
      style: ['cinematic_moody'],
    },
    references: {},
    promptSlots: {
      makeup: '海边日落无精修真实暖调淡妆，面中保留细微毛孔与阳光暖颊红润感，珊瑚豆沙薄唇呈真实自然唇纹与轻微干湿层次',
      hair: '深棕微卷长发被真实海风吹散，多缕发丝在夕阳低角度逆侧光中飞扬掠过面颊与肩背',
      costume: '简洁香槟色斜裁真丝细吊带连衣裙，随海风吹动产生真实垂坠褶皱与真丝表面漫反光，摒弃僵硬建模布料感',
      pose: '海边旧木栈道栏杆旁步行中途回头一笑抓拍，一手轻扶斑驳木护栏，另一臂自然下垂微晃，姿势放松自然',
      scene: '傍晚海风与金色低角度夕照下的真实海岸木栈道与细沙滩海浪，远景天际云彩与海水纹理在 f/2.8 中等景深下清晰可见',
      style: '35mm 黄金时刻自然侧逆光胶片抓拍，温暖低色温夕阳斜照一面脸颊，背光侧则自然偏暗（绝不强行打假反光板），带自然胶片微粒与空气感',
    },
  },
  {
    id: 'styling-hk-retro',
    label: '90s 港风胶片',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '1990s 香港夜市街道 35mm 胶片实拍，未磨皮细孔肌理与雾面正红唇纹，风吹乌黑大波浪配宽松炭灰羊毛西装、潮湿绿瓷砖旧墙、港牌霓虹与红色的士',
    previewAssetKey: 'starmiroHkRetro',
    selection: {
      makeup: ['retro_red_lip'],
      hair: ['soft_waves'],
      hair_colour: ['hc_black'],
      costume: ['minimal_office'],
      pose: ['editorial_lean'],
      scene: ['city_street'],
      style: ['film_35mm'],
    },
    references: {},
    promptSlots: {
      makeup: '复古 90 年代港星原生感妆容，清晰挑眉毛流感下保留真实皮肤毛孔、眼周微纹与丝绒质感哑光正红唇真实唇纹，呈现自然健康人像肌理',
      hair: '丰厚乌黑大波浪卷发随潮湿夜风微乱，额角与耳后垂下自然发丝贴面细节',
      costume: '复古宽松剪裁深炭灰粗呢羊毛西装外套，内搭解开两粒扣的白真丝领衬衫，真实呈现呢料纤维颗感与领口衣袖自然折叠皱褶',
      pose: '微侧斜靠港风街道旧瓷砖墙角立柱，双手自然插入西装外套兜内，神态随性冷静略微偏望画面一侧，散发老港片街头片场纪实感',
      scene: '怀旧香港夜街骑楼转角，贴着残缺旧招贴纸的湿润墨绿白瓷砖立柱、冷色骑楼日光灯管、低饱和远处灯牌与湿润路面反光，纵深街道轮廓柔和可辨且无人工发光光球或杂乱人群',
      style: '35mm CineStill 夜景电影胶片实拍，商铺内暖灯与街面冷绿荧光形成双色温环境反色晕染到近光脸颊、碎发边缘与西装翻领，背光侧及深炭灰羊毛自然沉入夜色阴影，全图共享统一夜景颗粒与暗部黑位',
    },
  },
  {
    id: 'styling-winter-snow',
    label: '冬日初雪氛围',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '阴天微雪城市街拍直出，微冻红鼻尖及两颊真实毛孔、轻落真实细雪碎发、燕麦色双排扣羊毛大衣配粗绞花羊毛围巾、双手插兜湿冷砖墙人行道',
    previewAssetKey: 'starmiroWinterSnow',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['french_chic'],
      pose: ['relaxed_stand'],
      style: ['korean_soft'],
    },
    references: {},
    promptSlots: {
      makeup: '冬季户外寒冷自然状态真实肤质，微红冻感鼻尖与柔和苹果肌天然泛红，面中可见细微毛孔与轻微眼下纹理，梅果护唇膏般自然滋润且保留唇纹',
      hair: '深棕自然长卷发顺肩披下，头顶发缝及发丝上散落几粒真实融化中的细小雪花碎屑',
      costume: '挺括燕麦灰驼色厚实羊毛双排扣大衣，颈间厚密绕着奶白粗绞花麻花针织羊毛围巾，清晰呈现织物绒毛起球感与大衣折痕',
      pose: '双手自然插入大衣暖手口袋，站在飘雪街边转身看向朋友相机，肩颈因冷风略微内敛，眼神沉静自然',
      scene: '真实冬日冷阴天城市砖墙商铺人行道与落叶枯树街景，地面残存些许融雪泥泞痕迹与远景停放家用轿车在 f/2.5 景深中自然可见',
      style: '阴天户外 35mm 与手机原相机街拍直出，清冷平缓的漫射雪天昼光真切还原冬天空气湿度与肤色红润质感，带轻微高感光细腻数字颗点',
    },
  },
  {
    id: 'styling-urban-minimal',
    label: '极简通勤街拍',
    category: 'ootd_fashion',
    scenario: 'both',
    summaryZh: '35mm 阴天都市斑马线街头抓拍 OOTD，真实素淡底妆毛孔细节，深棕羊毛西装叠白罗纹打底衫、炭灰西裤与斜挎黑包一手轻提肩带一兜插手实景',
    previewAssetKey: 'starmiroStreetOotd',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['sleek_straight'],
      costume: ['minimal_office'],
      pose: ['walking_candid'],
      scene: ['city_street'],
      style: ['natural_photo'],
    },
    references: {},
    promptSlots: {
      makeup: '极简日常都市女性真实淡妆，无厚重遮瑕痕迹，保留面中细微毛孔与轻微自然眼下折痕，配合低饱和干枯玫瑰哑光唇真实唇纹',
      hair: '偏分深棕长微卷发随步行摆动，发丝蓬松自然略带微风吹起的几根碎发',
      costume: '重磅暖深棕粗呢羊毛廓形西装外套内搭纯白罗纹圆领 T 恤，高腰炭灰褶裥西裤配细黑皮带与使用过带真实皮纹的黑单肩包，走路褶皱自然',
      pose: '朋友同行街拍步行中途抓拍，身体微迈步向正前略偏心视角望来，左手轻扣单肩包带、右手自然插入西裤侧袋，比例利落松弛',
      scene: '城市现代临街石砖人行道、真实灰色斑马线、玻璃橱窗倒影与梧桐树干，街景建筑结构柔和可辨且无拥挤路人或扭曲文字招牌（28mm 实拍大景深）',
      style: '35mm 纪实街头 OOTD 摄影风格，阴天均匀散射自然天光客观呈现服装材质纹理、人体日常皮肤与地面灰调水泥实拍感',
    },
  },
  {
    id: 'styling-quiet-luxury',
    label: '静奢老钱针织',
    category: 'ootd_fashion',
    scenario: 'graphic_post',
    summaryZh: '35mm 洞石书店咖啡一角抓拍，低饱和裸哑光真实肤质，微卷发轻别耳后露极简金耳钉，燕麦羊绒高领披搭驼色针织、单手拎棕皮托特包、单侧天光阴影',
    previewAssetKey: 'starmiroQuietLuxury',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['smart_casual'],
      accessory: ['minimal_earrings'],
      pose: ['relaxed_stand'],
      scene: ['art_gallery'],
      style: ['magazine_editorial'],
    },
    references: {},
    promptSlots: {
      makeup: '极克制低饱和静奢日常妆，不抹平鼻梁与脸颊细微毛孔，保留真实骨相肌理、下颌柔细绒毛及干爽微哑光豆沙裸唇真唇纹',
      hair: '深棕柔和长微卷发一侧随手别至耳后露出极小纯金豆豆耳钉，额旁留自然微卷碎发',
      costume: '浅燕麦杂色羊绒高领毛衣，肩上随性搭系一件暖驼色细羊毛开衫，手挽棕色牛皮托特包带，清晰展现羊绒纤维微绒起球肌理与天然打结折叠感',
      pose: '静靠浅米色多孔天然洞石立柱与深木长桌旁，目光平和略望向窗侧画外，仅以靠肩侧单手自然扣在托特包带上，毫无刻意模特僵硬姿势',
      scene: '真实低调的当代设计感洞石书店咖啡室内，远景可见木质长凳与模糊书架书脊（f/2.8 真实景深），单侧侧窗天光在脸周形成温柔阴影衰减',
      style: '35mm/50mm 胶片质感生活纪实，柔和单侧漫射光还原高定羊绒温暖手感与真实人像微粒质感，告别摄影棚均光假面',
    },
  },
  {
    id: 'styling-y2k-street',
    label: '千禧辣妹 Y2K',
    category: 'ootd_fashion',
    scenario: 'short_video',
    summaryZh: '蓝色暮色街头 28mm CCD 机顶直闪抓拍，直闪微孔真实肤质与黑直碎发，黑白拼皮短夹克配白背心及水洗阔腿牛仔银腰链、单手插兜，卷帘门与亮灯便利店',
    previewAssetKey: 'starmiroY2kStreet',
    selection: {
      makeup: ['cool_smoky'],
      hair: ['sleek_straight'],
      hair_colour: ['hc_black'],
      costume: ['streetwear'],
      pose: ['walking_candid'],
      scene: ['city_street'],
      style: ['high_key_fashion'],
    },
    references: {},
    promptSlots: {
      makeup: '冷感千禧夜街淡妆，细烟熏短眼线与鼻尖直闪亮斑共存，两颊可见真实微孔肌理，干爽淡玫瑰粉润唇保留真实唇纹',
      hair: '乌黑高层次直长发随傍晚微风贴肩吹散，机顶直闪照亮发顶微碎绒毛',
      costume: '黑白撞色金属拉链短款真实皮衣机车夹克（清晰皮纹折痕）内搭白色罗纹背心与做旧水洗中腰宽松牛仔裤，裤腰斜挂细银腰链，自然随性',
      pose: '天黑蓝调时刻站在关门卷帘门前轻松随手摆停，左手随意轻插入牛仔前袋、右臂完全放松垂落，微酷冷静眼神直视闪光镜头',
      scene: '真实都市夜市边斑驳生锈铁皮卷帘门、一旁亮起白炽光的便利店招牌玻璃窗以及渐暗蓝调城市街道尽头行人路灯，门上印有一道干净硬直闪影子',
      style: '28mm 口袋 CCD 相机夜间机顶直闪实拍风，高感光暗部明显数码噪点配合强硬闪光衰减感与真皮衣高光反差',
    },
  },
  {
    id: 'styling-asphalt-05x',
    label: '0.5x 柏油街拍',
    category: 'ootd_fashion',
    scenario: 'both',
    summaryZh: '0.5x 超广角约 50 度高机位俯拍，阴天真实肤质微毛孔，黑羊毛长款大衣配皮革托特包与银圆环耳饰，深灰颗粒柏油路与磨损白线极简画布',
    previewAssetKey: 'starmiroAsphaltStreet',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['soft_waves'],
      hair_colour: ['hc_darkbrown'],
      costume: ['minimal_office'],
      accessory: ['minimal_earrings'],
      pose: ['relaxed_stand'],
      scene: ['city_street'],
      style: ['natural_photo'],
    },
    references: {},
    promptSlots: {
      makeup: '户外阴天极简日常淡妆，保留鼻梁与面中细微毛孔、自然眼下肌理及哑光玫瑰唇真实唇纹，拒绝平光假白磨皮',
      hair: '深棕微卷长发随微风自然略散，发顶留有真实细碎绒毛，抬头望向高机位镜头时轮廓利落',
      costume: '宽松哑光黑色羊毛长款大衣，肩背带自然皮纹折痕的黑色皮革托特包，耳畔点缀小巧极简银色圆环耳饰，清晰呈现羊毛织物纹理与日常垂坠褶皱',
      pose: '0.5x 超广角手机自头顶斜上方约 50 度俯拍抓拍，站在深灰柏油路面中央抬头自然轻看镜头，双肩放松、单手轻扣托特包肩带，另一臂自然垂落无僵硬摆拍',
      scene: '高机位俯拍视角下的颗粒感深灰城市柏油路面与干净磨损白色道路标线构成极简画布，彻底清空杂乱路人、拥挤街景与扭曲文字招牌',
      style: '阴天城市开放阴影下的均匀柔和自然昼光，真实超广角透视与路面粗糙颗粒感，保留哑光黑大衣织物层次，严禁死黑平涂或影楼打光',
    },
  },
  {
    id: 'styling-kr-portrait',
    label: '韩系轻肖像',
    category: 'studio_portrait',
    scenario: 'graphic_post',
    summaryZh: '首尔 50mm f/2.8 单侧大型窗光自然轻肖像，保留健康年轻皮肤微孔、发际碎绒毛与自然唇纹，浅驼轻西装叠白棉T恤配小珍珠耳钉，浅灰实墙柔和阴影衰减',
    previewAssetKey: 'starmiroKrPortrait',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['sleek_straight'],
      hair_colour: ['hc_darkbrown'],
      costume: ['minimal_office'],
      accessory: ['minimal_earrings'],
      pose: ['relaxed_stand'],
      scene: ['clean_studio'],
      style: ['korean_soft'],
    },
    references: {},
    promptSlots: {
      makeup: '首尔现代自然光真皮肤轻肖像妆，绝非韩式照相馆强磨皮精修效果：保留鼻周与面中清晰微毛孔、自然肤色温差与真实眼下纹，珊瑚红润唇呈自然肌理',
      hair: '自然深黑茶顺泽长发轻拂锁骨，发际线留出真实婴儿碎毛，一侧露极小颗温润珍珠耳钉',
      costume: '剪裁利落的浅燕麦米色调轻量羊毛西装外套（清晰平驳领手工明线车缝与面料天然折叠纹理），内搭极简纯白全棉圆领T恤',
      pose: '头肩近景微侧轻转双肩消除证件照僵硬对称感，面向镜头露出自然不克制亦不夸张的亲切松弛微微笑意',
      scene: '真实自然光摄影工作室一隅，画框最左侧显露出淡淡真实大白窗边光影来源，背后为带有真实肌理的哑光浅暖灰灰泥墙面',
      style: '50mm f/2.8 真实自然单侧大窗光肖像直出，光线从左颊轻柔过渡到右颈形成真实三维立体阴影层次与极克制胶片感颗粒，严禁使用对称蝴蝶灯效',
    },
  },
];

export const DEFAULT_STYLING_PRESET: StylingPresetSpec = STYLING_PRESETS[0];

/** Returns true when styling selections or preset target a real-world scene instead of a pure white studio. */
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
    const preset = STYLING_PRESETS.find((p) => p.id === params.presetId);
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
    const preset = STYLING_PRESETS.find((p) => p.id === params.presetId);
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

/** Filters styling presets by scenario category; `'all'` returns the full list. */
export function filterStylingPresetsByCategory(
  presets: readonly StylingPresetSpec[],
  filter: StylingPresetFilterId,
): StylingPresetSpec[] {
  if (filter === 'all') return [...presets];
  return presets.filter((preset) => preset.category === filter);
}

/** Returns scenario filter tabs that contain presets; hides the bar when fewer than 2 categories exist. */
export function getAvailablePresetCategories(
  presets: readonly StylingPresetSpec[],
): StylingPresetCategorySpec[] {
  const present = new Set(presets.map((preset) => preset.category));
  const categories = STYLING_PRESET_CATEGORIES.filter(
    (cat) => cat.id !== 'all' && present.has(cat.id as StylingPresetCategoryId),
  );
  if (categories.length < 2) return [];
  return [STYLING_PRESET_CATEGORIES[0], ...categories];
}

function sameSelectionPicks(actual?: string[], presetPicks?: string[]): boolean {
  const aLen = actual?.length ?? 0;
  const pLen = presetPicks?.length ?? 0;
  if (aLen === 0 && pLen === 0) return true;
  if (aLen === 1 && pLen === 1) {
    const a = actual![0].trim();
    const p = presetPicks![0].trim();
    const aVal = a && a !== 'keep_original' ? a : '';
    const pVal = p && p !== 'keep_original' ? p : '';
    return aVal === pVal;
  }
  const normActual: string[] = [];
  if (actual) {
    for (let i = 0; i < aLen; i += 1) {
      const v = actual[i].trim();
      if (v && v !== 'keep_original') normActual.push(v);
    }
  }
  const normPreset: string[] = [];
  if (presetPicks) {
    for (let i = 0; i < pLen; i += 1) {
      const v = presetPicks[i].trim();
      if (v && v !== 'keep_original') normPreset.push(v);
    }
  }
  if (normActual.length !== normPreset.length) return false;
  for (let i = 0; i < normActual.length; i += 1) {
    if (normActual[i] !== normPreset[i]) return false;
  }
  return true;
}

function appendOptionPromptFragments(
  parts: string[],
  catId: string,
  picks: string[] | undefined,
  taxonomy?: StylingTaxonomyData,
) {
  if (!Array.isArray(picks) || picks.length === 0) return;
  const catLabel = getStylingCategoryLabel(catId);
  for (const rawPick of picks) {
    const pick = rawPick.trim();
    if (!pick || pick === 'keep_original') continue;
    const opt = findStylingOption(taxonomy, catId, pick);
    const label = getStylingOptionLabel(pick, opt?.label_en);
    const fragment = getStylingOptionPromptFragment(catId, pick, opt, label, catLabel);
    if (fragment) {
      parts.push(fragment);
    }
  }
}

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

export interface StylingPresetPreviewDescriptor {
  catId: 'preset';
  itemId: string;
  title: string;
  previewAssetKey: StylingPresetAssetKey;
  isContain: false;
}

/** Resolves the default stage preview descriptor for a built-in styling preset ID. */
export function resolveStylingPresetPreview(
  presetId: string | undefined,
): StylingPresetPreviewDescriptor | null {
  if (!presetId) return null;
  const preset = STYLING_PRESETS.find((p) => p.id === presetId);
  if (!preset) return null;
  return {
    catId: 'preset',
    itemId: preset.id,
    title: preset.label,
    previewAssetKey: preset.previewAssetKey,
    isContain: false,
  };
}

export type StylingStageDisplayMode = 'result' | 'preview' | 'subject' | 'empty';

/** Determines which content renders on the styling stage with preset preview ahead of empty subject state. */
export function resolveStylingStageDisplayMode(params: {
  viewModeStage: 'edit' | 'result';
  hasResultEntry: boolean;
  hasSubject: boolean;
  hasPreviewTarget: boolean;
}): StylingStageDisplayMode {
  if (params.viewModeStage === 'result' && params.hasResultEntry) return 'result';
  if (params.hasPreviewTarget) return 'preview';
  if (params.hasSubject) return 'subject';
  return 'empty';
}

export type StylingBodyTypeAssetKey =
  | 'bodyTypeSlim'
  | 'bodyTypeAthletic'
  | 'bodyTypeMuscular'
  | 'bodyTypeCurvy'
  | 'bodyTypeTallSlender'
  | 'bodyTypePetite';

export const STYLING_BODY_TYPE_ASSET_KEYS: Readonly<Record<string, StylingBodyTypeAssetKey>> = {
  slim: 'bodyTypeSlim',
  athletic: 'bodyTypeAthletic',
  muscular: 'bodyTypeMuscular',
  curvy: 'bodyTypeCurvy',
  tall_slender: 'bodyTypeTallSlender',
  petite: 'bodyTypePetite',
};

/** Resolves the bundled female white-clay mannequin asset key for a body_type option ID. */
export function resolveStylingBodyTypeAssetKey(
  optionId: string | undefined,
): StylingBodyTypeAssetKey | undefined {
  if (!optionId) return undefined;
  return STYLING_BODY_TYPE_ASSET_KEYS[optionId.trim()];
}

/** Returns the confirmation CTA label for a previewed preset, body-type, prop, template, or imported custom image. */
export function resolveStylingPreviewActionLabel(params: {
  catId: string;
  isSelected: boolean;
  isCustomUpload?: boolean;
  locale?: AppLocale;
}): string {
  if (resolveLocale(params.locale) === 'en') {
    if (params.isSelected) return 'Selected';
    if (params.isCustomUpload) return 'Use Photo';
    if (params.catId === 'preset') return 'Use Look';
    if (params.catId === 'body_type') return 'Use Build';
    if (params.catId === 'furniture') return 'Use Prop';
    if (params.catId === 'makeup') return 'Use Makeup';
    if (params.catId === 'hair') return 'Use Hair';
    if (params.catId === 'costume') return 'Use Outfit';
    if (params.catId === 'accessory') return 'Use Item';
    if (params.catId === 'scene') return 'Use Scene';
    if (params.catId === 'pose') return 'Use Pose';
    if (params.catId === 'lighting') return 'Use Light';
    if (params.catId === 'style') return 'Use Style';
    if (params.catId === 'animal') return 'Use Companion';
    return 'Use Template';
  }
  if (params.isSelected) return '已选用';
  if (params.isCustomUpload) return '选用此图';
  if (params.catId === 'preset') return '选用此套装';
  if (params.catId === 'body_type') return '选用此身形';
  if (params.catId === 'furniture') return '选用此道具';
  if (params.catId === 'makeup') return '选用此妆容';
  if (params.catId === 'hair') return '选用此发型';
  if (params.catId === 'costume') return '选用此服饰';
  if (params.catId === 'accessory') return '选用此饰品';
  if (params.catId === 'scene') return '选用此场景';
  if (params.catId === 'pose') return '选用此姿势';
  if (params.catId === 'lighting') return '选用此光影';
  if (params.catId === 'style') return '选用此风格';
  if (params.catId === 'animal') return '选用此动物';
  return '选用此模板';
}

export const DEFAULT_STYLING_MODELS: readonly StylingModelOption[] = [
  {
    id: 'gpt-image-2.6',
    available: true,
    versions: ['flare', 'sunburst'],
    defaultVersion: 'flare',
    maxReferenceImages: 16,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: STYLING_ASPECT_RATIOS.map((r) => r.value),
  },
  {
    id: 'nano-banana-3',
    available: true,
    maxReferenceImages: 14,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: STYLING_ASPECT_RATIOS.map((r) => r.value),
  },
  {
    id: 'nano-banana-2-lite',
    available: true,
    maxReferenceImages: 14,
    resolutions: ['1K'],
    defaultResolution: '1K',
    aspectRatios: ['auto', '3:4', '9:16', '1:1', '16:9'],
  },
  {
    id: 'nano-banana-2',
    available: true,
    maxReferenceImages: 14,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: ['auto', '3:4', '9:16', '1:1', '16:9'],
  },
  {
    id: 'nano-banana-pro',
    available: true,
    maxReferenceImages: 14,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: ['auto', '3:4', '9:16', '1:1', '16:9'],
  },
];

export function getStylingCategoryLabel(
  categoryId: string,
  fallbackEn?: string,
  locale?: AppLocale,
): string {
  if (resolveLocale(locale) === 'en') {
    return STYLING_CATEGORY_LABELS_EN[categoryId] ?? fallbackEn ?? categoryId;
  }
  return STYLING_CATEGORY_LABELS_ZH[categoryId] ?? fallbackEn ?? categoryId;
}

export function getStylingOptionLabel(
  optionId: string,
  fallbackEn?: string,
  locale?: AppLocale,
): string {
  if (resolveLocale(locale) === 'en') {
    if (fallbackEn?.trim()) return fallbackEn.trim();
    for (const cat of FALLBACK_STYLING_TAXONOMY.categories) {
      const opt = cat.options.find((o) => o.id === optionId);
      if (opt?.label_en) return opt.label_en;
    }
    return optionId;
  }
  return STYLING_OPTION_LABELS_ZH[optionId] ?? fallbackEn ?? optionId;
}

export function isTrustedTemplateOrCdnUrl(rawUrl: string, mediaBaseUrl?: string): boolean {
  const trimmed = rawUrl.trim();
  const cleanMediaBase = normalizeMediaBaseUrl(mediaBaseUrl);
  return (
    trimmed.startsWith('/api/reference-templates/') ||
    trimmed.startsWith('https://files.omnimux.ai/reference-templates/') ||
    trimmed.startsWith(`${cleanMediaBase}/reference-templates/`)
  );
}

export function resolveStylingPreviewSource(
  rawUrlOrAsset: string | number | undefined,
  apiBaseUrl: string,
  mediaBaseUrl?: string,
): string | number | undefined {
  if (rawUrlOrAsset === undefined || rawUrlOrAsset === '') return undefined;
  if (typeof rawUrlOrAsset === 'number') return rawUrlOrAsset;
  const trimmed = rawUrlOrAsset.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('/assets/')) {
    const cleanBase = apiBaseUrl.replace(/\/+$/, '');
    return cleanBase ? `${cleanBase}${trimmed}` : trimmed;
  }
  return rewriteLegacyMediaUrl(trimmed, mediaBaseUrl);
}

interface IndexedStylingCategory {
  category: StylingTaxonomyCategory;
  optionById: Map<string, StylingTaxonomyOption>;
}

let cachedStylingPresetById: Map<string, StylingPresetSpec> | null = null;
function getStylingPresetByIdMap(): Map<string, StylingPresetSpec> {
  if (!cachedStylingPresetById) {
    cachedStylingPresetById = new Map(STYLING_PRESETS.map((p) => [p.id, p]));
  }
  return cachedStylingPresetById;
}

const STYLING_PRESET_BY_ID = {
  get(id: string): StylingPresetSpec | undefined {
    return getStylingPresetByIdMap().get(id);
  },
};

let cachedStylingMenuById: Map<string, StylingMenuCategorySpec> | null = null;
const STYLING_MENU_CATEGORY_BY_ID = {
  get(id: string): StylingMenuCategorySpec | undefined {
    if (!cachedStylingMenuById) {
      cachedStylingMenuById = new Map(STYLING_MENU_CATEGORIES.map((c) => [c.id, c]));
    }
    return cachedStylingMenuById.get(id);
  },
};

const taxonomyIndexCache = new WeakMap<StylingTaxonomyData, Map<string, IndexedStylingCategory>>();
const mergedHairOptionsCache = new WeakMap<StylingTaxonomyCategory, StylingTaxonomyOption[]>();
const mergedHairOptionMapCache = new WeakMap<
  StylingTaxonomyCategory,
  Map<string, StylingTaxonomyOption>
>();
const mergedMakeupOptionsCache = new WeakMap<StylingTaxonomyCategory, StylingTaxonomyOption[]>();
const mergedMakeupOptionMapCache = new WeakMap<
  StylingTaxonomyCategory,
  Map<string, StylingTaxonomyOption>
>();
let femalePropOptionByIdCache: Map<string, StylingTaxonomyOption> | null = null;

function getTaxonomyIndex(taxonomy: StylingTaxonomyData): Map<string, IndexedStylingCategory> {
  let indexed = taxonomyIndexCache.get(taxonomy);
  if (!indexed) {
    indexed = new Map();
    for (let i = 0; i < taxonomy.categories.length; i += 1) {
      const cat = taxonomy.categories[i];
      const optionById = new Map<string, StylingTaxonomyOption>();
      for (let j = 0; j < cat.options.length; j += 1) {
        optionById.set(cat.options[j].id, cat.options[j]);
      }
      indexed.set(cat.id, { category: cat, optionById });
    }
    taxonomyIndexCache.set(taxonomy, indexed);
  }
  return indexed;
}

export function getStylingCategory(
  taxonomy: StylingTaxonomyData | undefined,
  categoryId: string,
): StylingTaxonomyCategory | undefined {
  const source = taxonomy?.categories?.length ? taxonomy : FALLBACK_STYLING_TAXONOMY;
  return getTaxonomyIndex(source).get(categoryId)?.category;
}

/** Returns a styling category merged with built-in female hairstyle or prop catalogs when active. */
export function getMergedStylingCategory(
  taxonomy: StylingTaxonomyData | undefined,
  categoryId: string,
  mediaBaseUrl?: string,
): StylingTaxonomyCategory | undefined {
  const cat = getStylingCategory(taxonomy, categoryId);
  if (!cat) return undefined;
  if (categoryId === 'makeup') {
    let options = mergedMakeupOptionsCache.get(cat);
    if (!options) {
      options = mergeFemaleMakeupOptions(cat.options);
      mergedMakeupOptionsCache.set(cat, options);
    }
    return {
      ...cat,
      kind: 'media',
      template_slot: 'makeup',
      options,
    };
  }
  if (categoryId === 'hair') {
    let options = mergedHairOptionsCache.get(cat);
    if (!options) {
      options = mergeFemaleHairstyleOptions(cat.options);
      mergedHairOptionsCache.set(cat, options);
    }
    const normalizedOptions = mediaBaseUrl
      ? options.map((opt) =>
          opt.imageUrl
            ? { ...opt, imageUrl: rewriteLegacyMediaUrl(opt.imageUrl, mediaBaseUrl) }
            : opt,
        )
      : options;
    return {
      ...cat,
      template_slot: 'hair',
      options: normalizedOptions,
    };
  }
  if (categoryId === 'furniture') {
    return {
      ...cat,
      template_slot: 'furniture',
      options: [...FEMALE_PROP_TAXONOMY_OPTIONS],
    };
  }
  return cat;
}

/** Checks whether a reference upload/gallery slot is active in the current data mode and Gateway capabilities. */
export function isStylingSlotSupported(
  slot: StylingRefSlot | undefined,
  dataMode: 'mock' | 'live',
  capabilities?: StylingCapabilityOptions,
): boolean {
  if (!slot) return false;
  if (dataMode === 'mock') return true;
  if (capabilities?.referenceSlots?.length) {
    return capabilities.referenceSlots.includes(slot);
  }
  return slot !== 'hair' && slot !== 'makeup';
}

export function findStylingOption(
  taxonomy: StylingTaxonomyData | undefined,
  categoryId: string,
  optionId: string,
): StylingTaxonomyOption | undefined {
  const source = taxonomy?.categories?.length ? taxonomy : FALLBACK_STYLING_TAXONOMY;
  const indexed = getTaxonomyIndex(source).get(categoryId);
  if (!indexed) return undefined;
  if (categoryId === 'makeup') {
    let optMap = mergedMakeupOptionMapCache.get(indexed.category);
    if (!optMap) {
      let options = mergedMakeupOptionsCache.get(indexed.category);
      if (!options) {
        options = mergeFemaleMakeupOptions(indexed.category.options);
        mergedMakeupOptionsCache.set(indexed.category, options);
      }
      optMap = new Map();
      for (let i = 0; i < options.length; i += 1) {
        optMap.set(options[i].id, options[i]);
      }
      mergedMakeupOptionMapCache.set(indexed.category, optMap);
    }
    return optMap.get(optionId);
  }
  if (categoryId === 'hair') {
    let optMap = mergedHairOptionMapCache.get(indexed.category);
    if (!optMap) {
      let options = mergedHairOptionsCache.get(indexed.category);
      if (!options) {
        options = mergeFemaleHairstyleOptions(indexed.category.options);
        mergedHairOptionsCache.set(indexed.category, options);
      }
      optMap = new Map();
      for (let i = 0; i < options.length; i += 1) {
        optMap.set(options[i].id, options[i]);
      }
      mergedHairOptionMapCache.set(indexed.category, optMap);
    }
    return optMap.get(optionId);
  }
  if (categoryId === 'furniture') {
    if (!femalePropOptionByIdCache) {
      femalePropOptionByIdCache = new Map();
      for (let i = 0; i < FEMALE_PROP_TAXONOMY_OPTIONS.length; i += 1) {
        femalePropOptionByIdCache.set(
          FEMALE_PROP_TAXONOMY_OPTIONS[i].id,
          FEMALE_PROP_TAXONOMY_OPTIONS[i],
        );
      }
    }
    return femalePropOptionByIdCache.get(optionId);
  }
  return indexed.optionById.get(optionId);
}

export function isGarmentOrDiagramStylingSlot(categoryId: string): boolean {
  return (
    categoryId === 'costume' ||
    categoryId === 'accessory' ||
    categoryId === 'pose' ||
    categoryId === 'furniture' ||
    categoryId === 'body_type'
  );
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

function truncateRunes(input: string, maxRunes: number): string {
  const trimmed = input.trim();
  // UTF-16 code units are always >= Unicode scalar code points, so this avoids Array.from().
  if (trimmed.length <= maxRunes) {
    return trimmed;
  }
  const chars = Array.from(trimmed);
  return chars.length <= maxRunes ? trimmed : chars.slice(0, maxRunes).join('');
}

/** Returns true when `/api/influencer/v1/options` advertises `retouch` in `styling.modes`. */
export function supportsStylingRetouchMode(
  caps?: Pick<StylingCapabilityOptions, 'modes'>,
): boolean {
  return Boolean(caps?.modes?.includes('retouch'));
}

/**
 * Resolves the mode allowlist for `compileStylingRequestPayload`.
 * Live mode fails closed to `[]` when `/options` omits `styling.modes` so unsupported `mode`
 * fields are omitted instead of triggering HTTP 400.
 */
export function resolveStylingSupportedModes(
  dataMode: 'mock' | 'live',
  caps?: Pick<StylingCapabilityOptions, 'modes'>,
): readonly StylingPromptMode[] | undefined {
  if (dataMode !== 'live') return undefined;
  return caps?.modes ?? [];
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
  const subjects = input.subjectImages
    .map((u) => u.trim())
    .filter(Boolean);
  if (subjects.length === 0) {
    return { ok: false, reason: '请先上传素颜原片' };
  }
  const subjectCap = Math.max(
    1,
    Math.min(
      input.maxSubjectImages ?? MAX_STYLING_TOTAL_IMAGES,
      input.maxTotalImages ?? MAX_STYLING_TOTAL_IMAGES,
    ),
  );
  if (subjects.length > subjectCap) {
    return { ok: false, reason: `原片最多支持 ${subjectCap} 张，请移除多余原片` };
  }
  for (const subUrl of subjects) {
    if (isTrustedTemplateOrCdnUrl(subUrl, input.mediaBaseUrl)) {
      return { ok: false, reason: '原片仅限本人实拍照片，不能使用官方模板图片' };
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
      return { ok: false, reason: '当前服务端暂仅支持 1 张修图参考图，请移除多余参考图' };
    }
    if (
      typeof input.maxRetouchReferences === 'number' &&
      input.maxRetouchReferences >= 0 &&
      filteredRetouchRefs.length > input.maxRetouchReferences
    ) {
      return {
        ok: false,
        reason: `修图参考图最多支持 ${input.maxRetouchReferences} 张，请移除多余参考图`,
      };
    }
    for (const ref of filteredRetouchRefs) {
      const slot = ref.slot;
      if (input.supportedReferenceSlots?.length && !input.supportedReferenceSlots.includes(slot)) {
        return { ok: false, reason: '当前服务端暂未开启该参考图槽位，请改用内置选项或补充描述' };
      }
      if (ref.revision) {
        if (
          !isPublicStyleKey(ref.template_id) ||
          !isPublicStyleKey(ref.revision) ||
          !isPublicStyleKey(ref.variant)
        ) {
          return { ok: false, reason: '参考素材已不可用，请重新选择' };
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
        return { ok: false, reason: '当前服务端暂未开启该参考图槽位，请改用内置选项或补充描述' };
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
  const modelSpec = models.find((m) => m.id === input.modelId) ?? models[0];
  const effectiveTotalCap = Math.max(
    1,
    Math.min(input.maxTotalImages ?? MAX_STYLING_TOTAL_IMAGES, modelSpec.maxReferenceImages),
  );
  if (subjects.length + references.length > effectiveTotalCap) {
    return {
      ok: false,
      reason: `原片与参考图合计最多 ${effectiveTotalCap} 张，请先移除部分图片`,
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
          ? '请输入修图要求或上传参考图'
          : '请至少选择一项妆造参数、模板或补充描述',
    };
  }
  if (isStudioSheet && !trimmedPrompt) {
    return {
      ok: false,
      reason: `${getStylingOutputViewModeLabel(input.outputViewMode)}提示词生成失败，请重试`,
    };
  }

  if (
    !isValidIdentityAspectRatio(effectiveAspectRatio) ||
    (modelSpec.aspectRatios.length > 0 && !modelSpec.aspectRatios.includes(effectiveAspectRatio))
  ) {
    return {
      ok: false,
      reason: '当前出图模型不支持所选画面比例，请切换比例或档位',
    };
  }
  let resolvedResolution: IdentityResolution = modelSpec.resolutions.includes(input.resolution)
    ? input.resolution
    : modelSpec.defaultResolution;
  if (modelSpec.id === 'nano-banana-2-lite') {
    resolvedResolution = '1K';
  }

  const resolvedModelVersion =
    modelSpec.id === 'gpt-image-2.6' &&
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
      model: modelSpec.id,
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

export interface StylingCustomUploadItem {
  uri: string | number;
  bytes?: number;
  mimeType?: string;
  id?: string;
  title?: string;
  source?: 'album' | 'cloud' | 'template_frame';
  publicAsset?: PublicStyleReference;
  isContain?: boolean;
  isStudioGrey?: boolean;
}

export const RETOUCH_CLOUD_PICK_CATEGORY_ORDER: readonly StylingRefSlot[] = [
  'makeup',
  'costume',
  'scene',
  'furniture',
  'hair',
  'accessory',
  'style',
  'pose',
  'animal',
] as const;

/** Returns the supported image-backed styling categories available when picking cloud assets for AI retouch. */
export function getRetouchCloudPickCategories(
  dataMode: 'mock' | 'live',
  capabilities?: StylingCapabilityOptions,
  locale?: AppLocale,
): StylingMenuCategorySpec[] {
  const menuCategories = getStylingMenuCategories(locale);
  const result: StylingMenuCategorySpec[] = [];
  for (const slot of RETOUCH_CLOUD_PICK_CATEGORY_ORDER) {
    const spec = menuCategories.find((cat) => cat.slot === slot);
    if (!spec) continue;
    if (!isStylingSlotSupported(spec.slot, dataMode, capabilities)) continue;
    result.push(spec);
  }
  return result;
}

/** Computes a stable deduplication key for an AI retouch reference item (cloud or local album). */
export function getRetouchReferenceKey(
  item: Pick<StylingCustomUploadItem, 'uri' | 'id' | 'publicAsset'>,
): string {
  if (item.publicAsset) {
    return `public:${publicStyleReferenceKey(item.publicAsset)}`;
  }
  if (item.id) {
    return `id:${item.id}`;
  }
  return `uri:${String(item.uri)}`;
}

/** Toggles a cloud asset candidate inside the AI retouch reference list while enforcing caps. */
export function toggleRetouchCloudReference(params: {
  current: readonly StylingCustomUploadItem[];
  candidate: StylingCustomUploadItem;
  maxReferences: number;
  supportsMultipleReferences: boolean;
  maxTotalImages: number;
}):
  | { action: 'added' | 'removed'; next: StylingCustomUploadItem[] }
  | { action: 'limit_reached'; reason: string } {
  const targetKey = getRetouchReferenceKey(params.candidate);
  const existingIdx = params.current.findIndex(
    (item) => getRetouchReferenceKey(item) === targetKey,
  );
  if (existingIdx >= 0) {
    return {
      action: 'removed',
      next: params.current.filter((_, idx) => idx !== existingIdx),
    };
  }
  if (params.current.length >= params.maxReferences) {
    return {
      action: 'limit_reached',
      reason: !params.supportsMultipleReferences
        ? '当前服务端暂仅支持 1 张修图参考图'
        : `原片与参考图合计最多 ${params.maxTotalImages} 张，请先移除部分图片`,
    };
  }
  return {
    action: 'added',
    next: [...params.current, params.candidate],
  };
}

export type StylingCustomUploadMap = Partial<Record<StylingRefSlot, StylingCustomUploadItem>>;

function normalizeRetouchPromptText(text: string): string {
  return text
    .replace(/[，,；;]\s*[，,；;]+/g, '，')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s，,；;、。]+/, '')
    .replace(/[\s，,；;、]+$/, '');
}

/** Checks whether the specified quick-fill retouch prompt is already present in the input. */
export function isRetouchPromptSuggestionActive(
  currentPrompt: string,
  suggestionId: string,
): boolean {
  const target = RETOUCH_PROMPT_SUGGESTIONS.find((item) => item.id === suggestionId);
  if (!target) return false;
  return currentPrompt.includes(target.prompt);
}

/** Toggles or switches a quick-fill retouch suggestion while preserving custom user text. */
export function applyRetouchPromptSuggestion(
  currentPrompt: string,
  suggestionId: string,
): string {
  const target = RETOUCH_PROMPT_SUGGESTIONS.find((item) => item.id === suggestionId);
  if (!target) return currentPrompt;

  if (currentPrompt.includes(target.prompt)) {
    return normalizeRetouchPromptText(currentPrompt.split(target.prompt).join(''));
  }

  const matchedOthers = RETOUCH_PROMPT_SUGGESTIONS.filter(
    (item) => item.id !== target.id && currentPrompt.includes(item.prompt),
  );
  if (matchedOthers.length > 0) {
    const [firstMatch, ...extraMatches] = matchedOthers;
    let next = currentPrompt.replace(firstMatch.prompt, target.prompt);
    for (const extra of extraMatches) {
      next = next.split(extra.prompt).join('');
    }
    return normalizeRetouchPromptText(next);
  }

  const trimmed = currentPrompt.trim();
  if (!trimmed) return target.prompt;
  const sep = /[，。,.;；\n]$/.test(trimmed) ? '' : '，';
  return `${trimmed}${sep}${target.prompt}`;
}

/** Returns true when the AI retouch composer has either prompt text or at least one reference image. */
export function hasRetouchDraftInput(params: {
  prompt: string;
  reference?: StylingCustomUploadItem | null;
  references?: readonly StylingCustomUploadItem[];
}): boolean {
  return (
    params.prompt.trim().length > 0 ||
    Boolean(params.reference) ||
    Boolean(params.references && params.references.length > 0)
  );
}

/** Picks the supported reference upload slot for AI retouch tasks (`style` preferred). */
export function resolveRetouchReferenceSlot(
  dataMode: 'mock' | 'live',
  capabilities?: StylingCapabilityOptions,
): StylingRefSlot | undefined {
  if (dataMode === 'mock') return 'style';
  const slots = capabilities?.referenceSlots;
  if (!slots?.length) return 'style';
  if (slots.includes('style')) return 'style';
  return slots[0];
}

/** Derives a compact task title for the `/works` queue from the retouch prompt or reference. */
export function buildRetouchTaskTitle(prompt: string, hasReference: boolean): string {
  const cleaned = prompt.replace(/·/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return hasReference ? 'AI 修图' : 'AI 修图';
  }
  const matched = RETOUCH_PROMPT_SUGGESTIONS.find((item) => cleaned.includes(item.prompt));
  if (matched) {
    return matched.label;
  }
  const chars = Array.from(cleaned);
  return chars.length <= 10 ? cleaned : chars.slice(0, 10).join('');
}

/** Adapts suggestion chip layout above the composer to keep top stage controls unobstructed. */
export function resolveRetouchOverlayLayout(params: {
  stageHeight: number;
  hasSubject: boolean;
  hasSubjectStrip?: boolean;
  keyboardVisible: boolean;
}): RetouchChipsLayoutMode {
  if (!params.hasSubject) {
    return params.keyboardVisible ? 'hidden' : 'horizontal';
  }
  const stripOffset = params.hasSubjectStrip ? 60 : 0;
  if (params.stageHeight > 0 && params.stageHeight < 250 + stripOffset) {
    return 'hidden';
  }
  if (params.hasSubjectStrip) {
    return 'horizontal';
  }
  if (params.stageHeight > 0 && params.stageHeight < 400) {
    return 'horizontal';
  }
  return 'stacked';
}

const VARIANT_ANGLE_LABELS_ZH: Record<string, string> = {
  default: '标准',
  standard: '标准',
  front: '正面',
  back: '背面',
  back_view: '背面',
  side: '侧面',
  side_profile: '侧面',
  diag: '微侧',
  three_quarter: '微侧',
  '3/4': '微侧',
  eye: '平视',
  eye_level: '平视',
  above: '俯拍',
  high_angle: '俯拍',
  below: '仰拍',
  low_angle: '仰拍',
};

const VARIANT_MODALITY_LABELS_ZH: Record<string, string> = {
  clay: '白模',
  line: '线稿',
  line_art: '线稿',
  depth: '深度',
  depth_map: '深度图',
  photo: '实拍',
  mannequin: '人偶',
};

const VARIANT_LABELS_ZH: Record<string, string> = {
  ...VARIANT_ANGLE_LABELS_ZH,
  ...VARIANT_MODALITY_LABELS_ZH,
};

const MODALITY_KEYS_BY_LEN = Object.keys(VARIANT_MODALITY_LABELS_ZH).sort(
  (a, b) => b.length - a.length,
);

function normalizeVariantToken(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function resolveCompoundVariantLabel(token: string): string | undefined {
  for (const modKey of MODALITY_KEYS_BY_LEN) {
    if (!token.startsWith(`${modKey}_`)) continue;
    const angleToken = token.slice(modKey.length + 1);
    const mod = VARIANT_MODALITY_LABELS_ZH[modKey];
    const angle = VARIANT_ANGLE_LABELS_ZH[angleToken];
    if (!mod || !angle) continue;
    return angleToken === 'default' || angleToken === 'standard' ? mod : `${mod}${angle}`;
  }
  return undefined;
}

function resolveAngleTokenFromLabelKey(labelKey: string | undefined): string | undefined {
  const trimmed = labelKey?.trim();
  if (!trimmed) return undefined;
  const full = normalizeVariantToken(trimmed);
  if (VARIANT_ANGLE_LABELS_ZH[full]) return full;
  const dotSuffix = trimmed.split('.').pop()?.trim();
  if (!dotSuffix) return undefined;
  const normalizedSuffix = normalizeVariantToken(dotSuffix);
  return VARIANT_ANGLE_LABELS_ZH[normalizedSuffix] ? normalizedSuffix : undefined;
}

export function getGalleryVariantLabel(
  variant: Pick<ReferenceTemplateVariant, 'key' | 'label' | 'label_key' | 'modality' | 'angle'>,
): string {
  const explicitLabel = variant.label?.trim();
  if (explicitLabel) {
    const normalizedExplicit = normalizeVariantToken(explicitLabel);
    return (
      VARIANT_LABELS_ZH[normalizedExplicit] ??
      resolveCompoundVariantLabel(normalizedExplicit) ??
      explicitLabel
    );
  }

  const key = variant.key.trim();
  const normalizedKey = normalizeVariantToken(key);
  const modalityToken = variant.modality?.trim() ? normalizeVariantToken(variant.modality) : '';
  const modZh = modalityToken ? VARIANT_MODALITY_LABELS_ZH[modalityToken] : undefined;
  const explicitAngleToken = variant.angle?.trim() ? normalizeVariantToken(variant.angle) : '';
  const fallbackAngleToken =
    explicitAngleToken ||
    resolveAngleTokenFromLabelKey(variant.label_key) ||
    (VARIANT_ANGLE_LABELS_ZH[normalizedKey] ? normalizedKey : '');
  const angleZh = fallbackAngleToken ? VARIANT_ANGLE_LABELS_ZH[fallbackAngleToken] : undefined;
  if (modZh && angleZh) {
    return fallbackAngleToken === 'default' || fallbackAngleToken === 'standard'
      ? modZh
      : `${modZh}${angleZh}`;
  }

  if (VARIANT_LABELS_ZH[normalizedKey]) return VARIANT_LABELS_ZH[normalizedKey];

  const compoundFromKey = resolveCompoundVariantLabel(normalizedKey);
  if (compoundFromKey) return compoundFromKey;

  const labelKey = variant.label_key?.trim();
  if (labelKey) {
    const normalizedLabelKey = normalizeVariantToken(labelKey);
    if (VARIANT_LABELS_ZH[normalizedLabelKey]) return VARIANT_LABELS_ZH[normalizedLabelKey];
    const dotSuffix = labelKey.split('.').pop()?.trim();
    if (dotSuffix) {
      const normalizedSuffix = normalizeVariantToken(dotSuffix);
      if (VARIANT_LABELS_ZH[normalizedSuffix]) return VARIANT_LABELS_ZH[normalizedSuffix];
      const compoundFromSuffix = resolveCompoundVariantLabel(normalizedSuffix);
      if (compoundFromSuffix) return compoundFromSuffix;
    }
  }

  return key;
}

export function getGalleryTemplateDisplayTitle(
  item: Pick<ReferenceTemplateItem, 'id' | 'title_zh' | 'title_key' | 'title'>,
): string {
  if (item.title_zh?.trim()) return item.title_zh.trim();
  const suffix = item.title_key?.split('.').pop()?.trim().replace(/-/g, '_');
  if (suffix && STYLING_OPTION_LABELS_ZH[suffix]) return STYLING_OPTION_LABELS_ZH[suffix];
  const idSlug = item.id.replace(/^[a-z]+-/, '').replace(/-/g, '_');
  if (STYLING_OPTION_LABELS_ZH[idSlug]) return STYLING_OPTION_LABELS_ZH[idSlug];
  if (item.title?.trim()) return item.title.trim();
  return item.id;
}

export function applyPresetToStylingDraft(params: {
  preset: StylingPresetSpec;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
  locks: Record<string, boolean>;
}): {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
} {
  const selection: Selection = {};
  for (const [k, v] of Object.entries(params.prevSelection)) {
    if (params.locks[k] && v) selection[k] = v;
  }
  for (const [k, v] of Object.entries(params.preset.selection)) {
    if (!params.locks[k]) selection[k] = [...v];
  }

  const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
  for (const s of Object.keys(params.prevReferences) as StylingRefSlot[]) {
    const lockKey = s === 'style' ? 'lighting' : s;
    if (params.locks[lockKey] && params.prevReferences[s]) {
      references[s] = params.prevReferences[s];
    }
  }
  for (const [s, ref] of Object.entries(params.preset.references)) {
    const slot = s as StylingRefSlot;
    const lockKey = slot === 'style' ? 'lighting' : slot;
    if (!params.locks[lockKey] && ref) references[slot] = ref;
  }

  const customUploads: StylingCustomUploadMap = {};
  for (const s of Object.keys(params.prevCustomUploads) as StylingRefSlot[]) {
    const lockKey = s === 'style' ? 'lighting' : s;
    if (params.locks[lockKey] && params.prevCustomUploads[s]) {
      customUploads[s] = params.prevCustomUploads[s];
    }
  }

  return { selection, references, customUploads };
}

export function randomizeUnlockedStylingDraft(params: {
  taxonomy: StylingTaxonomyData;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
  locks: Record<string, boolean>;
  pickIndex?: (len: number) => number;
  includeTemplateUrls?: boolean;
}): {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
} {
  const selection: Selection = {};
  const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
  const customUploads: StylingCustomUploadMap = {};
  const pickFn = params.pickIndex ?? ((len: number) => Math.floor(Math.random() * len));

  for (const s of Object.keys(params.prevCustomUploads) as StylingRefSlot[]) {
    const lockKey = s === 'style' ? 'lighting' : s;
    if (params.locks[lockKey] && params.prevCustomUploads[s]) {
      customUploads[s] = params.prevCustomUploads[s];
    }
  }
  if (params.locks.lighting && params.prevReferences.style) {
    references.style = params.prevReferences.style;
  }

  for (const cat of params.taxonomy.categories) {
    const slotForCat =
      cat.id === 'style'
        ? undefined
        : (cat.template_slot ?? (cat.id === 'hair' || cat.id === 'makeup' ? cat.id : undefined));
    const lockKey = cat.id;
    if (params.locks[lockKey]) {
      if (params.prevSelection[cat.id]) selection[cat.id] = params.prevSelection[cat.id];
      if (slotForCat && params.prevReferences[slotForCat]) {
        references[slotForCat] = params.prevReferences[slotForCat];
      }
      continue;
    }
    if (cat.id === 'furniture' || cat.id === 'animal' || cat.id === 'body_type') {
      continue;
    }
    const options = cat.id === 'hair' ? mergeFemaleHairstyleOptions(cat.options) : cat.options;
    if (!options.length) continue;
    const rawIdx = pickFn(options.length);
    const idx = Math.max(0, Math.min(options.length - 1, rawIdx));
    const pick = options[idx];
    if (!pick) continue;
    selection[cat.id] = [pick.id];
  }

  return { selection, references, customUploads };
}

export function applyStylingOptionToDraft(params: {
  catId: string;
  optionId: string;
  slot?: StylingRefSlot;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
}) {
  const references = { ...params.prevReferences };
  const customUploads = { ...params.prevCustomUploads };
  if (params.slot) {
    delete references[params.slot];
    delete customUploads[params.slot];
  }
  return {
    selection: { ...params.prevSelection, [params.catId]: [params.optionId] },
    references,
    customUploads,
  };
}

/** Applies a pinned cloud catalog reference to the styling draft while clearing conflicting slot picks. */
export function applyCloudReferenceToDraft(params: {
  catId: string;
  slot: StylingRefSlot;
  reference: StylingReferenceInput;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
}): {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
} {
  const selection = { ...params.prevSelection };
  delete selection[params.catId];
  const customUploads: StylingCustomUploadMap = { ...params.prevCustomUploads };
  delete customUploads[params.slot];
  const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {
    ...params.prevReferences,
    [params.slot]: params.reference,
  };
  return { selection, references, customUploads };
}

/** Applies a custom album-imported slot image to the styling draft while clearing conflicting slot picks. */
export function applyCustomUploadToDraft(params: {
  catId: string;
  slot: StylingRefSlot;
  upload: NonNullable<StylingCustomUploadMap[StylingRefSlot]>;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
}): {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
} {
  const selection = { ...params.prevSelection };
  delete selection[params.catId];
  const references = { ...params.prevReferences };
  delete references[params.slot];
  const customUploads: StylingCustomUploadMap = {
    ...params.prevCustomUploads,
    [params.slot]: params.upload,
  };
  return { selection, references, customUploads };
}

/** Returns true when any styling option, gallery reference, or custom upload is active in the draft. */
export function hasAnyStylingDraftSelection(params: {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
  cloudArtStyle?: StylingCloudArtStyle | null;
}): boolean {
  if (params.cloudArtStyle) return true;
  for (const picks of Object.values(params.selection)) {
    if (!Array.isArray(picks)) continue;
    for (const pick of picks) {
      const trimmed = pick.trim();
      if (trimmed && trimmed !== 'keep_original') {
        return true;
      }
    }
  }
  for (const ref of Object.values(params.references)) {
    if (ref) return true;
  }
  for (const upload of Object.values(params.customUploads)) {
    if (upload) return true;
  }
  return false;
}

/** Checks whether the specified styling category (or preset mode) currently holds any active selection. */
export function hasStylingCategorySelection(params: {
  catId: string;
  slot?: StylingRefSlot;
  subCategoryId?: string;
  selectedPresetId?: string;
  baseRecipeId?: string;
  applyingPresetId?: string;
  retouchHasDraft?: boolean;
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
  cloudArtStyle?: StylingCloudArtStyle | null;
}): boolean {
  if (params.catId === STYLING_RETOUCH_CATEGORY_ID) {
    return Boolean(params.retouchHasDraft);
  }
  if (params.catId === 'preset') {
    return Boolean(params.selectedPresetId || params.baseRecipeId || params.applyingPresetId);
  }
  if (params.catId === 'style' && params.cloudArtStyle) {
    return true;
  }
  const hasMainPick = (params.selection[params.catId]?.length ?? 0) > 0;
  const hasSubPick = Boolean(
    params.subCategoryId && (params.selection[params.subCategoryId]?.length ?? 0) > 0,
  );
  const hasSlotAsset = Boolean(
    params.slot && (params.references[params.slot] || params.customUploads[params.slot]),
  );
  return hasMainPick || hasSubPick || hasSlotAsset;
}

/** Clears selections, references, and custom uploads for the active styling category (or unlocked preset picks). */
export function clearStylingCategoryDraft(params: {
  catId: string;
  slot?: StylingRefSlot;
  subCategoryId?: string;
  prevSelection: Selection;
  prevReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prevCustomUploads: StylingCustomUploadMap;
  prevCloudArtStyle?: StylingCloudArtStyle | null;
  locks: Record<string, boolean>;
  prevSelectedPresetId?: string;
  prevBaseRecipeId?: string;
}): {
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads: StylingCustomUploadMap;
  cloudArtStyle?: StylingCloudArtStyle | null;
  selectedPresetId?: string;
  baseRecipeId?: string;
} {
  if (params.catId === 'preset') {
    const selection: Selection = {};
    for (const [k, v] of Object.entries(params.prevSelection)) {
      if ((params.locks[k] || (k === 'hair_colour' && params.locks.hair)) && v) {
        selection[k] = v;
      }
    }
    const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
    for (const s of Object.keys(params.prevReferences) as StylingRefSlot[]) {
      const lockKey = s === 'style' ? 'lighting' : s;
      if (params.locks[lockKey] && params.prevReferences[s]) {
        references[s] = params.prevReferences[s];
      }
    }
    const customUploads: StylingCustomUploadMap = {};
    for (const s of Object.keys(params.prevCustomUploads) as StylingRefSlot[]) {
      const lockKey = s === 'style' ? 'lighting' : s;
      if (params.locks[lockKey] && params.prevCustomUploads[s]) {
        customUploads[s] = params.prevCustomUploads[s];
      }
    }
    const cloudArtStyle = params.locks.style ? (params.prevCloudArtStyle ?? null) : null;
    return {
      selection,
      references,
      customUploads,
      cloudArtStyle,
      selectedPresetId: undefined,
      baseRecipeId: undefined,
    };
  }

  const selection: Selection = { ...params.prevSelection };
  delete selection[params.catId];
  if (params.subCategoryId) {
    delete selection[params.subCategoryId];
  }

  const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {
    ...params.prevReferences,
  };
  const customUploads: StylingCustomUploadMap = {
    ...params.prevCustomUploads,
  };
  if (params.slot) {
    delete references[params.slot];
    delete customUploads[params.slot];
  }
  const cloudArtStyle =
    params.catId === 'style' ? null : (params.prevCloudArtStyle ?? null);

  const baseRecipeId = hasAnyStylingDraftSelection({
    selection,
    references,
    customUploads,
    cloudArtStyle,
  })
    ? params.prevBaseRecipeId
    : undefined;

  return {
    selection,
    references,
    customUploads,
    cloudArtStyle,
    selectedPresetId: undefined,
    baseRecipeId,
  };
}

export function isStylingPreviewSelected(params: {
  previewTarget: {
    catId: string;
    itemId: string;
    slot?: StylingRefSlot;
    isCustomUpload?: boolean;
  } | null;
  selectedPresetId?: string;
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploads?: StylingCustomUploadMap;
  cloudArtStyle?: StylingCloudArtStyle | null;
}): boolean {
  const { previewTarget } = params;
  if (!previewTarget) return false;
  if (previewTarget.catId === 'preset') {
    return params.selectedPresetId === previewTarget.itemId;
  }
  if (previewTarget.isCustomUpload && previewTarget.slot) {
    const activeUpload = params.customUploads?.[previewTarget.slot];
    return Boolean(activeUpload) && String(activeUpload?.uri) === previewTarget.itemId;
  }
  if (previewTarget.catId === 'style' && !previewTarget.slot && params.cloudArtStyle) {
    return params.cloudArtStyle.key === previewTarget.itemId;
  }
  const slotRef = previewTarget.slot ? params.references?.[previewTarget.slot] : undefined;
  if (
    slotRef &&
    slotRef.template_id &&
    slotRef.revision &&
    `${slotRef.template_id}@${slotRef.revision}/${slotRef.variant ?? ''}` === previewTarget.itemId
  ) {
    return true;
  }
  return params.selection[previewTarget.catId]?.[0] === previewTarget.itemId;
}

export type StylingRailMode = 'retouch' | 'preset' | 'taxonomy_options';

/** Determines which docked rail mode renders for the active styling category. */
export function resolveStylingRailMode(activeCat: string): StylingRailMode {
  if (activeCat === STYLING_RETOUCH_CATEGORY_ID) return 'retouch';
  if (activeCat === 'preset') return 'preset';
  return 'taxonomy_options';
}

export function computeCompareSplitCardSize(params: {
  containerWidth: number;
  containerHeight: number;
  gap?: number;
}): { cardWidth: number; cardHeight: number } {
  const gap = params.gap ?? 10;
  const maxCardWidth = Math.max(0, (params.containerWidth - gap) / 2);
  const maxCardHeight = Math.max(0, params.containerHeight);
  if (maxCardWidth <= 0 || maxCardHeight <= 0) {
    return { cardWidth: 0, cardHeight: 0 };
  }
  // Keep twin 2:3 portrait cards unclipped regardless of input/output framing differences.
  const cardWidth = Math.min(maxCardWidth, (maxCardHeight * 2) / 3);
  const cardHeight = Math.min(maxCardHeight, (cardWidth * 3) / 2);
  return {
    cardWidth: Math.floor(cardWidth),
    cardHeight: Math.floor(cardHeight),
  };
}
