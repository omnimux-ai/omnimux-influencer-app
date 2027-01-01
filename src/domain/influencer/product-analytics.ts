/**
 * Pure rules for the PostHog Cloud (EU) product analytics pipeline used by the
 * global (Starmiro) edition. Keeps gating, identity transitions, screen naming,
 * and the per-event property allowlist free of native SDK imports so they can
 * be unit-tested and audited in the public repository.
 */

export const PRODUCT_ANALYTICS_EVENTS = {
  signedIn: 'signed_in',
  signedOut: 'signed_out',
  paywallViewed: 'paywall_viewed',
  purchaseCompleted: 'purchase_completed',
  remakeSubmitted: 'remake_submitted',
} as const;

export type ProductAnalyticsEventName =
  (typeof PRODUCT_ANALYTICS_EVENTS)[keyof typeof PRODUCT_ANALYTICS_EVENTS];

export type ProductAnalyticsPropertyValue = string | number | boolean;

export type ProductAnalyticsProperties = Record<
  string,
  ProductAnalyticsPropertyValue | null | undefined
>;

/**
 * Only these property keys may leave the device for each event. Everything
 * else (emails, phone numbers, media URLs, prompts, free text) is dropped so
 * personally identifying content cannot reach the analytics vendor.
 */
const EVENT_PROPERTY_ALLOWLIST: Record<ProductAnalyticsEventName, readonly string[]> = {
  [PRODUCT_ANALYTICS_EVENTS.signedIn]: [],
  [PRODUCT_ANALYTICS_EVENTS.signedOut]: [],
  [PRODUCT_ANALYTICS_EVENTS.paywallViewed]: ['required_credits'],
  [PRODUCT_ANALYTICS_EVENTS.purchaseCompleted]: ['product_type', 'sku_code'],
  [PRODUCT_ANALYTICS_EVENTS.remakeSubmitted]: ['resolution', 'quality_tier', 'duration_sec'],
};

const MAX_PROPERTY_STRING_LENGTH = 120;
const MAX_PROPERTY_NUMBER_ABS = 1_000_000_000;

export function sanitizeProductAnalyticsProperties(
  eventName: ProductAnalyticsEventName,
  properties?: ProductAnalyticsProperties | null,
): Record<string, ProductAnalyticsPropertyValue> {
  const sanitized: Record<string, ProductAnalyticsPropertyValue> = {};
  if (!properties) return sanitized;
  for (const key of EVENT_PROPERTY_ALLOWLIST[eventName]) {
    const value = properties[key];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) sanitized[key] = trimmed.slice(0, MAX_PROPERTY_STRING_LENGTH);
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

/**
 * Resolves the internal account scope key (never an email, phone, or name) as
 * the PostHog distinct ID. Guests, mock sessions, and malformed keys stay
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
    return { reset: Boolean(previous), identify: null, signedIn: false, signedOut: Boolean(previous) };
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
