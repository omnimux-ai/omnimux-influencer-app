import { getAppEdition, getPostHogHost, getPostHogProjectToken } from '@/config/env';
import type { AppEdition } from '@/domain/influencer/app-edition';
import {
  diffProductAnalyticsSession,
  isProductAnalyticsEventAllowedForEdition,
  normalizeProductAnalyticsDistinctId,
  normalizeProductAnalyticsScreenName,
  PRODUCT_ANALYTICS_EVENTS,
  resolveProductAnalyticsDistinctId,
  sanitizeProductAnalyticsProperties,
  type ProductAnalyticsEventName,
  type ProductAnalyticsLifecycleState,
  type ProductAnalyticsProperties,
  type ProductAnalyticsSessionSnapshot,
} from '@/domain/influencer/product-analytics';

/**
 * Minimal analytics client surface shared across the global PostHog client and
 * the CN Gateway->TLS client. Kept structural so the service can be unit-tested
 * with a fake client without loading native modules.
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
  /** Updates the current Bearer token for first-party authenticated batching (CN). */
  updateAuthContext?(token: string | null, distinctId: string | null): void;
  /** Records app lifecycle transitions (CN). */
  trackLifecycle?(state: ProductAnalyticsLifecycleState): void;
  /** Flushes buffered events immediately (CN). */
  flush?(): Promise<void>;
}

export interface ProductAnalyticsServiceOptions {
  edition?: AppEdition;
  isEditionEnabled: () => boolean;
  getProjectToken: () => string | null;
  getHost: () => string;
  isDevRuntime: () => boolean;
  loadClient: (config: { token: string | null; host: string; edition: AppEdition }) => Promise<ProductAnalyticsClient>;
  requireProjectToken?: boolean;
}

const PENDING_OPERATION_LIMIT = 64;

