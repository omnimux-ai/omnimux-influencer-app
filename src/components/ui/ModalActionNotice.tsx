import * as Haptics from 'expo-haptics';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/stores/locale-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface ModalActionNoticeProps {
  tone: 'warning' | 'error' | 'info' | 'success';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}

export function ModalActionNotice(props: ModalActionNoticeProps) {
  const { t } = useI18n();
  const accent = useThemeAccent();
  const bgColor =
    props.tone === 'warning'
      ? COLORS.surfaceElevated
      : props.tone === 'error'
        ? COLORS.errorBg
        : props.tone === 'success'
          ? COLORS.successBg
          : COLORS.surfaceElevated;

  const accentColor =
    props.tone === 'warning'
      ? COLORS.warning
      : props.tone === 'error'
        ? COLORS.error
        : props.tone === 'success'
          ? COLORS.success
          : accent.light;

  const renderIcon = () => {
    switch (props.tone) {
      case 'warning':
        return <AlertTriangle size={16} color={accentColor} strokeWidth={2} />;
      case 'error':
        return <AlertCircle size={16} color={accentColor} strokeWidth={2} />;
      case 'success':
        return <CheckCircle2 size={16} color={accentColor} strokeWidth={2} />;
      case 'info':
      default:
        return <Info size={16} color={accentColor} strokeWidth={2} />;
    }
  };

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion={props.tone === 'error' || props.tone === 'warning' ? 'assertive' : 'polite'}
      style={[styles.card, { backgroundColor: bgColor }]}
    >
      <View style={styles.iconWrap}>{renderIcon()}</View>
      <Text style={styles.message} numberOfLines={2}>
        {props.message}
      </Text>
      {props.actionLabel && props.onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.actionLabel}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            props.onAction?.();
          }}
          style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
        >
          <Text style={[styles.actionLabel, { color: accentColor }]} numberOfLines={1}>
            {props.actionLabel}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.closeNotice')}
        onPress={() => {
          void Haptics.selectionAsync().catch(() => undefined);
          props.onDismiss();
        }}
        style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
      >
        <X size={16} color={COLORS.textSecondary} strokeWidth={2} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 14,
    paddingRight: 4,
    paddingVertical: 4,
    borderRadius: RADII.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  actionBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  dismissBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
