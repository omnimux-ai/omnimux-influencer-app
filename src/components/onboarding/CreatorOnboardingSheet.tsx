import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { usePathname, useRouter } from 'expo-router';
import { Check, ChevronLeft, ImagePlus, WandSparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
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

type OnboardingStep = 1 | 2;

export function CreatorOnboardingSheet() {
  const accent = useThemeAccent();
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

  const [step, setStep] = useState<OnboardingStep>(1);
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

  const handleSkip = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    void skipCreatorOnboarding();
  };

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
          <ScrollView
            style={styles.roleScroll}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.roleList}
          >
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
          </ScrollView>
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
  roleScroll: {
    maxHeight: 420,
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
