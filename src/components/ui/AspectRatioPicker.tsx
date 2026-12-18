import * as Haptics from 'expo-haptics';
import { Scan } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { computeAspectRatioIconSize } from '@/domain/influencer/styling';
import type { IdentityAspectRatio } from '@/domain/influencer/types';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export interface AspectRatioOption {
  value: IdentityAspectRatio;
  label: string;
  disabled?: boolean;
}

interface AspectRatioPickerProps {
  value: IdentityAspectRatio;
  options: readonly AspectRatioOption[];
  onChange: (next: IdentityAspectRatio) => void;
  columns?: number;
}

export function AspectRatioPicker(props: AspectRatioPickerProps) {
  const columns = Math.max(1, props.columns ?? 4);
  const rows: (AspectRatioOption | null)[][] = [];
  for (let i = 0; i < props.options.length; i += columns) {
    const slice: (AspectRatioOption | null)[] = props.options.slice(i, i + columns);
    while (slice.length < columns) {
      slice.push(null);
    }
    rows.push(slice);
  }

  return (
    <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="画面比例">
      {rows.map((row, rowIndex) => (
        <View key={`ratio-row-${rowIndex}`} style={styles.row}>
          {row.map((opt, colIndex) => {
            if (!opt) {
              return <View key={`ratio-spacer-${rowIndex}-${colIndex}`} style={styles.spacer} />;
            }
            const active = opt.value === props.value;
            const disabled = Boolean(opt.disabled);
            const iconColor = active ? COLORS.brandRose : COLORS.textSecondary;
            const frameSize =
              opt.value === 'auto' ? null : computeAspectRatioIconSize(opt.value);

            return (
              <Pressable
                key={opt.value}
                accessibilityRole="radio"
                accessibilityLabel={`画面比例 ${opt.label}`}
                accessibilityState={{ selected: active, disabled }}
                disabled={disabled}
                onPress={() => {
                  if (active || disabled) return;
                  void Haptics.selectionAsync().catch(() => undefined);
                  props.onChange(opt.value);
                }}
                style={({ pressed }) => [
                  styles.tile,
                  active && styles.tileActive,
                  disabled && styles.tileDisabled,
                  pressed && !disabled && styles.pressed,
                ]}
              >
                <View style={styles.iconBox}>
                  {opt.value === 'auto' ? (
                    <Scan
                      size={16}
                      color={iconColor}
                      strokeWidth={active ? 2 : 1.6}
                    />
                  ) : (
                    <View
                      style={[
                        styles.ratioFrame,
                        frameSize,
                        {
                          borderColor: iconColor,
                          borderWidth: active ? 1.75 : 1.5,
                          backgroundColor: active ? COLORS.brandRoseBg : 'transparent',
                        },
                      ]}
                    />
                  )}
                </View>
                <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  spacer: {
    flex: 1,
  },
  tile: {
    flex: 1,
    minHeight: Math.max(56, TOUCH_TARGET_MIN),
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: RADII.track,
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  tileActive: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRoseBorder,
  },
  tileDisabled: {
    opacity: 0.42,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  iconBox: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratioFrame: {
    borderRadius: 3,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  labelActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
});
