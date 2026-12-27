import { VideoView, useVideoPlayer } from 'expo-video';
import { Play } from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { AmbientMediaImage, FULL_BLEED_VIDEO_STYLE } from '@/components/ui/AmbientMediaImage';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { useVideoNaturalSize } from '@/components/ui/useVideoNaturalSize';
import type { IdentityStorageScope } from '@/domain/influencer/identity-scope';
import {
  buildVideoCardSource,
  cacheThumbnail,
  getCachedThumbnailResult,
  hasFailedThumbnailMemory,
  requestVideoThumbnail,
  thumbnailCache,
  type CachedThumbnailMedia,
} from '@/services/media/video-thumbnail-service';
import { COLORS, RADII } from '@/theme/tokens';

// Re-export helpers so existing imports from VideoCardPreview stay intact.
export { buildVideoCardSource, cacheThumbnail, thumbnailCache };

interface VideoCardPreviewProps {
  uri: string;
  fallbackUri?: string | null;
  cacheKey?: string | null;
  authToken?: string | null;
  placeholderSource?: string | number | null;
  scope?: IdentityStorageScope | null;
  priority?: boolean;
  refreshNonce?: number;
  mode: 'autoplay' | 'thumbnail';
  active: boolean;
  contentFit?: 'cover' | 'contain';
  onMediaDimensions?: (width: number, height: number) => void;
  onCacheInvalidated?: () => void;
}

