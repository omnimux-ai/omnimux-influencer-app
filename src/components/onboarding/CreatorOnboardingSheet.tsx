import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { usePathname, useRouter } from 'expo-router';
import { Check, ChevronLeft, ImagePlus, WandSparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { FEMALE_BODY_PRESETS } from '@/domain/influencer/body-presets';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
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
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

type OnboardingStep = 1 | 2 | 3;

export function CreatorOnboardingSheet() {
  const accent = useThemeAccent();
  const router = useRouter();
  const pathname = usePathname();
  const initialized = useAuthStore((s) => s.initialized);
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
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
  const [selectedStyles, setSelectedStyles] = useState<AestheticStyleTag[]>([]);
  const [selectedBody, setSelectedBody] = useState<FemaleBodyPresetId | null>(null);
  const [importingScreenshot, setImportingScreenshot] = useState(false);

  const totalSteps = 3;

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

  const stepTitle =
    step === 1 ? '选择创作身份' : step === 2 ? '挑选想拍风格' : '创建专属人物形象';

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
      <View style={styles.footerCol}>
        <InkButton
          label="导入直播截图"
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
              style={[styles.progressSegment, filled && { backgroundColor: accent.primary }]}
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
      ) : step === 2 ? (
        <View style={styles.stepBody}>
          <Text style={styles.subtitle}>
            选 1 到 3 个想拍的视频模板风格，首页将优先推荐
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
                      selected && {
                        borderWidth: 1.5,
                        borderColor: accent.border,
                      },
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
                      selected && {
                        backgroundColor: accent.container,
                        borderWidth: 1,
                        borderColor: accent.border,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.bodyPresetText,
                        selected && { color: accent.onContainer, fontWeight: '600' },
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
            偏好已就绪，导入一张直播截图将进入形象设计直出白灰底单视图，完成后自动设为默认出镜形象。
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
    ...SQUIRCLE,
    minHeight: 60,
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
    ...SQUIRCLE,
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyPresetText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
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
