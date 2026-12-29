import { useIsFocused } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Gem, RefreshCw } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Line, Polygon } from 'react-native-svg';
import {
  SubscriptionPaywallSheet,
  type BillingTab,
} from '@/components/billing/SubscriptionPaywallSheet';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useSafeBack } from '@/components/ui/useSafeBack';
import { getAppEdition, getDefaultCurrency, getPrivacyPolicyUrl, getTermsOfUseUrl } from '@/config/env';
import {
  collectCatalogAppleProductIds,
  formatShortResetDate,
  getDefaultAppBillingCatalog,
  isNewUserWeeklyEligible,
  partitionSubscriptionCatalog,
  resolveConsistentStorePrices,
  resolveProductPrimaryButtonLabel,
  selectRecommendedPlanSku,
  shouldUseTierSplitBillingTabs,
  type AppBillingProduct,
} from '@/domain/influencer/app-billing';
import { requiresLoginForAction } from '@/domain/influencer/auth-gate';
import { useLocale, useT } from '@/i18n';
import { useBillingCatalogQuery } from '@/services/api/queries';
import { openWebUrl } from '@/services/web/web-storage';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

function formatCreditsValue(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

async function openExternalLegalUrl(url: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (!openWebUrl(url) && typeof window !== 'undefined') {
      window.location.assign(url);
    }
    return;
  }
  await WebBrowser.openBrowserAsync(url);
}

