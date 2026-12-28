import * as Haptics from 'expo-haptics';
import { useIsFocused, useRouter } from 'expo-router';
import {
  Check,
  Clapperboard,
  Download,
  ImagePlus,
  MoreHorizontal,
  Orbit,
  Pencil,
  Plus,
  Sparkles,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumImportSheet } from '@/components/identity/AlbumImportSheet';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import {
  FullscreenImageViewer,
  type FullscreenImageViewerActionItem,
} from '@/components/ui/FullscreenImageViewer';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { ModalActionNotice } from '@/components/ui/ModalActionNotice';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import { useMeasuredMediaRatios } from '@/components/ui/useMeasuredMediaRatios';
import { useMediaSaveAction } from '@/components/ui/useMediaSaveAction';
import { isMultiPanelViewMode } from '@/domain/influencer/identity-design';
import type { AlbumPhotoCandidate } from '@/domain/influencer/identity-import';
import {
  THUMB_ITEM_GAP,
  THUMB_ITEM_HEIGHT,
  THUMB_ITEM_WIDTH,
  computeIdentityStageMetrics,
  resolveIdentityStageIndex,
  resolveSnappedStageIndex,
} from '@/domain/influencer/identity-stage';
import { resolveIdentitySaveTarget } from '@/domain/influencer/media-save';
import { pinDefaultIdentityFirst } from '@/domain/influencer/remake-recipe';
import type { StreamerIdentity } from '@/domain/influencer/types';
import {
  resolveIdentityMediaAspectRatio,
  shouldContainIdentityImage,
} from '@/domain/influencer/work-preview';
import { pickIdentityImagesFromAlbum } from '@/services/api/album-picker';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import {
  COLORS,
  RADII,
  SPACING,
  SQUIRCLE,
  TOUCH_TARGET_MIN,
} from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

const THUMB_SLOT_STRIDE = THUMB_ITEM_WIDTH + THUMB_ITEM_GAP;
const identityKeyExtractor = (item: StreamerIdentity) => item.id;

