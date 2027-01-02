import type { AppEdition } from './app-edition';

/**
 * Pure rules for the dual-edition product analytics pipeline:
 * - global (Starmiro): PostHog Cloud (EU), restricted to the 5 events disclosed
 *   in the global privacy policy.
 * - cn (创造她): Gateway /api/influencer/v1/telemetry/events -> Volcengine TLS,
 *   covering the approved 15 non-PII behavioral events.
 *
 * Keeps gating, identity transitions, screen naming, error classification, and
 * per-event property allowlists free of native SDK imports so they can be
 * unit-tested and audited in the public repository.
 */

export const PRODUCT_ANALYTICS_EVENTS = {
  screenView: 'screen_view',
  appLifecycle: 'app_lifecycle',
  loginGateViewed: 'login_gate_viewed',
  signedIn: 'signed_in',
  loginFailed: 'login_failed',
  signedOut: 'signed_out',
  paywallViewed: 'paywall_viewed',
  purchaseStarted: 'purchase_started',
  purchaseCompleted: 'purchase_completed',
  purchaseFailed: 'purchase_failed',
  remakeSubmitted: 'remake_submitted',
  identityCreationSubmitted: 'identity_creation_submitted',
  upscaleSubmitted: 'upscale_submitted',
  workExported: 'work_exported',
  actionFailed: 'action_failed',
} as const;

export type ProductAnalyticsEventName =
  (typeof PRODUCT_ANALYTICS_EVENTS)[keyof typeof PRODUCT_ANALYTICS_EVENTS];

export type ProductAnalyticsLifecycleState = 'cold_start' | 'foreground' | 'background';

export type ProductAnalyticsPropertyValue = string | number | boolean;

export type ProductAnalyticsProperties = Record<
  string,
  ProductAnalyticsPropertyValue | null | undefined
>;

/**
 * Global edition keeps the exact 5-event contract disclosed in landing/privacy.html
 * (screen views and lifecycle events are sent via PostHog SDK screen/lifecycle hooks).
 */
const GLOBAL_EVENT_PROPERTY_ALLOWLIST: Partial<
  Record<ProductAnalyticsEventName, readonly string[]>
> = {
  [PRODUCT_ANALYTICS_EVENTS.signedIn]: [],
  [PRODUCT_ANALYTICS_EVENTS.signedOut]: [],
  [PRODUCT_ANALYTICS_EVENTS.paywallViewed]: ['required_credits'],
  [PRODUCT_ANALYTICS_EVENTS.purchaseCompleted]: ['product_type', 'sku_code'],
  [PRODUCT_ANALYTICS_EVENTS.remakeSubmitted]: ['resolution', 'quality_tier', 'duration_sec'],
};

/**
 * CN edition allowlist mirrors the server-side sanitizer for Volcengine TLS.
 * Only these property keys may leave the device for each event; everything else
 * (emails, phone numbers, media URLs, prompts, free text) is dropped.
 */
const CN_EVENT_PROPERTY_ALLOWLIST: Record<ProductAnalyticsEventName, readonly string[]> = {
  [PRODUCT_ANALYTICS_EVENTS.screenView]: ['screen_name'],
  [PRODUCT_ANALYTICS_EVENTS.appLifecycle]: ['lifecycle_state'],
  [PRODUCT_ANALYTICS_EVENTS.loginGateViewed]: ['reason'],
  [PRODUCT_ANALYTICS_EVENTS.signedIn]: ['auth_method'],
  [PRODUCT_ANALYTICS_EVENTS.loginFailed]: ['auth_method', 'error_category'],
  [PRODUCT_ANALYTICS_EVENTS.signedOut]: [],
  [PRODUCT_ANALYTICS_EVENTS.paywallViewed]: ['required_credits', 'trigger'],
  [PRODUCT_ANALYTICS_EVENTS.purchaseStarted]: ['product_type', 'sku_code'],
  [PRODUCT_ANALYTICS_EVENTS.purchaseCompleted]: ['product_type', 'sku_code'],
  [PRODUCT_ANALYTICS_EVENTS.purchaseFailed]: ['product_type', 'sku_code', 'error_category'],
  [PRODUCT_ANALYTICS_EVENTS.remakeSubmitted]: [
    'resolution',
    'quality_tier',
    'duration_sec',
    'ref_source',
  ],
  [PRODUCT_ANALYTICS_EVENTS.identityCreationSubmitted]: ['tool', 'model_id', 'resolution'],
  [PRODUCT_ANALYTICS_EVENTS.upscaleSubmitted]: ['media_type', 'target_spec'],
  [PRODUCT_ANALYTICS_EVENTS.workExported]: ['media_type', 'destination'],
  [PRODUCT_ANALYTICS_EVENTS.actionFailed]: ['action', 'status_code', 'error_code', 'duration_ms'],
};

