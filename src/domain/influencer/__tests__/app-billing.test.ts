import { describe, expect, it } from 'bun:test';
import {
  buildSubscriptionBenefitGrid,
  canUseFreeOnboardingMultiview,
  formatBillingRenewalDisclosure,
  formatCnyFromCents,
  formatPlanCardFooterLabel,
  formatPlanCardSubLabel,
  formatRestorePurchasesFeedback,
  formatWeeklyEquivalentCny,
  resolveEffectiveCredits,
  selectRecommendedPlanSku,
  selectRestoreTransactionIdsToFinish,
  shouldPromptFreeOnboardingMultiview,
  shouldShowDailyFreeStylingBadge,
  shouldShowUnlimitedImageUpscaleBadge,
  type AppBillingMe,
  type AppBillingProduct,
} from '../app-billing';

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
});
