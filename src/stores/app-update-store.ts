import { create } from 'zustand';
import {
  formatUpdateCheckErrorMessage,
  formatUpdateOpenErrorMessage,
  shouldPresentAutoUpdatePrompt,
  shouldRunAutoUpdateCheck,
  type UpdateCheckEvaluation,
} from '@/domain/influencer/app-update';
import { checkForAppUpdate, openAppUpdateTarget } from '@/services/app-update-service';
import { loadAppUpdatePrefs, saveAppUpdatePrefs } from '@/services/storage/app-update-storage';
import { useAuthStore } from './auth-store';
import { useToastStore } from './toast-store';

export type UpdateCheckingMode = 'idle' | 'auto' | 'manual';

interface AppUpdateState {
  prefsLoaded: boolean;
  dismissedReleaseKey: string | null;
  snoozedReleaseKey: string | null;
  checkingMode: UpdateCheckingMode;
  evaluation: UpdateCheckEvaluation | null;
  manualErrorMessage: string | null;
  lastAttemptAt: number | null;
  promptVisible: boolean;
  deferredAutoPrompt: boolean;
  openingUpdate: boolean;

  hydratePrefs: () => Promise<void>;
  checkForUpdate: (opts?: {
    source?: 'auto' | 'manual';
    forceCheck?: boolean;
  }) => Promise<UpdateCheckEvaluation | null>;
  syncPromptVisibility: () => void;
  snoozePrompt: () => void;
  dismissCurrentRelease: () => Promise<void>;
  openPendingUpdate: () => Promise<boolean>;
}

let prefsHydratePromise: Promise<void> | null = null;
let activeCheckAbort: AbortController | null = null;
let checkEpoch = 0;

function isAuthOrPaywallModalOpen(): boolean {
  const auth = useAuthStore.getState();
  return auth.loginGateOpen || auth.paywallOpen;
}

