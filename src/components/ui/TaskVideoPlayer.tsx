import { Image } from 'expo-image';
import {
  VideoView,
  useVideoPlayer,
  type VideoContentFit,
  type VideoPlayerStatus,
  type VideoSource,
} from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { FULL_BLEED_VIDEO_STYLE, type AmbientMediaSource } from '@/components/ui/AmbientMediaImage';
import { useVideoNaturalSize } from '@/components/ui/useVideoNaturalSize';
import { getApiBaseUrl } from '@/config/env';
import { resolveAmbientOverscan } from '@/domain/influencer/media-framing';
import { isDirectHttpMediaUrl, shouldAttachGatewayAuth } from '@/domain/influencer/media-save';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

interface TaskVideoPlayerProps {
  uri: string;
  cachedUri?: string | null;
  fallbackUri?: string | null;
  authToken?: string | null;
  posterSource?: AmbientMediaSource | null;
  contentFit?: VideoContentFit;
  onVideoSize?: (size: { width: number; height: number }) => void;
  onCacheInvalidated?: () => void;
}

const BACKDROP_BLUR = 18;
const BACKDROP_OVERSCAN = resolveAmbientOverscan(BACKDROP_BLUR);

export function TaskVideoPlayer(props: TaskVideoPlayerProps) {
  const {
    uri,
    cachedUri,
    fallbackUri,
    authToken,
    posterSource,
    contentFit = 'contain',
    onVideoSize,
    onCacheInvalidated,
  } = props;
  const videoViewRef = useRef<VideoView | null>(null);
  const [activeUri, setActiveUri] = useState(uri);
  const [renderedUri, setRenderedUri] = useState<string | null>(null);
  const [statusState, setStatusState] = useState<{
    uri: string;
    status: VideoPlayerStatus;
  } | null>(null);
  const [switchedCachedUri, setSwitchedCachedUri] = useState<string | null>(null);
  const [autoPlayTargetUri, setAutoPlayTargetUri] = useState<string | null>(null);

  const fallbackTriedRef = useRef(false);
  const cachedRetryTriedRef = useRef(false);
  const onCacheInvalidatedRef = useRef(onCacheInvalidated);

  useEffect(() => {
    onCacheInvalidatedRef.current = onCacheInvalidated;
  }, [onCacheInvalidated]);

  const videoSource: VideoSource = useMemo(() => {
    if (
      Platform.OS !== 'web' &&
      authToken &&
      isDirectHttpMediaUrl(activeUri) &&
      shouldAttachGatewayAuth(activeUri, getApiBaseUrl())
    ) {
      return {
        uri: activeUri,
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      };
    }
    return activeUri;
  }, [activeUri, authToken]);

  const player = useVideoPlayer(videoSource, (instance) => {
    instance.loop = true;
    instance.play();
  });

  const status: VideoPlayerStatus =
    statusState && statusState.uri === activeUri ? statusState.status : player.status;
  const firstFrameRendered = renderedUri === activeUri;

  if (
    status === 'error' &&
    cachedUri &&
    cachedUri.startsWith('file://') &&
    activeUri !== cachedUri &&
    switchedCachedUri !== cachedUri
  ) {
    setSwitchedCachedUri(cachedUri);
    setAutoPlayTargetUri(cachedUri);
    setActiveUri(cachedUri);
  }

  const { handleFirstFrameRender } = useVideoNaturalSize({
    player,
    uri: activeUri,
    videoViewRef,
    onVideoSize,
  });

  useEffect(() => {
    if (autoPlayTargetUri === activeUri && status === 'readyToPlay') {
      try {
        player.play();
      } catch {
        // Native player may already be released during modal dismissal.
      }
    }
  }, [autoPlayTargetUri, activeUri, status, player]);

  useEffect(() => {
    let cancelled = false;

    const sub = player.addListener('statusChange', ({ status: nextStatus }) => {
      if (cancelled) return;
      setStatusState({ uri: activeUri, status: nextStatus });

      if (nextStatus === 'error') {
        if (
          activeUri.startsWith('file://') &&
          fallbackUri &&
          fallbackUri !== activeUri &&
          !fallbackTriedRef.current
        ) {
          fallbackTriedRef.current = true;
          setAutoPlayTargetUri(fallbackUri);
          onCacheInvalidatedRef.current?.();
          setActiveUri(fallbackUri);
          return;
        }
        if (
          !activeUri.startsWith('file://') &&
          cachedUri &&
          cachedUri.startsWith('file://') &&
          cachedUri !== activeUri &&
          !cachedRetryTriedRef.current
        ) {
          cachedRetryTriedRef.current = true;
          setAutoPlayTargetUri(cachedUri);
          setSwitchedCachedUri(cachedUri);
          setActiveUri(cachedUri);
        }
      } else if (nextStatus === 'readyToPlay' && autoPlayTargetUri === activeUri) {
        setAutoPlayTargetUri(null);
        try {
          player.play();
        } catch {
          // Native player may already be released during modal dismissal.
        }
      }
    });

    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [player, activeUri, fallbackUri, cachedUri, autoPlayTargetUri]);

  const handleRetry = () => {
    const nextUri =
      cachedUri && cachedUri.startsWith('file://')
        ? cachedUri
        : fallbackUri || uri;
    setAutoPlayTargetUri(nextUri);
    setRenderedUri(null);
    if (nextUri !== activeUri) {
      setActiveUri(nextUri);
      return;
    }
    setStatusState({ uri: activeUri, status: 'loading' });
    void player
      .replaceAsync(videoSource)
      .then(() => {
        try {
          player.play();
        } catch {
          // Ignore if player already released.
        }
      })
      .catch(() => {
        setStatusState({ uri: activeUri, status: 'error' });
      });
  };

  return (
    <View style={styles.root}>
      {posterSource ? (
        <Image
          source={posterSource}
          accessibilityLabel=""
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={styles.backdrop}
          contentFit="cover"
          contentPosition="center"
          blurRadius={BACKDROP_BLUR}
          cachePolicy="memory-disk"
        />
      ) : null}
      <VideoView
        ref={videoViewRef}
        player={player}
        style={FULL_BLEED_VIDEO_STYLE}
        contentFit={contentFit}
        nativeControls
        playsInline
        onFirstFrameRender={() => {
          setRenderedUri(activeUri);
          handleFirstFrameRender();
        }}
      />

      {status === 'loading' && !firstFrameRendered ? (
        <View pointerEvents="none" style={styles.centerOverlay}>
          <View style={styles.loadingPill}>
            <ActivityIndicator size="small" color={COLORS.textPrimary} />
          </View>
        </View>
      ) : null}

      {status === 'error' ? (
        <View style={styles.centerOverlay}>
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>视频加载失败</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="重试播放"
              onPress={handleRetry}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.retryBtnText}>重试</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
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
  backdrop: {
    position: 'absolute',
    top: -BACKDROP_OVERSCAN,
    right: -BACKDROP_OVERSCAN,
    bottom: -BACKDROP_OVERSCAN,
    left: -BACKDROP_OVERSCAN,
  },
  centerOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingPill: {
    width: 48,
    height: 48,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.56)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorCard: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: RADII.card,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    gap: 10,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  retryBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 18,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
