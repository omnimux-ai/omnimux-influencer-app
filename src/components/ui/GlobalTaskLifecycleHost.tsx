import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { usePathname, useRouter } from 'expo-router';
import { AlertCircle, CheckCircle2 } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { useActiveTasksPolling } from '@/components/ui/useActiveTasksPolling';
import {
  hasPendingWorkTasks,
  resolveTaskCompletionFeedbackPlan,
  resolveTaskPollingIntervalMs,
} from '@/domain/influencer/task-lifecycle';
import type { InfluencerTask } from '@/domain/influencer/types';
import { localizeTaskTitle } from '@/domain/influencer/mock-catalog-en';
import { resolveWorkCardMedia } from '@/domain/influencer/work-preview';
import { useLocale, useT } from '@/i18n';
import { useAuthStore } from '@/stores/auth-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, MOTION_SPRINGS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

const BANNER_AUTO_DISMISS_MS = 5000;

interface BannerDisplayState {
  id: string;
  kind: 'succeeded' | 'failed';
  message: string;
  primaryTask: InfluencerTask;
}

/**
 * Global background task poller and Apple iOS completion feedback coordinator.
 * - Keeps active Live task polling running on non-`/` and non-`/works` routes (zero idle traffic).
 * - Fires haptics + VoiceOver announcements on task completion/failure.
 * - Displays a floating completion pill (`allowLiquidGlass={false}` inside Animated opacity)
 *   only when the settled card is not already visible in place (`DESIGN.md §7.5`).
 */
