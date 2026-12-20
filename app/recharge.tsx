import { useIsFocused } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Gem, RefreshCw } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  SubscriptionPaywallSheet,
  type BillingTab,
} from '@/components/billing/SubscriptionPaywallSheet';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { useSafeBack } from '@/components/ui/useSafeBack';
import { getPrivacyPolicyUrl, getTermsOfUseUrl } from '@/config/env';
import {
  formatCnyFromCents,
  formatShortResetDate,
  selectRecommendedPlanSku,
  type AppBillingProduct,
} from '@/domain/influencer/app-billing';
import { requiresLoginForAction } from '@/domain/influencer/auth-gate';
import { DEFAULT_APP_BILLING_CATALOG } from '@/services/api/starmiro-catalog';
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
  const goBack = useSafeBack('/');
  const focused = useIsFocused();
  const isGuest = useAuthStore((s) => s.isGuest);
  const credits = useAuthStore((s) => s.credits);
  const dataMode = useAuthStore((s) => s.dataMode);
  const billingCatalog = useAuthStore((s) => s.billingCatalog);
  const billingMe = useAuthStore((s) => s.billingMe);
  const billingBusy = useAuthStore((s) => s.billingBusy);
  const openLoginGate = useAuthStore((s) => s.openLoginGate);
  const purchaseProduct = useAuthStore((s) => s.purchaseProduct);
  const restorePurchases = useAuthStore((s) => s.restorePurchases);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);

  const catalog = billingCatalog ?? DEFAULT_APP_BILLING_CATALOG;
  const subscriptions = catalog.subscriptions;
  const addonPacks = catalog.addon_packs;

  const [tab, setTab] = useState<BillingTab>('subscription');
  const [selectedSku, setSelectedSku] = useState<string>(() =>
    selectRecommendedPlanSku(subscriptions, billingMe?.subscription?.sku_code),
  );
  const [refreshingBalance, setRefreshingBalance] = useState(false);

  useEffect(() => {
    if (focused && dataMode === 'live' && !isGuest) {
      void refreshProfile();
    }
  }, [focused, dataMode, isGuest, refreshProfile]);

  const currentList: AppBillingProduct[] = tab === 'subscription' ? subscriptions : addonPacks;
  const activeProduct = useMemo(
    () => currentList.find((p) => p.sku_code === selectedSku) ?? currentList[0] ?? null,
    [currentList, selectedSku],
  );

  const activeSubscriptionProduct = useMemo(() => {
    const sku = billingMe?.subscription?.sku_code;
    if (!sku) return null;
    return subscriptions.find((s) => s.sku_code === sku) ?? null;
  }, [billingMe?.subscription?.sku_code, subscriptions]);

  const handleTabChange = (nextTab: BillingTab) => {
    setTab(nextTab);
    if (nextTab === 'subscription') {
      const hasMatch = subscriptions.some((p) => p.sku_code === selectedSku);
      if (!hasMatch) {
        setSelectedSku(selectRecommendedPlanSku(subscriptions, billingMe?.subscription?.sku_code));
      }
      return;
    }
    const hasMatch = addonPacks.some((p) => p.sku_code === selectedSku);
    if (!hasMatch && addonPacks[0]) {
      setSelectedSku(addonPacks[0].sku_code);
    }
  };

  const handleRefreshBalance = async () => {
    if (refreshingBalance || dataMode !== 'live' || isGuest) return;
    setRefreshingBalance(true);
    try {
      await refreshProfile();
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

  const needsLogin = dataMode === 'live' && isGuest;
  const primaryPriceLabel = activeProduct
    ? activeProduct.product_type === 'subscription' &&
      activeProduct.intro_price_cents > 0 &&
      activeProduct.intro_period === 'P1W'
      ? `${formatCnyFromCents(activeProduct.intro_price_cents)} 首周`
      : formatCnyFromCents(activeProduct.price_cents)
    : undefined;

  const permanentTotal = billingMe
    ? billingMe.balances.permanent_credits + billingMe.balances.gateway_wallet_credits
    : 0;
  const resetDateText = billingMe
    ? formatShortResetDate(billingMe.balances.subscription_resets_at)
    : '';

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="星钻会员"
        leftKind="back"
        fallbackHref="/"
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.balanceHero}>
          <GradientScrim
            stops={[
              { offset: '0%', color: accent.primary, opacity: 0.14 },
              { offset: '100%', color: accent.primary, opacity: 0 },
            ]}
          />
          <View style={styles.heroHeadRow}>
            <Text style={styles.heroHint}>总可用星钻</Text>
            {dataMode === 'live' && !isGuest ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="刷新星钻余额"
                disabled={refreshingBalance}
                onPress={() => void handleRefreshBalance()}
                style={({ pressed }) => [styles.refreshBtn, pressed && styles.pressed]}
              >
                {refreshingBalance ? (
                  <ActivityIndicator size="small" color={COLORS.textSecondary} />
                ) : (
                  <RefreshCw size={14} color={COLORS.textSecondary} />
                )}
                <Text style={styles.refreshText}>刷新</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.balanceRow}>
            <Gem size={24} color={accent.primary} />
            <Text style={styles.balanceNum}>{isGuest ? 0 : formatCreditsValue(credits)}</Text>
          </View>

          {!isGuest && billingMe?.enabled ? (
            <View style={styles.breakdownBox}>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>本期订阅星钻</Text>
                <Text style={styles.breakdownValue}>
                  {formatCreditsValue(billingMe.balances.subscription_credits)}
                  {resetDateText ? `  ${resetDateText}` : ''}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>永久星钻</Text>
                <Text style={styles.breakdownValue}>{formatCreditsValue(permanentTotal)}</Text>
              </View>
              {billingMe.subscription ? (
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>当前会员</Text>
                  <Text style={[styles.breakdownValueActive, { color: accent.primary }]}>
                    {activeSubscriptionProduct?.title ?? billingMe.subscription.sku_code}
                    {billingMe.benefits.daily_styling_1k_limit > 0
                      ? `  换装 ${billingMe.benefits.daily_styling_1k_remaining}/${billingMe.benefits.daily_styling_1k_limit}`
                      : ''}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        <SubscriptionPaywallSheet
          tab={tab}
          onTabChange={handleTabChange}
          subscriptions={subscriptions}
          addonPacks={addonPacks}
          selectedSku={activeProduct?.sku_code ?? ''}
          onSelectSku={setSelectedSku}
          onRestorePurchases={() => void restorePurchases()}
          onOpenTerms={() => void openExternalLegalUrl(getTermsOfUseUrl())}
          onOpenPrivacy={() => void openExternalLegalUrl(getPrivacyPolicyUrl())}
          emptyContent={
            <View style={styles.emptyCatalogCard}>
              <Text style={styles.emptyCatalogText}>当前暂无可购方案，请稍后重试</Text>
              <InkButton
                label="重新加载"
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

      <GlassSurface
        variant="chrome"
        style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}
      >
        <InkButton
          label={
            needsLogin
              ? '登录后开通'
              : activeProduct?.product_type === 'addon_pack'
                ? '立即购买'
                : '立即开通'
          }
          trailingLabel={!needsLogin ? primaryPriceLabel : undefined}
          loading={billingBusy}
          disabled={!activeProduct || billingBusy}
          onPress={() => void handleConfirm()}
          style={{ flex: 1 }}
        />
      </GlassSurface>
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
  scrollContent: {
    padding: SPACING.lg,
    gap: 16,
  },
  balanceHero: {
    ...SQUIRCLE,
    paddingVertical: 18,
    paddingHorizontal: 18,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    overflow: 'hidden',
    gap: 10,
  },
  heroHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroHint: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  refreshBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  refreshText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  balanceNum: {
    ...TYPOGRAPHY.displayKpi,
    color: COLORS.textPrimary,
  },
  breakdownBox: {
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    gap: 8,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  breakdownLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  breakdownValue: {
    fontSize: 13,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  breakdownValueActive: {
    fontSize: 13,
    fontWeight: '600',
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
  footer: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    flexDirection: 'row',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
