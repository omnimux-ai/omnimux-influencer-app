import { MEDIA_ASSETS } from '@/assets/influencer-media';
import {
  FOLLOW_STYLE_OVERRIDE_ID,
  FOLLOW_STYLE_OVERRIDE_LABEL,
} from '@/domain/influencer/remake-recipe';
import type {
  IdentityViewMode,
  InfluencerTask,
  MotionMode,
  PolishLevel,
  ShotSlotId,
  StreamerIdentity,
  StyleDimensionId,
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
  mode?: MotionMode;
}

export const HERO_TEMPLATES: HeroTemplateItem[] = [
  { id: 'tpl_gala', title: '财阀千金晚宴回眸', duration: 12, coverAsset: MEDIA_ASSETS.starmiroGalaVelvet as number },
  { id: 'tpl_knit', title: '纯欲针织手势舞', duration: 10, coverAsset: MEDIA_ASSETS.starmiroHomeKnit as number },
  { id: 'tpl_kpop', title: '韩系女团卡点热舞', duration: 15, coverAsset: MEDIA_ASSETS.starmiroKpopStage as number },
  { id: 'tpl_beach', title: '落日海岛吊带漫步', duration: 12, coverAsset: MEDIA_ASSETS.starmiroSunsetBeach as number },
];

export const VIDEO_REF_TEMPLATES: HeroTemplateItem[] = [
  { id: 'vt_gala', title: '财阀千金晚宴回眸', duration: 12, category: 'jazz', coverAsset: MEDIA_ASSETS.starmiroGalaVelvet as number },
  { id: 'vt_knit', title: '纯欲针织手势舞', duration: 10, category: 'gesture', coverAsset: MEDIA_ASSETS.starmiroHomeKnit as number },
  { id: 'vt_kpop', title: '韩系女团卡点热舞', duration: 15, category: 'kpop', coverAsset: MEDIA_ASSETS.starmiroKpopStage as number },
  { id: 'vt_beach', title: '落日海岛吊带漫步', duration: 12, category: 'jazz', coverAsset: MEDIA_ASSETS.starmiroSunsetBeach as number },
  { id: 'vt_cn', title: '清冷新中式回眸', duration: 14, category: 'guofeng', coverAsset: MEDIA_ASSETS.starmiroChineseStyle as number },
  { id: 'vt_street', title: '松弛街拍穿搭秀', duration: 10, category: 'kpop', coverAsset: MEDIA_ASSETS.starmiroStreetOotd as number },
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
  { id: 'style', label: '风格' },
];

export const STYLE_PRESETS: Record<StyleDimensionId, StylePresetItem[]> = {
  outfit: [
    { id: FOLLOW_STYLE_OVERRIDE_ID, name: FOLLOW_STYLE_OVERRIDE_LABEL },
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
    { id: FOLLOW_STYLE_OVERRIDE_ID, name: FOLLOW_STYLE_OVERRIDE_LABEL },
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
    { id: FOLLOW_STYLE_OVERRIDE_ID, name: FOLLOW_STYLE_OVERRIDE_LABEL },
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
    { id: FOLLOW_STYLE_OVERRIDE_ID, name: FOLLOW_STYLE_OVERRIDE_LABEL },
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
  style: [
    { id: FOLLOW_STYLE_OVERRIDE_ID, name: FOLLOW_STYLE_OVERRIDE_LABEL },
    {
      id: 'cream',
      name: '奶油柔焦',
      prompt: '柔和通透自然漫射光与奶油暖调色调，保留真实皮肤肌理无塑料磨皮',
      asset: MEDIA_ASSETS.starmiroHomeKnit as number,
    },
    {
      id: 'porcelain',
      name: '冷白精修',
      prompt: '清透冷白高级人像影调，明暗过渡干净立体且细节锐利自然',
      asset: MEDIA_ASSETS.starmiroGalaVelvet as number,
    },
    {
      id: 'cool',
      name: '清冷氛围',
      prompt: '低饱和清冷电影色调，单侧自然光塑造深邃轮廓与微妙胶片颗粒',
      asset: MEDIA_ASSETS.starmiroVirtualCool as number,
    },
    {
      id: 'golden',
      name: '暖金逆光',
      prompt: '黄金时刻低角度暖金侧逆光，勾勒发丝轮廓光晕与胶片自然质感',
      asset: MEDIA_ASSETS.starmiroSunsetBeach as number,
    },
    {
      id: 'ink',
      name: '国风画意',
      prompt: '克制雅致的东方胶片质感，青灰与藕粉柔和对比营造中式留白意境',
      asset: MEDIA_ASSETS.starmiroChineseStyle as number,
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

export const RECHARGE_PACKS: RechargePackItem[] = [
  { id: 'p_starter', name: '首充尝鲜包', diamonds: 110, price: '¥19.9', sub: '约拍 3 条高清同款', tag: '限购 1 次' },
  { id: 'p_week', name: '日更吸粉周包', diamonds: 320, price: '¥68', sub: '约拍 9 条大片', tag: '' },
  { id: 'p_month', name: '人气主播月享包', diamonds: 1050, price: '¥198', sub: '约拍 30 条大片', tag: '赠 15%' },
  { id: 'p_guild', name: '公会共享星钻池', diamonds: 6000, price: '¥998', sub: '批量产出 170 条', tag: '赠 30%' },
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
      kind: 'self',
      name: '开播日常妆',
      shotsCount: 4,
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
        full: MEDIA_ASSETS.starmiroStreetOotd as number,
        side_full: MEDIA_ASSETS.starmiroGalaVelvet as number,
      },
    },
    {
      id: 'id_gala',
      kind: 'self',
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
      kind: 'self',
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
    {
      id: 'id_v_cool',
      kind: 'virtual',
      name: '清冷御姐',
      shotsCount: 1,
      has360: false,
      polishLevel: 'studio',
      polishLabel: '网感精修',
      makeupId: 'raw',
      makeupLabel: '清冷淡妆',
      previewAsset: MEDIA_ASSETS.starmiroVirtualCool as number,
      isDemo: true,
      shots: {},
    },
    {
      id: 'id_v_sweet',
      kind: 'virtual',
      name: '氧气甜妹',
      shotsCount: 1,
      has360: false,
      polishLevel: 'natural',
      polishLabel: '自然保真',
      makeupId: 'raw',
      makeupLabel: '日系清透',
      previewAsset: MEDIA_ASSETS.starmiroJpWindow as number,
      isDemo: true,
      shots: {},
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
    kind: 'character',
    status: 'succeeded',
    progress: 100,
    title: '双图建档形象',
    tier: 'normal',
    image_uri: MEDIA_ASSETS.preset01Sheet as number,
    multiview_status: 'none',
    input: {
      view_mode: 'dual_sheet',
      aspect_ratio: '16:9',
    },
    params: ['双图建档', '1K'],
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
