import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { getApiBaseUrl, getInitialDataMode, type DataMode } from '@/config/env';
import {
  classifyDeviceBrowserResult,
  type LoginGateReason,
} from '@/domain/influencer/auth-gate';
import {
  resolveAccountKeyFromSelf,
  type AccountStorageScope,
} from '@/domain/influencer/identity-scope';
import { shouldClearTokenOnBootstrapError } from '@/domain/influencer/network-resilience';
import { rawQuotaToCredits } from '@/domain/influencer/pricing';
import {
  createPendingSubmission,
  evaluateWalletResume,
  type PendingPaywallSubmission,
} from '@/domain/influencer/wallet-recovery';
import {
  DEFAULT_LINK_TELEMETRY_ENABLED,
} from '@/domain/influencer/link-telemetry';
import {
  loadLinkTelemetryEnabled,
  saveLinkTelemetryEnabled,
} from '@/services/storage/link-telemetry-storage';
import { gatewayApi } from '@/services/api/gateway-client';
import {
  checkDeviceLoginTokenOnce,
  clearStoredToken,
  dismissDeviceLoginBrowser,
  openDeviceLoginBrowser,
  pollDeviceLoginToken,
  readStoredAccountKey,
  readStoredToken,
  startDeviceLogin,
  writeStoredAccountKey,
  writeStoredToken,
} from '@/services/auth/secure-session';
import { openWebUrl } from '@/services/web/web-storage';
import { useToastStore } from './toast-store';

let activeDevicePollAbort: AbortController | null = null;
let authStateEpoch = 0;
let linkTelemetryUserTouched = false;

interface AuthState {
  initialized: boolean;
  dataMode: DataMode;
  token: string | null;
  accountKey: AccountStorageScope | null;
  isGuest: boolean;
  username: string;
  rawQuota: number;
  credits: number;
  bootstrapError: string | null;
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
  linkTelemetryEnabled: boolean;