export function createProductAnalyticsService(options: ProductAnalyticsServiceOptions) {
  const edition: AppEdition = options.edition ?? 'global';
  const requireProjectToken = options.requireProjectToken ?? edition === 'global';

  let client: ProductAnalyticsClient | null = null;
  let disabled = false;
  let initPromise: Promise<void> | null = null;
  let latestSnapshot: ProductAnalyticsSessionSnapshot | null = null;
  let currentDistinctId: string | null = null;
  let lastScreenName: string | null = null;
  let pendingAuthMethod: string | null = null;
  let hasAppliedInitialSession = false;
  let pendingOperations: ((target: ProductAnalyticsClient) => void)[] = [];

  const isEnabled = (): boolean => {
    if (disabled) return false;
    if (options.isDevRuntime()) return false;
    if (!options.isEditionEnabled()) return false;
    if (requireProjectToken) {
      return options.getProjectToken() !== null;
    }
    return true;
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
    const isInitialHydration = !hasAppliedInitialSession;
    hasAppliedInitialSession = true;
    const nextDistinctId = resolveProductAnalyticsDistinctId(latestSnapshot);
    const transition = diffProductAnalyticsSession(currentDistinctId, nextDistinctId);
    const target = client;
    if (!transition.reset && !transition.identify && !transition.signedIn && !transition.signedOut) {
      pendingAuthMethod = null;
      if (nextDistinctId && latestSnapshot.token) {
        runSafely(target, (active) => active.updateAuthContext?.(latestSnapshot?.token ?? null, nextDistinctId));
      }
      return;
    }
    currentDistinctId = nextDistinctId;
    if (transition.signedOut) {
      pendingAuthMethod = null;
      runSafely(target, (active) => active.capture(PRODUCT_ANALYTICS_EVENTS.signedOut));
    }
    if (transition.reset) {
      runSafely(target, (active) => active.reset());
    }
    if (transition.identify) {
      const distinctId = transition.identify;
      const nextToken = latestSnapshot.token;
      runSafely(target, (active) => {
        active.updateAuthContext?.(nextToken, distinctId);
        active.identify(distinctId);
      });
    } else if (!nextDistinctId) {
      runSafely(target, (active) => active.updateAuthContext?.(null, null));
    }
    const skipInitialCnSignedIn =
      edition === 'cn' && isInitialHydration && !pendingAuthMethod;
    if (transition.signedIn && !skipInitialCnSignedIn) {
      const rawMethod = pendingAuthMethod;
      pendingAuthMethod = null;
      const props = sanitizeProductAnalyticsProperties(
        PRODUCT_ANALYTICS_EVENTS.signedIn,
        rawMethod ? { auth_method: rawMethod } : undefined,
        edition,
      );
      runSafely(target, (active) =>
        Object.keys(props).length > 0
          ? active.capture(PRODUCT_ANALYTICS_EVENTS.signedIn, props)
          : active.capture(PRODUCT_ANALYTICS_EVENTS.signedIn),
      );
    } else {
      pendingAuthMethod = null;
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
        if (requireProjectToken && !token) {
          disabled = true;
          pendingOperations = [];
          return;
        }
        const loaded = await options.loadClient({ token, host: options.getHost(), edition });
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

  const noteAuthMethod = (method: string | null | undefined): void => {
    const clean = typeof method === 'string' ? method.trim() : '';
    pendingAuthMethod = clean ? clean.slice(0, 32) : null;
  };

  const capture = (
    eventName: ProductAnalyticsEventName,
    properties?: ProductAnalyticsProperties | null,
  ): void => {
    if (isMockSession()) return;
    if (!isProductAnalyticsEventAllowedForEdition(edition, eventName)) return;
    const sanitized = sanitizeProductAnalyticsProperties(eventName, properties, edition);
    runWithClient((target) => target.capture(eventName, sanitized));
  };

  const trackScreen = (pathname: string | null | undefined): void => {
    if (isMockSession()) return;
    const name = normalizeProductAnalyticsScreenName(pathname);
    if (!name || name === lastScreenName) return;
    lastScreenName = name;
    runWithClient((target) => target.screen(name));
  };

  const trackLifecycle = (state: ProductAnalyticsLifecycleState): void => {
    if (isMockSession()) return;
    if (edition !== 'cn') return;
    runWithClient((target) => target.trackLifecycle?.(state));
  };

  const flush = (): Promise<void> => {
    if (!client) return Promise.resolve();
    try {
      return Promise.resolve(client.flush?.()).catch(() => undefined);
    } catch {
      return Promise.resolve();
    }
  };

  return {
    init,
    syncSession,
    noteAuthMethod,
    capture,
    trackScreen,
    trackLifecycle,
    flush,
    isEnabled,
  };
}

async function loadPostHogClient(config: {
  token: string | null;
  host: string;
}): Promise<ProductAnalyticsClient> {
  if (!config.token) {
    throw new Error('Missing PostHog project token');
  }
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

async function loadCnTelemetryClient(): Promise<ProductAnalyticsClient> {
  const [{ createCnTelemetryClient }, { getOrCreateInstallDeviceId }, { gatewayApi }, ConstantsMod, DeviceMod, LocaleMod, RN] =
    await Promise.all([
      import('./cn-telemetry-client'),
      import('@/services/auth/device-id'),
      import('@/services/api/gateway-client'),
      import('expo-constants'),
      import('expo-device'),
      import('@/i18n/active-locale'),
      import('react-native'),
    ]);
  const Constants = ConstantsMod.default;
  const sessionId = `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const appBuild =
    String(
      RN.Platform.OS === 'ios'
        ? (Constants.expoConfig?.ios?.buildNumber ?? '')
        : (Constants.expoConfig?.android?.versionCode ?? ''),
    ) || '0';
  const osVersion = String(RN.Platform.Version ?? '');
  const deviceModel = typeof DeviceMod.modelName === 'string' ? DeviceMod.modelName : '';

  return createCnTelemetryClient({
    sessionId,
    getInstallId: () => getOrCreateInstallDeviceId(),
    getMetadata: () => ({
      platform: RN.Platform.OS,
      appVersion,
      appBuild,
      osVersion,
      deviceModel,
      locale: LocaleMod.getActiveLocaleSnapshot(),
    }),
    sendBatch: (token, payload, headers) =>
      gatewayApi.reportTelemetryEvents(token, payload, headers),
  });
}

const activeEdition: AppEdition = getAppEdition();

const analyticsService = createProductAnalyticsService({
  edition: activeEdition,
  isEditionEnabled: () => activeEdition === 'global' || activeEdition === 'cn',
  requireProjectToken: activeEdition === 'global',
  getProjectToken: getPostHogProjectToken,
  getHost: getPostHogHost,
  isDevRuntime: () => typeof __DEV__ !== 'undefined' && __DEV__ === true,
  loadClient: (config) =>
    config.edition === 'global' ? loadPostHogClient(config) : loadCnTelemetryClient(),
});

export function initProductAnalytics(): Promise<void> {
  return analyticsService.init();
}

export function syncProductAnalyticsSession(snapshot: ProductAnalyticsSessionSnapshot): void {
  analyticsService.syncSession(snapshot);
}

export function noteProductAuthMethod(method: string | null | undefined): void {
  analyticsService.noteAuthMethod(method);
}

export function trackProductScreen(pathname: string | null | undefined): void {
  analyticsService.trackScreen(pathname);
}

export function trackProductLifecycle(state: ProductAnalyticsLifecycleState): void {
  analyticsService.trackLifecycle(state);
}

export function flushProductAnalytics(): Promise<void> {
  return analyticsService.flush();
}

export function captureProductEvent(
  eventName: ProductAnalyticsEventName,
  properties?: ProductAnalyticsProperties | null,
): void {
  analyticsService.capture(eventName, properties);
}
