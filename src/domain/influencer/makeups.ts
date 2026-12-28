import { resolveLocale, type AppLocale } from '@/domain/i18n';
import type { StylingTaxonomyOption } from './types';

export type FemaleMakeupCategoryId =
  | 'all'
  | 'bare_daily'
  | 'live_camera'
  | 'mood_editorial'
  | 'stage_glam'
  | 'chinese_heritage';

export type MakeupIntensityId = 'light' | 'standard' | 'bold';

export interface FemaleMakeupCategorySpec {
  id: FemaleMakeupCategoryId;
  labelZh: string;
  labelEn: string;
}

export interface MakeupIntensityOptionSpec {
  id: MakeupIntensityId;
  labelZh: string;
  labelEn: string;
  directiveZh: string;
}

export interface FemaleMakeupSpec {
  id: string;
  assetId: string;
  titleZh: string;
  titleEn: string;
  category: Exclude<FemaleMakeupCategoryId, 'all'>;
  isBareSkin?: boolean;
  isExistingStylingId: boolean;
  promptZh: string;
}

export const DEFAULT_MAKEUP_INTENSITY: MakeupIntensityId = 'standard';

export const MAKEUP_INTENSITY_OPTIONS: readonly MakeupIntensityOptionSpec[] = [
  {
    id: 'light',
    labelZh: '清淡自然',
    labelEn: 'Soft',
    directiveZh:
      '妆感调整为清淡自然档：明显减弱腮红、眼影、修容与唇妆显色饱和度，线条更柔和轻薄，呈现近距离原相机直出日常淡妆效果',
  },
  {
    id: 'standard',
    labelZh: '标准上镜',
    labelEn: 'Balanced',
    directiveZh:
      '妆感保持标准上镜档：忠实均衡呈现该妆容标志性的底妆质地、眉眼层次、腮红位置与唇色饱和度，兼顾真实肌理与镜头立体感',
  },
  {
    id: 'bold',
    labelZh: '浓妆抗灯',
    labelEn: 'Bold',
    directiveZh:
      '妆感强化为浓妆抗灯档：针对直播间强补光灯、舞台与夜拍环境显著提升眉形毛流清晰度、眼线睫毛存在感、卧蚕与眼影层次、面中修容对比度及腮红唇妆显色饱和度，确保强光下依然立体有神不吃妆',
  },
];

export const FEMALE_MAKEUP_CATEGORIES: readonly FemaleMakeupCategorySpec[] = [
  { id: 'all', labelZh: '全部', labelEn: 'All' },
  { id: 'bare_daily', labelZh: '清透伪素颜', labelEn: 'Natural' },
  { id: 'live_camera', labelZh: '直播上镜', labelEn: 'On-Cam' },
  { id: 'mood_editorial', labelZh: '氛围气质', labelEn: 'Editorial' },
  { id: 'stage_glam', labelZh: '舞台辣妹', labelEn: 'Stage' },
  { id: 'chinese_heritage', labelZh: '国风古韵', labelEn: 'Guofeng' },
];

export function getFemaleMakeupCategoryLabel(
  spec: Pick<FemaleMakeupCategorySpec, 'labelZh' | 'labelEn'>,
  locale?: AppLocale,
): string {
  return resolveLocale(locale) === 'en' ? spec.labelEn : spec.labelZh;
}

export function getMakeupIntensityOptionLabel(
  spec: Pick<MakeupIntensityOptionSpec, 'labelZh' | 'labelEn'>,
  locale?: AppLocale,
): string {
  return resolveLocale(locale) === 'en' ? spec.labelEn : spec.labelZh;
}

export function getFemaleMakeupTitle(
  spec: Pick<FemaleMakeupSpec, 'titleZh' | 'titleEn'>,
  locale?: AppLocale,
): string {
  return resolveLocale(locale) === 'en' ? spec.titleEn : spec.titleZh;
}

