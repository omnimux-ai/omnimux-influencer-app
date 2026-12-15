import { Image } from 'expo-image';
import { VideoView, useVideoPlayer, type VideoPlayer, type VideoPlayerStatus } from 'expo-video';
import { Play, Volume2, VolumeX, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FULL_BLEED_VIDEO_STYLE } from '@/components/ui/AmbientMediaImage';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { useVideoNaturalSize } from '@/components/ui/useVideoNaturalSize';
import {
  INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE,
  resolveAmbientOverscan,
  resolveFullscreenMediaFit,
  resolveTemplateModalPlaybackState,
  type TemplateModalPlaybackState,
} from '@/domain/influencer/media-framing';
import type { HeroTemplateItem } from '@/services/api/starmiro-catalog';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export interface TemplateVideoPreviewModalProps {
  template: HeroTemplateItem | null;
  active: boolean;
  onClose: () => void;
  onRemake: (template: HeroTemplateItem) => void;
  onDismiss?: () => void;
}

interface FullscreenVideoStageProps {
  uri: string;
  active: boolean;
  paused: boolean;
  muted: boolean;
  contentFit: 'cover' | 'contain';
  onVideoSize?: (size: { width: number; height: number }) => void;
  onFirstFrame?: () => void;
  onTogglePause: () => void;
}

const BACKDROP_BLUR = 20;
const BACKDROP_OVERSCAN = resolveAmbientOverscan(BACKDROP_BLUR);

const BOTTOM_SCRIM_STOPS = [
  { offset: '0%', color: '#09090B', opacity: 0 },
  { offset: '42%', color: '#09090B', opacity: 0.48 },
  { offset: '100%', color: '#09090B', opacity: 0.92 },
];

function applyPlayerMute(player: VideoPlayer, muted: boolean) {
  player.muted = muted;
}

