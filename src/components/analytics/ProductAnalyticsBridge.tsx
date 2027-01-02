import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import {
  flushProductAnalytics,
  initProductAnalytics,
  syncProductAnalyticsSession,
  trackProductLifecycle,
  trackProductScreen,
} from '@/services/analytics/product-analytics';
import { useAuthStore } from '@/stores/auth-store';

/**
 * Headless bridge that wires dual-edition product analytics:
 * - global (Starmiro): PostHog Cloud (EU)
 * - cn (创造她): first-party Gateway batching into Volcengine TLS
 * Every call is a no-op in __DEV__, mock sessions, or unconfigured global builds.
 */
export function ProductAnalyticsBridge() {
  const pathname = usePathname();
  const initialized = useAuthStore((s) => s.initialized);
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const isGuest = useAuthStore((s) => s.isGuest);
  const accountKey = useAuthStore((s) => s.accountKey);
  const enteredBackgroundRef = useRef(false);

  useEffect(() => {
    void initProductAnalytics();
    trackProductLifecycle('cold_start');
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        if (nextState === 'background') {
          enteredBackgroundRef.current = true;
          trackProductLifecycle('background');
        }
        void flushProductAnalytics();
      } else if (enteredBackgroundRef.current && nextState === 'active') {
        enteredBackgroundRef.current = false;
        trackProductLifecycle('foreground');
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    // Sync even before auth hydration so mock-mode previews are recognized
    // from the first render and never queue analytics work.
    syncProductAnalyticsSession({
      dataMode,
      initialized,
      isGuest,
      token,
      accountKey,
    });
  }, [initialized, dataMode, token, isGuest, accountKey]);

  useEffect(() => {
    trackProductScreen(pathname);
  }, [pathname]);

  return null;
}
