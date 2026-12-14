export interface PendingPaywallSubmission {
  id: string;
  baselineRawQuota: number;
  requiredCredits: number;
  resumed: boolean;
}

export function createPendingSubmission(
  id: string,
  baselineRawQuota: number,
  requiredCredits: number,
): PendingPaywallSubmission {
  return {
    id,
    baselineRawQuota,
    requiredCredits,
    resumed: false,
  };
}

/**
 * Returns true only once when wallet quota increases strictly above baseline
 * and covers the pending cost (or cost is unknown <= 0).
 */
export function evaluateWalletResume(
  pending: PendingPaywallSubmission | null,
  currentRawQuota: number,
): { shouldResume: boolean; nextPending: PendingPaywallSubmission | null } {
  if (!pending || pending.resumed) {
    return { shouldResume: false, nextPending: pending };
  }
  if (!Number.isFinite(currentRawQuota) || currentRawQuota <= pending.baselineRawQuota) {
    return { shouldResume: false, nextPending: pending };
  }
  return {
    shouldResume: true,
    nextPending: { ...pending, resumed: true },
  };
}
