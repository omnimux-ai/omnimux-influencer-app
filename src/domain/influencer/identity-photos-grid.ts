export const PHOTO_GRID_COLUMNS = 3;
export const PHOTO_GRID_GAP = 2;
export const PHOTO_GRID_ASPECT_RATIO = 3 / 4;

export const GALLERY_PAGE_GAP = 24;
export const GALLERY_SWIPE_DISTANCE_RATIO = 0.22;
export const GALLERY_SWIPE_VELOCITY_THRESHOLD = 520;
export const GALLERY_EDGE_RUBBER_FACTOR = 0.3;

export const SCRUBBER_INACTIVE_WIDTH = 22;
export const SCRUBBER_ACTIVE_WIDTH = 34;
export const SCRUBBER_INACTIVE_HEIGHT = 34;
export const SCRUBBER_ACTIVE_HEIGHT = 40;
export const SCRUBBER_GAP = 2;
export const SCRUBBER_ACTIVE_GAP = 6;
export const SCRUBBER_STEP = SCRUBBER_INACTIVE_WIDTH + SCRUBBER_GAP;
export const SCRUBBER_ACTIVE_SLOT = SCRUBBER_ACTIVE_WIDTH + SCRUBBER_ACTIVE_GAP * 2;

export interface IdentityPhotoGridMetrics {
  columns: number;
  gap: number;
  tileWidth: number;
  tileHeight: number;
}

/**
 * Computes edge-to-edge 3-column portrait grid tile dimensions with exact gap budgeting
 * so uniform rows fill the viewport width cleanly without right-edge slivers.
 */
export function computeIdentityPhotoGridMetrics(input: {
  windowWidth: number;
}): IdentityPhotoGridMetrics {
  const safeWidth = Math.max(
    320,
    Number.isFinite(input.windowWidth) ? input.windowWidth : 390,
  );
  const columns = PHOTO_GRID_COLUMNS;
  const gap = PHOTO_GRID_GAP;
  const tileWidth = (safeWidth - gap * (columns - 1)) / columns;
  const tileHeight = Math.round(tileWidth / PHOTO_GRID_ASPECT_RATIO);

  return {
    columns,
    gap,
    tileWidth,
    tileHeight,
  };
}

/**
 * Locks a single-finger drag at resting zoom into horizontal gallery paging
 * when horizontal intent clearly exceeds vertical pull-to-dismiss motion.
 */
export function shouldStartGalleryHorizontalSwipe(params: {
  scale: number;
  maxPanX: number;
  translationX: number;
  translationY: number;
}): boolean {
  if (
    !Number.isFinite(params.scale) ||
    !Number.isFinite(params.maxPanX) ||
    !Number.isFinite(params.translationX) ||
    !Number.isFinite(params.translationY)
  ) {
    return false;
  }
  return (
    params.scale <= 1.02 &&
    params.maxPanX <= 1 &&
    Math.abs(params.translationX) > 8 &&
    Math.abs(params.translationX) >= Math.abs(params.translationY) * 1.1
  );
}

/**
 * Applies soft rubber-band resistance when dragging past the first or last gallery photo.
 */
export function computeGalleryDragOffset(params: {
  translationX: number;
  activeIndex: number;
  itemCount: number;
}): number {
  if (!Number.isFinite(params.translationX) || params.itemCount <= 1) {
    return 0;
  }
  if (params.activeIndex <= 0 && params.translationX > 0) {
    return params.translationX * GALLERY_EDGE_RUBBER_FACTOR;
  }
  if (params.activeIndex >= params.itemCount - 1 && params.translationX < 0) {
    return params.translationX * GALLERY_EDGE_RUBBER_FACTOR;
  }
  return params.translationX;
}

/**
 * Decides whether releasing a horizontal gallery drag advances, rewinds, or stays put.
 */
export function resolveGallerySwipeDecision(params: {
  translationX: number;
  velocityX: number;
  viewportWidth: number;
  activeIndex: number;
  itemCount: number;
}): 'prev' | 'next' | 'stay' {
  if (
    params.itemCount <= 1 ||
    !Number.isFinite(params.translationX) ||
    !Number.isFinite(params.velocityX) ||
    !Number.isFinite(params.viewportWidth) ||
    params.viewportWidth <= 0
  ) {
    return 'stay';
  }
  const threshold = Math.max(40, params.viewportWidth * GALLERY_SWIPE_DISTANCE_RATIO);
  if (
    params.translationX > threshold ||
    (params.translationX > 18 && params.velocityX > GALLERY_SWIPE_VELOCITY_THRESHOLD)
  ) {
    return params.activeIndex > 0 ? 'prev' : 'stay';
  }
  if (
    params.translationX < -threshold ||
    (params.translationX < -18 && params.velocityX < -GALLERY_SWIPE_VELOCITY_THRESHOLD)
  ) {
    return params.activeIndex < params.itemCount - 1 ? 'next' : 'stay';
  }
  return 'stay';
}

/**
 * Maps a centered filmstrip horizontal scroll offset onto a clamped photo index.
 */
export function resolveScrubberIndexFromOffset(
  scrollX: number,
  step: number,
  count: number,
): number {
  if (count <= 1 || !Number.isFinite(step) || step <= 0 || !Number.isFinite(scrollX)) {
    return 0;
  }
  const raw = Math.round(scrollX / step);
  return Math.max(0, Math.min(count - 1, raw));
}

/**
 * Computes the horizontal scroll offset that centers the given filmstrip slice.
 */
export function computeScrubberOffsetForIndex(
  index: number,
  step: number,
  count: number,
): number {
  if (count <= 1 || !Number.isFinite(step) || step <= 0 || !Number.isFinite(index)) {
    return 0;
  }
  const clamped = Math.max(0, Math.min(count - 1, Math.round(index)));
  return clamped * step;
}
