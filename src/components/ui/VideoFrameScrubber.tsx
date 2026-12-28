import { Asset as ExpoAsset } from 'expo-asset';
import { Image } from 'expo-image';
import { VideoView, useVideoPlayer, type VideoPlayer } from 'expo-video';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react-native';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { FULL_BLEED_VIDEO_STYLE } from '@/components/ui/AmbientMediaImage';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import {
  STYLE_FILMSTRIP_COUNT,
  buildFilmstripSampleTimes,
  clampFrameTimeSec,
  formatFrameTimeSec,
} from '@/domain/influencer/style-extract';
import {
  captureNativeVideoFrameToFile,
  captureWebVideoFrameToFile,
  generateNativeFilmstrip,
  generateWebFilmstrip,
  releaseFilmstripFrames,
  type FilmstripFrame,
} from '@/services/media/video-frame-capture';
import { useI18n } from '@/stores/locale-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface ScrubberVideoSource {
  uri: string;
  fileName: string;
  durationSec: number;
  cover?: string | number;
  isRealVideo: boolean;
}

export interface CapturedScrubberFrame {
  uri: string;
  timeSec: number;
  durationSec: number;
  mimeType: string;
  bytes?: number;
  remoteUrl?: string;
  isTempFile: boolean;
}

export interface VideoFrameScrubberHandle {
  captureCurrentFrame: () => Promise<CapturedScrubberFrame>;
  pause: () => void;
  releaseFilmstrip: () => void;
}

export function isPlayableVideoUri(uri?: string | null): boolean {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed || trimmed.startsWith('mock://')) return false;
  return (
    trimmed.startsWith('file://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('ph://')
  );
}

interface ScrubberPlayerHostProps {
  video: ScrubberVideoSource;
  onPlayerReady: (player: VideoPlayer | null) => void;
  onDurationResolved: (durationSec: number) => void;
  onTimeSync: (timeSec: number) => void;
  onPlayingSync: (playing: boolean) => void;
  onFilmstripReady: (frames: FilmstripFrame[]) => void;
}

function ScrubberPlayerHost(props: ScrubberPlayerHostProps) {
  const playableUri = props.video.isRealVideo ? props.video.uri : null;
  const filmstripLoadedForUriRef = useRef<string | null>(null);
  const lastDurationRef = useRef(props.video.durationSec);
  const callbacksRef = useRef(props);
  useEffect(() => {
    callbacksRef.current = props;
  });

  const player = useVideoPlayer(playableUri, (p) => {
    p.loop = true;
    p.muted = true;
    p.timeUpdateEventInterval = 0.2;
  });

  useEffect(() => {
    callbacksRef.current.onPlayerReady(playableUri ? player : null);
    return () => callbacksRef.current.onPlayerReady(null);
  }, [player, playableUri]);

  useEffect(() => {
    if (!playableUri) return;
    let active = true;
    const maybeLoadStrip = async () => {
      if (!active || filmstripLoadedForUriRef.current === playableUri) return;
      filmstripLoadedForUriRef.current = playableUri;
      const dur =
        Number.isFinite(player.duration) && player.duration > 0
          ? player.duration
          : lastDurationRef.current;
      if (dur > 0) {
        lastDurationRef.current = dur;
        callbacksRef.current.onDurationResolved(dur);
      }
      try {
        const frames =
          Platform.OS === 'web'
            ? await generateWebFilmstrip(playableUri, dur || 10, STYLE_FILMSTRIP_COUNT)
            : await generateNativeFilmstrip(player, dur || 10, STYLE_FILMSTRIP_COUNT);
        if (active && frames.length > 0) {
          callbacksRef.current.onFilmstripReady(frames);
        }
      } catch {
        // Fallback filmstrip uses video cover frames when extraction is blocked.
      }
    };

    const statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') {
        void maybeLoadStrip();
      }
    });
    const playSub = player.addListener('playingChange', ({ isPlaying }) => {
      callbacksRef.current.onPlayingSync(isPlaying);
    });
    const timeSub = player.addListener('timeUpdate', ({ currentTime }) => {
      if (player.playing) {
        callbacksRef.current.onTimeSync(currentTime);
      }
    });
    const sourceSub = player.addListener('sourceLoad', ({ duration }) => {
      if (Number.isFinite(duration) && duration > 0) {
        lastDurationRef.current = duration;
        callbacksRef.current.onDurationResolved(duration);
      }
      void maybeLoadStrip();
    });

    if (player.status === 'readyToPlay') {
      void maybeLoadStrip();
    }

    return () => {
      active = false;
      statusSub.remove();
      playSub.remove();
      timeSub.remove();
      sourceSub.remove();
    };
  }, [player, playableUri]);

  if (!playableUri) {
    return (
      <MediaSlotPreview
        imageSource={props.video.cover}
        emptyKind="video"
        accessibilityLabel={props.video.fileName}
      />
    );
  }

  return (
    <VideoView
      player={player}
      style={FULL_BLEED_VIDEO_STYLE}
      contentFit="contain"
      nativeControls={false}
    />
  );
}

export interface VideoFrameScrubberProps {
  video: ScrubberVideoSource;
}

