import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import {
  initProductAnalytics,
  syncProductAnalyticsSession,
  trackProductScreen,
} from '@/services/analytics/product-analytics';
import { useAuthStore } from '@/stores/auth-store';

/**
 * Headless bridge that wires the global (Starmiro) edition to PostHog Cloud:
 * SDK initialization, signed-in account identity sync, and route screen views.
 * Every call is a no-op for the cn edition, mock sessions, or builds without
 * a PostHog project token (dev/preview).
 */
export function ProductAnalyticsBridge() {
  const pathname = usePathname();
  const initialized = useAuthStore((s) => s.initialized);
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const isGuest = useAuthStore((s) => s.isGuest);
  const accountKey = useAuthStore((s) => s.accountKey);

  useEffect(() => {
    void initProductAnalytics();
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
