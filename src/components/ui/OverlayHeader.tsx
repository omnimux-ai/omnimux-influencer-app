import { ChevronLeft, Gem, X } from 'lucide-react-native';
import { useRef, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  shouldIgnoreDuplicateBackPress,
  type FallbackBackHref,
} from '@/domain/influencer/navigation';
import { useT } from '@/i18n';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { SpringPressable } from './SpringPressable';
import { useSafeBack } from './useSafeBack';

function OverlayHeaderCreditsPill({ onPress }: { onPress: () => void }) {
  const accent = useThemeAccent();
  const t = useT();
  const isGuest = useAuthStore((s) => s.isGuest);
  const credits = useAuthStore((s) => s.credits);

  return (
    <SpringPressable
      accessibilityRole="button"
      accessibilityLabel={t('currency.topUp')}
      haptic
      onPress={onPress}
      style={styles.creditPill}
    >
      <Gem size={14} color={accent.primary} strokeWidth={2} />
      <Text style={styles.creditText}>{isGuest ? 0 : credits}</Text>
    </SpringPressable>
  );
}

interface OverlayHeaderProps {
  title: string;
  titleAccessory?: ReactNode;
  onHeaderLayout?: (height: number) => void;
  leftKind: 'close' | 'back';
  onLeftPress?: () => void;
  fallbackHref?: FallbackBackHref;
  showCredits?: boolean;
  onCreditsPress?: () => void;
  rightAccessory?: ReactNode;
}

export function OverlayHeader(props: OverlayHeaderProps) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const safeBack = useSafeBack(props.fallbackHref ?? '/');
  const lastLeftPressAtRef = useRef<number | null>(null);

  const handleLeftPress = () => {
    const now = Date.now();
    if (shouldIgnoreDuplicateBackPress(now, lastLeftPressAtRef.current)) {
      return;
    }
    lastLeftPressAtRef.current = now;
    if (props.onLeftPress) {
      props.onLeftPress();
      return;
    }
    safeBack();
  };

  return (
    <View
      onLayout={
        props.onHeaderLayout
          ? (event) => props.onHeaderLayout?.(event.nativeEvent.layout.height)
          : undefined
      }
      style={[styles.header, { paddingTop: Math.max(insets.top + 6, 14) }]}
    >
      <View style={styles.sideLeft}>
        <SpringPressable
          accessibilityRole="button"
          accessibilityLabel={props.leftKind === 'close' ? t('common.closeWindow') : t('common.back')}
          hitSlop={8}
          haptic
          onPress={handleLeftPress}
          style={styles.circleBtn}
          pressedStyle={styles.circleBtnPressed}
        >
          {props.leftKind === 'close' ? (
            <X size={20} color={COLORS.textPrimary} strokeWidth={2} />
          ) : (
            <ChevronLeft size={22} color={COLORS.textPrimary} strokeWidth={2} style={styles.backIconOffset} />
          )}
        </SpringPressable>
      </View>

      {props.titleAccessory ? (
        props.titleAccessory
      ) : (
        <Text style={styles.title} numberOfLines={1}>
          {props.title}
        </Text>
      )}

      <View style={styles.sideRight}>
        {props.rightAccessory ? (
          props.rightAccessory
        ) : props.showCredits && props.onCreditsPress ? (
          <OverlayHeaderCreditsPill onPress={props.onCreditsPress} />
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
    backgroundColor: COLORS.bgApp,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.borderLight,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBtnPressed: {
    backgroundColor: COLORS.glassButton,
  },
  backIconOffset: {
    marginRight: 1.5,
  },
  title: {
    ...TYPOGRAPHY.titlePage,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  creditPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 12,
    paddingRight: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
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
});
