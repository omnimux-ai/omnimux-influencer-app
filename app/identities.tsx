import * as Haptics from 'expo-haptics';
import { useIsFocused, useRouter } from 'expo-router';
import {
  Check,
  Clapperboard,
  Download,
  ImagePlus,
  Orbit,
  Pencil,
  Sparkles,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumImportSheet } from '@/components/identity/AlbumImportSheet';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import {
  FullscreenImageViewer,
  type FullscreenGalleryItem,
  type FullscreenImageViewerActionItem,
} from '@/components/ui/FullscreenImageViewer';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { ModalActionNotice } from '@/components/ui/ModalActionNotice';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import { useMeasuredMediaRatios } from '@/components/ui/useMeasuredMediaRatios';
import { useMediaSaveAction } from '@/components/ui/useMediaSaveAction';
import { isMultiPanelViewMode } from '@/domain/influencer/identity-design';
import type { AlbumPhotoCandidate } from '@/domain/influencer/identity-import';
import {
  PHOTO_GRID_COLUMNS,
  computeIdentityPhotoGridMetrics,
} from '@/domain/influencer/identity-photos-grid';
import { resolveIdentitySaveTarget } from '@/domain/influencer/media-save';
import { localizeIdentityName } from '@/domain/influencer/mock-catalog-en';
import { pinDefaultIdentityFirst } from '@/domain/influencer/remake-recipe';
import type { StreamerIdentity } from '@/domain/influencer/types';
import {
  resolveIdentityMediaAspectRatio,
  shouldContainIdentityImage,
} from '@/domain/influencer/work-preview';
import { useLocale, useT } from '@/i18n';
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
  const { width: windowWidth } = useWindowDimensions();
  const accent = useThemeAccent();
  const locale = useLocale();
  const t = useT();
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

  const gridListRef = useRef<FlatList<StreamerIdentity>>(null);
  const { getRatio, onImageLoad } = useMeasuredMediaRatios();

  const [previewIdentityId, setPreviewIdentityId] = useState<string | null>(null);
  const [showingMultiView, setShowingMultiView] = useState(false);
  const [pickingAlbum, setPickingAlbum] = useState(false);
  const [actionSheetIdentityId, setActionSheetIdentityId] = useState<string | null>(null);
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [importDraftPhotos, setImportDraftPhotos] = useState<AlbumPhotoCandidate[]>([]);
  const [importSheetOpen, setImportSheetOpen] = useState(false);

  const pendingPostDismissRef = useRef<(() => void) | null>(null);
  const pendingPostDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const orderedIdentities = useMemo(
    () => pinDefaultIdentityFirst(identities, defaultIdentityId),
    [identities, defaultIdentityId],
  );

  const gridMetrics = useMemo(
    () => computeIdentityPhotoGridMetrics({ windowWidth }),
    [windowWidth],
  );

  const previewIndex = useMemo(() => {
    if (!previewIdentityId) return -1;
    return orderedIdentities.findIndex((x) => x.id === previewIdentityId);
  }, [orderedIdentities, previewIdentityId]);

  const previewIdentity = previewIndex >= 0 ? orderedIdentities[previewIndex] ?? null : null;
  const isPreviewDefault = Boolean(previewIdentity && previewIdentity.id === defaultIdentityId);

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

  const handleLoadMoreLiveTasks = useCallback(
    () => useWorkbenchStore.getState().loadMoreLiveTasks(),
    [],
  );

  const pagination = useLazyListPagination({
    enabled: focused && dataMode === 'live' && !isGuest,
    hasLoadedInitial: tasksLoadedOnce,
    hasMore: tasksHasMore,
    loading: syncingTasks,
    loadingMore: loadingMoreTasks,
    hasError: Boolean(tasksLoadMoreError),
    itemsCount: orderedIdentities.length,
    resetKey: dataMode,
    onLoadMore: handleLoadMoreLiveTasks,
  });

  const handleSetDefault = useCallback((id: string) => {
    triggerLightImpact();
    useWorkbenchStore.getState().setDefaultIdentity(id);
    gridListRef.current?.scrollToOffset({ offset: 0, animated: true });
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

  const galleryItems: FullscreenGalleryItem[] = useMemo(
    () =>
      orderedIdentities.map((item) => {
        const isShowingMv =
          showingMultiView && previewIdentityId === item.id && Boolean(item.multiviewAsset);
        const source =
          isShowingMv && item.multiviewAsset ? item.multiviewAsset : item.previewAsset;
        const measured = getRatio(source);
        const aspectRatio = isShowingMv
          ? (measured ?? 16 / 9)
          : resolveIdentityMediaAspectRatio(item, measured);
        const useContainThumbnail = shouldContainIdentityImage(item, {
          measuredRatio: getRatio(item.previewAsset),
        });
        return {
          key: item.id,
          source,
          thumbnailSource: item.previewAsset,
          aspectRatio,
          title: localizeIdentityName(item.id, item.name, locale),
          isMarked: item.id === defaultIdentityId,
          useContainThumbnail,
        };
      }),
    [defaultIdentityId, getRatio, locale, orderedIdentities, previewIdentityId, showingMultiView],
  );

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

  const identityLeftAction: FullscreenImageViewerActionItem | null = previewIdentity
    ? {
        key: 'default',
        label: isPreviewDefault ? t('identities.currentDefault') : t('identities.setDefault'),
        accessibilityLabel: isPreviewDefault
          ? t('identities.currentDefaultA11y')
          : t('identities.setDefaultA11y', {
              name: localizeIdentityName(previewIdentity.id, previewIdentity.name, locale),
            }),
        tone: isPreviewDefault ? 'active' : 'default',
        disabled: savingMedia,
        icon: (
          <Check
            size={19}
            color={isPreviewDefault ? accent.primary : COLORS.textPrimary}
            strokeWidth={2.2}
          />
        ),
        onPress: () => {
          if (!isPreviewDefault) {
            handleSetDefault(previewIdentity.id);
          }
        },
      }
    : null;

  const identityCenterActions: FullscreenImageViewerActionItem[] = previewIdentity
    ? [
        {
          key: 'save',
          label: saveAction.phase === 'idle' ? t('common.save') : saveAction.label,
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
          label: t('identities.tweak'),
          accessibilityLabel: t('identities.tweak'),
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
                label: showingMultiView ? t('identities.viewMain') : t('identities.view360'),
                accessibilityLabel: showingMultiView
                  ? t('identities.viewMainA11y')
                  : t('identities.view360A11y'),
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
          label: t('identities.goRemake'),
          accessibilityLabel: t('identities.goRemake'),
          tone: 'active',
          disabled: savingMedia,
          icon: <Clapperboard size={18} color={accent.primary} strokeWidth={1.9} />,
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
          label: t('identities.rename'),
          accessibilityLabel: t('identities.renameTitle'),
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
          showToast(
            t('identities.skippedImages', { count: res.skippedCount, reason: res.firstError }),
            'info',
          );
        }
        setImportDraftPhotos(res.images);
        setImportSheetOpen(true);
      }
    } finally {
      setPickingAlbum(false);
    }
  };

  const handleOpenStudio = useCallback(() => {
    useWorkbenchStore.getState().prepareStudio('fresh');
    router.push('/identity-studio');
  }, [router]);

  const renderGridItem = useCallback(
    ({ item, index }: { item: StreamerIdentity; index: number }) => {
      const isDef = item.id === defaultIdentityId;
      const isRowEnd = index % PHOTO_GRID_COLUMNS === PHOTO_GRID_COLUMNS - 1;
      const useContain = shouldContainIdentityImage(item, {
        measuredRatio: getRatio(item.previewAsset),
      });

      return (
        <SpringPressable
          accessibilityRole="button"
          accessibilityLabel={
            isDef
              ? t('identities.itemDefaultA11y', {
                  name: localizeIdentityName(item.id, item.name, locale),
                })
              : t('identities.itemA11y', {
                  name: localizeIdentityName(item.id, item.name, locale),
                })
          }
          haptic
          pressScale={0.97}
          onPress={() => handleOpenPreview(item.id)}
          onLongPress={() => handleOpenQuickActions(item.id, true)}
          style={[
            styles.gridTile,
            {
              width: gridMetrics.tileWidth,
              height: gridMetrics.tileHeight,
              marginRight: isRowEnd ? 0 : gridMetrics.gap,
              marginBottom: gridMetrics.gap,
            },
          ]}
        >
          <AmbientMediaImage
            source={item.previewAsset}
            fit={useContain ? 'ambient-contain' : 'cover'}
            contentPosition={useContain ? 'center' : 'top'}
            blurRadius={14}
            onLoad={onImageLoad(item.previewAsset)}
          />
          {isDef ? (
            <View
              pointerEvents="none"
              style={[styles.defaultTileRing, { borderColor: accent.primary }]}
            />
          ) : null}
        </SpringPressable>
      );
    },
    [
      accent.primary,
      defaultIdentityId,
      getRatio,
      gridMetrics.gap,
      gridMetrics.tileHeight,
      gridMetrics.tileWidth,
      handleOpenPreview,
      handleOpenQuickActions,
      locale,
      onImageLoad,
      t,
    ],
  );

  const actionSheetIsDefault = actionSheetIdentity
    ? actionSheetIdentity.id === defaultIdentityId
    : false;
  const actionSheetUseContain = actionSheetIdentity
    ? shouldContainIdentityImage(actionSheetIdentity, {
        measuredRatio: getRatio(actionSheetIdentity.previewAsset),
      })
    : false;

  const showFooterLoader =
    dataMode === 'live' && !isGuest && (loadingMoreTasks || Boolean(tasksLoadMoreError));

  return (
    <View style={styles.root}>
      <OverlayHeader title={t('identities.title')} leftKind="back" fallbackHref="/" />

      {orderedIdentities.length === 0 ? (
        <View style={styles.emptyWrap}>
          {dataMode === 'live' && !isGuest && (syncingTasks || loadingMoreTasks) ? (
            <ActivityIndicator size="small" color={accent.primary} />
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>{t('identities.empty')}</Text>
              <View style={styles.emptyActions}>
                <InkButton
                  label={t('common.importFromAlbum')}
                  variant="secondary"
                  icon={<ImagePlus size={16} color={COLORS.textPrimary} />}
                  loading={pickingAlbum}
                  disabled={submitting}
                  onPress={() => void handleStartAlbumImport()}
                  style={styles.flexOne}
                />
                <InkButton
                  label={t('studio.title')}
                  disabled={pickingAlbum || submitting}
                  onPress={handleOpenStudio}
                  style={styles.flexOne}
                />
              </View>
            </View>
          )}
        </View>
      ) : (
        <View style={styles.gridContainer}>
          <FlatList<StreamerIdentity>
            ref={gridListRef}
            data={orderedIdentities}
            keyExtractor={identityKeyExtractor}
            numColumns={PHOTO_GRID_COLUMNS}
            showsVerticalScrollIndicator={false}
            initialNumToRender={12}
            maxToRenderPerBatch={12}
            windowSize={7}
            contentContainerStyle={[
              styles.gridContent,
              { paddingBottom: Math.max(insets.bottom + 96, 108) },
            ]}
            onEndReached={pagination.handleEndReached}
            onEndReachedThreshold={0.4}
            onLayout={pagination.handleLayout}
            onContentSizeChange={pagination.handleContentSizeChange}
            onScrollBeginDrag={pagination.handleScrollBeginDrag}
            ListFooterComponent={
              <View style={styles.gridFooter}>
                {showFooterLoader ? (
                  <LazyLoadFooter
                    loadingMore={loadingMoreTasks}
                    error={Boolean(tasksLoadMoreError)}
                    onRetry={() => void useWorkbenchStore.getState().loadMoreLiveTasks()}
                  />
                ) : null}
                <Text style={styles.countCaption}>
                  {t('identities.count', { count: orderedIdentities.length })}
                </Text>
              </View>
            }
            renderItem={renderGridItem}
          />

          <View
            pointerEvents="box-none"
            style={[
              styles.floatingDockWrap,
              { bottom: Math.max(insets.bottom + 12, 20) },
            ]}
          >
            <GlassSurface variant="floating" style={styles.floatingDock}>
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('common.importFromAlbum')}
                haptic
                disabled={pickingAlbum || submitting}
                onPress={() => void handleStartAlbumImport()}
                containerStyle={styles.flexOne}
                style={[styles.cardBtn, styles.dockSecondaryBtn]}
              >
                {pickingAlbum ? (
                  <ActivityIndicator size="small" color={COLORS.textPrimary} />
                ) : (
                  <ImagePlus size={16} color={COLORS.textPrimary} strokeWidth={1.9} />
                )}
                <Text style={styles.dockSecondaryText}>{t('common.importFromAlbum')}</Text>
              </SpringPressable>

              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('studio.title')}
                haptic
                disabled={pickingAlbum || submitting}
                onPress={handleOpenStudio}
                containerStyle={styles.flexOne}
                style={[styles.cardBtn, { backgroundColor: accent.primary }]}
              >
                <Sparkles size={16} color={accent.onPrimary} strokeWidth={2} />
                <Text style={[styles.dockPrimaryText, { color: accent.onPrimary }]}>
                  {t('studio.title')}
                </Text>
              </SpringPressable>
            </GlassSurface>
          </View>
        </View>
      )}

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
            setImportSheetOpen(false);
            if (payload.setAsDefault) {
              gridListRef.current?.scrollToOffset({ offset: 0, animated: true });
            }
          }
        }}
      />

      <BottomSheetModal
        visible={actionSheetIdentity !== null}
        title={t('common.moreActions')}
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
                  {localizeIdentityName(actionSheetIdentity.id, actionSheetIdentity.name, locale)}
                </Text>
                {actionSheetIsDefault ? (
                  <Text style={[styles.defaultStatusText, { color: accent.primary }]}>
                    {t('identities.currentDefault')}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.sheetActions}>
              <InkButton
                label={t('identities.goRemake')}
                icon={<Clapperboard size={16} color={accent.onPrimary} strokeWidth={2} />}
                onPress={() => {
                  const id = actionSheetIdentity.id;
                  setActionSheetIdentityId(null);
                  handleRemake(id);
                }}
              />
              <InkButton
                label={t('identities.tweak')}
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
                  label={t('identities.setDefault')}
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
                label={t('identities.rename')}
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
                label={t('identities.viewHd')}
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
        title={t('identities.renameTitle')}
        presentation="overlay"
        onClose={() => setRenameTargetId(null)}
        footer={
          <InkButton
            label={t('identities.saveName')}
            disabled={!renameDraft.trim()}
            onPress={handleConfirmRename}
            style={styles.flexOne}
          />
        }
      >
        <TextInput
          value={renameDraft}
          onChangeText={setRenameDraft}
          placeholder={t('identities.renamePlaceholder')}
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
        title={
          previewIdentity
            ? localizeIdentityName(previewIdentity.id, previewIdentity.name, locale)
            : undefined
        }
        presentation="modal"
        galleryItems={galleryItems}
        activeIndex={previewIndex >= 0 ? previewIndex : 0}
        onActiveIndexChange={(nextIdx) => {
          const nextItem = orderedIdentities[nextIdx];
          if (!nextItem) return;
          setShowingMultiView(false);
          setPreviewIdentityId(nextItem.id);
        }}
        onEndReached={pagination.handleEndReached}
        onClose={() => {
          saveAction.reset();
          setPreviewIdentityId(null);
        }}
        onDismiss={flushPendingPostDismiss}
        onImageLoad={activePreviewSource !== null ? onImageLoad(activePreviewSource) : undefined}
        leftAction={identityLeftAction}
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
  gridContainer: {
    flex: 1,
  },
  gridContent: {
    paddingTop: 2,
  },
  gridTile: {
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
  },
  defaultTileRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 2,
  },
  gridFooter: {
    alignItems: 'center',
    paddingTop: SPACING.lg,
    gap: SPACING.sm,
  },
  countCaption: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    color: COLORS.textMuted,
    paddingVertical: SPACING.sm,
  },
  floatingDockWrap: {
    position: 'absolute',
    left: SPACING.lg,
    right: SPACING.lg,
    alignItems: 'center',
  },
  floatingDock: {
    width: '100%',
    borderRadius: RADII.pill,
    padding: 6,
    flexDirection: 'row',
    gap: 8,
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
  dockSecondaryBtn: {
    backgroundColor: COLORS.surfaceControl,
  },
  dockSecondaryText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  dockPrimaryText: {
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
  defaultStatusText: {
    fontSize: 12,
    fontWeight: '600',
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
