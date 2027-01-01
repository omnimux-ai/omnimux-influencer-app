import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { ChevronLeft, MoreHorizontal, Pause, Play, Volume2, VolumeX } from 'lucide-react-native';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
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
  useLongPressGesture,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AmbientMediaSource } from '@/components/ui/AmbientMediaImage';
import type {
  FullscreenImageViewerActionItem,
  FullscreenImageViewerActionTone,
} from '@/components/ui/FullscreenImageViewer';
import { GlassSurface } from '@/components/ui/GlassSurface';
import {
  TaskVideoPlayer,
  type TaskVideoPlaybackSnapshot,
  type TaskVideoPlayerHandle,
} from '@/components/ui/TaskVideoPlayer';
import { ToastHost } from '@/components/ui/ToastHost';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { WorkVideoChrome, WorkVideoMoreSheet } from '@/components/ui/WorkVideoChrome';
import {
  WORK_VIDEO_DEFAULT_RATE,
  WORK_VIDEO_HOLD_MS,
  WORK_VIDEO_HOLD_RATE,
  resolveWorkVideoHold,
  type WorkVideoPlaybackRate,
} from '@/domain/influencer/work-video-controls';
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
import type { IdentityStorageScope } from '@/domain/influencer/identity-scope';
import {
  GALLERY_PAGE_GAP,
  computeGalleryDragOffset,
  resolveGallerySwipeDecision,
  shouldStartGalleryHorizontalSwipe,
} from '@/domain/influencer/identity-photos-grid';
import type { NetworkPrefetchMode } from '@/domain/influencer/image-prefetch-policy';
import {
  VIDEO_VIEWER_A11Y_STEP_SECONDS,
  VIDEO_VIEWER_SCRUB_SEEK_THROTTLE_MS,
  formatVideoPlaybackTime,
  resolveScrubTimeFromPosition,
  resolveVideoDurationSeconds,
  resolveVideoProgressRatio,
  resolveVideoStageAspectRatio,
  resolveVideoViewerStageKey,
  shouldPrebufferAdjacentVideoSlide,
  shouldThrottleScrubSeek,
  stepVideoPlaybackTime,
} from '@/domain/influencer/video-viewer';
import { useToastStore } from '@/stores/toast-store';
import { useT } from '@/i18n';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface FullscreenVideoGalleryItem {
  key: string;
  uri: string;
  cachedUri?: string | null;
  fallbackUri?: string | null;
  posterSource?: AmbientMediaSource | null;
  aspectRatio?: number | null;
  durationSec?: number | null;
  title?: string;
  thumbCacheKey?: string | null;
}

export interface FullscreenVideoViewerProps {
  visible: boolean;
  uri: string | null;
  mediaKey?: string | null;
  cachedUri?: string | null;
  fallbackUri?: string | null;
  authToken?: string | null;
  posterSource?: AmbientMediaSource | null;
  aspectRatio?: number | null;
  durationSec?: number | null;
  title?: string;
  presentation?: 'modal' | 'overlay';
  suspended?: boolean;
  galleryItems?: readonly FullscreenVideoGalleryItem[];
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  onEndReached?: () => void;
  scope?: IdentityStorageScope | null;
  networkMode?: NetworkPrefetchMode;
  onActiveFirstFrame?: () => void;
  onClose: () => void;
  onDismiss?: () => void;
  onVideoSize?: (size: { width: number; height: number }) => void;
  onCacheInvalidated?: () => void;
  leftAction?: FullscreenImageViewerActionItem | null;
  centerActions?: FullscreenImageViewerActionItem[];
  rightAction?: FullscreenImageViewerActionItem | null;
  moreActions?: FullscreenImageViewerActionItem[];
  footerNotice?: ReactNode;
  overlay?: ReactNode;
  workCaption?: ReactNode;
}

const SCRUBBER_HORIZONTAL_INSET = 7;

interface FullscreenVideoTimeControlsProps {
  effectiveDuration: number;
  suspended: boolean;
  isVideoError: boolean;
  accentPrimary: string;
  initialTimeSec: number;
  subscribeTime: (listener: (timeSec: number) => void) => () => void;
  controlsRef: React.MutableRefObject<TaskVideoPlayerHandle | null>;
  playbackRef: React.MutableRefObject<TaskVideoPlaybackSnapshot>;
  isScrubbingRef: React.MutableRefObject<boolean>;
  compact?: boolean;
  onScrubbingChange?: (scrubbing: boolean) => void;
}

