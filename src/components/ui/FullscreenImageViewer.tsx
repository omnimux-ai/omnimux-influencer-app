import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  useExclusiveGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AmbientMediaSource } from '@/components/ui/AmbientMediaImage';
import { InkButton } from '@/components/ui/InkButton';
import {
  IMAGE_VIEWER_MAX_SCALE,
  IMAGE_VIEWER_MIN_SCALE,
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
  type ImageViewerBaseBox,
  type ImageViewerTransform,
  type ImageViewerViewMode,
} from '@/domain/influencer/image-viewer';
import { isRemoteMediaSource } from '@/domain/influencer/media-framing';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export interface FullscreenImageViewerProps {
  visible: boolean;
  source: AmbientMediaSource | null;
  aspectRatio?: number | null;
  title?: string;
  presentation?: 'modal' | 'overlay';
  onClose: () => void;
}

const DEFAULT_ASPECT_RATIO = 3 / 4;

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function getSourceIdentityKey(source: AmbientMediaSource): string {
  if (typeof source === 'string' || typeof source === 'number') {
    return String(source);
  }
  if (source && typeof source === 'object' && 'uri' in source && typeof source.uri === 'string') {
    return source.uri;
  }
  return 'object-source';
}

interface FullscreenImageViewerStageProps {
  source: AmbientMediaSource;
  sourceKey: string;
  aspectRatio?: number | null;
  title?: string;
  presentation: 'modal' | 'overlay';
  onClose: () => void;
}

