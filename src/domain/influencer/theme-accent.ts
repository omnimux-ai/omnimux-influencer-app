import type { AppLocale } from './app-edition';

export type ThemeAccentId = 'studio-rose' | 'warm-peach' | 'champagne-gold' | 'pearl-sage';

export const DEFAULT_THEME_ACCENT_ID: ThemeAccentId = 'studio-rose';

export const THEME_ACCENT_STORAGE_KEY = 'starmiro_theme_accent_v1';

export interface ThemeAccentPalette {
  id: ThemeAccentId;
  label: string;
  swatch: string;
  primary: string;
  onPrimary: string;
  light: string;
  container: string;
  containerAlpha: number;
  onContainer: string;
  border: string;
  borderAlpha: number;
  glow: string;
}

export const THEME_ACCENT_ORDER: readonly ThemeAccentId[] = [
  'studio-rose',
  'warm-peach',
  'champagne-gold',
  'pearl-sage',
];

export const THEME_ACCENT_PALETTES: Record<ThemeAccentId, ThemeAccentPalette> = {
  'studio-rose': {
    id: 'studio-rose',
    label: '柔雾玫瑰',
    swatch: '#F29BB5',
    primary: '#F29BB5',
    onPrimary: '#1A0B11',
    light: '#F8C4D4',
    container: 'rgba(242, 155, 181, 0.18)',
    containerAlpha: 0.18,
    onContainer: '#FFD6E2',
    border: 'rgba(242, 155, 181, 0.68)',
    borderAlpha: 0.68,
    glow: 'rgba(242, 155, 181, 0.22)',
  },
  'warm-peach': {
    id: 'warm-peach',
    label: '暖桃珊瑚',
    swatch: '#F5A98E',
    primary: '#F5A98E',
    onPrimary: '#1A0E0A',
    light: '#FCD0BF',
    container: 'rgba(245, 169, 142, 0.18)',
    containerAlpha: 0.18,
    onContainer: '#FFE0D4',
    border: 'rgba(245, 169, 142, 0.68)',
    borderAlpha: 0.68,
    glow: 'rgba(245, 169, 142, 0.22)',
  },
  'champagne-gold': {
    id: 'champagne-gold',
    label: '香槟流金',
    swatch: '#E6C79C',
    primary: '#E6C79C',
    onPrimary: '#17120A',
    light: '#F2DFC2',
    container: 'rgba(230, 199, 156, 0.18)',
    containerAlpha: 0.18,
    onContainer: '#F7E7CE',
    border: 'rgba(230, 199, 156, 0.68)',
    borderAlpha: 0.68,
    glow: 'rgba(230, 199, 156, 0.20)',
  },
  'pearl-sage': {
    id: 'pearl-sage',
    label: '雾青珠光',
    swatch: '#9ED9C5',
    primary: '#9ED9C5',
    onPrimary: '#091712',
    light: '#C6EDE0',
    container: 'rgba(158, 217, 197, 0.18)',
    containerAlpha: 0.18,
    onContainer: '#D4F5E9',
    border: 'rgba(158, 217, 197, 0.68)',
    borderAlpha: 0.68,
    glow: 'rgba(158, 217, 197, 0.20)',
  },
};

export function isThemeAccentId(value: unknown): value is ThemeAccentId {
  return typeof value === 'string' && value in THEME_ACCENT_PALETTES;
}

export function getThemeAccentLabel(id: ThemeAccentId, locale: AppLocale = 'zh-CN'): string {
  if (locale === 'en') {
    switch (id) {
      case 'studio-rose':
        return 'Studio Rose';
      case 'warm-peach':
        return 'Warm Peach';
      case 'champagne-gold':
        return 'Champagne Gold';
      case 'pearl-sage':
        return 'Pearl Sage';
    }
  }
  return THEME_ACCENT_PALETTES[id].label;
}

export function resolveThemeAccentPalette(id?: string | null): ThemeAccentPalette {
  if (isThemeAccentId(id)) {
    return THEME_ACCENT_PALETTES[id];
  }
  return THEME_ACCENT_PALETTES[DEFAULT_THEME_ACCENT_ID];
}

export function parseStoredThemeAccent(raw: string | null | undefined): ThemeAccentId {
  if (!raw) return DEFAULT_THEME_ACCENT_ID;
  try {
    const parsed = JSON.parse(raw) as { accentId?: unknown } | string;
    if (typeof parsed === 'string') {
      return isThemeAccentId(parsed) ? parsed : DEFAULT_THEME_ACCENT_ID;
    }
    if (parsed && typeof parsed === 'object' && isThemeAccentId(parsed.accentId)) {
      return parsed.accentId;
    }
    return DEFAULT_THEME_ACCENT_ID;
  } catch {
    return isThemeAccentId(raw.trim()) ? (raw.trim() as ThemeAccentId) : DEFAULT_THEME_ACCENT_ID;
  }
}

function parseHexChannels(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Expected 6-digit hex color, got "${hex}"`);
  }
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const channels = parseHexChannels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/**
 * Composites an opaque hex foreground over an opaque hex background using standard sRGB alpha blending.
 */
export function blendHexOverSurface(fgHex: string, alpha: number, bgHex: string): string {
  const fg = parseHexChannels(fgHex);
  const bg = parseHexChannels(bgHex);
  const a = Math.max(0, Math.min(1, alpha));
  const out = [0, 1, 2].map((i) => Math.round(fg[i] * a + bg[i] * (1 - a)));
  return `#${out.map((n) => n.toString(16).padStart(2, '0').toUpperCase()).join('')}`;
}

/**
 * Computes WCAG 2.1 contrast ratio between two opaque 6-digit hex colors.
 */
export function computeContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
