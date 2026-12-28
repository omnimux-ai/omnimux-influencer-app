export const THUMB_ITEM_WIDTH = 44;
export const THUMB_ITEM_HEIGHT = 58;
export const THUMB_ITEM_GAP = 8;

export interface IdentityStageMetrics {
  cardWidth: number;
  cardHeight: number;
  cardGap: number;
  snapInterval: number;
  sideInset: number;
}

/**
 * Computes responsive centered horizontal lookbook stage dimensions across
 * 375-430pt mobile viewports while preserving neighboring card peeks and
 * keeping header, title row, thumbnail rail, and bottom action bar unclipped.
 */
export function computeIdentityStageMetrics(input: {
  windowWidth: number;
  windowHeight: number;
  topInset: number;
  bottomInset: number;
}): IdentityStageMetrics {
  const safeWidth = Math.max(
    320,
    Number.isFinite(input.windowWidth) ? input.windowWidth : 390,
  );
  const safeHeight = Math.max(
    560,
    Number.isFinite(input.windowHeight) ? input.windowHeight : 844,
  );
  const safeTop = Number.isFinite(input.topInset) ? Math.max(0, input.topInset) : 0;
  const safeBottom = Number.isFinite(input.bottomInset) ? Math.max(0, input.bottomInset) : 0;

  const cardGap = 10;
  const cardWidth = Math.min(Math.round(safeWidth - 76), 348);
  const snapInterval = cardWidth + cardGap;
  const sideInset = Math.max(20, Math.round((safeWidth - cardWidth) / 2));

  // Header (~56) + title row (~56) + thumbnail rail (~74) + bottom action bar (~76) + breathing room (~32)
  const chromeReserved = safeTop + 56 + 56 + 74 + safeBottom + 76 + 32;
  const availableHeight = safeHeight - chromeReserved;
  const idealHeight = Math.round(cardWidth * (4 / 3));
  const cardHeight = Math.max(240, Math.min(idealHeight, availableHeight));

  return {
    cardWidth,
    cardHeight,
    cardGap,
    snapInterval,
    sideInset,
  };
}

/**
 * Resolves the active stage index preferring `preferredId` when present in `ids`,
 * falling back to a clamped index within `[0, ids.length - 1]`.
 */
export function resolveIdentityStageIndex(
  ids: readonly string[],
  preferredId: string | null | undefined,
  fallbackIndex = 0,
): number {
  if (ids.length === 0) return 0;
  if (preferredId) {
    const matched = ids.indexOf(preferredId);
    if (matched >= 0) return matched;
  }
  if (!Number.isFinite(fallbackIndex)) return 0;
  return Math.max(0, Math.min(ids.length - 1, Math.round(fallbackIndex)));
}

/**
 * Maps a horizontal scroll offset onto the nearest snapped stage card index.
 */
export function resolveSnappedStageIndex(
  scrollX: number,
  snapInterval: number,
  count: number,
): number {
  if (count <= 1 || !Number.isFinite(snapInterval) || snapInterval <= 0 || !Number.isFinite(scrollX)) {
    return 0;
  }
  const raw = Math.round(scrollX / snapInterval);
  return Math.max(0, Math.min(count - 1, raw));
}
