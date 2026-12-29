import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getAppEdition, getDefaultCurrency } from '@/config/env';
import {
  collectCatalogAppleProductIds,
  estimateFastRemakeVideosFromCredits,
  findMonthlyPeerPlan,
  formatBillingRenewalDisclosure,
  formatPlanCardFooterLabel,
  formatPlanCardTitle,
  formatWeeklyEquivalent,
  formatYearlyMonthlyAverage,
  getDefaultAppBillingCatalog,
  isNonRenewingSubscription,
  resolveConsistentStorePrices,
  resolveProductPrimaryButtonLabel,
  resolveProductPrimaryDisplayPrice,
  resolveProductRegularDisplayPrice,
  selectQuickPaywallPlans,
} from '@/domain/influencer/app-billing';
import { useLocale, useT } from '@/i18n';
import { useBillingCatalogQuery } from '@/services/api/queries';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { AuthLoginSheet } from './AuthLoginSheet';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';
import { SpringPressable } from './SpringPressable';

export function GlobalAuthAndPaywallModals() {
  return (
    <>
      <AuthLoginSheet />
      <PaywallSheetGate />
    </>
  );
}

function PaywallSheetGate() {
  const paywallOpen = useAuthStore((s) => s.paywallOpen);
  const [mounted, setMounted] = useState(paywallOpen);
  if (paywallOpen && !mounted) {
    setMounted(true);
  }
  useEffect(() => {
    if (paywallOpen || !mounted) return;
    const timer = setTimeout(() => setMounted(false), 320);
    return () => clearTimeout(timer);
  }, [paywallOpen, mounted]);
  if (!mounted) {
    return null;
  }
  return <PaywallSheetContent paywallOpen={paywallOpen} />;
}

