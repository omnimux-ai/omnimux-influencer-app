import * as WebBrowser from 'expo-web-browser';
import { create } from 'zustand';
import { getApiBaseUrl, getInitialDataMode, type DataMode } from '@/config/env';
import { rawQuotaToCredits } from '@/domain/influencer/pricing';
import {
  createPendingSubmission,
  evaluateWalletResume,
  type PendingPaywallSubmission,
} from '@/domain/influencer/wallet-recovery';
import { gatewayApi } from '@/services/api/gateway-client';
import {
  checkDeviceLoginTokenOnce,
  clearStoredToken,
  dismissDeviceLoginBrowser,
  openDeviceLoginBrowser,
  pollDeviceLoginToken,
  readStoredToken,
  startDeviceLogin,
  writeStoredToken,
} from '@/services/auth/secure-session';
import { useToastStore } from './toast-store';

let activeDevicePollAbort: AbortController | null = null;

interface AuthState {
  initialized: boolean;
  dataMode: DataMode;
  token: string | null;
  isGuest: boolean;
  username: string;
  rawQuota: number;
  credits: number;
  loginGateOpen: boolean;
  loginBusy: boolean;
  userCodePrompt: string | null;
  pendingAfterLogin: (() => void) | null;
  paywallOpen: boolean;
  paywallAwaiting: boolean;
  pendingPaywall: PendingPaywallSubmission | null;
  pendingPaywallResumeFn: (() => Promise<void>) | null;

