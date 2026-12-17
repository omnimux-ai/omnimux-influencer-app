import { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII } from '@/theme/tokens';

interface ToastHostProps {
  inModal?: boolean;
  bottomOffset?: number;
}

export function ToastHost(props: ToastHostProps) {
  const current = useToastStore((s) => s.current);
  const modalHostCount = useToastStore((s) => s.modalHostCount);
  const insets = useSafeAreaInsets();
  const suppressedByModal = !props.inModal && modalHostCount > 0;

  useEffect(() => {
    if (suppressedByModal || !current?.message || Platform.OS === 'web') return;
    if (typeof AccessibilityInfo.announceForAccessibility === 'function') {
      AccessibilityInfo.announceForAccessibility(current.message);
    }
  }, [suppressedByModal, current?.id, current?.message]);

  if (suppressedByModal || !current) return null;

  const toneBorder =
    current.tone === 'error'
      ? COLORS.errorBorder
      : current.tone === 'success'
        ? COLORS.successBorder
        : COLORS.borderStrong;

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
      <View
        accessibilityRole="alert"
        accessibilityLiveRegion={current.tone === 'error' ? 'assertive' : 'polite'}
        style={[styles.pill, { borderColor: toneBorder }]}
      >
        <Text style={[styles.text, { color: toneText }]} numberOfLines={2}>
          {current.message}
        </Text>
      </View>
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
    backgroundColor: 'rgba(24, 24, 27, 0.94)',
    borderWidth: 1,
  },
  text: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
});