const ANONYMOUS_ALLOWED_EVENTS: ReadonlySet<ProductAnalyticsEventName> = new Set([
  PRODUCT_ANALYTICS_EVENTS.screenView,
  PRODUCT_ANALYTICS_EVENTS.appLifecycle,
  PRODUCT_ANALYTICS_EVENTS.loginGateViewed,
  PRODUCT_ANALYTICS_EVENTS.loginFailed,
  PRODUCT_ANALYTICS_EVENTS.actionFailed,
]);

const VALID_LIFECYCLE_STATES: ReadonlySet<string> = new Set([
  'cold_start',
  'foreground',
  'background',
]);

const MAX_PROPERTY_STRING_LENGTH = 120;
const MAX_PROPERTY_NUMBER_ABS = 1_000_000_000;
export const MAX_TELEMETRY_BATCH_SIZE = 30;
export const MAX_TELEMETRY_QUEUE_SIZE = 100;

export function isProductAnalyticsEventAllowedForEdition(
  edition: AppEdition,
  eventName: ProductAnalyticsEventName,
): boolean {
  if (edition === 'cn') {
    return Object.prototype.hasOwnProperty.call(CN_EVENT_PROPERTY_ALLOWLIST, eventName);
  }
  return Object.prototype.hasOwnProperty.call(GLOBAL_EVENT_PROPERTY_ALLOWLIST, eventName);
}

export function isAnonymousTelemetryEventAllowed(eventName: ProductAnalyticsEventName): boolean {
  return ANONYMOUS_ALLOWED_EVENTS.has(eventName);
}

