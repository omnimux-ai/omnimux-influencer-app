import type { PublicStyleAsset, PublicStyleSelection } from './public-style-assets';
import { CUSTOM_STYLE_OVERRIDE_ID, FOLLOW_STYLE_OVERRIDE_ID } from './remake-recipe';
import { isStyleExtractActiveStatus } from './style-extract';
import type {
  RefImageItem,
  StyleCustomImages,
  StyleDimensionId,
  StyleExtractRecord,
  StyleOverrides,
} from './types';

export type StyleDrawerDetent = 'medium' | 'tall';
export type StyleDockTabId = StyleDimensionId | 'custom';

export const STYLE_DIMENSION_ORDER: readonly StyleDimensionId[] = [
  'outfit',
  'hair',
  'accessory',
  'scene',
];

export interface StyleSessionSnapshot {
  styleOverrides: StyleOverrides;
  publicStyleSelections: Partial<Record<StyleDimensionId, PublicStyleSelection>>;
  publicStyleAssets: Partial<Record<StyleDimensionId, PublicStyleAsset>>;
  styleCustomImages: StyleCustomImages;
  styleExtracts: Partial<Record<StyleDimensionId, StyleExtractRecord>>;
  styleSelectionOrder: StyleDimensionId[];
  remakeCustomPrompt?: string;
  remakeCustomImages?: RefImageItem[];
}

export function isStyleDimensionActive(params: {
  overrideId: string | undefined;
  extractStatus?: StyleExtractRecord['status'] | null;
  hasCustomImage: boolean;
}): boolean {
  const { overrideId, extractStatus, hasCustomImage } = params;
  if (isStyleExtractActiveStatus(extractStatus)) {
    return true;
  }
  if (!overrideId || overrideId === FOLLOW_STYLE_OVERRIDE_ID) {
    return false;
  }
  if (overrideId === CUSTOM_STYLE_OVERRIDE_ID) {
    return hasCustomImage || extractStatus === 'failed';
  }
  return true;
}

export function updateStyleSelectionOrder(
  order: readonly StyleDimensionId[],
  dim: StyleDimensionId,
  active: boolean,
): StyleDimensionId[] {
  const deduped = order.filter((item, idx) => order.indexOf(item) === idx);
  if (!active) {
    return deduped.filter((item) => item !== dim);
  }
  return deduped.includes(dim) ? deduped : [...deduped, dim];
}

export function syncStyleSelectionOrder(
  order: readonly StyleDimensionId[],
  overrides: StyleOverrides,
  customImages: StyleCustomImages,
  extracts: Partial<Record<StyleDimensionId, StyleExtractRecord>>,
): StyleDimensionId[] {
  const isActive = (dim: StyleDimensionId) =>
    isStyleDimensionActive({
      overrideId: overrides[dim],
      extractStatus: extracts[dim]?.status,
      hasCustomImage: Boolean(customImages[dim]?.uri),
    });

  const next: StyleDimensionId[] = [];
  for (const dim of order) {
    if (isActive(dim) && !next.includes(dim)) {
      next.push(dim);
    }
  }
  for (const dim of STYLE_DIMENSION_ORDER) {
    if (isActive(dim) && !next.includes(dim)) {
      next.push(dim);
    }
  }
  return next;
}

/**
 * Determines whether a transient custom card should be shown beside "添加参考":
 * visible while extracting, after a failed extract, or as a fallback when an active
 * custom image is not already represented in the persisted history list.
 */
export function shouldShowCustomStyleSlot(params: {
  selectedOverrideId: string | undefined;
  hasCustomImage: boolean;
  extractStatus?: StyleExtractRecord['status'] | null;
  activeCustomInHistory?: boolean;
}): boolean {
  if (
    isStyleExtractActiveStatus(params.extractStatus) ||
    params.extractStatus === 'failed'
  ) {
    return true;
  }
  if (params.selectedOverrideId !== CUSTOM_STYLE_OVERRIDE_ID) {
    return false;
  }
  return params.hasCustomImage && !params.activeCustomInHistory;
}

export type StyleDockLeadingSlotKind = 'custom' | 'add';

export function resolveStyleDockLeadingSlotKinds(params: {
  selectedOverrideId: string | undefined;
  hasCustomImage: boolean;
  extractStatus?: StyleExtractRecord['status'] | null;
  activeCustomInHistory?: boolean;
}): StyleDockLeadingSlotKind[] {
  return shouldShowCustomStyleSlot(params) ? ['add', 'custom'] : ['add'];
}

export function createStyleSessionSnapshot(state: StyleSessionSnapshot): StyleSessionSnapshot {
  return {
    styleOverrides: { ...state.styleOverrides },
    publicStyleSelections: { ...state.publicStyleSelections },
    publicStyleAssets: { ...state.publicStyleAssets },
    styleCustomImages: { ...state.styleCustomImages },
    styleExtracts: { ...state.styleExtracts },
    styleSelectionOrder: [...state.styleSelectionOrder],
    remakeCustomPrompt: state.remakeCustomPrompt ?? '',
    remakeCustomImages: state.remakeCustomImages
      ? state.remakeCustomImages.map((img) => ({ ...img }))
      : [],
  };
}

export function resolveStyleDrawerDetentFromScroll(params: {
  current: StyleDrawerDetent;
  scrollY: number;
  velocityY?: number;
}): StyleDrawerDetent {
  const vy = params.velocityY ?? 0;
  if (params.current === 'medium' && (params.scrollY > 14 || vy > 0.35)) {
    return 'tall';
  }
  if (params.current === 'tall' && (params.scrollY < -24 || (params.scrollY <= 0 && vy < -0.4))) {
    return 'medium';
  }
  return params.current;
}

export function resolveStyleDrawerDetentFromGrabberDrag(params: {
  current: StyleDrawerDetent;
  dy: number;
  vy: number;
}): StyleDrawerDetent {
  if (params.dy < -24 || params.vy < -0.35) {
    return 'tall';
  }
  if (params.dy > 24 || params.vy > 0.35) {
    return 'medium';
  }
  return params.current;
}

export function computeStyleDrawerHeights(params: {
  windowHeight: number;
  topInset: number;
  headerHeight?: number;
}): {
  tallHeight: number;
  mediumHeight: number;
  mediumOffsetY: number;
} {
  const headerHeight = params.headerHeight ?? 56;
  const tallHeight = Math.max(
    420,
    Math.round(params.windowHeight - (params.topInset + headerHeight + 8)),
  );
  const mediumHeight = Math.max(
    330,
    Math.min(Math.round(params.windowHeight * 0.46), tallHeight - 140),
  );
  const mediumOffsetY = Math.max(0, tallHeight - mediumHeight);
  return { tallHeight, mediumHeight, mediumOffsetY };
}
