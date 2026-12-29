import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { COLORS, RADII } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

/**
 * GPU-composited progress bar (`transform: translateX`) avoiding layout `width` animation
 * per DESIGN.md §7.4, honoring Reduce Motion.
 */
export function WorkRunningProgressBar({ ratio }: { ratio: number }) {
  const accent = useThemeAccent();
  const { reduceMotion } = useAccessibilityPrefs();
  const clamped = Math.min(1, Math.max(0.06, Number.isFinite(ratio) ? ratio : 0.06));
  const [trackWidth, setTrackWidth] = useState(0);
  const [progressAnim] = useState(() => new Animated.Value(clamped));
  const [pulseAnim] = useState(() => new Animated.Value(1));
  const initializedRef = useRef(false);

  useEffect(() => {
    if (trackWidth <= 0) return;
    progressAnim.stopAnimation();
    if (!initializedRef.current || reduceMotion) {
      initializedRef.current = true;
      progressAnim.setValue(clamped);
      return;
    }
    Animated.timing(progressAnim, {
      toValue: clamped,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [clamped, trackWidth, reduceMotion, progressAnim]);

  useEffect(() => {
    if (reduceMotion || clamped >= 1) {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.68,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [clamped, reduceMotion, pulseAnim]);

  const translateX =
    trackWidth > 0
      ? progressAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [-trackWidth, 0],
        })
      : 0;

  return (
    <View
      style={styles.track}
      onLayout={(event) => {
        const w = event.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - trackWidth) > 0.5) {
          setTrackWidth(w);
        }
      }}
    >
      {trackWidth > 0 ? (
        <Animated.View
          style={[
            styles.fill,
            {
              width: trackWidth,
              backgroundColor: accent.primary,
              opacity: pulseAnim,
              transform: [{ translateX }],
            },
          ]}
        />
      ) : null}
    </View>
  );
}

/**
 * Subtle live indicator dot beside running task status copy; static when Reduce Motion is enabled.
 */
export function LivePulseDot({ color }: { color: string }) {
  const { reduceMotion } = useAccessibilityPrefs();
  const [pulseAnim] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reduceMotion) {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.35,
          duration: 780,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 780,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, pulseAnim]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.dot,
        {
          backgroundColor: color,
          opacity: pulseAnim,
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    overflow: 'hidden',
    backgroundColor: COLORS.progressTrackOnDark,
  },
  fill: {
    height: '100%',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
  },
});