const FullscreenVideoTimeControls = memo(function FullscreenVideoTimeControls({
  effectiveDuration,
  suspended,
  isVideoError,
  accentPrimary,
  initialTimeSec,
  subscribeTime,
  controlsRef,
  playbackRef,
  isScrubbingRef,
  compact = false,
  onScrubbingChange,
}: FullscreenVideoTimeControlsProps) {
  const t = useT();
  const [liveTimeSec, setLiveTimeSec] = useState(initialTimeSec);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubTimeSec, setScrubTimeSec] = useState(initialTimeSec);
  const [scrubberTrackWidth, setScrubberTrackWidth] = useState(1);

  const wasPlayingOnScrubRef = useRef(false);
  const scrubTimeRef = useRef(initialTimeSec);
  const lastScrubSeekAtRef = useRef(0);
  const scrubberTrackWidthRef = useRef(scrubberTrackWidth);
  const effectiveDurationRef = useRef(effectiveDuration);
  const suspendedRef = useRef(suspended);

  useEffect(() => {
    scrubberTrackWidthRef.current = scrubberTrackWidth;
    effectiveDurationRef.current = effectiveDuration;
    suspendedRef.current = suspended;
  }, [scrubberTrackWidth, effectiveDuration, suspended]);

  useEffect(() => {
    return subscribeTime((nextTime) => {
      if (isScrubbingRef.current) return;
      setLiveTimeSec(nextTime);
    });
  }, [subscribeTime, isScrubbingRef]);

  const panScrubGesture = usePanGesture({
    disableReanimated: true,
    enabled: effectiveDuration > 0 && !suspended && !isVideoError,
    maxPointers: 1,
    minDistance: 2,
    onActivate: (event) => {
      isScrubbingRef.current = true;
      wasPlayingOnScrubRef.current = playbackRef.current.playing;
      if (playbackRef.current.playing) {
        controlsRef.current?.setPlaying(false);
      }
      setScrubbing(true);
      onScrubbingChange?.(true);
      void Haptics.selectionAsync().catch(() => undefined);
      const nextTime = resolveScrubTimeFromPosition({
        x: finiteNumber(event.x, SCRUBBER_HORIZONTAL_INSET) - SCRUBBER_HORIZONTAL_INSET,
        trackWidth: scrubberTrackWidthRef.current,
        duration: effectiveDurationRef.current,
      });
      scrubTimeRef.current = nextTime;
      setScrubTimeSec(nextTime);
      lastScrubSeekAtRef.current = Date.now();
      controlsRef.current?.seekTo(nextTime);
    },
    onUpdate: (event) => {
      if (!isScrubbingRef.current) return;
      const nextTime = resolveScrubTimeFromPosition({
        x: finiteNumber(event.x, SCRUBBER_HORIZONTAL_INSET) - SCRUBBER_HORIZONTAL_INSET,
        trackWidth: scrubberTrackWidthRef.current,
        duration: effectiveDurationRef.current,
      });
      scrubTimeRef.current = nextTime;
      setScrubTimeSec(nextTime);
      const now = Date.now();
      if (
        !shouldThrottleScrubSeek(
          lastScrubSeekAtRef.current,
          now,
          VIDEO_VIEWER_SCRUB_SEEK_THROTTLE_MS,
        )
      ) {
        lastScrubSeekAtRef.current = now;
        controlsRef.current?.seekTo(nextTime);
      }
    },
    onDeactivate: (event) => {
      if (!isScrubbingRef.current) return;
      const finalTime = event.canceled
        ? scrubTimeRef.current
        : resolveScrubTimeFromPosition({
            x: finiteNumber(event.x, SCRUBBER_HORIZONTAL_INSET) - SCRUBBER_HORIZONTAL_INSET,
            trackWidth: scrubberTrackWidthRef.current,
            duration: effectiveDurationRef.current,
          });
      scrubTimeRef.current = finalTime;
      setScrubTimeSec(finalTime);
      setLiveTimeSec(finalTime);
      controlsRef.current?.seekTo(finalTime);
      isScrubbingRef.current = false;
      setScrubbing(false);
      onScrubbingChange?.(false);
      if (wasPlayingOnScrubRef.current && !suspendedRef.current) {
        controlsRef.current?.setPlaying(true);
      }
      wasPlayingOnScrubRef.current = false;
    },
    onFinalize: () => {
      if (!isScrubbingRef.current) return;
      setLiveTimeSec(scrubTimeRef.current);
      controlsRef.current?.seekTo(scrubTimeRef.current);
      isScrubbingRef.current = false;
      setScrubbing(false);
      onScrubbingChange?.(false);
      if (wasPlayingOnScrubRef.current && !suspendedRef.current) {
        controlsRef.current?.setPlaying(true);
      }
      wasPlayingOnScrubRef.current = false;
    },
  });

  const tapScrubGesture = useTapGesture({
    disableReanimated: true,
    enabled: effectiveDuration > 0 && !suspended && !isVideoError,
    numberOfTaps: 1,
    maxDuration: 250,
    onDeactivate: (event) => {
      if (event.canceled) return;
      void Haptics.selectionAsync().catch(() => undefined);
      const nextTime = resolveScrubTimeFromPosition({
        x: finiteNumber(event.x, SCRUBBER_HORIZONTAL_INSET) - SCRUBBER_HORIZONTAL_INSET,
        trackWidth: scrubberTrackWidthRef.current,
        duration: effectiveDurationRef.current,
      });
      scrubTimeRef.current = nextTime;
      setScrubTimeSec(nextTime);
      setLiveTimeSec(nextTime);
      controlsRef.current?.seekTo(nextTime);
    },
  });

  const scrubberGesture = useExclusiveGestures(panScrubGesture, tapScrubGesture);
  const displayCurrentTime = scrubbing ? scrubTimeSec : liveTimeSec;
  const progressRatio = resolveVideoProgressRatio(displayCurrentTime, effectiveDuration);
  const progressPct = Math.round(progressRatio * 1000) / 10;

  const handleScrubberInnerLayout = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    if (width > 0 && Math.abs(width - scrubberTrackWidthRef.current) > 0.5) {
      scrubberTrackWidthRef.current = width;
      setScrubberTrackWidth(width);
    }
  };

  return (
    <>
      {compact ? (
        scrubbing ? (
          <Text pointerEvents="none" style={styles.workSeekTime} numberOfLines={1}>
            {formatVideoPlaybackTime(displayCurrentTime)} / {formatVideoPlaybackTime(effectiveDuration)}
          </Text>
        ) : null
      ) : (
        <Text style={styles.elapsedTimeText} numberOfLines={1}>
          {formatVideoPlaybackTime(displayCurrentTime)}
        </Text>
      )}

      <GestureDetector gesture={scrubberGesture}>
        <View
          collapsable={false}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('viewer.seekA11y')}
          accessibilityValue={{
            min: 0,
            max: Math.round(effectiveDuration),
            now: Math.round(displayCurrentTime),
            text: t('viewer.seekValueText', {
              current: formatVideoPlaybackTime(displayCurrentTime),
              total: formatVideoPlaybackTime(effectiveDuration),
            }),
          }}
          accessibilityActions={[
            { name: 'increment', label: t('viewer.seekForward5') },
            { name: 'decrement', label: t('viewer.seekBack5') },
          ]}
          onAccessibilityAction={(event) => {
            const actionName = event.nativeEvent.actionName;
            if (actionName !== 'increment' && actionName !== 'decrement') return;
            if (effectiveDuration <= 0 || suspended) return;
            const delta =
              actionName === 'increment'
                ? VIDEO_VIEWER_A11Y_STEP_SECONDS
                : -VIDEO_VIEWER_A11Y_STEP_SECONDS;
            const nextTime = stepVideoPlaybackTime({
              currentTime: displayCurrentTime,
              duration: effectiveDuration,
              deltaSeconds: delta,
            });
            setScrubTimeSec(nextTime);
            setLiveTimeSec(nextTime);
            controlsRef.current?.seekTo(nextTime);
          }}
          style={styles.scrubberHitArea}
        >
          <View onLayout={handleScrubberInnerLayout} style={styles.scrubberTrackInner}>
            <View style={[
              styles.scrubberRail,
              compact && styles.workScrubberRail,
              scrubbing && styles.scrubberRailActive,
            ]}>
              <View
                style={[
                  styles.scrubberFill,
                  { width: `${progressPct}%`, backgroundColor: accentPrimary },
                ]}
              />
            </View>
            <View pointerEvents="none" style={[styles.scrubberThumbAnchor, { left: `${progressPct}%` }]}>
              <View
                style={[
                  styles.scrubberThumb,
                  { backgroundColor: accentPrimary },
                  compact && styles.workScrubberThumb,
                  scrubbing && styles.scrubberThumbActive,
                ]}
              />
            </View>
          </View>
        </View>
      </GestureDetector>

      {!compact ? (
        <Text style={styles.durationTimeText} numberOfLines={1}>
          {formatVideoPlaybackTime(effectiveDuration)}
        </Text>
      ) : null}
    </>
  );
});

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function resolveToneColor(tone: FullscreenImageViewerActionTone | undefined, accentPrimary: string): string {
  if (tone === 'success') return COLORS.success;
  if (tone === 'active') return accentPrimary;
  if (tone === 'danger') return COLORS.error;
  return COLORS.textPrimary;
}

