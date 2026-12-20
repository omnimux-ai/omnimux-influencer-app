export interface AppProductBenefits {
  daily_free_styling_1k: number;
  unlimited_image_upscale: boolean;
  image_upscale_daily_soft_cap: number;
  quarterly_free_multiview: number;
  max_identities: number;
  priority_queue: boolean;
}

export type AppBillingProductType = 'subscription' | 'addon_pack';
export type AppBillingPeriod = 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'once';

export interface AppBillingProduct {
  id: number;
  sku_code: string;
  product_type: AppBillingProductType;
  billing_period: AppBillingPeriod;
  title: string;
  subtitle: string;
  currency: string;
  price_cents: number;
  intro_price_cents: number;
  intro_period: string;
  grant_quota: number;
  grant_credits: number;
  allowance_reset_interval: 'weekly' | 'monthly' | 'none';
  benefits: AppProductBenefits;
  apple_product_id?: string;
  wechat_product_code?: string;
  status: 'active' | 'inactive' | 'archived';
  sort_order: number;
  version: number;
}

export interface AppBillingCatalog {
  enabled: boolean;
  allow_gateway_wallet_fallback: boolean;
  subscriptions: AppBillingProduct[];
  addon_packs: AppBillingProduct[];
}

export interface AppBillingBalances {
  subscription_quota: number;
  subscription_credits: number;
  subscription_resets_at: number;
  permanent_quota: number;
  permanent_credits: number;
  gateway_wallet_quota: number;
  gateway_wallet_credits: number;
  total_available_quota: number;
  total_available_credits: number;
}

export interface AppBillingSubscription {
  id: number;
  sku_code: string;
  provider: string;
  status: 'active' | 'in_grace' | 'billing_retry' | 'expired' | 'revoked';
  auto_renew: boolean;
  is_intro_offer: boolean;
  current_period_start: number;
  current_period_end: number;
  allowance_total: number;
  allowance_used: number;
  allowance_remaining: number;
  allowance_credits: number;
  next_allowance_reset_at: number;
  benefits: AppProductBenefits;
}

export interface AppBillingOnboardingState {
  free_multiview_2k_available: boolean;
  status: 'eligible' | 'reserved' | 'consumed';
}

export interface AppBillingBenefitsUsage {
  daily_styling_1k_used: number;
  daily_styling_1k_limit: number;
  daily_styling_1k_remaining: number;
  unlimited_image_upscale: boolean;
  image_upscale_daily_used: number;
  image_upscale_daily_soft_cap: number;
  quarterly_2k_multiview_remaining: number;
}

export interface AppBillingMe {
  enabled: boolean;
  app_account_token: string;
  allow_gateway_wallet_fallback: boolean;
  balances: AppBillingBalances;
  subscription: AppBillingSubscription | null;
  onboarding: AppBillingOnboardingState;
  benefits: AppBillingBenefitsUsage;
}

export interface AppBillingOrder {
  id: number;
  order_no: string;
  sku_code: string;
  provider: string;
  amount_cents: number;
  currency: string;
  granted_quota: number;
  status: string;
  created_at: number;
  fulfilled_at: number;
  refunded_at: number;
}

export interface AppBillingRestoreResult {
  restored_count: number;
  replayed_count: number;
  failed_count: number;
  verified_transaction_ids?: string[];
  billing: AppBillingMe;
}

export interface RestorePurchasesFeedback {
  message: string;
  tone: 'success' | 'info' | 'error';
  ok: boolean;
}

/**
 * Selects only server-verified transaction IDs to finish in StoreKit 2.
 * When connected to a legacy Gateway that omits `verified_transaction_ids`,
 * fails closed (returns []) unless zero failures occurred and the synced count
 * covers every submitted unique transaction ID.
 */
export function selectRestoreTransactionIdsToFinish(
  items: readonly { transactionId: string }[],
  result: Pick<
    AppBillingRestoreResult,
    'restored_count' | 'replayed_count' | 'failed_count' | 'verified_transaction_ids'
  >,
): string[] {
  const uniqueItemIds: string[] = [];
  const seenItemIds = new Set<string>();
  for (const item of items) {
    const id = item.transactionId.trim();
    if (!id || seenItemIds.has(id)) continue;
    seenItemIds.add(id);
    uniqueItemIds.push(id);
  }
  if (uniqueItemIds.length === 0) {
    return [];
  }
  if (Array.isArray(result.verified_transaction_ids)) {
    const verifiedSet = new Set(
      result.verified_transaction_ids
        .filter((id): id is string => typeof id === 'string')
        .map((id) => id.trim())
        .filter(Boolean),
    );
    return uniqueItemIds.filter((id) => verifiedSet.has(id));
  }
  const synced = Math.max(0, result.restored_count) + Math.max(0, result.replayed_count);
  const failed = Math.max(0, result.failed_count);
  if (failed === 0 && synced >= uniqueItemIds.length) {
    return uniqueItemIds;
  }
  return [];
}

