import * as Haptics from 'expo-haptics';
import { memo, useCallback, useEffect, useRef, type ReactNode } from 'react';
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
export const SpringPressable = memo(function SpringPressable(props: SpringPressableProps) {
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
  const useSpring = !reduceMotion && !disableSpring;
  const scaleAnimRef = useRef<Animated.Value | null>(null);
  if (useSpring && scaleAnimRef.current === null) {
    scaleAnimRef.current = new Animated.Value(1);
  }

  useEffect(() => {
    if ((!useSpring || disabled) && scaleAnimRef.current) {
      scaleAnimRef.current.stopAnimation();
      scaleAnimRef.current.setValue(1);
    }
  }, [useSpring, disabled]);

  const animateTo = useCallback(
    (target: number) => {
      if (!useSpring || disabled || !scaleAnimRef.current) return;
      scaleAnimRef.current.stopAnimation();
      Animated.spring(scaleAnimRef.current, {
        toValue: target,
        ...MOTION_SPRINGS.tactile,
      }).start();
    },
    [useSpring, disabled],
  );

  const handlePressIn = useCallback(
    (event: GestureResponderEvent) => {
      animateTo(safeScale);
      onPressIn?.(event);
    },
    [animateTo, safeScale, onPressIn],
  );

  const handlePressOut = useCallback(
    (event: GestureResponderEvent) => {
      animateTo(1);
      onPressOut?.(event);
    },
    [animateTo, onPressOut],
  );

  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      if (disabled) return;
      if (haptic) {
        void Haptics.selectionAsync().catch(() => undefined);
      }
      onPress?.(event);
    },
    [disabled, haptic, onPress],
  );

  const pressable = (
    <Pressable
      {...rest}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      style={({ pressed }) => [
        style,
        !useSpring && containerStyle,
        pressed && !disabled && reduceMotion && { opacity: 0.78 },
        pressed && !disabled && pressedStyle,
      ]}
    >
      {children}
    </Pressable>
  );

  if (!useSpring || !scaleAnimRef.current) {
    return pressable;
  }

  return (
    <Animated.View style={[containerStyle, { transform: [{ scale: scaleAnimRef.current }] }]}>
      {pressable}
    </Animated.View>
  );
});
