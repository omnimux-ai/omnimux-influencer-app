import * as WebBrowser from 'expo-web-browser';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import {
  getApiBaseUrl,
  getAppEdition,
  getEditionCapabilities,
  getInitialDataMode,
  getWeChatAppId,
  getWeChatUniversalLink,
  type DataMode,
} from '@/config/env';
import {
  hasAdminTemplatePublishEntryAccess,
  hasAdminTemplatePublishPermission,
  isAdminUserRole,
} from '@/domain/influencer/admin-template-publish';
import {
  collectCatalogAppleProductIds,
  formatRestorePurchasesFeedback,
  getDefaultAppBillingCatalog,
  indexStoreKitProducts,
  isNonRenewingSubscription,
  resolveEffectiveCredits,
  selectRestoreTransactionIdsToFinish,
  syncBillingCatalogEligibility,
  type AppBillingCatalog,
  type AppBillingMe,
  type AppBillingProduct,
  type LocalizedStorePrice,
} from '@/domain/influencer/app-billing';
import { resolveRefreshedBalanceSnapshot } from '@/domain/influencer/balance-gate';
import {
  formatProfileUpdateError,
  MAX_ACCOUNT_DISPLAY_NAME_LENGTH,
  normalizeAccountAvatarUrl,
  validateAccountDisplayName,
} from '@/domain/influencer/account-profile';
import {
  classifyDeviceBrowserResult,
  evaluateWeChatNativePrecheck,
  formatNativeAuthErrorMessage,
  isSessionExpiredError,
  isValidCnMobile,
  isValidEmailAddress,
  isValidSmsOtpCode,
  maskCnMobileDisplay,
  maskEmailDisplay,
  normalizeCnMobileInput,
  normalizeEmailInput,
  validateWeChatNativeAuthResult,
  type LoginGateReason,
  type NativeAuthLoginOutcome,
} from '@/domain/influencer/auth-gate';
import {
  resolveBillingRefreshOutcome,
  resolvePurchaseAppAccountToken,
  summarizeDiagnosticError,
} from '@/domain/influencer/error-observability';
import {
  evaluateBootstrapScopeMigration,
  isLegacyUnscopedAccountKey,
  normalizeAccountOrigin,
  resolveAccountKeyFromSelf,
  shouldOptimisticallyPreHydrate,
  shouldRejectCrossOriginStoredToken,
  type AccountStorageScope,
} from '@/domain/influencer/identity-scope';
import { shouldClearTokenOnBootstrapError } from '@/domain/influencer/network-resilience';
import { rawQuotaToCredits } from '@/domain/influencer/pricing';
import {
  createPendingSubmission,
  evaluateWalletResume,
  type PendingPaywallSubmission,
} from '@/domain/influencer/wallet-recovery';
import { classifyTelemetryErrorCategory } from '@/domain/influencer/product-analytics';
import {
  captureProductEvent,
  noteProductAuthMethod,
} from '@/services/analytics/product-analytics';
import { gatewayApi } from '@/services/api/gateway-client';
import { clearAppQueryCache } from '@/services/api/query-client';
import { StarmiroAppleAuth } from '../../modules/starmiro-apple-auth';
import { StarmiroStoreKit } from '../../modules/starmiro-storekit';
import { StarmiroWeChatAuth } from '../../modules/starmiro-wechat-auth';
import { authorizeWithGoogleOidc } from '@/services/auth/google-auth';
import {
  createAppleAuthNonce,
  createOAuthState,
  revokeMobileAuthToken,
  sendEmailAuthCode,
  sendSmsAuthCode,
  signInWithAppleIdentityToken,
  signInWithGoogleIdToken,
  signInWithWeChatOpenAppCode,
  verifyEmailAuthLogin,
  verifySmsAuthLogin,
} from '@/services/auth/mobile-native-auth';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { tActive } from '@/i18n/translate';
import {
  checkDeviceLoginTokenOnce,
  clearStoredToken,
  dismissDeviceLoginBrowser,
  openDeviceLoginBrowser,
  pollDeviceLoginToken,
  readStoredSession,
  readStoredTokenOrigin,
  startDeviceLogin,
  writeStoredAccountKey,
  writeStoredToken,
  writeStoredTokenOrigin,
} from '@/services/auth/secure-session';
import { migrateLegacyAccountStorageScope } from '@/services/storage/account-scope-migration';
import { openWebUrl } from '@/services/web/web-storage';
import { useToastStore } from './toast-store';

// Backend device codes expire after 900s; 300s accommodates account switching and 2FA in the in-app browser.
export const DEVICE_LOGIN_POLL_TIMEOUT_MS = 300_000;

let activeDevicePollAbort: AbortController | null = null;
let authStateEpoch = 0;
let storeKitFetchEpoch = 0;
let lastSyncedStoreKitKey: string | null = null;
let inFlightStoreKitKey: string | null = null;
let inFlightStoreKitPromise: Promise<void> | null = null;
const pendingEarlyStoreKitTxs = new Map<
  string,
  { transactionId: string; jwsRepresentation: string }
>();
const inFlightStoreKitTxIds = new Set<string>();
const reportedFailedStoreKitTxIds = new Set<string>();
let sessionPreHydrateFn:
  | ((
      mode: DataMode,
      token: string | null,
      opts: { isGuest: boolean; accountKey: AccountStorageScope | null },
    ) => void)
  | null = null;

export function registerSessionPreHydrate(
  fn: (
    mode: DataMode,
    token: string | null,
    opts: { isGuest: boolean; accountKey: AccountStorageScope | null },
  ) => void,
): void {
  sessionPreHydrateFn = fn;
}

interface AuthState {
  initialized: boolean;
  dataMode: DataMode;
  token: string | null;
  accountKey: AccountStorageScope | null;
  isGuest: boolean;
  username: string;
  accountUsername: string;
  displayName: string;
  avatarUrl: string | null;
  userRole: number;
  isAdmin: boolean;
  canAccessAdminPublish: boolean;
  canPublishTemplates: boolean;
  mockAdminEnabled: boolean;
  phoneMasked: string | null;
  emailMasked: string | null;
  accountEmail: string | null;
  wechatOpenBound: boolean;
  googleBound: boolean;
  appleBound: boolean;
  rawQuota: number;
  credits: number;
  balanceSynced: boolean;
  bootstrapError: string | null;
  billingCatalog: AppBillingCatalog | null;
  billingMe: AppBillingMe | null;
  billingBusy: boolean;
  billingError: string | null;
  storeKitPrices: Record<string, LocalizedStorePrice>;
  storeKitPricesStatus: 'idle' | 'loading' | 'ready' | 'error';
  storeKitPricesError: string | null;
  onboardingGuideDismissed: boolean;
  loginGateOpen: boolean;
  loginGateReason: LoginGateReason;
  loginBusy: boolean;
  userCodePrompt: string | null;
  verificationUrl: string | null;
  paywallOpen: boolean;
  paywallAwaiting: boolean;
  awaitingWalletRefresh: boolean;
  pendingPaywall: PendingPaywallSubmission | null;
  pendingPaywallResumeFn: (() => Promise<void>) | null;

