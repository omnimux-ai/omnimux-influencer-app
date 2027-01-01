import { ChevronLeft, FastForward, Maximize, Minimize, MoreHorizontal, Play, Volume2, VolumeX } from 'lucide-react-native';
import { type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WORK_VIDEO_PLAYBACK_RATES, type WorkVideoPlaybackRate } from '@/domain/influencer/work-video-controls';
import { useT } from '@/i18n';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { BottomSheetModal } from './BottomSheetModal';
import type { FullscreenImageViewerActionItem } from './FullscreenImageViewer';
import { GradientScrim } from './GradientScrim';
import { SpringPressable } from './SpringPressable';

const TOP_SCRIM = [
  { color: COLORS.pureBlack, opacity: 0.55, offset: '0%' },
  { color: COLORS.pureBlack, opacity: 0, offset: '100%' },
];
const SIDE_SCRIM = [
  { color: COLORS.pureBlack, opacity: 0, offset: '0%' },
  { color: COLORS.pureBlack, opacity: 0.27, offset: '100%' },
];
const BOTTOM_SCRIM = [
  { color: COLORS.pureBlack, opacity: 0, offset: '0%' },
  { color: COLORS.pureBlack, opacity: 0.36, offset: '55%' },
  { color: COLORS.pureBlack, opacity: 0.82, offset: '100%' },
];
const actionToneColor = (tone: FullscreenImageViewerActionItem['tone']) => {
  if (tone === 'danger') return COLORS.error;
  if (tone === 'success') return COLORS.success;
  return COLORS.textPrimary;
};

function ChromeButton({ label, selected, onPress, children }: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <SpringPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      style={styles.iconButton}
      onPress={onPress}
      haptic
    >
      {children}
    </SpringPressable>
  );
}

interface WorkVideoChromeProps {
  title?: string;
  workCaption: ReactNode;
  actions: readonly FullscreenImageViewerActionItem[];
  top: number;
  bottom: number;
  clean: boolean;
  playing: boolean;
  muted: boolean;
  rushing: boolean;
  rate: WorkVideoPlaybackRate;
  onBack: () => void;
  onToggleMute: () => void;
  onEnterClean: () => void;
  onExitClean: () => void;
  onMore: () => void;
  onPlay: () => void;
  onResetRate: () => void;
}

export function WorkVideoChrome({
  title, workCaption, actions, top, bottom, clean, playing, muted, rushing, rate,
  onBack, onToggleMute, onEnterClean, onExitClean, onMore, onPlay, onResetRate,
}: WorkVideoChromeProps) {
  const t = useT();
  const more: FullscreenImageViewerActionItem = {
    key: 'work-player-more',
    label: t('common.more'),
    accessibilityLabel: t('common.moreActions'),
    icon: <MoreHorizontal size={29} strokeWidth={2.5} color={COLORS.textPrimary} />,
    onPress: onMore,
  };

  if (rushing) {
    return (
      <View pointerEvents="none" style={[styles.centerFeedback, { top }]}>
        <View style={styles.feedbackPill}>
          <FastForward size={16} color={COLORS.textPrimary} />
          <Text style={styles.feedbackText}>{t('workPlayer.fastPlaying')}</Text>
        </View>
      </View>
    );
  }

  return (
    <>
      {!playing ? (
        <View pointerEvents="box-none" style={styles.pauseCue}>
          <ChromeButton label={t('viewer.play')} onPress={onPlay}>
            <Play size={40} fill={COLORS.textPrimary} color={COLORS.textPrimary} />
          </ChromeButton>
        </View>
      ) : null}

      {clean ? (
        <View pointerEvents="box-none" style={[styles.cleanExit, { bottom }]}>
          <SpringPressable
            accessibilityRole="button"
            style={[styles.feedbackPill, styles.cleanExitButton]}
            onPress={onExitClean}
            haptic
          >
            <Minimize size={16} color={COLORS.textPrimary} />
            <Text style={styles.feedbackText}>{t('workPlayer.exitClean')}</Text>
          </SpringPressable>
        </View>
      ) : (
        <>
          <GradientScrim direction="horizontal" stops={SIDE_SCRIM} style={styles.sideScrim} />
          <GradientScrim stops={TOP_SCRIM} style={styles.topScrim} />
          <GradientScrim stops={BOTTOM_SCRIM} style={styles.bottomScrim} />
          <View pointerEvents="box-none" style={[styles.header, { top }]}>
            <ChromeButton label={t('common.back')} onPress={onBack}>
              <ChevronLeft size={23} strokeWidth={2} color={COLORS.textPrimary} />
            </ChromeButton>
            <View pointerEvents="none" style={styles.headerSpacer} />
            <ChromeButton
              label={t(muted ? 'viewer.unmute' : 'viewer.mute')}
              selected={muted}
              onPress={onToggleMute}
            >
              {muted ? (
                <VolumeX size={20} strokeWidth={2} color={COLORS.textPrimary} />
              ) : (
                <Volume2 size={20} strokeWidth={2} color={COLORS.textPrimary} />
              )}
            </ChromeButton>
            <ChromeButton label={t('workPlayer.clean')} onPress={onEnterClean}>
              <Maximize size={20} strokeWidth={2} color={COLORS.textPrimary} />
            </ChromeButton>
          </View>
          <View pointerEvents="box-none" style={[styles.rail, { bottom }]}>
            {[...actions, more].map((item) => {
              const disabled = Boolean(item.disabled || item.loading);
              return (
                <SpringPressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={item.accessibilityLabel ?? item.label}
                  accessibilityState={{ disabled, busy: Boolean(item.loading) }}
                  disabled={disabled}
                  style={[styles.railButton, disabled && !item.loading && styles.disabled]}
                  onPress={item.onPress}
                  haptic
                >
                  {item.loading ? (
                    <ActivityIndicator size="small" color={actionToneColor(item.tone)} />
                  ) : item.icon}
                  <Text
                    style={[styles.railLabel, { color: actionToneColor(item.tone) }]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                </SpringPressable>
              );
            })}
          </View>
          <View pointerEvents="box-none" style={[styles.caption, { bottom: bottom + SPACING.xs }]}>
            {title ? <Text style={styles.title} numberOfLines={2}>{title}</Text> : null}
            {workCaption}
          </View>
          {rate !== 1 ? (
            <View pointerEvents="box-none" style={[styles.centerFeedback, { top }]}>
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('workPlayer.resetRate')}
                style={[styles.feedbackPill, styles.rateButton]}
                onPress={onResetRate}
                haptic
              >
                <Text style={styles.feedbackText}>{t('workPlayer.rate', { rate })}</Text>
              </SpringPressable>
            </View>
          ) : null}
        </>
      )}
    </>
  );
}

