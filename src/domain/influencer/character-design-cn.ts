import type { AppEdition, AppLocale, PublicAssetMarket } from './app-edition';
import { fromCnWireModelId } from './cn-model-compliance';
import type {
  CharacterDesignCategory,
  CharacterDesignPreset,
  CharacterDesignTaxonomy,
} from './character-design-taxonomy';
import { getFemaleHairstyleByAssetId } from './hairstyles';
import { getFemaleMakeupByAssetId } from './makeups';
import {
  quoteIdentityGenerationCredits,
  type ImageModelPriceEntry,
} from './pricing';
import { sanitizePublicStyleAssetTitle } from './public-style-assets';
import { isPublicHttpsMediaUrl } from './remote-media-expiry';
import { buildHeadlessFullBodyRule } from './styling-studio-sheet-prompt';
import type {
  IdentityImageModelId,
  IdentityModelOption,
  IdentityModelVersion,
  IdentityResolution,
  Selection,
} from './types';

export type CnCharacterCloudSlot = 'hair' | 'makeup' | 'costume' | 'accessory';
export type CnCharacterThumbRatio = 'square' | 'portrait';

export const CN_CHARACTER_CLOUD_SLOTS: readonly CnCharacterCloudSlot[] = [
  'hair',
  'makeup',
  'costume',
  'accessory',
];

const CN_CHARACTER_CLOUD_SLOT_SET = new Set<string>(CN_CHARACTER_CLOUD_SLOTS);

export const CN_CHARACTER_SQUARE_CATEGORY_IDS = [
  'hair_colour',
  'skin_tone',
  'face_shape',
  'eye_shape',
  'eye_color',
  'face_details',
  'proportions',
  'age',
] as const;

const CN_CHARACTER_SQUARE_CATEGORY_SET = new Set<string>(CN_CHARACTER_SQUARE_CATEGORY_IDS);

export function getCnCharacterCategoryThumbRatio(
  catId: string | null | undefined,
): CnCharacterThumbRatio {
  return typeof catId === 'string' && CN_CHARACTER_SQUARE_CATEGORY_SET.has(catId)
    ? 'square'
    : 'portrait';
}

export const CN_CHARACTER_LOCAL_OPTION_ASSET_MAP: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  hair_colour: {
    hc_black: 'hc_black',
    hc_darkbrown: 'hc_darkbrown',
    hc_chestnut: 'hc_chestnut',
    hc_caramel: 'hc_caramel',
    hc_blonde: 'hc_blonde',
    hc_platinum: 'hc_platinum',
    hc_rosegold: 'hc_rosegold',
    hc_burgundy: 'hc_burgundy',
    hc_red: 'hc_red',
    hc_silver: 'hc_silver',
    hc_lilac: 'hc_lilac',
    hc_midnightblue: 'hc_midnightblue',
  },
  skin_tone: {
    st_porcelain: 'st_porcelain',
    st_fair: 'st_fair',
    st_light: 'st_light',
    st_warm_ivory: 'st_warm_ivory',
    st_tan: 'st_tan',
    st_honey: 'st_honey',
  },
  face_shape: {
    oval: 'face_oval',
    melons: 'face_melons',
    soft_round: 'face_soft_round',
    square_round: 'face_square_round',
    heart: 'face_heart',
    slender_long: 'face_slender_long',
  },
  eye_shape: {
    almond: 'eye_almond',
    peach_blossom: 'eye_peach_blossom',
    phoenix: 'eye_phoenix',
    doe_round: 'eye_doe_round',
    monolid: 'eye_monolid',
    soft_downturned: 'eye_soft_downturned',
  },
  eye_color: {
    eye_black: 'eye_black',
    eye_dark_brown: 'eye_dark_brown',
    eye_amber: 'eye_amber',
    eye_hazel: 'eye_hazel',
    eye_light_brown: 'eye_light_brown',
    eye_blue_grey: 'eye_blue_grey',
    eye_olive_green: 'eye_olive_green',
  },
  face_details: {
    dimples: 'detail_dimples',
    tear_mole: 'detail_tear_mole',
    light_freckles: 'detail_light_freckles',
    aegyo_sal: 'detail_aegyo_sal',
    high_nose: 'detail_high_nose',
    smiling_lips: 'detail_smiling_lips',
    full_lips: 'detail_full_lips',
    soft_brows: 'detail_soft_brows',
  },
  height: {
    petite: 'height_petite',
    average: 'height_average',
    tall: 'height_tall',
  },
  proportions: {
    long_limbs: 'prop_long_limbs',
    tiny_waist: 'prop_tiny_waist',
    right_angle_shoulders: 'prop_right_angle_shoulders',
    golden_ratio: 'prop_golden_ratio',
  },
  age: {
    youthful: 'age_youthful',
    light_mature: 'age_light_mature',
    elegant_mature: 'age_elegant_mature',
  },
};

