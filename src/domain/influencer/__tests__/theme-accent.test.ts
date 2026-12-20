import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_THEME_ACCENT_ID,
  THEME_ACCENT_ORDER,
  THEME_ACCENT_PALETTES,
  blendHexOverSurface,
  computeContrastRatio,
  isThemeAccentId,
  parseStoredThemeAccent,
  resolveThemeAccentPalette,
} from '../theme-accent';

const BG_APP = '#09090B';
const SURFACE_CARD = '#131316';

describe('theme-accent domain invariants', () => {
  it('exposes exactly 4 ordered women-only atelier palettes starting with default', () => {
    expect(THEME_ACCENT_ORDER).toEqual([
      'studio-rose',
      'warm-peach',
      'champagne-gold',
      'pearl-sage',
    ]);
    expect(DEFAULT_THEME_ACCENT_ID).toBe('studio-rose');
    expect(THEME_ACCENT_ORDER[0]).toBe(DEFAULT_THEME_ACCENT_ID);
  });

  it('satisfies WCAG AAA (>= 7.0:1) for primary CTA and tonal container text across all palettes', () => {
    for (const id of THEME_ACCENT_ORDER) {
      const palette = THEME_ACCENT_PALETTES[id];
      const primaryBtnContrast = computeContrastRatio(palette.onPrimary, palette.primary);
      expect(primaryBtnContrast).toBeGreaterThanOrEqual(7.0);

      const containerBg = blendHexOverSurface(palette.primary, palette.containerAlpha, SURFACE_CARD);
      const containerTextContrast = computeContrastRatio(palette.onContainer, containerBg);
      expect(containerTextContrast).toBeGreaterThanOrEqual(7.0);

      expect(computeContrastRatio(palette.primary, BG_APP)).toBeGreaterThanOrEqual(4.5);
      expect(computeContrastRatio(palette.primary, SURFACE_CARD)).toBeGreaterThanOrEqual(4.5);

      const borderComposite = blendHexOverSurface(palette.primary, palette.borderAlpha, SURFACE_CARD);
      expect(computeContrastRatio(borderComposite, SURFACE_CARD)).toBeGreaterThanOrEqual(3.0);
    }
  });

  it('validates and falls back safely when resolving stored accent preferences', () => {
    expect(isThemeAccentId('warm-peach')).toBe(true);
    expect(isThemeAccentId('neon-purple')).toBe(false);
    expect(isThemeAccentId(null)).toBe(false);

    expect(resolveThemeAccentPalette('champagne-gold').id).toBe('champagne-gold');
    expect(resolveThemeAccentPalette('unknown').id).toBe(DEFAULT_THEME_ACCENT_ID);
    expect(resolveThemeAccentPalette(undefined).id).toBe(DEFAULT_THEME_ACCENT_ID);

    expect(parseStoredThemeAccent(null)).toBe(DEFAULT_THEME_ACCENT_ID);
    expect(parseStoredThemeAccent('')).toBe(DEFAULT_THEME_ACCENT_ID);
    expect(parseStoredThemeAccent('{broken-json')).toBe(DEFAULT_THEME_ACCENT_ID);
    expect(parseStoredThemeAccent(JSON.stringify({ accentId: 'unknown' }))).toBe(
      DEFAULT_THEME_ACCENT_ID,
    );
    expect(parseStoredThemeAccent(JSON.stringify({ accentId: 'pearl-sage' }))).toBe('pearl-sage');
    expect(parseStoredThemeAccent('warm-peach')).toBe('warm-peach');
  });
});
