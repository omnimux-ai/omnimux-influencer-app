import { resolveLocale, type AppLocale } from '@/domain/i18n';

export interface AppProductBenefits {
  daily_free_styling_1k: number;
  unlimited_image_upscale: boolean;
  image_upscale_daily_soft_cap: number;
  quarterly_free_multiview: number;
  max_identities: number;
  priority_queue: boolean;
  tier_code?: 'starter' | 'weekly' | 'daily';
  new_user_only?: boolean;
  non_renewing?: boolean;
  duration_days?: number;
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
  eligible?: boolean;
}

export interface AppBillingCatalog {
  enabled: boolean;
  allow_gateway_wallet_fallback: boolean;
  subscriptions: AppBillingProduct[];
  addon_packs: AppBillingProduct[];
}

export interface LocalizedStorePrice {
  product_id: string;
  display_price: string;
  price: number;
  currency_code: string;
  intro_display_price?: string;
  intro_period_value?: number;
  intro_period_unit?: string;
  intro_payment_mode?: string;
}

export type StorePriceMap = Readonly<Record<string, LocalizedStorePrice>>;

export interface SplitDisplayPrice {
  raw: string;
  prefix: string;
  amount: string;
  suffix: string;
}

export interface RawStoreKitProductInput {
  id?: unknown;
  displayPrice?: unknown;
  price?: unknown;
  currencyCode?: unknown;
  introOffer?: {
    displayPrice?: unknown;
    periodValue?: unknown;
    periodUnit?: unknown;
    paymentMode?: unknown;
  } | null;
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
  free_single_view_1k_available?: boolean;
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
  eligibility?: {
    new_user_weekly_available: boolean;
  };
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
  locale?: AppLocale,
): RestorePurchasesFeedback {
  const isEn = resolveLocale(locale) === 'en';
  if (
    !Number.isFinite(result.restored_count) ||
    !Number.isFinite(result.replayed_count) ||
    !Number.isFinite(result.failed_count)
  ) {
    return {
      message: isEn ? 'Unexpected purchase sync result. Please try again.' : '购买记录同步结果异常，请稍后重试',
      tone: 'error',
      ok: false,
    };
  }
  const synced = Math.max(0, result.restored_count) + Math.max(0, result.replayed_count);
  const failed = Math.max(0, result.failed_count);
  if (failed > 0 && synced > 0) {
    return {
      message: isEn
        ? `Restored ${synced} purchase(s); ${failed} failed verification. Please try again.`
        : `已同步 ${synced} 笔购买记录，另有 ${failed} 笔核验失败，请稍后重试`,
      tone: 'error',
      ok: false,
    };
  }
  if (failed > 0) {
    return {
      message: isEn
        ? `${failed} purchase(s) failed verification. Please try again.`
        : `${failed} 笔购买记录核验失败，请稍后重试`,
      tone: 'error',
      ok: false,
    };
  }
  if (synced === 0) {
    return {
      message: isEn ? 'No purchases found to restore' : '未发现可恢复的购买记录',
      tone: 'info',
      ok: true,
    };
  }
  return {
    message: isEn ? `Restored ${synced} purchase(s)` : `已同步 ${synced} 笔购买记录`,
    tone: 'success',
    ok: true,
  };
}

export function formatCnyFromCents(cents: number): string {
  const safe = Math.max(0, Math.round(cents));
  const yuan = safe / 100;
  return Number.isInteger(yuan) ? `¥${yuan}` : `¥${yuan.toFixed(1)}`;
}

const BIDI_EDGE_RE = /^[\s\u200E\u200F\u202A-\u202E\u2066-\u2069]+|[\s\u200E\u200F\u202A-\u202E\u2066-\u2069]+$/g;
const DIGIT_CLASS = '[0-9\\u0660-\\u0669\\u06F0-\\u06F9]';
const NUM_SEP_CLASS = '[0-9\\u0660-\\u0669\\u06F0-\\u06F9,.\\u066B\\u066C\'\\u2019\\s\\u00A0\\u202F]';
const DISPLAY_PRICE_PARTS_RE = new RegExp(
  `^([^0-9\\u0660-\\u0669\\u06F0-\\u06F9]*?)(${DIGIT_CLASS}${NUM_SEP_CLASS}*${DIGIT_CLASS}|${DIGIT_CLASS})([^0-9\\u0660-\\u0669\\u06F0-\\u06F9]*)$`,
);

const THREE_DECIMAL_CURRENCIES = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);

function stripBidiEdges(value: string): string {
  return value.replace(BIDI_EDGE_RE, '');
}

function normalizeLocalizedDigits(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0x0660 && code <= 0x0669) {
      out += String(code - 0x0660);
    } else if (code >= 0x06f0 && code <= 0x06f9) {
      out += String(code - 0x06f0);
    } else if (code === 0x066b) {
      out += '.';
    } else if (code === 0x066c) {
      out += ',';
    } else {
      out += value[i];
    }
  }
  return out;
}

