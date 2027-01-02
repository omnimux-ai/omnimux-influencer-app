import { afterEach, describe, expect, it } from 'bun:test';
import { getPostHogHost, getPostHogProjectToken } from '../../../config/env';
import {
  chunkTelemetryEvents,
  classifyTelemetryErrorCategory,
  diffProductAnalyticsSession,
  isAnonymousTelemetryEventAllowed,
  isNativeShareCompleted,
  isProductAnalyticsEventAllowedForEdition,
  normalizeProductAnalyticsDistinctId,
  normalizeProductAnalyticsScreenName,
  normalizeTelemetryInstallId,
  PRODUCT_ANALYTICS_EVENTS,
  resolveProductAnalyticsDistinctId,
  sanitizeProductAnalyticsProperties,
  type ProductAnalyticsSessionSnapshot,
} from '../product-analytics';

const VALID_TOKEN = 'phc_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';

function snapshot(overrides: Partial<ProductAnalyticsSessionSnapshot> = {}): ProductAnalyticsSessionSnapshot {
  return {
    dataMode: 'live',
    initialized: true,
    isGuest: false,
    token: 'token',
    accountKey: 'user_42',
    ...overrides,
  };
}

describe('product analytics identity resolution', () => {
  it('resolves the internal account key for an authenticated live session', () => {
    expect(resolveProductAnalyticsDistinctId(snapshot())).toBe('user_42');
    expect(resolveProductAnalyticsDistinctId(snapshot({ accountKey: 'user_h_1a2b3c4d_42' }))).toBe(
      'user_h_1a2b3c4d_42',
    );
  });

  it('stays anonymous for guests, mock sessions, uninitialized state, and missing tokens', () => {
    expect(resolveProductAnalyticsDistinctId(snapshot({ isGuest: true }))).toBeNull();
    expect(resolveProductAnalyticsDistinctId(snapshot({ dataMode: 'mock' }))).toBeNull();
    expect(resolveProductAnalyticsDistinctId(snapshot({ initialized: false }))).toBeNull();
    expect(resolveProductAnalyticsDistinctId(snapshot({ token: null }))).toBeNull();
    expect(resolveProductAnalyticsDistinctId(snapshot({ token: '   ' }))).toBeNull();
  });

  it('rejects malformed or PII-like account keys', () => {
    expect(resolveProductAnalyticsDistinctId(snapshot({ accountKey: null }))).toBeNull();
    expect(resolveProductAnalyticsDistinctId(snapshot({ accountKey: 'user@example.com' }))).toBeNull();
    expect(resolveProductAnalyticsDistinctId(snapshot({ accountKey: 'user_13800138000@' }))).toBeNull();
    expect(resolveProductAnalyticsDistinctId(snapshot({ accountKey: `user_${'a'.repeat(65)}` }))).toBeNull();
  });

  it('normalizes raw distinct ids and rejects SDK anonymous ids', () => {
    expect(normalizeProductAnalyticsDistinctId(' user_h_1a2b3c4d_42 ')).toBe('user_h_1a2b3c4d_42');
    expect(normalizeProductAnalyticsDistinctId('user_u_0123456789abcdef')).toBe('user_u_0123456789abcdef');
    expect(normalizeProductAnalyticsDistinctId('9f1c1f0e-2f7a-4f7b-8f6e-2b0e0c8b7a11')).toBeNull();
    expect(normalizeProductAnalyticsDistinctId(null)).toBeNull();
    expect(normalizeProductAnalyticsDistinctId('')).toBeNull();
  });
});

