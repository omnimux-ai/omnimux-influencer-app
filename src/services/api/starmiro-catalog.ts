import { getFemalePropMediaAsset } from '@/assets/female-prop-media';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import type { AppEdition, AppLocale } from '@/domain/influencer/app-edition';
import type { AppBillingCatalog, AppBillingProduct } from '@/domain/influencer/app-billing';
import {
  DEFAULT_REFERRAL_MAX_INVITES,
  DEFAULT_REFERRAL_REWARD_CREDITS,
  buildInviteShareContent,
  type AppReferralMe,
} from '@/domain/influencer/app-referral';
import { FEMALE_PROPS, type FemalePropCategoryId } from '@/domain/influencer/female-props';
import type { TemplateFramingTag } from '@/domain/influencer/recommendation-taxonomy';
import type {
  IdentityViewMode,
  InfluencerTask,
  MotionMode,
  PolishLevel,
  ShotSlotId,
  StreamerIdentity,
  StyleDimensionId,
  StylingRefSlot,
} from '@/domain/influencer/types';

export interface HeroTemplateItem {
  id: string;
  title: string;
  duration: number;
  coverAsset: string | number;
  remoteVideoUrl?: string;
  width?: number;
  height?: number;
  fps?: number;
  category?: string;
  tags?: string[];
  actionType?: string;
  aestheticStyle?: string;
  framing?: TemplateFramingTag;
  useCases?: string[];
  recTraceId?: string;
  poolStage?: 'cold_start' | 'active';
  mode?: MotionMode;
}

export const HERO_TEMPLATES: HeroTemplateItem[] = [
  { id: 'tpl_gala', title: '财阀千金晚宴回眸', duration: 12, coverAsset: MEDIA_ASSETS.starmiroGalaVelvet as number },
  { id: 'tpl_knit', title: '纯欲针织手势舞', duration: 10, coverAsset: MEDIA_ASSETS.starmiroHomeKnit as number },
  { id: 'tpl_kpop', title: '韩系女团卡点热舞', duration: 15, coverAsset: MEDIA_ASSETS.starmiroKpopStage as number },
  { id: 'tpl_beach', title: '落日海岛吊带漫步', duration: 12, coverAsset: MEDIA_ASSETS.starmiroSunsetBeach as number },
];

export const VIDEO_REF_TEMPLATES: HeroTemplateItem[] = [
  {
    id: 'vt_gala',
    title: '财阀千金晚宴回眸',
    duration: 12,
    category: 'jazz',
    tags: ['old_money_gala', 'slow_lookback', 'velvet', 'gala_hall', 'viral_transform'],
    actionType: 'slow_lookback',
    aestheticStyle: 'old_money_gala',
    framing: 'half_body',
    useCases: ['viral_transform'],
    coverAsset: MEDIA_ASSETS.starmiroGalaVelvet as number,
  },
  {
    id: 'vt_knit',
    title: '纯欲针织手势舞',
    duration: 10,
    category: 'gesture',
    tags: ['pure_desire', 'gesture_dance', 'knit', 'warm_home', 'pre_live_warmup'],
    actionType: 'gesture_dance',
    aestheticStyle: 'pure_desire',
    framing: 'half_body',
    useCases: ['pre_live_warmup', 'fan_reward'],
    coverAsset: MEDIA_ASSETS.starmiroHomeKnit as number,
  },
  {
    id: 'vt_kpop',
    title: '韩系女团卡点热舞',
    duration: 15,
    category: 'kpop',
    tags: ['kpop_idol', 'kpop_beat', 'kpop', 'stage', 'fan_reward'],
    actionType: 'kpop_beat',
    aestheticStyle: 'kpop_idol',
    framing: 'full_body',
    useCases: ['fan_reward', 'pre_live_warmup'],
    coverAsset: MEDIA_ASSETS.starmiroKpopStage as number,
  },
  {
    id: 'vt_beach',
    title: '落日海岛吊带漫步',
    duration: 12,
    category: 'vibe_transform',
    tags: ['island_sunset', 'outfit_transition', 'silk', 'beach', 'viral_transform'],
    actionType: 'outfit_transition',
    aestheticStyle: 'island_sunset',
    framing: 'full_body',
    useCases: ['viral_transform'],
    coverAsset: MEDIA_ASSETS.starmiroSunsetBeach as number,
  },
  {
    id: 'vt_cn',
    title: '清冷新中式回眸',
    duration: 14,
    category: 'guofeng',
    tags: ['cool_guofeng', 'slow_lookback', 'hanfu', 'garden', 'viral_transform'],
    actionType: 'slow_lookback',
    aestheticStyle: 'cool_guofeng',
    framing: 'half_body',
    useCases: ['viral_transform'],
    coverAsset: MEDIA_ASSETS.starmiroChineseStyle as number,
  },
  {
    id: 'vt_street',
    title: '松弛街拍穿搭秀',
    duration: 10,
    category: 'ootd',
    tags: ['quiet_luxury', 'street_walk', 'suit', 'street', 'outfit_testing'],
    actionType: 'street_walk',
    aestheticStyle: 'quiet_luxury',
    framing: 'full_body',
    useCases: ['outfit_testing', 'viral_transform'],
    coverAsset: MEDIA_ASSETS.starmiroStreetOotd as number,
  },
  {
    id: 'vt_hk',
    title: '港风胶片微醺爵士',
    duration: 11,
    category: 'jazz',
    tags: ['hk_retro', 'jazz_groove', 'retro', 'night', 'viral_transform'],
    actionType: 'jazz_groove',
    aestheticStyle: 'hk_retro',
    framing: 'half_body',
    useCases: ['viral_transform', 'fan_reward'],
    coverAsset: MEDIA_ASSETS.starmiroHkRetro as number,
  },
  {
    id: 'vt_y2k',
    title: '街头甜酷辣妹卡点',
    duration: 13,
    category: 'kpop',
    tags: ['sweet_spicy_y2k', 'kpop_beat', 'street', 'fan_reward'],
    actionType: 'kpop_beat',
    aestheticStyle: 'sweet_spicy_y2k',
    framing: 'half_body',
    useCases: ['viral_transform', 'fan_reward'],
    coverAsset: MEDIA_ASSETS.starmiroY2kStreet as number,
  },
  {
    id: 'vt_quiet',
    title: '静奢针织日常测款',
    duration: 10,
    category: 'ootd',
    tags: ['quiet_luxury', 'outfit_transition', 'knit', 'outfit_testing'],
    actionType: 'outfit_transition',
    aestheticStyle: 'quiet_luxury',
    framing: 'half_body',
    useCases: ['outfit_testing'],
    coverAsset: MEDIA_ASSETS.starmiroQuietLuxury as number,
  },
  {
    id: 'vt_cafe',
    title: '咖啡馆午后日常随拍',
    duration: 9,
    category: 'gesture',
    tags: ['french_chic', 'seated_tease', 'cafe', 'pre_live_warmup'],
    actionType: 'seated_tease',
    aestheticStyle: 'french_chic',
    framing: 'half_body',
    useCases: ['pre_live_warmup'],
    coverAsset: MEDIA_ASSETS.starmiroCafeFilm as number,
  },
];

