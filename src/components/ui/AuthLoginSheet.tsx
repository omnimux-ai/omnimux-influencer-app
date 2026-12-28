import * as WebBrowser from 'expo-web-browser';
import { Check, Globe, UserCheck } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { getPrivacyPolicyUrl, getTermsOfUseUrl } from '@/config/env';
import {
  isValidCnMobile,
  isValidSmsOtpCode,
  normalizeCnMobileInput,
  resolveLoginGateCopy,
  resolveVisibleAuthIconProviders,
  type AuthIconProviderId,
} from '@/domain/influencer/auth-gate';
import { openWebUrl } from '@/services/web/web-storage';
import { useAuthStore } from '@/stores/auth-store';
import { useI18n } from '@/stores/locale-store';
import {
  AUTH_PROVIDER_TONES,
  COLORS,
  RADII,
  SQUIRCLE,
  TOUCH_TARGET_MIN,
  TYPOGRAPHY,
} from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';
import { SpringPressable } from './SpringPressable';

const PROVIDER_ICON_SIZE = 50;

// Official Apple Sign in with Apple medium vector mark (appleid.auth.js).
const APPLE_LOGO_PATH =
  'M15.7099491,14.8846154 C16.5675461,14.8846154 17.642562,14.3048315 18.28274,13.5317864 C18.8625238,12.8312142 19.2852829,11.852829 19.2852829,10.8744437 C19.2852829,10.7415766 19.2732041,10.6087095 19.2490464,10.5 C18.2948188,10.5362365 17.1473299,11.140178 16.4588366,11.9494596 C15.9152893,12.56548 15.4200572,13.5317864 15.4200572,14.5222505 C15.4200572,14.6671964 15.4442149,14.8121424 15.4562937,14.8604577 C15.5166879,14.8725366 15.6133185,14.8846154 15.7099491,14.8846154 Z M12.6902416,29.5 C13.8618881,29.5 14.3812778,28.714876 15.8428163,28.714876 C17.3285124,28.714876 17.6546408,29.4758423 18.9591545,29.4758423 C20.2395105,29.4758423 21.0971074,28.292117 21.9063891,27.1325493 C22.8123013,25.8038779 23.1867451,24.4993643 23.2109027,24.4389701 C23.1263509,24.4148125 20.6743484,23.4122695 20.6743484,20.5979021 C20.6743484,18.1579784 22.6069612,17.0588048 22.7156707,16.974253 C21.4353147,15.1382708 19.490623,15.0899555 18.9591545,15.0899555 C17.5217737,15.0899555 16.3501271,15.9596313 15.6133185,15.9596313 C14.8161157,15.9596313 13.7652575,15.1382708 12.521138,15.1382708 C10.1536872,15.1382708 7.75,17.0950413 7.75,20.7911634 C7.75,23.0861411 8.64383344,25.513986 9.74300699,27.0842339 C10.6851558,28.4129053 11.5065162,29.5 12.6902416,29.5 Z';

// Official Tencent TDesign Icons filled WeChat logo (MIT License).
const WECHAT_LOGO_PATH_BACK =
  'M16.75 7.71395C16.8969 7.71395 17.0433 7.71723 17.1892 7.72373C16.1727 4.59379 12.7794 2.29395 8.75 2.29395C3.91751 2.29395 0 5.60188 0 9.68242C0 11.9053 1.16251 13.8989 3.00217 15.2533L2.64999 17.9649L5.4876 16.5403C6.336 16.8283 7.25019 17.0073 8.20586 17.0568C8.07141 16.5205 8 15.9584 8 15.3749C8 10.9242 12.1557 7.71395 16.75 7.71395ZM5.99999 8.04394C5.4477 8.04394 4.99999 7.59623 4.99999 7.04395C4.99999 6.49166 5.4477 6.04394 5.99999 6.04394C6.55227 6.04394 6.99999 6.49166 6.99999 7.04395C6.99999 7.59623 6.55227 8.04394 5.99999 8.04394ZM11.5 8.05127C10.9477 8.05127 10.5 7.60355 10.5 7.05127C10.5 6.49898 10.9477 6.05127 11.5 6.05127C12.0523 6.05127 12.5 6.49898 12.5 7.05127C12.5 7.60355 12.0523 8.05127 11.5 8.05127Z';