describe('product analytics session transitions', () => {
  it('identifies and emits signed_in on first sign-in', () => {
    expect(diffProductAnalyticsSession(null, 'user_42')).toEqual({
      reset: false,
      identify: 'user_42',
      signedIn: true,
      signedOut: false,
    });
  });

  it('is a no-op when the distinct id is unchanged', () => {
    expect(diffProductAnalyticsSession('user_42', 'user_42')).toEqual({
      reset: false,
      identify: null,
      signedIn: false,
      signedOut: false,
    });
  });

  it('resets and emits signed_out when the session becomes anonymous', () => {
    expect(diffProductAnalyticsSession('user_42', null)).toEqual({
      reset: true,
      identify: null,
      signedIn: false,
      signedOut: true,
    });
  });

  it('resets before identifying a different account so accounts never merge', () => {
    expect(diffProductAnalyticsSession('user_42', 'user_99')).toEqual({
      reset: true,
      identify: 'user_99',
      signedIn: true,
      signedOut: false,
    });
  });
});

describe('product analytics property allowlist', () => {
  it('keeps only allowlisted paywall fields and drops PII', () => {
    expect(
      sanitizeProductAnalyticsProperties(PRODUCT_ANALYTICS_EVENTS.paywallViewed, {
        required_credits: 35,
        email: 'woman@example.com',
        url: 'https://files.example.com/private.jpg',
      }),
    ).toEqual({ required_credits: 35 });
  });

  it('truncates long strings and drops invalid numbers', () => {
    const longSku = `sku_${'x'.repeat(200)}`;
    expect(
      sanitizeProductAnalyticsProperties(PRODUCT_ANALYTICS_EVENTS.purchaseCompleted, {
        product_type: 'subscription',
        sku_code: longSku,
      }),
    ).toEqual({ product_type: 'subscription', sku_code: longSku.slice(0, 120) });

    expect(
      sanitizeProductAnalyticsProperties(PRODUCT_ANALYTICS_EVENTS.paywallViewed, {
        required_credits: Number.NaN,
      }),
    ).toEqual({});
    expect(
      sanitizeProductAnalyticsProperties(PRODUCT_ANALYTICS_EVENTS.paywallViewed, {
        required_credits: Number.POSITIVE_INFINITY,
      }),
    ).toEqual({});
  });

  it('strips every property from events without an allowlist', () => {
    expect(
      sanitizeProductAnalyticsProperties(PRODUCT_ANALYTICS_EVENTS.signedIn, {
        email: 'woman@example.com',
        distinct_id: 'user_42',
      }),
    ).toEqual({});
  });

  it('keeps remake metadata primitives', () => {
    expect(
      sanitizeProductAnalyticsProperties(PRODUCT_ANALYTICS_EVENTS.remakeSubmitted, {
        resolution: '720p',
        quality_tier: 'fast',
        duration_sec: 12,
        ref_source: 'template',
        prompt: 'private prompt',
      }),
    ).toEqual({ resolution: '720p', quality_tier: 'fast', duration_sec: 12 });
  });

  it('keeps global restricted to 5 events and allows all 15 approved events on cn', () => {
    expect(isProductAnalyticsEventAllowedForEdition('global', 'signed_in')).toBe(true);
    expect(isProductAnalyticsEventAllowedForEdition('global', 'login_gate_viewed')).toBe(false);
    expect(isProductAnalyticsEventAllowedForEdition('global', 'work_exported')).toBe(false);

    const allEvents = Object.values(PRODUCT_ANALYTICS_EVENTS);
    expect(allEvents).toHaveLength(15);
    for (const ev of allEvents) {
      expect(isProductAnalyticsEventAllowedForEdition('cn', ev)).toBe(true);
    }

    expect(
      sanitizeProductAnalyticsProperties(
        PRODUCT_ANALYTICS_EVENTS.remakeSubmitted,
        {
          resolution: '1080p',
          quality_tier: 'pro',
          duration_sec: 5,
          ref_source: 'link_import',
          phone: '13800138000',
          prompt: 'private',
        },
        'cn',
      ),
    ).toEqual({
      resolution: '1080p',
      quality_tier: 'pro',
      duration_sec: 5,
      ref_source: 'link_import',
    });

    expect(
      sanitizeProductAnalyticsProperties(
        PRODUCT_ANALYTICS_EVENTS.signedIn,
        { auth_method: 'wechat', email: 'drop@example.com' },
        'cn',
      ),
    ).toEqual({ auth_method: 'wechat' });

    expect(
      sanitizeProductAnalyticsProperties(
        PRODUCT_ANALYTICS_EVENTS.appLifecycle,
        { lifecycle_state: 'bogus_state' },
        'cn',
      ),
    ).toEqual({});

    expect(isAnonymousTelemetryEventAllowed('screen_view')).toBe(true);
    expect(isAnonymousTelemetryEventAllowed('app_lifecycle')).toBe(true);
    expect(isAnonymousTelemetryEventAllowed('login_gate_viewed')).toBe(true);
    expect(isAnonymousTelemetryEventAllowed('login_failed')).toBe(true);
    expect(isAnonymousTelemetryEventAllowed('action_failed')).toBe(true);
    expect(isAnonymousTelemetryEventAllowed('purchase_completed')).toBe(false);
    expect(isAnonymousTelemetryEventAllowed('remake_submitted')).toBe(false);
    expect(isAnonymousTelemetryEventAllowed('signed_in')).toBe(false);
  });

  it('validates install ids, classifies errors, and chunks batches at max 30', () => {
    expect(normalizeTelemetryInstallId(' inst_1234567890abcdef ')).toBe('inst_1234567890abcdef');
    expect(normalizeTelemetryInstallId('short')).toBeNull();
    expect(normalizeTelemetryInstallId('bad id with spaces!!!')).toBeNull();

    expect(classifyTelemetryErrorCategory({ code: 'cancelled' })).toBe('cancelled');
    expect(classifyTelemetryErrorCategory({ code: 'request_timeout' })).toBe('timeout');
    expect(classifyTelemetryErrorCategory({ name: 'RequestTimeoutError' })).toBe('timeout');
    expect(classifyTelemetryErrorCategory({ code: 'otp_invalid', status: 400, message: 'cancelled' })).toBe('otp_invalid');
    expect(classifyTelemetryErrorCategory({ code: 'store_unavailable', status: 500, message: 'timeout' })).toBe('store_unavailable');
    expect(classifyTelemetryErrorCategory({ code: 'verify_mismatch', status: 400, message: 'network' })).toBe('verify_failed');
    expect(classifyTelemetryErrorCategory({ code: 'network_down', message: 'cancelled' })).toBe('network');
    expect(classifyTelemetryErrorCategory({ status: 402 })).toBe('insufficient_credits');
    expect(classifyTelemetryErrorCategory({ status: 429 })).toBe('rate_limited');
    expect(classifyTelemetryErrorCategory({ status: 401 })).toBe('unauthorized');
    expect(classifyTelemetryErrorCategory({ status: 403 })).toBe('unauthorized');
    expect(classifyTelemetryErrorCategory({ status: 400 })).toBe('client_error');
    expect(classifyTelemetryErrorCategory({ status: 503 })).toBe('server_error');
    expect(classifyTelemetryErrorCategory({ status: 401, message: 'cancelled' })).toBe('unauthorized');
    expect(classifyTelemetryErrorCategory({ status: 500, message: 'verify failed' })).toBe('server_error');
    expect(classifyTelemetryErrorCategory(new Error('Network request failed'))).toBe('network');
    expect(classifyTelemetryErrorCategory(new Error('13800138000 secret'))).toBe('unknown');

    expect(isNativeShareCompleted('sharedAction', 'dismissedAction')).toBe(true);
    expect(isNativeShareCompleted(undefined, 'dismissedAction')).toBe(true);
    expect(isNativeShareCompleted('dismissedAction', 'dismissedAction')).toBe(false);

    const items = Array.from({ length: 65 }, (_, i) => ({
      event_name: PRODUCT_ANALYTICS_EVENTS.screenView,
      ts_ms: 1_700_000_000_000 + i,
      properties: { screen_name: 'home' },
    }));
    const chunks = chunkTelemetryEvents(items);
    expect(chunks.map((c) => c.length)).toEqual([30, 30, 5]);
  });
});