export function sanitizeProductAnalyticsProperties(
  eventName: ProductAnalyticsEventName,
  properties?: ProductAnalyticsProperties | null,
  edition: AppEdition = 'global',
): Record<string, ProductAnalyticsPropertyValue> {
  const sanitized: Record<string, ProductAnalyticsPropertyValue> = {};
  if (!properties) return sanitized;
  const allowlist =
    edition === 'cn'
      ? CN_EVENT_PROPERTY_ALLOWLIST[eventName]
      : GLOBAL_EVENT_PROPERTY_ALLOWLIST[eventName];
  if (!allowlist) return sanitized;
  for (const key of allowlist) {
    const value = properties[key];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) continue;
      if (
        eventName === PRODUCT_ANALYTICS_EVENTS.appLifecycle &&
        key === 'lifecycle_state' &&
        !VALID_LIFECYCLE_STATES.has(trimmed)
      ) {
        continue;
      }
      sanitized[key] = trimmed.slice(0, MAX_PROPERTY_STRING_LENGTH);
      continue;
    }
    if (typeof value === 'number') {
      if (Number.isFinite(value) && Math.abs(value) <= MAX_PROPERTY_NUMBER_ABS) {
        sanitized[key] = value;
      }
      continue;
    }
    if (typeof value === 'boolean') {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export interface ProductAnalyticsSessionSnapshot {
  dataMode: 'mock' | 'live';
  initialized: boolean;
  isGuest: boolean;
  token: string | null;
  accountKey: string | null;
}

const ANALYTICS_DISTINCT_ID_RE = /^user_[A-Za-z0-9_-]{1,64}$/;
const TELEMETRY_INSTALL_ID_RE = /^[A-Za-z0-9._-]{16,64}$/;

/**
 * Accepts only the internal account scope key. Anything else — including the
 * PostHog SDK's random anonymous UUID — normalizes to null so callers never
 * mistake an anonymous distinct ID for a signed-in account.
 */
export function normalizeProductAnalyticsDistinctId(
  value: string | null | undefined,
): string | null {
  const key = typeof value === 'string' ? value.trim() : '';
  return ANALYTICS_DISTINCT_ID_RE.test(key) ? key : null;
}

export function normalizeTelemetryInstallId(value: string | null | undefined): string | null {
  const clean = typeof value === 'string' ? value.trim() : '';
  return TELEMETRY_INSTALL_ID_RE.test(clean) ? clean : null;
}

/**
 * Resolves the internal account scope key (never an email, phone, or name) as
 * the analytics distinct ID. Guests, mock sessions, and malformed keys stay
 * anonymous.
 */
export function resolveProductAnalyticsDistinctId(
  snapshot: ProductAnalyticsSessionSnapshot,
): string | null {
  if (!snapshot.initialized || snapshot.dataMode !== 'live' || snapshot.isGuest) return null;
  if (!snapshot.token || !snapshot.token.trim()) return null;
  return normalizeProductAnalyticsDistinctId(snapshot.accountKey);
}

export interface ProductAnalyticsSessionTransition {
  reset: boolean;
  identify: string | null;
  signedIn: boolean;
  signedOut: boolean;
}

export function diffProductAnalyticsSession(
  previousDistinctId: string | null,
  nextDistinctId: string | null,
): ProductAnalyticsSessionTransition {
  const previous = previousDistinctId?.trim() || null;
  const next = nextDistinctId?.trim() || null;
  if (previous === next) {
    return { reset: false, identify: null, signedIn: false, signedOut: false };
  }
  if (!next) {
    return {
      reset: Boolean(previous),
      identify: null,
      signedIn: false,
      signedOut: Boolean(previous),
    };
  }
  // Account switch or first sign-in: drop the previous anonymous/person state
  // before identifying the new distinct ID so accounts never merge.
  return { reset: Boolean(previous), identify: next, signedIn: true, signedOut: false };
}

export function normalizeProductAnalyticsScreenName(
  pathname: string | null | undefined,
): string | null {
  const raw = typeof pathname === 'string' ? pathname.trim() : '';
  if (!raw) return null;
  if (raw === '/') return 'home';
  if (!raw.startsWith('/')) return null;
  const cleaned = raw.replace(/^\/+/, '').replace(/\/+$/, '');
  if (!cleaned) return 'home';
  return cleaned.slice(0, 64);
}

export type TelemetryErrorCategory =
  | 'cancelled'
  | 'timeout'
  | 'network'
  | 'otp_invalid'
  | 'unauthorized'
  | 'rate_limited'
  | 'insufficient_credits'
  | 'store_unavailable'
  | 'verify_failed'
  | 'client_error'
  | 'server_error'
  | 'unknown';

/**
 * Maps arbitrary runtime errors into a closed non-PII enum so raw messages,
 * phone numbers, emails, and stack traces never leave the device.
 */
export function classifyTelemetryErrorCategory(error: unknown): TelemetryErrorCategory {
  if (!error) return 'unknown';
  const obj = typeof error === 'object' ? (error as { code?: unknown; status?: unknown; name?: unknown; message?: unknown }) : null;
  const code = typeof obj?.code === 'string' ? obj.code.trim().toLowerCase() : '';
  const status = typeof obj?.status === 'number' && Number.isFinite(obj.status) ? obj.status : 0;
  const msg = typeof error === 'string' ? error.toLowerCase() : typeof obj?.message === 'string' ? obj.message.toLowerCase() : '';

  // Check explicit error codes and HTTP status before falling back to message substrings.
  if (code === 'cancelled' || code === 'canceled' || code === 'user_cancelled') {
    return 'cancelled';
  }
  if (code === 'request_timeout' || code.includes('timeout') || obj?.name === 'RequestTimeoutError') {
    return 'timeout';
  }
  if (code === 'insufficient_user_quota' || code === 'insufficient_balance' || code === 'insufficient_credits' || status === 402) {
    return 'insufficient_credits';
  }
  if (status === 429 || code.includes('rate_limit')) return 'rate_limited';
  if (status === 401 || status === 403) return 'unauthorized';
  if (code.includes('otp') || code.includes('verification_code')) return 'otp_invalid';
  if (code.includes('store_unavailable') || code.includes('iap_unavailable')) {
    return 'store_unavailable';
  }
  if (code.includes('verify')) return 'verify_failed';
  if (status >= 500) return 'server_error';
  if (status >= 400) return 'client_error';
  if (code.includes('network')) return 'network';
  if (msg.includes('cancel')) return 'cancelled';
  if (msg.includes('timeout')) return 'timeout';
  if (msg.includes('验证码')) return 'otp_invalid';
  if (msg.includes('not available')) return 'store_unavailable';
  if (msg.includes('verify')) return 'verify_failed';
  if (msg.includes('network request failed') || msg.includes('fetch failed')) return 'network';
  return 'unknown';
}

export interface TelemetryEventWireItem {
  event_name: ProductAnalyticsEventName;
  ts_ms: number;
  properties: Record<string, ProductAnalyticsPropertyValue>;
}

export interface TelemetryEventsBatchPayload {
  session_id: string;
  install_id: string;
  edition: AppEdition;
  platform: string;
  app_version: string;
  app_build: string;
  os_version: string;
  device_model: string;
  locale: string;
  events: TelemetryEventWireItem[];
}

export function isNativeShareCompleted(
  action: string | undefined,
  dismissedAction: string,
): boolean {
  return action !== dismissedAction;
}

export function chunkTelemetryEvents(
  events: readonly TelemetryEventWireItem[],
  maxBatch: number = MAX_TELEMETRY_BATCH_SIZE,
): TelemetryEventWireItem[][] {
  const size = Number.isFinite(maxBatch) ? Math.max(1, Math.min(Math.floor(maxBatch), MAX_TELEMETRY_BATCH_SIZE)) : MAX_TELEMETRY_BATCH_SIZE;
  const batches: TelemetryEventWireItem[][] = [];
  for (let i = 0; i < events.length; i += size) {
    batches.push(events.slice(i, i + size));
  }
  return batches;
}
