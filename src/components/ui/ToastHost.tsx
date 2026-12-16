import { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII } from '@/theme/tokens';

export function ToastHost() {
  const current = useToastStore((s) => s.current);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!current?.message || Platform.OS === 'web') return;
    if (typeof AccessibilityInfo.announceForAccessibility === 'function') {
      AccessibilityInfo.announceForAccessibility(current.message);
    }
  }, [current?.id, current?.message]);

  if (!current) return null;

  const toneBorder =
    current.tone === 'error'
      ? 'rgba(248, 113, 113, 0.50)'
      : current.tone === 'success'
        ? 'rgba(74, 222, 128, 0.45)'
        : COLORS.borderStrong;

  const toneText =
    current.tone === 'error'
      ? '#FECACA'
      : current.tone === 'success'
        ? '#DCFCE7'
        : COLORS.textPrimary;

  return (
    <View pointerEvents="none" style={[styles.host, { bottom: Math.max(insets.bottom, 14) + 76 }]}>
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