describe('product analytics screen names', () => {
  it('normalizes expo-router paths', () => {
    expect(normalizeProductAnalyticsScreenName('/')).toBe('home');
    expect(normalizeProductAnalyticsScreenName('/works')).toBe('works');
    expect(normalizeProductAnalyticsScreenName('/identity-studio')).toBe('identity-studio');
    expect(normalizeProductAnalyticsScreenName('/settings/')).toBe('settings');
    expect(normalizeProductAnalyticsScreenName('//works')).toBe('works');
  });

  it('rejects empty or non-path input and truncates long paths', () => {
    expect(normalizeProductAnalyticsScreenName(null)).toBeNull();
    expect(normalizeProductAnalyticsScreenName(undefined)).toBeNull();
    expect(normalizeProductAnalyticsScreenName('')).toBeNull();
    expect(normalizeProductAnalyticsScreenName('works')).toBeNull();
    expect(normalizeProductAnalyticsScreenName(`/${'a'.repeat(100)}`)).toHaveLength(64);
  });
});

describe('PostHog Cloud EU environment gate', () => {
  const originalEdition = process.env.EXPO_PUBLIC_APP_EDITION;
  const originalKey = process.env.EXPO_PUBLIC_POSTHOG_KEY;
  const originalHost = process.env.EXPO_PUBLIC_POSTHOG_HOST;

  afterEach(() => {
    if (originalEdition === undefined) delete process.env.EXPO_PUBLIC_APP_EDITION;
    else process.env.EXPO_PUBLIC_APP_EDITION = originalEdition;
    if (originalKey === undefined) delete process.env.EXPO_PUBLIC_POSTHOG_KEY;
    else process.env.EXPO_PUBLIC_POSTHOG_KEY = originalKey;
    if (originalHost === undefined) delete process.env.EXPO_PUBLIC_POSTHOG_HOST;
    else process.env.EXPO_PUBLIC_POSTHOG_HOST = originalHost;
  });

  it('returns the token only for the global edition with a valid phc_ token', () => {
    process.env.EXPO_PUBLIC_POSTHOG_KEY = VALID_TOKEN;
    process.env.EXPO_PUBLIC_APP_EDITION = 'global';
    expect(getPostHogProjectToken()).toBe(VALID_TOKEN);

    process.env.EXPO_PUBLIC_APP_EDITION = 'cn';
    expect(getPostHogProjectToken()).toBeNull();

    process.env.EXPO_PUBLIC_APP_EDITION = 'global';
    process.env.EXPO_PUBLIC_POSTHOG_KEY = 'not-a-project-token';
    expect(getPostHogProjectToken()).toBeNull();
  });

  it('pins the ingest host to PostHog Cloud EU', () => {
    delete process.env.EXPO_PUBLIC_POSTHOG_HOST;
    expect(getPostHogHost()).toBe('https://eu.i.posthog.com');

    process.env.EXPO_PUBLIC_POSTHOG_HOST = 'https://eu.i.posthog.com/';
    expect(getPostHogHost()).toBe('https://eu.i.posthog.com');

    process.env.EXPO_PUBLIC_POSTHOG_HOST = 'https://evil.example.com';
    expect(getPostHogHost()).toBe('https://eu.i.posthog.com');

    process.env.EXPO_PUBLIC_POSTHOG_HOST = 'http://eu.i.posthog.com';
    expect(getPostHogHost()).toBe('https://eu.i.posthog.com');

    process.env.EXPO_PUBLIC_POSTHOG_HOST = 'not a url';
    expect(getPostHogHost()).toBe('https://eu.i.posthog.com');
  });
});