function FullscreenVideoStage(props: FullscreenVideoStageProps) {
  const videoViewRef = useRef<VideoView | null>(null);
  const player = useVideoPlayer(props.uri, (instance) => {
    instance.loop = true;
    instance.muted = props.muted;
    if (props.active && !props.paused) {
      instance.play();
    }
  });
  const [status, setStatus] = useState<VideoPlayerStatus>(player.status);
  const { handleFirstFrameRender } = useVideoNaturalSize({
    player,
    uri: props.uri,
    videoViewRef,
    onVideoSize: props.onVideoSize,
  });

  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status: nextStatus }) => {
      setStatus(nextStatus);
    });
    return () => sub.remove();
  }, [player]);

  useEffect(() => {
    try {
      applyPlayerMute(player, props.muted);
    } catch {
      // Native player may already be released during rapid modal dismissal.
    }
  }, [player, props.muted]);

  useEffect(() => {
    try {
      if (props.active && !props.paused) {
        player.play();
      } else {
        player.pause();
      }
    } catch {
      // Native player may already be released during rapid modal dismissal.
    }
  }, [player, props.active, props.paused]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.paused ? '继续播放' : '暂停播放'}
      onPress={props.onTogglePause}
      style={StyleSheet.absoluteFill}
    >
      <VideoView
        ref={videoViewRef}
        player={player}
        style={FULL_BLEED_VIDEO_STYLE}
        contentFit={props.contentFit}
        nativeControls={false}
        playsInline
        onFirstFrameRender={() => {
          handleFirstFrameRender();
          props.onFirstFrame?.();
        }}
      />

      {status === 'loading' && !props.paused ? (
        <View pointerEvents="none" style={styles.centerOverlay}>
          <View style={styles.loadingPill}>
            <ActivityIndicator size="small" color={COLORS.textPrimary} />
          </View>
        </View>
      ) : null}

      {status === 'error' ? (
        <View pointerEvents="none" style={styles.centerOverlay}>
          <View style={styles.errorChip}>
            <Text style={styles.errorChipText}>视频预览加载失败</Text>
          </View>
        </View>
      ) : null}

      {props.paused ? (
        <View pointerEvents="none" style={styles.centerOverlay}>
          <View style={styles.pausedBadge}>
            <Play
              size={26}
              color={COLORS.textPrimary}
              fill={COLORS.textPrimary}
              style={styles.pausedIconOffset}
            />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

export function TemplateVideoPreviewModal(props: TemplateVideoPreviewModalProps) {
  const insets = useSafeAreaInsets();
  const [playbackState, setPlaybackState] = useState<TemplateModalPlaybackState>(
    INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE,
  );
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number } | null>(null);
  const [coverSize, setCoverSize] = useState<{ id: string; width: number; height: number } | null>(
    null,
  );
  const [videoSize, setVideoSize] = useState<{ id: string; width: number; height: number } | null>(
    null,
  );
  const [prevTemplateId, setPrevTemplateId] = useState<string | null>(props.template?.id ?? null);
  const [renderedVideoUrl, setRenderedVideoUrl] = useState<string | null>(null);

  const template = props.template;
  const currentId = template?.id ?? null;
  const resolvedPlayback = resolveTemplateModalPlaybackState({
    currentId,
    prevId: prevTemplateId,
    state: playbackState,
  });
  if (currentId !== prevTemplateId) {
    setPrevTemplateId(currentId);
    if (renderedVideoUrl !== null) {
      setRenderedVideoUrl(null);
    }
    if (resolvedPlayback.shouldResetState) {
      setPlaybackState(INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE);
    }
  }
  const { muted, paused } = resolvedPlayback;
  const activeCoverSize = coverSize && coverSize.id === currentId ? coverSize : null;
  const activeVideoSize = videoSize && videoSize.id === currentId ? videoSize : null;
  const coverFit = resolveFullscreenMediaFit({
    mediaWidth: activeCoverSize?.width,
    mediaHeight: activeCoverSize?.height,
    containerWidth: canvasSize?.width,
    containerHeight: canvasSize?.height,
  });
  const videoFit = resolveFullscreenMediaFit({
    mediaWidth: activeVideoSize?.width ?? activeCoverSize?.width,
    mediaHeight: activeVideoSize?.height ?? activeCoverSize?.height,
    containerWidth: canvasSize?.width,
    containerHeight: canvasSize?.height,
  });

  const handleCanvasLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    setCanvasSize((prev) =>
      prev && Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
        ? prev
        : { width, height },
    );
  };

  const remoteVideoUrl =
    typeof template?.remoteVideoUrl === 'string' &&
    template.remoteVideoUrl.trim().startsWith('https://')
      ? template.remoteVideoUrl.trim()
      : null;
  const hasRemoteVideo = Boolean(remoteVideoUrl);
  const videoFirstFrameReady = Boolean(remoteVideoUrl && renderedVideoUrl === remoteVideoUrl);
  const showSharpCover = !(hasRemoteVideo && (videoFit === 'contain' || videoFirstFrameReady));

  const handleClose = () => {
    setPlaybackState({ id: currentId, muted: true, paused: true });
    setRenderedVideoUrl(null);
    props.onClose();
  };

  const handleRemake = () => {
    if (!template) return;
    setPlaybackState({ id: currentId, muted: true, paused: true });
    setRenderedVideoUrl(null);
    props.onRemake(template);
  };

  return (
    <Modal
      visible={template !== null}
      transparent={false}
      animationType="fade"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={handleClose}
      onDismiss={props.onDismiss}
    >
      <View style={styles.webBackdrop}>
        <View style={styles.canvas} onLayout={handleCanvasLayout}>
        {template ? (
          <>
            <Image
              source={template.coverAsset}
              accessibilityLabel=""
              accessibilityElementsHidden
              importantForAccessibility="no"
              style={styles.ambientBackdrop}
              contentFit="cover"
              contentPosition="center"
              blurRadius={BACKDROP_BLUR}
            />
            {showSharpCover ? (
              <Image
                source={template.coverAsset}
                style={StyleSheet.absoluteFill}
                contentFit={coverFit}
                contentPosition="center"
                onLoad={(event) => {
                  const w = event.source?.width;
                  const h = event.source?.height;
                  if (w && h && currentId) {
                    setCoverSize({ id: currentId, width: w, height: h });
                  }
                }}
              />
            ) : null}

            {hasRemoteVideo && remoteVideoUrl ? (
              <FullscreenVideoStage
                key={remoteVideoUrl}
                uri={remoteVideoUrl}
                active={props.active}
                paused={paused}
                muted={muted}
                contentFit={videoFit}
                onVideoSize={(size) => {
                  if (currentId) {
                    setVideoSize({ id: currentId, width: size.width, height: size.height });
                  }
                }}
                onFirstFrame={() => setRenderedVideoUrl(remoteVideoUrl)}
                onTogglePause={() =>
                  setPlaybackState({ id: currentId, muted, paused: !paused })
                }
              />
            ) : null}

            <View
              pointerEvents="box-none"
              style={[styles.topBar, { top: Math.max(insets.top + 8, 16) }]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="关闭模板预览"
                onPress={handleClose}
                style={({ pressed }) => [styles.glassCircleBtn, pressed && styles.pressed]}
              >
                <X size={20} color={COLORS.textPrimary} />
              </Pressable>

              {hasRemoteVideo ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={muted ? '开启声音' : '静音'}
                  onPress={() =>
                    setPlaybackState({ id: currentId, muted: !muted, paused })
                  }
                  style={({ pressed }) => [styles.glassCircleBtn, pressed && styles.pressed]}
                >
                  {muted ? (
                    <VolumeX size={19} color={COLORS.textPrimary} />
                  ) : (
                    <Volume2 size={19} color={COLORS.textPrimary} />
                  )}
                </Pressable>
              ) : (
                <View style={styles.topSpacer} />
              )}
            </View>

            <View
              pointerEvents="box-none"
              style={[
                styles.bottomOverlay,
                { paddingBottom: Math.max(insets.bottom + 14, 24) },
              ]}
            >
              <GradientScrim stops={BOTTOM_SCRIM_STOPS} />
              <View style={styles.bottomContent}>
                <Text style={styles.title} numberOfLines={2}>
                  {template.title}
                </Text>

                <InkButton
                  label="做同款"
                  icon={<Play size={15} color={COLORS.textOnInk} fill={COLORS.textOnInk} />}
                  onPress={handleRemake}
                />
              </View>
            </View>
          </>
        ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? '#050507' : '#000000',
    alignItems: 'center',
  },
  canvas: {
    flex: 1,
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 430 : undefined,
    backgroundColor: COLORS.bgApp,
    overflow: 'hidden',
  },
  ambientBackdrop: {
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
  errorChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  errorChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  pausedBadge: {
    width: 64,
    height: 64,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.56)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pausedIconOffset: {
    marginLeft: 2,
  },
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topSpacer: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
  },
  glassCircleBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.54)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    paddingTop: 48,
    paddingHorizontal: 16,
  },
  bottomContent: {
    gap: 12,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 23,
    color: COLORS.textPrimary,
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
