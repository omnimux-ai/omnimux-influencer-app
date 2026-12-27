import { memo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { COLORS, RADII, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { SpringPressable } from './SpringPressable';

interface InkButtonProps {
  label: string;
  trailingIcon?: ReactNode;
  trailingLabel?: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ink' | 'danger' | 'success';
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  progress?: number | null;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

const OUTER_LAYOUT_KEYS = new Set<keyof ViewStyle>([
  'flex',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'alignSelf',
  'width',
  'minWidth',
  'maxWidth',
  'margin',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'marginHorizontal',
  'marginVertical',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'zIndex',
]);

function splitButtonStyle(style?: StyleProp<ViewStyle>): {
  outer: ViewStyle;
  inner: ViewStyle;
} {
  const flat = StyleSheet.flatten(style);
  const outer: ViewStyle = {};
  const inner: ViewStyle = {};
  if (!flat) return { outer, inner };
  for (const [key, value] of Object.entries(flat)) {
    if (OUTER_LAYOUT_KEYS.has(key as keyof ViewStyle)) {
      (outer as Record<string, unknown>)[key] = value;
    } else {
      (inner as Record<string, unknown>)[key] = value;
    }
  }
  return { outer, inner };
}

export const InkButton = memo(function InkButton(props: InkButtonProps) {
  const accent = useThemeAccent();
  const variant = props.variant ?? 'primary';
  const isLoading = Boolean(props.loading);
  const disabled = Boolean(props.disabled || isLoading);
  const visuallyDisabled = Boolean(props.disabled && !isLoading);
  const [progressTrackWidth, setProgressTrackWidth] = useState(0);

  const bgStyle: ViewStyle =
    variant === 'primary'
      ? { backgroundColor: accent.primary }
      : variant === 'ink'
        ? { backgroundColor: COLORS.surfaceInk }
        : variant === 'danger'
          ? { backgroundColor: COLORS.error }
          : variant === 'success'
            ? { backgroundColor: COLORS.successBg }
            : { backgroundColor: COLORS.surfaceControl };

  const textColor =
    variant === 'primary'
      ? accent.onPrimary
      : variant === 'ink' || variant === 'danger'
        ? COLORS.textOnInk
        : variant === 'success'
          ? COLORS.successText
          : COLORS.textPrimary;

  const progressTrackColor =
    variant === 'primary' || variant === 'ink' || variant === 'danger'
      ? COLORS.progressTrackOnInk
      : COLORS.progressTrackOnDark;

  const showProgress =
    isLoading && typeof props.progress === 'number' && Number.isFinite(props.progress);
  const clampedRatio = showProgress ? Math.max(0, Math.min(1, props.progress! / 100)) : 0;
  const progressTranslateX =
    progressTrackWidth > 0 ? -((1 - clampedRatio) * progressTrackWidth) / 2 : 0;

  const { outer, inner } = splitButtonStyle(props.style);
  const hasLeadingIconOnly = Boolean(props.icon) && !props.trailingIcon && !props.trailingLabel;

  return (
    <SpringPressable
      accessibilityRole="button"
      accessibilityLabel={
        isLoading && props.loadingLabel
          ? props.loadingLabel
          : props.trailingLabel
            ? `${props.label} ${props.trailingLabel}`
            : props.label
      }
      accessibilityState={{ disabled, busy: isLoading }}
      disabled={disabled}
      haptic
      pressScale={0.96}
      onPress={props.onPress}
      containerStyle={outer}
      style={[
        styles.base,
        hasLeadingIconOnly && styles.opticalLeading,
        bgStyle,
        showProgress && styles.clipOverflow,
        visuallyDisabled && styles.disabled,
        inner,
      ]}
    >
      {isLoading ? (
        <>
          <ActivityIndicator size="small" color={textColor} />
          {props.loadingLabel ? (
            <Text style={[styles.label, { color: textColor }, styles.tabular]} numberOfLines={1}>
              {props.loadingLabel}
            </Text>
          ) : null}
          {showProgress ? (
            <View
              pointerEvents="none"
              onLayout={(event) => {
                const width = Math.round(event.nativeEvent.layout.width);
                if (width > 0 && width !== progressTrackWidth) {
                  setProgressTrackWidth(width);
                }
              }}
              style={[styles.progressTrack, { backgroundColor: progressTrackColor }]}
            >
              {progressTrackWidth > 0 ? (
                <View
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor: textColor,
                      transform: [{ translateX: progressTranslateX }, { scaleX: clampedRatio }],
                    },
                  ]}
                />
              ) : null}
            </View>
          ) : null}
        </>
      ) : (
        <>
          {props.icon}
          <Text style={[styles.label, { color: textColor }]} numberOfLines={1}>
            {props.label}
          </Text>
          {props.trailingIcon || props.trailingLabel ? (
            <View style={styles.trailingWrap}>
              {props.trailingIcon}
              {props.trailingLabel ? (
                <Text
                  style={[styles.trailing, { color: textColor }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {props.trailingLabel}
                </Text>
              ) : null}
            </View>
          ) : null}
        </>
      )}
    </SpringPressable>
  );
});

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 18,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  opticalLeading: {
    paddingLeft: 16,
    paddingRight: 18,
  },
  clipOverflow: {
    overflow: 'hidden',
  },
  disabled: {
    opacity: 0.42,
  },
  label: {
    ...TYPOGRAPHY.label,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  trailingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 4,
  },
  trailing: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  progressTrack: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 4,
    height: 2.5,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  progressFill: {
    width: '100%',
    height: '100%',
    borderRadius: RADII.pill,
  },
});