export function GlobalTaskLifecycleHost() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const { reduceMotion } = useAccessibilityPrefs();

  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const loginGateOpen = useAuthStore((s) => s.loginGateOpen);
  const paywallOpen = useAuthStore((s) => s.paywallOpen);

  const works = useWorkbenchStore((s) => s.works);
  const worksFilter = useWorkbenchStore((s) => s.worksFilter);
  const pendingMultiviewTaskIds = useWorkbenchStore((s) => s.pendingMultiviewTaskIds);
  const tasksConsecutiveSyncErrors = useWorkbenchStore((s) => s.tasksConsecutiveSyncErrors);
  const latestTaskCompletionNotice = useWorkbenchStore((s) => s.latestTaskCompletionNotice);
  const syncLiveTasks = useWorkbenchStore((s) => s.syncLiveTasks);
  const acknowledgeCompletedTask = useWorkbenchStore((s) => s.acknowledgeCompletedTask);
  const dismissTaskCompletionNotice = useWorkbenchStore((s) => s.dismissTaskCompletionNotice);
  const setWorksFilter = useWorkbenchStore((s) => s.setWorksFilter);
  const requestWorkPreview = useWorkbenchStore((s) => s.requestWorkPreview);

  const hasActiveTasks = hasPendingWorkTasks(works, pendingMultiviewTaskIds);
  const pollIntervalMs =
    resolveTaskPollingIntervalMs(works, {
      hasPendingMultiview: Object.keys(pendingMultiviewTaskIds).length > 0,
      consecutiveErrors: tasksConsecutiveSyncErrors,
    }) ?? undefined;

  const isOwnedByScreenPoller = pathname === '/' || pathname === '/works';

  useActiveTasksPolling({
    enabled: dataMode === 'live' && !isGuest && hasActiveTasks && !isOwnedByScreenPoller,
    hasActiveTasks,
    intervalMs: pollIntervalMs,
    onSync: syncLiveTasks,
    syncOnMountWhenIdle: false,
    freshOnResume: true,
  });

  // Ensure foreground resume triggers a fresh sync even on routes without screen pollers.
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const wasBg = appStateRef.current === 'background' || appStateRef.current === 'inactive';
      appStateRef.current = nextState;
      if (wasBg && nextState === 'active') {
        const auth = useAuthStore.getState();
        const wb = useWorkbenchStore.getState();
        if (
          auth.dataMode === 'live' &&
          !auth.isGuest &&
          hasPendingWorkTasks(wb.works, wb.pendingMultiviewTaskIds)
        ) {
          void wb.syncLiveTasks({ fresh: true });
        }
      }
    });
    return () => sub.remove();
  }, []);

  const handledNoticeIdRef = useRef<string | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [opacityAnim] = useState(() => new Animated.Value(0));
  const [translateYAnim] = useState(() => new Animated.Value(-16));
  const [scaleAnim] = useState(() => new Animated.Value(0.95));

  const feedbackPlan = useMemo(() => {
    if (!latestTaskCompletionNotice) return null;
    const localizeList = (tasks: typeof latestTaskCompletionNotice.tasks) =>
      tasks.map((task) => ({
        ...task,
        title: localizeTaskTitle(task.title, locale),
      }));
    return resolveTaskCompletionFeedbackPlan({
      pathname,
      worksFilter,
      newlySucceeded:
        latestTaskCompletionNotice.kind === 'succeeded'
          ? localizeList(latestTaskCompletionNotice.tasks)
          : [],
      newlyFailed:
        latestTaskCompletionNotice.kind === 'failed'
          ? localizeList(latestTaskCompletionNotice.tasks)
          : [],
      locale,
    });
  }, [latestTaskCompletionNotice, pathname, worksFilter, locale]);

  const banner = useMemo<BannerDisplayState | null>(() => {
    if (
      !latestTaskCompletionNotice ||
      !feedbackPlan?.showFloatingBanner ||
      !feedbackPlan.bannerKind ||
      !feedbackPlan.bannerMessage ||
      !feedbackPlan.primaryTask
    ) {
      return null;
    }
    return {
      id: latestTaskCompletionNotice.id,
      kind: feedbackPlan.bannerKind,
      message: feedbackPlan.bannerMessage,
      primaryTask: feedbackPlan.primaryTask,
    };
  }, [latestTaskCompletionNotice, feedbackPlan]);

  const clearDismissTimer = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const hideBanner = useCallback(() => {
    clearDismissTimer();
    dismissTaskCompletionNotice();
  }, [clearDismissTimer, dismissTaskCompletionNotice]);

  useEffect(() => {
    return () => clearDismissTimer();
  }, [clearDismissTimer]);

  useEffect(() => {
    if (!latestTaskCompletionNotice || !feedbackPlan) return;
    if (handledNoticeIdRef.current === latestTaskCompletionNotice.id) return;
    handledNoticeIdRef.current = latestTaskCompletionNotice.id;

    if (Platform.OS !== 'web') {
      if (feedbackPlan.haptic === 'success') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => undefined,
        );
      } else if (feedbackPlan.haptic === 'error') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
          () => undefined,
        );
      }
      if (
        feedbackPlan.announcement &&
        typeof AccessibilityInfo.announceForAccessibility === 'function'
      ) {
        AccessibilityInfo.announceForAccessibility(feedbackPlan.announcement);
      }
    }

    clearDismissTimer();
    if (feedbackPlan.showFloatingBanner) {
      dismissTimerRef.current = setTimeout(() => {
        dismissTaskCompletionNotice();
      }, BANNER_AUTO_DISMISS_MS);
    } else {
      dismissTaskCompletionNotice();
    }
  }, [
    latestTaskCompletionNotice,
    feedbackPlan,
    clearDismissTimer,
    dismissTaskCompletionNotice,
  ]);

  useEffect(() => {
    if (!banner || loginGateOpen || paywallOpen) return;
    opacityAnim.stopAnimation();
    translateYAnim.stopAnimation();
    scaleAnim.stopAnimation();

    if (reduceMotion) {
      opacityAnim.setValue(1);
      translateYAnim.setValue(0);
      scaleAnim.setValue(1);
      return;
    }

    opacityAnim.setValue(0);
    translateYAnim.setValue(-16);
    scaleAnim.setValue(0.95);
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.spring(translateYAnim, {
        toValue: 0,
        ...MOTION_SPRINGS.toast,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        ...MOTION_SPRINGS.toast,
      }),
    ]).start();
  }, [banner, loginGateOpen, paywallOpen, reduceMotion, opacityAnim, translateYAnim, scaleAnim]);

  if (!banner || loginGateOpen || paywallOpen) {
    return null;
  }

  const previewMedia = resolveWorkCardMedia(banner.primaryTask);
  const poster =
    banner.kind === 'succeeded' ? previewMedia.posterSource : null;
  const thumbSource =
    poster !== null ? (typeof poster === 'string' ? { uri: poster } : poster) : null;

  const handlePressBanner = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    const targetTask = banner.primaryTask;
    hideBanner();
    acknowledgeCompletedTask(targetTask.task_id);
    setWorksFilter('all');
    requestWorkPreview(targetTask.task_id);
    if (pathname !== '/works') {
      router.push('/works');
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { top: Math.max(insets.top, 12) + 8 }]}
    >
      <Animated.View
        accessibilityRole="alert"
        accessibilityLiveRegion={banner.kind === 'failed' ? 'assertive' : 'polite'}
        style={[
          styles.animWrap,
          {
            opacity: opacityAnim,
            transform: [{ translateY: translateYAnim }, { scale: scaleAnim }],
          },
        ]}
      >
        <GlassSurface
          variant="floating"
          allowLiquidGlass={false}
          style={[
            styles.pill,
            {
              borderColor:
                banner.kind === 'failed' ? COLORS.errorBorder : accent.border,
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('layout.bannerTapView', { message: banner.message })}
            onPress={handlePressBanner}
            style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}
          >
            {thumbSource ? (
              <View style={styles.thumbWrap}>
                <Image
                  source={thumbSource}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition="top"
                  cachePolicy="disk"
                  enforceEarlyResizing
                />
              </View>
            ) : (
              <View style={styles.iconCircle}>
                {banner.kind === 'failed' ? (
                  <AlertCircle size={18} color={COLORS.error} strokeWidth={2} />
                ) : (
                  <CheckCircle2 size={18} color={COLORS.success} strokeWidth={2} />
                )}
              </View>
            )}
            <Text style={styles.message} numberOfLines={1}>
              {banner.message}
            </Text>
            <View
              style={[
                styles.actionPill,
                {
                  backgroundColor:
                    banner.kind === 'failed' ? COLORS.errorBg : accent.container,
                },
              ]}
            >
              <Text
                style={[
                  styles.actionText,
                  {
                    color:
                      banner.kind === 'failed' ? COLORS.errorText : accent.onContainer,
                  },
                ]}
              >
                {t('common.view')}
              </Text>
            </View>
          </Pressable>
        </GlassSurface>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 990,
    elevation: 28,
  },
  animWrap: {
    maxWidth: '100%',
    width: '100%',
  },
  pill: {
    borderRadius: RADII.pill,
    borderWidth: 1,
    overflow: 'hidden',
  },
  pressable: {
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 8,
    paddingRight: 8,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  thumbWrap: {
    ...SQUIRCLE,
    width: 32,
    height: 32,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceControl,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  actionPill: {
    paddingHorizontal: 12,
    height: 30,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.85,
  },
});
