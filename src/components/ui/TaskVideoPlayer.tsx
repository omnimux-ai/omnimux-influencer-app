import { Image } from 'expo-image';
import {
  VideoView,
  useVideoPlayer,
  type VideoContentFit,
  type VideoPlayerStatus,
  type VideoSource,
} from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { FULL_BLEED_VIDEO_STYLE, type AmbientMediaSource } from '@/components/ui/AmbientMediaImage';
import { useVideoNaturalSize } from '@/components/ui/useVideoNaturalSize';
import { getApiBaseUrl } from '@/config/env';
import { resolveAmbientOverscan } from '@/domain/influencer/media-framing';
import { isDirectHttpMediaUrl, shouldAttachGatewayAuth } from '@/domain/influencer/media-save';
import {
  VIDEO_VIEWER_TIME_UPDATE_INTERVAL_SEC,
  resolveVideoDurationSeconds,
} from '@/domain/influencer/video-viewer';
import { useT } from '@/i18n';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';

export interface TaskVideoPlaybackSnapshot {
  status: VideoPlayerStatus;
  playing: boolean;
  muted: boolean;
  currentTime: number;
  duration: number;
  firstFrameRendered: boolean;
}

export interface TaskVideoPlayerHandle {
  togglePlay: () => void;
  setPlaying: (playing: boolean) => void;
  toggleMute: () => void;
  setMuted: (muted: boolean) => void;
  seekTo: (seconds: number) => void;
  retry: () => void;
}

interface TaskVideoPlayerProps {
  uri: string;
  cachedUri?: string | null;
  fallbackUri?: string | null;
  authToken?: string | null;
  posterSource?: AmbientMediaSource | null;
  contentFit?: VideoContentFit;
  nativeControls?: boolean;
  showAmbientBackdrop?: boolean;
  initialDurationSec?: number | null;
  suspended?: boolean;
  suppressTimeUpdates?: boolean;
  onVideoSize?: (size: { width: number; height: number }) => void;
  onCacheInvalidated?: () => void;
  onPlaybackSnapshot?: (snapshot: TaskVideoPlaybackSnapshot) => void;
  onControlsReady?: (handle: TaskVideoPlayerHandle | null) => void;
}

const BACKDROP_BLUR = 18;
const BACKDROP_OVERSCAN = resolveAmbientOverscan(BACKDROP_BLUR);

