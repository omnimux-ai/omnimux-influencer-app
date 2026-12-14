export const CREDITS_PER_USD = 10;
export const RAW_QUOTA_PER_USD = 500_000;
export const RAW_QUOTA_PER_CREDIT = RAW_QUOTA_PER_USD / CREDITS_PER_USD;
export const MIN_VIDEO_SECONDS = 4;
export const MAX_VIDEO_SECONDS = 30;

export interface CreditQuote {
  usd: number;
  credits: number;
}

export function rawQuotaToCredits(rawQuota: number): number {
  if (!Number.isFinite(rawQuota) || rawQuota <= 0) return 0;
  return Math.round((rawQuota / RAW_QUOTA_PER_CREDIT) * 100) / 100;
}

export function quoteVideoCredits(
  durationSec: number,
  pricePerSecondUsd: number | null | undefined,
  groupRatio: number | null | undefined = 1,
): CreditQuote | null {
  if (
    !Number.isInteger(durationSec) ||
    durationSec < MIN_VIDEO_SECONDS ||
    durationSec > MAX_VIDEO_SECONDS
  ) {
    return null;
  }
  if (
    pricePerSecondUsd == null ||
    !Number.isFinite(pricePerSecondUsd) ||
    pricePerSecondUsd <= 0
  ) {
    return null;
  }
  if (groupRatio == null || !Number.isFinite(groupRatio) || groupRatio <= 0) {
    return null;
  }
  const usd = pricePerSecondUsd * groupRatio * durationSec;
  if (!Number.isFinite(usd) || usd <= 0) return null;
  return {
    usd,
    credits: Math.round(usd * CREDITS_PER_USD * 100) / 100,
  };
}

export function quoteCharacterCredits(
  unitPriceUsd: number | null | undefined,
  groupRatio: number | null | undefined = 1,
): CreditQuote | null {
  if (unitPriceUsd == null || !Number.isFinite(unitPriceUsd) || unitPriceUsd <= 0) {
    return null;
  }
  if (groupRatio == null || !Number.isFinite(groupRatio) || groupRatio <= 0) {
    return null;
  }
  const usd = unitPriceUsd * groupRatio;
  if (!Number.isFinite(usd) || usd <= 0) return null;
  return {
    usd,
    credits: Math.round(usd * CREDITS_PER_USD * 100) / 100,
  };
}
