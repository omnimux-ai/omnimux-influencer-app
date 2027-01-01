import { Image } from 'expo-image';
import {
  VideoView,
  createVideoPlayer,
  type VideoContentFit,
  type VideoPlayer,
  type VideoPlayerStatus,
  type VideoSource,
} from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { FULL_BLEED_VIDEO_STYLE, type AmbientMediaSource } from '@/components/ui/AmbientMediaImage';
import { useVideoNaturalSize } from '@/components/ui/useVideoNaturalSize';
import { getApiBaseUrl } from '@/config/env';
import type { IdentityStorageScope } from '@/domain/influencer/identity-scope';
import type { NetworkPrefetchMode } from '@/domain/influencer/image-prefetch-policy';
import { resolveAmbientOverscan } from '@/domain/influencer/media-framing';
import { isDirectHttpMediaUrl, shouldAttachGatewayAuth } from '@/domain/influencer/media-save';
import {
  VIDEO_VIEWER_TIME_UPDATE_INTERVAL_SEC,
  resolveTaskVideoBufferOptions,
  resolveVideoDurationSeconds,
} from '@/domain/influencer/video-viewer';
import { applyVideoPlaybackIntent, type VideoPlaybackIntent } from '@/domain/influencer/work-video-controls';
import { useT } from '@/i18n';
import { claimPrebufferedWorkVideo } from '@/services/media/work-video-prebuffer';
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
  setPlaybackRate: (rate: number, intent?: VideoPlaybackIntent) => void;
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
  active?: boolean;
  initialMuted?: boolean;
  prebufferKey?: string | null;
  scope?: IdentityStorageScope | null;
  networkMode?: NetworkPrefetchMode;
  onFirstFrame?: () => void;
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

function buildSourceObject(targetUri: string, authToken?: string | null): VideoSource {
  if (
    Platform.OS !== 'web' &&
    authToken &&
    isDirectHttpMediaUrl(targetUri) &&
    shouldAttachGatewayAuth(targetUri, getApiBaseUrl())
  ) {
    return {
      uri: targetUri,
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    };
  }
  return targetUri;
}

function applyPlayerBufferOptions(
  player: VideoPlayer,
  params: {
    isLocalFile: boolean;
    phase: 'prebuffer' | 'fast_start' | 'steady';
    networkMode: NetworkPrefetchMode;
  },
): void {
  if (Platform.OS === 'web') return;
  try {
    player.bufferOptions = resolveTaskVideoBufferOptions(params);
  } catch {
    // Ignore unsupported buffer options on older runtimes.
  }
}

function configurePlayerForRole(
  player: VideoPlayer,
  params: {
    active: boolean;
    muted: boolean;
    suspended: boolean;
    isLocalFile: boolean;
    firstFrameRendered: boolean;
    networkMode: NetworkPrefetchMode;
    resetPlayhead?: boolean;
    playbackRate?: number | null;
  },
): void {
  player.loop = true;
  if (params.active) {
    try {
      player.audioMixingMode = 'auto';
    } catch {
      // Ignore platform differences when setting audio mixing mode.
    }
    player.muted = params.muted;
    player.timeUpdateEventInterval = VIDEO_VIEWER_TIME_UPDATE_INTERVAL_SEC;
    applyPlayerBufferOptions(player, {
      isLocalFile: params.isLocalFile,
      phase: params.firstFrameRendered ? 'steady' : 'fast_start',
      networkMode: params.networkMode,
    });
    if (!params.suspended) {
      applyVideoPlaybackIntent(player, params.playbackRate ?? null, 'play');
    } else {
      player.pause();
    }
    return;
  }

  try {
    player.pause();
  } catch {
    // Ignore pause errors on releasing players.
  }
  player.muted = true;
  player.timeUpdateEventInterval = 0;
  try {
    player.audioMixingMode = 'mixWithOthers';
  } catch {
    // Ignore platform differences when setting audio mixing mode.
  }
  applyPlayerBufferOptions(player, {
    isLocalFile: params.isLocalFile,
    phase: 'prebuffer',
    networkMode: params.networkMode,
  });
  if (params.resetPlayhead) {
    try {
      player.currentTime = 0;
    } catch {
      // Ignore seek reset errors during rapid slide transitions.
    }
  }
}