function readFiniteNonNegative(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function TaskVideoPlayer(props: TaskVideoPlayerProps) {
  const t = useT();
  const {
    uri,
    cachedUri,
    fallbackUri,
    authToken,
    posterSource,
    contentFit = 'contain',
    nativeControls = true,
    showAmbientBackdrop = true,
    initialDurationSec = null,
    suspended = false,
    suppressTimeUpdates = false,
    onVideoSize,
    onCacheInvalidated,
    onPlaybackSnapshot,
    onControlsReady,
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
  const onPlaybackSnapshotRef = useRef(onPlaybackSnapshot);
  const onControlsReadyRef = useRef(onControlsReady);
  const suspendedRef = useRef(Boolean(suspended));
  const suppressTimeUpdatesRef = useRef(Boolean(suppressTimeUpdates));
  const prevSuspendedRef = useRef(Boolean(suspended));
  const wasPlayingBeforeSuspendRef = useRef(false);
  const initialDurationRef = useRef(initialDurationSec);
  const snapshotRef = useRef<TaskVideoPlaybackSnapshot>({
    status: 'loading',
    playing: !suspended,
    muted: false,
    currentTime: 0,
    duration: resolveVideoDurationSeconds(null, initialDurationSec),
    firstFrameRendered: false,
  });

  useEffect(() => {
    onCacheInvalidatedRef.current = onCacheInvalidated;
    onPlaybackSnapshotRef.current = onPlaybackSnapshot;
    onControlsReadyRef.current = onControlsReady;
    initialDurationRef.current = initialDurationSec;
    suppressTimeUpdatesRef.current = Boolean(suppressTimeUpdates);
  }, [
    onCacheInvalidated,
    onPlaybackSnapshot,
    onControlsReady,
    initialDurationSec,
    suppressTimeUpdates,
  ]);

  const emitSnapshot = useCallback((patch?: Partial<TaskVideoPlaybackSnapshot>) => {
    const next: TaskVideoPlaybackSnapshot = {
      ...snapshotRef.current,
      ...patch,
    };
    snapshotRef.current = next;
    onPlaybackSnapshotRef.current?.(next);
  }, []);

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
    instance.timeUpdateEventInterval = VIDEO_VIEWER_TIME_UPDATE_INTERVAL_SEC;
    if (Platform.OS !== 'web') {
      try {
        instance.bufferOptions = {
          preferredForwardBufferDuration: 3,
          maxBufferBytes: 12 * 1024 * 1024,
        };
      } catch {
        // Ignore unsupported buffer options on older runtimes.
      }
    }
    if (!suspended) {
      instance.play();
    }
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
    let playerDuration: number | undefined;
    try {
      playerDuration = player.duration;
    } catch {
      playerDuration = undefined;
    }
    emitSnapshot({
      status,
      firstFrameRendered,
      duration: resolveVideoDurationSeconds(playerDuration, initialDurationSec),
    });
  }, [status, firstFrameRendered, initialDurationSec, activeUri, player, emitSnapshot]);

  useEffect(() => {
    const wasSuspended = prevSuspendedRef.current;
    const nextSuspended = Boolean(suspended);
    prevSuspendedRef.current = nextSuspended;
    suspendedRef.current = nextSuspended;
    if (nextSuspended === wasSuspended) return;

    try {
      if (nextSuspended) {
        wasPlayingBeforeSuspendRef.current = player.playing;
        if (player.playing) {
          player.pause();
        }
      } else if (wasPlayingBeforeSuspendRef.current) {
        wasPlayingBeforeSuspendRef.current = false;
        player.play();
      }
    } catch {
      // Native player may already be released during modal dismissal.
    }
  }, [suspended, player]);

  useEffect(() => {
    if (autoPlayTargetUri === activeUri && status === 'readyToPlay' && !suspendedRef.current) {
      try {
        player.play();
      } catch {
        // Native player may already be released during modal dismissal.
      }
    }
  }, [autoPlayTargetUri, activeUri, status, player]);

  useEffect(() => {
    let cancelled = false;

    try {
      emitSnapshot({
        status: player.status,
        playing: player.playing,
        muted: player.muted,
        currentTime: readFiniteNonNegative(player.currentTime, 0),
        duration: resolveVideoDurationSeconds(player.duration, initialDurationRef.current),
      });
    } catch {
      // Native player may already be released during rapid teardown.
    }

    const statusSub = player.addListener('statusChange', ({ status: nextStatus }) => {
      if (cancelled) return;
      setStatusState({ uri: activeUri, status: nextStatus });

      let playerPlaying = snapshotRef.current.playing;
      let playerMuted = snapshotRef.current.muted;
      let playerTime = snapshotRef.current.currentTime;
      let playerDuration = snapshotRef.current.duration;
      try {
        playerPlaying = player.playing;
        playerMuted = player.muted;
        playerTime = readFiniteNonNegative(player.currentTime, playerTime);
        playerDuration = resolveVideoDurationSeconds(player.duration, initialDurationRef.current);
      } catch {
        // Ignore transient native read errors on teardown.
      }

      emitSnapshot({
        status: nextStatus,
        playing: playerPlaying,
        muted: playerMuted,
        currentTime: playerTime,
        duration: playerDuration,
      });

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
      } else if (
        nextStatus === 'readyToPlay' &&
        autoPlayTargetUri === activeUri &&
        !suspendedRef.current
      ) {
        setAutoPlayTargetUri(null);
        try {
          player.play();
        } catch {
          // Native player may already be released during modal dismissal.
        }
      }
    });

    const playingSub = player.addListener('playingChange', ({ isPlaying }) => {
      if (cancelled) return;
      emitSnapshot({ playing: isPlaying });
    });

    const mutedSub = player.addListener('mutedChange', ({ muted: nextMuted }) => {
      if (cancelled) return;
      emitSnapshot({ muted: nextMuted });
    });

    const sourceSub = player.addListener('sourceLoad', ({ duration: loadedDuration }) => {
      if (cancelled) return;
      emitSnapshot({
        duration: resolveVideoDurationSeconds(loadedDuration, initialDurationRef.current),
      });
    });

    const timeSub = player.addListener('timeUpdate', ({ currentTime }) => {
      if (cancelled) return;
      const nextTime = readFiniteNonNegative(currentTime, snapshotRef.current.currentTime);
      let resolvedDuration = snapshotRef.current.duration;
      try {
        resolvedDuration = resolveVideoDurationSeconds(
          player.duration,
          initialDurationRef.current,
        );
      } catch {
        // Ignore if native player released.
      }
      if (suppressTimeUpdatesRef.current && resolvedDuration === snapshotRef.current.duration) {
        snapshotRef.current = {
          ...snapshotRef.current,
          currentTime: nextTime,
        };
        return;
      }
      emitSnapshot({
        currentTime: nextTime,
        duration: resolvedDuration,
      });
    });

    return () => {
      cancelled = true;
      statusSub.remove();
      playingSub.remove();
      mutedSub.remove();
      sourceSub.remove();
      timeSub.remove();
    };
  }, [player, activeUri, fallbackUri, cachedUri, autoPlayTargetUri, emitSnapshot]);

  const handleRetry = useCallback(() => {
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
    emitSnapshot({ status: 'loading', firstFrameRendered: false });
    void player
      .replaceAsync(videoSource)
      .then(() => {
        if (suspendedRef.current) return;
        try {
          player.play();
        } catch {
          // Ignore if player already released.
        }
      })
      .catch(() => {
        setStatusState({ uri: activeUri, status: 'error' });
        emitSnapshot({ status: 'error' });
      });
  }, [cachedUri, fallbackUri, uri, activeUri, player, videoSource, emitSnapshot]);

  useEffect(() => {
    const handle: TaskVideoPlayerHandle = {
      togglePlay: () => {
        if (suspendedRef.current) return;
        try {
          if (player.playing) {
            player.pause();
          } else {
            player.play();
          }
        } catch {
          // Ignore if player already released.
        }
      },
      setPlaying: (nextPlaying: boolean) => {
        if (nextPlaying && suspendedRef.current) return;
        try {
          if (nextPlaying) {
            player.play();
          } else {
            player.pause();
          }
        } catch {
          // Ignore if player already released.
        }
      },
      toggleMute: () => {
        try {
          player.muted = !player.muted;
        } catch {
          // Ignore if player already released.
        }
      },
      setMuted: (nextMuted: boolean) => {
        try {
          player.muted = nextMuted;
        } catch {
          // Ignore if player already released.
        }
      },
      seekTo: (seconds: number) => {
        try {
          const duration = resolveVideoDurationSeconds(
            player.duration,
            initialDurationRef.current,
          );
          const clamped =
            duration > 0
              ? Math.min(Math.max(seconds, 0), duration)
              : Math.max(0, seconds);
          player.currentTime = clamped;
          emitSnapshot({ currentTime: clamped });
        } catch {
          // Ignore if player already released.
        }
      },
      retry: handleRetry,
    };
    onControlsReadyRef.current?.(handle);
    return () => {
      onControlsReadyRef.current?.(null);
    };
  }, [player, handleRetry, emitSnapshot]);

  const videoViewNode = (
    <VideoView
      ref={videoViewRef}
      player={player}
      style={FULL_BLEED_VIDEO_STYLE}
      contentFit={contentFit}
      nativeControls={nativeControls}
      playsInline
      onFirstFrameRender={() => {
        setRenderedUri(activeUri);
        handleFirstFrameRender();
        emitSnapshot({ firstFrameRendered: true });
      }}
    />
  );

  return (
    <View style={styles.root}>
      {posterSource && showAmbientBackdrop ? (
        <Image
          source={posterSource}
          accessibilityLabel=""
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={styles.backdrop}
          contentFit="cover"
          contentPosition="center"
          blurRadius={BACKDROP_BLUR}
          cachePolicy="disk"
          enforceEarlyResizing
        />
      ) : null}

      {posterSource && !showAmbientBackdrop && !firstFrameRendered ? (
        <Image
          source={posterSource}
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

      {nativeControls ? (
        videoViewNode
      ) : (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {videoViewNode}
        </View>
      )}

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
            <Text style={styles.errorText}>{t('viewer.videoLoadFailed')}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('viewer.retryPlayA11y')}
              onPress={handleRetry}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.retryBtnText}>{t('common.retry')}</Text>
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
    backgroundColor: COLORS.mediaDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorCard: {
    ...SQUIRCLE,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: RADII.card,
    backgroundColor: COLORS.mediaOverlayDim,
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
