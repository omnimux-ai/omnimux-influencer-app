import { describe, expect, it } from 'bun:test';
import {
  GALLERY_EDGE_RUBBER_FACTOR,
  PHOTO_GRID_ASPECT_RATIO,
  PHOTO_GRID_COLUMNS,
  PHOTO_GRID_GAP,
  SCRUBBER_STEP,
  computeGalleryDragOffset,
  computeIdentityPhotoGridMetrics,
  computeScrubberOffsetForIndex,
  resolveGallerySwipeDecision,
  resolveScrubberIndexFromOffset,
  shouldStartGalleryHorizontalSwipe,
} from '../identity-photos-grid';

describe('identity photos grid & gallery swipe helpers', () => {
  it('computes exact edge-to-edge 3-column 3:4 tile metrics across mobile viewports', () => {
    for (const windowWidth of [375, 390, 402, 430]) {
      const m = computeIdentityPhotoGridMetrics({ windowWidth });
      expect(m.columns).toBe(PHOTO_GRID_COLUMNS);
      expect(m.gap).toBe(PHOTO_GRID_GAP);
      expect(m.tileWidth * m.columns + m.gap * (m.columns - 1)).toBeCloseTo(windowWidth, 6);
      expect(m.tileHeight).toBe(Math.round(m.tileWidth / PHOTO_GRID_ASPECT_RATIO));
    }
  });

  it('guards non-finite and tiny viewport widths safely', () => {
    const invalid = computeIdentityPhotoGridMetrics({ windowWidth: Number.NaN });
    expect(invalid.tileWidth).toBeCloseTo((390 - 4) / 3, 6);

    const tiny = computeIdentityPhotoGridMetrics({ windowWidth: 200 });
    expect(tiny.tileWidth).toBeCloseTo((320 - 4) / 3, 6);
    expect(tiny.tileHeight).toBe(Math.round(tiny.tileWidth / PHOTO_GRID_ASPECT_RATIO));
  });

  it('distinguishes horizontal gallery paging from zoomed pan and pull-to-dismiss', () => {
    expect(
      shouldStartGalleryHorizontalSwipe({
        scale: 1,
        maxPanX: 0,
        translationX: -24,
        translationY: 4,
      }),
    ).toBe(true);
    expect(
      shouldStartGalleryHorizontalSwipe({
        scale: 1.5,
        maxPanX: 120,
        translationX: -40,
        translationY: 0,
      }),
    ).toBe(false);
    expect(
      shouldStartGalleryHorizontalSwipe({
        scale: 1,
        maxPanX: 0,
        translationX: 12,
        translationY: 28,
      }),
    ).toBe(false);
    expect(
      shouldStartGalleryHorizontalSwipe({
        scale: 1,
        maxPanX: 0,
        translationX: 5,
        translationY: 0,
      }),
    ).toBe(false);
    expect(
      shouldStartGalleryHorizontalSwipe({
        scale: Number.NaN,
        maxPanX: 0,
        translationX: 40,
        translationY: 0,
      }),
    ).toBe(false);
  });

  it('applies rubber-band damping only past the first or last photo', () => {
    expect(computeGalleryDragOffset({ translationX: 100, activeIndex: 0, itemCount: 3 })).toBe(
      100 * GALLERY_EDGE_RUBBER_FACTOR,
    );
    expect(computeGalleryDragOffset({ translationX: -100, activeIndex: 2, itemCount: 3 })).toBe(
      -100 * GALLERY_EDGE_RUBBER_FACTOR,
    );
    expect(computeGalleryDragOffset({ translationX: -100, activeIndex: 0, itemCount: 3 })).toBe(-100);
    expect(computeGalleryDragOffset({ translationX: 100, activeIndex: 1, itemCount: 3 })).toBe(100);
    expect(computeGalleryDragOffset({ translationX: 80, activeIndex: 0, itemCount: 1 })).toBe(0);
    expect(computeGalleryDragOffset({ translationX: Number.NaN, activeIndex: 1, itemCount: 3 })).toBe(0);
  });

  it('resolves gallery swipe decisions by distance, velocity, and edge clamps', () => {
    expect(
      resolveGallerySwipeDecision({
        translationX: -100,
        velocityX: 0,
        viewportWidth: 390,
        activeIndex: 0,
        itemCount: 3,
      }),
    ).toBe('next');
    expect(
      resolveGallerySwipeDecision({
        translationX: -25,
        velocityX: -700,
        viewportWidth: 390,
        activeIndex: 1,
        itemCount: 3,
      }),
    ).toBe('next');
    expect(
      resolveGallerySwipeDecision({
        translationX: 25,
        velocityX: 650,
        viewportWidth: 390,
        activeIndex: 1,
        itemCount: 3,
      }),
    ).toBe('prev');
    expect(
      resolveGallerySwipeDecision({
        translationX: 120,
        velocityX: 900,
        viewportWidth: 390,
        activeIndex: 0,
        itemCount: 3,
      }),
    ).toBe('stay');
    expect(
      resolveGallerySwipeDecision({
        translationX: -120,
        velocityX: -900,
        viewportWidth: 390,
        activeIndex: 2,
        itemCount: 3,
      }),
    ).toBe('stay');
    expect(
      resolveGallerySwipeDecision({
        translationX: -30,
        velocityX: -100,
        viewportWidth: 390,
        activeIndex: 1,
        itemCount: 3,
      }),
    ).toBe('stay');
  });

  it('maps filmstrip scrubber indices and centered scroll offsets cleanly', () => {
    expect(resolveScrubberIndexFromOffset(0, SCRUBBER_STEP, 0)).toBe(0);
    expect(resolveScrubberIndexFromOffset(48, SCRUBBER_STEP, 1)).toBe(0);
    expect(resolveScrubberIndexFromOffset(-30, SCRUBBER_STEP, 5)).toBe(0);
    expect(resolveScrubberIndexFromOffset(11, SCRUBBER_STEP, 5)).toBe(0);
    expect(resolveScrubberIndexFromOffset(13, SCRUBBER_STEP, 5)).toBe(1);
    expect(resolveScrubberIndexFromOffset(96, SCRUBBER_STEP, 5)).toBe(4);
    expect(resolveScrubberIndexFromOffset(999, SCRUBBER_STEP, 5)).toBe(4);
    expect(resolveScrubberIndexFromOffset(Number.NaN, SCRUBBER_STEP, 5)).toBe(0);

    expect(computeScrubberOffsetForIndex(0, SCRUBBER_STEP, 5)).toBe(0);
    expect(computeScrubberOffsetForIndex(2, SCRUBBER_STEP, 5)).toBe(2 * SCRUBBER_STEP);
    expect(computeScrubberOffsetForIndex(99, SCRUBBER_STEP, 5)).toBe(4 * SCRUBBER_STEP);
    expect(computeScrubberOffsetForIndex(-3, SCRUBBER_STEP, 5)).toBe(0);
    expect(computeScrubberOffsetForIndex(2, SCRUBBER_STEP, 1)).toBe(0);
  });
});
