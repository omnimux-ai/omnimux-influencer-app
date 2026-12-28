import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * DESIGN.md v4.0 Atelier Glass & Tonal Motion tokens for 星镜拍 Mobile App.
 * Strictly neutral darkroom grounds preserve female skin-tone and garment color accuracy;
 * dynamic soft tonal accents are resolved via `useThemeAccent()` and `theme-accent.ts`.
 */
export const COLORS = {
  bgApp: '#09090B',
  surfaceCard: '#131316',
  surfaceSoft: '#18181C',
  surfaceControl: '#1E1E24',
  surfaceElevated: '#24242A',
  surfaceMedia: '#0B0B0D',
  surfaceStudioGrey: '#B4B4B4',
  surfaceHistory: '#24242A',
  surfaceInk: '#F8F7F4',
  surfaceInkHover: '#ECEAE5',
  textOnInk: '#0B0B0D',
  textOnInkMuted: 'rgba(11, 11, 13, 0.58)',

  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.72)',
  textMuted: 'rgba(255, 255, 255, 0.56)',
  textDisabled: 'rgba(255, 255, 255, 0.30)',

  borderLight: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',
  mediaEdge: 'rgba(255, 255, 255, 0.10)',
  mediaDim: 'rgba(9, 9, 11, 0.44)',
  mediaOverlayDim: 'rgba(9, 9, 11, 0.76)',
  mediaScrim: '#09090B',
  pureBlack: '#000000',
  backdropDim: 'rgba(0, 0, 0, 0.68)',
  backdropFullWeb: '#050507',
  grabber: 'rgba(255, 255, 255, 0.24)',

  // Legacy static studio-rose fallbacks kept while screens migrate to `useThemeAccent()`.
  brand: '#F29BB5',
  brandLight: '#F8C4D4',
  brandGlow: 'rgba(242, 155, 181, 0.22)',
  textOnBrand: '#1A0B11',
  brandRose: '#F29BB5',
  brandRoseBg: 'rgba(242, 155, 181, 0.18)',
  brandRoseBorder: 'rgba(242, 155, 181, 0.68)',

  surfaceTile: 'rgba(255, 255, 255, 0.08)',
  surfaceTileBorder: 'rgba(255, 255, 255, 0.11)',
  glassBar: 'rgba(14, 14, 18, 0.56)',
  floatingChrome: 'rgba(9, 9, 11, 0.84)',
  glassButton: 'rgba(255, 255, 255, 0.22)',
  glassBorder: 'rgba(255, 255, 255, 0.18)',
  headerFallback: 'rgba(12, 12, 16, 0.94)',
  toastFallback: 'rgba(22, 22, 26, 0.95)',
  sheetFallback: 'rgba(19, 19, 22, 0.96)',
  retouchSurface: 'rgba(20, 20, 24, 0.84)',
  retouchChip: 'rgba(20, 20, 24, 0.76)',

  success: '#4ADE80',
  successBg: 'rgba(74, 222, 128, 0.16)',
  successBorder: 'rgba(74, 222, 128, 0.45)',
  successText: '#DCFCE7',
  warning: '#FBBF24',
  warningBorder: 'rgba(251, 191, 36, 0.48)',
  error: '#F87171',
  errorBg: 'rgba(248, 113, 113, 0.16)',
  errorBorder: 'rgba(248, 113, 113, 0.50)',
  errorText: '#FECACA',
  progressTrackOnInk: 'rgba(11, 11, 13, 0.16)',
  progressTrackOnDark: 'rgba(255, 255, 255, 0.16)',
  textShadow: 'rgba(0, 0, 0, 0.60)',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  section: 28,
} as const;

export const RADII = {
  none: 0,
  xs: 8,
  chip: 8,
  sm: 12,
  track: 12,
  card: 18,
  media: 22,
  input: 24,
  sheet: 28,
  pill: 999,
} as const;

/**
 * Apple continuous-curvature squircle modifier for non-pill structural containers.
 */
export const SQUIRCLE: ViewStyle = Platform.OS === 'ios' ? { borderCurve: 'continuous' } : {};

export const TYPOGRAPHY: Record<
  | 'displayKpi'
  | 'titleHero'
  | 'titlePage'
  | 'titleSection'
  | 'cardTitle'
  | 'body'
  | 'label'
  | 'caption'
  | 'micro',
  TextStyle
