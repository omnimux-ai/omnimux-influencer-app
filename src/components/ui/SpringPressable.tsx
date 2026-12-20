import * as Haptics from 'expo-haptics';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { MOTION_SPRINGS } from '@/theme/tokens';
import { useAccessibilityPrefs } from './useAccessibilityPrefs';

export interface SpringPressableProps extends Omit<PressableProps, 'style' | 'children'> {
  children: ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  pressScale?: number;
  haptic?: boolean;
  disableSpring?: boolean;
}

/**
 * Native-driver spring tactile wrapper with interruptible press/release physics.
 * Falls back to static/opacity feedback when Reduce Motion is enabled.
 */
export function SpringPressable(props: SpringPressableProps) {
  const {
    children,
    containerStyle,
    style,
    pressedStyle,
    pressScale = 0.96,
    haptic = false,
    disableSpring = false,
    disabled,
    onPress,
    onPressIn,
    onPressOut,
    ...rest
  } = props;

  const { reduceMotion } = useAccessibilityPrefs();
  const safeScale = Math.max(0.95, Math.min(1, pressScale));
  const [scaleAnim] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reduceMotion || disableSpring || disabled) {
      scaleAnim.stopAnimation();
      scaleAnim.setValue(1);
    }
  }, [reduceMotion, disableSpring, disabled, scaleAnim]);

  const animateTo = (target: number) => {
    if (reduceMotion || disableSpring || disabled) return;
    scaleAnim.stopAnimation();
    Animated.spring(scaleAnim, {
      toValue: target,
      ...MOTION_SPRINGS.tactile,
    }).start();
  };

  const handlePressIn = (event: GestureResponderEvent) => {
    animateTo(safeScale);
    onPressIn?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    animateTo(1);
    onPressOut?.(event);
  };

  const handlePress = (event: GestureResponderEvent) => {
    if (disabled) return;
    if (haptic) {
      void Haptics.selectionAsync().catch(() => undefined);
    }
    onPress?.(event);
  };

  return (
    <Animated.View
      style={[
        containerStyle,
        !reduceMotion && !disableSpring && { transform: [{ scale: scaleAnim }] },
      ]}
    >
      <Pressable
        {...rest}
        disabled={disabled}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        style={({ pressed }) => [
          style,
          pressed && !disabled && reduceMotion && { opacity: 0.78 },
          pressed && !disabled && pressedStyle,
        ]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