  bootstrap: () => Promise<void>;
  setDataMode: (mode: DataMode) => void;
  openLoginGate: (onAuthed?: () => void) => void;
  closeLoginGate: () => void;
  signInDemo: () => Promise<void>;
  signInWithDeviceFlow: () => Promise<void>;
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

export const useAuthStore = create<AuthState>((set, get) => ({
  initialized: false,
  dataMode: getInitialDataMode(),
  token: null,
  isGuest: false,
  username: '内测体验官',
  rawQuota: INITIAL_MOCK_CREDITS * 50_000,
  credits: INITIAL_MOCK_CREDITS,
  loginGateOpen: false,
  loginBusy: false,
  userCodePrompt: null,
  pendingAfterLogin: null,
  paywallOpen: false,
  paywallAwaiting: false,
  pendingPaywall: null,
  pendingPaywallResumeFn: null,

  async bootstrap() {
    const mode = get().dataMode;
    if (mode === 'mock') {
      set({ initialized: true });
      return;
    }
    const stored = await readStoredToken();
    if (!stored) {
      set({ initialized: true, isGuest: true, token: null, credits: 0, rawQuota: 0 });
      return;
    }
    try {
      const me = await gatewayApi.fetchSelf(stored);
      set({
        initialized: true,
        token: stored,
        isGuest: false,
        username: me.display_name || me.username,
        rawQuota: me.quota,
        credits: rawQuotaToCredits(me.quota),
      });
    } catch {
      await clearStoredToken();
      set({ initialized: true, isGuest: true, token: null, credits: 0, rawQuota: 0 });
    }
  },

  setDataMode(mode) {
    set({ dataMode: mode });
    if (mode === 'mock') {
      set({
        isGuest: false,
        username: '内测体验官',
        rawQuota: INITIAL_MOCK_CREDITS * 50_000,
        credits: INITIAL_MOCK_CREDITS,
      });
      useToastStore.getState().show('已切换至离线 Mock 演示模式', 'info');
    } else {
      void get().bootstrap();
      useToastStore.getState().show('已切换至网关 Live 联调模式', 'info');
    }
  },

  openLoginGate(onAuthed) {
    set({ loginGateOpen: true, pendingAfterLogin: onAuthed ?? null });
  },

  closeLoginGate() {
    activeDevicePollAbort?.abort();
    activeDevicePollAbort = null;
    set({ loginGateOpen: false, loginBusy: false, pendingAfterLogin: null, userCodePrompt: null });
  },

  async signInDemo() {
    const resume = get().pendingAfterLogin;
    await writeStoredToken('demo_mock_session_token');
    set({
      isGuest: false,
      token: 'demo_mock_session_token',
      username: '内测体验官',
      rawQuota: INITIAL_MOCK_CREDITS * 50_000,
      credits: INITIAL_MOCK_CREDITS,
      loginGateOpen: false,
      pendingAfterLogin: null,
    });
    useToastStore.getState().show('已登录体验账户', 'success');
    resume?.();
  },

  async signInWithDeviceFlow() {
    if (get().dataMode === 'mock') {
      await get().signInDemo();
      return;
    }
    activeDevicePollAbort?.abort();
    const abortController = new AbortController();
    activeDevicePollAbort = abortController;
    set({ loginBusy: true });

    try {
      const start = await startDeviceLogin();
      set({ userCodePrompt: start.user_code });

      type FlowOutcome =
        | { kind: 'token'; token: string }
        | { kind: 'error'; error: unknown }
        | { kind: 'browser_closed' };

      const pollOutcomePromise: Promise<FlowOutcome> = pollDeviceLoginToken(
        start.device_code,
        start.interval,
        180_000,
        abortController.signal,
      )
        .then((token): FlowOutcome => {
          void dismissDeviceLoginBrowser();
          return { kind: 'token', token };
        })
        .catch((error): FlowOutcome => ({ kind: 'error', error }));

      const browserOutcomePromise: Promise<FlowOutcome> = openDeviceLoginBrowser(
        start.verification_uri_complete,
      )
        .then((): FlowOutcome => ({ kind: 'browser_closed' }))
        .catch((): FlowOutcome => ({ kind: 'browser_closed' }));

      const firstOutcome = await Promise.race([pollOutcomePromise, browserOutcomePromise]);

      let resolvedToken: string | null = null;
      if (firstOutcome.kind === 'token') {
        resolvedToken = firstOutcome.token;
      } else if (firstOutcome.kind === 'error') {
        if (firstOutcome.error instanceof Error && firstOutcome.error.message === 'DEVICE_POLL_ABORTED') {
          return;
        }
        throw firstOutcome.error;
      } else {
        const finalCheck = await checkDeviceLoginTokenOnce(start.device_code);
        abortController.abort();
        if (finalCheck.status === 'approved') {
          await writeStoredToken(finalCheck.token);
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
      const resume = get().pendingAfterLogin;
      set({
        isGuest: false,
        token: resolvedToken,
        username: me.display_name || me.username,
        rawQuota: me.quota,
        credits: rawQuotaToCredits(me.quota),
        loginGateOpen: false,
        pendingAfterLogin: null,
        userCodePrompt: null,
      });
      useToastStore.getState().show('已登录星镜拍账户', 'success');
      resume?.();
    } catch (err) {
      abortController.abort();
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
    await clearStoredToken();
    set({
      isGuest: true,
      token: null,
      credits: 0,
      rawQuota: 0,
    });
    useToastStore.getState().show('已退出登录', 'info');
  },

  async refreshProfile() {
    const { dataMode, token } = get();
    if (dataMode === 'mock') return get().rawQuota;
    if (!token) return null;
    try {
      const me = await gatewayApi.fetchSelf(token);
      set({
        rawQuota: me.quota,
        credits: rawQuotaToCredits(me.quota),
        username: me.display_name || me.username,
      });
      return me.quota;
    } catch {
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
    set({ paywallAwaiting: true });
    if (get().dataMode === 'live') {
      await WebBrowser.openBrowserAsync(`${getApiBaseUrl()}/wallet`);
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
    if (!get().paywallOpen || !get().pendingPaywall) return false;
    const nextQuota = await get().refreshProfile();
    if (nextQuota == null) return false;
    const { shouldResume, nextPending } = evaluateWalletResume(get().pendingPaywall, nextQuota);
    if (!shouldResume) return false;
    const resumeFn = get().pendingPaywallResumeFn;
    set({
      pendingPaywall: nextPending,
      paywallOpen: false,
      paywallAwaiting: false,
      pendingPaywallResumeFn: null,
    });
    useToastStore.getState().show('充值已到账，正在继续生成', 'success');
    if (resumeFn) {
      await resumeFn();
    }
    return true;
  },
}));