export function getCnCharacterLocalOptionAssetKey(
  catId: string,
  optId: string,
): string | undefined {
  return CN_CHARACTER_LOCAL_OPTION_ASSET_MAP[catId]?.[optId];
}

export const CN_CHARACTER_MIN_REF_DIMENSION_PX = 300;
const CN_CHARACTER_MAX_PROMPT_CHARS = 3800;

export function isCnCharacterCloudSlot(
  catId: string | null | undefined,
): catId is CnCharacterCloudSlot {
  return typeof catId === 'string' && CN_CHARACTER_CLOUD_SLOT_SET.has(catId);
}

export function usesCnDomesticCharacterDesign(edition: AppEdition): boolean {
  return edition === 'cn';
}

export interface CharacterDesignCloudRef {
  slot: CnCharacterCloudSlot;
  assetId: string;
  revision?: string;
  variant?: string;
  market?: PublicAssetMarket;
  title: string;
  description?: string;
  imageUrl: string | number;
  thumbUrl?: string | number;
  width?: number;
  height?: number;
}

export interface CnCharacterDesignPreset extends CharacterDesignPreset {
  presetPromptHintZh?: string;
  presetPromptHintEn?: string;
}

export interface CnCharacterModelSpec {
  modelId: IdentityImageModelId | string;
  modelVersion?: IdentityModelVersion;
  resolution: IdentityResolution;
}

const CLOUD_PLACEHOLDER_OPTION_PREFIX = '__cloud_';

export function isCnCloudPlaceholderOptionId(optionId: string): boolean {
  return optionId.startsWith(CLOUD_PLACEHOLDER_OPTION_PREFIX);
}

const CN_OPTION_PROMPT_FRAGMENTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  body_type: {
    slim: '纤细轻盈匀称身形，线条流畅自然',
    athletic: '健康紧致体态，肩背舒展有线条感',
    muscular: '健康力量线条身形，比例匀称利落',
    curvy: '柔和丰盈曲线身形，比例协调自然',
    tall_slender: '高挑超模感纤长身形，气场舒展',
    petite: '娇小灵动身形，头身比例自然协调',
  },
  hair_colour: {
    hc_black: '曜石黑发色，保留自然发根层次与柔和光泽',
    hc_darkbrown: '深黑茶发色，室内显质感自然柔光',
    hc_chestnut: '暖栗棕发色，发丝通透温柔',
    hc_caramel: '焦糖棕发色，暖光下轻盈立体',
    hc_blonde: '蜂蜜金发色，发丝柔亮不假白',
    hc_platinum: '浅铂金发色，发根过渡自然',
    hc_rosegold: '玫瑰金发色，柔和粉金光泽',
    hc_burgundy: '波尔多红棕发色，显白高级',
    hc_red: '枫叶红发色，温暖明艳有层次',
    hc_silver: '雾感银灰发色，冷调干净立体',
    hc_lilac: '烟熏紫发色，克制低饱和雾感',
    hc_midnightblue: '午夜蓝黑发色，暗光下微泛冷蓝',
  },
  skin_tone: {
    st_porcelain: '瓷白通透冷调肤色',
    st_fair: '白皙清透肤色',
    st_light: '自然浅肤色',
    st_warm_ivory: '柔和暖米白肤色',
    st_tan: '健康暖小麦肤色',
    st_honey: '健康阳光蜜糖肤色',
  },
  face_shape: {
    oval: '标准柔和鹅蛋脸',
    melons: '精致流畅瓜子脸',
    soft_round: '减龄柔和圆脸',
    square_round: '气质方圆高级脸，下颌线清晰柔和',
    heart: '饱满柔美心形脸',
    slender_long: '舒展清冷长脸',
  },
  eye_shape: {
    almond: '清澈杏仁眼',
    peach_blossom: '灵动含情桃花眼',
    phoenix: '舒展微扬丹凤眼',
    doe_round: '圆润无辜小鹿眼',
    monolid: '干净清冷单眼皮',
    soft_downturned: '温柔无辜下垂眼',
  },
  eye_color: {
    eye_black: '乌黑亮泽瞳色',
    eye_dark_brown: '深棕自然瞳色',
    eye_amber: '暖调琥珀棕瞳色',
    eye_hazel: '冷调榛果灰瞳色',
    eye_light_brown: '通透浅茶棕瞳色',
    eye_blue_grey: '低饱和混血蓝灰瞳色',
    eye_olive_green: '清冷橄榄浅绿瞳色',
  },
  face_details: {
    dimples: '自然浅酒窝',
    tear_mole: '眼角一颗精致泪痣',
    light_freckles: '鼻梁与面颊自然轻盈小雀斑',
    aegyo_sal: '自然饱满卧蚕',
    high_nose: '立体挺拔自然鼻梁',
    smiling_lips: '柔和微翘微笑唇',
    full_lips: '饱满润泽花瓣唇',
    soft_brows: '自然柔和野生毛流眉',
  },
  height: {
    petite: '娇小玲珑身高比例',
    average: '匀称标准身高比例',
    tall: '高挑修长身高比例',
  },
  proportions: {
    long_limbs: '四肢修长舒展',
    tiny_waist: '纤细柔美腰线',
    right_angle_shoulders: '精致平直直角肩',
    golden_ratio: '头身比例优越',
  },
  age: {
    youthful: '20岁左右青春感年轻女性',
    light_mature: '24至28岁轻熟气质年轻女性',
    elegant_mature: '30岁上下优雅知性女性',
  },
};

