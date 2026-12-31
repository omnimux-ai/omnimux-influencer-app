import { describe, expect, it } from 'bun:test';
import { readModuleOrSplitSource } from './repo-source';
import type { AppBillingMe } from '../app-billing';
import {
  PRE_SUBMIT_BALANCE_REFRESH_TIMEOUT_MS,
  evaluatePreSubmitBalanceGate,
  hasLiveImageModelQuote,
  isImageUpscaleCoveredByFreeBenefit,
  isMultiViewCoveredByFreeBenefit,
  isStylingCoveredByFreeBenefit,
  normalizePaywallRequiredCredits,
  resolveRefreshedBalanceSnapshot,
  runPreSubmitBalanceGate,
  shouldRefreshBalanceBeforeSubmit,
  shouldSkipEagerPreuploadForLowBalance,
  type PreSubmitBalanceAuthSnapshot,
} from '../balance-gate';

async function readRepoText(relPath: string): Promise<string> {
  return readModuleOrSplitSource(relPath);
}

function makeBillingMe(overrides?: {
  enabled?: boolean;
  totalCredits?: number;
  freeMultiview?: boolean;
  freeSingleView?: boolean;
  dailyStylingRemaining?: number;
  dailyStylingLimit?: number;
  unlimitedImageUpscale?: boolean;
  imageUpscaleUsed?: number;
  imageUpscaleCap?: number;
  quarterlyMultiviewRemaining?: number;
}): AppBillingMe {
  const totalCredits = overrides?.totalCredits ?? 9;
  const totalQuota = Math.round(totalCredits * 50_000);
  return {
    enabled: overrides?.enabled ?? true,
    app_account_token: 'tok-test',
    allow_gateway_wallet_fallback: false,
    balances: {
      subscription_quota: totalQuota,
      subscription_credits: totalCredits,
      subscription_resets_at: 0,
      permanent_quota: 0,
      permanent_credits: 0,
      gateway_wallet_quota: 0,
      gateway_wallet_credits: 0,
      total_available_quota: totalQuota,
      total_available_credits: totalCredits,
    },
    subscription: null,
    onboarding: {
      free_multiview_2k_available: overrides?.freeMultiview ?? false,
      free_single_view_1k_available: overrides?.freeSingleView ?? false,
      status: 'eligible',
    },
    benefits: {
      daily_styling_1k_used: 0,
      daily_styling_1k_limit: overrides?.dailyStylingLimit ?? 0,
      daily_styling_1k_remaining: overrides?.dailyStylingRemaining ?? 0,
      unlimited_image_upscale: overrides?.unlimitedImageUpscale ?? false,
      image_upscale_daily_used: overrides?.imageUpscaleUsed ?? 0,
      image_upscale_daily_soft_cap: overrides?.imageUpscaleCap ?? 0,
      quarterly_2k_multiview_remaining: overrides?.quarterlyMultiviewRemaining ?? 0,
    },
  };
}

