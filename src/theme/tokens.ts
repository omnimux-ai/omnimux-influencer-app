/**
 * DESIGN.md v2.3.0 Neutral Dark Studio tokens for OmniMux Influencer Mobile App.
 * Strictly neutral dark greys (no blue tint); primary CTAs stay monochrome ink/paper;
 * Electric Violet (#7961F2 / #9A88FA) is reserved for AI state, selection/lock, and Turn-to-motion.
 */
export const COLORS = {
  bgApp: '#09090B',
  surfaceCard: '#141416',
  surfaceSoft: '#18181B',
  surfaceMedia: '#080C14',
  surfaceHistory: '#222222',
  surfaceInk: '#FFFFFF',
  surfaceInkHover: '#F0F0F2',
  textOnInk: '#0C0F17',

  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.72)',
  textMuted: 'rgba(255, 255, 255, 0.52)',
  textDisabled: 'rgba(255, 255, 255, 0.30)',

  borderLight: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',

  brand: '#7961F2',
  brandLight: '#9A88FA',
  brandGlow: 'rgba(121, 97, 242, 0.22)',
  brandRose: '#F4A2B8',
  brandRoseBg: 'rgba(244, 162, 184, 0.16)',
  brandRoseBorder: 'rgba(244, 162, 184, 0.42)',

  surfaceTile: 'rgba(255, 255, 255, 0.08)',
  surfaceTileBorder: 'rgba(255, 255, 255, 0.11)',
  glassBar: 'rgba(18, 20, 26, 0.56)',
  glassButton: 'rgba(255, 255, 255, 0.22)',
  glassBorder: 'rgba(255, 255, 255, 0.18)',

  success: '#4ADE80',
  warning: '#FBBF24',
  error: '#F87171',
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