export const DEMO_VIDEOS: { title: string; duration: number; coverAsset: number }[] = [
  { title: '财阀千金晚宴回眸', duration: 12, coverAsset: MEDIA_ASSETS.starmiroGalaVelvet as number },
  { title: '纯欲针织手势舞', duration: 10, coverAsset: MEDIA_ASSETS.starmiroHomeKnit as number },
  { title: '韩系女团卡点热舞', duration: 15, coverAsset: MEDIA_ASSETS.starmiroKpopStage as number },
];

export interface StylePresetItem {
  id: string;
  name: string;
  prompt?: string;
  asset?: number | string;
}

export const STYLE_DIMS: { id: StyleDimensionId; label: string }[] = [
  { id: 'outfit', label: '服装' },
  { id: 'hair', label: '发型' },
  { id: 'accessory', label: '配饰' },
  { id: 'scene', label: '场景' },
];

export const STYLE_PRESETS: Record<StyleDimensionId, StylePresetItem[]> = {
  outfit: [
    {
      id: 'knit',
      name: '露肩针织',
      prompt: '奶白色斜露肩细绒针织毛衣，宽松柔软剪裁与自然衣袖褶皱',
      asset: MEDIA_ASSETS.starmiroHomeKnit as number,
    },
    {
      id: 'velvet',
      name: '丝绒礼服',
      prompt: '黑色哑光修身丝绒晚礼服裙，领缘点缀克制细珠绣',
      asset: MEDIA_ASSETS.starmiroGalaVelvet as number,
    },
    {
      id: 'kpop',
      name: '女团打歌',
      prompt: '白色修身短款舞台上衣搭配高腰百褶短裙与银色腰链',
      asset: MEDIA_ASSETS.starmiroKpopStage as number,
    },
    {
      id: 'silk',
      name: '真丝吊带',
      prompt: '香槟色斜裁真丝细吊带连衣裙，垂坠质感随动作自然摆动',
      asset: MEDIA_ASSETS.starmiroSunsetBeach as number,
    },
    {
      id: 'hanfu',
      name: '宋锦汉服',
      prompt: '浅藕粉暗花提花立领盘扣新中式宋锦上衣与素雅长裙',
      asset: MEDIA_ASSETS.starmiroChineseStyle as number,
    },
    {
      id: 'suit',
      name: '廓形西装',
      prompt: '深棕粗呢羊毛廓形女式西装外套叠穿纯白打底与高腰褶裥西裤',
      asset: MEDIA_ASSETS.starmiroStreetOotd as number,
    },
  ],
  hair: [
    {
      id: 'wave',
      name: '法式波浪',
      prompt: '蓬松侧分法式大波浪长卷发，发丝顺肩垂落带自然八字刘海碎发',
      asset: MEDIA_ASSETS.starmiroGalaVelvet as number,
    },
    {
      id: 'straight',
      name: '原生黑直',
      prompt: '高颅顶中分黑长直垂顺秀发，光泽柔顺且发尾轻盈自然',
      asset: MEDIA_ASSETS.starmiroModelBase as number,
    },
    {
      id: 'bun',
      name: '高颅丸子',
      prompt: '高颅顶蓬松扎发丸子头，额前与鬓角留自然轻薄胎毛碎发',
      asset: MEDIA_ASSETS.starmiroKpopStage as number,
    },
    {
      id: 'updo',
      name: '古典盘发',
      prompt: '新中式低挽优雅发髻，颈侧与颧骨旁保留柔和碎发弧度',
      asset: MEDIA_ASSETS.starmiroChineseStyle as number,
    },
    {
      id: 'curl',
      name: '慵懒微卷',
      prompt: '长发自然松散微卷，发丝轻盈蓬松带微风拂动质感',
      asset: MEDIA_ASSETS.starmiroSunsetBeach as number,
    },
  ],
  accessory: [
    {
      id: 'gala_pearl',
      name: '晚宴珍珠',
      prompt: '温润小巧天然珍珠耳钉与极简细链，衬托肩颈线条',
      asset: MEDIA_ASSETS.starmiroGalaVelvet as number,
    },
    {
      id: 'metal_hoop',
      name: '冷银耳饰',
      prompt: '极简哑光冷银小圆环耳饰，质感利落日常百搭',
      asset: MEDIA_ASSETS.starmiroStreetOotd as number,
    },
    {
      id: 'stage_choker',
      name: '舞台锁骨链',
      prompt: '贴合颈部的细钻与银链锁骨配饰，聚光下呈现克制闪耀',
      asset: MEDIA_ASSETS.starmiroKpopStage as number,
    },
    {
      id: 'jade_pin',
      name: '新中式发簪',
      prompt: '素雅浅翠玉质发簪斜插于低挽发髻间，点缀东方清冷韵味',
      asset: MEDIA_ASSETS.starmiroChineseStyle as number,
    },
    {
      id: 'sun_shades',
      name: '度假墨镜',
      prompt: '轻盈细框金属度假墨镜，修饰面部比例与出行氛围',
      asset: MEDIA_ASSETS.starmiroSunsetBeach as number,
    },
  ],
  scene: [
    {
      id: 'warm_home',
      name: '暖调居家',
      prompt: '日常温馨卧室室内实景，亚麻织物、柔光纱帘与暖黄台灯氛围',
      asset: MEDIA_ASSETS.starmiroHomeKnit as number,
    },
    {
      id: 'gala_hall',
      name: '晚宴大厅',
      prompt: '偏暗调奢华酒店大理石走廊与暖色壁灯实景，景深层次分明',
      asset: MEDIA_ASSETS.starmiroGalaVelvet as number,
    },
    {
      id: 'stage',
      name: '打歌舞台',
      prompt: '女团打歌现场舞台环境，顶侧光束、舞台灯架与真实演出现场氛围',
      asset: MEDIA_ASSETS.starmiroKpopStage as number,
    },
    {
      id: 'beach',
      name: '落日海岛',
      prompt: '傍晚金色夕阳海岸木栈道与细沙滩海浪实景，天际云彩柔和',
      asset: MEDIA_ASSETS.starmiroSunsetBeach as number,
    },
    {
      id: 'garden',
      name: '中式园林',
      prompt: '阴天微湿青石板与深木雕花檐廊的中式庭院竹影实景',
      asset: MEDIA_ASSETS.starmiroChineseStyle as number,
    },
    {
      id: 'street',
      name: '都市街头',
      prompt: '现代城市临街石砖人行道、斑马线与玻璃橱窗街拍实景',
      asset: MEDIA_ASSETS.starmiroStreetOotd as number,
    },
  ],
};

