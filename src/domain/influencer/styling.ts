import {
  FEMALE_HAIRSTYLE_CORE_TAXONOMY_OPTIONS,
  FEMALE_HAIRSTYLE_LABELS_ZH,
  buildHairstyleTransferPromptFragment,
  getFemaleHairstyleById,
  mergeFemaleHairstyleOptions,
} from './hairstyles';
import type { ImageModelPriceEntry } from './pricing';
import { quoteIdentityGenerationCredits } from './pricing';
import { isPublicStyleKey } from './public-style-assets';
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
  StylingRefSlot,
  StylingReferenceInput,
  StylingTaxonomyCategory,
  StylingTaxonomyData,
  StylingTaxonomyOption,
} from './types';

export type IdentityStudioMode = 'styling' | 'character';

export type StylingGenerationTierId = 'fast' | 'natural' | 'studio';

export interface StylingMenuCategorySpec {
  id: 'preset' | string;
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

export interface StylingRecipePromptSlots {
  makeup: string;
  hair: string;
  costume: string;
  pose: string;
  scene: string;
  style: string;
}

export const STYLING_IDENTITY_FIDELITY_ANCHOR =
  '严格保持参考图人物的真实面部五官比例、骨相结构与个人辨识度特征，呈现自然真实皮肤微纹理与脸颈肤色统一，禁止过度磨皮、假面塑料感、发腮或五官畸变';

export interface StylingPresetSpec {
  id: string;
  label: string;
  category: StylingPresetCategoryId;
  scenario: 'short_video' | 'graphic_post' | 'both';
  summaryZh: string;
  previewAssetKey: StylingPresetAssetKey;
  aspectRatio: IdentityAspectRatio;
  framing: IdentityFraming;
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

export interface StylingCompileInput {
  subjectImages: string[];
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  presetId?: string;
  prompt?: string;
  aspectRatio: IdentityAspectRatio;
  framing: IdentityFraming;
  modelId: string;
  modelVersion?: IdentityModelVersion;
  resolution: IdentityResolution;
  taxonomy?: StylingTaxonomyData;
  models?: StylingModelOption[];
  supportedReferenceSlots?: readonly StylingRefSlot[];
}

export interface CompiledStylingRequest {
  model: string;
  model_version?: IdentityModelVersion;
  resolution: IdentityResolution;
  aspect_ratio: IdentityAspectRatio;
  framing: IdentityFraming;
  subject_images: string[];
  references: (Omit<StylingReferenceInput, 'url'> & { url?: string })[];
  selection: Selection;
  preset_id?: string;
  prompt?: string;
}

export const STYLING_REF_SLOTS: readonly StylingRefSlot[] = [
  'hair',
  'costume',
  'accessory',
  'scene',
  'style',
  'pose',
  'furniture',
  'animal',
];

export const STYLING_ASPECT_RATIOS: readonly { value: IdentityAspectRatio; label: string }[] = [
  { value: '3:4', label: '3:4' },
  { value: '9:16', label: '9:16' },
  { value: '1:1', label: '1:1' },
];

export const STYLING_FRAMINGS: readonly { value: IdentityFraming; label: string }[] = [
  { value: 'closeup', label: '特写' },
  { value: 'half_body', label: '半身' },
  { value: 'full_body', label: '全身' },
];

export const STYLING_MENU_CATEGORIES: readonly StylingMenuCategorySpec[] = [
  { id: 'preset', label: '套装' },
  { id: 'makeup', label: '妆容' },
  { id: 'hair', label: '发型', slot: 'hair', subCategoryId: 'hair_colour' },
  { id: 'costume', label: '服饰', slot: 'costume' },
  { id: 'accessory', label: '饰品', slot: 'accessory' },
  { id: 'scene', label: '场景', slot: 'scene' },
  { id: 'style', label: '风格', slot: 'style' },
  { id: 'pose', label: '姿势', slot: 'pose' },
  { id: 'body_type', label: '身形' },
  { id: 'furniture', label: '道具', slot: 'furniture' },
  { id: 'animal', label: '萌宠', slot: 'animal' },
];

export const STYLING_CATEGORY_LABELS_ZH: Record<string, string> = {
  preset: '套装',
  body_type: '身形',
  makeup: '妆容',
  hair: '发型',
  hair_colour: '发色',
  accessory: '饰品',
  costume: '服饰',
  pose: '姿势',
  scene: '场景',
  style: '风格',
  furniture: '道具',
  animal: '萌宠',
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
  no_makeup: '素颜清透',
  fresh_daily: '清透日常',
  soft_glam: '氛围微醺',
  editorial_bold: '立体轻欧美',
  retro_red_lip: '复古正红',
  cool_smoky: '冷调小烟熏',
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
  // animal
  sitting_cat: '乖巧坐猫',
  companion_dog: '伴侣犬',
  standing_rabbit: '蓬松小兔',
  standing_horse: '优雅骏马',
  deer_standing: '林间梅花鹿',
  sitting_fox: '灵动红狐',
};

export const FALLBACK_STYLING_TAXONOMY: StylingTaxonomyData = {
  version: 2,
  aspect_ratios: ['3:4', '9:16', '1:1', '16:9'],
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
      kind: 'color',
      max: 1,
      default_open: true,
      options: [
        { id: 'no_makeup', label_en: 'Bare skin', swatch: '#f0d9cd' },
        { id: 'fresh_daily', label_en: 'Fresh natural', swatch: '#e4988a' },
        { id: 'soft_glam', label_en: 'Soft glam', swatch: '#d46e66' },
        { id: 'editorial_bold', label_en: 'Editorial bold', swatch: '#9d353c' },
        { id: 'retro_red_lip', label_en: 'Classic crimson', swatch: '#b81d2c' },
        { id: 'cool_smoky', label_en: 'Cool smoky', swatch: '#625263' },
      ],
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
      options: [
        { id: 'ming_armchair', label_en: 'Ming armchair', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/furniture/grey/w900/furniture_F024_front.webp' },
        { id: 'accent_armchair', label_en: 'Accent armchair', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/furniture/grey/w900/furniture_F003_front.webp' },
        { id: 'rattan_chair', label_en: 'Rattan chair', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/furniture/grey/w900/furniture_F004_front.webp' },
        { id: 'marble_table', label_en: 'Marble bistro table', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/furniture/grey/w900/furniture_F017_front.webp' },
        { id: 'oak_dining_chair', label_en: 'Oak dining chair', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/furniture/grey/w900/furniture_F001_front.webp' },
        { id: 'step_ladder', label_en: 'Wooden step ladder', imageUrl: 'https://files.omnimux.ai/reference-templates/shisei/v1/furniture/grey/w900/furniture_F036_front.webp' },
      ],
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
    summaryZh: '新中式清冷美人，微醺柳叶眉与柔雾豆沙唇，低挽发髻点缀玉簪，宋锦提花立领盘扣配青瓦竹影柔光',
    previewAssetKey: 'starmiroChineseStyle',
    aspectRatio: '3:4',
    framing: 'half_body',
    selection: {
      makeup: ['soft_glam'],
      hair: ['low_bun'],
      hair_colour: ['hc_black'],
      accessory: ['hair_clip'],
      scene: ['garden_courtyard'],
      style: ['magazine_editorial'],
    },
    references: {
      costume: {
        slot: 'costume',
        template_id: 'costume-new-chinese',
        variant: 'front',
        url: '/api/reference-templates/costume-new-chinese/asset/front',
        title: '新中式丝绸立领',
      },
      pose: {
        slot: 'pose',
        template_id: 'pose-stand-front',
        variant: 'mannequin',
        url: '/api/reference-templates/pose-stand-front/asset/mannequin',
        title: '正视站姿',
      },
    },
    promptSlots: {
      makeup: '东亚清冷微醺国风妆容，细长柔雾柳叶眉，清透哑光底妆与低饱和豆沙红唇，眼下轻扫淡粉腮红',
      hair: '乌黑浓密秀发低挽发髻，耳侧垂落几缕轻盈碎发，发间点缀温润玉质细簪',
      costume: '宋锦提花新中式丝绸立领盘扣上衣，真丝织锦暗纹光泽自然垂坠，辅以精致素雅耳坠',
      pose: '半身正面端庄微侧站姿，天鹅颈舒展沉肩，手指轻点下颌旁，眼神清冽望向镜头',
      scene: '中式青瓦竹影庭院，背景浅景深虚化淡雅廊檐与早春枝影',
      style: '85mm 人像杂志棚拍质感，柔和天光漫射勾勒发丝边缘，冷暖克制的东方胶片色调',
    },
  },
  {
    id: 'styling-sweet-home-knit',
    label: '纯欲居家暖光',
    category: 'live_warmup',
    scenario: 'short_video',
    summaryZh: '纯欲氛围居家女主播，碎钻卧蚕与水光裸粉唇，黑茶微卷长发，奶油露肩马海毛针织配暖光卧室背景',
    previewAssetKey: 'starmiroHomeKnit',
    aspectRatio: '9:16',
    framing: 'half_body',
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
      makeup: '韩系纯欲水光妆容，清透冷白好气色底妆，细闪卧蚕提亮与野生眉，水润嘟嘟裸粉水光唇',
      hair: '高颅顶深黑茶色微卷长发，发丝蓬松有空气感与自然碎刘海修饰脸型',
      costume: '奶油米白色软糯露肩马海毛针织开衫，清晰呈现细腻毛绒织物肌理与优雅锁骨线条',
      pose: '半身竖屏构图，单手比心或轻搭锁骨旁，微歪头舒展肩颈，神态松弛带微醺亲和感',
      scene: '暖木米白色简约居家卧室窗边环境，柔和暖调台灯散景烘托夜晚开播前氛围',
      style: '9:16 短视频高点击封面光影，奶油柔焦侧逆光打亮发丝与眼神光，顶部保留适度呼吸留白',
    },
  },
  {
    id: 'styling-kpop-stage',
    label: '女团打歌舞台',
    category: 'live_warmup',
    scenario: 'short_video',
    summaryZh: '韩系女团舞台质感，水光透亮底妆与立体眼妆，高颅顶蓬松长发，金属链条白色打歌套装配舞台轮廓光',
    previewAssetKey: 'starmiroKpopStage',
    aspectRatio: '9:16',
    framing: 'full_body',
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
      makeup: '高清防吃妆女团舞台妆，立体小烟熏眼线与眼头微闪高光，清透水光肌与亮泽西柚红唇',
      hair: '高颅顶蓬松深棕长卷发，动态飘逸发丝呈现舞台舞动韵律感',
      costume: '纯白修身吊带短上衣搭配百褶短裙与银色金属链条腰饰，剪裁利落显高腰长腿比例',
      pose: '全身或四分之三身甜辣打歌定格站姿，核心收紧微倾肩线，眼神自信聚焦镜头',
      scene: '暗调演唱会打歌舞台背景，地面微反光与远处柔粉紫舞台追光灯柱散景',
      style: '高质感时尚舞台抓拍，清晰面光配合硬朗轮廓追光，保证人物面部肤色纯净通透',
    },
  },
  {
    id: 'styling-night-flash',
    label: '微醺夜色闪拍',
    category: 'live_warmup',
    scenario: 'short_video',
    summaryZh: '夜间直闪微醺氛围，光泽浆果粉唇与颊骨细闪，深黑茶碎发微动，黑色露肩缎边针织配暗房暖灯散景',
    previewAssetKey: 'starmiroNightFlash',
    aspectRatio: '9:16',
    framing: 'half_body',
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
      makeup: '夜间氛围微醺浓颜妆，干净骨相修容与颧骨细闪高光，水润光泽浆果粉唇，保留清晰眼线细节',
      hair: '深棕波浪长发垂落锁骨，额前轻盈八字碎发在直闪光下呈现丝缕高光',
      costume: '黑色细罗纹针织一字露肩修身上衣，领口配低调黑色缎面滚边，凸显精致肩颈轮廓',
      pose: '半身近景松弛坐姿微倾，双眸微抬注视镜头，唇微张自然有呼吸感',
      scene: '深邃静谧的夜间酒廊或暗调室内背景，远处点缀极克制的暖黄小台灯散景',
      style: 'CCD 机顶直闪夜间人像美学，人脸皮肤通透明亮与深暗背景形成高对比质感',
    },
  },
  {
    id: 'styling-bare-clean',
    label: '白开水伪素颜',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: '清透白开水伪素颜，野生眉与自然裸粉唇，蓬松长发垂肩，挺括象牙白亚麻衬衫配窗边漫射日光',
    previewAssetKey: 'starmiroBareClean',
    aspectRatio: '3:4',
    framing: 'half_body',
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
      makeup: '极致清透的白开水伪素颜妆，原生好皮肤微哑光通透感，自然根根分明野生眉与素雅豆沙裸唇',
      hair: '深黑茶色自然微卷长发，发顶蓬松不贴头皮，耳侧保留自然碎发轮廓',
      costume: '微松弛象牙白天然亚麻衬衣，保留细腻棉麻织纹与自然衣领褶皱，干净利落',
      pose: '半身正面松弛站姿或轻倚窗边，肩线放松，神态平和干净直视镜头',
      scene: '明亮白纱窗帘与浅米色极简粉墙室内空间，构图顶部预留干净呼吸感留白方便做图文封面',
      style: '自然窗光原相机纪实人像，柔和平滑漫射日光，零滤镜过曝与零塑料磨皮感',
    },
  },
  {
    id: 'styling-cafe-film',
    label: '午后咖啡胶片',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: '午后咖啡窗边胶片，自然裸妆与法式大波浪，燕麦针织配金属细框墨镜，35mm 暖木光影定格松弛下午茶',
    previewAssetKey: 'starmiroCafeFilm',
    aspectRatio: '3:4',
    framing: 'half_body',
    selection: {
      makeup: ['no_makeup'],
      hair: ['soft_waves'],
      pose: ['seated_poise'],
    },
    references: {
      costume: {
        slot: 'costume',
        template_id: 'costume-summer-linen',
        variant: 'default',
        url: '/api/reference-templates/costume-summer-linen/asset/default',
        title: '亚麻纯色套',
      },
      scene: {
        slot: 'scene',
        template_id: 'scene-warm-cafe',
        variant: 'default',
        url: '/api/reference-templates/scene-warm-cafe/asset/default',
        title: '暖木咖啡窗',
      },
      style: {
        slot: 'style',
        template_id: 'style-film-35mm',
        variant: 'default',
        url: '/api/reference-templates/style-film-35mm/asset/default',
        title: '35mm 胶片',
      },
      accessory: {
        slot: 'accessory',
        template_id: 'accessory-metal-sunglasses',
        variant: 'default',
        url: '/api/reference-templates/accessory-metal-sunglasses/asset/default',
        title: '细框金属墨镜',
      },
    },
    promptSlots: {
      makeup: '清透午后自然淡妆，细腻皮肤肌理配柔和暖橘腮红与半哑光奶茶粉唇',
      hair: '慵懒法式深棕微卷长发，头顶轻架一副极简细框金属太阳镜增添时髦细节',
      costume: '燕麦米色圆领宽松麻花针织衫，柔和棉毛线纹理在午后阳光下质感温润',
      pose: '靠坐木质咖啡桌旁，一手自然轻搭桌面粗陶拉花拿铁旁，微侧倾身望向镜头',
      scene: '阳光斜照的原木风格咖啡馆窗边，窗外绿植藤蔓影影绰绰，木桌投射斑驳午后光斑',
      style: '35mm 柯达胶片人像色调，细腻自然胶片颗粒，温暖治愈的日常图文 Plog 质感',
    },
  },
  {
    id: 'styling-jp-window',
    label: '日系氧气窗光',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: '日系清透氧气窗光，空气碎刘海与蜜桃淡唇，米白罗纹针织配白纱晨光，近景特写凸显通透呼吸感',
    previewAssetKey: 'starmiroJpWindow',
    aspectRatio: '3:4',
    framing: 'closeup',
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
      makeup: '日系通透氧气淡妆，清澈眼眸高光与淡粉色腮红，柔雾哑光蜜桃粉唇，保留自然皮肤呼吸感',
      hair: '轻盈空气感碎刘海配深棕层次长发，细碎发丝被清晨逆光微微照亮',
      costume: '米杏色软糯圆领罗纹针织毛衣，宽松慵懒领口凸显柔美颈线',
      pose: '头肩近景微侧构图，下颌微收眼神温柔沉静望向镜头，神态自然不刻意',
      scene: '极简白纱窗帘前清爽浅色空间，半透窗纱过滤出干净柔和的清冷晨光',
      style: '日系 85mm 大光圈浅景深胶片人像，低饱和清冷蓝白空气感色调',
    },
  },
  {
    id: 'styling-polaroid-diary',
    label: '拍立得日记',
    category: 'post_cover',
    scenario: 'graphic_post',
    summaryZh: '复古拍立得直闪日记，红润腮红与玻璃唇，米蓝条纹毛衣托腮歪头，暖调室内抓拍营造真实生活感',
    previewAssetKey: 'starmiroPolaroidDiary',
    aspectRatio: '3:4',
    framing: 'half_body',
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
      makeup: '甜美元气直闪淡妆，面中水润苹果肌腮红配水亮蜜桃玻璃唇，保留清新眼妆与真睫毛纹理',
      hair: '深棕蓬松长发自然披散，额前发丝微卷灵动，整体轻松日常',
      costume: '米白与藏蓝横条纹粗针织休闲毛衣，舒适柔软的廓形袖口带来松弛感',
      pose: '半身歪头甜笑，单手手背轻贴脸颊旁做托腮动作，神态俏皮自然',
      scene: '温暖柔和的日常家居室内墙面背景，带有生活气息的隐约门框与挂画虚化',
      style: '满画幅复古拍立得机顶直闪纪实摄影，细微胶片颗粒与柔和暖调闪光质感，严禁添加任何白边边框或日期水印',
    },
  },
  {
    id: 'styling-evening-editorial',
    label: '财阀千金晚宴',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '富家千金晚宴大片，立体骨相浓颜妆，黑金重工丝绒抹胸礼服配钻石垂坠耳饰，水晶灯暖金背景回眸定格',
    previewAssetKey: 'starmiroGalaVelvet',
    aspectRatio: '9:16',
    framing: 'half_body',
    selection: {
      makeup: ['editorial_bold'],
      hair: ['soft_waves'],
      scene: ['art_gallery'],
    },
    references: {
      costume: {
        slot: 'costume',
        template_id: 'costume-evening-blazer',
        variant: 'default',
        url: '/api/reference-templates/costume-evening-blazer/asset/default',
        title: '深宵丝绒礼服',
      },
      style: {
        slot: 'style',
        template_id: 'style-mono-editorial',
        variant: 'default',
        url: '/api/reference-templates/style-mono-editorial/asset/default',
        title: '杂志轮廓光',
      },
      pose: {
        slot: 'pose',
        template_id: 'pose-editorial-walk',
        variant: 'depth',
        url: '/api/reference-templates/pose-editorial-walk/asset/depth',
        title: '自然行进',
      },
    },
    promptSlots: {
      makeup: '千金立体骨相精致妆容，清晰轮廓修容、深邃眼妆与缎面微醺玫瑰红唇，全身冷白皮肤质均匀通透',
      hair: '奢华浓密黑茶大波浪长卷发，蓬松高颅顶搭配高定钻石水滴垂坠耳饰',
      costume: '黑色哑光丝绒抹胸高定晚礼服，胸腰缀以精致香槟金珠片刺绣暗纹，剪裁贴合凸显天鹅颈与肩背线条',
      pose: '优雅侧身回眸姿态，肩头微沉回望镜头，兼顾端庄千金气场与松弛神态',
      scene: '金碧辉煌的高级宴会厅或晚宴长廊，背景虚化出璀璨柔暖水晶吊灯光斑',
      style: '时尚大片杂志级轮廓光影，暗部层次细腻，高定丝绒质感与皮肤光泽分毫毕现',
    },
  },
  {
    id: 'styling-sunset-coast',
    label: '落日海岛吊带',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '黄金时刻海岛逆光，海风吹拂长发回眸，香槟真丝度假吊带长裙，落日橘金海面波光映亮通透侧颜',
    previewAssetKey: 'starmiroSunsetBeach',
    aspectRatio: '9:16',
    framing: 'half_body',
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
      makeup: '海岛度假水光氛围妆，日落暖光晕染的微醺杏粉颊彩与水润粉红唇，皮肤呈现自然透亮光采',
      hair: '海风轻拂的凌乱感深棕大波浪长发，发丝在夕阳逆光中呈现金色发缘光晕',
      costume: '香槟金真丝百褶露背细吊带度假长裙，轻盈真丝面料随海风自然飘逸垂坠',
      pose: '侧身背对海平线优雅回眸，露出纤细肩背线条，神情温柔松弛看镜头',
      scene: '黄金时刻日落海滩，海面闪烁碎金般橘红晚霞波光与柔和浪花',
      style: '电影感黄金时刻逆光人像，面部受温暖海面反射光充分照亮不发黑，浪漫胶片氛围',
    },
  },
  {
    id: 'styling-hk-retro',
    label: '90s 港风胶片',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '90 年代港片复古美人，雾面正红唇与蓬松海藻卷发，深灰复古西装配象牙真丝衬衫，暖黄港街霓虹夜景散景',
    previewAssetKey: 'starmiroHkRetro',
    aspectRatio: '3:4',
    framing: 'half_body',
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
      makeup: '经典 90 年代港风明艳妆，挑眉毛流感清晰，干净哑光奶油肌搭配浓郁丝绒复古正红唇，眼神带故事感',
      hair: '浓密蓬松乌黑大波浪海藻卷发，八字分缝高颅顶自然修饰下颌线',
      costume: '复古宽松剪裁深炭灰羊毛西装外套内搭垂坠象牙白真丝开领衬衫，利落摩登',
      pose: '半身微侧站姿，下颌轻扬眼神直视镜头，展现松弛复古电影女主角气场',
      scene: '90 年代怀旧香港夜街背景，柔焦虚化的暖橙招牌灯牌与翡翠绿街景霓虹散景',
      style: '35mm 电影胶片质感，轻微高光晕影与细腻胶片颗粒，浓郁温暖且有暗部层次的港影色调',
    },
  },
  {
    id: 'styling-winter-snow',
    label: '冬日初雪氛围',
    category: 'editorial_mood',
    scenario: 'both',
    summaryZh: '冬日初雪清冷纯欲，微红鼻尖与莓果水光唇，落雪深棕微卷长发，米白羊绒大衣配绞花针织围巾与雪景散景',
    previewAssetKey: 'starmiroWinterSnow',
    aspectRatio: '3:4',
    framing: 'half_body',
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
      makeup: '冬日冻感纯欲妆，清透冷白肤质带冻伤感微醺腮红与鼻尖轻红，水润通透莓果玫瑰唇',
      hair: '深棕微卷长发自然披肩，发梢与头顶轻落几片晶莹细小雪花',
      costume: '高支数米白色羊绒翻领长款大衣，颈间厚实蓬松的奶油色粗棒针绞花羊毛围巾',
      pose: '双手插兜松弛站于雪中，面向镜头安静凝视，冬日故事感十足',
      scene: '飘着细雪的静谧冬日林荫街道，积雪树枝与远景建筑呈现干净冷调散景',
      style: '韩系 85mm 冬日清冷人像摄影，柔和阴天漫射雪光提亮肤色，干净通透无杂色',
    },
  },
  {
    id: 'styling-urban-minimal',
    label: '极简通勤街拍',
    category: 'ootd_fashion',
    scenario: 'both',
    summaryZh: '高级感都市通勤 OOTD，清透日常伪素颜，微卷长发配深棕羊毛廓形西装与白内搭，石砖街头自然街拍抓拍',
    previewAssetKey: 'starmiroStreetOotd',
    aspectRatio: '3:4',
    framing: 'full_body',
    selection: {
      makeup: ['fresh_daily'],
      hair: ['sleek_straight'],
      style: ['natural_photo'],
    },
    references: {
      costume: {
        slot: 'costume',
        template_id: 'costume-smart-trench',
        variant: 'default',
        url: '/api/reference-templates/costume-smart-trench/asset/default',
        title: '沙色风衣',
      },
      scene: {
        slot: 'scene',
        template_id: 'scene-sunlit-studio',
        variant: 'default',
        url: '/api/reference-templates/scene-sunlit-studio/asset/default',
        title: '日光纯底棚',
      },
      pose: {
        slot: 'pose',
        template_id: 'pose-stand-three-quarter',
        variant: 'mannequin',
        url: '/api/reference-templates/pose-stand-three-quarter/asset/mannequin',
        title: '微侧四分之三',
      },
    },
    promptSlots: {
      makeup: '高级清透都市通勤妆，自然柔和修容与低饱和豆沙玫瑰唇，突出干练气质',
      hair: '垂顺蓬松深棕偏分长发，随步伐自然轻拂肩头',
      costume: '挺括深暖棕呢料廓形西装外套内搭简洁白色罗纹打底衫，配黑色高腰西裤、细皮带与质感黑皮革单肩包，面料褶皱自然真实',
      pose: '自然松弛的街头行进抓拍姿态，一手轻挽包带一手微插兜，比例修长',
      scene: '现代简约欧式石材建筑街角人行道，行人与梧桐树影自然虚化',
      style: '街拍 OOTD 纪实摄影，柔和阴天漫射自然光还原服装真实版型与羊毛肌理',
    },
  },
  {
    id: 'styling-quiet-luxury',
    label: '静奢老钱针织',
    category: 'ootd_fashion',
    scenario: 'graphic_post',
    summaryZh: '静奢老钱风穿搭质感，低饱和莫兰迪柔雾妆，燕麦羊绒高领叠穿驼色披肩针织配极简金耳钉，洞石美术馆柔光',
    previewAssetKey: 'starmiroQuietLuxury',
    aspectRatio: '3:4',
    framing: 'half_body',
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
      makeup: '静奢低饱和莫兰迪高级妆，哑光奶油肌与克制灰棕鼻影，知性雾面裸杏豆沙唇',
      hair: '深棕柔和微卷发轻挽至耳后，露出小巧精致的极简雕塑感黄金豆豆耳钉',
      costume: '燕麦灰米色高领羊绒套头毛衣，肩头随意系搭一件焦糖驼色羊毛针织衫，高定针织织纹清晰松软',
      pose: '半身端庄优雅站姿轻倚石台，双手自然交叠身前，神态从容淡定',
      scene: '米色天然洞石墙面的极简当代美术馆室内空间，几何线条干净高级',
      style: '老钱风时装画报摄影，柔和漫射天光突出羊绒材质质感与暖大地色系协调感',
    },
  },
  {
    id: 'styling-y2k-street',
    label: '千禧辣妹 Y2K',
    category: 'ootd_fashion',
    scenario: 'short_video',
    summaryZh: '千禧辣妹街头潮搭，清透高亮微闪水光妆，黑白拼色机车短夹克配白背心与银链高腰宽牛仔，暮色蓝调街拍',
    previewAssetKey: 'starmiroY2kStreet',
    aspectRatio: '9:16',
    framing: 'full_body',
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
      makeup: '冷调甜酷 Y2K 辣妹妆，眼尾细钻闪片点缀与颧骨清冷高光，水亮冰透粉棕唇釉',
      hair: '乌黑高颅顶顺直分层长发，微风吹起轻盈额前发丝',
      costume: '利落黑白拼色银拉链短款皮夹克，内搭纯白罗纹修身短背心与复古水洗高腰阔腿牛仔裤，腰间配银色金属链条腰链，拉长腿部比例',
      pose: '四分之三身自信街头辣妹站姿，单手轻插裤袋，微酷直视镜头',
      scene: '蓝调暮色现代都市街区，临街金属卷帘门、暖黄橱窗光与远景街头路灯相映',
      style: '冷调直闪千禧街拍大片感，鲜明服装皮革纹理与干净清透肌肤高光对比',
    },
  },
  {
    id: 'styling-kr-portrait',
    label: '韩系轻肖像',
    category: 'studio_portrait',
    scenario: 'graphic_post',
    summaryZh: '高级感韩系轻肖像，清透水光胶原肌，高颅顶黑茶垂顺发配浅米利落西装与白打底，极简暖灰棚拍适合头像封面',
    previewAssetKey: 'starmiroKrPortrait',
    aspectRatio: '3:4',
    framing: 'closeup',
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
      makeup: '韩系高级水光轻肖像妆，通透健康瓷白水光肌，温和自然弯眉、眼下干净提亮与珊瑚玫瑰缎面唇',
      hair: '深黑茶色垂顺光泽长发轻别耳后，显高颅顶蓬松度，佩戴极简小巧珍珠银耳钉',
      costume: '剪裁挺括的浅奶米色平驳领轻量西装外套内搭干净纯白圆领内搭，显肩颈挺拔',
      pose: '正脸微倾肩近景轻肖像构图，面部居中端正，嘴角带克制温柔的自信浅笑',
      scene: '干净无杂质的浅暖灰专业影棚纯色无缝背景板，突出人物面部主体',
      style: '专业韩国影楼蝴蝶光柔光箱打光，发丝边缘微弱轮廓光分离背景，清晰自然皮肤质感',
    },
  },
];