export const FEMALE_MAKEUPS: readonly FemaleMakeupSpec[] = [
  // bare_daily (5)
  {
    id: 'no_makeup',
    assetId: 'makeup-bare-skin',
    titleZh: '纯净素颜',
    titleEn: 'Bare skin',
    category: 'bare_daily',
    isBareSkin: true,
    isExistingStylingId: true,
    promptZh:
      '近似纯素颜的真实裸感皮肤，保留鼻梁与面中细微毛孔、下颌极细绒毛、T区自然微皮脂光泽与自然唇纹，无眼影无眼线无厚重粉感',
  },
  {
    id: 'fresh_daily',
    assetId: 'makeup-water-bare',
    titleZh: '白开水伪素颜',
    titleEn: 'Fresh natural',
    category: 'bare_daily',
    isExistingStylingId: true,
    promptZh:
      '白开水伪素颜清透淡妆，轻薄奶油底妆不遮盖鼻周细微毛孔与真实眼下肌理，浅棕自然绒毛眉，极细深棕内眼线配轻盈睫毛，清透淡粉元气腮红与低饱和裸粉微润唇',
  },
  {
    id: 'korean_glass',
    assetId: 'makeup-korean-glass',
    titleZh: '韩系水光肌',
    titleEn: 'Korean glass skin',
    category: 'bare_daily',
    isExistingStylingId: false,
    promptZh:
      '韩系水光肌清透妆容，颧骨高点与鼻梁呈现自然玻璃水光折光同时保留真实微孔肌理，浅灰粉柔和绒毛眉，灰粉消肿眼影配清晰细眼线与分束睫毛，水光感冷粉高光腮红与晶莹玫瑰粉玻璃唇釉',
  },
  {
    id: 'oxygen_commute',
    assetId: 'makeup-oxygen-commute',
    titleZh: '氧气通勤淡妆',
    titleEn: 'Oxygen daily',
    category: 'bare_daily',
    isExistingStylingId: false,
    promptZh:
      '氧气通勤自然淡妆，干净软雾感轻薄底妆保留真实肤质微纹理，柔浅棕平直毛流眉，清透暖奶茶裸杏眼影与温柔细棕色下垂眼线，面中柔和粉杏气色腮红与清甜暖杏蜜桃水润唇',
  },
  {
    id: 'jp_apricot',
    assetId: 'makeup-jp-apricot',
    titleZh: '日杂杏桃裸妆',
    titleEn: 'Japanese apricot',
    category: 'bare_daily',
    isExistingStylingId: false,
    promptZh:
      '日杂感杏桃裸妆，自然清透奶油裸肌保留微孔，浅暖茶柔和自然眉，通透米杏极简眼妆配纤长自然睫毛，大面积暖橘杏桃腮红横扫颧骨至鼻尖，搭配柔润裸杏奶茶唇',
  },

  // live_camera (5)
  {
    id: 'pure_peach',
    assetId: 'makeup-pure-peach',
    titleZh: '纯欲白桃妆',
    titleEn: 'Pure peach',
    category: 'live_camera',
    isExistingStylingId: false,
    promptZh:
      '韩系网感纯欲白桃妆，冷白清透奶油瓷感底妆保留细微真实肤质，浅粉灰绒毛眉，浓密漫画簇状上下睫毛、黑棕眼线配粉棕眼睑下至与饱满珠光卧蚕，大面积嫩粉膨胀腮红从眼下横扫至鼻尖，配高镜面嫩粉蜜桃玻璃唇釉',
  },
  {
    id: 'camera_idol',
    assetId: 'makeup-camera-idol',
    titleZh: '网感上镜妆',
    titleEn: 'Camera idol',
    category: 'live_camera',
    isExistingStylingId: false,
    promptZh:
      '直播上镜网感妆，净白奶油半哑光底妆与明显鼻梁额中立体提亮，精致弯眉，明显放大双眼的粉棕眼睑下至、饱满珠光卧蚕与浓密根根分明太阳花睫毛，高显色嫩粉眼下腮红配水嘟嘟粉玫果冻唇釉',
  },
  {
    id: 'chaebol_glam',
    assetId: 'makeup-chaebol-glam',
    titleZh: '财阀千金妆',
    titleEn: 'Chaebol glam',
    category: 'live_camera',
    isExistingStylingId: false,
    promptZh:
      '财阀千金贵气妆容，精致冷白微光丝缎底妆配清晰立体面中折叠度与鼻影修容，精致微弯深咖绒毛眉，大地奶茶层次眼影配锐利细长棕黑眼线与纤长精致睫毛，温柔粉藕膨胀腮红与饱满柔雾玫瑰豆沙唇',
  },
  {
    id: 'sweet_vitality',
    assetId: 'makeup-sweet-vitality',
    titleZh: '甜妹元气妆',
    titleEn: 'Sweet vitality',
    category: 'live_camera',
    isExistingStylingId: false,
    promptZh:
      '元气甜妹果汁感妆容，清透水润底妆保留真实肤质，温柔浅棕自然眉，粉桃橘渐变清新眼妆配灵动翘睫毛，面中至眼尾鲜明果汁草莓粉红高显色腮红，搭配水亮粉红草莓果汁唇釉',
  },
  {
    id: 'soft_glam',
    assetId: 'makeup-tipsy-blush',
    titleZh: '氛围微醺妆',
    titleEn: 'Soft glam',
    category: 'live_camera',
    isExistingStylingId: true,
    promptZh:
      '氛围微醺轻熟宿醉妆，清冷白皙柔雾底妆保留细微毛孔，柔雾灰棕微挑眉，灰粉梅子色熏染下眼睑与眼尾配根根分明睫毛与清亮卧蚕，大面积浓郁玫瑰紫粉腮红晕染于眼下颧骨并轻连鼻梁，配湿润冷调浆果梅子唇',
  },

  // mood_editorial (6)
  {
    id: 'cold_crystal',
    assetId: 'makeup-cold-crystal',
    titleZh: '清冷碎钻妆',
    titleEn: 'Cold crystal',
    category: 'mood_editorial',
    isExistingStylingId: false,
    promptZh:
      '清冷碎钻破碎感妆容，清冷白皙透亮水光底妆，纤细浅灰棕眉，冷灰粉眼影配明显银白碎钻细闪点缀上下眼睑、眼头及苹果肌上方，纤长分束睫毛，微醺冷桃红眼下腮红与冰透水蜜桃粉玻璃唇',
  },
  {
    id: 'maillard_warm',
    assetId: 'makeup-maillard-warm',
    titleZh: '暖调美拉德',
    titleEn: 'Maillard warm',
    category: 'mood_editorial',
    isExistingStylingId: false,
    promptZh:
      '暖调美拉德大地色妆容，高级暖米调柔雾底妆配立体修容，清晰深棕微挑立体毛流眉，浓郁焦糖大地棕眼窝晕染配利落微扬黑猫眼线与根根分明睫毛，暖陶土焦糖腮红斜扫颧骨，配高光镜面焦糖肉桂棕玻璃唇釉',
  },
  {
    id: 'retro_red_lip',
    assetId: 'makeup-hk-retro-red',
    titleZh: '复古港风红唇',
    titleEn: 'Classic crimson',
    category: 'mood_editorial',
    isExistingStylingId: true,
    promptZh:
      '90年代复古港风明艳红唇妆，冷白丝绒哑光底妆配立体颧骨与鼻梁修容，浓黑英气挑眉，深棕红茶眼窝配利落上挑纯黑复古猫眼线与浓密黑亮睫毛，克制砖粉腮红，全唇饱满暗宝石正红丝绒哑光满唇并保留真实唇纹',
  },
  {
    id: 'french_red',
    assetId: 'makeup-french-red',
    titleZh: '法式松弛红唇',
    titleEn: 'French red lip',
    category: 'mood_editorial',
    isExistingStylingId: false,
    promptZh:
      '法式松弛复古红唇妆，干净白皙丝绒哑光底妆保留真实皮肤肌理，自然英气黑眉，极简干净大地色轮廓眼妆配浓密清晰黑睫毛与细黑上眼线，克制低饱和淡红腮红，饱满冷调正宝石红丝绒哑光唇',
  },
  {
    id: 'sunset_freckle',
    assetId: 'makeup-sunset-freckle',
    titleZh: '落日晒伤雀斑',
    titleEn: 'Sunset freckles',
    category: 'mood_editorial',
    isExistingStylingId: false,
    promptZh:
      '落日晒伤雀斑妆，健康通透自然微光肌底，自然深棕毛流眉，清爽暖棕微晕眼妆配自然翘睫毛，鲜明暖橘珊瑚晒伤腮红横跨眼下苹果肌与鼻梁并点缀自然浅褐小雀斑，配温暖珊瑚橘红水润唇釉',
  },
  {
    id: 'high_intellect',
    assetId: 'makeup-high-intellect',
    titleZh: '雾感高智轻妆',
    titleEn: 'High-intellect matte',
    category: 'mood_editorial',
    isExistingStylingId: false,
    promptZh:
      '雾感高智摩卡轻妆，高级中性柔雾哑光肤质配克制清晰骨相阴影与利落鼻影，利落灰棕细长自然眉，全哑光灰棕摩卡消肿眼影配克制细棕眼线与纤细睫毛，低饱和暖灰棕奶茶斜扫腮红修容，配干爽哑光摩卡裸茶豆沙唇',
  },

  // stage_glam (5)
  {
    id: 'kpop_stage',
    assetId: 'makeup-kpop-stage',
    titleZh: '女团打歌舞台',
    titleEn: 'K-pop stage',
    category: 'stage_glam',
    isExistingStylingId: false,
    promptZh:
      '女团打歌舞台闪耀妆容，高亮度冷白柔光底妆配立体面中提亮，精致深咖弯眉，桃粉玫瑰大面积晕染眼影配闪耀香槟银亮片点缀眼皮中央与饱满卧蚕，浓密爱豆簇状睫毛与上挑眼线，膨胀冷粉苹果肌腮红配樱桃粉莓果水光唇',
  },
  {
    id: 'cool_smoky',
    assetId: 'makeup-thai-smoky',
    titleZh: '轻泰小烟熏',
    titleEn: 'Cool smoky',
    category: 'stage_glam',
    isExistingStylingId: true,
    promptZh:
      '轻泰亚裔小烟熏辣妹妆，立体骨相暖调半哑光底妆配深邃鼻侧修容，清晰野生深棕挑眉，深碳棕与烟熏黑灰上挑眼影、尖锐开眼角内眼线与大幅上扬黑猫眼线配狐系睫毛，暖橘焦糖晒伤腮红配少量细腻雀斑，配哑光肉桂豆沙裸棕唇',
  },
  {
    id: 'editorial_bold',
    assetId: 'makeup-asian-bold',
    titleZh: '亚裔轻欧美',
    titleEn: 'Editorial bold',
    category: 'stage_glam',
    isExistingStylingId: true,
    promptZh:
      '亚裔轻欧美立体骨相妆，健康立体暖小麦微光质感底妆配颧骨高光与深邃古铜修容，清晰高挑欧式野生毛流眉，深邃古铜棕截断烟熏眼妆配拉长上扬眼线与浓密长睫毛，古铜暖橘腮红斜扫颧骨，配饱满立体水光肉桂裸棕厚唇',
  },
  {
    id: 'y2k_spicy',
    assetId: 'makeup-y2k-spicy',
    titleZh: '千禧辣妹妆',
    titleEn: 'Y2K spicy',
    category: 'stage_glam',
    isExistingStylingId: false,
    promptZh:
      '千禧辣妹 Y2K 黑粉爆闪妆，冷白微光底妆，纤细微挑冷灰黑眉，黑灰烟熏眼尾搭配大面积冷银粉偏光细闪铺满上眼睑与眼头，锐利拉长细黑猫眼线与浓密上下睫毛，低饱和冷粉修容腮红，配冰透灰粉金属水光玻璃唇',
  },
  {
    id: 'velvet_gala',
    assetId: 'makeup-velvet-gala',
    titleZh: '暗夜晚宴浓妆',
    titleEn: 'Velvet gala',
    category: 'stage_glam',
    isExistingStylingId: false,
    promptZh:
      '暗夜晚宴红毯浓颜妆，精致冷白丝绒底妆配清晰立体鼻梁与面中折叠度，利落深黑棕精致弧眉，深邃红棕酒红渐变眼影配犀利微扬黑眼线与浓密上下睫毛，克制玫瑰豆沙修容腮红，配饱满浓郁深宝石浆果红丝绒唇',
  },

  // chinese_heritage (3)
  {
    id: 'new_chinese_jade',
    assetId: 'makeup-new-chinese-jade',
    titleZh: '新中式玉瓷妆',
    titleEn: 'New Chinese jade',
    category: 'chinese_heritage',
    isExistingStylingId: false,
    promptZh:
      '新中式清冷玉瓷妆，温润白瓷微光雾面底妆，经典细长柔顺柳叶黑灰弯眉，低饱和干枯藕粉眼影配细腻微长黑棕丹凤眼线与清丽自然睫毛，淡雅浅粉玫瑰晕染于太阳穴下方及颧骨，配温润豆沙绛红缎光花瓣唇',
  },
  {
    id: 'jiangnan_mist',
    assetId: 'makeup-jiangnan-mist',
    titleZh: '江南烟雨淡妆',
    titleEn: 'Jiangnan mist',
    category: 'chinese_heritage',
    isExistingStylingId: false,
    promptZh:
      '江南烟雨宋制淡妆，细腻清透白玉缎光底妆，柔细微弯淡黛青灰长远山眉，极清浅水墨暖粉杏眼影配纤细自然平拉眼线与柔顺真睫毛，柔和桃杏雾感腮红如宣纸晕染，配娇嫩烟粉海棠咬唇淡润唇妆',
  },
  {
    id: 'festive_crimson',
    assetId: 'makeup-festive-crimson',
    titleZh: '节庆开运红妆',
    titleEn: 'Festive crimson',
    category: 'chinese_heritage',
    isExistingStylingId: false,
    promptZh:
      '节庆开运红金桃花妆，清透白皙微光好气色底妆，清晰柔美暖棕弯眉，浓郁石榴朱红与暖红茶桃花眼影大面积晕染眼尾下睑并在眼皮中央铺满香槟流金细闪，锐利拉长棕黑眼线配浓密卷翘睫毛，柔和绯红气色腮红配水光石榴朱砂红唇釉',
  },
];

