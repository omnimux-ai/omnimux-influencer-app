import {
  canUseFreeOnboardingSingleView,
  resolveEffectiveCredits,
  shouldShowDailyFreeStylingBadge,
  shouldShowUnlimitedImageUpscaleBadge,
  type AppBillingMe,
} from './app-billing';
import type { LivePricingConfig } from './live-adapters';
import { rawQuotaToCredits, type ImageModelPriceEntry } from './pricing';
import type { IdentityModelVersion, IdentityResolution } from './types';

export const PRE_SUBMIT_BALANCE_EPSILON = 1e-6;
export const PRE_SUBMIT_BALANCE_REFRESH_TIMEOUT_MS = 3_500;

export function normalizePaywallRequiredCredits(credits: number | null | undefined): number {
  if (credits == null || !Number.isFinite(credits) || credits <= 0) {
    return 0;
  }
  if (credits >= 100) {
    return Math.round(credits);
  }
  if (credits >= 1) {
    return Math.round(credits * 100) / 100;
  }
  const rounded = Math.round(credits * 10_000) / 10_000;
  return rounded > 0 ? rounded : Number(credits.toPrecision(2));
}

export function hasLiveImageModelQuote(params: {
  modelId: string;
  modelVersion?: IdentityModelVersion;
  resolution: IdentityResolution;
  pricingConfig: Pick<LivePricingConfig, 'isLiveSynced' | 'characterUnitPriceUsd'>;
  imageModelPricesUsd?: Record<string, ImageModelPriceEntry>;
  imageModelVersionPricesUsd?: Record<
    string,
    Partial<Record<string, Partial<Record<IdentityResolution, number>>>>
  >;
}): boolean {
  if (!params.pricingConfig.isLiveSynced) {
    return false;
  }
  const versionPrice = params.modelVersion
    ? params.imageModelVersionPricesUsd?.[params.modelId]?.[params.modelVersion]?.[params.resolution]
    : undefined;
  if (versionPrice != null && Number.isFinite(versionPrice) && versionPrice > 0) {
    return true;
  }
  const resPrice = params.imageModelPricesUsd?.[params.modelId]?.byResolution?.[params.resolution];
  if (resPrice != null && Number.isFinite(resPrice) && resPrice > 0) {
    return true;
  }
  const defaultPrice = params.imageModelPricesUsd?.[params.modelId]?.defaultUsd;
  if (defaultPrice != null && Number.isFinite(defaultPrice) && defaultPrice > 0) {
    return true;
  }
  if (
    params.modelId === 'gpt-image-2.5-sunburst' &&
    Number.isFinite(params.pricingConfig.characterUnitPriceUsd) &&
    params.pricingConfig.characterUnitPriceUsd > 0
  ) {
    return true;
  }
  return false;
}

export function isStylingCoveredByFreeBenefit(
  billingMe: AppBillingMe | null,
  params: {
    outputViewMode: string;
    isOnboardingGuide: boolean;
    modelId: string;
    resolution: string;
  },
): boolean {
  return (
    canUseFreeOnboardingSingleView(billingMe, params) ||
    shouldShowDailyFreeStylingBadge(billingMe, {
      modelId: params.modelId,
      resolution: params.resolution,
    }).free
  );
}

export function isMultiViewCoveredByFreeBenefit(billingMe: AppBillingMe | null): boolean {
  return Boolean(
    billingMe?.enabled &&
      (billingMe.onboarding.free_multiview_2k_available === true ||
        billingMe.benefits.quarterly_2k_multiview_remaining > 0),
  );
}

export function isImageUpscaleCoveredByFreeBenefit(
  billingMe: AppBillingMe | null,
  modelId: string,
): boolean {
  return shouldShowUnlimitedImageUpscaleBadge(billingMe, modelId);
}

export function resolveRefreshedBalanceSnapshot(params: {
  selfRawQuota: number;
  freshBillingMe: AppBillingMe | null;
  previousBillingMe: AppBillingMe | null;
}): {
  effectiveBillingMe: AppBillingMe | null;
  rawQuota: number;
  credits: number;
} {
  const effectiveBillingMe = params.freshBillingMe ?? params.previousBillingMe;
  const rawQuota = effectiveBillingMe?.enabled
    ? effectiveBillingMe.balances.total_available_quota
    : params.selfRawQuota;
  const credits = resolveEffectiveCredits(effectiveBillingMe, rawQuotaToCredits(params.selfRawQuota));
  return {
    effectiveBillingMe,
    rawQuota,
    credits,
  };
}

export function shouldRefreshBalanceBeforeSubmit(params: {
  dataMode: 'mock' | 'live';
  hasExplicitQuote: boolean;
  quotedCredits: number | null | undefined;
  availableCredits: number;
  balanceSynced: boolean;
  coveredByFreeBenefit?: boolean;
}): boolean {
  if (params.dataMode !== 'live' || params.coveredByFreeBenefit === true) {
    return false;
  }
  if (
    !params.hasExplicitQuote ||
    params.quotedCredits == null ||
    !Number.isFinite(params.quotedCredits) ||
    params.quotedCredits <= 0
  ) {
    return false;
  }
  if (!params.balanceSynced) {
    return true;
  }
  return (
    !Number.isFinite(params.availableCredits) ||
    params.availableCredits + PRE_SUBMIT_BALANCE_EPSILON < params.quotedCredits
  );
}

export type PreSubmitBalanceDecision =
  | {
      status: 'allow';
      reason: 'free_benefit' | 'no_explicit_quote' | 'balance_unsynced' | 'sufficient';
    }
  | {
      status: 'insufficient';
      quotedCredits: number;
      requiredCredits: number;
    };

