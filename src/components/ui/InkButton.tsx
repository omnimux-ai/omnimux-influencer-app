import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

interface InkButtonProps {
  label: string;
  trailingIcon?: ReactNode;
  trailingLabel?: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  style?: ViewStyle;
}

export function InkButton(props: InkButtonProps) {
  const variant = props.variant ?? 'primary';
  const disabled = Boolean(props.disabled || props.loading);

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
        : styles.secondaryBg;
  const textStyle =
    variant === 'primary' || variant === 'danger' ? styles.darkText : styles.lightText;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.trailingLabel ? `${props.label} ${props.trailingLabel}` : props.label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.base,
        bgStyle,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        props.style,
      ]}
    >
      {props.loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'secondary' ? COLORS.textPrimary : COLORS.textOnInk}
        />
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
});