export function WorkVideoMoreSheet({
  visible, rate, actions, onClose, onSelectRate, onEnterClean,
}: {
  visible: boolean;
  rate: WorkVideoPlaybackRate;
  actions: readonly FullscreenImageViewerActionItem[];
  onClose: () => void;
  onSelectRate: (rate: WorkVideoPlaybackRate) => void;
  onEnterClean: () => void;
}) {
  const t = useT();
  const accent = useThemeAccent();
  const clean: FullscreenImageViewerActionItem = {
    key: 'work-player-clean',
    label: t('workPlayer.clean'),
    icon: <Maximize size={20} color={COLORS.textPrimary} />,
    onPress: onEnterClean,
  };
  const deleteIndex = actions.findIndex((action) => action.key === 'delete');
  const rows = [...actions];
  rows.splice(deleteIndex < 0 ? rows.length : deleteIndex, 0, clean);

  return (
    <BottomSheetModal
      visible={visible}
      presentation="overlay"
      title={t('common.more')}
      onClose={onClose}
    >
      <Text style={styles.speedLabel}>{t('workPlayer.speed')}</Text>
      <View style={styles.speedOptions}>
        {WORK_VIDEO_PLAYBACK_RATES.map((option) => (
          <SpringPressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: rate === option }}
            onPress={() => onSelectRate(option)}
            style={[styles.speedOption, rate === option && { backgroundColor: accent.primary }]}
            haptic
          >
            <Text style={[styles.speedValue, rate === option && { color: accent.onPrimary }]}>
              {t('workPlayer.rate', { rate: option })}
            </Text>
          </SpringPressable>
        ))}
      </View>
      {rows.map((item) => {
        const disabled = Boolean(item.disabled || item.loading);
        return (
          <SpringPressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={item.accessibilityLabel ?? item.label}
            accessibilityState={{ disabled, busy: Boolean(item.loading) }}
            disabled={disabled}
            style={[styles.moreRow, disabled && styles.disabled]}
            onPress={() => {
              onClose();
              item.onPress();
            }}
            haptic
          >
            {item.loading ? <ActivityIndicator size="small" color={actionToneColor(item.tone)} /> : item.icon}
            <Text style={[styles.moreLabel, { color: actionToneColor(item.tone) }]}>{item.label}</Text>
            {item.trailingIcon || (item.trailingLabel ? <Text style={styles.speedLabel}>{item.trailingLabel}</Text> : null)}
          </SpringPressable>
        );
      })}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  header: { position: 'absolute', left: SPACING.sm, right: SPACING.md, flexDirection: 'row' },
  headerSpacer: { flex: 1 },
  iconButton: { alignItems: 'center', justifyContent: 'center', width: TOUCH_TARGET_MIN, height: TOUCH_TARGET_MIN },
  rail: { position: 'absolute', right: SPACING.sm, gap: SPACING.xs },
  railButton: {
    shadowColor: COLORS.pureBlack,
    shadowOpacity: 0.52,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    minHeight: 58,
    width: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  railLabel: { ...TYPOGRAPHY.micro, color: COLORS.textPrimary, textShadowColor: COLORS.pureBlack, textShadowRadius: 5 },
  disabled: { opacity: 0.5 },
  caption: { position: 'absolute', left: SPACING.lg, right: 74, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.titleSection, color: COLORS.textPrimary, textShadowColor: COLORS.pureBlack, textShadowRadius: 5 },
  sideScrim: { left: 'auto', width: 95 },
  topScrim: { bottom: 'auto', height: 138 },
  bottomScrim: { top: 'auto', height: '33%' },
  pauseCue: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
  centerFeedback: { position: 'absolute', left: '27%', right: '27%', alignItems: 'center' },
  feedbackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: SPACING.md,
    gap: SPACING.xs,
    backgroundColor: COLORS.floatingChrome,
    borderRadius: RADII.pill,
  },
  feedbackText: { ...TYPOGRAPHY.label, color: COLORS.textPrimary },
  cleanExit: { position: 'absolute', left: SPACING.lg },
  cleanExitButton: { minHeight: TOUCH_TARGET_MIN },
  rateButton: { minHeight: TOUCH_TARGET_MIN },
  speedLabel: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },
  speedOptions: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.xs, marginVertical: SPACING.md },
  speedOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: TOUCH_TARGET_MIN,
    minHeight: TOUCH_TARGET_MIN,
    backgroundColor: COLORS.surfaceControl,
    borderRadius: RADII.pill,
  },
  speedValue: { ...TYPOGRAPHY.label, color: COLORS.textPrimary, fontVariant: ['tabular-nums'] },
  moreRow: {
    ...SQUIRCLE,
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 52,
    gap: SPACING.md,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.md,
  },
  moreLabel: { ...TYPOGRAPHY.label, flex: 1 },
});