export const CN_CHARACTER_DESIGN_TAXONOMY: CharacterDesignTaxonomy = {
  version: 1,
  tiers: [{ id: 'normal', labelZh: '标准', labelEn: 'Standard', imageUrl: '' }],
  categoryPriority: [
    'hair',
    'makeup',
    'costume',
    'accessory',
    'body_type',
    'hair_colour',
    'skin_tone',
    'face_shape',
    'eye_shape',
    'eye_color',
    'face_details',
    'height',
    'proportions',
    'age',
  ],
  categories: [
    {
      id: 'hair',
      labelZh: '发型',
      labelEn: 'Hair',
      shortLabelZh: '发型',
      shortLabelEn: 'Hair',
      kind: 'media',
      max: 1,
      options: [
        { id: '__cloud_hair__', labelZh: '云端发型', labelEn: 'Cloud Hair', visibleIn: ['normal'] },
      ],
    },
    {
      id: 'makeup',
      labelZh: '妆容',
      labelEn: 'Makeup',
      shortLabelZh: '妆容',
      shortLabelEn: 'Makeup',
      kind: 'media',
      max: 1,
      options: [
        { id: '__cloud_makeup__', labelZh: '云端妆容', labelEn: 'Cloud Makeup', visibleIn: ['normal'] },
      ],
    },
    {
      id: 'costume',
      labelZh: '穿搭',
      labelEn: 'Outfit',
      shortLabelZh: '穿搭',
      shortLabelEn: 'Outfit',
      kind: 'media',
      max: 1,
      options: [
        { id: '__cloud_costume__', labelZh: '云端穿搭', labelEn: 'Cloud Outfit', visibleIn: ['normal'] },
      ],
    },
    {
      id: 'accessory',
      labelZh: '配饰',
      labelEn: 'Accessory',
      shortLabelZh: '配饰',
      shortLabelEn: 'Acc',
      kind: 'media',
      max: 1,
      options: [
        { id: '__cloud_accessory__', labelZh: '云端配饰', labelEn: 'Cloud Accessory', visibleIn: ['normal'] },
      ],
    },
    {
      id: 'body_type',
      labelZh: '体型',
      labelEn: 'Build',
      shortLabelZh: '体型',
      shortLabelEn: 'Build',
      kind: 'media',
      max: 1,
      options: [
        { id: 'slim', labelZh: '纤细轻盈', labelEn: 'Slim', visibleIn: ['normal'] },
        { id: 'athletic', labelZh: '健康紧致', labelEn: 'Toned', visibleIn: ['normal'] },
        { id: 'muscular', labelZh: '力量线条', labelEn: 'Sculpted', visibleIn: ['normal'] },
        { id: 'curvy', labelZh: '丰盈曲线', labelEn: 'Curvy', visibleIn: ['normal'] },
        { id: 'tall_slender', labelZh: '高挑超模', labelEn: 'Tall Model', visibleIn: ['normal'] },
        { id: 'petite', labelZh: '娇小灵动', labelEn: 'Petite', visibleIn: ['normal'] },
      ],
    },
    {
      id: 'hair_colour',
      labelZh: '发色',
      labelEn: 'Hair Color',
      shortLabelZh: '发色',
      shortLabelEn: 'Color',
      kind: 'media',
      max: 1,
      options: [
        { id: 'hc_black', labelZh: '曜石黑', labelEn: 'Obsidian Black', visibleIn: ['normal'], swatch: '#161618' },
        { id: 'hc_darkbrown', labelZh: '深黑茶', labelEn: 'Dark Espresso', visibleIn: ['normal'], swatch: '#2c201b' },
        { id: 'hc_chestnut', labelZh: '暖栗棕', labelEn: 'Warm Chestnut', visibleIn: ['normal'], swatch: '#5b3727' },
        { id: 'hc_caramel', labelZh: '焦糖棕', labelEn: 'Caramel Brown', visibleIn: ['normal'], swatch: '#8f5c38' },
        { id: 'hc_blonde', labelZh: '蜂蜜金', labelEn: 'Honey Blonde', visibleIn: ['normal'], swatch: '#d6b16a' },
        { id: 'hc_platinum', labelZh: '铂金', labelEn: 'Platinum', visibleIn: ['normal'], swatch: '#e7decb' },
        { id: 'hc_rosegold', labelZh: '玫瑰金', labelEn: 'Rose Gold', visibleIn: ['normal'], swatch: '#d6988e' },
        { id: 'hc_burgundy', labelZh: '波尔多红', labelEn: 'Burgundy', visibleIn: ['normal'], swatch: '#5d1f2d' },
        { id: 'hc_red', labelZh: '枫叶红', labelEn: 'Maple Red', visibleIn: ['normal'], swatch: '#a8382c' },
        { id: 'hc_silver', labelZh: '银灰', labelEn: 'Silver Ash', visibleIn: ['normal'], swatch: '#b7bcc4' },
        { id: 'hc_lilac', labelZh: '烟熏紫', labelEn: 'Smoky Lilac', visibleIn: ['normal'], swatch: '#9c89ad' },
        { id: 'hc_midnightblue', labelZh: '午夜蓝', labelEn: 'Midnight Blue', visibleIn: ['normal'], swatch: '#1e2d4d' },
      ],
    },
    {
      id: 'skin_tone',
      labelZh: '肤色',
      labelEn: 'Skin Tone',
      shortLabelZh: '肤色',
      shortLabelEn: 'Skin',
      kind: 'media',
      max: 1,
      options: [
        { id: 'st_porcelain', labelZh: '瓷白', labelEn: 'Porcelain', visibleIn: ['normal'], swatch: '#f5e6db' },
        { id: 'st_fair', labelZh: '白皙', labelEn: 'Fair', visibleIn: ['normal'], swatch: '#ecd0be' },
        { id: 'st_light', labelZh: '自然浅肤', labelEn: 'Light', visibleIn: ['normal'], swatch: '#e0ba9e' },
        { id: 'st_warm_ivory', labelZh: '柔米色', labelEn: 'Warm Ivory', visibleIn: ['normal'], swatch: '#d4ab89' },
        { id: 'st_tan', labelZh: '暖小麦', labelEn: 'Tan', visibleIn: ['normal'], swatch: '#bf8f67' },
        { id: 'st_honey', labelZh: '健康蜜糖', labelEn: 'Honey', visibleIn: ['normal'], swatch: '#a5744f' },
      ],
    },
    {
      id: 'face_shape',
      labelZh: '脸型',
      labelEn: 'Face Shape',
      shortLabelZh: '脸型',
      shortLabelEn: 'Face',
      kind: 'media',
      max: 1,
      options: [
        { id: 'oval', labelZh: '鹅蛋脸', labelEn: 'Oval', visibleIn: ['normal'] },
        { id: 'melons', labelZh: '瓜子脸', labelEn: 'Heart-V', visibleIn: ['normal'] },
        { id: 'soft_round', labelZh: '柔和圆脸', labelEn: 'Soft Round', visibleIn: ['normal'] },
        { id: 'square_round', labelZh: '方圆高级脸', labelEn: 'Soft Square', visibleIn: ['normal'] },
        { id: 'heart', labelZh: '心形脸', labelEn: 'Heart', visibleIn: ['normal'] },
        { id: 'slender_long', labelZh: '舒展长脸', labelEn: 'Slender Oval', visibleIn: ['normal'] },
      ],
    },
    {
      id: 'eye_shape',
      labelZh: '眼形',
      labelEn: 'Eye Shape',
      shortLabelZh: '眼形',
      shortLabelEn: 'Eyes',
      kind: 'media',
      max: 1,
      options: [
        { id: 'almond', labelZh: '杏仁眼', labelEn: 'Almond', visibleIn: ['normal'] },
        { id: 'peach_blossom', labelZh: '桃花眼', labelEn: 'Peach Blossom', visibleIn: ['normal'] },
        { id: 'phoenix', labelZh: '丹凤眼', labelEn: 'Phoenix', visibleIn: ['normal'] },
        { id: 'doe_round', labelZh: '鹿眼圆眼', labelEn: 'Doe Round', visibleIn: ['normal'] },
        { id: 'monolid', labelZh: '清冷单眼皮', labelEn: 'Monolid', visibleIn: ['normal'] },
        { id: 'soft_downturned', labelZh: '柔和下垂眼', labelEn: 'Soft Downturned', visibleIn: ['normal'] },
      ],
    },
    {
      id: 'eye_color',
      labelZh: '瞳色',
      labelEn: 'Eye Color',
      shortLabelZh: '瞳色',
      shortLabelEn: 'Iris',
      kind: 'media',
      max: 1,
      options: [
        { id: 'eye_black', labelZh: '乌黑', labelEn: 'Obsidian', visibleIn: ['normal'], swatch: '#171618' },
        { id: 'eye_dark_brown', labelZh: '深棕', labelEn: 'Dark Brown', visibleIn: ['normal'], swatch: '#3e271c' },
        { id: 'eye_amber', labelZh: '琥珀棕', labelEn: 'Amber', visibleIn: ['normal'], swatch: '#8e5a2b' },
        { id: 'eye_hazel', labelZh: '榛果灰', labelEn: 'Hazel Grey', visibleIn: ['normal'], swatch: '#7b725e' },
        { id: 'eye_light_brown', labelZh: '浅棕', labelEn: 'Light Brown', visibleIn: ['normal'], swatch: '#a47349' },
        { id: 'eye_blue_grey', labelZh: '混血蓝灰', labelEn: 'Blue Grey', visibleIn: ['normal'], swatch: '#6d8394' },
        { id: 'eye_olive_green', labelZh: '橄榄浅绿', labelEn: 'Olive Green', visibleIn: ['normal'], swatch: '#657a55' },
      ],
    },
    {
      id: 'face_details',
      labelZh: '五官细节',
      labelEn: 'Details',
      shortLabelZh: '五官',
      shortLabelEn: 'Details',
      kind: 'media',
      max: 3,
      options: [
        { id: 'dimples', labelZh: '酒窝', labelEn: 'Dimples', visibleIn: ['normal'] },
        { id: 'tear_mole', labelZh: '眼角泪痣', labelEn: 'Beauty Mole', visibleIn: ['normal'] },
        { id: 'light_freckles', labelZh: '轻盈雀斑', labelEn: 'Light Freckles', visibleIn: ['normal'] },
        { id: 'aegyo_sal', labelZh: '饱满卧蚕', labelEn: 'Bright Aegyo-sal', visibleIn: ['normal'] },
        { id: 'high_nose', labelZh: '立体高鼻梁', labelEn: 'Defined Bridge', visibleIn: ['normal'] },
        { id: 'smiling_lips', labelZh: '微笑唇', labelEn: 'Soft Smile Lips', visibleIn: ['normal'] },
        { id: 'full_lips', labelZh: '饱满花瓣唇', labelEn: 'Petal Lips', visibleIn: ['normal'] },
        { id: 'soft_brows', labelZh: '柔和野生眉', labelEn: 'Soft Brows', visibleIn: ['normal'] },
      ],
    },
    {
      id: 'height',
      labelZh: '身高',
      labelEn: 'Height',
      shortLabelZh: '身高',
      shortLabelEn: 'Height',
      kind: 'media',
      max: 1,
      options: [
        { id: 'petite', labelZh: '娇小玲珑', labelEn: 'Petite', visibleIn: ['normal'] },
        { id: 'average', labelZh: '匀称标准', labelEn: 'Balanced', visibleIn: ['normal'] },
        { id: 'tall', labelZh: '高挑修长', labelEn: 'Tall', visibleIn: ['normal'] },
      ],
    },
    {
      id: 'proportions',
      labelZh: '身材比例',
      labelEn: 'Proportions',
      shortLabelZh: '比例',
      shortLabelEn: 'Ratio',
      kind: 'media',
      max: 2,
      options: [
        { id: 'long_limbs', labelZh: '四肢修长', labelEn: 'Long Limbs', visibleIn: ['normal'] },
        { id: 'tiny_waist', labelZh: '纤细腰线', labelEn: 'Slim Waist', visibleIn: ['normal'] },
        { id: 'right_angle_shoulders', labelZh: '精致直角肩', labelEn: 'Defined Shoulders', visibleIn: ['normal'] },
        { id: 'golden_ratio', labelZh: '头身比优越', labelEn: 'Balanced Ratio', visibleIn: ['normal'] },
      ],
    },
    {
      id: 'age',
      labelZh: '年龄',
      labelEn: 'Age',
      shortLabelZh: '年龄',
      shortLabelEn: 'Age',
      kind: 'media',
      max: 1,
      options: [
        { id: 'youthful', labelZh: '青春少女', labelEn: 'Youthful', visibleIn: ['normal'] },
        { id: 'light_mature', labelZh: '轻熟气质', labelEn: 'Early 20s-Late 20s', visibleIn: ['normal'] },
        { id: 'elegant_mature', labelZh: '优雅知性', labelEn: 'Poised Mature', visibleIn: ['normal'] },
      ],
    },
  ],
};