function PlayerVideoSurface({
  uri,
  fallbackUri,
  authToken,
  active,
  loop,
  contentFit = 'cover',
  onMediaDimensions,
  onCacheInvalidated,
}: {
  uri: string;
  fallbackUri?: string | null;
  authToken?: string | null;
  active: boolean;
  loop: boolean;
  contentFit?: 'cover' | 'contain';
  onMediaDimensions?: (width: number, height: number) => void;
  onCacheInvalidated?: () => void;
}) {
  const [activeUri, setActiveUri] = useState(uri);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [fallbackFromUri, setFallbackFromUri] = useState<string | null>(null);
  const videoViewRef = useRef<VideoView | null>(null);
  const onCacheInvalidatedRef = useRef(onCacheInvalidated);
  useEffect(() => {
    onCacheInvalidatedRef.current = onCacheInvalidated;
  }, [onCacheInvalidated]);

  if (uri !== activeUri && (!active || failedUri === activeUri) && fallbackFromUri !== uri) {
    setActiveUri(uri);
  }

  const videoSource = useMemo(
    () => buildVideoCardSource(activeUri, authToken),
    [activeUri, authToken],
  );

  const player = useVideoPlayer(videoSource, (instance) => {
    instance.loop = loop;
    instance.muted = true;
    if (Platform.OS !== 'web') {
      try {
        instance.audioMixingMode = 'mixWithOthers';
      } catch {
        // Ignore platform differences when setting audio mixing mode.
      }
      try {
        instance.bufferOptions = {
          preferredForwardBufferDuration: 1.5,
          maxBufferBytes: 4 * 1024 * 1024,
          waitsToMinimizeStalling: false,
        };
      } catch {
        // Ignore unsupported buffer options on older runtimes.
      }
    }
    if (active) {
      instance.play();
    }
  });

  const handleVideoSize = useCallback(
    (size: { width: number; height: number }) => {
      onMediaDimensions?.(size.width, size.height);
    },
    [onMediaDimensions],
  );

  const { handleFirstFrameRender } = useVideoNaturalSize({
    player,
    uri: activeUri,
    videoViewRef,
    onVideoSize: handleVideoSize,
  });

  useEffect(() => {
    let cancelled = false;
    const sub = player.addListener('statusChange', ({ status }) => {
      if (cancelled) return;
      if (status === 'error') {
        if (
          activeUri.startsWith('file://') &&
          fallbackUri &&
          fallbackUri !== activeUri &&
          fallbackFromUri !== activeUri
        ) {
          setFallbackFromUri(activeUri);
          onCacheInvalidatedRef.current?.();
          setActiveUri(fallbackUri);
          return;
        }
        setFailedUri(activeUri);
      } else if (status === 'readyToPlay') {
        setFailedUri((prev) => (prev === activeUri ? null : prev));
      }
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [player, activeUri, fallbackUri, fallbackFromUri]);

  useEffect(() => {
    try {
      if (active) {
        player.play();
      } else {
        player.pause();
      }
    } catch {
      // Native player may already be released during rapid transitions.
    }
  }, [player, active]);

  if (failedUri === activeUri) {
    return null;
  }

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <VideoView
        ref={videoViewRef}
        player={player}
        style={FULL_BLEED_VIDEO_STYLE}
        contentFit={contentFit}
        nativeControls={false}
        playsInline
        allowsPictureInPicture={false}
        fullscreenOptions={{ enable: false }}
        onFirstFrameRender={handleFirstFrameRender}
      />
    </View>
  );
}

/**
 * Headless native thumbnail extractor backed by the concurrency-capped
 * `video-thumbnail-service` queue and account-scoped disk poster cache.
 */
export function NativeThumbnailExtractor({
  uri,
  fallbackUri,
  cacheKey,
  authToken,
  scope,
  priority,
  forceRetry,
  onExtracted,
  onFailed,
  onCacheInvalidated,
}: {
  uri: string;
  fallbackUri?: string | null;
  cacheKey?: string | null;
  authToken?: string | null;
  scope?: IdentityStorageScope | null;
  priority?: boolean;
  forceRetry?: boolean;
  onExtracted: (
    targetUri: string,
    thumb: CachedThumbnailMedia,
    dimensions?: { width?: number; height?: number },
  ) => void;
  onFailed: (targetUri: string) => void;
  onCacheInvalidated?: () => void;
}) {
  const onExtractedRef = useRef(onExtracted);
  const onFailedRef = useRef(onFailed);
  const onCacheInvalidatedRef = useRef(onCacheInvalidated);

  useEffect(() => {
    onExtractedRef.current = onExtracted;
    onFailedRef.current = onFailed;
    onCacheInvalidatedRef.current = onCacheInvalidated;
  }, [onExtracted, onFailed, onCacheInvalidated]);

  useEffect(() => {
    let cancelled = false;
    void requestVideoThumbnail({
      uri,
      fallbackUri,
      cacheKey,
      authToken,
      scope,
      priority,
      forceRetry,
      onCacheInvalidated: () => onCacheInvalidatedRef.current?.(),
    }).then((result) => {
      if (cancelled) return;
      if (result) {
        onExtractedRef.current(uri, result.source, {
          width: result.width,
          height: result.height,
        });
      } else {
        onFailedRef.current(uri);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [uri, fallbackUri, cacheKey, authToken, scope, priority, forceRetry]);

  return null;
}

function ThumbnailLoadingBackdrop({
  placeholderSource,
  contentFit,
}: {
  placeholderSource?: string | number | null;
  contentFit: 'cover' | 'contain';
}) {
  const { reduceMotion } = useAccessibilityPrefs();
  const [pulseAnim] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    if (reduceMotion) {
      pulseAnim.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.85,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.3,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, pulseAnim]);

  return (
    <View pointerEvents="none" style={styles.placeholderRoot}>
      {placeholderSource !== undefined && placeholderSource !== null ? (
        <AmbientMediaImage
          source={placeholderSource}
          fit={contentFit === 'contain' ? 'ambient-contain' : 'cover'}
          contentPosition={contentFit === 'contain' ? 'center' : 'top'}
          blurRadius={16}
          opacity={0.42}
          loadingPlaceholder="none"
        />
      ) : null}
      <Animated.View style={[styles.placeholderSheen, { opacity: pulseAnim }]} />
    </View>
  );
}

export const VideoCardPreview = memo(function VideoCardPreview(props: VideoCardPreviewProps) {
  const contentFit = props.contentFit ?? 'cover';
  const effectiveCacheKey = props.cacheKey?.trim() || props.uri;
  const refreshNonce = props.refreshNonce ?? 0;

  const [thumbEntry, setThumbEntry] = useState<{
    key: string;
    thumb: CachedThumbnailMedia;
  } | null>(null);
  const [failedState, setFailedState] = useState<{
    key: string;
    uri: string;
    nonce: number;
  } | null>(null);

  const onMediaDimensionsRef = useRef(props.onMediaDimensions);
  useEffect(() => {
    onMediaDimensionsRef.current = props.onMediaDimensions;
  }, [props.onMediaDimensions]);

  const handleExtracted = useCallback(
    (
      extractedUri: string,
      nextThumb: CachedThumbnailMedia,
      dimensions?: { width?: number; height?: number },
    ) => {
      cacheThumbnail(effectiveCacheKey, nextThumb, dimensions);
      if (extractedUri !== effectiveCacheKey) {
        cacheThumbnail(extractedUri, nextThumb, dimensions);
      }
      setThumbEntry({ key: effectiveCacheKey, thumb: nextThumb });
      setFailedState((prev) => (prev && prev.key === effectiveCacheKey ? null : prev));
      const w =
        dimensions?.width ??
        ('width' in nextThumb && typeof nextThumb.width === 'number' ? nextThumb.width : undefined);
      const h =
        dimensions?.height ??
        ('height' in nextThumb && typeof nextThumb.height === 'number'
          ? nextThumb.height
          : undefined);
      if (typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0) {
        onMediaDimensionsRef.current?.(w, h);
      }
    },
    [effectiveCacheKey],
  );

  const handleFailed = useCallback(
    (failedTargetUri: string) => {
      setFailedState({
        key: effectiveCacheKey,
        uri: failedTargetUri,
        nonce: refreshNonce,
      });
    },
    [effectiveCacheKey, refreshNonce],
  );

  const forwardDimensions = useCallback((width: number, height: number) => {
    onMediaDimensionsRef.current?.(width, height);
  }, []);

  if (props.mode === 'autoplay' && props.active) {
    return (
      <PlayerVideoSurface
        uri={props.uri}
        fallbackUri={props.fallbackUri}
        authToken={props.authToken}
        active
        loop
        contentFit={contentFit}
        onMediaDimensions={forwardDimensions}
        onCacheInvalidated={props.onCacheInvalidated}
      />
    );
  }

  const cachedResult =
    getCachedThumbnailResult(effectiveCacheKey) ?? getCachedThumbnailResult(props.uri);
  const resolvedThumb =
    (thumbEntry?.key === effectiveCacheKey ? thumbEntry.thumb : null) ??
    cachedResult?.source ??
    null;

  if (resolvedThumb) {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <AmbientMediaImage
          source={resolvedThumb}
          recyclingKey={effectiveCacheKey}
          fit={contentFit === 'contain' ? 'ambient-contain' : 'cover'}
          contentPosition={contentFit === 'contain' ? 'center' : 'top'}
          blurRadius={12}
          loadingPlaceholder="none"
          transition={{ duration: 200, effect: 'cross-dissolve' }}
          onLoad={(e) => {
            if (e.source?.width && e.source?.height) {
              onMediaDimensionsRef.current?.(e.source.width, e.source.height);
            }
          }}
        />
      </View>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <PlayerVideoSurface
        uri={props.uri}
        fallbackUri={props.fallbackUri}
        authToken={props.authToken}
        active={false}
        loop={false}
        contentFit={contentFit}
        onMediaDimensions={forwardDimensions}
        onCacheInvalidated={props.onCacheInvalidated}
      />
    );
  }

  const failedLocally =
    failedState !== null &&
    failedState.key === effectiveCacheKey &&
    failedState.uri === props.uri &&
    failedState.nonce === refreshNonce;
  const thumbFailed =
    failedLocally || (refreshNonce === 0 && hasFailedThumbnailMemory(effectiveCacheKey));

  if (thumbFailed) {
    return (
      <View pointerEvents="none" style={styles.failedRoot}>
        <View style={styles.failedPlayCircle}>
          <Play
            size={20}
            color={COLORS.textSecondary}
            strokeWidth={1.85}
            style={styles.failedPlayIcon}
          />
        </View>
      </View>
    );
  }

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <ThumbnailLoadingBackdrop
        placeholderSource={props.placeholderSource}
        contentFit={contentFit}
      />
      <NativeThumbnailExtractor
        key={`${effectiveCacheKey}:${props.uri}:${refreshNonce}`}
        uri={props.uri}
        fallbackUri={props.fallbackUri}
        cacheKey={effectiveCacheKey}
        authToken={props.authToken}
        scope={props.scope}
        priority={props.priority}
        forceRetry={refreshNonce > 0}
        onExtracted={handleExtracted}
        onFailed={handleFailed}
        onCacheInvalidated={props.onCacheInvalidated}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  placeholderRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.surfaceCard,
    overflow: 'hidden',
  },
  placeholderSheen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.surfaceTile,
  },
  failedRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  failedPlayCircle: {
    width: 44,
    height: 44,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mediaDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  failedPlayIcon: {
    marginLeft: 2,
  },
});
