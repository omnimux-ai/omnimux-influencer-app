import { describe, expect, it } from 'bun:test';
import type {
  ProductAnalyticsSessionSnapshot,
  TelemetryEventsBatchPayload,
} from '@/domain/influencer/product-analytics';
import { createCnTelemetryClient } from '../cn-telemetry-client';
import { createProductAnalyticsService, type ProductAnalyticsClient } from '../product-analytics';

type RecordedCall =
  | { type: 'capture'; name: string; properties?: Record<string, unknown> }
  | { type: 'screen'; name: string }
  | { type: 'identify'; distinctId: string }
  | { type: 'reset' };

function createFakeClient(initialDistinctId = 'anon-9f1c-uuid') {
  const calls: RecordedCall[] = [];
  // Mirrors posthog-react-native: the SDK reads its persisted distinct ID
  // asynchronously, so getDistinctId() returns an empty string until ready().
  let persistedDistinctId = initialDistinctId;
  let distinctId = '';
  let resolveReady: () => void = () => {};
  const readyPromise = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  const client: ProductAnalyticsClient = {
    capture(event, properties) {
      calls.push({ type: 'capture', name: event, properties });
    },
    screen(name) {
      calls.push({ type: 'screen', name });
    },
    identify(nextDistinctId) {
      distinctId = nextDistinctId;
      calls.push({ type: 'identify', distinctId: nextDistinctId });
    },
    reset() {
      distinctId = `anon-reset-${calls.length}`;
      calls.push({ type: 'reset' });
    },
    getDistinctId() {
      return distinctId;
    },
    ready() {
      distinctId = persistedDistinctId;
      resolveReady();
      return readyPromise;
    },
  };
  return {
    client,
    calls,
    setPersistedDistinctId: (id: string) => {
      persistedDistinctId = id;
      distinctId = id;
    },
  };
}

const LIVE_SIGNED_IN: ProductAnalyticsSessionSnapshot = {
  dataMode: 'live',
  initialized: true,
  isGuest: false,
  token: 'session-token',
  accountKey: 'user_42',
};

function createService(
  loadClient: () => Promise<ProductAnalyticsClient>,
  overrides: Partial<Parameters<typeof createProductAnalyticsService>[0]> = {},
) {
  return createProductAnalyticsService({
    isEditionEnabled: () => true,
    getProjectToken: () => 'phc_testtoken1234567890',
    getHost: () => 'https://eu.i.posthog.com',
    isDevRuntime: () => false,
    loadClient,
    ...overrides,
  });
}

describe('product analytics service session hydration', () => {
  it('does not re-identify or emit signed_in when the SDK already persisted the account', async () => {
    const fake = createFakeClient('user_42');
    const service = createService(async () => fake.client);
    expect(fake.client.getDistinctId?.()).toBe('');

    service.syncSession(LIVE_SIGNED_IN);
    await service.init();

    expect(fake.calls).toEqual([]);
  });

  it('waits for auth hydration before deciding a persisted account signed out', async () => {
    const fake = createFakeClient('user_42');
    const service = createService(async () => fake.client);

    service.syncSession({
      dataMode: 'live',
      initialized: false,
      isGuest: true,
      token: null,
      accountKey: null,
    });
    await service.init();
    service.syncSession(LIVE_SIGNED_IN);

    expect(fake.calls).toEqual([]);
  });

  it('identifies and emits signed_in on the first sign-in of an anonymous install', async () => {
    const fake = createFakeClient();
    const service = createService(async () => fake.client);

    service.syncSession(LIVE_SIGNED_IN);
    await service.init();

    expect(fake.calls).toEqual([
      { type: 'identify', distinctId: 'user_42' },
      { type: 'capture', name: 'signed_in' },
    ]);
  });

  it('emits signed_out before resetting when a tracked account signs out', async () => {
    const fake = createFakeClient('user_42');
    const service = createService(async () => fake.client);

    service.syncSession(LIVE_SIGNED_IN);
    await service.init();
    service.syncSession({ ...LIVE_SIGNED_IN, token: null, accountKey: null, isGuest: true });

    expect(fake.calls).toEqual([
      { type: 'capture', name: 'signed_out' },
      { type: 'reset' },
    ]);
  });

  it('resets before identifying a different account so accounts never merge', async () => {
    const fake = createFakeClient('user_42');
    const service = createService(async () => fake.client);

    service.syncSession(LIVE_SIGNED_IN);
    await service.init();
    service.syncSession({ ...LIVE_SIGNED_IN, accountKey: 'user_43' });

    expect(fake.calls).toEqual([
      { type: 'reset' },
      { type: 'identify', distinctId: 'user_43' },
      { type: 'capture', name: 'signed_in' },
    ]);
  });

  it('treats a persisted anonymous SDK id as signed out on cold start', async () => {
    const fake = createFakeClient();
    const service = createService(async () => fake.client);

    service.syncSession({
      dataMode: 'live',
      initialized: true,
      isGuest: true,
      token: null,
      accountKey: null,
    });
    await service.init();

    expect(fake.calls).toEqual([]);
  });
});

