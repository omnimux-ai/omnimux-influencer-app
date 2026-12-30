import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_APP_BILLING_CATALOG,
  GLOBAL_ADDON_PACK_PRODUCTS,
  GLOBAL_APP_BILLING_CATALOG,
  GLOBAL_SUBSCRIPTION_PLANS,
  buildSubscriptionBenefitGrid,
  buildSubscriptionPlanCards,
  canUseFreeOnboardingMultiview,
  canUseFreeOnboardingSingleView,
  collectCatalogAppleProductIds,
  estimateFastRemakeVideosFromCredits,
  findMonthlyPeerPlan,
  isFreeOnboardingPortraitEligible,
  formatBillingRenewalDisclosure,
  formatCnyFromCents,
  formatMoneyFromCents,
  formatPlanCardFooterLabel,
  formatPlanCardSubLabel,
  formatPlanCardTitle,
  formatRestorePurchasesFeedback,
  formatShortResetDate,
  formatWeeklyEquivalent,
  formatWeeklyEquivalentCny,
  formatYearlyMonthlyAverage,
  hasAutoRenewWeeklyCreatorTier,
  indexStoreKitProducts,
  isNewUserWeeklyEligible,
  isNonRenewingSubscription,
  parseLocalizedDisplayPriceAmount,
  partitionSubscriptionCatalog,
  resolveConsistentStorePrices,
  resolveEffectiveCredits,
  resolveProductIntroDisplayPrice,
  resolveProductPrimaryButtonLabel,
  resolveProductPrimaryDisplayPrice,
  resolveProductRegularDisplayPrice,
  selectQuickPaywallPlans,
  selectRecommendedPlanSku,
  selectRestoreTransactionIdsToFinish,
  shouldPromptFreeOnboardingMultiview,
  shouldShowDailyFreeStylingBadge,
  shouldShowUnlimitedImageUpscaleBadge,
  shouldUseTierSplitBillingTabs,
  splitDisplayPrice,
  syncBillingCatalogEligibility,
  type AppBillingCatalog,
  type AppBillingMe,
  type AppBillingProduct,
} from '../app-billing';

async function readRepoSource(relPath: string): Promise<string> {
  const bun = (globalThis as unknown as {
    Bun: { file: (u: URL) => { text: () => Promise<string> } };
  }).Bun;
  return bun.file(new URL(`../../../../${relPath}`, import.meta.url)).text();
}

const baseProduct: AppBillingProduct = {
  id: 1,
  sku_code: 'starmiro_weekly_pro',
  product_type: 'subscription',
  billing_period: 'weekly',
  title: '连续包周',
  subtitle: '首周 28 元',
  currency: 'CNY',
  price_cents: 4800,
  intro_price_cents: 2800,
  intro_period: 'P1W',
  grant_quota: 4_500_000,
  grant_credits: 90,
  allowance_reset_interval: 'none',
  benefits: {
    daily_free_styling_1k: 5,
    unlimited_image_upscale: true,
    image_upscale_daily_soft_cap: 50,
    quarterly_free_multiview: 0,
    max_identities: 3,
    priority_queue: false,
  },
  apple_product_id: 'app.xingjingpai.sub.weekly.pro',
  status: 'active',
  sort_order: 10,
  version: 1,
};

const baseMe: AppBillingMe = {
  enabled: true,
  app_account_token: '00000000-0000-5000-8000-000000000001',
  allow_gateway_wallet_fallback: true,
  balances: {
    subscription_quota: 4_500_000,
    subscription_credits: 90,
    subscription_resets_at: 1800000000,
    permanent_quota: 2_000_000,
    permanent_credits: 40,
    gateway_wallet_quota: 500_000,
    gateway_wallet_credits: 10,
    total_available_quota: 7_000_000,
    total_available_credits: 140,
  },
  subscription: null,
  onboarding: {
    free_multiview_2k_available: true,
    status: 'eligible',
  },
  benefits: {
    daily_styling_1k_used: 2,
    daily_styling_1k_limit: 5,
    daily_styling_1k_remaining: 3,
    unlimited_image_upscale: true,
    image_upscale_daily_used: 12,
    image_upscale_daily_soft_cap: 50,
    quarterly_2k_multiview_remaining: 1,
  },
};

