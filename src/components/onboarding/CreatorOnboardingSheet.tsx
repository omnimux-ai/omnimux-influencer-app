import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { usePathname, useRouter } from 'expo-router';
import { Check, ChevronLeft, ImagePlus, WandSparkles } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GradientScrim, type GradientStop } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { useLikenessConsentGate } from '@/components/ui/LikenessConsentSheet';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { isFreeOnboardingPortraitEligible } from '@/domain/influencer/app-billing';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import {
  CREATOR_ROLE_OPTIONS,
  ONBOARDING_ROLE_CARDS,
  getCreatorRoleCopy,
  getOnboardingRoleCardCopy,
  type CreatorRoleId,
} from '@/domain/influencer/recommendation-taxonomy';
import {
  createDefaultUserPreferences,
  shouldPromptCreatorOnboarding,
  type UserCreatorPreferences,
} from '@/domain/influencer/user-preferences';
import { useLocale, useT } from '@/i18n';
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

const ROLE_CARD_SCRIM_STOPS: GradientStop[] = [
  { offset: '0%', color: COLORS.bgApp, opacity: 0 },
  { offset: '42%', color: COLORS.bgApp, opacity: 0 },
  { offset: '68%', color: COLORS.bgApp, opacity: 0.58 },
  { offset: '100%', color: COLORS.bgApp, opacity: 0.92 },
];

export function CreatorOnboardingSheet() {
  const pathname = usePathname();
  const initialized = useAuthStore((s) => s.initialized);
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const loginGateOpen = useAuthStore((s) => s.loginGateOpen);
  const paywallOpen = useAuthStore((s) => s.paywallOpen);
  const dismissed = useAuthStore((s) => s.onboardingGuideDismissed);
  const hasRealIdentities = useWorkbenchStore((s) => s.identities.some((x) => !x.isDemo));
  const userPreferences = useWorkbenchStore((s) => s.userPreferences);
  const preferencesLoaded = useWorkbenchStore((s) => s.preferencesLoaded);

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
  return (
    <CreatorOnboardingSheetContent
      dataMode={dataMode}
      userPreferences={userPreferences}
    />
  );
}