export const VideoFrameScrubber = forwardRef<VideoFrameScrubberHandle, VideoFrameScrubberProps>(
  function VideoFrameScrubber({ video }, ref) {
    const accent = useThemeAccent();
    const { t } = useI18n();
    const initialDurationSec = Math.max(0.5, video.durationSec || 10);
    const [resolvedDurationSec, setResolvedDurationSec] = useState(initialDurationSec);
    const [currentTimeSec, setCurrentTimeSec] = useState(() =>
      clampFrameTimeSec(Math.min(1.2, initialDurationSec * 0.15), initialDurationSec),
    );
    const [playing, setPlaying] = useState(false);
    const [filmstrip, setFilmstrip] = useState<FilmstripFrame[]>(() =>
      video.isRealVideo
        ? []
        : buildFilmstripSampleTimes(initialDurationSec, STYLE_FILMSTRIP_COUNT).map((timeSec) => ({
            timeSec,
          })),
    );
    const [stripWidth, setStripWidth] = useState(1);

    const playerRef = useRef<VideoPlayer | null>(null);
    const filmstripRef = useRef<FilmstripFrame[]>(filmstrip);

    useEffect(() => {
      filmstripRef.current = filmstrip;
    }, [filmstrip]);

    const releaseFilmstrip = useCallback(() => {
      setFilmstrip((prev) => {
        if (prev.length > 0) {
          releaseFilmstripFrames(prev);
        }
        return [];
      });
    }, []);

    const pause = useCallback(() => {
      setPlaying(false);
      const player = playerRef.current;
      if (player) {
        try {
          if (player.playing) {
            player.pause();
          }
        } catch {
          // Ignore pause errors while unloading.
        }
      }
    }, []);

    useEffect(() => {
      return () => {
        const player = playerRef.current;
        if (player) {
          try {
            if (player.playing) {
              player.pause();
            }
          } catch {
            // Ignore pause errors on unmount.
          }
        }
        releaseFilmstripFrames(filmstripRef.current);
      };
    }, []);

    const seekToTime = useCallback(
      (nextTime: number) => {
        const clamped = clampFrameTimeSec(nextTime, resolvedDurationSec);
        setCurrentTimeSec(clamped);
        const player = playerRef.current;
        if (player) {
          try {
            if (player.playing) {
              player.pause();
              setPlaying(false);
            }
            player.currentTime = clamped;
          } catch {
            // Ignore seek errors while unloading.
          }
        }
      },
      [resolvedDurationSec],
    );

    const togglePlayPause = () => {
      const player = playerRef.current;
      if (!player) return;
      try {
        if (player.playing) {
          player.pause();
          setPlaying(false);
        } else {
          player.play();
          setPlaying(true);
        }
      } catch {
        // Ignore toggle error.
      }
    };

    const captureCurrentFrame = useCallback(async (): Promise<CapturedScrubberFrame> => {
      const dur = Math.max(0.5, resolvedDurationSec || 10);
      const safeTime = clampFrameTimeSec(currentTimeSec, dur);

      if (video.isRealVideo) {
        if (Platform.OS === 'web') {
          const frame = await captureWebVideoFrameToFile(video.uri, safeTime, dur, 1080);
          return {
            uri: frame.uri,
            timeSec: frame.timeSec,
            durationSec: dur,
            mimeType: frame.mimeType,
            bytes: frame.bytes,
            isTempFile: true,
          };
        }
        const player = playerRef.current;
        if (!player) {
          throw new Error(t('error.playerNotReady'));
        }
        const frame = await captureNativeVideoFrameToFile(player, safeTime, dur, 1080);
        return {
          uri: frame.uri,
          timeSec: frame.timeSec,
          durationSec: dur,
          mimeType: frame.mimeType,
          bytes: frame.bytes,
          isTempFile: true,
        };
      }

      if (typeof video.cover === 'number') {
        const asset = ExpoAsset.fromModule(video.cover);
        await asset.downloadAsync().catch(() => undefined);
        const resolvedUri = asset.localUri ?? asset.uri;
        if (!resolvedUri) {
          throw new Error(t('error.templateFrameLoadFailed'));
        }
        return {
          uri: resolvedUri,
          timeSec: safeTime,
          durationSec: dur,
          mimeType: 'image/jpeg',
          isTempFile: false,
        };
      }

      if (typeof video.cover === 'string' && video.cover) {
        return {
          uri: video.cover,
          timeSec: safeTime,
          durationSec: dur,
          mimeType: 'image/jpeg',
          ...(video.cover.startsWith('http') ? { remoteUrl: video.cover } : {}),
          isTempFile: false,
        };
      }

      throw new Error(t('error.templateMissingFrame'));
    }, [currentTimeSec, resolvedDurationSec, t, video.cover, video.isRealVideo, video.uri]);

    useImperativeHandle(
      ref,
      () => ({
        captureCurrentFrame,
        pause,
        releaseFilmstrip,
      }),
      [captureCurrentFrame, pause, releaseFilmstrip],
    );

    const sampleFramesToRender = useMemo<FilmstripFrame[]>(() => {
      if (filmstrip.length > 0) return filmstrip;
      return buildFilmstripSampleTimes(resolvedDurationSec, STYLE_FILMSTRIP_COUNT).map(
        (timeSec) => ({ timeSec }),
      );
    }, [filmstrip, resolvedDurationSec]);

    const progressRatio = useMemo(() => {
      if (resolvedDurationSec <= 0) return 0;
      return Math.max(0, Math.min(1, currentTimeSec / resolvedDurationSec));
    }, [currentTimeSec, resolvedDurationSec]);

    const handleStripSeekFromX = (locationX: number) => {
      if (stripWidth <= 1) return;
      const ratio = Math.max(0, Math.min(1, locationX / stripWidth));
      seekToTime(ratio * resolvedDurationSec);
    };

    return (
      <View style={styles.scrubberBody}>
        <View style={styles.scrubberStage}>
          <ScrubberPlayerHost
            video={video}
            onPlayerReady={(p) => {
              playerRef.current = p;
            }}
            onDurationResolved={(dur) => {
              setResolvedDurationSec((curr) => (curr !== dur ? dur : curr));
            }}
            onTimeSync={(t) => {
              setCurrentTimeSec(t);
            }}
            onPlayingSync={(isPlaying) => {
              setPlaying(isPlaying);
            }}
            onFilmstripReady={(frames) => {
              releaseFilmstrip();
              setFilmstrip(frames);
            }}
          />
        </View>

        <View style={styles.transportRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playing ? t('common.pausePlayback') : t('common.playVideo')}
            disabled={!video.isRealVideo}
            onPress={togglePlayPause}
            style={({ pressed }) => [
              styles.transportBtn,
              !video.isRealVideo && styles.transportBtnDisabled,
              pressed && styles.pressed,
            ]}
          >
            {playing ? (
              <Pause size={18} color={COLORS.textPrimary} />
            ) : (
              <Play size={18} color={COLORS.textPrimary} />
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.stepBack01s')}
            onPress={() => seekToTime(currentTimeSec - 0.1)}
            style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
          >
            <ChevronLeft size={16} color={COLORS.textSecondary} />
            <Text style={styles.stepText}>-0.1s</Text>
          </Pressable>

          <Text style={styles.timeReadout}>
            {`${formatFrameTimeSec(currentTimeSec)} / ${formatFrameTimeSec(resolvedDurationSec)}`}
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.stepForward01s')}
            onPress={() => seekToTime(currentTimeSec + 0.1)}
            style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
          >
            <Text style={styles.stepText}>+0.1s</Text>
            <ChevronRight size={16} color={COLORS.textSecondary} />
          </Pressable>
        </View>

        <View
          style={styles.filmstripTrack}
          onLayout={(e) => setStripWidth(Math.max(1, e.nativeEvent.layout.width))}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => handleStripSeekFromX(e.nativeEvent.locationX)}
          onResponderMove={(e) => handleStripSeekFromX(e.nativeEvent.locationX)}
          accessibilityRole="adjustable"
          accessibilityLabel={t('common.videoFrameSlider')}
        >
          <View style={styles.filmstripCells}>
            {sampleFramesToRender.map((frame, index) => (
              <View key={`${index}-${frame.timeSec}`} style={styles.filmstripCell}>
                {frame.thumbnail || frame.uri || video.cover ? (
                  <Image
                    source={frame.thumbnail ?? frame.uri ?? video.cover}
                    style={styles.filmstripCellImg}
                    contentFit="cover"
                    cachePolicy="disk"
                    enforceEarlyResizing
                  />
                ) : (
                  <View style={styles.filmstripPlaceholder} />
                )}
              </View>
            ))}
          </View>
          <View
            pointerEvents="none"
            style={[
              styles.playhead,
              {
                left: Math.max(
                  2,
                  Math.min(stripWidth - 4, progressRatio * stripWidth - 1),
                ),
              },
            ]}
          >
            <View style={[styles.playheadCap, { backgroundColor: accent.primary }]} />
          </View>
        </View>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  scrubberBody: {
    gap: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  scrubberStage: {
    ...SQUIRCLE,
    width: 196,
    aspectRatio: 3 / 4,
    alignSelf: 'center',
    borderRadius: RADII.media,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  transportBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transportBtnDisabled: {
    opacity: 0.42,
  },
  stepBtn: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  stepText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: COLORS.textSecondary,
  },
  timeReadout: {
    flex: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: COLORS.textPrimary,
  },
  filmstripTrack: {
    ...SQUIRCLE,
    height: 60,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceMedia,
    position: 'relative',
  },
  filmstripCells: {
    flex: 1,
    flexDirection: 'row',
  },
  filmstripCell: {
    flex: 1,
    height: '100%',
    borderRightWidth: 1,
    borderRightColor: COLORS.borderLight,
  },
  filmstripCellImg: {
    width: '100%',
    height: '100%',
  },
  filmstripPlaceholder: {
    flex: 1,
    backgroundColor: COLORS.surfaceControl,
  },
  playhead: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: COLORS.surfaceInk,
    alignItems: 'center',
  },
  playheadCap: {
    width: 10,
    height: 6,
    borderRadius: RADII.pill,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