const MAKEUP_BY_ID = new Map<string, FemaleMakeupSpec>(
  FEMALE_MAKEUPS.map((item) => [item.id, item]),
);

const MAKEUP_BY_ASSET_ID = new Map<string, FemaleMakeupSpec>(
  FEMALE_MAKEUPS.map((item) => [item.assetId, item]),
);

const INTENSITY_BY_ID = new Map<MakeupIntensityId, MakeupIntensityOptionSpec>(
  MAKEUP_INTENSITY_OPTIONS.map((item) => [item.id, item]),
);

export const FEMALE_MAKEUP_LABELS_ZH: Record<string, string> = Object.fromEntries(
  FEMALE_MAKEUPS.map((item) => [item.id, item.titleZh]),
);

export const FEMALE_MAKEUP_PROMPT_FRAGMENTS: Readonly<Record<string, string>> =
  Object.fromEntries(FEMALE_MAKEUPS.map((item) => [item.id, item.promptZh]));

export const FEMALE_MAKEUP_TAXONOMY_OPTIONS: readonly StylingTaxonomyOption[] =
  FEMALE_MAKEUPS.map((item) => ({
    id: item.id,
    label_en: item.titleEn,
    fragment: item.promptZh,
  }));

/** Looks up a built-in female makeup specification by option ID. */
export function getFemaleMakeupById(id: string | undefined): FemaleMakeupSpec | undefined {
  if (!id) return undefined;
  return MAKEUP_BY_ID.get(id.trim());
}