function TaskVideoNaturalSizeBridge({
  player,
  uri,
  videoViewRef,
  onVideoSize,
}: {
  player: VideoPlayer;
  uri: string;
  videoViewRef: React.RefObject<VideoView | null>;
  onVideoSize?: (size: { width: number; height: number }) => void;
}) {
  const { handleFirstFrameRender } = useVideoNaturalSize({
    player,
    uri,
    videoViewRef,
    onVideoSize,
  });
  useEffect(() => {
    handleFirstFrameRender();
  }, [handleFirstFrameRender, player, uri]);
  return null;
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
    active = true,
    initialMuted = false,
    prebufferKey = null,
    scope = null,
    networkMode = 'unrestricted',
    onFirstFrame,
    onVideoSize,
    onCacheInvalidated,
    onPlaybackSnapshot,
    onControlsReady,
  } = props;
  const videoViewRef = useRef<VideoView | null>(null);
  // Pin `activeUri` to the initial URI so background cache completion never restarts active playback.
  const [activeUri, setActiveUri] = useState(uri);
  const [player, setPlayer] = useState<VideoPlayer | null>(null);
  const [renderedUri, setRenderedUri] = useState<string | null>(null);
  const [statusState, setStatusState] = useState<{
    uri: string;
    status: VideoPlayerStatus;
  } | null>(null);
  const [switchedCachedUri, setSwitchedCachedUri] = useState<string | null>(null);
  const [autoPlayTargetUri, setAutoPlayTargetUri] = useState<string | null>(null);

  const playerRef = useRef<VideoPlayer | null>(null);
  const loadedUriRef = useRef<string | null>(null);
  const initialUriRef = useRef(activeUri);
  const authTokenRef = useRef(authToken);
  const prebufferKeyRef = useRef(prebufferKey);
  const scopeRef = useRef(scope);
  const activeRef = useRef(active);
  const prevActiveRef = useRef(active);
  const initialMutedRef = useRef(initialMuted);
  const networkModeRef = useRef<NetworkPrefetchMode>(networkMode);
  const fallbackTriedRef = useRef(false);
  const cachedRetryTriedRef = useRef(false);
  const onFirstFrameRef = useRef(onFirstFrame);
  const onVideoSizeRef = useRef(onVideoSize);
  const onCacheInvalidatedRef = useRef(onCacheInvalidated);
  const onPlaybackSnapshotRef = useRef(onPlaybackSnapshot);
  const onControlsReadyRef = useRef(onControlsReady);
  const suspendedRef = useRef(Boolean(suspended));
  const suppressTimeUpdatesRef = useRef(Boolean(suppressTimeUpdates));
  const prevSuspendedRef = useRef(Boolean(suspended));
  const wasPlayingBeforeSuspendRef = useRef(false);
  const preferredRateRef = useRef<number | null>(null);
  const initialDurationRef = useRef(initialDurationSec);
  const renderedUriRef = useRef<string | null>(null);
  const snapshotRef = useRef<TaskVideoPlaybackSnapshot>({
    status: 'loading',
    playing: active && !suspended,
    muted: initialMuted,
    currentTime: 0,
    duration: resolveVideoDurationSeconds(null, initialDurationSec),
    firstFrameRendered: false,
  });

  useEffect(() => {
    authTokenRef.current = authToken;
    prebufferKeyRef.current = prebufferKey;
    scopeRef.current = scope;
    activeRef.current = active;
    initialMutedRef.current = initialMuted;
    networkModeRef.current = networkMode;
    onFirstFrameRef.current = onFirstFrame;
    onVideoSizeRef.current = onVideoSize;
    onCacheInvalidatedRef.current = onCacheInvalidated;
    onPlaybackSnapshotRef.current = onPlaybackSnapshot;
    onControlsReadyRef.current = onControlsReady;
    initialDurationRef.current = initialDurationSec;
    suppressTimeUpdatesRef.current = Boolean(suppressTimeUpdates);
    renderedUriRef.current = renderedUri;
  }, [
    authToken,
    prebufferKey,
    scope,
    active,
    initialMuted,
    networkMode,
    onFirstFrame,
    onVideoSize,
    onCacheInvalidated,
    onPlaybackSnapshot,
    onControlsReady,
    initialDurationSec,
    suppressTimeUpdates,
    renderedUri,
  ]);

  const emitSnapshot = useCallback((patch?: Partial<TaskVideoPlaybackSnapshot>) => {
    const next: TaskVideoPlaybackSnapshot = {
      ...snapshotRef.current,
      ...patch,
    };
    snapshotRef.current = next;
    if (!activeRef.current) return;
    onPlaybackSnapshotRef.current?.(next);
  }, []);

  const videoSource: VideoSource = useMemo(
    () => buildSourceObject(activeUri, authToken),
    [activeUri, authToken],
  );

  // StrictMode-safe player creation with prebuffer ownership handoff.
  useEffect(() => {
    let disposed = false;
    const mountUri = initialUriRef.current;
    const source = buildSourceObject(mountUri, authTokenRef.current);
    const claimed = claimPrebufferedWorkVideo({
      uri: mountUri,
      cacheKey: prebufferKeyRef.current,
      scope: scopeRef.current,
    });
    const instance = claimed ?? createVideoPlayer(source);
    loadedUriRef.current = mountUri;
    playerRef.current = instance;
    try {
      configurePlayerForRole(instance, {
        active: activeRef.current,
        muted: initialMutedRef.current,
        suspended: suspendedRef.current,
        playbackRate: preferredRateRef.current,
        isLocalFile: mountUri.startsWith('file://'),
        firstFrameRendered: renderedUriRef.current === mountUri,
        networkMode: networkModeRef.current,
      });
    } catch {
      // Ignore transient setup failures on unsupported runtimes.
    }
    if (!disposed) {
      setPlayer(instance);
    }

    return () => {
      disposed = true;
      playerRef.current = null;
      loadedUriRef.current = null;
      try {
        instance.pause();
      } catch {
        // Native player may already be released during rapid dismissal.
      }
      try {
        instance.release?.();
      } catch {
        // Ignore native release errors on teardown.
      }
    };
  }, []);

  // Replace source in place when falling back or retrying to another URI.
  useEffect(() => {
    if (!player || loadedUriRef.current === activeUri) return;
    let cancelled = false;
    loadedUriRef.current = activeUri;
    void player
      .replaceAsync(videoSource)
      .then(() => {
        if (cancelled) return;
        try {
          configurePlayerForRole(player, {
            active: activeRef.current,
            muted: snapshotRef.current.muted,
            suspended: suspendedRef.current,
            playbackRate: preferredRateRef.current,
            isLocalFile: activeUri.startsWith('file://'),
            firstFrameRendered: false,
            networkMode: networkModeRef.current,
          });
        } catch {
          // Ignore if player already released.
        }
      })
      .catch(() => {
        if (cancelled) return;
        setStatusState({ uri: activeUri, status: 'error' });
        emitSnapshot({ status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [player, activeUri, videoSource, emitSnapshot]);

  const status: VideoPlayerStatus =
    statusState && statusState.uri === activeUri
      ? statusState.status
      : (player?.status ?? 'loading');
  const firstFrameRendered = renderedUri === activeUri;

  if (
    active &&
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

  useEffect(() => {
    if (!player || !active) return;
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
  }, [status, firstFrameRendered, initialDurationSec, activeUri, active, player, emitSnapshot]);

  // Promote/demote pooled players in place when horizontal swipe changes the active slide.
  useEffect(() => {
    if (!player) return;
    const wasActive = prevActiveRef.current;
    prevActiveRef.current = active;
    if (wasActive === active) return;

    try {
      if (active) {
        configurePlayerForRole(player, {
          active: true,
          muted: initialMutedRef.current,
          suspended: suspendedRef.current,
          playbackRate: preferredRateRef.current,
          isLocalFile: activeUri.startsWith('file://'),
          firstFrameRendered: renderedUriRef.current === activeUri,
          networkMode: networkModeRef.current,
        });
        emitSnapshot({
          status: player.status,
          playing: player.playing,
          muted: player.muted,
          currentTime: readFiniteNonNegative(player.currentTime, 0),
          duration: resolveVideoDurationSeconds(player.duration, initialDurationRef.current),
          firstFrameRendered: renderedUriRef.current === activeUri,
        });
      } else {
        configurePlayerForRole(player, {
          active: false,
          muted: true,
          suspended: true,
          isLocalFile: activeUri.startsWith('file://'),
          firstFrameRendered: renderedUriRef.current === activeUri,
          networkMode: networkModeRef.current,
          resetPlayhead: true,
        });
      }
    } catch {
      // Native player may already be released during rapid transitions.
    }
  }, [player, active, activeUri, emitSnapshot]);

  useEffect(() => {
    if (!player || !active) return;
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
        applyVideoPlaybackIntent(player, preferredRateRef.current, 'play');
      }
    } catch {
      // Native player may already be released during modal dismissal.
    }
  }, [suspended, player, active]);

  useEffect(() => {
    if (
      player &&
      active &&
      autoPlayTargetUri === activeUri &&
      status === 'readyToPlay' &&
      !suspendedRef.current
    ) {
      try {
        applyVideoPlaybackIntent(player, preferredRateRef.current, 'play');
      } catch {
        // Native player may already be released during modal dismissal.
      }
    }
  }, [autoPlayTargetUri, activeUri, status, player, active]);

  useEffect(() => {
    if (!player) return;
    let cancelled = false;

    if (active) {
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
    }

    const statusSub = player.addListener('statusChange', ({ status: nextStatus }) => {
      if (cancelled) return;
      setStatusState({ uri: activeUri, status: nextStatus });

      if (!activeRef.current) {
        return;
      }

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
          applyVideoPlaybackIntent(player, preferredRateRef.current, 'play');
        } catch {
          // Native player may already be released during modal dismissal.
        }
      }
    });

    const playingSub = player.addListener('playingChange', ({ isPlaying }) => {
      if (cancelled || !activeRef.current) return;
      emitSnapshot({ playing: isPlaying });
    });

    const mutedSub = player.addListener('mutedChange', ({ muted: nextMuted }) => {
      if (cancelled || !activeRef.current) return;
      emitSnapshot({ muted: nextMuted });
    });

    const sourceSub = player.addListener('sourceLoad', ({ duration: loadedDuration }) => {
      if (cancelled || !activeRef.current) return;
      emitSnapshot({
        duration: resolveVideoDurationSeconds(loadedDuration, initialDurationRef.current),
      });
    });

    const timeSub = player.addListener('timeUpdate', ({ currentTime }) => {
      if (cancelled || !activeRef.current) return;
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
  }, [player, active, activeUri, fallbackUri, cachedUri, autoPlayTargetUri, emitSnapshot]);

  const handleRetry = useCallback(() => {
    const activePlayer = playerRef.current;
    if (!activePlayer) return;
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
    void activePlayer
      .replaceAsync(videoSource)
      .then(() => {
        if (suspendedRef.current || !activeRef.current) return;
        try {
          applyVideoPlaybackIntent(activePlayer, preferredRateRef.current, 'play');
        } catch {
          // Ignore if player already released.
        }
      })
      .catch(() => {
        setStatusState({ uri: activeUri, status: 'error' });
        emitSnapshot({ status: 'error' });
      });
  }, [cachedUri, fallbackUri, uri, activeUri, videoSource, emitSnapshot]);

  useEffect(() => {
    if (!player || !active) {
      return undefined;
    }
    const handle: TaskVideoPlayerHandle = {
      togglePlay: () => {
        if (suspendedRef.current) return;
        try {
          if (player.playing) {
            player.pause();
          } else {
            applyVideoPlaybackIntent(player, preferredRateRef.current, 'play');
          }
        } catch {
          // Ignore if player already released.
        }
      },
      setPlaying: (nextPlaying: boolean) => {
        if (nextPlaying && suspendedRef.current) return;
        try {
          if (nextPlaying) {
            applyVideoPlaybackIntent(player, preferredRateRef.current, 'play');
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
      setPlaybackRate: (rate, intent = 'preserve') => {
        preferredRateRef.current = rate;
        try {
          applyVideoPlaybackIntent(player, rate, intent, activeRef.current && !suspendedRef.current);
        } catch {
          // The selected slide can be released while a native gesture is ending.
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
  }, [player, active, handleRetry, emitSnapshot]);

  const handleFirstFrame = useCallback(() => {
    setRenderedUri(activeUri);
    const activePlayer = playerRef.current;
    if (activePlayer && activeRef.current && Platform.OS !== 'web' && !activeUri.startsWith('file://')) {
      applyPlayerBufferOptions(activePlayer, {
        isLocalFile: false,
        phase: 'steady',
        networkMode: networkModeRef.current,
      });
    }
    emitSnapshot({ firstFrameRendered: true });
    onFirstFrameRef.current?.();
  }, [activeUri, emitSnapshot]);

  const videoViewNode = player ? (
    <>
      <TaskVideoNaturalSizeBridge
        player={player}
        uri={activeUri}
        videoViewRef={videoViewRef}
        onVideoSize={onVideoSize}
      />
      <VideoView
        ref={videoViewRef}
        player={player}
        style={FULL_BLEED_VIDEO_STYLE}
        contentFit={contentFit}
        nativeControls={nativeControls}
        playsInline
        onFirstFrameRender={handleFirstFrame}
      />
    </>
  ) : null;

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

      {nativeControls ? (
        videoViewNode
      ) : (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {videoViewNode}
        </View>
      )}

      {posterSource && !showAmbientBackdrop && !firstFrameRendered ? (
        <Image
          pointerEvents="none"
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

      {active && status === 'loading' && !firstFrameRendered ? (
        <View pointerEvents="none" style={styles.centerOverlay}>
          <View style={styles.loadingPill}>
            <ActivityIndicator size="small" color={COLORS.textPrimary} />
          </View>
        </View>
      ) : null}

      {active && status === 'error' ? (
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