function CreatorOnboardingSheetContent({
  dataMode,
  userPreferences,
}: {
  dataMode: 'mock' | 'live';
  userPreferences: UserCreatorPreferences | null;
}) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const billingMe = useAuthStore((s) => s.billingMe);
  const dismissOnboardingGuide = useAuthStore((s) => s.dismissOnboardingGuide);
  const saveUserPreferences = useWorkbenchStore((s) => s.saveUserPreferences);
  const skipCreatorOnboarding = useWorkbenchStore((s) => s.skipCreatorOnboarding);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const preuploadLocalImage = useWorkbenchStore((s) => s.preuploadLocalImage);

  const visible = true;
  const [step, setStep] = useState<OnboardingStep>('welcome');
  const [selectedRole, setSelectedRole] = useState<CreatorRoleId | null>(null);
  const [importingScreenshot, setImportingScreenshot] = useState(false);
  const likenessConsent = useLikenessConsentGate();

  const totalSteps = 2;
  const freeSingleViewEligible = isFreeOnboardingPortraitEligible(billingMe);
  const selectedRoleOption = selectedRole
    ? CREATOR_ROLE_OPTIONS.find((r) => r.id === selectedRole)
    : undefined;
  const selectedRoleCard = selectedRole
    ? ONBOARDING_ROLE_CARDS.find((r) => r.id === selectedRole)
    : undefined;
  const preferBrowseFirst = Boolean(selectedRoleOption?.preferBrowseFirst);
  const importLabel = freeSingleViewEligible
    ? t('onboarding.importFree')
    : t('onboarding.importPaid');

  const handleSkip = useCallback(() => {
    void Haptics.selectionAsync().catch(() => undefined);
    void skipCreatorOnboarding();
  }, [skipCreatorOnboarding]);

  useEffect(() => {
    if (!visible || (step !== 'welcome' && step !== 1)) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 1) {
        setStep('welcome');
        return true;
      }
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
            cachePolicy="disk"
            enforceEarlyResizing
            accessibilityIgnoresInvertColors
          />
        </View>
        <GradientScrim stops={WELCOME_SCRIM_STOPS} />

        <View
          style={[
            styles.welcomeBottomContent,
            { paddingBottom: Math.max(insets.bottom, 16) + SPACING.lg },
          ]}
        >
          <Text accessibilityRole="header" style={styles.welcomeTitle}>
            {t('onboarding.welcomeTitle')}
          </Text>
          <Text style={styles.welcomeSubtitle}>
            {t('onboarding.welcomeDesc')}
          </Text>
          <InkButton
            label={t('common.continue')}
            style={styles.welcomeContinueBtn}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setStep(1);
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('onboarding.skip')}
            onPress={handleSkip}
            style={({ pressed }) => [styles.laterBtn, pressed && styles.pressed]}
          >
            <Text style={styles.laterText}>{t('onboarding.skip')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (step === 1) {
    return (
      <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.roleScreenOverlay]}>
        <View
          style={[
            styles.roleScreenHeader,
            { paddingTop: Math.max(insets.top, 16) + 20 },
          ]}
        >
          <View style={styles.roleHeaderRow}>
            <Text accessibilityRole="header" style={[styles.roleScreenTitle, styles.roleTitleFlex]}>
              {t('onboarding.roleTitle')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('onboarding.skip')}
              hitSlop={8}
              onPress={handleSkip}
              style={({ pressed }) => [styles.roleSkipBtn, pressed && styles.pressed]}
            >
              <Text style={styles.skipPillText}>{t('onboarding.skip')}</Text>
            </Pressable>
          </View>
          <Text style={styles.roleScreenSubtitle}>
            {t('onboarding.roleDesc')}
          </Text>
        </View>

        <ScrollView
          style={styles.roleScroll}
          contentContainerStyle={styles.roleGridContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.roleGrid}>
            {ONBOARDING_ROLE_CARDS.map((card) => {
              const selected = selectedRole === card.id;
              const asset = MEDIA_ASSETS[card.mediaAssetKey];
              const roleCopy = getOnboardingRoleCardCopy(card.id, locale);
              return (
                <View key={card.id} style={styles.roleGridItem}>
                  <SpringPressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${roleCopy.label} ${roleCopy.description}`}
                    haptic
                    pressScale={0.96}
                    onPress={() => setSelectedRole(card.id)}
                    style={[
                      styles.roleGridCard,
                      {
                        borderWidth: selected ? 2 : 1,
                        borderColor: selected ? accent.primary : COLORS.mediaEdge,
                      },
                    ]}
                  >
                    <Image
                      source={typeof asset === 'string' ? { uri: asset } : (asset as number)}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      contentPosition="top"
                      cachePolicy="disk"
                      enforceEarlyResizing
                      accessibilityIgnoresInvertColors
                    />
                    <GradientScrim stops={ROLE_CARD_SCRIM_STOPS} />
                    {selected ? (
                      <View style={[styles.roleCheckBadge, { backgroundColor: accent.primary }]}>
                        <Check size={14} color={accent.onPrimary} strokeWidth={2.6} />
                      </View>
                    ) : null}
                    <View style={styles.roleGridTextWrap}>
                      <Text style={styles.roleGridLabel} numberOfLines={1}>
                        {roleCopy.label}
                      </Text>
                      <Text style={styles.roleGridDesc} numberOfLines={1}>
                        {roleCopy.description}
                      </Text>
                    </View>
                  </SpringPressable>
                </View>
              );
            })}
          </View>
        </ScrollView>

        <View
          style={[
            styles.roleScreenFooter,
            { paddingBottom: Math.max(insets.bottom, 16) + SPACING.lg },
          ]}
        >
          <InkButton
            label={t('common.continue')}
            disabled={!selectedRole}
            style={styles.roleContinueBtn}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setStep(2);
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
        useToastStore.getState().show(t('onboarding.albumError'), 'error');
        return;
      }

      const metaInfo = await resolveLocalFileMeta({
        uri: asset.uri,
        knownBytes: asset.fileSize,
        knownMime: asset.mimeType,
        fallbackMime: 'image/jpeg',
      });
      if (metaInfo.bytes > 0) {
        const check = validateImageCandidate(metaInfo, locale);
        if (!check.ok) {
          useToastStore.getState().show(check.reason || t('onboarding.imageInvalid'), 'error');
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

  const footer = preferBrowseFirst ? (
    <View style={styles.footerCol}>
      <InkButton
        label={t('onboarding.browseHomeFirst')}
        onPress={() => void handleFinishToHome()}
      />
      <InkButton
        label={importLabel}
        variant="secondary"
        loading={importingScreenshot}
        disabled={importingScreenshot}
        icon={<ImagePlus size={15} color={COLORS.textPrimary} />}
        onPress={() => likenessConsent.ensureConsent(() => void handleImportLiveScreenshot())}
      />
    </View>
  ) : (
    <View style={styles.footerCol}>
      <InkButton
        label={importLabel}
        loading={importingScreenshot}
        disabled={importingScreenshot}
        icon={<ImagePlus size={15} color={accent.onPrimary} />}
        onPress={() => likenessConsent.ensureConsent(() => void handleImportLiveScreenshot())}
      />
      <InkButton
        label={t('onboarding.tryStylingFirst')}
        variant="secondary"
        icon={<WandSparkles size={15} color={COLORS.textPrimary} />}
        onPress={() => void handleStartStyling()}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('onboarding.browseHomeFirst')}
        onPress={() => void handleFinishToHome()}
        style={({ pressed }) => [styles.laterBtn, pressed && styles.pressed]}
      >
        <Text style={styles.laterText}>{t('onboarding.browseHomeFirst')}</Text>
      </Pressable>
    </View>
  );

  return (
    <>
      <BottomSheetModal
        visible={visible}
        title={t('onboarding.importPaid')}
        presentation="overlay"
        sheetSize="auto"
        onClose={handleSkip}
        footer={footer}
      >
      <View style={styles.utilityRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.previousStep')}
          onPress={() => setStep(1)}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
        >
          <ChevronLeft size={16} color={COLORS.textSecondary} />
          <Text style={styles.backText}>{t('common.previousStep')}</Text>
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

      <View style={styles.stepBody}>
        <Text style={styles.finishCopy}>
          {t('onboarding.finishCopy')}
        </Text>
        <View style={styles.summaryRows}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>{t('onboarding.summaryTrack')}</Text>
            <Text style={styles.summaryVal}>
              {selectedRoleCard
                ? getOnboardingRoleCardCopy(selectedRoleCard.id, locale).label
                : selectedRoleOption
                  ? getCreatorRoleCopy(selectedRoleOption.id, locale).label
                  : t('onboarding.unselected')}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>{t('onboarding.summaryBase')}</Text>
            <Text style={styles.summaryVal}>
              {freeSingleViewEligible ? t('onboarding.baseFree') : t('onboarding.baseStandard')}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>{t('onboarding.summaryPricing')}</Text>
            <Text style={styles.summaryVal}>{t('onboarding.pricingCopy')}</Text>
          </View>
        </View>
      </View>
    </BottomSheetModal>
    {likenessConsent.sheet}
    </>
  );
}

const styles = StyleSheet.create({
  welcomeOverlay: {
    zIndex: 900,
    backgroundColor: COLORS.bgApp,
    justifyContent: 'flex-end',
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
  roleScreenOverlay: {
    zIndex: 900,
    backgroundColor: COLORS.bgApp,
    justifyContent: 'space-between',
  },
  roleScreenHeader: {
    paddingHorizontal: SPACING.xl,
  },
  roleScreenTitle: {
    fontSize: 30,
    fontWeight: '700',
    lineHeight: 38,
    letterSpacing: -0.5,
    color: COLORS.textPrimary,
  },
  roleScreenSubtitle: {
    marginTop: SPACING.sm,
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  roleScroll: {
    flex: 1,
  },
  roleGridContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.lg,
  },
  roleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  roleGridItem: {
    width: '48%',
    flexGrow: 1,
  },
  roleGridCard: {
    ...SQUIRCLE,
    width: '100%',
    aspectRatio: 0.94,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    justifyContent: 'flex-end',
  },
  roleCheckBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleGridTextWrap: {
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  roleGridLabel: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 21,
    color: COLORS.textPrimary,
  },
  roleGridDesc: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 16,
    color: COLORS.textSecondary,
  },
  roleScreenFooter: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
  },
  roleContinueBtn: {
    width: '100%',
    minHeight: 52,
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginBottom: 4,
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
  skipPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  roleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  roleTitleFlex: {
    flex: 1,
  },
  roleSkipBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