export interface ShotSlotMeta {
  id: ShotSlotId;
  label: string;
  tag: string;
  hint: string;
  demoAsset: number;
}

export const SHOT_SLOTS: ShotSlotMeta[] = [
  { id: 'front', label: '正脸', tag: '必填', hint: '光线均匀 正对镜头', demoAsset: MEDIA_ASSETS.starmiroModelBase as number },
  { id: 'half', label: '半身', tag: '推荐', hint: '头肩居中 肩颈舒展', demoAsset: MEDIA_ASSETS.starmiroHomeKnit as number },
  { id: 'full', label: '全身', tag: '可选', hint: '全身入画 站姿自然', demoAsset: MEDIA_ASSETS.starmiroStreetOotd as number },
  { id: 'side_full', label: '侧全身', tag: '可选', hint: '侧身站立 全身入画', demoAsset: MEDIA_ASSETS.starmiroGalaVelvet as number },
];

export const VIEW_MODE_DEMO_ASSETS: Record<IdentityViewMode, number> = {
  dual_sheet: MEDIA_ASSETS.starmiroModelBase as number,
  portrait: MEDIA_ASSETS.starmiroHomeKnit as number,
  turnaround_3: MEDIA_ASSETS.starmiroStreetOotd as number,
  expression_4: MEDIA_ASSETS.starmiroGalaVelvet as number,
  multiview_8: MEDIA_ASSETS.starmiroMultiview360 as number,
};

export const POLISH_MODES: { value: PolishLevel; label: string }[] = [
  { value: 'natural', label: '自然保真' },
  { value: 'studio', label: '网感精修' },
  { value: 'porcelain', label: '冷白通透' },
];

export interface StudioMakeupPreset {
  id: string;
  name: string;
  suggestName: string;
  asset: number;
}

export const STUDIO_MAKEUPS: StudioMakeupPreset[] = [
  { id: 'raw', name: '原图妆容', suggestName: '原生日常妆', asset: MEDIA_ASSETS.starmiroModelBase as number },
  { id: 'knit', name: '纯欲水光', suggestName: '纯欲开播妆', asset: MEDIA_ASSETS.starmiroHomeKnit as number },
  { id: 'gala', name: '财阀千金', suggestName: '晚宴千金妆', asset: MEDIA_ASSETS.starmiroGalaVelvet as number },
  { id: 'kpop', name: '韩系女团', suggestName: '女团打歌妆', asset: MEDIA_ASSETS.starmiroKpopStage as number },
  { id: 'cn', name: '清冷国风', suggestName: '清冷国风妆', asset: MEDIA_ASSETS.starmiroChineseStyle as number },
  { id: 'beach', name: '落日氛围', suggestName: '落日海岛妆', asset: MEDIA_ASSETS.starmiroSunsetBeach as number },
];

export interface RechargePackItem {
  id: string;
  name: string;
  diamonds: number;
  price: string;
  sub: string;
  tag: string;
}