export const CN_CHARACTER_DESIGN_PRESETS: readonly CnCharacterDesignPreset[] = [
  {
    id: 'cn-preset-model-base',
    nameZh: '清冷黑长直女主',
    nameEn: 'Sleek East Asian Lead',
    tier: 'normal',
    previewAssetKey: 'starmiroModelBase',
    presetPromptHintZh: '清冷自然黑长直发型，白开水清透淡妆，简约深色修身打底与利落日常穿搭',
    presetPromptHintEn: 'Sleek straight black hair, clean natural makeup, minimal tailored everyday outfit',
    selection: {
      body_type: ['slim'],
      hair_colour: ['hc_black'],
      skin_tone: ['st_porcelain'],
      face_shape: ['oval'],
      eye_shape: ['almond'],
      eye_color: ['eye_dark_brown'],
      age: ['light_mature'],
      height: ['tall'],
      proportions: ['right_angle_shoulders'],
    },
  },
  {
    id: 'cn-preset-chinese-style',
    nameZh: '新中式国风佳人',
    nameEn: 'Modern Heritage Muse',
    tier: 'normal',
    previewAssetKey: 'starmiroChineseStyle',
    presetPromptHintZh: '优雅新中式低盘发配少量龙须碎发，清冷玉瓷淡妆配豆沙绛红唇，素雅新中式丝绸盘扣穿搭与温润珍珠玉石耳饰',
    presetPromptHintEn: 'Modern Chinese low chignon, jade porcelain makeup, silk mandarin-collar outfit with subtle pearl earrings',
    selection: {
      body_type: ['slim'],
      hair_colour: ['hc_black'],
      skin_tone: ['st_porcelain'],
      face_shape: ['oval'],
      eye_shape: ['phoenix'],
      eye_color: ['eye_black'],
      face_details: ['soft_brows', 'full_lips'],
      age: ['light_mature'],
    },
  },
  {
    id: 'cn-preset-cafe-film',
    nameZh: '温柔法式博主',
    nameEn: 'Soft Cafe Blogger',
    tier: 'normal',
    previewAssetKey: 'starmiroCafeFilm',
    presetPromptHintZh: '法式慵懒微卷长发搭配轻盈八字刘海，日杂杏桃裸妆，温柔米色针织开衫与极简金饰',
    presetPromptHintEn: 'Effortless French waves with soft curtain bangs, warm apricot makeup, cream knitwear and dainty gold jewelry',
    selection: {
      body_type: ['slim'],
      hair_colour: ['hc_chestnut'],
      skin_tone: ['st_fair'],
      face_shape: ['melons'],
      eye_shape: ['peach_blossom'],
      eye_color: ['eye_amber'],
      face_details: ['dimples', 'smiling_lips'],
      age: ['youthful'],
    },
  },
  {
    id: 'cn-preset-kpop-stage',
    nameZh: '元气舞台女团',
    nameEn: 'Stage Idol',
    tier: 'normal',
    previewAssetKey: 'starmiroKpopStage',
    presetPromptHintZh: '高颅顶蓬松卷发马尾，精致女团上镜卧蚕亮片眼妆配水光唇釉，时尚打歌风短款修身套装与精致叠戴耳饰',
    presetPromptHintEn: 'Voluminous high ponytail, sparkling idol stage makeup, fitted stage coord set with layered earrings',
    selection: {
      body_type: ['tall_slender'],
      hair_colour: ['hc_caramel'],
      skin_tone: ['st_porcelain'],
      face_shape: ['heart'],
      eye_shape: ['doe_round'],
      eye_color: ['eye_hazel'],
      face_details: ['aegyo_sal', 'tear_mole'],
      height: ['tall'],
      proportions: ['long_limbs', 'tiny_waist'],
      age: ['youthful'],
    },
  },
];

