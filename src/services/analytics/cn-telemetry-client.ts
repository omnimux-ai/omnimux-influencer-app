import {
  chunkTelemetryEvents,
  isAnonymousTelemetryEventAllowed,
  MAX_TELEMETRY_QUEUE_SIZE,
  normalizeProductAnalyticsDistinctId,
  normalizeTelemetryInstallId,
  PRODUCT_ANALYTICS_EVENTS,
  sanitizeProductAnalyticsProperties,
  type ProductAnalyticsEventName,
  type ProductAnalyticsLifecycleState,
  type ProductAnalyticsProperties,
  type TelemetryEventsBatchPayload,
  type TelemetryEventWireItem,
} from '@/domain/influencer/product-analytics';

export interface CnTelemetryDeviceMetadata {
  platform: string;
  appVersion: string;
  appBuild: string;
  osVersion: string;
  deviceModel: string;
  locale: string;
}

export interface CnTelemetryClientOptions {
  sessionId: string;
  getInstallId: () => Promise<string | null>;
  getMetadata: () => CnTelemetryDeviceMetadata;
  sendBatch: (
    token: string | null,
    payload: TelemetryEventsBatchPayload,
    headers: Record<string, string>,
  ) => Promise<void>;
  nowMs?: () => number;
  flushIntervalMs?: number;
}

interface QueuedTelemetryItem {
  item: TelemetryEventWireItem;
  retried: boolean;
  /** Captured at enqueue time so signed_out survives concurrent flush + reset. */
  token: string | null;
}

const DEFAULT_FLUSH_INTERVAL_MS = 10_000;
const IMMEDIATE_FLUSH_EVENTS: ReadonlySet<ProductAnalyticsEventName> = new Set([
  PRODUCT_ANALYTICS_EVENTS.signedOut,
  PRODUCT_ANALYTICS_EVENTS.purchaseCompleted,
]);

/**
 * Fail-safe bounded telemetry client for the CN edition.
 * Buffers sanitized events in memory, batches up to 30 events per POST to
 * /api/influencer/v1/telemetry/events, retries transient failures once, and
 * drops silently without disturbing user flows.
 */
