import { getAppEdition, getPostHogHost, getPostHogProjectToken } from '@/config/env';
import {
  diffProductAnalyticsSession,
  normalizeProductAnalyticsDistinctId,
  normalizeProductAnalyticsScreenName,
  PRODUCT_ANALYTICS_EVENTS,
  resolveProductAnalyticsDistinctId,
  sanitizeProductAnalyticsProperties,
  type ProductAnalyticsEventName,
  type ProductAnalyticsProperties,
  type ProductAnalyticsSessionSnapshot,
} from '@/domain/influencer/product-analytics';

/**
 * Minimal PostHog React Native client surface used by the app. Kept structural
 * so the service can be unit-tested with a fake client without loading native
 * modules.
 */
export interface ProductAnalyticsClient {
  capture(event: string, properties?: Record<string, unknown>): void;
  screen(name: string, properties?: Record<string, unknown>): void;
  identify(distinctId: string, properties?: Record<string, unknown>): void;
  reset(): void;
  /**
   * Distinct ID currently persisted by the SDK (restored across launches).
   * Returns an empty string until the SDK finishes loading its persisted state.
   */
  getDistinctId?(): string;
  /** Resolves once the SDK has loaded its persisted state. */
  ready?(): Promise<void>;
}

export interface ProductAnalyticsServiceOptions {
  isEditionEnabled: () => boolean;
  getProjectToken: () => string | null;
  getHost: () => string;
  isDevRuntime: () => boolean;
  loadClient: (config: { token: string; host: string }) => Promise<ProductAnalyticsClient>;
}

const PENDING_OPERATION_LIMIT = 64;

