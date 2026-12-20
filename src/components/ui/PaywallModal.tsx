import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  formatBillingRenewalDisclosure,
  formatCnyFromCents,
  formatWeeklyEquivalentCny,
  isNonRenewingSubscription,
  selectQuickPaywallPlans,
} from '@/domain/influencer/app-billing';
import { resolveLoginGateCopy } from '@/domain/influencer/auth-gate';
import { DEFAULT_APP_BILLING_CATALOG } from '@/services/api/starmiro-catalog';
import { openWebUrl } from '@/services/web/web-storage';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';
import { SpringPressable } from './SpringPressable';

export function GlobalAuthAndPaywallModals() {
  const accent = useThemeAccent();
  const router = useRouter();
  const dataMode = useAuthStore((s) => s.dataMode);
  const credits = useAuthStore((s) => s.credits);
  const loginGateOpen = useAuthStore((s) => s.loginGateOpen);
  const loginGateReason = useAuthStore((s) => s.loginGateReason);
  const loginBusy = useAuthStore((s) => s.loginBusy);
  const userCodePrompt = useAuthStore((s) => s.userCodePrompt);
  const verificationUrl = useAuthStore((s) => s.verificationUrl);
  const closeLoginGate = useAuthStore((s) => s.closeLoginGate);
  const signInWithDeviceFlow = useAuthStore((s) => s.signInWithDeviceFlow);
  const loginCopy = resolveLoginGateCopy(loginGateReason);

  const paywallOpen = useAuthStore((s) => s.paywallOpen);
  const pendingPaywall = useAuthStore((s) => s.pendingPaywall);
  const billingCatalog = useAuthStore((s) => s.billingCatalog);
  const billingMe = useAuthStore((s) => s.billingMe);
  const billingBusy = useAuthStore((s) => s.billingBusy);
  const closePaywall = useAuthStore((s) => s.closePaywall);
  const purchaseProduct = useAuthStore((s) => s.purchaseProduct);
  const restorePurchases = useAuthStore((s) => s.restorePurchases);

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
    ? !isAddonMode && activePlan.intro_price_cents > 0 && activePlan.intro_period === 'P1W'
      ? `${formatCnyFromCents(activePlan.intro_price_cents)} 首周`
      : formatCnyFromCents(activePlan.price_cents)
    : undefined;

  return (
    <>
      <BottomSheetModal
        visible={loginGateOpen}
        title={loginCopy.title}
        presentation="overlay"
        onClose={closeLoginGate}
        footer={
          <>
            <InkButton label="取消" variant="secondary" onPress={closeLoginGate} style={{ flex: 1 }} />
            {Platform.OS === 'web' && userCodePrompt && verificationUrl ? (
              <InkButton
                label="打开授权页面"
                onPress={() => {
                  if (!openWebUrl(verificationUrl) && typeof window !== 'undefined') {
                    window.location.assign(verificationUrl);
                  }
                }}
                style={{ flex: 1 }}
              />
            ) : (
              <InkButton
                label={dataMode === 'mock' ? '一键登录测试账户' : '浏览器授权登录'}
                loading={loginBusy}
                onPress={() => void signInWithDeviceFlow()}
                style={{ flex: 1 }}
              />
            )}
          </>
        }
      >
        <View style={styles.card}>
          {userCodePrompt ? (
            <View style={[styles.codeBox, { borderColor: accent.border }]}>
              <Text style={styles.codeLabel}>设备授权码</Text>
              <Text style={[styles.codeValue, { color: accent.light }]}>{userCodePrompt}</Text>
            </View>
          ) : (
            <Text style={styles.cardDesc}>{loginCopy.cardDesc}</Text>
          )}
        </View>
      </BottomSheetModal>

      <BottomSheetModal
        visible={paywallOpen}
        title="星钻不足"
        presentation="overlay"
        onClose={closePaywall}
        footer={
          <>
            <InkButton
              label="暂不充值"
              variant="secondary"
              disabled={billingBusy}
              onPress={closePaywall}
              style={{ flex: 1 }}
            />
            <InkButton
              label={activePlan ? (isAddonMode ? '立即购买' : '立即开通') : '查看全部套餐'}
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
              <Text style={styles.summaryLabel}>当前余额</Text>
              <Text style={styles.summaryValue}>{credits} 星钻</Text>
            </View>
            {pendingPaywall && pendingPaywall.requiredCredits > 0 ? (
              <>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryCol}>
                  <Text style={styles.summaryLabel}>本次需要</Text>
                  <Text style={[styles.summaryValue, { color: accent.primary }]}>
                    {pendingPaywall.requiredCredits} 星钻
                  </Text>
                </View>
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.quickList}>
          {displayedPlans.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardDesc}>暂无可直接购买的方案，请前往全部套餐查看。</Text>
            </View>
          ) : null}
          {displayedPlans.map((plan) => {
            const selected = plan.sku_code === (activePlan?.sku_code ?? '');
            const isAddon = plan.product_type === 'addon_pack';
            const isIntroWeekly =
              !isAddon && plan.intro_price_cents > 0 && plan.intro_period === 'P1W';
            const isOncePass = !isAddon && isNonRenewingSubscription(plan);
            const displayPrice = isIntroWeekly
              ? formatCnyFromCents(plan.intro_price_cents)
              : formatCnyFromCents(plan.price_cents);
            const suffix = isAddon
              ? ''
              : isIntroWeekly
                ? '首周'
                : isOncePass
                  ? `${plan.benefits.duration_days || 7} 天`
                  : plan.billing_period === 'monthly'
                    ? '/月'
                    : plan.billing_period === 'quarterly'
                      ? '/季'
                      : plan.billing_period === 'yearly'
                        ? '/年'
                        : '/周';
            const meta = isAddon
              ? plan.title.includes(String(plan.grant_credits))
                ? '永久有效 不自动续费'
                : `${plan.grant_credits} 星钻 永久有效`
              : isIntroWeekly
                ? `次周起 ${formatCnyFromCents(plan.price_cents)}/周`
                : isOncePass
                  ? `${plan.grant_credits} 星钻 不自动续费`
                  : plan.billing_period === 'monthly'
                    ? `每月 ${plan.grant_credits} 星钻`
                    : plan.billing_period === 'yearly'
                      ? `月均 ¥${(plan.price_cents / 100 / 12).toFixed(1)}`
                      : formatWeeklyEquivalentCny(plan);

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
                  <Text style={styles.planTitle}>{plan.title}</Text>
                  <Text style={styles.planMeta}>{meta}</Text>
                </View>
                <View style={styles.planPriceWrap}>
                  <Text style={styles.planPrice}>{displayPrice}</Text>
                  {suffix ? <Text style={styles.planSuffix}>{suffix}</Text> : null}
                </View>
              </SpringPressable>
            );
          })}
        </View>

        {activePlan ? (
          <Text style={styles.disclosure}>{formatBillingRenewalDisclosure(activePlan)}</Text>
        ) : null}

        <View style={styles.linksRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="恢复购买"
            disabled={billingBusy}
            onPress={() => void restorePurchases()}
            style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}
          >
            <Text style={styles.linkText}>恢复购买</Text>
          </Pressable>
          {activePlan ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="全部套餐"
              disabled={billingBusy}
              onPress={handleOpenRecharge}
              style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>全部套餐</Text>
            </Pressable>
          ) : null}
        </View>
      </BottomSheetModal>
    </>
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
  codeBox: {
    ...SQUIRCLE,
    marginTop: 4,
    padding: 12,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.bgApp,
    borderWidth: 1,
    alignItems: 'center',
    gap: 4,
  },
  codeLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  codeValue: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 2,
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
    gap: 4,
  },
  planPrice: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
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