const WECHAT_LOGO_PATH_FRONT =
  'M24 15.3749C24 17.0774 23.1874 18.6185 21.8739 19.7336V22.5064L19.4364 21.0991C18.6056 21.3809 17.6991 21.5359 16.75 21.5359C12.7459 21.5359 9.5 18.7776 9.5 15.3749C9.5 11.9723 12.7459 9.21395 16.75 9.21395C20.7541 9.21395 24 11.9723 24 15.3749ZM13.31 13.3719C13.31 13.9242 13.7577 14.3719 14.31 14.3719C14.8623 14.3719 15.31 13.9242 15.31 13.3719C15.31 12.8196 14.8623 12.3719 14.31 12.3719C13.7577 12.3719 13.31 12.8196 13.31 13.3719ZM18.19 13.3719C18.19 13.9242 18.6377 14.3719 19.19 14.3719C19.7423 14.3719 20.19 13.9242 20.19 13.3719C20.19 12.8196 19.7423 12.3719 19.19 12.3719C18.6377 12.3719 18.19 12.8196 18.19 13.3719Z';

type ActiveLoginProvider = 'sms' | AuthIconProviderId | null;

export function AuthLoginSheet() {
  const loginGateOpen = useAuthStore((s) => s.loginGateOpen);
  const [mounted, setMounted] = useState(loginGateOpen);
  if (loginGateOpen && !mounted) {
    setMounted(true);
  }
  useEffect(() => {
    if (loginGateOpen || !mounted) return;
    const timer = setTimeout(() => setMounted(false), 320);
    return () => clearTimeout(timer);
  }, [loginGateOpen, mounted]);
  if (!mounted) {
    return null;
  }
  return <AuthLoginSheetContent loginGateOpen={loginGateOpen} />;
}