const CN_CATEGORY_BY_ID = new Map<string, CharacterDesignCategory>(
  CN_CHARACTER_DESIGN_TAXONOMY.categories.map((c) => [c.id, c]),
);

export function getCnCharacterCategory(catId: string): CharacterDesignCategory | undefined {
  return CN_CATEGORY_BY_ID.get(catId);
}

/** Resolves the CN domestic character design model, locked to gpt-image-2.6 without nano fallback. */
export function resolveCnCharacterDesignModel(
  identityModels?: readonly IdentityModelOption[],
): CnCharacterModelSpec {
  const gpt26 = (identityModels ?? []).find(
    (m) =>
      fromCnWireModelId(m.id.trim()).toLowerCase() === 'gpt-image-2.6' &&
      m.available &&
      m.supportsReference,
  );
  if (!gpt26) {
    return { modelId: 'gpt-image-2.6', modelVersion: 'flare', resolution: '1K' };
  }
  const resolution: IdentityResolution = gpt26.resolutions?.includes('1K')
    ? '1K'
    : gpt26.defaultResolution ?? '1K';
  const modelVersion = gpt26.defaultVersion ?? 'flare';
  return {
    modelId: 'gpt-image-2.6',
    modelVersion,
    resolution,
  };
}

/** Quotes CN domestic character design credits using the resolved reference-capable image model. */
export function quoteCnCharacterDesignCredits(params: {
  dataMode: 'mock' | 'live';
  identityModels?: readonly IdentityModelOption[];
  pricingConfig: { characterUnitPriceUsd: number; groupRatio: number };
  imageModelPricesUsd?: Record<string, ImageModelPriceEntry>;
  imageModelVersionPricesUsd?: Record<
    string,
    Partial<Record<string, Partial<Record<IdentityResolution, number>>>>
  >;
}): number {
  const modelSpec = resolveCnCharacterDesignModel(params.identityModels);
  return quoteIdentityGenerationCredits({
    modelId: modelSpec.modelId,
    modelVersion: modelSpec.modelVersion,
    resolution: modelSpec.resolution,
    groupRatio: params.dataMode === 'mock' ? 1 : params.pricingConfig.groupRatio,
    imageModelPricesUsd: params.imageModelPricesUsd,
    imageModelVersionPricesUsd: params.imageModelVersionPricesUsd,
    characterUnitPriceUsd: params.pricingConfig.characterUnitPriceUsd,
  });
}

