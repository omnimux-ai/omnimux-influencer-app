export interface GradientScrimStop {
  offset: string;
  color: string;
  opacity: number;
}

const MAX_GRADIENT_CSS_CACHE = 64;
const gradientCssCache = new Map<string, string>();

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function parseColorRgbAndAlpha(rawColor: string): { r: number; g: number; b: number; a: number } | null {
  const color = rawColor.trim();
  if (!color) return null;

  if (color.startsWith('#')) {
    const hex = color.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || Number.isNaN(a)) return null;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || Number.isNaN(a)) return null;
      return { r, g, b, a };
    }
    return null;
  }

  const rgbMatch = color.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([\d.]+))?\s*\)$/i,
  );
  if (rgbMatch) {
    const r = Math.min(255, Math.max(0, Number(rgbMatch[1])));
    const g = Math.min(255, Math.max(0, Number(rgbMatch[2])));
    const b = Math.min(255, Math.max(0, Number(rgbMatch[3])));
    const a = rgbMatch[4] !== undefined ? clampUnit(Number(rgbMatch[4])) : 1;
    return { r, g, b, a };
  }

  return null;
}

function formatAlpha(alpha: number): string {
  const clamped = clampUnit(alpha);
  if (clamped === 0) return '0';
  if (clamped === 1) return '1';
  return clamped.toFixed(4).replace(/\.?0+$/, '');
}

/**
 * Compiles gradient scrim stops into a CSS `linear-gradient(...)` string supported
 * natively by React Native 0.88 Fabric (`CAGradientLayer`, zero backing bitmap)
 * and Web CSS.
 */
export function compileGradientScrimCss(
  stops: readonly GradientScrimStop[],
  direction: 'vertical' | 'horizontal' = 'vertical',
): string {
  if (stops.length === 0) return '';

  let cacheKey = direction === 'horizontal' ? 'h|' : 'v|';
  for (let i = 0; i < stops.length; i += 1) {
    const s = stops[i];
    cacheKey += `${s.offset}:${s.color}:${s.opacity};`;
  }

  const cached = gradientCssCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const dirToken = direction === 'horizontal' ? 'to right' : 'to bottom';
  const compiledStops: string[] = [];
  for (let i = 0; i < stops.length; i += 1) {
    const stop = stops[i];
    const parsed = parseColorRgbAndAlpha(stop.color);
    const offset = stop.offset.trim();
    if (!parsed) {
      compiledStops.push(`${stop.color} ${offset}`);
      continue;
    }
    const alpha = formatAlpha(parsed.a * clampUnit(stop.opacity));
    compiledStops.push(`rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${alpha}) ${offset}`);
  }

  // RN's native linear-gradient expects at least two color stops.
  if (compiledStops.length === 1) {
    compiledStops.push(compiledStops[0]);
  }

  const result = `linear-gradient(${dirToken}, ${compiledStops.join(', ')})`;
  if (gradientCssCache.size >= MAX_GRADIENT_CSS_CACHE) {
    const oldest = gradientCssCache.keys().next().value;
    if (oldest !== undefined) gradientCssCache.delete(oldest);
  }
  gradientCssCache.set(cacheKey, result);
  return result;
}
