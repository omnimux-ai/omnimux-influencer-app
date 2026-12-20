import { describe, expect, it } from 'bun:test';

import {
  IMAGE_VIEWER_AUTO_HIDE_CHROME_SCALE,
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
  computeFullscreenFitBox,
  computePanBounds,
  computePinchTransform,
  shouldAutoHideChromeForScale,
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

describe('image-viewer domain math', () => {
  it('fits portrait, landscape, and invalid inputs into full-viewport bounds at 1.0x', () => {
    const portrait = computeFullscreenFitBox({
      viewportWidth: 390,
      viewportHeight: 844,
      imageAspectRatio: 3 / 4,
    });
    expect(portrait.width).toBe(390);
    expect(portrait.height).toBeCloseTo(520, 4);

    const ultraTall = computeFullscreenFitBox({
      viewportWidth: 390,
      viewportHeight: 844,
      imageAspectRatio: 1 / 3,
    });
    expect(ultraTall.height).toBe(844);
    expect(ultraTall.width).toBeCloseTo(844 / 3, 4);

    const landscape = computeFullscreenFitBox({
      viewportWidth: 390,
      viewportHeight: 844,
      imageAspectRatio: 16 / 9,
    });
    expect(landscape.width).toBe(390);
    expect(landscape.height).toBeCloseTo(390 / (16 / 9), 4);

    const fallback = computeFullscreenFitBox({
      viewportWidth: 390,
      viewportHeight: 844,
      imageAspectRatio: Number.NaN,
    });
    expect(fallback.width).toBe(390);
    expect(fallback.height).toBeCloseTo(520, 4);
  });

  it('computes pan bounds and clamps zoom & translation safely', () => {
    const restingBounds = computePanBounds({
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
      scale: 1,
    });
    expect(restingBounds).toEqual({ maxX: 0, maxY: 0 });

    const zoomedBounds = computePanBounds({
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
      scale: 2.5,
    });
    expect(zoomedBounds.maxX).toBeCloseTo((390 * 2.5 - 390) / 2, 4);
    expect(zoomedBounds.maxY).toBeCloseTo((520 * 2.5 - 844) / 2, 4);

    const clamped = clampViewerTransform({
      transform: {
        scale: 10,
        translateX: 9999,
        translateY: -9999,
      },
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
    });
    const maxZoomBounds = computePanBounds({
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
      scale: IMAGE_VIEWER_MAX_SCALE,
    });
    expect(clamped.scale).toBe(IMAGE_VIEWER_MAX_SCALE);
    expect(clamped.translateX).toBeCloseTo(maxZoomBounds.maxX, 4);
    expect(clamped.translateY).toBeCloseTo(-maxZoomBounds.maxY, 4);

    const clampedMin = clampViewerTransform({
      transform: {
        scale: 0.2,
        translateX: 120,
        translateY: -120,
      },
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
    });
    expect(clampedMin).toEqual({
      scale: IMAGE_VIEWER_MIN_SCALE,
      translateX: 0,
      translateY: 0,
    });
  });

  it('computes focal pinch transform with rubber-band scale bounds', () => {
    const stretched = computePinchTransform({
      startTransform: { scale: 1, translateX: 0, translateY: 0 },
      gestureScale: 2,
      startFocalX: 295,
      startFocalY: 422,
      currentFocalX: 295,
      currentFocalY: 422,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(stretched.scale).toBe(2);
    expect(stretched.translateX).toBeCloseTo(-100, 4);
    expect(stretched.translateY).toBeCloseTo(0, 4);

    const minRubber = computePinchTransform({
      startTransform: { scale: 1, translateX: 0, translateY: 0 },
      gestureScale: 0.1,
      startFocalX: 195,
      startFocalY: 422,
      currentFocalX: 195,
      currentFocalY: 422,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(minRubber.scale).toBe(IMAGE_VIEWER_RUBBER_MIN_SCALE);

    const maxRubber = computePinchTransform({
      startTransform: { scale: 3, translateX: 0, translateY: 0 },
      gestureScale: 3,
      startFocalX: 195,
      startFocalY: 422,
      currentFocalX: 195,
      currentFocalY: 422,
      viewportWidth: 390,
      viewportHeight: 844,
    });
    expect(maxRubber.scale).toBe(IMAGE_VIEWER_RUBBER_MAX_SCALE);
  });

  it('toggles double-tap between 1.0x and focal-anchored 2.5x zoom', () => {
    const zoomedIn = computeDoubleTapTransform({
      currentTransform: { scale: 1, translateX: 0, translateY: 0 },
      tapX: 295,
      tapY: 222,
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
    });
    expect(zoomedIn.scale).toBe(IMAGE_VIEWER_DOUBLE_TAP_SCALE);
    expect(zoomedIn.translateX).toBeLessThan(0);
    expect(zoomedIn.translateY).toBeGreaterThan(0);

    const reset = computeDoubleTapTransform({
      currentTransform: zoomedIn,
      tapX: 195,
      tapY: 422,
      viewportWidth: 390,
      viewportHeight: 844,
      visualWidth: 390,
      visualHeight: 520,
    });
    expect(reset).toEqual({
      scale: IMAGE_VIEWER_MIN_SCALE,
      translateX: 0,
      translateY: 0,
    });
  });

  it('evaluates auto-hide chrome threshold and pull-to-dismiss helpers', () => {
    expect(shouldAutoHideChromeForScale(1)).toBe(false);
    expect(shouldAutoHideChromeForScale(IMAGE_VIEWER_AUTO_HIDE_CHROME_SCALE)).toBe(false);
    expect(shouldAutoHideChromeForScale(IMAGE_VIEWER_AUTO_HIDE_CHROME_SCALE + 0.01)).toBe(true);
    expect(shouldAutoHideChromeForScale(Number.NaN)).toBe(false);

    expect(
      shouldPanDragDismiss({
        scale: 1,
        maxPanY: 0,
        translationY: 16,
        translationX: 4,
      }),
    ).toBe(true);
    expect(
      shouldPanDragDismiss({
        scale: 1.5,
        maxPanY: 120,
        translationY: 40,
        translationX: 0,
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
        translationY: 40,
        velocityY: IMAGE_VIEWER_DISMISS_VELOCITY + 10,
      }),
    ).toBe(true);
    expect(
      shouldDismissOnDragEnd({
        translationY: 20,
        velocityY: 100,
      }),
    ).toBe(false);

    expect(computeDismissBackdropOpacity(0, 844)).toBe(1);
    expect(computeDismissBackdropOpacity(844 * 0.45, 844)).toBeCloseTo(0.35, 4);
  });
});

describe('FullscreenImageViewer iOS Photos contract', () => {
  it('removes legacy zoom toolbar chrome and enforces iOS Photos capsule viewer UI', async () => {
    const [src, a11yPrefsSrc] = await Promise.all([
      readRepoText('src/components/ui/FullscreenImageViewer.tsx'),
      readRepoText('src/components/ui/useAccessibilityPrefs.ts'),
    ]);

    expect(src).not.toContain('适应');
    expect(src).not.toContain('铺满');
    expect(src).not.toContain('旋转 90 度');
    expect(src).not.toContain('ZoomIn');
    expect(src).not.toContain('ZoomOut');
    expect(src).not.toContain('RotateCw');
    expect(src).not.toContain('·');

    expect(src).toContain('disableReanimated: true');
    expect(src).toContain('useAccessibilityPrefs');
    expect(a11yPrefsSrc).toContain('AccessibilityInfo.isReduceMotionEnabled');
    expect(src).toContain('allowDownscaling={false}');
    expect(src).toContain('<GlassSurface');
    expect(src).toContain('allowLiquidGlass={false}');
    expect(src).toContain('useThemeAccent');
    expect(src).toContain('registerModalToastHost');
    expect(src).toContain('<ToastHost inModal');
    expect(src).toContain('ChevronLeft');
    expect(src).toContain('MoreHorizontal');
    expect(src).toContain('leftAction');
    expect(src).toContain('centerActions');
    expect(src).toContain('rightAction');
    expect(src).toContain('moreActions');
    expect(src).toContain('footerNotice');
    expect(src).toContain('overlay');
    expect(src).toContain('onDismiss');
  });

  it('wires FullscreenImageViewer directly across WorkPreviewModal, identities, and multiview-modeling', async () => {
    const [workPreviewSrc, identitiesSrc, multiviewSrc] = await Promise.all([
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
      readRepoText('app/identities.tsx'),
      readRepoText('app/multiview-modeling.tsx'),
    ]);

    expect(workPreviewSrc).toContain('<FullscreenImageViewer');
    expect(workPreviewSrc).toContain('presentation="modal"');
    expect(workPreviewSrc).toContain('presentation="overlay"');
    expect(workPreviewSrc).toContain('<BottomSheetModal');
    expect(workPreviewSrc).not.toMatch(/<Modal[\s>]/);

    expect(identitiesSrc).toContain('<FullscreenImageViewer');
    expect(identitiesSrc).toContain('presentation="modal"');
    expect(identitiesSrc).toContain('centerActions={identityCenterActions}');
    expect(identitiesSrc).not.toContain('previewMediaBox');

    expect(multiviewSrc).toContain('<FullscreenImageViewer');
    expect(multiviewSrc).toContain('presentation="modal"');
  });
});
