import * as Haptics from 'expo-haptics';
import { Image, type ImageLoadEventData } from 'expo-image';
import { ChevronLeft, MoreHorizontal } from 'lucide-react-native';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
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
import { GlassSurface } from '@/components/ui/GlassSurface';
import { InkButton } from '@/components/ui/InkButton';
import { ToastHost } from '@/components/ui/ToastHost';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import {
  PhotoFilmstripScrubber,
  type PhotoFilmstripItem,
} from '@/components/ui/PhotoFilmstripScrubber';
import {
  GALLERY_PAGE_GAP,
  SCRUBBER_ACTIVE_HEIGHT,
  computeGalleryDragOffset,
  resolveGallerySwipeDecision,
  shouldStartGalleryHorizontalSwipe,
} from '@/domain/influencer/identity-photos-grid';
import {
  IMAGE_VIEWER_MAX_SCALE,
  IMAGE_VIEWER_MIN_SCALE,
  clampViewerTransform,
  computeDismissBackdropOpacity,
  computeDoubleTapTransform,
  computeFullscreenFitBox,
  computePanBounds,
  computePinchTransform,
  shouldAutoHideChromeForScale,
  shouldDismissOnDragEnd,
  shouldPanDragDismiss,
  type ImageViewerFitBox,
  type ImageViewerTransform,
} from '@/domain/influencer/image-viewer';
import { isRemoteMediaSource } from '@/domain/influencer/media-framing';
import { useToastStore } from '@/stores/toast-store';
import { useT } from '@/i18n';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export type FullscreenImageViewerActionTone = 'default' | 'active' | 'success' | 'danger';

export interface FullscreenImageViewerActionItem {
  key: string;
  label: string;
  accessibilityLabel?: string;
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  trailingLabel?: string;
  tone?: FullscreenImageViewerActionTone;
  loading?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

export interface FullscreenGalleryItem {
  key: string;
  source: AmbientMediaSource;
  thumbnailSource?: AmbientMediaSource;
  aspectRatio?: number | null;
  title?: string;
  isMarked?: boolean;
  useContainThumbnail?: boolean;
}

export interface FullscreenImageViewerProps {
  visible: boolean;
  source: AmbientMediaSource | null;
  aspectRatio?: number | null;
  title?: string;
  presentation?: 'modal' | 'overlay';
  onClose: () => void;
  onDismiss?: () => void;
  leftAction?: FullscreenImageViewerActionItem | null;
  centerActions?: FullscreenImageViewerActionItem[];
  rightAction?: FullscreenImageViewerActionItem | null;
  moreActions?: FullscreenImageViewerActionItem[];
  footerNotice?: ReactNode;
  footerTopAccessory?: ReactNode;
  overlay?: ReactNode;
  onImageLoad?: (event: ImageLoadEventData) => void;
  galleryItems?: readonly FullscreenGalleryItem[];
  activeIndex?: number;
  onActiveIndexChange?: (nextIndex: number) => void;
  onEndReached?: () => void;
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

function resolveToneColor(tone: FullscreenImageViewerActionTone | undefined, accentPrimary: string): string {
  if (tone === 'success') return COLORS.success;
  if (tone === 'active') return accentPrimary;
  if (tone === 'danger') return COLORS.error;
  return COLORS.textPrimary;
}

interface FullscreenImageViewerStageProps {
  source: AmbientMediaSource;
  sourceKey: string;
  aspectRatio?: number | null;
  title?: string;
  presentation: 'modal' | 'overlay';
  onClose: () => void;
  leftAction?: FullscreenImageViewerActionItem | null;
  centerActions?: FullscreenImageViewerActionItem[];
  rightAction?: FullscreenImageViewerActionItem | null;
  moreActions?: FullscreenImageViewerActionItem[];
  footerNotice?: ReactNode;
  footerTopAccessory?: ReactNode;
  onImageLoad?: (event: ImageLoadEventData) => void;
  galleryItems?: readonly FullscreenGalleryItem[];
  activeIndex?: number;
  onActiveIndexChange?: (nextIndex: number) => void;
  onEndReached?: () => void;
}

const SCRUBBER_BAND_HEIGHT = SCRUBBER_ACTIVE_HEIGHT + 16;

function FullscreenImageViewerStage(props: FullscreenImageViewerStageProps) {
  const {
    source,
    sourceKey,
    aspectRatio,
    title,
    presentation,
    onClose,
    leftAction,
    centerActions,
    rightAction,
    moreActions,
    footerNotice,
    footerTopAccessory,
    onImageLoad,
    galleryItems,
    activeIndex = 0,
    onActiveIndexChange,
    onEndReached,
  } = props;
  const accent = useThemeAccent();
  const t = useT();
  const { reduceMotion } = useAccessibilityPrefs();
  const insets = useSafeAreaInsets();
  const { width: winWidth, height: winHeight } = useWindowDimensions();

  const isGallery = Boolean(galleryItems && galleryItems.length > 0);
  const itemCount = galleryItems?.length ?? 1;
  const hasMultipleGalleryItems = isGallery && itemCount > 1;
  const safeActiveIndex = isGallery
    ? Math.max(0, Math.min(itemCount - 1, activeIndex))
    : 0;
  const prevGalleryItem =
    hasMultipleGalleryItems && safeActiveIndex > 0 ? galleryItems?.[safeActiveIndex - 1] ?? null : null;
  const nextGalleryItem =
    hasMultipleGalleryItems && safeActiveIndex < itemCount - 1
      ? galleryItems?.[safeActiveIndex + 1] ?? null
      : null;

  const isRemote = isRemoteMediaSource(source);

  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);
  const [measuredRatios, setMeasuredRatios] = useState<Record<string, number>>({});
  const [loadedKeys, setLoadedKeys] = useState<Record<string, boolean>>({});
  const [failedKeys, setFailedKeys] = useState<Record<string, boolean>>({});
  const [retryKeys, setRetryKeys] = useState<Record<string, number>>({});
  const [chromeVisible, setChromeVisible] = useState(true);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const measuredRatio = measuredRatios[sourceKey] ?? null;
  const loaded = loadedKeys[sourceKey] ?? !isRemote;
  const failed = failedKeys[sourceKey] ?? false;
  const retryKey = retryKeys[sourceKey] ?? 0;

