import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, MOTION_SPRINGS, RADII } from '@/theme/tokens';
import { useAccessibilityPrefs } from './useAccessibilityPrefs';

interface ToastHostProps {
  inModal?: boolean;
  bottomOffset?: number;
}

export function ToastHost(props: ToastHostProps) {
  const current = useToastStore((s) => s.current);
  const modalHostCount = useToastStore((s) => s.modalHostCount);
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useAccessibilityPrefs();
  const suppressedByModal = !props.inModal && modalHostCount > 0;

  const [opacityAnim] = useState(() => new Animated.Value(0));
  const [translateYAnim] = useState(() => new Animated.Value(12));
  const [scaleAnim] = useState(() => new Animated.Value(0.95));

  useEffect(() => {
    if (suppressedByModal || !current?.message || Platform.OS === 'web') return;
    if (typeof AccessibilityInfo.announceForAccessibility === 'function') {
      AccessibilityInfo.announceForAccessibility(current.message);
    }
  }, [suppressedByModal, current?.id, current?.message]);

  useEffect(() => {
    if (suppressedByModal || !current) return;
    opacityAnim.stopAnimation();
    translateYAnim.stopAnimation();
    scaleAnim.stopAnimation();

    if (reduceMotion) {
      translateYAnim.setValue(0);
      scaleAnim.setValue(1);
      opacityAnim.setValue(1);
      return;
    }

    opacityAnim.setValue(0);
    translateYAnim.setValue(12);
    scaleAnim.setValue(0.95);
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.spring(translateYAnim, {
        toValue: 0,
        ...MOTION_SPRINGS.toast,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        ...MOTION_SPRINGS.toast,
      }),
    ]).start();
  }, [suppressedByModal, current, reduceMotion, opacityAnim, translateYAnim, scaleAnim]);

  if (suppressedByModal || !current) return null;

  const toneBorder =
    current.tone === 'error'
      ? COLORS.errorBorder
      : current.tone === 'success'
        ? COLORS.successBorder
        : COLORS.glassBorder;

  const toneText =
    current.tone === 'error'
      ? COLORS.errorText
      : current.tone === 'success'
        ? COLORS.successText
        : COLORS.textPrimary;

  const resolvedBottom =
    typeof props.bottomOffset === 'number'
      ? props.bottomOffset
      : Math.max(insets.bottom, 14) + 76;

  return (
    <View pointerEvents="none" style={[styles.host, { bottom: resolvedBottom }]}>
      <Animated.View
        accessibilityRole="alert"
        accessibilityLiveRegion={current.tone === 'error' ? 'assertive' : 'polite'}
        style={[
          styles.pill,
          {
            borderColor: toneBorder,
            opacity: opacityAnim,
            transform: [{ translateY: translateYAnim }, { scale: scaleAnim }],
          },
        ]}
      >
        <Text style={[styles.text, { color: toneText }]} numberOfLines={2}>
          {current.message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
    elevation: 30,
  },
  pill: {
    maxWidth: '100%',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    shadowColor: COLORS.pureBlack,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 8,
  },
  text: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    textAlign: 'center',
  },
});