/** Looks up a built-in female makeup specification by cloud asset ID (`makeup-*`). */
export function getFemaleMakeupByAssetId(
  assetId: string | undefined,
): FemaleMakeupSpec | undefined {
  if (!assetId) return undefined;
  return MAKEUP_BY_ASSET_ID.get(assetId.trim());
}

/** Returns the display label for a makeup intensity level. */
export function getMakeupIntensityLabel(id: MakeupIntensityId, locale?: AppLocale): string {
  const spec = INTENSITY_BY_ID.get(id);
  if (!spec) {
    return resolveLocale(locale) === 'en' ? 'Balanced' : '标准上镜';
  }
  return getMakeupIntensityOptionLabel(spec, locale);
}

/** Checks whether the active makeup selection or cloud asset represents bare skin. */
export function isBareSkinMakeupSelection(params: {
  selectedMakeupId?: string;
  makeupRefAssetId?: string;
}): boolean {
  if (params.makeupRefAssetId) {
    return getFemaleMakeupByAssetId(params.makeupRefAssetId)?.isBareSkin === true;
  }
  if (params.selectedMakeupId) {
    return getFemaleMakeupById(params.selectedMakeupId)?.isBareSkin === true;
  }
  return false;
}

/** Shows the 3-level intensity selector only when a non-bare makeup look is selected or previewed. */
export function shouldShowMakeupIntensityControl(params: {
  hasMakeupSelectionOrRef: boolean;
  selectedMakeupId?: string;
  makeupRefAssetId?: string;
}): boolean {
  if (!params.hasMakeupSelectionOrRef) return false;
  return !isBareSkinMakeupSelection({
    selectedMakeupId: params.selectedMakeupId,
    makeupRefAssetId: params.makeupRefAssetId,
  });
}

