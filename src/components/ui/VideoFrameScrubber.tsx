import { Asset as ExpoAsset } from 'expo-asset';
import { Image } from 'expo-image';
import { VideoView, useVideoPlayer } from 'expo-video';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react-native';
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { FULL_BLEED_VIDEO_STYLE } from '@/components/ui/AmbientMediaImage';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useFrameScrubGesture } from '@/components/ui/useFrameScrubGesture';
import {
  STYLE_FILMSTRIP_COUNT,
  buildFilmstripSampleTimes,
  clampFrameTimeSec,
  formatFrameTimeSec,
} from '@/domain/influencer/style-extract';
import { VIDEO_VIEWER_TIME_UPDATE_INTERVAL_SEC } from '@/domain/influencer/video-viewer';
import { useT } from '@/i18n';
import { createFrameScrubPlayback } from '@/services/media/frame-scrub-playback';
import {
  captureNativeVideoFrameToFile,
  captureWebVideoFrameToFile,
  generateNativeFilmstrip,
  generateWebFilmstrip,
  releaseFilmstripFrames,
  type FilmstripFrame,
} from '@/services/media/video-frame-capture';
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
  playback: ReturnType<typeof createFrameScrubPlayback>;
  onDurationResolved: (durationSec: number) => void;
  onFilmstripReady: (frames: FilmstripFrame[]) => void;
}

const ScrubberPlayerHost = memo(function ScrubberPlayerHost({
  video, playback, onDurationResolved, onFilmstripReady,
}: ScrubberPlayerHostProps) {
  const playableUri = video.isRealVideo ? video.uri : null;
  const filmstripLoadStateRef = useRef<{ durationSec: number; usedFallback: boolean } | null>(null);

  const player = useVideoPlayer(playableUri, (p) => {
    p.loop = true;
    p.muted = true;
    p.timeUpdateEventInterval = VIDEO_VIEWER_TIME_UPDATE_INTERVAL_SEC;
    if (Platform.OS !== 'web') {
      try {
        p.bufferOptions = {
          preferredForwardBufferDuration: 2,
          maxBufferBytes: 8 * 1024 * 1024,
        };
      } catch {
        // Ignore unsupported buffer options on older runtimes.
      }
    }
  });

  useEffect(() => {
    playback.attach(playableUri ? player : null);
    return () => playback.attach(null);
  }, [playback, player, playableUri]);

  useEffect(() => {
    if (!playableUri) return;
    const maybeLoadStrip = async (reportedDuration = player.duration) => {
      const usedFallback = !Number.isFinite(reportedDuration) || reportedDuration <= 0;
      if (!usedFallback) {
        playback.setDuration(reportedDuration);
        onDurationResolved(reportedDuration);
      }
      const dur = playback.durationSec;
      const prevLoad = filmstripLoadStateRef.current;
      if (
        prevLoad &&
        (!prevLoad.usedFallback || usedFallback || Math.abs(prevLoad.durationSec - dur) <= 0.5)
      ) {
        return;
      }
      const load = { durationSec: dur, usedFallback };
      filmstripLoadStateRef.current = load;
      try {
        const frames =
          Platform.OS === 'web'
            ? await generateWebFilmstrip(playableUri, dur, STYLE_FILMSTRIP_COUNT)
            : await generateNativeFilmstrip(player, dur, STYLE_FILMSTRIP_COUNT);
        if (filmstripLoadStateRef.current !== load) {
          releaseFilmstripFrames(frames);
          return;
        }
        if (frames.length > 0) {
          onFilmstripReady(frames);
        }
      } catch {
        // Fallback filmstrip uses video cover frames when extraction is blocked.
      }
    };

    const ready = () => {
      void maybeLoadStrip();
      playback.ready();
    };
    const statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') ready();
      if (status === 'error') playback.syncPlaying(false, status);
    });
    const playSub = player.addListener('playingChange', ({ isPlaying }) => {
      playback.syncPlaying(isPlaying);
    });
    const timeSub = player.addListener('timeUpdate', ({ currentTime }) => {
      if (player.playing) playback.syncTime(currentTime);
    });
    const sourceSub = player.addListener('sourceLoad', ({ duration }) => {
      void maybeLoadStrip(duration);
    });
    if (player.status === 'readyToPlay') ready();

    return () => {
      filmstripLoadStateRef.current = null;
      statusSub.remove();
      playSub.remove();
      timeSub.remove();
      sourceSub.remove();
    };
  }, [onDurationResolved, onFilmstripReady, playback, player, playableUri]);

  if (!playableUri) {
    return (
      <MediaSlotPreview
        imageSource={video.cover}
        emptyKind="video"
        accessibilityLabel={video.fileName}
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
});

