import * as Haptics from 'expo-haptics';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import {
  Check,
  Film,
  ImagePlus,
  Link2,
  MapPin,
  Palette,
  Plus,
  Scissors,
  Shirt,
  Sparkles,
  Upload,
  User,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumImportSheet } from '@/components/identity/AlbumImportSheet';
import { RecentProjectPickerSheet } from '@/components/remake/RecentProjectPickerSheet';
import { RemakeGenerateSheet } from '@/components/remake/RemakeGenerateSheet';
import { RemakeStyleDock } from '@/components/remake/RemakeStyleDock';
import { StyleReferenceSheet } from '@/components/remake/StyleReferenceSheet';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { ReferenceTemplateCarousel } from '@/components/ui/ReferenceTemplateCarousel';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import { buildTemplateRefVideo, shouldAutoLoadExplore } from '@/domain/influencer/explore-adapter';
import type { AlbumPhotoCandidate } from '@/domain/influencer/identity-import';
import { normalizeBillableVideoDurationSec } from '@/domain/influencer/pricing';
import {
  PUBLIC_STYLE_USAGE,
  selectPublicStyleAsset,
} from '@/domain/influencer/public-style-assets';
import {
  shouldAutoOpenRecentProjectPicker,
  type RecentProjectTab,
} from '@/domain/influencer/recent-projects';
import {
  buildRemakeQualityOptions,
  resolveSelectedRemakeResolution,
} from '@/domain/influencer/remake-quality';
import {
  CUSTOM_STYLE_OVERRIDE_ID,
  pinDefaultIdentityFirst,
  resolveActiveRemakeIdentity,
} from '@/domain/influencer/remake-recipe';
import {
  computeStyleDrawerHeights,
  createStyleSessionSnapshot,
  shouldShowCustomStyleSlot,
  syncStyleSelectionOrder,
  type StyleDrawerDetent,
  type StyleSessionSnapshot,
} from '@/domain/influencer/remake-style-dock';
import {
  STYLE_EXTRACT_UNIT_USD,
  isRemakeSubmitBlockedByStyleExtracts,
  isStyleExtractActiveStatus,
  quoteStyleExtractCredits,
  resolveActiveCustomRefMedia,
} from '@/domain/influencer/style-extract';
import { getGalleryVariantLabel } from '@/domain/influencer/styling';
import type { StyleDimensionId, VideoGenerationResolution } from '@/domain/influencer/types';
import { shouldContainIdentityImage } from '@/domain/influencer/work-preview';
import { pickIdentityImagesFromAlbum } from '@/services/api/album-picker';
import {
  STYLE_DIMS,
  STYLE_PRESETS,
  VIDEO_REF_TEMPLATES,
  type HeroTemplateItem,
} from '@/services/api/starmiro-catalog';
import {
  createPublicStyleBrowseSeed,
  usePublicStyleCatalog,
} from '@/services/api/use-public-style-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, TOUCH_TARGET_MIN } from '@/theme/tokens';

type UpperGridSlotId = 'identity' | 'video' | StyleDimensionId;

const PICKER_LIST_SEP = () => <View style={styles.pickerSeparator} />;

function renderStyleDimIcon(dim: StyleDimensionId) {
  switch (dim) {
    case 'outfit':
      return <Shirt size={14} color={COLORS.textMuted} />;
    case 'hair':
      return <Scissors size={14} color={COLORS.textMuted} />;
    case 'accessory':
      return <Sparkles size={14} color={COLORS.textMuted} />;
    case 'scene':
      return <MapPin size={14} color={COLORS.textMuted} />;
    case 'style':
      return <Palette size={14} color={COLORS.textMuted} />;
  }
}

