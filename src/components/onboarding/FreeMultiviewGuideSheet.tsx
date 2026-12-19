import { usePathname, useRouter } from 'expo-router';
import { CheckCircle2, Sparkles } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { shouldPromptFreeOnboardingMultiview } from '@/domain/influencer/app-billing';
import { useAuthStore } from '@/stores/auth-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';

const GUIDE_POINTS = [
  '上传一张正脸原照，生成 2K 多视角定妆图',
  '完成后自动设为默认出镜形象',
  '若生成失败，本次免费次数自动退回',
];

export function FreeMultiviewGuideSheet() {
  const router = useRouter();
  const pathname = usePathname();
  const initialized = useAuthStore((s) => s.initialized);
  const isGuest = useAuthStore((s) => s.isGuest);
  const billingMe = useAuthStore((s) => s.billingMe);
  const loginGateOpen = useAuthStore((s) => s.loginGateOpen);
  const paywallOpen = useAuthStore((s) => s.paywallOpen);
  const dismissed = useAuthStore((s) => s.onboardingGuideDismissed);
  const dismissOnboardingGuide = useAuthStore((s) => s.dismissOnboardingGuide);
  const hasRealIdentities = useWorkbenchStore((s) => s.identities.some((x) => !x.isDemo));
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);

  const visible =
    pathname === '/' &&
    !loginGateOpen &&
    !paywallOpen &&
    shouldPromptFreeOnboardingMultiview({
      initialized,
      isGuest,
      hasIdentities: hasRealIdentities,
      billingMe,
      dismissedInSession: dismissed,
    });

  if (!visible) {
    return null;
  }

  const handleStart = () => {
    dismissOnboardingGuide();
    prepareStudio('fresh');
    router.push('/multiview-modeling?onboardingFree=1');
  };

  return (
    <BottomSheetModal
      visible={visible}
      title="首张多视角定妆图免费"
      presentation="overlay"
      onClose={dismissOnboardingGuide}
      footer={
        <View style={styles.footerCol}>
          <InkButton
            label="上传照片免费生成"
            icon={<Sparkles size={15} color={COLORS.textOnInk} />}
            onPress={handleStart}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="稍后再说"
            onPress={dismissOnboardingGuide}
            style={({ pressed }) => [styles.laterBtn, pressed && styles.pressed]}
          >
            <Text style={styles.laterText}>稍后再说</Text>
          </Pressable>
        </View>
      }
    >
      <Text style={styles.subtitle}>
        先用本人原照建好专属形象档案，后续即可直接套用全部爆款模板。
      </Text>
      <View style={styles.pointList}>
        {GUIDE_POINTS.map((text) => (
          <View key={text} style={styles.pointRow}>
            <CheckCircle2 size={16} color={COLORS.brandRose} />
            <Text style={styles.pointText}>{text}</Text>
          </View>
        ))}
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  pointList: {
    marginTop: 4,
    gap: 12,
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pointText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  footerCol: {
    flex: 1,
    gap: 6,
  },
  laterBtn: {
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterText: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});

// Keep RADII referenced cleanly for future card extensions only if needed
void RADII;