export const SUBSCRIPTION_PLANS: AppBillingProduct[] = [
  {
    id: 1,
    sku_code: 'starmiro_new_user_weekly',
    product_type: 'subscription',
    billing_period: 'once',
    title: '新人专享周卡',
    subtitle: '7 天体验，含 100 星钻，不自动续费',
    currency: 'CNY',
    price_cents: 3800,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 5_000_000,
    grant_credits: 100,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 5,
      unlimited_image_upscale: true,
      image_upscale_daily_soft_cap: 50,
      quarterly_free_multiview: 0,
      max_identities: 3,
      priority_queue: false,
      tier_code: 'starter',
      new_user_only: true,
      non_renewing: true,
      duration_days: 7,
    },
    apple_product_id: 'app.xingjingpai.pass.weekly.newuser',
    status: 'active',
    sort_order: 10,
    version: 1,
    eligible: true,
  },
  {
    id: 2,
    sku_code: 'starmiro_weekly_cadence_monthly',
    product_type: 'subscription',
    billing_period: 'monthly',
    title: '周更版 包月',
    subtitle: '每周 3 到 5 条，每月 300 星钻',
    currency: 'CNY',
    price_cents: 13800,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 15_000_000,
    grant_credits: 300,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 5,
      unlimited_image_upscale: true,
      image_upscale_daily_soft_cap: 50,
      quarterly_free_multiview: 0,
      max_identities: 10,
      priority_queue: false,
      tier_code: 'weekly',
    },
    apple_product_id: 'app.xingjingpai.sub.weekly_cadence.monthly',
    status: 'active',
    sort_order: 20,
    version: 1,
    eligible: true,
  },
  {
    id: 3,
    sku_code: 'starmiro_weekly_cadence_yearly',
    product_type: 'subscription',
    billing_period: 'yearly',
    title: '周更版 包年',
    subtitle: '月均约 90.7 元，每月刷新 300 星钻，每季赠 1 次 2K 多视角',
    currency: 'CNY',
    price_cents: 108800,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 15_000_000,
    grant_credits: 300,
    allowance_reset_interval: 'monthly',
    benefits: {
      daily_free_styling_1k: 5,
      unlimited_image_upscale: true,
      image_upscale_daily_soft_cap: 50,
      quarterly_free_multiview: 1,
      max_identities: 10,
      priority_queue: false,
      tier_code: 'weekly',
    },
    apple_product_id: 'app.xingjingpai.sub.weekly_cadence.yearly',
    status: 'active',
    sort_order: 30,
    version: 1,
    eligible: true,
  },
  {
    id: 4,
    sku_code: 'starmiro_daily_cadence_monthly',
    product_type: 'subscription',
    billing_period: 'monthly',
    title: '日更版 包月',
    subtitle: '每天 1 条，每月 600 星钻，高峰优先通道',
    currency: 'CNY',
    price_cents: 24800,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 30_000_000,
    grant_credits: 600,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 10,
      unlimited_image_upscale: true,
      image_upscale_daily_soft_cap: 50,
      quarterly_free_multiview: 0,
      max_identities: 30,
      priority_queue: true,
      tier_code: 'daily',
    },
    apple_product_id: 'app.xingjingpai.sub.daily_cadence.monthly',
    status: 'active',
    sort_order: 40,
    version: 1,
    eligible: true,
  },
  {
    id: 5,
    sku_code: 'starmiro_daily_cadence_yearly',
    product_type: 'subscription',
    billing_period: 'yearly',
    title: '日更版 包年',
    subtitle: '月均约 165.7 元，每月刷新 600 星钻，每季赠 2 次 2K 多视角',
    currency: 'CNY',
    price_cents: 198800,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 30_000_000,
    grant_credits: 600,
    allowance_reset_interval: 'monthly',
    benefits: {
      daily_free_styling_1k: 10,
      unlimited_image_upscale: true,
      image_upscale_daily_soft_cap: 50,
      quarterly_free_multiview: 2,
      max_identities: 30,
      priority_queue: true,
      tier_code: 'daily',
    },
    apple_product_id: 'app.xingjingpai.sub.daily_cadence.yearly',
    status: 'active',
    sort_order: 50,
    version: 1,
    eligible: true,
  },
];

export const ADDON_PACK_PRODUCTS: AppBillingProduct[] = [
  {
    id: 101,
    sku_code: 'starmiro_pack_90',
    product_type: 'addon_pack',
    billing_period: 'once',
    title: '90 星钻加油包',
    subtitle: '永久有效，随时补充',
    currency: 'CNY',
    price_cents: 4800,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 4_500_000,
    grant_credits: 90,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 0,
      unlimited_image_upscale: false,
      image_upscale_daily_soft_cap: 0,
      quarterly_free_multiview: 0,
      max_identities: 0,
      priority_queue: false,
    },
    apple_product_id: 'app.xingjingpai.pack.90',
    status: 'active',
    sort_order: 110,
    version: 1,
  },
  {
    id: 102,
    sku_code: 'starmiro_pack_260',
    product_type: 'addon_pack',
    billing_period: 'once',
    title: '260 星钻加油包',
    subtitle: '永久有效，随时补充',
    currency: 'CNY',
    price_cents: 12800,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 13_000_000,
    grant_credits: 260,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 0,
      unlimited_image_upscale: false,
      image_upscale_daily_soft_cap: 0,
      quarterly_free_multiview: 0,
      max_identities: 0,
      priority_queue: false,
    },
    apple_product_id: 'app.xingjingpai.pack.260',
    status: 'active',
    sort_order: 120,
    version: 1,
  },
  {
    id: 103,
    sku_code: 'starmiro_pack_620',
    product_type: 'addon_pack',
    billing_period: 'once',
    title: '620 星钻加油包',
    subtitle: '永久有效，随时补充',
    currency: 'CNY',
    price_cents: 29800,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 31_000_000,
    grant_credits: 620,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 0,
      unlimited_image_upscale: false,
      image_upscale_daily_soft_cap: 0,
      quarterly_free_multiview: 0,
      max_identities: 0,
      priority_queue: false,
    },
    apple_product_id: 'app.xingjingpai.pack.620',
    status: 'active',
    sort_order: 130,
    version: 1,
  },
];

