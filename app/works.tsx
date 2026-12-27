import * as Haptics from 'expo-haptics';
import { useIsFocused, useRouter } from 'expo-router';
import { AlertCircle, Play, Plus } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { VideoCardPreview } from '@/components/ui/VideoCardPreview';
import { WorkPreviewModal } from '@/components/ui/WorkPreviewModal';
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
  isTaskPendingCompletion,
  resolveTaskPollingIntervalMs,
  resolveTaskProgressRatio,
} from '@/domain/influencer/task-lifecycle';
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
import { clearFailedThumbnailMemory } from '@/services/media/video-thumbnail-service';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore, type WorksFilter } from '@/stores/workbench-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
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

export default function WorksScreen() {
  const insets = useSafeAreaInsets();
  const accent = useThemeAccent();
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

  const { getRatio, recordDimensions, onImageLoad } = useMeasuredMediaRatios();
  const listRef = useRef<FlatList<AdaptiveGridRow<InfluencerTask>>>(null);

  const [previewTaskId, setPreviewTaskId] = useState<string | null>(null);
  const [runningSheetTaskId, setRunningSheetTaskId] = useState<string | null>(null);
  const [importSheetOpen, setImportSheetOpen] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const effectivePreviewTaskId =
    previewTaskId ?? (focused && pendingPreviewTaskId ? pendingPreviewTaskId : null);
  const previewTask = effectivePreviewTaskId
    ? works.find((w) => w.task_id === effectivePreviewTaskId) ?? null
    : null;
  const runningSheetTask = (() => {
    if (!runningSheetTaskId) return null;
    const found = works.find((w) => w.task_id === runningSheetTaskId) ?? null;
    return found && isTaskPendingCompletion(found) ? found : null;
  })();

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
    (opts?: { fresh?: boolean }) => useWorkbenchStore.getState().syncLiveTasks(opts),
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
      const label = formatActiveTaskStatusLabel(item);
      const progressRatio = resolveTaskProgressRatio(item);
      return (
        <SpringPressable
          key={item.task_id}
          accessibilityRole="button"
          accessibilityState={{ busy: true }}
          accessibilityLabel={`${item.title} ${label}，点击查看进度`}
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
              {item.title}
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
              星钻不足
            </Text>
          </View>
          <View style={styles.centerBox}>
            <Text style={styles.cardFailTitle} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.needCredits}>
              {requiredCredits > 0 ? `需要 ${requiredCredits} 星钻` : '余额不足，充值后重试'}
            </Text>
            <InkButton
              label="去充值"
              onPress={() =>
                useAuthStore.getState().openPaywall(requiredCredits, async () => {
                  if (isOptimisticTask(item)) {
                    await useWorkbenchStore.getState().retryOptimisticTask(item.task_id);
                    return;
                  }
                  useToastStore.getState().show('充值到账后可重新提交', 'success');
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
              {optimisticFailed ? '提交失败' : '已退回星钻'}
            </Text>
          </View>
          <View style={styles.centerBox}>
            <AlertCircle size={24} color={COLORS.textMuted} />
            <Text style={styles.cardFailTitle} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.failHint}>{optimisticFailed ? '点击查看或重试' : '点击查看原因'}</Text>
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
        accessibilityLabel={`查看作品 ${item.title}${isJustCompleted ? '，新完成' : ''}`}
        haptic
        pressScale={0.97}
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
            {item.title}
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
      onImageLoad,
      recentlyCompletedTaskIds,
      recordDimensions,
      refreshNonce,
      storageScope,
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
      { value: 'all' as const, label: '全部' },
      { value: 'video' as const, label: '视频' },
      { value: 'character' as const, label: '形象' },
      { value: 'running' as const, label: '进行中', hasDot: activeCount > 0 },
    ],
    [activeCount],
  );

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
          <Text style={styles.emptyTitle}>当前筛选下暂无作品</Text>
          {showMovedHint ? (
            <Text style={styles.emptyHint}>刚完成的任务已归入全部作品</Text>
          ) : null}
          <InkButton
            label="查看全部"
            variant="secondary"
            onPress={() => handleSetWorksFilter('all')}
          />
        </View>
      );
    }
    if (dataMode === 'live' && isGuest) {
      return (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>登录后查看云端作品</Text>
          <InkButton label="立即登录" onPress={() => useAuthStore.getState().openLoginGate('account')} />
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
            label="重新加载"
            onPress={() => void useWorkbenchStore.getState().syncLiveTasks({ fresh: true })}
          />
        </View>
      );
    }
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyTitle}>
          {dataMode === 'live' ? '暂无云端生成作品' : '暂无匹配作品'}
        </Text>
        <InkButton
          label="去拍同款"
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
        title="作品"
        leftKind="back"
        fallbackHref="/"
        rightAccessory={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="导入作品"
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setImportSheetOpen(true);
            }}
            style={({ pressed }) => [styles.importBtn, pressed && styles.pressed]}
          >
            <Plus size={15} color={COLORS.textPrimary} strokeWidth={2} />
            <Text style={styles.importBtnText}>导入</Text>
          </Pressable>
        }
      />

      <View style={styles.filterBar}>
        <SegmentedTrack<WorksFilter>
          value={worksFilter}
          onChange={handleSetWorksFilter}
          options={filterOptions}
        />
      </View>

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
                  同步失败，当前显示缓存作品
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="重试同步作品"
                onPress={() => void useWorkbenchStore.getState().syncLiveTasks({ fresh: true })}
                style={({ pressed }) => [styles.syncRetryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.syncRetryText}>重试</Text>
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
        ListEmptyComponent={renderEmptyState()}
        renderItem={renderWorksRow}
      />

      {/* Unified Work Preview & Delete Modal */}
      <WorkPreviewModal
        task={previewTask}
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
  filterBar: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  gridContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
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
