import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import {
  StylingWorkbench,
  type StylingWorkbenchHandle,
} from '@/components/identity/StylingWorkbench';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useSafeBack } from '@/components/ui/useSafeBack';
import {
  parseStylingOutputViewModeParam,
  type StylingOutputViewMode,
} from '@/domain/influencer/styling';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export default function IdentityStudioModalScreen() {
  const accent = useThemeAccent();
  const router = useRouter();
  const { styleHint, view } = useLocalSearchParams<{ styleHint?: string; view?: string }>();
  const initialOutputViewMode: StylingOutputViewMode = parseStylingOutputViewModeParam(view);
  const goBack = useSafeBack('/');
  const dataMode = useAuthStore((s) => s.dataMode);
  const stylingWorkbenchRef = useRef<StylingWorkbenchHandle>(null);
  const [stylingResultMode, setStylingResultMode] = useState(false);
  const [stylingRetouchMode, setStylingRetouchMode] = useState(false);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <OverlayHeader
        title="形象设计"
        leftKind="back"
        onLeftPress={goBack}
        showCredits
        onCreditsPress={() => router.push('/recharge')}
        rightAccessory={
          stylingResultMode || !stylingRetouchMode ? (
            <SpringPressable
              accessibilityRole="button"
              haptic
              onPress={() => stylingWorkbenchRef.current?.handleHeaderAction()}
              style={
                stylingResultMode
                  ? styles.headerSoftPill
                  : [styles.headerInkPill, { backgroundColor: accent.primary }]
              }
            >
              <Text
                style={
                  stylingResultMode
                    ? styles.headerSoftPillText
                    : [styles.headerInkPillText, { color: accent.onPrimary }]
                }
              >
                {stylingResultMode ? '继续微调' : '生成'}
              </Text>
            </SpringPressable>
          ) : undefined
        }
      />

      <View style={styles.flex1}>
        <StylingWorkbench
          key={`${dataMode}:${initialOutputViewMode}`}
          active
          onboardingStyleHint={styleHint}
          initialOutputViewMode={initialOutputViewMode}
          workbenchRef={stylingWorkbenchRef}
          onResultModeChange={setStylingResultMode}
          onRetouchModeChange={setStylingRetouchMode}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  flex1: {
    flex: 1,
  },
  headerInkPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 18,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInkPillText: {
    fontSize: 14,
    fontWeight: '600',
  },
  headerSoftPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSoftPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
