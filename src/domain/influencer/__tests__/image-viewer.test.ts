import { describe, expect, it } from 'bun:test';
import {
  IMAGE_VIEWER_DISMISS_DISTANCE,
  IMAGE_VIEWER_DISMISS_VELOCITY,
  IMAGE_VIEWER_DOUBLE_TAP_SCALE,
  IMAGE_VIEWER_MAX_SCALE,
  IMAGE_VIEWER_MIN_SCALE,
  IMAGE_VIEWER_RUBBER_MAX_SCALE,
  IMAGE_VIEWER_RUBBER_MIN_SCALE,
  clampViewerTransform,
  computeDismissBackdropOpacity,
  computeDoubleTapTransform,
  computePanBounds,
  computePinchTransform,
  computeSteppedZoomTransform,
  computeViewerBaseBox,
  formatZoomScaleLabel,
  normalizeRotationDeg,
  resolveNextZoomStep,
  shouldDismissOnDragEnd,
  shouldPanDragDismiss,
} from '../image-viewer';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

describe('image-viewer pure transform and framing helpers', () => {
  it('normalizes positive, negative, and invalid rotation steps into 0/90/180/270 degrees', () => {
    expect(normalizeRotationDeg(0)).toBe(0);
    expect(normalizeRotationDeg(1)).toBe(90);
    expect(normalizeRotationDeg(2)).toBe(180);
    expect(normalizeRotationDeg(3)).toBe(270);
    expect(normalizeRotationDeg(4)).toBe(0);
    expect(normalizeRotationDeg(7)).toBe(270);
    expect(normalizeRotationDeg(-1)).toBe(270);
    expect(normalizeRotationDeg(-2)).toBe(180);
    expect(normalizeRotationDeg(Number.NaN)).toBe(0);
    expect(normalizeRotationDeg(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('computes fit and fill base boxes across portrait, square, landscape, and 90-degree rotations', () => {
    // Portrait 3:4 in 390x844 viewport (viewport ratio ~0.462 < 0.75)
    const portraitFit = computeViewerBaseBox({
      viewportWidth: 390,
      viewportHeight: 844,
      imageAspectRatio: 3 / 4,
      viewMode: 'fit',
      rotationDeg: 0,
    });
    expect(portraitFit.unrotatedWidth).toBe(390);
    expect(portraitFit.unrotatedHeight).toBeCloseTo(520, 4);
    expect(portraitFit.visualWidth).toBe(390);
    expect(portraitFit.visualHeight).toBeCloseTo(520, 4);
    expect(portraitFit.initialTranslateY).toBe(0);

    // Tall 9:16 portrait in 390x844 fill mode -> width=474.75, height=844
    const portraitFill = computeViewerBaseBox({
      viewportWidth: 390,
      viewportHeight: 844,
      imageAspectRatio: 3 / 4,
      viewMode: 'fill',
      rotationDeg: 0,
    });
    expect(portraitFill.visualHeight).toBe(844);
    expect(portraitFill.visualWidth).toBeCloseTo(844 * 0.75, 4);
    expect(portraitFill.initialTranslateY).toBe(0);

    // Ultra-tall 9:22 portrait in 390x844 fill mode -> height overflows viewport -> upper-body offset
    const ultraTallFill = computeViewerBaseBox({
      viewportWidth: 390,
      viewportHeight: 844,
      imageAspectRatio: 9 / 22,
      viewMode: 'fill',
      rotationDeg: 0,
    });
    expect(ultraTallFill.visualWidth).toBe(390);
    expect(ultraTallFill.visualHeight).toBeCloseTo(390 / (9 / 22), 4);
    expect(ultraTallFill.initialTranslateY).toBe(
      Math.round(((ultraTallFill.visualHeight - 844) / 2) * 0.35),
    );
    expect(ultraTallFill.initialTranslateY).toBeGreaterThan(0);

    // Square 1:1 rotated 90 deg stays square
    const squareRot = computeViewerBaseBox({
      viewportWidth: 400,
      viewportHeight: 800,
      imageAspectRatio: 1,
      viewMode: 'fit',
      rotationDeg: 90,
    });
    expect(squareRot.unrotatedWidth).toBe(400);
    expect(squareRot.unrotatedHeight).toBe(400);
    expect(squareRot.visualWidth).toBe(400);
    expect(squareRot.visualHeight).toBe(400);

    // Landscape 16:9 rotated 90 deg becomes tall 9:16 visually -> fills 800pt height in 400x800 fit mode
    const landscapeRotFit = computeViewerBaseBox({
      viewportWidth: 400,
      viewportHeight: 800,
      imageAspectRatio: 16 / 9,
      viewMode: 'fit',
      rotationDeg: 90,
    });
    expect(landscapeRotFit.visualWidth).toBe(400);
    expect(landscapeRotFit.visualHeight).toBeCloseTo(400 * (16 / 9), 4);
    expect(landscapeRotFit.unrotatedWidth).toBeCloseTo(landscapeRotFit.visualHeight, 4);
    expect(landscapeRotFit.unrotatedHeight).toBe(400);
    expect(landscapeRotFit.initialTranslateY).toBe(0);

    // Landscape 16:9 rotated 270 deg in fill mode covers full 400x800
    const landscapeRotFill = computeViewerBaseBox({
      viewportWidth: 400,
      viewportHeight: 800,
      imageAspectRatio: 16 / 9,
      viewMode: 'fill',
      rotationDeg: 270,
    });
    expect(landscapeRotFill.visualHeight).toBe(800);
    expect(landscapeRotFill.visualWidth).toBeCloseTo(800 * (9 / 16), 4);
    expect(landscapeRotFill.initialTranslateY).toBe(0);

    // Invalid inputs fall back safely without NaN
    const fallback = computeViewerBaseBox({
      viewportWidth: 0,
      viewportHeight: Number.NaN,
      imageAspectRatio: -2,
      viewMode: 'fit',
      rotationDeg: 0,
    });
    expect(Number.isFinite(fallback.unrotatedWidth)).toBe(true);
    expect(Number.isFinite(fallback.unrotatedHeight)).toBe(true);
    expect(fallback.unrotatedWidth).toBeGreaterThan(0);
    expect(fallback.unrotatedHeight).toBeGreaterThan(0);
  });

  it('computes symmetric pan bounds and clamps scale and translation cleanly', () => {
    const bounds1x = computePanBounds({
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
      scale: 1,
    });
    expect(bounds1x).toEqual({ maxX: 0, maxY: 0 });

    const bounds2x = computePanBounds({
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
      scale: 2,
    });
    expect(bounds2x).toEqual({ maxX: 195, maxY: 98 });

    const clamped = clampViewerTransform({
      transform: { scale: 6, translateX: -900, translateY: 900 },
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
    });
    expect(clamped.scale).toBe(IMAGE_VIEWER_MAX_SCALE);
    // At 4x: maxX = (390*4 - 390)/2 = 585, maxY = (520*4 - 844)/2 = 618
    expect(clamped.translateX).toBe(-585);
    expect(clamped.translateY).toBe(618);

    const minClamped = clampViewerTransform({
      transform: { scale: 0.4, translateX: -0, translateY: 50 },
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
    });
    expect(minClamped.scale).toBe(IMAGE_VIEWER_MIN_SCALE);
    expect(Object.is(minClamped.translateX, -0)).toBe(false);
    expect(minClamped.translateX).toBe(0);
    expect(minClamped.translateY).toBe(0);
  });

  it('keeps focal point anchored during two-finger pinch and honors rubber-band scale bounds', () => {
    const startTransform = { scale: 1, translateX: 0, translateY: 0 };
    const pinched = computePinchTransform({
      startTransform,
      gestureScale: 2,
      startFocalX: 295, // +100 from 195 center
      startFocalY: 322, // -100 from 422 center
      currentFocalX: 295,
      currentFocalY: 322,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(pinched.scale).toBe(2);
    // With focal stationary at (+100, -100) and scale doubling, image shifts by (-100, +100)
    expect(pinched.translateX).toBe(-100);
    expect(pinched.translateY).toBe(100);

    // Verify focal point invariance when two fingers also pan by (+20, -15)
    const pinchAndPan = computePinchTransform({
      startTransform,
      gestureScale: 2,
      startFocalX: 295,
      startFocalY: 322,
      currentFocalX: 315,
      currentFocalY: 307,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(pinchAndPan.translateX).toBe(-80);
    expect(pinchAndPan.translateY).toBe(85);

    const rubberMin = computePinchTransform({
      startTransform,
      gestureScale: 0.2,
      startFocalX: 195,
      startFocalY: 422,
      currentFocalX: 195,
      currentFocalY: 422,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(rubberMin.scale).toBe(IMAGE_VIEWER_RUBBER_MIN_SCALE);

    const rubberMax = computePinchTransform({
      startTransform: { scale: 3, translateX: 0, translateY: 0 },
      gestureScale: 3,
      startFocalX: 195,
      startFocalY: 422,
      currentFocalX: 195,
      currentFocalY: 422,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(rubberMax.scale).toBe(IMAGE_VIEWER_RUBBER_MAX_SCALE);
  });

  it('zooms to 2.5x anchored around tap point on double-tap and resets when already zoomed', () => {
    const zoomed = computeDoubleTapTransform({
      currentTransform: { scale: 1, translateX: 0, translateY: 0 },
      tapX: 120,
      tapY: 300,
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
      initialTranslateY: 0,
    });
    expect(zoomed.scale).toBe(IMAGE_VIEWER_DOUBLE_TAP_SCALE);
    expect(zoomed.translateX).toBeGreaterThan(0);
    expect(zoomed.translateY).toBeGreaterThan(0);

    const reset = computeDoubleTapTransform({
      currentTransform: zoomed,
      tapX: 120,
      tapY: 300,
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 650,
      initialTranslateY: 42,
    });
    expect(reset).toEqual({ scale: 1, translateX: 0, translateY: 0 });

    const resetFillTall = computeDoubleTapTransform({
      currentTransform: { scale: 2.5, translateX: -50, translateY: 120 },
      tapX: 195,
      tapY: 422,
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 1100,
      initialTranslateY: 45,
    });
    expect(resetFillTall).toEqual({ scale: 1, translateX: 0, translateY: 45 });
  });

  it('steps cleanly across preset zoom stops and updates transform proportionally', () => {
    expect(resolveNextZoomStep(1, 'in')).toBe(1.5);
    expect(resolveNextZoomStep(1.5, 'in')).toBe(2.5);
    expect(resolveNextZoomStep(2.5, 'in')).toBe(4);
    expect(resolveNextZoomStep(4, 'in')).toBe(4);

    expect(resolveNextZoomStep(4, 'out')).toBe(2.5);
    expect(resolveNextZoomStep(2.5, 'out')).toBe(1.5);
    expect(resolveNextZoomStep(1.5, 'out')).toBe(1);
    expect(resolveNextZoomStep(1, 'out')).toBe(1);
    expect(resolveNextZoomStep(1.03, 'out')).toBe(1);

    const steppedIn = computeSteppedZoomTransform({
      currentTransform: { scale: 1.5, translateX: 40, translateY: -30 },
      targetScale: 2.5,
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
    });
    expect(steppedIn.scale).toBe(2.5);
    expect(steppedIn.translateX).toBeCloseTo(40 * (2.5 / 1.5), 4);

    const steppedReset = computeSteppedZoomTransform({
      currentTransform: { scale: 2.5, translateX: 90, translateY: -120 },
      targetScale: 1,
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 1044,
      initialTranslateY: 35,
    });
    expect(steppedReset).toEqual({ scale: 1, translateX: 0, translateY: 35 });
  });

  it('triggers pull-to-dismiss only when unzoomed without vertical overflow and dims backdrop smoothly', () => {
    expect(
      shouldPanDragDismiss({
        scale: 1,
        maxPanY: 0,
        currentTranslateY: 0,
        translationY: 16,
        translationX: 4,
      }),
    ).toBe(true);

    expect(
      shouldPanDragDismiss({
        scale: 2,
        maxPanY: 0,
        currentTranslateY: 0,
        translationY: 40,
        translationX: 0,
      }),
    ).toBe(false);

    expect(
      shouldPanDragDismiss({
        scale: 1,
        maxPanY: 120,
        currentTranslateY: 0,
        translationY: 40,
        translationX: 0,
      }),
    ).toBe(false);

    expect(
      shouldPanDragDismiss({
        scale: 1,
        maxPanY: 0,
        currentTranslateY: 0,
        translationY: 12,
        translationX: 15,
      }),
    ).toBe(false);

    expect(
      shouldDismissOnDragEnd({
        translationY: IMAGE_VIEWER_DISMISS_DISTANCE + 1,
        velocityY: 0,
      }),
    ).toBe(true);
    expect(
      shouldDismissOnDragEnd({
        translationY: 48,
        velocityY: IMAGE_VIEWER_DISMISS_VELOCITY + 50,
      }),
    ).toBe(true);
    expect(shouldDismissOnDragEnd({ translationY: 60, velocityY: 200 })).toBe(false);

    expect(computeDismissBackdropOpacity(0, 844)).toBe(1);
    expect(computeDismissBackdropOpacity(-20, 844)).toBe(1);
    const mid = computeDismissBackdropOpacity(190, 844);
    expect(mid).toBeGreaterThan(0.35);
    expect(mid).toBeLessThan(1);
    expect(computeDismissBackdropOpacity(600, 844)).toBe(0.35);

    expect(formatZoomScaleLabel(0.5)).toBe('1.0×');
    expect(formatZoomScaleLabel(1)).toBe('1.0×');
    expect(formatZoomScaleLabel(2.5)).toBe('2.5×');
    expect(formatZoomScaleLabel(5)).toBe('4.0×');
  });
});

describe('FullscreenImageViewer wiring and modal safety contracts', () => {
  it('supports overlay rendering inside BottomSheetModal with GestureHandlerRootView', async () => {
    const sheetSrc = await readRepoText('src/components/ui/BottomSheetModal.tsx');
    expect(sheetSrc).toContain('GestureHandlerRootView');
    expect(sheetSrc).toContain('overlay?: ReactNode');
    expect(sheetSrc).toContain('{props.overlay}');
  });

  it('wires FullscreenImageViewer across WorkPreviewModal, identities, and multiview-modeling without nested Modal inside BottomSheetModal', async () => {
    const [viewerSrc, workModalSrc, identitiesSrc, multiviewSrc] = await Promise.all([
      readRepoText('src/components/ui/FullscreenImageViewer.tsx'),
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
      readRepoText('app/identities.tsx'),
      readRepoText('app/multiview-modeling.tsx'),
    ]);

    expect(viewerSrc).toContain('disableReanimated: true');
    expect(viewerSrc).toContain('AccessibilityInfo.isReduceMotionEnabled');
    expect(viewerSrc).toContain('allowDownscaling={false}');
    expect(viewerSrc).toContain('适应');
    expect(viewerSrc).toContain('铺满');
    expect(viewerSrc).toContain('旋转 90 度');
    expect(viewerSrc).not.toContain('·');

    expect(workModalSrc).toContain('FullscreenImageViewer');
    expect(workModalSrc).toContain('presentation="overlay"');
    expect(workModalSrc).toContain('accessibilityLabel="全屏查看图片"');
    expect(workModalSrc).not.toMatch(/<Modal[\s>]/);

    expect(identitiesSrc).toContain('FullscreenImageViewer');
    expect(identitiesSrc).toContain('presentation="overlay"');
    expect(identitiesSrc).toContain('accessibilityLabel="全屏查看图片"');
    expect(identitiesSrc).not.toMatch(/<Modal[\s>]/);

    expect(multiviewSrc).toContain('FullscreenImageViewer');
    expect(multiviewSrc).toContain('presentation="modal"');
    expect(multiviewSrc).not.toMatch(/<Modal[\s>]/);
  });
});