export function formatRestorePurchasesFeedback(
  result: Pick<AppBillingRestoreResult, 'restored_count' | 'replayed_count' | 'failed_count'>,
): RestorePurchasesFeedback {
  if (
    !Number.isFinite(result.restored_count) ||
    !Number.isFinite(result.replayed_count) ||
    !Number.isFinite(result.failed_count)
  ) {
    return {
      message: '购买记录同步结果异常，请稍后重试',
      tone: 'error',
      ok: false,
    };
  }
  const synced = Math.max(0, result.restored_count) + Math.max(0, result.replayed_count);
  const failed = Math.max(0, result.failed_count);
  if (failed > 0 && synced > 0) {
    return {
      message: `已同步 ${synced} 笔购买记录，另有 ${failed} 笔核验失败，请稍后重试`,
      tone: 'error',
      ok: false,
    };
  }
  if (failed > 0) {
    return {
      message: `${failed} 笔购买记录核验失败，请稍后重试`,
      tone: 'error',
      ok: false,
    };
  }
  if (synced === 0) {
    return {
      message: '未发现可恢复的购买记录',
      tone: 'info',
      ok: true,
    };
  }
  return {
    message: `已同步 ${synced} 笔购买记录`,
    tone: 'success',
    ok: true,
  };
}

export function formatCnyFromCents(cents: number): string {
  const safe = Math.max(0, Math.round(cents));
  const yuan = safe / 100;
  return Number.isInteger(yuan) ? `¥${yuan}` : `¥${yuan.toFixed(1)}`;
}

export function resolveEffectiveCredits(
  me: AppBillingMe | null,
  fallbackGatewayCredits: number,
): number {
  if (me?.enabled) {
    return me.balances.total_available_credits;
  }
  return fallbackGatewayCredits;
}

export function canUseFreeOnboardingMultiview(
  me: AppBillingMe | null,
  params: {
    modelId: string;
    modelVersion?: string;
    resolution: string;
    viewMode: string;
  },
): boolean {
  if (!me?.enabled || !me.onboarding.free_multiview_2k_available) {
    return false;
  }
  const version = (params.modelVersion || 'flare').toLowerCase();
  const isMultiviewMode =
    params.viewMode === 'turnaround_3' || params.viewMode === 'multiview_8';
  return (
    params.modelId === 'gpt-image-2.6' &&
    version === 'flare' &&
    params.resolution.toUpperCase() === '2K' &&
    isMultiviewMode
  );
}

export function shouldShowDailyFreeStylingBadge(
  me: AppBillingMe | null,
  params: { modelId: string; resolution: string },
): { free: boolean; remaining: number; limit: number } {
  const limit = me?.benefits.daily_styling_1k_limit ?? 0;
  const remaining = me?.benefits.daily_styling_1k_remaining ?? 0;
  const eligibleModel =
    params.modelId === 'gpt-image-2.6' && params.resolution.toUpperCase() === '1K';
  if (!me?.enabled || !eligibleModel || limit <= 0 || remaining <= 0) {
    return { free: false, remaining, limit };
  }
  return { free: true, remaining, limit };
}

export function shouldShowUnlimitedImageUpscaleBadge(
  me: AppBillingMe | null,
  modelId: string,
): boolean {
  if (!me?.enabled || modelId !== 'volc-image-upscale') {
    return false;
  }
  if (!me.benefits.unlimited_image_upscale) {
    return false;
  }
  const cap = me.benefits.image_upscale_daily_soft_cap;
  return cap <= 0 || me.benefits.image_upscale_daily_used < cap;
}

export function formatWeeklyEquivalentCny(product: AppBillingProduct): string {
  const weeks =
    product.billing_period === 'yearly'
      ? 52
      : product.billing_period === 'quarterly'
        ? 13
        : product.billing_period === 'monthly'
          ? 4.33
          : 1;
  const weeklyCny = product.price_cents / 100 / weeks;
  return `折合 ¥${weeklyCny.toFixed(1)}/周`;
}

export function formatBillingRenewalDisclosure(product: AppBillingProduct): string {
  const full = formatCnyFromCents(product.price_cents);
  if (product.product_type === 'addon_pack') {
    return `一次性支付 ${full} 购买 ${product.grant_credits} 星钻，永久有效，不会自动续费。`;
  }
  const periodLabel =
    product.billing_period === 'weekly'
      ? '每周'
      : product.billing_period === 'quarterly'
        ? '每季'
        : product.billing_period === 'yearly'
          ? '每年'
          : '每月';
  if (product.intro_price_cents > 0 && product.intro_period === 'P1W') {
    const intro = formatCnyFromCents(product.intro_price_cents);
    return `首周 ${intro}，到期后按 ${full} ${periodLabel}自动续费，可在 Apple ID 订阅设置中提前 24 小时随时取消。`;
  }
  return `确认后将按 ${full} ${periodLabel}自动续费，可在 Apple ID 订阅设置中提前 24 小时随时取消。`;
}

export function selectRecommendedPlanSku(
  subscriptions: AppBillingProduct[],
  currentSkuCode?: string | null,
): string {
  if (currentSkuCode === 'starmiro_weekly_pro') {
    const q = subscriptions.find((s) => s.sku_code === 'starmiro_quarterly_pro');
    if (q) return q.sku_code;
  }
  const weekly = subscriptions.find((s) => s.sku_code === 'starmiro_weekly_pro');
  return weekly?.sku_code ?? subscriptions[0]?.sku_code ?? '';
}

export function shouldPromptFreeOnboardingMultiview(input: {
  initialized: boolean;
  isGuest: boolean;
  hasIdentities: boolean;
  billingMe: AppBillingMe | null;
  dismissedInSession: boolean;
}): boolean {
  if (!input.initialized || input.isGuest || input.dismissedInSession) {
    return false;
  }
  if (input.hasIdentities) {
    return false;
  }
  return Boolean(
    input.billingMe?.enabled && input.billingMe.onboarding.free_multiview_2k_available,
  );
}

export function formatShortResetDate(unixSeconds: number): string {
  if (!unixSeconds || unixSeconds <= 0) return '';
  const d = new Date(unixSeconds * 1000);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${m} 月 ${day} 日重置`;
}