describe('app-billing domain helpers', () => {
  it('merges credits when app billing is enabled and falls back cleanly when disabled', () => {
    expect(resolveEffectiveCredits(baseMe, 10)).toBe(140);
    expect(resolveEffectiveCredits({ ...baseMe, enabled: false }, 10)).toBe(10);
    expect(resolveEffectiveCredits(null, 22)).toBe(22);
  });

  it('locks free onboarding multiview to gpt-image-2.6 flare 2K multiview modes', () => {
    expect(
      canUseFreeOnboardingMultiview(baseMe, {
        modelId: 'gpt-image-2.6',
        modelVersion: 'flare',
        resolution: '2K',
        viewMode: 'turnaround_3',
      }),
    ).toBe(true);
    expect(
      canUseFreeOnboardingMultiview(baseMe, {
        modelId: 'gpt-image-2.6',
        modelVersion: 'sunburst',
        resolution: '2K',
        viewMode: 'turnaround_3',
      }),
    ).toBe(false);
    expect(
      canUseFreeOnboardingMultiview(baseMe, {
        modelId: 'gpt-image-2.6',
        modelVersion: 'flare',
        resolution: '1K',
        viewMode: 'multiview_8',
      }),
    ).toBe(false);
    expect(
      canUseFreeOnboardingMultiview(baseMe, {
        modelId: 'gpt-image-2.6',
        modelVersion: 'flare',
        resolution: '2K',
        viewMode: 'portrait',
      }),
    ).toBe(false);
  });

  it('allows one-time free onboarding single-view 1K portrait only when Gateway advertises free_single_view_1k_available', () => {
    const singleEligibleMe = {
      ...baseMe,
      onboarding: {
        ...baseMe.onboarding,
        free_single_view_1k_available: true,
      },
    };
    expect(isFreeOnboardingPortraitEligible(baseMe)).toBe(false);
    expect(
      isFreeOnboardingPortraitEligible({
        ...baseMe,
        onboarding: {
          free_multiview_2k_available: true,
          free_single_view_1k_available: false,
          status: 'eligible',
        },
      }),
    ).toBe(false);
    expect(isFreeOnboardingPortraitEligible(singleEligibleMe)).toBe(true);
    expect(
      isFreeOnboardingPortraitEligible({
        ...baseMe,
        onboarding: {
          free_multiview_2k_available: false,
          free_single_view_1k_available: false,
          status: 'consumed',
        },
      }),
    ).toBe(false);
    expect(
      canUseFreeOnboardingSingleView(singleEligibleMe, {
        outputViewMode: 'single',
        isOnboardingGuide: true,
        modelId: 'gpt-image-2.6',
        resolution: '1K',
      }),
    ).toBe(true);
    expect(
      canUseFreeOnboardingSingleView(singleEligibleMe, {
        outputViewMode: 'single',
        isOnboardingGuide: true,
        modelId: 'gpt-image-2.6',
        resolution: '2K',
      }),
    ).toBe(false);
    expect(
      canUseFreeOnboardingSingleView(singleEligibleMe, {
        outputViewMode: 'single',
        isOnboardingGuide: true,
        modelId: 'other-model',
        resolution: '1K',
      }),
    ).toBe(false);
    expect(
      canUseFreeOnboardingSingleView(singleEligibleMe, {
        outputViewMode: 'three_view',
        isOnboardingGuide: true,
        modelId: 'gpt-image-2.6',
        resolution: '1K',
      }),
    ).toBe(false);
    expect(
      canUseFreeOnboardingSingleView(singleEligibleMe, {
        outputViewMode: 'single',
        isOnboardingGuide: false,
        modelId: 'gpt-image-2.6',
        resolution: '1K',
      }),
    ).toBe(false);
    expect(
      canUseFreeOnboardingSingleView(baseMe, {
        outputViewMode: 'single',
        isOnboardingGuide: true,
        modelId: 'gpt-image-2.6',
        resolution: '1K',
      }),
    ).toBe(false);
  });

  it('reports daily free styling and image upscale soft-cap accurately', () => {
    expect(
      shouldShowDailyFreeStylingBadge(baseMe, { modelId: 'gpt-image-2.6', resolution: '1K' }),
    ).toEqual({ free: true, remaining: 3, limit: 5 });
    expect(
      shouldShowDailyFreeStylingBadge(baseMe, { modelId: 'gpt-image-2.6', resolution: '2K' }).free,
    ).toBe(false);
    expect(shouldShowUnlimitedImageUpscaleBadge(baseMe, 'volc-image-upscale')).toBe(true);
    expect(
      shouldShowUnlimitedImageUpscaleBadge(
        {
          ...baseMe,
          benefits: { ...baseMe.benefits, image_upscale_daily_used: 50 },
        },
        'volc-image-upscale',
      ),
    ).toBe(false);
  });

  it('formats CNY pricing and Apple Guideline 3.1.2 disclosures without middle dots', () => {
    expect(formatCnyFromCents(4800)).toBe('¥48');
    expect(formatCnyFromCents(118800)).toBe('¥1188');
    expect(
      formatWeeklyEquivalentCny({ ...baseProduct, billing_period: 'yearly', price_cents: 118800 }),
    ).toBe('折合 ¥22.8/周');
    const disclosure = formatBillingRenewalDisclosure(baseProduct);
    expect(disclosure).toContain('首周 ¥28');
    expect(disclosure).toContain('¥48');
    expect(disclosure).toContain('Apple ID');
    expect(disclosure).not.toContain('·');
  });

  it('guides new authenticated users without identities to free multiview once', () => {
    expect(
      shouldPromptFreeOnboardingMultiview({
        initialized: true,
        isGuest: false,
        hasIdentities: false,
        billingMe: baseMe,
        dismissedInSession: false,
      }),
    ).toBe(true);
    expect(
      shouldPromptFreeOnboardingMultiview({
        initialized: true,
        isGuest: false,
        hasIdentities: true,
        billingMe: baseMe,
        dismissedInSession: false,
      }),
    ).toBe(false);
    expect(selectRecommendedPlanSku([baseProduct])).toBe('starmiro_weekly_pro');
  });

  it('finishes only server-verified restore transactions and fails closed on legacy payloads', () => {
    expect(
      selectRestoreTransactionIdsToFinish(
        [
          { transactionId: 'tx-1' },
          { transactionId: 'tx-2' },
          { transactionId: 'tx-1' },
          { transactionId: '   ' },
          { transactionId: 'tx-3' },
        ],
        {
          restored_count: 1,
          replayed_count: 1,
          failed_count: 1,
          verified_transaction_ids: [' tx-1 ', 'tx-2'],
        },
      ),
    ).toEqual(['tx-1', 'tx-2']);

    expect(
      selectRestoreTransactionIdsToFinish([{ transactionId: 'tx-1' }], {
        restored_count: 0,
        replayed_count: 0,
        failed_count: 1,
        verified_transaction_ids: [],
      }),
    ).toEqual([]);

    expect(
      selectRestoreTransactionIdsToFinish(
        [{ transactionId: 'tx-1' }, { transactionId: 'tx-2' }, { transactionId: 'tx-1' }],
        {
          restored_count: 1,
          replayed_count: 1,
          failed_count: 0,
        },
      ),
    ).toEqual(['tx-1', 'tx-2']);

    expect(
      selectRestoreTransactionIdsToFinish(
        [{ transactionId: 'tx-1' }, { transactionId: 'tx-2' }],
        {
          restored_count: 1,
          replayed_count: 0,
          failed_count: 1,
        },
      ),
    ).toEqual([]);

    expect(
      selectRestoreTransactionIdsToFinish(
        [{ transactionId: 'tx-1' }, { transactionId: 'tx-2' }],
        {
          restored_count: 1,
          replayed_count: 0,
          failed_count: 0,
        },
      ),
    ).toEqual([]);

    expect(
      selectRestoreTransactionIdsToFinish([], {
        restored_count: 0,
        replayed_count: 0,
        failed_count: 0,
        verified_transaction_ids: ['tx-extra'],
      }),
    ).toEqual([]);

    expect(
      selectRestoreTransactionIdsToFinish([{ transactionId: 'tx-1' }], {
        restored_count: 1,
        replayed_count: 0,
        failed_count: 0,
        verified_transaction_ids: ['tx-1', 'tx-extra', 123 as unknown as string],
      }),
    ).toEqual(['tx-1']);
  });

  it('formats restore purchase feedback for synced, empty, partial failure, full failure, and malformed states', () => {
    const ok = formatRestorePurchasesFeedback({
      restored_count: 2,
      replayed_count: 1,
      failed_count: 0,
    });
    expect(ok).toEqual({ message: '已同步 3 笔购买记录', tone: 'success', ok: true });

    const empty = formatRestorePurchasesFeedback({
      restored_count: 0,
      replayed_count: 0,
      failed_count: 0,
    });
    expect(empty).toEqual({ message: '未发现可恢复的购买记录', tone: 'info', ok: true });

    const partial = formatRestorePurchasesFeedback({
      restored_count: 1,
      replayed_count: 0,
      failed_count: 2,
    });
    expect(partial).toEqual({
      message: '已同步 1 笔购买记录，另有 2 笔核验失败，请稍后重试',
      tone: 'error',
      ok: false,
    });

    const allFailed = formatRestorePurchasesFeedback({
      restored_count: 0,
      replayed_count: 0,
      failed_count: 1,
    });
    expect(allFailed).toEqual({
      message: '1 笔购买记录核验失败，请稍后重试',
      tone: 'error',
      ok: false,
    });

    const malformed = formatRestorePurchasesFeedback({
      restored_count: undefined as unknown as number,
      replayed_count: 0,
      failed_count: 0,
    });
    expect(malformed).toEqual({
      message: '购买记录同步结果异常，请稍后重试',
      tone: 'error',
      ok: false,
    });

    for (const item of [ok, empty, partial, allFailed, malformed]) {
      expect(item.message).not.toContain('·');
    }
  });

  it('projects real plan entitlements onto the 6-item benefit grid and compact card labels', () => {
    const weekly = baseProduct;
    const quarterly: AppBillingProduct = {
      ...baseProduct,
      id: 2,
      sku_code: 'starmiro_quarterly_pro',
      billing_period: 'quarterly',
      title: '连续包季',
      price_cents: 41800,
      intro_price_cents: 0,
      intro_period: '',
      grant_credits: 360,
      benefits: {
        ...baseProduct.benefits,
        max_identities: 10,
      },
    };
    const yearly: AppBillingProduct = {
      ...baseProduct,
      id: 3,
      sku_code: 'starmiro_annual_pro',
      billing_period: 'yearly',
      title: '连续包年',
      price_cents: 118800,
      intro_price_cents: 0,
      intro_period: '',
      grant_credits: 360,
      benefits: {
        ...baseProduct.benefits,
        quarterly_free_multiview: 1,
        max_identities: 30,
        priority_queue: true,
      },
    };
    const pack: AppBillingProduct = {
      ...baseProduct,
      id: 101,
      sku_code: 'starmiro_pack_90',
      product_type: 'addon_pack',
      billing_period: 'once',
      title: '90 星钻加油包',
      price_cents: 4800,
      intro_price_cents: 0,
      intro_period: '',
      grant_credits: 90,
      benefits: {
        daily_free_styling_1k: 0,
        unlimited_image_upscale: false,
        image_upscale_daily_soft_cap: 0,
        quarterly_free_multiview: 0,
        max_identities: 0,
        priority_queue: false,
      },
    };

    const weeklyGrid = buildSubscriptionBenefitGrid(weekly);
    expect(weeklyGrid).toHaveLength(6);
    expect(weeklyGrid.find((b) => b.id === 'credits')).toMatchObject({
      value: '每周 90 星钻',
      included: true,
      highlighted: true,
    });
    expect(weeklyGrid.find((b) => b.id === 'styling')).toMatchObject({
      value: '每日 5 次 1K',
      included: true,
    });
    expect(weeklyGrid.find((b) => b.id === 'identities')).toMatchObject({
      value: '可存 3 套',
      included: true,
      highlighted: false,
    });
    expect(weeklyGrid.find((b) => b.id === 'multiview')).toMatchObject({
      value: '未包含',
      included: false,
      highlighted: false,
    });
    expect(weeklyGrid.find((b) => b.id === 'priority')).toMatchObject({
      value: '未包含',
      included: false,
      highlighted: false,
    });

    const quarterlyGrid = buildSubscriptionBenefitGrid(quarterly);
    expect(quarterlyGrid.find((b) => b.id === 'credits')?.value).toBe('每月 360 星钻');
    expect(quarterlyGrid.find((b) => b.id === 'identities')).toMatchObject({
      value: '可存 10 套',
      highlighted: true,
    });

    const yearlyGrid = buildSubscriptionBenefitGrid(yearly);
    expect(yearlyGrid.find((b) => b.id === 'multiview')).toMatchObject({
      value: '每季赠 1 次',
      included: true,
      highlighted: true,
    });
    expect(yearlyGrid.find((b) => b.id === 'priority')).toMatchObject({
      value: '高峰优先',
      included: true,
      highlighted: true,
    });

    expect(formatPlanCardSubLabel(weekly)).toBe('首周 90 星钻');
    expect(formatPlanCardSubLabel(quarterly)).toBe('每月 360 星钻');
    expect(formatPlanCardSubLabel(yearly)).toBe('每月 360 星钻');
    expect(formatPlanCardSubLabel(pack)).toBe('永久有效');

    expect(formatPlanCardFooterLabel(weekly)).toBe('次周 ¥48/周');
    expect(formatPlanCardFooterLabel(quarterly)).toBe('约 ¥32.2/周');
    expect(formatPlanCardFooterLabel(yearly)).toBe('含年度权益');
    expect(formatPlanCardFooterLabel(pack)).toBe('约 ¥0.53/钻');

    const zeroPack: AppBillingProduct = { ...pack, grant_credits: 0 };
    expect(formatPlanCardFooterLabel(zeroPack)).toBe('');

    const minimalYearly: AppBillingProduct = {
      ...yearly,
      benefits: {
        daily_free_styling_1k: 0,
        unlimited_image_upscale: false,
        image_upscale_daily_soft_cap: 0,
        quarterly_free_multiview: 0,
        max_identities: 0,
        priority_queue: false,
      },
    };
    const minimalYearlyGrid = buildSubscriptionBenefitGrid(minimalYearly);
    expect(minimalYearlyGrid.find((b) => b.id === 'styling')).toMatchObject({
      value: '按量计费',
      included: false,
    });
    expect(minimalYearlyGrid.find((b) => b.id === 'upscale')).toMatchObject({
      value: '按量计费',
      included: false,
    });
    expect(minimalYearlyGrid.find((b) => b.id === 'identities')).toMatchObject({
      value: '基础席位',
      included: false,
    });
    expect(minimalYearlyGrid.find((b) => b.id === 'multiview')).toMatchObject({
      value: '未包含',
      included: false,
    });
    expect(minimalYearlyGrid.find((b) => b.id === 'priority')).toMatchObject({
      value: '未包含',
      included: false,
    });
    expect(formatPlanCardFooterLabel(minimalYearly)).toBe('约 ¥22.8/周');

    const allStrings = [
      ...weeklyGrid.flatMap((i) => [i.title, i.value]),
      ...quarterlyGrid.flatMap((i) => [i.title, i.value]),
      ...yearlyGrid.flatMap((i) => [i.title, i.value]),
      formatPlanCardSubLabel(weekly),
      formatPlanCardSubLabel(quarterly),
      formatPlanCardSubLabel(yearly),
      formatPlanCardSubLabel(pack),
      formatPlanCardFooterLabel(weekly),
      formatPlanCardFooterLabel(quarterly),
      formatPlanCardFooterLabel(yearly),
      formatPlanCardFooterLabel(pack),
    ];
    for (const s of allStrings) {
      expect(s).not.toContain('·');
      expect(s).not.toContain('✦');
    }
  });

  it('partitions v3 starter pass and weekly/daily cadence tiers with non-renewing disclosures and dynamic savings', () => {
    const starter: AppBillingProduct = {
      ...baseProduct,
      id: 1,
      sku_code: 'starmiro_new_user_weekly',
      billing_period: 'once',
      title: '新人专享周卡',
      price_cents: 3800,
      intro_price_cents: 0,
      intro_period: '',
      grant_quota: 5_000_000,
      grant_credits: 100,
      benefits: {
        ...baseProduct.benefits,
        max_identities: 3,
        tier_code: 'starter',
        new_user_only: true,
        non_renewing: true,
        duration_days: 7,
      },
      apple_product_id: 'app.xingjingpai.pass.weekly.newuser',
      eligible: true,
    };
    const weeklyMonthly: AppBillingProduct = {
      ...starter,
      id: 2,
      sku_code: 'starmiro_weekly_cadence_monthly',
      billing_period: 'monthly',
      title: '周更版 包月',
      price_cents: 13800,
      grant_quota: 15_000_000,
      grant_credits: 300,
      benefits: {
        ...baseProduct.benefits,
        max_identities: 10,
        tier_code: 'weekly',
      },
      apple_product_id: 'app.xingjingpai.sub.weekly_cadence.monthly',
    };
    const weeklyYearly: AppBillingProduct = {
      ...weeklyMonthly,
      id: 3,
      sku_code: 'starmiro_weekly_cadence_yearly',
      billing_period: 'yearly',
      title: '周更版 包年',
      price_cents: 108800,
      allowance_reset_interval: 'monthly',
      benefits: {
        ...weeklyMonthly.benefits,
        quarterly_free_multiview: 1,
      },
      apple_product_id: 'app.xingjingpai.sub.weekly_cadence.yearly',
    };
    const dailyMonthly: AppBillingProduct = {
      ...weeklyMonthly,
      id: 4,
      sku_code: 'starmiro_daily_cadence_monthly',
      title: '日更版 包月',
      price_cents: 24800,
      grant_quota: 30_000_000,
      grant_credits: 600,
      benefits: {
        daily_free_styling_1k: 10,
        unlimited_image_upscale: true,
        image_upscale_daily_soft_cap: 50,
        quarterly_free_multiview: 0,
        max_identities: 30,
        priority_queue: true,
        tier_code: 'daily',
      },
      apple_product_id: 'app.xingjingpai.sub.daily_cadence.monthly',
    };
    const dailyYearly: AppBillingProduct = {
      ...dailyMonthly,
      id: 5,
      sku_code: 'starmiro_daily_cadence_yearly',
      billing_period: 'yearly',
      title: '日更版 包年',
      price_cents: 198800,
      allowance_reset_interval: 'monthly',
      benefits: {
        ...dailyMonthly.benefits,
        quarterly_free_multiview: 2,
      },
      apple_product_id: 'app.xingjingpai.sub.daily_cadence.yearly',
    };
    const v3Subs = [starter, weeklyMonthly, weeklyYearly, dailyMonthly, dailyYearly];

    expect(isNonRenewingSubscription(starter)).toBe(true);
    expect(isNonRenewingSubscription(weeklyMonthly)).toBe(false);

    // Fresh user sees starter pass + 2 cadence tiers; starter is recommended first.
    const freshMe: AppBillingMe = { ...baseMe, eligibility: { new_user_weekly_available: true } };
    expect(isNewUserWeeklyEligible(starter, freshMe)).toBe(true);
    const freshPart = partitionSubscriptionCatalog(v3Subs, freshMe);
    expect(freshPart.starterPass?.sku_code).toBe('starmiro_new_user_weekly');
    expect(freshPart.tiers.map((t) => t.id)).toEqual(['weekly', 'daily']);
    expect(freshPart.legacyPlans).toHaveLength(0);
    expect(selectRecommendedPlanSku(v3Subs, null, freshMe)).toBe('starmiro_new_user_weekly');
    expect(selectQuickPaywallPlans(v3Subs, freshMe).map((p) => p.sku_code)).toEqual([
      'starmiro_new_user_weekly',
      'starmiro_weekly_cadence_monthly',
    ]);

    // Returning user (ineligible or with existing subscription) hides starter pass.
    const returningMe: AppBillingMe = { ...baseMe, eligibility: { new_user_weekly_available: false } };
    expect(isNewUserWeeklyEligible(starter, returningMe)).toBe(false);
    const retPart = partitionSubscriptionCatalog(v3Subs, returningMe);
    expect(retPart.starterPass).toBeNull();
    expect(selectRecommendedPlanSku(v3Subs, 'starmiro_new_user_weekly', returningMe)).toBe(
      'starmiro_weekly_cadence_yearly',
    );
    expect(selectRecommendedPlanSku(v3Subs, 'starmiro_daily_cadence_monthly', returningMe)).toBe(
      'starmiro_daily_cadence_yearly',
    );
    expect(selectRecommendedPlanSku(v3Subs, 'starmiro_daily_cadence_yearly', returningMe)).toBe(
      'starmiro_daily_cadence_yearly',
    );
    expect(selectQuickPaywallPlans(v3Subs, returningMe, 'starmiro_weekly_cadence_monthly').map((p) => p.sku_code)).toEqual([
      'starmiro_weekly_cadence_yearly',
      'starmiro_daily_cadence_monthly',
    ]);
    expect(selectQuickPaywallPlans(v3Subs, returningMe, 'starmiro_weekly_cadence_yearly').map((p) => p.sku_code)).toEqual([
      'starmiro_daily_cadence_monthly',
      'starmiro_daily_cadence_yearly',
    ]);
    expect(selectQuickPaywallPlans(v3Subs, returningMe, 'starmiro_daily_cadence_monthly').map((p) => p.sku_code)).toEqual([
      'starmiro_daily_cadence_yearly',
    ]);
    expect(selectQuickPaywallPlans(v3Subs, returningMe, 'starmiro_daily_cadence_yearly')).toEqual([]);

    // Ineligible starter pass with legacy / empty tiers never leaks into recommendation or quick paywall.
    const ineligibleStarter: AppBillingProduct = { ...starter, eligible: false };
    expect(selectRecommendedPlanSku([ineligibleStarter], null, returningMe)).toBe('');
    expect(selectQuickPaywallPlans([ineligibleStarter], returningMe)).toEqual([]);
    expect(selectQuickPaywallPlans([ineligibleStarter, baseProduct], returningMe).map((p) => p.sku_code)).toEqual([
      'starmiro_weekly_pro',
    ]);
    // Ineligible non-starter tier SKU is skipped in tier fallback recommendation.
    expect(
      selectRecommendedPlanSku([{ ...dailyMonthly, eligible: false }, dailyYearly], null, returningMe),
    ).toBe('starmiro_daily_cadence_yearly');
    // Add-on pack disclosure stays accurate for PaywallModal fallback mode.
    const addonPack: AppBillingProduct = {
      ...baseProduct,
      sku_code: 'starmiro_pack_90',
      product_type: 'addon_pack',
      billing_period: 'once',
      title: '90 星钻加油包',
      price_cents: 4800,
      intro_price_cents: 0,
      intro_period: '',
      grant_credits: 90,
    };
    expect(formatBillingRenewalDisclosure(addonPack)).toContain('永久有效');
    expect(formatBillingRenewalDisclosure(addonPack)).not.toContain('·');

    // Legacy v2 catalog falls back cleanly to legacyPlans.
    const legacyPart = partitionSubscriptionCatalog([baseProduct], freshMe);
    expect(legacyPart.tiers).toHaveLength(0);
    expect(legacyPart.legacyPlans).toHaveLength(1);
    expect(legacyPart.starterPass).toBeNull();

    // Starter & daily benefit projections and compact card labels.
    const starterGrid = buildSubscriptionBenefitGrid(starter);
    expect(starterGrid.find((b) => b.id === 'credits')?.value).toBe('7 天 100 星钻');
    expect(starterGrid.find((b) => b.id === 'multiview')).toMatchObject({ value: '未包含', included: false });

    const dailyGrid = buildSubscriptionBenefitGrid(dailyYearly);
    expect(dailyGrid.find((b) => b.id === 'styling')).toMatchObject({
      value: '每日 10 次 1K',
      highlighted: true,
    });
    expect(dailyGrid.find((b) => b.id === 'multiview')).toMatchObject({
      value: '每季赠 2 次',
      highlighted: true,
    });
    expect(dailyGrid.find((b) => b.id === 'priority')).toMatchObject({
      value: '高峰优先',
      highlighted: true,
    });

    expect(formatPlanCardSubLabel(starter)).toBe('7 天 100 星钻');
    expect(formatPlanCardFooterLabel(starter)).toBe('不自动续费');
    expect(formatPlanCardFooterLabel(weeklyYearly, weeklyMonthly)).toBe('月均 ¥90.7 省 34%');
    expect(formatPlanCardFooterLabel(dailyYearly, dailyMonthly)).toBe('月均 ¥165.7 省 33%');
    expect(formatPlanCardFooterLabel(weeklyYearly)).toBe('月均 ¥90.7');
    expect(formatPlanCardFooterLabel(weeklyMonthly)).toBe('约 ¥31.9/周');

    const starterDisclosure = formatBillingRenewalDisclosure(starter);
    expect(starterDisclosure).toContain('¥38');
    expect(starterDisclosure).toContain('7 天');
    expect(starterDisclosure).toContain('100 星钻');
    expect(starterDisclosure).toContain('不自动续费');
    expect(starterDisclosure).toContain('限新客首购 1 次');

    expect(formatShortResetDate(1800000000, true)).toMatch(/^\d+ 月 \d+ 日到期$/);
    expect(formatShortResetDate(1800000000, false)).toMatch(/^\d+ 月 \d+ 日重置$/);

    // Unified single-row multi-card ordering, compact titles, and monthly peer matching.
    expect(buildSubscriptionPlanCards(v3Subs, freshMe).map((p) => p.sku_code)).toEqual([
      'starmiro_new_user_weekly',
      'starmiro_weekly_cadence_monthly',
      'starmiro_weekly_cadence_yearly',
      'starmiro_daily_cadence_monthly',
      'starmiro_daily_cadence_yearly',
    ]);
    expect(buildSubscriptionPlanCards(v3Subs, returningMe).map((p) => p.sku_code)).toEqual([
      'starmiro_weekly_cadence_monthly',
      'starmiro_weekly_cadence_yearly',
      'starmiro_daily_cadence_monthly',
      'starmiro_daily_cadence_yearly',
    ]);
    expect(buildSubscriptionPlanCards([baseProduct], freshMe).map((p) => p.sku_code)).toEqual([
      'starmiro_weekly_pro',
    ]);
    expect(buildSubscriptionPlanCards([], freshMe)).toEqual([]);
    expect(
      buildSubscriptionPlanCards(
        [{ ...starter, eligible: false }, weeklyMonthly, weeklyYearly],
        freshMe,
      ).map((p) => p.sku_code),
    ).toEqual(['starmiro_weekly_cadence_monthly', 'starmiro_weekly_cadence_yearly']);
    expect(
      buildSubscriptionPlanCards(v3Subs, {
        ...freshMe,
        subscription: {
          id: 1,
          sku_code: 'starmiro_weekly_cadence_monthly',
          provider: 'apple_iap',
          status: 'active',
          auto_renew: true,
          is_intro_offer: false,
          current_period_start: 1700000000,
          current_period_end: 1702592000,
          allowance_total: 15_000_000,
          allowance_used: 0,
          allowance_remaining: 15_000_000,
          allowance_credits: 300,
          next_allowance_reset_at: 1702592000,
          benefits: weeklyMonthly.benefits,
        },
      }).map((p) => p.sku_code),
    ).toEqual([
      'starmiro_weekly_cadence_monthly',
      'starmiro_weekly_cadence_yearly',
      'starmiro_daily_cadence_monthly',
      'starmiro_daily_cadence_yearly',
    ]);

    expect(buildSubscriptionPlanCards(v3Subs, freshMe).map((p) => formatPlanCardTitle(p))).toEqual([
      '新人周卡',
      '周更包月',
      '周更包年',
      '日更包月',
      '日更包年',
    ]);
    expect(
      formatPlanCardTitle({ ...weeklyMonthly, billing_period: 'quarterly', title: '周更版 包季' }),
    ).toBe('周更包季');
    expect(
      formatPlanCardTitle({ ...dailyMonthly, billing_period: 'quarterly', title: '日更版 包季' }),
    ).toBe('日更包季');
    expect(
      formatPlanCardTitle({
        ...baseProduct,
        billing_period: 'once',
        title: '月度体验卡',
        benefits: { ...baseProduct.benefits, non_renewing: true, new_user_only: false, duration_days: 30 },
      }),
    ).toBe('月度体验卡');
    expect(formatPlanCardTitle(addonPack)).toBe('90 星钻');
    expect(formatPlanCardTitle(baseProduct)).toBe('连续包周');

    expect(findMonthlyPeerPlan(weeklyYearly, v3Subs)?.sku_code).toBe(
      'starmiro_weekly_cadence_monthly',
    );
    expect(findMonthlyPeerPlan(dailyYearly, v3Subs)?.sku_code).toBe(
      'starmiro_daily_cadence_monthly',
    );
    expect(findMonthlyPeerPlan(weeklyYearly, [weeklyYearly, dailyMonthly])).toBeNull();
    expect(findMonthlyPeerPlan({ ...baseProduct, billing_period: 'yearly' }, v3Subs)).toBeNull();
    expect(findMonthlyPeerPlan(weeklyMonthly, v3Subs)).toBeNull();
    expect(findMonthlyPeerPlan(starter, v3Subs)).toBeNull();
    expect(findMonthlyPeerPlan(addonPack, v3Subs)).toBeNull();

    const v3Strings = [
      ...starterGrid.flatMap((i) => [i.title, i.value]),
      ...dailyGrid.flatMap((i) => [i.title, i.value]),
      ...buildSubscriptionPlanCards(v3Subs, freshMe).map((p) => formatPlanCardTitle(p)),
      starterDisclosure,
      formatPlanCardSubLabel(starter),
      formatPlanCardFooterLabel(starter),
      formatPlanCardFooterLabel(weeklyYearly, weeklyMonthly),
      formatPlanCardFooterLabel(dailyYearly, dailyMonthly),
      formatShortResetDate(1800000000, true),
    ];
    for (const s of v3Strings) {
      expect(s).not.toContain('·');
      expect(s).not.toContain('✦');
    }
  });

  it('syncs new-user eligibility flags into billingCatalog without unnecessary copies', () => {
    const starter: AppBillingProduct = {
      ...baseProduct,
      sku_code: 'starmiro_new_user_weekly',
      billing_period: 'once',
      eligible: true,
      benefits: {
        ...baseProduct.benefits,
        tier_code: 'starter',
        new_user_only: true,
        non_renewing: true,
        duration_days: 7,
      },
    };
    const regular: AppBillingProduct = {
      ...baseProduct,
      sku_code: 'starmiro_weekly_cadence_monthly',
      billing_period: 'monthly',
      eligible: true,
      benefits: { ...baseProduct.benefits, tier_code: 'weekly' },
    };
    const catalog: AppBillingCatalog = {
      enabled: true,
      allow_gateway_wallet_fallback: true,
      subscriptions: [starter, regular],
      addon_packs: [],
    };

    expect(syncBillingCatalogEligibility(null, baseMe)).toBeNull();
    expect(syncBillingCatalogEligibility(catalog, baseMe)).toBe(catalog);
    expect(
      syncBillingCatalogEligibility(catalog, {
        ...baseMe,
        eligibility: { new_user_weekly_available: true },
      }),
    ).toBe(catalog);

    const ineligibleMe: AppBillingMe = {
      ...baseMe,
      eligibility: { new_user_weekly_available: false },
    };
    const synced = syncBillingCatalogEligibility(catalog, ineligibleMe);
    expect(synced).not.toBe(catalog);
    expect(synced?.subscriptions[0]?.eligible).toBe(false);
    expect(synced?.subscriptions[1]?.eligible).toBe(true);
    expect(catalog.subscriptions[0]?.eligible).toBe(true);
    expect(syncBillingCatalogEligibility(synced, ineligibleMe)).toBe(synced);
  });

  it('collects unique sorted apple_product_id values and filters invalid StoreKit rows', () => {
    const catalog: AppBillingCatalog = {
      enabled: true,
      allow_gateway_wallet_fallback: false,
      subscriptions: [
        { ...baseProduct, apple_product_id: ' app.xingjingpai.sub.weekly_cadence.monthly ' },
        { ...baseProduct, apple_product_id: 'app.xingjingpai.pass.weekly.newuser' },
        { ...baseProduct, apple_product_id: 'app.xingjingpai.sub.weekly_cadence.monthly' },
        { ...baseProduct, apple_product_id: '   ' },
      ],
      addon_packs: [
        { ...baseProduct, product_type: 'addon_pack', apple_product_id: 'app.xingjingpai.pack.90' },
        { ...baseProduct, product_type: 'addon_pack', apple_product_id: undefined },
      ],
    };
    expect(collectCatalogAppleProductIds(null)).toEqual([]);
    expect(collectCatalogAppleProductIds(catalog)).toEqual([
      'app.xingjingpai.pack.90',
      'app.xingjingpai.pass.weekly.newuser',
      'app.xingjingpai.sub.weekly_cadence.monthly',
    ]);

    const indexed = indexStoreKitProducts([
      {
        id: 'app.xingjingpai.sub.weekly_cadence.monthly',
        displayPrice: '¥138.00',
        price: 138,
        currencyCode: 'cny',
      },
      {
        id: 'app.xingjingpai.sub.weekly.pro',
        displayPrice: '$9.99',
        price: 9.99,
        currencyCode: 'USD',
        introOffer: { displayPrice: '$4.99' },
      },
      { id: '', displayPrice: '¥10.00', price: 10, currencyCode: 'CNY' },
      { id: 'bad.price', displayPrice: '¥10.00', price: -1, currencyCode: 'CNY' },
      { id: 'bad.nan', displayPrice: '¥10.00', price: Number.NaN, currencyCode: 'CNY' },
      { id: 'bad.display', displayPrice: '  ', price: 10, currencyCode: 'CNY' },
    ]);
    expect(Object.keys(indexed)).toEqual([
      'app.xingjingpai.sub.weekly_cadence.monthly',
      'app.xingjingpai.sub.weekly.pro',
    ]);
    expect(indexed['app.xingjingpai.sub.weekly_cadence.monthly']).toEqual({
      product_id: 'app.xingjingpai.sub.weekly_cadence.monthly',
      display_price: '¥138.00',
      price: 138,
      currency_code: 'CNY',
    });
    expect(indexed['app.xingjingpai.sub.weekly.pro']?.intro_display_price).toBe('$4.99');
  });

  it('splits localized displayPrice values across currencies while preserving exact concatenation', () => {
    const cases = [
      ['¥38.00', { prefix: '¥', amount: '38.00', suffix: '' }],
      ['￥1,988.00', { prefix: '￥', amount: '1,988.00', suffix: '' }],
      ['¥1088', { prefix: '¥', amount: '1088', suffix: '' }],
      ['$19.99', { prefix: '$', amount: '19.99', suffix: '' }],
      ['US$19.99', { prefix: 'US$', amount: '19.99', suffix: '' }],
      ['HK$138.00', { prefix: 'HK$', amount: '138.00', suffix: '' }],
      ['19,99 €', { prefix: '', amount: '19,99', suffix: ' €' }],
      ["CHF 1'988.00", { prefix: 'CHF ', amount: "1'988.00", suffix: '' }],
      ['CHF 1’988.00', { prefix: 'CHF ', amount: '1’988.00', suffix: '' }],
      ['38', { prefix: '', amount: '38', suffix: '' }],
    ] as const;

    for (const [raw, expected] of cases) {
      const parts = splitDisplayPrice(raw);
      expect(parts).toEqual({ raw, ...expected });
      expect(`${parts.prefix}${parts.amount}${parts.suffix}`).toBe(raw);
    }
    expect(splitDisplayPrice('\u2066$19.99\u2069')).toEqual({
      raw: '$19.99',
      prefix: '$',
      amount: '19.99',
      suffix: '',
    });
    expect(splitDisplayPrice('١٩٫٩٩ ر.س.\u200F')).toEqual({
      raw: '١٩٫٩٩ ر.س.',
      prefix: '',
      amount: '١٩٫٩٩',
      suffix: ' ر.س.',
    });
    expect(splitDisplayPrice('   ')).toEqual({ raw: '', prefix: '', amount: '', suffix: '' });
  });

  it('overrides card, CTA, disclosure, and derived metrics with localized StoreKit prices safely', () => {
    const weeklyMonthly: AppBillingProduct = {
      ...baseProduct,
      sku_code: 'starmiro_weekly_cadence_monthly',
      billing_period: 'monthly',
      price_cents: 13800,
      intro_price_cents: 0,
      intro_period: '',
      grant_credits: 300,
      benefits: { ...baseProduct.benefits, tier_code: 'weekly' },
      apple_product_id: 'app.xingjingpai.sub.weekly_cadence.monthly',
    };
    const weeklyYearly: AppBillingProduct = {
      ...weeklyMonthly,
      sku_code: 'starmiro_weekly_cadence_yearly',
      billing_period: 'yearly',
      price_cents: 108800,
      apple_product_id: 'app.xingjingpai.sub.weekly_cadence.yearly',
    };
    const pack90: AppBillingProduct = {
      ...baseProduct,
      sku_code: 'starmiro_pack_90',
      product_type: 'addon_pack',
      billing_period: 'once',
      price_cents: 4800,
      intro_price_cents: 0,
      intro_period: '',
      grant_credits: 90,
      apple_product_id: 'app.xingjingpai.pack.90',
    };
    const introWeekly: AppBillingProduct = {
      ...baseProduct,
      sku_code: 'starmiro_weekly_pro',
      billing_period: 'weekly',
      price_cents: 4800,
      intro_price_cents: 2800,
      intro_period: 'P1W',
      apple_product_id: 'app.xingjingpai.sub.weekly.pro',
    };

    // CNY storefront overrides gateway integer format with Apple's exact formatted price.
    const cnyPrices = indexStoreKitProducts([
      {
        id: 'app.xingjingpai.sub.weekly_cadence.monthly',
        displayPrice: '¥148.00',
        price: 148,
        currencyCode: 'CNY',
      },
      {
        id: 'app.xingjingpai.sub.weekly_cadence.yearly',
        displayPrice: '¥1,188.00',
        price: 1188,
        currencyCode: 'CNY',
      },
      {
        id: 'app.xingjingpai.pack.90',
        displayPrice: '¥50.00',
        price: 50,
        currencyCode: 'CNY',
      },
    ]);
    expect(resolveProductRegularDisplayPrice(weeklyMonthly, cnyPrices)).toBe('¥148.00');
    expect(resolveProductPrimaryButtonLabel(weeklyMonthly, cnyPrices)).toBe('¥148.00');
    expect(formatBillingRenewalDisclosure(weeklyMonthly, cnyPrices)).toContain('¥148.00');
    expect(formatBillingRenewalDisclosure(pack90, cnyPrices)).toContain('¥50.00');
    expect(formatPlanCardFooterLabel(pack90, null, cnyPrices)).toBe('约 ¥0.56/钻');
    expect(formatYearlyMonthlyAverage(weeklyYearly, cnyPrices)).toBe('月均 ¥99');
    expect(formatPlanCardFooterLabel(weeklyYearly, weeklyMonthly, cnyPrices)).toBe(
      '月均 ¥99 省 33%',
    );

    // USD storefront never leaks ¥ into any derived string or button label.
    const usdPrices = indexStoreKitProducts([
      {
        id: 'app.xingjingpai.sub.weekly_cadence.monthly',
        displayPrice: '$19.99',
        price: 19.99,
        currencyCode: 'USD',
      },
      {
        id: 'app.xingjingpai.sub.weekly_cadence.yearly',
        displayPrice: '$159.99',
        price: 159.99,
        currencyCode: 'USD',
      },
      {
        id: 'app.xingjingpai.pack.90',
        displayPrice: '$6.99',
        price: 6.99,
        currencyCode: 'USD',
      },
      {
        id: 'app.xingjingpai.sub.weekly.pro',
        displayPrice: '$7.99',
        price: 7.99,
        currencyCode: 'USD',
      },
    ]);
    expect(resolveProductPrimaryButtonLabel(weeklyMonthly, usdPrices)).toBe('$19.99');
    expect(formatYearlyMonthlyAverage(weeklyYearly, usdPrices)).toBe('月均 $13.3');
    expect(formatWeeklyEquivalentCny(weeklyMonthly, usdPrices)).toBe('折合 $4.6/周');
    expect(formatPlanCardFooterLabel(weeklyYearly, weeklyMonthly, usdPrices)).toBe(
      '月均 $13.3 省 33%',
    );
    expect(formatPlanCardFooterLabel(pack90, null, usdPrices)).toBe('约 $0.08/钻');
    expect(formatBillingRenewalDisclosure(weeklyMonthly, usdPrices)).toContain('$19.99');
    // When StoreKit returns the SKU without introOffer, suppress intro wording everywhere including subLabel.
    expect(resolveProductIntroDisplayPrice(introWeekly, usdPrices)).toBeNull();
    expect(formatPlanCardSubLabel(introWeekly, usdPrices)).toBe('每周 90 星钻');
    expect(resolveProductPrimaryDisplayPrice(introWeekly, usdPrices)).toEqual({
      displayPrice: '$7.99',
      isIntroWeekly: false,
    });
    expect(formatBillingRenewalDisclosure(introWeekly, usdPrices)).not.toContain('¥');
    expect(formatBillingRenewalDisclosure(introWeekly, usdPrices)).toContain('$7.99');

    // Non-P1W or freeTrial StoreKit intro offers (including Swift RawRepresentable descriptions) are not labeled as paid 首周/次周.
    const usdFreeTrial = indexStoreKitProducts([
      {
        id: 'app.xingjingpai.sub.weekly.pro',
        displayPrice: '$7.99',
        price: 7.99,
        currencyCode: 'USD',
        introOffer: { displayPrice: '$0.00', periodValue: 1, periodUnit: 'Week', paymentMode: 'PaymentMode(rawValue: "FreeTrial")' },
      },
    ]);
    expect(resolveProductIntroDisplayPrice(introWeekly, usdFreeTrial)).toBeNull();
    expect(formatPlanCardSubLabel(introWeekly, usdFreeTrial)).toBe('每周 90 星钻');
    expect(usdFreeTrial['app.xingjingpai.sub.weekly.pro']?.intro_payment_mode).toBe('freetrial');

    const usdMonthlyIntro = indexStoreKitProducts([
      {
        id: 'app.xingjingpai.sub.weekly.pro',
        displayPrice: '$7.99',
        price: 7.99,
        currencyCode: 'USD',
        introOffer: { displayPrice: '$3.99', periodValue: 1, periodUnit: 'month', paymentMode: 'payAsYouGo' },
      },
    ]);
    expect(resolveProductIntroDisplayPrice(introWeekly, usdMonthlyIntro)).toBeNull();

    // When StoreKit includes a paid P1W introOffer, prefer StoreKit intro displayPrice everywhere.
    const usdWithIntro = indexStoreKitProducts([
      {
        id: 'app.xingjingpai.sub.weekly.pro',
        displayPrice: '$7.99',
        price: 7.99,
        currencyCode: 'USD',
        introOffer: { displayPrice: '$3.99', periodValue: 1, periodUnit: 'week', paymentMode: 'payAsYouGo' },
      },
    ]);
    expect(resolveProductPrimaryButtonLabel(introWeekly, usdWithIntro)).toBe('$3.99 首周');
    expect(formatPlanCardSubLabel(introWeekly, usdWithIntro)).toBe('首周 90 星钻');
    expect(formatPlanCardFooterLabel(introWeekly, null, usdWithIntro)).toBe('次周 $7.99/周');
    expect(formatBillingRenewalDisclosure(introWeekly, usdWithIntro)).toContain('首周 $3.99');

    // Empty currency_code or partial/mismatched currency hit omits misleading savings percentage.
    const emptyCurrencyPeer = indexStoreKitProducts([
      {
        id: 'app.xingjingpai.sub.weekly_cadence.monthly',
        displayPrice: '¥148.00',
        price: 148,
        currencyCode: '',
      },
      {
        id: 'app.xingjingpai.sub.weekly_cadence.yearly',
        displayPrice: '$159.99',
        price: 159.99,
        currencyCode: 'USD',
      },
    ]);
    expect(formatPlanCardFooterLabel(weeklyYearly, weeklyMonthly, emptyCurrencyPeer)).toBe('月均 $13.3');

    // Partial/mismatched currency hit omits misleading savings percentage.
    const partialUsd = indexStoreKitProducts([
      {
        id: 'app.xingjingpai.sub.weekly_cadence.yearly',
        displayPrice: '$159.99',
        price: 159.99,
        currencyCode: 'USD',
      },
    ]);
    expect(formatPlanCardFooterLabel(weeklyYearly, weeklyMonthly, partialUsd)).toBe('月均 $13.3');

    const eurPrices = indexStoreKitProducts([
      {
        id: 'app.xingjingpai.sub.weekly_cadence.monthly',
        displayPrice: '19,99 €',
        price: 19.99,
        currencyCode: 'EUR',
      },
    ]);
    expect(formatWeeklyEquivalentCny(weeklyMonthly, eurPrices)).toBe('折合 4.6 €/周');
    expect(formatWeeklyEquivalent(weeklyMonthly, usdPrices, 'en', 'USD')).toBe('~$4.6/wk');
    expect(formatWeeklyEquivalent({ ...weeklyMonthly, price_cents: 1999 }, null, 'en', 'USD')).toBe(
      '~$4.6/wk',
    );
  });

  it('wires StarmiroStoreKit.fetchProducts through auth-store, recharge, and paywall without hardcoded yen currency nodes', async () => {
    const [authSrc, rechargeSrc, sheetSrc, paywallSrc] = await Promise.all([
      readRepoSource('src/stores/auth-store.ts'),
      readRepoSource('app/recharge.tsx'),
      readRepoSource('src/components/billing/SubscriptionPaywallSheet.tsx'),
      readRepoSource('src/components/ui/PaywallModal.tsx'),
    ]);

    expect(authSrc).toContain('StarmiroStoreKit.fetchProducts');
    expect(authSrc).toContain('syncStoreKitPrices');
    expect(authSrc).toContain('storeKitPrices');
    expect(paywallSrc).toContain('formatWeeklyEquivalent(');
    expect(paywallSrc).not.toContain('formatWeeklyEquivalentCny');
    expect(authSrc).toContain('lastSyncedStoreKitKey');
    const syncStart = authSrc.indexOf('async syncStoreKitPrices(');
    const syncSlice = authSrc.slice(syncStart, syncStart + 1800);
    expect(syncSlice).not.toContain('authStateEpoch');
    expect(syncSlice).toContain(
      "set({ storeKitPrices: indexed, storeKitPricesStatus: 'ready', storeKitPricesError: null });",
    );

    expect(rechargeSrc).toContain('syncStoreKitPrices');
    expect(rechargeSrc).toContain('productIdsKey');
    expect(rechargeSrc).toContain('storePrices={effectiveStorePrices}');
    expect(rechargeSrc).toContain('resolveProductPrimaryButtonLabel');
    expect(rechargeSrc).toMatch(/void refreshProfile\(\);\s*\}\s*\},\s*\[focused, dataMode, isGuest, refreshProfile\]\);/);

    expect(sheetSrc).toContain('splitDisplayPrice');
    expect(sheetSrc).toContain('resolveProductPrimaryDisplayPrice');
    expect(sheetSrc).toContain(
      'formatPlanCardSubLabel(product, storePrices, locale, fallbackCurrency)',
    );
    expect(sheetSrc).not.toContain('formatCnyFromCents');
    expect(sheetSrc).not.toContain('.replace(/^¥/');
    expect(sheetSrc).not.toMatch(/>\s*¥\s*</);

    expect(paywallSrc).toContain('syncStoreKitPrices');
    expect(paywallSrc).toContain('productIdsKey');
    expect(paywallSrc).toContain('effectiveStorePrices');
    expect(paywallSrc).toContain('formatYearlyMonthlyAverage');
    expect(paywallSrc).not.toContain('formatCnyFromCents');
  });

  it('recovers StoreKit amounts >= 1000 when runtime truncates price at thousands separator', async () => {
    const weeklyMonthly: AppBillingProduct = {
      ...baseProduct,
      sku_code: 'starmiro_weekly_cadence_monthly',
      billing_period: 'monthly',
      price_cents: 13800,
      intro_price_cents: 0,
      intro_period: '',
      grant_credits: 300,
      benefits: { ...baseProduct.benefits, tier_code: 'weekly' },
      apple_product_id: 'app.xingjingpai.sub.weekly_cadence.monthly',
    };
    const weeklyYearly: AppBillingProduct = {
      ...weeklyMonthly,
      sku_code: 'starmiro_weekly_cadence_yearly',
      billing_period: 'yearly',
      price_cents: 108800,
      apple_product_id: 'app.xingjingpai.sub.weekly_cadence.yearly',
    };
    const dailyMonthly: AppBillingProduct = {
      ...weeklyMonthly,
      sku_code: 'starmiro_daily_cadence_monthly',
      price_cents: 24800,
      grant_credits: 600,
      benefits: { ...baseProduct.benefits, tier_code: 'daily' },
      apple_product_id: 'app.xingjingpai.sub.daily_cadence.monthly',
    };
    const dailyYearly: AppBillingProduct = {
      ...dailyMonthly,
      sku_code: 'starmiro_daily_cadence_yearly',
      billing_period: 'yearly',
      price_cents: 198800,
      apple_product_id: 'app.xingjingpai.sub.daily_cadence.yearly',
    };

    const truncatedPrices = indexStoreKitProducts([
      {
        id: 'app.xingjingpai.sub.weekly_cadence.monthly',
        displayPrice: '¥138.00',
        price: 138,
        currencyCode: 'CNY',
      },
      {
        id: 'app.xingjingpai.sub.weekly_cadence.yearly',
        displayPrice: '¥1,088.00',
        price: 1,
        currencyCode: 'CNY',
      },
      {
        id: 'app.xingjingpai.sub.daily_cadence.monthly',
        displayPrice: '¥248.00',
        price: 248,
        currencyCode: 'CNY',
      },
      {
        id: 'app.xingjingpai.sub.daily_cadence.yearly',
        displayPrice: '¥1,988.00',
        price: 1,
        currencyCode: 'CNY',
      },
    ]);

    expect(truncatedPrices['app.xingjingpai.sub.weekly_cadence.yearly']?.price).toBe(1088);
    expect(truncatedPrices['app.xingjingpai.sub.daily_cadence.yearly']?.price).toBe(1988);
    expect(formatYearlyMonthlyAverage(weeklyYearly, truncatedPrices)).toBe('月均 ¥90.7');
    expect(formatPlanCardFooterLabel(weeklyYearly, weeklyMonthly, truncatedPrices)).toBe(
      '月均 ¥90.7 省 34%',
    );
    expect(formatYearlyMonthlyAverage(dailyYearly, truncatedPrices)).toBe('月均 ¥165.7');
    expect(formatPlanCardFooterLabel(dailyYearly, dailyMonthly, truncatedPrices)).toBe(
      '月均 ¥165.7 省 33%',
    );

    expect(parseLocalizedDisplayPriceAmount('1.088,00 €', 'EUR', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('₹1,08,800.00', 'INR', 1)).toBe(108800);
    expect(parseLocalizedDisplayPriceAmount("CHF 1'088.00", 'CHF', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('CHF 1’088.-', 'CHF', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('1\u00A0088,00 €', 'EUR', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('1\u202F088,00 €', 'EUR', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('١٬٠٨٨٫٠٠ ر.س.', 'SAR', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('۱٬۰۸۸٫۰۰', 'IRR', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('\u2066١٬٠٨٨٫٠٠ د.ك.\u2069', 'KWD', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('\u200E¥1,088.00\u200F', 'CNY', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('¥1,088', 'JPY', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('¥1,000', 'JPY', 1)).toBe(1000);
    expect(parseLocalizedDisplayPriceAmount('₩1,088,000', 'KRW', 1)).toBe(1088000);
    expect(parseLocalizedDisplayPriceAmount('0,500 €', 'EUR', 0.5)).toBe(0.5);

    expect(parseLocalizedDisplayPriceAmount('KWD 1.500', 'KWD', 1.5)).toBe(1.5);
    expect(parseLocalizedDisplayPriceAmount('KWD 1.000', 'KWD', 1)).toBe(1);
    expect(parseLocalizedDisplayPriceAmount('KWD 1,088.000', 'KWD', 1)).toBe(1088);
    expect(parseLocalizedDisplayPriceAmount('KWD 1.500', 'KWD', 1)).toBeNull();
    expect(parseLocalizedDisplayPriceAmount('KWD 1.500', 'KWD')).toBeNull();
    expect(parseLocalizedDisplayPriceAmount('KWD 1,088', 'KWD', 1)).toBeNull();
    expect(parseLocalizedDisplayPriceAmount('$0.500', 'USD', 0.5)).toBe(0.5);
    expect(parseLocalizedDisplayPriceAmount('¥138.00', 'CNY', 138)).toBe(138);
    expect(parseLocalizedDisplayPriceAmount('¥0.00', 'CNY', 0)).toBe(0);

    for (const invalid of [
      '-¥1,088.00',
      '-$10.00',
      '¥-10.00',
      '−10.00',
      '10.00-',
      '',
      '   ',
      'NaN',
      '1.2.3',
      '1,234.56.78',
      '1,.234',
      '1,2345',
      '0,500,000',
      '0001,234',
      '₹1,234,56,789.00',
      '¥0,500',
    ]) {
      expect(parseLocalizedDisplayPriceAmount(invalid, 'CNY', 1)).toBeNull();
    }
    expect(parseLocalizedDisplayPriceAmount('¥0,500', 'CNY', 0)).toBeNull();
    expect(parseLocalizedDisplayPriceAmount('¥0,500', 'CNY')).toBeNull();

    const guardedPrices = indexStoreKitProducts([
      { id: 'neg.test', displayPrice: '-¥1,088.00', price: 1, currencyCode: 'CNY' },
      { id: 'kwd.ambig', displayPrice: 'KWD 1.500', price: 1, currencyCode: 'KWD' },
      { id: 'kwd.int', displayPrice: 'KWD 1,088', price: 1, currencyCode: 'KWD' },
    ]);
    expect(guardedPrices['neg.test']?.price).toBe(1);
    expect(guardedPrices['kwd.ambig']?.price).toBe(1);
    expect(guardedPrices['kwd.int']?.price).toBe(1);

    const swiftSrc = await readRepoSource('modules/starmiro-storekit/ios/StarmiroStoreKitModule.swift');
    expect(swiftSrc).toContain('product.type.rawValue');
    expect(swiftSrc).not.toContain('String(describing: product.type)');
  });

  it('formats USD/CNY money, English renewal disclosures, benefit grids, plan labels, and restore feedback', () => {
    expect(formatMoneyFromCents(1999, 'USD')).toBe('$19.99');
    expect(formatMoneyFromCents(500, 'USD')).toBe('$5');
    expect(formatMoneyFromCents(4800, 'CNY')).toBe('¥48');
    expect(formatMoneyFromCents(4850, 'CNY')).toBe('¥48.5');

    const usdMonthly: AppBillingProduct = {
      ...baseProduct,
      sku_code: 'starmiro_weekly_cadence_monthly',
      billing_period: 'monthly',
      title: 'Creator Monthly',
      currency: 'USD',
      price_cents: 1999,
      intro_price_cents: 0,
      intro_period: '',
      grant_credits: 300,
      benefits: { ...baseProduct.benefits, tier_code: 'weekly' },
      apple_product_id: 'com.starmiro.app.sub.weekly_cadence.monthly',
    };
    const usdYearly: AppBillingProduct = {
      ...usdMonthly,
      sku_code: 'starmiro_weekly_cadence_yearly',
      billing_period: 'yearly',
      title: 'Creator Yearly',
      price_cents: 14999,
      apple_product_id: 'com.starmiro.app.sub.weekly_cadence.yearly',
    };

    const disclosureEn = formatBillingRenewalDisclosure(usdMonthly, null, 'en', 'USD');
    expect(disclosureEn).toContain('$19.99');
    expect(disclosureEn).toContain('renews automatically');
    expect(disclosureEn).not.toMatch(/[\u4e00-\u9fff]/);
    expect(disclosureEn).not.toContain('·');

    expect(formatPlanCardTitle(usdMonthly, 'en')).toBe('Creator Monthly');
    expect(formatPlanCardSubLabel(usdMonthly, null, 'en', 'USD')).not.toMatch(/[\u4e00-\u9fff]/);
    expect(formatPlanCardFooterLabel(usdYearly, usdMonthly, null, 'en', 'USD')).not.toMatch(
      /[\u4e00-\u9fff]/,
    );

    const gridEn = buildSubscriptionBenefitGrid(usdMonthly, 'en');
    expect(gridEn.length).toBeGreaterThan(0);
    for (const item of gridEn) {
      expect(item.title).not.toMatch(/[\u4e00-\u9fff]/);
      expect(item.value).not.toMatch(/[\u4e00-\u9fff]/);
    }

    expect(
      formatRestorePurchasesFeedback({ restored_count: 1, replayed_count: 0, failed_count: 0 }, 'en'),
    ).toMatchObject({ ok: true, tone: 'success' });
    expect(
      formatRestorePurchasesFeedback({ restored_count: 0, replayed_count: 0, failed_count: 0 }, 'en'),
    ).toMatchObject({ ok: true, tone: 'info' });
  });

  it('prevents currency mixing when StoreKit returns only a partial non-fallback storefront response', async () => {
    const partialCnyPrices = indexStoreKitProducts([
      {
        id: 'com.starmiro.app.sub.weekly_cadence.weekly',
        displayPrice: '¥38.00',
        price: 38,
        currencyCode: 'CNY',
      },
    ]);
    const res = resolveConsistentStorePrices(GLOBAL_SUBSCRIPTION_PLANS, partialCnyPrices, 'USD');
    expect(res.storefrontCurrency).toBe('CNY');
    expect(res.unpricedProductSkus.has('starmiro_weekly_cadence_weekly')).toBe(false);
    expect(res.unpricedProductSkus.has('starmiro_weekly_cadence_monthly')).toBe(true);
    expect(res.unpricedProductSkus.has('starmiro_weekly_cadence_yearly')).toBe(true);
    expect(res.unpricedProductSkus.has('starmiro_daily_cadence_monthly')).toBe(true);
    expect(res.unpricedProductSkus.has('starmiro_daily_cadence_yearly')).toBe(true);

    // Cross-tab storefront detection: pack SKU in CNY prevents USD fallback on Subscriptions tab.
    const packOnlyCny = indexStoreKitProducts([
      {
        id: GLOBAL_ADDON_PACK_PRODUCTS[0]!.apple_product_id!,
        displayPrice: '¥48.00',
        price: 48,
        currencyCode: 'CNY',
      },
    ]);
    const crossTab = resolveConsistentStorePrices(
      [...GLOBAL_SUBSCRIPTION_PLANS, ...GLOBAL_ADDON_PACK_PRODUCTS],
      packOnlyCny,
      'USD',
    );
    expect(crossTab.storefrontCurrency).toBe('CNY');
    expect(crossTab.unpricedProductSkus.has('starmiro_pack_50')).toBe(false);
    expect(crossTab.unpricedProductSkus.has('starmiro_weekly_cadence_monthly')).toBe(true);

    // Partial EUR storefront response against USD fallback also marks missing SKUs unpriced.
    const partialEur = indexStoreKitProducts([
      {
        id: 'com.starmiro.app.sub.weekly_cadence.weekly',
        displayPrice: '4,99 €',
        price: 4.99,
        currencyCode: 'EUR',
      },
    ]);
    const eurRes = resolveConsistentStorePrices(GLOBAL_SUBSCRIPTION_PLANS, partialEur, 'USD');
    expect(eurRes.storefrontCurrency).toBe('EUR');
    expect(eurRes.unpricedProductSkus.has('starmiro_weekly_cadence_monthly')).toBe(true);

    // Full CNY response leaves zero unpriced SKUs.
    const fullCny = indexStoreKitProducts(
      GLOBAL_SUBSCRIPTION_PLANS.map((p) => ({
        id: p.apple_product_id!,
        displayPrice: '¥38.00',
        price: 38,
        currencyCode: 'CNY',
      })),
    );
    expect(resolveConsistentStorePrices(GLOBAL_SUBSCRIPTION_PLANS, fullCny, 'USD').unpricedProductSkus.size).toBe(0);

    // Same-currency partial response or missing/null store prices do not suppress fallback pricing.
    const partialUsd = indexStoreKitProducts([
      {
        id: 'com.starmiro.app.sub.weekly_cadence.weekly',
        displayPrice: '$4.99',
        price: 4.99,
        currencyCode: 'USD',
      },
    ]);
    expect(resolveConsistentStorePrices(GLOBAL_SUBSCRIPTION_PLANS, partialUsd, 'USD').unpricedProductSkus.size).toBe(0);
    expect(resolveConsistentStorePrices(GLOBAL_SUBSCRIPTION_PLANS, null, 'USD').unpricedProductSkus.size).toBe(0);
    expect(resolveConsistentStorePrices(GLOBAL_SUBSCRIPTION_PLANS, {}, 'USD').unpricedProductSkus.size).toBe(0);

    const [sheetSrc, rechargeSrc, paywallSrc] = await Promise.all([
      readRepoSource('src/components/billing/SubscriptionPaywallSheet.tsx'),
      readRepoSource('app/recharge.tsx'),
      readRepoSource('src/components/ui/PaywallModal.tsx'),
    ]);
    expect(sheetSrc).toContain('resolveConsistentStorePrices(');
    expect(rechargeSrc).toContain('resolveConsistentStorePrices(');
    expect(paywallSrc).toContain('resolveConsistentStorePrices(');
  });

  it('configures Global v2 USD catalog with auto-renew weekly intro offer, Studio tier, and premium add-on packs', () => {
    expect(GLOBAL_APP_BILLING_CATALOG.allow_gateway_wallet_fallback).toBe(false);
    expect(hasAutoRenewWeeklyCreatorTier(GLOBAL_SUBSCRIPTION_PLANS)).toBe(true);
    expect(shouldUseTierSplitBillingTabs(GLOBAL_SUBSCRIPTION_PLANS, baseMe)).toBe(true);
    expect(hasAutoRenewWeeklyCreatorTier(DEFAULT_APP_BILLING_CATALOG.subscriptions)).toBe(false);
    expect(shouldUseTierSplitBillingTabs(DEFAULT_APP_BILLING_CATALOG.subscriptions, baseMe)).toBe(false);
    expect(shouldUseTierSplitBillingTabs([baseProduct], baseMe)).toBe(false);

    // Every Global SKU preserves raw quota parity (50,000 quota per Gem) and USD currency.
    for (const item of [...GLOBAL_SUBSCRIPTION_PLANS, ...GLOBAL_ADDON_PACK_PRODUCTS]) {
      expect(item.currency).toBe('USD');
      expect(item.apple_product_id).toMatch(/^com\.starmiro\.app\./);
      expect(item.grant_quota).toBe(item.grant_credits * 50_000);
      expect(item.title).not.toMatch(/[\u4e00-\u9fff·✦]/);
      expect(item.subtitle).not.toMatch(/[\u4e00-\u9fff·✦]/);
    }

    const bySku = new Map(
      [...GLOBAL_SUBSCRIPTION_PLANS, ...GLOBAL_ADDON_PACK_PRODUCTS].map((p) => [p.sku_code, p]),
    );
    expect(bySku.get('starmiro_weekly_cadence_yearly')).toMatchObject({
      price_cents: 9999,
      grant_credits: 200,
      billing_period: 'yearly',
      allowance_reset_interval: 'monthly',
      apple_product_id: 'com.starmiro.app.sub.weekly_cadence.yearly',
    });
    expect(bySku.get('starmiro_weekly_cadence_weekly')).toMatchObject({
      price_cents: 999,
      intro_price_cents: 499,
      intro_period: 'P1W',
      grant_credits: 80,
      billing_period: 'weekly',
      apple_product_id: 'com.starmiro.app.sub.weekly_cadence.weekly',
    });
    expect(bySku.get('starmiro_weekly_cadence_monthly')).toMatchObject({
      price_cents: 1999,
      grant_credits: 200,
      billing_period: 'monthly',
      apple_product_id: 'com.starmiro.app.sub.weekly_cadence.monthly',
    });
    expect(bySku.get('starmiro_daily_cadence_monthly')).toMatchObject({
      price_cents: 3499,
      grant_credits: 450,
      billing_period: 'monthly',
      apple_product_id: 'com.starmiro.app.sub.daily_cadence.monthly',
    });
    expect(bySku.get('starmiro_daily_cadence_yearly')).toMatchObject({
      price_cents: 23999,
      grant_credits: 450,
      billing_period: 'yearly',
      allowance_reset_interval: 'monthly',
      apple_product_id: 'com.starmiro.app.sub.daily_cadence.yearly',
    });
    expect(bySku.get('starmiro_pack_50')).toMatchObject({
      price_cents: 499,
      grant_credits: 50,
      apple_product_id: 'com.starmiro.app.pack.50',
    });
    expect(bySku.get('starmiro_pack_160')).toMatchObject({
      price_cents: 1499,
      grant_credits: 160,
      apple_product_id: 'com.starmiro.app.pack.160',
    });
    expect(bySku.get('starmiro_pack_480')).toMatchObject({
      price_cents: 3999,
      grant_credits: 480,
      apple_product_id: 'com.starmiro.app.pack.480',
    });

    // Global add-on pack per-gem pricing stays strictly above subscriptions (no cannibalization).
    expect(estimateFastRemakeVideosFromCredits(50)).toBe(3);
    expect(estimateFastRemakeVideosFromCredits(80)).toBe(6);
    expect(estimateFastRemakeVideosFromCredits(160)).toBe(12);
    expect(estimateFastRemakeVideosFromCredits(200)).toBe(15);
    expect(estimateFastRemakeVideosFromCredits(450)).toBe(34);
    expect(estimateFastRemakeVideosFromCredits(480)).toBe(36);
    expect(estimateFastRemakeVideosFromCredits(0)).toBe(0);
    expect(estimateFastRemakeVideosFromCredits(-10)).toBe(0);

    // Global partition order anchors Creator as Yearly -> Weekly -> Monthly and Studio as Monthly -> Yearly.
    const part = partitionSubscriptionCatalog(GLOBAL_SUBSCRIPTION_PLANS, baseMe);
    expect(part.starterPass).toBeNull();
    expect(part.tiers.map((t) => t.id)).toEqual(['weekly', 'daily']);
    expect(part.tiers[0]?.plans.map((p) => p.sku_code)).toEqual([
      'starmiro_weekly_cadence_yearly',
      'starmiro_weekly_cadence_weekly',
      'starmiro_weekly_cadence_monthly',
    ]);
    expect(part.tiers[1]?.plans.map((p) => p.sku_code)).toEqual([
      'starmiro_daily_cadence_monthly',
      'starmiro_daily_cadence_yearly',
    ]);

    // CN partition order remains Monthly -> Yearly with starter pass intact.
    const cnPart = partitionSubscriptionCatalog(DEFAULT_APP_BILLING_CATALOG.subscriptions, baseMe);
    expect(cnPart.starterPass?.sku_code).toBe('starmiro_new_user_weekly');
    expect(cnPart.tiers[0]?.plans.map((p) => p.sku_code)).toEqual([
      'starmiro_weekly_cadence_monthly',
      'starmiro_weekly_cadence_yearly',
    ]);

    // Recommendation & 2-card quick paywall upgrade funnel for Global users.
    expect(selectRecommendedPlanSku(GLOBAL_SUBSCRIPTION_PLANS, null, baseMe)).toBe(
      'starmiro_weekly_cadence_yearly',
    );
    expect(
      selectRecommendedPlanSku(GLOBAL_SUBSCRIPTION_PLANS, 'starmiro_weekly_cadence_weekly', baseMe),
    ).toBe('starmiro_weekly_cadence_yearly');
    expect(
      selectRecommendedPlanSku(GLOBAL_SUBSCRIPTION_PLANS, 'starmiro_weekly_cadence_yearly', baseMe),
    ).toBe('starmiro_daily_cadence_monthly');
    expect(selectQuickPaywallPlans(GLOBAL_SUBSCRIPTION_PLANS, baseMe).map((p) => p.sku_code)).toEqual([
      'starmiro_weekly_cadence_yearly',
      'starmiro_weekly_cadence_weekly',
    ]);
    expect(
      selectQuickPaywallPlans(
        GLOBAL_SUBSCRIPTION_PLANS,
        baseMe,
        'starmiro_weekly_cadence_weekly',
      ).map((p) => p.sku_code),
    ).toEqual(['starmiro_weekly_cadence_yearly', 'starmiro_daily_cadence_monthly']);
    expect(
      selectQuickPaywallPlans(
        GLOBAL_SUBSCRIPTION_PLANS,
        baseMe,
        'starmiro_daily_cadence_yearly',
      ),
    ).toEqual([]);

    const creatorYearly = bySku.get('starmiro_weekly_cadence_yearly')!;
    const creatorWeekly = bySku.get('starmiro_weekly_cadence_weekly')!;
    const creatorMonthly = bySku.get('starmiro_weekly_cadence_monthly')!;
    const studioMonthly = bySku.get('starmiro_daily_cadence_monthly')!;
    const studioYearly = bySku.get('starmiro_daily_cadence_yearly')!;
    const pack50 = bySku.get('starmiro_pack_50')!;
    const pack160 = bySku.get('starmiro_pack_160')!;
    const pack480 = bySku.get('starmiro_pack_480')!;

    expect(formatPlanCardTitle(creatorYearly, 'en', true)).toBe('Yearly');
    expect(formatPlanCardTitle(creatorWeekly, 'en', true)).toBe('Weekly');
    expect(formatPlanCardTitle(creatorMonthly, 'en', true)).toBe('Monthly');
    expect(formatPlanCardTitle(creatorYearly, 'en')).toBe('Creator Yearly');
    expect(formatPlanCardTitle(creatorWeekly, 'en')).toBe('Creator Weekly');
    expect(formatPlanCardTitle(creatorMonthly, 'en')).toBe('Creator Monthly');
    expect(formatPlanCardTitle(creatorWeekly, 'zh-CN')).toBe('周更包周');
    expect(formatPlanCardTitle(creatorWeekly, 'zh-CN', true)).toBe('包周');

    expect(formatPlanCardFooterLabel(creatorYearly, creatorMonthly, null, 'en', 'USD')).toBe(
      '$8.3/mo Save 58%',
    );
    expect(formatPlanCardFooterLabel(studioYearly, studioMonthly, null, 'en', 'USD')).toBe(
      '$20/mo Save 43%',
    );
    expect(formatPlanCardFooterLabel(creatorWeekly, null, null, 'en', 'USD')).toBe('Then $9.99/wk');
    expect(formatPlanCardFooterLabel(pack50, null, null, 'en', 'USD')).toBe('$0.10/gem');
    expect(formatPlanCardFooterLabel(pack160, null, null, 'en', 'USD')).toBe('$0.09/gem');
    expect(formatPlanCardFooterLabel(pack480, null, null, 'en', 'USD')).toBe('$0.08/gem');
    expect(formatYearlyMonthlyAverage(studioYearly, null, 'en', 'USD')).toBe('$20/mo avg');
    expect(formatProductPrimaryLabelCheck(creatorWeekly)).toBe('$4.99 1st wk');

    const weeklyDisclosure = formatBillingRenewalDisclosure(creatorWeekly, null, 'en', 'USD');
    expect(weeklyDisclosure).toContain('$4.99');
    expect(weeklyDisclosure).toContain('$9.99/week');
    expect(weeklyDisclosure).not.toMatch(/[\u4e00-\u9fff·✦]/);

    // Returning Global users whose StoreKit SKU omits introOffer see clean non-rounded weekly footer.
    const returningStorePrices = indexStoreKitProducts([
      {
        id: 'com.starmiro.app.sub.weekly_cadence.weekly',
        displayPrice: '$9.99',
        price: 9.99,
        currencyCode: 'USD',
      },
      {
        id: 'com.starmiro.app.sub.weekly_cadence.yearly',
        displayPrice: '€109.99',
        price: 109.99,
        currencyCode: 'EUR',
      },
      {
        id: 'com.starmiro.app.sub.weekly_cadence.monthly',
        displayPrice: '€21.99',
        price: 21.99,
        currencyCode: 'EUR',
      },
    ]);
    expect(formatPlanCardFooterLabel(creatorWeekly, null, returningStorePrices, 'en', 'USD')).toBe(
      'Billed weekly',
    );
    expect(formatPlanCardSubLabel(creatorWeekly, returningStorePrices, 'en', 'USD')).toBe(
      '80 Gems/wk',
    );
    expect(resolveProductPrimaryButtonLabel(creatorWeekly, returningStorePrices, 'en', 'USD')).toBe(
      '$9.99',
    );
    expect(
      formatPlanCardFooterLabel(creatorYearly, creatorMonthly, returningStorePrices, 'en', 'USD'),
    ).toBe('€9.2/mo Save 58%');

    const introStorePrices = indexStoreKitProducts([
      {
        id: 'com.starmiro.app.sub.weekly_cadence.weekly',
        displayPrice: '£8.99',
        price: 8.99,
        currencyCode: 'GBP',
        introOffer: {
          displayPrice: '£4.49',
          periodValue: 1,
          periodUnit: 'week',
          paymentMode: 'payAsYouGo',
        },
      },
    ]);
    expect(resolveProductPrimaryButtonLabel(creatorWeekly, introStorePrices, 'en', 'USD')).toBe(
      '£4.49 1st wk',
    );
    expect(formatPlanCardFooterLabel(creatorWeekly, null, introStorePrices, 'en', 'USD')).toBe(
      'Then £8.99/wk',
    );
  });
});

function formatProductPrimaryLabelCheck(product: AppBillingProduct): string {
  return resolveProductPrimaryButtonLabel(product, null, 'en', 'USD');
}
