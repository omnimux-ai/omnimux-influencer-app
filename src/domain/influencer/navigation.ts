export type FallbackBackHref = '/' | '/me' | '/identities' | '/works' | '/remake';

export type BackNavigationDecision =
  | { action: 'back' }
  | { action: 'dismiss'; count: number }
  | { action: 'replace'; href: FallbackBackHref };

export const BACK_PRESS_COOLDOWN_MS = 350;

export function resolveBackNavigation(params: {
  canGoBack: boolean;
  stackRouteNames?: readonly string[];
  stackIndex?: number;
  fallbackHref?: FallbackBackHref;
}): BackNavigationDecision {
  const fallbackHref: FallbackBackHref = params.fallbackHref ?? '/';
  const { stackRouteNames, stackIndex } = params;

  if (
    stackRouteNames &&
    stackRouteNames.length > 0 &&
    typeof stackIndex === 'number' &&
    Number.isInteger(stackIndex) &&
    stackIndex >= 0 &&
    stackIndex < stackRouteNames.length
  ) {
    const currentName = stackRouteNames[stackIndex];
    let targetIndex = stackIndex - 1;
    while (targetIndex >= 0 && stackRouteNames[targetIndex] === currentName) {
      targetIndex -= 1;
    }
    if (targetIndex < 0) {
      return { action: 'replace', href: fallbackHref };
    }
    const count = stackIndex - targetIndex;
    return count === 1 ? { action: 'back' } : { action: 'dismiss', count };
  }

  return params.canGoBack ? { action: 'back' } : { action: 'replace', href: fallbackHref };
}

export function shouldIgnoreDuplicateBackPress(
  nowMs: number,
  lastPressMs: number | null,
  cooldownMs: number = BACK_PRESS_COOLDOWN_MS,
): boolean {
  return lastPressMs !== null && nowMs >= lastPressMs && nowMs - lastPressMs < cooldownMs;
}
