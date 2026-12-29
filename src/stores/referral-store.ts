import { Platform } from 'react-native';
import { create } from 'zustand';
import { getAppEdition, getInviteLandingBaseUrl, type DataMode } from '@/config/env';
import {
  DEFAULT_REFERRAL_BIND_WINDOW_HOURS,
  DEFAULT_REFERRAL_MAX_INVITES,
  DEFAULT_REFERRAL_REWARD_CREDITS,
  canShowNewUserBindPrompt,
  extractReferralCodeFromText,
  formatReferralBindErrorMessage,
  normalizeReferralCode,
  parseReferralOptionsCapability,
  type AppReferralBindResponse,
  type AppReferralMe,
  type AppReferralOptionsCapability,
} from '@/domain/influencer/app-referral';
import {
  resolveIdentityStorageScope,
  type AccountStorageScope,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { tActive } from '@/i18n/translate';
import { gatewayApi, GatewayError } from '@/services/api/gateway-client';
import { createInitialMockReferralMe } from '@/services/api/starmiro-catalog';
import { getOrCreateInstallDeviceId } from '@/services/auth/device-id';
import {
  loadPendingGuestReferralCode,
  loadReferralPromptPrefs,
  savePendingGuestReferralCode,
  saveReferralPromptPrefs,
} from '@/services/storage/referral-storage';

let referralSessionEpoch = 0;
let refreshSeq = 0;

interface ReferralSessionSnapshot {
  dataMode: DataMode;
  token: string | null;
  isGuest: boolean;
  accountKey: AccountStorageScope | null;
}

interface ReferralCallbacks {
  onCreditsChanged?: (addedCreditsMock?: number) => void;
}

let referralCallbacks: ReferralCallbacks = {};

export function registerReferralCallbacks(cb: ReferralCallbacks): void {
  referralCallbacks = cb;
}

interface ReferralState {
  scope: IdentityStorageScope | null;
  optionsCapability: AppReferralOptionsCapability | null;
  summary: AppReferralMe | null;
  loading: boolean;
  error: string | null;
  bindingSubmitting: boolean;
  bindError: string | null;
  pendingPromptCode: string | null;
  promptVisible: boolean;
  dismissedCode: string | null;
  clipboardChecked: boolean;

  setOptionsCapability: (raw: unknown) => void;
  hydrateForSession: (session: ReferralSessionSnapshot) => Promise<void>;
  refreshReferral: (session: ReferralSessionSnapshot) => Promise<AppReferralMe | null>;
  submitBindCode: (
    rawInput: string,
    session: ReferralSessionSnapshot,
  ) => Promise<{ ok: true; result: AppReferralBindResponse } | { ok: false; error: string }>;
  captureIncomingDeepLinkCode: (
    rawCode: string,
    session: ReferralSessionSnapshot,
  ) => Promise<void>;
  maybePromptClipboardCodeForNewUser: (session: ReferralSessionSnapshot) => Promise<void>;
  dismissPrompt: () => void;
  clearError: () => void;
  clearBindError: () => void;
  resetForSignOut: () => void;
}

export const useReferralStore = create<ReferralState>((set, get) => ({
  scope: null,
  optionsCapability: null,
  summary: null,
  loading: false,
  error: null,
  bindingSubmitting: false,
  bindError: null,
  pendingPromptCode: null,
  promptVisible: false,
  dismissedCode: null,
  clipboardChecked: false,

  setOptionsCapability(raw) {
    set({ optionsCapability: parseReferralOptionsCapability(raw) });
  },

  async hydrateForSession(session) {
    const scope = resolveIdentityStorageScope(session);
    const prevScope = get().scope;
    const prevSummary = get().summary;
    const switchingAuthenticatedScope =
      prevScope !== null &&
      prevScope !== 'guest' &&
      prevScope !== 'mock' &&
      prevScope !== scope;
    const epoch = ++referralSessionEpoch;
    refreshSeq += 1;

    // Synchronously clear previous session state before any async storage or network call.
    set({
      scope,
      summary: null,
      optionsCapability: null,
      loading: false,
      error: null,
      bindingSubmitting: false,
      bindError: null,
      promptVisible: false,
      dismissedCode: null,
      clipboardChecked: false,
      ...(switchingAuthenticatedScope ? { pendingPromptCode: null } : {}),
    });

    if (session.dataMode === 'live' && (session.isGuest || !session.token || !scope)) {
      const pendingCode = scope ? await loadPendingGuestReferralCode(scope) : null;
      if (epoch !== referralSessionEpoch) return;
      set({
        pendingPromptCode: pendingCode,
      });
      return;
    }

    const [prefs, guestPending] = await Promise.all([
      loadReferralPromptPrefs(scope),
      loadPendingGuestReferralCode('guest'),
    ]);
    if (epoch !== referralSessionEpoch) return;

    set({
      scope,
      dismissedCode: prefs.dismissedCode,
      clipboardChecked: prefs.clipboardChecked,
      bindError: null,
      ...(guestPending ? { pendingPromptCode: guestPending } : {}),
    });

    if (session.dataMode === 'mock') {
      const mockMe =
        prevSummary && prevScope === 'mock'
          ? prevSummary
          : createInitialMockReferralMe(undefined, {
              edition: getAppEdition(),
              locale: getActiveLocaleSnapshot(),
              landingBaseUrl: getInviteLandingBaseUrl(),
            });
      set({
        optionsCapability: {
          enabled: true,
          inviter_reward_credits:
            mockMe.campaign?.inviter_reward_credits ?? DEFAULT_REFERRAL_REWARD_CREDITS,
          invitee_reward_credits:
            mockMe.campaign?.invitee_reward_credits ?? DEFAULT_REFERRAL_REWARD_CREDITS,
          max_rewards_per_inviter:
            mockMe.campaign?.max_rewards_per_inviter ?? DEFAULT_REFERRAL_MAX_INVITES,
          bind_window_hours: mockMe.campaign?.bind_window_hours ?? DEFAULT_REFERRAL_BIND_WINDOW_HOURS,
        },
        summary: mockMe,
        loading: false,
        error: null,
      });
      const candidate = get().pendingPromptCode;
      if (candidate && canShowNewUserBindPrompt(mockMe, prefs.dismissedCode, candidate)) {
        set({ promptVisible: true });
      }
      return;
    }

    if (prefs.clipboardChecked && !guestPending && !get().pendingPromptCode) {
      return;
    }
    await get().refreshReferral(session);
    if (epoch !== referralSessionEpoch) return;
    const latestMe = get().summary;
    const candidate = get().pendingPromptCode;
    if (candidate && canShowNewUserBindPrompt(latestMe, get().dismissedCode, candidate)) {
      void savePendingGuestReferralCode('guest', null);
      set({ promptVisible: true });
    } else if (!prefs.clipboardChecked && latestMe?.my_binding?.can_bind) {
      void get().maybePromptClipboardCodeForNewUser(session);
    }
  },

  async refreshReferral(session) {
    if (session.dataMode === 'mock') {
      const next =
        get().summary ??
        createInitialMockReferralMe(undefined, {
          edition: getAppEdition(),
          locale: getActiveLocaleSnapshot(),
          landingBaseUrl: getInviteLandingBaseUrl(),
        });
      set({ summary: next, loading: false, error: null });
      return next;
    }
    if (session.isGuest || !session.token) {
      set({ summary: null, loading: false, error: null });
      return null;
    }
    const epoch = referralSessionEpoch;
    const reqSeq = ++refreshSeq;
    const hadSummary = get().summary !== null;
    const prevEarned = get().summary?.stats?.total_earned_credits ?? 0;
    set({ loading: true, error: null });
    try {
      const deviceId = await getOrCreateInstallDeviceId().catch(() => null);
      if (epoch !== referralSessionEpoch || reqSeq !== refreshSeq) return null;
      const data = await gatewayApi.fetchReferralMe(session.token, deviceId);
      if (epoch !== referralSessionEpoch || reqSeq !== refreshSeq) return null;
      set({
        summary: data,
        optionsCapability: data.enabled
          ? {
              enabled: true,
              inviter_reward_credits: data.campaign?.inviter_reward_credits,
              invitee_reward_credits: data.campaign?.invitee_reward_credits,
              max_rewards_per_inviter: data.campaign?.max_rewards_per_inviter,
              bind_window_hours: data.campaign?.bind_window_hours,
            }
          : { enabled: false },
        loading: false,
        error: null,
      });
      const nextEarned = data.stats?.total_earned_credits ?? 0;
      if (hadSummary && nextEarned > prevEarned) {
        referralCallbacks.onCreditsChanged?.();
      }
      return data;
    } catch (err) {
      if (epoch !== referralSessionEpoch || reqSeq !== refreshSeq) return null;
      const msg =
        err instanceof GatewayError
          ? err.status === 404 || err.code === 'referral_disabled'
            ? tActive('store.referral.disabled')
            : tActive('store.referral.loadFailed')
          : tActive('store.referral.networkError');
      set({ loading: false, error: msg });
      return null;
    }
  },

  async submitBindCode(rawInput, session) {
    const normalized = extractReferralCodeFromText(rawInput) ?? normalizeReferralCode(rawInput);
    if (!normalized) {
      const msg = tActive('store.referral.invalidCode');
      set({ bindError: msg });
      return { ok: false, error: msg };
    }
    if (get().bindingSubmitting) {
      return { ok: false, error: tActive('store.referral.bindingBusy') };
    }
    set({ bindingSubmitting: true, bindError: null });

    if (session.dataMode === 'mock') {
      const current =
        get().summary ??
        createInitialMockReferralMe(undefined, {
          edition: getAppEdition(),
          locale: getActiveLocaleSnapshot(),
          landingBaseUrl: getInviteLandingBaseUrl(),
        });
      if (current.my_code && normalized === current.my_code) {
        const msg = tActive('store.referral.selfBind');
        set({ bindingSubmitting: false, bindError: msg });
        return { ok: false, error: msg };
      }
      const nowSec = Math.floor(Date.now() / 1000);
      const rewardCredits =
        current.campaign?.invitee_reward_credits ?? DEFAULT_REFERRAL_REWARD_CREDITS;
      const nextMe: AppReferralMe = {
        ...current,
        my_binding: {
          bound: true,
          can_bind: false,
          bind_deadline_at: current.my_binding?.bind_deadline_at ?? nowSec + 20 * 3600,
          referral_code: normalized,
          status: 'rewarded',
          reward_credits: rewardCredits,
          bound_at: nowSec,
          rewarded_at: nowSec,
        },
      };
      const result: AppReferralBindResponse = {
        bound: true,
        referral_code: normalized,
        status: 'rewarded',
        rewarded: true,
        reward_credits: rewardCredits,
        bound_at: nowSec,
        rewarded_at: nowSec,
      };
      void savePendingGuestReferralCode('guest', null);
      set({
        summary: nextMe,
        bindingSubmitting: false,
        bindError: null,
        promptVisible: false,
        pendingPromptCode: null,
      });
      referralCallbacks.onCreditsChanged?.(rewardCredits);
      return { ok: true, result };
    }

    if (session.isGuest || !session.token) {
      const msg = tActive('store.referral.signInRequired');
      set({ bindingSubmitting: false, bindError: msg });
      return { ok: false, error: msg };
    }

    const epoch = referralSessionEpoch;
    try {
      const deviceId = await getOrCreateInstallDeviceId().catch(() => null);
      if (epoch !== referralSessionEpoch) {
        return { ok: false, error: tActive('store.referral.authChanged') };
      }
      const res = await gatewayApi.bindReferralCode(session.token, {
        code: normalized,
        device_id: deviceId,
      });
      if (epoch !== referralSessionEpoch) {
        return { ok: false, error: tActive('store.referral.authChanged') };
      }
      void savePendingGuestReferralCode('guest', null);
      set({
        bindingSubmitting: false,
        bindError: null,
        promptVisible: false,
        pendingPromptCode: null,
      });
      await get().refreshReferral(session);
      if (res.rewarded) {
        referralCallbacks.onCreditsChanged?.();
      }
      return { ok: true, result: res };
    } catch (err) {
      if (epoch !== referralSessionEpoch) {
        return { ok: false, error: tActive('store.referral.authChanged') };
      }
      const msg =
        err instanceof GatewayError
          ? formatReferralBindErrorMessage(err.code, err.message, getActiveLocaleSnapshot())
          : tActive('store.referral.bindFailed');
      set({ bindingSubmitting: false, bindError: msg });
      return { ok: false, error: msg };
    }
  },

  async captureIncomingDeepLinkCode(rawCode, session) {
    const normalized = normalizeReferralCode(rawCode);
    if (!normalized) return;
    const scope = resolveIdentityStorageScope(session);
    if (session.dataMode === 'live' && (session.isGuest || !session.token)) {
      set({ pendingPromptCode: normalized });
      await savePendingGuestReferralCode('guest', normalized);
      return;
    }
    const me = get().summary;
    if (me) {
      if (canShowNewUserBindPrompt(me, get().dismissedCode, normalized)) {
        set({ pendingPromptCode: normalized, promptVisible: true, bindError: null });
      }
      return;
    }
    set({ pendingPromptCode: normalized });
    if (scope) {
      await savePendingGuestReferralCode('guest', normalized);
    }
  },

  async maybePromptClipboardCodeForNewUser(session) {
    if (session.dataMode !== 'live' || session.isGuest || !session.token) return;
    const me = get().summary;
    const scope = get().scope;
    if (!scope || get().clipboardChecked || !me?.enabled || !me.my_binding?.can_bind) {
      return;
    }
    const epoch = referralSessionEpoch;
    let detected: string | null = null;
    try {
      if (Platform.OS === 'web') {
        // Avoid browser clipboard permission popups automatically on web load.
        set({ clipboardChecked: true });
        await saveReferralPromptPrefs(scope, {
          clipboardChecked: true,
          dismissedCode: get().dismissedCode,
        });
        return;
      }
      const Clipboard = await import('expo-clipboard');
      if (epoch !== referralSessionEpoch) return;
      const hasStr = await Clipboard.hasStringAsync();
      if (epoch !== referralSessionEpoch) return;
      if (!hasStr) {
        set({ clipboardChecked: true });
        await saveReferralPromptPrefs(scope, {
          clipboardChecked: true,
          dismissedCode: get().dismissedCode,
        });
        return;
      }
      const content = await Clipboard.getStringAsync();
      if (epoch !== referralSessionEpoch) return;
      detected = extractReferralCodeFromText(content);
    } catch {
      detected = null;
    }
    if (epoch !== referralSessionEpoch) return;
    set({ clipboardChecked: true });
    await saveReferralPromptPrefs(scope, {
      clipboardChecked: true,
      dismissedCode: get().dismissedCode,
    });
    if (epoch !== referralSessionEpoch) return;
    if (detected && canShowNewUserBindPrompt(get().summary, get().dismissedCode, detected)) {
      set({ pendingPromptCode: detected, promptVisible: true, bindError: null });
    }
  },

  dismissPrompt() {
    const { scope, pendingPromptCode } = get();
    const dismissed = normalizeReferralCode(pendingPromptCode);
    set({
      promptVisible: false,
      bindError: null,
      ...(dismissed ? { dismissedCode: dismissed } : {}),
    });
    if (scope) {
      void saveReferralPromptPrefs(scope, {
        clipboardChecked: get().clipboardChecked,
        dismissedCode: dismissed ?? get().dismissedCode,
      });
    }
  },

  clearError() {
    set({ error: null });
  },

  clearBindError() {
    set({ bindError: null });
  },

  resetForSignOut() {
    referralSessionEpoch += 1;
    refreshSeq += 1;
    set({
      scope: null,
      optionsCapability: null,
      summary: null,
      loading: false,
      error: null,
      bindingSubmitting: false,
      bindError: null,
      pendingPromptCode: null,
      promptVisible: false,
      dismissedCode: null,
      clipboardChecked: false,
    });
  },
}));