function PaywallSheetContent({ paywallOpen }: { paywallOpen: boolean }) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const fallbackCurrency = getDefaultCurrency();
  const router = useRouter();
  const dataMode = useAuthStore((s) => s.dataMode);
  const credits = useAuthStore((s) => s.credits);

  const isGuest = useAuthStore((s) => s.isGuest);
  const pendingPaywall = useAuthStore((s) => s.pendingPaywall);
  const billingCatalog = useAuthStore((s) => s.billingCatalog);
  const billingMe = useAuthStore((s) => s.billingMe);
  const billingBusy = useAuthStore((s) => s.billingBusy);
  const billingError = useAuthStore((s) => s.billingError);
  const storeKitPrices = useAuthStore((s) => s.storeKitPrices);
  const storeKitPricesStatus = useAuthStore((s) => s.storeKitPricesStatus);
  const closePaywall = useAuthStore((s) => s.closePaywall);
  const purchaseProduct = useAuthStore((s) => s.purchaseProduct);
  const restorePurchases = useAuthStore((s) => s.restorePurchases);
  const syncStoreKitPrices = useAuthStore((s) => s.syncStoreKitPrices);

  const effectiveStorePrices = dataMode === 'live' ? storeKitPrices : null;
  const defaultCatalog = getDefaultAppBillingCatalog(getAppEdition());
  const billingCatalogQuery = useBillingCatalogQuery({
    enabled: paywallOpen && dataMode === 'live' && !isGuest && !billingCatalog,
  });
  const activeCatalog = billingCatalog ?? billingCatalogQuery.data ?? defaultCatalog;
  const productIdsKey = useMemo(
    () => collectCatalogAppleProductIds(activeCatalog).join('|'),
    [activeCatalog],
  );

  useEffect(() => {
    if (paywallOpen && dataMode === 'live' && productIdsKey) {
      void syncStoreKitPrices(useAuthStore.getState().billingCatalog ?? defaultCatalog);
    }
  }, [paywallOpen, dataMode, productIdsKey, syncStoreKitPrices, defaultCatalog]);

  const quickPlans = useMemo(
    () =>
      selectQuickPaywallPlans(
        activeCatalog.subscriptions,
        billingMe,
        billingMe?.subscription?.sku_code,
      ),
    [activeCatalog.subscriptions, billingMe],
  );
  const displayedPlans = useMemo(() => {
    if (quickPlans.length > 0) return quickPlans;
    return activeCatalog.addon_packs.slice(0, 2);
  }, [activeCatalog.addon_packs, quickPlans]);
  const [selectedSku, setSelectedSku] = useState<string>('');
  const activePlan = useMemo(
    () => displayedPlans.find((p) => p.sku_code === selectedSku) ?? displayedPlans[0] ?? null,
    [displayedPlans, selectedSku],
  );
  const isAddonMode = activePlan?.product_type === 'addon_pack';

  const handleOpenRecharge = () => {
    closePaywall();
    router.push('/recharge');
  };

  const handlePurchase = async () => {
    if (billingBusy) return;
    if (!activePlan) {
      handleOpenRecharge();
      return;
    }
    await purchaseProduct(activePlan);
  };

  const priceResolution = useMemo(
    () =>
      resolveConsistentStorePrices(
        [...activeCatalog.subscriptions, ...activeCatalog.addon_packs],
        effectiveStorePrices,
        fallbackCurrency,
      ),
    [activeCatalog.addon_packs, activeCatalog.subscriptions, effectiveStorePrices, fallbackCurrency],
  );
  const activePlanUnavailable = Boolean(
    activePlan && priceResolution.unpricedProductSkus.has(activePlan.sku_code),
  );
  const waitingForInitialPrices =
    dataMode === 'live' &&
    storeKitPricesStatus === 'loading' &&
    Object.keys(storeKitPrices).length === 0;

  const activePriceLabel =
    activePlan && !waitingForInitialPrices && !activePlanUnavailable
      ? resolveProductPrimaryButtonLabel(activePlan, effectiveStorePrices, locale, fallbackCurrency)
      : undefined;

  return (
    <BottomSheetModal
        visible={paywallOpen}
        title={t('billing.insufficientTitle')}
        presentation="overlay"
        dismissible={!billingBusy}
        onClose={closePaywall}
        footer={
          <>
            <InkButton
              label={t('billing.notNow')}
              variant="secondary"
              disabled={billingBusy}
              onPress={closePaywall}
              style={{ flex: 1 }}
            />
            <InkButton
              label={
                activePlan
                  ? isAddonMode
                    ? t('billing.buyNow')
                    : t('billing.subscribeNow')
                  : t('billing.viewAllPlans')
              }
              trailingLabel={activePlan ? activePriceLabel : undefined}
              loading={billingBusy}
              disabled={billingBusy || waitingForInitialPrices || activePlanUnavailable}
              onPress={() => void handlePurchase()}
              style={{ flex: 1.3 }}
            />
          </>
        }
      >
        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCol}>
              <Text style={styles.summaryLabel}>{t('billing.currentBalance')}</Text>
              <Text style={styles.summaryValue}>{`${credits} ${t('currency.unit')}`}</Text>
            </View>
            {pendingPaywall && pendingPaywall.requiredCredits > 0 ? (
              <>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryCol}>
                  <Text style={styles.summaryLabel}>{t('billing.requiredAmount')}</Text>
                  <Text style={[styles.summaryValue, { color: accent.primary }]}>
                    {`${pendingPaywall.requiredCredits} ${t('currency.unit')}`}
                  </Text>
                </View>
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.quickList}>
          {displayedPlans.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardDesc}>{t('billing.emptyQuickPlans')}</Text>
            </View>
          ) : null}
          {displayedPlans.map((plan) => {
            const selected = plan.sku_code === (activePlan?.sku_code ?? '');
            const isAddon = plan.product_type === 'addon_pack';
            const isOncePass = !isAddon && isNonRenewingSubscription(plan);
            const isUnavailable = priceResolution.unpricedProductSkus.has(plan.sku_code);
            const primaryPrice = isUnavailable
              ? null
              : resolveProductPrimaryDisplayPrice(plan, effectiveStorePrices, fallbackCurrency);
            const isIntroWeekly = !isAddon && Boolean(primaryPrice?.isIntroWeekly);
            const displayPrice = primaryPrice ? primaryPrice.displayPrice : '--';
            const suffix =
              isAddon || isUnavailable
                ? ''
                : isIntroWeekly
                  ? t('billing.firstWeek')
                  : isOncePass
                    ? t('billing.durationDays', { days: plan.benefits.duration_days || 7 })
                    : plan.billing_period === 'monthly'
                      ? t('billing.perMonth')
                      : plan.billing_period === 'quarterly'
                        ? t('billing.perQuarter')
                        : plan.billing_period === 'yearly'
                          ? t('billing.perYear')
                          : t('billing.perWeek');
            const monthlyPeer = findMonthlyPeerPlan(plan, activeCatalog.subscriptions);
            const estVideos = estimateFastRemakeVideosFromCredits(plan.grant_credits);
            const cardTitle = formatPlanCardTitle(plan, locale);
            const metaSep = locale === 'en' ? ', ' : ' ';
            const meta = isUnavailable
              ? t('billing.priceUnavailableShort')
              : isAddon
                ? `${
                    plan.title.includes(String(plan.grant_credits))
                      ? t('billing.permanentNoRenew')
                      : t('billing.creditsPermanent', { credits: plan.grant_credits })
                  }${estVideos > 0 ? `${metaSep}${t('billing.approxVideosTotal', { count: estVideos })}` : ''}`
                : isIntroWeekly
                  ? `${t('billing.thenPerWeek', {
                      price: resolveProductRegularDisplayPrice(plan, effectiveStorePrices, fallbackCurrency),
                    })}${estVideos > 0 ? `${metaSep}${t('billing.approxVideosPerWeek', { count: estVideos })}` : ''}`
                  : isOncePass
                    ? t('billing.creditsNoRenew', { credits: plan.grant_credits })
                    : plan.billing_period === 'weekly'
                      ? `${t('billing.weeklyCredits', { credits: plan.grant_credits })}${
                          estVideos > 0 ? `${metaSep}${t('billing.approxVideosPerWeek', { count: estVideos })}` : ''
                        }`
                      : plan.billing_period === 'monthly'
                        ? `${t('billing.monthlyCredits', { credits: plan.grant_credits })}${
                            estVideos > 0 ? `${metaSep}${t('billing.approxVideosPerMonth', { count: estVideos })}` : ''
                          }`
                        : plan.billing_period === 'yearly'
                          ? `${
                              monthlyPeer
                                ? formatPlanCardFooterLabel(
                                    plan,
                                    monthlyPeer,
                                    effectiveStorePrices,
                                    locale,
                                    fallbackCurrency,
                                  )
                                : formatYearlyMonthlyAverage(
                                    plan,
                                    effectiveStorePrices,
                                    locale,
                                    fallbackCurrency,
                                  )
                            }${estVideos > 0 ? `${metaSep}${t('billing.approxVideosPerMonth', { count: estVideos })}` : ''}`
                          : formatWeeklyEquivalent(plan, effectiveStorePrices, locale, fallbackCurrency);

            return (
              <SpringPressable
                key={plan.sku_code}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled: billingBusy }}
                disabled={billingBusy}
                haptic
                pressScale={0.97}
                onPress={() => setSelectedSku(plan.sku_code)}
                style={[
                  styles.planCard,
                  selected && {
                    backgroundColor: accent.container,
                    borderColor: accent.border,
                  },
                ]}
              >
                <View style={styles.planLeft}>
                  <Text style={styles.planTitle}>{cardTitle}</Text>
                  <Text style={styles.planMeta}>{meta}</Text>
                </View>
                <View style={styles.planPriceWrap}>
                  <Text
                    style={styles.planPrice}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {displayPrice}
                  </Text>
                  {suffix ? (
                    <Text style={styles.planSuffix} numberOfLines={1}>
                      {suffix}
                    </Text>
                  ) : null}
                </View>
              </SpringPressable>
            );
          })}
        </View>

        {waitingForInitialPrices ? (
          <Text style={styles.disclosure}>{t('billing.priceLoadingHint')}</Text>
        ) : null}

        {billingError ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{billingError}</Text>
          </View>
        ) : null}

        {activePlan ? (
          <Text style={styles.disclosure}>
            {activePlanUnavailable
              ? t('billing.priceUnavailableDisclosure')
              : formatBillingRenewalDisclosure(activePlan, effectiveStorePrices, locale, fallbackCurrency)}
          </Text>
        ) : null}

        <View style={styles.linksRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('billing.restorePurchases')}
            disabled={billingBusy}
            onPress={() => void restorePurchases()}
            style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}
          >
            <Text style={styles.linkText}>{t('billing.restorePurchases')}</Text>
          </Pressable>
          {activePlan ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('billing.allPlans')}
              disabled={billingBusy}
              onPress={handleOpenRecharge}
              style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>{t('billing.allPlans')}</Text>
            </Pressable>
          ) : null}
        </View>
      </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  card: {
    ...SQUIRCLE,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.card,
    padding: 14,
    gap: 8,
  },
  cardDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  summaryCard: {
    ...SQUIRCLE,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.card,
    padding: 14,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  summaryDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
    backgroundColor: COLORS.borderLight,
  },
  summaryLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  quickList: {
    gap: 10,
  },
  planCard: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  planLeft: {
    flex: 1,
    flexShrink: 1,
    gap: 3,
  },
  planTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  planMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  planPriceWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-end',
    flexShrink: 1,
    gap: 4,
  },
  planPrice: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  planSuffix: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  disclosure: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  errorCard: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.errorText,
  },
  linksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
  },
  linkBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