/** Checks whether a CN cloud asset ref can safely be passed as a visual reference image URL. */
export function isCnCloudRefVisualEligible(ref: CharacterDesignCloudRef): boolean {
  if (typeof ref.imageUrl !== 'string' || !isPublicHttpsMediaUrl(ref.imageUrl)) {
    return false;
  }
  if (
    typeof ref.width === 'number' &&
    Number.isFinite(ref.width) &&
    ref.width > 0 &&
    ref.width < CN_CHARACTER_MIN_REF_DIMENSION_PX
  ) {
    return false;
  }
  if (
    typeof ref.height === 'number' &&
    Number.isFinite(ref.height) &&
    ref.height > 0 &&
    ref.height < CN_CHARACTER_MIN_REF_DIMENSION_PX
  ) {
    return false;
  }
  return true;
}

const CLOUD_SLOT_ROLE_ZH: Record<CnCharacterCloudSlot, string> = {
  hair: '发型',
  makeup: '妆容',
  costume: '穿搭服饰',
  accessory: '配饰',
};

/** Maps CN cloud slots onto Gateway ValidIdentityReferenceSlot values (non-empty slots must be unique). */
const CLOUD_SLOT_TO_GATEWAY_SLOT: Record<CnCharacterCloudSlot, 'half' | 'full' | undefined> = {
  hair: 'half',
  costume: 'full',
  makeup: undefined,
  accessory: undefined,
};