describe('balance-gate pure helpers', () => {
  it('normalizes paywall required credits cleanly across micro, fractional, and large values', () => {
    expect(normalizePaywallRequiredCredits(null)).toBe(0);
    expect(normalizePaywallRequiredCredits(0)).toBe(0);
    expect(normalizePaywallRequiredCredits(-5)).toBe(0);
    expect(normalizePaywallRequiredCredits(Number.NaN)).toBe(0);
    expect(normalizePaywallRequiredCredits(0.008823529411764706)).toBe(0.0088);
    expect(normalizePaywallRequiredCredits(0.00001234)).toBe(0.000012);
    expect(normalizePaywallRequiredCredits(31.984)).toBe(31.98);
    expect(normalizePaywallRequiredCredits(128.4)).toBe(128);
  });

  it('detects live image model quotes strictly from synced pricing maps', () => {
    expect(
      hasLiveImageModelQuote({
        modelId: 'gpt-image-2.6',
        modelVersion: 'sunburst',
        resolution: '1K',
        pricingConfig: { isLiveSynced: false, characterUnitPriceUsd: 0.04 },
        imageModelPricesUsd: { 'gpt-image-2.6': { defaultUsd: 0.04 } },
      }),
    ).toBe(false);

    expect(
      hasLiveImageModelQuote({
        modelId: 'gpt-image-2.6',
        modelVersion: 'sunburst',
        resolution: '1K',
        pricingConfig: { isLiveSynced: true, characterUnitPriceUsd: 0 },
        imageModelVersionPricesUsd: {
          'gpt-image-2.6': { sunburst: { '1K': 0.04 } },
        },
      }),
    ).toBe(true);

    expect(
      hasLiveImageModelQuote({
        modelId: 'gpt-image-2.6',
        modelVersion: 'sunburst',
        resolution: '2K',
        pricingConfig: { isLiveSynced: true, characterUnitPriceUsd: 0 },
        imageModelPricesUsd: { 'gpt-image-2.6': { defaultUsd: 0.04, byResolution: { '2K': 0.08 } } },
      }),
    ).toBe(true);

    expect(
      hasLiveImageModelQuote({
        modelId: 'gpt-image-2.6',
        resolution: '1K',
        pricingConfig: { isLiveSynced: true, characterUnitPriceUsd: 0 },
        imageModelPricesUsd: { 'gpt-image-2.6': { defaultUsd: 0.04 } },
      }),
    ).toBe(true);

    expect(
      hasLiveImageModelQuote({
        modelId: 'gpt-image-2.5-sunburst',
        resolution: '1K',
        pricingConfig: { isLiveSynced: true, characterUnitPriceUsd: 0.4 },
      }),
    ).toBe(true);

    expect(
      hasLiveImageModelQuote({
        modelId: 'gpt-image-2.6',
        resolution: '1K',
        pricingConfig: { isLiveSynced: true, characterUnitPriceUsd: 0.4 },
      }),
    ).toBe(false);
  });

  it('evaluates styling, multiview, and image upscale free-benefit coverage', () => {
    const onboardingStylingMe = makeBillingMe({ freeSingleView: true });
    expect(
      isStylingCoveredByFreeBenefit(onboardingStylingMe, {
        outputViewMode: 'single',
        isOnboardingGuide: true,
        modelId: 'gpt-image-2.6',
        resolution: '1K',
      }),
    ).toBe(true);
    expect(
      isStylingCoveredByFreeBenefit(onboardingStylingMe, {
        outputViewMode: 'three_view',
        isOnboardingGuide: true,
        modelId: 'gpt-image-2.6',
        resolution: '1K',
      }),
    ).toBe(false);

    const dailyFreeMe = makeBillingMe({ dailyStylingLimit: 5, dailyStylingRemaining: 2 });
    expect(
      isStylingCoveredByFreeBenefit(dailyFreeMe, {
        outputViewMode: 'single',
        isOnboardingGuide: false,
        modelId: 'gpt-image-2.6',
        resolution: '1K',
      }),
    ).toBe(true);
    expect(
      isStylingCoveredByFreeBenefit(dailyFreeMe, {
        outputViewMode: 'single',
        isOnboardingGuide: false,
        modelId: 'gpt-image-2.6',
        resolution: '2K',
      }),
    ).toBe(false);

    expect(isMultiViewCoveredByFreeBenefit(makeBillingMe({ freeMultiview: true }))).toBe(true);
    expect(
      isMultiViewCoveredByFreeBenefit(makeBillingMe({ quarterlyMultiviewRemaining: 1 })),
    ).toBe(true);
    expect(isMultiViewCoveredByFreeBenefit(makeBillingMe())).toBe(false);

    expect(
      isImageUpscaleCoveredByFreeBenefit(
        makeBillingMe({ unlimitedImageUpscale: true, imageUpscaleUsed: 3, imageUpscaleCap: 10 }),
        'volc-image-upscale',
      ),
    ).toBe(true);
    expect(
      isImageUpscaleCoveredByFreeBenefit(
        makeBillingMe({ unlimitedImageUpscale: true, imageUpscaleUsed: 10, imageUpscaleCap: 10 }),
        'volc-image-upscale',
      ),
    ).toBe(false);
    expect(
      isImageUpscaleCoveredByFreeBenefit(
        makeBillingMe({ unlimitedImageUpscale: true }),
        'nano-banana-3',
      ),
    ).toBe(false);
  });

  it('preserves previous billingMe credits when transient /billing/me refresh returns null', () => {
    const previousBillingMe = makeBillingMe({ totalCredits: 60 });
    const snapshot = resolveRefreshedBalanceSnapshot({
      selfRawQuota: 450_000, // 9 credits in legacy gateway wallet
      freshBillingMe: null,
      previousBillingMe,
    });
    expect(snapshot.effectiveBillingMe).toBe(previousBillingMe);
    expect(snapshot.rawQuota).toBe(3_000_000);
    expect(snapshot.credits).toBe(60);

    const freshBillingMe = makeBillingMe({ totalCredits: 120 });
    const updated = resolveRefreshedBalanceSnapshot({
      selfRawQuota: 450_000,
      freshBillingMe,
      previousBillingMe,
    });
    expect(updated.effectiveBillingMe).toBe(freshBillingMe);
    expect(updated.rawQuota).toBe(6_000_000);
    expect(updated.credits).toBe(120);

    const fallback = resolveRefreshedBalanceSnapshot({
      selfRawQuota: 450_000,
      freshBillingMe: null,
      previousBillingMe: null,
    });
    expect(fallback.effectiveBillingMe).toBeNull();
    expect(fallback.rawQuota).toBe(450_000);
    expect(fallback.credits).toBe(9);
  });

  it('decides refresh, gate decision, and eager preupload skip conservatively', () => {
    expect(
      shouldRefreshBalanceBeforeSubmit({
        dataMode: 'live',
        hasExplicitQuote: true,
        quotedCredits: 32,
        availableCredits: 9,
        balanceSynced: true,
      }),
    ).toBe(true);
    expect(
      shouldRefreshBalanceBeforeSubmit({
        dataMode: 'live',
        hasExplicitQuote: true,
        quotedCredits: 32,
        availableCredits: 0,
        balanceSynced: false,
      }),
    ).toBe(true);
    expect(
      shouldRefreshBalanceBeforeSubmit({
        dataMode: 'live',
        hasExplicitQuote: true,
        quotedCredits: 32,
        availableCredits: 40,
        balanceSynced: true,
      }),
    ).toBe(false);
    expect(
      shouldRefreshBalanceBeforeSubmit({
        dataMode: 'live',
        hasExplicitQuote: true,
        quotedCredits: 32,
        availableCredits: 0,
        balanceSynced: true,
        coveredByFreeBenefit: true,
      }),
    ).toBe(false);
    expect(
      shouldRefreshBalanceBeforeSubmit({
        dataMode: 'mock',
        hasExplicitQuote: true,
        quotedCredits: 32,
        availableCredits: 9,
        balanceSynced: true,
      }),
    ).toBe(false);
    expect(
      shouldRefreshBalanceBeforeSubmit({
        dataMode: 'live',
        hasExplicitQuote: false,
        quotedCredits: 32,
        availableCredits: 0,
        balanceSynced: true,
      }),
    ).toBe(false);

    expect(
      evaluatePreSubmitBalanceGate({
        quotedCredits: 32,
        hasExplicitQuote: true,
        availableCredits: 0,
        balanceSynced: true,
        coveredByFreeBenefit: true,
      }),
    ).toEqual({ status: 'allow', reason: 'free_benefit' });

    expect(
      evaluatePreSubmitBalanceGate({
        quotedCredits: null,
        hasExplicitQuote: false,
        availableCredits: 0,
        balanceSynced: true,
      }),
    ).toEqual({ status: 'allow', reason: 'no_explicit_quote' });

    expect(
      evaluatePreSubmitBalanceGate({
        quotedCredits: 32,
        hasExplicitQuote: true,
        availableCredits: 0,
        balanceSynced: false,
      }),
    ).toEqual({ status: 'allow', reason: 'balance_unsynced' });

    expect(
      evaluatePreSubmitBalanceGate({
        quotedCredits: 31.98,
        hasExplicitQuote: true,
        availableCredits: 9,
        balanceSynced: true,
        paywallCredits: 32,
      }),
    ).toEqual({
      status: 'insufficient',
      quotedCredits: 31.98,
      requiredCredits: 32,
    });

    expect(
      shouldSkipEagerPreuploadForLowBalance({
        dataMode: 'live',
        balanceSynced: true,
        availableCredits: 9,
        hasExplicitQuote: true,
        minRequiredCredits: 13,
      }),
    ).toBe(true);
    expect(
      shouldSkipEagerPreuploadForLowBalance({
        dataMode: 'live',
        balanceSynced: false,
        availableCredits: 0,
        hasExplicitQuote: true,
        minRequiredCredits: 13,
      }),
    ).toBe(false);
    expect(
      shouldSkipEagerPreuploadForLowBalance({
        dataMode: 'live',
        balanceSynced: true,
        availableCredits: 9,
        hasExplicitQuote: false,
        minRequiredCredits: 13,
      }),
    ).toBe(false);
    expect(
      shouldSkipEagerPreuploadForLowBalance({
        dataMode: 'live',
        balanceSynced: true,
        availableCredits: 9,
        hasExplicitQuote: true,
        minRequiredCredits: 13,
        coveredByFreeBenefit: true,
      }),
    ).toBe(false);
  });
});

