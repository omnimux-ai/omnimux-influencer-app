export const HERO_BASE_HEIGHT = 304;
export const HERO_COMPACT_HEIGHT = 264;

const COMPACT_WINDOW_HEIGHT_THRESHOLD = 760;
const BASE_SAFE_TOP = 20;
const MAX_SAFE_TOP_EXTRA = 36;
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
 * Computes responsive hero height that compensates for Dynamic Island / notch
 * top insets on tall phones while keeping compact screens at 264pt so actions
 * and reference templates appear cleanly on the opening viewport.
 */
export function resolveHeroHeight(insetsTop: number, windowHeight?: number): number {
  if (
    typeof windowHeight === 'number' &&
    Number.isFinite(windowHeight) &&
    windowHeight > 0 &&
    windowHeight < COMPACT_WINDOW_HEIGHT_THRESHOLD
  ) {
    return HERO_COMPACT_HEIGHT;
  }

  const safeTop = Number.isFinite(insetsTop) ? insetsTop : 0;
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