export default function RemakeModalScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const focused = useIsFocused();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const showToast = useToastStore((s) => s.show);

  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const selectedIdentityId = useWorkbenchStore((s) => s.selectedIdentityId);
  const selectIdentityForRemake = useWorkbenchStore((s) => s.selectIdentityForRemake);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const importAlbumIdentity = useWorkbenchStore((s) => s.importAlbumIdentity);
  const pricingConfig = useWorkbenchStore((s) => s.pricingConfig);
  const videoResolutionPricesUsd = useWorkbenchStore((s) => s.videoResolutionPricesUsd);
  const refreshLivePricing = useWorkbenchStore((s) => s.refreshLivePricing);
  const tasksLoadedOnce = useWorkbenchStore((s) => s.tasksLoadedOnce);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const tasksHasMore = useWorkbenchStore((s) => s.tasksHasMore);
  const loadingMoreTasks = useWorkbenchStore((s) => s.loadingMoreTasks);
  const tasksLoadMoreError = useWorkbenchStore((s) => s.tasksLoadMoreError);
  const loadMoreLiveTasks = useWorkbenchStore((s) => s.loadMoreLiveTasks);
  const orderedIdentities = useMemo(
    () => pinDefaultIdentityFirst(identities, defaultIdentityId),
    [identities, defaultIdentityId],
  );

  const refVideo = useWorkbenchStore((s) => s.refVideo);
  const setRefVideo = useWorkbenchStore((s) => s.setRefVideo);

  const activeStyleDim = useWorkbenchStore((s) => s.activeStyleDim);
  const setActiveStyleDim = useWorkbenchStore((s) => s.setActiveStyleDim);
  const styleOverrides = useWorkbenchStore((s) => s.styleOverrides);
  const setStyleOverride = useWorkbenchStore((s) => s.setStyleOverride);
  const publicStyleSelections = useWorkbenchStore((s) => s.publicStyleSelections);
  const publicStyleAssets = useWorkbenchStore((s) => s.publicStyleAssets);
  const setPublicStyleSelection = useWorkbenchStore((s) => s.setPublicStyleSelection);
  const resetStyleOverrides = useWorkbenchStore((s) => s.resetStyleOverrides);
  const pinStyleSessionSnapshot = useWorkbenchStore((s) => s.pinStyleSessionSnapshot);
  const releaseStyleSessionSnapshot = useWorkbenchStore((s) => s.releaseStyleSessionSnapshot);
  const restoreStyleSessionSnapshot = useWorkbenchStore((s) => s.restoreStyleSessionSnapshot);
  const styleCustomImages = useWorkbenchStore((s) => s.styleCustomImages);
  const removeStyleCustomImage = useWorkbenchStore((s) => s.removeStyleCustomImage);
  const styleExtracts = useWorkbenchStore((s) => s.styleExtracts);
  const styleSelectionOrder = useWorkbenchStore((s) => s.styleSelectionOrder);
  const applyStyleDirectImage = useWorkbenchStore((s) => s.applyStyleDirectImage);
  const startStyleElementExtract = useWorkbenchStore((s) => s.startStyleElementExtract);
  const commitStyleExtractMode = useWorkbenchStore((s) => s.commitStyleExtractMode);
  const gatewayCapabilities = useWorkbenchStore((s) => s.gatewayCapabilities);
  const liveExploreTemplates = useWorkbenchStore((s) => s.liveExploreTemplates);
  const loadingExplore = useWorkbenchStore((s) => s.loadingExplore);
  const exploreLoaded = useWorkbenchStore((s) => s.exploreLoaded);
  const exploreError = useWorkbenchStore((s) => s.exploreError);
  const loadLiveExplore = useWorkbenchStore((s) => s.loadLiveExplore);

  const remakeScrollTarget = useWorkbenchStore((s) => s.remakeScrollTarget);
  const clearRemakeScrollTarget = useWorkbenchStore((s) => s.clearRemakeScrollTarget);
  const remakeAutoOpenPicker = useWorkbenchStore((s) => s.remakeAutoOpenPicker);
  const clearRemakeAutoOpenPicker = useWorkbenchStore((s) => s.clearRemakeAutoOpenPicker);
  const works = useWorkbenchStore((s) => s.works);
  const syncLiveTasks = useWorkbenchStore((s) => s.syncLiveTasks);
  const submitting = useWorkbenchStore((s) => s.submitting);
  const submitRemakeGeneration = useWorkbenchStore((s) => s.submitRemakeGeneration);
  const importReferenceLinkToRemake = useWorkbenchStore((s) => s.importReferenceLinkToRemake);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const styleSnapshotRef = useRef<StyleSessionSnapshot | null>(null);
  const slotsSectionYRef = useRef(0);
  const styleOpenScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [highlightRefCard, setHighlightRefCard] = useState(false);
  const [recentPickerOpen, setRecentPickerOpen] = useState(false);
  const [recentPickerInitialTab, setRecentPickerInitialTab] = useState<RecentProjectTab>('all');
  const [pickerOpen, setPickerOpen] = useState(false);
  const autoOpenPicker = shouldAutoOpenRecentProjectPicker({ focused, remakeAutoOpenPicker });
  const isRecentPickerVisible = recentPickerOpen || autoOpenPicker;
  const resolvedRecentPickerTab: RecentProjectTab = autoOpenPicker ? 'all' : recentPickerInitialTab;
  const [pickingAlbumIdentity, setPickingAlbumIdentity] = useState(false);
  const [albumImportDrafts, setAlbumImportDrafts] = useState<AlbumPhotoCandidate[]>([]);
  const [albumImportOpen, setAlbumImportOpen] = useState(false);
  const [linkImportOpen, setLinkImportOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkAuthorized, setLinkAuthorized] = useState(false);
  const [linkImporting, setLinkImporting] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [styleSheetOpen, setStyleSheetOpen] = useState(false);
  const [styleSheetMode, setStyleSheetMode] = useState<'add' | 'edit'>('add');
  const [styleDrawerOpen, setStyleDrawerOpen] = useState(false);
  const [styleDrawerDetent, setStyleDrawerDetent] = useState<StyleDrawerDetent>('medium');
  const [detailStyleDim, setDetailStyleDim] = useState<StyleDimensionId | null>(null);
  const [generateSheetOpen, setGenerateSheetOpen] = useState(false);
  const [selectedResolution, setSelectedResolution] = useState<VideoGenerationResolution | null>(
    null,
  );
  const [prevDataMode, setPrevDataMode] = useState(dataMode);
  const [styleBrowseSeed, setStyleBrowseSeed] = useState<string>();

  if (prevDataMode !== dataMode) {
    setPrevDataMode(dataMode);
    setStyleDrawerOpen(false);
    setStyleDrawerDetent('medium');
    setDetailStyleDim(null);
    setGenerateSheetOpen(false);
    setSelectedResolution(null);
  }

  useFocusEffect(
    useCallback(() => {
      setStyleBrowseSeed(createPublicStyleBrowseSeed());
      return () => setStyleBrowseSeed(undefined);
    }, []),
  );

  const pickerPostDismissRef = useRef<(() => void) | null>(null);
  const pickerPostDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPickerPostDismiss = useCallback(() => {
    if (pickerPostDismissTimerRef.current) {
      clearTimeout(pickerPostDismissTimerRef.current);
      pickerPostDismissTimerRef.current = null;
    }
    const action = pickerPostDismissRef.current;
    if (!action) return;
    pickerPostDismissRef.current = null;
    action();
  }, []);

  useEffect(() => {
    return () => {
      if (pickerPostDismissTimerRef.current) {
        clearTimeout(pickerPostDismissTimerRef.current);
        pickerPostDismissTimerRef.current = null;
      }
      if (styleOpenScrollTimerRef.current) {
        clearTimeout(styleOpenScrollTimerRef.current);
        styleOpenScrollTimerRef.current = null;
      }
      pickerPostDismissRef.current = null;
      styleSnapshotRef.current = null;
      releaseStyleSessionSnapshot();
    };
  }, [releaseStyleSessionSnapshot]);

  useEffect(() => {
    styleSnapshotRef.current = null;
    releaseStyleSessionSnapshot();
  }, [dataMode, releaseStyleSessionSnapshot]);

  const closePickerAndRun = (action: () => void) => {
    setPickerOpen(false);
    if (Platform.OS === 'web') {
      action();
      return;
    }
    pickerPostDismissRef.current = action;
    if (pickerPostDismissTimerRef.current) {
      clearTimeout(pickerPostDismissTimerRef.current);
    }
    pickerPostDismissTimerRef.current = setTimeout(flushPickerPostDismiss, 420);
  };

  const usage = PUBLIC_STYLE_USAGE[activeStyleDim];
  const publicCatalog = usePublicStyleCatalog(usage, {
    enabled: focused && dataMode === 'live',
    browseSeed: styleBrowseSeed,
  });

  const pickerPagination = useLazyListPagination({
    enabled: pickerOpen && dataMode === 'live' && !isGuest,
    axis: 'vertical',
    hasLoadedInitial: tasksLoadedOnce,
    hasMore: tasksHasMore,
    loading: syncingTasks,
    loadingMore: loadingMoreTasks,
    hasError: Boolean(tasksLoadMoreError),
    itemsCount: orderedIdentities.length,
    resetKey: `${dataMode}:picker`,
    onLoadMore: loadMoreLiveTasks,
  });

  const activeIdentity = useMemo(
    () => resolveActiveRemakeIdentity(identities, selectedIdentityId, defaultIdentityId),
    [identities, selectedIdentityId, defaultIdentityId],
  );

  const openStyleDrawer = useCallback(
    (dim: StyleDimensionId, initialDetent: StyleDrawerDetent = 'medium') => {
      const openingFromCollapsed = !styleDrawerOpen;
      let hasInsertedStyleCards = false;
      if (openingFromCollapsed) {
        const curr = useWorkbenchStore.getState();
        hasInsertedStyleCards =
          syncStyleSelectionOrder(
            curr.styleSelectionOrder,
            curr.styleOverrides,
            curr.styleCustomImages,
            curr.styleExtracts,
          ).length > 0;
        const snapshot = createStyleSessionSnapshot({
          styleOverrides: curr.styleOverrides,
          publicStyleSelections: curr.publicStyleSelections,
          publicStyleAssets: curr.publicStyleAssets,
          styleCustomImages: curr.styleCustomImages,
          styleExtracts: curr.styleExtracts,
          styleSelectionOrder: curr.styleSelectionOrder,
        });
        styleSnapshotRef.current = snapshot;
        pinStyleSessionSnapshot(snapshot);
      }
      setActiveStyleDim(dim);
      setStyleDrawerDetent(initialDetent);
      setStyleDrawerOpen(true);

      if (openingFromCollapsed && initialDetent === 'medium') {
        if (styleOpenScrollTimerRef.current) {
          clearTimeout(styleOpenScrollTimerRef.current);
        }
        styleOpenScrollTimerRef.current = setTimeout(() => {
          styleOpenScrollTimerRef.current = null;
          if (hasInsertedStyleCards) {
            scrollRef.current?.scrollToEnd({ animated: true });
          } else if (slotsSectionYRef.current > 0) {
            scrollRef.current?.scrollTo({
              y: Math.max(0, slotsSectionYRef.current - 10),
              animated: true,
            });
          }
        }, 90);
      }
    },
    [styleDrawerOpen, pinStyleSessionSnapshot, setActiveStyleDim],
  );

  const handleCancelStyleDrawer = useCallback(() => {
    const snapshot = styleSnapshotRef.current;
    styleSnapshotRef.current = null;
    if (snapshot) {
      restoreStyleSessionSnapshot(snapshot);
    } else {
      releaseStyleSessionSnapshot();
    }
    setStyleDrawerOpen(false);
    setStyleDrawerDetent('medium');
  }, [restoreStyleSessionSnapshot, releaseStyleSessionSnapshot]);

  const handleConfirmStyleDrawer = useCallback(() => {
    styleSnapshotRef.current = null;
    releaseStyleSessionSnapshot();
    setStyleDrawerOpen(false);
    setStyleDrawerDetent('medium');
  }, [releaseStyleSessionSnapshot]);

  useEffect(() => {
    if (!focused || !remakeScrollTarget) return;
    const timer = setTimeout(() => {
      if (remakeScrollTarget === 'style') {
        openStyleDrawer(useWorkbenchStore.getState().activeStyleDim, 'medium');
      } else if (remakeScrollTarget === 'top') {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
      clearRemakeScrollTarget();
    }, 180);
    return () => clearTimeout(timer);
  }, [focused, remakeScrollTarget, clearRemakeScrollTarget, openStyleDrawer]);

  useEffect(() => {
    if (
      shouldAutoLoadExplore({
        focused,
        dataMode,
        exploreLoaded,
        loadingExplore,
        exploreError,
        templateCount: liveExploreTemplates.length,
      })
    ) {
      void loadLiveExplore();
    }
  }, [
    focused,
    dataMode,
    exploreLoaded,
    loadingExplore,
    exploreError,
    liveExploreTemplates.length,
    loadLiveExplore,
  ]);

  const effectiveResolution = useMemo(
    () => resolveSelectedRemakeResolution(selectedResolution, dataMode, gatewayCapabilities),
    [selectedResolution, dataMode, gatewayCapabilities],
  );
  const billableDurationSec = normalizeBillableVideoDurationSec(refVideo?.durationSec);
  const qualityOptions = useMemo(
    () =>
      buildRemakeQualityOptions({
        durationSec: refVideo?.durationSec,
        dataMode,
        pricingConfig,
        videoResolutionPricesUsd,
        capabilities: gatewayCapabilities,
      }),
    [
      refVideo?.durationSec,
      dataMode,
      pricingConfig,
      videoResolutionPricesUsd,
      gatewayCapabilities,
    ],
  );
  const styleRefGate = isRemakeSubmitBlockedByStyleExtracts({
    overrides: styleOverrides,
    styleExtracts,
    customImages: styleCustomImages,
  });
  const canSubmit = Boolean(refVideo && activeIdentity && !styleRefGate.blocked);
  const activeStyleDims = useMemo(
    () =>
      syncStyleSelectionOrder(
        styleSelectionOrder,
        styleOverrides,
        styleCustomImages,
        styleExtracts,
      ),
    [styleSelectionOrder, styleOverrides, styleCustomImages, styleExtracts],
  );
  const hasStyleCustomized = activeStyleDims.length > 0;
  const templateItems = dataMode === 'live' ? liveExploreTemplates : VIDEO_REF_TEMPLATES;

  const activeDimLabel = STYLE_DIMS.find((d) => d.id === activeStyleDim)?.label ?? '造型';
  const selectedPresetId = styleOverrides[activeStyleDim];
  const activeCustomImage = styleCustomImages[activeStyleDim] ?? null;
  const activeStyleStatusRecord = styleExtracts[activeStyleDim] ?? null;
  const activeDimGenerating = isStyleExtractActiveStatus(activeStyleStatusRecord?.status);
  const activeDimFailed =
    selectedPresetId === CUSTOM_STYLE_OVERRIDE_ID &&
    activeStyleStatusRecord?.status === 'failed' &&
    !activeCustomImage;
  const showCustomStyleCard = shouldShowCustomStyleSlot({
    selectedOverrideId: selectedPresetId,
    hasCustomImage: Boolean(activeCustomImage?.uri),
    extractStatus: activeStyleStatusRecord?.status,
  });
  const styleFeatureEnabled =
    dataMode === 'mock' || gatewayCapabilities.styleExtractAvailable !== false;
  const styleFeatureCredits = quoteStyleExtractCredits(
    gatewayCapabilities.styleExtract?.unitPriceUsd ?? STYLE_EXTRACT_UNIT_USD,
    pricingConfig.groupRatio,
    gatewayCapabilities.styleExtract?.creditsPerExtract,
  );
  const nonFollowPresets = useMemo(
    () => (STYLE_PRESETS[activeStyleDim] ?? []).filter((item) => item.id !== 'follow'),
    [activeStyleDim],
  );

  const styleDimOptions = useMemo(
    () =>
      STYLE_DIMS.map((d) => ({
        value: d.id,
        label: d.label,
        hasDot:
          activeStyleDims.includes(d.id) ||
          isStyleExtractActiveStatus(styleExtracts[d.id]?.status),
      })),
    [activeStyleDims, styleExtracts],
  );

  const upperGridRows = useMemo(() => {
    const items: UpperGridSlotId[] = ['identity', 'video', ...activeStyleDims];
    const rows: [UpperGridSlotId, UpperGridSlotId | null][] = [];
    for (let i = 0; i < items.length; i += 2) {
      rows.push([items[i], items[i + 1] ?? null]);
    }
    return rows;
  }, [activeStyleDims]);

  const { mediumHeight } = useMemo(
    () => computeStyleDrawerHeights({ windowHeight, topInset: insets.top }),
    [windowHeight, insets.top],
  );

  const prevStyleCountRef = useRef(activeStyleDims.length);
  useEffect(() => {
    const prevCount = prevStyleCountRef.current;
    prevStyleCountRef.current = activeStyleDims.length;
    if (
      activeStyleDims.length > prevCount &&
      styleDrawerOpen &&
      styleDrawerDetent === 'medium'
    ) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 90);
      return () => clearTimeout(timer);
    }
  }, [activeStyleDims.length, styleDrawerOpen, styleDrawerDetent]);

  const clearStyleDim = useCallback(
    (dim: StyleDimensionId) => {
      if (
        styleOverrides[dim] === CUSTOM_STYLE_OVERRIDE_ID ||
        styleCustomImages[dim] ||
        styleExtracts[dim]
      ) {
        removeStyleCustomImage(dim);
      } else {
        setStyleOverride(dim, 'follow');
      }
    },
    [styleOverrides, styleCustomImages, styleExtracts, removeStyleCustomImage, setStyleOverride],
  );

  const resolveUpperStyleCard = useCallback(
    (dim: StyleDimensionId) => {
      const dimLabel = STYLE_DIMS.find((d) => d.id === dim)?.label ?? '造型';
      const overrideId = styleOverrides[dim];
      const customImg = styleCustomImages[dim];
      const extractRec = styleExtracts[dim];
      const generating = isStyleExtractActiveStatus(extractRec?.status);
      const failed =
        overrideId === CUSTOM_STYLE_OVERRIDE_ID &&
        extractRec?.status === 'failed' &&
        !customImg;

      if (overrideId === CUSTOM_STYLE_OVERRIDE_ID || generating || failed) {
        const resolvedCustom = resolveActiveCustomRefMedia({
          record: extractRec,
          customImage: customImg,
        });
        return {
          dimLabel,
          title: `自选${dimLabel}`,
          meta: generating
            ? `${Math.max(0, Math.min(99, extractRec?.progress ?? 0))}%`
            : failed
              ? '失败'
              : null,
          isError: failed,
          generating,
          imageSource: generating || failed ? extractRec?.sourceUri : (resolvedCustom?.uri ?? customImg?.uri),
          asset: undefined,
          selectedVariantKey: undefined,
          extractRec,
          customImg,
        };
      }

      if (dataMode === 'live') {
        const sel = publicStyleSelections[dim];
        const asset = publicStyleAssets[dim];
        const activeVariant =
          asset && asset.variants.length > 1 && sel
            ? asset.variants.find((v) => v.key === sel.ref.variant)
            : undefined;
        return {
          dimLabel,
          title: sel?.title ?? dimLabel,
          meta: activeVariant ? getGalleryVariantLabel(activeVariant) : null,
          isError: false,
          generating: false,
          imageSource: sel?.imageUrl,
          asset,
          selectedVariantKey: sel?.ref.variant,
          extractRec: undefined,
          customImg: undefined,
        };
      }

      const preset = STYLE_PRESETS[dim]?.find((p) => p.id === overrideId);
      return {
        dimLabel,
        title: preset?.name ?? dimLabel,
        meta: null,
        isError: false,
        generating: false,
        imageSource: preset?.asset,
        asset: undefined,
        selectedVariantKey: undefined,
        extractRec: undefined,
        customImg: undefined,
      };
    },
    [dataMode, publicStyleAssets, publicStyleSelections, styleCustomImages, styleExtracts, styleOverrides],
  );

  const activeDetailData = useMemo(() => {
    if (!detailStyleDim || !activeStyleDims.includes(detailStyleDim)) return null;
    return {
      dim: detailStyleDim,
      ...resolveUpperStyleCard(detailStyleDim),
    };
  }, [detailStyleDim, activeStyleDims, resolveUpperStyleCard]);

  const triggerRefHighlight = () => {
    setHighlightRefCard(true);
    setTimeout(() => setHighlightRefCard(false), 1400);
  };

  const handleApplyTemplate = (tpl: HeroTemplateItem) => {
    const video = buildTemplateRefVideo(tpl, dataMode);
    triggerRefHighlight();
    if (!video) {
      showToast('Live 模式请从相册选取或通过导入链接添加参考视频', 'info');
      return;
    }
    setRefVideo(video);
  };

  const handleOpenAddReference = () => {
    setStyleSheetMode('add');
    setStyleSheetOpen(true);
  };

  const handleOpenCustomReferenceSheet = () => {
    setStyleSheetMode('edit');
    setStyleSheetOpen(true);
  };

  const openRecentProjectPicker = (tab: RecentProjectTab = 'all') => {
    setRecentPickerInitialTab(tab);
    setRecentPickerOpen(true);
  };

  const closeRecentProjectPicker = () => {
    setRecentPickerOpen(false);
    clearRemakeAutoOpenPicker();
  };

  const handleStartAlbumImport = async (fromPickerSheet: boolean) => {
    if (pickingAlbumIdentity || submitting) return;
    if (fromPickerSheet) {
      setPickerOpen(false);
      if (Platform.OS === 'ios') {
        await new Promise((resolve) => setTimeout(resolve, 320));
      }
    }
    setPickingAlbumIdentity(true);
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
        setAlbumImportDrafts(res.images);
        setAlbumImportOpen(true);
      }
    } finally {
      setPickingAlbumIdentity(false);
    }
  };

  const handleOpenGenerateSheet = () => {
    if (!canSubmit || submitting) return;
    void Haptics.selectionAsync().catch(() => undefined);
    if (styleDrawerOpen) {
      handleConfirmStyleDrawer();
    }
    setSelectedResolution(effectiveResolution);
    if (dataMode === 'live' && !pricingConfig.isLiveSynced) {
      void refreshLivePricing();
    }
    setGenerateSheetOpen(true);
  };

  const handleConfirmGenerate = async () => {
    if (!effectiveResolution || submitting) return;
    const ok = await submitRemakeGeneration({
      resolution: effectiveResolution,
      onRetrySubmitted: () => {
        setGenerateSheetOpen(false);
        router.dismissTo('/works');
      },
    });
    if (ok) {
      setGenerateSheetOpen(false);
      router.dismissTo('/works');
    }
  };

  const renderIdentitySlot = () => (
    <View style={styles.slotCol}>
      <View style={styles.slotHeader}>
        <View style={styles.slotTitleGroup}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <User size={14} color={COLORS.textMuted} />
          </View>
          <Text style={styles.slotTitle} numberOfLines={1}>
            出镜形象
          </Text>
        </View>
      </View>
      {activeIdentity ? (
        <View style={styles.mediaSlotFilled}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="更换出镜形象"
            disabled={pickingAlbumIdentity || submitting}
            onPress={() => {
              if (identities.length > 0) {
                setPickerOpen(true);
              } else {
                void handleStartAlbumImport(false);
              }
            }}
            style={styles.slotPreviewFill}
          >
            <MediaSlotPreview imageSource={activeIdentity.previewAsset} emptyKind="image" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="移除出镜形象"
            hitSlop={10}
            onPress={() => selectIdentityForRemake(null)}
            style={({ pressed }) => [styles.slotRemoveBtn, pressed && styles.pressed]}
          >
            <X size={14} color={COLORS.textPrimary} />
          </Pressable>
        </View>
      ) : identities.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="选择出镜形象"
          onPress={() => setPickerOpen(true)}
          style={({ pressed }) => [styles.mediaSlotEmpty, pressed && styles.pressed]}
        >
          <Plus size={22} color={COLORS.textSecondary} />
          <Text style={styles.emptySlotLabel}>选择形象</Text>
        </Pressable>
      ) : (
        <View style={styles.mediaSlotEmpty}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="从相册导入形象"
            disabled={pickingAlbumIdentity || submitting}
            onPress={() => void handleStartAlbumImport(false)}
            style={({ pressed }) => [styles.emptySlotBtn, pressed && styles.pressed]}
          >
            <ImagePlus size={14} color={COLORS.textPrimary} />
            <Text style={styles.emptySlotBtnText}>相册导入</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="创建出镜形象"
            disabled={pickingAlbumIdentity || submitting}
            onPress={() => {
              prepareStudio('fresh');
              router.push('/identity-studio');
            }}
            style={({ pressed }) => [styles.emptySlotBtn, pressed && styles.pressed]}
          >
            <Plus size={14} color={COLORS.textPrimary} />
            <Text style={styles.emptySlotBtnText}>创建形象</Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  const renderVideoSlot = () => (
    <View style={styles.slotCol}>
      <View style={styles.slotHeader}>
        <View style={styles.slotTitleGroup}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Film size={14} color={COLORS.textMuted} />
          </View>
          <Text style={styles.slotTitle} numberOfLines={1}>
            参考视频
          </Text>
        </View>
        {refVideo && Number.isFinite(refVideo.durationSec) && refVideo.durationSec > 0 ? (
          <Text style={styles.slotMeta} numberOfLines={1}>
            {`${Math.round(refVideo.durationSec)}s`}
          </Text>
        ) : null}
      </View>
      {refVideo ? (
        <View style={[styles.mediaSlotFilled, highlightRefCard && styles.mediaSlotHighlight]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="更换参考视频"
            onPress={() => openRecentProjectPicker('all')}
            style={styles.slotPreviewFill}
          >
            <MediaSlotPreview
              imageSource={refVideo.cover}
              videoUri={refVideo.uri}
              fallbackImageSource={
                refVideo.sourceKind === 'mock' ? VIDEO_REF_TEMPLATES[0].coverAsset : null
              }
              emptyKind="video"
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="移除参考视频"
            hitSlop={10}
            onPress={() => setRefVideo(null)}
            style={({ pressed }) => [styles.slotRemoveBtn, pressed && styles.pressed]}
          >
            <X size={14} color={COLORS.textPrimary} />
          </Pressable>
        </View>
      ) : (
        <View style={[styles.mediaSlotEmpty, highlightRefCard && styles.mediaSlotHighlight]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="选取参考视频"
            onPress={() => openRecentProjectPicker('all')}
            style={({ pressed }) => [styles.emptySlotBtn, pressed && styles.pressed]}
          >
            <Upload size={14} color={COLORS.textPrimary} />
            <Text style={styles.emptySlotBtnText}>选取视频</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="导入链接"
            onPress={() => {
              setLinkUrlInput('');
              setLinkAuthorized(false);
              setLinkError(null);
              setLinkImportOpen(true);
            }}
            style={({ pressed }) => [styles.emptySlotBtn, pressed && styles.pressed]}
          >
            <Link2 size={14} color={COLORS.textPrimary} />
            <Text style={styles.emptySlotBtnText}>导入链接</Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  const renderStyleSlot = (dim: StyleDimensionId) => {
    const info = resolveUpperStyleCard(dim);
    return (
      <View style={styles.slotCol}>
        <View style={styles.slotHeader}>
          <View style={styles.slotTitleGroup}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {renderStyleDimIcon(dim)}
            </View>
            <Text style={styles.slotTitle} numberOfLines={1}>
              {info.dimLabel}
            </Text>
          </View>
          {info.meta ? (
            <Text
              style={[styles.slotMeta, info.isError && styles.slotMetaError]}
              numberOfLines={1}
            >
              {info.meta}
            </Text>
          ) : null}
        </View>

        <View style={styles.mediaSlotFilled}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`查看${info.dimLabel}参考`}
            onPress={() => {
              if (info.generating) return;
              void Haptics.selectionAsync().catch(() => undefined);
              if (info.isError) {
                setActiveStyleDim(dim);
                handleOpenCustomReferenceSheet();
                return;
              }
              setDetailStyleDim(dim);
            }}
            style={styles.slotPreviewFill}
          >
            <MediaSlotPreview imageSource={info.imageSource} emptyKind="image" />
            {info.generating ? (
              <View style={styles.slotPendingOverlay}>
                <ActivityIndicator size="small" color={COLORS.brandRose} />
              </View>
            ) : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`移除${info.dimLabel}参考`}
            hitSlop={10}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              clearStyleDim(dim);
            }}
            style={({ pressed }) => [styles.slotRemoveBtn, pressed && styles.pressed]}
          >
            <X size={14} color={COLORS.textPrimary} />
          </Pressable>
        </View>
      </View>
    );
  };

  const renderUpperSlot = (slotId: UpperGridSlotId | null) => {
    if (!slotId) return <View style={styles.slotCol} />;
    if (slotId === 'identity') return renderIdentitySlot();
    if (slotId === 'video') return renderVideoSlot();
    return renderStyleSlot(slotId);
  };

  const carouselActive =
    focused &&
    !isRecentPickerVisible &&
    !pickerOpen &&
    !albumImportOpen &&
    !styleSheetOpen &&
    !generateSheetOpen &&
    !detailStyleDim &&
    !(styleDrawerOpen && styleDrawerDetent === 'tall');

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <OverlayHeader
        title="动作复刻"
        leftKind="close"
        fallbackHref="/"
        rightAccessory={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="生成视频"
            accessibilityState={{ disabled: !canSubmit || submitting, busy: submitting }}
            disabled={!canSubmit || submitting}
            onPress={handleOpenGenerateSheet}
            style={({ pressed }) => [
              styles.headerGenerateBtn,
              (!canSubmit || submitting) && styles.headerGenerateBtnDisabled,
              pressed && canSubmit && !submitting && styles.pressed,
            ]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={COLORS.textOnInk} />
            ) : (
              <Text style={styles.headerGenerateText}>生成</Text>
            )}
          </Pressable>
        }
      />

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          styleDrawerOpen && styleDrawerDetent === 'medium'
            ? { paddingBottom: Math.max(28, mediumHeight - 40) }
            : null,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {dataMode === 'live' && templateItems.length === 0 ? (
          <View style={styles.carouselPlaceholderWrap}>
            <View style={styles.carouselPlaceholderCard}>
              {loadingExplore || (!exploreLoaded && !exploreError) ? (
                <>
                  <ActivityIndicator color={COLORS.textSecondary} />
                  <Text style={styles.carouselPlaceholderText}>加载灵感模板</Text>
                </>
              ) : (
                <>
                  <Text style={styles.carouselPlaceholderText}>
                    {exploreError ? '灵感模板加载失败' : '暂无可用灵感模板'}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="重试加载灵感模板"
                    onPress={() => void loadLiveExplore()}
                    style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.headChipText}>重试</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        ) : (
          <ReferenceTemplateCarousel
            items={templateItems}
            active={carouselActive}
            onApply={handleApplyTemplate}
          />
        )}

        {/* Unified 2-Column Upper Preview Grid */}
        <View
          onLayout={(e) => {
            slotsSectionYRef.current = e.nativeEvent.layout.y;
          }}
          style={styles.slotsSection}
        >
          {upperGridRows.map(([leftSlot, rightSlot]) => (
            <View key={`${leftSlot}-${rightSlot ?? 'empty'}`} style={styles.dualSlotRow}>
              {renderUpperSlot(leftSlot)}
              {renderUpperSlot(rightSlot)}
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Fixed Bottom Collapsed Styling Dock */}
      <View
        style={[
          styles.styleSection,
          { paddingBottom: Math.max(insets.bottom + SPACING.sm, SPACING.lg) },
        ]}
      >
        <View style={styles.panelHead}>
          <Text style={styles.panelTitle}>造型参考</Text>
          {hasStyleCustomized ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="重置造型参考"
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                resetStyleOverrides();
              }}
              style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
            >
              <Text style={styles.headChipText}>重置</Text>
            </Pressable>
          ) : null}
        </View>

        <SegmentedTrack<StyleDimensionId>
          value={null}
          onChange={(dim) => {
            void Haptics.selectionAsync().catch(() => undefined);
            openStyleDrawer(dim, 'medium');
          }}
          options={styleDimOptions}
        />
      </View>

      {/* Pull-up Two-Detent Transactional Styling Drawer */}
      <RemakeStyleDock
        visible={styleDrawerOpen}
        blockHardwareBack={
          styleSheetOpen ||
          generateSheetOpen ||
          Boolean(detailStyleDim) ||
          pickerOpen ||
          albumImportOpen ||
          linkImportOpen ||
          isRecentPickerVisible
        }
        detent={styleDrawerDetent}
        onDetentChange={setStyleDrawerDetent}
        activeDim={activeStyleDim}
        activeDimLabel={activeDimLabel}
        dimOptions={styleDimOptions}
        dataMode={dataMode}
        browseSeed={styleBrowseSeed}
        selectedOverrideId={selectedPresetId}
        selectedPublicSelection={publicStyleSelections[activeStyleDim]}
        showCustomCard={showCustomStyleCard}
        customImage={activeCustomImage}
        extractRecord={activeStyleStatusRecord}
        extractGenerating={activeDimGenerating}
        extractFailed={activeDimFailed}
        hasStyleCustomized={hasStyleCustomized}
        mockPresets={nonFollowPresets}
        liveCatalog={publicCatalog}
        onChangeDim={setActiveStyleDim}
        onCancel={handleCancelStyleDrawer}
        onConfirm={handleConfirmStyleDrawer}
        onReset={resetStyleOverrides}
        onOpenAddReference={handleOpenAddReference}
        onOpenCustomSheet={handleOpenCustomReferenceSheet}
        onSelectCustomCard={() => setStyleOverride(activeStyleDim, CUSTOM_STYLE_OVERRIDE_ID)}
        onRemoveCustom={removeStyleCustomImage}
        onSelectLiveCard={(card) =>
          setPublicStyleSelection(
            activeStyleDim,
            selectPublicStyleAsset(
              card.asset,
              usage,
              card.variant ?? card.asset.defaultVariant,
              card.title,
            ),
            card.asset,
          )
        }
        onSelectMockPreset={(presetId) => setStyleOverride(activeStyleDim, presetId)}
        onClearDim={clearStyleDim}
      />

      {/* Styling Card Preview / Variant Detail Sheet */}
      <BottomSheetModal
        visible={Boolean(activeDetailData)}
        title={activeDetailData ? `${activeDetailData.dimLabel}参考` : '造型参考'}
        presentation="overlay"
        onClose={() => setDetailStyleDim(null)}
        footer={
          activeDetailData ? (
            <>
              <InkButton
                label="移除参考"
                variant="secondary"
                onPress={() => {
                  clearStyleDim(activeDetailData.dim);
                  setDetailStyleDim(null);
                }}
                style={{ flex: 1 }}
              />
              <InkButton
                label={`更换${activeDetailData.dimLabel}`}
                onPress={() => {
                  const dim = activeDetailData.dim;
                  setDetailStyleDim(null);
                  openStyleDrawer(dim, 'medium');
                }}
                style={{ flex: 1 }}
              />
            </>
          ) : undefined
        }
      >
        {activeDetailData ? (
          <View style={styles.detailBody}>
            <View style={styles.detailPreviewBox}>
              {activeDetailData.imageSource ? (
                <AmbientMediaImage
                  source={activeDetailData.imageSource}
                  fit="ambient-contain"
                  allowSlightHorizontalCover
                  blurRadius={16}
                  accessibilityLabel={activeDetailData.title}
                />
              ) : (
                <MediaSlotPreview emptyKind="image" />
              )}
            </View>
            <Text style={styles.detailTitle}>{activeDetailData.title}</Text>

            {activeDetailData.asset && activeDetailData.asset.variants.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.detailVariantRow}
              >
                {activeDetailData.asset.variants.map((variant) => {
                  const isActiveVariant = variant.key === activeDetailData.selectedVariantKey;
                  const asset = activeDetailData.asset;
                  if (!asset) return null;
                  return (
                    <Pressable
                      key={variant.key}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActiveVariant }}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => undefined);
                        setPublicStyleSelection(
                          activeDetailData.dim,
                          selectPublicStyleAsset(
                            asset,
                            PUBLIC_STYLE_USAGE[activeDetailData.dim],
                            variant.key,
                            activeDetailData.title,
                          ),
                          asset,
                        );
                      }}
                      style={({ pressed }) => [
                        styles.detailVariantChip,
                        isActiveVariant && styles.detailVariantChipSelected,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.detailVariantText,
                          isActiveVariant && styles.detailVariantTextSelected,
                        ]}
                      >
                        {getGalleryVariantLabel(variant)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {activeDetailData.extractRec?.status === 'succeeded' &&
            (activeDetailData.extractRec.extractedUri ||
              activeDetailData.extractRec.extractedRemoteUrl) ? (
              <SegmentedTrack<'extracted' | 'original'>
                value={
                  activeDetailData.extractRec.viewMode === 'original' ? 'original' : 'extracted'
                }
                options={[
                  { value: 'extracted', label: '提取图' },
                  { value: 'original', label: '原图' },
                ]}
                onChange={(mode) => commitStyleExtractMode(activeDetailData.dim, mode)}
              />
            ) : null}
          </View>
        ) : null}
      </BottomSheetModal>

      {/* Identity Picker Sheet */}
      <BottomSheetModal
        visible={pickerOpen}
        title="选择出镜形象"
        scrollable={false}
        sheetSize="medium"
        onClose={() => setPickerOpen(false)}
        onDismiss={flushPickerPostDismiss}
        footer={
          <>
            <InkButton
              label="相册导入"
              variant="secondary"
              icon={<ImagePlus size={16} color={COLORS.textPrimary} />}
              loading={pickingAlbumIdentity}
              disabled={submitting}
              onPress={() => void handleStartAlbumImport(true)}
              style={{ flex: 1 }}
            />
            <InkButton
              label="新建形象"
              disabled={pickingAlbumIdentity || submitting}
              onPress={() => {
                closePickerAndRun(() => {
                  prepareStudio('fresh');
                  router.push('/identity-studio');
                });
              }}
              style={{ flex: 1 }}
            />
          </>
        }
      >
        <FlatList
          data={orderedIdentities}
          style={styles.pickerFlatList}
          contentContainerStyle={styles.pickerList}
          ItemSeparatorComponent={PICKER_LIST_SEP}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          keyExtractor={(item) => item.id}
          onEndReached={pickerPagination.handleEndReached}
          onEndReachedThreshold={0.4}
          onLayout={pickerPagination.handleLayout}
          onContentSizeChange={pickerPagination.handleContentSizeChange}
          onScrollBeginDrag={pickerPagination.handleScrollBeginDrag}
          ListFooterComponent={
            dataMode === 'live' && !isGuest ? (
              <LazyLoadFooter
                loadingMore={loadingMoreTasks}
                error={Boolean(tasksLoadMoreError)}
                onRetry={() => void loadMoreLiveTasks()}
              />
            ) : undefined
          }
          renderItem={({ item }) => {
            const selected = item.id === activeIdentity?.id;
            const isDef = item.id === defaultIdentityId;
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  selectIdentityForRemake(item.id);
                  setPickerOpen(false);
                }}
                style={[styles.pickerItem, selected && styles.pickerItemSelected]}
              >
                <View style={styles.identityThumb}>
                  <AmbientMediaImage
                    source={item.previewAsset}
                    fit={shouldContainIdentityImage(item) ? 'ambient-contain' : 'cover'}
                    contentPosition={shouldContainIdentityImage(item) ? 'center' : 'top'}
                    blurRadius={8}
                    cachePolicy="memory-disk"
                    transition={150}
                  />
                </View>
                <Text style={styles.identityName} numberOfLines={1}>
                  {item.name}
                </Text>
                {isDef ? <Text style={styles.defaultTagText}>默认</Text> : null}
              </Pressable>
            );
          }}
        />
      </BottomSheetModal>

      <AlbumImportSheet
        visible={albumImportOpen}
        initialPhotos={albumImportDrafts}
        initialKind="self"
        defaultSetAsDefault={identities.length === 0}
        existingNames={identities.map((x) => x.name)}
        submitting={submitting}
        onClose={() => setAlbumImportOpen(false)}
        onConfirm={async (payload) => {
          const created = await importAlbumIdentity({
            ...payload,
            selectForRemake: true,
          });
          if (created) {
            setAlbumImportOpen(false);
          }
        }}
      />

      <BottomSheetModal
        visible={linkImportOpen}
        title="导入链接"
        presentation="overlay"
        onClose={() => {
          if (linkImporting) return;
          setLinkImportOpen(false);
          setLinkAuthorized(false);
          setLinkError(null);
        }}
        footer={
          <>
            <InkButton
              label="取消"
              variant="secondary"
              disabled={linkImporting}
              onPress={() => {
                setLinkImportOpen(false);
                setLinkAuthorized(false);
                setLinkError(null);
              }}
              style={{ flex: 1 }}
            />
            <InkButton
              label="导入"
              variant="primary"
              loading={linkImporting}
              disabled={linkImporting || !linkAuthorized || !linkUrlInput.trim()}
              onPress={() => {
                if (linkImporting || !linkAuthorized || !linkUrlInput.trim()) return;
                setLinkError(null);
                setLinkImporting(true);
                void importReferenceLinkToRemake(linkUrlInput)
                  .then((res) => {
                    if (res.ok) {
                      setLinkImportOpen(false);
                      setLinkUrlInput('');
                      setLinkAuthorized(false);
                      setLinkError(null);
                      triggerRefHighlight();
                    } else if (res.reason === '') {
                      setLinkImportOpen(false);
                    } else {
                      setLinkError(res.reason);
                    }
                  })
                  .finally(() => {
                    setLinkImporting(false);
                  });
              }}
              style={{ flex: 1 }}
            />
          </>
        }
      >
        <View style={styles.linkInputWrap}>
          <TextInput
            value={linkUrlInput}
            onChangeText={(txt) => {
              setLinkUrlInput(txt);
              if (linkError) setLinkError(null);
            }}
            placeholder="支持链接导入"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            textAlignVertical="top"
            style={styles.linkInput}
          />
          {linkUrlInput.trim().length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="清空链接输入"
              hitSlop={10}
              onPress={() => {
                setLinkUrlInput('');
                setLinkError(null);
              }}
              style={({ pressed }) => [styles.linkClearBtn, pressed && styles.pressed]}
            >
              <X size={14} color={COLORS.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        {linkError ? <Text style={styles.linkErrorText}>{linkError}</Text> : null}

        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel="确认已获得链接内容使用授权"
          accessibilityState={{ checked: linkAuthorized }}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            setLinkAuthorized((prev) => !prev);
          }}
          style={({ pressed }) => [styles.consentRow, pressed && styles.pressed]}
        >
          <View style={[styles.consentBox, linkAuthorized && styles.consentBoxChecked]}>
            {linkAuthorized ? (
              <Check size={12} color={COLORS.textOnBrand} strokeWidth={2.8} />
            ) : null}
          </View>
          <Text style={styles.consentText}>
            我已获得使用该链接内容的必要授权，且依法有权对其进行使用。
          </Text>
        </Pressable>
      </BottomSheetModal>

      <RemakeGenerateSheet
        visible={generateSheetOpen}
        durationSec={billableDurationSec}
        options={qualityOptions}
        selectedResolution={effectiveResolution}
        submitting={submitting}
        onSelectResolution={setSelectedResolution}
        onClose={() => setGenerateSheetOpen(false)}
        onConfirm={() => void handleConfirmGenerate()}
      />

      <StyleReferenceSheet
        visible={styleSheetOpen}
        dim={activeStyleDim}
        refVideo={refVideo}
        existingRecord={styleSheetMode === 'edit' ? activeStyleStatusRecord : null}
        existingCustomImage={styleSheetMode === 'edit' ? activeCustomImage : null}
        extractAvailable={styleFeatureEnabled}
        creditsCost={styleFeatureCredits}
        onClose={() => setStyleSheetOpen(false)}
        onApplyDirect={applyStyleDirectImage}
        onStartExtract={startStyleElementExtract}
        onCommitMode={commitStyleExtractMode}
      />

      <RecentProjectPickerSheet
        visible={isRecentPickerVisible}
        initialTab={resolvedRecentPickerTab}
        works={works}
        tasksLoadedOnce={tasksLoadedOnce}
        syncingTasks={syncingTasks}
        tasksHasMore={tasksHasMore}
        loadingMoreTasks={loadingMoreTasks}
        tasksLoadMoreError={Boolean(tasksLoadMoreError)}
        onSyncWorks={() => syncLiveTasks({ fresh: true })}
        onLoadMoreWorks={loadMoreLiveTasks}
        onSelectVideo={(video, opts) => {
          setRefVideo(video);
          closeRecentProjectPicker();
          triggerRefHighlight();
          if (opts?.trimmedNotice) {
            showToast('已截取前 30 秒参考片段', 'info');
          }
        }}
        onImportLink={importReferenceLinkToRemake}
        onLinkImported={() => {
          closeRecentProjectPicker();
          triggerRefHighlight();
        }}
        onClose={closeRecentProjectPicker}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.xl,
    paddingBottom: 24,
  },
  carouselPlaceholderWrap: {
    alignItems: 'center',
    marginBottom: 2,
  },
  carouselPlaceholderCard: {
    width: 248,
    height: 314,
    borderRadius: RADII.media,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 16,
  },
  carouselPlaceholderText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  slotsSection: {
    gap: SPACING.md,
  },
  styleSection: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.bgApp,
    gap: SPACING.sm,
  },
  dualSlotRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  slotCol: {
    flex: 1,
    gap: SPACING.sm,
  },
  slotHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    paddingHorizontal: 2,
  },
  slotTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  slotTitle: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  slotMeta: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  slotMetaError: {
    color: COLORS.error,
  },
  mediaSlotFilled: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceMedia,
  },
  slotPreviewFill: {
    flex: 1,
  },
  slotPendingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.glassBar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaSlotHighlight: {
    borderColor: COLORS.brandRoseBorder,
  },
  slotRemoveBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaSlotEmpty: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  emptySlotLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  emptySlotBtn: {
    width: '100%',
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptySlotBtnText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  panelHead: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  headChipBtn: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  defaultTagText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.brandRose,
  },
  detailBody: {
    gap: SPACING.md,
  },
  detailPreviewBox: {
    width: '100%',
    maxHeight: 310,
    aspectRatio: 3 / 4,
    alignSelf: 'center',
    borderRadius: RADII.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceMedia,
  },
  detailTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  detailVariantRow: {
    gap: 8,
  },
  detailVariantChip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
  },
  detailVariantChipSelected: {
    borderColor: COLORS.brandRoseBorder,
    backgroundColor: COLORS.brandRoseBg,
  },
  detailVariantText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  detailVariantTextSelected: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  headerGenerateBtn: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: 64,
    paddingHorizontal: 18,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerGenerateBtnDisabled: {
    opacity: 0.42,
  },
  headerGenerateText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textOnInk,
  },
  pickerFlatList: {
    flex: 1,
    minHeight: 0,
  },
  pickerList: {
    paddingBottom: 8,
  },
  pickerSeparator: {
    height: 8,
  },
  pickerItem: {
    padding: 10,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pickerItemSelected: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRoseBorder,
  },
  identityThumb: {
    width: 51,
    height: 68,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceSoft,
  },
  identityName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  linkInputWrap: {
    position: 'relative',
  },
  linkInput: {
    minHeight: 100,
    padding: 12,
    paddingRight: 38,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    color: COLORS.textPrimary,
    fontSize: 16,
    lineHeight: 22,
  },
  linkClearBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkErrorText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.error,
  },
  consentRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 4,
  },
  consentBox: {
    width: 18,
    height: 18,
    marginTop: 2,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentBoxChecked: {
    backgroundColor: COLORS.brand,
    borderColor: COLORS.brand,
  },
  consentText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