export default function RechargeScreen() {
  const insets = useSafeAreaInsets();
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const fallbackCurrency = getDefaultCurrency();
  const goBack = useSafeBack('/');
  const focused = useIsFocused();
  const isGuest = useAuthStore((s) => s.isGuest);
  const credits = useAuthStore((s) => s.credits);
  const dataMode = useAuthStore((s) => s.dataMode);
  const billingCatalog = useAuthStore((s) => s.billingCatalog);
  const billingMe = useAuthStore((s) => s.billingMe);
  const billingBusy = useAuthStore((s) => s.billingBusy);
  const billingError = useAuthStore((s) => s.billingError);
  const storeKitPrices = useAuthStore((s) => s.storeKitPrices);
  const storeKitPricesStatus = useAuthStore((s) => s.storeKitPricesStatus);
  const openLoginGate = useAuthStore((s) => s.openLoginGate);
  const purchaseProduct = useAuthStore((s) => s.purchaseProduct);
  const restorePurchases = useAuthStore((s) => s.restorePurchases);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const syncStoreKitPrices = useAuthStore((s) => s.syncStoreKitPrices);

  const defaultCatalog = getDefaultAppBillingCatalog(getAppEdition());
  const billingCatalogQuery = useBillingCatalogQuery({
    enabled: focused && dataMode === 'live' && !isGuest && !billingCatalog,
  });
  const catalog = billingCatalog ?? billingCatalogQuery.data ?? defaultCatalog;
  const effectiveStorePrices = dataMode === 'live' ? storeKitPrices : null;
  const subscriptions = catalog.subscriptions;
  const addonPacks = catalog.addon_packs;

  const partitioned = useMemo(
    () => partitionSubscriptionCatalog(subscriptions, billingMe),
    [billingMe, subscriptions],
  );
  const tierSplitMode = useMemo(
    () => shouldUseTierSplitBillingTabs(subscriptions, billingMe),
    [billingMe, subscriptions],
  );

  const [tab, setTab] = useState<BillingTab>(() => {
    if (shouldUseTierSplitBillingTabs(subscriptions, billingMe)) {
      return billingMe?.subscription?.sku_code?.startsWith('starmiro_daily_')
        ? 'studio'
        : 'creator';
    }
    return 'subscription';
  });
  const [selectedSku, setSelectedSku] = useState<string>(() =>
    selectRecommendedPlanSku(subscriptions, billingMe?.subscription?.sku_code, billingMe),
  );
  const [refreshingBalance, setRefreshingBalance] = useState(false);

  const effectiveTab: BillingTab =
    tab === 'addon_pack'
      ? 'addon_pack'
      : tierSplitMode
        ? tab === 'studio' || tab === 'creator'
          ? tab
          : billingMe?.subscription?.sku_code?.startsWith('starmiro_daily_')
            ? 'studio'
            : 'creator'
        : 'subscription';

  const productIdsKey = useMemo(
    () => collectCatalogAppleProductIds(catalog).join('|'),
    [catalog],
  );

  useEffect(() => {
    if (focused && dataMode === 'live' && !isGuest) {
      void refreshProfile();
    }
  }, [focused, dataMode, isGuest, refreshProfile]);

  useEffect(() => {
    if (focused && dataMode === 'live' && productIdsKey) {
      void syncStoreKitPrices(useAuthStore.getState().billingCatalog ?? defaultCatalog);
    }
  }, [focused, dataMode, productIdsKey, syncStoreKitPrices, defaultCatalog]);

  const creatorPlans = useMemo(
    () => partitioned.tiers.find((tier) => tier.id === 'weekly')?.plans ?? [],
    [partitioned.tiers],
  );
  const studioPlans = useMemo(
    () => partitioned.tiers.find((tier) => tier.id === 'daily')?.plans ?? [],
    [partitioned.tiers],
  );
  const currentList: AppBillingProduct[] =
    effectiveTab === 'addon_pack'
      ? addonPacks
      : effectiveTab === 'creator'
        ? creatorPlans
        : effectiveTab === 'studio'
          ? studioPlans
          : subscriptions;
  const activeProduct = useMemo(() => {
    const matched = currentList.find((p) => p.sku_code === selectedSku);
    if (
      matched &&
      (effectiveTab === 'addon_pack' || isNewUserWeeklyEligible(matched, billingMe))
    ) {
      return matched;
    }
    if (effectiveTab !== 'addon_pack') {
      const eligibleSubs = currentList.filter((p) => isNewUserWeeklyEligible(p, billingMe));
      const recSku = selectRecommendedPlanSku(
        currentList,
        billingMe?.subscription?.sku_code,
        billingMe,
      );
      return eligibleSubs.find((p) => p.sku_code === recSku) ?? eligibleSubs[0] ?? null;
    }
    return currentList[0] ?? null;
  }, [billingMe, currentList, effectiveTab, selectedSku]);

  const activeSubscriptionProduct = useMemo(() => {
    const sku = billingMe?.subscription?.sku_code;
    if (!sku) return null;
    return subscriptions.find((s) => s.sku_code === sku) ?? null;
  }, [billingMe?.subscription?.sku_code, subscriptions]);

  const handleTabChange = (nextTab: BillingTab) => {
    setTab(nextTab);
    if (nextTab === 'addon_pack') {
      const hasMatch = addonPacks.some((p) => p.sku_code === selectedSku);
      if (!hasMatch && addonPacks[0]) {
        setSelectedSku(addonPacks[0].sku_code);
      }
      return;
    }
    const targetList =
      nextTab === 'creator'
        ? creatorPlans
        : nextTab === 'studio'
          ? studioPlans
          : subscriptions;
    const matched = targetList.find((p) => p.sku_code === selectedSku);
    if (!matched || !isNewUserWeeklyEligible(matched, billingMe)) {
      const recSku = selectRecommendedPlanSku(
        targetList,
        billingMe?.subscription?.sku_code,
        billingMe,
      );
      const fallback = targetList.find((p) => isNewUserWeeklyEligible(p, billingMe));
      setSelectedSku(recSku || fallback?.sku_code || '');
    }
  };

  const handleRefreshBalance = async () => {
    if (refreshingBalance || dataMode !== 'live' || isGuest) return;
    setRefreshingBalance(true);
    try {
      await Promise.all([
        refreshProfile(),
        syncStoreKitPrices(catalog, { force: true }),
      ]);
    } finally {
      setRefreshingBalance(false);
    }
  };

  const handleConfirm = async () => {
    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      openLoginGate('account');
      return;
    }
    if (!activeProduct || billingBusy) return;
    const ok = await purchaseProduct(activeProduct);
    if (ok && dataMode === 'mock') {
      goBack();
    }
  };

  const priceResolution = useMemo(
    () =>
      resolveConsistentStorePrices(
        [...subscriptions, ...addonPacks],
        effectiveStorePrices,
        fallbackCurrency,
      ),
    [addonPacks, effectiveStorePrices, fallbackCurrency, subscriptions],
  );
  const activeProductUnavailable = Boolean(
    activeProduct && priceResolution.unpricedProductSkus.has(activeProduct.sku_code),
  );
  const needsLogin = dataMode === 'live' && isGuest;
  const waitingForInitialPrices =
    dataMode === 'live' &&
    storeKitPricesStatus === 'loading' &&
    Object.keys(storeKitPrices).length === 0;
  const primaryPriceLabel =
    activeProduct && !waitingForInitialPrices && !activeProductUnavailable
      ? resolveProductPrimaryButtonLabel(
          activeProduct,
          effectiveStorePrices,
          locale,
          fallbackCurrency,
        )
      : undefined;

  const permanentTotal = billingMe
    ? billingMe.balances.permanent_credits + billingMe.balances.gateway_wallet_credits
    : 0;
  const isExpiringOnce = Boolean(
    billingMe?.subscription &&
      !billingMe.subscription.auto_renew &&
      !billingMe.subscription.next_allowance_reset_at,
  );
  const resetDateText = billingMe
    ? formatShortResetDate(
        billingMe.balances.subscription_resets_at ||
          billingMe.subscription?.current_period_end ||
          0,
        isExpiringOnce,
        locale,
      )
    : '';
  const hasActiveSubscription = Boolean(!isGuest && billingMe?.subscription);
  const showBreakdown = Boolean(!isGuest && billingMe?.enabled);

  return (
    <View style={styles.root}>
      <View pointerEvents="none" style={styles.heroGlowBackdrop}>
        <GradientScrim
          stops={[
            { offset: '0%', color: accent.primary, opacity: 0.16 },
            { offset: '55%', color: accent.primary, opacity: 0.04 },
            { offset: '100%', color: COLORS.bgApp, opacity: 0 },
          ]}
        />
      </View>

      <OverlayHeader
        title={t('billing.title')}
        leftKind="back"
        fallbackHref="/"
        rightAccessory={
          dataMode === 'live' && !isGuest ? (
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={t('billing.refreshBalanceA11y')}
              disabled={refreshingBalance}
              haptic
              onPress={() => void handleRefreshBalance()}
              style={styles.headerRefreshBtn}
            >
              {refreshingBalance ? (
                <ActivityIndicator size="small" color={COLORS.textSecondary} />
              ) : (
                <RefreshCw size={18} color={COLORS.textPrimary} strokeWidth={2} />
              )}
            </SpringPressable>
          ) : undefined
        }
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 24, 32) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.balanceHero}>
          <GradientScrim
            stops={[
              { offset: '0%', color: accent.primary, opacity: 0.14 },
              { offset: '100%', color: accent.primary, opacity: 0 },
            ]}
          />
          <View pointerEvents="none" style={styles.heroWatermark}>
            <Svg width={116} height={116} viewBox="0 0 116 116">
              <Polygon
                points="58,10 98,38 58,106 18,38"
                fill={accent.primary}
                fillOpacity={0.07}
                stroke={accent.primary}
                strokeOpacity={0.28}
                strokeWidth={1.25}
              />
              <Line
                x1={18}
                y1={38}
                x2={98}
                y2={38}
                stroke={accent.primary}
                strokeOpacity={0.22}
                strokeWidth={1}
              />
              <Line
                x1={58}
                y1={10}
                x2={42}
                y2={38}
                stroke={accent.primary}
                strokeOpacity={0.2}
                strokeWidth={1}
              />
              <Line
                x1={58}
                y1={10}
                x2={74}
                y2={38}
                stroke={accent.primary}
                strokeOpacity={0.2}
                strokeWidth={1}
              />
              <Line
                x1={42}
                y1={38}
                x2={58}
                y2={106}
                stroke={accent.primary}
                strokeOpacity={0.18}
                strokeWidth={1}
              />
              <Line
                x1={74}
                y1={38}
                x2={58}
                y2={106}
                stroke={accent.primary}
                strokeOpacity={0.18}
                strokeWidth={1}
              />
            </Svg>
          </View>

          <View style={styles.heroStatusRow}>
            <Text
              style={[
                styles.heroStatusText,
                hasActiveSubscription && { color: accent.primary },
              ]}
              numberOfLines={1}
            >
              {hasActiveSubscription
                ? activeSubscriptionProduct?.title ?? billingMe?.subscription?.sku_code ?? ''
                : t('billing.titleWithBrand')}
            </Text>
            {hasActiveSubscription && resetDateText ? (
              <Text style={styles.heroResetText} numberOfLines={1}>
                {resetDateText}
              </Text>
            ) : null}
          </View>

          <View style={styles.balanceRow}>
            <Gem size={24} color={accent.primary} strokeWidth={2} />
            <Text style={styles.balanceNum}>{isGuest ? 0 : formatCreditsValue(credits)}</Text>
            <Text style={styles.balanceUnit}>{t('currency.unit')}</Text>
          </View>

          {showBreakdown ? (
            <View style={styles.statsStrip}>
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>{t('billing.subscriptionCredits')}</Text>
                <Text style={styles.statValue}>
                  {formatCreditsValue(billingMe?.balances.subscription_credits ?? 0)}
                </Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={styles.statLabel}>{t('billing.permanentCredits')}</Text>
                <Text style={styles.statValue}>{formatCreditsValue(permanentTotal)}</Text>
              </View>
              {(billingMe?.benefits.daily_styling_1k_limit ?? 0) > 0 ? (
                <>
                  <View style={styles.statDivider} />
                  <View style={styles.statItem}>
                    <Text style={styles.statLabel}>{t('billing.dailyStyling')}</Text>
                    <Text style={[styles.statValue, { color: accent.light }]}>
                      {`${billingMe?.benefits.daily_styling_1k_remaining ?? 0}/${billingMe?.benefits.daily_styling_1k_limit ?? 0}`}
                    </Text>
                  </View>
                </>
              ) : null}
            </View>
          ) : null}
        </View>

        {waitingForInitialPrices ? (
          <Text style={styles.statusHint}>{t('billing.priceLoadingHint')}</Text>
        ) : null}

        {billingError ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{billingError}</Text>
          </View>
        ) : null}

        <SubscriptionPaywallSheet
          tab={effectiveTab}
          onTabChange={handleTabChange}
          subscriptions={subscriptions}
          addonPacks={addonPacks}
          billingMe={billingMe}
          storePrices={effectiveStorePrices}
          selectedSku={activeProduct?.sku_code ?? ''}
          onSelectSku={setSelectedSku}
          onRestorePurchases={() => void restorePurchases()}
          onOpenTerms={() => void openExternalLegalUrl(getTermsOfUseUrl())}
          onOpenPrivacy={() => void openExternalLegalUrl(getPrivacyPolicyUrl())}
          emptyContent={
            <View style={styles.emptyCatalogCard}>
              <Text style={styles.emptyCatalogText}>{t('billing.emptyCatalog')}</Text>
              <InkButton
                label={t('billing.reload')}
                variant="secondary"
                loading={refreshingBalance}
                disabled={refreshingBalance || dataMode !== 'live' || isGuest}
                onPress={() => void handleRefreshBalance()}
                style={styles.emptyCatalogBtn}
              />
            </View>
          }
          busy={billingBusy}
        />
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        <InkButton
          label={
            needsLogin
              ? t('billing.signInToSubscribe')
              : activeProduct?.product_type === 'addon_pack'
                ? t('billing.buyNow')
                : t('billing.subscribeNow')
          }
          trailingLabel={!needsLogin ? primaryPriceLabel : undefined}
          loading={billingBusy}
          disabled={
            !activeProduct ||
            billingBusy ||
            (!needsLogin && (waitingForInitialPrices || activeProductUnavailable))
          }
          onPress={() => void handleConfirm()}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  heroGlowBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 280,
  },
  headerRefreshBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 8,
    gap: 10,
  },
  balanceHero: {
    ...SQUIRCLE,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: RADII.media,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    overflow: 'hidden',
    gap: 4,
  },
  heroWatermark: {
    position: 'absolute',
    right: -14,
    top: -10,
  },
  heroStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 72,
  },
  heroStatusText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  heroResetText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  balanceNum: {
    ...TYPOGRAPHY.displayKpi,
    color: COLORS.textPrimary,
  },
  balanceUnit: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  statsStrip: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
  },
  statItem: {
    flex: 1,
    gap: 2,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
    backgroundColor: COLORS.borderLight,
    marginHorizontal: 12,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  statValue: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  emptyCatalogCard: {
    ...SQUIRCLE,
    paddingVertical: 24,
    paddingHorizontal: 18,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    alignItems: 'center',
    gap: 12,
  },
  emptyCatalogText: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  emptyCatalogBtn: {
    minWidth: 120,
  },
  statusHint: {
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 8,
  },
  errorCard: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 12,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.errorText,
  },
  footer: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 12,
    backgroundColor: COLORS.bgApp,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    flexDirection: 'row',
  },
});
