import { useNavigation, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Keyboard, Platform } from 'react-native';
import { resolveBackNavigation, type FallbackBackHref } from '@/domain/influencer/navigation';

export function useSafeBack(fallbackHref: FallbackBackHref = '/') {
  const router = useRouter();
  const navigation = useNavigation();

  return useCallback(
    (overrideFallback?: FallbackBackHref) => {
      if (Platform.OS !== 'web') {
        Keyboard.dismiss();
      }

      let stackRouteNames: string[] | undefined;
      let stackIndex: number | undefined;
      try {
        const state = navigation.getState();
        if (state && Array.isArray(state.routes)) {
          stackRouteNames = state.routes.map((route) => route.name);
        }
        if (state && typeof state.index === 'number') {
          stackIndex = state.index;
        }
      } catch {
        // Ignore when navigator state is unavailable outside a mounted stack.
      }

      let canGoBack = false;
      try {
        canGoBack = router.canGoBack();
      } catch {
        canGoBack = false;
      }

      const decision = resolveBackNavigation({
        canGoBack,
        stackRouteNames,
        stackIndex,
        fallbackHref: overrideFallback ?? fallbackHref,
      });

      if (decision.action === 'back') {
        router.back();
        return;
      }
      if (decision.action === 'dismiss') {
        router.dismiss(decision.count);
        return;
      }
      router.replace(decision.href);
    },
    [fallbackHref, navigation, router],
  );
}
