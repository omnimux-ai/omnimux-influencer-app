import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { usePathname, useRouter } from 'expo-router';
import { Check, ChevronLeft, ImagePlus, WandSparkles } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim, type GradientStop } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { isFreeOnboardingPortraitEligible } from '@/domain/influencer/app-billing';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import {
  CREATOR_ROLE_OPTIONS,
  type CreatorRoleId,
} from '@/domain/influencer/recommendation-taxonomy';
import {
  createDefaultUserPreferences,
  shouldPromptCreatorOnboarding,
  type UserCreatorPreferences,
} from '@/domain/influencer/user-preferences';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

type OnboardingStep = 'welcome' | 1 | 2;

const WELCOME_SCRIM_STOPS: GradientStop[] = [
  { offset: '0%', color: COLORS.bgApp, opacity: 0.42 },
  { offset: '18%', color: COLORS.bgApp, opacity: 0.08 },
  { offset: '46%', color: COLORS.bgApp, opacity: 0.14 },
  { offset: '66%', color: COLORS.bgApp, opacity: 0.88 },
  { offset: '78%', color: COLORS.bgApp, opacity: 1 },
  { offset: '100%', color: COLORS.bgApp, opacity: 1 },
];

export function CreatorOnboardingSheet() {
  const accent = useThemeAccent();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const initialized = useAuthStore((s) => s.initialized);
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const billingMe = useAuthStore((s) => s.billingMe);
  const loginGateOpen = useAuthStore((s) => s.loginGateOpen);
  const paywallOpen = useAuthStore((s) => s.paywallOpen);
  const dismissed = useAuthStore((s) => s.onboardingGuideDismissed);
  const dismissOnboardingGuide = useAuthStore((s) => s.dismissOnboardingGuide);

  const hasRealIdentities = useWorkbenchStore((s) => s.identities.some((x) => !x.isDemo));
  const userPreferences = useWorkbenchStore((s) => s.userPreferences);
  const preferencesLoaded = useWorkbenchStore((s) => s.preferencesLoaded);
  const saveUserPreferences = useWorkbenchStore((s) => s.saveUserPreferences);
  const skipCreatorOnboarding = useWorkbenchStore((s) => s.skipCreatorOnboarding);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const preuploadLocalImage = useWorkbenchStore((s) => s.preuploadLocalImage);

  const [step, setStep] = useState<OnboardingStep>('welcome');
  const [selectedRole, setSelectedRole] = useState<CreatorRoleId | null>(null);
  const [importingScreenshot, setImportingScreenshot] = useState(false);

  const totalSteps = 2;
  const freeSingleViewEligible = isFreeOnboardingPortraitEligible(billingMe);
  const selectedRoleOption = selectedRole
    ? CREATOR_ROLE_OPTIONS.find((r) => r.id === selectedRole)
    : undefined;
  const preferBrowseFirst = Boolean(selectedRoleOption?.preferBrowseFirst);
  const importLabel = freeSingleViewEligible ? '免费导入直播截图' : '导入直播截图';

  const visible =
    pathname === '/' &&
    preferencesLoaded &&
    shouldPromptCreatorOnboarding({
      initialized,
      dataMode,
      isGuest,
      hasIdentities: hasRealIdentities,
      preferences: userPreferences,
      dismissedInSession: dismissed,
      loginGateOpen,
      paywallOpen,
    });

  const [prevVisible, setPrevVisible] = useState(visible);
  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (visible) {
      setStep('welcome');
    }
  }

  const handleSkip = useCallback(() => {
    void Haptics.selectionAsync().catch(() => undefined);
    void skipCreatorOnboarding();
  }, [skipCreatorOnboarding]);

  useEffect(() => {
    if (!visible || step !== 'welcome') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleSkip();
      return true;
    });
    return () => sub.remove();
  }, [visible, step, handleSkip]);

  if (!visible) {
    return null;
  }

  const buildCompletedPreferences = (): UserCreatorPreferences => {
    const now = Date.now();
    const base = userPreferences ?? createDefaultUserPreferences(now);
    return {
      ...base,
      creatorRole: selectedRole,
      onboardingStatus: 'completed',
      completedAt: now,
      skippedAt: undefined,
      updatedAt: now,
    };
  };

  if (step === 'welcome') {
    return (
      <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.welcomeOverlay]}>
        <View pointerEvents="none" style={styles.welcomeBackdropFrame}>
          <Image
            source={
              typeof MEDIA_ASSETS.onboardingHeroBg === 'string'
                ? { uri: MEDIA_ASSETS.onboardingHeroBg }
                : (MEDIA_ASSETS.onboardingHeroBg as number)
            }
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
            accessibilityIgnoresInvertColors
          />
        </View>
        <GradientScrim stops={WELCOME_SCRIM_STOPS} />

        <View
          style={[
            styles.welcomeTopBar,
            { paddingTop: Math.max(insets.top, 12) + 2 },
          ]}
        >
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel="跳过引导"
            haptic
            pressScale={0.96}
            onPress={handleSkip}
            style={styles.welcomeSkipHitArea}
          >
            <GlassSurface variant="clear" interactive style={styles.welcomeSkipGlass}>
              <Text style={styles.welcomeSkipText}>跳过</Text>
            </GlassSurface>
          </SpringPressable>
        </View>

        <View
          style={[
            styles.welcomeBottomContent,
            { paddingBottom: Math.max(insets.bottom, 16) + SPACING.lg },
          ]}
        >
          <Text accessibilityRole="header" style={styles.welcomeTitle}>
            {'一张照片\n拍出百变爆款'}
          </Text>
          <Text style={styles.welcomeSubtitle}>
            {'专为女性主播与博主打造，\n保留真实出镜形象，换妆造、拍同款短视频'}
          </Text>
          <InkButton
            label="继续"
            style={styles.welcomeContinueBtn}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setStep(1);
            }}
          />
        </View>
      </View>
    );
  }

  const handleFinishToHome = async () => {
    await saveUserPreferences(buildCompletedPreferences());
    dismissOnboardingGuide();
  };

  const handleImportLiveScreenshot = async () => {
    if (importingScreenshot) return;
    setImportingScreenshot(true);
    try {
      let asset: ImagePicker.ImagePickerAsset | undefined;
      try {
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: false,
          quality: 0.9,
          preferredAssetRepresentationMode:
            ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        });
        if (res.canceled || !res.assets?.[0]?.uri) {
          return;
        }
        asset = res.assets[0];
      } catch {
        useToastStore.getState().show('无法打开相册，请检查系统相册权限后重试', 'error');
        return;
      }

      const metaInfo = await resolveLocalFileMeta({
        uri: asset.uri,
        knownBytes: asset.fileSize,
        knownMime: asset.mimeType,
        fallbackMime: 'image/jpeg',
      });
      if (metaInfo.bytes > 0) {
        const check = validateImageCandidate(metaInfo);
        if (!check.ok) {
          useToastStore.getState().show(check.reason || '图片格式或大小不符合要求', 'error');
          return;
        }
      }

      const pickedMeta = {
        bytes: metaInfo.bytes > 0 ? metaInfo.bytes : asset.fileSize,
        mimeType: metaInfo.mimeType,
      };
      await saveUserPreferences(buildCompletedPreferences());
      dismissOnboardingGuide();
      prepareStudio('fresh', undefined, { uri: asset.uri, meta: pickedMeta });
      if (dataMode === 'live') {
        preuploadLocalImage(asset.uri, {
          tag: 'styling-subject',
          knownMeta: pickedMeta,
        });
      }
      router.push('/identity-studio?view=single&guide=onboarding_live_portrait' as '/identity-studio');
    } finally {
      setImportingScreenshot(false);
    }
  };

  const handleStartStyling = async () => {
    await saveUserPreferences(buildCompletedPreferences());
    dismissOnboardingGuide();
    prepareStudio('fresh');
    router.push('/identity-studio');
  };

  const stepTitle = step === 1 ? '选择创作赛道' : '导入直播截图';

  const footer =
    step === 1 ? (
      <InkButton
        label="下一步"
        disabled={!selectedRole}
        style={styles.fullWidthBtn}
        onPress={() => {
          void Haptics.selectionAsync().catch(() => undefined);
          setStep(2);
        }}
      />
    ) : preferBrowseFirst ? (
      <View style={styles.footerCol}>
        <InkButton
          label="先逛首页模板"
          onPress={() => void handleFinishToHome()}
        />
        <InkButton
          label={importLabel}
          variant="secondary"
          loading={importingScreenshot}
          disabled={importingScreenshot}
          icon={<ImagePlus size={15} color={COLORS.textPrimary} />}
          onPress={() => void handleImportLiveScreenshot()}
        />
      </View>
    ) : (
      <View style={styles.footerCol}>
        <InkButton
          label={importLabel}
          loading={importingScreenshot}
          disabled={importingScreenshot}
          icon={<ImagePlus size={15} color={accent.onPrimary} />}
          onPress={() => void handleImportLiveScreenshot()}
        />
        <InkButton
          label="先试一次真人妆造"
          variant="secondary"
          icon={<WandSparkles size={15} color={COLORS.textPrimary} />}
          onPress={() => void handleStartStyling()}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="先逛首页模板"
          onPress={() => void handleFinishToHome()}
          style={({ pressed }) => [styles.laterBtn, pressed && styles.pressed]}
        >
          <Text style={styles.laterText}>先逛首页模板</Text>
        </Pressable>
      </View>
    );

  return (
    <BottomSheetModal
      visible={visible}
      title={stepTitle}
      presentation="overlay"
      sheetSize={step === 1 ? 'tall' : 'auto'}
      onClose={handleSkip}
      footer={footer}
    >
      <View style={styles.utilityRow}>
        {step > 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="上一步"
            onPress={() => setStep(1)}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          >
            <ChevronLeft size={16} color={COLORS.textSecondary} />
            <Text style={styles.backText}>上一步</Text>
          </Pressable>
        ) : (
          <Text style={styles.stepCounter}>{`${step} / ${totalSteps}`}</Text>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="跳过引导"
          onPress={handleSkip}
          style={({ pressed }) => [styles.skipBtn, pressed && styles.pressed]}
        >
          <Text style={styles.skipText}>跳过</Text>
        </Pressable>
      </View>

      <View style={styles.progressTrack}>
        {Array.from({ length: totalSteps }, (_, idx) => {
          const filled = idx + 1 <= step;
          return (
            <View
              key={idx}
              style={[styles.progressSegment, filled && { backgroundColor: accent.primary }]}
            />
          );
        })}
      </View>

      {step === 1 ? (
        <View style={styles.stepBody}>
          <Text style={styles.subtitle}>
            选一个最贴近你的赛道，首页将优先推荐对应模板
          </Text>
          <View style={styles.roleList}>
            {CREATOR_ROLE_OPTIONS.map((role) => {
              const selected = selectedRole === role.id;
              return (
                <Pressable
                  key={role.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${role.label} ${role.description}`}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    setSelectedRole(role.id);
                  }}
                  style={({ pressed }) => [
                    styles.roleCard,
                    selected && {
                      backgroundColor: accent.container,
                      borderWidth: 1,
                      borderColor: accent.border,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.roleTextCol}>
                    <Text style={styles.roleTitle}>{role.label}</Text>
                    <Text style={styles.roleDesc}>{role.description}</Text>
                  </View>
                  {selected ? (
                    <View style={[styles.checkCircle, { backgroundColor: accent.primary }]}>
                      <Check size={14} color={accent.onPrimary} strokeWidth={2.6} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
        <View style={styles.stepBody}>
          <Text style={styles.finishCopy}>
            导入一张直播截图将进入形象设计直出白灰底单视图，完成后自动设为默认出镜形象。
          </Text>
          <View style={styles.summaryRows}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>创作赛道</Text>
              <Text style={styles.summaryVal}>
                {selectedRoleOption?.label ?? '未选择'}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>默认底图</Text>
              <Text style={styles.summaryVal}>
                {freeSingleViewEligible ? '白灰底单视图（限免 1 次）' : '白灰底单视图'}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>浏览与收藏</Text>
              <Text style={styles.summaryVal}>全免费，拍同款按星钻计费</Text>
            </View>
          </View>
        </View>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  welcomeOverlay: {
    zIndex: 900,
    backgroundColor: COLORS.bgApp,
    justifyContent: 'space-between',
  },
  welcomeBackdropFrame: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    aspectRatio: 9 / 16,
    maxHeight: '100%',
    overflow: 'hidden',
  },
  welcomeTopBar: {
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  welcomeSkipHitArea: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: TOUCH_TARGET_MIN,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  welcomeSkipGlass: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  welcomeSkipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  welcomeBottomContent: {
    paddingHorizontal: SPACING.xl,
  },
  welcomeTitle: {
    fontSize: 34,
    fontWeight: '700',
    lineHeight: 44,
    letterSpacing: -0.6,
    color: COLORS.textPrimary,
  },
  welcomeSubtitle: {
    marginTop: SPACING.md,
    fontSize: 15,
    lineHeight: 23,
    color: COLORS.textSecondary,
  },
  welcomeContinueBtn: {
    width: '100%',
    minHeight: 52,
    marginTop: SPACING.xl,
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  stepCounter: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    color: COLORS.textMuted,
  },
  backBtn: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingRight: 10,
  },
  backText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  skipBtn: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: TOUCH_TARGET_MIN,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingLeft: 12,
  },
  skipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 14,
  },
  progressSegment: {
    flex: 1,
    height: 3,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.borderLight,
  },
  stepBody: {
    gap: 12,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  roleList: {
    gap: 10,
    paddingTop: 2,
    paddingBottom: 4,
  },
  roleCard: {
    ...SQUIRCLE,
    minHeight: 58,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  roleTextCol: {
    flex: 1,
    gap: 3,
  },
  roleTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  roleDesc: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishCopy: {
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  summaryRows: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    gap: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryKey: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  summaryVal: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  footerCol: {
    flex: 1,
    gap: 8,
  },
  fullWidthBtn: {
    flex: 1,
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