describe('product analytics service init and queue behaviour', () => {
  it('applies the session before flushing queued captures that precede init', async () => {
    const fake = createFakeClient();
    let resolveLoad: (client: ProductAnalyticsClient) => void = () => {};
    const loadPromise = new Promise<ProductAnalyticsClient>((resolve) => {
      resolveLoad = resolve;
    });
    const service = createService(() => loadPromise);

    service.syncSession(LIVE_SIGNED_IN);
    service.capture('paywall_viewed', { required_credits: 30, email: 'hidden@example.com' });
    service.trackScreen('/remake');

    resolveLoad(fake.client);
    await service.init();

    expect(fake.calls).toEqual([
      { type: 'identify', distinctId: 'user_42' },
      { type: 'capture', name: 'signed_in' },
      { type: 'capture', name: 'paywall_viewed', properties: { required_credits: 30 } },
      { type: 'screen', name: 'remake' },
    ]);
  });

  it('stops initializing and drops work when the SDK fails to load', async () => {
    let loadCount = 0;
    const service = createService(async () => {
      loadCount += 1;
      throw new Error('native module missing');
    });

    await service.init();
    service.capture('paywall_viewed', { required_credits: 10 });
    service.syncSession(LIVE_SIGNED_IN);
    await service.init();

    expect(loadCount).toBe(1);
    expect(service.isEnabled()).toBe(false);
  });

  it('never initializes when the edition, runtime, or token gate is closed', async () => {
    const fake = createFakeClient();
    let loadCount = 0;
    const loadClient = async () => {
      loadCount += 1;
      return fake.client;
    };

    const cnService = createService(loadClient, { isEditionEnabled: () => false });
    const devService = createService(loadClient, { isDevRuntime: () => true });
    const tokenlessService = createService(loadClient, { getProjectToken: () => null });

    for (const service of [cnService, devService, tokenlessService]) {
      service.syncSession(LIVE_SIGNED_IN);
      service.capture('paywall_viewed', { required_credits: 5 });
      service.trackScreen('/works');
      await service.init();
      expect(service.isEnabled()).toBe(false);
    }
    expect(loadCount).toBe(0);
    expect(fake.calls).toEqual([]);
  });

  it('keeps analytics failures from reaching the caller', async () => {
    const failingClient: ProductAnalyticsClient = {
      capture() {
        throw new Error('boom');
      },
      screen() {
        throw new Error('boom');
      },
      identify() {
        throw new Error('boom');
      },
      reset() {
        throw new Error('boom');
      },
      getDistinctId() {
        throw new Error('boom');
      },
    };
    const service = createService(async () => failingClient);

    service.syncSession(LIVE_SIGNED_IN);
    await service.init();
    expect(() => {
      service.capture('remake_submitted', { resolution: '720p' });
      service.trackScreen('/works');
    }).not.toThrow();
  });
});

describe('product analytics service event and screen gating', () => {
  it('captures sanitized properties and ignores mock sessions', async () => {
    const fake = createFakeClient('user_42');
    const service = createService(async () => fake.client);

    service.syncSession({ ...LIVE_SIGNED_IN, dataMode: 'mock' });
    await service.init();
    service.capture('paywall_viewed', { required_credits: 10 });
    service.trackScreen('/');

    service.syncSession(LIVE_SIGNED_IN);
    service.capture('paywall_viewed', { required_credits: 10, phone: '13800138000' });

    expect(fake.calls).toEqual([
      { type: 'capture', name: 'paywall_viewed', properties: { required_credits: 10 } },
    ]);
  });

  it('drops screens queued before init when the first snapshot is mock mode', async () => {
    const fake = createFakeClient();
    const service = createService(async () => fake.client);

    // Queued before any snapshot exists, then the app reports mock mode.
    service.trackScreen('/');
    service.syncSession({
      dataMode: 'mock',
      initialized: false,
      isGuest: true,
      token: null,
      accountKey: null,
    });
    await service.init();

    expect(fake.calls).toEqual([]);
  });

  it('deduplicates consecutive screen views and normalizes paths', async () => {
    const fake = createFakeClient('user_42');
    const service = createService(async () => fake.client);

    service.syncSession(LIVE_SIGNED_IN);
    await service.init();
    service.trackScreen('/');
    service.trackScreen('/');
    service.trackScreen('/works');
    service.trackScreen('/works/');
    service.trackScreen('not-a-path');

    expect(fake.calls).toEqual([
      { type: 'screen', name: 'home' },
      { type: 'screen', name: 'works' },
    ]);
  });
});

