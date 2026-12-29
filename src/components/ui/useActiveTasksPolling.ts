import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

function isAppStateActive(state: AppStateStatus | string | null | undefined): boolean {
  return state !== 'background' && state !== 'inactive';
}

/**
 * Runs a silent sync when active/focused or returning to foreground (forcing `{ fresh: true }`
 * by default so background-suspended in-flight requests never swallow the resume sync),
 * and schedules sequential chained polls while tasks remain active.
 */
export function useActiveTasksPolling(params: {
  enabled: boolean;
  hasActiveTasks: boolean;
  onSync: (opts?: { fresh?: boolean; staleTimeMs?: number }) => Promise<void>;
  intervalMs?: number;
  freshOnResume?: boolean;
  syncOnMountWhenIdle?: boolean;
  idleStaleTimeMs?: number;
}): void {
  const {
    enabled,
    hasActiveTasks,
    onSync,
    intervalMs = 3500,
    freshOnResume = true,
    syncOnMountWhenIdle = true,
    idleStaleTimeMs,
  } = params;
  const [appActive, setAppActive] = useState<boolean>(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      return document.visibilityState !== 'hidden';
    }
    return isAppStateActive(AppState.currentState);
  });

  const onSyncRef = useRef(onSync);
  useEffect(() => {
    onSyncRef.current = onSync;
  }, [onSync]);

  const hasActiveTasksRef = useRef(hasActiveTasks);
  useEffect(() => {
    hasActiveTasksRef.current = hasActiveTasks;
  }, [hasActiveTasks]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setAppActive(isAppStateActive(nextState));
    });
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return () => sub.remove();
    }
    const onVisibility = () => {
      setAppActive(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      sub.remove();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!enabled || !appActive) return;
    if (!syncOnMountWhenIdle && !hasActiveTasksRef.current) return;
    void onSyncRef
      .current(
        freshOnResume || idleStaleTimeMs
          ? {
              ...(freshOnResume ? { fresh: true } : {}),
              ...(!hasActiveTasksRef.current && idleStaleTimeMs ? { staleTimeMs: idleStaleTimeMs } : {}),
            }
          : undefined,
      )
      .catch(() => undefined);
  }, [enabled, appActive, freshOnResume, syncOnMountWhenIdle, idleStaleTimeMs]);

  useEffect(() => {
    if (!enabled || !appActive || !hasActiveTasks) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleNext = () => {
      timer = setTimeout(async () => {
        if (cancelled) return;
        try {
          await onSyncRef.current();
        } catch {
          // Silent background polling; direct mutations surface errors.
        }
        if (!cancelled) {
          scheduleNext();
        }
      }, intervalMs);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [enabled, appActive, hasActiveTasks, intervalMs]);
}
