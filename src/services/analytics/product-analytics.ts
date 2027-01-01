import { getAppEdition, getPostHogHost, getPostHogProjectToken } from '@/config/env';
import {
  diffProductAnalyticsSession,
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
  let currentDistinctId: string | null = null;
  let lastScreenName: string | null = null;
  let pendingOperations: ((target: ProductAnalyticsClient) => void)[] = [];

  const isEnabled = (): boolean => {
    if (disabled) return false;
    if (options.isDevRuntime()) return false;
    if (!options.isEditionEnabled()) return false;
    return options.getProjectToken() !== null;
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
        if (!token) return;
        const loaded = await options.loadClient({ token, host: options.getHost() });
        client = loaded;
        const queued = pendingOperations;
        pendingOperations = [];
        for (const operation of queued) {
          try {
            operation(loaded);
          } catch {
            // Analytics must never break user flows.
          }
        }
      } catch {
        client = null;
        pendingOperations = [];
      }
    })();
    return initPromise;
  };

  const runWithClient = (operation: (target: ProductAnalyticsClient) => void): void => {
    if (client) {
      try {
        operation(client);
      } catch {
        // Analytics must never break user flows.
      }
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

  const syncSession = (snapshot: ProductAnalyticsSessionSnapshot): void => {
    const nextDistinctId = resolveProductAnalyticsDistinctId(snapshot);
    const transition = diffProductAnalyticsSession(currentDistinctId, nextDistinctId);
    currentDistinctId = nextDistinctId;
    if (!transition.reset && !transition.identify && !transition.signedIn && !transition.signedOut) {
      return;
    }
    runWithClient((target) => {
      if (transition.signedOut) target.capture(PRODUCT_ANALYTICS_EVENTS.signedOut);
      if (transition.reset) target.reset();
      if (transition.identify) target.identify(transition.identify);
      if (transition.signedIn) target.capture(PRODUCT_ANALYTICS_EVENTS.signedIn);
    });
  };

  const capture = (
    eventName: ProductAnalyticsEventName,
    properties?: ProductAnalyticsProperties | null,
  ): void => {
    const sanitized = sanitizeProductAnalyticsProperties(eventName, properties);
    runWithClient((target) => target.capture(eventName, sanitized));
  };

  const trackScreen = (pathname: string | null | undefined): void => {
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
