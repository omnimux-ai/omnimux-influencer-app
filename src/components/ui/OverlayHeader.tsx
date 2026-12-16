import * as Haptics from 'expo-haptics';
import { ChevronLeft, Gem, X } from 'lucide-react-native';
import { useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  shouldIgnoreDuplicateBackPress,
  type FallbackBackHref,
} from '@/domain/influencer/navigation';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useSafeBack } from './useSafeBack';

interface OverlayHeaderProps {
  title: string;
  leftKind: 'close' | 'back';
  onLeftPress?: () => void;
  fallbackHref?: FallbackBackHref;
  showCredits?: boolean;
  onCreditsPress?: () => void;
  rightAccessory?: ReactNode;
}

export function OverlayHeader(props: OverlayHeaderProps) {
  const insets = useSafeAreaInsets();
  const isGuest = useAuthStore((s) => s.isGuest);
  const credits = useAuthStore((s) => s.credits);
  const safeBack = useSafeBack(props.fallbackHref ?? '/');
  const lastLeftPressAtRef = useRef<number | null>(null);

  const handleLeftPress = () => {
    const now = Date.now();
    if (shouldIgnoreDuplicateBackPress(now, lastLeftPressAtRef.current)) {
      return;
    }
    lastLeftPressAtRef.current = now;
    void Haptics.selectionAsync().catch(() => undefined);
    if (props.onLeftPress) {
      props.onLeftPress();
      return;
    }
    safeBack();
  };

  return (
    <View style={[styles.header, { paddingTop: Math.max(insets.top + 6, 14) }]}>
      <View style={styles.sideLeft}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.leftKind === 'close' ? '关闭窗口' : '返回'}
          hitSlop={8}
          onPress={handleLeftPress}
          style={({ pressed }) => [styles.circleBtn, pressed && styles.circleBtnPressed]}
        >
          {props.leftKind === 'close' ? (
            <X size={20} color={COLORS.textPrimary} />
          ) : (
            <ChevronLeft size={22} color={COLORS.textPrimary} />
          )}
        </Pressable>
      </View>

      <Text style={styles.title} numberOfLines={1}>
        {props.title}
      </Text>

      <View style={styles.sideRight}>
        {props.rightAccessory ? (
          props.rightAccessory
        ) : props.showCredits && props.onCreditsPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="充值星钻"
            onPress={props.onCreditsPress}
            style={({ pressed }) => [styles.creditPill, pressed && styles.pressed]}
          >
            <Gem size={14} color={COLORS.brandRose} />
            <Text style={styles.creditText}>{isGuest ? 0 : credits}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    backgroundColor: 'rgba(9, 9, 11, 0.96)',
  },
  sideLeft: {
    flex: 1,
    alignItems: 'flex-start',
  },
  sideRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
  circleBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBtnPressed: {
    backgroundColor: COLORS.glassButton,
    transform: [{ scale: 0.96 }],
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  creditPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(20, 20, 22, 0.92)',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  creditText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