export function evaluatePreSubmitBalanceGate(params: {
  quotedCredits: number | null | undefined;
  hasExplicitQuote: boolean;
  availableCredits: number;
  balanceSynced: boolean;
  coveredByFreeBenefit?: boolean;
  paywallCredits?: number | null;
}): PreSubmitBalanceDecision {
  if (params.coveredByFreeBenefit) {
    return { status: 'allow', reason: 'free_benefit' };
  }
  if (
    !params.hasExplicitQuote ||
    params.quotedCredits == null ||
    !Number.isFinite(params.quotedCredits) ||
    params.quotedCredits <= 0
  ) {
    return { status: 'allow', reason: 'no_explicit_quote' };
  }
  if (!params.balanceSynced) {
    return { status: 'allow', reason: 'balance_unsynced' };
  }
  if (
    Number.isFinite(params.availableCredits) &&
    params.availableCredits + PRE_SUBMIT_BALANCE_EPSILON >= params.quotedCredits
  ) {
    return { status: 'allow', reason: 'sufficient' };
  }
  const requiredRaw =
    params.paywallCredits != null && params.paywallCredits > 0
      ? params.paywallCredits
      : params.quotedCredits;
  return {
    status: 'insufficient',
    quotedCredits: params.quotedCredits,
    requiredCredits: normalizePaywallRequiredCredits(requiredRaw),
  };
}

export function shouldSkipEagerPreuploadForLowBalance(params: {
  dataMode: 'mock' | 'live';
  balanceSynced: boolean;
  availableCredits: number;
  hasExplicitQuote: boolean;
  minRequiredCredits: number | null | undefined;
  coveredByFreeBenefit?: boolean;
}): boolean {
  if (
    params.dataMode !== 'live' ||
    params.coveredByFreeBenefit ||
    !params.balanceSynced ||
    !params.hasExplicitQuote ||
    params.minRequiredCredits == null ||
    !Number.isFinite(params.minRequiredCredits) ||
    params.minRequiredCredits <= 0
  ) {
    return false;
  }
  return (
    !Number.isFinite(params.availableCredits) ||
    params.availableCredits + PRE_SUBMIT_BALANCE_EPSILON < params.minRequiredCredits
  );
}

export interface PreSubmitBalanceAuthSnapshot {
  dataMode: 'mock' | 'live';
  isGuest: boolean;
  token: string | null;
  credits: number;
  balanceSynced: boolean;
  billingMe: AppBillingMe | null;
}

export interface PreSubmitBalanceGateParams {
  quotedCredits: number | null | undefined;
  hasExplicitQuote: boolean;
  paywallCredits?: number | null;
  isCoveredByFreeBenefit?: (billingMe: AppBillingMe | null) => boolean;
  deferGate?: boolean;
  onResume: () => Promise<void>;
}

export interface PreSubmitBalanceGateDeps {
  getAuthSnapshot: () => PreSubmitBalanceAuthSnapshot;
  getScope: () => string | null;
  refreshProfile: (opts: { timeoutMs: number; skipCatalog: boolean }) => Promise<number | null>;
  openLoginGate: (reason: 'generate') => void;
  openPaywall: (requiredCredits: number, onResume: () => Promise<void>) => void;
}

export type PreSubmitBalanceGateResult =
  | { ok: true }
  | { ok: false; reason: 'login' | 'aborted' }
  | { ok: false; reason: 'paywall'; requiredCredits: number };

export async function runPreSubmitBalanceGate(
  params: PreSubmitBalanceGateParams,
  deps: PreSubmitBalanceGateDeps,
): Promise<PreSubmitBalanceGateResult> {
  const initialAuth = deps.getAuthSnapshot();
  const initialCovered = params.isCoveredByFreeBenefit?.(initialAuth.billingMe) ?? false;

  if (
    shouldRefreshBalanceBeforeSubmit({
      dataMode: initialAuth.dataMode,
      hasExplicitQuote: params.hasExplicitQuote,
      quotedCredits: params.quotedCredits,
      availableCredits: initialAuth.credits,
      balanceSynced: initialAuth.balanceSynced,
      coveredByFreeBenefit: initialCovered,
    })
  ) {
    const startToken = initialAuth.token;
    const startScope = deps.getScope();
    await deps.refreshProfile({
      timeoutMs: PRE_SUBMIT_BALANCE_REFRESH_TIMEOUT_MS,
      skipCatalog: true,
    });
    const latestAuth = deps.getAuthSnapshot();
    if (latestAuth.dataMode !== 'live') {
      return { ok: false, reason: 'aborted' };
    }
    if (latestAuth.isGuest || !latestAuth.token) {
      if (!params.deferGate) {
        deps.openLoginGate('generate');
      }
      return { ok: false, reason: 'login' };
    }
    if (latestAuth.token !== startToken || deps.getScope() !== startScope) {
      return { ok: false, reason: 'aborted' };
    }
  }

  const finalAuth = deps.getAuthSnapshot();
  const finalCovered = params.isCoveredByFreeBenefit?.(finalAuth.billingMe) ?? false;
  const decision = evaluatePreSubmitBalanceGate({
    quotedCredits: params.quotedCredits,
    hasExplicitQuote: params.hasExplicitQuote,
    availableCredits: finalAuth.credits,
    balanceSynced: finalAuth.balanceSynced,
    coveredByFreeBenefit: finalCovered,
    paywallCredits: params.paywallCredits,
  });

  if (decision.status === 'insufficient') {
    if (!params.deferGate) {
      deps.openPaywall(decision.requiredCredits, params.onResume);
    }
    return { ok: false, reason: 'paywall', requiredCredits: decision.requiredCredits };
  }

  return { ok: true };
}
