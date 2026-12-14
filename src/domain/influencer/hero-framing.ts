export const HERO_BASE_HEIGHT = 285;
export const HERO_BODY_OVERLAP = 32;

const HERO_VISIBLE_RATIO = 1 / 3;
const HERO_MIN_HEIGHT = 256;
const HERO_MAX_HEIGHT = 360;
const MIN_PORTRAIT_CLEARANCE_BELOW_SAFE_TOP = 170;
const BASE_SAFE_TOP = 20;
const MAX_SAFE_TOP_EXTRA = 42;
const TALL_PORTRAIT_MIN_RATIO = 1.55;
const STANDARD_PORTRAIT_MIN_RATIO = 1.15;

export interface HeroFramingSource {
  width?: number;
  height?: number;
  remoteVideoUrl?: string;
}

export interface HeroContentPosition {
  top: `${number}%`;
  left: '50%';
}

/**
 * Computes responsive hero height so the visible top showcase occupies ~1/3
 * of the viewport height above the overlapping body (`HERO_BODY_OVERLAP`) while
 * preserving safe navbar clearance for portrait framing.
 */
export function resolveHeroHeight(insetsTop: number, windowHeight?: number): number {
  const safeTop = Number.isFinite(insetsTop) ? Math.max(insetsTop, 0) : 0;

  if (
    typeof windowHeight === 'number' &&
    Number.isFinite(windowHeight) &&
    windowHeight > 0
  ) {
    const targetVisible = Math.round(windowHeight * HERO_VISIBLE_RATIO);
    const minSafeVisible = Math.max(
      Math.round(safeTop) + MIN_PORTRAIT_CLEARANCE_BELOW_SAFE_TOP,
      HERO_MIN_HEIGHT - HERO_BODY_OVERLAP,
    );
    const rawHeight = Math.max(targetVisible, minSafeVisible) + HERO_BODY_OVERLAP;
    return Math.min(Math.max(rawHeight, HERO_MIN_HEIGHT), HERO_MAX_HEIGHT);
  }

  const safeTopExtra = Math.min(
    Math.max(Math.round(safeTop) - BASE_SAFE_TOP, 0),
    MAX_SAFE_TOP_EXTRA,
  );
  return HERO_BASE_HEIGHT + safeTopExtra;
}

/**
 * Selects vertical `contentPosition` for hero `contentFit="cover"` framing:
 * - Tall vertical videos (9:16, h/w >= 1.55) shift upward (`top: '26%'`) to crop
 *   excess ceiling/headroom and place faces cleanly in the clear hero window.
 * - Close-up 3:4 portraits (1.15 <= h/w < 1.55) stay near the top (`top: '4%'`)
 *   so eyes remain below the floating navbar.
 * - Square or landscape media centers vertically (`top: '50%'`).
 */
export function resolveHeroContentPosition(
  source: HeroFramingSource | null | undefined,
): HeroContentPosition {
  const width = source?.width;
  const height = source?.height;

  if (
    typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0
  ) {
    const ratio = height / width;
    if (ratio >= TALL_PORTRAIT_MIN_RATIO) {
      return { top: '26%', left: '50%' };
    }
    if (ratio >= STANDARD_PORTRAIT_MIN_RATIO) {
      return { top: '4%', left: '50%' };
    }
    return { top: '50%', left: '50%' };
  }

  const hasRemoteVideo =
    typeof source?.remoteVideoUrl === 'string' && source.remoteVideoUrl.trim().length > 0;
  return hasRemoteVideo ? { top: '26%', left: '50%' } : { top: '4%', left: '50%' };
}
