export type CharacterOverviewOrientation = 'portrait' | 'landscape';

export interface CharacterOverviewSizeInput {
  slotWidth: number;
  slotHeight: number;
  orientation: CharacterOverviewOrientation;
}

export interface CharacterOverviewSize {
  width: number;
  height: number;
}

export const CHARACTER_OVERVIEW_PORTRAIT_ASPECT = 3 / 4;
export const CHARACTER_OVERVIEW_LANDSCAPE_ASPECT = 304 / 130;

export const CHARACTER_OVERVIEW_PORTRAIT_MAX_HEIGHT = 260;
export const CHARACTER_OVERVIEW_PORTRAIT_MAX_WIDTH_RATIO = 0.64;

export const CHARACTER_OVERVIEW_LANDSCAPE_MAX_WIDTH = 358;
export const CHARACTER_OVERVIEW_LANDSCAPE_MAX_HEIGHT = Math.round(
  CHARACTER_OVERVIEW_LANDSCAPE_MAX_WIDTH / CHARACTER_OVERVIEW_LANDSCAPE_ASPECT,
);

// Clears top-left Upload pill (top 12 + height 44 + 8pt gap).
export const CHARACTER_OVERVIEW_PORTRAIT_TOP_CLEARANCE = 64;
// Clears 3-button right action rail (top 12 + 3*44 + 2*8 + 8pt gap).
export const CHARACTER_OVERVIEW_LANDSCAPE_TOP_CLEARANCE = 168;
// Clears bottom selectedBar (bottom 10 + minHeight 52 + 10pt gap).
export const CHARACTER_OVERVIEW_BOTTOM_CLEARANCE = 72;

/**
 * Computes an explicit overview preview card size strictly contained inside the
 * measured slot bounds, avoiding Yoga height/aspectRatio/maxWidth overflow cycles
 * across idle, multi-pick, and generating layouts.
 */
export function computeCharacterOverviewBoardSize({
  slotWidth,
  slotHeight,
  orientation,
}: CharacterOverviewSizeInput): CharacterOverviewSize {
  if (
    !Number.isFinite(slotWidth) ||
    !Number.isFinite(slotHeight) ||
    slotWidth <= 0 ||
    slotHeight <= 0
  ) {
    return { width: 0, height: 0 };
  }

  const aspect =
    orientation === 'portrait'
      ? CHARACTER_OVERVIEW_PORTRAIT_ASPECT
      : CHARACTER_OVERVIEW_LANDSCAPE_ASPECT;

  const maxWidth =
    orientation === 'portrait'
      ? Math.min(slotWidth, slotWidth * CHARACTER_OVERVIEW_PORTRAIT_MAX_WIDTH_RATIO)
      : Math.min(slotWidth, CHARACTER_OVERVIEW_LANDSCAPE_MAX_WIDTH);

  const maxHeight =
    orientation === 'portrait'
      ? Math.min(slotHeight, CHARACTER_OVERVIEW_PORTRAIT_MAX_HEIGHT)
      : Math.min(slotHeight, CHARACTER_OVERVIEW_LANDSCAPE_MAX_HEIGHT);

  let width = maxWidth;
  let height = width / aspect;

  if (height > maxHeight) {
    height = maxHeight;
    width = height * aspect;
  }

  const clampedWidth = Math.max(0, Math.min(Math.floor(width), Math.floor(slotWidth)));
  const clampedHeight = Math.max(0, Math.min(Math.floor(height), Math.floor(slotHeight)));
  return { width: clampedWidth, height: clampedHeight };
}
