import { describe, expect, it } from 'bun:test';
import type { ProductAnalyticsSessionSnapshot } from '@/domain/influencer/product-analytics';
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