function describeCloudRefZh(ref: CharacterDesignCloudRef): string {
  const cleanTitle = sanitizePublicStyleAssetTitle(ref.title).replace(/[·✦]/g, ' ').trim();
  if (ref.slot === 'hair') {
    const spec = getFemaleHairstyleByAssetId(ref.assetId);
    if (spec) return `发型采用${spec.titleZh}（${spec.promptZh}）`;
    return cleanTitle ? `发型参考「${cleanTitle}」轮廓与层次` : '';
  }
  if (ref.slot === 'makeup') {
    const spec = getFemaleMakeupByAssetId(ref.assetId);
    if (spec) return `妆容采用${spec.titleZh}（${spec.promptZh}）`;
    return cleanTitle ? `妆容参考「${cleanTitle}」` : '';
  }
  const detail = ref.description?.replace(/[·✦]/g, ' ').trim();
  if (ref.slot === 'costume') {
    if (cleanTitle && detail && detail !== cleanTitle) {
      return `穿搭服饰参考「${cleanTitle}」（${detail}）`;
    }
    return cleanTitle ? `穿搭服饰参考「${cleanTitle}」` : '';
  }
  if (cleanTitle && detail && detail !== cleanTitle) {
    return `配饰搭配参考「${cleanTitle}」（${detail}）`;
  }
  return cleanTitle ? `配饰搭配「${cleanTitle}」` : '';
}

function clampPromptLength(prompt: string): string {
  if (prompt.length <= CN_CHARACTER_MAX_PROMPT_CHARS) return prompt;
  return `${prompt.slice(0, CN_CHARACTER_MAX_PROMPT_CHARS - 3).trim()}...`;
}

/**
 * Compiles the Chinese structured prompt for CN domestic women-only character card generation.
 */
export function compileCnCharacterDesignPrompt(params: {
  selection: Selection;
  cloudRefs?: Partial<Record<CnCharacterCloudSlot, CharacterDesignCloudRef>>;
  resolvedVisualSlots?: readonly { slot: CnCharacterCloudSlot; title: string; index: number }[];
  hasSelfieRef: boolean;
  presetHint?: string;
}): string {
  const segments: string[] = [];
  if (params.hasSelfieRef) {
    segments.push(
      '严格保留本人参考图人物的真实五官骨相与身份特征，自然结合以下特征与造型生成全新角色定妆卡',
    );
  } else {
    segments.push('原创东亚年轻女性角色定妆卡，自然真实无磨皮塑料感，清晰干净的白底棚拍质感');
  }

  if (!params.hasSelfieRef && params.resolvedVisualSlots && params.resolvedVisualSlots.length > 0) {
    const bindings = params.resolvedVisualSlots.map(
      (item) =>
        `参考图${item.index}仅作${CLOUD_SLOT_ROLE_ZH[item.slot]}参考`,
    );
    segments.push(
      `${bindings.join('，')}；仅迁移对应部位的造型、配色与材质元素，严禁照搬参考图模特五官长相、肤色或背景，生成全新原创东亚女性角色`,
    );
  }

  const traitOrder = [
    'age',
    'body_type',
    'height',
    'proportions',
    'skin_tone',
    'face_shape',
    'eye_shape',
    'eye_color',
    'face_details',
    'hair_colour',
  ] as const;

  const traitParts: string[] = [];
  for (const catId of traitOrder) {
    const picked = params.selection[catId];
    if (!picked?.length) continue;
    const dict = CN_OPTION_PROMPT_FRAGMENTS[catId];
    for (const optId of picked) {
      if (isCnCloudPlaceholderOptionId(optId)) continue;
      const frag = dict?.[optId];
      if (frag) traitParts.push(frag);
    }
  }
  if (traitParts.length > 0) {
    segments.push(`人物特征：${traitParts.join('，')}`);
  }

  const cloudParts: string[] = [];
  for (const slot of CN_CHARACTER_CLOUD_SLOTS) {
    const ref = params.cloudRefs?.[slot];
    if (!ref) continue;
    const text = describeCloudRefZh(ref);
    if (text) cloudParts.push(text);
  }
  if (cloudParts.length > 0) {
    segments.push(`造型细节：${cloudParts.join('；')}`);
  }

  const hint = params.presetHint?.replace(/[·✦]/g, ' ').trim();
  if (hint && cloudParts.length === 0) {
    segments.push(`推荐风格参考：${hint}`);
  }

  segments.push(
    `双视图一致性要求：左图齐胸近景特写锁定面部五官、发型发色与妆容，右图正面全身遵循${buildHeadlessFullBodyRule('纯白')}两图肤色、身材比例与穿搭一致，纯白无杂物背景，无文字水印`,
  );

  return clampPromptLength(segments.join('。'));
}

