import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

interface InkButtonProps {
  label: string;
  trailingIcon?: ReactNode;
  trailingLabel?: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'success';
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  progress?: number | null;
  icon?: ReactNode;
  style?: ViewStyle;
}

export function InkButton(props: InkButtonProps) {
  const variant = props.variant ?? 'primary';
  const isLoading = Boolean(props.loading);
  const disabled = Boolean(props.disabled || isLoading);
  const visuallyDisabled = Boolean(props.disabled && !isLoading);
  const [progressTrackWidth, setProgressTrackWidth] = useState(0);

  const handlePress = () => {
    if (disabled) return;
    void Haptics.selectionAsync().catch(() => undefined);
    props.onPress();
  };

  const bgStyle =
    variant === 'primary'
      ? styles.primaryBg
      : variant === 'danger'
        ? styles.dangerBg
        : variant === 'success'
          ? styles.successBg
          : styles.secondaryBg;
  const textStyle =
    variant === 'primary' || variant === 'danger'
      ? styles.darkText
      : variant === 'success'
        ? styles.successText
        : styles.lightText;
  const spinnerColor =
    variant === 'secondary' || variant === 'success' ? COLORS.textPrimary : COLORS.textOnInk;
  const showProgress =
    isLoading && typeof props.progress === 'number' && Number.isFinite(props.progress);
  const clampedRatio = showProgress ? Math.max(0, Math.min(1, props.progress! / 100)) : 0;
  const progressTranslateX =
    progressTrackWidth > 0 ? -((1 - clampedRatio) * progressTrackWidth) / 2 : 0;

  return (
    <Pressable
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
      onPress={handlePress}
      style={({ pressed }) => [
        styles.base,
        bgStyle,
        showProgress && styles.clipOverflow,
        visuallyDisabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        props.style,
      ]}
    >
      {isLoading ? (
        <>
          <ActivityIndicator size="small" color={spinnerColor} />
          {props.loadingLabel ? (
            <Text style={[styles.label, textStyle, styles.tabular]} numberOfLines={1}>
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
              style={[
                styles.progressTrack,
                {
                  backgroundColor:
                    variant === 'primary' || variant === 'danger'
                      ? COLORS.progressTrackOnInk
                      : COLORS.progressTrackOnDark,
                },
              ]}
            >
              {progressTrackWidth > 0 ? (
                <View
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor:
                        variant === 'primary' || variant === 'danger'
                          ? COLORS.textOnInk
                          : COLORS.textPrimary,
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
          <Text style={[styles.label, textStyle]} numberOfLines={1}>
            {props.label}
          </Text>
          {props.trailingIcon || props.trailingLabel ? (
            <View style={styles.trailingWrap}>
              {props.trailingIcon}
              {props.trailingLabel ? (
                <Text style={[styles.trailing, textStyle]} numberOfLines={1}>
                  {props.trailingLabel}
                </Text>
              ) : null}
            </View>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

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
  clipOverflow: {
    overflow: 'hidden',
  },
  primaryBg: {
    backgroundColor: COLORS.surfaceInk,
  },
  secondaryBg: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  dangerBg: {
    backgroundColor: COLORS.error,
  },
  successBg: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
  },
  disabled: {
    opacity: 0.42,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  trailingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  trailing: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  darkText: {
    color: COLORS.textOnInk,
  },
  lightText: {
    color: COLORS.textPrimary,
  },
  successText: {
    color: COLORS.successText,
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
