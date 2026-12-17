export const IMAGE_VIEWER_MIN_SCALE = 1;
export const IMAGE_VIEWER_MAX_SCALE = 4;
export const IMAGE_VIEWER_DOUBLE_TAP_SCALE = 2.5;
export const IMAGE_VIEWER_ZOOM_STEPS = [1, 1.5, 2.5, 4] as const;
export const IMAGE_VIEWER_RUBBER_MIN_SCALE = 0.78;
export const IMAGE_VIEWER_RUBBER_MAX_SCALE = 4.6;
export const IMAGE_VIEWER_DISMISS_DISTANCE = 110;
export const IMAGE_VIEWER_DISMISS_VELOCITY = 720;

export type ImageViewerViewMode = 'fit' | 'fill';
export type ImageViewerRotationDeg = 0 | 90 | 180 | 270;

export interface ImageViewerTransform {
  scale: number;
  translateX: number;
  translateY: number;
}

export interface ImageViewerBaseBox {
  unrotatedWidth: number;
  unrotatedHeight: number;
  visualWidth: number;
  visualHeight: number;
  initialTranslateY: number;
}

const DEFAULT_IMAGE_ASPECT_RATIO = 3 / 4;
const ZOOM_STEP_EPSILON = 0.06;

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * Normalizes any integer rotation step into clockwise quarter-turn degrees.
 */
export function normalizeRotationDeg(rotationStep: number): ImageViewerRotationDeg {
  if (!Number.isFinite(rotationStep)) return 0;
  const mod = ((Math.trunc(rotationStep) % 4) + 4) % 4;
  if (mod === 1) return 90;
  if (mod === 2) return 180;
  if (mod === 3) return 270;
  return 0;
}

/**
 * Computes unrotated layout dimensions and screen-space visual bounds for
 * `fit` (contain) and `fill` (cover) modes across 90-degree rotations.
 */
export function computeViewerBaseBox(params: {
  viewportWidth: number;
  viewportHeight: number;
  imageAspectRatio: number;
  viewMode: ImageViewerViewMode;
  rotationDeg: ImageViewerRotationDeg;
}): ImageViewerBaseBox {
  const viewportWidth = isPositiveFinite(params.viewportWidth) ? params.viewportWidth : 1;
  const viewportHeight = isPositiveFinite(params.viewportHeight) ? params.viewportHeight : 1;
  const aspectRatio = isPositiveFinite(params.imageAspectRatio)
    ? params.imageAspectRatio
    : DEFAULT_IMAGE_ASPECT_RATIO;

  const swapped = params.rotationDeg === 90 || params.rotationDeg === 270;
  const visualRatio = swapped ? 1 / aspectRatio : aspectRatio;
  const viewportRatio = viewportWidth / viewportHeight;

  let visualWidth: number;
  let visualHeight: number;
  if (params.viewMode === 'fit') {
    if (visualRatio >= viewportRatio) {
      visualWidth = viewportWidth;
      visualHeight = viewportWidth / visualRatio;
    } else {
      visualHeight = viewportHeight;
      visualWidth = viewportHeight * visualRatio;
    }
  } else if (visualRatio >= viewportRatio) {
    visualHeight = viewportHeight;
    visualWidth = viewportHeight * visualRatio;
  } else {
    visualWidth = viewportWidth;
    visualHeight = viewportWidth / visualRatio;
  }

  const unrotatedWidth = swapped ? visualHeight : visualWidth;
  const unrotatedHeight = swapped ? visualWidth : visualHeight;

  // Bias initial fill framing slightly toward the upper portrait region so faces stay framed.
  const initialTranslateY =
    params.viewMode === 'fill' &&
    params.rotationDeg === 0 &&
    visualHeight > viewportHeight + 1
      ? Math.round(((visualHeight - viewportHeight) / 2) * 0.35)
      : 0;

  return {
    unrotatedWidth,
    unrotatedHeight,
    visualWidth,
    visualHeight,
    initialTranslateY,
  };
}

/**
 * Computes symmetric pan limits around the centered viewport for the scaled visual box.
 */
export function computePanBounds(params: {
  viewportWidth: number;
  viewportHeight: number;
  visualWidth: number;
  visualHeight: number;
  scale: number;
}): { maxX: number; maxY: number } {
  const viewportWidth = isPositiveFinite(params.viewportWidth) ? params.viewportWidth : 0;
  const viewportHeight = isPositiveFinite(params.viewportHeight) ? params.viewportHeight : 0;
  const visualWidth = isPositiveFinite(params.visualWidth) ? params.visualWidth : 0;
  const visualHeight = isPositiveFinite(params.visualHeight) ? params.visualHeight : 0;
  const scale = isPositiveFinite(params.scale) ? params.scale : IMAGE_VIEWER_MIN_SCALE;

  const maxX = normalizeZero(Math.max(0, (visualWidth * scale - viewportWidth) / 2));
  const maxY = normalizeZero(Math.max(0, (visualHeight * scale - viewportHeight) / 2));
  return { maxX, maxY };
}