export const DEFAULT_APP_BILLING_CATALOG: AppBillingCatalog = {
  enabled: true,
  allow_gateway_wallet_fallback: true,
  subscriptions: SUBSCRIPTION_PLANS,
  addon_packs: ADDON_PACK_PRODUCTS,
};

export const GLOBAL_SUBSCRIPTION_PLANS: AppBillingProduct[] = [
  {
    id: 1,
    sku_code: 'starmiro_new_user_weekly',
    product_type: 'subscription',
    billing_period: 'once',
    title: 'Starter 7-Day Pass',
    subtitle: '7-day access, 100 Gems, no auto-renewal',
    currency: 'USD',
    price_cents: 499,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 5_000_000,
    grant_credits: 100,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 5,
      unlimited_image_upscale: true,
      image_upscale_daily_soft_cap: 50,
      quarterly_free_multiview: 0,
      max_identities: 3,
      priority_queue: false,
      tier_code: 'starter',
      new_user_only: true,
      non_renewing: true,
      duration_days: 7,
    },
    apple_product_id: 'com.starmiro.app.pass.weekly.newuser',
    status: 'active',
    sort_order: 10,
    version: 1,
    eligible: true,
  },
  {
    id: 2,
    sku_code: 'starmiro_weekly_cadence_monthly',
    product_type: 'subscription',
    billing_period: 'monthly',
    title: 'Creator Monthly',
    subtitle: '3 to 5 videos weekly, 300 Gems per month',
    currency: 'USD',
    price_cents: 1999,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 15_000_000,
    grant_credits: 300,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 5,
      unlimited_image_upscale: true,
      image_upscale_daily_soft_cap: 50,
      quarterly_free_multiview: 0,
      max_identities: 10,
      priority_queue: false,
      tier_code: 'weekly',
    },
    apple_product_id: 'com.starmiro.app.sub.weekly_cadence.monthly',
    status: 'active',
    sort_order: 20,
    version: 1,
    eligible: true,
  },
  {
    id: 3,
    sku_code: 'starmiro_weekly_cadence_yearly',
    product_type: 'subscription',
    billing_period: 'yearly',
    title: 'Creator Yearly',
    subtitle: '300 Gems refreshed monthly, 1 free 2K multi-view each quarter',
    currency: 'USD',
    price_cents: 14999,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 15_000_000,
    grant_credits: 300,
    allowance_reset_interval: 'monthly',
    benefits: {
      daily_free_styling_1k: 5,
      unlimited_image_upscale: true,
      image_upscale_daily_soft_cap: 50,
      quarterly_free_multiview: 1,
      max_identities: 10,
      priority_queue: false,
      tier_code: 'weekly',
    },
    apple_product_id: 'com.starmiro.app.sub.weekly_cadence.yearly',
    status: 'active',
    sort_order: 30,
    version: 1,
    eligible: true,
  },
  {
    id: 4,
    sku_code: 'starmiro_daily_cadence_monthly',
    product_type: 'subscription',
    billing_period: 'monthly',
    title: 'Studio Monthly',
    subtitle: 'Daily video cadence, 600 Gems monthly, priority queue',
    currency: 'USD',
    price_cents: 3499,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 30_000_000,
    grant_credits: 600,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 10,
      unlimited_image_upscale: true,
      image_upscale_daily_soft_cap: 50,
      quarterly_free_multiview: 0,
      max_identities: 30,
      priority_queue: true,
      tier_code: 'daily',
    },
    apple_product_id: 'com.starmiro.app.sub.daily_cadence.monthly',
    status: 'active',
    sort_order: 40,
    version: 1,
    eligible: true,
  },
  {
    id: 5,
    sku_code: 'starmiro_daily_cadence_yearly',
    product_type: 'subscription',
    billing_period: 'yearly',
    title: 'Studio Yearly',
    subtitle: '600 Gems refreshed monthly, 2 free 2K multi-views each quarter',
    currency: 'USD',
    price_cents: 27999,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 30_000_000,
    grant_credits: 600,
    allowance_reset_interval: 'monthly',
    benefits: {
      daily_free_styling_1k: 10,
      unlimited_image_upscale: true,
      image_upscale_daily_soft_cap: 50,
      quarterly_free_multiview: 2,
      max_identities: 30,
      priority_queue: true,
      tier_code: 'daily',
    },
    apple_product_id: 'com.starmiro.app.sub.daily_cadence.yearly',
    status: 'active',
    sort_order: 50,
    version: 1,
    eligible: true,
  },
];

