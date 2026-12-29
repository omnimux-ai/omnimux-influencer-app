import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import {
  buildTemplateRefVideo,
  formatTemplateDurationSec,
} from '@/domain/influencer/explore-adapter';
import { localizeIdentityName, localizeTemplateTitle } from '@/domain/influencer/mock-catalog-en';
import { getTemplateFramingLabel } from '@/domain/influencer/recommendation-taxonomy';
import { selectOnboardingAhaTemplates } from '@/domain/influencer/user-preferences';
import { useLocale, useT } from '@/i18n';
import { VIDEO_REF_TEMPLATES } from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE } from '@/theme/tokens';

export function OnboardingPortraitReadySheet() {
  const onboardingReadyIdentityId = useWorkbenchStore((s) => s.onboardingReadyIdentityId);
  if (!onboardingReadyIdentityId) {
    return null;
  }
  return (
    <OnboardingPortraitReadySheetContent
      onboardingReadyIdentityId={onboardingReadyIdentityId}
    />
  );
}

function OnboardingPortraitReadySheetContent({
  onboardingReadyIdentityId,
}: {
  onboardingReadyIdentityId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useT();
  const locale = useLocale();
  const dataMode = useAuthStore((s) => s.dataMode);
  const loginGateOpen = useAuthStore((s) => s.loginGateOpen);
  const paywallOpen = useAuthStore((s) => s.paywallOpen);

  const dismissOnboardingReadySheet = useWorkbenchStore((s) => s.dismissOnboardingReadySheet);
  const identities = useWorkbenchStore((s) => s.identities);
  const userPreferences = useWorkbenchStore((s) => s.userPreferences);
  const liveExploreTemplates = useWorkbenchStore((s) => s.liveExploreTemplates);
  const loadingExplore = useWorkbenchStore((s) => s.loadingExplore);
  const loadExploreFeed = useWorkbenchStore((s) => s.loadExploreFeed);
  const dislikedTemplateIds = useWorkbenchStore((s) => s.dislikedTemplateIds);
  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);

  const readyIdentity = onboardingReadyIdentityId
    ? identities.find((item) => item.id === onboardingReadyIdentityId) ?? null
    : null;

  const visible =
    Boolean(readyIdentity) &&
    !loginGateOpen &&
    !paywallOpen &&
    pathname === '/';

  useEffect(() => {
    if (!visible || dataMode !== 'live' || liveExploreTemplates.length > 0 || loadingExplore) {
      return;
    }
    void loadExploreFeed({ category: 'recommended', refresh: false });
  }, [dataMode, liveExploreTemplates.length, loadExploreFeed, loadingExplore, visible]);

  const ahaPicks = useMemo(() => {
    const pool = dataMode === 'live' ? liveExploreTemplates : VIDEO_REF_TEMPLATES;
    return selectOnboardingAhaTemplates(pool, {
      preferences: userPreferences,
      dislikedTemplateIds,
    });
  }, [dataMode, liveExploreTemplates, userPreferences, dislikedTemplateIds]);

  if (!visible || !readyIdentity) {
    return null;
  }

  const framingLabel = userPreferences?.detectedFraming
    ? getTemplateFramingLabel(userPreferences.detectedFraming, locale)
    : null;
  const fitCount = ahaPicks.filter((pick) => pick.kind === 'fit').length;
  const contrastCount = ahaPicks.filter((pick) => pick.kind === 'contrast').length;
  const sectionCaption =
    fitCount > 0 && contrastCount > 0
      ? t('onboarding.readyFitContrast', { fit: fitCount, contrast: contrastCount })
      : t('onboarding.readyCount', { count: ahaPicks.length });

  const handleCloseToHome = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    dismissOnboardingReadySheet();
    if (pathname !== '/') {
      router.dismissTo('/');
    }
  };

  const handleSelectTemplate = (template: (typeof ahaPicks)[number]['template']) => {
    void Haptics.selectionAsync().catch(() => undefined);
    const refVideo = buildTemplateRefVideo(template, dataMode);
    if (!refVideo) {
      useToastStore.getState().show(t('onboarding.readyTemplateUnavailable'), 'info');
      return;
    }
    dismissOnboardingReadySheet();
    prepareRemake({
      identityId: readyIdentity.id,
      video: refVideo,
    });
    router.push('/remake');
  };

  return (
    <BottomSheetModal
      visible={visible}
      title={t('onboarding.readyTitle')}
      presentation="overlay"
      sheetSize="tall"
      onClose={handleCloseToHome}
      footer={
        <View style={styles.footerStack}>
          <Text style={styles.footerNote}>{t('onboarding.readyFooterNote')}</Text>
          <InkButton
            label={t('onboarding.readyBrowseAll')}
            style={styles.fullWidthBtn}
            onPress={handleCloseToHome}
          />
        </View>
      }
    >
      <View style={styles.body}>
        <View style={styles.identityCard}>
          <View style={styles.identityThumb}>
            <Image
              source={
                typeof readyIdentity.previewAsset === 'string'
                  ? { uri: readyIdentity.previewAsset }
                  : readyIdentity.previewAsset
              }
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              contentPosition="top"
              cachePolicy="disk"
              enforceEarlyResizing
            />
          </View>
          <View style={styles.identityMeta}>
            <Text style={styles.identityName} numberOfLines={1}>
              {localizeIdentityName(readyIdentity.id, readyIdentity.name, locale)}
            </Text>
            <Text style={styles.identityHint}>{t('onboarding.readyIdentityHint')}</Text>
            {framingLabel ? (
              <Text style={styles.identitySub}>
                {t('onboarding.readyFraming', { framing: framingLabel })}
              </Text>
            ) : null}
          </View>
        </View>

        {ahaPicks.length > 0 ? (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{t('onboarding.readySectionTitle')}</Text>
              <Text style={styles.sectionCaption}>{sectionCaption}</Text>
            </View>

            <View style={styles.grid}>
              {ahaPicks.map(({ template, kind }) => {
                const kindLabel =
                  kind === 'fit' ? t('onboarding.kindFit') : t('onboarding.kindContrast');
                const durationLabel = formatTemplateDurationSec(template.duration);
                const localizedTitle = localizeTemplateTitle(template.id, template.title, locale);
                return (
                  <Pressable
                    key={template.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${localizedTitle} ${kindLabel}`}
                    onPress={() => handleSelectTemplate(template)}
                    style={({ pressed }) => [styles.card, pressed && styles.pressed]}
                  >
                    <View style={styles.coverFrame}>
                      <Image
                        source={
                          typeof template.coverAsset === 'string'
                            ? { uri: template.coverAsset }
                            : template.coverAsset
                        }
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        contentPosition="top"
                        cachePolicy="disk"
                        enforceEarlyResizing
                      />
                    </View>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {localizedTitle}
                    </Text>
                    <Text style={styles.cardMeta}>
                      {durationLabel ? `${kindLabel} ${durationLabel}` : kindLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : loadingExplore ? (
          <View style={styles.sectionHeader}>
            <ActivityIndicator size="small" color={COLORS.textSecondary} />
            <Text style={styles.emptyHint}>{t('onboarding.readyLoadingTemplates')}</Text>
          </View>
        ) : (
          <Text style={styles.emptyHint}>{t('onboarding.readyEmptyTemplates')}</Text>
        )}
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 10,
  },
  identityCard: {
    ...SQUIRCLE,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: 10,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
  },
  identityThumb: {
    ...SQUIRCLE,
    width: 52,
    aspectRatio: 52 / 64,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceStudioGrey,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  identityMeta: {
    flex: 1,
    gap: 2,
  },
  identityName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  identityHint: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  identitySub: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  sectionCaption: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  emptyHint: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingVertical: SPACING.xl,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  card: {
    width: '48%',
    flexGrow: 1,
    gap: 4,
  },
  coverFrame: {
    ...SQUIRCLE,
    width: '100%',
    aspectRatio: 11 / 10,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  cardMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  footerStack: {
    flex: 1,
    gap: 8,
  },
  footerNote: {
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 16,
  },
  fullWidthBtn: {
    width: '100%',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
