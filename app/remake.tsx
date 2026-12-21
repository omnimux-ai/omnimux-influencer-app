import * as Haptics from 'expo-haptics';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import {
  Check,
  Film,
  ImagePlus,
  Link2,
  MapPin,
  Plus,
  RotateCcw,
  Scissors,
  Shirt,
  Sparkles,
  Star,
  Trash2,
  Upload,
  User,
  WandSparkles,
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
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumImportSheet } from '@/components/identity/AlbumImportSheet';
import { RecentProjectPickerSheet } from '@/components/remake/RecentProjectPickerSheet';
import { RemakeCustomSheet } from '@/components/remake/RemakeCustomSheet';
import { RemakeGenerateSheet } from '@/components/remake/RemakeGenerateSheet';
import { RemakeStyleDock, type StyleDockActionTarget } from '@/components/remake/RemakeStyleDock';
import { StyleReferenceSheet } from '@/components/remake/StyleReferenceSheet';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { ReferenceTemplateCarousel } from '@/components/ui/ReferenceTemplateCarousel';
import { SegmentedTrack, type SegmentedOption } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import { buildTemplateRefVideo, shouldAutoLoadExplore } from '@/domain/influencer/explore-adapter';
import { SHOT_SLOT_ORDER } from '@/domain/influencer/identity-design';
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
  FOLLOW_STYLE_OVERRIDE_ID,
  computeRemainingRemakeCustomImageSlots,
  hasRemakeCustomDraft,
  pinDefaultIdentityFirst,
  prepareRemakeStyleReferences,
  resolveActiveRemakeIdentity,
} from '@/domain/influencer/remake-recipe';
import {
  computeStyleDrawerHeights,
  createStyleSessionSnapshot,
  shouldShowCustomStyleSlot,
  syncStyleSelectionOrder,
  type StyleDockTabId,
  type StyleDrawerDetent,
  type StyleSessionSnapshot,
} from '@/domain/influencer/remake-style-dock';
import {
  canSetActiveStyleAsDefault,
  isActiveStyleSelectionDefault,
  isHistoryItemDefault,
  isMockPresetDefault,
  isPublicCardDefault,
  type StyleDefaultEntry,
} from '@/domain/influencer/style-defaults';
import {
  STYLE_EXTRACT_UNIT_USD,
  isRemakeSubmitBlockedByStyleExtracts,
  isStyleExtractActiveStatus,
  quoteStyleExtractCredits,
  resolveActiveCustomRefMedia,
} from '@/domain/influencer/style-extract';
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
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

type UpperGridSlotId = 'identity' | 'video' | StyleDimensionId | 'custom';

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
  }
}