> = {
  displayKpi: {
    fontSize: 32,
    fontWeight: '700',
    lineHeight: 36,
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  titleHero: {
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 27,
    letterSpacing: -0.35,
  },
  titlePage: {
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  titleSection: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 21,
    letterSpacing: -0.15,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  body: {
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 22,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 18,
  },
  caption: {
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 18,
  },
  micro: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
};

export const MOTION_SPRINGS = {
  tactile: {
    damping: 22,
    stiffness: 420,
    mass: 0.8,
    useNativeDriver: true,
  },
  morph: {
    damping: 26,
    stiffness: 320,
    mass: 0.9,
    useNativeDriver: true,
  },
  sheet: {
    damping: 28,
    stiffness: 280,
    mass: 0.95,
    useNativeDriver: true,
  },
  toast: {
    damping: 24,
    stiffness: 340,
    mass: 0.85,
    useNativeDriver: true,
  },
} as const;

export const MATERIALS = {
  chrome: {
    liquidGlassStyle: 'regular' as const,
    blurIntensity: 48,
    tintOverlay: 'rgba(14, 14, 18, 0.56)',
    glassTint: 'rgba(14, 14, 18, 0.42)',
    webBackdrop: 'saturate(180%) blur(20px)',
    webTint: 'rgba(14, 14, 18, 0.72)',
    solidFallback: COLORS.headerFallback,
  },
  floating: {
    liquidGlassStyle: 'regular' as const,
    blurIntensity: 42,
    tintOverlay: 'rgba(22, 22, 26, 0.62)',
    glassTint: 'rgba(22, 22, 26, 0.46)',
    webBackdrop: 'saturate(180%) blur(20px)',
    webTint: 'rgba(22, 22, 26, 0.78)',
    solidFallback: COLORS.toastFallback,
  },
  clear: {
    liquidGlassStyle: 'clear' as const,
    blurIntensity: 28,
    tintOverlay: COLORS.mediaDim,
    glassTint: 'rgba(9, 9, 11, 0.34)',
    webBackdrop: 'saturate(180%) blur(16px)',
    webTint: 'rgba(14, 14, 16, 0.58)',
    solidFallback: 'rgba(14, 14, 16, 0.88)',
  },
} as const;

export type GlassMaterialVariant = keyof typeof MATERIALS;

export const SHARE_APP_TONES = {
  wechat: {
    bg: 'rgba(74, 222, 128, 0.14)',
    fg: '#86EFAC',
  },
  xiaohongshu: {
    bg: 'rgba(248, 113, 113, 0.14)',
    fg: '#FCA5A5',
  },
  douyin: {
    bg: 'rgba(255, 255, 255, 0.10)',
    fg: '#FFFFFF',
  },
  qq: {
    bg: 'rgba(96, 165, 250, 0.14)',
    fg: '#93C5FD',
  },
  feishu: {
    bg: 'rgba(45, 212, 191, 0.14)',
    fg: '#99F6E4',
  },
  tiktok: {
    bg: 'rgba(255, 255, 255, 0.10)',
    fg: '#FFFFFF',
  },
  instagram: {
    bg: 'rgba(244, 114, 182, 0.16)',
    fg: '#F9A8D4',
  },
  whatsapp: {
    bg: 'rgba(74, 222, 128, 0.14)',
    fg: '#86EFAC',
  },
  x: {
    bg: 'rgba(255, 255, 255, 0.10)',
    fg: '#FFFFFF',
  },
  system: {
    bg: COLORS.surfaceControl,
    fg: COLORS.textPrimary,
  },
} as const;

export const GOOGLE_LOGO_COLORS = {
  blue: '#4285F4',
  green: '#34A853',
  yellow: '#FBBC05',
  red: '#EA4335',
} as const;

export const AUTH_PROVIDER_TONES = {
  apple: {
    bg: '#FFFFFF',
    fg: '#000000',
  },
  google: {
    bg: '#FFFFFF',
    fg: '#1F1F1F',
  },
  wechat: {
    bg: COLORS.surfaceControl,
    fg: '#07C160',
  },
  browser: {
    bg: COLORS.surfaceControl,
    fg: COLORS.textPrimary,
  },
} as const;

export const TOUCH_TARGET_MIN = 44;
