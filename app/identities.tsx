import { useIsFocused, useRouter } from 'expo-router';
import {
  Check,
  Clapperboard,
  Download,
  ImagePlus,
  Orbit,
  Pencil,
  RotateCcw,
  Sparkles,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumImportSheet } from '@/components/identity/AlbumImportSheet';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import {
  FullscreenImageViewer,
  type FullscreenImageViewerActionItem,
} from '@/components/ui/FullscreenImageViewer';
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
  MODULE_CARD_LABELS,
  MODULE_CARD_ORDER,
  isIdentityModule,
} from '@/domain/influencer/identity-module';
import { resolveIdentitySaveTarget } from '@/domain/influencer/media-save';
import type {
  IdentityKind,
  IdentityModuleCardSlot,
  StreamerIdentity,
} from '@/domain/influencer/types';
import {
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

function pickInitialModuleSlot(item: StreamerIdentity): IdentityModuleCardSlot {
  const cards = item.module?.cards;
  if (cards?.base_fullbody?.status === 'ready' && cards.base_fullbody.uri) {
    return 'base_fullbody';
  }
  if (cards?.face?.status === 'ready' && cards.face.uri) {
    return 'face';
  }
  if (cards?.body_mannequin?.uri) {
    return 'body_mannequin';
  }
  return 'base_fullbody';
}

export default function IdentitiesLibraryScreen() {
  const insets = useSafeAreaInsets();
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
  const renameIdentity = useWorkbenchStore((s) => s.renameIdentity);
  const regenerateModuleCard = useWorkbenchStore((s) => s.regenerateModuleCard);
  const tasksLoadedOnce = useWorkbenchStore((s) => s.tasksLoadedOnce);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const tasksHasMore = useWorkbenchStore((s) => s.tasksHasMore);
  const loadingMoreTasks = useWorkbenchStore((s) => s.loadingMoreTasks);
  const tasksLoadMoreError = useWorkbenchStore((s) => s.tasksLoadMoreError);
  const loadMoreLiveTasks = useWorkbenchStore((s) => s.loadMoreLiveTasks);

  const listRef = useRef<FlatList<AdaptiveGridRow<StreamerIdentity>>>(null);
  const { getRatio, onImageLoad } = useMeasuredMediaRatios();

  const [previewIdentityId, setPreviewIdentityId] = useState<string | null>(null);
  const [activeModuleSlot, setActiveModuleSlot] = useState<IdentityModuleCardSlot>('base_fullbody');
  const [showingMultiView, setShowingMultiView] = useState(false);
  const [pickingAlbum, setPickingAlbum] = useState(false);
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [dismissedStatusKey, setDismissedStatusKey] = useState<string | null>(null);

  const previewIdentity = useMemo(
    () => (previewIdentityId ? (identities.find((x) => x.id === previewIdentityId) ?? null) : null),
    [identities, previewIdentityId],
  );
  const previewIsModule = isIdentityModule(previewIdentity);
  const activeModuleCard =
    previewIsModule && previewIdentity?.module
      ? previewIdentity.module.cards[activeModuleSlot]
      : undefined;

  const saveAction = useMediaSaveAction({
    targetKey: previewIdentity
      ? previewIsModule
        ? `${previewIdentity.id}:mod:${activeModuleSlot}`
        : `${previewIdentity.id}:${showingMultiView ? 'mv' : 'main'}`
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
    pendingPostDismissRef.current = action;
    setPreviewIdentityId(null);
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
    ? previewIsModule
      ? (activeModuleCard?.uri ?? previewIdentity.previewAsset)
      : showingMultiView && previewIdentity.multiviewAsset
        ? previewIdentity.multiviewAsset
        : previewIdentity.previewAsset
    : null;
  const previewMeasuredRatio = getRatio(activePreviewSource);
  const previewResolvedRatio = resolveIdentityMediaAspectRatio(
    previewIdentity,
    previewMeasuredRatio,
  );
  const effectivePreviewRatio = previewIsModule
    ? activeModuleSlot === 'body_mannequin'
      ? (previewMeasuredRatio ?? 1)
      : (previewMeasuredRatio ?? 2 / 3)
    : showingMultiView
      ? (previewMeasuredRatio ?? 16 / 9)
      : previewResolvedRatio;

  const activeModuleCardReady = !previewIsModule || Boolean(activeModuleCard?.status === 'ready' && activeModuleCard.uri);
  const canRerollActiveSlot =
    previewIsModule && (activeModuleSlot === 'face' || activeModuleSlot === 'base_fullbody');

  const handleSaveIdentity = () => {
    if (!previewIdentity || !activeModuleCardReady || activePreviewSource === null) return;
    void saveAction.runSave(
      () =>
        previewIsModule
          ? resolveIdentitySaveTarget(previewIdentity, false, {
              source: activePreviewSource,
              label: `${previewIdentity.name}-${MODULE_CARD_LABELS[activeModuleSlot]}`,
            })
          : resolveIdentitySaveTarget(previewIdentity, showingMultiView),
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
    const ok = renameIdentity(renameTargetId, renameDraft);
    if (ok) {
      setRenameTargetId(null);
    }
  };

  const handleRerollModuleSlot = () => {
    if (!previewIdentity || !canRerollActiveSlot || submitting) return;
    const slot = activeModuleSlot as 'face' | 'base_fullbody';
    void regenerateModuleCard(previewIdentity.id, slot);
  };

  const identityCenterActions: FullscreenImageViewerActionItem[] = previewIdentity
    ? previewIsModule
      ? [
          {
            key: 'save',
            label: saveAction.phase === 'idle' ? '保存' : saveAction.label,
            accessibilityLabel: saveAction.label,
            tone: saveAction.phase === 'saved' ? 'success' : 'default',
            disabled: !activeModuleCardReady,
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
            key: 'rename',
            label: '重命名',
            accessibilityLabel: '重命名模组',
            disabled: savingMedia,
            icon: <Pencil size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
            onPress: () => openRenameForIdentity(previewIdentity),
          },
          {
            key: 'styling',
            label: '去妆造',
            accessibilityLabel: '去妆造',
            disabled: savingMedia,
            icon: <Sparkles size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
            onPress: () => {
              const targetId = previewIdentity.id;
              closePreviewAndRun(() => {
                prepareStudio('prefill', targetId);
                router.push('/identity-studio');
              });
            },
          },
          {
            key: 'remake',
            label: '去复刻',
            accessibilityLabel: '去复刻',
            disabled: savingMedia,
            icon: <Clapperboard size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
            onPress: () => {
              const targetId = previewIdentity.id;
              closePreviewAndRun(() => {
                prepareRemake({ identityId: targetId });
                router.push('/remake');
              });
            },
          },
        ]
      : [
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
              const targetId = previewIdentity.id;
              const targetRoute = isMultiPanelViewMode(previewIdentity.viewMode)
                ? '/multiview-modeling'
                : '/identity-studio';
              closePreviewAndRun(() => {
                prepareStudio('prefill', targetId);
                router.push(targetRoute);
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
                      color={showingMultiView ? COLORS.brandRose : COLORS.textPrimary}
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
                prepareRemake({ identityId: targetId });
                router.push('/remake');
              });
            },
          },
        ]
    : [];

  const identityMoreActions: FullscreenImageViewerActionItem[] = previewIdentity
    ? previewIsModule
      ? canRerollActiveSlot
        ? [
            {
              key: 'reroll',
              label: '重洗此卡',
              accessibilityLabel: `重洗${MODULE_CARD_LABELS[activeModuleSlot]}`,
              disabled: savingMedia || submitting || activeModuleCard?.status === 'running',
              loading: activeModuleCard?.status === 'running',
              icon: <RotateCcw size={16} color={COLORS.textPrimary} strokeWidth={1.9} />,
              onPress: handleRerollModuleSlot,
            },
          ]
        : []
      : [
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

  const moduleSlotAccessory =
    previewIdentity && previewIsModule ? (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.moduleSlotStrip}
      >
        {MODULE_CARD_ORDER.map((slot) => {
          const card = previewIdentity.module?.cards[slot];
          const selected = slot === activeModuleSlot;
          const status = card?.status;
          const dotColor =
            status === 'failed'
              ? COLORS.error
              : status === 'running'
                ? COLORS.brandRose
                : status === 'pending'
                  ? COLORS.textMuted
                  : null;
          return (
            <Pressable
              key={slot}
              accessibilityRole="button"
              accessibilityLabel={`查看${MODULE_CARD_LABELS[slot]}`}
              accessibilityState={{ selected }}
              onPress={() => {
                saveAction.reset();
                setActiveModuleSlot(slot);
              }}
              style={({ pressed }) => [
                styles.moduleSlotPill,
                selected && styles.moduleSlotPillSelected,
                pressed && styles.pressed,
              ]}
            >
              {dotColor ? <View style={[styles.moduleStatusDot, { backgroundColor: dotColor }]} /> : null}
              <Text
                style={[
                  styles.moduleSlotText,
                  selected && styles.moduleSlotTextSelected,
                ]}
                numberOfLines={1}
              >
                {MODULE_CARD_LABELS[slot]}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    ) : undefined;

  const moduleStatusKey =
    previewIdentity && previewIsModule && activeModuleCard && activeModuleCard.status !== 'ready'
      ? `${previewIdentity.id}:${activeModuleSlot}:${activeModuleCard.status}:${activeModuleCard.failReason ?? ''}`
      : null;

  const moduleStatusNotice =
    previewIdentity &&
    previewIsModule &&
    activeModuleCard &&
    activeModuleCard.status !== 'ready' &&
    dismissedStatusKey !== moduleStatusKey
      ? activeModuleCard.status === 'failed'
        ? {
            tone: 'error' as const,
            message: activeModuleCard.failReason || '生成未完成，可点右侧重试',
            actionLabel: canRerollActiveSlot ? '重洗此卡' : undefined,
            onAction: canRerollActiveSlot ? handleRerollModuleSlot : undefined,
            onDismiss: () => setDismissedStatusKey(moduleStatusKey),
          }
        : activeModuleCard.status === 'running'
          ? {
              tone: 'info' as const,
              message: `${MODULE_CARD_LABELS[activeModuleSlot]}生成中`,
              onDismiss: () => setDismissedStatusKey(moduleStatusKey),
            }
          : {
              tone: 'info' as const,
              message: '等待人脸标准完成后自动合成',
              onDismiss: () => setDismissedStatusKey(moduleStatusKey),
            }
      : null;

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
            if (isIdentityModule(item)) {
              setActiveModuleSlot(pickInitialModuleSlot(item));
            }
            setPreviewIdentityId(item.id);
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
          label="形象建模"
          disabled={pickingAlbum || submitting}
          onPress={() => {
            prepareStudio('fresh');
            router.push('/multiview-modeling');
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
        visible={renameTargetId !== null}
        title="重命名形象"
        presentation="overlay"
        onClose={() => setRenameTargetId(null)}
        footer={
          <InkButton
            label="保存名称"
            disabled={!renameDraft.trim()}
            onPress={handleConfirmRename}
            style={{ flex: 1 }}
          />
        }
      >
        <TextInput
          value={renameDraft}
          onChangeText={setRenameDraft}
          placeholder="输入形象或模组名称"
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
        footerTopAccessory={moduleSlotAccessory}
        footerNotice={
          previewIdentity && saveAction.notice ? (
            <ModalActionNotice
              tone={saveAction.notice.tone}
              message={saveAction.notice.message}
              actionLabel={saveAction.actionLabel}
              onAction={saveAction.actionLabel ? saveAction.handleNoticeAction : undefined}
              onDismiss={saveAction.dismissNotice}
            />
          ) : moduleStatusNotice ? (
            <ModalActionNotice
              tone={moduleStatusNotice.tone}
              message={moduleStatusNotice.message}
              actionLabel={moduleStatusNotice.actionLabel}
              onAction={moduleStatusNotice.onAction}
              onDismiss={moduleStatusNotice.onDismiss}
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
  moduleSlotStrip: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moduleSlotPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(24, 24, 27, 0.86)',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  moduleSlotPillSelected: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRose,
  },
  moduleStatusDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
  },
  moduleSlotText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  moduleSlotTextSelected: {
    color: COLORS.brandRose,
  },
  renameInput: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 16,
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
  emptyBox: {
    paddingTop: 72,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
});
