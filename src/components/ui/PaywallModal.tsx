import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Check } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { getPrivacyPolicyUrl, getTermsOfUseUrl } from '@/config/env';
import {
  collectCatalogAppleProductIds,
  formatBillingRenewalDisclosure,
  formatWeeklyEquivalentCny,
  formatYearlyMonthlyAverage,
  isNonRenewingSubscription,
  resolveProductPrimaryButtonLabel,
  resolveProductPrimaryDisplayPrice,
  resolveProductRegularDisplayPrice,
  selectQuickPaywallPlans,
} from '@/domain/influencer/app-billing';
import {
  isValidCnMobile,
  isValidSmsOtpCode,
  normalizeCnMobileInput,
  resolveLoginGateCopy,
} from '@/domain/influencer/auth-gate';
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
  const sendSmsCode = useAuthStore((s) => s.sendSmsCode);
  const signInWithSmsCode = useAuthStore((s) => s.signInWithSmsCode);
  const signInWithDeviceFlow = useAuthStore((s) => s.signInWithDeviceFlow);
  const loginCopy = resolveLoginGateCopy(loginGateReason);

  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [consented, setConsented] = useState(false);
  const [phoneFocused, setPhoneFocused] = useState(false);
  const [otpFocused, setOtpFocused] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [authFeedback, setAuthFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(
    null,
  );
  const [prevLoginGateOpen, setPrevLoginGateOpen] = useState(loginGateOpen);
  const otpTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sheetSessionRef = useRef(0);

  if (prevLoginGateOpen !== loginGateOpen) {
    setPrevLoginGateOpen(loginGateOpen);
    if (!loginGateOpen) {
      setOtpInput('');
      setChallengeToken('');
      setConsented(false);
      setPhoneFocused(false);
      setOtpFocused(false);
      setSendingCode(false);
      setCooldown(0);
      setAuthFeedback(null);
    }
  }

  useEffect(() => {
    sheetSessionRef.current += 1;
    if (!loginGateOpen && otpTimerRef.current) {
      clearInterval(otpTimerRef.current);
      otpTimerRef.current = null;
    }
    return () => {
      sheetSessionRef.current += 1;
      if (otpTimerRef.current) {
        clearInterval(otpTimerRef.current);
        otpTimerRef.current = null;
      }
    };
  }, [loginGateOpen]);

  const openLegalDocument = (url: string) => {
    if (Platform.OS === 'web') {
      if (!openWebUrl(url) && typeof window !== 'undefined') {
        window.location.assign(url);
      }
      return;
    }
    void WebBrowser.openBrowserAsync(url);
  };

  const handleSendCode = async () => {
    if (sendingCode || cooldown > 0 || loginBusy) return;
    if (!isValidCnMobile(phoneInput)) {
      setAuthFeedback({ kind: 'error', text: '请输入正确的 11 位中国内地手机号' });
      return;
    }
    if (!consented) {
      setAuthFeedback({ kind: 'error', text: '请先勾选同意服务条款与隐私政策' });
      return;
    }
    const activeSession = sheetSessionRef.current;
    setSendingCode(true);
    setAuthFeedback(null);
    try {
      const result = await sendSmsCode(phoneInput);
      if (activeSession !== sheetSessionRef.current || !useAuthStore.getState().loginGateOpen) {
        return;
      }
      if (!result.ok) {
        setAuthFeedback({ kind: 'error', text: result.error });
        return;
      }
      setChallengeToken(result.challengeToken);
      setCooldown(result.cooldown);
      if (otpTimerRef.current) {
        clearInterval(otpTimerRef.current);
      }
      otpTimerRef.current = setInterval(() => {
        if (activeSession !== sheetSessionRef.current || !useAuthStore.getState().loginGateOpen) {
          if (otpTimerRef.current) {
            clearInterval(otpTimerRef.current);
            otpTimerRef.current = null;
          }
          return;
        }
        setCooldown((prev) => {
          if (prev <= 1) {
            if (otpTimerRef.current) {
              clearInterval(otpTimerRef.current);
              otpTimerRef.current = null;
            }
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      if (dataMode === 'mock') {
        setAuthFeedback({ kind: 'ok', text: '演示模式已模拟发送验证码，请输入任意 6 位数字' });
      }
    } finally {
      if (activeSession === sheetSessionRef.current) {
        setSendingCode(false);
      }
    }
  };

  const handleSmsSubmit = async () => {
    if (loginBusy) return;
    if (!isValidCnMobile(phoneInput)) {
      setAuthFeedback({ kind: 'error', text: '请输入正确的 11 位中国内地手机号' });
      return;
    }
    if (!consented) {
      setAuthFeedback({ kind: 'error', text: '请先勾选同意服务条款与隐私政策' });
      return;
    }
    if (!isValidSmsOtpCode(otpInput)) {
      setAuthFeedback({ kind: 'error', text: '请输入 6 位数字验证码' });
      return;
    }
    const activeSession = sheetSessionRef.current;
    setAuthFeedback(null);
    const result = await signInWithSmsCode({
      phone: phoneInput,
      challengeToken,
      code: otpInput,
    });
    if (activeSession !== sheetSessionRef.current || !useAuthStore.getState().loginGateOpen) {
      return;
    }
    if (!result.ok) {
      setAuthFeedback({ kind: 'error', text: result.error });
    }
  };

  const handleSecondaryLogin = () => {
    if (loginBusy) return;
    if (dataMode === 'live' && !consented) {
      setAuthFeedback({ kind: 'error', text: '请先勾选同意服务条款与隐私政策' });
      return;
    }
    setAuthFeedback(null);
    void signInWithDeviceFlow();
  };

  const canRequestCode = !sendingCode && cooldown <= 0 && !loginBusy;

  const paywallOpen = useAuthStore((s) => s.paywallOpen);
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
    <>
      <BottomSheetModal
        visible={loginGateOpen}
        title={loginCopy.title}
        presentation="overlay"
        onClose={closeLoginGate}
        footer={
          userCodePrompt ? (
            <>
              <InkButton
                label="取消"
                variant="secondary"
                onPress={closeLoginGate}
                style={{ flex: 1 }}
              />
              {Platform.OS === 'web' && verificationUrl ? (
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
                  label="等待授权确认"
                  loading
                  onPress={() => undefined}
                  style={{ flex: 1 }}
                />
              )}
            </>
          ) : undefined
        }
      >
        {userCodePrompt ? (
          <View style={styles.card}>
            <View style={[styles.codeBox, { borderColor: accent.border }]}>
              <Text style={styles.codeLabel}>设备授权码</Text>
              <Text style={[styles.codeValue, { color: accent.light }]}>{userCodePrompt}</Text>
            </View>
          </View>
        ) : (
          <View style={styles.loginForm}>
            <Text style={styles.cardDesc}>{loginCopy.cardDesc}</Text>

            <View style={styles.fieldGroup}>
              <View
                style={[
                  styles.inputRow,
                  phoneFocused && { borderColor: accent.primary },
                ]}
              >
                <Text style={styles.phonePrefix}>+86</Text>
                <TextInput
                  accessibilityLabel="手机号"
                  value={phoneInput}
                  onChangeText={(text) => {
                    const nextPhone = normalizeCnMobileInput(text);
                    if (nextPhone !== phoneInput) {
                      setChallengeToken('');
                    }
                    setPhoneInput(nextPhone);
                    if (authFeedback?.kind === 'error') setAuthFeedback(null);
                  }}
                  onFocus={() => setPhoneFocused(true)}
                  onBlur={() => setPhoneFocused(false)}
                  placeholder="输入手机号"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="phone-pad"
                  textContentType="telephoneNumber"
                  autoComplete="tel"
                  maxLength={20}
                  editable={!loginBusy}
                  style={styles.textInput}
                />
              </View>

              <View
                style={[
                  styles.inputRow,
                  otpFocused && { borderColor: accent.primary },
                ]}
              >
                <TextInput
                  accessibilityLabel="短信验证码"
                  value={otpInput}
                  onChangeText={(text) => {
                    setOtpInput(text.replace(/\D/g, '').slice(0, 6));
                    if (authFeedback?.kind === 'error') setAuthFeedback(null);
                  }}
                  onFocus={() => setOtpFocused(true)}
                  onBlur={() => setOtpFocused(false)}
                  placeholder="输入 6 位验证码"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="sms-otp"
                  maxLength={6}
                  editable={!loginBusy}
                  style={styles.textInput}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={cooldown > 0 ? `${cooldown}秒后重发` : '获取验证码'}
                  accessibilityState={{ disabled: !canRequestCode, busy: sendingCode }}
                  disabled={!canRequestCode}
                  onPress={() => void handleSendCode()}
                  style={({ pressed }) => [styles.codeBtn, pressed && canRequestCode && styles.pressed]}
                >
                  <Text
                    style={[
                      styles.codeBtnText,
                      { color: canRequestCode ? accent.light : COLORS.textMuted },
                    ]}
                  >
                    {cooldown > 0
                      ? `${cooldown}s 后重发`
                      : sendingCode
                        ? '发送中'
                        : '获取验证码'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {authFeedback ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  styles.feedbackText,
                  authFeedback.kind === 'error' ? styles.feedbackError : styles.feedbackOk,
                ]}
              >
                {authFeedback.text}
              </Text>
            ) : null}

            <View style={styles.consentRow}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel="同意服务条款与隐私政策"
                accessibilityState={{ checked: consented }}
                onPress={() => {
                  setConsented((prev) => !prev);
                  if (authFeedback?.kind === 'error') setAuthFeedback(null);
                }}
                style={styles.consentHit}
              >
                <View
                  style={[
                    styles.consentBox,
                    consented && {
                      backgroundColor: accent.primary,
                      borderColor: accent.primary,
                    },
                  ]}
                >
                  {consented ? <Check size={13} color={accent.onPrimary} strokeWidth={3} /> : null}
                </View>
              </Pressable>
              <View style={styles.consentTextWrap}>
                <Text style={styles.consentText}>已阅读并同意</Text>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="服务条款"
                  onPress={() => openLegalDocument(getTermsOfUseUrl())}
                  style={styles.legalLinkHit}
                >
                  <Text style={[styles.consentLink, { color: accent.light }]}>服务条款</Text>
                </Pressable>
                <Text style={styles.consentText}>与</Text>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="隐私政策"
                  onPress={() => openLegalDocument(getPrivacyPolicyUrl())}
                  style={styles.legalLinkHit}
                >
                  <Text style={[styles.consentLink, { color: accent.light }]}>隐私政策</Text>
                </Pressable>
              </View>
            </View>

            <InkButton
              label="登录或注册"
              loading={loginBusy}
              onPress={() => void handleSmsSubmit()}
              style={styles.loginPrimaryBtn}
            />

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerLabel}>其他登录方式</Text>
              <View style={styles.dividerLine} />
            </View>

            <InkButton
              label={dataMode === 'mock' ? '一键登录测试账户' : '浏览器授权登录'}
              variant="secondary"
              disabled={loginBusy}
              onPress={handleSecondaryLogin}
              style={styles.loginSecondaryBtn}
            />
          </View>
        )}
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
            const isOncePass = !isAddon && isNonRenewingSubscription(plan);
            const primaryPrice = resolveProductPrimaryDisplayPrice(plan, effectiveStorePrices);
            const isIntroWeekly = !isAddon && primaryPrice.isIntroWeekly;
            const displayPrice = primaryPrice.displayPrice;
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
                ? `次周起 ${resolveProductRegularDisplayPrice(plan, effectiveStorePrices)}/周`
                : isOncePass
                  ? `${plan.grant_credits} 星钻 不自动续费`
                  : plan.billing_period === 'monthly'
                    ? `每月 ${plan.grant_credits} 星钻`
                    : plan.billing_period === 'yearly'
                      ? formatYearlyMonthlyAverage(plan, effectiveStorePrices)
                      : formatWeeklyEquivalentCny(plan, effectiveStorePrices);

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
            {formatBillingRenewalDisclosure(activePlan, effectiveStorePrices)}
          </Text>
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
  loginForm: {
    gap: 14,
  },
  fieldGroup: {
    gap: 10,
  },
  inputRow: {
    ...SQUIRCLE,
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  phonePrefix: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  textInput: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH_TARGET_MIN,
    fontSize: 16,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  codeBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  codeBtnText: {
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  feedbackText: {
    fontSize: 13,
    lineHeight: 18,
  },
  feedbackError: {
    color: COLORS.error,
  },
  feedbackOk: {
    color: COLORS.successText,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: TOUCH_TARGET_MIN,
  },
  consentHit: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    marginLeft: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.textMuted,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentTextWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  consentText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  legalLinkHit: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 4,
    justifyContent: 'center',
  },
  consentLink: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    textDecorationLine: 'underline',
  },
  loginPrimaryBtn: {
    minHeight: 50,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.borderLight,
  },
  dividerLabel: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  loginSecondaryBtn: {
    minHeight: 46,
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