export const GLOBAL_ADDON_PACK_PRODUCTS: AppBillingProduct[] = [
  {
    id: 101,
    sku_code: 'starmiro_pack_90',
    product_type: 'addon_pack',
    billing_period: 'once',
    title: '90 Gems Pack',
    subtitle: 'Never expires, use anytime',
    currency: 'USD',
    price_cents: 699,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 4_500_000,
    grant_credits: 90,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 0,
      unlimited_image_upscale: false,
      image_upscale_daily_soft_cap: 0,
      quarterly_free_multiview: 0,
      max_identities: 0,
      priority_queue: false,
    },
    apple_product_id: 'com.starmiro.app.pack.90',
    status: 'active',
    sort_order: 110,
    version: 1,
  },
  {
    id: 102,
    sku_code: 'starmiro_pack_260',
    product_type: 'addon_pack',
    billing_period: 'once',
    title: '260 Gems Pack',
    subtitle: 'Never expires, use anytime',
    currency: 'USD',
    price_cents: 1899,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 13_000_000,
    grant_credits: 260,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 0,
      unlimited_image_upscale: false,
      image_upscale_daily_soft_cap: 0,
      quarterly_free_multiview: 0,
      max_identities: 0,
      priority_queue: false,
    },
    apple_product_id: 'com.starmiro.app.pack.260',
    status: 'active',
    sort_order: 120,
    version: 1,
  },
  {
    id: 103,
    sku_code: 'starmiro_pack_620',
    product_type: 'addon_pack',
    billing_period: 'once',
    title: '620 Gems Pack',
    subtitle: 'Never expires, use anytime',
    currency: 'USD',
    price_cents: 4199,
    intro_price_cents: 0,
    intro_period: '',
    grant_quota: 31_000_000,
    grant_credits: 620,
    allowance_reset_interval: 'none',
    benefits: {
      daily_free_styling_1k: 0,
      unlimited_image_upscale: false,
      image_upscale_daily_soft_cap: 0,
      quarterly_free_multiview: 0,
      max_identities: 0,
      priority_queue: false,
    },
    apple_product_id: 'com.starmiro.app.pack.620',
    status: 'active',
    sort_order: 130,
    version: 1,
  },
];

export const GLOBAL_APP_BILLING_CATALOG: AppBillingCatalog = {
  enabled: true,
  allow_gateway_wallet_fallback: false,
  subscriptions: GLOBAL_SUBSCRIPTION_PLANS,
  addon_packs: GLOBAL_ADDON_PACK_PRODUCTS,
};

export function getDefaultAppBillingCatalog(edition: AppEdition = 'cn'): AppBillingCatalog {
  return edition === 'global' ? GLOBAL_APP_BILLING_CATALOG : DEFAULT_APP_BILLING_CATALOG;
}

export function createInitialMockReferralMe(
  nowSec = Math.floor(Date.now() / 1000),
  opts?: {
    edition?: AppEdition;
    locale?: AppLocale;
    landingBaseUrl?: string;
  },
): AppReferralMe {
  const edition: AppEdition = opts?.edition ?? 'cn';
  const locale: AppLocale = opts?.locale ?? (edition === 'global' ? 'en' : 'zh-CN');
  const isGlobal = edition === 'global';
  const isEn = locale === 'en';
  const share = buildInviteShareContent(
    'STAR2345',
    opts?.landingBaseUrl ?? (isGlobal ? 'https://starmiro.omnimux.ai' : 'https://xingjingpai.pages.dev'),
    DEFAULT_REFERRAL_REWARD_CREDITS,
    locale,
    edition,
  );
  return {
    enabled: true,
    campaign: {
      code: 'starmiro_launch_2026',
      title: isEn ? 'Invite Friends for Gems' : '邀请好友得星钻',
      inviter_reward_credits: DEFAULT_REFERRAL_REWARD_CREDITS,
      invitee_reward_credits: DEFAULT_REFERRAL_REWARD_CREDITS,
      max_rewards_per_inviter: DEFAULT_REFERRAL_MAX_INVITES,
      bind_window_hours: 24,
      budget_exhausted: false,
      ends_at: nowSec + 30 * 24 * 3600,
    },
    my_code: share.code,
    share_url: share.shareUrl,
    share_token_text: share.tokenText,
    stats: {
      rewarded_count: 2,
      pending_count: 1,
      remaining_quota_count: 1,
      total_earned_credits: 100,
    },
    my_binding: {
      bound: false,
      can_bind: true,
      bind_deadline_at: nowSec + 20 * 3600,
    },
    records: [
      {
        id: 103,
        invitee_label: isEn ? 'So***a' : '林**雅',
        status: 'pending_activation',
        reward_credits: 0,
        bound_at: nowSec - 1800,
        rewarded_at: 0,
      },
      {
        id: 102,
        invitee_label: isEn ? 'Em***y' : '陈*',
        status: 'rewarded',
        reward_credits: DEFAULT_REFERRAL_REWARD_CREDITS,
        bound_at: nowSec - 2 * 24 * 3600,
        rewarded_at: nowSec - 2 * 24 * 3600 + 600,
      },
      {
        id: 101,
        invitee_label: isEn ? 'Cl***e' : '周**瑶',
        status: 'rewarded',
        reward_credits: DEFAULT_REFERRAL_REWARD_CREDITS,
        bound_at: nowSec - 4 * 24 * 3600,
        rewarded_at: nowSec - 4 * 24 * 3600 + 900,
      },
    ],
  };
}

export const RECHARGE_PACKS: RechargePackItem[] = [
  { id: 'starmiro_pack_90', name: '90 星钻加油包', diamonds: 90, price: '¥48', sub: '永久有效 随时补充', tag: '' },
  { id: 'starmiro_pack_260', name: '260 星钻加油包', diamonds: 260, price: '¥128', sub: '永久有效 随时补充', tag: '' },
  { id: 'starmiro_pack_620', name: '620 星钻加油包', diamonds: 620, price: '¥298', sub: '永久有效 随时补充', tag: '' },
];

export const EXTRACT_COVERS: Record<'kpop' | 'knit' | 'beach' | 'gala', number> = {
  kpop: MEDIA_ASSETS.starmiroKpopStage as number,
  knit: MEDIA_ASSETS.starmiroHomeKnit as number,
  beach: MEDIA_ASSETS.starmiroSunsetBeach as number,
  gala: MEDIA_ASSETS.starmiroGalaVelvet as number,
};

