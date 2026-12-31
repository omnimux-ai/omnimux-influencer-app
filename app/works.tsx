import * as Haptics from 'expo-haptics';
import { useIsFocused, useRouter } from 'expo-router';
import { AlertCircle, Check, ChevronDown, Play, Plus } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { VideoCardPreview } from '@/components/ui/VideoCardPreview';
import { WorkPreviewModal } from '@/components/ui/WorkPreviewModal';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { useActiveTasksPolling } from '@/components/ui/useActiveTasksPolling';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import { useMeasuredMediaRatios } from '@/components/ui/useMeasuredMediaRatios';
import { WorkImportSheet } from '@/components/works/WorkImportSheet';
import { LivePulseDot, WorkRunningProgressBar } from '@/components/works/WorkRunningProgressBar';
import { WorkRunningStatusSheet } from '@/components/works/WorkRunningStatusSheet';
import { resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import { isActiveTaskStatus } from '@/domain/influencer/live-adapters';
import { isOptimisticTask } from '@/domain/influencer/optimistic-tasks';
import {
  countPendingWorkTasks,
  hasPendingWorkTasks,
  IDLE_TASK_SYNC_STALE_MS,
  isTaskPendingCompletion,
  resolveTaskPollingIntervalMs,
} from '@/domain/influencer/task-lifecycle';
import { computeAsymptoticTaskProgress } from '@/domain/influencer/task-wait-guidance';
import type { InfluencerTask } from '@/domain/influencer/types';
import { isImageTaskKind, isVideoTaskKind } from '@/domain/influencer/upscale';
import {
  formatActiveTaskStatusLabel,
  groupAdaptiveGridRows,
  resolveRemoteTaskVideoUri,
  resolveTaskMediaAspectRatio,
  resolveVideoThumbnailCacheKey,
  resolveWorkCardMedia,
  shouldContainTaskImage,
  shouldPreferVideoFirstFramePreview,
  type AdaptiveGridRow,
} from '@/domain/influencer/work-preview';
import {
  isWorksFilterActive,
  resolveWorksFilterHeaderTitle,
  resolveWorksFilterOptionLabel,
  shouldShowWorksFilterTitleDot,
} from '@/domain/influencer/works-filter';
import { selectViewportWorkVideoPrewarmPlan } from '@/domain/influencer/works-video-prewarm';
import { localizeTaskTitle } from '@/domain/influencer/mock-catalog-en';
import { useLocale, useT } from '@/i18n';
import { getPrefetchNetworkMode } from '@/services/media/network-cost';
import { clearFailedThumbnailMemory } from '@/services/media/video-thumbnail-service';
import {
  clearPrebufferedWorkVideos,
  prebufferWorkVideo,
} from '@/services/media/work-video-prebuffer';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore, type WorksFilter } from '@/stores/workbench-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

const WORKS_RUNNING_SCRIM_STOPS = [
  { offset: '0%', color: COLORS.pureBlack, opacity: 0.28 },
  { offset: '52%', color: COLORS.pureBlack, opacity: 0 },
  { offset: '100%', color: COLORS.pureBlack, opacity: 0.84 },
] as const;

const WORKS_DONE_SCRIM_STOPS = [
  { offset: '0%', color: COLORS.pureBlack, opacity: 0.14 },
  { offset: '48%', color: COLORS.pureBlack, opacity: 0 },
  { offset: '100%', color: COLORS.pureBlack, opacity: 0.84 },
] as const;

const worksRowKeyExtractor = (row: AdaptiveGridRow<InfluencerTask>) => row.key;
const WORKS_VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 35,
  minimumViewTime: 180,
};
const WORKS_PREWARM_DEBOUNCE_MS = 300;