/** Filters built-in female makeup options by scene category tab. */
export function filterFemaleMakeupOptions(
  options: readonly StylingTaxonomyOption[],
  category: FemaleMakeupCategoryId,
): StylingTaxonomyOption[] {
  if (category === 'all') return [...options];
  return options.filter((opt) => getFemaleMakeupById(opt.id)?.category === category);
}

/** Merges built-in 24 female makeup options with Gateway taxonomy options, deduplicating by ID. */
export function mergeFemaleMakeupOptions(
  gatewayOptions: readonly StylingTaxonomyOption[] | undefined,
): StylingTaxonomyOption[] {
  const gatewayById = new Map<string, StylingTaxonomyOption>();
  for (const opt of gatewayOptions ?? []) {
    if (opt?.id) {
      gatewayById.set(opt.id, opt);
    }
  }

  const seen = new Set<string>();
  const merged: StylingTaxonomyOption[] = [];

  for (const base of FEMALE_MAKEUP_TAXONOMY_OPTIONS) {
    const gw = gatewayById.get(base.id);
    seen.add(base.id);
    merged.push({
      id: base.id,
      label_en: gw?.label_en?.trim() || base.label_en,
      fragment: base.fragment || gw?.fragment?.trim() || undefined,
      ...(gw?.imageUrl ? { imageUrl: gw.imageUrl } : {}),
    } as StylingTaxonomyOption);
  }

  for (const opt of gatewayOptions ?? []) {
    if (!opt?.id || seen.has(opt.id)) continue;
    seen.add(opt.id);
    merged.push(opt);
  }

  return merged;
}