const Filmstrip = memo(function Filmstrip({
  frames,
  cover,
}: {
  frames: FilmstripFrame[];
  cover: ScrubberVideoSource['cover'];
}) {
  return (
    <View pointerEvents="none" style={styles.filmstripCells}>
      {frames.map((frame, index) => {
        const source = frame.thumbnail ?? frame.uri ?? cover;
        return (
          <View key={`${index}-${frame.timeSec}`} style={styles.filmstripCell}>
            {source ? (
              <Image
                source={source}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                cachePolicy="memory-disk"
                enforceEarlyResizing
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
});

export interface VideoFrameScrubberProps {
  video: ScrubberVideoSource;
}

export const VideoFrameScrubber = forwardRef<VideoFrameScrubberHandle, VideoFrameScrubberProps>(
  function VideoFrameScrubber({ video }, ref) {
    const accent = useThemeAccent();
    const t = useT();
    const initialDurationSec = Math.max(0.5, video.durationSec || 10);
    const [resolvedDurationSec, setResolvedDurationSec] = useState(initialDurationSec);
    const [currentTimeSec, setCurrentTimeSec] = useState(() =>
      clampFrameTimeSec(Math.min(1.2, initialDurationSec * 0.15), initialDurationSec),
    );
    const [playing, setPlaying] = useState(false);
    const [playback] = useState(() =>
      createFrameScrubPlayback(initialDurationSec, Platform.OS === 'ios', setCurrentTimeSec, setPlaying),
    );
    const [filmstrip, setFilmstrip] = useState<FilmstripFrame[]>([]);
    const { gesture, translateX, lift, fine, setWidth } =
      useFrameScrubGesture(playback, currentTimeSec, resolvedDurationSec);

    useEffect(() => () => releaseFilmstripFrames(filmstrip), [filmstrip]);
    const releaseFilmstrip = useCallback(() => setFilmstrip([]), []);

    const captureCurrentFrame = useCallback(async (): Promise<CapturedScrubberFrame> => {
      const safeTime = playback.captureTime();
      const dur = playback.durationSec;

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
        const player = playback.player;
        if (!player) {
          throw new Error(t('scrubber.playerNotReady'));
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
          throw new Error(t('scrubber.coverLoadFailed'));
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

      throw new Error(t('scrubber.missingFrame'));
    }, [playback, t, video.cover, video.isRealVideo, video.uri]);

    useImperativeHandle(
      ref,
      () => ({
        captureCurrentFrame,
        pause: playback.pause,
        releaseFilmstrip,
      }),
      [captureCurrentFrame, playback, releaseFilmstrip],
    );

    const sampleFramesToRender = useMemo<FilmstripFrame[]>(() => {
      if (filmstrip.length > 0) return filmstrip;
      return buildFilmstripSampleTimes(resolvedDurationSec, STYLE_FILMSTRIP_COUNT).map(
        (timeSec) => ({ timeSec }),
      );
    }, [filmstrip, resolvedDurationSec]);

    const playheadStyle = useMemo(() => ({
      transform: [
        { translateX },
        { scaleY: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) },
        { scaleX: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }) },
      ],
    }), [lift, translateX]);
    const current = formatFrameTimeSec(currentTimeSec, 2);
    const total = formatFrameTimeSec(resolvedDurationSec);

    return (
      <View style={styles.scrubberBody}>
        <View style={styles.scrubberStage}>
          <ScrubberPlayerHost
            video={video}
            playback={playback}
            onDurationResolved={setResolvedDurationSec}
            onFilmstripReady={setFilmstrip}
          />
        </View>

        <View style={styles.transportRow}>
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={playing ? t('scrubber.pause') : t('scrubber.play')}
            disabled={!video.isRealVideo}
            accessibilityState={{ disabled: !video.isRealVideo }}
            onPress={playback.toggle}
            style={[styles.transportBtn, !video.isRealVideo && styles.transportBtnDisabled]}
          >
            {playing ? (
              <Pause size={18} color={COLORS.textPrimary} />
            ) : (
              <Play size={18} color={COLORS.textPrimary} style={styles.playIcon} />
            )}
          </SpringPressable>

          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('scrubber.stepBack')}
            haptic
            onPress={() => playback.step(-0.1)}
            style={styles.stepBtn}
          >
            <ChevronLeft size={16} color={COLORS.textSecondary} />
            <Text style={styles.stepText}>-0.1s</Text>
          </SpringPressable>

          <Text style={styles.timeReadout} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.93}>
            {current}
            {fine ? (
              <Text style={{ color: accent.primary }}>{`  ${t('scrubber.fine')}`}</Text>
            ) : (
              <Text style={styles.totalTime}>{` / ${total}`}</Text>
            )}
          </Text>

          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('scrubber.stepForward')}
            haptic
            onPress={() => playback.step(0.1)}
            style={styles.stepBtn}
          >
            <Text style={styles.stepText}>+0.1s</Text>
            <ChevronRight size={16} color={COLORS.textSecondary} />
          </SpringPressable>
        </View>

        <GestureDetector gesture={gesture} touchAction="pan-y">
          <View
            collapsable={false}
            style={styles.filmstripTrack}
            onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={t('scrubber.sliderA11y')}
            accessibilityValue={{ text: t('viewer.seekValueText', { current, total }) }}
            accessibilityActions={[
              { name: 'increment', label: t('scrubber.stepForward') },
              { name: 'decrement', label: t('scrubber.stepBack') },
            ]}
            onAccessibilityAction={({ nativeEvent: { actionName } }) => {
              if (actionName === 'increment') playback.step(0.1);
              if (actionName === 'decrement') playback.step(-0.1);
            }}
          >
            <Filmstrip frames={sampleFramesToRender} cover={video.cover} />
            <Animated.View pointerEvents="none" style={[styles.playhead, playheadStyle]}>
              <View style={[styles.playheadCap, { backgroundColor: accent.primary }]} />
            </Animated.View>
          </View>
        </GestureDetector>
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
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  transportBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIcon: {
    transform: [{ translateX: 1.5 }],
  },
  transportBtnDisabled: {
    opacity: 0.42,
  },
  stepBtn: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.sm,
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
  totalTime: {
    color: COLORS.textSecondary,
  },
  filmstripTrack: {
    height: 60,
    justifyContent: 'center',
  },
  filmstripCells: {
    ...SQUIRCLE,
    height: 56,
    flexDirection: 'row',
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceControl,
  },
  filmstripCell: {
    flex: 1,
  },
  playhead: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 5,
    borderWidth: 1,
    borderColor: COLORS.mediaOverlayDim,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceInk,
    alignItems: 'center',
  },
  playheadCap: {
    width: 9,
    height: 5,
    borderRadius: RADII.pill,
  },
});
