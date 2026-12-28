import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import {
  StylingWorkbench,
  type StylingWorkbenchHandle,
} from '@/components/identity/StylingWorkbench';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { useSafeBack } from '@/components/ui/useSafeBack';
import {
  parseStylingGuideParam,
  parseStylingOutputViewModeParam,
  type OnboardingStudioGuideStep,
  type StylingGuideMode,
  type StylingOutputViewMode,
} from '@/domain/influencer/styling';
import { useAuthStore } from '@/stores/auth-store';
import { useI18n } from '@/stores/locale-store';
import { COLORS, MOTION_SPRINGS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export default function IdentityStudioModalScreen() {
  const accent = useThemeAccent();
  const { t } = useI18n();
  const router = useRouter();
  const { view, guide } = useLocalSearchParams<{ view?: string; guide?: string }>();
  const initialOutputViewMode: StylingOutputViewMode = parseStylingOutputViewModeParam(view);
  const guideMode: StylingGuideMode | undefined = parseStylingGuideParam(guide);
  const goBack = useSafeBack('/');
  const dataMode = useAuthStore((s) => s.dataMode);
  const { reduceMotion } = useAccessibilityPrefs();
  const stylingWorkbenchRef = useRef<StylingWorkbenchHandle>(null);
  const [stylingResultMode, setStylingResultMode] = useState(false);
  const [stylingRetouchMode, setStylingRetouchMode] = useState(false);
  const [onboardingGuideStep, setOnboardingGuideStep] =
    useState<OnboardingStudioGuideStep | null>(null);
  const prevGuideStepRef = useRef<OnboardingStudioGuideStep | null>(null);
  const [guideBtnScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const enteringReady =
      onboardingGuideStep === 'ready_to_generate' &&
      prevGuideStepRef.current !== 'ready_to_generate';
    prevGuideStepRef.current = onboardingGuideStep;
    if (!enteringReady) {
      return;
    }
    guideBtnScale.stopAnimation();
    if (reduceMotion) {
      guideBtnScale.setValue(1);
      return;
    }
    Animated.sequence([
      Animated.spring(guideBtnScale, {
        toValue: 1.05,
        damping: MOTION_SPRINGS.tactile.damping,
        stiffness: MOTION_SPRINGS.tactile.stiffness,
        mass: MOTION_SPRINGS.tactile.mass,
        useNativeDriver: true,
      }),
      Animated.spring(guideBtnScale, {
        toValue: 1,
        damping: MOTION_SPRINGS.tactile.damping,
        stiffness: MOTION_SPRINGS.tactile.stiffness,
        mass: MOTION_SPRINGS.tactile.mass,
        useNativeDriver: true,
      }),
    ]).start();
  }, [guideBtnScale, onboardingGuideStep, reduceMotion]);

  const isGuidePickPhoto = !stylingResultMode && onboardingGuideStep === 'pick_photo';
  const isGuideReady = !stylingResultMode && onboardingGuideStep === 'ready_to_generate';
  const headerActionLabel = stylingResultMode
    ? t('studio.actionRefine')
    : isGuideReady
      ? t('studio.actionCreateLook')
      : t('studio.actionGenerate');

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <OverlayHeader
        title={t('studio.title')}
        leftKind="back"
        onLeftPress={() => {
          if (!stylingWorkbenchRef.current?.handleBackPress?.()) {
            goBack();
          }
        }}
        showCredits
        onCreditsPress={() => router.push('/recharge')}
        rightAccessory={
          stylingResultMode || !stylingRetouchMode ? (
            <Animated.View style={{ transform: [{ scale: guideBtnScale }] }}>
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={headerActionLabel}
                haptic
                onPress={() => stylingWorkbenchRef.current?.handleHeaderAction()}
                style={
                  stylingResultMode || isGuidePickPhoto
                    ? styles.headerSoftPill
                    : [styles.headerInkPill, { backgroundColor: accent.primary }]
                }
              >
                <Text
                  style={
                    stylingResultMode || isGuidePickPhoto
                      ? styles.headerSoftPillText
                      : [styles.headerInkPillText, { color: accent.onPrimary }]
                  }
                >
                  {headerActionLabel}
                </Text>
              </SpringPressable>
            </Animated.View>
          ) : undefined
        }
      />

      <View style={styles.flex1}>
        <StylingWorkbench
          key={`${dataMode}:${initialOutputViewMode}:${guideMode ?? 'standard'}`}
          active
          initialOutputViewMode={initialOutputViewMode}
          guideMode={guideMode}
          workbenchRef={stylingWorkbenchRef}
          onResultModeChange={setStylingResultMode}
          onRetouchModeChange={setStylingRetouchMode}
          onGuideStepChange={setOnboardingGuideStep}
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