export default function RemakeModalScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const focused = useIsFocused();
  const accent = useThemeAccent();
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
  const styleReferenceHistory = useWorkbenchStore((s) => s.styleReferenceHistory);
  const styleDefaults = useWorkbenchStore((s) => s.styleDefaults);
  const setStyleDefault = useWorkbenchStore((s) => s.setStyleDefault);
  const setActiveStyleAsDefault = useWorkbenchStore((s) => s.setActiveStyleAsDefault);
  const clearStyleDefault = useWorkbenchStore((s) => s.clearStyleDefault);
  const selectStyleReferenceHistoryItem = useWorkbenchStore(
    (s) => s.selectStyleReferenceHistoryItem,
  );
  const removeStyleReferenceHistoryItem = useWorkbenchStore(
    (s) => s.removeStyleReferenceHistoryItem,
  );
  const styleSelectionOrder = useWorkbenchStore((s) => s.styleSelectionOrder);
  const remakeCustomPrompt = useWorkbenchStore((s) => s.remakeCustomPrompt);
  const remakeCustomImages = useWorkbenchStore((s) => s.remakeCustomImages);
  const setRemakeCustomDraft = useWorkbenchStore((s) => s.setRemakeCustomDraft);
  const clearRemakeCustomDraft = useWorkbenchStore((s) => s.clearRemakeCustomDraft);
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
  const preuploadLocalImage = useWorkbenchStore((s) => s.preuploadLocalImage);
  const preuploadRefVideo = useWorkbenchStore((s) => s.preuploadRefVideo);
  const submitRemakeGeneration = useWorkbenchStore((s) => s.submitRemakeGeneration);
  const importReferenceLinkToRemake = useWorkbenchStore((s) => s.importReferenceLinkToRemake);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const styleSnapshotRef = useRef<StyleSessionSnapshot | null>(null);
  const slotsSectionYRef = useRef(0);
  const styleOpenScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remakeSubmitGuardRef = useRef(false);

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
  const [customSheetOpen, setCustomSheetOpen] = useState(false);
  const [styleDrawerOpen, setStyleDrawerOpen] = useState(false);
  const [styleDrawerDetent, setStyleDrawerDetent] = useState<StyleDrawerDetent>('medium');
  const [managingHistory, setManagingHistory] = useState(false);
  const [dockActionTarget, setDockActionTarget] = useState<StyleDockActionTarget | null>(null);
  const [detailStyleDim, setDetailStyleDim] = useState<StyleDimensionId | null>(null);
  const [generateSheetOpen, setGenerateSheetOpen] = useState(false);
  const [selectedResolution, setSelectedResolution] = useState<VideoGenerationResolution | null>(
    null,
  );
  const [prevDataMode, setPrevDataMode] = useState(dataMode);
  const [styleBrowseSeed, setStyleBrowseSeed] = useState<string>();
  const [dispatchingSubmit, setDispatchingSubmit] = useState(false);

  if (prevDataMode !== dataMode) {
    setPrevDataMode(dataMode);
    setCustomSheetOpen(false);
    setStyleDrawerOpen(false);
    setStyleDrawerDetent('medium');
    setManagingHistory(false);
    setDockActionTarget(null);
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

  useEffect(() => {
    if (dataMode !== 'live' || isGuest) return;
    if (activeIdentity) {
      for (const slot of SHOT_SLOT_ORDER) {
        const raw = activeIdentity.shots[slot];
        if (typeof raw === 'string' && !activeIdentity.remoteShots?.[slot]) {
          preuploadLocalImage(raw, {
            tag: `identity_${slot}`,
            knownMeta: activeIdentity.shotMeta?.[slot],
          });
        }
      }
    }
    for (const [dim, item] of Object.entries(styleCustomImages)) {
      if (item && !item.remoteUrl && typeof item.uri === 'string') {
        preuploadLocalImage(item.uri, {
          tag: `style_${dim}`,
          knownMeta: { bytes: item.bytes, mimeType: item.mimeType },
        });
      }
    }
    for (const item of remakeCustomImages) {
      if (item && !item.remoteUrl && typeof item.uri === 'string') {
        preuploadLocalImage(item.uri, {
          tag: 'remake_custom',
          knownMeta: { bytes: item.bytes, mimeType: item.mimeType },
        });
      }
    }
  }, [activeIdentity, dataMode, isGuest, preuploadLocalImage, remakeCustomImages, styleCustomImages]);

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
          ).length > 0 ||
          hasRemakeCustomDraft({
            prompt: curr.remakeCustomPrompt,
            images: curr.remakeCustomImages,
          });
        const snapshot = createStyleSessionSnapshot({
          styleOverrides: curr.styleOverrides,
          publicStyleSelections: curr.publicStyleSelections,
          publicStyleAssets: curr.publicStyleAssets,
          styleCustomImages: curr.styleCustomImages,
          styleExtracts: curr.styleExtracts,
          styleSelectionOrder: curr.styleSelectionOrder,
          remakeCustomPrompt: curr.remakeCustomPrompt,
          remakeCustomImages: curr.remakeCustomImages,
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
    setManagingHistory(false);
    setDockActionTarget(null);
  }, [restoreStyleSessionSnapshot, releaseStyleSessionSnapshot]);

  const handleConfirmStyleDrawer = useCallback(() => {
    styleSnapshotRef.current = null;
    releaseStyleSessionSnapshot();
    setStyleDrawerOpen(false);
    setStyleDrawerDetent('medium');
    setManagingHistory(false);
    setDockActionTarget(null);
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
  const hasCustomDraft = useMemo(
    () =>
      hasRemakeCustomDraft({
        prompt: remakeCustomPrompt,
        images: remakeCustomImages,
      }),
    [remakeCustomImages, remakeCustomPrompt],
  );
  const hasStyleCustomized = activeStyleDims.length > 0 || hasCustomDraft;
  const { remainingTotal: remainingCustomTotal, allowedCustomMax } = useMemo(() => {
    const { styleRefs } = prepareRemakeStyleReferences({
      mode: dataMode,
      overrides: styleOverrides,
      customImages: styleCustomImages,
      publicSelections: publicStyleSelections,
      publicAssets: publicStyleAssets,
      mockPresets: STYLE_PRESETS,
    });
    return computeRemainingRemakeCustomImageSlots({
      identity: activeIdentity,
      styleRefs,
    });
  }, [
    activeIdentity,
    dataMode,
    publicStyleAssets,
    publicStyleSelections,
    styleCustomImages,
    styleOverrides,
  ]);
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
  const activeDimHistory = useMemo(
    () => styleReferenceHistory[activeStyleDim] ?? [],
    [activeStyleDim, styleReferenceHistory],
  );
  const activeCustomInHistory = useMemo(
    () =>
      Boolean(
        activeCustomImage?.id &&
          activeDimHistory.some((item) => item.id === activeCustomImage.id),
      ),
    [activeCustomImage, activeDimHistory],
  );
  const showCustomStyleCard = shouldShowCustomStyleSlot({
    selectedOverrideId: selectedPresetId,
    hasCustomImage: Boolean(activeCustomImage?.uri),
    extractStatus: activeStyleStatusRecord?.status,
    activeCustomInHistory,
  });
  const styleFeatureEnabled =
    dataMode === 'mock' || gatewayCapabilities.styleExtractAvailable !== false;
  const styleFeatureCredits = quoteStyleExtractCredits(
    gatewayCapabilities.styleExtract?.unitPriceUsd ?? STYLE_EXTRACT_UNIT_USD,
    pricingConfig.groupRatio,
    gatewayCapabilities.styleExtract?.creditsPerExtract,
  );
  const nonFollowPresets = useMemo(
    () => (STYLE_PRESETS[activeStyleDim] ?? []).filter((item) => item.id !== FOLLOW_STYLE_OVERRIDE_ID),
    [activeStyleDim],
  );

  const styleDimOptions = useMemo<SegmentedOption<StyleDockTabId>[]>(
    () => [
      ...STYLE_DIMS.map((d) => ({
        value: d.id,
        label: d.label,
        hasDot:
          activeStyleDims.includes(d.id) ||
          isStyleExtractActiveStatus(styleExtracts[d.id]?.status),
      })),
      {
        value: 'custom',
        label: '自定义',
        hasDot: hasCustomDraft,
      },
    ],
    [activeStyleDims, hasCustomDraft, styleExtracts],
  );

  const upperGridRows = useMemo(() => {
    const items: UpperGridSlotId[] = [
      'identity',
      'video',
      ...activeStyleDims,
      ...(hasCustomDraft ? (['custom'] as const) : []),
    ];
    const rows: [UpperGridSlotId, UpperGridSlotId | null][] = [];
    for (let i = 0; i < items.length; i += 2) {
      rows.push([items[i], items[i + 1] ?? null]);
    }
    return rows;
  }, [activeStyleDims, hasCustomDraft]);

  const { mediumHeight } = useMemo(
    () => computeStyleDrawerHeights({ windowHeight, topInset: insets.top }),
    [windowHeight, insets.top],
  );

  const activeUpperStyleCount = activeStyleDims.length + (hasCustomDraft ? 1 : 0);
  const prevStyleCountRef = useRef(activeUpperStyleCount);
  useEffect(() => {
    const prevCount = prevStyleCountRef.current;
    prevStyleCountRef.current = activeUpperStyleCount;
    if (
      activeUpperStyleCount > prevCount &&
      (!styleDrawerOpen || styleDrawerDetent === 'medium')
    ) {
      const timer = setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 90);
      return () => clearTimeout(timer);
    }
  }, [activeUpperStyleCount, styleDrawerOpen, styleDrawerDetent]);

  const clearStyleDim = useCallback(
    (dim: StyleDimensionId) => {
      setStyleOverride(dim, FOLLOW_STYLE_OVERRIDE_ID);
    },
    [setStyleOverride],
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
      const isDefault =
        !generating &&
        !failed &&
        isActiveStyleSelectionDefault({
          dim,
          mode: dataMode,
          defaultEntry: styleDefaults[dim],
          overrideId,
          customImage: customImg ?? null,
          publicSelection: publicStyleSelections[dim] ?? null,
        });
      const canSetDefault =
        !generating &&
        !failed &&
        canSetActiveStyleAsDefault({
          dim,
          mode: dataMode,
          overrideId,
          customImage: customImg ?? null,
          publicSelection: publicStyleSelections[dim] ?? null,
          historyItems: styleReferenceHistory[dim] ?? [],
        });

      if (overrideId === CUSTOM_STYLE_OVERRIDE_ID || generating || failed) {
        const resolvedCustom = resolveActiveCustomRefMedia({
          record: extractRec,
          customImage: customImg,
        });
        return {
          dimLabel,
          title: customImg?.label || `自选${dimLabel}`,
          meta: generating
            ? `${Math.max(0, Math.min(99, extractRec?.progress ?? 0))}%`
            : failed
              ? '失败'
              : isDefault
                ? '默认'
                : null,
          isError: failed,
          isDefault,
          canSetDefault,
          generating,
          imageSource: generating || failed ? extractRec?.sourceUri : (resolvedCustom?.uri ?? customImg?.uri),
          extractRec,
          customImg,
        };
      }

      if (dataMode === 'live') {
        const sel = publicStyleSelections[dim];
        return {
          dimLabel,
          title: sel?.title ?? dimLabel,
          meta: isDefault ? '默认' : null,
          isError: false,
          isDefault,
          canSetDefault,
          generating: false,
          imageSource: sel?.imageUrl,
          extractRec: undefined,
          customImg: undefined,
        };
      }

      const preset = STYLE_PRESETS[dim]?.find((p) => p.id === overrideId);
      return {
        dimLabel,
        title: preset?.name ?? dimLabel,
        meta: isDefault ? '默认' : null,
        isError: false,
        isDefault,
        canSetDefault,
        generating: false,
        imageSource: preset?.asset,
        extractRec: undefined,
        customImg: undefined,
      };
    },
    [
      dataMode,
      publicStyleSelections,
      styleCustomImages,
      styleDefaults,
      styleExtracts,
      styleOverrides,
      styleReferenceHistory,
    ],
  );

  const activeDockAction = useMemo(() => {
    if (!dockActionTarget) return null;
    const dim = dockActionTarget.dim;
    const dimLabel = STYLE_DIMS.find((d) => d.id === dim)?.label ?? '造型';
    const currentDefault = styleDefaults[dim];

    if (dockActionTarget.kind === 'history') {
      const historyItem = dockActionTarget.item;
      const isDefault = isHistoryItemDefault(currentDefault, historyItem.id);
      return {
        target: dockActionTarget,
        dim,
        dimLabel,
        title: historyItem.label,
        imageSource: historyItem.uri as string | number,
        isDefault,
        canBatchRemove: (styleReferenceHistory[dim]?.length ?? 0) > 1,
      };
    }

    if (dockActionTarget.kind === 'live') {
      const card = dockActionTarget.card;
      const isDefault = isPublicCardDefault(currentDefault, card);
      const selection = selectPublicStyleAsset(
        card.asset,
        PUBLIC_STYLE_USAGE[dim],
        card.variant ?? card.asset.defaultVariant,
        card.title,
      );
      return {
        target: dockActionTarget,
        dim,
        dimLabel,
        title: card.title,
        imageSource: selection.imageUrl as string | number,
        isDefault,
        canBatchRemove: false,
      };
    }

    const preset = dockActionTarget.preset;
    const isDefault = isMockPresetDefault(currentDefault, preset.id);
    return {
      target: dockActionTarget,
      dim,
      dimLabel,
      title: preset.name,
      imageSource: preset.asset,
      isDefault,
      canBatchRemove: false,
    };
  }, [dockActionTarget, styleDefaults, styleReferenceHistory]);

  const handleToggleDefaultFromDock = useCallback(
    (target: StyleDockActionTarget) => {
      const dim = target.dim;
      const currentDefault = styleDefaults[dim];
      const now = Date.now();
      if (target.kind === 'history') {
        if (isHistoryItemDefault(currentDefault, target.item.id)) {
          clearStyleDefault(dim);
        } else {
          setStyleDefault(
            dim,
            { kind: 'history', historyId: target.item.id, updatedAt: now },
            { select: true },
          );
        }
        return;
      }
      if (target.kind === 'live') {
        if (isPublicCardDefault(currentDefault, target.card)) {
          clearStyleDefault(dim);
        } else {
          const selection = selectPublicStyleAsset(
            target.card.asset,
            PUBLIC_STYLE_USAGE[dim],
            target.card.variant ?? target.card.asset.defaultVariant,
            target.card.title,
          );
          setStyleDefault(
            dim,
            { kind: 'public', selection, asset: target.card.asset, updatedAt: now },
            { select: true },
          );
        }
        return;
      }
      if (isMockPresetDefault(currentDefault, target.preset.id)) {
        clearStyleDefault(dim);
      } else {
        setStyleDefault(
          dim,
          { kind: 'mock', presetId: target.preset.id, updatedAt: now },
          { select: true },
        );
      }
    },
    [clearStyleDefault, setStyleDefault, styleDefaults],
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
    setManagingHistory(false);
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
    if (!canSubmit || dispatchingSubmit) return;
    void Haptics.selectionAsync().catch(() => undefined);
    if (styleDrawerOpen) {
      handleConfirmStyleDrawer();
    }
    if (dataMode === 'live' && refVideo) {
      preuploadRefVideo(refVideo);
    }
    setSelectedResolution(effectiveResolution);
    if (dataMode === 'live' && !pricingConfig.isLiveSynced) {
      void refreshLivePricing();
    }
    setGenerateSheetOpen(true);
  };

  const handleConfirmGenerate = async () => {
    if (!effectiveResolution || remakeSubmitGuardRef.current) return;
    remakeSubmitGuardRef.current = true;
    setDispatchingSubmit(true);
    try {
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
    } finally {
      remakeSubmitGuardRef.current = false;
      setDispatchingSubmit(false);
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
        <View style={[styles.mediaSlotFilled, highlightRefCard && { borderColor: accent.border }]}>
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
        <View style={[styles.mediaSlotEmpty, highlightRefCard && { borderColor: accent.border }]}>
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
              style={[
                styles.slotMeta,
                info.isDefault && { color: accent.primary, fontWeight: '600' },
                info.isError && styles.slotMetaError,
              ]}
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
                <ActivityIndicator size="small" color={accent.primary} />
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

  const renderCustomSlot = () => {
    const trimmedPrompt = remakeCustomPrompt.trim();
    const imageCount = remakeCustomImages.length;
    return (
      <View style={styles.slotCol}>
        <View style={styles.slotHeader}>
          <View style={styles.slotTitleGroup}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <WandSparkles size={14} color={COLORS.textMuted} />
            </View>
            <Text style={styles.slotTitle} numberOfLines={1}>
              自定义
            </Text>
          </View>
          {imageCount > 1 ? (
            <Text style={styles.slotMeta} numberOfLines={1}>
              {`${imageCount} 张`}
            </Text>
          ) : null}
        </View>

        <View style={styles.mediaSlotFilled}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="编辑自定义参考"
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setCustomSheetOpen(true);
            }}
            style={styles.slotPreviewFill}
          >
            {imageCount > 0 ? (
              <MediaSlotPreview imageSource={remakeCustomImages[0].uri} emptyKind="image" />
            ) : (
              <View style={styles.customTextCard}>
                <WandSparkles size={18} color={accent.primary} />
                <Text style={styles.customTextPreview} numberOfLines={6}>
                  {trimmedPrompt}
                </Text>
              </View>
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="移除自定义参考"
            hitSlop={10}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              clearRemakeCustomDraft();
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
    if (slotId === 'custom') return renderCustomSlot();
    return renderStyleSlot(slotId);
  };

  const carouselActive =
    focused &&
    !isRecentPickerVisible &&
    !pickerOpen &&
    !albumImportOpen &&
    !styleSheetOpen &&
    !customSheetOpen &&
    !generateSheetOpen &&
    !detailStyleDim &&
    !dockActionTarget &&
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
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel="生成视频"
            accessibilityState={{ disabled: !canSubmit || dispatchingSubmit, busy: dispatchingSubmit }}
            disabled={!canSubmit || dispatchingSubmit}
            haptic
            onPress={handleOpenGenerateSheet}
            style={[
              styles.headerGenerateBtn,
              { backgroundColor: accent.primary },
              (!canSubmit || dispatchingSubmit) && styles.headerGenerateBtnDisabled,
            ]}
          >
            {dispatchingSubmit ? (
              <ActivityIndicator size="small" color={accent.onPrimary} />
            ) : (
              <Text style={[styles.headerGenerateText, { color: accent.onPrimary }]}>生成</Text>
            )}
          </SpringPressable>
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
      <GlassSurface
        variant="chrome"
        style={[
          styles.styleSection,
          { paddingBottom: Math.max(insets.bottom + SPACING.sm, SPACING.lg) },
        ]}
      >
        <View style={styles.panelHead}>
          <Text style={styles.panelTitle}>造型参考</Text>
          {hasStyleCustomized ? (
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel="重置造型参考"
              haptic
              onPress={resetStyleOverrides}
              style={styles.resetIconBtn}
            >
              <RotateCcw size={17} color={COLORS.textPrimary} />
            </SpringPressable>
          ) : null}
        </View>

        <SegmentedTrack<StyleDockTabId>
          value={null}
          onChange={(tab) => {
            if (tab === 'custom') {
              setCustomSheetOpen(true);
            } else {
              openStyleDrawer(tab, 'medium');
            }
          }}
          options={styleDimOptions}
        />
      </GlassSurface>

      {/* Pull-up Two-Detent Transactional Styling Drawer */}
      <RemakeStyleDock
        visible={styleDrawerOpen}
        blockHardwareBack={
          styleSheetOpen ||
          customSheetOpen ||
          generateSheetOpen ||
          Boolean(detailStyleDim) ||
          Boolean(dockActionTarget) ||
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
        defaultEntry={styleDefaults[activeStyleDim]}
        managingHistory={managingHistory}
        onManagingHistoryChange={setManagingHistory}
        showCustomCard={showCustomStyleCard}
        customImage={activeCustomImage}
        extractRecord={activeStyleStatusRecord}
        extractGenerating={activeDimGenerating}
        extractFailed={activeDimFailed}
        hasStyleCustomized={hasStyleCustomized}
        historyItems={activeDimHistory}
        mockPresets={nonFollowPresets}
        liveCatalog={publicCatalog}
        onChangeDim={(nextDim) => {
          setManagingHistory(false);
          setDockActionTarget(null);
          setActiveStyleDim(nextDim);
        }}
        onOpenCustom={() => setCustomSheetOpen(true)}
        onCancel={handleCancelStyleDrawer}
        onConfirm={handleConfirmStyleDrawer}
        onReset={resetStyleOverrides}
        onOpenAddReference={handleOpenAddReference}
        onOpenCustomSheet={handleOpenCustomReferenceSheet}
        onSelectCustomCard={() => setStyleOverride(activeStyleDim, CUSTOM_STYLE_OVERRIDE_ID)}
        onRemoveCustom={removeStyleCustomImage}
        onSelectHistoryItem={selectStyleReferenceHistoryItem}
        onRemoveHistoryItem={(dim, historyId) => {
          const remainingCount = (styleReferenceHistory[dim] ?? []).filter(
            (item) => item.id !== historyId,
          ).length;
          removeStyleReferenceHistoryItem(dim, historyId);
          if (remainingCount === 0) {
            setManagingHistory(false);
          }
        }}
        onLongPressItem={setDockActionTarget}
        onToggleDefaultItem={handleToggleDefaultFromDock}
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

      {/* Styling Card Preview Detail Sheet */}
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

            {activeDetailData.canSetDefault ? (
              <View style={styles.detailDefaultRow}>
                <Text style={styles.detailDefaultLabel}>
                  {`设为默认${activeDetailData.dimLabel}`}
                </Text>
                <Switch
                  accessibilityLabel={`设为默认${activeDetailData.dimLabel}`}
                  value={activeDetailData.isDefault}
                  onValueChange={(nextVal) => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    if (nextVal) {
                      setActiveStyleAsDefault(activeDetailData.dim);
                    } else {
                      clearStyleDefault(activeDetailData.dim);
                    }
                  }}
                  trackColor={{ false: COLORS.surfaceControl, true: accent.primary }}
                  thumbColor={COLORS.textPrimary}
                />
              </View>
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

      {/* Drawer Item Long-Press Action Sheet */}
      <BottomSheetModal
        visible={Boolean(activeDockAction)}
        title={activeDockAction ? `${activeDockAction.dimLabel}选项` : '造型选项'}
        presentation="overlay"
        onClose={() => setDockActionTarget(null)}
      >
        {activeDockAction ? (
          <View style={styles.dockActionBody}>
            <View style={styles.dockActionPreviewRow}>
              <View style={styles.dockActionThumb}>
                <MediaSlotPreview
                  imageSource={activeDockAction.imageSource}
                  emptyKind="image"
                />
              </View>
              <View style={styles.dockActionMeta}>
                <Text style={styles.dockActionTitle} numberOfLines={1}>
                  {activeDockAction.title}
                </Text>
                {activeDockAction.isDefault ? (
                  <Text style={[styles.defaultTagText, { color: accent.primary }]}>
                    当前默认
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.dockActionButtons}>
              <InkButton
                label={
                  activeDockAction.isDefault
                    ? `取消默认${activeDockAction.dimLabel}`
                    : `设为默认${activeDockAction.dimLabel}`
                }
                variant={activeDockAction.isDefault ? 'secondary' : 'primary'}
                icon={
                  <Star
                    size={16}
                    color={activeDockAction.isDefault ? accent.primary : accent.onPrimary}
                    fill={activeDockAction.isDefault ? accent.primary : 'none'}
                    strokeWidth={2}
                  />
                }
                onPress={() => {
                  if (activeDockAction.isDefault) {
                    clearStyleDefault(activeDockAction.dim);
                  } else {
                    const target = activeDockAction.target;
                    const now = Date.now();
                    const entry: StyleDefaultEntry =
                      target.kind === 'history'
                        ? { kind: 'history', historyId: target.item.id, updatedAt: now }
                        : target.kind === 'live'
                          ? {
                              kind: 'public',
                              selection: selectPublicStyleAsset(
                                target.card.asset,
                                PUBLIC_STYLE_USAGE[target.dim],
                                target.card.variant ?? target.card.asset.defaultVariant,
                                target.card.title,
                              ),
                              asset: target.card.asset,
                              updatedAt: now,
                            }
                          : { kind: 'mock', presetId: target.preset.id, updatedAt: now };
                    setStyleDefault(activeDockAction.dim, entry, { select: true });
                  }
                  setDockActionTarget(null);
                }}
              />

              {activeDockAction.target.kind === 'history' ? (
                <>
                  <InkButton
                    label="移除该素材"
                    variant="secondary"
                    icon={<Trash2 size={16} color={COLORS.error} strokeWidth={1.9} />}
                    onPress={() => {
                      removeStyleReferenceHistoryItem(
                        activeDockAction.dim,
                        activeDockAction.target.kind === 'history'
                          ? activeDockAction.target.item.id
                          : '',
                      );
                      setDockActionTarget(null);
                    }}
                  />
                  {activeDockAction.canBatchRemove ? (
                    <InkButton
                      label="批量移除素材"
                      variant="secondary"
                      onPress={() => {
                        setDockActionTarget(null);
                        setManagingHistory(true);
                      }}
                    />
                  ) : null}
                </>
              ) : null}
            </View>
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
              label="形象设计"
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
                style={[
                  styles.pickerItem,
                  selected && {
                    backgroundColor: accent.container,
                    borderColor: accent.border,
                  },
                ]}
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
                {isDef ? <Text style={[styles.defaultTagText, { color: accent.primary }]}>默认</Text> : null}
              </Pressable>
            );
          }}
        />
      </BottomSheetModal>

      <AlbumImportSheet
        visible={albumImportOpen}
        initialPhotos={albumImportDrafts}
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
          <View
            style={[
              styles.consentBox,
              linkAuthorized && {
                backgroundColor: accent.primary,
                borderColor: accent.primary,
              },
            ]}
          >
            {linkAuthorized ? (
              <Check size={12} color={accent.onPrimary} strokeWidth={2.8} />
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
        submitting={dispatchingSubmit}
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

      <RemakeCustomSheet
        visible={customSheetOpen}
        initialPrompt={remakeCustomPrompt}
        initialImages={remakeCustomImages}
        allowedCustomMax={allowedCustomMax}
        remainingTotal={remainingCustomTotal}
        onClose={() => setCustomSheetOpen(false)}
        onSave={setRemakeCustomDraft}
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
    ...SQUIRCLE,
    width: 248,
    height: 314,
    borderRadius: RADII.media,
    backgroundColor: COLORS.surfaceCard,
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
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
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
    ...SQUIRCLE,
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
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
  customTextCard: {
    flex: 1,
    padding: 14,
    backgroundColor: COLORS.surfaceCard,
    justifyContent: 'flex-start',
    gap: 14,
  },
  customTextPreview: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  slotRemoveBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mediaOverlayDim,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaSlotEmpty: {
    ...SQUIRCLE,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  headChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  resetIconBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  defaultTagText: {
    fontSize: 12,
    fontWeight: '600',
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
  detailDefaultRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  detailDefaultLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  dockActionBody: {
    gap: SPACING.lg,
  },
  dockActionPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  dockActionThumb: {
    ...SQUIRCLE,
    width: 52,
    height: 68,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    backgroundColor: COLORS.surfaceMedia,
  },
  dockActionMeta: {
    flex: 1,
    gap: SPACING.xs,
  },
  dockActionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  dockActionButtons: {
    gap: SPACING.sm,
  },
  headerGenerateBtn: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: 64,
    paddingHorizontal: 18,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerGenerateBtnDisabled: {
    opacity: 0.42,
  },
  headerGenerateText: {
    fontSize: 14,
    fontWeight: '600',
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
    ...SQUIRCLE,
    padding: 10,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  identityThumb: {
    ...SQUIRCLE,
    width: 51,
    height: 68,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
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
    ...SQUIRCLE,
    width: 18,
    height: 18,
    marginTop: 2,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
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
