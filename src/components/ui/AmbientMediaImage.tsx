import {
  Image,
  type ImageContentPosition,
  type ImageLoadEventData,
  type ImageSource,
  type ImageTransition,
} from 'expo-image';
import type { VideoThumbnail } from 'expo-video';
import { memo, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import {
  type AmbientMediaLoadingPlaceholderMode,
  isRemoteMediaSource,
  resolveAmbientContainForegroundFit,
  resolveAmbientMediaLoadingState,
  resolveAmbientOverscan,
} from '@/domain/influencer/media-framing';
import { COLORS } from '@/theme/tokens';

const MAX_LOADED_REMOTE_KEYS = 500;
const loadedRemoteKeys = new Set<string>();

function markRemoteKeyLoaded(key: string): void {
  if (!key) return;
  if (loadedRemoteKeys.has(key)) {
    loadedRemoteKeys.delete(key);
  }
  loadedRemoteKeys.add(key);
  if (loadedRemoteKeys.size > MAX_LOADED_REMOTE_KEYS) {
    const oldest = loadedRemoteKeys.values().next().value;
    if (oldest !== undefined) {
      loadedRemoteKeys.delete(oldest);
    }
  }
}

export type AmbientMediaSource = ImageSource | VideoThumbnail | string | number;

/**
 * Explicit width/height fill for `<VideoView>` across iOS and Web (H5).
 * HTML `<video>` is a replaced element and ignores `top/right/bottom/left`
 * stretching when `width` and `height` are omitted (such as `StyleSheet.absoluteFill`).
 */
export const FULL_BLEED_VIDEO_STYLE = {
  position: 'absolute',
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
} as const;

export interface AmbientMediaImageProps {
  source: AmbientMediaSource;
  fit: 'cover' | 'ambient-contain';
  contentPosition?: ImageContentPosition;
  allowSlightHorizontalCover?: boolean;
  blurRadius?: number;
  scrimOpacity?: number;
  studioBackgroundColor?: string;
  opacity?: number;
  accessibilityLabel?: string;
  recyclingKey?: string;
  cachePolicy?: 'none' | 'disk' | 'memory' | 'memory-disk';
  enforceEarlyResizing?: boolean;
  priority?: 'low' | 'normal' | 'high';
  transition?: number | ImageTransition | null;
  loadingPlaceholder?: AmbientMediaLoadingPlaceholderMode;
  onLoad?: (event: ImageLoadEventData) => void;
  onError?: () => void;
}

function getSourceIdentityKey(source: AmbientMediaSource, recyclingKey?: string): string {
  if (recyclingKey) return recyclingKey;
  if (typeof source === 'string' || typeof source === 'number') return String(source);
  if (source && typeof source === 'object' && 'uri' in source && typeof source.uri === 'string') {
    return source.uri;
  }
  return 'object-source';
}

/**
 * Renders an image inside a rounded or full-bleed preview container without
 * dark letterbox/pillarbox bars across iOS, Android, and Web (H5).
 *
 * Keeps a single layout-observing root and keyed backdrop/foreground `<Image>`
 * layers so dynamically toggling `fit` preserves container measurements and
 * never mutates a sharp foreground node into a blurred backdrop node.
 */
export const AmbientMediaImage = memo(function AmbientMediaImage(props: AmbientMediaImageProps) {
  const {
    source,
    fit,
    contentPosition,
    allowSlightHorizontalCover = false,
    blurRadius = 20,
    scrimOpacity = 0,
    studioBackgroundColor,
    opacity,
    accessibilityLabel,
    recyclingKey,
    cachePolicy = 'disk',
    enforceEarlyResizing = true,
    priority,
    transition,
    loadingPlaceholder = 'shimmer',
    onLoad,
    onError,
  } = props;

  const sourceKey = getSourceIdentityKey(source, recyclingKey);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number } | null>(null);
  const [mediaSize, setMediaSize] = useState<{
    source: AmbientMediaSource;
    key: string;
    width: number;
    height: number;
  } | null>(null);
  const [settled, setSettled] = useState<{
    key: string;
    status: 'loaded' | 'error';
  } | null>(null);
  const { reduceMotion } = useAccessibilityPrefs();
  const pulseAnim = useRef(new Animated.Value(0.65)).current;

  const isRemote = isRemoteMediaSource(source);
  const settledStatus = settled && settled.key === sourceKey ? settled.status : 'idle';
  const { showPlaceholder } = resolveAmbientMediaLoadingState({
    isRemote,
    loadingPlaceholder,
    loadedInCache: loadedRemoteKeys.has(sourceKey),
    settledStatus,
  });
  const effectiveTransition =
    transition !== undefined
      ? transition
      : isRemote && loadingPlaceholder !== 'none'
        ? { duration: 150, effect: 'cross-dissolve' as const }
        : undefined;

  useEffect(() => {
    if (!showPlaceholder || reduceMotion) {
      pulseAnim.setValue(0.65);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.92,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.38,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [showPlaceholder, reduceMotion, pulseAnim]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    setContainerSize((prev) =>
      prev && Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
        ? prev
        : { width, height },
    );
  };

  const isAmbient = fit === 'ambient-contain';
  const activeMediaSize =
    mediaSize &&
    mediaSize.key === sourceKey &&
    (sourceKey !== 'object-source' || mediaSize.source === source)
      ? mediaSize
      : null;

  const foregroundFit = isAmbient
    ? resolveAmbientContainForegroundFit({
        mediaWidth: activeMediaSize?.width,
        mediaHeight: activeMediaSize?.height,
        containerWidth: containerSize?.width,
        containerHeight: containerSize?.height,
        allowSlightHorizontalCover,
      })
    : 'cover';

  const overscan = resolveAmbientOverscan(blurRadius);
  const hasStudioBackdrop = Boolean(studioBackgroundColor?.trim());
  const safeScrimOpacity = Number.isFinite(scrimOpacity)
    ? Math.min(1, Math.max(0, scrimOpacity))
    : 0;
  const foregroundPosition: ImageContentPosition =
    foregroundFit === 'cover' ? (contentPosition ?? (isAmbient ? 'center' : 'top')) : 'center';

  const showAmbientBackdrop =
    isAmbient &&
    !hasStudioBackdrop &&
    !(activeMediaSize && containerSize && foregroundFit === 'cover');

  return (
    <View
      style={[
        styles.root,
        hasStudioBackdrop && { backgroundColor: studioBackgroundColor },
        opacity !== undefined && { opacity },
      ]}
      onLayout={handleLayout}
    >
      {showAmbientBackdrop ? (
        <Image
          key="backdrop"
          source={source}
          recyclingKey={`bg:${sourceKey}`}
          accessibilityLabel=""
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={{
            position: 'absolute',
            top: -overscan,
            right: -overscan,
            bottom: -overscan,
            left: -overscan,
          }}
          contentFit="cover"
          contentPosition="center"
          blurRadius={blurRadius}
          cachePolicy={cachePolicy}
          enforceEarlyResizing={enforceEarlyResizing}
          priority="low"
          transition={effectiveTransition}
        />
      ) : null}
      {showAmbientBackdrop && safeScrimOpacity > 0 ? (
        <View
          key="scrim"
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: `rgba(9, 9, 11, ${safeScrimOpacity})` },
          ]}
        />
      ) : null}
      <Image
        key="foreground"
        source={source}
        recyclingKey={`fg:${sourceKey}`}
        accessibilityLabel={accessibilityLabel}
        style={StyleSheet.absoluteFill}
        contentFit={foregroundFit}
        contentPosition={foregroundPosition}
        cachePolicy={cachePolicy}
        enforceEarlyResizing={enforceEarlyResizing}
        priority={priority}
        transition={effectiveTransition}
        onLoad={(event) => {
          if (isRemote) {
            markRemoteKeyLoaded(sourceKey);
          }
          setSettled({ key: sourceKey, status: 'loaded' });
          const w = event.source?.width;
          const h = event.source?.height;
          if (w && h) {
            setMediaSize({ source, key: sourceKey, width: w, height: h });
          }
          onLoad?.(event);
        }}
        onError={() => {
          setSettled({ key: sourceKey, status: 'error' });
          onError?.();
        }}
      />
      {showPlaceholder ? (
        <View key="loading-placeholder" pointerEvents="none" style={styles.loadingPlaceholder}>
          <Animated.View style={[styles.loadingSheen, { opacity: pulseAnim }]} />
          <ActivityIndicator size="small" color={COLORS.textMuted} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  loadingPlaceholder: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingSheen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.surfaceTile,
  },
});
