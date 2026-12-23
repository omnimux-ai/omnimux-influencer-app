export const HOME_STICKY_BAR_TOP_MIN = 14;
export const HOME_STICKY_BAR_TOP_INSET_EXTRA = 6;

export interface HomeCategoryBarAnchor {
  bodyY: number | null;
  sectionY: number | null;
  categoryBarY: number | null;
}

export interface HomeScrollChromeState {
  stickyCategoryBar: boolean;
  showBackToTop: boolean;
  stickyThresholdY: number | null;
}

function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Computes top safe-area padding for the pinned category bar so it aligns with
 * `OverlayHeader`, `app/search.tsx`, and the Home floating navbar.
 */
export function resolveHomeStickyTopPadding(insetsTop: number): number {
  const safeTop = isFiniteNumber(insetsTop) ? Math.max(insetsTop, 0) : 0;
  return Math.max(Math.round(safeTop) + HOME_STICKY_BAR_TOP_INSET_EXTRA, HOME_STICKY_BAR_TOP_MIN);
}

/**
 * Resolves the scrollY offset where the Viral Templates category bar reaches the
 * pinned glass header. Falls back to the section top when only one category exists
 * so the back-to-top button remains reachable without rendering an empty tab bar.
 */
export function resolveHomeStickyThresholdY(
  anchor: HomeCategoryBarAnchor,
  stickyTopPadding: number,
  hasCategoryBar: boolean,
): number | null {
  if (
    !isFiniteNumber(anchor.bodyY) ||
    !isFiniteNumber(anchor.sectionY) ||
    !isFiniteNumber(stickyTopPadding)
  ) {
    return null;
  }

  if (hasCategoryBar) {
    if (!isFiniteNumber(anchor.categoryBarY)) {
      return null;
    }
    return Math.max(
      0,
      Math.round(anchor.bodyY + anchor.sectionY + anchor.categoryBarY - stickyTopPadding),
    );
  }

  return Math.max(0, Math.round(anchor.bodyY + anchor.sectionY - stickyTopPadding));
}

export function resolveHomeScrollChromeState(params: {
  scrollY: number;
  anchor: HomeCategoryBarAnchor;
  stickyTopPadding: number;
  hasCategoryBar: boolean;
}): HomeScrollChromeState {
  const stickyThresholdY = resolveHomeStickyThresholdY(
    params.anchor,
    params.stickyTopPadding,
    params.hasCategoryBar,
  );
  if (stickyThresholdY === null || !isFiniteNumber(params.scrollY)) {
    return {
      stickyCategoryBar: false,
      showBackToTop: false,
      stickyThresholdY,
    };
  }

  const reached = params.scrollY >= stickyThresholdY;
  return {
    stickyCategoryBar: params.hasCategoryBar && reached,
    showBackToTop: reached,
    stickyThresholdY,
  };
}

/**
 * When switching categories while the bar is pinned, jump back to the exact sticky
 * threshold so Row 0 of the newly selected category starts cleanly beneath the bar.
 */
export function resolveCategorySwitchScrollTarget(params: {
  scrollY: number;
  stickyThresholdY: number | null;
  isSticky: boolean;
}): number | null {
  if (
    !params.isSticky ||
    !isFiniteNumber(params.stickyThresholdY) ||
    !isFiniteNumber(params.scrollY)
  ) {
    return null;
  }
  const threshold = Math.max(0, params.stickyThresholdY);
  return params.scrollY > threshold ? threshold : null;
}

/**
 * Clamps scrollY after FlatList content height shrinks (for example, switching to
 * a sparse category) so sticky/back-to-top state never stays stuck past maxScrollY.
 */
export function clampHomeScrollY(
  scrollY: number,
  contentHeight: number,
  viewportHeight: number,
): number {
  if (
    !isFiniteNumber(scrollY) ||
    !isFiniteNumber(contentHeight) ||
    !isFiniteNumber(viewportHeight)
  ) {
    return 0;
  }
  const maxScrollY = Math.max(0, contentHeight - viewportHeight);
  return Math.max(0, Math.min(scrollY, maxScrollY));
}