export const DEFAULT_STYLING_PRESET: StylingPresetSpec = STYLING_PRESETS[0];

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
  const normActual = (actual ?? []).map((x) => x.trim()).filter((x) => x && x !== 'keep_original');
  if (normActual.length === 0) return true;
  const normPreset = (presetPicks ?? []).map((x) => x.trim()).filter((x) => x && x !== 'keep_original');
  if (normActual.length !== normPreset.length) return false;
  return normActual.every((val, idx) => val === normPreset[idx]);
}

/**
 * Compiles a structured 6-slot recipe prompt for styling generation while suppressing
 * any slot overridden by user taxonomy picks, gallery references, or custom uploads.
 */
export function compileStylingRecipePrompt(params: {
  presetId?: string;
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploadSlots?: StylingCustomUploadMap;
  userPrompt?: string;
  taxonomy?: StylingTaxonomyData;
  maxRunes?: number;
}): string | undefined {
  const maxRunes = params.maxRunes ?? 2000;
  const trimmedUser = (params.userPrompt ?? '').replace(/·/g, ' ').trim();
  const preset = params.presetId
    ? STYLING_PRESETS.find((p) => p.id === params.presetId)
    : undefined;

  const hasHairReference = Boolean(params.customUploadSlots?.hair || params.references?.hair);
  const selectedHairId = params.selection.hair?.[0]?.trim() || undefined;
  const gatewayHairCat = params.taxonomy?.categories?.find((c) => c.id === 'hair');
  const isSelectedHairInGatewayTaxonomy = !selectedHairId
    ? true
    : gatewayHairCat
      ? gatewayHairCat.options.some((o) => o.id === selectedHairId)
      : Boolean(getFemaleHairstyleById(selectedHairId)?.isExistingStylingId);
  const selectedHairColourId = params.selection.hair_colour?.[0]?.trim() || undefined;
  const selectedHairColourLabel = selectedHairColourId
    ? getStylingOptionLabel(selectedHairColourId)
    : undefined;
  const hairDirective = buildHairstyleTransferPromptFragment({
    hasHairReference,
    hairRefTitle: params.references?.hair?.title,
    selectedHairId,
    selectedHairColourLabel,
    isSelectedHairInGatewayTaxonomy,
  });

  if (!preset) {
    if (!hairDirective) {
      return trimmedUser ? truncateRunes(trimmedUser, maxRunes) : undefined;
    }
    if (!trimmedUser) {
      return truncateRunes(hairDirective, maxRunes);
    }
    const suffix = `补充要求：${trimmedUser}`;
    const suffixRunes = Array.from(suffix);
    if (suffixRunes.length >= maxRunes) {
      return suffixRunes.slice(0, maxRunes).join('');
    }
    const budget = maxRunes - suffixRunes.length - 1;
    const trimmedHair = truncateRunes(hairDirective, Math.max(0, budget));
    return trimmedHair ? `${trimmedHair}。${suffix}` : suffix;
  }

  const refOverridden = (slot: StylingRefSlot): boolean => {
    if (params.customUploadSlots?.[slot]) return true;
    const actualRef = params.references?.[slot];
    if (!actualRef) return false;
    const presetRef = preset.references[slot];
    if (!presetRef) return true;
    if (actualRef.template_id && presetRef.template_id) {
      return actualRef.template_id !== presetRef.template_id;
    }
    return actualRef.url !== presetRef.url;
  };

  const parts: string[] = [STYLING_IDENTITY_FIDELITY_ANCHOR];
  if (sameSelectionPicks(params.selection.makeup, preset.selection.makeup)) {
    parts.push(preset.promptSlots.makeup);
  }
  if (
    !refOverridden('hair') &&
    sameSelectionPicks(params.selection.hair, preset.selection.hair) &&
    sameSelectionPicks(params.selection.hair_colour, preset.selection.hair_colour)
  ) {
    parts.push(preset.promptSlots.hair);
  } else if (hairDirective) {
    parts.push(hairDirective);
  }
  if (
    !refOverridden('costume') &&
    !refOverridden('accessory') &&
    sameSelectionPicks(params.selection.costume, preset.selection.costume) &&
    sameSelectionPicks(params.selection.accessory, preset.selection.accessory)
  ) {
    parts.push(preset.promptSlots.costume);
  }
  if (!refOverridden('pose') && sameSelectionPicks(params.selection.pose, preset.selection.pose)) {
    parts.push(preset.promptSlots.pose);
  }
  if (!refOverridden('scene') && sameSelectionPicks(params.selection.scene, preset.selection.scene)) {
    parts.push(preset.promptSlots.scene);
  }
  if (!refOverridden('style') && sameSelectionPicks(params.selection.style, preset.selection.style)) {
    parts.push(preset.promptSlots.style);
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

/** Returns the confirmation CTA label for a previewed preset or template card. */
export function resolveStylingPreviewActionLabel(params: {
  catId: string;
  isSelected: boolean;
}): string {
  if (params.isSelected) return '已选用';
  return params.catId === 'preset' ? '选用此套装' : '选用此模板';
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
    aspectRatios: ['3:4', '9:16', '1:1', '16:9'],
  },
  {
    id: 'nano-banana-3',
    available: true,
    maxReferenceImages: 14,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: ['3:4', '9:16', '1:1', '16:9'],
  },
  {
    id: 'nano-banana-2-lite',
    available: true,
    maxReferenceImages: 14,
    resolutions: ['1K'],
    defaultResolution: '1K',
    aspectRatios: ['3:4', '9:16', '1:1', '16:9'],
  },
  {
    id: 'nano-banana-2',
    available: true,
    maxReferenceImages: 14,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: ['3:4', '9:16', '1:1', '16:9'],
  },
  {
    id: 'nano-banana-pro',
    available: true,
    maxReferenceImages: 14,
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    aspectRatios: ['3:4', '9:16', '1:1', '16:9'],
  },
];

export function getStylingCategoryLabel(categoryId: string, fallbackEn?: string): string {
  return STYLING_CATEGORY_LABELS_ZH[categoryId] ?? fallbackEn ?? categoryId;
}

export function getStylingOptionLabel(optionId: string, fallbackEn?: string): string {
  return STYLING_OPTION_LABELS_ZH[optionId] ?? fallbackEn ?? optionId;
}

export function isTrustedTemplateOrCdnUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  return (
    trimmed.startsWith('/api/reference-templates/') ||
    trimmed.startsWith('https://files.omnimux.ai/reference-templates/')
  );
}

