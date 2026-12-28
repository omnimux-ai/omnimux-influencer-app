import type { AppLocale } from './app-edition';
import type { StyleDimensionId } from './types';

const STYLE_DIM_LABELS_ZH: Readonly<Record<StyleDimensionId, string>> = {
  outfit: '服装',
  hair: '发型',
  accessory: '配饰',
  scene: '场景',
};

const STYLE_DIM_LABELS_EN: Readonly<Record<StyleDimensionId, string>> = {
  outfit: 'Outfit',
  hair: 'Hair',
  accessory: 'Extras',
  scene: 'Scene',
};

export function getStyleDimLabel(id: StyleDimensionId, locale: AppLocale = 'zh-CN'): string {
  return locale === 'en' ? STYLE_DIM_LABELS_EN[id] : STYLE_DIM_LABELS_ZH[id];
}

const MOCK_TEMPLATE_TITLES_EN: Readonly<Record<string, string>> = {
  tpl_gala: 'Velvet Evening Lookback',
  tpl_knit: 'Soft Knit Hand Dance',
  tpl_kpop: 'K-Pop Stage Beat',
  tpl_beach: 'Sunset Beach Stroll',
  vt_gala: 'Velvet Evening Lookback',
  vt_knit: 'Soft Knit Hand Dance',
  vt_kpop: 'K-Pop Stage Beat',
  vt_beach: 'Sunset Beach Stroll',
  vt_cn: 'Modern Silk Lookback',
  vt_street: 'Relaxed Street OOTD',
  vt_hk: 'Retro Film Jazz Groove',
  vt_y2k: 'Sweet Spicy Y2K Beat',
  vt_quiet: 'Quiet Luxury Knit Test',
  vt_cafe: 'Warm Cafe Afternoon',
};

const MOCK_TEMPLATE_TITLE_BY_ZH: Readonly<Record<string, string>> = {
  财阀千金晚宴回眸: 'Velvet Evening Lookback',
  纯欲针织手势舞: 'Soft Knit Hand Dance',
  韩系女团卡点热舞: 'K-Pop Stage Beat',
  落日海岛吊带漫步: 'Sunset Beach Stroll',
  清冷新中式回眸: 'Modern Silk Lookback',
  松弛街拍穿搭秀: 'Relaxed Street OOTD',
  港风胶片微醺爵士: 'Retro Film Jazz Groove',
  街头甜酷辣妹卡点: 'Sweet Spicy Y2K Beat',
  静奢针织日常测款: 'Quiet Luxury Knit Test',
  咖啡馆午后日常随拍: 'Warm Cafe Afternoon',
};

export function localizeTemplateTitle(
  id: string | undefined,
  fallbackTitle: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackTitle;
  if (id && MOCK_TEMPLATE_TITLES_EN[id]) {
    return MOCK_TEMPLATE_TITLES_EN[id];
  }
  return MOCK_TEMPLATE_TITLE_BY_ZH[fallbackTitle] ?? fallbackTitle;
}

const MOCK_IDENTITY_NAMES_EN: Readonly<Record<string, string>> = {
  默认形象: 'Default Look',
  开播日常妆: 'Daily Stream Look',
  专属形象: 'My Look',
  定制妆造形象: 'Styled Look',
  原生日常妆: 'Natural Daily Look',
  纯欲开播妆: 'Soft Glow Stream Look',
  晚宴千金妆: 'Evening Gala Look',
  女团打歌妆: 'K-Pop Stage Look',
  清冷国风妆: 'Modern Silk Look',
  落日海岛妆: 'Sunset Beach Look',
};

export function localizeIdentityName(
  _id: string | undefined,
  fallbackName: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale !== 'en') return fallbackName;
  return MOCK_IDENTITY_NAMES_EN[fallbackName] ?? fallbackName;
}

const MOCK_TASK_TITLES_EN: Readonly<Record<string, string>> = {
  爆款成片: 'Video Remake',
  专属形象: 'Signature Look',
  形象妆造: 'Look Styling',
  'AI 修图': 'AI Retouch',
  元素提取: 'Style Extract',
  '360° 定妆图': '360° Studio View',
  '开播日常妆 360°': 'Daily Stream Look 360°',
  '开播日常 三视图': 'Daily Stream 3-View',
  财阀千金晚宴: 'Velvet Evening Gala',
  韩系女团打歌: 'K-Pop Stage Beat',
  超清视频: 'HD Video',
  超清图片: 'HD Image',
  ...MOCK_TEMPLATE_TITLE_BY_ZH,
};

export function localizeTaskTitle(title: string, locale: AppLocale = 'zh-CN'): string {
  if (locale !== 'en') return title;
  return MOCK_TASK_TITLES_EN[title] ?? title;
}