  const viewportWidth =
    stageSize?.width ?? (Platform.OS === 'web' ? Math.min(winWidth, 430) : winWidth);
  const viewportHeight = stageSize?.height ?? winHeight;
  const pageStride = viewportWidth + GALLERY_PAGE_GAP;
  const effectiveAspectRatio =
    measuredRatio ?? (isPositiveFinite(aspectRatio) ? aspectRatio : DEFAULT_ASPECT_RATIO);
  const fitBox = computeFullscreenFitBox({
    viewportWidth,
    viewportHeight,
    imageAspectRatio: effectiveAspectRatio,
  });

  const [scaleAnim] = useState(() => new Animated.Value(IMAGE_VIEWER_MIN_SCALE));
  const [txAnim] = useState(() => new Animated.Value(0));
  const [tyAnim] = useState(() => new Animated.Value(0));
  const [dismissYAnim] = useState(() => new Animated.Value(0));
  const [pagerXAnim] = useState(() => new Animated.Value(0));
  const [backdropOpacityAnim] = useState(() => new Animated.Value(1));
  const [chromeOpacityAnim] = useState(() => new Animated.Value(1));

  const combinedTranslateY = useMemo(
    () => Animated.add(tyAnim, dismissYAnim),
    [tyAnim, dismissYAnim],
  );

  const transformRef = useRef<ImageViewerTransform>({
    scale: IMAGE_VIEWER_MIN_SCALE,
    translateX: 0,
    translateY: 0,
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
  const dragModeRef = useRef<'none' | 'dismiss' | 'pager'>('none');
  const isPagingAnimatingRef = useRef(false);
  const pendingPagerResetRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (
      pendingPagerResetRef.current !== null &&
      safeActiveIndex === pendingPagerResetRef.current
    ) {
      pendingPagerResetRef.current = null;
      pagerXAnim.setValue(0);
    }
  }, [safeActiveIndex, pagerXAnim]);

  const viewportRef = useRef({ width: viewportWidth, height: viewportHeight });
  const fitBoxRef = useRef<ImageViewerFitBox>(fitBox);
  const reduceMotionRef = useRef(reduceMotion);
  const chromeVisibleRef = useRef(chromeVisible);
  const moreMenuOpenRef = useRef(moreMenuOpen);
  const onCloseRef = useRef(onClose);
  const onImageLoadRef = useRef(onImageLoad);
  const hasMultipleGalleryItemsRef = useRef(hasMultipleGalleryItems);
  const activeIndexRef = useRef(safeActiveIndex);
  const itemCountRef = useRef(itemCount);
  const onActiveIndexChangeRef = useRef(onActiveIndexChange);
  const onEndReachedRef = useRef(onEndReached);