/**
 * Clamps zoom scale and translation offsets within safe viewport boundaries.
 */
export function clampViewerTransform(params: {
  transform: ImageViewerTransform;
  viewportWidth: number;
  viewportHeight: number;
  visualWidth: number;
  visualHeight: number;
  minScale?: number;
  maxScale?: number;
}): ImageViewerTransform {
  const rawMin = finiteOr(params.minScale, IMAGE_VIEWER_MIN_SCALE);
  const rawMax = finiteOr(params.maxScale, IMAGE_VIEWER_MAX_SCALE);
  const minScale = Math.min(rawMin, rawMax);
  const maxScale = Math.max(rawMin, rawMax);
  const scale = clamp(finiteOr(params.transform.scale, IMAGE_VIEWER_MIN_SCALE), minScale, maxScale);

  const { maxX, maxY } = computePanBounds({
    viewportWidth: params.viewportWidth,
    viewportHeight: params.viewportHeight,
    visualWidth: params.visualWidth,
    visualHeight: params.visualHeight,
    scale,
  });

  return {
    scale,
    translateX: normalizeZero(clamp(finiteOr(params.transform.translateX, 0), -maxX, maxX)),
    translateY: normalizeZero(clamp(finiteOr(params.transform.translateY, 0), -maxY, maxY)),
  };
}

/**
 * Computes live pinch zoom + two-finger focal-point translation with rubber-band bounds.
 */
export function computePinchTransform(params: {
  startTransform: ImageViewerTransform;
  gestureScale: number;
  startFocalX: number;
  startFocalY: number;
  currentFocalX: number;
  currentFocalY: number;
  viewportWidth: number;
  viewportHeight: number;
}): ImageViewerTransform {
  const startScale = isPositiveFinite(params.startTransform.scale)
    ? params.startTransform.scale
    : IMAGE_VIEWER_MIN_SCALE;
  const gestureScale = isPositiveFinite(params.gestureScale) ? params.gestureScale : 1;
  const nextScale = clamp(
    startScale * gestureScale,
    IMAGE_VIEWER_RUBBER_MIN_SCALE,
    IMAGE_VIEWER_RUBBER_MAX_SCALE,
  );
  const ratio = nextScale / startScale;

  const centerX = finiteOr(params.viewportWidth, 0) / 2;
  const centerY = finiteOr(params.viewportHeight, 0) / 2;
  const f0x = finiteOr(params.startFocalX, centerX) - centerX;
  const f0y = finiteOr(params.startFocalY, centerY) - centerY;
  const f1x = finiteOr(params.currentFocalX, centerX) - centerX;
  const f1y = finiteOr(params.currentFocalY, centerY) - centerY;
  const startTx = finiteOr(params.startTransform.translateX, 0);
  const startTy = finiteOr(params.startTransform.translateY, 0);

  return {
    scale: nextScale,
    translateX: normalizeZero(f1x - ratio * (f0x - startTx)),
    translateY: normalizeZero(f1y - ratio * (f0y - startTy)),
  };
}

/**
 * Toggles between resting scale (`1.0×`) and focal-anchored `2.5×` zoom on double-tap.
 */
export function computeDoubleTapTransform(params: {
  currentTransform: ImageViewerTransform;
  tapX: number;
  tapY: number;
  viewportWidth: number;
  viewportHeight: number;
  visualWidth: number;
  visualHeight: number;
  initialTranslateY?: number;
}): ImageViewerTransform {
  const currentScale = isPositiveFinite(params.currentTransform.scale)
    ? params.currentTransform.scale
    : IMAGE_VIEWER_MIN_SCALE;

  if (currentScale > 1.05) {
    return clampViewerTransform({
      transform: {
        scale: IMAGE_VIEWER_MIN_SCALE,
        translateX: 0,
        translateY: finiteOr(params.initialTranslateY, 0),
      },
      viewportWidth: params.viewportWidth,
      viewportHeight: params.viewportHeight,
      visualWidth: params.visualWidth,
      visualHeight: params.visualHeight,
    });
  }

  const targetScale = IMAGE_VIEWER_DOUBLE_TAP_SCALE;
  const ratio = targetScale / currentScale;
  const centerX = finiteOr(params.viewportWidth, 0) / 2;
  const centerY = finiteOr(params.viewportHeight, 0) / 2;
  const focalX = finiteOr(params.tapX, centerX) - centerX;
  const focalY = finiteOr(params.tapY, centerY) - centerY;
  const currentTx = finiteOr(params.currentTransform.translateX, 0);
  const currentTy = finiteOr(params.currentTransform.translateY, 0);

  return clampViewerTransform({
    transform: {
      scale: targetScale,
      translateX: focalX - ratio * (focalX - currentTx),
      translateY: focalY - ratio * (focalY - currentTy),
    },
    viewportWidth: params.viewportWidth,
    viewportHeight: params.viewportHeight,
    visualWidth: params.visualWidth,
    visualHeight: params.visualHeight,
  });
}

