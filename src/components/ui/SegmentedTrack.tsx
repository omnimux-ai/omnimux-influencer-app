import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { COLORS, MOTION_SPRINGS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { useAccessibilityPrefs } from './useAccessibilityPrefs';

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

const TRACK_PADDING = 4;

export function SegmentedTrack<T extends string>(props: SegmentedTrackProps<T>) {
  const accent = useThemeAccent();
  const { reduceMotion } = useAccessibilityPrefs();
  const compact = props.options.length >= 5;
  const [innerWidth, setInnerWidth] = useState(0);

  const selectedIndex = props.options.findIndex((opt) => opt.value === props.value);
  const count = Math.max(props.options.length, 1);
  const segmentWidth = innerWidth > 0 ? innerWidth / count : 0;

  const [translateX] = useState(() => new Animated.Value(0));
  const hasInitializedRef = useRef(false);

  useEffect(() => {
    if (segmentWidth <= 0 || selectedIndex < 0) return;
    const target = selectedIndex * segmentWidth;
    if (!hasInitializedRef.current || reduceMotion) {
      hasInitializedRef.current = true;
      translateX.setValue(target);
      return;
    }
    translateX.stopAnimation();
    Animated.spring(translateX, {
      toValue: target,
      ...MOTION_SPRINGS.morph,
    }).start();
  }, [segmentWidth, selectedIndex, reduceMotion, translateX]);

  return (
    <View
      style={[styles.track, props.style]}
      accessibilityRole="tablist"
    >
      <View
        style={styles.innerRow}
        onLayout={(event) => {
          const w = event.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - innerWidth) > 0.5) {
            setInnerWidth(w);
          }
        }}
      >
        {segmentWidth > 0 && selectedIndex >= 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.indicator,
              {
                width: segmentWidth,
                backgroundColor: accent.container,
                borderColor: accent.border,
                transform: [{ translateX }],
              },
            ]}
          />
        ) : null}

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
                disabled && styles.btnDisabled,
                pressed && !disabled && !reduceMotion && styles.pressed,
              ]}
            >
              <View style={[styles.labelRow, compact && styles.labelRowCompact]}>
                <Text
                  style={[
                    styles.label,
                    active && { color: accent.onContainer, fontWeight: '600' },
                  ]}
                  numberOfLines={1}
                >
                  {opt.label}
                </Text>
                {opt.hasDot ? (
                  <View style={[styles.dot, { backgroundColor: accent.primary }]} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    padding: TRACK_PADDING,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
  },
  innerRow: {
    flexDirection: 'row',
    position: 'relative',
  },
  indicator: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  btn: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  btnCompact: {
    paddingHorizontal: 6,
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
    borderRadius: RADII.pill,
  },
});
