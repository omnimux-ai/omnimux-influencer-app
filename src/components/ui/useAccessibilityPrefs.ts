import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

export interface AccessibilityPrefs {
  reduceMotion: boolean;
  reduceTransparency: boolean;
}

const DEFAULT_PREFS: AccessibilityPrefs = {
  reduceMotion: false,
  reduceTransparency: false,
};

let currentPrefs: AccessibilityPrefs = DEFAULT_PREFS;
let listenersInitialized = false;
let subscriberCount = 0;
let motionSub: { remove?: () => void } | null = null;
let transparencySub: { remove?: () => void } | null = null;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  for (const listener of subscribers) {
    listener();
  }
}

function updatePrefs(patch: Partial<AccessibilityPrefs>) {
  const nextReduceMotion = patch.reduceMotion ?? currentPrefs.reduceMotion;
  const nextReduceTransparency = patch.reduceTransparency ?? currentPrefs.reduceTransparency;
  if (
    nextReduceMotion === currentPrefs.reduceMotion &&
    nextReduceTransparency === currentPrefs.reduceTransparency
  ) {
    return;
  }
  currentPrefs = {
    reduceMotion: nextReduceMotion,
    reduceTransparency: nextReduceTransparency,
  };
  notifySubscribers();
}

function ensureAccessibilityListeners() {
  if (listenersInitialized) return;
  listenersInitialized = true;

  AccessibilityInfo.isReduceMotionEnabled()
    .then((enabled) => {
      updatePrefs({ reduceMotion: Boolean(enabled) });
    })
    .catch(() => undefined);

  if (typeof AccessibilityInfo.isReduceTransparencyEnabled === 'function') {
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        updatePrefs({ reduceTransparency: Boolean(enabled) });
      })
      .catch(() => undefined);
  }

  motionSub =
    AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      updatePrefs({ reduceMotion: Boolean(enabled) });
    }) ?? null;

  transparencySub =
    AccessibilityInfo.addEventListener?.('reduceTransparencyChanged', (enabled) => {
      updatePrefs({ reduceTransparency: Boolean(enabled) });
    }) ?? null;
}

function subscribe(listener: () => void): () => void {
  ensureAccessibilityListeners();
  subscribers.add(listener);
  subscriberCount += 1;
  return () => {
    subscribers.delete(listener);
    subscriberCount = Math.max(0, subscriberCount - 1);
    if (subscriberCount === 0 && listenersInitialized) {
      motionSub?.remove?.();
      transparencySub?.remove?.();
      motionSub = null;
      transparencySub = null;
      listenersInitialized = false;
    }
  };
}

function getSnapshot(): AccessibilityPrefs {
  return currentPrefs;
}

/**
 * Shared singleton subscription to system Reduce Motion and Reduce Transparency preferences.
 * Issues at most one pair of native queries/listeners across the entire mounted tree.
 */
export function useAccessibilityPrefs(): AccessibilityPrefs {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
