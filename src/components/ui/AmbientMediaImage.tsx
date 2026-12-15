import {
  Image,
  type ImageContentPosition,
  type ImageLoadEventData,
  type ImageSource,
  type ImageTransition,
} from 'expo-image';
import type { VideoThumbnail } from 'expo-video';
import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import {
  resolveAmbientContainForegroundFit,
  resolveAmbientOverscan,
} from '@/domain/influencer/media-framing';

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
  opacity?: number;
  accessibilityLabel?: string;
  recyclingKey?: string;
  cachePolicy?: 'none' | 'disk' | 'memory' | 'memory-disk';
  priority?: 'low' | 'normal' | 'high';
  transition?: number | ImageTransition | null;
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
export function AmbientMediaImage(props: AmbientMediaImageProps) {
  const {
    source,
    fit,
    contentPosition,
    allowSlightHorizontalCover = false,
    blurRadius = 20,
    scrimOpacity = 0,
    opacity,
    accessibilityLabel,
    recyclingKey,
    cachePolicy = 'memory-disk',
    priority,
    transition,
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
  const safeScrimOpacity = Number.isFinite(scrimOpacity)
    ? Math.min(1, Math.max(0, scrimOpacity))
    : 0;
  const foregroundPosition: ImageContentPosition =
    foregroundFit === 'cover' ? (contentPosition ?? (isAmbient ? 'center' : 'top')) : 'center';

  return (
    <View
      style={[styles.root, opacity !== undefined && { opacity }]}
      onLayout={handleLayout}
    >
      {isAmbient ? (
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
          transition={transition}
        />
      ) : null}
      {isAmbient && safeScrimOpacity > 0 ? (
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
        priority={priority}
        transition={transition}
        onLoad={(event) => {
          const w = event.source?.width;
          const h = event.source?.height;
          if (w && h) {
            setMediaSize({ source, key: sourceKey, width: w, height: h });
          }
          onLoad?.(event);
        }}
        onError={onError}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
});
