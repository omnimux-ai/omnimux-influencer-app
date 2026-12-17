import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  hasDot?: boolean;
  disabled?: boolean;
}

interface SegmentedTrackProps<T extends string> {
  value: T | null;
  options: SegmentedOption<T>[];
  onChange: (next: T) => void;
  style?: ViewStyle;
}

export function SegmentedTrack<T extends string>(props: SegmentedTrackProps<T>) {
  const compact = props.options.length >= 5;
  return (
    <View style={[styles.track, props.style]} accessibilityRole="tablist">
      {props.options.map((opt) => {
        const active = opt.value === props.value;
        const disabled = Boolean(opt.disabled);
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => {
              if (active || disabled) return;
              void Haptics.selectionAsync().catch(() => undefined);
              props.onChange(opt.value);
            }}
            style={({ pressed }) => [
              styles.btn,
              compact && styles.btnCompact,
              active && styles.btnActive,
              disabled && styles.btnDisabled,
              pressed && !disabled && styles.pressed,
            ]}
          >
            <View style={[styles.labelRow, compact && styles.labelRowCompact]}>
              <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
                {opt.label}
              </Text>
              {opt.hasDot ? (
                <View style={[styles.dot, active && styles.dotActive]} />
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 4,
  },
  btn: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    borderRadius: RADII.chip,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnCompact: {
    paddingHorizontal: 6,
  },
  btnActive: {
    backgroundColor: COLORS.surfaceHistory,
    borderColor: COLORS.borderStrong,
  },
  btnDisabled: {
    opacity: 0.42,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  labelActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  labelRowCompact: {
    gap: 3,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    backgroundColor: COLORS.brandRose,
  },
  dotActive: {
    backgroundColor: COLORS.brandRose,
  },
});
