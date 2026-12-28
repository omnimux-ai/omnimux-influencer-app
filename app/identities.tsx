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
  Sparkles,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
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
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { ModalActionNotice } from '@/components/ui/ModalActionNotice';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import { useMeasuredMediaRatios } from '@/components/ui/useMeasuredMediaRatios';
import { useMediaSaveAction } from '@/components/ui/useMediaSaveAction';
import { isMultiPanelViewMode } from '@/domain/influencer/identity-design';
import {
  buildIdentityGalleryRows,
  type IdentityGalleryRow,
} from '@/domain/influencer/identity-gallery-layout';
import type { AlbumPhotoCandidate } from '@/domain/influencer/identity-import';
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
  TYPOGRAPHY,
} from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

const CARD_SCRIM_STOPS = [
  { offset: '0%', color: COLORS.mediaScrim, opacity: 0 },
  { offset: '100%', color: COLORS.mediaScrim, opacity: 0.88 },
] as const;

const galleryRowKeyExtractor = (row: IdentityGalleryRow<StreamerIdentity>) => row.key;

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

  const listRef = useRef<FlatList<IdentityGalleryRow<StreamerIdentity>>>(null);
  const { getRatio, onImageLoad } = useMeasuredMediaRatios();

  const [previewIdentityId, setPreviewIdentityId] = useState<string | null>(null);
  const [showingMultiView, setShowingMultiView] = useState(false);
  const [pickingAlbum, setPickingAlbum] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [actionSheetIdentityId, setActionSheetIdentityId] = useState<string | null>(null);
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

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

  const filtered = useMemo(
    () => pinDefaultIdentityFirst(identities, defaultIdentityId),
    [identities, defaultIdentityId],
  );
  const rows = useMemo(
    () =>
      buildIdentityGalleryRows(filtered, {
        getKey: (item) => item.id,
        getAspectRatio: (item) =>
          resolveIdentityMediaAspectRatio(item, getRatio(item.previewAsset)),
      }),
    [filtered, getRatio],
  );

  const handleLoadMoreLiveTasks = useCallback(
    () => useWorkbenchStore.getState().loadMoreLiveTasks(),
    [],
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
    resetKey: dataMode,
    onLoadMore: handleLoadMoreLiveTasks,
  });

  const handleManualRefresh = useCallback(async () => {
    if (manualRefreshing || dataMode !== 'live' || isGuest) return;
    setManualRefreshing(true);
    try {
      await useWorkbenchStore.getState().syncLiveTasks({ fresh: true });
    } finally {
      setManualRefreshing(false);
    }
  }, [dataMode, isGuest, manualRefreshing]);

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

  const handleSetDefault = useCallback((id: string) => {
    triggerLightImpact();
    useWorkbenchStore.getState().setDefaultIdentity(id);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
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

  const renderSplitPortraitCard = useCallback(
    (item: StreamerIdentity, featured: boolean) => {
      const isDef = item.id === defaultIdentityId;
      const useContain = shouldContainIdentityImage(item, {
        measuredRatio: getRatio(item.previewAsset),
      });

      return (
        <View
          style={[
            styles.splitCard,
            featured ? styles.featuredCard : styles.regularCard,
            isDef && { borderColor: accent.border },
          ]}
        >
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={`预览形象 ${item.name}`}
            haptic
            pressScale={0.99}
            onPress={() => handleOpenPreview(item.id)}
            onLongPress={() => handleOpenQuickActions(item.id, true)}
            containerStyle={styles.splitMediaWrap}
            style={styles.splitMediaBox}
          >
            <AmbientMediaImage
              source={item.previewAsset}
              fit={useContain ? 'ambient-contain' : 'cover'}
              contentPosition={useContain ? 'center' : 'top'}
              blurRadius={14}
              onLoad={onImageLoad(item.previewAsset)}
            />
          </SpringPressable>

          <View style={styles.splitBody}>
            <View style={styles.splitTop}>
              {featured ? (
                <View style={styles.spotlightStatusRow}>
                  <Check size={13} color={accent.primary} strokeWidth={2.5} />
                  <Text style={[styles.spotlightStatusText, { color: accent.light }]}>
                    当前默认
                  </Text>
                </View>
              ) : null}

              <View style={styles.splitTitleRow}>
                <Text
                  style={[
                    styles.splitTitle,
                    featured ? styles.featuredTitle : styles.soloTitle,
                  ]}
                  numberOfLines={2}
                >
                  {item.name}
                </Text>
                {!featured ? (
                  <SpringPressable
                    accessibilityRole="button"
                    accessibilityLabel={`更多操作 ${item.name}`}
                    hitSlop={4}
                    haptic
                    onPress={() => handleOpenQuickActions(item.id)}
                    style={styles.moreIconBtn}
                  >
                    <MoreHorizontal size={18} color={COLORS.textSecondary} strokeWidth={2} />
                  </SpringPressable>
                ) : null}
              </View>
            </View>

            <View style={styles.splitActions}>
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={`使用 ${item.name} 去复刻`}
                haptic
                onPress={() => handleRemake(item.id)}
                style={[styles.cardBtn, styles.pillBtn, { backgroundColor: accent.primary }]}
              >
                <Clapperboard size={15} color={accent.onPrimary} strokeWidth={2} />
                <Text style={[styles.cardBtnPrimaryText, { color: accent.onPrimary }]}>
                  去复刻
                </Text>
              </SpringPressable>

              {featured ? (
                <View style={styles.splitSubRow}>
                  <SpringPressable
                    accessibilityRole="button"
                    accessibilityLabel={`微调重绘 ${item.name}`}
                    haptic
                    onPress={() => handleRefine(item)}
                    containerStyle={styles.flexOne}
                    style={[styles.cardBtn, styles.pillBtn, styles.tonalBtn]}
                  >
                    <Sparkles size={14} color={COLORS.textPrimary} strokeWidth={1.9} />
                    <Text
                      style={styles.tonalBtnText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                    >
                      微调重绘
                    </Text>
                  </SpringPressable>
                  <SpringPressable
                    accessibilityRole="button"
                    accessibilityLabel={`更多操作 ${item.name}`}
                    haptic
                    onPress={() => handleOpenQuickActions(item.id)}
                    style={styles.moreCircleBtn}
                  >
                    <MoreHorizontal size={18} color={COLORS.textPrimary} strokeWidth={2} />
                  </SpringPressable>
                </View>
              ) : (
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={`将 ${item.name} 设为默认`}
                  disabled={isDef}
                  haptic
                  onPress={() => handleSetDefault(item.id)}
                  style={[
                    styles.cardBtn,
                    styles.pillBtn,
                    isDef ? { backgroundColor: accent.container } : styles.tonalBtn,
                  ]}
                >
                  <Text style={[styles.tonalBtnText, isDef && { color: accent.onContainer }]}>
                    {isDef ? '当前默认' : '设为默认'}
                  </Text>
                </SpringPressable>
              )}
            </View>
          </View>
        </View>
      );
    },
    [
      accent.border,
      accent.container,
      accent.light,
      accent.onContainer,
      accent.onPrimary,
      accent.primary,
      defaultIdentityId,
      getRatio,
      handleOpenPreview,
      handleOpenQuickActions,
      handleRefine,
      handleRemake,
      handleSetDefault,
      onImageLoad,
    ],
  );

  const renderWideCard = useCallback(
    (item: StreamerIdentity, aspectRatio: number, featured: boolean) => {
      const isDef = item.id === defaultIdentityId;

      return (
        <View
          style={[
            styles.card,
            featured ? styles.featuredCard : styles.regularCard,
            isDef && { borderColor: accent.border },
          ]}
        >
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={`预览形象 ${item.name}`}
            haptic
            pressScale={0.99}
            onPress={() => handleOpenPreview(item.id)}
            onLongPress={() => handleOpenQuickActions(item.id, true)}
            style={[styles.mediaBoxWide, { aspectRatio }]}
          >
            <AmbientMediaImage
              source={item.previewAsset}
              fit="ambient-contain"
              contentPosition="center"
              blurRadius={14}
              onLoad={onImageLoad(item.previewAsset)}
            />
            {!featured ? (
              <View pointerEvents="none" style={styles.scrimBox}>
                <GradientScrim stops={CARD_SCRIM_STOPS} />
                <Text style={styles.wideScrimTitle} numberOfLines={1}>
                  {item.name}
                </Text>
              </View>
            ) : null}
          </SpringPressable>

          {featured ? (
            <View style={styles.featuredWideFooter}>
              <View style={styles.featuredWideHeader}>
                <View style={styles.featuredWideMeta}>
                  <View style={styles.spotlightStatusRow}>
                    <Check size={13} color={accent.primary} strokeWidth={2.5} />
                    <Text style={[styles.spotlightStatusText, { color: accent.light }]}>
                      当前默认
                    </Text>
                  </View>
                  <Text style={styles.featuredTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                </View>
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={`更多操作 ${item.name}`}
                  haptic
                  onPress={() => handleOpenQuickActions(item.id)}
                  style={styles.moreCircleBtn}
                >
                  <MoreHorizontal size={18} color={COLORS.textPrimary} strokeWidth={2} />
                </SpringPressable>
              </View>

              <View style={styles.wideActionsRow}>
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={`微调重绘 ${item.name}`}
                  haptic
                  onPress={() => handleRefine(item)}
                  containerStyle={styles.flexOne}
                  style={[styles.cardBtn, styles.pillBtn, styles.tonalBtn]}
                >
                  <Sparkles size={14} color={COLORS.textPrimary} strokeWidth={1.9} />
                  <Text style={styles.tonalBtnText}>微调重绘</Text>
                </SpringPressable>
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={`使用 ${item.name} 去复刻`}
                  haptic
                  onPress={() => handleRemake(item.id)}
                  containerStyle={styles.widePrimaryWrap}
                  style={[styles.cardBtn, styles.pillBtn, { backgroundColor: accent.primary }]}
                >
                  <Clapperboard size={15} color={accent.onPrimary} strokeWidth={2} />
                  <Text style={[styles.cardBtnPrimaryText, { color: accent.onPrimary }]}>
                    去复刻
                  </Text>
                </SpringPressable>
              </View>
            </View>
          ) : (
            <View style={styles.wideActionsRowPadded}>
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={`将 ${item.name} 设为默认`}
                disabled={isDef}
                haptic
                onPress={() => handleSetDefault(item.id)}
                containerStyle={styles.flexOne}
                style={[
                  styles.cardBtn,
                  styles.pillBtn,
                  isDef ? { backgroundColor: accent.container } : styles.tonalBtn,
                ]}
              >
                <Text style={[styles.cardBtnText, isDef && { color: accent.onContainer }]}>
                  {isDef ? '当前默认' : '设为默认'}
                </Text>
              </SpringPressable>
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={`使用 ${item.name} 去复刻`}
                haptic
                onPress={() => handleRemake(item.id)}
                containerStyle={styles.widePrimaryWrap}
                style={[styles.cardBtn, styles.pillBtn, { backgroundColor: accent.primary }]}
              >
                <Clapperboard size={15} color={accent.onPrimary} strokeWidth={2} />
                <Text style={[styles.cardBtnPrimaryText, { color: accent.onPrimary }]}>
                  去复刻
                </Text>
              </SpringPressable>
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={`更多操作 ${item.name}`}
                haptic
                onPress={() => handleOpenQuickActions(item.id)}
                style={styles.moreCircleBtn}
              >
                <MoreHorizontal size={18} color={COLORS.textPrimary} strokeWidth={2} />
              </SpringPressable>
            </View>
          )}
        </View>
      );
    },
    [
      accent.border,
      accent.container,
      accent.light,
      accent.onContainer,
      accent.onPrimary,
      accent.primary,
      defaultIdentityId,
      handleOpenPreview,
      handleOpenQuickActions,
      handleRefine,
      handleRemake,
      handleSetDefault,
      onImageLoad,
    ],
  );

  const renderPairedPortraitCard = useCallback(
    (item: StreamerIdentity) => {
      const isDef = item.id === defaultIdentityId;
      const useContain = shouldContainIdentityImage(item, {
        measuredRatio: getRatio(item.previewAsset),
      });

      return (
        <View
          key={item.id}
          style={[styles.card, styles.cardPortrait, styles.regularCard, isDef && { borderColor: accent.border }]}
        >
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={`预览形象 ${item.name}`}
            haptic
            pressScale={0.98}
            onPress={() => handleOpenPreview(item.id)}
            onLongPress={() => handleOpenQuickActions(item.id, true)}
            style={styles.mediaBoxPortrait}
          >
            <AmbientMediaImage
              source={item.previewAsset}
              fit={useContain ? 'ambient-contain' : 'cover'}
              contentPosition={useContain ? 'center' : 'top'}
              blurRadius={14}
              onLoad={onImageLoad(item.previewAsset)}
            />
            <View pointerEvents="none" style={styles.scrimBox}>
              <GradientScrim stops={CARD_SCRIM_STOPS} />
              <Text style={styles.cardTitle} numberOfLines={1}>
                {item.name}
              </Text>
            </View>
          </SpringPressable>

          <View style={styles.pairActionsRow}>
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={`将 ${item.name} 设为默认`}
              disabled={isDef}
              haptic
              onPress={() => handleSetDefault(item.id)}
              containerStyle={styles.flexOne}
              style={[
                styles.cardBtn,
                styles.pillBtnCompact,
                isDef ? { backgroundColor: accent.container } : styles.tonalBtn,
              ]}
            >
              <Text
                style={[styles.cardBtnText, isDef && { color: accent.onContainer }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {isDef ? '当前默认' : '设为默认'}
              </Text>
            </SpringPressable>
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={`使用 ${item.name} 去复刻`}
              haptic
              onPress={() => handleRemake(item.id)}
              containerStyle={styles.flexOne}
              style={[styles.cardBtn, styles.pillBtnCompact, { backgroundColor: accent.primary }]}
            >
              <Text
                style={[styles.cardBtnPrimaryText, { color: accent.onPrimary }]}
                numberOfLines={1}
              >
                去复刻
              </Text>
            </SpringPressable>
          </View>
        </View>
      );
    },
    [
      accent.border,
      accent.container,
      accent.onContainer,
      accent.onPrimary,
      accent.primary,
      defaultIdentityId,
      getRatio,
      handleOpenPreview,
      handleOpenQuickActions,
      handleRemake,
      handleSetDefault,
      onImageLoad,
    ],
  );

  const renderGalleryRow = useCallback(
    ({ item: row }: { item: IdentityGalleryRow<StreamerIdentity> }) => {
      switch (row.kind) {
        case 'featured-portrait':
          return renderSplitPortraitCard(row.item, true);
        case 'featured-wide':
          return renderWideCard(row.item, row.aspectRatio, true);
        case 'section-header':
          return (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{row.title}</Text>
            </View>
          );
        case 'solo-portrait':
          return renderSplitPortraitCard(row.item, false);
        case 'wide':
          return renderWideCard(row.item, row.aspectRatio, false);
        case 'pair':
          return (
            <View style={styles.gridRow}>
              {renderPairedPortraitCard(row.items[0])}
              {renderPairedPortraitCard(row.items[1])}
            </View>
          );
      }
    },
    [renderPairedPortraitCard, renderSplitPortraitCard, renderWideCard],
  );

  const actionSheetIsDefault = actionSheetIdentity
    ? actionSheetIdentity.id === defaultIdentityId
    : false;

  return (
    <View style={styles.root}>
      <OverlayHeader title="我的形象" leftKind="back" fallbackHref="/" />

      <FlatList<IdentityGalleryRow<StreamerIdentity>>
        ref={listRef}
        data={rows}
        keyExtractor={galleryRowKeyExtractor}
        contentContainerStyle={[
          styles.gridContent,
          { paddingBottom: Math.max(insets.bottom + 88, 96) },
        ]}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        showsVerticalScrollIndicator={false}
        onEndReached={pagination.handleEndReached}
        onEndReachedThreshold={0.4}
        onLayout={pagination.handleLayout}
        onContentSizeChange={pagination.handleContentSizeChange}
        onScrollBeginDrag={pagination.handleScrollBeginDrag}
        refreshControl={
          dataMode === 'live' && !isGuest ? (
            <RefreshControl
              refreshing={manualRefreshing}
              tintColor={accent.primary}
              colors={[accent.primary]}
              onRefresh={() => void handleManualRefresh()}
            />
          ) : undefined
        }
        ListEmptyComponent={
          dataMode === 'live' && !isGuest && loadingMoreTasks ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator size="small" color={accent.primary} />
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>暂无形象，可相册导入或新建形象</Text>
            </View>
          )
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
        renderItem={renderGalleryRow}
      />

      <GlassSurface
        variant="chrome"
        style={[styles.footerGlass, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}
      >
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
      </GlassSurface>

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
          }
        }}
      />

      <BottomSheetModal
        visible={actionSheetIdentity !== null}
        title={actionSheetIdentity?.name ?? '形象操作'}
        presentation="overlay"
        onClose={() => setActionSheetIdentityId(null)}
      >
        {actionSheetIdentity ? (
          <View style={styles.quickSheetBody}>
            <View style={styles.quickSheetPreviewRow}>
              <View style={styles.quickSheetThumb}>
                <AmbientMediaImage
                  source={actionSheetIdentity.previewAsset}
                  fit={
                    shouldContainIdentityImage(actionSheetIdentity, {
                      measuredRatio: getRatio(actionSheetIdentity.previewAsset),
                    })
                      ? 'ambient-contain'
                      : 'cover'
                  }
                  contentPosition="top"
                  blurRadius={8}
                />
              </View>
              <View style={styles.quickSheetMeta}>
                <Text style={styles.quickSheetName} numberOfLines={1}>
                  {actionSheetIdentity.name}
                </Text>
                {actionSheetIsDefault ? (
                  <Text style={[styles.quickSheetStatus, { color: accent.primary }]}>
                    当前默认
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.quickSheetActions}>
              <InkButton
                label="去复刻"
                icon={<Clapperboard size={16} color={accent.onPrimary} strokeWidth={2} />}
                onPress={() => {
                  const id = actionSheetIdentity.id;
                  setActionSheetIdentityId(null);
                  handleRemake(id);
                }}
              />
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
  gridContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    gap: SPACING.md,
  },
  sectionHeader: {
    paddingTop: SPACING.sm,
    paddingBottom: 2,
  },
  sectionTitle: {
    ...TYPOGRAPHY.titleSection,
    color: COLORS.textPrimary,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
  },
  card: {
    ...SQUIRCLE,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  splitCard: {
    ...SQUIRCLE,
    flexDirection: 'row',
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  featuredCard: {
    borderRadius: RADII.media,
  },
  regularCard: {
    borderRadius: RADII.card,
  },
  cardPortrait: {
    flex: 1,
  },
  splitMediaWrap: {
    width: '46%',
  },
  splitMediaBox: {
    width: '100%',
    aspectRatio: 3 / 4,
    backgroundColor: COLORS.surfaceMedia,
    overflow: 'hidden',
  },
  splitBody: {
    flex: 1,
    padding: 14,
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  splitTop: {
    gap: 6,
  },
  spotlightStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  spotlightStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  splitTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 4,
  },
  splitTitle: {
    flex: 1,
    color: COLORS.textPrimary,
  },
  featuredTitle: {
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
  },
  soloTitle: {
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 22,
  },
  splitActions: {
    gap: SPACING.sm,
  },
  splitSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  mediaBoxPortrait: {
    aspectRatio: 3 / 4,
    backgroundColor: COLORS.surfaceMedia,
    overflow: 'hidden',
  },
  mediaBoxWide: {
    width: '100%',
    backgroundColor: COLORS.surfaceCard,
    overflow: 'hidden',
  },
  scrimBox: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 24,
    paddingHorizontal: 10,
    paddingBottom: 8,
  },
  wideScrimTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  featuredWideFooter: {
    padding: SPACING.md,
    gap: 10,
    backgroundColor: COLORS.surfaceCard,
  },
  featuredWideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  featuredWideMeta: {
    flex: 1,
    gap: 2,
  },
  wideActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  wideActionsRowPadded: {
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.surfaceCard,
  },
  widePrimaryWrap: {
    flex: 1.25,
  },
  pairActionsRow: {
    padding: 8,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: COLORS.surfaceCard,
  },
  cardBtn: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  pillBtn: {
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
  },
  pillBtnCompact: {
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
  },
  tonalBtn: {
    backgroundColor: COLORS.surfaceControl,
  },
  tonalBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  cardBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  cardBtnPrimaryText: {
    fontSize: 13,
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
  moreIconBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    marginTop: -10,
    marginRight: -10,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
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
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
  },
  quickSheetStatus: {
    fontSize: 12,
    fontWeight: '600',
  },
  quickSheetActions: {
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
  footerGlass: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    flexDirection: 'row',
    gap: 10,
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