export function createCnTelemetryClient(options: CnTelemetryClientOptions) {
  let distinctId = '';
  let authToken: string | null = null;
  let installId: string | null = null;
  let buffer: QueuedTelemetryItem[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let flushing = false;
  let flushAgain = false;

  const nowMs = options.nowMs ?? (() => Date.now());
  const flushIntervalMs = options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS;

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const scheduleFlush = () => {
    if (!timer && buffer.length > 0) {
      timer = setTimeout(() => {
        timer = null;
        void flush();
      }, flushIntervalMs);
    }
  };

  const enqueue = (
    eventName: ProductAnalyticsEventName,
    properties?: ProductAnalyticsProperties | null,
  ) => {
    const isAuthenticated = Boolean(authToken && normalizeProductAnalyticsDistinctId(distinctId));
    if (!isAuthenticated && !isAnonymousTelemetryEventAllowed(eventName)) {
      return;
    }
    const sanitized = sanitizeProductAnalyticsProperties(eventName, properties, 'cn');
    buffer.push({
      item: {
        event_name: eventName,
        ts_ms: Math.round(nowMs()),
        properties: sanitized,
      },
      retried: false,
      token: isAuthenticated ? authToken : null,
    });
    if (buffer.length > MAX_TELEMETRY_QUEUE_SIZE) {
      buffer.splice(0, buffer.length - MAX_TELEMETRY_QUEUE_SIZE);
    }
    if (IMMEDIATE_FLUSH_EVENTS.has(eventName)) {
      void flush();
      return;
    }
    scheduleFlush();
  };

  const flushWithAuth = async (tokenOverride: string | null, items: QueuedTelemetryItem[]) => {
    if (items.length === 0) return [] as QueuedTelemetryItem[];
    if (!installId) {
      try {
        installId = normalizeTelemetryInstallId(await options.getInstallId());
      } catch {
        installId = null;
      }
    }
    if (!installId) return [] as QueuedTelemetryItem[];
    let meta: CnTelemetryDeviceMetadata;
    try {
      meta = options.getMetadata();
    } catch {
      return [] as QueuedTelemetryItem[];
    }
    const headers: Record<string, string> = {
      'X-Client-Surface': meta.platform,
      'X-App-Version': meta.appVersion,
      'X-Starmiro-Device-Id': installId,
      'X-Starmiro-Edition': 'cn',
    };
    const retryItems: QueuedTelemetryItem[] = [];
    const wireItems = items.map((entry) => entry.item);
    const batches = chunkTelemetryEvents(wireItems);
    let cursor = 0;
    for (const batch of batches) {
      const slice = items.slice(cursor, cursor + batch.length);
      cursor += batch.length;
      const payload: TelemetryEventsBatchPayload = {
        session_id: options.sessionId,
        install_id: installId,
        edition: 'cn',
        platform: meta.platform,
        app_version: meta.appVersion,
        app_build: meta.appBuild,
        os_version: meta.osVersion,
        device_model: meta.deviceModel,
        locale: meta.locale,
        events: batch,
      };
      try {
        await options.sendBatch(tokenOverride, payload, headers);
      } catch {
        for (const entry of slice) {
          if (!entry.retried) {
            retryItems.push({ ...entry, retried: true });
          }
        }
      }
    }
    return retryItems;
  };

  const flush = async (): Promise<void> => {
    clearTimer();
    if (flushing) {
      flushAgain = true;
      return;
    }
    if (buffer.length === 0) return;

    const snapshot = buffer.splice(0, buffer.length);
    const groups = new Map<string | null, QueuedTelemetryItem[]>();
    for (const entry of snapshot) {
      const bucket = groups.get(entry.token);
      if (bucket) {
        bucket.push(entry);
      } else {
        groups.set(entry.token, [entry]);
      }
    }

    flushing = true;
    const retryItems: QueuedTelemetryItem[] = [];
    try {
      for (const [tokenKey, items] of groups) {
        retryItems.push(...(await flushWithAuth(tokenKey, items)));
      }
    } catch {
      // Analytics must never leak unhandled rejections into user flows.
    } finally {
      flushing = false;
      if (retryItems.length > 0) {
        const merged = [...retryItems, ...buffer];
        buffer =
          merged.length > MAX_TELEMETRY_QUEUE_SIZE
            ? merged.slice(merged.length - MAX_TELEMETRY_QUEUE_SIZE)
            : merged;
      }
      if (flushAgain && buffer.length > 0) {
        flushAgain = false;
        void flush();
      } else {
        flushAgain = false;
        if (buffer.length > 0) {
          scheduleFlush();
        }
      }
    }
  };

  return {
    async ready(): Promise<void> {
      try {
        installId = normalizeTelemetryInstallId(await options.getInstallId());
      } catch {
        installId = null;
      }
    },
    getDistinctId(): string {
      return distinctId;
    },
    updateAuthContext(token: string | null, nextDistinctId: string | null): void {
      const cleanToken = typeof token === 'string' && token.trim() ? token.trim() : null;
      const cleanId = normalizeProductAnalyticsDistinctId(nextDistinctId);
      authToken = cleanToken && cleanId ? cleanToken : null;
      if (!authToken) {
        distinctId = '';
      } else if (cleanId) {
        distinctId = cleanId;
      }
    },
    identify(nextDistinctId: string): void {
      const cleanId = normalizeProductAnalyticsDistinctId(nextDistinctId);
      if (cleanId) {
        distinctId = cleanId;
      }
    },
    reset(): void {
      const signedOutItem = buffer.filter((entry) => entry.item.event_name === PRODUCT_ANALYTICS_EVENTS.signedOut);
      if (signedOutItem.length > 0 && authToken) {
        // Flush pending signed_out with the departing token before dropping auth state.
        void flush();
      }
      distinctId = '';
      authToken = null;
    },
    capture(event: string, properties?: Record<string, unknown>): void {
      enqueue(event as ProductAnalyticsEventName, properties as ProductAnalyticsProperties);
    },
    screen(name: string): void {
      enqueue(PRODUCT_ANALYTICS_EVENTS.screenView, { screen_name: name });
    },
    trackLifecycle(state: ProductAnalyticsLifecycleState): void {
      enqueue(PRODUCT_ANALYTICS_EVENTS.appLifecycle, { lifecycle_state: state });
      if (state === 'background') {
        void flush();
      }
    },
    flush,
    getPendingCount(): number {
      return buffer.length;
    },
  };
}
