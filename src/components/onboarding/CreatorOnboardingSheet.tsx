import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { usePathname, useRouter } from 'expo-router';
import { Check, ChevronLeft, Sparkles, WandSparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { FEMALE_BODY_PRESETS } from '@/domain/influencer/identity-module';
import {
  CREATOR_ROLE_OPTIONS,
  ONBOARDING_STYLE_CARDS,
  type AestheticStyleTag,
  type CreatorRoleId,
} from '@/domain/influencer/recommendation-taxonomy';
import {
  MAX_ONBOARDING_STYLE_PICKS,
  createDefaultUserPreferences,
  shouldPromptCreatorOnboarding,
  type UserCreatorPreferences,
} from '@/domain/influencer/user-preferences';
import type { FemaleBodyPresetId } from '@/domain/influencer/types';
import { useAuthStore } from '@/stores/auth-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, TOUCH_TARGET_MIN } from '@/theme/tokens';

type OnboardingStep = 1 | 2 | 3;

export function CreatorOnboardingSheet() {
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

  const [step, setStep] = useState<OnboardingStep>(1);
  const [selectedRole, setSelectedRole] = useState<CreatorRoleId | null>(null);
  const [selectedStyles, setSelectedStyles] = useState<AestheticStyleTag[]>([]);
  const [selectedBody, setSelectedBody] = useState<FemaleBodyPresetId | null>(null);

  const hasFreeMultiview = Boolean(
    billingMe?.enabled && billingMe.onboarding.free_multiview_2k_available,
  );
  const totalSteps = hasFreeMultiview ? 3 : 2;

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
      styleTags: selectedStyles.slice(0, MAX_ONBOARDING_STYLE_PICKS),
      bodyPresetId: selectedBody,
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

  const handleToggleStyle = (tag: AestheticStyleTag) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setSelectedStyles((prev) => {
      if (prev.includes(tag)) {
        return prev.filter((item) => item !== tag);
      }
      if (prev.length >= MAX_ONBOARDING_STYLE_PICKS) {
        return [...prev.slice(1), tag];
      }
      return [...prev, tag];
    });
  };

  const handleFinishToHome = async () => {
    await saveUserPreferences(buildCompletedPreferences());
    dismissOnboardingGuide();
  };

  const handleStartModeling = async () => {
    await saveUserPreferences(buildCompletedPreferences());
    dismissOnboardingGuide();
    prepareStudio('fresh');
    const query = selectedBody
      ? `/multiview-modeling?onboardingFree=1&bodyPreset=${encodeURIComponent(selectedBody)}`
      : '/multiview-modeling?onboardingFree=1';
    router.push(query as '/multiview-modeling');
  };

  const handleStartStyling = async () => {
    await saveUserPreferences(buildCompletedPreferences());
    dismissOnboardingGuide();
    prepareStudio('fresh');
    const firstStyle = selectedStyles[0];
    const query = firstStyle
      ? `/identity-studio?styleHint=${encodeURIComponent(firstStyle)}`
      : '/identity-studio';
    router.push(query as '/identity-studio');
  };

  const stepTitle =
    step === 1 ? '选择创作身份' : step === 2 ? '挑选想拍风格' : '首次形象建模免费';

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
    ) : step === 2 ? (
      hasFreeMultiview ? (
        <InkButton
          label="下一步"
          disabled={selectedStyles.length === 0}
          style={styles.fullWidthBtn}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            setStep(3);
          }}
        />
      ) : (
        <InkButton
          label="开启专属首页"
          disabled={selectedStyles.length === 0}
          style={styles.fullWidthBtn}
          onPress={() => void handleFinishToHome()}
        />
      )
    ) : (
      <View style={styles.footerCol}>
        <InkButton
          label="上传照片免费建模"
          icon={<Sparkles size={15} color={COLORS.textOnInk} />}
          onPress={() => void handleStartModeling()}
        />
        <InkButton
          label="先试一次真人妆造"
          variant="secondary"
          icon={<WandSparkles size={15} color={COLORS.textPrimary} />}
          onPress={() => void handleStartStyling()}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="先逛专属模板"
          onPress={() => void handleFinishToHome()}
          style={({ pressed }) => [styles.laterBtn, pressed && styles.pressed]}
        >
          <Text style={styles.laterText}>先逛专属模板</Text>
        </Pressable>
      </View>
    );

  return (
    <BottomSheetModal
      visible={visible}
      title={stepTitle}
      presentation="overlay"
      sheetSize={step === 2 ? 'tall' : 'auto'}
      onClose={handleSkip}
      footer={footer}
    >
      <View style={styles.utilityRow}>
        {step > 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="上一步"
            onPress={() => setStep((prev) => (prev === 3 ? 2 : 1))}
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
              style={[styles.progressSegment, filled && styles.progressSegmentActive]}
            />
          );
        })}
      </View>

      {step === 1 ? (
        <View style={styles.stepBody}>
          <Text style={styles.subtitle}>
            选一个最贴近你的身份，首页将优先推荐合适模板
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
                    selected && styles.roleCardSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.roleTextCol}>
                    <Text style={styles.roleTitle}>{role.label}</Text>
                    <Text style={styles.roleDesc}>{role.description}</Text>
                  </View>
                  {selected ? (
                    <View style={styles.checkCircle}>
                      <Check size={14} color={COLORS.textOnInk} strokeWidth={2.6} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : step === 2 ? (
        <View style={styles.stepBody}>
          <Text style={styles.subtitle}>
            选 1 到 3 个偏好的出片风格，可随时在首页切换
          </Text>
          <View style={styles.styleGrid}>
            {ONBOARDING_STYLE_CARDS.map((card) => {
              const selected = selectedStyles.includes(card.aestheticStyle);
              return (
                <Pressable
                  key={card.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={card.label}
                  onPress={() => handleToggleStyle(card.aestheticStyle)}
                  style={({ pressed }) => [styles.styleCardItem, pressed && styles.pressed]}
                >
                  <View
                    style={[
                      styles.styleImageFrame,
                      selected && styles.styleImageFrameSelected,
                    ]}
                  >
                    <Image
                      source={MEDIA_ASSETS[card.mediaAssetKey] as number}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      contentPosition="top"
                    />
                  </View>
                  <Text
                    style={[styles.styleCardLabel, selected && styles.styleCardLabelActive]}
                    numberOfLines={1}
                  >
                    {card.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.bodyPresetBlock}>
            <Text style={styles.bodyPresetLabel}>常用体型（可选）</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.bodyPresetRow}
            >
              {FEMALE_BODY_PRESETS.map((preset) => {
                const selected = selectedBody === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`体型 ${preset.label}`}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      setSelectedBody((prev) => (prev === preset.id ? null : preset.id));
                    }}
                    style={({ pressed }) => [
                      styles.bodyPresetPill,
                      selected && styles.bodyPresetPillSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.bodyPresetText,
                        selected && styles.bodyPresetTextSelected,
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      ) : (
        <View style={styles.stepBody}>
          <Text style={styles.finishCopy}>
            偏好已就绪，上传一张正脸原照即可免费创建 2K 个人形象模组，完成后自动设为默认出镜形象。
          </Text>
          <View style={styles.summaryRows}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>创作身份</Text>
              <Text style={styles.summaryVal}>
                {CREATOR_ROLE_OPTIONS.find((r) => r.id === selectedRole)?.label ?? '未选择'}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>偏好风格</Text>
              <Text style={styles.summaryVal} numberOfLines={1}>
                {selectedStyles
                  .map((tag) => ONBOARDING_STYLE_CARDS.find((c) => c.aestheticStyle === tag)?.label)
                  .filter(Boolean)
                  .join('、') || '未选择'}
              </Text>
            </View>
            {selectedBody ? (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryKey}>参考体型</Text>
                <Text style={styles.summaryVal}>
                  {FEMALE_BODY_PRESETS.find((b) => b.id === selectedBody)?.label ?? ''}
                </Text>
              </View>
            ) : null}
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
    justifyContent: 'center',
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
  progressSegmentActive: {
    backgroundColor: COLORS.brandRose,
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
    marginTop: 2,
  },
  roleCard: {
    minHeight: 60,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  roleCardSelected: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRoseBorder,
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
    backgroundColor: COLORS.brandRose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  styleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  styleCardItem: {
    width: '31%',
    flexGrow: 1,
    alignItems: 'center',
  },
  styleImageFrame: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  styleImageFrameSelected: {
    borderWidth: 1.5,
    borderColor: COLORS.brandRoseBorder,
  },
  styleCardLabel: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  styleCardLabelActive: {
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  bodyPresetBlock: {
    marginTop: 6,
    gap: 8,
  },
  bodyPresetLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  bodyPresetRow: {
    gap: 8,
    paddingRight: 4,
  },
  bodyPresetPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyPresetPillSelected: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRoseBorder,
  },
  bodyPresetText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  bodyPresetTextSelected: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  finishCopy: {
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  summaryRows: {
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