export function resolveStylingPreviewSource(
  rawUrlOrAsset: string | number | undefined,
  apiBaseUrl: string,
): string | number | undefined {
  if (rawUrlOrAsset === undefined || rawUrlOrAsset === '') return undefined;
  if (typeof rawUrlOrAsset === 'number') return rawUrlOrAsset;
  const trimmed = rawUrlOrAsset.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('/assets/')) {
    const cleanBase = apiBaseUrl.replace(/\/+$/, '');
    return cleanBase ? `${cleanBase}${trimmed}` : trimmed;
  }
  return trimmed;
}

export function getStylingCategory(
  taxonomy: StylingTaxonomyData | undefined,
  categoryId: string,
): StylingTaxonomyCategory | undefined {
  const source = taxonomy?.categories?.length ? taxonomy : FALLBACK_STYLING_TAXONOMY;
  return source.categories.find((c) => c.id === categoryId);
}

/** Returns a styling category merged with the built-in female hairstyle catalog when active. */
export function getMergedStylingCategory(
  taxonomy: StylingTaxonomyData | undefined,
  categoryId: string,
): StylingTaxonomyCategory | undefined {
  const cat = getStylingCategory(taxonomy, categoryId);
  if (!cat) return undefined;
  if (categoryId !== 'hair') return cat;
  return {
    ...cat,
    template_slot: 'hair',
    options: mergeFemaleHairstyleOptions(cat.options),
  };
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
  return slot !== 'hair';
}