export const useAppUpdateStore = create<AppUpdateState>((set, get) => ({
  prefsLoaded: false,
  dismissedReleaseKey: null,
  snoozedReleaseKey: null,
  checkingMode: 'idle',
  evaluation: null,
  manualErrorMessage: null,
  lastAttemptAt: null,
  promptVisible: false,
  deferredAutoPrompt: false,
  openingUpdate: false,

  async hydratePrefs() {
    if (get().prefsLoaded) return;
    if (!prefsHydratePromise) {
      prefsHydratePromise = loadAppUpdatePrefs()
        .then((prefs) => {
          set((state) => ({
            prefsLoaded: true,
            dismissedReleaseKey: state.dismissedReleaseKey ?? prefs.dismissedReleaseKey,
          }));
        })
        .finally(() => {
          prefsHydratePromise = null;
        });
    }
    await prefsHydratePromise;
  },

  async checkForUpdate(opts) {
    const source = opts?.source ?? 'auto';
    await get().hydratePrefs();

    const preState = get();
    if (source === 'auto') {
      const shouldRun = shouldRunAutoUpdateCheck({
        isChecking: preState.checkingMode !== 'idle',
        lastAttemptAt: preState.lastAttemptAt,
        now: Date.now(),
        force: opts?.forceCheck,
      });
      if (!shouldRun) {
        if (
          preState.evaluation?.status === 'update_available' &&
          preState.evaluation.isForced &&
          !preState.promptVisible
        ) {
          set({ promptVisible: true });
        }
        return preState.evaluation;
      }
    } else {
      activeCheckAbort?.abort();
    }

    const epoch = ++checkEpoch;
    const controller = new AbortController();
    activeCheckAbort = controller;

    set((state) => ({
      checkingMode: source,
      manualErrorMessage: source === 'manual' ? null : state.manualErrorMessage,
    }));

    try {
      const result = await checkForAppUpdate({ signal: controller.signal });
      if (epoch !== checkEpoch || controller.signal.aborted) {
        return get().evaluation;
      }

      const latestState = get();
      let nextDismissed = latestState.dismissedReleaseKey;
      let nextSnoozed = latestState.snoozedReleaseKey;
      let nextPromptVisible = false;
      let nextDeferredAutoPrompt = false;
      const blockingModalOpen = isAuthOrPaywallModalOpen();

      if (result.status === 'up_to_date') {
        if (nextDismissed !== null) {
          nextDismissed = null;
          void saveAppUpdatePrefs({ dismissedReleaseKey: null });
        }
        nextSnoozed = null;
      } else if (result.isForced) {
        nextPromptVisible = true;
      } else if (source === 'auto') {
        nextPromptVisible = shouldPresentAutoUpdatePrompt({
          evaluation: result,
          dismissedReleaseKey: nextDismissed,
          snoozedReleaseKey: nextSnoozed,
          isBlockingModalOpen: blockingModalOpen,
        });
        if (
          !nextPromptVisible &&
          blockingModalOpen &&
          nextDismissed !== result.releaseKey &&
          nextSnoozed !== result.releaseKey
        ) {
          nextDeferredAutoPrompt = true;
        }
      }

      set({
        evaluation: result,
        dismissedReleaseKey: nextDismissed,
        snoozedReleaseKey: nextSnoozed,
        manualErrorMessage: null,
        lastAttemptAt: Date.now(),
        checkingMode: 'idle',
        promptVisible: nextPromptVisible,
        deferredAutoPrompt: nextDeferredAutoPrompt,
      });
      return result;
    } catch (error) {
      if (epoch !== checkEpoch || controller.signal.aborted) {
        return get().evaluation;
      }

      set((state) => ({
        lastAttemptAt: Date.now(),
        checkingMode: 'idle',
        manualErrorMessage:
          source === 'manual' ? formatUpdateCheckErrorMessage(error) : state.manualErrorMessage,
      }));
      return null;
    } finally {
      if (activeCheckAbort === controller) {
        activeCheckAbort = null;
      }
    }
  },

  syncPromptVisibility() {
    const state = get();
    if (state.promptVisible) return;
    if (state.evaluation?.status === 'update_available' && state.evaluation.isForced) {
      set({ promptVisible: true, deferredAutoPrompt: false });
      return;
    }
    if (!state.deferredAutoPrompt) return;
    if (
      shouldPresentAutoUpdatePrompt({
        evaluation: state.evaluation,
        dismissedReleaseKey: state.dismissedReleaseKey,
        snoozedReleaseKey: state.snoozedReleaseKey,
        isBlockingModalOpen: isAuthOrPaywallModalOpen(),
      })
    ) {
      set({ promptVisible: true, deferredAutoPrompt: false });
    }
  },

  snoozePrompt() {
    const state = get();
    if (state.evaluation?.status === 'update_available' && state.evaluation.isForced) {
      return;
    }
    set({
      promptVisible: false,
      deferredAutoPrompt: false,
      snoozedReleaseKey:
        state.evaluation?.status === 'update_available'
          ? state.evaluation.releaseKey
          : state.snoozedReleaseKey,
    });
  },

  async dismissCurrentRelease() {
    const state = get();
    if (state.evaluation?.status !== 'update_available' || state.evaluation.isForced) {
      return;
    }
    const { releaseKey } = state.evaluation;
    set({
      promptVisible: false,
      deferredAutoPrompt: false,
      dismissedReleaseKey: releaseKey,
      snoozedReleaseKey: releaseKey,
    });
    await saveAppUpdatePrefs({ dismissedReleaseKey: releaseKey });
  },

  async openPendingUpdate() {
    const state = get();
    if (state.openingUpdate || state.evaluation?.status !== 'update_available') {
      return false;
    }
    const targetEvaluation = state.evaluation;
    set({ openingUpdate: true });
    try {
      const opened = await openAppUpdateTarget(targetEvaluation);
      if (!opened) {
        useToastStore.getState().show(formatUpdateOpenErrorMessage(targetEvaluation.updateUrl), 'error');
      }
      return opened;
    } catch {
      useToastStore.getState().show(formatUpdateOpenErrorMessage(targetEvaluation.updateUrl), 'error');
      return false;
    } finally {
      set({ openingUpdate: false });
    }
  },
}));