/**
 * Resolves the next zoom preset step (`1 -> 1.5 -> 2.5 -> 4`) for button/keyboard controls.
 */
export function resolveNextZoomStep(currentScale: number, direction: 'in' | 'out'): number {
  const scale = isPositiveFinite(currentScale) ? currentScale : IMAGE_VIEWER_MIN_SCALE;
  if (direction === 'in') {
    for (const step of IMAGE_VIEWER_ZOOM_STEPS) {
      if (step > scale + ZOOM_STEP_EPSILON) {
        return step;
      }
    }
    return IMAGE_VIEWER_MAX_SCALE;
  }

  for (let i = IMAGE_VIEWER_ZOOM_STEPS.length - 1; i >= 0; i -= 1) {
    const step = IMAGE_VIEWER_ZOOM_STEPS[i];
    if (step < scale - ZOOM_STEP_EPSILON) {
      return step;
    }
  }
  return IMAGE_VIEWER_MIN_SCALE;
}

/**
 * Computes a clamped transform when stepping zoom scale via toolbar buttons or wheel.
 */
export function computeSteppedZoomTransform(params: {
  currentTransform: ImageViewerTransform;
  targetScale: number;
  viewportWidth: number;
  viewportHeight: number;
  visualWidth: number;
  visualHeight: number;
  initialTranslateY?: number;
}): ImageViewerTransform {
  const targetScale = clamp(
    finiteOr(params.targetScale, IMAGE_VIEWER_MIN_SCALE),
    IMAGE_VIEWER_MIN_SCALE,
    IMAGE_VIEWER_MAX_SCALE,
  );

  if (targetScale <= 1.01) {
    return clampViewerTransform({
      transform: {
        scale: IMAGE_VIEWER_MIN_SCALE,
        translateX: 0,
        translateY: finiteOr(params.initialTranslateY, 0),
      },
      viewportWidth: params.viewportWidth,
      viewportHeight: params.viewportHeight,
      visualWidth: params.visualWidth,
      visualHeight: params.visualHeight,
    });
  }

  const currentScale = isPositiveFinite(params.currentTransform.scale)
    ? params.currentTransform.scale
    : IMAGE_VIEWER_MIN_SCALE;
  const ratio = targetScale / currentScale;

  return clampViewerTransform({
    transform: {
      scale: targetScale,
      translateX: finiteOr(params.currentTransform.translateX, 0) * ratio,
      translateY: finiteOr(params.currentTransform.translateY, 0) * ratio,
    },
    viewportWidth: params.viewportWidth,
    viewportHeight: params.viewportHeight,
    visualWidth: params.visualWidth,
    visualHeight: params.visualHeight,
  });
}

/**
 * Determines whether a single-finger drag at resting zoom should initiate pull-to-dismiss.
 */
export function shouldPanDragDismiss(params: {
  scale: number;
  maxPanY: number;
  currentTranslateY: number;
  translationY: number;
  translationX: number;
}): boolean {
  const scale = isPositiveFinite(params.scale) ? params.scale : IMAGE_VIEWER_MIN_SCALE;
  const maxPanY = finiteOr(params.maxPanY, 0);
  const translationY = finiteOr(params.translationY, 0);
  const translationX = finiteOr(params.translationX, 0);

  return (
    scale <= 1.02 &&
    maxPanY <= 1 &&
    translationY > 8 &&
    Math.abs(translationY) > Math.abs(translationX) * 1.15
  );
}

/**
 * Determines whether releasing a pull-to-dismiss drag should close the viewer.
 */
export function shouldDismissOnDragEnd(params: {
  translationY: number;
  velocityY: number;
}): boolean {
  const translationY = finiteOr(params.translationY, 0);
  const velocityY = finiteOr(params.velocityY, 0);
  return (
    translationY > IMAGE_VIEWER_DISMISS_DISTANCE ||
    (translationY > 36 && velocityY > IMAGE_VIEWER_DISMISS_VELOCITY)
  );
}

/**
 * Maps pull-to-dismiss downward drag offset to backdrop opacity (`1.0` -> `0.35`).
 */
export function computeDismissBackdropOpacity(
  translationY: number,
  viewportHeight: number,
): number {
  if (!Number.isFinite(translationY) || translationY <= 0) return 1;
  const distance = isPositiveFinite(viewportHeight) ? viewportHeight * 0.45 : 360;
  const progress = Math.min(1, translationY / distance);
  return Number((1 - progress * 0.65).toFixed(4));
}

/**
 * Formats zoom scale into a tabular readout label (for example `1.0×` or `2.5×`).
 */
export function formatZoomScaleLabel(scale: number): string {
  const clamped = clamp(
    finiteOr(scale, IMAGE_VIEWER_MIN_SCALE),
    IMAGE_VIEWER_MIN_SCALE,
    IMAGE_VIEWER_MAX_SCALE,
  );
  return `${clamped.toFixed(1)}×`;
}