describe('runPreSubmitBalanceGate async state machine', () => {
  const noopResume = async () => {};

  it('refreshes balance once in Live mode and opens paywall when still insufficient', async () => {
    const refreshCalls: { timeoutMs: number; skipCatalog: boolean }[] = [];
    const paywallCalls: number[] = [];
    const auth: PreSubmitBalanceAuthSnapshot = {
      dataMode: 'live',
      isGuest: false,
      token: 'tok-live',
      credits: 9,
      balanceSynced: true,
      billingMe: makeBillingMe({ totalCredits: 9 }),
    };

    const result = await runPreSubmitBalanceGate(
      {
        quotedCredits: 31.98,
        hasExplicitQuote: true,
        paywallCredits: 32,
        onResume: noopResume,
      },
      {
        getAuthSnapshot: () => auth,
        getScope: () => 'acct-1',
        refreshProfile: async (opts) => {
          refreshCalls.push(opts);
          return 450_000;
        },
        openLoginGate: () => {
          throw new Error('unexpected login gate');
        },
        openPaywall: (requiredCredits) => {
          paywallCalls.push(requiredCredits);
        },
      },
    );

    expect(refreshCalls).toEqual([
      { timeoutMs: PRE_SUBMIT_BALANCE_REFRESH_TIMEOUT_MS, skipCatalog: true },
    ]);
    expect(paywallCalls).toEqual([32]);
    expect(result).toEqual({ ok: false, reason: 'paywall', requiredCredits: 32 });
  });

  it('allows submit without paywall when stale balance is refreshed above required credits', async () => {
    let auth: PreSubmitBalanceAuthSnapshot = {
      dataMode: 'live',
      isGuest: false,
      token: 'tok-live',
      credits: 9,
      balanceSynced: true,
      billingMe: makeBillingMe({ totalCredits: 9 }),
    };
    let paywallOpened = false;

    const result = await runPreSubmitBalanceGate(
      {
        quotedCredits: 31.98,
        hasExplicitQuote: true,
        paywallCredits: 32,
        onResume: noopResume,
      },
      {
        getAuthSnapshot: () => auth,
        getScope: () => 'acct-1',
        refreshProfile: async () => {
          auth = {
            ...auth,
            credits: 60,
            billingMe: makeBillingMe({ totalCredits: 60 }),
          };
          return 3_000_000;
        },
        openLoginGate: () => {
          throw new Error('unexpected login gate');
        },
        openPaywall: () => {
          paywallOpened = true;
        },
      },
    );

    expect(paywallOpened).toBe(false);
    expect(result).toEqual({ ok: true });
  });

  it('re-evaluates free benefit after refresh so newly synced daily free quota passes', async () => {
    let auth: PreSubmitBalanceAuthSnapshot = {
      dataMode: 'live',
      isGuest: false,
      token: 'tok-live',
      credits: 0,
      balanceSynced: true,
      billingMe: makeBillingMe({ totalCredits: 0, dailyStylingLimit: 0, dailyStylingRemaining: 0 }),
    };
    let paywallOpened = false;

    const result = await runPreSubmitBalanceGate(
      {
        quotedCredits: 0.4,
        hasExplicitQuote: true,
        isCoveredByFreeBenefit: (billingMe) =>
          isStylingCoveredByFreeBenefit(billingMe, {
            outputViewMode: 'single',
            isOnboardingGuide: false,
            modelId: 'gpt-image-2.6',
            resolution: '1K',
          }),
        onResume: noopResume,
      },
      {
        getAuthSnapshot: () => auth,
        getScope: () => 'acct-1',
        refreshProfile: async () => {
          auth = {
            ...auth,
            billingMe: makeBillingMe({
              totalCredits: 0,
              dailyStylingLimit: 5,
              dailyStylingRemaining: 3,
            }),
          };
          return 0;
        },
        openLoginGate: () => {},
        openPaywall: () => {
          paywallOpened = true;
        },
      },
    );

    expect(paywallOpened).toBe(false);
    expect(result).toEqual({ ok: true });
  });

  it('skips refresh when balance is already sufficient, covered by free benefit, or unquoted', async () => {
    let refreshCount = 0;
    const baseDeps = {
      getScope: () => 'acct-1',
      refreshProfile: async () => {
        refreshCount += 1;
        return 0;
      },
      openLoginGate: () => {},
      openPaywall: () => {},
    };

    expect(
      await runPreSubmitBalanceGate(
        { quotedCredits: 31.98, hasExplicitQuote: true, onResume: noopResume },
        {
          ...baseDeps,
          getAuthSnapshot: () => ({
            dataMode: 'live',
            isGuest: false,
            token: 'tok',
            credits: 100,
            balanceSynced: true,
            billingMe: makeBillingMe({ totalCredits: 100 }),
          }),
        },
      ),
    ).toEqual({ ok: true });

    expect(
      await runPreSubmitBalanceGate(
        {
          quotedCredits: 0.4,
          hasExplicitQuote: true,
          isCoveredByFreeBenefit: () => true,
          onResume: noopResume,
        },
        {
          ...baseDeps,
          getAuthSnapshot: () => ({
            dataMode: 'live',
            isGuest: false,
            token: 'tok',
            credits: 0,
            balanceSynced: true,
            billingMe: makeBillingMe({ totalCredits: 0 }),
          }),
        },
      ),
    ).toEqual({ ok: true });

    expect(
      await runPreSubmitBalanceGate(
        { quotedCredits: null, hasExplicitQuote: false, onResume: noopResume },
        {
          ...baseDeps,
          getAuthSnapshot: () => ({
            dataMode: 'live',
            isGuest: false,
            token: 'tok',
            credits: 0,
            balanceSynced: true,
            billingMe: makeBillingMe({ totalCredits: 0 }),
          }),
        },
      ),
    ).toEqual({ ok: true });

    expect(refreshCount).toBe(0);
  });

  it('handles cold-start unsynced balance honestly: allows if refresh fails, blocks if refresh confirms low balance', async () => {
    let auth: PreSubmitBalanceAuthSnapshot = {
      dataMode: 'live',
      isGuest: false,
      token: 'tok',
      credits: 0,
      balanceSynced: false,
      billingMe: null,
    };
    const paywallCalls: number[] = [];

    const failedRefreshResult = await runPreSubmitBalanceGate(
      { quotedCredits: 32, hasExplicitQuote: true, onResume: noopResume },
      {
        getAuthSnapshot: () => auth,
        getScope: () => 'acct-1',
        refreshProfile: async () => null,
        openLoginGate: () => {},
        openPaywall: (c) => paywallCalls.push(c),
      },
    );
    expect(failedRefreshResult).toEqual({ ok: true });
    expect(paywallCalls).toEqual([]);

    const confirmedLowResult = await runPreSubmitBalanceGate(
      { quotedCredits: 32, hasExplicitQuote: true, onResume: noopResume },
      {
        getAuthSnapshot: () => auth,
        getScope: () => 'acct-1',
        refreshProfile: async () => {
          auth = {
            ...auth,
            credits: 9,
            balanceSynced: true,
            billingMe: makeBillingMe({ totalCredits: 9 }),
          };
          return 450_000;
        },
        openLoginGate: () => {},
        openPaywall: (c) => paywallCalls.push(c),
      },
    );
    expect(confirmedLowResult).toEqual({ ok: false, reason: 'paywall', requiredCredits: 32 });
    expect(paywallCalls).toEqual([32]);
  });

  it('still blocks on transient refresh failure when balance was already synced low', async () => {
    const paywallCalls: number[] = [];
    const result = await runPreSubmitBalanceGate(
      { quotedCredits: 32, hasExplicitQuote: true, onResume: noopResume },
      {
        getAuthSnapshot: () => ({
          dataMode: 'live',
          isGuest: false,
          token: 'tok',
          credits: 9,
          balanceSynced: true,
          billingMe: makeBillingMe({ totalCredits: 9 }),
        }),
        getScope: () => 'acct-1',
        refreshProfile: async () => null,
        openLoginGate: () => {},
        openPaywall: (c) => paywallCalls.push(c),
      },
    );
    expect(result).toEqual({ ok: false, reason: 'paywall', requiredCredits: 32 });
    expect(paywallCalls).toEqual([32]);
  });

  it('handles session expiry and scope/token changes during refresh without opening paywall', async () => {
    let auth: PreSubmitBalanceAuthSnapshot = {
      dataMode: 'live',
      isGuest: false,
      token: 'tok-1',
      credits: 9,
      balanceSynced: true,
      billingMe: makeBillingMe({ totalCredits: 9 }),
    };
    let scope: string | null = 'acct-1';
    let loginCalls = 0;
    let paywallCalls = 0;

    const expiredResult = await runPreSubmitBalanceGate(
      { quotedCredits: 32, hasExplicitQuote: true, onResume: noopResume },
      {
        getAuthSnapshot: () => auth,
        getScope: () => scope,
        refreshProfile: async () => {
          auth = { ...auth, isGuest: true, token: null };
          return null;
        },
        openLoginGate: () => {
          loginCalls += 1;
        },
        openPaywall: () => {
          paywallCalls += 1;
        },
      },
    );
    expect(expiredResult).toEqual({ ok: false, reason: 'login' });
    expect(loginCalls).toBe(1);
    expect(paywallCalls).toBe(0);

    auth = {
      dataMode: 'live',
      isGuest: false,
      token: 'tok-1',
      credits: 9,
      balanceSynced: true,
      billingMe: makeBillingMe({ totalCredits: 9 }),
    };
    const switchedResult = await runPreSubmitBalanceGate(
      { quotedCredits: 32, hasExplicitQuote: true, onResume: noopResume },
      {
        getAuthSnapshot: () => auth,
        getScope: () => scope,
        refreshProfile: async () => {
          auth = { ...auth, token: 'tok-2' };
          scope = 'acct-2';
          return 450_000;
        },
        openLoginGate: () => {
          loginCalls += 1;
        },
        openPaywall: () => {
          paywallCalls += 1;
        },
      },
    );
    expect(switchedResult).toEqual({ ok: false, reason: 'aborted' });
    expect(loginCalls).toBe(1);
    expect(paywallCalls).toBe(0);
  });

  it('skips refresh in mock mode and respects deferGate', async () => {
    let refreshCount = 0;
    let loginCount = 0;
    let paywallCount = 0;

    const mockResult = await runPreSubmitBalanceGate(
      { quotedCredits: 21, hasExplicitQuote: true, onResume: noopResume },
      {
        getAuthSnapshot: () => ({
          dataMode: 'mock',
          isGuest: false,
          token: null,
          credits: 9,
          balanceSynced: true,
          billingMe: makeBillingMe({ totalCredits: 9 }),
        }),
        getScope: () => 'mock',
        refreshProfile: async () => {
          refreshCount += 1;
          return null;
        },
        openLoginGate: () => {
          loginCount += 1;
        },
        openPaywall: () => {
          paywallCount += 1;
        },
      },
    );
    expect(mockResult).toEqual({ ok: false, reason: 'paywall', requiredCredits: 21 });
    expect(refreshCount).toBe(0);
    expect(paywallCount).toBe(1);

    const deferredResult = await runPreSubmitBalanceGate(
      { quotedCredits: 21, hasExplicitQuote: true, deferGate: true, onResume: noopResume },
      {
        getAuthSnapshot: () => ({
          dataMode: 'mock',
          isGuest: false,
          token: null,
          credits: 9,
          balanceSynced: true,
          billingMe: makeBillingMe({ totalCredits: 9 }),
        }),
        getScope: () => 'mock',
        refreshProfile: async () => null,
        openLoginGate: () => {
          loginCount += 1;
        },
        openPaywall: () => {
          paywallCount += 1;
        },
      },
    );
    expect(deferredResult).toEqual({ ok: false, reason: 'paywall', requiredCredits: 21 });
    expect(loginCount).toBe(0);
    expect(paywallCount).toBe(1);
  });
});