export default function WorksScreen() {
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useAccessibilityPrefs();
  const accent = useThemeAccent();
  const locale = useLocale();
  const t = useT();
  const router = useRouter();
  const focused = useIsFocused();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const token = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);

  const storageScope = resolveIdentityStorageScope({
    dataMode,
    isGuest,
    token,
    accountKey,
  });

  const works = useWorkbenchStore((s) => s.works);
  const worksFilter = useWorkbenchStore((s) => s.worksFilter);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const tasksSyncError = useWorkbenchStore((s) => s.tasksSyncError);
  const tasksLoadedOnce = useWorkbenchStore((s) => s.tasksLoadedOnce);
  const tasksHasMore = useWorkbenchStore((s) => s.tasksHasMore);
  const loadingMoreTasks = useWorkbenchStore((s) => s.loadingMoreTasks);
  const tasksLoadMoreError = useWorkbenchStore((s) => s.tasksLoadMoreError);
  const tasksConsecutiveSyncErrors = useWorkbenchStore((s) => s.tasksConsecutiveSyncErrors);
  const pendingMultiviewTaskIds = useWorkbenchStore((s) => s.pendingMultiviewTaskIds);
  const recentlyCompletedTaskIds = useWorkbenchStore((s) => s.recentlyCompletedTaskIds);
  const pendingPreviewTaskId = useWorkbenchStore((s) => s.pendingPreviewTaskId);
  const localVideoMetaByTaskId = useWorkbenchStore((s) => s.localVideoMetaByTaskId);
  const workMediaCacheEntries = useWorkbenchStore((s) => s.workMediaCacheEntries);

  const { getRatio, recordDimensions, onImageLoad } = useMeasuredMediaRatios();
  const listRef = useRef<FlatList<AdaptiveGridRow<InfluencerTask>>>(null);

  const [previewTaskId, setPreviewTaskId] = useState<string | null>(null);
  const [runningSheetTaskId, setRunningSheetTaskId] = useState<string | null>(null);
  const [importSheetOpen, setImportSheetOpen] = useState(false);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [menuAnim] = useState(() => new Animated.Value(0));
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const isFilterMenuVisible = focused && filterMenuOpen;

  useEffect(() => {
    menuAnim.stopAnimation();
    const target = isFilterMenuVisible ? 1 : 0;
    if (reduceMotion) {
      menuAnim.setValue(target);
      return;
    }
    Animated.timing(menuAnim, {
      toValue: target,
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [isFilterMenuVisible, reduceMotion, menuAnim]);

  useEffect(() => {
    if (!isFilterMenuVisible || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setFilterMenuOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [isFilterMenuVisible]);
  const effectivePreviewTaskId =
    previewTaskId ?? (focused && pendingPreviewTaskId ? pendingPreviewTaskId : null);
  const previewTask = effectivePreviewTaskId
    ? works.find((w) => w.task_id === effectivePreviewTaskId) ?? null
    : null;
  const watchedRunningTask = runningSheetTaskId
    ? works.find((w) => w.task_id === runningSheetTaskId) ?? null
    : null;
  if (runningSheetTaskId && watchedRunningTask && !isTaskPendingCompletion(watchedRunningTask)) {
    setRunningSheetTaskId(null);
    if (watchedRunningTask.status === 'succeeded') {
      setPreviewTaskId(watchedRunningTask.task_id);
    }
  }
  const runningSheetTask =
    watchedRunningTask && isTaskPendingCompletion(watchedRunningTask)
      ? watchedRunningTask
      : null;

  // Acknowledge unread highlight once the floating completion pill or running sheet hands off preview.
  useEffect(() => {
    if (!focused || !effectivePreviewTaskId) return;
    useWorkbenchStore.getState().acknowledgeCompletedTask(effectivePreviewTaskId);
  }, [focused, effectivePreviewTaskId]);

  // Acknowledge unread highlight once the floating completion pill hands off preview.
  useEffect(() => {
    if (!focused || !pendingPreviewTaskId) return;
    useWorkbenchStore.getState().acknowledgeCompletedTask(pendingPreviewTaskId);
  }, [focused, pendingPreviewTaskId]);

  const activeCount = useMemo(() => countPendingWorkTasks(works), [works]);
  const hasActiveTasks = useMemo(
    () => hasPendingWorkTasks(works, pendingMultiviewTaskIds),
    [works, pendingMultiviewTaskIds],
  );
  const pollIntervalMs = useMemo(
    () =>
      resolveTaskPollingIntervalMs(works, {
        hasPendingMultiview: Object.keys(pendingMultiviewTaskIds).length > 0,
        consecutiveErrors: tasksConsecutiveSyncErrors,
      }) ?? undefined,
    [works, pendingMultiviewTaskIds, tasksConsecutiveSyncErrors],
  );

  const handleSyncLiveTasks = useCallback(
    (opts?: { fresh?: boolean; staleTimeMs?: number }) =>
      useWorkbenchStore.getState().syncLiveTasks(opts),
    [],
  );

  const handleLoadMoreLiveTasks = useCallback(
    () => useWorkbenchStore.getState().loadMoreLiveTasks(),
    [],
  );

  const handleSetWorksFilter = useCallback(
    (filter: WorksFilter) => useWorkbenchStore.getState().setWorksFilter(filter),
    [],
  );

  useActiveTasksPolling({
    enabled: focused && dataMode === 'live' && !isGuest,
    hasActiveTasks,
    intervalMs: pollIntervalMs,
    onSync: handleSyncLiveTasks,
    idleStaleTimeMs: IDLE_TASK_SYNC_STALE_MS,
  });

  const handleManualRefresh = async () => {
    if (manualRefreshing) return;
    clearFailedThumbnailMemory();
    setRefreshNonce((n) => n + 1);
    if (dataMode !== 'live' || isGuest) {
      return;
    }
    setManualRefreshing(true);
    try {
      await Promise.allSettled([
        useWorkbenchStore.getState().syncLiveTasks({ fresh: true }),
        useAuthStore.getState().refreshProfile(),
      ]);
    } finally {
      setManualRefreshing(false);
    }
  };

  const filtered = useMemo(
    () =>
      works.filter((w) => {
        if (worksFilter === 'character') return isImageTaskKind(w.kind);
        if (worksFilter === 'video') return isVideoTaskKind(w.kind);
        if (worksFilter === 'running') {
          return isTaskPendingCompletion(w);
        }
        return true;
      }),
    [works, worksFilter],
  );

  const rows = useMemo(
    () =>
      groupAdaptiveGridRows(filtered, {
        getKey: (item) => item.task_id,
        getAspectRatio: (item) => {
          const media = resolveWorkCardMedia(item);
          const preferFirstFrame = shouldPreferVideoFirstFramePreview(item);
          const thumbCacheKey = resolveVideoThumbnailCacheKey(item);
          const measuredRatio =
            getRatio(thumbCacheKey ?? media.videoPreviewUri) ??
            (preferFirstFrame ? null : getRatio(media.posterSource ?? item.image_uri));
          return resolveTaskMediaAspectRatio(item, measuredRatio);
        },
        canDeferWide: (item) => !isActiveTaskStatus(item.status),
      }),
    [filtered, getRatio],
  );

  const pagination = useLazyListPagination({
    enabled: focused && dataMode === 'live' && !isGuest,
    axis: 'vertical',
    hasLoadedInitial: tasksLoadedOnce,
    hasMore: tasksHasMore,
    loading: syncingTasks,
    loadingMore: loadingMoreTasks,
    hasError: Boolean(tasksLoadMoreError),
    itemsCount: rows.length,
    resetKey: `${dataMode}:${worksFilter}`,
    onLoadMore: handleLoadMoreLiveTasks,
  });

  const prewarmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastViewableRowIndicesRef = useRef<number[]>([]);
  const prewarmCtxRef = useRef({
    rows,
    workMediaCacheEntries,
    token,
    storageScope,
    focused,
    previewOpen: Boolean(effectivePreviewTaskId),
    dataMode,
    isGuest,
  });

  useEffect(() => {
    prewarmCtxRef.current = {
      rows,
      workMediaCacheEntries,
      token,
      storageScope,
      focused,
      previewOpen: Boolean(effectivePreviewTaskId),
      dataMode,
      isGuest,
    };
  }, [
    rows,
    workMediaCacheEntries,
    token,
    storageScope,
    focused,
    effectivePreviewTaskId,
    dataMode,
    isGuest,
  ]);

  const scheduleViewportPrewarm = useCallback((rowIndices?: readonly number[]) => {
    if (Platform.OS === 'web') return;
    if (prewarmTimerRef.current) {
      clearTimeout(prewarmTimerRef.current);
    }
    prewarmTimerRef.current = setTimeout(() => {
      prewarmTimerRef.current = null;
      const ctx = prewarmCtxRef.current;
      if (!ctx.focused || ctx.previewOpen || ctx.rows.length === 0) return;

      const baseIndices =
        rowIndices && rowIndices.length > 0 ? rowIndices : [0, 1, 2];
      let maxIndex = -1;
      const targetIndices = new Set<number>();
      for (const idx of baseIndices) {
        if (idx >= 0 && idx < ctx.rows.length) {
          targetIndices.add(idx);
          if (idx > maxIndex) maxIndex = idx;
        }
      }
      if (maxIndex >= 0 && maxIndex + 1 < ctx.rows.length) {
        targetIndices.add(maxIndex + 1);
      }

      const visibleTasks: InfluencerTask[] = [];
      for (const idx of Array.from(targetIndices).sort((a, b) => a - b)) {
        const row = ctx.rows[idx];
        if (!row) continue;
        if (row.kind === 'wide') {
          visibleTasks.push(row.item);
        } else {
          visibleTasks.push(...row.items);
        }
      }

      const networkMode = getPrefetchNetworkMode();
      const plan = selectViewportWorkVideoPrewarmPlan({
        visibleTasks,
        entries: ctx.workMediaCacheEntries,
        networkMode,
      });

      if (ctx.dataMode === 'live' && !ctx.isGuest && plan.wifiCacheTaskIds.length > 0) {
        useWorkbenchStore.getState().prewarmVisibleWorkVideos(plan.wifiCacheTaskIds);
      }

      for (const task of plan.headPrebufferTasks) {
        const remoteUri = resolveRemoteTaskVideoUri(task);
        if (!remoteUri || remoteUri.startsWith('file://')) continue;
        prebufferWorkVideo({
          uri: remoteUri,
          authToken: ctx.token,
          cacheKey: resolveVideoThumbnailCacheKey(task),
          scope: ctx.storageScope,
          networkMode,
        });
      }
    }, WORKS_PREWARM_DEBOUNCE_MS);
  }, []);

  const handleViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: readonly { index?: number | null }[] }) => {
      const indices: number[] = [];
      for (const tokenItem of viewableItems) {
        if (typeof tokenItem.index === 'number') {
          indices.push(tokenItem.index);
        }
      }
      lastViewableRowIndicesRef.current = indices;
      scheduleViewportPrewarm(indices);
    },
    [scheduleViewportPrewarm],
  );

  const hasRows = rows.length > 0;
  useEffect(() => {
    if (!focused || effectivePreviewTaskId) {
      if (prewarmTimerRef.current) {
        clearTimeout(prewarmTimerRef.current);
        prewarmTimerRef.current = null;
      }
      if (!focused && !effectivePreviewTaskId) {
        clearPrebufferedWorkVideos(storageScope);
      }
      return;
    }
    if (hasRows) {
      scheduleViewportPrewarm(lastViewableRowIndicesRef.current);
    }
  }, [focused, effectivePreviewTaskId, worksFilter, hasRows, scheduleViewportPrewarm, storageScope]);

  useEffect(() => {
    return () => {
      if (prewarmTimerRef.current) {
        clearTimeout(prewarmTimerRef.current);
        prewarmTimerRef.current = null;
      }
    };
  }, []);

  const renderCard = useCallback(
    (
      item: InfluencerTask,
      layout: { kind: 'wide'; aspectRatio: number } | { kind: 'portrait' },
    ) => {
    const cardStyle =
      layout.kind === 'wide'
        ? [styles.card, styles.cardWide, { aspectRatio: layout.aspectRatio }]
        : [styles.card, styles.cardPortrait];

    const isRunning = isTaskPendingCompletion(item);

    if (isRunning) {
      const label = formatActiveTaskStatusLabel(item, { locale });
      const displayTitle = localizeTaskTitle(item.title, locale);
      const progressRatio = computeAsymptoticTaskProgress({
        status: item.status,
        rawProgress: item.progress,
        createdAt: item.created_at,
        kind: item.kind,
        mode: item.mode,
        submissionPhase: item.submission_phase,
      });
      return (
        <SpringPressable
          key={item.task_id}
          accessibilityRole="button"
          accessibilityState={{ busy: true }}
          accessibilityLabel={t('works.runningA11y', { title: displayTitle, label })}
          haptic
          pressScale={0.98}
          onPress={() => setRunningSheetTaskId(item.task_id)}
          containerStyle={layout.kind === 'wide' ? styles.cardWide : styles.pairSpacer}
          style={[cardStyle, layout.kind === 'portrait' && styles.cardPortraitFill]}
        >
          {item.image_uri ? (
            <AmbientMediaImage
              source={item.image_uri}
              fit={layout.kind === 'wide' ? 'ambient-contain' : 'cover'}
              contentPosition={layout.kind === 'wide' ? 'center' : 'top'}
              blurRadius={14}
              opacity={0.35}
              loadingPlaceholder="none"
              onLoad={onImageLoad(item.image_uri)}
            />
          ) : (
            <ActivityIndicator size="small" color={COLORS.textMuted} />
          )}
          <GradientScrim stops={WORKS_RUNNING_SCRIM_STOPS} />
          <View style={styles.statusHeader}>
            <View style={styles.statusLabelRow}>
              <LivePulseDot color={accent.primary} />
              <Text style={[styles.statusText, { color: accent.light }]} numberOfLines={1}>
                {label}
              </Text>
            </View>
          </View>
          <View style={styles.bottomBar}>
            <Text style={styles.workTitle} numberOfLines={1}>
              {displayTitle}
            </Text>
          </View>
          <WorkRunningProgressBar ratio={progressRatio} />
        </SpringPressable>
      );
    }

    if (item.status === 'failed_credits') {
      const hasKnownCredits = typeof item.needed_credits === 'number' && item.needed_credits > 0;
      const requiredCredits = hasKnownCredits ? item.needed_credits! : isOptimisticTask(item) ? 0 : 35;
      return (
        <View key={item.task_id} style={cardStyle}>
          <View style={styles.statusHeader}>
            <Text style={[styles.statusText, { color: COLORS.warning }]} numberOfLines={1}>
              {t('currency.insufficient')}
            </Text>
          </View>
          <View style={styles.centerBox}>
            <Text style={styles.cardFailTitle} numberOfLines={1}>
              {localizeTaskTitle(item.title, locale)}
            </Text>
            <Text style={styles.needCredits}>
              {requiredCredits > 0
                ? t('currency.needed', { count: requiredCredits })
                : t('currency.insufficientRetry')}
            </Text>
            <InkButton
              label={t('currency.goTopUp')}
              onPress={() =>
                useAuthStore.getState().openPaywall(requiredCredits, async () => {
                  if (isOptimisticTask(item)) {
                    await useWorkbenchStore.getState().retryOptimisticTask(item.task_id);
                    return;
                  }
                  useToastStore.getState().show(t('currency.topUpRetryToast'), 'success');
                })
              }
              style={{ paddingHorizontal: 14 }}
            />
          </View>
        </View>
      );
    }

    if (item.status === 'failed') {
      const optimisticFailed = isOptimisticTask(item);
      return (
        <Pressable
          key={item.task_id}
          accessibilityRole="button"
          onPress={() => setPreviewTaskId(item.task_id)}
          style={cardStyle}
        >
          <View style={styles.statusHeader}>
            <Text style={[styles.statusText, { color: COLORS.error }]} numberOfLines={1}>
              {optimisticFailed ? t('works.submitFailed') : t('currency.refunded')}
            </Text>
          </View>
          <View style={styles.centerBox}>
            <AlertCircle size={24} color={COLORS.textMuted} />
            <Text style={styles.cardFailTitle} numberOfLines={1}>
              {localizeTaskTitle(item.title, locale)}
            </Text>
            <Text style={styles.failHint}>
              {optimisticFailed ? t('works.tapRetry') : t('works.tapReason')}
            </Text>
          </View>
        </Pressable>
      );
    }

    const media = resolveWorkCardMedia(item);
    const preferFirstFrame = shouldPreferVideoFirstFramePreview(item);
    const effectivePosterSource = preferFirstFrame ? null : media.posterSource;
    const thumbCacheKey = resolveVideoThumbnailCacheKey(item);
    const remoteVideoUri = resolveRemoteTaskVideoUri(item);
    const measuredRatio =
      getRatio(thumbCacheKey ?? media.videoPreviewUri) ??
      (preferFirstFrame ? null : getRatio(effectivePosterSource));
    const useContain =
      layout.kind === 'wide' || shouldContainTaskImage(item, { measuredRatio });
    const isJustCompleted = Boolean(recentlyCompletedTaskIds[item.task_id]);
    const transitionPlaceholder =
      localVideoMetaByTaskId[item.task_id]?.cover ?? media.posterSource ?? null;

    return (
      <SpringPressable
        key={item.task_id}
        accessibilityRole="button"
        accessibilityLabel={
          isJustCompleted
            ? t('works.viewWorkJustDoneA11y', { title: localizeTaskTitle(item.title, locale) })
            : t('works.viewWorkA11y', { title: localizeTaskTitle(item.title, locale) })
        }
        haptic
        pressScale={0.97}
        onPressIn={() => {
          if (
            Platform.OS !== 'web' &&
            media.videoPreviewUri &&
            !media.videoPreviewUri.startsWith('file://')
          ) {
            prebufferWorkVideo({
              uri: media.videoPreviewUri,
              authToken: token,
              cacheKey: thumbCacheKey,
              scope: storageScope,
              networkMode: getPrefetchNetworkMode(),
            });
          }
        }}
        onPress={() => {
          if (isJustCompleted) {
            useWorkbenchStore.getState().acknowledgeCompletedTask(item.task_id);
          }
          setPreviewTaskId(item.task_id);
        }}
        containerStyle={layout.kind === 'wide' ? styles.cardWide : styles.pairSpacer}
        style={[
          cardStyle,
          layout.kind === 'portrait' && styles.cardPortraitFill,
          isJustCompleted && { borderColor: accent.border, borderWidth: 1.5 },
        ]}
      >
        {effectivePosterSource !== null ? (
          <AmbientMediaImage
            source={effectivePosterSource}
            fit={useContain ? 'ambient-contain' : 'cover'}
            contentPosition={useContain ? 'center' : 'top'}
            blurRadius={14}
            onLoad={onImageLoad(effectivePosterSource)}
          />
        ) : isVideoTaskKind(item.kind) && !media.videoPreviewUri ? (
          <Play size={26} color={COLORS.textSecondary} />
        ) : null}
        {(preferFirstFrame || effectivePosterSource === null) && media.videoPreviewUri ? (
          <VideoCardPreview
            key={item.task_id}
            uri={media.videoPreviewUri}
            fallbackUri={
              remoteVideoUri && remoteVideoUri !== media.videoPreviewUri
                ? remoteVideoUri
                : null
            }
            cacheKey={thumbCacheKey}
            authToken={token}
            placeholderSource={transitionPlaceholder}
            scope={storageScope}
            priority={isJustCompleted}
            refreshNonce={refreshNonce}
            mode="thumbnail"
            active={false}
            contentFit={useContain ? 'contain' : 'cover'}
            onCacheInvalidated={() =>
              useWorkbenchStore.getState().invalidateWorkMediaCache(item.task_id, 'video')
            }
            onMediaDimensions={(w, h) =>
              recordDimensions(thumbCacheKey ?? media.videoPreviewUri, w, h)
            }
          />
        ) : null}
        <GradientScrim stops={WORKS_DONE_SCRIM_STOPS} />

        <View style={styles.bottomBar}>
          {isJustCompleted ? (
            <View style={[styles.completedUnreadDot, { backgroundColor: accent.primary }]} />
          ) : null}
          <Text style={styles.workTitle} numberOfLines={1}>
            {localizeTaskTitle(item.title, locale)}
          </Text>
        </View>
      </SpringPressable>
    );
    },
    [
      accent.border,
      accent.light,
      accent.primary,
      getRatio,
      localVideoMetaByTaskId,
      locale,
      onImageLoad,
      recentlyCompletedTaskIds,
      recordDimensions,
      refreshNonce,
      setPreviewTaskId,
      setRunningSheetTaskId,
      storageScope,
      t,
      token,
    ],
  );

  const renderWorksRow = useCallback(
    ({ item: row }: { item: AdaptiveGridRow<InfluencerTask> }) => {
      if (row.kind === 'wide') {
        return renderCard(row.item, { kind: 'wide', aspectRatio: row.aspectRatio });
      }
      return (
        <View style={styles.gridRow}>
          {renderCard(row.items[0], { kind: 'portrait' })}
          {row.items[1] ? (
            renderCard(row.items[1], { kind: 'portrait' })
          ) : (
            <View style={styles.pairSpacer} />
          )}
        </View>
      );
    },
    [renderCard],
  );

  const filterOptions = useMemo(
    () => [
      { value: 'all' as const, label: resolveWorksFilterOptionLabel('all', locale) },
      { value: 'video' as const, label: resolveWorksFilterOptionLabel('video', locale) },
      { value: 'character' as const, label: resolveWorksFilterOptionLabel('character', locale) },
      {
        value: 'running' as const,
        label: resolveWorksFilterOptionLabel('running', locale),
        hasDot: activeCount > 0,
      },
    ],
    [activeCount, locale],
  );
  const headerTitle = resolveWorksFilterHeaderTitle(worksFilter, locale);
  const filterActive = isWorksFilterActive(worksFilter);
  const showTitleDot = shouldShowWorksFilterTitleDot(activeCount);
  const chevronRotate = menuAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });
  const popoverTranslateY = menuAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-6, 0],
  });
  const popoverTop =
    (headerHeight > 0 ? headerHeight : Math.max(insets.top + 6, 14) + TOUCH_TARGET_MIN + 10) + 6;

  const showStaleSyncBanner =
    dataMode === 'live' && !isGuest && Boolean(tasksSyncError) && works.length > 0;

  const renderEmptyState = () => {
    if (works.length > 0 && filtered.length === 0) {
      if (dataMode === 'live' && !isGuest && loadingMoreTasks) {
        return (
          <View style={styles.emptyBox}>
            <ActivityIndicator size="small" color={accent.primary} />
          </View>
        );
      }
      const showMovedHint =
        worksFilter === 'running' && Object.keys(recentlyCompletedTaskIds).length > 0;
      return (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>{t('works.emptyFilteredTitle')}</Text>
          {showMovedHint ? (
            <Text style={styles.emptyHint}>{t('works.emptyFilteredHint')}</Text>
          ) : null}
          <InkButton
            label={t('works.viewAll')}
            variant="secondary"
            onPress={() => handleSetWorksFilter('all')}
          />
        </View>
      );
    }
    if (dataMode === 'live' && isGuest) {
      return (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>{t('works.emptyGuestTitle')}</Text>
          <InkButton label={t('works.signInNow')} onPress={() => useAuthStore.getState().openLoginGate('account')} />
        </View>
      );
    }
    if (dataMode === 'live' && !tasksLoadedOnce && syncingTasks && works.length === 0) {
      return (
        <View style={styles.gridRow}>
          <View style={[styles.card, styles.cardPortrait]}>
            <ActivityIndicator size="small" color={COLORS.textSecondary} />
          </View>
          <View style={[styles.card, styles.cardPortrait]} />
        </View>
      );
    }
    if (dataMode === 'live' && tasksSyncError && works.length === 0) {
      return (
        <View style={styles.emptyBox}>
          <AlertCircle size={24} color={COLORS.error} />
          <Text style={styles.emptyTitle}>{tasksSyncError}</Text>
          <InkButton
            label={t('common.reload')}
            onPress={() => void useWorkbenchStore.getState().syncLiveTasks({ fresh: true })}
          />
        </View>
      );
    }
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyTitle}>
          {dataMode === 'live' ? t('works.emptyLive') : t('works.emptyMock')}
        </Text>
        <InkButton
          label={t('works.goCreate')}
          onPress={() => {
            useWorkbenchStore.getState().prepareRemake();
            router.push('/remake');
          }}
        />
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title={headerTitle}
        leftKind="back"
        fallbackHref="/"
        onHeaderLayout={setHeaderHeight}
        titleAccessory={
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={
              showTitleDot
                ? t('works.filterActiveA11y', { title: headerTitle, count: activeCount })
                : t('works.filterA11y', { title: headerTitle })
            }
            accessibilityState={{ expanded: isFilterMenuVisible }}
            haptic
            pressScale={0.96}
            onPress={() => setFilterMenuOpen((open) => !open)}
            style={[
              styles.titleTrigger,
              (filterActive || isFilterMenuVisible) && {
                backgroundColor: accent.container,
                borderColor: accent.border,
              },
            ]}
          >
            {showTitleDot ? (
              <View style={[styles.titleDot, { backgroundColor: accent.primary }]} />
            ) : null}
            <Text
              style={[
                styles.titleTriggerText,
                filterActive && { color: accent.light },
              ]}
              numberOfLines={1}
            >
              {headerTitle}
            </Text>
            <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
              <ChevronDown
                size={16}
                color={filterActive ? accent.light : COLORS.textSecondary}
                strokeWidth={2.2}
              />
            </Animated.View>
          </SpringPressable>
        }
        rightAccessory={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('works.importA11y')}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setFilterMenuOpen(false);
              setImportSheetOpen(true);
            }}
            style={({ pressed }) => [styles.importBtn, pressed && styles.pressed]}
          >
            <Plus size={15} color={COLORS.textPrimary} strokeWidth={2} />
            <Text style={styles.importBtnText}>{t('common.import')}</Text>
          </Pressable>
        }
      />

      {isFilterMenuVisible ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('works.collapseFilterA11y')}
            onPress={() => setFilterMenuOpen(false)}
            style={styles.filterBackdrop}
          />
          <Animated.View
            pointerEvents="box-none"
            style={[
              styles.filterPopoverWrap,
              {
                top: popoverTop,
                opacity: menuAnim,
                transform: [{ translateY: popoverTranslateY }],
              },
            ]}
          >
            <GlassSurface
              variant="floating"
              allowLiquidGlass={false}
              style={styles.filterPopover}
            >
              {filterOptions.map((opt) => {
                const selected = opt.value === worksFilter;
                const showCount = opt.value === 'running' && activeCount > 0;
                return (
                  <Pressable
                    key={opt.value}
                    accessibilityRole="menuitem"
                    accessibilityLabel={
                      showCount
                        ? t('works.filterCountA11y', { label: opt.label, count: activeCount })
                        : opt.label
                    }
                    accessibilityState={{ selected }}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      setFilterMenuOpen(false);
                      if (!selected) {
                        handleSetWorksFilter(opt.value);
                        listRef.current?.scrollToOffset({ offset: 0, animated: false });
                      }
                    }}
                    style={({ pressed }) => [
                      styles.filterOption,
                      selected && { backgroundColor: accent.container },
                      pressed && styles.filterOptionPressed,
                    ]}
                  >
                    <View style={styles.filterOptionLeft}>
                      <Text
                        style={[
                          styles.filterOptionLabel,
                          selected && { color: accent.light, fontWeight: '600' },
                        ]}
                      >
                        {opt.label}
                      </Text>
                      {opt.hasDot ? (
                        <View
                          style={[
                            styles.filterOptionDot,
                            { backgroundColor: accent.primary },
                          ]}
                        />
                      ) : null}
                    </View>
                    <View style={styles.filterOptionRight}>
                      {showCount ? (
                        <Text style={[styles.filterOptionCount, { color: accent.light }]}>
                          {activeCount}
                        </Text>
                      ) : null}
                      {selected ? (
                        <Check size={16} color={accent.primary} strokeWidth={2.4} />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </GlassSurface>
          </Animated.View>
        </>
      ) : null}

      <FlatList<AdaptiveGridRow<InfluencerTask>>
        ref={listRef}
        data={rows}
        keyExtractor={worksRowKeyExtractor}
        contentContainerStyle={[
          styles.gridContent,
          { paddingBottom: Math.max(insets.bottom + 16, 28) },
        ]}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        viewabilityConfig={WORKS_VIEWABILITY_CONFIG}
        onViewableItemsChanged={handleViewableItemsChanged}
        onEndReached={pagination.handleEndReached}
        onEndReachedThreshold={0.4}
        onLayout={pagination.handleLayout}
        onContentSizeChange={pagination.handleContentSizeChange}
        onScrollBeginDrag={pagination.handleScrollBeginDrag}
        ListHeaderComponent={
          showStaleSyncBanner ? (
            <View style={styles.syncErrorBanner}>
              <View style={styles.syncErrorLeft}>
                <AlertCircle size={16} color={COLORS.error} />
                <Text style={styles.syncErrorText} numberOfLines={1}>
                  {t('works.syncFailedCached')}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('works.retrySyncA11y')}
                onPress={() => void useWorkbenchStore.getState().syncLiveTasks({ fresh: true })}
                style={({ pressed }) => [styles.syncRetryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.syncRetryText}>{t('common.retry')}</Text>
              </Pressable>
            </View>
          ) : undefined
        }
        ListFooterComponent={
          dataMode === 'live' && !isGuest ? (
            <LazyLoadFooter
              loadingMore={loadingMoreTasks}
              error={Boolean(tasksLoadMoreError)}
              onRetry={() => void useWorkbenchStore.getState().loadMoreLiveTasks()}
            />
          ) : undefined
        }
        refreshControl={
          <RefreshControl
            refreshing={manualRefreshing}
            tintColor={accent.primary}
            onRefresh={() => void handleManualRefresh()}
          />
        }
        ListEmptyComponent={renderEmptyState}
        renderItem={renderWorksRow}
      />

      {/* Unified Work Preview & Delete Modal */}
      <WorkPreviewModal
        task={previewTask}
        tasks={filtered}
        onSelectTask={(nextId) => {
          useWorkbenchStore.getState().acknowledgeCompletedTask(nextId);
          setPreviewTaskId(nextId);
        }}
        onEndReached={
          dataMode === 'live' && !isGuest && tasksHasMore && !loadingMoreTasks
            ? () => void handleLoadMoreLiveTasks()
            : undefined
        }
        onClose={() => {
          setPreviewTaskId(null);
          if (pendingPreviewTaskId) {
            useWorkbenchStore.getState().consumePendingWorkPreview();
          }
        }}
      />

      <WorkRunningStatusSheet
        task={runningSheetTask}
        canRefresh={dataMode === 'live' && !isGuest}
        onClose={() => setRunningSheetTaskId(null)}
        onRefresh={async () => {
          await useWorkbenchStore.getState().syncLiveTasks({ fresh: true });
        }}
      />

      <WorkImportSheet
        visible={importSheetOpen}
        onClose={() => setImportSheetOpen(false)}
        onImported={() => {
          listRef.current?.scrollToOffset({ offset: 0, animated: true });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  importBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 12,
    paddingRight: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  importBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  titleTrigger: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  titleTriggerText: {
    ...TYPOGRAPHY.titlePage,
    color: COLORS.textPrimary,
  },
  titleDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
  },
  filterBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 30,
    backgroundColor: 'transparent',
  },
  filterPopoverWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 40,
  },
  filterPopover: {
    ...SQUIRCLE,
    width: 196,
    padding: 6,
    gap: 2,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  filterOption: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  filterOptionPressed: {
    backgroundColor: COLORS.surfaceTile,
  },
  filterOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterOptionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterOptionLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  filterOptionDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
  },
  filterOptionCount: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  gridContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 10,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pairSpacer: {
    flex: 1,
  },
  card: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardWide: {
    width: '100%',
  },
  cardPortrait: {
    flex: 1,
    aspectRatio: 3 / 4,
  },
  cardPortraitFill: {
    width: '100%',
    aspectRatio: 3 / 4,
  },
  statusHeader: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    zIndex: 2,
  },
  statusLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    textShadowColor: COLORS.textShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  completedUnreadDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
    marginBottom: 5,
    marginRight: 6,
  },
  centerBox: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
  },
  needCredits: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  cardFailTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  failHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  bottomBar: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  workTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  syncErrorBanner: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 4,
    borderRadius: RADII.card,
    backgroundColor: COLORS.errorBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  syncErrorLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  syncErrorText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  syncRetryBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  syncRetryText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.errorText,
  },
  emptyBox: {
    paddingTop: 72,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 14,
  },
  emptyTitle: {
    fontSize: 15,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  emptyHint: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
