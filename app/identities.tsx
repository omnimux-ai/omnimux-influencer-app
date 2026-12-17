import * as Haptics from 'expo-haptics';
import { useIsFocused, useRouter } from 'expo-router';
import { Check, Download, ImagePlus, Sparkles } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumImportSheet } from '@/components/identity/AlbumImportSheet';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { FullscreenImageViewer } from '@/components/ui/FullscreenImageViewer';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { ModalActionNotice } from '@/components/ui/ModalActionNotice';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import { useMeasuredMediaRatios } from '@/components/ui/useMeasuredMediaRatios';
import { useMediaSaveAction } from '@/components/ui/useMediaSaveAction';
import { isMultiPanelViewMode } from '@/domain/influencer/identity-design';
import type { AlbumPhotoCandidate } from '@/domain/influencer/identity-import';
import {
  resolveAdaptiveMediaAspectRatio,
  resolvePreviewBoxDimensions,
} from '@/domain/influencer/media-framing';
import { resolveIdentitySaveTarget } from '@/domain/influencer/media-save';
import type { IdentityKind, StreamerIdentity } from '@/domain/influencer/types';
import {
  clampWideCardAspectRatio,
  classifyMediaOrientation,
  groupAdaptiveGridRows,
  resolveIdentityMediaAspectRatio,
  shouldContainIdentityImage,
  type AdaptiveGridRow,
} from '@/domain/influencer/work-preview';
import { pinDefaultIdentityFirst } from '@/domain/influencer/remake-recipe';
import { pickIdentityImagesFromAlbum } from '@/services/api/album-picker';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export default function IdentitiesLibraryScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const focused = useIsFocused();
  const token = useAuthStore((s) => s.token);
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const showToast = useToastStore((s) => s.show);

  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const identityLibTab = useWorkbenchStore((s) => s.identityLibTab);
  const setIdentityLibTab = useWorkbenchStore((s) => s.setIdentityLibTab);
  const setDefaultIdentity = useWorkbenchStore((s) => s.setDefaultIdentity);
  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const submitting = useWorkbenchStore((s) => s.submitting);
  const importAlbumIdentity = useWorkbenchStore((s) => s.importAlbumIdentity);
  const tasksLoadedOnce = useWorkbenchStore((s) => s.tasksLoadedOnce);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const tasksHasMore = useWorkbenchStore((s) => s.tasksHasMore);
  const loadingMoreTasks = useWorkbenchStore((s) => s.loadingMoreTasks);
  const tasksLoadMoreError = useWorkbenchStore((s) => s.tasksLoadMoreError);
  const loadMoreLiveTasks = useWorkbenchStore((s) => s.loadMoreLiveTasks);

  const listRef = useRef<FlatList<AdaptiveGridRow<StreamerIdentity>>>(null);
  const { getRatio, onImageLoad } = useMeasuredMediaRatios();

  const [previewIdentity, setPreviewIdentity] = useState<StreamerIdentity | null>(null);
  const [showingMultiView, setShowingMultiView] = useState(false);
  const [imageViewerKey, setImageViewerKey] = useState<string | null>(null);
  const [previewBodyWidth, setPreviewBodyWidth] = useState(0);
  const [pickingAlbum, setPickingAlbum] = useState(false);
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

  const closePreviewAndRun = (action: () => void) => {
    saveAction.reset();
    setImageViewerKey(null);
    pendingPostDismissRef.current = action;
    setPreviewIdentity(null);
    if (pendingPostDismissTimerRef.current) {
      clearTimeout(pendingPostDismissTimerRef.current);
    }
    pendingPostDismissTimerRef.current = setTimeout(
      flushPendingPostDismiss,
      Platform.OS === 'ios' ? 380 : 60,
    );
  };

  const filtered = pinDefaultIdentityFirst(
    identities.filter((x) => x.kind === identityLibTab),
    defaultIdentityId,
  );
  const rows = groupAdaptiveGridRows(filtered, {
    getKey: (item) => item.id,
    getAspectRatio: (item) =>
      resolveIdentityMediaAspectRatio(item, getRatio(item.previewAsset)),
  });

  const pagination = useLazyListPagination({
    enabled: focused && dataMode === 'live' && !isGuest,
    axis: 'vertical',
    hasLoadedInitial: tasksLoadedOnce,
    hasMore: tasksHasMore,
    loading: syncingTasks,
    loadingMore: loadingMoreTasks,
    hasError: Boolean(tasksLoadMoreError),
    itemsCount: rows.length,
    resetKey: `${dataMode}:${identityLibTab}`,
    onLoadMore: loadMoreLiveTasks,
  });

  const activePreviewSource = previewIdentity
    ? showingMultiView && previewIdentity.multiviewAsset
      ? previewIdentity.multiviewAsset
      : previewIdentity.previewAsset
    : null;
  const currentPreviewImageKey = previewIdentity
    ? `${previewIdentity.id}:${showingMultiView ? 'mv' : 'main'}`
    : null;
  const imageViewerVisible = Boolean(
    currentPreviewImageKey &&
      imageViewerKey === currentPreviewImageKey &&
      activePreviewSource !== null,
  );
  const previewMeasuredRatio = getRatio(activePreviewSource);
  const previewResolvedRatio = resolveIdentityMediaAspectRatio(
    previewIdentity,
    previewMeasuredRatio,
  );
  const effectivePreviewRatio = showingMultiView
    ? (previewMeasuredRatio ?? 16 / 9)
    : previewResolvedRatio;
  const previewUseContain = shouldContainIdentityImage(previewIdentity, {
    showingMultiView,
    measuredRatio: previewMeasuredRatio,
  });
  const isLandscapePreview =
    classifyMediaOrientation(effectivePreviewRatio) === 'landscape';
  const maxPreviewHeight = Math.round(Math.min(Math.max(windowHeight * 0.56, 320), 480));
  const adaptivePreviewRatio = resolveAdaptiveMediaAspectRatio({
    mediaWidth: effectivePreviewRatio ?? undefined,
    mediaHeight: 1,
    fallbackRatio: 3 / 4,
  });
  const previewBoxDims = resolvePreviewBoxDimensions({
    availableWidth: previewBodyWidth,
    maxHeight: maxPreviewHeight,
    aspectRatio: adaptivePreviewRatio,
  });

  const handlePreviewBodyLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - previewBodyWidth) > 1) {
      setPreviewBodyWidth(nextWidth);
    }
  };

  const handleStartAlbumImport = async () => {
    if (pickingAlbum || submitting) return;
    setPickingAlbum(true);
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

  const handleSaveIdentity = () => {
    if (!previewIdentity) return;
    void saveAction.runSave(
      () => resolveIdentitySaveTarget(previewIdentity, showingMultiView),
      token,
    );
  };

  const renderIdentityCard = (
    item: StreamerIdentity,
    layout: { kind: 'wide'; aspectRatio: number } | { kind: 'portrait' },
  ) => {
    const isDef = item.id === defaultIdentityId;
    const isWide = layout.kind === 'wide';
    const useContain =
      isWide ||
      shouldContainIdentityImage(item, { measuredRatio: getRatio(item.previewAsset) });

    return (
      <View
        key={item.id}
        style={[
          styles.card,
          isWide ? styles.cardWide : styles.cardPortrait,
          isDef && styles.cardDefault,
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`预览形象 ${item.name}`}
          onPress={() => {
            setShowingMultiView(false);
            setPreviewIdentity(item);
          }}
          style={[
            styles.mediaBox,
            isWide && [styles.mediaBoxWide, { aspectRatio: layout.aspectRatio }],
          ]}
        >
          <AmbientMediaImage
            source={item.previewAsset}
            fit={useContain ? 'ambient-contain' : 'cover'}
            contentPosition={useContain ? 'center' : 'top'}
            blurRadius={14}
            onLoad={onImageLoad(item.previewAsset)}
          />

          <View style={styles.scrimBox}>
            <GradientScrim
              stops={[
                { offset: '0%', color: '#09090B', opacity: 0 },
                { offset: '100%', color: '#09090B', opacity: 0.9 },
              ]}
            />
            <Text style={styles.cardTitle} numberOfLines={1}>
              {item.name}
            </Text>
          </View>
        </Pressable>

        <View style={styles.actionsRow}>
          <Pressable
            accessibilityRole="button"
            disabled={isDef}
            onPress={() => {
              setDefaultIdentity(item.id);
              listRef.current?.scrollToOffset({ offset: 0, animated: true });
            }}
            style={[styles.cardBtn, isDef && styles.cardBtnDisabled]}
          >
            <Text style={[styles.cardBtnText, isDef && styles.cardBtnTextDisabled]}>
              {isDef ? '当前默认' : '设为默认'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              prepareRemake({ identityId: item.id });
              router.push('/remake');
            }}
            style={({ pressed }) => [styles.cardBtn, styles.cardBtnPrimary, pressed && styles.pressed]}
          >
            <Text style={styles.cardBtnPrimaryText}>去复刻</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="我的形象"
        leftKind="back"
        fallbackHref="/"
      />

      <View style={styles.tabWrap}>
        <SegmentedTrack<IdentityKind>
          value={identityLibTab}
          onChange={setIdentityLibTab}
          options={[
            { value: 'self', label: '本人形象' },
            { value: 'virtual', label: '虚拟分身' },
          ]}
        />
      </View>

      <FlatList<AdaptiveGridRow<StreamerIdentity>>
        ref={listRef}
        data={rows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={styles.gridContent}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        onEndReached={pagination.handleEndReached}
        onEndReachedThreshold={0.4}
        onLayout={pagination.handleLayout}
        onContentSizeChange={pagination.handleContentSizeChange}
        onScrollBeginDrag={pagination.handleScrollBeginDrag}
        ListEmptyComponent={
          dataMode === 'live' && !isGuest && loadingMoreTasks ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator size="small" color={COLORS.brandRose} />
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                {identityLibTab === 'virtual'
                  ? '暂无虚拟分身，可相册导入或新建形象'
                  : '暂无本人形象，可相册导入或新建形象'}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          dataMode === 'live' && !isGuest ? (
            <LazyLoadFooter
              loadingMore={loadingMoreTasks}
              error={Boolean(tasksLoadMoreError)}
              onRetry={() => void loadMoreLiveTasks()}
            />
          ) : undefined
        }
        renderItem={({ item: row }) => {
          if (row.kind === 'wide') {
            return renderIdentityCard(row.item, {
              kind: 'wide',
              aspectRatio: row.aspectRatio,
            });
          }
          return (
            <View style={styles.gridRow}>
              {renderIdentityCard(row.items[0], { kind: 'portrait' })}
              {row.items[1] ? (
                renderIdentityCard(row.items[1], { kind: 'portrait' })
              ) : (
                <View style={styles.pairSpacer} />
              )}
            </View>
          );
        }}
      />

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        <InkButton
          label="相册导入"
          variant="secondary"
          icon={<ImagePlus size={16} color={COLORS.textPrimary} />}
          loading={pickingAlbum}
          disabled={submitting}
          onPress={() => void handleStartAlbumImport()}
          style={{ flex: 1 }}
        />
        <InkButton
          label="新建形象"
          disabled={pickingAlbum || submitting}
          onPress={() => {
            prepareStudio('fresh');
            router.push('/identity-studio');
          }}
          style={{ flex: 1 }}
        />
      </View>

      <AlbumImportSheet
        visible={importSheetOpen}
        initialPhotos={importDraftPhotos}
        initialKind={identityLibTab}
        defaultSetAsDefault={identities.length === 0}
        existingNames={identities.map((x) => x.name)}
        submitting={submitting}
        onClose={() => setImportSheetOpen(false)}
        onConfirm={async (payload) => {
          const created = await importAlbumIdentity(payload);
          if (created) {
            setImportSheetOpen(false);
          }
        }}
      />

      <BottomSheetModal
        visible={previewIdentity !== null}
        title={previewIdentity?.name ?? ''}
        fullscreen
        onClose={() => {
          if (imageViewerVisible) {
            setImageViewerKey(null);
            return;
          }
          saveAction.reset();
          setImageViewerKey(null);
          setPreviewIdentity(null);
        }}
        onDismiss={flushPendingPostDismiss}
        overlay={
          <FullscreenImageViewer
            visible={imageViewerVisible}
            source={activePreviewSource}
            aspectRatio={effectivePreviewRatio}
            title={previewIdentity?.name}
            presentation="overlay"
            onClose={() => setImageViewerKey(null)}
          />
        }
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
        footerTop={
          previewIdentity ? (
            <>
              <InkButton
                label="微调重绘"
                icon={<Sparkles size={15} color={COLORS.textPrimary} />}
                variant="secondary"
                disabled={savingMedia}
                onPress={() => {
                  const targetId = previewIdentity.id;
                  const targetRoute = isMultiPanelViewMode(previewIdentity.viewMode)
                    ? '/multiview-modeling'
                    : '/identity-studio';
                  closePreviewAndRun(() => {
                    prepareStudio('prefill', targetId);
                    router.push(targetRoute);
                  });
                }}
                style={{ flex: 1 }}
              />
              {previewIdentity.multiviewAsset ? (
                <InkButton
                  label={showingMultiView ? '查看主图' : '360° 定妆图'}
                  variant="secondary"
                  disabled={savingMedia}
                  onPress={() => setShowingMultiView((v) => !v)}
                  style={{ flex: 1 }}
                />
              ) : null}
            </>
          ) : undefined
        }
        footer={
          previewIdentity ? (
            <>
              <InkButton
                label={saveAction.label}
                variant={saveAction.phase === 'saved' ? 'success' : 'primary'}
                icon={
                  saveAction.phase === 'saved' ? (
                    <Check size={15} color={COLORS.success} strokeWidth={2.4} />
                  ) : (
                    <Download size={15} color={COLORS.textOnInk} />
                  )
                }
                loading={savingMedia}
                loadingLabel={saveAction.label}
                progress={
                  saveAction.phase === 'downloading' ? saveAction.downloadProgress : null
                }
                onPress={handleSaveIdentity}
                style={{ flex: 1 }}
              />
              <InkButton
                label="去复刻"
                variant="secondary"
                disabled={savingMedia}
                onPress={() => {
                  const targetId = previewIdentity.id;
                  closePreviewAndRun(() => {
                    prepareRemake({ identityId: targetId });
                    router.push('/remake');
                  });
                }}
                style={{ flex: 1 }}
              />
            </>
          ) : undefined
        }
      >
        {previewIdentity && activePreviewSource !== null ? (
          <View style={styles.previewBody} onLayout={handlePreviewBodyLayout}>
            <View
              style={
                previewBoxDims
                  ? [
                      styles.previewMediaBox,
                      { width: previewBoxDims.width, height: previewBoxDims.height },
                    ]
                  : isLandscapePreview
                    ? [
                        styles.previewMediaBox,
                        styles.previewMediaBoxWide,
                        { aspectRatio: clampWideCardAspectRatio(effectivePreviewRatio) },
                      ]
                    : styles.previewMediaBox
              }
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="全屏查看图片"
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  setImageViewerKey(currentPreviewImageKey);
                }}
                style={({ pressed }) => [
                  StyleSheet.absoluteFill,
                  pressed && styles.imagePressed,
                ]}
              >
                <AmbientMediaImage
                  source={activePreviewSource}
                  fit={previewUseContain ? 'ambient-contain' : 'cover'}
                  contentPosition={previewUseContain ? 'center' : 'top'}
                  blurRadius={18}
                  onLoad={onImageLoad(activePreviewSource)}
                />
              </Pressable>
            </View>
          </View>
        ) : null}
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  tabWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },
  gridContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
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
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cardWide: {
    width: '100%',
  },
  cardPortrait: {
    flex: 1,
  },
  cardDefault: {
    borderColor: COLORS.brandRose,
  },
  mediaBox: {
    aspectRatio: 3 / 4,
    backgroundColor: COLORS.surfaceMedia,
    overflow: 'hidden',
  },
  mediaBoxWide: {
    backgroundColor: COLORS.surfaceCard,
  },
  scrimBox: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 28,
    paddingHorizontal: 10,
    paddingBottom: 8,
    gap: 2,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  actionsRow: {
    padding: 8,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  cardBtn: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: 9,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBtnDisabled: {
    opacity: 0.72,
    borderColor: COLORS.brandRoseBorder,
  },
  cardBtnPrimary: {
    backgroundColor: COLORS.surfaceInk,
    borderColor: 'transparent',
  },
  cardBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  cardBtnTextDisabled: {
    color: COLORS.brandRose,
  },
  cardBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textOnInk,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.bgApp,
    flexDirection: 'row',
    gap: 10,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  imagePressed: {
    opacity: 0.92,
  },
  emptyBox: {
    paddingTop: 72,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  previewBody: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewMediaBox: {
    alignSelf: 'center',
    width: '100%',
    height: 440,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  previewMediaBoxWide: {
    height: undefined,
    width: '100%',
    backgroundColor: COLORS.surfaceCard,
  },
});
