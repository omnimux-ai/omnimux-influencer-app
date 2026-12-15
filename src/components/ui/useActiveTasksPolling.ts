import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

function isAppStateActive(state: AppStateStatus | string | null | undefined): boolean {
  return state !== 'background' && state !== 'inactive';
}

/**
 * Runs a single silent sync when active/focused or returning to foreground,
 * and schedules sequential chained polls while tasks remain active.
 */
export function useActiveTasksPolling(params: {
  enabled: boolean;
  hasActiveTasks: boolean;
  onSync: () => Promise<void>;
  intervalMs?: number;
}): void {
  const { enabled, hasActiveTasks, onSync, intervalMs = 4500 } = params;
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
    void onSyncRef.current().catch(() => undefined);
  }, [enabled, appActive]);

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
