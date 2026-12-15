import type { ImageModelPriceEntry } from './identity-design';
import { quoteIdentityGenerationCredits } from './identity-design';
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
  | 'starmiroStreetOotd'
  | 'starmiroHomeKnit'
  | 'starmiroGalaVelvet';

export interface StylingPresetSpec {
  id: string;
  label: string;
  previewAssetKey: StylingPresetAssetKey;
  aspectRatio: IdentityAspectRatio;
  framing: IdentityFraming;
  selection: Selection;
  references: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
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
  { id: 'hair', label: '发型', subCategoryId: 'hair_colour' },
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
  sleek_straight: '黑长直垂顺',
  soft_waves: '法式大波浪',
  french_bob: '法式短波波',
  short_crop: '利落短发',
  high_ponytail: '高颅顶马尾',
  low_bun: '新中式低髻',
  wolf_cut: '层次碎发',
  braided_updo: '编发盘髻',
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
      options: [
        { id: 'sleek_straight', label_en: 'Sleek straight', imageUrl: 'https://files.omnimux.ai/influencer/options/a3e745dbb859375e.webp' },
        { id: 'soft_waves', label_en: 'Soft waves', imageUrl: 'https://files.omnimux.ai/influencer/options/a353499f086d853a.webp' },
        { id: 'french_bob', label_en: 'French bob', imageUrl: 'https://files.omnimux.ai/influencer/options/90035c5aeb6c6996.webp' },
        { id: 'short_crop', label_en: 'Short hair', imageUrl: 'https://files.omnimux.ai/influencer/options/d2068b388c72a384.webp' },
        { id: 'high_ponytail', label_en: 'High ponytail', imageUrl: 'https://files.omnimux.ai/influencer/options/676c6bbb8cc9861e.webp' },
        { id: 'low_bun', label_en: 'Low bun', imageUrl: 'https://files.omnimux.ai/influencer/options/d0e6d59542604a26.webp' },
        { id: 'wolf_cut', label_en: 'Layered cut', imageUrl: 'https://files.omnimux.ai/influencer/options/e2e710ef193bfb39.webp' },
        { id: 'braided_updo', label_en: 'Braided updo', imageUrl: 'https://files.omnimux.ai/influencer/options/567bf644b19fc741.webp' },
      ],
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
  },
  {
    id: 'styling-urban-minimal',
    label: '极简通勤',
    previewAssetKey: 'starmiroStreetOotd',
    aspectRatio: '3:4',
    framing: 'half_body',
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
  },
  {
    id: 'styling-cafe-film',
    label: '午后胶片',
    previewAssetKey: 'starmiroHomeKnit',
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
  },
  {
    id: 'styling-evening-editorial',
    label: '晚宴丝绒',
    previewAssetKey: 'starmiroGalaVelvet',
    aspectRatio: '3:4',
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
  },
];

export const DEFAULT_STYLING_PRESET: StylingPresetSpec = STYLING_PRESETS[0];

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

export function findStylingOption(
  taxonomy: StylingTaxonomyData | undefined,
  categoryId: string,
  optionId: string,
): StylingTaxonomyOption | undefined {
  return getStylingCategory(taxonomy, categoryId)?.options.find((o) => o.id === optionId);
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
    if (catSpec.template_slot && usedRefSlots.has(catSpec.template_slot)) {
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
    if (params.locks[cat.id]) {
      if (params.prevSelection[cat.id]) selection[cat.id] = params.prevSelection[cat.id];
      if (cat.template_slot && params.prevReferences[cat.template_slot]) {
        references[cat.template_slot] = params.prevReferences[cat.template_slot];
      }
      continue;
    }
    if (cat.id === 'furniture' || cat.id === 'animal' || cat.id === 'body_type') {
      continue;
    }
    if (!cat.options.length) continue;
    const rawIdx = pickFn(cat.options.length);
    const idx = Math.max(0, Math.min(cat.options.length - 1, rawIdx));
    const pick = cat.options[idx];
    if (!pick) continue;
    selection[cat.id] = [pick.id];
    if (params.includeTemplateUrls !== false && cat.template_slot && pick.imageUrl && isTrustedTemplateOrCdnUrl(pick.imageUrl)) {
      references[cat.template_slot] = {
        slot: cat.template_slot,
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