describe('creation submission balance-gate invariants across all sibling paths', () => {
  it('enforces ensureSufficientBalanceBeforeSubmit before mock/live dispatch in all 7 flows', async () => {
    const [remakeSrc, stylingSrc, charSrc, worksSrc, runtimeSrc, authSrc] = await Promise.all([
      readRepoText('src/stores/workbench/remake-slice.ts'),
      readRepoText('src/stores/workbench/styling-slice.ts'),
      readRepoText('src/stores/workbench/character-design-slice.ts'),
      readRepoText('src/stores/workbench/works-upscale-slice.ts'),
      readRepoText('src/stores/workbench/runtime.ts'),
      readRepoText('src/stores/auth-store.ts'),
    ]);

    expect(runtimeSrc).toContain('export function ensureSufficientBalanceBeforeSubmit(');
    expect(runtimeSrc).toContain('runPreSubmitBalanceGate(');
    expect(authSrc).toContain('balanceSynced');
    expect(authSrc).toContain('resolveRefreshedBalanceSnapshot(');
    expect(remakeSrc).toContain('shouldSkipEagerPreuploadForLowBalance(');

    const assertGateBeforeDispatch = (
      src: string,
      fnMarker: string,
      endMarker: string,
      mockBranchMarker: string,
      dispatchMarker: string,
    ) => {
      const start = src.indexOf(fnMarker);
      expect(start).toBeGreaterThan(-1);
      const end = src.indexOf(endMarker, start + fnMarker.length);
      expect(end).toBeGreaterThan(start);
      const body = src.slice(start, end);
      const gateIdx = body.indexOf('ensureSufficientBalanceBeforeSubmit(');
      const mockIdx = body.indexOf(mockBranchMarker);
      const dispatchIdx = body.indexOf(dispatchMarker);
      expect(gateIdx).toBeGreaterThan(-1);
      expect(mockIdx).toBeGreaterThan(gateIdx);
      expect(dispatchIdx).toBeGreaterThan(gateIdx);
    };

    assertGateBeforeDispatch(
      remakeSrc,
      'async submitRemakeGeneration(',
      'async extractVideoFromUrl(',
      "if (latestAuth.dataMode === 'mock')",
      'dispatchOptimisticJob(',
    );
    assertGateBeforeDispatch(
      remakeSrc,
      'async startStyleElementExtract(',
      'setStyleExtractViewMode(',
      "if (latestAuth.dataMode === 'mock')",
      'gatewayApi.createStyleExtract(',
    );
    assertGateBeforeDispatch(
      stylingSrc,
      'async generateStylingPreview(',
      'async retryOptimisticTask(',
      "if (latestAuth.dataMode === 'mock')",
      'dispatchOptimisticJob(',
    );
    assertGateBeforeDispatch(
      charSrc,
      'async submitCharacterDesign(',
      'return { ok: true, taskId: optimisticTask.task_id };',
      "if (latestAuth.dataMode === 'mock')",
      'dispatchOptimisticJob(',
    );
    assertGateBeforeDispatch(
      worksSrc,
      'async submitVideoUpscale(',
      'async submitImageUpscale(',
      "if (latestAuth.dataMode === 'mock')",
      'dispatchOptimisticJob(',
    );
    assertGateBeforeDispatch(
      worksSrc,
      'async submitImageUpscale(',
      'async generateMultiViewForTask(',
      "if (latestAuth.dataMode === 'mock')",
      'dispatchOptimisticJob(',
    );
    assertGateBeforeDispatch(
      worksSrc,
      'async generateMultiViewForTask(',
      'deleteWork(',
      "if (latestAuth.dataMode === 'mock')",
      'dispatchOptimisticJob(',
    );
  });
});
