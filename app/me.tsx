import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { AlertCircle, ChevronRight, Copy, Gem, Pencil } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { AdminPublishTemplateSheet } from '@/components/me/AdminPublishTemplateSheet';
import { DisplayNameEditSheet } from '@/components/me/DisplayNameEditSheet';
import {
  LanguagePickerSheet,
  ThemeAccentPickerSheet,
} from '@/components/me/MePreferenceSheets';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { getAppEdition, getDataDeletionUrl, getEditionCapabilities, type DataMode } from '@/config/env';
import {
  isGenericAppleFallbackName,
  isGenericEmailFallbackName,
  isGenericGoogleFallbackName,
  resolveAccountDisplayName,
  resolveAccountSubtitle,
  resolveCopyableAccountId,
} from '@/domain/influencer/account-profile';
import {
  countActiveAdminPublishJobs,
  shouldShowAdminPublishEntry,
} from '@/domain/influencer/admin-template-publish';
import { DEFAULT_REFERRAL_REWARD_CREDITS } from '@/domain/influencer/app-referral';
import { getEditionIcpFiling, hasAvailableAppUpdate } from '@/domain/influencer/app-update';
import { isGenericWeChatFallbackName } from '@/domain/influencer/auth-gate';
import { localizeIdentityName } from '@/domain/influencer/mock-catalog-en';
import { getThemeAccentLabel } from '@/domain/influencer/theme-accent';
import { useLocale, useT } from '@/i18n';
import { copyTextToClipboard } from '@/services/share/template-share-service';
import { openWebUrl } from '@/services/web/web-storage';
import { useAdminPublishStore } from '@/stores/admin-publish-store';
import { useAppUpdateStore } from '@/stores/app-update-store';
import { useAuthStore } from '@/stores/auth-store';
import { useLocaleStore } from '@/stores/locale-store';
import { useReferralStore } from '@/stores/referral-store';
import { useThemeStore } from '@/stores/theme-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export default function MeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const accent = useThemeAccent();
  const locale = useLocale();
  const t = useT();
  const supportsLanguageSwitch = getEditionCapabilities().supportedLocales.length > 1;
  const localePreference = useLocaleStore((s) => s.preference);
  const setLocalePreference = useLocaleStore((s) => s.setLocalePreference);
  const languageLabel =
    localePreference === 'en'
      ? t('me.languageEn')
      : localePreference === 'zh-CN'
        ? t('me.languageZhCn')
        : t('me.languageCurrentSystem');
  const accentId = useThemeStore((s) => s.accentId);
  const accentLabel = getThemeAccentLabel(accentId, locale);
  const setAccentId = useThemeStore((s) => s.setAccentId);
  const isGuest = useAuthStore((s) => s.isGuest);
  const token = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const accountUsername = useAuthStore((s) => s.accountUsername);
  const displayName = useAuthStore((s) => s.displayName);
  const emailMasked = useAuthStore((s) => s.emailMasked);
  const accountEmail = useAuthStore((s) => s.accountEmail);
  const avatarUrl = useAuthStore((s) => s.avatarUrl);
  const updateDisplayName = useAuthStore((s) => s.updateDisplayName);
  const credits = useAuthStore((s) => s.credits);
  const billingMe = useAuthStore((s) => s.billingMe);
  const activeSubscription =
    billingMe?.subscription &&
    (billingMe.subscription.status === 'active' ||
      billingMe.subscription.status === 'in_grace')
      ? billingMe.subscription
      : null;
  const formattedCredits = (() => {
    const val = isGuest ? 0 : credits;
    const rounded = Math.round(val * 100) / 100;
    return Number.isInteger(rounded)
      ? String(rounded)
      : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  })();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const canAccessAdminPublish = useAuthStore((s) => s.canAccessAdminPublish);
  const canPublishTemplates = useAuthStore((s) => s.canPublishTemplates);
  const mockAdminEnabled = useAuthStore((s) => s.mockAdminEnabled);
  const setMockAdminEnabled = useAuthStore((s) => s.setMockAdminEnabled);
  const bootstrapError = useAuthStore((s) => s.bootstrapError);
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const setDataMode = useAuthStore((s) => s.setDataMode);
  const openLoginGate = useAuthStore((s) => s.openLoginGate);
  const signOut = useAuthStore((s) => s.signOut);
  const resetMockCredits = useAuthStore((s) => s.resetMockCredits);

  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const hasAvailableUpdate = useAppUpdateStore((s) => hasAvailableAppUpdate(s.evaluation));
  const referralOptions = useReferralStore((s) => s.optionsCapability);
  const referralSummary = useReferralStore((s) => s.summary);
  const activePublishCount = useAdminPublishStore((s) => countActiveAdminPublishJobs(s.jobs));
  const showReferralEntry =
    dataMode === 'mock'
      ? (referralSummary?.enabled ?? true)
      : Boolean(referralOptions?.enabled || referralSummary?.enabled);
  const referralRewardCredits = Math.max(
    0,
    Math.round(
      referralSummary?.campaign?.inviter_reward_credits ??
        referralOptions?.inviter_reward_credits ??
        DEFAULT_REFERRAL_REWARD_CREDITS,
    ),
  );
  const ensurePublishScope = useAdminPublishStore((s) => s.ensureScope);
  const syncPublishJobs = useAdminPublishStore((s) => s.syncJobs);

  const [devPanelOpen, setDevPanelOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false);
  const [editNameSheetOpen, setEditNameSheetOpen] = useState(false);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [prevAvatarUrl, setPrevAvatarUrl] = useState(avatarUrl);
  const [prevFocused, setPrevFocused] = useState(focused);
  const [retryingAccount, setRetryingAccount] = useState(false);
  const [deleteSheetOpen, setDeleteSheetOpen] = useState(false);
  const [publishSheetOpen, setPublishSheetOpen] = useState(false);
  const tapCountRef = useRef(0);
  const tapResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const appEdition = getAppEdition();
  const isGlobalEdition = appEdition === 'global';
  const icpFiling = getEditionIcpFiling(appEdition);
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const openExternalUrl = (url: string) => {
    if (Platform.OS === 'web') {
      if (!openWebUrl(url) && typeof window !== 'undefined') {
        window.location.assign(url);
      }
      return;
    }
    void WebBrowser.openBrowserAsync(url);
  };
  const defaultIdentity =
    identities.find((x) => x.id === defaultIdentityId) ?? identities[0] ?? null;
  const showAdminPublishEntry = shouldShowAdminPublishEntry({
    dataMode,
    isGuest,
    isAdmin,
    canAccessAdminPublish,
    mockAdminEnabled,
  });
  const copyableAccountId = resolveCopyableAccountId({ isGuest, accountUsername });
  const defaultIdentityName = defaultIdentity
    ? localizeIdentityName(defaultIdentity.id, defaultIdentity.name, locale)
    : null;
  const accountSubtitle = resolveAccountSubtitle({
    isGuest,
    accountId: copyableAccountId,
    defaultIdentityName,
    labels: {
      accountId: (id) => t('me.accountIdLine', { id }),
      defaultIdentity: (name) => t('me.defaultIdentity', { name }),
      identitiesHint: t('me.identitiesHint'),
    },
  });

  if (prevAvatarUrl !== avatarUrl) {
    setPrevAvatarUrl(avatarUrl);
    if (avatarLoadFailed) {
      setAvatarLoadFailed(false);
    }
  }

  if (prevFocused !== focused) {
    setPrevFocused(focused);
    if (!focused && (themePickerOpen || languagePickerOpen)) {
      setThemePickerOpen(false);
      setLanguagePickerOpen(false);
    }
    if (!focused && editNameSheetOpen) {
      setEditNameSheetOpen(false);
    }
  }

  if (!showAdminPublishEntry && publishSheetOpen) {
    setPublishSheetOpen(false);
  }

  useEffect(() => {
    ensurePublishScope();
    if (focused && dataMode === 'live' && !isGuest) {
      void refreshProfile();
      if (token && !useReferralStore.getState().summary && !useReferralStore.getState().loading) {
        void useReferralStore
          .getState()
          .refreshReferral({ dataMode, token, isGuest, accountKey });
      }
      if (isAdmin && canAccessAdminPublish && canPublishTemplates) {
        void syncPublishJobs();
      }
    }
  }, [
    focused,
    dataMode,
    isGuest,
    token,
    accountKey,
    isAdmin,
    canAccessAdminPublish,
    canPublishTemplates,
    refreshProfile,
    ensurePublishScope,
    syncPublishJobs,
  ]);

  useEffect(() => {
    return () => {
      if (tapResetTimerRef.current) {
        clearTimeout(tapResetTimerRef.current);
      }
    };
  }, []);

  const handleRetryAccount = async () => {
    if (retryingAccount) return;
    setRetryingAccount(true);
    try {
      await bootstrap();
      const nextAuth = useAuthStore.getState();
      if (
        nextAuth.dataMode === 'live' &&
        !nextAuth.isGuest &&
        !nextAuth.bootstrapError &&
        nextAuth.token
      ) {
        const wb = useWorkbenchStore.getState();
        void Promise.all([wb.refreshLivePricing(), wb.syncLiveTasks({ fresh: true })]);
      }
    } finally {
      setRetryingAccount(false);
    }
  };

  const handleVersionTap = () => {
    tapCountRef.current += 1;
    if (tapResetTimerRef.current) {
      clearTimeout(tapResetTimerRef.current);
    }
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      setDevPanelOpen((v) => !v);
      return;
    }
    tapResetTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 3000);
  };

  const displayAccountName = resolveAccountDisplayName({
    isGuest,
    displayName,
    accountUsername,
    emailMasked,
    rawEmail: accountEmail,
    labels: {
      guest: t('me.guest'),
      accountFallback: t('me.accountFallback'),
      wechatUserFallback: t('me.wechatUserFallback'),
      appleUserFallback: t('me.appleUserFallback'),
      googleUserFallback: t('me.googleUserFallback'),
    },
  });
  const editableInitialName =
    displayName.trim() &&
    !isGenericWeChatFallbackName(displayName) &&
    !isGenericAppleFallbackName(displayName) &&
    !isGenericGoogleFallbackName(displayName) &&
    !isGenericEmailFallbackName(displayName)
      ? displayName.trim()
      : '';
  const usingRemoteAvatar = !isGuest && Boolean(avatarUrl) && !avatarLoadFailed;
  const avatarSource = usingRemoteAvatar && avatarUrl
    ? { uri: avatarUrl }
    : (defaultIdentity?.previewAsset ?? MEDIA_ASSETS.starmiroHomeKnit);

  const handleCopyAccountId = async () => {
    if (!copyableAccountId) return;
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => {});
    }
    const result = await copyTextToClipboard(copyableAccountId);
    if (result.ok) {
      useToastStore.getState().show(t('me.accountIdCopied'), 'success');
    } else {
      useToastStore.getState().show(t('workPreview.copyUnsupported'), 'error');
    }
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title={t('me.title')}
        leftKind="back"
        fallbackHref="/"
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom + 16, 28) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.accountCard}>
          <View style={styles.accountLeft}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('me.myIdentities')}
              onPress={() => router.push('/identities')}
              style={({ pressed }) => [styles.avatarPress, pressed && styles.pressed]}
            >
              <View style={styles.avatar}>
                <Image
                  source={avatarSource}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition="top"
                  cachePolicy="disk"
                  enforceEarlyResizing
                  onError={() => {
                    if (usingRemoteAvatar) {
                      setAvatarLoadFailed(true);
                    }
                  }}
                />
                <View
                  pointerEvents="none"
                  style={[StyleSheet.absoluteFill, styles.avatarRing, { borderColor: accent.primary }]}
                />
              </View>
            </Pressable>
            <View style={styles.accountMetaRow}>
              {copyableAccountId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('me.copyAccountIdA11y', { id: copyableAccountId })}
                  onPress={() => {
                    void handleCopyAccountId();
                  }}
                  style={({ pressed }) => [styles.accountCopyTarget, pressed && styles.pressed]}
                >
                  <View style={styles.accountNameRow}>
                    <Text style={styles.accountName} numberOfLines={1}>
                      {displayAccountName}
                    </Text>
                    <Copy size={13} color={COLORS.textMuted} strokeWidth={2} />
                  </View>
                  <Text style={styles.accountSub} numberOfLines={1}>
                    {accountSubtitle}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.accountCopyTarget}>
                  <View style={styles.accountNameRow}>
                    <Text style={styles.accountName} numberOfLines={1}>
                      {displayAccountName}
                    </Text>
                  </View>
                  <Text style={styles.accountSub} numberOfLines={1}>
                    {accountSubtitle}
                  </Text>
                </View>
              )}
              {!isGuest ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('me.editDisplayNameA11y')}
                  onPress={() => {
                    setThemePickerOpen(false);
                    setLanguagePickerOpen(false);
                    setEditNameSheetOpen(true);
                  }}
                  style={({ pressed }) => [styles.editNameHit, pressed && styles.pressed]}
                >
                  <View style={styles.editNamePill}>
                    <Pencil size={14} color={COLORS.textSecondary} strokeWidth={2} />
                  </View>
                </Pressable>
              ) : null}
            </View>
          </View>
          <InkButton
            label={isGuest ? t('me.signIn') : dataMode === 'mock' ? t('me.resetCredits') : t('me.signOut')}
            variant="secondary"
            onPress={() => {
              if (isGuest) openLoginGate('account');
              else if (dataMode === 'mock') resetMockCredits();
              else void signOut();
            }}
            style={{ paddingHorizontal: 14 }}
          />
        </View>

        {dataMode === 'live' && !isGuest && bootstrapError ? (
          <View style={styles.errorBanner}>
            <View style={styles.errorLeft}>
              <AlertCircle size={16} color={COLORS.error} />
              <Text style={styles.errorText} numberOfLines={2}>
                {bootstrapError}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('me.retryConnectA11y')}
              disabled={retryingAccount}
              onPress={() => void handleRetryAccount()}
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
            >
              <Text style={[styles.retryText, { color: accent.primary }]}>
                {retryingAccount ? t('me.connecting') : t('common.retry')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.walletCard}>
          <View style={styles.walletLabelRow}>
            <Text style={styles.walletLabel}>{t('currency.balanceLabel')}</Text>
            {activeSubscription ? (
              <Text style={[styles.subBadgeText, { color: accent.primary }]}>
                {t('me.subscriptionActive')}
              </Text>
            ) : null}
          </View>
          <View style={styles.walletValueRow}>
            <Gem size={24} color={accent.primary} />
            <Text style={styles.walletNum}>{formattedCredits}</Text>
          </View>
          <InkButton
            label={t('currency.topUp')}
            onPress={() => router.push('/recharge')}
          />
        </View>

        <View style={styles.groupedNavCard}>
          {showReferralEntry ? (
            <>
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('me.inviteA11y', { credits: referralRewardCredits })}
                haptic
                pressScale={0.985}
                onPress={() => router.push('/invite')}
                style={styles.groupedNavRow}
                pressedStyle={styles.groupedNavRowPressed}
              >
                <Text style={styles.rowTitle}>{t('me.inviteFriends')}</Text>
                <View style={styles.navRight}>
                  <Text style={[styles.publishActiveText, { color: accent.primary }]}>
                    {t('me.inviteRewardShort', { credits: referralRewardCredits })}
                  </Text>
                  <ChevronRight size={16} color={COLORS.textMuted} />
                </View>
              </SpringPressable>

              <View style={styles.groupedDivider} />
            </>
          ) : null}

          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('me.myIdentities')}
            haptic
            pressScale={0.985}
            onPress={() => router.push('/identities')}
            style={styles.groupedNavRow}
            pressedStyle={styles.groupedNavRowPressed}
          >
            <Text style={styles.rowTitle}>{t('me.myIdentities')}</Text>
            <ChevronRight size={16} color={COLORS.textMuted} />
          </SpringPressable>

          <View style={styles.groupedDivider} />

          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('me.myWorks')}
            haptic
            pressScale={0.985}
            onPress={() => router.push('/works')}
            style={styles.groupedNavRow}
            pressedStyle={styles.groupedNavRowPressed}
          >
            <Text style={styles.rowTitle}>{t('me.myWorks')}</Text>
            <ChevronRight size={16} color={COLORS.textMuted} />
          </SpringPressable>

          {showAdminPublishEntry ? (
            <>
              <View style={styles.groupedDivider} />
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={
                  activePublishCount > 0
                    ? t('me.publishA11yActive', { count: activePublishCount })
                    : t('me.publishTemplate')
                }
                haptic
                pressScale={0.985}
                onPress={() => setPublishSheetOpen(true)}
                style={styles.groupedNavRow}
                pressedStyle={styles.groupedNavRowPressed}
              >
                <Text style={styles.rowTitle}>{t('me.publishTemplate')}</Text>
                <View style={styles.navRight}>
                  {activePublishCount > 0 ? (
                    <Text style={[styles.publishActiveText, { color: accent.primary }]}>
                      {t('me.publishActive', { count: activePublishCount })}
                    </Text>
                  ) : null}
                  <ChevronRight size={16} color={COLORS.textMuted} />
                </View>
              </SpringPressable>
            </>
          ) : null}

          <View style={styles.groupedDivider} />

          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('me.themeAccentA11y', { label: accentLabel })}
            haptic
            pressScale={0.985}
            onPress={() => {
              setLanguagePickerOpen(false);
              setThemePickerOpen(true);
            }}
            style={styles.groupedNavRow}
            pressedStyle={styles.groupedNavRowPressed}
          >
            <Text style={styles.rowTitle}>{t('me.themeAccent')}</Text>
            <View style={styles.navRight}>
              <View
                style={[
                  styles.themePreviewDot,
                  { backgroundColor: accent.swatch },
                ]}
              />
              <Text style={styles.themeCurrentLabel} numberOfLines={1}>
                {accentLabel}
              </Text>
              <ChevronRight size={16} color={COLORS.textMuted} />
            </View>
          </SpringPressable>

          {supportsLanguageSwitch ? (
            <>
              <View style={styles.groupedDivider} />

              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('me.languageA11y', { label: languageLabel })}
                haptic
                pressScale={0.985}
                onPress={() => {
                  setThemePickerOpen(false);
                  setLanguagePickerOpen(true);
                }}
                style={styles.groupedNavRow}
                pressedStyle={styles.groupedNavRowPressed}
              >
                <Text style={styles.rowTitle}>{t('me.language')}</Text>
                <View style={styles.navRight}>
                  <Text style={styles.themeCurrentLabel} numberOfLines={1}>
                    {languageLabel}
                  </Text>
                  <ChevronRight size={16} color={COLORS.textMuted} />
                </View>
              </SpringPressable>
            </>
          ) : null}

          <View style={styles.groupedDivider} />

          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={hasAvailableUpdate ? t('me.aboutHasUpdate') : t('me.about')}
            haptic
            pressScale={0.985}
            onPress={() => router.push('/about')}
            style={styles.groupedNavRow}
            pressedStyle={styles.groupedNavRowPressed}
          >
            <Text style={styles.rowTitle}>{t('me.about')}</Text>
            <View style={styles.navRight}>
              {hasAvailableUpdate ? (
                <View style={[styles.updateDot, { backgroundColor: accent.primary }]} />
              ) : null}
              <ChevronRight size={16} color={COLORS.textMuted} />
            </View>
          </SpringPressable>

          {dataMode === 'live' && !isGuest ? (
            <>
              <View style={styles.groupedDivider} />
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('me.deleteAccount')}
                haptic
                pressScale={0.985}
                onPress={() => setDeleteSheetOpen(true)}
                style={styles.groupedNavRow}
                pressedStyle={styles.groupedNavRowPressed}
              >
                <Text style={[styles.rowTitle, { color: COLORS.error }]}>{t('me.deleteAccount')}</Text>
                <ChevronRight size={16} color={COLORS.textMuted} />
              </SpringPressable>
            </>
          ) : null}
        </View>

        {devPanelOpen ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.rowTitle}>{t('me.devDebug')}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('me.collapseDevA11y')}
                onPress={() => setDevPanelOpen(false)}
                style={({ pressed }) => [styles.collapseBtn, pressed && styles.pressed]}
              >
                <Text style={styles.collapseText}>{t('me.collapse')}</Text>
              </Pressable>
            </View>
            <Text style={styles.devSubLabel}>{t('me.dataMode')}</Text>
            <SegmentedTrack<DataMode>
              value={dataMode}
              onChange={setDataMode}
              options={[
                { value: 'mock', label: t('me.dataModeMock') },
                { value: 'live', label: t('me.dataModeLive') },
              ]}
            />
            {dataMode === 'mock' ? (
              <>
                <Text style={styles.devSubLabel}>{t('me.mockAdmin')}</Text>
                <SegmentedTrack<'off' | 'on'>
                  value={mockAdminEnabled ? 'on' : 'off'}
                  onChange={(val) => setMockAdminEnabled(val === 'on')}
                  options={[
                    { value: 'off', label: t('common.off') },
                    { value: 'on', label: t('common.on') },
                  ]}
                />
              </>
            ) : null}
          </View>
        ) : null}

        <View style={styles.footerGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('me.versionInfoA11y')}
            onPress={handleVersionTap}
            onLongPress={
              typeof __DEV__ !== 'undefined' && __DEV__
                ? () => setDevPanelOpen((v) => !v)
                : undefined
            }
            style={styles.versionFoot}
          >
            <Text style={styles.versionText}>{`${isGlobalEdition ? t('brand.name.global') : t('brand.name.cn')} ${appVersion}`}</Text>
          </Pressable>
          {icpFiling ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t('about.icpFilingA11y', { number: icpFiling.number })}
              onPress={() => openExternalUrl(icpFiling.url)}
              style={({ pressed }) => [styles.icpFoot, pressed && styles.pressed]}
            >
              <Text style={styles.icpFootText}>{icpFiling.number}</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <AdminPublishTemplateSheet
        visible={showAdminPublishEntry && publishSheetOpen}
        onClose={() => setPublishSheetOpen(false)}
      />

      <DisplayNameEditSheet
        visible={editNameSheetOpen}
        currentName={editableInitialName}
        onSubmit={updateDisplayName}
        onClose={() => setEditNameSheetOpen(false)}
      />

      <ThemeAccentPickerSheet
        visible={themePickerOpen}
        value={accentId}
        onSelect={setAccentId}
        onClose={() => setThemePickerOpen(false)}
      />

      {supportsLanguageSwitch ? (
        <LanguagePickerSheet
          visible={languagePickerOpen}
          value={localePreference}
          onSelect={setLocalePreference}
          onClose={() => setLanguagePickerOpen(false)}
        />
      ) : null}

      <BottomSheetModal
        presentation="overlay"
        visible={deleteSheetOpen}
        title={t('me.deleteAccount')}
        onClose={() => setDeleteSheetOpen(false)}
        footer={
          <View style={styles.deleteFooter}>
            <InkButton
              label={t('common.cancel')}
              variant="secondary"
              onPress={() => setDeleteSheetOpen(false)}
              style={{ flex: 1 }}
            />
            <InkButton
              label={t('me.deleteAccountOpenWeb')}
              onPress={() => {
                setDeleteSheetOpen(false);
                openExternalUrl(getDataDeletionUrl());
              }}
              style={{ flex: 1 }}
            />
          </View>
        }
      >
        <View style={styles.deleteBody}>
          <Text style={styles.deleteText}>{t('me.deleteAccountBody')}</Text>
          <Text style={styles.deleteHint}>{t('me.deleteAccountAppleHint')}</Text>
        </View>
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: SPACING.lg,
    gap: 14,
    paddingBottom: 28,
  },
  accountCard: {
    ...SQUIRCLE,
    padding: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  accountLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarPress: {
    borderRadius: RADII.pill,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: RADII.pill,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
  },
  avatarRing: {
    borderRadius: RADII.pill,
    borderWidth: 1.5,
  },
  accountMetaRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  accountCopyTarget: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
  },
  accountNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  accountName: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  accountSub: {
    ...TYPOGRAPHY.micro,
    fontWeight: '400',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  editNameHit: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editNamePill: {
    width: 32,
    height: 32,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletCard: {
    ...SQUIRCLE,
    padding: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    gap: 12,
  },
  walletLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  walletLabel: {
    ...TYPOGRAPHY.caption,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  subBadgeText: {
    ...TYPOGRAPHY.micro,
    fontWeight: '600',
  },
  walletValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  walletNum: {
    ...TYPOGRAPHY.displayKpi,
    color: COLORS.textPrimary,
  },
  themePreviewDot: {
    width: 10,
    height: 10,
    borderRadius: RADII.pill,
  },
  themeCurrentLabel: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  card: {
    ...SQUIRCLE,
    padding: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    gap: 10,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowTitle: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
  },
  groupedNavCard: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    overflow: 'hidden',
  },
  groupedNavRow: {
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  groupedNavRowPressed: {
    backgroundColor: COLORS.surfaceElevated,
  },
  groupedDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
    backgroundColor: COLORS.borderLight,
  },
  navRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  updateDot: {
    width: 7,
    height: 7,
    borderRadius: RADII.pill,
  },
  publishActiveText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  errorBanner: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: RADII.card,
    backgroundColor: COLORS.errorBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  errorLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textPrimary,
  },
  retryBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  collapseBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  collapseText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  devSubLabel: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  footerGroup: {
    alignItems: 'center',
    marginTop: 4,
  },
  versionFoot: {
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  versionText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  icpFoot: {
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  icpFootText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  deleteBody: {
    gap: 10,
    paddingBottom: 6,
  },
  deleteText: {
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.textPrimary,
  },
  deleteHint: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  deleteFooter: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