export function findStylingOption(
  taxonomy: StylingTaxonomyData | undefined,
  categoryId: string,
  optionId: string,
): StylingTaxonomyOption | undefined {
  return getMergedStylingCategory(taxonomy, categoryId)?.options.find((o) => o.id === optionId);
}

export function isGarmentOrDiagramStylingSlot(categoryId: string): boolean {
  return (
    categoryId === 'costume' ||
    categoryId === 'accessory' ||
    categoryId === 'pose' ||
    categoryId === 'furniture'
  );
}

export function resolveStylingTierSpec(
  tierId: StylingGenerationTierId,
  capabilities?: StylingCapabilityOptions,
): StylingTierOptionSpec {
  const catalog = capabilities?.models?.length ? capabilities.models : DEFAULT_STYLING_MODELS;
  const hasAnyAvailable = catalog.some((m) => m.available);
  const availableList = hasAnyAvailable ? catalog.filter((m) => m.available) : catalog;
  const findAvail = (id: string) => availableList.find((m) => m.id === id);

  if (tierId === 'fast') {
    const gpt = findAvail('gpt-image-2.6');
    if (gpt) {
      return { id: 'fast', label: '快速 1K', modelId: gpt.id, modelVersion: 'flare', resolution: '1K' };
    }
    const lite = findAvail('nano-banana-2-lite');
    if (lite) {
      return { id: 'fast', label: '快速 1K', modelId: lite.id, resolution: '1K' };
    }
    const first = availableList[0] ?? DEFAULT_STYLING_MODELS[0];
    return {
      id: 'fast',
      label: '快速 1K',
      modelId: first.id,
      ...(first.defaultVersion ? { modelVersion: first.defaultVersion } : {}),
      resolution: '1K',
    };
  }

  if (tierId === 'natural') {
    const nb3 = findAvail('nano-banana-3');
    if (nb3) {
      return {
        id: 'natural',
        label: '写实 2K',
        modelId: nb3.id,
        resolution: nb3.resolutions.includes('2K') ? '2K' : nb3.defaultResolution,
      };
    }
    const pro = findAvail('nano-banana-pro') ?? findAvail('nano-banana-2') ?? findAvail('gpt-image-2.6');
    if (pro) {
      return {
        id: 'natural',
        label: '写实 2K',
        modelId: pro.id,
        ...(pro.id === 'gpt-image-2.6' ? { modelVersion: 'flare' as IdentityModelVersion } : {}),
        resolution: pro.resolutions.includes('2K') ? '2K' : pro.defaultResolution,
      };
    }
    const first = availableList[0] ?? DEFAULT_STYLING_MODELS[1];
    return {
      id: 'natural',
      label: '写实 2K',
      modelId: first.id,
      resolution: first.resolutions.includes('2K') ? '2K' : first.defaultResolution,
    };
  }

  const gpt = findAvail('gpt-image-2.6');
  if (gpt && gpt.versions?.includes('sunburst')) {
    return {
      id: 'studio',
      label: '精修 2K',
      modelId: gpt.id,
      modelVersion: 'sunburst',
      resolution: gpt.resolutions.includes('2K') ? '2K' : gpt.defaultResolution,
    };
  }
  const nb3 = findAvail('nano-banana-3') ?? findAvail('nano-banana-pro') ?? availableList[0] ?? DEFAULT_STYLING_MODELS[0];
  return {
    id: 'studio',
    label: '精修 2K',
    modelId: nb3.id,
    ...(nb3.id === 'gpt-image-2.6' ? { modelVersion: 'sunburst' as IdentityModelVersion } : {}),
    resolution: nb3.resolutions.includes('2K') ? '2K' : nb3.defaultResolution,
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
  const chars = Array.from(input.trim());
  return chars.length <= maxRunes ? chars.join('') : chars.slice(0, maxRunes).join('');
}

export function compileStylingRequestPayload(
  input: StylingCompileInput,
): { ok: true; payload: CompiledStylingRequest } | { ok: false; reason: string } {
  const subjects = input.subjectImages
    .map((u) => u.trim())
    .filter(Boolean)
    .slice(0, 3);
  if (subjects.length === 0) {
    return { ok: false, reason: '请先上传素颜原片' };
  }
  for (const subUrl of subjects) {
    if (isTrustedTemplateOrCdnUrl(subUrl)) {
      return { ok: false, reason: '原片仅限本人实拍照片，不能使用官方模板图片' };
    }
  }

  const taxonomy = input.taxonomy?.categories?.length ? input.taxonomy : FALLBACK_STYLING_TAXONOMY;
  const validCategories = new Map<string, StylingTaxonomyCategory>();
  for (const cat of taxonomy.categories) {
    validCategories.set(cat.id, cat);
  }

  const references: CompiledStylingRequest['references'] = [];
  const usedRefSlots = new Set<StylingRefSlot>();
  if (input.references) {
    for (const slot of STYLING_REF_SLOTS) {
      const ref = input.references[slot];
      if (!ref) continue;
      const url = ref.url.trim();
      if (ref.revision) {
        if (!isPublicStyleKey(ref.template_id) || !isPublicStyleKey(ref.revision) ||
            !isPublicStyleKey(ref.variant)) {
          return { ok: false, reason: '请重新选择素材参考' };
        }
      } else if (!url || url.includes('/influencer/options/')) {
        continue;
      }
      if (input.supportedReferenceSlots?.length && !input.supportedReferenceSlots.includes(slot)) {
        return { ok: false, reason: '当前服务端暂未开启该参考图槽位，请改用内置选项或补充描述' };
      }
      references.push({
        slot,
        ...(ref.revision ? { revision: ref.revision } : { url }),
        ...(ref.template_id?.trim() ? { template_id: ref.template_id.trim() } : {}),
        ...(ref.variant?.trim() ? { variant: ref.variant.trim() } : {}),
        ...(ref.title?.trim() ? { title: ref.title.trim() } : {}),
      });
      usedRefSlots.add(slot);
    }
  }

  const cleanSelection: Selection = {};
  for (const [catId, rawPicks] of Object.entries(input.selection)) {
    const catSpec = validCategories.get(catId);
    if (!catSpec || !Array.isArray(rawPicks)) continue;
    const slotForCat = catSpec.template_slot ?? (catId === 'hair' ? 'hair' : undefined);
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

  const trimmedPrompt = truncateRunes(input.prompt ?? '', 2000);
  if (
    references.length === 0 &&
    !hasSubstantiveStylingChange({
      selection: cleanSelection,
      prompt: trimmedPrompt,
    })
  ) {
    return { ok: false, reason: '请至少选择一项妆造参数、模板或补充描述' };
  }

  const models = input.models?.length ? input.models : DEFAULT_STYLING_MODELS;
  const modelSpec = models.find((m) => m.id === input.modelId) ?? models[0];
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

  const trimmedPresetId = input.presetId ? truncateRunes(input.presetId, 64) : undefined;

  return {
    ok: true,
    payload: {
      model: modelSpec.id,
      ...(resolvedModelVersion ? { model_version: resolvedModelVersion } : {}),
      resolution: resolvedResolution,
      aspect_ratio: input.aspectRatio,
      framing: input.framing,
      subject_images: subjects,
      references,
      selection: cleanSelection,
      ...(trimmedPresetId ? { preset_id: trimmedPresetId } : {}),
      ...(trimmedPrompt ? { prompt: trimmedPrompt } : {}),
    },
  };
}

export type StylingCustomUploadMap = Partial<
  Record<StylingRefSlot, { uri: string | number; bytes?: number; mimeType?: string }>
>;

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
    if (params.locks[s] && params.prevReferences[s]) references[s] = params.prevReferences[s];
  }
  for (const [s, ref] of Object.entries(params.preset.references)) {
    const slot = s as StylingRefSlot;
    if (!params.locks[slot] && ref) references[slot] = ref;
  }

  const customUploads: StylingCustomUploadMap = {};
  for (const s of Object.keys(params.prevCustomUploads) as StylingRefSlot[]) {
    if (params.locks[s] && params.prevCustomUploads[s]) {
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
    if (params.locks[s] && params.prevCustomUploads[s]) {
      customUploads[s] = params.prevCustomUploads[s];
    }
  }

  for (const cat of params.taxonomy.categories) {
    const slotForCat = cat.template_slot ?? (cat.id === 'hair' ? 'hair' : undefined);
    if (params.locks[cat.id]) {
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
    if (params.includeTemplateUrls !== false && slotForCat && pick.imageUrl && isTrustedTemplateOrCdnUrl(pick.imageUrl)) {
      references[slotForCat] = {
        slot: slotForCat,
        url: pick.imageUrl,
        title: getStylingOptionLabel(pick.id, pick.label_en),
      };
    }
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

export function applyGalleryTemplateToDraft(params: {
  catId: string;
  slot: StylingRefSlot;
  templateId: string;
  market?: StylingReferenceInput['market'];
  revision?: string;
  variantKey?: string;
  url: string;
  title: string;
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

  const customUploads = { ...params.prevCustomUploads };
  delete customUploads[params.slot];

  const references: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {
    ...params.prevReferences,
    [params.slot]: {
      slot: params.slot,
      url: params.url,
      template_id: params.templateId,
      ...(params.market ? { market: params.market } : {}),
      ...(params.revision ? { revision: params.revision } : {}),
      variant: params.variantKey || 'default',
      title: params.title,
    },
  };

  return { selection, references, customUploads };
}

export function isStylingPreviewSelected(params: {
  previewTarget: {
    catId: string;
    itemId: string;
    slot?: StylingRefSlot;
    isGalleryTemplate?: boolean;
    activeVariantKey?: string;
    revision?: string;
  } | null;
  selectedPresetId?: string;
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
}): boolean {
  const { previewTarget } = params;
  if (!previewTarget) return false;
  if (previewTarget.catId === 'preset') {
    return params.selectedPresetId === previewTarget.itemId;
  }
  if (previewTarget.isGalleryTemplate && previewTarget.slot) {
    const activeRef = params.references[previewTarget.slot];
    if (!activeRef || activeRef.template_id !== previewTarget.itemId ||
        activeRef.revision !== previewTarget.revision) return false;
    if (!previewTarget.activeVariantKey) return true;
    return (activeRef.variant || 'default') === previewTarget.activeVariantKey;
  }
  return params.selection[previewTarget.catId]?.[0] === previewTarget.itemId;
}

export function buildMultiviewHandoffFromStyling(params: {
  requestId: string;
  styledResultUrl: string;
  prompt?: string;
}): {
  request_id: string;
  model: 'gpt-image-2.6';
  model_version: 'sunburst';
  view_mode: 'multiview_8';
  aspect_ratio: '16:9';
  resolution: '2K';
  identity_lock: true;
  reference_images: [{ url: string; slot: 'front' }];
  prompt?: string;
} {
  return {
    request_id: params.requestId,
    model: 'gpt-image-2.6',
    model_version: 'sunburst',
    view_mode: 'multiview_8',
    aspect_ratio: '16:9',
    resolution: '2K',
    identity_lock: true,
    reference_images: [{ url: params.styledResultUrl, slot: 'front' }],
    ...(params.prompt?.trim() ? { prompt: truncateRunes(params.prompt, 4000) } : {}),
  };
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