function isValidThousandsGroups(parts: readonly string[]): boolean {
  if (parts.length < 2) return false;
  const first = parts[0] ?? '';
  const last = parts[parts.length - 1] ?? '';
  if (!/^[1-9]\d{0,2}$/.test(first) || !/^\d{3}$/.test(last)) {
    return false;
  }
  const middle = parts.slice(1, -1);
  if (middle.length === 0) {
    return true;
  }
  const isWestern = middle.every((p) => /^\d{3}$/.test(p));
  const isIndian = first.length <= 2 && middle.every((p) => /^\d{2}$/.test(p));
  return isWestern || isIndian;
}

/**
 * Parses a StoreKit localized displayPrice string into a numeric amount.
 * Rejects signed negative strings and guards 3-decimal currencies (e.g. KWD 1.500)
 * by consulting rawPrice when a single separator precedes exactly 3 digits.
 */
export function parseLocalizedDisplayPriceAmount(
  displayPrice: string,
  currencyCode = '',
  rawPrice?: number,
): number | null {
  const { prefix, amount: numericBody, suffix } = splitDisplayPrice(displayPrice);
  if (!numericBody || /[-−]/.test(prefix) || /^[-−](?:$|\s)/.test(suffix)) {
    return null;
  }

  const cleaned = normalizeLocalizedDigits(numericBody).replace(/['’\s\u00A0\u202F]/g, '');
  if (!/^\d[\d.,]*\d$|^\d$/.test(cleaned)) {
    return null;
  }

  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');

  if (lastDot === -1 && lastComma === -1) {
    const value = Number(cleaned);
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  if (lastDot !== -1 && lastComma !== -1) {
    const decimalSep = lastDot > lastComma ? '.' : ',';
    const thousandsSep = decimalSep === '.' ? ',' : '.';
    const firstDecimal = cleaned.indexOf(decimalSep);
    if (firstDecimal !== cleaned.lastIndexOf(decimalSep)) {
      return null;
    }
    if (cleaned.lastIndexOf(thousandsSep) >= firstDecimal) {
      return null;
    }
    const [intPart = '', fracPart = ''] = cleaned.split(decimalSep);
    if (!isValidThousandsGroups(intPart.split(thousandsSep)) || !/^\d{1,3}$/.test(fracPart)) {
      return null;
    }
    const value = Number(`${intPart.split(thousandsSep).join('')}.${fracPart}`);
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  const sep = lastDot !== -1 ? '.' : ',';
  const parts = cleaned.split(sep);
  if (parts.length > 2) {
    if (!isValidThousandsGroups(parts)) {
      return null;
    }
    const value = Number(parts.join(''));
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  const [left = '', right = ''] = parts;
  if (right.length === 1 || right.length === 2) {
    const value = Number(`${left}.${right}`);
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (right.length === 3) {
    if (left.length > 1 && left.startsWith('0')) {
      return null;
    }
    const asDecimal = Number(`${left}.${right}`);
    const asThousands = Number(`${left}${right}`);
    const leadingInt = Number(left);
    const isThreeDecimal = THREE_DECIMAL_CURRENCIES.has(currencyCode.trim().toUpperCase());
    if (isThreeDecimal) {
      if (left.length > 3 || left === '0') {
        return Number.isFinite(asDecimal) && asDecimal >= 0 ? asDecimal : null;
      }
      if (typeof rawPrice === 'number' && Number.isFinite(rawPrice)) {
        if (Math.abs(rawPrice - asDecimal) <= 0.001) return asDecimal;
        if (Math.abs(rawPrice - asThousands) <= 0.001) return asThousands;
      }
      return null;
    }
    if (left === '0') {
      if (
        sep === '.' ||
        (typeof rawPrice === 'number' &&
          Number.isFinite(rawPrice) &&
          Math.abs(rawPrice - asDecimal) <= 0.001)
      ) {
        return Number.isFinite(asDecimal) && asDecimal >= 0 ? asDecimal : null;
      }
      return null;
    }
    if (left.length <= 3) {
      if (
        typeof rawPrice === 'number' &&
        Number.isFinite(rawPrice) &&
        Math.abs(rawPrice - asDecimal) <= 0.001 &&
        Math.abs(rawPrice - leadingInt) > 0.001
      ) {
        return asDecimal;
      }
      return Number.isFinite(asThousands) && asThousands >= 0 ? asThousands : null;
    }
    return Number.isFinite(asDecimal) && asDecimal >= 0 ? asDecimal : null;
  }
  return null;
}

export function collectCatalogAppleProductIds(catalog?: AppBillingCatalog | null): string[] {
  if (!catalog) {
    return [];
  }
  const unique = new Set<string>();
  for (const item of [...catalog.subscriptions, ...catalog.addon_packs]) {
    const id = item.apple_product_id?.trim() ?? '';
    if (id) {
      unique.add(id);
    }
  }
  return Array.from(unique).sort();
}

function normalizeIntroPaymentMode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  const rawValueMatch = /rawValue\s*:\s*"([^"]+)"/i.exec(trimmed);
  return (rawValueMatch?.[1] ?? trimmed).trim().toLowerCase();
}

export function indexStoreKitProducts(
  products: readonly RawStoreKitProductInput[],
): Record<string, LocalizedStorePrice> {
  const indexed: Record<string, LocalizedStorePrice> = {};
  for (const item of products) {
    if (!item || typeof item !== 'object') continue;
    const productId = typeof item.id === 'string' ? item.id.trim() : '';
    const displayPrice =
      typeof item.displayPrice === 'string' ? stripBidiEdges(item.displayPrice) : '';
    const rawPrice = typeof item.price === 'number' ? item.price : Number.NaN;
    const currencyCode =
      typeof item.currencyCode === 'string' ? item.currencyCode.trim().toUpperCase() : '';
    if (!productId || !displayPrice || !Number.isFinite(rawPrice) || rawPrice < 0) {
      continue;
    }
    const parsedAmount = parseLocalizedDisplayPriceAmount(displayPrice, currencyCode, rawPrice);
    const price =
      parsedAmount !== null &&
      Math.abs(rawPrice - parsedAmount) > Math.max(0.01, parsedAmount * 0.001)
        ? parsedAmount
        : rawPrice;
    const rawIntro =
      item.introOffer && typeof item.introOffer.displayPrice === 'string'
        ? stripBidiEdges(item.introOffer.displayPrice)
        : '';
    const rawPeriodValue = item.introOffer?.periodValue;
    const periodValue =
      typeof rawPeriodValue === 'number' && Number.isInteger(rawPeriodValue) && rawPeriodValue > 0
        ? rawPeriodValue
        : undefined;
    const periodUnit =
      item.introOffer && typeof item.introOffer.periodUnit === 'string'
        ? item.introOffer.periodUnit.trim().toLowerCase()
        : '';
    const paymentMode = item.introOffer ? normalizeIntroPaymentMode(item.introOffer.paymentMode) : '';
    indexed[productId] = {
      product_id: productId,
      display_price: displayPrice,
      price,
      currency_code: currencyCode,
      ...(rawIntro ? { intro_display_price: rawIntro } : {}),
      ...(rawIntro && periodValue !== undefined ? { intro_period_value: periodValue } : {}),
      ...(rawIntro && periodUnit ? { intro_period_unit: periodUnit } : {}),
      ...(rawIntro && paymentMode ? { intro_payment_mode: paymentMode } : {}),
    };
  }
  return indexed;
}

export function findLocalizedStorePrice(
  product: Pick<AppBillingProduct, 'apple_product_id'>,
  storePrices?: StorePriceMap | null,
): LocalizedStorePrice | null {
  if (!storePrices) return null;
  const id = product.apple_product_id?.trim() ?? '';
  if (!id) return null;
  const entry = storePrices[id];
  if (!entry || !entry.display_price.trim() || !Number.isFinite(entry.price) || entry.price < 0) {
    return null;
  }
  return entry;
}

/**
 * Splits a localized storefront displayPrice into currency prefix, numeric
 * body, and optional suffix while preserving `prefix + amount + suffix === raw`.
 */
export function splitDisplayPrice(displayPrice: string): SplitDisplayPrice {
  const raw = stripBidiEdges(displayPrice);
  if (!raw) {
    return { raw: '', prefix: '', amount: '', suffix: '' };
  }
  const match = DISPLAY_PRICE_PARTS_RE.exec(raw);
  if (!match) {
    return { raw, prefix: '', amount: raw, suffix: '' };
  }
  return {
    raw,
    prefix: match[1] ?? '',
    amount: match[2] ?? raw,
    suffix: match[3] ?? '',
  };
}

function getPriceCurrencyAffixes(
  storePrice: LocalizedStorePrice | null,
): { prefix: string; suffix: string } {
  if (!storePrice) {
    return { prefix: '¥', suffix: '' };
  }
  const parts = splitDisplayPrice(storePrice.display_price);
  if (!parts.prefix && !parts.suffix) {
    return {
      prefix: storePrice.currency_code ? `${storePrice.currency_code} ` : '',
      suffix: '',
    };
  }
  return { prefix: parts.prefix, suffix: parts.suffix };
}

function formatDerivedCurrencyAmount(
  amount: number,
  storePrice: LocalizedStorePrice | null,
  digits: number,
  stripWholeDecimals = false,
): string {
  const safe = Math.max(0, amount);
  const formatted =
    stripWholeDecimals && Number.isInteger(safe) ? String(safe) : safe.toFixed(digits);
  const affixes = getPriceCurrencyAffixes(storePrice);
  return `${affixes.prefix}${formatted}${affixes.suffix}`;
}

export function resolveProductRegularDisplayPrice(
  product: Pick<AppBillingProduct, 'apple_product_id' | 'price_cents'>,
  storePrices?: StorePriceMap | null,
): string {
  const storePrice = findLocalizedStorePrice(product, storePrices);
  if (storePrice) {
    return storePrice.display_price;
  }
  return formatCnyFromCents(product.price_cents);
}

/**
 * Resolves the P1W introductory display price. When StoreKit metadata exists
 * for the SKU, requires StoreKit's own intro offer price so non-CNY storefronts
 * or unconfigured offers never fall back to a mismatched CNY catalog figure.
 */
export function resolveProductIntroDisplayPrice(
  product: Pick<
    AppBillingProduct,
    'apple_product_id' | 'product_type' | 'intro_price_cents' | 'intro_period'
  >,
  storePrices?: StorePriceMap | null,
): string | null {
  if (
    product.product_type !== 'subscription' ||
    product.intro_price_cents <= 0 ||
    product.intro_period !== 'P1W'
  ) {
    return null;
  }
  const storePrice = findLocalizedStorePrice(product, storePrices);
  if (storePrice) {
    const introPrice = storePrice.intro_display_price?.trim() || '';
    if (!introPrice) {
      return null;
    }
    const mode = normalizeIntroPaymentMode(storePrice.intro_payment_mode);
    if (mode === 'freetrial') {
      return null;
    }
    const unit = storePrice.intro_period_unit;
    const value = storePrice.intro_period_value;
    if ((unit && unit !== 'week') || (value !== undefined && value !== 1)) {
      return null;
    }
    return introPrice;
  }
  return formatCnyFromCents(product.intro_price_cents);
}

export function resolveProductPrimaryDisplayPrice(
  product: Pick<
    AppBillingProduct,
    'apple_product_id' | 'product_type' | 'price_cents' | 'intro_price_cents' | 'intro_period'
  >,
  storePrices?: StorePriceMap | null,
): { displayPrice: string; isIntroWeekly: boolean } {
  const intro = resolveProductIntroDisplayPrice(product, storePrices);
  if (intro) {
    return { displayPrice: intro, isIntroWeekly: true };
  }
  return {
    displayPrice: resolveProductRegularDisplayPrice(product, storePrices),
    isIntroWeekly: false,
  };
}

export function resolveProductPrimaryButtonLabel(
  product: Pick<
    AppBillingProduct,
    'apple_product_id' | 'product_type' | 'price_cents' | 'intro_price_cents' | 'intro_period'
  >,
  storePrices?: StorePriceMap | null,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  const primary = resolveProductPrimaryDisplayPrice(product, storePrices);
  return primary.isIntroWeekly
    ? isEn
      ? `${primary.displayPrice} 1st wk`
      : `${primary.displayPrice} 首周`
    : primary.displayPrice;
}

export function formatYearlyMonthlyAverage(
  product: Pick<AppBillingProduct, 'apple_product_id' | 'price_cents'>,
  storePrices?: StorePriceMap | null,
  locale?: AppLocale,
): string {
  const storePrice = findLocalizedStorePrice(product, storePrices);
  const amount = storePrice ? storePrice.price : product.price_cents / 100;
  const formatted = formatDerivedCurrencyAmount(amount / 12, storePrice, 1, true);
  return resolveLocale(locale) === 'en' ? `${formatted}/mo` : `月均 ${formatted}`;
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

export function isFreeOnboardingPortraitEligible(me: AppBillingMe | null): boolean {
  return Boolean(me?.enabled && me.onboarding.free_single_view_1k_available === true);
}

/**
 * Checks whether the one-time onboarding portrait entitlement applies to single-view 1K live-portrait creation.
 */
export function canUseFreeOnboardingSingleView(
  me: AppBillingMe | null,
  params: {
    outputViewMode: string;
    isOnboardingGuide: boolean;
    modelId: string;
    resolution: string;
  },
): boolean {
  return (
    isFreeOnboardingPortraitEligible(me) &&
    params.outputViewMode === 'single' &&
    params.isOnboardingGuide &&
    params.modelId === 'gpt-image-2.6' &&
    params.resolution.toUpperCase() === '1K'
  );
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

export function formatWeeklyEquivalentCny(
  product: AppBillingProduct,
  storePrices?: StorePriceMap | null,
  locale?: AppLocale,
): string {
  const weeks =
    product.billing_period === 'yearly'
      ? 52
      : product.billing_period === 'quarterly'
        ? 13
        : product.billing_period === 'monthly'
          ? 4.33
          : 1;
  const storePrice = findLocalizedStorePrice(product, storePrices);
  const amount = storePrice ? storePrice.price : product.price_cents / 100;
  const formatted = formatDerivedCurrencyAmount(amount / weeks, storePrice, 1);
  return resolveLocale(locale) === 'en' ? `~${formatted}/wk` : `折合 ${formatted}/周`;
}

export function isNonRenewingSubscription(product: AppBillingProduct): boolean {
  return (
    product.product_type === 'subscription' &&
    (product.billing_period === 'once' || Boolean(product.benefits.non_renewing))
  );
}

export function isNewUserWeeklyEligible(
  product: AppBillingProduct,
  me?: AppBillingMe | null,
): boolean {
  if (!product.benefits.new_user_only) {
    return product.eligible !== false;
  }
  if (product.eligible === false) {
    return false;
  }
  if (me?.eligibility && !me.eligibility.new_user_weekly_available) {
    return false;
  }
  if (me?.subscription) {
    return false;
  }
  return true;
}

export function syncBillingCatalogEligibility(
  catalog: AppBillingCatalog | null,
  me?: AppBillingMe | null,
): AppBillingCatalog | null {
  if (!catalog) {
    return null;
  }
  if (me?.eligibility?.new_user_weekly_available !== false) {
    return catalog;
  }
  let changed = false;
  const subscriptions = catalog.subscriptions.map((sub) => {
    if (sub.benefits.new_user_only && sub.eligible !== false) {
      changed = true;
      return { ...sub, eligible: false };
    }
    return sub;
  });
  return changed ? { ...catalog, subscriptions } : catalog;
}

export interface SubscriptionCadenceTier {
  id: 'weekly' | 'daily';
  label: string;
  cadence: string;
  plans: AppBillingProduct[];
}

export interface PartitionedSubscriptionCatalog {
  starterPass: AppBillingProduct | null;
  tiers: SubscriptionCadenceTier[];
  legacyPlans: AppBillingProduct[];
}

function periodSortRank(period: AppBillingPeriod): number {
  switch (period) {
    case 'monthly':
      return 1;
    case 'quarterly':
      return 2;
    case 'yearly':
      return 3;
    default:
      return 9;
  }
}

/**
 * Splits active subscription catalog entries into the optional eligible new-user
 * starter pass plus weekly/daily cadence tiers. Falls back cleanly to legacyPlans
 * when connected to an older Gateway returning v2 weekly/quarterly/yearly SKUs.
 */
export function partitionSubscriptionCatalog(
  subscriptions: AppBillingProduct[],
  me?: AppBillingMe | null,
  locale?: AppLocale,
): PartitionedSubscriptionCatalog {
  const isEn = resolveLocale(locale) === 'en';
  const starterCandidate = subscriptions.find(
    (p) =>
      p.benefits.tier_code === 'starter' ||
      Boolean(p.benefits.new_user_only) ||
      isNonRenewingSubscription(p),
  );
  const starterPass =
    starterCandidate && isNewUserWeeklyEligible(starterCandidate, me)
      ? starterCandidate
      : null;

  const weeklyPlans = subscriptions
    .filter((p) => p.benefits.tier_code === 'weekly')
    .sort((a, b) => periodSortRank(a.billing_period) - periodSortRank(b.billing_period));
  const dailyPlans = subscriptions
    .filter((p) => p.benefits.tier_code === 'daily')
    .sort((a, b) => periodSortRank(a.billing_period) - periodSortRank(b.billing_period));

  const tiers: SubscriptionCadenceTier[] = [];
  if (weeklyPlans.length > 0) {
    tiers.push({
      id: 'weekly',
      label: isEn ? 'Weekly' : '周更版',
      cadence: isEn ? '3 to 5 videos/wk' : '每周 3 到 5 条',
      plans: weeklyPlans,
    });
  }
  if (dailyPlans.length > 0) {
    tiers.push({
      id: 'daily',
      label: isEn ? 'Daily' : '日更版',
      cadence: isEn ? '1 video/day' : '每天 1 条',
      plans: dailyPlans,
    });
  }

  if (tiers.length === 0) {
    return {
      starterPass,
      tiers: [],
      legacyPlans: subscriptions.filter(
        (p) => p.sku_code !== starterCandidate?.sku_code,
      ),
    };
  }
  return {
    starterPass,
    tiers,
    legacyPlans: [],
  };
}

export function formatBillingRenewalDisclosure(
  product: AppBillingProduct,
  storePrices?: StorePriceMap | null,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  const full = resolveProductRegularDisplayPrice(product, storePrices);
  if (product.product_type === 'addon_pack') {
    return isEn
      ? `One-time ${full} purchase for ${product.grant_credits} Gems. Never expires and does not renew.`
      : `一次性支付 ${full} 购买 ${product.grant_credits} 星钻，永久有效，不会自动续费。`;
  }
  if (isNonRenewingSubscription(product)) {
    const days = product.benefits.duration_days || 7;
    if (isEn) {
      const limitNote = product.benefits.new_user_only ? ' First-time users only.' : '';
      return `One-time ${full} for ${days} days with ${product.grant_credits} Gems. Does not auto-renew.${limitNote}`;
    }
    const limitNote = product.benefits.new_user_only ? '，限新客首购 1 次' : '';
    return `一次性支付 ${full} 开通 ${days} 天体验，含 ${product.grant_credits} 星钻，到期不自动续费${limitNote}。`;
  }
  const periodLabel = isEn
    ? product.billing_period === 'weekly'
      ? 'weekly'
      : product.billing_period === 'quarterly'
        ? 'quarterly'
        : product.billing_period === 'yearly'
          ? 'yearly'
          : 'monthly'
    : product.billing_period === 'weekly'
      ? '每周'
      : product.billing_period === 'quarterly'
        ? '每季'
        : product.billing_period === 'yearly'
          ? '每年'
          : '每月';
  const intro = resolveProductIntroDisplayPrice(product, storePrices);
  if (intro) {
    return isEn
      ? `${intro} for the first week, then ${full} ${periodLabel}. Cancel anytime at least 24 hours before renewal in Apple ID settings.`
      : `首周 ${intro}，到期后按 ${full} ${periodLabel}自动续费，可在 Apple ID 订阅设置中提前 24 小时随时取消。`;
  }
  return isEn
    ? `Auto-renews at ${full} ${periodLabel}. Cancel anytime at least 24 hours before renewal in Apple ID settings.`
    : `确认后将按 ${full} ${periodLabel}自动续费，可在 Apple ID 订阅设置中提前 24 小时随时取消。`;
}

export function selectRecommendedPlanSku(
  subscriptions: AppBillingProduct[],
  currentSkuCode?: string | null,
  me?: AppBillingMe | null,
): string {
  const eligibleSubs = subscriptions.filter((p) => isNewUserWeeklyEligible(p, me));
  const { starterPass, tiers } = partitionSubscriptionCatalog(subscriptions, me);
  if (starterPass && !currentSkuCode) {
    return starterPass.sku_code;
  }
  if (tiers.length > 0) {
    if (
      currentSkuCode === 'starmiro_new_user_weekly' ||
      currentSkuCode === 'starmiro_weekly_cadence_monthly'
    ) {
      const target =
        eligibleSubs.find((s) => s.sku_code === 'starmiro_weekly_cadence_yearly') ??
        eligibleSubs.find((s) => s.sku_code === 'starmiro_weekly_cadence_monthly');
      if (target) return target.sku_code;
    }
    if (
      currentSkuCode === 'starmiro_daily_cadence_monthly' ||
      currentSkuCode === 'starmiro_daily_cadence_yearly'
    ) {
      const target =
        eligibleSubs.find((s) => s.sku_code === 'starmiro_daily_cadence_yearly') ??
        eligibleSubs.find((s) => s.sku_code === 'starmiro_daily_cadence_monthly');
      if (target) return target.sku_code;
    }
    const weeklyMonthly = eligibleSubs.find(
      (s) => s.sku_code === 'starmiro_weekly_cadence_monthly',
    );
    return (
      weeklyMonthly?.sku_code ??
      tiers[0]?.plans.find((p) => isNewUserWeeklyEligible(p, me))?.sku_code ??
      eligibleSubs[0]?.sku_code ??
      ''
    );
  }
  if (currentSkuCode === 'starmiro_weekly_pro') {
    const q = eligibleSubs.find((s) => s.sku_code === 'starmiro_quarterly_pro');
    if (q) return q.sku_code;
  }
  const weekly = eligibleSubs.find((s) => s.sku_code === 'starmiro_weekly_pro');
  return weekly?.sku_code ?? eligibleSubs[0]?.sku_code ?? '';
}

export function selectQuickPaywallPlans(
  subscriptions: AppBillingProduct[],
  me?: AppBillingMe | null,
  currentSkuCode?: string | null,
): AppBillingProduct[] {
  const eligibleSubs = subscriptions.filter((p) => isNewUserWeeklyEligible(p, me));
  const { starterPass, tiers } = partitionSubscriptionCatalog(subscriptions, me);
  if (tiers.length === 0) {
    return eligibleSubs.slice(0, 2);
  }
  const weeklyMonthly = eligibleSubs.find((s) => s.sku_code === 'starmiro_weekly_cadence_monthly');
  const weeklyYearly = eligibleSubs.find((s) => s.sku_code === 'starmiro_weekly_cadence_yearly');
  const dailyMonthly = eligibleSubs.find((s) => s.sku_code === 'starmiro_daily_cadence_monthly');
  const dailyYearly = eligibleSubs.find((s) => s.sku_code === 'starmiro_daily_cadence_yearly');
  if (starterPass) {
    return [starterPass, weeklyMonthly ?? dailyMonthly].filter(
      (p): p is AppBillingProduct => Boolean(p),
    );
  }
  if (currentSkuCode === 'starmiro_weekly_cadence_monthly') {
    return [weeklyYearly, dailyMonthly].filter((p): p is AppBillingProduct => Boolean(p));
  }
  if (currentSkuCode === 'starmiro_weekly_cadence_yearly') {
    return [dailyMonthly, dailyYearly].filter((p): p is AppBillingProduct => Boolean(p));
  }
  if (currentSkuCode === 'starmiro_daily_cadence_monthly') {
    return [dailyYearly].filter((p): p is AppBillingProduct => Boolean(p));
  }
  if (currentSkuCode === 'starmiro_daily_cadence_yearly') {
    return [];
  }
  return [weeklyMonthly, dailyMonthly].filter((p): p is AppBillingProduct => Boolean(p));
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

const EN_SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function formatShortResetDate(
  unixSeconds: number,
  isExpiringOnce = false,
  locale?: AppLocale,
): string {
  if (!unixSeconds || unixSeconds <= 0) return '';
  const d = new Date(unixSeconds * 1000);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (resolveLocale(locale) === 'en') {
    const monthName = EN_SHORT_MONTHS[d.getMonth()] ?? String(m);
    return isExpiringOnce ? `Expires ${monthName} ${day}` : `Resets ${monthName} ${day}`;
  }
  return isExpiringOnce ? `${m} 月 ${day} 日到期` : `${m} 月 ${day} 日重置`;
}

export type PlanBenefitIconKey =
  | 'credits'
  | 'styling'
  | 'upscale'
  | 'identities'
  | 'multiview'
  | 'priority';

export interface PlanBenefitItem {
  id: PlanBenefitIconKey;
  title: string;
  value: string;
  included: boolean;
  highlighted: boolean;
}

/**
 * Projects an AppBillingProduct's real contract entitlements onto a fixed
 * 6-item benefit grid so switching plans updates state without fabricating perks.
 */
export function buildSubscriptionBenefitGrid(
  product: AppBillingProduct,
  locale?: AppLocale,
): PlanBenefitItem[] {
  const isEn = resolveLocale(locale) === 'en';
  const { benefits } = product;
  return [
    {
      id: 'credits',
      title: isEn ? 'Plan Gems' : '周期星钻',
      value: isNonRenewingSubscription(product)
        ? isEn
          ? `${product.grant_credits} Gems / ${product.benefits.duration_days || 7}d`
          : `${product.benefits.duration_days || 7} 天 ${product.grant_credits} 星钻`
        : product.billing_period === 'weekly'
          ? isEn
            ? `${product.grant_credits} Gems/wk`
            : `每周 ${product.grant_credits} 星钻`
          : isEn
            ? `${product.grant_credits} Gems/mo`
            : `每月 ${product.grant_credits} 星钻`,
      included: true,
      highlighted: true,
    },
    {
      id: 'styling',
      title: isEn ? 'Free Styling' : '免费换装',
      value:
        benefits.daily_free_styling_1k > 0
          ? isEn
            ? `${benefits.daily_free_styling_1k}/day (1K)`
            : `每日 ${benefits.daily_free_styling_1k} 次 1K`
          : isEn
            ? 'Pay per use'
            : '按量计费',
      included: benefits.daily_free_styling_1k > 0,
      highlighted: benefits.daily_free_styling_1k >= 10,
    },
    {
      id: 'upscale',
      title: isEn ? 'HD Photo' : '图片超清',
      value: benefits.unlimited_image_upscale
        ? isEn
          ? 'Unlimited'
          : '超清不限次'
        : isEn
          ? 'Pay per use'
          : '按量计费',
      included: benefits.unlimited_image_upscale,
      highlighted: false,
    },
    {
      id: 'identities',
      title: isEn ? 'Saved Looks' : '形象席位',
      value:
        benefits.max_identities > 0
          ? isEn
            ? `Up to ${benefits.max_identities}`
            : `可存 ${benefits.max_identities} 套`
          : isEn
            ? 'Standard'
            : '基础席位',
      included: benefits.max_identities > 0,
      highlighted: benefits.max_identities >= 10,
    },
    {
      id: 'multiview',
      title: isEn ? '2K Multi-view' : '2K 多视角',
      value:
        benefits.quarterly_free_multiview > 0
          ? isEn
            ? `${benefits.quarterly_free_multiview}/qtr free`
            : `每季赠 ${benefits.quarterly_free_multiview} 次`
          : isEn
            ? 'Not included'
            : '未包含',
      included: benefits.quarterly_free_multiview > 0,
      highlighted: benefits.quarterly_free_multiview > 0,
    },
    {
      id: 'priority',
      title: isEn ? 'Priority Queue' : '优先通道',
      value: benefits.priority_queue
        ? isEn
          ? 'Peak priority'
          : '高峰优先'
        : isEn
          ? 'Not included'
          : '未包含',
      included: benefits.priority_queue,
      highlighted: benefits.priority_queue,
    },
  ];
}

export function formatPlanCardSubLabel(
  product: AppBillingProduct,
  storePrices?: StorePriceMap | null,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  if (product.product_type === 'addon_pack') {
    return isEn ? 'Never expires' : '永久有效';
  }
  if (isNonRenewingSubscription(product)) {
    const days = product.benefits.duration_days || 7;
    return isEn ? `${product.grant_credits} Gems / ${days}d` : `${days} 天 ${product.grant_credits} 星钻`;
  }
  if (resolveProductIntroDisplayPrice(product, storePrices)) {
    return isEn ? `${product.grant_credits} Gems 1st wk` : `首周 ${product.grant_credits} 星钻`;
  }
  if (product.billing_period === 'weekly') {
    return isEn ? `${product.grant_credits} Gems/wk` : `每周 ${product.grant_credits} 星钻`;
  }
  return isEn ? `${product.grant_credits} Gems/mo` : `每月 ${product.grant_credits} 星钻`;
}

export function formatPlanCardTitle(product: AppBillingProduct, locale?: AppLocale): string {
  const isEn = resolveLocale(locale) === 'en';
  if (product.product_type === 'addon_pack') {
    return isEn ? `${product.grant_credits} Gems` : `${product.grant_credits} 星钻`;
  }
  if (
    product.benefits.tier_code === 'starter' ||
    (isNonRenewingSubscription(product) &&
      Boolean(product.benefits.new_user_only) &&
      (product.benefits.duration_days || 7) === 7)
  ) {
    return isEn ? 'Starter Pass' : '新人周卡';
  }
  if (product.benefits.tier_code === 'weekly') {
    if (product.billing_period === 'monthly') return isEn ? 'Weekly Mo' : '周更包月';
    if (product.billing_period === 'yearly') return isEn ? 'Weekly Yr' : '周更包年';
    if (product.billing_period === 'quarterly') return isEn ? 'Weekly Qtr' : '周更包季';
  }
  if (product.benefits.tier_code === 'daily') {
    if (product.billing_period === 'monthly') return isEn ? 'Daily Mo' : '日更包月';
    if (product.billing_period === 'yearly') return isEn ? 'Daily Yr' : '日更包年';
    if (product.billing_period === 'quarterly') return isEn ? 'Daily Qtr' : '日更包季';
  }
  return product.title;
}

export function buildSubscriptionPlanCards(
  subscriptions: AppBillingProduct[],
  me?: AppBillingMe | null,
  locale?: AppLocale,
): AppBillingProduct[] {
  const { starterPass, tiers, legacyPlans } = partitionSubscriptionCatalog(
    subscriptions,
    me,
    locale,
  );
  if (tiers.length > 0) {
    return [...(starterPass ? [starterPass] : []), ...tiers.flatMap((tier) => tier.plans)];
  }
  return [...(starterPass ? [starterPass] : []), ...legacyPlans];
}

export function findMonthlyPeerPlan(
  product: AppBillingProduct,
  subscriptions: readonly AppBillingProduct[],
): AppBillingProduct | null {
  if (product.product_type !== 'subscription' || product.billing_period !== 'yearly') {
    return null;
  }
  const tierCode = product.benefits.tier_code;
  if (tierCode !== 'weekly' && tierCode !== 'daily') {
    return null;
  }
  return (
    subscriptions.find(
      (candidate) =>
        candidate.product_type === 'subscription' &&
        candidate.billing_period === 'monthly' &&
        candidate.benefits.tier_code === tierCode,
    ) ?? null
  );
}

export function formatPlanCardFooterLabel(
  product: AppBillingProduct,
  monthlyPeer?: AppBillingProduct | null,
  storePrices?: StorePriceMap | null,
  locale?: AppLocale,
): string {
  const isEn = resolveLocale(locale) === 'en';
  const storePrice = findLocalizedStorePrice(product, storePrices);
  const amount = storePrice ? storePrice.price : product.price_cents / 100;
  if (product.product_type === 'addon_pack') {
    if (product.grant_credits > 0) {
      const unitPrice = formatDerivedCurrencyAmount(amount / product.grant_credits, storePrice, 2);
      return isEn ? `~${unitPrice}/Gem` : `约 ${unitPrice}/钻`;
    }
    return '';
  }
  if (isNonRenewingSubscription(product)) {
    return isEn ? 'One-time' : '不自动续费';
  }
  if (resolveProductIntroDisplayPrice(product, storePrices)) {
    const reg = resolveProductRegularDisplayPrice(product, storePrices);
    return isEn ? `Then ${reg}/wk` : `次周 ${reg}/周`;
  }
  if (product.billing_period === 'yearly') {
    const monthlyText = formatYearlyMonthlyAverage(product, storePrices, locale);
    if (monthlyPeer) {
      const peerStore = findLocalizedStorePrice(monthlyPeer, storePrices);
      const comparable =
        storePrice && peerStore
          ? Boolean(
              storePrice.currency_code &&
                peerStore.currency_code &&
                storePrice.currency_code === peerStore.currency_code,
            )
          : !storePrice && !peerStore;
      if (comparable) {
        const peerAmount = peerStore ? peerStore.price : monthlyPeer.price_cents / 100;
        if (peerAmount > 0 && peerAmount * 12 > amount) {
          const savePct = Math.round((1 - amount / (peerAmount * 12)) * 100);
          return isEn ? `${monthlyText} Save ${savePct}%` : `${monthlyText} 省 ${savePct}%`;
        }
      }
    }
    if (product.benefits.tier_code) {
      return monthlyText;
    }
    if (product.benefits.quarterly_free_multiview > 0) {
      return isEn ? 'Annual perks' : '含年度权益';
    }
  }
  const weeks =
    product.billing_period === 'yearly'
      ? 52
      : product.billing_period === 'quarterly'
        ? 13
        : product.billing_period === 'monthly'
          ? 4.33
          : 1;
  const wkPrice = formatDerivedCurrencyAmount(amount / weeks, storePrice, 1);
  return isEn ? `~${wkPrice}/wk` : `约 ${wkPrice}/周`;
}