/** Compiles anti-identity/hair/clothing-leakage makeup transfer and intensity prompt directives. */
export function buildMakeupTransferPromptFragment(params: {
  hasMakeupReference: boolean;
  makeupRefTitle?: string;
  makeupRefAssetId?: string;
  selectedMakeupId?: string;
  intensity?: MakeupIntensityId;
  isStudioSheet?: boolean;
  isNonPhotoreal?: boolean;
  fallbackMakeupLabel?: string;
  fallbackMakeupFragment?: string;
}): string | undefined {
  const intensity = params.intensity ?? DEFAULT_MAKEUP_INTENSITY;
  const isBare = isBareSkinMakeupSelection({
    selectedMakeupId: params.selectedMakeupId,
    makeupRefAssetId: params.makeupRefAssetId,
  });
  const intensityClause =
    !isBare && INTENSITY_BY_ID.has(intensity)
      ? `；${INTENSITY_BY_ID.get(intensity)!.directiveZh}`
      : '';
  const studioCleanClause = params.isStudioSheet
    ? '；母版规范：自动省略眼下碎钻贴饰、立体亮片贴片与花钿，仅保留干净彩妆色彩与眉眼结构'
    : '';
  const skinRealismClause =
    !params.isNonPhotoreal
      ? '；保留真实年轻女性细微毛孔、自然唇纹与脸颈统一肤色，避免磨皮假白塑料面感'
      : '';

  if (params.hasMakeupReference) {
    const cleanTitle = params.makeupRefTitle?.replace(/[·✦]/g, ' ').trim();
    const titleHint = cleanTitle ? `（${cleanTitle}）` : '';
    const builtInSpec = getFemaleMakeupByAssetId(params.makeupRefAssetId);
    const detailHint = builtInSpec ? `，妆效特征参考：${builtInSpec.promptZh}` : '';
    return (
      `妆容严格参考所选妆容参考图${titleHint}，仅迁移参考图中的底妆质地、眉形毛流、眼影晕染、眼线睫毛、卧蚕提亮、腮红落位与色相、骨相修容及唇色唇质` +
      `，严格保留本人原始五官骨相、发型发色、衣服穿搭、饰品与背景，严禁混入参考图模特的脸型五官、发型或衣物` +
      `${detailHint}${intensityClause}${studioCleanClause}${skinRealismClause}`
    );
  }

  if (params.selectedMakeupId) {
    const spec = getFemaleMakeupById(params.selectedMakeupId);
    if (spec) {
      return `妆容采用${spec.titleZh}（${spec.promptZh}）${intensityClause}${studioCleanClause}${skinRealismClause}`;
    }
    const cleanFragment = params.fallbackMakeupFragment?.replace(/[·✦]/g, ' ').trim();
    const cleanLabel = params.fallbackMakeupLabel?.replace(/[·✦]/g, ' ').trim();
    if (cleanFragment) {
      return `妆容采用${cleanLabel || params.selectedMakeupId}（${cleanFragment}）${intensityClause}${studioCleanClause}${skinRealismClause}`;
    }
    if (cleanLabel) {
      return `妆容采用${cleanLabel}${intensityClause}${studioCleanClause}${skinRealismClause}`;
    }
  }

  return undefined;
}