  bootstrap: () => Promise<void>;
  setDataMode: (mode: DataMode) => void;
  setLinkTelemetryEnabled: (enabled: boolean) => void;
  openLoginGate: (reason?: LoginGateReason) => void;
  closeLoginGate: () => void;
  handleSessionExpired: (opts?: { deferGate?: boolean }) => Promise<void>;
  signInDemo: () => Promise<void>;
  signInWithDeviceFlow: () => Promise<void>;
  applyDevAuthToken: (token: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<number | null>;
  openPaywall: (requiredCredits: number, onResume: () => Promise<void>) => void;
  closePaywall: () => void;
  openWebWallet: () => Promise<void>;
  simulateMockTopup: (addedCredits?: number) => Promise<void>;
  resetMockCredits: () => void;
  checkWalletResume: () => Promise<boolean>;
}

const INITIAL_MOCK_CREDITS = 40;
const INITIAL_DATA_MODE = getInitialDataMode();

export const useAuthStore = create<AuthState>((set, get) => ({
  initialized: false,
  dataMode: INITIAL_DATA_MODE,
  token: null,
  accountKey: null,
  isGuest: INITIAL_DATA_MODE === 'live',
  username: INITIAL_DATA_MODE === 'mock' ? '内测体验官' : '',
  rawQuota: INITIAL_DATA_MODE === 'mock' ? INITIAL_MOCK_CREDITS * 50_000 : 0,
  credits: INITIAL_DATA_MODE === 'mock' ? INITIAL_MOCK_CREDITS : 0,
  bootstrapError: null,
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
  linkTelemetryEnabled: DEFAULT_LINK_TELEMETRY_ENABLED,

  async bootstrap() {
    const epoch = ++authStateEpoch;
    const mode = get().dataMode;
    const telemetryEnabledPromise = loadLinkTelemetryEnabled();
    if (mode === 'mock') {
      const telemetryEnabled = await telemetryEnabledPromise;
      if (epoch !== authStateEpoch || get().dataMode !== 'mock') {
        return;
      }
      set({
        initialized: true,
        accountKey: null,
        bootstrapError: null,
        ...(!linkTelemetryUserTouched ? { linkTelemetryEnabled: telemetryEnabled } : {}),
      });
      return;
    }
    const [stored, storedAccountKey, telemetryEnabled] = await Promise.all([
      readStoredToken(),
      readStoredAccountKey(),
      telemetryEnabledPromise,
    ]);
    if (epoch !== authStateEpoch || get().dataMode !== 'live') {
      return;
    }
    if (!linkTelemetryUserTouched) {
      set({ linkTelemetryEnabled: telemetryEnabled });
    }
    if (!stored) {
      if (storedAccountKey) {
        void writeStoredAccountKey(null);
      }
      set({
        initialized: true,
        isGuest: true,
        token: null,
        accountKey: null,
        username: '',
        credits: 0,
        rawQuota: 0,
        bootstrapError: null,
      });
      return;
    }
    try {
      const me = await gatewayApi.fetchSelf(stored);
      if (epoch !== authStateEpoch || get().dataMode !== 'live') {
        return;
      }
      const resolvedAccountKey = resolveAccountKeyFromSelf(me);
      await writeStoredAccountKey(resolvedAccountKey);
      if (epoch !== authStateEpoch || get().dataMode !== 'live') {
        return;
      }
      set({
        initialized: true,
        token: stored,
        accountKey: resolvedAccountKey,
        isGuest: false,
        username: me.display_name || me.username,
        rawQuota: me.quota,
        credits: rawQuotaToCredits(me.quota),
        bootstrapError: null,
      });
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
          credits: 0,
          rawQuota: 0,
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
        username:
          existingUsername && existingUsername !== '内测体验官'
            ? existingUsername
            : '星镜拍账户',
        bootstrapError:
          error instanceof Error ? error.message : '账户信息暂时无法连接，请稍后重试',
      });
    }
  },

  setDataMode(mode) {
    authStateEpoch += 1;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    if (mode === 'mock') {
      set({
        dataMode: 'mock',
        initialized: true,
        token: null,
        accountKey: null,
        isGuest: false,
        username: '内测体验官',
        rawQuota: INITIAL_MOCK_CREDITS * 50_000,
        credits: INITIAL_MOCK_CREDITS,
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
        rawQuota: 0,
        credits: 0,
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

  setLinkTelemetryEnabled(enabled) {
    linkTelemetryUserTouched = true;
    set({ linkTelemetryEnabled: enabled });
    void saveLinkTelemetryEnabled(enabled);
  },

  openLoginGate(reason) {
    set({
      loginGateOpen: true,
      loginGateReason: reason ?? 'generate',
      userCodePrompt: null,
      verificationUrl: null,
    });
  },

  closeLoginGate() {
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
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
    await clearStoredToken();
    set({
      isGuest: true,
      token: null,
      accountKey: null,
      username: '',
      credits: 0,
      rawQuota: 0,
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
    set({
      isGuest: false,
      token: 'demo_mock_session_token',
      accountKey: null,
      username: '内测体验官',
      rawQuota: INITIAL_MOCK_CREDITS * 50_000,
      credits: INITIAL_MOCK_CREDITS,
      bootstrapError: null,
      loginGateOpen: false,
      userCodePrompt: null,
    });
    useToastStore.getState().show('已登录体验账户', 'success');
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
      rawQuota: 0,
      credits: 0,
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
        180_000,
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
        throw new Error('授权浏览器已打开，请先关闭后重试');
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
          useToastStore.getState().show('未检测到网页授权确认，请完成确认后重试', 'info');
          return;
        }
      }

      abortController.abort();
      const me = await gatewayApi.fetchSelf(resolvedToken);
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return;
      }
      const resolvedAccountKey = resolveAccountKeyFromSelf(me);
      await writeStoredToken(resolvedToken, resolvedAccountKey);
      if (flowEpoch !== authStateEpoch || get().dataMode !== 'live') {
        return;
      }
      set({
        isGuest: false,
        token: resolvedToken,
        accountKey: resolvedAccountKey,
        username: me.display_name || me.username,
        rawQuota: me.quota,
        credits: rawQuotaToCredits(me.quota),
        bootstrapError: null,
        loginGateOpen: false,
        userCodePrompt: null,
        verificationUrl: null,
      });
      useToastStore.getState().show('已登录星镜拍账户', 'success');
    } catch (err) {
      abortController.abort();
      set({ userCodePrompt: null, verificationUrl: null });
      const msg = err instanceof Error ? err.message : '登录失败，请重试';
      useToastStore.getState().show(msg, 'error');
    } finally {
      if (activeDevicePollAbort === abortController) {
        activeDevicePollAbort = null;
      }
      set({ loginBusy: false });
    }
  },

  async signOut() {
    authStateEpoch += 1;
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    await clearStoredToken();
    set({
      isGuest: true,
      token: null,
      accountKey: null,
      username: '',
      credits: 0,
      rawQuota: 0,
      bootstrapError: null,
      awaitingWalletRefresh: false,
    });
    useToastStore.getState().show('已退出登录', 'info');
  },

  async refreshProfile() {
    const { dataMode, token } = get();
    if (dataMode === 'mock') return get().rawQuota;
    if (!token) return null;
    try {
      const me = await gatewayApi.fetchSelf(token);
      if (get().dataMode !== 'live' || get().token !== token) {
        return null;
      }
      const resolvedAccountKey = resolveAccountKeyFromSelf(me);
      if (resolvedAccountKey !== get().accountKey) {
        void writeStoredAccountKey(resolvedAccountKey);
      }
      set({
        accountKey: resolvedAccountKey,
        rawQuota: me.quota,
        credits: rawQuotaToCredits(me.quota),
        username: me.display_name || me.username,
        bootstrapError: null,
      });
      return me.quota;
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

  openPaywall(requiredCredits, onResume) {
    const baseline = get().rawQuota;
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
    const resumeFn = get().pendingPaywallResumeFn;
    const { shouldResume, nextPending } = evaluateWalletResume(get().pendingPaywall, nextRaw);
    set({
      rawQuota: nextRaw,
      credits: rawQuotaToCredits(nextRaw),
      pendingPaywall: nextPending,
      paywallOpen: false,
      paywallAwaiting: false,
      awaitingWalletRefresh: false,
    });
    useToastStore.getState().show(`已到账 ${addedCredits} 星钻`, 'success');
    if (shouldResume && resumeFn) {
      set({ pendingPaywallResumeFn: null });
      await resumeFn();
    }
  },

  resetMockCredits() {
    set({
      rawQuota: INITIAL_MOCK_CREDITS * 50_000,
      credits: INITIAL_MOCK_CREDITS,
    });
    useToastStore.getState().show('已重置为 40 星钻', 'info');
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
        useToastStore.getState().show('账户星钻余额已更新', 'success');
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
    useToastStore.getState().show('充值已到账，正在继续生成', 'success');
    if (resumeFn) {
      await resumeFn();
    }
    return true;
  },
}));