export function createInitialIdentities(): StreamerIdentity[] {
  return [
    {
      id: 'id_knit',
      name: '开播日常妆',
      shotsCount: 2,
      has360: true,
      polishLevel: 'studio',
      polishLabel: '网感精修',
      makeupId: 'knit',
      makeupLabel: '纯欲水光',
      previewAsset: MEDIA_ASSETS.starmiroHomeKnit as number,
      multiviewAsset: MEDIA_ASSETS.starmiroMultiview360 as number,
      isDemo: true,
      shots: {
        front: MEDIA_ASSETS.starmiroModelBase as number,
        half: MEDIA_ASSETS.starmiroHomeKnit as number,
      },
    },
    {
      id: 'id_gala',
      name: '晚宴千金妆',
      shotsCount: 2,
      has360: true,
      polishLevel: 'porcelain',
      polishLabel: '冷白通透',
      makeupId: 'gala',
      makeupLabel: '财阀千金',
      previewAsset: MEDIA_ASSETS.starmiroGalaVelvet as number,
      multiviewAsset: MEDIA_ASSETS.starmiroMultiview360 as number,
      isDemo: true,
      shots: {
        front: MEDIA_ASSETS.starmiroModelBase as number,
        half: MEDIA_ASSETS.starmiroGalaVelvet as number,
      },
    },
    {
      id: 'id_cn',
      name: '清冷国风妆',
      shotsCount: 1,
      has360: false,
      polishLevel: 'natural',
      polishLabel: '自然保真',
      makeupId: 'cn',
      makeupLabel: '清冷国风',
      previewAsset: MEDIA_ASSETS.starmiroChineseStyle as number,
      isDemo: true,
      shots: {
        front: MEDIA_ASSETS.starmiroModelBase as number,
      },
    },
  ];
}

export const INITIAL_STARMIR_WORKS: InfluencerTask[] = [
  {
    task_id: 'w1',
    kind: 'video',
    status: 'running',
    progress: 45,
    title: '纯欲针织手势舞',
    mode: 'replace',
    duration_sec: 10,
    image_uri: MEDIA_ASSETS.starmiroHomeKnit as number,
    params: ['爆款复刻', '1080p', '10 秒'],
  },
  {
    task_id: 'w2',
    kind: 'character',
    status: 'succeeded',
    progress: 100,
    title: '开播日常妆 360°',
    tier: 'normal',
    image_uri: MEDIA_ASSETS.starmiroHomeKnit as number,
    multiview_uri: MEDIA_ASSETS.starmiroMultiview360 as number,
    multiview_status: 'succeeded',
    params: ['网感精修', '纯欲水光', '360° 锁脸'],
  },
  {
    task_id: 'w5',
    kind: 'styling',
    status: 'succeeded',
    progress: 100,
    title: '开播日常 三视图',
    image_uri: MEDIA_ASSETS.starmiroMultiview360 as number,
    multiview_status: 'none',
    input: {
      mode: 'retouch',
      aspect_ratio: '3:2',
      resolution: '1K',
      model: 'gpt-image-2.6',
      model_version: 'sunburst',
    },
    params: ['三视图', '全能生图 2.6', '1K'],
  },
  {
    task_id: 'w3',
    kind: 'video',
    status: 'succeeded',
    progress: 100,
    title: '财阀千金晚宴',
    mode: 'motion',
    duration_sec: 12,
    image_uri: MEDIA_ASSETS.starmiroGalaVelvet as number,
    params: ['爆款复刻', '1080p', '12 秒'],
  },
  {
    task_id: 'w4',
    kind: 'video',
    status: 'succeeded',
    progress: 100,
    title: '韩系女团打歌',
    mode: 'recreate',
    duration_sec: 15,
    image_uri: MEDIA_ASSETS.starmiroKpopStage as number,
    params: ['爆款复刻', '1080p', '15 秒'],
  },
];

export interface MockRetouchCloudAssetItem {
  id: string;
  slot: StylingRefSlot;
  label: string;
  asset: number;
  propSubCategory?: Exclude<FemalePropCategoryId, 'all'>;
  isContain?: boolean;
  isStudioGrey?: boolean;
}

let cachedMockFurnitureAssets: readonly MockRetouchCloudAssetItem[] | null = null;

function getMockFurnitureCloudAssets(): readonly MockRetouchCloudAssetItem[] {
  if (!cachedMockFurnitureAssets) {
    cachedMockFurnitureAssets = FEMALE_PROPS.flatMap((prop) => {
      const asset = getFemalePropMediaAsset(prop.id);
      if (typeof asset !== 'number') return [];
      return [
        {
          id: `mock-prop-${prop.id}`,
          slot: 'furniture' as const,
          label: prop.titleZh,
          asset,
          propSubCategory: prop.category,
          isContain: true,
          isStudioGrey: true,
        },
      ];
    });
  }
  return cachedMockFurnitureAssets;
}