export interface CnCharacterDesignPayload {
  request_id: string;
  surface: 'app';
  tier: 'normal';
  view_mode: 'dual_sheet';
  aspect_ratio: '16:9';
  model: string;
  model_version?: IdentityModelVersion;
  resolution: IdentityResolution;
  selection: { gender: ['female']; ethnicity_origin_base: ['east_asian'] };
  identity_lock: boolean;
  reference_images?: { url: string; slot?: 'front' | 'half' | 'full' }[];
  prompt: string;
}

/**
 * Compiles a Gateway-compatible POST /api/influencer/v1/characters design-flow payload for CN edition.
 * When a selfie reference is attached, ONLY the selfie URL is sent as visual reference (anti-face-leakage),
 * while cloud selections are compiled into the Chinese prompt text.
 */
export function buildCnCharacterDesignPayload(params: {
  requestId: string;
  selection: Selection;
  cloudRefs?: Partial<Record<CnCharacterCloudSlot, CharacterDesignCloudRef>>;
  resolvedCloudUrls?: ReadonlyMap<CnCharacterCloudSlot, string>;
  uploadedSelfieUrl?: string;
  modelSpec: CnCharacterModelSpec;
  presetHint?: string;
}): CnCharacterDesignPayload {
  const hasSelfieRef = Boolean(params.uploadedSelfieUrl?.trim());
  const referenceImages: { url: string; slot?: 'front' | 'half' | 'full' }[] = [];
  const resolvedVisualSlots: { slot: CnCharacterCloudSlot; title: string; index: number }[] = [];

  if (hasSelfieRef && params.uploadedSelfieUrl) {
    referenceImages.push({
      url: params.uploadedSelfieUrl.trim(),
      slot: 'front',
    });
  } else if (params.cloudRefs && params.resolvedCloudUrls) {
    for (const slot of CN_CHARACTER_CLOUD_SLOTS) {
      if (referenceImages.length >= 4) break;
      const ref = params.cloudRefs[slot];
      const url = params.resolvedCloudUrls.get(slot)?.trim();
      if (!ref || !url || !isCnCloudRefVisualEligible({ ...ref, imageUrl: url })) continue;
      const gwSlot = CLOUD_SLOT_TO_GATEWAY_SLOT[slot];
      referenceImages.push(gwSlot ? { url, slot: gwSlot } : { url });
      resolvedVisualSlots.push({
        slot,
        title: ref.title,
        index: referenceImages.length,
      });
    }
  }

  const prompt = compileCnCharacterDesignPrompt({
    selection: params.selection,
    cloudRefs: params.cloudRefs,
    resolvedVisualSlots,
    hasSelfieRef,
    presetHint: params.presetHint,
  });

  return {
    request_id: params.requestId,
    surface: 'app',
    tier: 'normal',
    view_mode: 'dual_sheet',
    aspect_ratio: '16:9',
    model: params.modelSpec.modelId,
    ...(params.modelSpec.modelVersion ? { model_version: params.modelSpec.modelVersion } : {}),
    resolution: params.modelSpec.resolution,
    selection: {
      gender: ['female'],
      ethnicity_origin_base: ['east_asian'],
    },
    identity_lock: hasSelfieRef,
    ...(referenceImages.length > 0 ? { reference_images: referenceImages } : {}),
    prompt,
  };
}

/** Localized helper for CN preset card titles (falls back gracefully for global presets). */
export function getCnCharacterPresetLabel(
  preset: Pick<CharacterDesignPreset, 'nameZh' | 'nameEn'>,
  locale: AppLocale,
): string {
  return locale === 'en' ? preset.nameEn : preset.nameZh;
}