interface FullscreenVideoViewerStageProps {
  uri: string;
  stageKey: string;
  cachedUri?: string | null;
  fallbackUri?: string | null;
  authToken?: string | null;
  posterSource?: AmbientMediaSource | null;
  aspectRatio?: number | null;
  durationSec?: number | null;
  title?: string;
  presentation: 'modal' | 'overlay';
  suspended: boolean;
  galleryItems?: readonly FullscreenVideoGalleryItem[];
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  onEndReached?: () => void;
  scope?: IdentityStorageScope | null;
  networkMode?: NetworkPrefetchMode;
  onActiveFirstFrame?: () => void;
  onClose: () => void;
  onVideoSize?: (size: { width: number; height: number }) => void;
  onCacheInvalidated?: () => void;
  leftAction?: FullscreenImageViewerActionItem | null;
  centerActions?: FullscreenImageViewerActionItem[];
  rightAction?: FullscreenImageViewerActionItem | null;
  moreActions?: FullscreenImageViewerActionItem[];
  footerNotice?: ReactNode;
  workCaption?: ReactNode;
  requestCloseRef: React.MutableRefObject<(() => void) | null>;
}

function FullscreenVideoViewerStage(props: FullscreenVideoViewerStageProps) {
  const {
    uri,
    stageKey,
    cachedUri,
    fallbackUri,
    authToken,
    posterSource,
    aspectRatio,
    durationSec,
    title,
    presentation,
    suspended,
    galleryItems,
    activeIndex = 0,
    onActiveIndexChange,
    onEndReached,
    scope = null,
    networkMode = 'unrestricted',
    onActiveFirstFrame,
    onClose,
    onVideoSize,
    onCacheInvalidated,
    leftAction,
    centerActions,
    rightAction,
    moreActions,
    footerNotice,
    workCaption,
    requestCloseRef,
  } = props;
  const workLayout = workCaption !== null && workCaption !== undefined;
  const accent = useThemeAccent();
  const t = useT();
  const { reduceMotion } = useAccessibilityPrefs();
  const insets = useSafeAreaInsets();
  const { width: winWidth, height: winHeight } = useWindowDimensions();

  const slides: readonly FullscreenVideoGalleryItem[] = useMemo(() => {
    if (galleryItems && galleryItems.length > 0) {
      return galleryItems;
    }
    return [
      {
        key: stageKey,
        uri,
        cachedUri,
        fallbackUri,
        posterSource,
        aspectRatio,
        durationSec,
        title,
      },
    ];
  }, [galleryItems, stageKey, uri, cachedUri, fallbackUri, posterSource, aspectRatio, durationSec, title]);

  const itemCount = slides.length;
  const hasMultipleGalleryItems = itemCount > 1;
  const safeActiveIndex = Math.max(0, Math.min(itemCount - 1, activeIndex));
  const activeSlide = slides[safeActiveIndex] ?? slides[0];
  const activeSlideKey = activeSlide?.key ?? stageKey;

  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);
  const [measuredRatios, setMeasuredRatios] = useState<Record<string, number>>({});
  const [chromeVisible, setChromeVisible] = useState(true);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [sessionMuted, setSessionMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<WorkVideoPlaybackRate>(WORK_VIDEO_DEFAULT_RATE);
  const [rushing, setRushing] = useState(false);
  const [clean, setClean] = useState(false);
  const [workScrubbing, setWorkScrubbing] = useState(false);
  const [workControlsSlide, setWorkControlsSlide] = useState(activeSlideKey);
  if (workLayout && workControlsSlide !== activeSlideKey) {
    setWorkControlsSlide(activeSlideKey);
    setPlaybackRate(WORK_VIDEO_DEFAULT_RATE);
    setWorkScrubbing(false);
  }
  const playbackSuspended = suspended || (workLayout && moreMenuOpen);

  const [playback, setPlayback] = useState<TaskVideoPlaybackSnapshot>(() => ({
    status: 'loading',
    playing: !suspended,
    muted: false,
    currentTime: 0,
    duration: resolveVideoDurationSeconds(null, activeSlide?.durationSec ?? durationSec),
    firstFrameRendered: false,
  }));

  const viewportWidth =
    stageSize?.width ?? (Platform.OS === 'web' ? Math.min(winWidth, 430) : winWidth);
  const viewportHeight = stageSize?.height ?? winHeight;
  const pageStride = viewportWidth + GALLERY_PAGE_GAP;
  const effectiveAspectRatio = resolveVideoStageAspectRatio({
    measuredVideoRatio: measuredRatios[activeSlideKey] ?? null,
    fallbackRatio: activeSlide?.aspectRatio ?? aspectRatio,
  });
  const fitBox = computeFullscreenFitBox({
    viewportWidth,
    viewportHeight,
    imageAspectRatio: effectiveAspectRatio,
  });

  const isVideoError = playback.status === 'error';
  const effectiveDuration = resolveVideoDurationSeconds(
    playback.duration,
    activeSlide?.durationSec ?? durationSec,
  );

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
  const prevActiveSlideKeyRef = useRef(activeSlideKey);

  useLayoutEffect(() => {
    if (
      pendingPagerResetRef.current !== null &&
      safeActiveIndex === pendingPagerResetRef.current
    ) {
      pendingPagerResetRef.current = null;
      pagerXAnim.setValue(0);
    }
  }, [safeActiveIndex, pagerXAnim]);

  const controlsRef = useRef<TaskVideoPlayerHandle | null>(null);
  const isScrubbingRef = useRef(false);
  const playbackTimeRef = useRef(0);
  const effectiveDurationRef = useRef(effectiveDuration);
  const timeListenersRef = useRef<Set<(timeSec: number) => void>>(new Set());
  const playbackRef = useRef(playback);

  const subscribeTime = useCallback((listener: (timeSec: number) => void) => {
    timeListenersRef.current.add(listener);
    listener(playbackTimeRef.current);
    return () => {
      timeListenersRef.current.delete(listener);
    };
  }, []);

  const viewportRef = useRef({ width: viewportWidth, height: viewportHeight });
  const fitBoxRef = useRef<ImageViewerFitBox>(fitBox);
  const reduceMotionRef = useRef(reduceMotion);
  const chromeVisibleRef = useRef(chromeVisible);
  const moreMenuOpenRef = useRef(moreMenuOpen);
  const suspendedRef = useRef(playbackSuspended);
  const rateRef = useRef<WorkVideoPlaybackRate>(WORK_VIDEO_DEFAULT_RATE);
  const heldPlaybackRef = useRef<{ handle: TaskVideoPlayerHandle; wasPlaying: boolean } | null>(null);
  const isVideoErrorRef = useRef(isVideoError);
  const hasMultipleGalleryItemsRef = useRef(hasMultipleGalleryItems);
  const activeIndexRef = useRef(safeActiveIndex);
  const itemCountRef = useRef(itemCount);
  const onActiveIndexChangeRef = useRef(onActiveIndexChange);
  const onEndReachedRef = useRef(onEndReached);
  const onActiveFirstFrameRef = useRef(onActiveFirstFrame);
  const onCloseRef = useRef(onClose);
  const onVideoSizeRef = useRef(onVideoSize);
  const onCacheInvalidatedRef = useRef(onCacheInvalidated);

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

  const clearHold = useCallback(() => {
    const hold = heldPlaybackRef.current;
    if (!hold) return;
    heldPlaybackRef.current = null;
    hold.handle.setPlaybackRate(rateRef.current, hold.wasPlaying ? 'preserve' : 'pause');
    setRushing(false);
  }, []);

  const applyPlaybackRate = useCallback((rate: WorkVideoPlaybackRate) => {
    rateRef.current = rate;
    controlsRef.current?.setPlaybackRate(rate);
    setPlaybackRate(rate);
  }, []);

  const closeMore = useCallback(() => {
    moreMenuOpenRef.current = false;
    setMoreMenuOpen(false);
  }, []);

  const openWorkMore = useCallback(() => {
    if (suspendedRef.current) return;
    clearHold();
    setChromeVisibility(true);
    moreMenuOpenRef.current = true;
    setMoreMenuOpen(true);
  }, [clearHold, setChromeVisibility]);

  useEffect(() => {
    if (!workLayout) return;
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') clearHold();
    });
    return () => subscription.remove();
  }, [clearHold, workLayout]);

  useLayoutEffect(() => {
    if (playbackSuspended || isVideoError) clearHold();
  }, [clearHold, isVideoError, playbackSuspended]);

  const toggleChrome = useCallback(() => {
    if (moreMenuOpenRef.current) {
      moreMenuOpenRef.current = false;
      setMoreMenuOpen(false);
      return;
    }
    setChromeVisibility(!chromeVisibleRef.current);
  }, [setChromeVisibility]);

  useEffect(() => {
    if (isVideoError && !chromeVisibleRef.current) {
      setChromeVisibility(true);
    }
  }, [isVideoError, setChromeVisibility]);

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

  const handleBack = useCallback(() => {
    if (moreMenuOpenRef.current) {
      closeMore();
      return;
    }
    if (workLayout && !suspendedRef.current && transformRef.current.scale > IMAGE_VIEWER_MIN_SCALE) {
      applyTransform({ scale: IMAGE_VIEWER_MIN_SCALE, translateX: 0, translateY: 0 }, true);
      return;
    }
    if (workLayout && clean && !suspendedRef.current) {
      setClean(false);
      setChromeVisibility(true);
      return;
    }
    onCloseRef.current();
  }, [applyTransform, clean, closeMore, setChromeVisibility, workLayout]);

  useLayoutEffect(() => {
    requestCloseRef.current = handleBack;
    return () => {
      requestCloseRef.current = null;
    };
  }, [handleBack, requestCloseRef]);

  useEffect(() => {
    if (presentation !== 'overlay' || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack, presentation]);

  // Keep zoomed translation clamped cleanly when stage layout or video aspect settles.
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

  useLayoutEffect(() => {
    if (!workLayout) return;
    clearHold();
    rateRef.current = WORK_VIDEO_DEFAULT_RATE;
    isScrubbingRef.current = false;
  }, [activeSlideKey, clearHold, workLayout]);

  // Reset per-slide zoom/menu state and request pagination when approaching gallery end.
  useEffect(() => {
    if (prevActiveSlideKeyRef.current !== activeSlideKey) {
      prevActiveSlideKeyRef.current = activeSlideKey;
      applyTransform({ scale: IMAGE_VIEWER_MIN_SCALE, translateX: 0, translateY: 0 }, false);
      moreMenuOpenRef.current = false;
      setMoreMenuOpen(false);
    }
    if (hasMultipleGalleryItems && safeActiveIndex >= itemCount - 2) {
      onEndReachedRef.current?.();
    }
  }, [activeSlideKey, hasMultipleGalleryItems, safeActiveIndex, itemCount, applyTransform]);

  const setChromeVisibilityRef = useRef(setChromeVisibility);
  const toggleChromeRef = useRef(toggleChrome);

  useEffect(() => {
    viewportRef.current = { width: viewportWidth, height: viewportHeight };
    fitBoxRef.current = fitBox;
    reduceMotionRef.current = reduceMotion;
    chromeVisibleRef.current = chromeVisible;
    moreMenuOpenRef.current = moreMenuOpen;
    suspendedRef.current = playbackSuspended;
    isVideoErrorRef.current = isVideoError;
    effectiveDurationRef.current = effectiveDuration;
    playbackRef.current = playback;
    hasMultipleGalleryItemsRef.current = hasMultipleGalleryItems;
    activeIndexRef.current = safeActiveIndex;
    itemCountRef.current = itemCount;
    onActiveIndexChangeRef.current = onActiveIndexChange;
    onEndReachedRef.current = onEndReached;
    onActiveFirstFrameRef.current = onActiveFirstFrame;
    onCloseRef.current = onClose;
    onVideoSizeRef.current = onVideoSize;
    onCacheInvalidatedRef.current = onCacheInvalidated;
    setChromeVisibilityRef.current = setChromeVisibility;
    toggleChromeRef.current = toggleChrome;
  }, [
    viewportWidth,
    viewportHeight,
    fitBox,
    reduceMotion,
    chromeVisible,
    moreMenuOpen,
    playbackSuspended,
    isVideoError,
    effectiveDuration,
    playback,
    hasMultipleGalleryItems,
    safeActiveIndex,
    itemCount,
    onActiveIndexChange,
    onEndReached,
    onActiveFirstFrame,
    onClose,
    onVideoSize,
    onCacheInvalidated,
    setChromeVisibility,
    toggleChrome,
  ]);

  // Support desktop Web Esc, Space/Arrow transport shortcuts, and pointer-anchored wheel zoom.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        requestCloseRef.current?.();
        return;
      }

      if (suspendedRef.current || isVideoErrorRef.current) return;

      const targetTag = (event.target as { tagName?: string } | null)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') return;

      if (event.key === ' ' || event.code === 'Space') {
        event.preventDefault();
        controlsRef.current?.togglePlay();
      } else if (
        hasMultipleGalleryItemsRef.current &&
        (event.key === 'ArrowUp' || event.key === '[')
      ) {
        if (activeIndexRef.current > 0) {
          event.preventDefault();
          onActiveIndexChangeRef.current?.(activeIndexRef.current - 1);
        }
      } else if (
        hasMultipleGalleryItemsRef.current &&
        (event.key === 'ArrowDown' || event.key === ']')
      ) {
        if (activeIndexRef.current < itemCountRef.current - 1) {
          event.preventDefault();
          onActiveIndexChangeRef.current?.(activeIndexRef.current + 1);
        }
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const dur = effectiveDurationRef.current;
        if (dur <= 0) return;
        event.preventDefault();
        const delta =
          event.key === 'ArrowRight'
            ? VIDEO_VIEWER_A11Y_STEP_SECONDS
            : -VIDEO_VIEWER_A11Y_STEP_SECONDS;
        const nextTime = stepVideoPlaybackTime({
          currentTime: playbackTimeRef.current,
          duration: dur,
          deltaSeconds: delta,
        });
        playbackTimeRef.current = nextTime;
        for (const listener of timeListenersRef.current) {
          listener(nextTime);
        }
        controlsRef.current?.seekTo(nextTime);
      }
    };

    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0 || suspendedRef.current || isVideoErrorRef.current) return;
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
  }, [applyTransform, requestCloseRef]);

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

  const stageInteractionDisabled = workLayout && playbackSuspended;
  const pinchGesture = usePinchGesture({
    disableReanimated: true,
    enabled: !isVideoError && !stageInteractionDisabled,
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
      if (!workLayout && shouldAutoHideChromeForScale(next.scale) && chromeVisibleRef.current) {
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
    enabled: !stageInteractionDisabled,
    maxPointers: 1,
    minDistance: 6,
    onActivate: () => {
      if (isPinchingRef.current || isPagingAnimatingRef.current || heldPlaybackRef.current) return;
      panStartRef.current = { ...transformRef.current };
      dragModeRef.current = 'none';
    },
    onUpdate: (event) => {
      if (isPinchingRef.current || isPagingAnimatingRef.current || heldPlaybackRef.current) return;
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

      if (isVideoErrorRef.current) {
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
          if (workLayout && clean) {
            snapDismissBack();
            handleBack();
          } else {
            onCloseRef.current();
          }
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
    enabled: !isVideoError && !stageInteractionDisabled,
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
      if (!workLayout && shouldAutoHideChromeForScale(next.scale) && chromeVisibleRef.current) {
        setChromeVisibilityRef.current(false);
      }
      applyTransform(next, true);
    },
  });

  const singleTapGesture = useTapGesture({
    disableReanimated: true,
    enabled: !isVideoError && !stageInteractionDisabled,
    numberOfTaps: 1,
    maxDuration: 250,
    onDeactivate: (event) => {
      if (event.canceled) return;
      if (workLayout) controlsRef.current?.togglePlay();
      else toggleChromeRef.current();
    },
  });
  const longPressGesture = useLongPressGesture({
    disableReanimated: true,
    enabled: workLayout && !isVideoError && !stageInteractionDisabled,
    minDuration: WORK_VIDEO_HOLD_MS,
    maxDistance: 8,
    numberOfPointers: 1,
    onActivate: (event) => {
      if (
        isPinchingRef.current || transformRef.current.scale > IMAGE_VIEWER_MIN_SCALE ||
        isPagingAnimatingRef.current || isScrubbingRef.current || suspendedRef.current
      ) return;
      const intent = resolveWorkVideoHold(event.x, viewportRef.current.width);
      if (intent === 'more') {
        openWorkMore();
      } else if (intent === 'speed') {
        const handle = controlsRef.current;
        if (!handle) return;
        heldPlaybackRef.current = { handle, wasPlaying: playbackRef.current.playing };
        handle.setPlaybackRate(WORK_VIDEO_HOLD_RATE, 'play');
        setRushing(true);
      }
    },
    onFinalize: clearHold,
  });
  const tapsGesture = useExclusiveGestures(doubleTapGesture, singleTapGesture);
  const pressOrTap = useExclusiveGestures(longPressGesture, tapsGesture);
  const composedStageGesture = useSimultaneousGestures(pinchGesture, panGesture, pressOrTap);

  const handleStageLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    setStageSize((prev) =>
      prev && Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
        ? prev
        : { width, height },
    );
  };

  const handlePlaybackSnapshot = useCallback((snapshot: TaskVideoPlaybackSnapshot) => {
    if (!isScrubbingRef.current) {
      playbackTimeRef.current = snapshot.currentTime;
      for (const listener of timeListenersRef.current) {
        listener(snapshot.currentTime);
      }
    }
    playbackRef.current = isScrubbingRef.current
      ? { ...snapshot, currentTime: playbackTimeRef.current }
      : snapshot;
    setSessionMuted((prev) => (prev === snapshot.muted ? prev : snapshot.muted));
    setPlayback((prev) => {
      if (
        prev.status === snapshot.status &&
        prev.playing === snapshot.playing &&
        prev.muted === snapshot.muted &&
        prev.duration === snapshot.duration &&
        prev.firstFrameRendered === snapshot.firstFrameRendered
      ) {
        return prev;
      }
      return snapshot;
    });
  }, []);

  const handleControlsReady = useCallback((handle: TaskVideoPlayerHandle | null) => {
    controlsRef.current = handle;
    if (workLayout) handle?.setPlaybackRate(rateRef.current);
  }, [workLayout]);

  const handleSlideVideoSize = useCallback((slideKey: string, size: { width: number; height: number }) => {
    if (isPositiveFinite(size.width) && isPositiveFinite(size.height)) {
      const ratio = size.width / size.height;
      setMeasuredRatios((prev) => (prev[slideKey] === ratio ? prev : { ...prev, [slideKey]: ratio }));
    }
    if (slideKey === activeSlideKey) {
      onVideoSizeRef.current?.(size);
    }
  }, [activeSlideKey]);

  const handlePlayerCacheInvalidated = useCallback(() => {
    onCacheInvalidatedRef.current?.();
  }, []);

  const mountedSlides = useMemo(() => {
    const start = Math.max(0, safeActiveIndex - 1);
    const end = Math.min(itemCount - 1, safeActiveIndex + 1);
    const list: { slide: FullscreenVideoGalleryItem; index: number; relativeOffset: number }[] = [];
    for (let i = start; i <= end; i += 1) {
      const slide = slides[i];
      if (slide) {
        list.push({ slide, index: i, relativeOffset: i - safeActiveIndex });
      }
    }
    return list;
  }, [slides, safeActiveIndex, itemCount]);

  const displayTitle = activeSlide?.title ?? title;

  const visibleCenterActions = centerActions ?? [];
  const visibleMoreActions = moreActions ?? [];
  const hasMoreActions = visibleMoreActions.length > 0;
  const hasBottomChrome = Boolean(leftAction || visibleCenterActions.length > 0 || rightAction);
  const showPlaybackBar = !isVideoError;
  const topOffset = Math.max(insets.top + 8, 16);
  const bottomOffset = Math.max(insets.bottom + 14, 22);
  const playbackBarBottom = bottomOffset + (hasBottomChrome ? 64 : 0);
  const noticeBottom =
    bottomOffset +
    (hasBottomChrome ? (showPlaybackBar ? 124 : 64) : showPlaybackBar ? 60 : 12);
  const workBottom = insets.bottom + TOUCH_TARGET_MIN;
  const workActions = [
    ...visibleCenterActions,
    ...(leftAction ? [leftAction] : []),
  ];
  const workMoreActions = [
    ...visibleMoreActions,
    ...(rightAction ? [rightAction] : []),
  ];
  const enterClean = () => {
    closeMore();
    setClean(true);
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

      <GestureDetector gesture={composedStageGesture}>
        <Animated.View
          collapsable={false}
          onLayout={handleStageLayout}
          accessible={workLayout && !stageInteractionDisabled && !isVideoError ? true : undefined}
          accessibilityRole={workLayout && !stageInteractionDisabled && !isVideoError ? 'button' : undefined}
          accessibilityHint={workLayout ? t(playback.playing ? 'viewer.pause' : 'viewer.play') : undefined}
          onAccessibilityTap={workLayout && !stageInteractionDisabled && !isVideoError
            ? () => controlsRef.current?.togglePlay()
            : undefined}
          accessibilityLabel={
            displayTitle
              ? t('viewer.videoPreviewTitle', { title: displayTitle })
              : t('viewer.videoPreview')
          }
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
            {mountedSlides.map(({ slide, relativeOffset }) => {
              const isActiveSlide = relativeOffset === 0;
              const slideRatio = resolveVideoStageAspectRatio({
                measuredVideoRatio: measuredRatios[slide.key] ?? null,
                fallbackRatio: slide.aspectRatio ?? (isActiveSlide ? aspectRatio : null),
              });
              const slideFitBox = computeFullscreenFitBox({
                viewportWidth,
                viewportHeight,
                imageAspectRatio: slideRatio,
              });
              const shouldMountPlayer =
                isActiveSlide ||
                shouldPrebufferAdjacentVideoSlide({
                  relativeOffset,
                  isLocalFile: slide.uri.startsWith('file://'),
                  networkMode,
                  isWeb: Platform.OS === 'web',
                });

              return (
                <Animated.View
                  key={slide.key}
                  pointerEvents={isActiveSlide ? 'auto' : 'none'}
                  style={[
                    styles.pagerSlide,
                    {
                      width: viewportWidth,
                      height: viewportHeight,
                      left: relativeOffset * pageStride,
                    },
                  ]}
                >
                  {workLayout && slide.posterSource ? (
                    <View pointerEvents="none" style={styles.workBackdrop}>
                      <Image
                        source={slide.posterSource}
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                        contentFit="cover"
                        blurRadius={24}
                        style={styles.workBackdropImage}
                        cachePolicy="disk"
                      />
                      <View style={styles.workBackdropTint} />
                    </View>
                  ) : null}
                  <Animated.View
                    style={[
                      {
                        width: slideFitBox.width,
                        height: slideFitBox.height,
                      },
                      isActiveSlide
                        ? {
                            transform: [
                              { translateX: txAnim },
                              { translateY: combinedTranslateY },
                              { scale: scaleAnim },
                            ],
                          }
                        : null,
                    ]}
                  >
                    {shouldMountPlayer ? (
                      <TaskVideoPlayer
                        key={slide.key}
                        uri={slide.uri}
                        cachedUri={slide.cachedUri}
                        fallbackUri={slide.fallbackUri}
                        authToken={authToken}
                        posterSource={slide.posterSource}
                        contentFit="contain"
                        nativeControls={false}
                        showAmbientBackdrop={false}
                        initialDurationSec={slide.durationSec ?? null}
                        suspended={playbackSuspended}
                        suppressTimeUpdates={!chromeVisible}
                        active={isActiveSlide}
                        initialMuted={sessionMuted}
                        prebufferKey={slide.thumbCacheKey ?? slide.key}
                        scope={scope}
                        networkMode={networkMode}
                        onFirstFrame={
                          isActiveSlide
                            ? () => onActiveFirstFrameRef.current?.()
                            : undefined
                        }
                        onVideoSize={(size) => handleSlideVideoSize(slide.key, size)}
                        onCacheInvalidated={isActiveSlide ? handlePlayerCacheInvalidated : undefined}
                        onPlaybackSnapshot={isActiveSlide ? handlePlaybackSnapshot : undefined}
                        onControlsReady={isActiveSlide ? handleControlsReady : undefined}
                      />
                    ) : slide.posterSource ? (
                      <Image
                        source={slide.posterSource}
                        accessibilityLabel=""
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        contentPosition="center"
                        cachePolicy="disk"
                        enforceEarlyResizing
                      />
                    ) : null}
                  </Animated.View>
                </Animated.View>
              );
            })}
          </Animated.View>
        </Animated.View>
      </GestureDetector>

      {workLayout ? (
        <>
          {!playbackSuspended ? (
            <>
              {!workScrubbing ? (
                <WorkVideoChrome
                  title={displayTitle}
                  workCaption={workCaption}
                  actions={workActions}
                  top={topOffset}
                  bottom={clean ? insets.bottom : workBottom}
                  clean={clean}
                  playing={isVideoError || playback.playing}
                  muted={playback.muted}
                  rushing={rushing}
                  rate={playbackRate}
                  onBack={handleBack}
                  onToggleMute={() => controlsRef.current?.toggleMute()}
                  onEnterClean={enterClean}
                  onExitClean={() => setClean(false)}
                  onMore={openWorkMore}
                  onPlay={() => controlsRef.current?.setPlaying(true)}
                  onResetRate={() => applyPlaybackRate(WORK_VIDEO_DEFAULT_RATE)}
                />
              ) : null}
              {showPlaybackBar && !rushing && (!clean || !playback.playing || workScrubbing) ? (
                <View style={[styles.workTransport, { bottom: insets.bottom + (clean ? TOUCH_TARGET_MIN + 8 : 0) }]}>
                  <FullscreenVideoTimeControls
                    key={activeSlideKey}
                    effectiveDuration={effectiveDuration}
                    suspended={playbackSuspended}
                    isVideoError={isVideoError}
                    accentPrimary={COLORS.surfaceInk}
                    initialTimeSec={playback.currentTime}
                    subscribeTime={subscribeTime}
                    controlsRef={controlsRef}
                    playbackRef={playbackRef}
                    isScrubbingRef={isScrubbingRef}
                    compact
                    onScrubbingChange={setWorkScrubbing}
                  />
                </View>
              ) : null}
              {footerNotice && !workScrubbing && !clean && !rushing ? (
                <View pointerEvents="box-none" style={[styles.footerNoticeWrap, { bottom: workBottom + 98 }]}>
                  {footerNotice}
                </View>
              ) : null}
            </>
          ) : null}
          <WorkVideoMoreSheet
            visible={moreMenuOpen && !suspended}
            rate={playbackRate}
            actions={workMoreActions}
            onClose={closeMore}
            onSelectRate={(rate) => {
              applyPlaybackRate(rate);
              closeMore();
            }}
            onEnterClean={enterClean}
          />
        </>
      ) : null}

      {!workLayout && (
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

            {displayTitle ? (
              <View style={styles.titlePill}>
                <Text style={styles.titleText} numberOfLines={1}>
                  {displayTitle}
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

          {footerNotice ? (
            <View pointerEvents="box-none" style={[styles.footerNoticeWrap, { bottom: noticeBottom }]}>
              {footerNotice}
            </View>
          ) : null}

          {showPlaybackBar ? (
            <GlassSurface
              variant="clear"
              allowLiquidGlass={false}
              style={[
                styles.playbackPill,
                { bottom: playbackBarBottom },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={playback.playing ? t('viewer.pause') : t('viewer.play')}
                accessibilityState={{ selected: playback.playing, disabled: suspended }}
                disabled={suspended}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  controlsRef.current?.togglePlay();
                }}
                style={({ pressed }) => [
                  styles.transportCircleBtn,
                  suspended && styles.btnDisabled,
                  pressed && !suspended && styles.circleBtnPressed,
                ]}
              >
                {playback.playing ? (
                  <Pause size={18} color={COLORS.textPrimary} strokeWidth={2} />
                ) : (
                  <Play
                    size={18}
                    color={COLORS.textPrimary}
                    fill={COLORS.textPrimary}
                    strokeWidth={2}
                    style={styles.playIconOffset}
                  />
                )}
              </Pressable>

              <FullscreenVideoTimeControls
                effectiveDuration={effectiveDuration}
                suspended={suspended}
                isVideoError={isVideoError}
                accentPrimary={accent.primary}
                initialTimeSec={playback.currentTime}
                subscribeTime={subscribeTime}
                controlsRef={controlsRef}
                playbackRef={playbackRef}
                isScrubbingRef={isScrubbingRef}
              />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={playback.muted ? t('viewer.unmute') : t('viewer.mute')}
                accessibilityState={{ selected: playback.muted }}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  controlsRef.current?.toggleMute();
                }}
                style={({ pressed }) => [
                  styles.transportCircleBtn,
                  pressed && styles.circleBtnPressed,
                ]}
              >
                {playback.muted ? (
                  <VolumeX size={18} color={COLORS.textSecondary} strokeWidth={2} />
                ) : (
                  <Volume2 size={18} color={COLORS.textPrimary} strokeWidth={2} />
                )}
              </Pressable>
            </GlassSurface>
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
                    { maxWidth: leftAction || rightAction ? 260 : 358 },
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
      )}
    </View>
  );
}

export function FullscreenVideoViewer(props: FullscreenVideoViewerProps) {
  const presentation = props.presentation ?? 'overlay';
  const requestCloseRef = useRef<(() => void) | null>(null);
  const insets = useSafeAreaInsets();
  const registerModalToastHost = useToastStore((s) => s.registerModalToastHost);
  const unregisterModalToastHost = useToastStore((s) => s.unregisterModalToastHost);
  const isGallery = Boolean(props.galleryItems && props.galleryItems.length > 0);
  const activeUri = typeof props.uri === 'string' && props.uri.trim().length > 0 ? props.uri.trim() : null;
  const stageKey = resolveVideoViewerStageKey({
    mediaKey: props.mediaKey,
    uri: activeUri,
    isGallery,
  });
  const isModalVisible = presentation === 'modal' && props.visible && activeUri !== null;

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
  const bottomOffset = Math.max(insets.bottom + 14, 22);
  const toastBottomOffset =
    bottomOffset + (hasBottomChrome ? (props.footerNotice ? 196 : 132) : props.footerNotice ? 132 : 68);

  if (presentation === 'modal') {
    return (
      <Modal
        visible={props.visible && activeUri !== null}
        transparent
        animationType={Platform.OS === 'web' ? 'none' : 'fade'}
        presentationStyle="overFullScreen"
        onDismiss={props.onDismiss}
        onRequestClose={() => (props.workCaption == null ? props.onClose : requestCloseRef.current ?? props.onClose)()}
      >
        <View style={styles.modalBackdrop}>
          <GestureHandlerRootView style={styles.modalRoot}>
            {props.visible && activeUri !== null ? (
              <>
                <FullscreenVideoViewerStage
                  key={stageKey}
                  uri={activeUri}
                  stageKey={stageKey}
                  cachedUri={props.cachedUri}
                  fallbackUri={props.fallbackUri}
                  authToken={props.authToken}
                  posterSource={props.posterSource}
                  aspectRatio={props.aspectRatio}
                  durationSec={props.durationSec}
                  title={props.title}
                  presentation="modal"
                  suspended={Boolean(props.suspended)}
                  galleryItems={props.galleryItems}
                  activeIndex={props.activeIndex}
                  onActiveIndexChange={props.onActiveIndexChange}
                  onEndReached={props.onEndReached}
                  scope={props.scope}
                  networkMode={props.networkMode}
                  onActiveFirstFrame={props.onActiveFirstFrame}
                  onClose={props.onClose}
                  onVideoSize={props.onVideoSize}
                  onCacheInvalidated={props.onCacheInvalidated}
                  leftAction={props.leftAction}
                  centerActions={props.centerActions}
                  rightAction={props.rightAction}
                  moreActions={props.moreActions}
                  footerNotice={props.footerNotice}
                  workCaption={props.workCaption}
                  requestCloseRef={requestCloseRef}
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

  if (!props.visible || activeUri === null) {
    return null;
  }

  return (
    <View style={[StyleSheet.absoluteFill, styles.overlayRoot]} accessibilityViewIsModal>
      <FullscreenVideoViewerStage
        key={stageKey}
        uri={activeUri}
        stageKey={stageKey}
        cachedUri={props.cachedUri}
        fallbackUri={props.fallbackUri}
        authToken={props.authToken}
        posterSource={props.posterSource}
        aspectRatio={props.aspectRatio}
        durationSec={props.durationSec}
        title={props.title}
        presentation="overlay"
        suspended={Boolean(props.suspended)}
        galleryItems={props.galleryItems}
        activeIndex={props.activeIndex}
        onActiveIndexChange={props.onActiveIndexChange}
        onEndReached={props.onEndReached}
        scope={props.scope}
        networkMode={props.networkMode}
        onActiveFirstFrame={props.onActiveFirstFrame}
        onClose={props.onClose}
        onVideoSize={props.onVideoSize}
        onCacheInvalidated={props.onCacheInvalidated}
        leftAction={props.leftAction}
        centerActions={props.centerActions}
        rightAction={props.rightAction}
        moreActions={props.moreActions}
        footerNotice={props.footerNotice}
        workCaption={props.workCaption}
        requestCloseRef={requestCloseRef}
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
    position: 'relative',
  },
  pagerSlide: {
    position: 'absolute',
    top: 0,
    alignItems: 'center',
    justifyContent: 'center',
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
  playbackPill: {
    position: 'absolute',
    left: 16,
    right: 16,
    minHeight: 48,
    paddingHorizontal: 4,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  transportCircleBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIconOffset: {
    marginLeft: 2,
  },
  elapsedTimeText: {
    minWidth: 36,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  durationTimeText: {
    minWidth: 36,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    color: COLORS.textSecondary,
    textAlign: 'left',
  },
  workBackdrop: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    backgroundColor: COLORS.bgApp,
  },
  workBackdropImage: {
    ...StyleSheet.absoluteFill,
    transform: [{ scale: 1.2 }],
  },
  workBackdropTint: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLORS.mediaDim,
  },
  workTransport: {
    position: 'absolute',
    left: 10,
    right: 10,
    minHeight: TOUCH_TARGET_MIN,
  },
  workScrubberRail: {
    height: 2,
    backgroundColor: COLORS.glassBorder,
  },
  workScrubberThumb: {
    width: 5,
    height: 5,
  },
  workSeekTime: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: TOUCH_TARGET_MIN + 12,
    textAlign: 'center',
    fontSize: 30,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: COLORS.textPrimary,
    textShadowColor: COLORS.pureBlack,
    textShadowRadius: 5,
  },
  scrubberHitArea: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SCRUBBER_HORIZONTAL_INSET,
    justifyContent: 'center',
  },
  scrubberTrackInner: {
    width: '100%',
    height: 16,
    justifyContent: 'center',
  },
  scrubberRail: {
    width: '100%',
    height: 4,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.progressTrackOnDark,
    overflow: 'hidden',
  },
  scrubberRailActive: {
    height: 6,
  },
  scrubberFill: {
    height: '100%',
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceInk,
  },
  scrubberThumbAnchor: {
    position: 'absolute',
    top: '50%',
    width: 14,
    height: 14,
    marginLeft: -7,
    marginTop: -7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrubberThumb: {
    width: 10,
    height: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceInk,
  },
  scrubberThumbActive: {
    width: 14,
    height: 14,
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