export const MOCK_RETOUCH_CLOUD_ASSETS: Record<StylingRefSlot, readonly MockRetouchCloudAssetItem[]> =
  {
    makeup: [
      {
        id: 'mock-makeup-bare',
        slot: 'makeup',
        label: '白开水伪素颜',
        asset: MEDIA_ASSETS.starmiroBareClean as number,
      },
      {
        id: 'mock-makeup-peach',
        slot: 'makeup',
        label: '纯欲白桃妆',
        asset: MEDIA_ASSETS.starmiroHomeKnit as number,
      },
      {
        id: 'mock-makeup-hk',
        slot: 'makeup',
        label: '复古港风红唇',
        asset: MEDIA_ASSETS.starmiroHkRetro as number,
      },
      {
        id: 'mock-makeup-kpop',
        slot: 'makeup',
        label: '女团打歌舞台',
        asset: MEDIA_ASSETS.starmiroKpopStage as number,
      },
      {
        id: 'mock-makeup-chinese',
        slot: 'makeup',
        label: '新中式玉瓷妆',
        asset: MEDIA_ASSETS.starmiroChineseStyle as number,
      },
      {
        id: 'mock-makeup-gala',
        slot: 'makeup',
        label: '暗夜晚宴浓妆',
        asset: MEDIA_ASSETS.starmiroGalaVelvet as number,
      },
    ],
    costume: [
      {
        id: 'mock-costume-chinese',
        slot: 'costume',
        label: '新中式盘扣',
        asset: MEDIA_ASSETS.starmiroChineseStyle as number,
      },
      {
        id: 'mock-costume-knit',
        slot: 'costume',
        label: '露肩针织',
        asset: MEDIA_ASSETS.starmiroHomeKnit as number,
      },
      {
        id: 'mock-costume-velvet',
        slot: 'costume',
        label: '丝绒礼服',
        asset: MEDIA_ASSETS.starmiroGalaVelvet as number,
      },
      {
        id: 'mock-costume-street',
        slot: 'costume',
        label: '廓形西装',
        asset: MEDIA_ASSETS.starmiroStreetOotd as number,
      },
      {
        id: 'mock-costume-kpop',
        slot: 'costume',
        label: '女团舞台装',
        asset: MEDIA_ASSETS.starmiroKpopStage as number,
      },
      {
        id: 'mock-costume-quiet',
        slot: 'costume',
        label: '静奢针织',
        asset: MEDIA_ASSETS.starmiroQuietLuxury as number,
      },
    ],
    scene: [
      {
        id: 'mock-scene-cafe',
        slot: 'scene',
        label: '暖木咖啡窗',
        asset: MEDIA_ASSETS.starmiroCafeFilm as number,
      },
      {
        id: 'mock-scene-beach',
        slot: 'scene',
        label: '落日海岸线',
        asset: MEDIA_ASSETS.starmiroSunsetBeach as number,
      },
      {
        id: 'mock-scene-window',
        slot: 'scene',
        label: '日系窗光室',
        asset: MEDIA_ASSETS.starmiroJpWindow as number,
      },
      {
        id: 'mock-scene-snow',
        slot: 'scene',
        label: '冬日雪景街',
        asset: MEDIA_ASSETS.starmiroWinterSnow as number,
      },
    ],
    get furniture(): readonly MockRetouchCloudAssetItem[] {
      return getMockFurnitureCloudAssets();
    },
    hair: [
      {
        id: 'mock-hair-wave',
        slot: 'hair',
        label: '法式大波浪',
        asset: MEDIA_ASSETS.starmiroGalaVelvet as number,
      },
      {
        id: 'mock-hair-bun',
        slot: 'hair',
        label: '新中式低挽',
        asset: MEDIA_ASSETS.starmiroChineseStyle as number,
      },
      {
        id: 'mock-hair-straight',
        slot: 'hair',
        label: '清冷黑长直',
        asset: MEDIA_ASSETS.starmiroModelBase as number,
      },
      {
        id: 'mock-hair-curl',
        slot: 'hair',
        label: '慵懒微卷',
        asset: MEDIA_ASSETS.starmiroSunsetBeach as number,
      },
    ],
    accessory: [
      ...(
        [
          ['mock-acc-fan', '绣面团扇', 'prop_silk_round_fan'],
          ['mock-acc-cam', '胶片相机', 'prop_vintage_film_camera'],
          ['mock-acc-tulip', '郁金香花束', 'prop_tulip_bouquet'],
          ['mock-acc-pearl', '珍珠手拿包', 'prop_pearl_evening_clutch'],
        ] as const
      ).flatMap(([id, label, propId]) => {
        const asset = getFemalePropMediaAsset(propId);
        if (typeof asset !== 'number') return [];
        return [{ id, slot: 'accessory' as const, label, asset, isContain: true, isStudioGrey: true }];
      }),
    ],
    style: [
      {
        id: 'mock-style-film',
        slot: 'style',
        label: '胶片颗粒',
        asset: MEDIA_ASSETS.starmiroCafeFilm as number,
      },
      {
        id: 'mock-style-hk',
        slot: 'style',
        label: '港风暖调',
        asset: MEDIA_ASSETS.starmiroHkRetro as number,
      },
      {
        id: 'mock-style-y2k',
        slot: 'style',
        label: '千禧闪光',
        asset: MEDIA_ASSETS.starmiroY2kStreet as number,
      },
      {
        id: 'mock-style-kr',
        slot: 'style',
        label: '通透自然光',
        asset: MEDIA_ASSETS.starmiroKrPortrait as number,
      },
    ],
    pose: [
      {
        id: 'mock-pose-stand',
        slot: 'pose',
        label: '松弛站姿',
        asset: MEDIA_ASSETS.starmiroStreetOotd as number,
      },
      {
        id: 'mock-pose-sit',
        slot: 'pose',
        label: '靠坐近景',
        asset: MEDIA_ASSETS.starmiroCafeFilm as number,
      },
      {
        id: 'mock-pose-look',
        slot: 'pose',
        label: '回眸侧望',
        asset: MEDIA_ASSETS.starmiroGalaVelvet as number,
      },
    ],
    animal: [
      {
        id: 'mock-animal-cat',
        slot: 'animal',
        label: '合拍坐猫',
        asset: MEDIA_ASSETS.starmiroPetCat as number,
      },
    ],
  };