function FullscreenImageViewerStage(props: FullscreenImageViewerStageProps) {
  const { source, sourceKey, aspectRatio, title, presentation, onClose } = props;
  const insets = useSafeAreaInsets();
  const { width: winWidth, height: winHeight } = useWindowDimensions();

  const isRemote = isRemoteMediaSource(source);

  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);
  const [measuredRatio, setMeasuredRatio] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(!isRemote);
  const [failed, setFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [viewMode, setViewMode] = useState<ImageViewerViewMode>('fit');
  const [rotationStep, setRotationStep] = useState(0);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [displayScale, setDisplayScale] = useState(IMAGE_VIEWER_MIN_SCALE);
  const [reduceMotion, setReduceMotion] = useState(false);

  const viewportWidth = stageSize?.width ?? (Platform.OS === 'web' ? Math.min(winWidth, 430) : winWidth);
  const viewportHeight = stageSize?.height ?? winHeight;
  const effectiveAspectRatio =
    measuredRatio ?? (isPositiveFinite(aspectRatio) ? aspectRatio : DEFAULT_ASPECT_RATIO);
  const rotationDeg = normalizeRotationDeg(rotationStep);
  const baseBox = computeViewerBaseBox({
    viewportWidth,
    viewportHeight,
    imageAspectRatio: effectiveAspectRatio,
    viewMode,
    rotationDeg,
  });

  const [scaleAnim] = useState(() => new Animated.Value(IMAGE_VIEWER_MIN_SCALE));
  const [txAnim] = useState(() => new Animated.Value(0));
  const [tyAnim] = useState(() => new Animated.Value(baseBox.initialTranslateY));
  const [dismissYAnim] = useState(() => new Animated.Value(0));
  const [backdropOpacityAnim] = useState(() => new Animated.Value(1));
  const [rotateAnim] = useState(() => new Animated.Value(0));
  const [chromeOpacityAnim] = useState(() => new Animated.Value(1));

  const combinedTranslateY = useMemo(
    () => Animated.add(tyAnim, dismissYAnim),
    [tyAnim, dismissYAnim],
  );
  const rotateInterpolate = useMemo(
    () =>
      rotateAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '90deg'],
      }),
    [rotateAnim],
  );

  const transformRef = useRef<ImageViewerTransform>({
    scale: IMAGE_VIEWER_MIN_SCALE,
    translateX: 0,
    translateY: baseBox.initialTranslateY,
  });
  const pinchStartRef = useRef<{
    transform: ImageViewerTransform;
    focalX: number;
    focalY: number;
  }>({
    transform: { scale: IMAGE_VIEWER_MIN_SCALE, translateX: 0, translateY: 0 },
    focalX: viewportWidth / 2,
    focalY: viewportHeight / 2,
  });
  const panStartRef = useRef<ImageViewerTransform>({
    scale: IMAGE_VIEWER_MIN_SCALE,
    translateX: 0,
    translateY: 0,
  });
  const isPinchingRef = useRef(false);
  const isDismissDraggingRef = useRef(false);
  const hasUserMovedRef = useRef(false);
  const lastDisplayScaleRef = useRef(IMAGE_VIEWER_MIN_SCALE);
  const lastDisplayLabelRef = useRef(formatZoomScaleLabel(IMAGE_VIEWER_MIN_SCALE));

  const viewportRef = useRef({ width: viewportWidth, height: viewportHeight });
  const baseBoxRef = useRef<ImageViewerBaseBox>(baseBox);
  const reduceMotionRef = useRef(reduceMotion);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (presentation !== 'overlay' || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [presentation]);

  const syncDisplayScale = useCallback((scaleValue: number) => {
    const nextLabel = formatZoomScaleLabel(scaleValue);
    const prevScale = lastDisplayScaleRef.current;
    const boundaryChanged =
      (scaleValue <= 1.01) !== (prevScale <= 1.01) ||
      (scaleValue > 1.05) !== (prevScale > 1.05) ||
      (scaleValue >= 3.99) !== (prevScale >= 3.99);

    if (nextLabel !== lastDisplayLabelRef.current || boundaryChanged) {
      lastDisplayLabelRef.current = nextLabel;
      lastDisplayScaleRef.current = scaleValue;
      setDisplayScale(scaleValue);
    }
  }, []);

  const applyTransform = useCallback(
    (next: ImageViewerTransform, animated: boolean) => {
      transformRef.current = next;
      syncDisplayScale(next.scale);

      if (!animated || reduceMotionRef.current) {
        scaleAnim.stopAnimation();
        txAnim.stopAnimation();
        tyAnim.stopAnimation();
        scaleAnim.setValue(next.scale);
        txAnim.setValue(next.translateX);
        tyAnim.setValue(next.translateY);
        return;
      }

      Animated.parallel([
        Animated.timing(scaleAnim, {
          toValue: next.scale,
          duration: 150,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(txAnim, {
          toValue: next.translateX,
          duration: 150,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(tyAnim, {
          toValue: next.translateY,
          duration: 150,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    },
    [scaleAnim, txAnim, tyAnim, syncDisplayScale],
  );

  // Keep framing consistent as viewport measurements or natural aspect ratio settle.
  useEffect(() => {
    if (isPinchingRef.current || isDismissDraggingRef.current) return;
    if (!hasUserMovedRef.current && transformRef.current.scale <= 1.01) {
      applyTransform(
        {
          scale: IMAGE_VIEWER_MIN_SCALE,
          translateX: 0,
          translateY: baseBox.initialTranslateY,
        },
        false,
      );
      return;
    }
    const clamped = clampViewerTransform({
      transform: transformRef.current,
      viewportWidth,
      viewportHeight,
      visualWidth: baseBox.visualWidth,
      visualHeight: baseBox.visualHeight,
    });
    if (
      Math.abs(clamped.scale - transformRef.current.scale) > 0.001 ||
      Math.abs(clamped.translateX - transformRef.current.translateX) > 0.5 ||
      Math.abs(clamped.translateY - transformRef.current.translateY) > 0.5
    ) {
      applyTransform(clamped, false);
    }
  }, [
    viewportWidth,
    viewportHeight,
    baseBox.visualWidth,
    baseBox.visualHeight,
    baseBox.initialTranslateY,
    applyTransform,
  ]);

  const setChromeVisibility = useCallback(
    (nextVisible: boolean) => {
      setChromeVisible(nextVisible);
      chromeOpacityAnim.stopAnimation();
      if (reduceMotionRef.current) {
        chromeOpacityAnim.setValue(nextVisible ? 1 : 0);
        return;
      }
      Animated.timing(chromeOpacityAnim, {
        toValue: nextVisible ? 1 : 0,
        duration: 140,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    },
    [chromeOpacityAnim],
  );

  const toggleChrome = useCallback(() => {
    setChromeVisibility(!chromeVisible);
  }, [chromeVisible, setChromeVisibility]);

  const handleSelectViewMode = useCallback(
    (nextMode: ImageViewerViewMode) => {
      if (nextMode === viewMode) return;
      void Haptics.selectionAsync().catch(() => undefined);
      hasUserMovedRef.current = false;
      setViewMode(nextMode);
      const nextBox = computeViewerBaseBox({
        viewportWidth: viewportRef.current.width,
        viewportHeight: viewportRef.current.height,
        imageAspectRatio: effectiveAspectRatio,
        viewMode: nextMode,
        rotationDeg,
      });
      applyTransform(
        {
          scale: IMAGE_VIEWER_MIN_SCALE,
          translateX: 0,
          translateY: nextBox.initialTranslateY,
        },
        true,
      );
    },
    [viewMode, effectiveAspectRatio, rotationDeg, applyTransform],
  );

  const handleStepZoom = useCallback(
    (direction: 'in' | 'out') => {
      const targetScale = resolveNextZoomStep(transformRef.current.scale, direction);
      if (Math.abs(targetScale - transformRef.current.scale) < 0.01) return;
      void Haptics.selectionAsync().catch(() => undefined);
      hasUserMovedRef.current = targetScale > 1.01;
      const box = baseBoxRef.current;
      const next = computeSteppedZoomTransform({
        currentTransform: transformRef.current,
        targetScale,
        viewportWidth: viewportRef.current.width,
        viewportHeight: viewportRef.current.height,
        visualWidth: box.visualWidth,
        visualHeight: box.visualHeight,
        initialTranslateY: box.initialTranslateY,
      });
      applyTransform(next, true);
    },
    [applyTransform],
  );

  const handleResetOrZoom = useCallback(() => {
    void Haptics.selectionAsync().catch(() => undefined);
    const box = baseBoxRef.current;
    const zoomingIn = transformRef.current.scale <= 1.05;
    hasUserMovedRef.current = zoomingIn;
    const next = computeSteppedZoomTransform({
      currentTransform: transformRef.current,
      targetScale: zoomingIn ? 2.5 : IMAGE_VIEWER_MIN_SCALE,
      viewportWidth: viewportRef.current.width,
      viewportHeight: viewportRef.current.height,
      visualWidth: box.visualWidth,
      visualHeight: box.visualHeight,
      initialTranslateY: box.initialTranslateY,
    });
    applyTransform(next, true);
  }, [applyTransform]);

  const handleRotateClockwise = useCallback(() => {
    void Haptics.selectionAsync().catch(() => undefined);
    hasUserMovedRef.current = false;
    const nextStep = rotationStep + 1;
    setRotationStep(nextStep);
    const nextDeg = normalizeRotationDeg(nextStep);
    const nextBox = computeViewerBaseBox({
      viewportWidth: viewportRef.current.width,
      viewportHeight: viewportRef.current.height,
      imageAspectRatio: effectiveAspectRatio,
      viewMode,
      rotationDeg: nextDeg,
    });
    rotateAnim.stopAnimation();
    if (reduceMotionRef.current) {
      rotateAnim.setValue(nextStep);
    } else {
      Animated.timing(rotateAnim, {
        toValue: nextStep,
        duration: 150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
    applyTransform(
      {
        scale: IMAGE_VIEWER_MIN_SCALE,
        translateX: 0,
        translateY: nextBox.initialTranslateY,
      },
      true,
    );
  }, [rotationStep, effectiveAspectRatio, viewMode, rotateAnim, applyTransform]);

  const resetZoomToResting = useCallback(() => {
    hasUserMovedRef.current = false;
    const box = baseBoxRef.current;
    applyTransform(
      {
        scale: IMAGE_VIEWER_MIN_SCALE,
        translateX: 0,
        translateY: box.initialTranslateY,
      },
      true,
    );
  }, [applyTransform]);

  const toggleChromeRef = useRef(toggleChrome);
  const stepZoomRef = useRef(handleStepZoom);
  const rotateActionRef = useRef(handleRotateClockwise);
  const resetZoomRef = useRef(resetZoomToResting);

  useEffect(() => {
    viewportRef.current = { width: viewportWidth, height: viewportHeight };
    baseBoxRef.current = baseBox;
    reduceMotionRef.current = reduceMotion;
    onCloseRef.current = onClose;
    toggleChromeRef.current = toggleChrome;
    stepZoomRef.current = handleStepZoom;
    rotateActionRef.current = handleRotateClockwise;
    resetZoomRef.current = resetZoomToResting;
  }, [
    viewportWidth,
    viewportHeight,
    baseBox,
    reduceMotion,
    onClose,
    toggleChrome,
    handleStepZoom,
    handleRotateClockwise,
    resetZoomToResting,
  ]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        stepZoomRef.current('in');
      } else if (event.key === '-') {
        event.preventDefault();
        stepZoomRef.current('out');
      } else if (event.key === '0') {
        event.preventDefault();
        resetZoomRef.current();
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        rotateActionRef.current();
      }
    };

    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const box = baseBoxRef.current;
      const { width: vw, height: vh } = viewportRef.current;
      const current = transformRef.current;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextScale = Math.min(
        IMAGE_VIEWER_MAX_SCALE,
        Math.max(IMAGE_VIEWER_MIN_SCALE, current.scale * factor),
      );
      if (Math.abs(nextScale - current.scale) < 0.002) return;
      hasUserMovedRef.current = nextScale > 1.01;
      const frameLeft = Math.max(0, (window.innerWidth - vw) / 2);
      const localX = Math.min(vw, Math.max(0, event.clientX - frameLeft));
      const localY = Math.min(vh, Math.max(0, event.clientY));
      const ratio = nextScale / current.scale;
      const focalX = localX - vw / 2;
      const focalY = localY - vh / 2;
      const unclamped: ImageViewerTransform =
        nextScale <= 1.01
          ? { scale: IMAGE_VIEWER_MIN_SCALE, translateX: 0, translateY: box.initialTranslateY }
          : {
              scale: nextScale,
              translateX: focalX - ratio * (focalX - current.translateX),
              translateY: focalY - ratio * (focalY - current.translateY),
            };
      const clamped = clampViewerTransform({
        transform: unclamped,
        viewportWidth: vw,
        viewportHeight: vh,
        visualWidth: box.visualWidth,
        visualHeight: box.visualHeight,
      });
      applyTransform(clamped, false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('wheel', onWheel);
    };
  }, [applyTransform]);

  const snapDismissBack = useCallback(() => {
    dismissYAnim.stopAnimation();
    backdropOpacityAnim.stopAnimation();
    if (reduceMotionRef.current) {
      dismissYAnim.setValue(0);
      backdropOpacityAnim.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.timing(dismissYAnim, {
        toValue: 0,
        duration: 140,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacityAnim, {
        toValue: 1,
        duration: 140,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [dismissYAnim, backdropOpacityAnim]);

  const pinchGesture = usePinchGesture({
    disableReanimated: true,
    enabled: !failed,
    onActivate: (event) => {
      isPinchingRef.current = true;
      hasUserMovedRef.current = true;
      if (isDismissDraggingRef.current) {
        isDismissDraggingRef.current = false;
        snapDismissBack();
      }
      pinchStartRef.current = {
        transform: { ...transformRef.current },
        focalX: finiteNumber(event.focalX, viewportRef.current.width / 2),
        focalY: finiteNumber(event.focalY, viewportRef.current.height / 2),
      };
    },
    onUpdate: (event) => {
      const start = pinchStartRef.current;
      const { width: vw, height: vh } = viewportRef.current;
      const next = computePinchTransform({
        startTransform: start.transform,
        gestureScale: event.scale,
        startFocalX: start.focalX,
        startFocalY: start.focalY,
        currentFocalX: finiteNumber(event.focalX, start.focalX),
        currentFocalY: finiteNumber(event.focalY, start.focalY),
        viewportWidth: vw,
        viewportHeight: vh,
      });
      applyTransform(next, false);
    },
    onDeactivate: () => {
      if (!isPinchingRef.current) return;
      isPinchingRef.current = false;
      const box = baseBoxRef.current;
      const clamped = clampViewerTransform({
        transform: transformRef.current,
        viewportWidth: viewportRef.current.width,
        viewportHeight: viewportRef.current.height,
        visualWidth: box.visualWidth,
        visualHeight: box.visualHeight,
      });
      hasUserMovedRef.current = clamped.scale > 1.01;
      applyTransform(clamped, true);
    },
    onFinalize: () => {
      if (!isPinchingRef.current) return;
      isPinchingRef.current = false;
      const box = baseBoxRef.current;
      const clamped = clampViewerTransform({
        transform: transformRef.current,
        viewportWidth: viewportRef.current.width,
        viewportHeight: viewportRef.current.height,
        visualWidth: box.visualWidth,
        visualHeight: box.visualHeight,
      });
      hasUserMovedRef.current = clamped.scale > 1.01;
      applyTransform(clamped, true);
    },
  });

  const panGesture = usePanGesture({
    disableReanimated: true,
    enabled: !failed,
    maxPointers: 1,
    minDistance: 6,
    onActivate: () => {
      if (isPinchingRef.current) return;
      panStartRef.current = { ...transformRef.current };
      isDismissDraggingRef.current = false;
    },
    onUpdate: (event) => {
      if (isPinchingRef.current) return;
      const box = baseBoxRef.current;
      const { width: vw, height: vh } = viewportRef.current;
      const start = panStartRef.current;
      const { maxY } = computePanBounds({
        viewportWidth: vw,
        viewportHeight: vh,
        visualWidth: box.visualWidth,
        visualHeight: box.visualHeight,
        scale: start.scale,
      });
      if (
        isDismissDraggingRef.current ||
        shouldPanDragDismiss({
          scale: start.scale,
          maxPanY: maxY,
          currentTranslateY: start.translateY,
          translationY: event.translationY,
          translationX: event.translationX,
        })
      ) {
        isDismissDraggingRef.current = true;
        const dy = Math.max(0, event.translationY);
        dismissYAnim.setValue(dy);
        backdropOpacityAnim.setValue(computeDismissBackdropOpacity(dy, vh));
        return;
      }
      hasUserMovedRef.current = true;
      const clamped = clampViewerTransform({
        transform: {
          scale: start.scale,
          translateX: start.translateX + event.translationX,
          translateY: start.translateY + event.translationY,
        },
        viewportWidth: vw,
        viewportHeight: vh,
        visualWidth: box.visualWidth,
        visualHeight: box.visualHeight,
      });
      applyTransform(clamped, false);
    },
    onDeactivate: (event) => {
      if (!isDismissDraggingRef.current) return;
      isDismissDraggingRef.current = false;
      if (
        !event.canceled &&
        shouldDismissOnDragEnd({
          translationY: event.translationY,
          velocityY: event.velocityY,
        })
      ) {
        onCloseRef.current();
        return;
      }
      snapDismissBack();
    },
    onFinalize: () => {
      if (!isDismissDraggingRef.current) return;
      isDismissDraggingRef.current = false;
      snapDismissBack();
    },
  });

  const doubleTapGesture = useTapGesture({
    disableReanimated: true,
    enabled: !failed,
    numberOfTaps: 2,
    maxDelay: 240,
    onDeactivate: (event) => {
      if (event.canceled) return;
      void Haptics.selectionAsync().catch(() => undefined);
      const box = baseBoxRef.current;
      const next = computeDoubleTapTransform({
        currentTransform: transformRef.current,
        tapX: finiteNumber(event.x, viewportRef.current.width / 2),
        tapY: finiteNumber(event.y, viewportRef.current.height / 2),
        viewportWidth: viewportRef.current.width,
        viewportHeight: viewportRef.current.height,
        visualWidth: box.visualWidth,
        visualHeight: box.visualHeight,
        initialTranslateY: box.initialTranslateY,
      });
      hasUserMovedRef.current = next.scale > 1.01;
      applyTransform(next, true);
    },
  });

  const singleTapGesture = useTapGesture({
    disableReanimated: true,
    enabled: !failed,
    numberOfTaps: 1,
    maxDuration: 250,
    onDeactivate: (event) => {
      if (event.canceled) return;
      toggleChromeRef.current();
    },
  });

  const tapsGesture = useExclusiveGestures(doubleTapGesture, singleTapGesture);
  const composedGesture = useSimultaneousGestures(pinchGesture, panGesture, tapsGesture);

  const handleStageLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    setStageSize((prev) =>
      prev && Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
        ? prev
        : { width, height },
    );
  };

  const displayLabel = formatZoomScaleLabel(displayScale);
  const canZoomOut = displayScale > 1.01;
  const canZoomIn = displayScale < 3.99;
  const isZoomed = displayScale > 1.05;

  return (
    <View style={styles.root}>
      <Animated.View
        pointerEvents="none"
        style={[styles.backdrop, { opacity: backdropOpacityAnim }]}
      />

      <GestureDetector gesture={composedGesture}>
        <Animated.View
          collapsable={false}
          onLayout={handleStageLayout}
          accessibilityLabel={title ? `${title} 全屏预览` : '全屏图片预览'}
          style={styles.stage}
        >
          {failed ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>图片加载失败</Text>
              <InkButton
                label="重试"
                variant="secondary"
                onPress={() => {
                  setFailed(false);
                  setLoaded(false);
                  setRetryKey((k) => k + 1);
                }}
              />
            </View>
          ) : (
            <Animated.View
              style={{
                width: baseBox.unrotatedWidth,
                height: baseBox.unrotatedHeight,
                transform: [
                  { translateX: txAnim },
                  { translateY: combinedTranslateY },
                  { scale: scaleAnim },
                  { rotate: rotateInterpolate },
                ],
              }}
            >
              <Image
                key={`${sourceKey}:${retryKey}`}
                source={source}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition="center"
                allowDownscaling={false}
                cachePolicy="memory-disk"
                priority="high"
                accessibilityLabel={title ?? '全屏预览图片'}
                onLoad={(event) => {
                  setLoaded(true);
                  setFailed(false);
                  const w = event.source?.width;
                  const h = event.source?.height;
                  if (isPositiveFinite(w) && isPositiveFinite(h)) {
                    setMeasuredRatio(w / h);
                  }
                }}
                onError={() => {
                  setLoaded(true);
                  setFailed(true);
                }}
              />
            </Animated.View>
          )}

          {!loaded && !failed && isRemote ? (
            <View pointerEvents="none" style={styles.loadingOverlay}>
              <ActivityIndicator size="small" color={COLORS.textMuted} />
            </View>
          ) : null}
        </Animated.View>
      </GestureDetector>

      <Animated.View
        pointerEvents={chromeVisible ? 'box-none' : 'none'}
        style={[styles.chromeLayer, { opacity: chromeOpacityAnim }]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="退出全屏预览"
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            onClose();
          }}
          style={({ pressed }) => [
            styles.closeBtn,
            { top: Math.max(insets.top + 8, 16) },
            pressed && styles.pressed,
          ]}
        >
          <X size={20} color={COLORS.textPrimary} strokeWidth={2} />
        </Pressable>

        <View
          pointerEvents={chromeVisible ? 'box-none' : 'none'}
          style={[styles.toolbarWrap, { bottom: Math.max(insets.bottom + 14, 22) }]}
        >
          <View style={styles.toolbar}>
            <View style={styles.modeTrack} accessibilityRole="tablist">
              <Pressable
                accessibilityRole="tab"
                accessibilityLabel="适应屏幕"
                accessibilityState={{ selected: viewMode === 'fit' }}
                onPress={() => handleSelectViewMode('fit')}
                style={({ pressed }) => [
                  styles.modeBtn,
                  viewMode === 'fit' && styles.modeBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.modeText, viewMode === 'fit' && styles.modeTextActive]}>
                  适应
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityLabel="铺满全屏"
                accessibilityState={{ selected: viewMode === 'fill' }}
                onPress={() => handleSelectViewMode('fill')}
                style={({ pressed }) => [
                  styles.modeBtn,
                  viewMode === 'fill' && styles.modeBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.modeText, viewMode === 'fill' && styles.modeTextActive]}>
                  铺满
                </Text>
              </Pressable>
            </View>

            <View style={styles.divider} />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="缩小图片"
              accessibilityState={{ disabled: !canZoomOut }}
              disabled={!canZoomOut}
              onPress={() => handleStepZoom('out')}
              style={({ pressed }) => [
                styles.iconBtn,
                !canZoomOut && styles.btnDisabled,
                pressed && canZoomOut && styles.pressed,
              ]}
            >
              <ZoomOut size={18} color={COLORS.textPrimary} strokeWidth={1.75} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isZoomed ? `重置缩放 ${displayLabel}` : `快速放大 ${displayLabel}`}
              onPress={handleResetOrZoom}
              style={({ pressed }) => [styles.scaleBtn, pressed && styles.pressed]}
            >
              <Text style={[styles.scaleText, isZoomed && styles.scaleTextActive]}>
                {displayLabel}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="放大图片"
              accessibilityState={{ disabled: !canZoomIn }}
              disabled={!canZoomIn}
              onPress={() => handleStepZoom('in')}
              style={({ pressed }) => [
                styles.iconBtn,
                !canZoomIn && styles.btnDisabled,
                pressed && canZoomIn && styles.pressed,
              ]}
            >
              <ZoomIn size={18} color={COLORS.textPrimary} strokeWidth={1.75} />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="旋转 90 度"
              onPress={handleRotateClockwise}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <RotateCw size={18} color={COLORS.textPrimary} strokeWidth={1.75} />
            </Pressable>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

export function FullscreenImageViewer(props: FullscreenImageViewerProps) {
  const presentation = props.presentation ?? 'overlay';
  const activeSourceKey = props.source ? getSourceIdentityKey(props.source) : 'none';

  if (presentation === 'modal') {
    return (
      <Modal
        visible={props.visible && props.source !== null}
        transparent
        animationType={Platform.OS === 'web' ? 'none' : 'fade'}
        presentationStyle="overFullScreen"
        onRequestClose={props.onClose}
      >
        <View style={styles.modalBackdrop}>
          <GestureHandlerRootView style={styles.modalRoot}>
            {props.visible && props.source !== null ? (
              <FullscreenImageViewerStage
                key={activeSourceKey}
                source={props.source}
                sourceKey={activeSourceKey}
                aspectRatio={props.aspectRatio}
                title={props.title}
                presentation="modal"
                onClose={props.onClose}
              />
            ) : null}
          </GestureHandlerRootView>
        </View>
      </Modal>
    );
  }

  if (!props.visible || props.source === null) {
    return null;
  }

  return (
    <View style={[StyleSheet.absoluteFill, styles.overlayRoot]} accessibilityViewIsModal>
      <FullscreenImageViewerStage
        key={activeSourceKey}
        source={props.source}
        sourceKey={activeSourceKey}
        aspectRatio={props.aspectRatio}
        title={props.title}
        presentation="overlay"
        onClose={props.onClose}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    ...(Platform.OS === 'web'
      ? {
          backgroundColor: '#050507',
          alignItems: 'center',
        }
      : null),
  },
  modalRoot: {
    flex: 1,
    ...(Platform.OS === 'web'
      ? {
          width: '100%',
          maxWidth: 430,
          alignSelf: 'center',
        }
      : null),
  },
  overlayRoot: {
    zIndex: 950,
    elevation: 24,
  },
  root: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.bgApp,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorCard: {
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    gap: 12,
  },
  errorText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  chromeLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  closeBtn: {
    position: 'absolute',
    right: 16,
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.floatingChrome,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbarWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    gap: 2,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.floatingChrome,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  modeTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  modeBtn: {
    minWidth: 48,
    height: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnActive: {
    backgroundColor: COLORS.brandRoseBg,
  },
  modeText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  modeTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  divider: {
    width: 1,
    height: 20,
    marginHorizontal: 4,
    backgroundColor: COLORS.borderLight,
  },
  iconBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scaleBtn: {
    minWidth: 48,
    height: TOUCH_TARGET_MIN,
    paddingHorizontal: 4,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scaleText: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: COLORS.textPrimary,
  },
  scaleTextActive: {
    color: COLORS.brandRose,
  },
  btnDisabled: {
    opacity: 0.42,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
