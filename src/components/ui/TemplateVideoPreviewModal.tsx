import { Image } from 'expo-image';
import { VideoView, useVideoPlayer, type VideoPlayer, type VideoPlayerStatus } from 'expo-video';
import { Play, Volume2, VolumeX, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { getExploreCategoryLabel } from '@/domain/influencer/explore-adapter';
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
  onTogglePause: () => void;
}

const BOTTOM_SCRIM_STOPS = [
  { offset: '0%', color: '#09090B', opacity: 0 },
  { offset: '42%', color: '#09090B', opacity: 0.48 },
  { offset: '100%', color: '#09090B', opacity: 0.92 },
];

function applyPlayerMute(player: VideoPlayer, muted: boolean) {
  player.muted = muted;
}

function FullscreenVideoStage(props: FullscreenVideoStageProps) {
  const player = useVideoPlayer(props.uri, (instance) => {
    instance.loop = true;
    instance.muted = props.muted;
    if (props.active && !props.paused) {
      instance.play();
    }
  });
  const [status, setStatus] = useState<VideoPlayerStatus>(player.status);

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
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls={false}
        playsInline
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
  const [playbackState, setPlaybackState] = useState<{
    id: string | null;
    muted: boolean;
    paused: boolean;
  }>({ id: null, muted: false, paused: false });

  const template = props.template;
  const currentId = template?.id ?? null;
  const muted = playbackState.id === currentId ? playbackState.muted : false;
  const paused = playbackState.id === currentId ? playbackState.paused : false;

  const remoteVideoUrl =
    typeof template?.remoteVideoUrl === 'string' &&
    template.remoteVideoUrl.trim().startsWith('https://')
      ? template.remoteVideoUrl.trim()
      : null;
  const hasRemoteVideo = Boolean(remoteVideoUrl);

  const categoryLabel =
    typeof template?.category === 'string' && template.category.trim()
      ? getExploreCategoryLabel(template.category)
      : '';

  const handleClose = () => {
    setPlaybackState({ id: currentId, muted: true, paused: true });
    props.onClose();
  };

  const handleRemake = () => {
    if (!template) return;
    setPlaybackState({ id: currentId, muted: true, paused: true });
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
      <View style={styles.canvas}>
        {template ? (
          <>
            <Image
              source={template.coverAsset}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              contentPosition="center"
            />

            {hasRemoteVideo && remoteVideoUrl ? (
              <FullscreenVideoStage
                key={remoteVideoUrl}
                uri={remoteVideoUrl}
                active={props.active}
                paused={paused}
                muted={muted}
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

                <View style={styles.metaRow}>
                  {categoryLabel ? (
                    <View style={styles.metaPill}>
                      <Text style={styles.metaPillText}>{categoryLabel}</Text>
                    </View>
                  ) : null}
                  <View style={styles.metaPill}>
                    <Text style={[styles.metaPillText, styles.tabularNum]}>
                      {template.duration}s
                    </Text>
                  </View>
                </View>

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
    </Modal>
  );
}

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
    backgroundColor: '#000000',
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
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaPill: {
    height: 26,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    justifyContent: 'center',
  },
  metaPillText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  tabularNum: {
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
