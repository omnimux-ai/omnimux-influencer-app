/**
 * DESIGN.md v3.0 Atelier Darkroom (高定影棚暗房) tokens for 星镜拍 Mobile App.
 * Strictly neutral darkroom grounds (zero purple/blue tint); anti-glare warm ivory primary CTAs;
 * soft studio rose (#F29BB5) is reserved <= 8% visible screen area for focus rings, modified tabs, and gem accents.
 */
export const COLORS = {
  bgApp: '#09090B',
  surfaceCard: '#141416',
  surfaceSoft: '#18181B',
  surfaceControl: '#1C1C20',
  surfaceElevated: '#24242A',
  surfaceMedia: '#0B0B0D',
  surfaceStudioGrey: '#B4B4B4',
  surfaceHistory: '#222222',
  surfaceInk: '#F8F7F4',
  surfaceInkHover: '#ECEAE5',
  textOnInk: '#0B0B0D',
  textOnInkMuted: 'rgba(11, 11, 13, 0.58)',

  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.72)',
  textMuted: 'rgba(255, 255, 255, 0.52)',
  textDisabled: 'rgba(255, 255, 255, 0.30)',

  borderLight: 'rgba(255, 255, 255, 0.10)',
  borderStrong: 'rgba(255, 255, 255, 0.18)',

  brand: '#F29BB5',
  brandLight: '#F8C4D4',
  brandGlow: 'rgba(242, 155, 181, 0.16)',
  textOnBrand: '#0B0B0D',
  brandRose: '#F29BB5',
  brandRoseBg: 'rgba(242, 155, 181, 0.16)',
  brandRoseBorder: 'rgba(242, 155, 181, 0.68)',

  surfaceTile: 'rgba(255, 255, 255, 0.08)',
  surfaceTileBorder: 'rgba(255, 255, 255, 0.11)',
  glassBar: 'rgba(18, 18, 22, 0.56)',
  floatingChrome: 'rgba(9, 9, 11, 0.84)',
  glassButton: 'rgba(255, 255, 255, 0.22)',
  glassBorder: 'rgba(255, 255, 255, 0.18)',
  retouchSurface: 'rgba(20, 20, 22, 0.84)',
  retouchChip: 'rgba(20, 20, 22, 0.76)',

  success: '#4ADE80',
  successBorder: 'rgba(74, 222, 128, 0.45)',
  successText: '#DCFCE7',
  warning: '#FBBF24',
  warningBorder: 'rgba(251, 191, 36, 0.48)',
  error: '#F87171',
  errorBorder: 'rgba(248, 113, 113, 0.50)',
  errorText: '#FECACA',
  progressTrackOnInk: 'rgba(11, 11, 13, 0.16)',
  progressTrackOnDark: 'rgba(255, 255, 255, 0.16)',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const RADII = {
  chip: 8,
  track: 10,
  card: 16,
  media: 20,
  input: 24,
  pill: 999,
} as const;

export const TOUCH_TARGET_MIN = 44;
