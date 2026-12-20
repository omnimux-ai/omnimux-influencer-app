import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  StylingWorkbench,
  type StylingWorkbenchHandle,
} from '@/components/identity/StylingWorkbench';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { useSafeBack } from '@/components/ui/useSafeBack';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export default function IdentityStudioModalScreen() {
  const router = useRouter();
  const { styleHint } = useLocalSearchParams<{ styleHint?: string }>();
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
            <Pressable
              accessibilityRole="button"
              onPress={() => stylingWorkbenchRef.current?.handleHeaderAction()}
              style={({ pressed }) => [
                stylingResultMode ? styles.headerSoftPill : styles.headerInkPill,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={
                  stylingResultMode ? styles.headerSoftPillText : styles.headerInkPillText
                }
              >
                {stylingResultMode ? '继续微调' : '生成'}
              </Text>
            </Pressable>
          ) : undefined
        }
      />

      <View style={styles.flex1}>
        <StylingWorkbench
          key={dataMode}
          active
          onboardingStyleHint={styleHint}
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
    paddingHorizontal: 16,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInkPillText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textOnInk,
  },
  headerSoftPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSoftPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
