import { normalizeMediaBaseUrl, rewriteLegacyMediaUrl } from './media-url';
import {
  isPinnedPublicStyleReference,
  sanitizePublicStyleAssetTitle,
} from './public-style-assets';
import {
  FEMALE_PROP_LABELS_ZH,
  FEMALE_PROP_TAXONOMY_OPTIONS,
} from './female-props';
import {
  FEMALE_HAIRSTYLE_CORE_TAXONOMY_OPTIONS,
  FEMALE_HAIRSTYLE_LABELS_ZH,
  mergeFemaleHairstyleOptions,
} from './hairstyles';
import {
  FEMALE_MAKEUP_LABELS_ZH,
  FEMALE_MAKEUP_TAXONOMY_OPTIONS,
  mergeFemaleMakeupOptions,
} from './makeups';
import {
  getStylingOptionPromptFragment,
} from './styling-prompt-catalog';
import type {
  IdentityAspectRatio,
  IdentityModelVersion,
  IdentityResolution,
  ReferenceTemplateItem,
  ReferenceTemplateVariant,
  Selection,
  StylingCapabilityOptions,
  StylingModelOption,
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

/** Maps an output view mode to its controlled Chinese label. */
export function getStylingOutputViewModeLabel(mode?: StylingOutputViewMode): string {
  if (mode === 'six_view') return '六视图';
  if (mode === 'three_view') return '三视图';
  return '单视图';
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


export interface StylingRecipePromptSlots {
  makeup: string;
  hair: string;
  costume: string;
  pose: string;
  scene: string;
  style: string;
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

export function isCustomReferenceSlot(
  slot: StylingRefSlot,
  customUploadSlots?: Partial<Record<StylingRefSlot, unknown>>,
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

/** Formats an aspect ratio token for UI pills and accessibility labels (`auto` -> `自动`). */
export function formatStylingAspectRatioLabel(ratio: IdentityAspectRatio): string {
  return ratio === 'auto' ? '自动' : ratio;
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


export function sameSelectionPicks(actual?: string[], presetPicks?: string[]): boolean {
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

export function appendOptionPromptFragments(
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

export function getStylingCategoryLabel(categoryId: string, fallbackEn?: string): string {
  return STYLING_CATEGORY_LABELS_ZH[categoryId] ?? fallbackEn ?? categoryId;
}

export function getStylingOptionLabel(optionId: string, fallbackEn?: string): string {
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


let cachedStylingMenuById: Map<string, StylingMenuCategorySpec> | null = null;
export const STYLING_MENU_CATEGORY_BY_ID = {
  get(id: string): StylingMenuCategorySpec | undefined {
    if (!cachedStylingMenuById) {
      cachedStylingMenuById = new Map(STYLING_MENU_CATEGORIES.map((c) => [c.id, c]));
    }
    return cachedStylingMenuById.get(id);
  },
};

let cachedStylingMenuBySlot: Map<StylingRefSlot, StylingMenuCategorySpec> | null = null;
export const STYLING_MENU_CATEGORY_BY_SLOT = {
  get(slot: StylingRefSlot): StylingMenuCategorySpec | undefined {
    if (!cachedStylingMenuBySlot) {
      cachedStylingMenuBySlot = new Map();
      for (const cat of STYLING_MENU_CATEGORIES) {
        if (cat.slot) cachedStylingMenuBySlot.set(cat.slot, cat);
      }
    }
    return cachedStylingMenuBySlot.get(slot);
  },
};

const taxonomyIndexCache = new WeakMap<StylingTaxonomyData, Map<string, IndexedStylingCategory>>();
const mergedHairOptionsCache = new WeakMap<StylingTaxonomyCategory, StylingTaxonomyOption[]>();
const mergedHairCategoryByBaseUrlCache = new WeakMap<
  StylingTaxonomyCategory,
  Map<string, StylingTaxonomyCategory>
>();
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
    const cacheKey = mediaBaseUrl?.trim() ?? '';
    let byBaseUrl = mergedHairCategoryByBaseUrlCache.get(cat);
    if (!byBaseUrl) {
      byBaseUrl = new Map();
      mergedHairCategoryByBaseUrlCache.set(cat, byBaseUrl);
    }
    const cachedCategory = byBaseUrl.get(cacheKey);
    if (cachedCategory) {
      return cachedCategory;
    }
    let options = mergedHairOptionsCache.get(cat);
    if (!options) {
      options = mergeFemaleHairstyleOptions(cat.options);
      mergedHairOptionsCache.set(cat, options);
    }
    const normalizedOptions = cacheKey
      ? options.map((opt) =>
          opt.imageUrl
            ? { ...opt, imageUrl: rewriteLegacyMediaUrl(opt.imageUrl, cacheKey) }
            : opt,
        )
      : options;
    const resolvedCategory: StylingTaxonomyCategory = {
      ...cat,
      template_slot: 'hair',
      options: normalizedOptions,
    };
    byBaseUrl.set(cacheKey, resolvedCategory);
    return resolvedCategory;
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


export function truncateRunes(input: string, maxRunes: number): string {
  const trimmed = input.trim();
  // UTF-16 code units are always >= Unicode scalar code points, so this avoids Array.from().
  if (trimmed.length <= maxRunes) {
    return trimmed;
  }
  const chars = Array.from(trimmed);
  return chars.length <= maxRunes ? trimmed : chars.slice(0, maxRunes).join('');
}

/** Returns true when `/api/influencer/v1/options` advertises `retouch` in `styling.modes`. */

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
  if (item.title_zh?.trim()) return sanitizePublicStyleAssetTitle(item.title_zh);
  const suffix = item.title_key?.split('.').pop()?.trim().replace(/-/g, '_');
  if (suffix && STYLING_OPTION_LABELS_ZH[suffix]) return STYLING_OPTION_LABELS_ZH[suffix];
  const idSlug = item.id.replace(/^[a-z]+-/, '').replace(/-/g, '_');
  if (STYLING_OPTION_LABELS_ZH[idSlug]) return STYLING_OPTION_LABELS_ZH[idSlug];
  if (item.title?.trim()) return sanitizePublicStyleAssetTitle(item.title);
  return item.id;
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

/**
 * O(1) lightweight readiness check for StylingWorkbench keystrokes and tab switches.
 * Avoids running full prompt/payload compilation before the user actually submits.
 */