function triggerLightImpact(): void {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

function getStudioRouteForIdentity(item: StreamerIdentity): '/identity-studio' {
  const targetRoute =
    item.aspectRatio === '3:2' || isMultiPanelViewMode(item.viewMode)
      ? '/identity-studio?view=three_view'
      : '/identity-studio';
  return targetRoute as '/identity-studio';
}

export default function IdentitiesLibraryScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { reduceMotion } = useAccessibilityPrefs();
  const accent = useThemeAccent();
  const router = useRouter();
  const focused = useIsFocused();
  const token = useAuthStore((s) => s.token);
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);

  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const submitting = useWorkbenchStore((s) => s.submitting);
  const tasksLoadedOnce = useWorkbenchStore((s) => s.tasksLoadedOnce);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const tasksHasMore = useWorkbenchStore((s) => s.tasksHasMore);
  const loadingMoreTasks = useWorkbenchStore((s) => s.loadingMoreTasks);
  const tasksLoadMoreError = useWorkbenchStore((s) => s.tasksLoadMoreError);

  const stageListRef = useRef<FlatList<StreamerIdentity>>(null);
  const thumbListRef = useRef<FlatList<StreamerIdentity>>(null);
  const [scrollX] = useState(() => new Animated.Value(0));
  const lastSnappedIndexRef = useRef(0);
  const programmaticTargetIndexRef = useRef<number | null>(null);
  const pendingScrollToIdRef = useRef<string | null>(null);
  const { getRatio, onImageLoad } = useMeasuredMediaRatios();

  const [activeIdentityId, setActiveIdentityId] = useState<string | null>(null);
  const [previewIdentityId, setPreviewIdentityId] = useState<string | null>(null);
  const [showingMultiView, setShowingMultiView] = useState(false);
  const [pickingAlbum, setPickingAlbum] = useState(false);
  const [createSheetOpen, setCreateSheetOpen] = useState(false);
  const [actionSheetIdentityId, setActionSheetIdentityId] = useState<string | null>(null);
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const orderedIdentities = useMemo(
    () => pinDefaultIdentityFirst(identities, defaultIdentityId),
    [identities, defaultIdentityId],
  );
  const orderedIds = useMemo(
    () => orderedIdentities.map((item) => item.id),
    [orderedIdentities],
  );
  const activeIndex = useMemo(
    () => resolveIdentityStageIndex(orderedIds, activeIdentityId, 0),
    [orderedIds, activeIdentityId],
  );
  const activeIdentity = orderedIdentities[activeIndex] ?? null;
  const isActiveDefault = Boolean(activeIdentity && activeIdentity.id === defaultIdentityId);

  const metrics = useMemo(
    () =>
      computeIdentityStageMetrics({
        windowWidth,
        windowHeight,
        topInset: insets.top,
        bottomInset: insets.bottom,
      }),
    [windowWidth, windowHeight, insets.top, insets.bottom],
  );

  const previewIdentity = useMemo(
    () => (previewIdentityId ? (identities.find((x) => x.id === previewIdentityId) ?? null) : null),
    [identities, previewIdentityId],
  );
  const actionSheetIdentity = useMemo(
    () =>
      actionSheetIdentityId
        ? (identities.find((x) => x.id === actionSheetIdentityId) ?? null)
        : null,
    [identities, actionSheetIdentityId],
  );

  const saveAction = useMediaSaveAction({
    targetKey: previewIdentity
      ? `${previewIdentity.id}:${showingMultiView ? 'mv' : 'main'}`
      : null,
  });
  const savingMedia = saveAction.busy;
  const [importDraftPhotos, setImportDraftPhotos] = useState<AlbumPhotoCandidate[]>([]);
  const [importSheetOpen, setImportSheetOpen] = useState(false);
  const pendingPostDismissRef = useRef<(() => void) | null>(null);
  const pendingPostDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPendingPostDismiss = useCallback(() => {
    if (pendingPostDismissTimerRef.current) {
      clearTimeout(pendingPostDismissTimerRef.current);
      pendingPostDismissTimerRef.current = null;
    }
    const action = pendingPostDismissRef.current;
    if (!action) return;
    pendingPostDismissRef.current = null;
    action();
  }, []);

  useEffect(() => {
    return () => {
      if (pendingPostDismissTimerRef.current) {
        clearTimeout(pendingPostDismissTimerRef.current);
        pendingPostDismissTimerRef.current = null;
      }
      pendingPostDismissRef.current = null;
    };
  }, []);

  const closePreviewAndRun = useCallback(
    (action: () => void) => {
      saveAction.reset();
      pendingPostDismissRef.current = action;
      setPreviewIdentityId(null);
      if (pendingPostDismissTimerRef.current) {
        clearTimeout(pendingPostDismissTimerRef.current);
      }
      pendingPostDismissTimerRef.current = setTimeout(
        flushPendingPostDismiss,
        Platform.OS === 'ios' ? 380 : 60,
      );
    },
    [flushPendingPostDismiss, saveAction],
  );

  useEffect(() => {
    lastSnappedIndexRef.current = activeIndex;
    if (orderedIdentities.length === 0) return;
    thumbListRef.current?.scrollToIndex({
      index: activeIndex,
      viewPosition: 0.5,
      animated: !reduceMotion,
    });
  }, [activeIndex, orderedIdentities.length, reduceMotion]);

  const handleLoadMoreLiveTasks = useCallback(
    () => useWorkbenchStore.getState().loadMoreLiveTasks(),
    [],
  );

  const pagination = useLazyListPagination({
    enabled: focused && dataMode === 'live' && !isGuest,
    axis: 'horizontal',
    hasLoadedInitial: tasksLoadedOnce,
    hasMore: tasksHasMore,
    loading: syncingTasks,
    loadingMore: loadingMoreTasks,
    hasError: Boolean(tasksLoadMoreError),
    itemsCount: orderedIdentities.length,
    resetKey: dataMode,
    onLoadMore: handleLoadMoreLiveTasks,
  });

  const scrollToStageIndex = useCallback(
    (index: number, animated = !reduceMotion) => {
      const clamped = Math.max(0, Math.min(orderedIdentities.length - 1, index));
      const target = orderedIdentities[clamped];
      if (!target) return;
      lastSnappedIndexRef.current = clamped;
      programmaticTargetIndexRef.current = animated ? clamped : null;
      setActiveIdentityId(target.id);
      stageListRef.current?.scrollToOffset({
        offset: clamped * metrics.snapInterval,
        animated,
      });
    },
    [metrics.snapInterval, orderedIdentities, reduceMotion],
  );

  useEffect(() => {
    const pendingId = pendingScrollToIdRef.current;
    if (!pendingId) return;
    const idx = orderedIds.indexOf(pendingId);
    if (idx < 0) return;
    pendingScrollToIdRef.current = null;
    lastSnappedIndexRef.current = idx;
    programmaticTargetIndexRef.current = !reduceMotion ? idx : null;
    stageListRef.current?.scrollToOffset({
      offset: idx * metrics.snapInterval,
      animated: !reduceMotion,
    });
  }, [metrics.snapInterval, orderedIds, reduceMotion]);

  useEffect(() => {
    const id = scrollX.addListener(({ value }) => {
      const nextIdx = resolveSnappedStageIndex(
        value,
        metrics.snapInterval,
        orderedIdentities.length,
      );
      if (programmaticTargetIndexRef.current !== null) {
        if (nextIdx !== programmaticTargetIndexRef.current) {
          return;
        }
        programmaticTargetIndexRef.current = null;
      }
      if (nextIdx !== lastSnappedIndexRef.current) {
        lastSnappedIndexRef.current = nextIdx;
        const nextItem = orderedIdentities[nextIdx];
        if (nextItem) {
          setActiveIdentityId(nextItem.id);
        }
      }
    });
    return () => {
      scrollX.removeListener(id);
    };
  }, [metrics.snapInterval, orderedIdentities, scrollX]);

  const handleStageScrollBeginDrag = useCallback(() => {
    programmaticTargetIndexRef.current = null;
    pagination.handleScrollBeginDrag();
  }, [pagination]);

  const handleStageScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      programmaticTargetIndexRef.current = null;
      const nextIdx = resolveSnappedStageIndex(
        event.nativeEvent.contentOffset.x,
        metrics.snapInterval,
        orderedIdentities.length,
      );
      if (nextIdx !== lastSnappedIndexRef.current) {
        lastSnappedIndexRef.current = nextIdx;
        const nextItem = orderedIdentities[nextIdx];
        if (nextItem) {
          setActiveIdentityId(nextItem.id);
        }
      }
    },
    [metrics.snapInterval, orderedIdentities],
  );

  const stageScrollHandler = useMemo(
    () =>
      Animated.event(
        [{ nativeEvent: { contentOffset: { x: scrollX } } }],
        { useNativeDriver: true },
      ),
    [scrollX],
  );

  const handleSetDefault = useCallback((id: string) => {
    triggerLightImpact();
    useWorkbenchStore.getState().setDefaultIdentity(id);
    setActiveIdentityId(id);
    lastSnappedIndexRef.current = 0;
    programmaticTargetIndexRef.current = 0;
    stageListRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  const handleRemake = useCallback(
    (id: string) => {
      useWorkbenchStore.getState().prepareRemake({ identityId: id });
      router.push('/remake');
    },
    [router],
  );

  const handleRefine = useCallback(
    (item: StreamerIdentity) => {
      useWorkbenchStore.getState().prepareStudio('prefill', item.id);
      router.push(getStudioRouteForIdentity(item));
    },
    [router],
  );

  const handleOpenPreview = useCallback((id: string) => {
    setShowingMultiView(false);
    setPreviewIdentityId(id);
  }, []);

  const handleOpenQuickActions = useCallback((id: string, haptic = false) => {
    if (haptic) triggerLightImpact();
    setActionSheetIdentityId(id);
  }, []);

  const activePreviewSource = previewIdentity
    ? showingMultiView && previewIdentity.multiviewAsset
      ? previewIdentity.multiviewAsset
      : previewIdentity.previewAsset
    : null;
  const previewMeasuredRatio = getRatio(activePreviewSource);
  const previewResolvedRatio = resolveIdentityMediaAspectRatio(
    previewIdentity,
    previewMeasuredRatio,
  );
  const effectivePreviewRatio = showingMultiView
    ? (previewMeasuredRatio ?? 16 / 9)
    : previewResolvedRatio;

  const handleSaveIdentity = () => {
    if (!previewIdentity || activePreviewSource === null) return;
    void saveAction.runSave(
      () => resolveIdentitySaveTarget(previewIdentity, showingMultiView),
      token,
    );
  };

  const openRenameForIdentity = (item: StreamerIdentity) => {
    closePreviewAndRun(() => {
      setRenameDraft(item.name);
      setRenameTargetId(item.id);
    });
  };

  const handleConfirmRename = () => {
    if (!renameTargetId) return;
    const ok = useWorkbenchStore.getState().renameIdentity(renameTargetId, renameDraft);
    if (ok) {
      setRenameTargetId(null);
    }
  };

  const identityCenterActions: FullscreenImageViewerActionItem[] = previewIdentity
    ? [
        {
          key: 'save',
          label: saveAction.phase === 'idle' ? '保存' : saveAction.label,
          accessibilityLabel: saveAction.label,
          tone: saveAction.phase === 'saved' ? 'success' : 'default',
          loading: savingMedia,
          icon:
            saveAction.phase === 'saved' ? (
              <Check size={18} color={COLORS.success} strokeWidth={2.2} />
            ) : (
              <Download size={18} color={COLORS.textPrimary} strokeWidth={1.85} />
            ),
          onPress: handleSaveIdentity,
        },
        {
          key: 'refine',
          label: '微调重绘',
          accessibilityLabel: '微调重绘',
          disabled: savingMedia,
          icon: <Sparkles size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
          onPress: () => {
            const target = previewIdentity;
            closePreviewAndRun(() => {
              handleRefine(target);
            });
          },
        },
        ...(previewIdentity.multiviewAsset
          ? [
              {
                key: 'multiview-toggle',
                label: showingMultiView ? '看主图' : '360° 图',
                accessibilityLabel: showingMultiView ? '查看主图' : '360° 定妆图',
                tone: (showingMultiView ? 'active' : 'default') as 'active' | 'default',
                disabled: savingMedia,
                icon: (
                  <Orbit
                    size={18}
                    color={showingMultiView ? accent.primary : COLORS.textPrimary}
                    strokeWidth={1.85}
                  />
                ),
                onPress: () => setShowingMultiView((v) => !v),
              },
            ]
          : []),
        {
          key: 'remake',
          label: '去复刻',
          accessibilityLabel: '去复刻',
          disabled: savingMedia,
          icon: <Clapperboard size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
          onPress: () => {
            const targetId = previewIdentity.id;
            closePreviewAndRun(() => {
              handleRemake(targetId);
            });
          },
        },
      ]
    : [];

  const identityMoreActions: FullscreenImageViewerActionItem[] = previewIdentity
    ? [
        {
          key: 'rename',
          label: '重命名',
          accessibilityLabel: '重命名形象',
          disabled: savingMedia,
          icon: <Pencil size={16} color={COLORS.textPrimary} strokeWidth={1.9} />,
          onPress: () => openRenameForIdentity(previewIdentity),
        },
      ]
    : [];

  const handleStartAlbumImport = async () => {
    if (pickingAlbum || submitting) return;
    setPickingAlbum(true);
    const showToast = useToastStore.getState().show;
    try {
      const res = await pickIdentityImagesFromAlbum({ limit: 3 });
      if (res.status === 'error') {
        showToast(res.reason, 'error');
        return;
      }
      if (res.status === 'picked') {
        if (res.skippedCount > 0 && res.firstError) {
          showToast(`已跳过 ${res.skippedCount} 张不符合要求的图片：${res.firstError}`, 'info');
        }
        setImportDraftPhotos(res.images);
        setImportSheetOpen(true);
      }
    } finally {
      setPickingAlbum(false);
    }
  };

  const getStageItemLayout = useCallback(
    (_data: ArrayLike<StreamerIdentity> | null | undefined, index: number) => ({
      length: metrics.snapInterval,
      offset: metrics.snapInterval * index,
      index,
    }),
    [metrics.snapInterval],
  );

  const getThumbItemLayout = useCallback(
    (_data: ArrayLike<StreamerIdentity> | null | undefined, index: number) => ({
      length: THUMB_SLOT_STRIDE,
      offset: THUMB_SLOT_STRIDE * index,
      index,
    }),
    [],
  );

  const renderStageItem = useCallback(
    ({ item, index }: { item: StreamerIdentity; index: number }) => {
      const isCurrent = index === activeIndex;
      const isDef = item.id === defaultIdentityId;
      const useContain = shouldContainIdentityImage(item, {
        measuredRatio: getRatio(item.previewAsset),
      });

      const animatedCardStyle = reduceMotion
        ? null
        : {
            transform: [
              {
                scale: scrollX.interpolate({
                  inputRange: [
                    (index - 1) * metrics.snapInterval,
                    index * metrics.snapInterval,
                    (index + 1) * metrics.snapInterval,
                  ],
                  outputRange: [0.95, 1, 0.95],
                  extrapolate: 'clamp',
                }),
              },
            ],
            opacity: scrollX.interpolate({
              inputRange: [
                (index - 1) * metrics.snapInterval,
                index * metrics.snapInterval,
                (index + 1) * metrics.snapInterval,
              ],
              outputRange: [0.64, 1, 0.64],
              extrapolate: 'clamp',
            }),
          };

      return (
        <View style={[styles.stageSlot, { width: metrics.snapInterval }]}>
          <Animated.View style={animatedCardStyle}>
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={isCurrent ? `预览形象 ${item.name}` : `切换至 ${item.name}`}
              haptic
              pressScale={0.98}
              onPress={() => {
                if (isCurrent) {
                  handleOpenPreview(item.id);
                } else {
                  scrollToStageIndex(index);
                }
              }}
              onLongPress={() => handleOpenQuickActions(item.id, true)}
              style={[
                styles.stageCard,
                { width: metrics.cardWidth, height: metrics.cardHeight },
                isDef && isCurrent && { borderColor: accent.border },
              ]}
            >
              <AmbientMediaImage
                source={item.previewAsset}
                fit={useContain ? 'ambient-contain' : 'cover'}
                contentPosition={useContain ? 'center' : 'top'}
                blurRadius={16}
                onLoad={onImageLoad(item.previewAsset)}
              />
            </SpringPressable>
          </Animated.View>
        </View>
      );
    },
    [
      accent.border,
      activeIndex,
      defaultIdentityId,
      getRatio,
      handleOpenPreview,
      handleOpenQuickActions,
      metrics.cardHeight,
      metrics.cardWidth,
      metrics.snapInterval,
      onImageLoad,
      reduceMotion,
      scrollToStageIndex,
      scrollX,
    ],
  );

  const renderThumbItem = useCallback(
    ({ item, index }: { item: StreamerIdentity; index: number }) => {
      const isCurrent = index === activeIndex;
      const isDef = item.id === defaultIdentityId;
      const useContain = shouldContainIdentityImage(item, {
        measuredRatio: getRatio(item.previewAsset),
      });

      return (
        <View style={styles.thumbSlot}>
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={`定位形象 ${item.name}${isDef ? '，当前默认' : ''}`}
            accessibilityState={{ selected: isCurrent }}
            haptic
            pressScale={0.95}
            onPress={() => {
              triggerLightImpact();
              scrollToStageIndex(index);
            }}
            style={[
              styles.thumbCard,
              isCurrent
                ? [styles.thumbCardActive, { borderColor: accent.primary }]
                : styles.thumbCardInactive,
            ]}
          >
            <AmbientMediaImage
              source={item.previewAsset}
              fit={useContain ? 'ambient-contain' : 'cover'}
              contentPosition={useContain ? 'center' : 'top'}
              blurRadius={6}
            />
          </SpringPressable>
          <View
            style={[
              styles.thumbDefaultDot,
              isDef && { backgroundColor: accent.primary },
            ]}
          />
        </View>
      );
    },
    [accent.primary, activeIndex, defaultIdentityId, getRatio, scrollToStageIndex],
  );

  const actionSheetIsDefault = actionSheetIdentity
    ? actionSheetIdentity.id === defaultIdentityId
    : false;
  const actionSheetUseContain = actionSheetIdentity
    ? shouldContainIdentityImage(actionSheetIdentity, {
        measuredRatio: getRatio(actionSheetIdentity.previewAsset),
      })
    : false;

  const showStageFooterLoader =
    dataMode === 'live' && !isGuest && (loadingMoreTasks || Boolean(tasksLoadMoreError));

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="我的形象"
        leftKind="back"
        fallbackHref="/"
        rightAccessory={
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel="新建形象"
            haptic
            onPress={() => setCreateSheetOpen(true)}
            style={styles.headerCreateBtn}
          >
            <Plus size={15} color={COLORS.textPrimary} strokeWidth={2.2} />
            <Text style={styles.headerCreateText}>新建</Text>
          </SpringPressable>
        }
      />

      {orderedIdentities.length === 0 ? (
        <View style={styles.emptyWrap}>
          {dataMode === 'live' && !isGuest && (syncingTasks || loadingMoreTasks) ? (
            <ActivityIndicator size="small" color={accent.primary} />
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>暂无形象，可相册导入或新建形象</Text>
              <View style={styles.emptyActions}>
                <InkButton
                  label="相册导入"
                  variant="secondary"
                  icon={<ImagePlus size={16} color={COLORS.textPrimary} />}
                  loading={pickingAlbum}
                  disabled={submitting}
                  onPress={() => void handleStartAlbumImport()}
                  style={styles.flexOne}
                />
                <InkButton
                  label="形象设计"
                  disabled={pickingAlbum || submitting}
                  onPress={() => {
                    useWorkbenchStore.getState().prepareStudio('fresh');
                    router.push('/identity-studio');
                  }}
                  style={styles.flexOne}
                />
              </View>
            </View>
          )}
        </View>
      ) : (
        <View style={styles.stageContainer}>
          <View style={styles.stageArea}>
            <Animated.FlatList
              ref={stageListRef}
              data={orderedIdentities}
              keyExtractor={identityKeyExtractor}
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={metrics.snapInterval}
              snapToAlignment="start"
              decelerationRate="fast"
              disableIntervalMomentum
              scrollEventThrottle={16}
              initialNumToRender={4}
              maxToRenderPerBatch={4}
              windowSize={5}
              getItemLayout={getStageItemLayout}
              contentContainerStyle={{
                paddingHorizontal: Math.max(0, metrics.sideInset - metrics.cardGap / 2),
                alignItems: 'center',
              }}
              onScroll={stageScrollHandler}
              onMomentumScrollEnd={handleStageScrollEnd}
              onScrollEndDrag={handleStageScrollEnd}
              onEndReached={pagination.handleEndReached}
              onEndReachedThreshold={0.4}
              onLayout={pagination.handleLayout}
              onContentSizeChange={pagination.handleContentSizeChange}
              onScrollBeginDrag={handleStageScrollBeginDrag}
              ListFooterComponent={
                showStageFooterLoader ? (
                  <View style={[styles.stageFooterLoader, { height: metrics.cardHeight }]}>
                    <LazyLoadFooter
                      loadingMore={loadingMoreTasks}
                      error={Boolean(tasksLoadMoreError)}
                      onRetry={() => void useWorkbenchStore.getState().loadMoreLiveTasks()}
                    />
                  </View>
                ) : undefined
              }
              renderItem={renderStageItem}
            />
          </View>

          {activeIdentity ? (
            <View style={styles.metaRow}>
              <View style={styles.metaTextWrap}>
                <View style={styles.metaTitleRow}>
                  <Text style={styles.activeName} numberOfLines={1}>
                    {activeIdentity.name}
                  </Text>
                  {isActiveDefault ? (
                    <View style={styles.defaultStatus}>
                      <Check size={13} color={accent.primary} strokeWidth={2.5} />
                      <Text style={[styles.defaultStatusText, { color: accent.light }]}>
                        当前默认
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>

              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={`更多操作 ${activeIdentity.name}`}
                haptic
                onPress={() => handleOpenQuickActions(activeIdentity.id)}
                style={styles.moreCircleBtn}
              >
                <MoreHorizontal size={18} color={COLORS.textPrimary} strokeWidth={2} />
              </SpringPressable>
            </View>
          ) : null}

          <View style={styles.thumbRailWrap}>
            <FlatList<StreamerIdentity>
              ref={thumbListRef}
              data={orderedIdentities}
              keyExtractor={identityKeyExtractor}
              horizontal
              showsHorizontalScrollIndicator={false}
              getItemLayout={getThumbItemLayout}
              onScrollToIndexFailed={() => undefined}
              contentContainerStyle={styles.thumbRailContent}
              ListFooterComponent={
                <View style={styles.thumbSlotLast}>
                  <SpringPressable
                    accessibilityRole="button"
                    accessibilityLabel="添加形象"
                    haptic
                    pressScale={0.95}
                    onPress={() => setCreateSheetOpen(true)}
                    style={styles.thumbAddTile}
                  >
                    <Plus size={18} color={COLORS.textSecondary} strokeWidth={2} />
                  </SpringPressable>
                  <View style={styles.thumbDefaultDot} />
                </View>
              }
              renderItem={renderThumbItem}
            />
          </View>

          {activeIdentity ? (
            <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom + 12, 20) }]}>
              {isActiveDefault ? (
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={`微调重绘 ${activeIdentity.name}`}
                  haptic
                  onPress={() => handleRefine(activeIdentity)}
                  containerStyle={styles.flexOne}
                  style={[styles.cardBtn, styles.tonalPill]}
                >
                  <Sparkles size={15} color={COLORS.textPrimary} strokeWidth={1.9} />
                  <Text style={styles.tonalPillText}>微调重绘</Text>
                </SpringPressable>
              ) : (
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={`将 ${activeIdentity.name} 设为默认`}
                  haptic
                  onPress={() => handleSetDefault(activeIdentity.id)}
                  containerStyle={styles.flexOne}
                  style={[styles.cardBtn, styles.tonalPill]}
                >
                  <Check size={15} color={COLORS.textPrimary} strokeWidth={2.1} />
                  <Text style={styles.tonalPillText}>设为默认</Text>
                </SpringPressable>
              )}

              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={`使用 ${activeIdentity.name} 去复刻`}
                haptic
                onPress={() => handleRemake(activeIdentity.id)}
                containerStyle={styles.primaryCtaWrap}
                style={[styles.cardBtn, { backgroundColor: accent.primary }]}
              >
                <Clapperboard size={16} color={accent.onPrimary} strokeWidth={2} />
                <Text style={[styles.primaryPillText, { color: accent.onPrimary }]}>
                  去复刻
                </Text>
              </SpringPressable>
            </View>
          ) : null}
        </View>
      )}

      <BottomSheetModal
        visible={createSheetOpen}
        title="新建形象"
        presentation="overlay"
        onClose={() => setCreateSheetOpen(false)}
      >
        <View style={styles.sheetActions}>
          <InkButton
            label="相册导入"
            variant="secondary"
            icon={<ImagePlus size={16} color={COLORS.textPrimary} />}
            loading={pickingAlbum}
            disabled={submitting}
            onPress={() => {
              setCreateSheetOpen(false);
              void handleStartAlbumImport();
            }}
          />
          <InkButton
            label="形象设计"
            icon={<Sparkles size={16} color={accent.onPrimary} strokeWidth={1.9} />}
            disabled={pickingAlbum || submitting}
            onPress={() => {
              setCreateSheetOpen(false);
              useWorkbenchStore.getState().prepareStudio('fresh');
              router.push('/identity-studio');
            }}
          />
        </View>
      </BottomSheetModal>

      <AlbumImportSheet
        visible={importSheetOpen}
        initialPhotos={importDraftPhotos}
        defaultSetAsDefault={identities.length === 0}
        existingNames={identities.map((x) => x.name)}
        submitting={submitting}
        onClose={() => setImportSheetOpen(false)}
        onConfirm={async (payload) => {
          const created = await useWorkbenchStore.getState().importAlbumIdentity(payload);
          if (created) {
            pendingScrollToIdRef.current = created.id;
            setImportSheetOpen(false);
            setActiveIdentityId(created.id);
          }
        }}
      />

      <BottomSheetModal
        visible={actionSheetIdentity !== null}
        title="更多操作"
        presentation="overlay"
        onClose={() => setActionSheetIdentityId(null)}
      >
        {actionSheetIdentity ? (
          <View style={styles.quickSheetBody}>
            <View style={styles.quickSheetPreviewRow}>
              <View style={styles.quickSheetThumb}>
                <AmbientMediaImage
                  source={actionSheetIdentity.previewAsset}
                  fit={actionSheetUseContain ? 'ambient-contain' : 'cover'}
                  contentPosition={actionSheetUseContain ? 'center' : 'top'}
                  blurRadius={8}
                />
              </View>
              <View style={styles.quickSheetMeta}>
                <Text style={styles.quickSheetName} numberOfLines={1}>
                  {actionSheetIdentity.name}
                </Text>
                {actionSheetIsDefault ? (
                  <Text style={[styles.defaultStatusText, { color: accent.primary }]}>
                    当前默认
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.sheetActions}>
              <InkButton
                label="微调重绘"
                variant="secondary"
                icon={<Sparkles size={16} color={COLORS.textPrimary} strokeWidth={1.9} />}
                onPress={() => {
                  const target = actionSheetIdentity;
                  setActionSheetIdentityId(null);
                  handleRefine(target);
                }}
              />
              {!actionSheetIsDefault ? (
                <InkButton
                  label="设为默认"
                  variant="secondary"
                  icon={<Check size={16} color={COLORS.textPrimary} strokeWidth={2} />}
                  onPress={() => {
                    const id = actionSheetIdentity.id;
                    setActionSheetIdentityId(null);
                    handleSetDefault(id);
                  }}
                />
              ) : null}
              <InkButton
                label="重命名"
                variant="secondary"
                icon={<Pencil size={16} color={COLORS.textPrimary} strokeWidth={1.9} />}
                onPress={() => {
                  const target = actionSheetIdentity;
                  setActionSheetIdentityId(null);
                  setRenameDraft(target.name);
                  setRenameTargetId(target.id);
                }}
              />
              <InkButton
                label="查看高清大图"
                variant="secondary"
                onPress={() => {
                  const id = actionSheetIdentity.id;
                  setActionSheetIdentityId(null);
                  handleOpenPreview(id);
                }}
              />
            </View>
          </View>
        ) : null}
      </BottomSheetModal>

      <BottomSheetModal
        visible={renameTargetId !== null}
        title="重命名形象"
        presentation="overlay"
        onClose={() => setRenameTargetId(null)}
        footer={
          <InkButton
            label="保存名称"
            disabled={!renameDraft.trim()}
            onPress={handleConfirmRename}
            style={styles.flexOne}
          />
        }
      >
        <TextInput
          value={renameDraft}
          onChangeText={setRenameDraft}
          placeholder="输入形象名称"
          placeholderTextColor={COLORS.textMuted}
          maxLength={24}
          autoFocus
          style={styles.renameInput}
        />
      </BottomSheetModal>

      <FullscreenImageViewer
        visible={previewIdentity !== null}
        source={activePreviewSource}
        aspectRatio={effectivePreviewRatio}
        title={previewIdentity?.name}
        presentation="modal"
        onClose={() => {
          saveAction.reset();
          setPreviewIdentityId(null);
        }}
        onDismiss={flushPendingPostDismiss}
        onImageLoad={activePreviewSource !== null ? onImageLoad(activePreviewSource) : undefined}
        centerActions={identityCenterActions}
        moreActions={identityMoreActions}
        footerNotice={
          previewIdentity && saveAction.notice ? (
            <ModalActionNotice
              tone={saveAction.notice.tone}
              message={saveAction.notice.message}
              actionLabel={saveAction.actionLabel}
              onAction={saveAction.actionLabel ? saveAction.handleNoticeAction : undefined}
              onDismiss={saveAction.dismissNotice}
            />
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  flexOne: {
    flex: 1,
  },
  headerCreateBtn: {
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
  headerCreateText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  emptyBox: {
    width: '100%',
    alignItems: 'center',
    gap: SPACING.lg,
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  emptyActions: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  stageContainer: {
    flex: 1,
    justifyContent: 'space-between',
  },
  stageArea: {
    flex: 1,
    justifyContent: 'center',
    paddingTop: SPACING.md,
  },
  stageSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageCard: {
    ...SQUIRCLE,
    borderRadius: RADII.media,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  stageFooterLoader: {
    width: 88,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    minHeight: 52,
  },
  metaTextWrap: {
    flex: 1,
  },
  metaTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  activeName: {
    flexShrink: 1,
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 26,
    color: COLORS.textPrimary,
  },
  defaultStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  defaultStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  moreCircleBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbRailWrap: {
    height: 74,
    justifyContent: 'center',
  },
  thumbRailContent: {
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
  },
  thumbSlot: {
    marginRight: THUMB_ITEM_GAP,
    alignItems: 'center',
    gap: 5,
  },
  thumbSlotLast: {
    alignItems: 'center',
    gap: 5,
  },
  thumbCard: {
    ...SQUIRCLE,
    width: THUMB_ITEM_WIDTH,
    height: THUMB_ITEM_HEIGHT,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
  },
  thumbCardActive: {
    borderWidth: 2,
    opacity: 1,
  },
  thumbCardInactive: {
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    opacity: 0.58,
  },
  thumbDefaultDot: {
    width: 5,
    height: 5,
    borderRadius: RADII.pill,
    backgroundColor: 'transparent',
  },
  thumbAddTile: {
    ...SQUIRCLE,
    width: THUMB_ITEM_WIDTH,
    height: THUMB_ITEM_HEIGHT,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBar: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    flexDirection: 'row',
    gap: 10,
  },
  primaryCtaWrap: {
    flex: 1.45,
  },
  cardBtn: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  tonalPill: {
    backgroundColor: COLORS.surfaceControl,
  },
  tonalPillText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  primaryPillText: {
    fontSize: 14,
    fontWeight: '600',
  },
  quickSheetBody: {
    gap: SPACING.lg,
  },
  quickSheetPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  quickSheetThumb: {
    ...SQUIRCLE,
    width: 48,
    height: 64,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  quickSheetMeta: {
    flex: 1,
    gap: 4,
  },
  quickSheetName: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  sheetActions: {
    gap: 10,
  },
  renameInput: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 16,
  },
});