describe('cn telemetry client batching and anonymous isolation', () => {
  it('filters anonymous events, sends without auth header, and attaches bearer token when signed in', async () => {
    const sent: { token: string | null; payload: TelemetryEventsBatchPayload; headers: Record<string, string> }[] = [];
    const client = createCnTelemetryClient({
      sessionId: 'ses_test_01',
      getInstallId: async () => 'inst_1234567890abcdef',
      getMetadata: () => ({
        platform: 'ios',
        appVersion: '1.0.0',
        appBuild: '63',
        osVersion: '18.2',
        deviceModel: 'iPhone 15',
        locale: 'zh-CN',
      }),
      sendBatch: async (token, payload, headers) => {
        sent.push({ token, payload, headers });
      },
      nowMs: () => 1_700_000_000_000,
      flushIntervalMs: 60_000,
    });

    await client.ready();
    client.screen('home');
    client.trackLifecycle('cold_start');
    client.capture('purchase_completed', { product_type: 'addon_pack', sku_code: 'pack_90' }); // dropped while anon
    await client.flush();

    expect(sent).toHaveLength(1);
    expect(sent[0].token).toBeNull();
    expect(sent[0].headers['X-Starmiro-Edition']).toBe('cn');
    expect(sent[0].headers['X-Starmiro-Device-Id']).toBe('inst_1234567890abcdef');
    expect(sent[0].payload.events.map((e) => e.event_name)).toEqual([
      'screen_view',
      'app_lifecycle',
    ]);

    client.updateAuthContext('live-token', 'user_42');
    client.capture('remake_submitted', {
      resolution: '1080p',
      quality_tier: 'pro',
      duration_sec: 5,
      ref_source: 'template',
      prompt: 'drop-secret',
    });
    await client.flush();

    expect(sent).toHaveLength(2);
    expect(sent[1].token).toBe('live-token');
    expect(sent[1].payload.events).toEqual([
      {
        event_name: 'remake_submitted',
        ts_ms: 1_700_000_000_000,
        properties: {
          resolution: '1080p',
          quality_tier: 'pro',
          duration_sec: 5,
          ref_source: 'template',
        },
      },
    ]);
  });

  it('retries a failed batch once and drops it silently on a second failure', async () => {
    let attempts = 0;
    const client = createCnTelemetryClient({
      sessionId: 'ses_retry_01',
      getInstallId: async () => 'inst_1234567890abcdef',
      getMetadata: () => ({
        platform: 'ios',
        appVersion: '1.0.0',
        appBuild: '63',
        osVersion: '18.2',
        deviceModel: 'iPhone 15',
        locale: 'zh-CN',
      }),
      sendBatch: async () => {
        attempts += 1;
        throw new Error('network down');
      },
      nowMs: () => 1_700_000_000_000,
      flushIntervalMs: 60_000,
    });

    await client.ready();
    client.screen('home');
    await client.flush();
    expect(attempts).toBe(1);
    expect(client.getPendingCount()).toBe(1);

    await client.flush();
    expect(attempts).toBe(2);
    expect(client.getPendingCount()).toBe(0);
  });

  it('re-arms flush timer after a failed immediate flush so retained events retry once without later activity', async () => {
    let attempts = 0;
    const client = createCnTelemetryClient({
      sessionId: 'ses_retry_timer_01',
      getInstallId: async () => 'inst_1234567890abcdef',
      getMetadata: () => ({
        platform: 'ios',
        appVersion: '1.0.0',
        appBuild: '63',
        osVersion: '18.2',
        deviceModel: 'iPhone 15',
        locale: 'zh-CN',
      }),
      sendBatch: async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('transient network error');
        }
      },
      nowMs: () => 1_700_000_000_000,
      flushIntervalMs: 15,
    });

    await client.ready();
    client.updateAuthContext('live-token', 'user_42');
    client.capture('purchase_completed', { product_type: 'addon_pack', sku_code: 'pack_90' });

    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(attempts).toBe(2);
    expect(client.getPendingCount()).toBe(0);
  });

  it('attaches auth_method once on cn signed_in transition and keeps global clean', async () => {
    const cnFake = createFakeClient();
    const cnService = createProductAnalyticsService({
      edition: 'cn',
      isEditionEnabled: () => true,
      requireProjectToken: false,
      getProjectToken: () => null,
      getHost: () => '',
      isDevRuntime: () => false,
      loadClient: async () => cnFake.client,
    });

    cnService.noteAuthMethod('wechat');
    cnService.syncSession(LIVE_SIGNED_IN);
    await cnService.init();
    expect(cnFake.calls).toEqual([
      { type: 'identify', distinctId: 'user_42' },
      { type: 'capture', name: 'signed_in', properties: { auth_method: 'wechat' } },
    ]);

    const globalFake = createFakeClient();
    const globalService = createProductAnalyticsService({
      edition: 'global',
      isEditionEnabled: () => true,
      requireProjectToken: true,
      getProjectToken: () => 'phc_testtoken1234567890',
      getHost: () => 'https://eu.i.posthog.com',
      isDevRuntime: () => false,
      loadClient: async () => globalFake.client,
    });

    globalService.noteAuthMethod('google');
    globalService.syncSession(LIVE_SIGNED_IN);
    globalService.capture('login_gate_viewed', { reason: 'generate' });
    globalService.trackLifecycle('cold_start');
    await globalService.init();

    expect(globalFake.calls).toEqual([
      { type: 'identify', distinctId: 'user_42' },
      { type: 'capture', name: 'signed_in' },
    ]);
  });

  it('suppresses signed_in on CN cold-start hydration but emits it on later interactive login', async () => {
    const cnFake = createFakeClient();
    const cnService = createProductAnalyticsService({
      edition: 'cn',
      isEditionEnabled: () => true,
      requireProjectToken: false,
      getProjectToken: () => null,
      getHost: () => '',
      isDevRuntime: () => false,
      loadClient: async () => cnFake.client,
    });

    // Cold-start of already signed-in account (no pendingAuthMethod).
    cnService.syncSession(LIVE_SIGNED_IN);
    await cnService.init();
    expect(cnFake.calls).toEqual([{ type: 'identify', distinctId: 'user_42' }]);

    // Sign out -> guest -> interactive sign-in with sms.
    cnService.syncSession({ ...LIVE_SIGNED_IN, token: null, accountKey: null, isGuest: true });
    cnService.noteAuthMethod('sms');
    cnService.syncSession(LIVE_SIGNED_IN);
    expect(cnFake.calls).toEqual([
      { type: 'identify', distinctId: 'user_42' },
      { type: 'capture', name: 'signed_out' },
      { type: 'reset' },
      { type: 'identify', distinctId: 'user_42' },
      { type: 'capture', name: 'signed_in', properties: { auth_method: 'sms' } },
    ]);
  });

  it('delivers signed_out with its departing token even during an in-flight flush and reset', async () => {
    const sent: { token: string | null; events: string[] }[] = [];
    let releaseFirstFlush: () => void = () => {};
    let firstCall = true;
    const firstBlocked = new Promise<void>((resolve) => {
      releaseFirstFlush = resolve;
    });
    const client = createCnTelemetryClient({
      sessionId: 'ses_race_01',
      getInstallId: async () => 'inst_1234567890abcdef',
      getMetadata: () => ({
        platform: 'ios',
        appVersion: '1.0.0',
        appBuild: '63',
        osVersion: '18.2',
        deviceModel: 'iPhone 15',
        locale: 'zh-CN',
      }),
      sendBatch: async (token, payload) => {
        sent.push({ token, events: payload.events.map((e) => e.event_name) });
        if (firstCall) {
          firstCall = false;
          await firstBlocked;
        }
      },
      nowMs: () => 1_700_000_000_000,
      flushIntervalMs: 60_000,
    });

    await client.ready();
    client.updateAuthContext('token-departing', 'user_42');
    client.capture('paywall_viewed', { required_credits: 10 });
    const inFlight = client.flush();

    // While the first flush is in flight, signed_out fires and reset() clears authToken.
    client.capture('signed_out');
    client.reset();
    releaseFirstFlush();
    await inFlight;
    // Allow chained flush triggered by flushAgain to settle.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sent).toEqual([
      { token: 'token-departing', events: ['paywall_viewed'] },
      { token: 'token-departing', events: ['signed_out'] },
    ]);
  });
});
