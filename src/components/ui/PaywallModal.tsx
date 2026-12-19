import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  formatBillingRenewalDisclosure,
  formatCnyFromCents,
  formatWeeklyEquivalentCny,
} from '@/domain/influencer/app-billing';
import { resolveLoginGateCopy } from '@/domain/influencer/auth-gate';
import { DEFAULT_APP_BILLING_CATALOG } from '@/services/api/starmiro-catalog';
import { openWebUrl } from '@/services/web/web-storage';
import { useAuthStore } from '@/stores/auth-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';

export function GlobalAuthAndPaywallModals() {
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
  const billingBusy = useAuthStore((s) => s.billingBusy);
  const closePaywall = useAuthStore((s) => s.closePaywall);
  const purchaseProduct = useAuthStore((s) => s.purchaseProduct);
  const restorePurchases = useAuthStore((s) => s.restorePurchases);

  const quickPlans = useMemo(
    () => (billingCatalog ?? DEFAULT_APP_BILLING_CATALOG).subscriptions.slice(0, 2),
    [billingCatalog],
  );
  const [selectedSku, setSelectedSku] = useState<string>('');
  const activePlan = useMemo(
    () => quickPlans.find((p) => p.sku_code === selectedSku) ?? quickPlans[0] ?? null,
    [quickPlans, selectedSku],
  );

  const handlePurchase = async () => {
    if (!activePlan || billingBusy) return;
    await purchaseProduct(activePlan);
  };

  const activePriceLabel = activePlan
    ? activePlan.intro_price_cents > 0 && activePlan.intro_period === 'P1W'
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
            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>设备授权码</Text>
              <Text style={styles.codeValue}>{userCodePrompt}</Text>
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
              label="立即开通"
              trailingLabel={activePriceLabel}
              loading={billingBusy}
              disabled={!activePlan || billingBusy}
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
                  <Text style={[styles.summaryValue, styles.summaryValueWarn]}>
                    {pendingPaywall.requiredCredits} 星钻
                  </Text>
                </View>
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.quickList}>
          {quickPlans.map((plan) => {
            const selected = plan.sku_code === (activePlan?.sku_code ?? '');
            const isIntroWeekly =
              plan.intro_price_cents > 0 && plan.intro_period === 'P1W';
            const displayPrice = isIntroWeekly
              ? formatCnyFromCents(plan.intro_price_cents)
              : formatCnyFromCents(plan.price_cents);
            const suffix = isIntroWeekly
              ? '首周'
              : plan.billing_period === 'quarterly'
                ? '/季'
                : '/周';
            const meta = isIntroWeekly
              ? `次周起 ${formatCnyFromCents(plan.price_cents)}/周`
              : formatWeeklyEquivalentCny(plan);

            return (
              <Pressable
                key={plan.sku_code}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled: billingBusy }}
                disabled={billingBusy}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  setSelectedSku(plan.sku_code);
                }}
                style={({ pressed }) => [
                  styles.planCard,
                  selected && styles.planCardSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.planLeft}>
                  <Text style={styles.planTitle}>{plan.title}</Text>
                  <Text style={styles.planMeta}>{meta}</Text>
                </View>
                <View style={styles.planPriceWrap}>
                  <Text style={styles.planPrice}>{displayPrice}</Text>
                  <Text style={styles.planSuffix}>{suffix}</Text>
                </View>
              </Pressable>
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="全部套餐"
            disabled={billingBusy}
            onPress={() => {
              closePaywall();
              router.push('/recharge');
            }}
            style={({ pressed }) => [styles.linkBtn, pressed && styles.pressed]}
          >
            <Text style={styles.linkText}>全部套餐</Text>
          </Pressable>
        </View>
      </BottomSheetModal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: 14,
    gap: 8,
  },
  cardDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  codeBox: {
    marginTop: 4,
    padding: 12,
    borderRadius: RADII.chip,
    backgroundColor: COLORS.bgApp,
    borderWidth: 1,
    borderColor: COLORS.brand,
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
    color: COLORS.brandLight,
  },
  summaryCard: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
  summaryValueWarn: {
    color: COLORS.brandRose,
  },
  quickList: {
    gap: 10,
  },
  planCard: {
    minHeight: TOUCH_TARGET_MIN,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  planCardSelected: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRoseBorder,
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