function AuthLoginSheetContent({ loginGateOpen }: { loginGateOpen: boolean }) {
  const { locale, t } = useI18n();
  const accent = useThemeAccent();
  const dataMode = useAuthStore((s) => s.dataMode);
  const loginGateReason = useAuthStore((s) => s.loginGateReason);
  const loginBusy = useAuthStore((s) => s.loginBusy);
  const userCodePrompt = useAuthStore((s) => s.userCodePrompt);
  const verificationUrl = useAuthStore((s) => s.verificationUrl);
  const closeLoginGate = useAuthStore((s) => s.closeLoginGate);
  const sendSmsCode = useAuthStore((s) => s.sendSmsCode);
  const signInWithSmsCode = useAuthStore((s) => s.signInWithSmsCode);
  const signInWithWeChatNative = useAuthStore((s) => s.signInWithWeChatNative);
  const signInWithAppleNative = useAuthStore((s) => s.signInWithAppleNative);
  const signInWithDeviceFlow = useAuthStore((s) => s.signInWithDeviceFlow);
  const loginCopy = resolveLoginGateCopy(loginGateReason, locale);

  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [consented, setConsented] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [activeProvider, setActiveProvider] = useState<ActiveLoginProvider>(null);
  const [phoneFocused, setPhoneFocused] = useState(false);
  const [otpFocused, setOtpFocused] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [authFeedback, setAuthFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(
    null,
  );
  const [prevLoginGateOpen, setPrevLoginGateOpen] = useState(loginGateOpen);
  const [prevLoginBusy, setPrevLoginBusy] = useState(loginBusy);
  const otpTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sheetSessionRef = useRef(0);
  const phoneInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const otpInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  if (prevLoginGateOpen !== loginGateOpen) {
    setPrevLoginGateOpen(loginGateOpen);
    if (!loginGateOpen) {
      setOtpInput('');
      setChallengeToken('');
      setConsented(false);
      setConsentError(false);
      setActiveProvider(null);
      setPhoneFocused(false);
      setOtpFocused(false);
      setSendingCode(false);
      setCooldown(0);
      setAuthFeedback(null);
    }
  }

  if (prevLoginBusy !== loginBusy) {
    setPrevLoginBusy(loginBusy);
    if (!loginBusy && activeProvider !== null) {
      setActiveProvider(null);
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

  const providers = useMemo(() => {
    const platform =
      Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
    return resolveVisibleAuthIconProviders({ platform, dataMode });
  }, [dataMode]);

  const openLegalDocument = (url: string) => {
    if (Platform.OS === 'web') {
      if (!openWebUrl(url) && typeof window !== 'undefined') {
        window.location.assign(url);
      }
      return;
    }
    void WebBrowser.openBrowserAsync(url);
  };

  const requireConsent = () => {
    if (consented) {
      setConsentError(false);
      return true;
    }
    setConsentError(true);
    setAuthFeedback({ kind: 'error', text: t('auth.consentRequired') });
    return false;
  };

  const handleSendCode = async () => {
    if (sendingCode || cooldown > 0 || loginBusy) return;
    if (!isValidCnMobile(phoneInput)) {
      setAuthFeedback({ kind: 'error', text: t('auth.invalidPhone') });
      return;
    }
    if (!requireConsent()) return;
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
        setAuthFeedback({ kind: 'ok', text: t('auth.mockCodeSent') });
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
      setAuthFeedback({ kind: 'error', text: t('auth.invalidPhone') });
      return;
    }
    if (!requireConsent()) return;
    if (!isValidSmsOtpCode(otpInput)) {
      setAuthFeedback({ kind: 'error', text: t('auth.invalidOtp') });
      return;
    }
    const activeSession = sheetSessionRef.current;
    setActiveProvider('sms');
    setAuthFeedback(null);
    try {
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
    } finally {
      if (activeSession === sheetSessionRef.current) {
        setActiveProvider((prev) => (prev === 'sms' ? null : prev));
      }
    }
  };

  const handleProviderPress = async (providerId: AuthIconProviderId) => {
    if (useAuthStore.getState().loginBusy) return;
    if (dataMode === 'live' || providerId !== 'browser') {
      if (!requireConsent()) return;
    }
    const activeSession = sheetSessionRef.current;
    setAuthFeedback(null);
    setActiveProvider(providerId);

    if (providerId === 'apple') {
      try {
        const result = await signInWithAppleNative();
        if (activeSession !== sheetSessionRef.current || !useAuthStore.getState().loginGateOpen) {
          return;
        }
        if (!result.ok && !result.cancelled && result.error) {
          setAuthFeedback({ kind: 'error', text: result.error });
        }
      } finally {
        if (activeSession === sheetSessionRef.current) {
          setActiveProvider((prev) => (prev === 'apple' ? null : prev));
        }
      }
      return;
    }

    if (providerId === 'wechat') {
      let fallbackToBrowser = false;
      try {
        const result = await signInWithWeChatNative();
        if (activeSession !== sheetSessionRef.current || !useAuthStore.getState().loginGateOpen) {
          return;
        }
        if (!result.ok) {
          if (result.fallbackToBrowser) {
            fallbackToBrowser = true;
          } else if (!result.cancelled && result.error) {
            setAuthFeedback({ kind: 'error', text: result.error });
          }
        }
      } finally {
        if (!fallbackToBrowser && activeSession === sheetSessionRef.current) {
          setActiveProvider((prev) => (prev === 'wechat' ? null : prev));
        }
      }
      if (!fallbackToBrowser) {
        return;
      }
      if (useAuthStore.getState().loginBusy) {
        return;
      }
    }

    try {
      await signInWithDeviceFlow();
    } finally {
      if (activeSession === sheetSessionRef.current) {
        setActiveProvider((prev) => (prev === providerId ? null : prev));
      }
    }
  };

  const canRequestCode = !sendingCode && cooldown <= 0 && !loginBusy;
  const anyInputFocused = phoneFocused || otpFocused;

  const renderProviderButton = (providerId: AuthIconProviderId) => {
    const busy = loginBusy && activeProvider === providerId;
    const dimmed = loginBusy && activeProvider !== providerId;
    const tone = AUTH_PROVIDER_TONES[providerId];
    const accessibilityLabel =
      providerId === 'apple'
        ? t('auth.appleLabel')
        : providerId === 'wechat'
          ? t('auth.wechatLabel')
          : dataMode === 'mock'
            ? t('auth.mockLoginLabel')
            : t('auth.browserLoginLabel');

    return (
      <SpringPressable
        key={providerId}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: loginBusy, busy }}
        disabled={loginBusy}
        haptic
        pressScale={0.96}
        onPress={() => void handleProviderPress(providerId)}
        style={[
          styles.providerCircle,
          { backgroundColor: tone.bg },
          dimmed && styles.providerDimmed,
        ]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={tone.fg} />
        ) : providerId === 'apple' ? (
          <Svg
            width={PROVIDER_ICON_SIZE}
            height={PROVIDER_ICON_SIZE}
            viewBox="-6.5 -2 44 44"
          >
            <Path d={APPLE_LOGO_PATH} fill={tone.fg} />
          </Svg>
        ) : providerId === 'wechat' ? (
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Path d={WECHAT_LOGO_PATH_BACK} fill={tone.fg} />
            <Path d={WECHAT_LOGO_PATH_FRONT} fill={tone.fg} />
          </Svg>
        ) : dataMode === 'mock' ? (
          <UserCheck size={20} color={tone.fg} strokeWidth={1.9} />
        ) : (
          <Globe size={20} color={tone.fg} strokeWidth={1.9} />
        )}
      </SpringPressable>
    );
  };

  return (
    <BottomSheetModal
      visible={loginGateOpen}
      title={loginCopy.title}
      presentation="overlay"
      onClose={closeLoginGate}
      footer={
        userCodePrompt ? (
          <>
            <InkButton
              label={t('common.cancel')}
              variant="secondary"
              onPress={closeLoginGate}
              style={{ flex: 1 }}
            />
            {Platform.OS === 'web' && verificationUrl ? (
              <InkButton
                label={t('auth.openAuthPage')}
                onPress={() => {
                  if (!openWebUrl(verificationUrl) && typeof window !== 'undefined') {
                    window.location.assign(verificationUrl);
                  }
                }}
                style={{ flex: 1 }}
              />
            ) : (
              <InkButton
                label={t('auth.waitingAuth')}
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
        <View style={styles.deviceCard}>
          <View style={[styles.codeBox, { borderColor: accent.border }]}>
            <Text style={styles.codeLabel}>{t('auth.deviceCode')}</Text>
            <Text style={[styles.codeValue, { color: accent.light }]}>{userCodePrompt}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.loginForm}>
          <View
            style={[
              styles.groupedFormCard,
              anyInputFocused && { borderColor: accent.border },
            ]}
          >
            <View style={styles.groupedRow}>
              <Text style={styles.phonePrefix}>+86</Text>
              <View style={styles.verticalDivider} />
              <TextInput
                ref={phoneInputRef}
                accessibilityLabel={t('auth.phoneLabel')}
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
                placeholder={t('auth.phonePlaceholder')}
                placeholderTextColor={COLORS.textMuted}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                returnKeyType="next"
                clearButtonMode="while-editing"
                maxLength={20}
                editable={!loginBusy}
                onSubmitEditing={() => otpInputRef.current?.focus()}
                style={styles.textInput}
              />
            </View>

            <View style={styles.groupedDivider} />

            <View style={styles.otpRow}>
              <TextInput
                ref={otpInputRef}
                accessibilityLabel={t('auth.otpLabel')}
                value={otpInput}
                onChangeText={(text) => {
                  setOtpInput(text.replace(/\D/g, '').slice(0, 6));
                  if (authFeedback?.kind === 'error') setAuthFeedback(null);
                }}
                onFocus={() => setOtpFocused(true)}
                onBlur={() => setOtpFocused(false)}
                placeholder={t('auth.otpPlaceholder')}
                placeholderTextColor={COLORS.textMuted}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                returnKeyType="done"
                maxLength={6}
                editable={!loginBusy}
                onSubmitEditing={() => void handleSmsSubmit()}
                style={styles.textInput}
              />
              <View style={styles.verticalDivider} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={cooldown > 0 ? t('auth.resendAfter', { seconds: cooldown }) : t('auth.getCode')}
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
                  {cooldown > 0 ? `${cooldown}s` : sendingCode ? t('auth.sending') : t('auth.getCode')}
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

          <InkButton
            label={t('auth.submit')}
            loading={loginBusy && activeProvider === 'sms'}
            disabled={loginBusy && activeProvider !== 'sms'}
            onPress={() => void handleSmsSubmit()}
            style={styles.loginPrimaryBtn}
          />

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerLabel}>{t('auth.otherMethods')}</Text>
            <View style={styles.dividerLine} />
          </View>

          <View style={styles.providerRow}>
            {providers.map(renderProviderButton)}
          </View>

          <View style={styles.consentRow}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={t('auth.consentLabel')}
              accessibilityState={{ checked: consented }}
              onPress={() => {
                setConsented((prev) => !prev);
                setConsentError(false);
                if (authFeedback?.kind === 'error') setAuthFeedback(null);
              }}
              style={styles.consentHit}
            >
              <View
                style={[
                  styles.consentCircle,
                  consentError && !consented && { borderColor: COLORS.error },
                  consented && {
                    backgroundColor: accent.primary,
                    borderColor: accent.primary,
                  },
                ]}
              >
                {consented ? <Check size={12} color={accent.onPrimary} strokeWidth={3} /> : null}
              </View>
            </Pressable>
            <View style={styles.consentTextWrap}>
              <Text style={styles.consentText}>{t('auth.consentPrefix')}</Text>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={t('billing.terms')}
                onPress={() => openLegalDocument(getTermsOfUseUrl())}
                style={styles.legalLinkHit}
              >
                <Text style={[styles.consentLink, { color: accent.light }]}>{t('billing.terms')}</Text>
              </Pressable>
              <Text style={styles.consentText}>{t('auth.consentAnd')}</Text>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={t('billing.privacy')}
                onPress={() => openLegalDocument(getPrivacyPolicyUrl())}
                style={styles.legalLinkHit}
              >
                <Text style={[styles.consentLink, { color: accent.light }]}>{t('billing.privacy')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  deviceCard: {
    ...SQUIRCLE,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.card,
    padding: 14,
    gap: 8,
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
    ...TYPOGRAPHY.micro,
    color: COLORS.textSecondary,
  },
  codeValue: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 2,
    fontVariant: ['tabular-nums'],
  },
  loginForm: {
    gap: 14,
  },
  groupedFormCard: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    overflow: 'hidden',
  },
  groupedRow: {
    minHeight: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  otpRow: {
    minHeight: 52,
    paddingLeft: 16,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  groupedDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
    backgroundColor: COLORS.borderLight,
  },
  verticalDivider: {
    width: StyleSheet.hairlineWidth,
    height: 18,
    backgroundColor: COLORS.borderStrong,
  },
  phonePrefix: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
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
    ...TYPOGRAPHY.label,
    fontVariant: ['tabular-nums'],
  },
  feedbackText: {
    ...TYPOGRAPHY.caption,
  },
  feedbackError: {
    color: COLORS.error,
  },
  feedbackOk: {
    color: COLORS.successText,
  },
  loginPrimaryBtn: {
    minHeight: 50,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 2,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.borderLight,
  },
  dividerLabel: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
  },
  providerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingVertical: 2,
  },
  providerCircle: {
    width: PROVIDER_ICON_SIZE,
    height: PROVIDER_ICON_SIZE,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  providerDimmed: {
    opacity: 0.42,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TOUCH_TARGET_MIN,
  },
  consentHit: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    marginRight: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentCircle: {
    width: 18,
    height: 18,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
    borderColor: COLORS.textMuted,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentTextWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    flexShrink: 1,
  },
  consentText: {
    ...TYPOGRAPHY.micro,
    fontWeight: '400',
    color: COLORS.textSecondary,
  },
  legalLinkHit: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 3,
    justifyContent: 'center',
  },
  consentLink: {
    ...TYPOGRAPHY.micro,
    fontWeight: '500',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