export function createProductAnalyticsService(options: ProductAnalyticsServiceOptions) {
  let client: ProductAnalyticsClient | null = null;
  let disabled = false;
  let initPromise: Promise<void> | null = null;
  let latestSnapshot: ProductAnalyticsSessionSnapshot | null = null;
  let currentDistinctId: string | null = null;
  let lastScreenName: string | null = null;
  let pendingOperations: ((target: ProductAnalyticsClient) => void)[] = [];

  const isEnabled = (): boolean => {
    if (disabled) return false;
    if (options.isDevRuntime()) return false;
    if (!options.isEditionEnabled()) return false;
    return options.getProjectToken() !== null;
  };

  const runSafely = (
    target: ProductAnalyticsClient,
    operation: (active: ProductAnalyticsClient) => void,
  ): void => {
    try {
      operation(target);
    } catch {
      // Analytics must never break user flows.
    }
  };

  const readPersistedDistinctId = (target: ProductAnalyticsClient): string | null => {
    try {
      return normalizeProductAnalyticsDistinctId(target.getDistinctId?.());
    } catch {
      return null;
    }
  };

  const waitForClientReady = async (target: ProductAnalyticsClient): Promise<void> => {
    try {
      await target.ready?.();
    } catch {
      // A missing or rejected ready() falls back to whatever the SDK has in memory.
    }
  };

  const applySession = (): void => {
    if (!client || !latestSnapshot || latestSnapshot.dataMode !== 'live') return;
    // Before the auth store hydrates we cannot tell a signed-out launch from a
    // pending stored session, so wait for the first initialized snapshot.
    if (!latestSnapshot.initialized) return;
    const nextDistinctId = resolveProductAnalyticsDistinctId(latestSnapshot);
    const transition = diffProductAnalyticsSession(currentDistinctId, nextDistinctId);
    currentDistinctId = nextDistinctId;
    if (!transition.reset && !transition.identify && !transition.signedIn && !transition.signedOut) {
      return;
    }
    const target = client;
    if (transition.signedOut) {
      runSafely(target, (active) => active.capture(PRODUCT_ANALYTICS_EVENTS.signedOut));
    }
    if (transition.reset) {
      runSafely(target, (active) => active.reset());
    }
    if (transition.identify) {
      const distinctId = transition.identify;
      runSafely(target, (active) => active.identify(distinctId));
    }
    if (transition.signedIn) {
      runSafely(target, (active) => active.capture(PRODUCT_ANALYTICS_EVENTS.signedIn));
    }
  };

  const init = (): Promise<void> => {
    if (initPromise) return initPromise;
    if (!isEnabled()) {
      disabled = true;
      pendingOperations = [];
      initPromise = Promise.resolve();
      return initPromise;
    }
    initPromise = (async () => {
      try {
        const token = options.getProjectToken();
        if (!token) {
          disabled = true;
          pendingOperations = [];
          return;
        }
        const loaded = await options.loadClient({ token, host: options.getHost() });
        // The React Native SDK loads its persisted distinct ID asynchronously,
        // so wait for ready() before hydrating the tracked account.
        await waitForClientReady(loaded);
        client = loaded;
        // Hydrate from the SDK's persisted distinct ID so a cold start of an
        // already signed-in account does not re-emit identify/signed_in.
        currentDistinctId = readPersistedDistinctId(loaded);
        applySession();
        const queued = pendingOperations;
        pendingOperations = [];
        if (!isMockSession()) {
          for (const operation of queued) {
            runSafely(loaded, operation);
          }
        }
      } catch {
        client = null;
        disabled = true;
        pendingOperations = [];
      }
    })();
    return initPromise;
  };

  const runWithClient = (operation: (target: ProductAnalyticsClient) => void): void => {
    if (client) {
      runSafely(client, operation);
      return;
    }
    if (disabled || !isEnabled()) {
      disabled = true;
      pendingOperations = [];
      return;
    }
    if (!initPromise) void init();
    if (pendingOperations.length < PENDING_OPERATION_LIMIT) {
      pendingOperations.push(operation);
    }
  };

  const isMockSession = (): boolean => latestSnapshot?.dataMode === 'mock';

  const syncSession = (snapshot: ProductAnalyticsSessionSnapshot): void => {
    latestSnapshot = snapshot;
    if (client) {
      applySession();
      return;
    }
    if (disabled) return;
    if (!initPromise && isEnabled()) void init();
  };

  const capture = (
    eventName: ProductAnalyticsEventName,
    properties?: ProductAnalyticsProperties | null,
  ): void => {
    if (isMockSession()) return;
    const sanitized = sanitizeProductAnalyticsProperties(eventName, properties);
    runWithClient((target) => target.capture(eventName, sanitized));
  };

  const trackScreen = (pathname: string | null | undefined): void => {
    if (isMockSession()) return;
    const name = normalizeProductAnalyticsScreenName(pathname);
    if (!name || name === lastScreenName) return;
    lastScreenName = name;
    runWithClient((target) => target.screen(name));
  };

  return { init, syncSession, capture, trackScreen, isEnabled };
}

async function loadPostHogClient(config: {
  token: string;
  host: string;
}): Promise<ProductAnalyticsClient> {
  const { default: PostHog } = await import('posthog-react-native');
  return new PostHog(config.token, {
    host: config.host,
    captureAppLifecycleEvents: true,
    // Session replay stays off until explicitly approved: it adds native
    // recording work and needs its own privacy review.
    enableSessionReplay: false,
    disabled: false,
  }) as unknown as ProductAnalyticsClient;
}

const posthogService = createProductAnalyticsService({
  isEditionEnabled: () => getAppEdition() === 'global',
  getProjectToken: getPostHogProjectToken,
  getHost: getPostHogHost,
  isDevRuntime: () => typeof __DEV__ !== 'undefined' && __DEV__ === true,
  loadClient: loadPostHogClient,
});

export function initProductAnalytics(): Promise<void> {
  return posthogService.init();
}

export function syncProductAnalyticsSession(snapshot: ProductAnalyticsSessionSnapshot): void {
  posthogService.syncSession(snapshot);
}

export function trackProductScreen(pathname: string | null | undefined): void {
  posthogService.trackScreen(pathname);
}

export function captureProductEvent(
  eventName: ProductAnalyticsEventName,
  properties?: ProductAnalyticsProperties | null,
): void {
  posthogService.capture(eventName, properties);
}
