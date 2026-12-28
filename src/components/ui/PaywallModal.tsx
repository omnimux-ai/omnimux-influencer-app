import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatGemsCount } from '@/domain/i18n';
import {
  collectCatalogAppleProductIds,
  formatBillingRenewalDisclosure,
  formatPlanCardTitle,
  formatWeeklyEquivalentCny,
  formatYearlyMonthlyAverage,
  isNonRenewingSubscription,
  resolveProductPrimaryButtonLabel,
  resolveProductPrimaryDisplayPrice,
  resolveProductRegularDisplayPrice,
  selectQuickPaywallPlans,
} from '@/domain/influencer/app-billing';
import { DEFAULT_APP_BILLING_CATALOG } from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useI18n } from '@/stores/locale-store';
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
  const { locale, t } = useI18n();
  const accent = useThemeAccent();
  const router = useRouter();
  const dataMode = useAuthStore((s) => s.dataMode);
  const credits = useAuthStore((s) => s.credits);

  const pendingPaywall = useAuthStore((s) => s.pendingPaywall);
  const billingCatalog = useAuthStore((s) => s.billingCatalog);
  const billingMe = useAuthStore((s) => s.billingMe);
  const billingBusy = useAuthStore((s) => s.billingBusy);
  const storeKitPrices = useAuthStore((s) => s.storeKitPrices);
  const closePaywall = useAuthStore((s) => s.closePaywall);
  const purchaseProduct = useAuthStore((s) => s.purchaseProduct);
  const restorePurchases = useAuthStore((s) => s.restorePurchases);
  const syncStoreKitPrices = useAuthStore((s) => s.syncStoreKitPrices);

  const effectiveStorePrices = dataMode === 'live' ? storeKitPrices : null;
  const activeCatalog = billingCatalog ?? DEFAULT_APP_BILLING_CATALOG;
  const productIdsKey = useMemo(
    () => collectCatalogAppleProductIds(activeCatalog).join('|'),
    [activeCatalog],
  );

  useEffect(() => {
    if (paywallOpen && dataMode === 'live' && productIdsKey) {
      void syncStoreKitPrices(useAuthStore.getState().billingCatalog ?? DEFAULT_APP_BILLING_CATALOG);
    }
  }, [paywallOpen, dataMode, productIdsKey, syncStoreKitPrices]);

  const quickPlans = useMemo(
    () =>
      selectQuickPaywallPlans(
        (billingCatalog ?? DEFAULT_APP_BILLING_CATALOG).subscriptions,
        billingMe,
        billingMe?.subscription?.sku_code,
      ),
    [billingCatalog, billingMe],
  );
  const displayedPlans = useMemo(() => {
    if (quickPlans.length > 0) return quickPlans;
    return (billingCatalog ?? DEFAULT_APP_BILLING_CATALOG).addon_packs.slice(0, 2);
  }, [billingCatalog, quickPlans]);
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

  const activePriceLabel = activePlan
    ? resolveProductPrimaryButtonLabel(activePlan, effectiveStorePrices)
    : undefined;

  return (
    <BottomSheetModal
        visible={paywallOpen}
        title={t('paywall.title')}
        presentation="overlay"
        onClose={closePaywall}
        footer={
          <>
            <InkButton
              label={t('paywall.notNow')}
              variant="secondary"
              disabled={billingBusy}
              onPress={closePaywall}
              style={{ flex: 1 }}
            />
            <InkButton
              label={activePlan ? (isAddonMode ? t('recharge.buyNow') : t('recharge.subscribeNow')) : t('paywall.viewAllPlans')}
              trailingLabel={activePlan ? activePriceLabel : undefined}
              loading={billingBusy}
              disabled={billingBusy}
              onPress={() => void handlePurchase()}
              style={{ flex: 1.3 }}
            />
          </>
        }
      >
        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCol}>
              <Text style={styles.summaryLabel}>{t('paywall.currentBalance')}</Text>
              <Text style={styles.summaryValue}>{formatGemsCount(credits, locale)}</Text>
            </View>
            {pendingPaywall && pendingPaywall.requiredCredits > 0 ? (
              <>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryCol}>
                  <Text style={styles.summaryLabel}>{t('paywall.required')}</Text>
                  <Text style={[styles.summaryValue, { color: accent.primary }]}>
                    {formatGemsCount(pendingPaywall.requiredCredits, locale)}
                  </Text>
                </View>
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.quickList}>
          {displayedPlans.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardDesc}>{t('paywall.noPlans')}</Text>
            </View>
          ) : null}
          {displayedPlans.map((plan) => {
            const selected = plan.sku_code === (activePlan?.sku_code ?? '');
            const isAddon = plan.product_type === 'addon_pack';
            const isOncePass = !isAddon && isNonRenewingSubscription(plan);
            const primaryPrice = resolveProductPrimaryDisplayPrice(plan, effectiveStorePrices);
            const isIntroWeekly = !isAddon && primaryPrice.isIntroWeekly;
            const displayPrice = primaryPrice.displayPrice;
            const suffix = isAddon
              ? ''
              : isIntroWeekly
                ? t('paywall.firstWeek')
                : isOncePass
                  ? t('paywall.daysLabel', { days: plan.benefits.duration_days || 7 })
                  : plan.billing_period === 'monthly'
                    ? t('paywall.perMonth')
                    : plan.billing_period === 'quarterly'
                      ? t('paywall.perQuarter')
                      : plan.billing_period === 'yearly'
                        ? t('paywall.perYear')
                        : t('paywall.perWeek');
            const cardTitle = formatPlanCardTitle(plan, locale);
            const meta = isAddon
              ? cardTitle.includes(String(plan.grant_credits))
                ? t('paywall.permanentNoRenew')
                : t('paywall.creditsPermanent', { credits: plan.grant_credits })
              : isIntroWeekly
                ? t('paywall.nextWeekPrice', { price: resolveProductRegularDisplayPrice(plan, effectiveStorePrices) })
                : isOncePass
                  ? t('paywall.creditsNoRenew', { credits: plan.grant_credits })
                  : plan.billing_period === 'monthly'
                    ? t('paywall.monthlyCredits', { credits: plan.grant_credits })
                    : plan.billing_period === 'yearly'
                      ? formatYearlyMonthlyAverage(plan, effectiveStorePrices, locale)
                      : formatWeeklyEquivalentCny(plan, effectiveStorePrices, locale);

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

        {activePlan ? (
          <Text style={styles.disclosure}>
            {formatBillingRenewalDisclosure(activePlan, effectiveStorePrices, locale)}
          </Text>
        ) : null}

        <View style={styles.linksRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('billing.restore')}
            disabled={billingBusy}
            onPress={() => void restorePurchases()}
            style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}
          >
            <Text style={styles.linkText}>{t('billing.restore')}</Text>
          </Pressable>
          {activePlan ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('paywall.allPlans')}
              disabled={billingBusy}
              onPress={handleOpenRecharge}
              style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>{t('paywall.allPlans')}</Text>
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
