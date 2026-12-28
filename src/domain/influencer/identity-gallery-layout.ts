import { clampWideCardAspectRatio, LANDSCAPE_RATIO_THRESHOLD } from './work-preview';

export const DEFAULT_IDENTITY_BACKFILL_WIDE_SPAN = 4;

export type IdentityGalleryRow<T> =
  | { kind: 'featured-portrait'; key: string; item: T }
  | { kind: 'featured-wide'; key: string; item: T; aspectRatio: number }
  | { kind: 'section-header'; key: string; title: string }
  | { kind: 'wide'; key: string; item: T; aspectRatio: number }
  | { kind: 'pair'; key: string; items: [T, T] }
  | { kind: 'solo-portrait'; key: string; item: T };

function isWideAspectRatio(ratio: number | null | undefined): ratio is number {
  return typeof ratio === 'number' && Number.isFinite(ratio) && ratio > LANDSCAPE_RATIO_THRESHOLD;
}

/**
 * Packs an ordered identity list (with the default identity pinned at index 0)
 * into full-width lookbook rows with zero half-empty grid voids:
 * - Index 0 is promoted to a full-width spotlight card (`featured-portrait` or `featured-wide`).
 * - Subsequent items render under a quiet section header (`其他形象`).
 * - Portraits pair strictly 2-up (`pair`), looking ahead across up to `maxBackfillWideSpan`
 *   wide cards so portraits do not get stranded beside empty space.
 * - Any remaining unpaired portrait renders as a full-width `solo-portrait` split card.
 */
export function buildIdentityGalleryRows<T>(
  orderedItems: readonly T[],
  options: {
    getKey: (item: T) => string;
    getAspectRatio: (item: T) => number | null;
    maxBackfillWideSpan?: number;
    sectionTitle?: string;
  },
): IdentityGalleryRow<T>[] {
  if (orderedItems.length === 0) {
    return [];
  }

  const { getKey, getAspectRatio } = options;
  const rawMaxSpan = options.maxBackfillWideSpan ?? DEFAULT_IDENTITY_BACKFILL_WIDE_SPAN;
  const maxSpan =
    rawMaxSpan === Number.POSITIVE_INFINITY
      ? Number.POSITIVE_INFINITY
      : Number.isFinite(rawMaxSpan)
        ? Math.max(0, Math.floor(rawMaxSpan))
        : DEFAULT_IDENTITY_BACKFILL_WIDE_SPAN;

  const featured = orderedItems[0];
  const featuredRatio = getAspectRatio(featured);
  const featuredRow: IdentityGalleryRow<T> = isWideAspectRatio(featuredRatio)
    ? {
        kind: 'featured-wide',
        key: `featured-wide:${getKey(featured)}`,
        item: featured,
        aspectRatio: clampWideCardAspectRatio(featuredRatio),
      }
    : {
        kind: 'featured-portrait',
        key: `featured-portrait:${getKey(featured)}`,
        item: featured,
      };

  if (orderedItems.length === 1) {
    return [featuredRow];
  }

  const rows: IdentityGalleryRow<T>[] = [
    featuredRow,
    {
      kind: 'section-header',
      key: 'section:others',
      title: options.sectionTitle ?? '其他形象',
    },
  ];

  let pendingPortrait: T | null = null;
  const deferredWides: { item: T; aspectRatio: number }[] = [];

  const flushDeferredWides = () => {
    for (let i = 0; i < deferredWides.length; i += 1) {
      const entry = deferredWides[i];
      rows.push({
        kind: 'wide',
        key: `wide:${getKey(entry.item)}`,
        item: entry.item,
        aspectRatio: entry.aspectRatio,
      });
    }
    deferredWides.length = 0;
  };

  const flushPendingWithDeferred = () => {
    if (pendingPortrait !== null) {
      rows.push({
        kind: 'solo-portrait',
        key: `solo-portrait:${getKey(pendingPortrait)}`,
        item: pendingPortrait,
      });
      pendingPortrait = null;
    }
    flushDeferredWides();
  };

  for (let i = 1; i < orderedItems.length; i += 1) {
    const item = orderedItems[i];
    const ratio = getAspectRatio(item);

    if (isWideAspectRatio(ratio)) {
      const clampedRatio = clampWideCardAspectRatio(ratio);
      if (pendingPortrait === null) {
        rows.push({
          kind: 'wide',
          key: `wide:${getKey(item)}`,
          item,
          aspectRatio: clampedRatio,
        });
        continue;
      }
      if (deferredWides.length < maxSpan) {
        deferredWides.push({ item, aspectRatio: clampedRatio });
        continue;
      }
      flushPendingWithDeferred();
      rows.push({
        kind: 'wide',
        key: `wide:${getKey(item)}`,
        item,
        aspectRatio: clampedRatio,
      });
      continue;
    }

    if (pendingPortrait === null) {
      pendingPortrait = item;
    } else {
      rows.push({
        kind: 'pair',
        key: `pair:${getKey(pendingPortrait)}:${getKey(item)}`,
        items: [pendingPortrait, item],
      });
      pendingPortrait = null;
      flushDeferredWides();
    }
  }

  flushPendingWithDeferred();
  return rows;
}