  const setChromeVisibility = useCallback(
    (nextVisible: boolean) => {
      chromeVisibleRef.current = nextVisible;
      setChromeVisible(nextVisible);
      if (!nextVisible) {
        moreMenuOpenRef.current = false;
        setMoreMenuOpen(false);
      }
      chromeOpacityAnim.stopAnimation();
      if (reduceMotionRef.current) {
        chromeOpacityAnim.setValue(nextVisible ? 1 : 0);
        return;
      }
      Animated.timing(chromeOpacityAnim, {
        toValue: nextVisible ? 1 : 0,
        duration: 150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    },
    [chromeOpacityAnim],
  );

  const toggleChrome = useCallback(() => {
    if (moreMenuOpenRef.current) {
      moreMenuOpenRef.current = false;
      setMoreMenuOpen(false);
      return;
    }
    setChromeVisibility(!chromeVisibleRef.current);
  }, [setChromeVisibility]);

  useEffect(() => {
    if (presentation !== 'overlay' || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (moreMenuOpenRef.current) {
        moreMenuOpenRef.current = false;
        setMoreMenuOpen(false);
        return true;
      }
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [presentation]);

  const applyTransform = useCallback(
    (next: ImageViewerTransform, animated: boolean) => {
      transformRef.current = next;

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
    [scaleAnim, txAnim, tyAnim],
  );

  // Reset zoom and pager translation whenever the active gallery slide changes.
  useEffect(() => {
    pagerXAnim.stopAnimation();
    pagerXAnim.setValue(0);
    isPagingAnimatingRef.current = false;
    dragModeRef.current = 'none';
    applyTransform(
      { scale: IMAGE_VIEWER_MIN_SCALE, translateX: 0, translateY: 0 },
      false,
    );
  }, [sourceKey, pagerXAnim, applyTransform]);

  useEffect(() => {
    if (isGallery && safeActiveIndex >= itemCount - 2) {
      onEndReachedRef.current?.();
    }
  }, [isGallery, safeActiveIndex, itemCount]);

  // Keep zoomed translation clamped cleanly when stage layout or measured ratio settles.
  useEffect(() => {
    if (isPinchingRef.current || dragModeRef.current !== 'none') return;
    const clamped = clampViewerTransform({
      transform: transformRef.current,
      viewportWidth,
      viewportHeight,
      visualWidth: fitBox.width,
      visualHeight: fitBox.height,
    });
    if (
      Math.abs(clamped.scale - transformRef.current.scale) > 0.001 ||
      Math.abs(clamped.translateX - transformRef.current.translateX) > 0.5 ||
      Math.abs(clamped.translateY - transformRef.current.translateY) > 0.5
    ) {
      applyTransform(clamped, false);
    }
  }, [viewportWidth, viewportHeight, fitBox.width, fitBox.height, applyTransform]);

  const setChromeVisibilityRef = useRef(setChromeVisibility);
  const toggleChromeRef = useRef(toggleChrome);

  useEffect(() => {
    viewportRef.current = { width: viewportWidth, height: viewportHeight };
    fitBoxRef.current = fitBox;
    reduceMotionRef.current = reduceMotion;
    chromeVisibleRef.current = chromeVisible;
    moreMenuOpenRef.current = moreMenuOpen;
    onCloseRef.current = onClose;
    onImageLoadRef.current = onImageLoad;
    setChromeVisibilityRef.current = setChromeVisibility;
    toggleChromeRef.current = toggleChrome;
    hasMultipleGalleryItemsRef.current = hasMultipleGalleryItems;
    activeIndexRef.current = safeActiveIndex;
    itemCountRef.current = itemCount;
    onActiveIndexChangeRef.current = onActiveIndexChange;
    onEndReachedRef.current = onEndReached;
  }, [
    viewportWidth,
    viewportHeight,
    fitBox,
    reduceMotion,
    chromeVisible,
    moreMenuOpen,
    onClose,
    onImageLoad,
    setChromeVisibility,
    toggleChrome,
    hasMultipleGalleryItems,
    safeActiveIndex,
    itemCount,
    onActiveIndexChange,
    onEndReached,
  ]);

  // Support desktop Web Esc, Arrow paging, and pointer-anchored wheel zoom without visible zoom chrome.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (moreMenuOpenRef.current) {
          moreMenuOpenRef.current = false;
          setMoreMenuOpen(false);
          return;
        }
        onCloseRef.current();
        return;
      }
      if (hasMultipleGalleryItemsRef.current && event.key === 'ArrowLeft') {
        event.preventDefault();
        if (activeIndexRef.current > 0) {
          onActiveIndexChangeRef.current?.(activeIndexRef.current - 1);
        }
        return;
      }
      if (hasMultipleGalleryItemsRef.current && event.key === 'ArrowRight') {
        event.preventDefault();
        if (activeIndexRef.current < itemCountRef.current - 1) {
          onActiveIndexChangeRef.current?.(activeIndexRef.current + 1);
        }
      }
    };

    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const box = fitBoxRef.current;
      const { width: vw, height: vh } = viewportRef.current;
      const current = transformRef.current;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextScale = Math.min(
        IMAGE_VIEWER_MAX_SCALE,
        Math.max(IMAGE_VIEWER_MIN_SCALE, current.scale * factor),
      );
      if (Math.abs(nextScale - current.scale) < 0.002) return;
      const frameLeft = Math.max(0, (window.innerWidth - vw) / 2);
      const localX = Math.min(vw, Math.max(0, event.clientX - frameLeft));
      const localY = Math.min(vh, Math.max(0, event.clientY));
      const ratio = nextScale / current.scale;
      const focalX = localX - vw / 2;
      const focalY = localY - vh / 2;
      const unclamped: ImageViewerTransform =
        nextScale <= 1.01
          ? { scale: IMAGE_VIEWER_MIN_SCALE, translateX: 0, translateY: 0 }
          : {
              scale: nextScale,
              translateX: focalX - ratio * (focalX - current.translateX),
              translateY: focalY - ratio * (focalY - current.translateY),
            };
      const clamped = clampViewerTransform({
        transform: unclamped,
        viewportWidth: vw,
        viewportHeight: vh,
        visualWidth: box.width,
        visualHeight: box.height,
      });
      if (shouldAutoHideChromeForScale(clamped.scale) && chromeVisibleRef.current) {
        setChromeVisibilityRef.current(false);
      }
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

  const snapPagerBack = useCallback(() => {
    pagerXAnim.stopAnimation();
    if (reduceMotionRef.current) {
      pagerXAnim.setValue(0);
      return;
    }
    Animated.timing(pagerXAnim, {
      toValue: 0,
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [pagerXAnim]);

  const pinchGesture = usePinchGesture({
    disableReanimated: true,
    enabled: !failed,
    onActivate: (event) => {
      isPinchingRef.current = true;
      if (dragModeRef.current === 'dismiss') {
        dragModeRef.current = 'none';
        snapDismissBack();
      } else if (dragModeRef.current === 'pager') {
        dragModeRef.current = 'none';
        snapPagerBack();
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
      if (shouldAutoHideChromeForScale(next.scale) && chromeVisibleRef.current) {
        setChromeVisibilityRef.current(false);
      }
      applyTransform(next, false);
    },
    onDeactivate: () => {
      if (!isPinchingRef.current) return;
      isPinchingRef.current = false;
      const box = fitBoxRef.current;
      const clamped = clampViewerTransform({
        transform: transformRef.current,
        viewportWidth: viewportRef.current.width,
        viewportHeight: viewportRef.current.height,
        visualWidth: box.width,
        visualHeight: box.height,
      });
      applyTransform(clamped, true);
    },
    onFinalize: () => {
      if (!isPinchingRef.current) return;
      isPinchingRef.current = false;
      const box = fitBoxRef.current;
      const clamped = clampViewerTransform({
        transform: transformRef.current,
        viewportWidth: viewportRef.current.width,
        viewportHeight: viewportRef.current.height,
        visualWidth: box.width,
        visualHeight: box.height,
      });
      applyTransform(clamped, true);
    },
  });

  const panGesture = usePanGesture({
    disableReanimated: true,
    enabled: !failed,
    maxPointers: 1,
    minDistance: 6,
    onActivate: () => {
      if (isPinchingRef.current || isPagingAnimatingRef.current) return;
      panStartRef.current = { ...transformRef.current };
      dragModeRef.current = 'none';
    },
    onUpdate: (event) => {
      if (isPinchingRef.current || isPagingAnimatingRef.current) return;
      const box = fitBoxRef.current;
      const { width: vw, height: vh } = viewportRef.current;
      const start = panStartRef.current;
      const { maxX, maxY } = computePanBounds({
        viewportWidth: vw,
        viewportHeight: vh,
        visualWidth: box.width,
        visualHeight: box.height,
        scale: start.scale,
      });

      if (dragModeRef.current === 'none') {
        if (
          shouldPanDragDismiss({
            scale: start.scale,
            maxPanY: maxY,
            translationY: event.translationY,
            translationX: event.translationX,
          })
        ) {
          dragModeRef.current = 'dismiss';
        } else if (
          hasMultipleGalleryItemsRef.current &&
          shouldStartGalleryHorizontalSwipe({
            scale: start.scale,
            maxPanX: maxX,
            translationX: event.translationX,
            translationY: event.translationY,
          })
        ) {
          dragModeRef.current = 'pager';
        }
      }

      if (dragModeRef.current === 'dismiss') {
        const dy = Math.max(0, event.translationY);
        dismissYAnim.setValue(dy);
        backdropOpacityAnim.setValue(computeDismissBackdropOpacity(dy, vh));
        return;
      }

      if (dragModeRef.current === 'pager') {
        const dragOffset = computeGalleryDragOffset({
          translationX: event.translationX,
          activeIndex: activeIndexRef.current,
          itemCount: itemCountRef.current,
        });
        pagerXAnim.setValue(dragOffset);
        return;
      }

      const clamped = clampViewerTransform({
        transform: {
          scale: start.scale,
          translateX: start.translateX + event.translationX,
          translateY: start.translateY + event.translationY,
        },
        viewportWidth: vw,
        viewportHeight: vh,
        visualWidth: box.width,
        visualHeight: box.height,
      });
      applyTransform(clamped, false);
    },
    onDeactivate: (event) => {
      const mode = dragModeRef.current;
      dragModeRef.current = 'none';
      if (mode === 'dismiss') {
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
        return;
      }
      if (mode === 'pager') {
        const vw = viewportRef.current.width;
        const currentIdx = activeIndexRef.current;
        const count = itemCountRef.current;
        const decision = event.canceled
          ? 'stay'
          : resolveGallerySwipeDecision({
              translationX: event.translationX,
              velocityX: event.velocityX,
              viewportWidth: vw,
              activeIndex: currentIdx,
              itemCount: count,
            });
        if (decision === 'stay') {
          snapPagerBack();
          return;
        }
        const nextIdx = decision === 'prev' ? currentIdx - 1 : currentIdx + 1;
        const stride = vw + GALLERY_PAGE_GAP;
        const targetOffset = decision === 'prev' ? stride : -stride;
        if (reduceMotionRef.current) {
          pendingPagerResetRef.current = nextIdx;
          void Haptics.selectionAsync().catch(() => undefined);
          onActiveIndexChangeRef.current?.(nextIdx);
          return;
        }
        isPagingAnimatingRef.current = true;
        Animated.timing(pagerXAnim, {
          toValue: targetOffset,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start(({ finished }) => {
          isPagingAnimatingRef.current = false;
          if (!finished) {
            pagerXAnim.setValue(0);
            return;
          }
          pendingPagerResetRef.current = nextIdx;
          void Haptics.selectionAsync().catch(() => undefined);
          onActiveIndexChangeRef.current?.(nextIdx);
        });
      }
    },
    onFinalize: () => {
      if (dragModeRef.current === 'dismiss') {
        dragModeRef.current = 'none';
        snapDismissBack();
      } else if (dragModeRef.current === 'pager') {
        dragModeRef.current = 'none';
        if (!isPagingAnimatingRef.current) {
          snapPagerBack();
        }
      }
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
      const box = fitBoxRef.current;
      const next = computeDoubleTapTransform({
        currentTransform: transformRef.current,
        tapX: finiteNumber(event.x, viewportRef.current.width / 2),
        tapY: finiteNumber(event.y, viewportRef.current.height / 2),
        viewportWidth: viewportRef.current.width,
        viewportHeight: viewportRef.current.height,
        visualWidth: box.width,
        visualHeight: box.height,
      });
      if (shouldAutoHideChromeForScale(next.scale) && chromeVisibleRef.current) {
        setChromeVisibilityRef.current(false);
      }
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

  const visibleCenterActions = centerActions ?? [];
  const visibleMoreActions = moreActions ?? [];
  const hasMoreActions = visibleMoreActions.length > 0;
  const hasBottomChrome = Boolean(leftAction || visibleCenterActions.length > 0 || rightAction);
  const topOffset = Math.max(insets.top + 8, 16);
  const bottomOffset = Math.max(insets.bottom + 14, 22);
  const scrubberBottom = bottomOffset + (hasBottomChrome ? 64 : 12);
  const scrubberReserve = hasMultipleGalleryItems ? SCRUBBER_BAND_HEIGHT : 0;
  const noticeBottom =
    scrubberBottom + scrubberReserve + (footerTopAccessory ? 52 : 0);

  const filmstripItems: PhotoFilmstripItem[] = useMemo(
    () =>
      galleryItems
        ? galleryItems.map((item) => ({
            key: item.key,
            source: item.thumbnailSource ?? item.source,
            useContain: item.useContainThumbnail,
            isMarked: item.isMarked,
            accessibilityLabel: item.title ? t('viewer.locateTitle', { title: item.title }) : undefined,
          }))
        : [],
    [galleryItems, t],
  );

  const renderAdjacentSlide = (item: FullscreenGalleryItem, offsetX: number) => {
    const itemKey = getSourceIdentityKey(item.source);
    const ratio =
      measuredRatios[itemKey] ??
      (isPositiveFinite(item.aspectRatio) ? item.aspectRatio : DEFAULT_ASPECT_RATIO);
    const box = computeFullscreenFitBox({
      viewportWidth,
      viewportHeight,
      imageAspectRatio: ratio,
    });
    return (
      <View
        pointerEvents="none"
        style={[
          styles.adjacentSlide,
          {
            width: viewportWidth,
            height: viewportHeight,
            left: offsetX,
          },
        ]}
      >
        <View style={{ width: box.width, height: box.height }}>
          <Image
            key={`adj:${item.key}`}
            source={item.source}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="center"
            allowDownscaling={false}
            cachePolicy="disk"
            priority="normal"
            onLoad={(event) => {
              const w = event.source?.width;
              const h = event.source?.height;
              if (isPositiveFinite(w) && isPositiveFinite(h)) {
                setMeasuredRatios((prev) =>
                  prev[itemKey] === w / h ? prev : { ...prev, [itemKey]: w / h },
                );
              }
            }}
          />
        </View>
      </View>
    );
  };

  const renderCircleAction = (item: FullscreenImageViewerActionItem) => {
    const disabled = Boolean(item.disabled || item.loading);
    const toneColor = resolveToneColor(item.tone, accent.primary);
    return (
      <View style={styles.bottomCircleShell}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={item.accessibilityLabel ?? item.label}
          accessibilityState={{ disabled, busy: Boolean(item.loading) }}
          disabled={disabled}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            item.onPress();
          }}
          style={({ pressed }) => [
            styles.bottomCircleBtn,
            disabled && !item.loading && styles.btnDisabled,
            pressed && !disabled && styles.circleBtnPressed,
          ]}
        >
          {item.loading ? <ActivityIndicator size="small" color={toneColor} /> : item.icon}
        </Pressable>
      </View>
    );
  };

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
          accessibilityLabel={title ? t('viewer.imagePreviewTitle', { title }) : t('viewer.imagePreview')}
          style={styles.stage}
        >
          <Animated.View
            style={[
              styles.pagerTrack,
              {
                width: viewportWidth,
                height: viewportHeight,
              },
              hasMultipleGalleryItems ? { transform: [{ translateX: pagerXAnim }] } : null,
            ]}
          >
            {prevGalleryItem ? renderAdjacentSlide(prevGalleryItem, -pageStride) : null}

            {failed ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorText}>{t('viewer.imageLoadFailed')}</Text>
                <InkButton
                  label={t('common.retry')}
                  variant="secondary"
                  onPress={() => {
                    setFailedKeys((prev) => ({ ...prev, [sourceKey]: false }));
                    setLoadedKeys((prev) => ({ ...prev, [sourceKey]: false }));
                    setRetryKeys((prev) => ({ ...prev, [sourceKey]: (prev[sourceKey] ?? 0) + 1 }));
                  }}
                />
              </View>
            ) : (
              <Animated.View
                style={{
                  width: fitBox.width,
                  height: fitBox.height,
                  transform: [
                    { translateX: txAnim },
                    { translateY: combinedTranslateY },
                    { scale: scaleAnim },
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
                  cachePolicy="disk"
                  priority="high"
                  accessibilityLabel={title ?? t('viewer.imagePreview')}
                  onLoad={(event) => {
                    setLoadedKeys((prev) => (prev[sourceKey] ? prev : { ...prev, [sourceKey]: true }));
                    setFailedKeys((prev) => (!prev[sourceKey] ? prev : { ...prev, [sourceKey]: false }));
                    const w = event.source?.width;
                    const h = event.source?.height;
                    if (isPositiveFinite(w) && isPositiveFinite(h)) {
                      setMeasuredRatios((prev) =>
                        prev[sourceKey] === w / h ? prev : { ...prev, [sourceKey]: w / h },
                      );
                    }
                    onImageLoadRef.current?.(event);
                  }}
                  onError={() => {
                    setLoadedKeys((prev) => (prev[sourceKey] ? prev : { ...prev, [sourceKey]: true }));
                    setFailedKeys((prev) => (prev[sourceKey] ? prev : { ...prev, [sourceKey]: true }));
                  }}
                />
              </Animated.View>
            )}

            {nextGalleryItem ? renderAdjacentSlide(nextGalleryItem, pageStride) : null}
          </Animated.View>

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
        <View pointerEvents="box-none" style={[styles.topBar, { top: topOffset }]}>
          <View style={styles.topCircleShell}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                onClose();
              }}
              style={({ pressed }) => [styles.topCircleBtn, pressed && styles.circleBtnPressed]}
            >
              <ChevronLeft size={22} color={COLORS.textPrimary} strokeWidth={2} />
            </Pressable>
          </View>

          {title ? (
            <View style={styles.titlePill}>
              <Text style={styles.titleText} numberOfLines={1}>
                {title}
              </Text>
            </View>
          ) : (
            <View style={styles.flex} />
          )}

          {hasMoreActions ? (
            <View style={styles.topCircleShell}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('common.moreActions')}
                accessibilityState={{ expanded: moreMenuOpen }}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  setMoreMenuOpen((open) => !open);
                }}
                style={({ pressed }) => [styles.topCircleBtn, pressed && styles.circleBtnPressed]}
              >
                <MoreHorizontal size={20} color={COLORS.textPrimary} strokeWidth={2} />
              </Pressable>
            </View>
          ) : (
            <View style={styles.topSpacer} />
          )}
        </View>

        {moreMenuOpen && chromeVisible && hasMoreActions ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.collapseMenu')}
              onPress={() => setMoreMenuOpen(false)}
              style={styles.popoverScrim}
            />
            <GlassSurface
              variant="clear"
              allowLiquidGlass={false}
              style={[
                styles.morePopover,
                { top: topOffset + TOUCH_TARGET_MIN + 8 },
              ]}
            >
              {visibleMoreActions.map((item) => {
                const disabled = Boolean(item.disabled || item.loading);
                const toneColor = resolveToneColor(item.tone, accent.primary);
                return (
                  <Pressable
                    key={item.key}
                    accessibilityRole="menuitem"
                    accessibilityLabel={item.accessibilityLabel ?? item.label}
                    accessibilityState={{ disabled, busy: Boolean(item.loading) }}
                    disabled={disabled}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      setMoreMenuOpen(false);
                      item.onPress();
                    }}
                    style={({ pressed }) => [
                      styles.moreRow,
                      item.tone === 'active' && { backgroundColor: accent.container },
                      disabled && !item.loading && styles.btnDisabled,
                      pressed && !disabled && styles.capsuleItemPressed,
                    ]}
                  >
                    <View style={styles.moreRowLeft}>
                      {item.loading ? (
                        <ActivityIndicator size="small" color={toneColor} />
                      ) : (
                        item.icon
                      )}
                      <Text style={[styles.moreRowLabel, { color: toneColor }]} numberOfLines={1}>
                        {item.label}
                      </Text>
                    </View>
                    {item.trailingIcon || item.trailingLabel ? (
                      <View style={styles.moreRowRight}>
                        {item.trailingIcon}
                        {item.trailingLabel ? (
                          <Text style={styles.moreRowMeta}>{item.trailingLabel}</Text>
                        ) : null}
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </GlassSurface>
          </>
        ) : null}

        {hasMultipleGalleryItems ? (
          <View
            pointerEvents="box-none"
            style={[
              styles.scrubberWrap,
              { bottom: scrubberBottom },
            ]}
          >
            <PhotoFilmstripScrubber
              items={filmstripItems}
              activeIndex={safeActiveIndex}
              viewportWidth={viewportWidth}
              reduceMotion={reduceMotion}
              onSelectIndex={(nextIdx) => {
                onActiveIndexChangeRef.current?.(nextIdx);
              }}
            />
          </View>
        ) : null}

        {footerTopAccessory ? (
          <View
            pointerEvents="box-none"
            style={[
              styles.footerNoticeWrap,
              { bottom: scrubberBottom + scrubberReserve },
            ]}
          >
            {footerTopAccessory}
          </View>
        ) : null}

        {footerNotice ? (
          <View pointerEvents="box-none" style={[styles.footerNoticeWrap, { bottom: noticeBottom }]}>
            {footerNotice}
          </View>
        ) : null}

        {hasBottomChrome ? (
          <View pointerEvents="box-none" style={[styles.bottomBar, { bottom: bottomOffset }]}>
            {leftAction ? renderCircleAction(leftAction) : null}

            {visibleCenterActions.length > 0 ? (
              <GlassSurface
                variant="clear"
                allowLiquidGlass={false}
                style={[
                  styles.centerCapsule,
                  {
                    maxWidth:
                      leftAction && rightAction
                        ? 260
                        : leftAction || rightAction
                          ? 292
                          : 358,
                  },
                ]}
              >
                {visibleCenterActions.map((item) => {
                  const disabled = Boolean(item.disabled || item.loading);
                  const toneColor = resolveToneColor(item.tone, accent.primary);
                  return (
                    <Pressable
                      key={item.key}
                      accessibilityRole="button"
                      accessibilityLabel={item.accessibilityLabel ?? item.label}
                      accessibilityState={{
                        disabled,
                        busy: Boolean(item.loading),
                        selected: item.tone === 'active',
                      }}
                      disabled={disabled}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => undefined);
                        item.onPress();
                      }}
                      style={({ pressed }) => [
                        styles.capsuleItem,
                        item.tone === 'active' && { backgroundColor: accent.container },
                        disabled && !item.loading && styles.btnDisabled,
                        pressed && !disabled && styles.capsuleItemPressed,
                      ]}
                    >
                      {item.loading ? (
                        <ActivityIndicator size="small" color={toneColor} />
                      ) : (
                        item.icon
                      )}
                      <Text
                        style={[
                          styles.capsuleLabel,
                          { color: toneColor },
                          (item.tone === 'active' || item.tone === 'success') &&
                            styles.capsuleLabelStrong,
                        ]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </GlassSurface>
            ) : null}

            {rightAction ? renderCircleAction(rightAction) : null}
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

export function FullscreenImageViewer(props: FullscreenImageViewerProps) {
  const presentation = props.presentation ?? 'overlay';
  const insets = useSafeAreaInsets();
  const registerModalToastHost = useToastStore((s) => s.registerModalToastHost);
  const unregisterModalToastHost = useToastStore((s) => s.unregisterModalToastHost);
  const isGallery = Boolean(props.galleryItems && props.galleryItems.length > 0);
  const safeActiveIndex = isGallery
    ? Math.max(0, Math.min((props.galleryItems?.length ?? 1) - 1, props.activeIndex ?? 0))
    : 0;
  const activeGalleryItem = isGallery ? props.galleryItems?.[safeActiveIndex] ?? null : null;
  const effectiveSource = activeGalleryItem ? activeGalleryItem.source : props.source;
  const effectiveAspectRatio = activeGalleryItem
    ? (activeGalleryItem.aspectRatio ?? props.aspectRatio)
    : props.aspectRatio;
  const effectiveTitle = activeGalleryItem ? (activeGalleryItem.title ?? props.title) : props.title;
  const activeSourceKey = effectiveSource ? getSourceIdentityKey(effectiveSource) : 'none';
  const stageMountKey = isGallery ? 'gallery' : activeSourceKey;
  const isModalVisible = presentation === 'modal' && props.visible && effectiveSource !== null;

  useEffect(() => {
    if (!isModalVisible) return;
    registerModalToastHost();
    return () => {
      unregisterModalToastHost();
    };
  }, [isModalVisible, registerModalToastHost, unregisterModalToastHost]);

  const hasBottomChrome = Boolean(
    props.leftAction || (props.centerActions && props.centerActions.length > 0) || props.rightAction,
  );
  const scrubberReserve =
    isGallery && (props.galleryItems?.length ?? 0) > 1 ? SCRUBBER_BAND_HEIGHT : 0;
  const bottomOffset = Math.max(insets.bottom + 14, 22);
  const toastBottomOffset =
    bottomOffset + scrubberReserve + (hasBottomChrome ? (props.footerNotice ? 140 : 72) : 16);

  if (presentation === 'modal') {
    return (
      <Modal
        visible={props.visible && effectiveSource !== null}
        transparent
        animationType={Platform.OS === 'web' ? 'none' : 'fade'}
        presentationStyle="overFullScreen"
        onDismiss={props.onDismiss}
        onRequestClose={props.onClose}
      >
        <View style={styles.modalBackdrop}>
          <GestureHandlerRootView style={styles.modalRoot}>
            {props.visible && effectiveSource !== null ? (
              <>
                <FullscreenImageViewerStage
                  key={stageMountKey}
                  source={effectiveSource}
                  sourceKey={activeSourceKey}
                  aspectRatio={effectiveAspectRatio}
                  title={effectiveTitle}
                  presentation="modal"
                  onClose={props.onClose}
                  leftAction={props.leftAction}
                  centerActions={props.centerActions}
                  rightAction={props.rightAction}
                  moreActions={props.moreActions}
                  footerNotice={props.footerNotice}
                  footerTopAccessory={props.footerTopAccessory}
                  onImageLoad={props.onImageLoad}
                  galleryItems={props.galleryItems}
                  activeIndex={safeActiveIndex}
                  onActiveIndexChange={props.onActiveIndexChange}
                  onEndReached={props.onEndReached}
                />
                {props.overlay}
                <ToastHost inModal bottomOffset={toastBottomOffset} />
              </>
            ) : null}
          </GestureHandlerRootView>
        </View>
      </Modal>
    );
  }

  if (!props.visible || effectiveSource === null) {
    return null;
  }

  return (
    <View style={[StyleSheet.absoluteFill, styles.overlayRoot]} accessibilityViewIsModal>
      <FullscreenImageViewerStage
        key={stageMountKey}
        source={effectiveSource}
        sourceKey={activeSourceKey}
        aspectRatio={effectiveAspectRatio}
        title={effectiveTitle}
        presentation="overlay"
        onClose={props.onClose}
        leftAction={props.leftAction}
        centerActions={props.centerActions}
        rightAction={props.rightAction}
        moreActions={props.moreActions}
        footerNotice={props.footerNotice}
        footerTopAccessory={props.footerTopAccessory}
        onImageLoad={props.onImageLoad}
        galleryItems={props.galleryItems}
        activeIndex={safeActiveIndex}
        onActiveIndexChange={props.onActiveIndexChange}
        onEndReached={props.onEndReached}
      />
      {props.overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    ...(Platform.OS === 'web'
      ? {
          backgroundColor: COLORS.backdropFullWeb,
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
  pagerTrack: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjacentSlide: {
    position: 'absolute',
    top: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrubberWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 30,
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
    ...SQUIRCLE,
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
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
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  topCircleShell: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.floatingChrome,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
  },
  topCircleBtn: {
    flex: 1,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topSpacer: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
  },
  titlePill: {
    minHeight: TOUCH_TARGET_MIN,
    maxWidth: '64%',
    flexShrink: 1,
    paddingHorizontal: 16,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.floatingChrome,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  popoverScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'transparent',
  },
  morePopover: {
    ...SQUIRCLE,
    position: 'absolute',
    right: 16,
    minWidth: 184,
    padding: 6,
    gap: 2,
    borderRadius: RADII.card,
  },
  moreRow: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  moreRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  moreRowLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  moreRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  moreRowMeta: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: COLORS.textSecondary,
  },
  footerNoticeWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 40,
  },
  bottomBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  bottomCircleShell: {
    width: 48,
    height: 48,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.floatingChrome,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
  },
  bottomCircleBtn: {
    flex: 1,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerCapsule: {
    flex: 1,
    minHeight: 54,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  capsuleItem: {
    flex: 1,
    minWidth: 56,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  capsuleItemPressed: {
    backgroundColor: COLORS.surfaceTile,
    transform: [{ scale: 0.96 }],
  },
  capsuleLabel: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  capsuleLabelStrong: {
    fontWeight: '600',
  },
  btnDisabled: {
    opacity: 0.42,
  },
  circleBtnPressed: {
    backgroundColor: COLORS.surfaceTile,
    transform: [{ scale: 0.96 }],
  },
});