  bootstrap: () => Promise<void>;
  setDataMode: (mode: DataMode) => void;
  setMockAdminEnabled: (enabled: boolean) => void;
  openLoginGate: (reason?: LoginGateReason) => void;
  closeLoginGate: () => void;
  handleSessionExpired: (opts?: { deferGate?: boolean }) => Promise<void>;
  signInDemo: () => Promise<void>;
  signInWithDeviceFlow: () => Promise<void>;
  authorizeAdminTemplatePublish: () => Promise<boolean>;
  sendSmsCode: (
    phone: string,
  ) => Promise<
    | { ok: true; challengeToken: string; expiresIn: number; cooldown: number }
    | { ok: false; error: string }
  >;
  signInWithSmsCode: (params: {
    phone: string;
    challengeToken: string;
    code: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  sendEmailCode: (
    email: string,
  ) => Promise<
    | { ok: true; challengeToken: string; expiresIn: number; cooldown: number }
    | { ok: false; error: string }
  >;
  signInWithEmailCode: (params: {
    email: string;
    challengeToken: string;
    code: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  signInWithGoogleNative: () => Promise<
    { ok: true } | { ok: false; cancelled?: boolean; fallbackToBrowser?: boolean; error?: string }
  >;
  signInWithWeChatOpenCode: (code: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  signInWithWeChatNative: () => Promise<
    { ok: true } | { ok: false; cancelled?: boolean; error?: string }
  >;
  signInWithAppleToken: (params: {
    identityToken: string;
    rawNonce: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  signInWithAppleNative: () => Promise<
    { ok: true } | { ok: false; cancelled?: boolean; error?: string }
  >;
  applyDevAuthToken: (token: string) => Promise<boolean>;
  updateDisplayName: (
    rawName: string,
  ) => Promise<{ ok: true; displayName: string } | { ok: false; error: string }>;
  signOut: () => Promise<void>;
  refreshProfile: (opts?: { timeoutMs?: number; skipCatalog?: boolean }) => Promise<number | null>;
  refreshBilling: () => Promise<AppBillingMe | null>;
  syncStoreKitPrices: (
    catalogOverride?: AppBillingCatalog | null,
    opts?: { force?: boolean },
  ) => Promise<void>;
  purchaseProduct: (product: AppBillingProduct) => Promise<boolean>;
  restorePurchases: () => Promise<boolean>;
  drainUnfinishedStoreKitTransactions: () => Promise<void>;
  handleStoreKitTransactionUpdate: (
    jwsRepresentation: string,
    transactionId: string,
  ) => Promise<void>;
  dismissOnboardingGuide: () => void;
  markMockOnboardingMultiviewConsumed: () => void;
  openPaywall: (requiredCredits: number, onResume: () => Promise<void>, trigger?: string) => void;
  closePaywall: () => void;
  openWebWallet: () => Promise<void>;
  simulateMockTopup: (addedCredits?: number) => Promise<void>;
  resetMockCredits: () => void;
  checkWalletResume: () => Promise<boolean>;
}

const INITIAL_MOCK_CREDITS = 40;
const INITIAL_DATA_MODE = getInitialDataMode();

function createInitialMockBillingMe(permanentCredits = INITIAL_MOCK_CREDITS): AppBillingMe {
  const permQuota = permanentCredits * 50_000;
  return {
    enabled: true,
    app_account_token: '00000000-0000-5000-8000-000000000000',
    allow_gateway_wallet_fallback: getEditionCapabilities().allowIosWebWalletFallback,
    balances: {
      subscription_quota: 0,
      subscription_credits: 0,
      subscription_resets_at: 0,
      permanent_quota: permQuota,
      permanent_credits: permanentCredits,
      gateway_wallet_quota: 0,
      gateway_wallet_credits: 0,
      total_available_quota: permQuota,
      total_available_credits: permanentCredits,
    },
    subscription: null,
    onboarding: {
      free_multiview_2k_available: true,
      free_single_view_1k_available: true,
      status: 'eligible',
    },
    eligibility: {
      new_user_weekly_available: true,
    },
    benefits: {
      daily_styling_1k_used: 0,
      daily_styling_1k_limit: 0,
      daily_styling_1k_remaining: 0,
      unlimited_image_upscale: false,
      image_upscale_daily_used: 0,
      image_upscale_daily_soft_cap: 0,
      quarterly_2k_multiview_remaining: 0,
    },
  };
}

async function fetchOptionalAppBilling(
  token: string,
  opts?: { cachedCatalog?: AppBillingCatalog | null; timeoutMs?: number; skipCatalog?: boolean },
): Promise<{
  catalog: AppBillingCatalog | null;
  me: AppBillingMe | null;
  catalogError?: unknown;
  meError?: unknown;
}> {
  const reqOpts = opts?.timeoutMs ? { timeoutMs: opts.timeoutMs } : undefined;
  if (opts?.skipCatalog || opts?.cachedCatalog) {
    try {
      const me = await gatewayApi.fetchBillingMe(token, reqOpts);
      return {
        catalog: opts?.cachedCatalog ?? null,
        me,
      };
    } catch (meError) {
      console.warn('[auth-billing] fetchBillingMe failed', summarizeDiagnosticError(meError));
      return {
        catalog: opts?.cachedCatalog ?? null,
        me: null,
        meError,
      };
    }
  }
  const [catRes, meRes] = await Promise.allSettled([
    gatewayApi.fetchBillingCatalog(token, reqOpts),
    gatewayApi.fetchBillingMe(token, reqOpts),
  ]);
  const catalogError = catRes.status === 'rejected' ? catRes.reason : undefined;
  const meError = meRes.status === 'rejected' ? meRes.reason : undefined;
  if (catalogError !== undefined) {
    console.warn('[auth-billing] fetchBillingCatalog failed', summarizeDiagnosticError(catalogError));
  }
  if (meError !== undefined) {
    console.warn('[auth-billing] fetchBillingMe failed', summarizeDiagnosticError(meError));
  }
  return {
    catalog: catRes.status === 'fulfilled' ? catRes.value : null,
    me: meRes.status === 'fulfilled' ? meRes.value : null,
    ...(catalogError !== undefined ? { catalogError } : {}),
    ...(meError !== undefined ? { meError } : {}),
  };
}

function resolveMaskedEmail(
  me: { email_masked?: string; email?: string },
  fallback?: string,
): string | null {
  if (me.email_masked) return me.email_masked;
  if (fallback) return fallback;
  if (me.email) {
    const masked = maskEmailDisplay(me.email);
    return masked || null;
  }
  return null;
}

async function completeNativeAuthSession(
  outcome: NativeAuthLoginOutcome,
  flowEpoch: number,
  set: (partial: Partial<AuthState>) => void,
  get: () => AuthState,
  authMethod: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (outcome.kind === 'mfa_required') {
    return { ok: false, error: outcome.message };
  }
  const [me, billing] = await Promise.all([
    gatewayApi.fetchSelf(outcome.accessToken),
    fetchOptionalAppBilling(outcome.accessToken),
  ]);
  if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
    return { ok: false, error: tActive('store.referral.authChanged') };
  }
  const currentApiOrigin = getApiBaseUrl();
  const resolvedAccountKey = resolveAccountKeyFromSelf(me, currentApiOrigin);
  await writeStoredToken(outcome.accessToken, resolvedAccountKey, currentApiOrigin);
  if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
    return { ok: false, error: tActive('store.referral.authChanged') };
  }
  const effectiveQuota = billing.me?.enabled
    ? billing.me.balances.total_available_quota
    : me.quota;
  const nextAccountUsername = me.username.trim();
  const nextDisplayName = (me.display_name || '').trim();
  const nextAvatarUrl =
    normalizeAccountAvatarUrl(me.avatar_url) ??
    normalizeAccountAvatarUrl(outcome.user.avatar_url);
  noteProductAuthMethod(authMethod);
  set({
    isGuest: false,
    token: outcome.accessToken,
    accountKey: resolvedAccountKey,
    username: nextDisplayName || nextAccountUsername,
    accountUsername: nextAccountUsername,
    displayName: nextDisplayName,
    avatarUrl: nextAvatarUrl,
    userRole: typeof me.role === 'number' ? me.role : 0,
    isAdmin: isAdminUserRole(me.role),
    canAccessAdminPublish: hasAdminTemplatePublishEntryAccess(me),
    canPublishTemplates: hasAdminTemplatePublishPermission(me),
    phoneMasked: me.phone_masked || outcome.user.phone_masked || null,
    emailMasked: resolveMaskedEmail(me, outcome.user.email_masked),
    accountEmail: (me.email || '').trim() || null,
    wechatOpenBound: Boolean(me.wechat_open_bound ?? outcome.user.wechat_open_bound),
    googleBound: Boolean(me.google_bound ?? outcome.user.google_bound),
    appleBound: Boolean(me.apple_bound ?? outcome.user.apple_bound),
    rawQuota: effectiveQuota,
    credits: resolveEffectiveCredits(billing.me, rawQuotaToCredits(me.quota)),
    balanceSynced: true,
    billingCatalog: billing.catalog,
    billingMe: billing.me,
    billingError: null,
    onboardingGuideDismissed: false,
    bootstrapError: null,
    loginGateOpen: false,
    userCodePrompt: null,
    verificationUrl: null,
  });
  void get().syncStoreKitPrices(billing.catalog);
  void get().drainUnfinishedStoreKitTransactions();
  useToastStore
    .getState()
    .show(tActive('store.auth.signedIn'), 'success');
  return { ok: true };
}

export const useAuthStore = create<AuthState>((set, get) => ({
  initialized: false,
  dataMode: INITIAL_DATA_MODE,
  token: null,
  accountKey: null,
  isGuest: INITIAL_DATA_MODE === 'live',
  username: INITIAL_DATA_MODE === 'mock' ? tActive('store.auth.demoUser') : '',
  accountUsername: INITIAL_DATA_MODE === 'mock' ? 'demo_starmiro' : '',
  displayName: INITIAL_DATA_MODE === 'mock' ? tActive('store.auth.demoUser') : '',
  avatarUrl: null,
  userRole: 0,
  isAdmin: false,
  canAccessAdminPublish: false,
  canPublishTemplates: false,
  mockAdminEnabled: false,
  phoneMasked: null,
  emailMasked: null,
  accountEmail: null,
  wechatOpenBound: false,
  googleBound: false,
  appleBound: false,
  rawQuota: INITIAL_DATA_MODE === 'mock' ? INITIAL_MOCK_CREDITS * 50_000 : 0,
  credits: INITIAL_DATA_MODE === 'mock' ? INITIAL_MOCK_CREDITS : 0,
  balanceSynced: INITIAL_DATA_MODE === 'mock',
  bootstrapError: null,
  billingCatalog:
    INITIAL_DATA_MODE === 'mock' ? getDefaultAppBillingCatalog(getAppEdition()) : null,
  billingMe: INITIAL_DATA_MODE === 'mock' ? createInitialMockBillingMe() : null,
  billingBusy: false,
  billingError: null,
  storeKitPrices: {},
  storeKitPricesStatus: 'idle',
  storeKitPricesError: null,
  onboardingGuideDismissed: false,
  loginGateOpen: false,
  loginGateReason: 'generate',
  loginBusy: false,
  userCodePrompt: null,
  verificationUrl: null,
  paywallOpen: false,
  paywallAwaiting: false,
  awaitingWalletRefresh: false,
  pendingPaywall: null,
  pendingPaywallResumeFn: null,

  async bootstrap() {
    const epoch = ++authStateEpoch;
    const mode = get().dataMode;
    if (mode === 'mock') {
      set({
        initialized: true,
        accountKey: null,
        bootstrapError: null,
      });
      return;
    }
    const currentApiOrigin = getApiBaseUrl();
    const {
      token: stored,
      accountKey: storedAccountKey,
      tokenOrigin: storedTokenOrigin,
    } = await readStoredSession();
    if (epoch !== authStateEpoch || get().dataMode !== 'live') {
      return;
    }
    if (!stored || shouldRejectCrossOriginStoredToken(storedTokenOrigin, currentApiOrigin)) {
      if (stored) {
        await clearStoredToken();
        if (epoch !== authStateEpoch || get().dataMode !== 'live') {
          return;
        }
      } else {
        if (storedAccountKey) {
          void writeStoredAccountKey(null);
        }
        if (storedTokenOrigin) {
          void writeStoredTokenOrigin(null);
        }
      }
      set({
        initialized: true,
        isGuest: true,
        token: null,
        accountKey: null,
        username: '',
        accountUsername: '',
        displayName: '',
        avatarUrl: null,
        userRole: 0,
        isAdmin: false,
        canAccessAdminPublish: false,
        canPublishTemplates: false,
        phoneMasked: null,
        emailMasked: null,
        accountEmail: null,
        wechatOpenBound: false,
        googleBound: false,
        appleBound: false,
        credits: 0,
        rawQuota: 0,
        balanceSynced: false,
        bootstrapError: null,
      });
      sessionPreHydrateFn?.('live', null, { isGuest: true, accountKey: null });
      return;
    }
    // Commit known local credentials optimistically (keeping initialized: false) only when
    // the stored key is already host-scoped for the active API origin.
    if (shouldOptimisticallyPreHydrate(storedAccountKey, storedTokenOrigin, currentApiOrigin)) {
      set({
        token: stored,
        accountKey: storedAccountKey,
        isGuest: false,
        balanceSynced: false,
      });
      sessionPreHydrateFn?.('live', stored, { isGuest: false, accountKey: storedAccountKey });
    }
    try {
      const [me, billing] = await Promise.all([
        gatewayApi.fetchSelf(stored),
        fetchOptionalAppBilling(stored),
      ]);
      if (epoch !== authStateEpoch || get().dataMode !== 'live') {
        return;
      }
      const migration = evaluateBootstrapScopeMigration({
        storedAccountKey,
        storedTokenOrigin,
        currentApiOrigin,
        self: me,
      });
      const resolvedAccountKey = migration.targetKey;
      if (migration.shouldMigrateLegacy && migration.legacyKey && resolvedAccountKey) {
        await migrateLegacyAccountStorageScope(migration.legacyKey, resolvedAccountKey);
        if (epoch !== authStateEpoch || get().dataMode !== 'live') {
          return;
        }
      }
      if (resolvedAccountKey !== storedAccountKey) {
        await writeStoredAccountKey(resolvedAccountKey);
        if (epoch !== authStateEpoch || get().dataMode !== 'live') {
          return;
        }
      }
      const normalizedCurrentOrigin = normalizeAccountOrigin(currentApiOrigin);
      if (normalizedCurrentOrigin && storedTokenOrigin !== normalizedCurrentOrigin) {
        await writeStoredTokenOrigin(normalizedCurrentOrigin);
        if (epoch !== authStateEpoch || get().dataMode !== 'live') {
          return;
        }
      }
      const effectiveQuota = billing.me?.enabled
        ? billing.me.balances.total_available_quota
        : me.quota;
      const nextAccountUsername = me.username.trim();
      const nextDisplayName = (me.display_name || '').trim();
      const nextAvatarUrl = normalizeAccountAvatarUrl(me.avatar_url);
      set({
        initialized: true,
        token: stored,
        accountKey: resolvedAccountKey,
        isGuest: false,
        username: nextDisplayName || nextAccountUsername,
        accountUsername: nextAccountUsername,
        displayName: nextDisplayName,
        avatarUrl: nextAvatarUrl,
        userRole: typeof me.role === 'number' ? me.role : 0,
        isAdmin: isAdminUserRole(me.role),
        canAccessAdminPublish: hasAdminTemplatePublishEntryAccess(me),
        canPublishTemplates: hasAdminTemplatePublishPermission(me),
        phoneMasked: me.phone_masked || null,
        emailMasked: resolveMaskedEmail(me),
        accountEmail: (me.email || '').trim() || null,
        wechatOpenBound: Boolean(me.wechat_open_bound),
        googleBound: Boolean(me.google_bound),
        appleBound: Boolean(me.apple_bound),
        rawQuota: effectiveQuota,
        credits: resolveEffectiveCredits(billing.me, rawQuotaToCredits(me.quota)),
        balanceSynced: true,
        billingCatalog: billing.catalog,
        billingMe: billing.me,
        billingError: null,
        bootstrapError: null,
      });
      void get().drainUnfinishedStoreKitTransactions();
    } catch (error) {
      if (epoch !== authStateEpoch || get().dataMode !== 'live') {
        return;
      }
      if (shouldClearTokenOnBootstrapError(error)) {
        await clearStoredToken();
        if (epoch !== authStateEpoch || get().dataMode !== 'live') {
          return;
        }
        set({
          initialized: true,
          isGuest: true,
          token: null,
          accountKey: null,
          username: '',
          accountUsername: '',
          displayName: '',
          avatarUrl: null,
          userRole: 0,
          isAdmin: false,
          canAccessAdminPublish: false,
          canPublishTemplates: false,
          phoneMasked: null,
          emailMasked: null,
          accountEmail: null,
          wechatOpenBound: false,
          googleBound: false,
          appleBound: false,
          credits: 0,
          rawQuota: 0,
          balanceSynced: false,
          bootstrapError: null,
        });
        return;
      }
      // Preserve credentials on transient network/5xx errors without leaking Mock placeholders.
      const existingUsername = get().username;
      set({
        initialized: true,
        token: stored,
        accountKey: storedAccountKey,
        isGuest: false,
        userRole: 0,
        isAdmin: false,
        canAccessAdminPublish: false,
        canPublishTemplates: false,
        username:
          existingUsername &&
          existingUsername !== '内测体验官' &&
          existingUsername !== 'Preview Creator'
            ? existingUsername
            : tActive('store.auth.accountFallback'),
        bootstrapError:
          error instanceof Error ? error.message : tActive('store.auth.accountSyncError'),
      });
    }
  },

  setDataMode(mode) {
    authStateEpoch += 1;
    storeKitFetchEpoch += 1;
    lastSyncedStoreKitKey = null;
    inFlightStoreKitKey = null;
    inFlightStoreKitPromise = null;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    clearAppQueryCache();
    if (mode === 'mock') {
      const demoUser = tActive('store.auth.demoUser');
      set({
        dataMode: 'mock',
        initialized: true,
        token: null,
        accountKey: null,
        isGuest: false,
        username: demoUser,
        accountUsername: 'demo_starmiro',
        displayName: demoUser,
        avatarUrl: null,
        userRole: 0,
        isAdmin: false,
        canAccessAdminPublish: false,
        canPublishTemplates: false,
        mockAdminEnabled: false,
        phoneMasked: null,
        emailMasked: null,
        accountEmail: null,
        wechatOpenBound: false,
        googleBound: false,
        appleBound: false,
        rawQuota: INITIAL_MOCK_CREDITS * 50_000,
        credits: INITIAL_MOCK_CREDITS,
        balanceSynced: true,
        billingCatalog: getDefaultAppBillingCatalog(getAppEdition()),
        billingMe: createInitialMockBillingMe(),
        billingBusy: false,
        billingError: null,
        storeKitPrices: {},
        storeKitPricesStatus: 'idle',
        storeKitPricesError: null,
        onboardingGuideDismissed: false,
        bootstrapError: null,
        loginBusy: false,
        paywallOpen: false,
        paywallAwaiting: false,
        awaitingWalletRefresh: false,
        pendingPaywall: null,
        pendingPaywallResumeFn: null,
      });
    } else {
      set({
        dataMode: 'live',
        initialized: false,
        token: null,
        accountKey: null,
        isGuest: true,
        username: '',
        accountUsername: '',
        displayName: '',
        avatarUrl: null,
        userRole: 0,
        isAdmin: false,
        canAccessAdminPublish: false,
        canPublishTemplates: false,
        mockAdminEnabled: false,
        phoneMasked: null,
        emailMasked: null,
        accountEmail: null,
        wechatOpenBound: false,
        googleBound: false,
        appleBound: false,
        rawQuota: 0,
        credits: 0,
        balanceSynced: false,
        billingCatalog: null,
        billingMe: null,
        billingBusy: false,
        billingError: null,
        storeKitPrices: {},
        storeKitPricesStatus: 'idle',
        storeKitPricesError: null,
        onboardingGuideDismissed: false,
        bootstrapError: null,
        loginBusy: false,
        paywallOpen: false,
        paywallAwaiting: false,
        awaitingWalletRefresh: false,
        pendingPaywall: null,
        pendingPaywallResumeFn: null,
      });
      void get().bootstrap();
    }
  },

  setMockAdminEnabled(enabled) {
    if (get().dataMode !== 'mock') return;
    set({ mockAdminEnabled: enabled });
  },

  openLoginGate(reason) {
    captureProductEvent('login_gate_viewed', { reason: reason ?? 'generate' });
    set({
      loginGateOpen: true,
      loginGateReason: reason ?? 'generate',
      userCodePrompt: null,
      verificationUrl: null,
    });
  },

  closeLoginGate() {
    authStateEpoch += 1;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    void StarmiroWeChatAuth.cancelPendingAuth();
    set({
      loginGateOpen: false,
      loginBusy: false,
      userCodePrompt: null,
      verificationUrl: null,
    });
  },

  async handleSessionExpired(opts) {
    authStateEpoch += 1;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    reportedFailedStoreKitTxIds.clear();
    await clearStoredToken();
    clearAppQueryCache();
    set({
      isGuest: true,
      token: null,
      accountKey: null,
      username: '',
      accountUsername: '',
      displayName: '',
      avatarUrl: null,
      userRole: 0,
      isAdmin: false,
      canAccessAdminPublish: false,
      canPublishTemplates: false,
      phoneMasked: null,
      emailMasked: null,
      accountEmail: null,
      wechatOpenBound: false,
      googleBound: false,
      appleBound: false,
      credits: 0,
      rawQuota: 0,
      balanceSynced: false,
      billingCatalog: null,
      billingMe: null,
      billingError: null,
      onboardingGuideDismissed: false,
      bootstrapError: null,
      awaitingWalletRefresh: false,
      userCodePrompt: null,
      verificationUrl: null,
      ...(opts?.deferGate
        ? {}
        : { loginGateOpen: true, loginGateReason: 'session_expired' as LoginGateReason }),
    });
  },

  async signInDemo() {
    authStateEpoch += 1;
    await writeStoredToken('demo_mock_session_token');
    const demoUser = tActive('store.auth.demoUser');
    set({
      isGuest: false,
      token: 'demo_mock_session_token',
      accountKey: null,
      username: demoUser,
      accountUsername: 'demo_starmiro',
      displayName: demoUser,
      avatarUrl: null,
      userRole: 0,
      isAdmin: false,
      canAccessAdminPublish: false,
      canPublishTemplates: false,
      phoneMasked: null,
      emailMasked: null,
      accountEmail: null,
      wechatOpenBound: false,
      googleBound: false,
      appleBound: false,
      rawQuota: INITIAL_MOCK_CREDITS * 50_000,
      credits: INITIAL_MOCK_CREDITS,
      balanceSynced: true,
      billingCatalog: getDefaultAppBillingCatalog(getAppEdition()),
      billingMe: createInitialMockBillingMe(INITIAL_MOCK_CREDITS),
      onboardingGuideDismissed: false,
      bootstrapError: null,
      loginGateOpen: false,
      userCodePrompt: null,
    });
    useToastStore.getState().show(tActive('store.auth.demoSignedIn'), 'success');
  },

  async applyDevAuthToken(rawToken) {
    if (typeof __DEV__ === 'undefined' || !__DEV__) {
      return false;
    }
    const trimmed = rawToken.trim();
    if (!trimmed) {
      return false;
    }
    const claimEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    await writeStoredToken(trimmed);
    if (claimEpoch !== authStateEpoch) {
      return false;
    }
    set({
      dataMode: 'live',
      initialized: false,
      token: null,
      accountKey: null,
      isGuest: true,
      username: '',
      accountUsername: '',
      displayName: '',
      avatarUrl: null,
      userRole: 0,
      isAdmin: false,
      canAccessAdminPublish: false,
      canPublishTemplates: false,
      phoneMasked: null,
      emailMasked: null,
      accountEmail: null,
      wechatOpenBound: false,
      googleBound: false,
      appleBound: false,
      rawQuota: 0,
      credits: 0,
      balanceSynced: false,
      bootstrapError: null,
      loginGateOpen: false,
      loginBusy: false,
      userCodePrompt: null,
      verificationUrl: null,
      paywallOpen: false,
      paywallAwaiting: false,
      awaitingWalletRefresh: false,
      pendingPaywall: null,
      pendingPaywallResumeFn: null,
    });
    await get().bootstrap();
    const next = get();
    return Boolean(
      next.dataMode === 'live' && !next.isGuest && next.token && !next.bootstrapError,
    );
  },

  async signInWithDeviceFlow() {
    if (get().dataMode === 'mock') {
      await get().signInDemo();
      return;
    }
    if (!getEditionCapabilities().supportsBrowserLogin) {
      useToastStore.getState().show(tActive('store.auth.browserUnsupported'), 'error');
      return;
    }
    const flowEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    const abortController = new AbortController();
    activeDevicePollAbort = abortController;
    set({ loginBusy: true });

    try {
      const start = await startDeviceLogin();
      set({
        userCodePrompt: start.user_code,
        verificationUrl: start.verification_uri_complete,
      });

      type FlowOutcome =
        | { kind: 'token'; token: string }
        | { kind: 'error'; error: unknown }
        | { kind: 'browser_closed' }
        | { kind: 'browser_locked' };

      const pollOutcomePromise: Promise<FlowOutcome> = pollDeviceLoginToken(
        start.device_code,
        start.interval,
        DEVICE_LOGIN_POLL_TIMEOUT_MS,
        abortController.signal,
      )
        .then((token): FlowOutcome => ({ kind: 'token', token }))
        .catch((error): FlowOutcome => ({ kind: 'error', error }));

      const browserOutcomePromise: Promise<FlowOutcome> = openDeviceLoginBrowser(
        start.verification_uri_complete,
      )
        .then((result): Promise<FlowOutcome> | FlowOutcome => {
          const classified = classifyDeviceBrowserResult(result, Platform.OS);
          if (classified === 'opened_async') {
            return pollOutcomePromise;
          }
          if (classified === 'locked') {
            return { kind: 'browser_locked' };
          }
          return { kind: 'browser_closed' };
        })
        .catch((): FlowOutcome => ({ kind: 'browser_closed' }));

      const firstOutcome = await Promise.race([pollOutcomePromise, browserOutcomePromise]);

      let resolvedToken: string | null = null;
      if (firstOutcome.kind === 'token') {
        await dismissDeviceLoginBrowser();
        resolvedToken = firstOutcome.token;
      } else if (firstOutcome.kind === 'browser_locked') {
        abortController.abort();
        throw new Error(tActive('store.auth.browserAlreadyOpen'));
      } else if (firstOutcome.kind === 'error') {
        await dismissDeviceLoginBrowser();
        if (firstOutcome.error instanceof Error && firstOutcome.error.message === 'DEVICE_POLL_ABORTED') {
          return;
        }
        throw firstOutcome.error;
      } else {
        const finalCheck = await checkDeviceLoginTokenOnce(start.device_code);
        abortController.abort();
        if (finalCheck.status === 'approved') {
          resolvedToken = finalCheck.token;
        } else if (finalCheck.status === 'denied') {
          throw new Error(finalCheck.message);
        } else {
          set({ userCodePrompt: null });
          useToastStore.getState().show(tActive('store.auth.webAuthPending'), 'info');
          return;
        }
      }

      abortController.abort();
      const [me, billing] = await Promise.all([
        gatewayApi.fetchSelf(resolvedToken),
        fetchOptionalAppBilling(resolvedToken),
      ]);
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return;
      }
      const currentApiOrigin = getApiBaseUrl();
      const resolvedAccountKey = resolveAccountKeyFromSelf(me, currentApiOrigin);
      await writeStoredToken(resolvedToken, resolvedAccountKey, currentApiOrigin);
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return;
      }
      const effectiveQuota = billing.me?.enabled
        ? billing.me.balances.total_available_quota
        : me.quota;
      const nextAccountUsername = me.username.trim();
      const nextDisplayName = (me.display_name || '').trim();
      const nextAvatarUrl = normalizeAccountAvatarUrl(me.avatar_url);
      noteProductAuthMethod('browser_device');
      set({
        isGuest: false,
        token: resolvedToken,
        accountKey: resolvedAccountKey,
        username: nextDisplayName || nextAccountUsername,
        accountUsername: nextAccountUsername,
        displayName: nextDisplayName,
        avatarUrl: nextAvatarUrl,
        userRole: typeof me.role === 'number' ? me.role : 0,
        isAdmin: isAdminUserRole(me.role),
        canAccessAdminPublish: hasAdminTemplatePublishEntryAccess(me),
        canPublishTemplates: hasAdminTemplatePublishPermission(me),
        phoneMasked: me.phone_masked || null,
        emailMasked: resolveMaskedEmail(me),
        accountEmail: (me.email || '').trim() || null,
        wechatOpenBound: Boolean(me.wechat_open_bound),
        googleBound: Boolean(me.google_bound),
        appleBound: Boolean(me.apple_bound),
        rawQuota: effectiveQuota,
        credits: resolveEffectiveCredits(billing.me, rawQuotaToCredits(me.quota)),
        balanceSynced: true,
        billingCatalog: billing.catalog,
        billingMe: billing.me,
        billingError: null,
        onboardingGuideDismissed: false,
        bootstrapError: null,
        loginGateOpen: false,
        userCodePrompt: null,
        verificationUrl: null,
      });
      void get().syncStoreKitPrices(billing.catalog);
      void get().drainUnfinishedStoreKitTransactions();
      useToastStore.getState().show(tActive('store.auth.signedIn'), 'success');
    } catch (err) {
      abortController.abort();
      captureProductEvent('login_failed', {
        auth_method: 'browser_device',
        error_category: classifyTelemetryErrorCategory(err),
      });
      set({ userCodePrompt: null, verificationUrl: null });
      const msg = err instanceof Error ? err.message : tActive('store.auth.signInFailed');
      useToastStore.getState().show(msg, 'error');
    } finally {
      if (activeDevicePollAbort === abortController) {
        activeDevicePollAbort = null;
      }
      if (flowEpoch === authStateEpoch) {
        set({ loginBusy: false });
      }
    }
  },

  async authorizeAdminTemplatePublish() {
    if (get().dataMode !== 'live') {
      return false;
    }
    const expectedAccountKey = get().accountKey;
    const flowEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    const abortController = new AbortController();
    activeDevicePollAbort = abortController;
    set({ loginBusy: true });

    const isStale = () => flowEpoch !== authStateEpoch || get().dataMode !== 'live';

    try {
      const start = await startDeviceLogin({ scopeProfile: 'influencer_admin' });
      if (isStale()) {
        return false;
      }
      set({
        userCodePrompt: start.user_code,
        verificationUrl: start.verification_uri_complete,
      });

      type FlowOutcome =
        | { kind: 'token'; token: string }
        | { kind: 'error'; error: unknown }
        | { kind: 'browser_closed' }
        | { kind: 'browser_locked' };

      const pollOutcomePromise: Promise<FlowOutcome> = pollDeviceLoginToken(
        start.device_code,
        start.interval,
        DEVICE_LOGIN_POLL_TIMEOUT_MS,
        abortController.signal,
      )
        .then((token): FlowOutcome => ({ kind: 'token', token }))
        .catch((error): FlowOutcome => ({ kind: 'error', error }));

      const browserOutcomePromise: Promise<FlowOutcome> = openDeviceLoginBrowser(
        start.verification_uri_complete,
      )
        .then((result): Promise<FlowOutcome> | FlowOutcome => {
          const classified = classifyDeviceBrowserResult(result, Platform.OS);
          if (classified === 'opened_async') {
            return pollOutcomePromise;
          }
          if (classified === 'locked') {
            return { kind: 'browser_locked' };
          }
          return { kind: 'browser_closed' };
        })
        .catch((): FlowOutcome => ({ kind: 'browser_closed' }));

      const firstOutcome = await Promise.race([pollOutcomePromise, browserOutcomePromise]);
      if (isStale()) {
        abortController.abort();
        return false;
      }

      let resolvedToken: string | null = null;
      if (firstOutcome.kind === 'token') {
        await dismissDeviceLoginBrowser();
        if (isStale()) {
          abortController.abort();
          return false;
        }
        resolvedToken = firstOutcome.token;
      } else if (firstOutcome.kind === 'browser_locked') {
        abortController.abort();
        throw new Error(tActive('store.auth.browserAlreadyOpen'));
      } else if (firstOutcome.kind === 'error') {
        await dismissDeviceLoginBrowser();
        if (
          isStale() ||
          (firstOutcome.error instanceof Error && firstOutcome.error.message === 'DEVICE_POLL_ABORTED')
        ) {
          return false;
        }
        throw firstOutcome.error;
      } else {
        const finalCheck = await checkDeviceLoginTokenOnce(start.device_code);
        abortController.abort();
        if (isStale()) {
          return false;
        }
        if (finalCheck.status === 'approved') {
          resolvedToken = finalCheck.token;
        } else if (finalCheck.status === 'denied') {
          throw new Error(finalCheck.message);
        } else {
          set({ userCodePrompt: null, verificationUrl: null });
          useToastStore.getState().show(tActive('store.auth.webAuthPending'), 'info');
          return false;
        }
      }

      abortController.abort();
      const me = await gatewayApi.fetchSelf(resolvedToken);
      if (isStale()) {
        return false;
      }
      const currentApiOrigin = getApiBaseUrl();
      const resolvedAccountKey = resolveAccountKeyFromSelf(me, currentApiOrigin);
      const granted = hasAdminTemplatePublishPermission(me);
      if (expectedAccountKey && resolvedAccountKey && resolvedAccountKey !== expectedAccountKey) {
        set({ userCodePrompt: null, verificationUrl: null });
        useToastStore.getState().show(tActive('store.auth.webAuthMismatch'), 'error');
        return false;
      }
      if (!granted) {
        set({ userCodePrompt: null, verificationUrl: null });
        useToastStore.getState().show(tActive('store.auth.noPublishPerm'), 'error');
        return false;
      }
      const billing = await fetchOptionalAppBilling(resolvedToken);
      if (isStale()) {
        return false;
      }
      await writeStoredToken(resolvedToken, resolvedAccountKey, currentApiOrigin);
      if (isStale()) {
        return false;
      }
      const effectiveQuota = billing.me?.enabled
        ? billing.me.balances.total_available_quota
        : me.quota;
      const nextAccountUsername = me.username.trim();
      const nextDisplayName = (me.display_name || '').trim();
      const nextAvatarUrl = normalizeAccountAvatarUrl(me.avatar_url);
      set({
        isGuest: false,
        token: resolvedToken,
        accountKey: resolvedAccountKey,
        username: nextDisplayName || nextAccountUsername,
        accountUsername: nextAccountUsername,
        displayName: nextDisplayName,
        avatarUrl: nextAvatarUrl,
        userRole: typeof me.role === 'number' ? me.role : 0,
        isAdmin: isAdminUserRole(me.role),
        canAccessAdminPublish: true,
        canPublishTemplates: true,
        phoneMasked: me.phone_masked || null,
        emailMasked: resolveMaskedEmail(me),
        accountEmail: (me.email || '').trim() || null,
        wechatOpenBound: Boolean(me.wechat_open_bound),
        googleBound: Boolean(me.google_bound),
        appleBound: Boolean(me.apple_bound),
        rawQuota: effectiveQuota,
        credits: resolveEffectiveCredits(billing.me, rawQuotaToCredits(me.quota)),
        balanceSynced: true,
        billingCatalog: billing.catalog ?? get().billingCatalog,
        billingMe: billing.me ?? get().billingMe,
        bootstrapError: null,
        userCodePrompt: null,
        verificationUrl: null,
      });
      void get().syncStoreKitPrices(billing.catalog ?? get().billingCatalog);
      return true;
    } catch (err) {
      abortController.abort();
      if (!isStale()) {
        set({ userCodePrompt: null, verificationUrl: null });
        const msg = err instanceof Error ? err.message : tActive('store.auth.authFailed');
        useToastStore.getState().show(msg, 'error');
      }
      return false;
    } finally {
      if (activeDevicePollAbort === abortController) {
        activeDevicePollAbort = null;
      }
      if (flowEpoch === authStateEpoch) {
        set({ loginBusy: false });
      }
    }
  },

  async sendSmsCode(phone) {
    if (!isValidCnMobile(phone)) {
      return { ok: false, error: tActive('store.auth.invalidCnMobile') };
    }
    const normalized = normalizeCnMobileInput(phone);
    if (get().dataMode === 'mock') {
      return { ok: true, challengeToken: 'mock_sms_challenge', expiresIn: 300, cooldown: 60 };
    }
    try {
      const sent = await sendSmsAuthCode(normalized, { intent: 'login' });
      return {
        ok: true,
        challengeToken: sent.challenge_token,
        expiresIn: sent.expires_in,
        cooldown: sent.cooldown,
      };
    } catch (err) {
      return { ok: false, error: formatNativeAuthErrorMessage(err, getActiveLocaleSnapshot(), getAppEdition()) };
    }
  },

  async signInWithSmsCode({ phone, challengeToken, code }) {
    if (!isValidCnMobile(phone)) {
      return { ok: false, error: tActive('store.auth.invalidCnMobile') };
    }
    if (!isValidSmsOtpCode(code)) {
      return { ok: false, error: tActive('store.auth.invalidOtp6') };
    }
    const normalized = normalizeCnMobileInput(phone);
    if (get().dataMode === 'mock') {
      set({ loginBusy: true });
      try {
        await get().signInDemo();
        const masked = maskCnMobileDisplay(normalized);
        set({
          phoneMasked: masked,
          accountUsername: 'sms_demo1234',
          displayName: masked,
          username: masked,
        });
        return { ok: true };
      } finally {
        set({ loginBusy: false });
      }
    }
    if (!challengeToken.trim()) {
      return { ok: false, error: tActive('store.auth.requestSmsFirst') };
    }
    const flowEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    set({ loginBusy: true });
    try {
      const outcome = await verifySmsAuthLogin({
        phone: normalized,
        challengeToken,
        code: code.trim(),
      });
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, error: tActive('store.auth.cancelled') };
      }
      return await completeNativeAuthSession(outcome, flowEpoch, set, get, 'sms');
    } catch (err) {
      if (flowEpoch !== authStateEpoch) {
        return { ok: false, error: tActive('store.auth.cancelled') };
      }
      captureProductEvent('login_failed', {
        auth_method: 'sms',
        error_category: classifyTelemetryErrorCategory(err),
      });
      return { ok: false, error: formatNativeAuthErrorMessage(err, getActiveLocaleSnapshot(), getAppEdition()) };
    } finally {
      if (flowEpoch === authStateEpoch) {
        set({ loginBusy: false });
      }
    }
  },

  async sendEmailCode(email) {
    const locale = getActiveLocaleSnapshot();
    if (!isValidEmailAddress(email)) {
      return {
        ok: false,
        error: tActive('store.auth.invalidEmail'),
      };
    }
    const normalized = normalizeEmailInput(email);
    if (get().dataMode === 'mock') {
      return { ok: true, challengeToken: 'mock_email_challenge', expiresIn: 300, cooldown: 60 };
    }
    try {
      const sent = await sendEmailAuthCode(normalized, { intent: 'login' });
      return {
        ok: true,
        challengeToken: sent.challenge_token,
        expiresIn: sent.expires_in,
        cooldown: sent.cooldown,
      };
    } catch (err) {
      return { ok: false, error: formatNativeAuthErrorMessage(err, locale, getAppEdition()) };
    }
  },

  async signInWithEmailCode({ email, challengeToken, code }) {
    const locale = getActiveLocaleSnapshot();
    if (!isValidEmailAddress(email)) {
      return {
        ok: false,
        error: tActive('store.auth.invalidEmail'),
      };
    }
    if (!isValidSmsOtpCode(code)) {
      return {
        ok: false,
        error: tActive('store.auth.invalidOtp6'),
      };
    }
    const normalized = normalizeEmailInput(email);
    if (get().dataMode === 'mock') {
      set({ loginBusy: true });
      try {
        await get().signInDemo();
        const masked = maskEmailDisplay(normalized);
        set({
          emailMasked: masked,
          accountEmail: normalized,
          accountUsername: 'eml_demo1234',
          displayName: masked,
          username: masked,
        });
        return { ok: true };
      } finally {
        set({ loginBusy: false });
      }
    }
    if (!challengeToken.trim()) {
      return {
        ok: false,
        error: tActive('store.auth.requestEmailFirst'),
      };
    }
    const flowEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    set({ loginBusy: true });
    try {
      const outcome = await verifyEmailAuthLogin({
        email: normalized,
        challengeToken,
        code: code.trim(),
      });
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, error: tActive('store.auth.cancelled') };
      }
      return await completeNativeAuthSession(outcome, flowEpoch, set, get, 'email');
    } catch (err) {
      if (flowEpoch !== authStateEpoch) {
        return { ok: false, error: tActive('store.auth.cancelled') };
      }
      captureProductEvent('login_failed', {
        auth_method: 'email',
        error_category: classifyTelemetryErrorCategory(err),
      });
      return { ok: false, error: formatNativeAuthErrorMessage(err, locale, getAppEdition()) };
    } finally {
      if (flowEpoch === authStateEpoch) {
        set({ loginBusy: false });
      }
    }
  },

  async signInWithGoogleNative() {
    const locale = getActiveLocaleSnapshot();
    if (get().loginBusy) {
      return {
        ok: false,
        error: tActive('store.auth.busy'),
      };
    }
    if (get().dataMode === 'mock') {
      set({ loginBusy: true });
      try {
        await get().signInDemo();
        set({ googleBound: true, emailMasked: 'cr***@gmail.com' });
        return { ok: true };
      } finally {
        set({ loginBusy: false });
      }
    }
    const flowEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    set({ loginBusy: true });
    let handoffToBrowser = false;
    try {
      const result = await authorizeWithGoogleOidc();
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, cancelled: true };
      }
      if (result.status === 'cancelled') {
        captureProductEvent('login_failed', { auth_method: 'google', error_category: 'cancelled' });
        return { ok: false, cancelled: true };
      }
      if (result.status === 'fallback_browser') {
        handoffToBrowser = true;
        return { ok: false, fallbackToBrowser: true };
      }
      const outcome = await signInWithGoogleIdToken({
        idToken: result.idToken,
        rawNonce: result.rawNonce,
      });
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, cancelled: true };
      }
      return await completeNativeAuthSession(outcome, flowEpoch, set, get, 'google');
    } catch (err) {
      if (flowEpoch !== authStateEpoch) {
        return { ok: false, cancelled: true };
      }
      captureProductEvent('login_failed', {
        auth_method: 'google',
        error_category: classifyTelemetryErrorCategory(err),
      });
      return { ok: false, error: formatNativeAuthErrorMessage(err, locale, getAppEdition()) };
    } finally {
      if (flowEpoch === authStateEpoch || handoffToBrowser) {
        set({ loginBusy: false });
      }
    }
  },

  async signInWithWeChatOpenCode(code) {
    const trimmed = code.trim();
    if (!trimmed) {
      return { ok: false, error: tActive('store.auth.wechatMissingCred') };
    }
    if (get().dataMode === 'mock') {
      await get().signInDemo();
      set({ wechatOpenBound: true });
      return { ok: true };
    }
    const flowEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    set({ loginBusy: true });
    try {
      const outcome = await signInWithWeChatOpenAppCode(trimmed);
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, error: tActive('store.auth.cancelled') };
      }
      return await completeNativeAuthSession(outcome, flowEpoch, set, get, 'wechat');
    } catch (err) {
      if (flowEpoch !== authStateEpoch) {
        return { ok: false, error: tActive('store.auth.cancelled') };
      }
      captureProductEvent('login_failed', {
        auth_method: 'wechat',
        error_category: classifyTelemetryErrorCategory(err),
      });
      return { ok: false, error: formatNativeAuthErrorMessage(err, getActiveLocaleSnapshot(), getAppEdition()) };
    } finally {
      if (flowEpoch === authStateEpoch) {
        set({ loginBusy: false });
      }
    }
  },

  async signInWithWeChatNative() {
    if (!getEditionCapabilities().supportsWeChatLogin) {
      return {
        ok: false,
        error: tActive('store.auth.wechatUnsupported'),
      };
    }
    const appId = getWeChatAppId();
    const precheck = evaluateWeChatNativePrecheck({
      loginBusy: get().loginBusy,
      dataMode: get().dataMode,
      appId,
    });
    if (precheck === 'busy') {
      return { ok: false, error: tActive('store.auth.busy') };
    }
    if (precheck === 'mock') {
      set({ loginBusy: true });
      try {
        return await get().signInWithWeChatOpenCode('mock_wechat_code');
      } finally {
        set({ loginBusy: false });
      }
    }
    if (precheck === 'unconfigured' || !appId) {
      return {
        ok: false,
        error: formatNativeAuthErrorMessage(
          new Error('WeChat app ID is not configured'),
          getActiveLocaleSnapshot(),
          getAppEdition(),
        ),
      };
    }
    const universalLink = getWeChatUniversalLink();
    const flowEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    set({ loginBusy: true });
    try {
      const state = await createOAuthState();
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, cancelled: true };
      }
      const result = await StarmiroWeChatAuth.authorize({
        appId,
        universalLink,
        state,
      });
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, cancelled: true };
      }
      const validated = validateWeChatNativeAuthResult(result, state);
      if (!validated.ok) {
        captureProductEvent('login_failed', {
          auth_method: 'wechat',
          error_category: validated.cancelled ? 'cancelled' : classifyTelemetryErrorCategory(validated.error),
        });
        return validated;
      }
      if (Platform.OS !== 'web') {
        if (
          (AppState.currentState === 'background' || AppState.currentState === 'inactive') &&
          typeof AppState.addEventListener === 'function'
        ) {
          await new Promise<void>((resolve) => {
            let settled = false;
            let timer: ReturnType<typeof setTimeout> | null = null;
            const sub = AppState.addEventListener('change', (nextState) => {
              if (nextState === 'active' && !settled) {
                settled = true;
                if (timer) clearTimeout(timer);
                sub.remove();
                resolve();
              }
            });
            timer = setTimeout(() => {
              if (!settled) {
                settled = true;
                sub.remove();
                resolve();
              }
            }, 1_500);
          });
        }
        await new Promise((resolve) => setTimeout(resolve, 150));
        if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
          return { ok: false, cancelled: true };
        }
      }
      const outcome = await signInWithWeChatOpenAppCode(validated.code);
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, cancelled: true };
      }
      return await completeNativeAuthSession(outcome, flowEpoch, set, get, 'wechat');
    } catch (err) {
      if (flowEpoch !== authStateEpoch) {
        return { ok: false, cancelled: true };
      }
      captureProductEvent('login_failed', {
        auth_method: 'wechat',
        error_category: classifyTelemetryErrorCategory(err),
      });
      return { ok: false, error: formatNativeAuthErrorMessage(err, getActiveLocaleSnapshot(), getAppEdition()) };
    } finally {
      if (flowEpoch === authStateEpoch) {
        set({ loginBusy: false });
      }
    }
  },

  async signInWithAppleToken({ identityToken, rawNonce }) {
    if (!identityToken.trim() || !rawNonce.trim()) {
      return { ok: false, error: tActive('store.auth.appleMissingCred') };
    }
    if (get().dataMode === 'mock') {
      await get().signInDemo();
      set({
        appleBound: true,
        accountUsername: 'apl_demo1234',
        displayName: 'Apple User',
        username: 'Apple User',
      });
      return { ok: true };
    }
    const flowEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    set({ loginBusy: true });
    try {
      const outcome = await signInWithAppleIdentityToken({
        identityToken: identityToken.trim(),
        rawNonce: rawNonce.trim(),
      });
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, error: tActive('store.auth.cancelled') };
      }
      return await completeNativeAuthSession(outcome, flowEpoch, set, get, 'apple');
    } catch (err) {
      if (flowEpoch !== authStateEpoch) {
        return { ok: false, error: tActive('store.auth.cancelled') };
      }
      captureProductEvent('login_failed', {
        auth_method: 'apple',
        error_category: classifyTelemetryErrorCategory(err),
      });
      return { ok: false, error: formatNativeAuthErrorMessage(err, getActiveLocaleSnapshot(), getAppEdition()) };
    } finally {
      if (flowEpoch === authStateEpoch) {
        set({ loginBusy: false });
      }
    }
  },

  async signInWithAppleNative() {
    if (get().dataMode === 'mock') {
      return get().signInWithAppleToken({
        identityToken: 'mock_apple_identity_token',
        rawNonce: 'mock_apple_raw_nonce',
      });
    }
    if (!StarmiroAppleAuth.isNativeAvailable()) {
      return {
        ok: false,
        error: tActive(
          getEditionCapabilities().supportsBrowserLogin
            ? 'store.auth.appleUnavailable'
            : 'store.auth.appleUnavailableCn',
        ),
      };
    }
    const flowEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    set({ loginBusy: true });
    try {
      const { rawNonce, nonceHash } = await createAppleAuthNonce();
      const result = await StarmiroAppleAuth.signIn(nonceHash);
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, cancelled: true };
      }
      if (result.status === 'cancelled') {
        captureProductEvent('login_failed', { auth_method: 'apple', error_category: 'cancelled' });
        return { ok: false, cancelled: true };
      }
      const outcome = await signInWithAppleIdentityToken({
        identityToken: result.identityToken,
        rawNonce,
        displayName: result.fullName,
      });
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return { ok: false, cancelled: true };
      }
      return await completeNativeAuthSession(outcome, flowEpoch, set, get, 'apple');
    } catch (err) {
      if (flowEpoch !== authStateEpoch) {
        return { ok: false, cancelled: true };
      }
      captureProductEvent('login_failed', {
        auth_method: 'apple',
        error_category: classifyTelemetryErrorCategory(err),
      });
      return { ok: false, error: formatNativeAuthErrorMessage(err, getActiveLocaleSnapshot(), getAppEdition()) };
    } finally {
      if (flowEpoch === authStateEpoch) {
        set({ loginBusy: false });
      }
    }
  },

  async updateDisplayName(rawName) {
    const locale = getActiveLocaleSnapshot();
    const validated = validateAccountDisplayName(rawName);
    if (!validated.ok) {
      return {
        ok: false,
        error: tActive(
          validated.code === 'empty'
            ? 'me.editDisplayNameEmpty'
            : 'me.editDisplayNameTooLong',
          { max: MAX_ACCOUNT_DISPLAY_NAME_LENGTH },
        ),
      };
    }
    const mode = get().dataMode;
    if (mode === 'mock') {
      set({
        displayName: validated.value,
        username: validated.value,
      });
      return { ok: true, displayName: validated.value };
    }
    const token = get().token;
    if (!token || get().isGuest) {
      return {
        ok: false,
        error: formatProfileUpdateError({ status: 401 }, locale),
      };
    }
    const flowEpoch = authStateEpoch;
    try {
      const updated = await gatewayApi.updateProfileDisplayName(token, validated.value);
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live' || get().token !== token) {
        return { ok: false, error: tActive('store.referral.authChanged') };
      }
      const nextDisplayName = (updated.display_name || validated.value).trim();
      const nextAccountUsername =
        typeof updated.username === 'string' && updated.username.trim()
          ? updated.username.trim()
          : get().accountUsername;
      const parsedUpdatedAvatar = normalizeAccountAvatarUrl(updated.avatar_url);
      const nextAvatarUrl = parsedUpdatedAvatar ?? get().avatarUrl;
      set({
        displayName: nextDisplayName,
        accountUsername: nextAccountUsername,
        username: nextDisplayName || nextAccountUsername,
        avatarUrl: nextAvatarUrl,
      });
      return { ok: true, displayName: nextDisplayName };
    } catch (err) {
      if (flowEpoch === authStateEpoch && get().token === token && isSessionExpiredError(err)) {
        await get().handleSessionExpired({ deferGate: true });
      }
      return { ok: false, error: formatProfileUpdateError(err, locale) };
    }
  },

  async signOut() {
    const currentToken = get().token;
    const mode = get().dataMode;
    const signOutEpoch = ++authStateEpoch;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    pendingEarlyStoreKitTxs.clear();
    reportedFailedStoreKitTxIds.clear();
    if (mode === 'live' && currentToken) {
      void revokeMobileAuthToken(currentToken);
    }
    await clearStoredToken();
    if (signOutEpoch !== authStateEpoch) {
      return;
    }
    noteProductAuthMethod(null);
    clearAppQueryCache();
    set({
      isGuest: true,
      token: null,
      accountKey: null,
      username: '',
      accountUsername: '',
      displayName: '',
      avatarUrl: null,
      userRole: 0,
      isAdmin: false,
      canAccessAdminPublish: false,
      canPublishTemplates: false,
      phoneMasked: null,
      emailMasked: null,
      accountEmail: null,
      wechatOpenBound: false,
      googleBound: false,
      appleBound: false,
      credits: 0,
      rawQuota: 0,
      balanceSynced: false,
      billingCatalog: null,
      billingMe: null,
      billingError: null,
      onboardingGuideDismissed: false,
      bootstrapError: null,
      awaitingWalletRefresh: false,
    });
    useToastStore.getState().show(tActive('store.auth.signedOut'), 'info');
  },

  async refreshProfile(opts) {
    const { dataMode, token } = get();
    if (dataMode === 'mock') return get().rawQuota;
    if (!token) return null;
    const reqOpts = opts?.timeoutMs ? { timeoutMs: opts.timeoutMs } : undefined;
    try {
      const [me, billing] = await Promise.all([
        gatewayApi.fetchSelf(token, reqOpts),
        fetchOptionalAppBilling(token, {
          cachedCatalog: get().billingCatalog,
          timeoutMs: opts?.timeoutMs,
          skipCatalog: opts?.skipCatalog,
        }),
      ]);
      if (get().dataMode !== 'live' || get().token !== token) {
        return null;
      }
      const currentApiOrigin = getApiBaseUrl();
      const prevAccountKey = get().accountKey;
      const storedTokenOrigin = isLegacyUnscopedAccountKey(prevAccountKey)
        ? await readStoredTokenOrigin()
        : null;
      if (get().dataMode !== 'live' || get().token !== token) {
        return null;
      }
      if (
        isLegacyUnscopedAccountKey(prevAccountKey) &&
        shouldRejectCrossOriginStoredToken(storedTokenOrigin, currentApiOrigin)
      ) {
        await get().handleSessionExpired({ deferGate: true });
        return null;
      }
      const migration = evaluateBootstrapScopeMigration({
        storedAccountKey: prevAccountKey,
        storedTokenOrigin,
        currentApiOrigin,
        self: me,
      });
      const resolvedAccountKey = migration.targetKey;
      if (migration.shouldMigrateLegacy && migration.legacyKey && resolvedAccountKey) {
        await migrateLegacyAccountStorageScope(migration.legacyKey, resolvedAccountKey);
        if (get().dataMode !== 'live' || get().token !== token) {
          return null;
        }
        await writeStoredTokenOrigin(currentApiOrigin);
      }
      if (resolvedAccountKey !== prevAccountKey) {
        void writeStoredAccountKey(resolvedAccountKey);
      }
      const balanceSnapshot = resolveRefreshedBalanceSnapshot({
        selfRawQuota: me.quota,
        freshBillingMe: billing.me,
        previousBillingMe: get().billingMe,
      });
      const nextCatalog = syncBillingCatalogEligibility(
        billing.catalog ?? get().billingCatalog,
        balanceSnapshot.effectiveBillingMe,
      );
      const nextAccountUsername = me.username.trim();
      const nextDisplayName = (me.display_name || '').trim();
      const nextAvatarUrl = normalizeAccountAvatarUrl(me.avatar_url);
      set({
        accountKey: resolvedAccountKey,
        rawQuota: balanceSnapshot.rawQuota,
        credits: balanceSnapshot.credits,
        balanceSynced: true,
        billingCatalog: nextCatalog,
        billingMe: balanceSnapshot.effectiveBillingMe,
        username: nextDisplayName || nextAccountUsername,
        accountUsername: nextAccountUsername,
        displayName: nextDisplayName,
        avatarUrl: nextAvatarUrl,
        userRole: typeof me.role === 'number' ? me.role : 0,
        isAdmin: isAdminUserRole(me.role),
        canAccessAdminPublish: hasAdminTemplatePublishEntryAccess(me),
        canPublishTemplates: hasAdminTemplatePublishPermission(me),
        phoneMasked: me.phone_masked || null,
        emailMasked: resolveMaskedEmail(me),
        accountEmail: (me.email || '').trim() || null,
        wechatOpenBound: Boolean(me.wechat_open_bound),
        googleBound: Boolean(me.google_bound),
        appleBound: Boolean(me.apple_bound),
        bootstrapError: null,
      });
      void get().syncStoreKitPrices(nextCatalog);
      return balanceSnapshot.rawQuota;
    } catch (error) {
      if (
        get().dataMode === 'live' &&
        get().token === token &&
        shouldClearTokenOnBootstrapError(error)
      ) {
        await get().handleSessionExpired({ deferGate: true });
      }
      return null;
    }
  },

  async refreshBilling() {
    const { dataMode, token } = get();
    if (dataMode === 'mock') return get().billingMe;
    if (!token) return null;
    try {
      const billing = await fetchOptionalAppBilling(token);
      if (get().dataMode !== 'live' || get().token !== token) {
        return null;
      }
      const nextCatalog = syncBillingCatalogEligibility(
        billing.catalog ?? get().billingCatalog,
        billing.me ?? get().billingMe,
      );
      const refreshOutcome = resolveBillingRefreshOutcome({
        catalog: billing.catalog,
        me: billing.me,
        catalogError: billing.catalogError,
        meError: billing.meError,
        fallbackErrorMessage: tActive('store.auth.billingSyncFailed'),
      });
      const updates: Partial<AuthState> = {
        billingCatalog: nextCatalog,
        billingMe: billing.me ?? get().billingMe,
        billingError: refreshOutcome.ok ? null : refreshOutcome.errorMessage,
      };
      if (billing.me?.enabled) {
        updates.rawQuota = billing.me.balances.total_available_quota;
        updates.credits = billing.me.balances.total_available_credits;
        updates.balanceSynced = true;
      }
      set(updates);
      void get().syncStoreKitPrices(nextCatalog);
      return billing.me;
    } catch (error) {
      set({
        billingError: error instanceof Error ? error.message : tActive('store.auth.billingSyncFailed'),
      });
      return null;
    }
  },

  async syncStoreKitPrices(catalogOverride, opts) {
    if (get().dataMode !== 'live') {
      storeKitFetchEpoch += 1;
      lastSyncedStoreKitKey = null;
      inFlightStoreKitKey = null;
      inFlightStoreKitPromise = null;
      if (
        get().storeKitPricesStatus !== 'idle' ||
        Object.keys(get().storeKitPrices).length > 0 ||
        get().storeKitPricesError !== null
      ) {
        set({ storeKitPrices: {}, storeKitPricesStatus: 'idle', storeKitPricesError: null });
      }
      return;
    }
    if (!StarmiroStoreKit.isNativeAvailable()) {
      return;
    }
    const targetCatalog =
      catalogOverride ??
      get().billingCatalog ??
      getDefaultAppBillingCatalog(getAppEdition());
    const productIds = collectCatalogAppleProductIds(targetCatalog);
    if (productIds.length === 0) {
      return;
    }
    const cacheKey = productIds.join('|');
    if (
      !opts?.force &&
      get().storeKitPricesStatus === 'ready' &&
      lastSyncedStoreKitKey === cacheKey
    ) {
      return;
    }
    if (!opts?.force && inFlightStoreKitPromise && inFlightStoreKitKey === cacheKey) {
      return inFlightStoreKitPromise;
    }
    if (opts?.force) {
      lastSyncedStoreKitKey = null;
    }
    const reqEpoch = ++storeKitFetchEpoch;
    set({ storeKitPricesStatus: 'loading' });
    const runPromise = (async () => {
      try {
        const fetched = await StarmiroStoreKit.fetchProducts(productIds);
        if (reqEpoch !== storeKitFetchEpoch || get().dataMode !== 'live') {
          return;
        }
        const indexed = indexStoreKitProducts(fetched);
        lastSyncedStoreKitKey = cacheKey;
        set({ storeKitPrices: indexed, storeKitPricesStatus: 'ready', storeKitPricesError: null });
      } catch (error) {
        const diag = summarizeDiagnosticError(error);
        console.warn('[auth-billing] syncStoreKitPrices failed', diag);
        if (reqEpoch !== storeKitFetchEpoch || get().dataMode !== 'live') {
          return;
        }
        set({ storeKitPricesStatus: 'error', storeKitPricesError: diag.message });
      } finally {
        if (reqEpoch === storeKitFetchEpoch) {
          inFlightStoreKitKey = null;
          inFlightStoreKitPromise = null;
        }
      }
    })();
    inFlightStoreKitKey = cacheKey;
    inFlightStoreKitPromise = runPromise;
    return runPromise;
  },

  async purchaseProduct(product) {
    const state = get();
    if (state.billingBusy) return false;
    if (state.dataMode === 'mock') {
      const prev = state.billingMe ?? createInitialMockBillingMe(state.credits);
      const nowSec = Math.floor(Date.now() / 1000);
      let nextMe: AppBillingMe;
      if (product.product_type === 'addon_pack') {
        const nextPerm = prev.balances.permanent_quota + product.grant_quota;
        const nextTotal = prev.balances.subscription_quota + nextPerm + prev.balances.gateway_wallet_quota;
        nextMe = {
          ...prev,
          balances: {
            ...prev.balances,
            permanent_quota: nextPerm,
            permanent_credits: rawQuotaToCredits(nextPerm),
            total_available_quota: nextTotal,
            total_available_credits: rawQuotaToCredits(nextTotal),
          },
        };
      } else {
        if (
          product.benefits.new_user_only &&
          prev.eligibility &&
          !prev.eligibility.new_user_weekly_available
        ) {
          useToastStore.getState().show(tActive('store.auth.starterOnce'), 'info');
          return false;
        }
        const nonRenewing = isNonRenewingSubscription(product);
        const durationSec = nonRenewing
          ? (product.benefits.duration_days || 7) * 86400
          : product.billing_period === 'weekly'
            ? 7 * 86400
            : product.billing_period === 'quarterly'
              ? 90 * 86400
              : product.billing_period === 'yearly'
                ? 365 * 86400
                : 30 * 86400;
        const nextResetAt =
          product.allowance_reset_interval === 'monthly' ? nowSec + 30 * 86400 : 0;
        const nextTotal =
          product.grant_quota + prev.balances.permanent_quota + prev.balances.gateway_wallet_quota;
        nextMe = {
          ...prev,
          balances: {
            ...prev.balances,
            subscription_quota: product.grant_quota,
            subscription_credits: rawQuotaToCredits(product.grant_quota),
            subscription_resets_at: nextResetAt || nowSec + durationSec,
            total_available_quota: nextTotal,
            total_available_credits: rawQuotaToCredits(nextTotal),
          },
          subscription: {
            id: 1,
            sku_code: product.sku_code,
            provider: 'apple_iap',
            status: 'active',
            auto_renew: !nonRenewing,
            is_intro_offer: product.intro_price_cents > 0,
            current_period_start: nowSec,
            current_period_end: nowSec + durationSec,
            allowance_total: product.grant_quota,
            allowance_used: 0,
            allowance_remaining: product.grant_quota,
            allowance_credits: product.grant_credits,
            next_allowance_reset_at: nextResetAt,
            benefits: product.benefits,
          },
          eligibility: {
            new_user_weekly_available: false,
          },
          benefits: {
            daily_styling_1k_used: 0,
            daily_styling_1k_limit: product.benefits.daily_free_styling_1k,
            daily_styling_1k_remaining: product.benefits.daily_free_styling_1k,
            unlimited_image_upscale: product.benefits.unlimited_image_upscale,
            image_upscale_daily_used: 0,
            image_upscale_daily_soft_cap: product.benefits.image_upscale_daily_soft_cap,
            quarterly_2k_multiview_remaining: product.benefits.quarterly_free_multiview,
          },
        };
      }
      const resumeFn = get().pendingPaywallResumeFn;
      const { shouldResume, nextPending } = evaluateWalletResume(
        get().pendingPaywall,
        nextMe.balances.total_available_quota,
      );
      set({
        billingMe: nextMe,
        billingCatalog: syncBillingCatalogEligibility(get().billingCatalog, nextMe),
        rawQuota: nextMe.balances.total_available_quota,
        credits: nextMe.balances.total_available_credits,
        balanceSynced: true,
        billingError: null,
        ...(shouldResume
          ? {
              pendingPaywall: nextPending,
              paywallOpen: false,
              paywallAwaiting: false,
              pendingPaywallResumeFn: null,
            }
          : {}),
      });
      useToastStore.getState().show(tActive('store.auth.mockSubscribed', { title: product.title }), 'success');
      if (shouldResume && resumeFn) {
        await resumeFn();
      }
      return true;
    }

    if (!state.token || state.isGuest) {
      state.openLoginGate('account');
      return false;
    }
    if (!product.apple_product_id) {
      useToastStore.getState().show(tActive('store.auth.noIapSku'), 'error');
      return false;
    }
    if (!StarmiroStoreKit.isNativeAvailable()) {
      captureProductEvent('purchase_failed', {
        product_type: product.product_type,
        sku_code: product.sku_code,
        error_category: 'store_unavailable',
      });
      useToastStore
        .getState()
        .show(tActive('store.auth.iapDeviceOnly'), 'info');
      return false;
    }
    set({ billingBusy: true, billingError: null });
    captureProductEvent('purchase_started', {
      product_type: product.product_type,
      sku_code: product.sku_code,
    });
    let purchaseSucceeded = false;
    try {
      let appToken = state.billingMe?.app_account_token?.trim() ?? '';
      if (!appToken) {
        let refreshedToken: string | null = null;
        let refreshError: unknown;
        try {
          const freshMe = await gatewayApi.fetchBillingMe(state.token);
          if (freshMe) {
            set({
              billingMe: freshMe,
              billingCatalog: syncBillingCatalogEligibility(get().billingCatalog, freshMe),
            });
            refreshedToken = freshMe.app_account_token?.trim() ?? '';
          }
        } catch (err) {
          refreshError = err;
          console.warn(
            '[auth-billing] app_account_token refresh failed before purchase',
            summarizeDiagnosticError(err),
          );
        }
        const tokenRes = resolvePurchaseAppAccountToken({
          cachedToken: appToken,
          refreshedToken,
          refreshError,
          fallbackErrorMessage: tActive('store.auth.billingSyncFailed'),
        });
        if (!tokenRes.ok) {
          throw new Error(tokenRes.errorMessage);
        }
        appToken = tokenRes.appAccountToken;
      }
      const tx = await StarmiroStoreKit.purchase(product.apple_product_id, appToken);
      if (tx.status === 'cancelled') {
        captureProductEvent('purchase_failed', {
          product_type: product.product_type,
          sku_code: product.sku_code,
          error_category: 'cancelled',
        });
        return false;
      }
      if (tx.status === 'pending') {
        useToastStore.getState().show(tActive('store.auth.iapPending'), 'info');
        return false;
      }
      if (tx.status !== 'verified') {
        captureProductEvent('purchase_failed', {
          product_type: product.product_type,
          sku_code: product.sku_code,
          error_category: 'verify_failed',
        });
        useToastStore.getState().show(tActive('store.auth.iapIncomplete'), 'error');
        return false;
      }
      const verified = await gatewayApi.verifyAppleTransaction(
        state.token,
        tx.jwsRepresentation,
      );
      await StarmiroStoreKit.finishTransaction(tx.transactionId);
      const nextQuota = verified.billing.balances.total_available_quota;
      const nextCatalog = syncBillingCatalogEligibility(get().billingCatalog, verified.billing);
      const resumeFn = get().pendingPaywallResumeFn;
      const { shouldResume, nextPending } = evaluateWalletResume(get().pendingPaywall, nextQuota);
      set({
        billingMe: verified.billing,
        billingCatalog: nextCatalog,
        rawQuota: nextQuota,
        credits: verified.billing.balances.total_available_credits,
        balanceSynced: true,
        billingError: null,
        ...(shouldResume
          ? {
              pendingPaywall: nextPending,
              paywallOpen: false,
              paywallAwaiting: false,
              awaitingWalletRefresh: false,
              pendingPaywallResumeFn: null,
            }
          : {}),
      });
      useToastStore
        .getState()
        .show(tActive('store.auth.iapPurchaseSuccess', { title: product.title }), 'success');
      purchaseSucceeded = true;
      captureProductEvent('purchase_completed', {
        product_type: product.product_type,
        sku_code: product.sku_code,
      });
      if (shouldResume && resumeFn) {
        await resumeFn();
      }
      return true;
    } catch (error) {
      if (!purchaseSucceeded) {
        captureProductEvent('purchase_failed', {
          product_type: product.product_type,
          sku_code: product.sku_code,
          error_category: classifyTelemetryErrorCategory(error),
        });
      }
      const msg = error instanceof Error ? error.message : tActive('store.auth.iapVerifyFailed');
      set({ billingError: msg });
      useToastStore.getState().show(msg, 'error');
      return false;
    } finally {
      set({ billingBusy: false });
    }
  },

  async restorePurchases() {
    const state = get();
    if (state.billingBusy) return false;
    if (state.dataMode === 'mock') {
      useToastStore.getState().show(tActive('store.auth.restoreMockHint'), 'info');
      return true;
    }
    if (!state.token || state.isGuest) {
      state.openLoginGate('account');
      return false;
    }
    if (!StarmiroStoreKit.isNativeAvailable()) {
      useToastStore.getState().show(tActive('store.auth.restoreDeviceOnly'), 'info');
      return false;
    }
    set({ billingBusy: true, billingError: null });
    try {
      const items = await StarmiroStoreKit.restorePurchases();
      const submittedItems = items.filter((i) => Boolean(i.jwsRepresentation?.trim()));
      const jwsList = submittedItems.map((i) => i.jwsRepresentation);
      const res = await gatewayApi.restoreApplePurchases(state.token, jwsList);
      const finishIds = selectRestoreTransactionIdsToFinish(submittedItems, res);
      for (const txId of finishIds) {
        try {
          const finished = await StarmiroStoreKit.finishTransaction(txId);
          if (!finished) {
            console.warn('[auth-billing] restorePurchases finishTransaction returned false', {
              transactionId: txId,
            });
          }
        } catch (finishErr) {
          console.warn('[auth-billing] restorePurchases finishTransaction failed', {
            transactionId: txId,
            ...summarizeDiagnosticError(finishErr),
          });
        }
      }
      const feedback = formatRestorePurchasesFeedback(res, getActiveLocaleSnapshot());
      set({
        billingMe: res.billing,
        billingCatalog: syncBillingCatalogEligibility(get().billingCatalog, res.billing),
        rawQuota: res.billing.balances.total_available_quota,
        credits: res.billing.balances.total_available_credits,
        balanceSynced: true,
        billingError: feedback.ok ? null : feedback.message,
      });
      useToastStore.getState().show(feedback.message, feedback.tone);
      return feedback.ok;
    } catch (error) {
      const msg = error instanceof Error ? error.message : tActive('store.auth.restoreFailed');
      set({ billingError: msg });
      useToastStore.getState().show(msg, 'error');
      return false;
    } finally {
      set({ billingBusy: false });
    }
  },

  async drainUnfinishedStoreKitTransactions() {
    const { dataMode, token, isGuest } = get();
    if (dataMode !== 'live' || !token || isGuest || !StarmiroStoreKit.isNativeAvailable()) {
      return;
    }
    const queue = new Map<string, { transactionId: string; jwsRepresentation: string }>();
    for (const [id, entry] of pendingEarlyStoreKitTxs.entries()) {
      queue.set(id, entry);
    }
    pendingEarlyStoreKitTxs.clear();
    try {
      const unfinished = await StarmiroStoreKit.getUnfinishedTransactions();
      for (const tx of unfinished) {
        if (tx.transactionId && tx.jwsRepresentation) {
          queue.set(tx.transactionId, {
            transactionId: tx.transactionId,
            jwsRepresentation: tx.jwsRepresentation,
          });
        }
      }
    } catch (error) {
      const diag = summarizeDiagnosticError(error);
      console.warn('[auth-billing] drainUnfinishedStoreKitTransactions failed', diag);
      set({ billingError: diag.message || tActive('store.auth.billingSyncFailed') });
    }
    for (const item of queue.values()) {
      await get().handleStoreKitTransactionUpdate(item.jwsRepresentation, item.transactionId);
    }
  },

  async handleStoreKitTransactionUpdate(jwsRepresentation, transactionId) {
    const { dataMode, initialized, token, isGuest } = get();
    if (!jwsRepresentation || !transactionId) return;
    if (dataMode === 'live' && (!initialized || !token || isGuest)) {
      // Buffer early cold-start updates received before auth bootstrap completes.
      pendingEarlyStoreKitTxs.set(transactionId, { transactionId, jwsRepresentation });
      return;
    }
    if (dataMode !== 'live' || !token || isGuest) return;
    if (inFlightStoreKitTxIds.has(transactionId)) return;
    inFlightStoreKitTxIds.add(transactionId);
    try {
      const prevQuota = get().rawQuota;
      const verified = await gatewayApi.verifyAppleTransaction(token, jwsRepresentation);
      await StarmiroStoreKit.finishTransaction(transactionId);
      const nextQuota = verified.billing.balances.total_available_quota;
      reportedFailedStoreKitTxIds.delete(transactionId);
      set({
        billingMe: verified.billing,
        billingCatalog: syncBillingCatalogEligibility(get().billingCatalog, verified.billing),
        rawQuota: nextQuota,
        credits: verified.billing.balances.total_available_credits,
        balanceSynced: true,
        billingError: null,
      });
      if (nextQuota > prevQuota) {
        useToastStore.getState().show(tActive('store.auth.balanceUpdated'), 'success');
      }
    } catch (error) {
      const diag = summarizeDiagnosticError(error);
      console.warn('[auth-billing] handleStoreKitTransactionUpdate failed', {
        transactionId,
        ...diag,
      });
      set({ billingError: diag.message || tActive('store.auth.iapVerifyFailed') });
      if (!reportedFailedStoreKitTxIds.has(transactionId)) {
        reportedFailedStoreKitTxIds.add(transactionId);
        useToastStore.getState().show(tActive('store.auth.iapBackgroundVerifyFailed'), 'error');
      }
    } finally {
      inFlightStoreKitTxIds.delete(transactionId);
    }
  },

  dismissOnboardingGuide() {
    set({ onboardingGuideDismissed: true });
  },

  markMockOnboardingMultiviewConsumed() {
    const prev = get().billingMe;
    if (!prev || get().dataMode !== 'mock') return;
    set({
      billingMe: {
        ...prev,
        onboarding: {
          free_multiview_2k_available: false,
          free_single_view_1k_available: false,
          status: 'consumed',
        },
      },
      onboardingGuideDismissed: true,
    });
  },

  openPaywall(requiredCredits, onResume, trigger) {
    const baseline = get().rawQuota;
    captureProductEvent('paywall_viewed', {
      required_credits: requiredCredits,
      ...(trigger ? { trigger } : {}),
    });
    set({
      paywallOpen: true,
      paywallAwaiting: false,
      pendingPaywall: createPendingSubmission(String(Date.now()), baseline, requiredCredits),
      pendingPaywallResumeFn: onResume,
    });
  },

  closePaywall() {
    set({
      paywallOpen: false,
      paywallAwaiting: false,
      pendingPaywall: null,
      pendingPaywallResumeFn: null,
    });
  },

  async openWebWallet() {
    if (Platform.OS === 'ios' && !getEditionCapabilities().allowIosWebWalletFallback) {
      useToastStore
        .getState()
        .show(tActive('store.auth.iosUseIap'), 'info');
      return;
    }
    set({ paywallAwaiting: true, awaitingWalletRefresh: true });
    if (get().dataMode === 'live') {
      const walletUrl = `${getApiBaseUrl()}/wallet`;
      if (Platform.OS === 'web') {
        if (!openWebUrl(walletUrl) && typeof window !== 'undefined') {
          window.location.assign(walletUrl);
        }
        return;
      }
      await WebBrowser.openBrowserAsync(walletUrl);
    }
  },

  async simulateMockTopup(addedCredits = 100) {
    const currentRaw = get().rawQuota;
    const nextRaw = currentRaw + addedCredits * 50_000;
    const prevMe = get().billingMe;
    const addedQuota = addedCredits * 50_000;
    const nextBillingMe =
      get().dataMode === 'mock' && prevMe
        ? {
            ...prevMe,
            balances: {
              ...prevMe.balances,
              permanent_quota: prevMe.balances.permanent_quota + addedQuota,
              permanent_credits: rawQuotaToCredits(prevMe.balances.permanent_quota + addedQuota),
              total_available_quota: prevMe.balances.total_available_quota + addedQuota,
              total_available_credits: rawQuotaToCredits(
                prevMe.balances.total_available_quota + addedQuota,
              ),
            },
          }
        : prevMe;
    const resumeFn = get().pendingPaywallResumeFn;
    const { shouldResume, nextPending } = evaluateWalletResume(get().pendingPaywall, nextRaw);
    set({
      rawQuota: nextRaw,
      credits: rawQuotaToCredits(nextRaw),
      balanceSynced: true,
      billingMe: nextBillingMe,
      pendingPaywall: nextPending,
      paywallOpen: false,
      paywallAwaiting: false,
      awaitingWalletRefresh: false,
    });
    useToastStore.getState().show(tActive('store.auth.creditsAdded', { count: addedCredits }), 'success');
    if (shouldResume && resumeFn) {
      set({ pendingPaywallResumeFn: null });
      await resumeFn();
    }
  },

  resetMockCredits() {
    set({
      rawQuota: INITIAL_MOCK_CREDITS * 50_000,
      credits: INITIAL_MOCK_CREDITS,
      balanceSynced: true,
      billingMe: createInitialMockBillingMe(INITIAL_MOCK_CREDITS),
      onboardingGuideDismissed: false,
    });
    useToastStore.getState().show(tActive('store.auth.creditsReset'), 'info');
  },

  async checkWalletResume() {
    const { paywallOpen, pendingPaywall, awaitingWalletRefresh, dataMode, token, rawQuota } = get();
    if (!paywallOpen || !pendingPaywall) {
      if (!awaitingWalletRefresh || dataMode !== 'live' || !token) {
        return false;
      }
      set({ awaitingWalletRefresh: false, paywallAwaiting: false });
      const nextQuota = await get().refreshProfile();
      if (nextQuota != null && nextQuota > rawQuota) {
        useToastStore.getState().show(tActive('store.auth.balanceUpdated'), 'success');
        return true;
      }
      return false;
    }
    const nextQuota = await get().refreshProfile();
    if (nextQuota == null) return false;
    const { shouldResume, nextPending } = evaluateWalletResume(pendingPaywall, nextQuota);
    if (!shouldResume) return false;
    const resumeFn = get().pendingPaywallResumeFn;
    set({
      pendingPaywall: nextPending,
      paywallOpen: false,
      paywallAwaiting: false,
      awaitingWalletRefresh: false,
      pendingPaywallResumeFn: null,
    });
    useToastStore.getState().show(tActive('store.auth.topUpResuming'), 'success');
    if (resumeFn) {
      await resumeFn();
    }
    return true;
  },
}));
