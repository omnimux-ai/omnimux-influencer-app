import * as Haptics from 'expo-haptics';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import {
  Film,
  ImagePlus,
  MapPin,
  Plus,
  RotateCcw,
  Scissors,
  Shirt,
  Sparkles,
  Star,
  Trash2,
  User,
  WandSparkles,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumImportSheet } from '@/components/identity/AlbumImportSheet';
import { ArchivedAssetSheet } from '@/components/remake/ArchivedAssetSheet';
import { RecentProjectPickerSheet } from '@/components/remake/RecentProjectPickerSheet';
import { RemakeCustomSheet } from '@/components/remake/RemakeCustomSheet';
import { RemakeGenerateSheet } from '@/components/remake/RemakeGenerateSheet';
import { RemakeStyleDock, type StyleDockActionTarget } from '@/components/remake/RemakeStyleDock';
import { StyleReferenceSheet } from '@/components/remake/StyleReferenceSheet';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim } from '@/components/ui/GradientScrim';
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
  type ReferencePickerPrimaryTab,
} from '@/domain/influencer/recent-projects';
import {
  buildRemakeQualityTierOptions,
  resolveSelectedRemakeQualityTier,
} from '@/domain/influencer/remake-quality';
import {
  CUSTOM_STYLE_OVERRIDE_ID,
  FOLLOW_STYLE_OVERRIDE_ID,
  collectRemakeStyleReferenceImages,
  computeRemainingRemakeCustomImageSlots,
  hasRemakeCustomDraft,
  pinDefaultIdentityFirst,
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
import type { StyleDimensionId, VideoQualityTier } from '@/domain/influencer/types';
import {
  resolveAssetAvailability,
  resolveAssetFileId,
  resolveStyleHistoryEffectiveMedia,
  type ArchivedRemakeSlotInfo,
} from '@/domain/influencer/asset-availability';
import { resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import {
  DEFAULT_UPLOAD_CONCURRENCY,
  runWithConcurrencyLimit,
} from '@/domain/influencer/network-resilience';
import { getStyleDimLabel, localizeIdentityName } from '@/domain/influencer/mock-catalog-en';
import { getMockStylePresetLabelLocalized } from '@/domain/influencer/styling-labels-en';
import { shouldContainIdentityImage } from '@/domain/influencer/work-preview';
import {
  pickIdentityImagesFromAlbum,
  pickValidatedAlbumImages,
} from '@/services/api/album-picker';
import { checkLocalUriExists } from '@/services/storage/local-file-exists';
import {
  STYLE_DIMS,
  STYLE_PRESETS,
  VIDEO_REF_TEMPLATES,
  type HeroTemplateItem,
} from '@/services/api/starmiro-catalog';
import {
  getInitialPublicStyleBrowseSeed,
  usePublicStyleCatalog,
} from '@/services/api/use-public-style-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useLocale, useT } from '@/i18n';
import { useThemeAccent } from '@/theme/use-theme-accent';

type UpperGridSlotId = 'identity' | 'video' | StyleDimensionId | 'custom';

const PICKER_LIST_SEP = () => <View style={styles.pickerSeparator} />;

const DOCK_SCRIM_STOPS = [
  { offset: '0%', color: COLORS.bgApp, opacity: 0 },
  { offset: '100%', color: COLORS.bgApp, opacity: 0.88 },
];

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
  const locale = useLocale();
  const t = useT();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const authToken = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const storageScope = resolveIdentityStorageScope({
    dataMode,
    isGuest,
    token: authToken,
    accountKey,
  });
  const showToast = useToastStore((s) => s.show);

  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const selectedIdentityId = useWorkbenchStore((s) => s.selectedIdentityId);
  const pricingConfig = useWorkbenchStore((s) => s.pricingConfig);
  const videoResolutionPricesUsd = useWorkbenchStore((s) => s.videoResolutionPricesUsd);
  const videoQualityTierPricesUsd = useWorkbenchStore((s) => s.videoQualityTierPricesUsd);
  const tasksLoadedOnce = useWorkbenchStore((s) => s.tasksLoadedOnce);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const tasksHasMore = useWorkbenchStore((s) => s.tasksHasMore);
  const loadingMoreTasks = useWorkbenchStore((s) => s.loadingMoreTasks);
  const tasksLoadMoreError = useWorkbenchStore((s) => s.tasksLoadMoreError);
  const orderedIdentities = useMemo(
    () => pinDefaultIdentityFirst(identities, defaultIdentityId),
    [identities, defaultIdentityId],
  );

  const refVideo = useWorkbenchStore((s) => s.refVideo);

  const activeStyleDim = useWorkbenchStore((s) => s.activeStyleDim);
  const styleOverrides = useWorkbenchStore((s) => s.styleOverrides);
  const publicStyleSelections = useWorkbenchStore((s) => s.publicStyleSelections);
  const publicStyleAssets = useWorkbenchStore((s) => s.publicStyleAssets);
  const styleCustomImages = useWorkbenchStore((s) => s.styleCustomImages);
  const styleExtracts = useWorkbenchStore((s) => s.styleExtracts);
  const styleReferenceHistory = useWorkbenchStore((s) => s.styleReferenceHistory);
  const styleDefaults = useWorkbenchStore((s) => s.styleDefaults);
  const styleSelectionOrder = useWorkbenchStore((s) => s.styleSelectionOrder);
  const remakeCustomPrompt = useWorkbenchStore((s) => s.remakeCustomPrompt);
  const remakeCustomImages = useWorkbenchStore((s) => s.remakeCustomImages);
  const gatewayCapabilities = useWorkbenchStore((s) => s.gatewayCapabilities);
  const liveExploreTemplates = useWorkbenchStore((s) => s.liveExploreTemplates);
  const loadingExplore = useWorkbenchStore((s) => s.loadingExplore);
  const exploreLoaded = useWorkbenchStore((s) => s.exploreLoaded);
  const exploreError = useWorkbenchStore((s) => s.exploreError);

  const remakeScrollTarget = useWorkbenchStore((s) => s.remakeScrollTarget);
  const remakeAutoOpenPicker = useWorkbenchStore((s) => s.remakeAutoOpenPicker);
  const remakeSearchPickSeq = useWorkbenchStore((s) => s.remakeSearchPickSeq);
  const submitting = useWorkbenchStore((s) => s.submitting);
  const cloudFileStatusMap = useWorkbenchStore((s) => s.cloudFileStatusMap);
  const syncingAssetKeys = useWorkbenchStore((s) => s.syncingAssetKeys);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const styleSnapshotRef = useRef<StyleSessionSnapshot | null>(null);
  const slotsSectionYRef = useRef(0);
  const styleOpenScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledSearchPickSeqRef = useRef(remakeSearchPickSeq);
  const remakeSubmitGuardRef = useRef(false);

  const [highlightRefCard, setHighlightRefCard] = useState(false);
  const [recentPickerOpen, setRecentPickerOpen] = useState(false);
  const [recentPickerInitialPrimaryTab, setRecentPickerInitialPrimaryTab] =
    useState<ReferencePickerPrimaryTab>('album');
  const [pickerOpen, setPickerOpen] = useState(false);
  const autoOpenPicker = shouldAutoOpenRecentProjectPicker({ focused, remakeAutoOpenPicker });
  const isRecentPickerVisible = recentPickerOpen || autoOpenPicker;
  const resolvedRecentPickerPrimaryTab: ReferencePickerPrimaryTab = autoOpenPicker
    ? 'album'
    : recentPickerInitialPrimaryTab;
  const [pickingAlbumIdentity, setPickingAlbumIdentity] = useState(false);
  const [albumImportDrafts, setAlbumImportDrafts] = useState<AlbumPhotoCandidate[]>([]);
  const [albumImportOpen, setAlbumImportOpen] = useState(false);
  const [styleSheetOpen, setStyleSheetOpen] = useState(false);
  const [styleSheetMode, setStyleSheetMode] = useState<'add' | 'edit'>('add');
  const [customSheetOpen, setCustomSheetOpen] = useState(false);
  const [styleDrawerOpen, setStyleDrawerOpen] = useState(false);
  const [styleDrawerDetent, setStyleDrawerDetent] = useState<StyleDrawerDetent>('medium');
  const [managingHistory, setManagingHistory] = useState(false);
  const [dockActionTarget, setDockActionTarget] = useState<StyleDockActionTarget | null>(null);
  const [detailStyleDim, setDetailStyleDim] = useState<StyleDimensionId | null>(null);
  const [generateSheetOpen, setGenerateSheetOpen] = useState(false);
  const [selectedQualityTier, setSelectedQualityTier] = useState<VideoQualityTier | null>(
    null,
  );
  const [prevDataMode, setPrevDataMode] = useState(dataMode);
  const [styleBrowseSeed, setStyleBrowseSeed] = useState<string>();
  const [dispatchingSubmit, setDispatchingSubmit] = useState(false);
  const [archivedSheetVisible, setArchivedSheetVisible] = useState(false);
  const [archivedSheetTarget, setArchivedSheetTarget] = useState<ArchivedRemakeSlotInfo | null>(
    null,
  );
  const [blockedArchiveKeys, setBlockedArchiveKeys] = useState<string[]>([]);
  const [archiveSheetFromSubmit, setArchiveSheetFromSubmit] = useState(false);

  if (prevDataMode !== dataMode) {
    setPrevDataMode(dataMode);
    setCustomSheetOpen(false);
    setStyleDrawerOpen(false);
    setStyleDrawerDetent('medium');
    setManagingHistory(false);
    setDockActionTarget(null);
    setDetailStyleDim(null);
    setGenerateSheetOpen(false);
    setSelectedQualityTier(null);
    setArchivedSheetVisible(false);
    setArchivedSheetTarget(null);
    setBlockedArchiveKeys([]);
    setArchiveSheetFromSubmit(false);
  }

  useFocusEffect(
    useCallback(() => {
      setStyleBrowseSeed(getInitialPublicStyleBrowseSeed('remake_style'));
      if (dataMode === 'live' && !isGuest) {
        void useWorkbenchStore.getState().probeRemakeCloudFiles();
      }
      return () => setStyleBrowseSeed(undefined);
    }, [dataMode, isGuest]),
  );

  useEffect(() => {
    if (dataMode !== 'live' || isGuest || !styleDrawerOpen) return;
    void useWorkbenchStore.getState().probeRemakeCloudFiles();
  }, [dataMode, isGuest, styleDrawerOpen]);

  useEffect(() => {
    if (dataMode !== 'live' || isGuest || Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void useWorkbenchStore.getState().probeRemakeCloudFiles();
      }
    });
    return () => sub.remove();
  }, [dataMode, isGuest]);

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
      if (refHighlightTimerRef.current) {
        clearTimeout(refHighlightTimerRef.current);
        refHighlightTimerRef.current = null;
      }
      pickerPostDismissRef.current = null;
      styleSnapshotRef.current = null;
      useWorkbenchStore.getState().releaseStyleSessionSnapshot();
    };
  }, []);

  useEffect(() => {
    styleSnapshotRef.current = null;
    useWorkbenchStore.getState().releaseStyleSessionSnapshot();
  }, [dataMode]);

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
    pickerPostDismissTimerRef.current = setTimeout(flushPickerPostDismiss, 200);
  };

  const usage = PUBLIC_STYLE_USAGE[activeStyleDim];
  const publicCatalog = usePublicStyleCatalog(usage, {
    enabled: focused && styleDrawerOpen && dataMode === 'live',
    browseSeed: styleBrowseSeed,
  });

  const handleLoadMoreLiveTasks = useCallback(
    () => useWorkbenchStore.getState().loadMoreLiveTasks(),
    [],
  );

  const importReferenceLinkToRemake = useCallback(
    (rawUrl: string) => useWorkbenchStore.getState().importReferenceLinkToRemake(rawUrl),
    [],
  );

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
    onLoadMore: handleLoadMoreLiveTasks,
  });

  const activeIdentity = useMemo(
    () => resolveActiveRemakeIdentity(identities, selectedIdentityId, defaultIdentityId),
    [identities, selectedIdentityId, defaultIdentityId],
  );

  useEffect(() => {
    if (dataMode !== 'live' || isGuest) return;
    const preuploadLocalImage = useWorkbenchStore.getState().preuploadLocalImage;
    const jobs: (() => Promise<void>)[] = [];
    if (activeIdentity) {
      for (const slot of SHOT_SLOT_ORDER) {
        const raw = activeIdentity.shots[slot];
        if (typeof raw === 'string' && !activeIdentity.remoteShots?.[slot]) {
          jobs.push(() =>
            preuploadLocalImage(raw, {
              tag: `identity_${slot}`,
              knownMeta: activeIdentity.shotMeta?.[slot],
            }),
          );
        }
      }
    }
    for (const [dim, item] of Object.entries(styleCustomImages)) {
      if (item && !item.remoteUrl && typeof item.uri === 'string') {
        jobs.push(() =>
          preuploadLocalImage(item.uri, {
            tag: `style_${dim}`,
            knownMeta: { bytes: item.bytes, mimeType: item.mimeType },
          }),
        );
      }
    }
    for (const item of remakeCustomImages) {
      if (item && !item.remoteUrl && typeof item.uri === 'string') {
        jobs.push(() =>
          preuploadLocalImage(item.uri, {
            tag: 'remake_custom',
            knownMeta: { bytes: item.bytes, mimeType: item.mimeType },
          }),
        );
      }
    }
    if (jobs.length > 0) {
      void runWithConcurrencyLimit(jobs, DEFAULT_UPLOAD_CONCURRENCY, (fn) => fn());
    }
  }, [activeIdentity, dataMode, isGuest, remakeCustomImages, styleCustomImages]);

  const openStyleDrawer = useCallback(
    (dim: StyleDimensionId, initialDetent: StyleDrawerDetent = 'medium') => {
      const openingFromCollapsed = !styleDrawerOpen;
      let hasInsertedStyleCards = false;
      const curr = useWorkbenchStore.getState();
      if (openingFromCollapsed) {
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
        curr.pinStyleSessionSnapshot(snapshot);
      }
      curr.setActiveStyleDim(dim);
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
    [styleDrawerOpen],
  );

  const handleCancelStyleDrawer = useCallback(() => {
    const snapshot = styleSnapshotRef.current;
    styleSnapshotRef.current = null;
    const store = useWorkbenchStore.getState();
    if (snapshot) {
      store.restoreStyleSessionSnapshot(snapshot);
    } else {
      store.releaseStyleSessionSnapshot();
    }
    setStyleDrawerOpen(false);
    setStyleDrawerDetent('medium');
    setManagingHistory(false);
    setDockActionTarget(null);
  }, []);

  const handleConfirmStyleDrawer = useCallback(() => {
    styleSnapshotRef.current = null;
    useWorkbenchStore.getState().releaseStyleSessionSnapshot();
    setStyleDrawerOpen(false);
    setStyleDrawerDetent('medium');
    setManagingHistory(false);
    setDockActionTarget(null);
  }, []);

  useEffect(() => {
    if (!focused || !remakeScrollTarget) return;
    const timer = setTimeout(() => {
      const store = useWorkbenchStore.getState();
      if (remakeScrollTarget === 'style') {
        openStyleDrawer(store.activeStyleDim, 'medium');
      } else if (remakeScrollTarget === 'top') {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
      store.clearRemakeScrollTarget();
    }, 180);
    return () => clearTimeout(timer);
  }, [focused, remakeScrollTarget, openStyleDrawer]);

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
      void useWorkbenchStore.getState().loadLiveExplore();
    }
  }, [
    focused,
    dataMode,
    exploreLoaded,
    loadingExplore,
    exploreError,
    liveExploreTemplates.length,
  ]);

  const effectiveQualityTier = useMemo(
    () => resolveSelectedRemakeQualityTier(selectedQualityTier, dataMode, gatewayCapabilities),
    [selectedQualityTier, dataMode, gatewayCapabilities],
  );
  const billableDurationSec = normalizeBillableVideoDurationSec(refVideo?.durationSec);
  const qualityTierOptions = useMemo(
    () =>
      buildRemakeQualityTierOptions({
        durationSec: refVideo?.durationSec,
        dataMode,
        pricingConfig,
        videoQualityTierPricesUsd,
        videoResolutionPricesUsd,
        capabilities: gatewayCapabilities,
      }),
    [
      refVideo?.durationSec,
      dataMode,
      pricingConfig,
      videoQualityTierPricesUsd,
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
    const styleRefs = collectRemakeStyleReferenceImages({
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

  const activeDimLabel = getStyleDimLabel(activeStyleDim, locale);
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
        label: getStyleDimLabel(d.id, locale),
        hasDot:
          activeStyleDims.includes(d.id) ||
          isStyleExtractActiveStatus(styleExtracts[d.id]?.status),
      })),
      {
        value: 'custom',
        label: t('remake.customSlot'),
        hasDot: hasCustomDraft,
      },
    ],
    [activeStyleDims, hasCustomDraft, locale, styleExtracts, t],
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

  const clearStyleDim = useCallback((dim: StyleDimensionId) => {
    useWorkbenchStore.getState().setStyleOverride(dim, FOLLOW_STYLE_OVERRIDE_ID);
  }, []);

  const resolveUpperStyleCard = useCallback(
    (dim: StyleDimensionId) => {
      const dimLabel = getStyleDimLabel(dim, locale);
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
          title: customImg?.label || t('remake.customDim', { dim: dimLabel }),
          meta: generating
            ? `${Math.max(0, Math.min(99, extractRec?.progress ?? 0))}%`
            : failed
              ? t('remake.failedTag')
              : isDefault
                ? t('remake.defaultTag')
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
          meta: isDefault ? t('remake.defaultTag') : null,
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
        title: preset ? getMockStylePresetLabelLocalized(preset.id, preset.name, locale) : dimLabel,
        meta: isDefault ? t('remake.defaultTag') : null,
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
      locale,
      t,
    ],
  );

  const activeDockAction = useMemo(() => {
    if (!dockActionTarget) return null;
    const dim = dockActionTarget.dim;
    const dimLabel = getStyleDimLabel(dim, locale);
    const currentDefault = styleDefaults[dim];

    if (dockActionTarget.kind === 'history') {
      const historyItem = dockActionTarget.item;
      const isDefault = isHistoryItemDefault(currentDefault, historyItem.id);
      const eff = resolveStyleHistoryEffectiveMedia(historyItem);
      const fid = eff.remoteFileId;
      const isArchived =
        dataMode === 'live' &&
        resolveAssetAvailability({
          remoteUrl: eff.remoteUrl,
          remoteFileId: fid,
          remoteUrlExpiresAt: eff.remoteUrlExpiresAt,
          hasLocalFile: () => checkLocalUriExists(eff.uri),
          cloudProbe: fid ? cloudFileStatusMap[fid] : undefined,
        }) === 'archived_missing';
      return {
        target: dockActionTarget,
        dim,
        dimLabel,
        title: historyItem.label,
        imageSource: historyItem.uri as string | number,
        isDefault,
        isArchived,
        canFallbackToOriginal:
          eff.isExtractedActive && checkLocalUriExists(historyItem.sourceUri),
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
        isArchived: false,
        canFallbackToOriginal: false,
        canBatchRemove: false,
      };
    }

    const preset = dockActionTarget.preset;
    const isDefault = isMockPresetDefault(currentDefault, preset.id);
    return {
      target: dockActionTarget,
      dim,
      dimLabel,
      title: getMockStylePresetLabelLocalized(preset.id, preset.name, locale),
      imageSource: preset.asset,
      isDefault,
      isArchived: false,
      canFallbackToOriginal: false,
      canBatchRemove: false,
    };
  }, [cloudFileStatusMap, dataMode, dockActionTarget, locale, styleDefaults, styleReferenceHistory]);

  const handleToggleDefaultFromDock = useCallback(
    (target: StyleDockActionTarget) => {
      const { clearStyleDefault, setStyleDefault } = useWorkbenchStore.getState();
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
    [styleDefaults],
  );

  const activeDetailData = useMemo(() => {
    if (!detailStyleDim || !activeStyleDims.includes(detailStyleDim)) return null;
    return {
      dim: detailStyleDim,
      ...resolveUpperStyleCard(detailStyleDim),
    };
  }, [detailStyleDim, activeStyleDims, resolveUpperStyleCard]);

  const triggerRefHighlight = useCallback(() => {
    if (refHighlightTimerRef.current) {
      clearTimeout(refHighlightTimerRef.current);
    }
    setHighlightRefCard(true);
    refHighlightTimerRef.current = setTimeout(() => {
      refHighlightTimerRef.current = null;
      setHighlightRefCard(false);
    }, 1400);
  }, []);

  useEffect(() => {
    if (remakeSearchPickSeq === lastHandledSearchPickSeqRef.current) return;
    lastHandledSearchPickSeqRef.current = remakeSearchPickSeq;
    setRecentPickerOpen(false);
    useWorkbenchStore.getState().clearRemakeAutoOpenPicker();
    triggerRefHighlight();
  }, [remakeSearchPickSeq, triggerRefHighlight]);

  const handleApplyTemplate = (tpl: HeroTemplateItem) => {
    const video = buildTemplateRefVideo(tpl, dataMode);
    triggerRefHighlight();
    if (!video) {
      showToast(t('remake.livePickVideoHint'), 'info');
      return;
    }
    useWorkbenchStore.getState().setRefVideo(video);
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

  const openRecentProjectPicker = (tab: ReferencePickerPrimaryTab = 'album') => {
    setRecentPickerInitialPrimaryTab(tab);
    setRecentPickerOpen(true);
  };

  const closeRecentProjectPicker = () => {
    setRecentPickerOpen(false);
    useWorkbenchStore.getState().clearRemakeAutoOpenPicker();
  };

  const handleOpenTemplateSearch = () => {
    setRecentPickerInitialPrimaryTab('templates');
    setRecentPickerOpen(true);
    useWorkbenchStore.getState().clearRemakeAutoOpenPicker();
    router.push('/search?mode=pick');
  };

  const handleStartAlbumImport = async (fromPickerSheet: boolean) => {
    if (pickingAlbumIdentity || submitting) return;
    if (fromPickerSheet) {
      setPickerOpen(false);
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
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
          showToast(
            t('identities.skippedImages', { count: res.skippedCount, reason: res.firstError }),
            'info',
          );
        }
        setAlbumImportDrafts(res.images);
        setAlbumImportOpen(true);
      }
    } finally {
      setPickingAlbumIdentity(false);
    }
  };

  const archivedHistoryIdsByDim = useMemo(() => {
    const out: Record<StyleDimensionId, Set<string>> = {
      outfit: new Set(),
      hair: new Set(),
      accessory: new Set(),
      scene: new Set(),
    };
    if (dataMode !== 'live') return out;
    for (const dim of ['outfit', 'hair', 'accessory', 'scene'] as StyleDimensionId[]) {
      for (const item of styleReferenceHistory[dim] ?? []) {
        const eff = resolveStyleHistoryEffectiveMedia(item);
        const fid = eff.remoteFileId;
        const avail = resolveAssetAvailability({
          remoteUrl: eff.remoteUrl,
          remoteFileId: fid,
          remoteUrlExpiresAt: eff.remoteUrlExpiresAt,
          hasLocalFile: () => checkLocalUriExists(eff.uri),
          cloudProbe: fid ? cloudFileStatusMap[fid] : undefined,
        });
        if (avail === 'archived_missing') {
          out[dim].add(item.id);
        }
      }
    }
    return out;
  }, [cloudFileStatusMap, dataMode, styleReferenceHistory]);

  const archivedCustomImageIds = useMemo(() => {
    const out = new Set<string>();
    if (dataMode !== 'live') return out;
    for (const img of remakeCustomImages) {
      const fid = resolveAssetFileId(img.remoteFileId, img.remoteUrl);
      const avail = resolveAssetAvailability({
        remoteUrl: img.remoteUrl,
        remoteFileId: fid,
        remoteUrlExpiresAt: img.remoteUrlExpiresAt,
        hasLocalFile: () => checkLocalUriExists(img.uri),
        cloudProbe: fid ? cloudFileStatusMap[fid] : undefined,
      });
      if (avail === 'archived_missing') {
        out.add(img.id);
      }
    }
    return out;
  }, [cloudFileStatusMap, dataMode, remakeCustomImages]);

  const isIdentityArchived = useMemo(() => {
    if (dataMode !== 'live' || !activeIdentity) return false;
    const primarySlot =
      activeIdentity.shots.front !== undefined
        ? 'front'
        : activeIdentity.remoteShots?.front
          ? 'front'
          : undefined;
    if (!primarySlot) return false;
    const remoteUrl = activeIdentity.remoteShots?.[primarySlot];
    const remoteFileId = resolveAssetFileId(
      activeIdentity.remoteShotFileIds?.[primarySlot],
      remoteUrl,
    );
    const localSrc = activeIdentity.shots[primarySlot];
    if (!remoteUrl && !remoteFileId) return false;
    return (
      resolveAssetAvailability({
        remoteUrl,
        remoteFileId,
        remoteUrlExpiresAt: activeIdentity.remoteShotExpiresAt?.[primarySlot],
        hasLocalFile: () => checkLocalUriExists(localSrc),
        cloudProbe: remoteFileId ? cloudFileStatusMap[remoteFileId] : undefined,
      }) === 'archived_missing'
    );
  }, [activeIdentity, cloudFileStatusMap, dataMode]);

  const isRefVideoArchived = useMemo(() => {
    if (dataMode !== 'live' || !refVideo) return false;
    const remoteFileId = resolveAssetFileId(
      refVideo.uploadedGatewayFileId,
      refVideo.uploadedGatewayUrl,
    );
    if (!refVideo.uploadedGatewayUrl && !remoteFileId) return false;
    return (
      resolveAssetAvailability({
        remoteUrl: refVideo.uploadedGatewayUrl,
        remoteFileId,
        remoteUrlExpiresAt: refVideo.uploadedGatewayUrlExpiresAt,
        hasLocalFile: () => checkLocalUriExists(refVideo.uri),
        cloudProbe: remoteFileId ? cloudFileStatusMap[remoteFileId] : undefined,
      }) === 'archived_missing'
    );
  }, [cloudFileStatusMap, dataMode, refVideo]);

  const blockedArchivedSlots = useMemo<ArchivedRemakeSlotInfo[]>(() => {
    if (dataMode !== 'live') return [];
    const items: ArchivedRemakeSlotInfo[] = [];
    if (activeIdentity && isIdentityArchived) {
      items.push({
        key: 'identity',
        kind: 'identity',
        label: t('remake.identitySlot'),
        title: localizeIdentityName(activeIdentity.id, activeIdentity.name, locale) || t('remake.identitySlot'),
        imageSource: activeIdentity.previewAsset,
      });
    }
    if (refVideo && isRefVideoArchived) {
      items.push({
        key: 'video',
        kind: 'video',
        label: t('remake.refVideoSlot'),
        title: refVideo.fileName || t('remake.refVideoSlot'),
        imageSource: refVideo.cover,
      });
    }
    for (const dim of ['outfit', 'hair', 'accessory', 'scene'] as StyleDimensionId[]) {
      if (styleOverrides[dim] !== CUSTOM_STYLE_OVERRIDE_ID) continue;
      const customImg = styleCustomImages[dim];
      if (!customImg) continue;
      const dimLabel = getStyleDimLabel(dim, locale);
      const historyItem = (styleReferenceHistory[dim] ?? []).find((h) => h.id === customImg.id);
      const eff = historyItem ? resolveStyleHistoryEffectiveMedia(historyItem) : null;
      const remoteUrl = eff?.remoteUrl ?? customImg.remoteUrl;
      const remoteFileId = resolveAssetFileId(
        eff?.remoteFileId ?? customImg.remoteFileId,
        remoteUrl,
      );
      const remoteUrlExpiresAt = eff?.remoteUrlExpiresAt ?? customImg.remoteUrlExpiresAt;
      const uri = eff?.uri ?? customImg.uri;
      const avail = resolveAssetAvailability({
        remoteUrl,
        remoteFileId,
        remoteUrlExpiresAt,
        hasLocalFile: () => checkLocalUriExists(uri),
        cloudProbe: remoteFileId ? cloudFileStatusMap[remoteFileId] : undefined,
      });
      if (avail === 'archived_missing') {
        items.push({
          key: `style:${dim}`,
          kind: dim,
          label: t('remake.dimRef', { dim: dimLabel }),
          title: customImg.label || t('remake.customDim', { dim: dimLabel }),
          imageSource: uri,
          dim,
          ...(historyItem ? { historyId: historyItem.id } : {}),
          isDefault: historyItem ? isHistoryItemDefault(styleDefaults[dim], historyItem.id) : false,
          canFallbackToOriginal: Boolean(
            historyItem && eff?.isExtractedActive && checkLocalUriExists(historyItem.sourceUri),
          ),
        });
      }
    }
    for (const img of remakeCustomImages) {
      if (!archivedCustomImageIds.has(img.id)) continue;
      items.push({
        key: `custom:${img.id}`,
        kind: 'custom',
        label: t('remake.customRefLabel'),
        title: img.label || t('remake.customRefLabel'),
        imageSource: img.uri,
        customImageId: img.id,
      });
    }
    return items;
  }, [
    activeIdentity,
    archivedCustomImageIds,
    cloudFileStatusMap,
    dataMode,
    isIdentityArchived,
    isRefVideoArchived,
    refVideo,
    remakeCustomImages,
    styleCustomImages,
    styleDefaults,
    styleOverrides,
    styleReferenceHistory,
    locale,
    t,
  ]);

  const blockedArchiveKeySet = useMemo(() => new Set(blockedArchiveKeys), [blockedArchiveKeys]);
  const hasSyncingAssets = Object.keys(syncingAssetKeys).length > 0;

  const openArchivedSheetForItem = (item: ArchivedRemakeSlotInfo, fromSubmit = false) => {
    setArchiveSheetFromSubmit(fromSubmit);
    setArchivedSheetTarget(fromSubmit ? null : item);
    setArchivedSheetVisible(true);
  };

  const handleReplaceArchivedItem = async (item: ArchivedRemakeSlotInfo) => {
    if (item.kind === 'identity') {
      setArchivedSheetVisible(false);
      setArchivedSheetTarget(null);
      setPickerOpen(true);
      return;
    }
    if (item.kind === 'video') {
      setArchivedSheetVisible(false);
      setArchivedSheetTarget(null);
      openRecentProjectPicker('album');
      return;
    }
    const res = await pickValidatedAlbumImages({ limit: 1 });
    if (res.status === 'error') {
      showToast(res.reason, 'error');
      return;
    }
    if (res.status !== 'picked' || res.images.length === 0) return;
    const picked = res.images[0];
    if (item.dim && item.historyId) {
      await useWorkbenchStore.getState().replaceArchivedStyleHistoryItem(item.dim, item.historyId, {
        uri: picked.uri,
        mimeType: picked.mimeType,
        bytes: picked.bytes,
      });
      if (!archiveSheetFromSubmit) {
        setArchivedSheetVisible(false);
        setArchivedSheetTarget(null);
      }
      return;
    }
    if (item.dim) {
      useWorkbenchStore.getState().applyStyleDirectImage(item.dim, {
        sourceKind: 'album',
        label: t('remake.customDim', { dim: getStyleDimLabel(item.dim, locale) }),
        uri: picked.uri,
        mimeType: picked.mimeType,
        bytes: picked.bytes,
      });
      if (!archiveSheetFromSubmit) {
        setArchivedSheetVisible(false);
        setArchivedSheetTarget(null);
      }
      return;
    }
    if (item.customImageId) {
      useWorkbenchStore.getState().replaceArchivedCustomImage(item.customImageId, {
        uri: picked.uri,
        mimeType: picked.mimeType,
        bytes: picked.bytes,
      });
      if (!archiveSheetFromSubmit) {
        setArchivedSheetVisible(false);
        setArchivedSheetTarget(null);
      }
    }
  };

  const handleRemoveArchivedItem = (item: ArchivedRemakeSlotInfo) => {
    const store = useWorkbenchStore.getState();
    if (item.kind === 'identity') {
      store.selectIdentityForRemake(null);
    } else if (item.kind === 'video') {
      store.setRefVideo(null);
    } else if (item.dim && item.historyId) {
      store.removeStyleReferenceHistoryItem(item.dim, item.historyId);
    } else if (item.dim) {
      clearStyleDim(item.dim);
    } else if (item.customImageId) {
      store.setRemakeCustomDraft({
        prompt: remakeCustomPrompt,
        images: remakeCustomImages.filter((img) => img.id !== item.customImageId),
      });
    }
    if (!archiveSheetFromSubmit) {
      setArchivedSheetVisible(false);
      setArchivedSheetTarget(null);
    }
  };

  const handleOpenGenerateSheet = () => {
    if (!canSubmit || dispatchingSubmit) return;
    void Haptics.selectionAsync().catch(() => undefined);
    if (styleDrawerOpen) {
      handleConfirmStyleDrawer();
    }
    if (blockedArchivedSlots.length > 0) {
      setBlockedArchiveKeys(blockedArchivedSlots.map((slot) => slot.key));
      scrollRef.current?.scrollTo({
        y: Math.max(0, slotsSectionYRef.current - SPACING.md),
        animated: true,
      });
      setArchiveSheetFromSubmit(true);
      setArchivedSheetTarget(
        blockedArchivedSlots.length === 1 ? blockedArchivedSlots[0] : null,
      );
      setArchivedSheetVisible(true);
      return;
    }
    setBlockedArchiveKeys([]);
    const store = useWorkbenchStore.getState();
    if (dataMode === 'live') {
      store.preuploadRemakeLocalAssets();
    }
    setSelectedQualityTier(effectiveQualityTier);
    if (dataMode === 'live' && !pricingConfig.isLiveSynced) {
      void store.refreshLivePricing();
    }
    setGenerateSheetOpen(true);
  };

  const handleConfirmGenerate = async () => {
    if (!effectiveQualityTier || remakeSubmitGuardRef.current) return;
    remakeSubmitGuardRef.current = true;
    setDispatchingSubmit(true);
    try {
      const ok = await useWorkbenchStore.getState().submitRemakeGeneration({
        resolution: '720p',
        qualityTier: effectiveQualityTier,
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
            {t('remake.identitySlot')}
          </Text>
        </View>
        {isIdentityArchived ? (
          <Text
            style={[
              styles.slotMeta,
              styles.slotMetaArchived,
              blockedArchiveKeySet.has('identity') && styles.slotMetaError,
            ]}
            numberOfLines={1}
          >
            {t('remake.archived')}
          </Text>
        ) : null}
      </View>
      {activeIdentity ? (
        <View
          style={[
            styles.mediaSlotFilled,
            isIdentityArchived && styles.mediaSlotArchived,
            blockedArchiveKeySet.has('identity') && isIdentityArchived && styles.mediaSlotBlocked,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isIdentityArchived ? t('remake.identityArchivedA11y') : t('remake.changeIdentityA11y')}
            disabled={pickingAlbumIdentity || submitting}
            onPress={() => {
              if (isIdentityArchived) {
                openArchivedSheetForItem({
                  key: 'identity',
                  kind: 'identity',
                  label: t('remake.identitySlot'),
                  title: localizeIdentityName(activeIdentity.id, activeIdentity.name, locale) || t('remake.identitySlot'),
                  imageSource: activeIdentity.previewAsset,
                });
                return;
              }
              if (identities.length > 0) {
                setPickerOpen(true);
              } else {
                void handleStartAlbumImport(false);
              }
            }}
            style={[styles.slotPreviewFill, isIdentityArchived && styles.archivedPreview]}
          >
            <MediaSlotPreview imageSource={activeIdentity.previewAsset} emptyKind="image" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('remake.removeIdentityA11y')}
            hitSlop={10}
            onPress={() => useWorkbenchStore.getState().selectIdentityForRemake(null)}
            style={({ pressed }) => [styles.slotRemoveBtn, pressed && styles.pressed]}
          >
            <X size={14} color={COLORS.textPrimary} />
          </Pressable>
        </View>
      ) : identities.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('remake.selectIdentityA11y')}
          onPress={() => setPickerOpen(true)}
          style={({ pressed }) => [styles.mediaSlotEmpty, pressed && styles.pressed]}
        >
          <Plus size={22} color={COLORS.textSecondary} />
          <Text style={styles.emptySlotLabel}>{t('remake.selectIdentity')}</Text>
        </Pressable>
      ) : (
        <View style={styles.mediaSlotEmpty}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('remake.importIdentityA11y')}
            disabled={pickingAlbumIdentity || submitting}
            onPress={() => void handleStartAlbumImport(false)}
            style={({ pressed }) => [styles.emptySlotBtn, pressed && styles.pressed]}
          >
            <ImagePlus size={14} color={COLORS.textPrimary} />
            <Text style={styles.emptySlotBtnText}>{t('common.importFromAlbum')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('remake.createIdentityA11y')}
            disabled={pickingAlbumIdentity || submitting}
            onPress={() => {
              useWorkbenchStore.getState().prepareStudio('fresh');
              router.push('/identity-studio');
            }}
            style={({ pressed }) => [styles.emptySlotBtn, pressed && styles.pressed]}
          >
            <Plus size={14} color={COLORS.textPrimary} />
            <Text style={styles.emptySlotBtnText}>{t('remake.createIdentity')}</Text>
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
            {t('remake.refVideoSlot')}
          </Text>
        </View>
        {isRefVideoArchived ? (
          <Text
            style={[
              styles.slotMeta,
              styles.slotMetaArchived,
              blockedArchiveKeySet.has('video') && styles.slotMetaError,
            ]}
            numberOfLines={1}
          >
            {t('remake.archived')}
          </Text>
        ) : refVideo && Number.isFinite(refVideo.durationSec) && refVideo.durationSec > 0 ? (
          <Text style={styles.slotMeta} numberOfLines={1}>
            {`${Math.round(refVideo.durationSec)}s`}
          </Text>
        ) : null}
      </View>
      {refVideo ? (
        <View
          style={[
            styles.mediaSlotFilled,
            highlightRefCard && { borderColor: accent.border },
            isRefVideoArchived && styles.mediaSlotArchived,
            blockedArchiveKeySet.has('video') && isRefVideoArchived && styles.mediaSlotBlocked,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isRefVideoArchived ? t('remake.refVideoArchivedA11y') : t('remake.changeRefVideoA11y')}
            onPress={() => {
              if (isRefVideoArchived) {
                openArchivedSheetForItem({
                  key: 'video',
                  kind: 'video',
                  label: t('remake.refVideoSlot'),
                  title: refVideo.fileName || t('remake.refVideoSlot'),
                  imageSource: refVideo.cover,
                });
                return;
              }
              openRecentProjectPicker('album');
            }}
            style={[styles.slotPreviewFill, isRefVideoArchived && styles.archivedPreview]}
          >
            <MediaSlotPreview
              imageSource={refVideo.cover}
              videoUri={refVideo.uri}
              authToken={authToken}
              scope={storageScope}
              fallbackImageSource={
                refVideo.sourceKind === 'mock' ? VIDEO_REF_TEMPLATES[0].coverAsset : null
              }
              emptyKind="video"
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('remake.removeRefVideoA11y')}
            hitSlop={10}
            onPress={() => useWorkbenchStore.getState().setRefVideo(null)}
            style={({ pressed }) => [styles.slotRemoveBtn, pressed && styles.pressed]}
          >
            <X size={14} color={COLORS.textPrimary} />
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('remake.selectRefVideoA11y')}
          onPress={() => openRecentProjectPicker('album')}
          style={({ pressed }) => [
            styles.mediaSlotEmpty,
            highlightRefCard && { borderColor: accent.border },
            pressed && styles.pressed,
          ]}
        >
          <Plus size={22} color={COLORS.textSecondary} />
          <Text style={styles.emptySlotLabel}>{t('remake.selectVideo')}</Text>
        </Pressable>
      )}
    </View>
  );

  const renderStyleSlot = (dim: StyleDimensionId) => {
    const info = resolveUpperStyleCard(dim);
    const archivedItem = blockedArchivedSlots.find((s) => s.key === `style:${dim}`) ?? null;
    const isArchived = Boolean(archivedItem);
    const isBlocked = isArchived && blockedArchiveKeySet.has(`style:${dim}`);
    const displayMeta = isArchived ? t('remake.archived') : info.meta;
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
          {displayMeta ? (
            <Text
              style={[
                styles.slotMeta,
                !isArchived && info.isDefault && { color: accent.primary, fontWeight: '600' },
                isArchived && styles.slotMetaArchived,
                (info.isError || isBlocked) && styles.slotMetaError,
              ]}
              numberOfLines={1}
            >
              {displayMeta}
            </Text>
          ) : null}
        </View>

        <View
          style={[
            styles.mediaSlotFilled,
            isArchived && styles.mediaSlotArchived,
            isBlocked && styles.mediaSlotBlocked,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isArchived
                ? t('remake.dimArchivedA11y', { dim: info.dimLabel })
                : t('remake.viewDimRefA11y', { dim: info.dimLabel })
            }
            onPress={() => {
              if (info.generating) return;
              void Haptics.selectionAsync().catch(() => undefined);
              if (archivedItem) {
                openArchivedSheetForItem(archivedItem);
                return;
              }
              if (info.isError) {
                useWorkbenchStore.getState().setActiveStyleDim(dim);
                handleOpenCustomReferenceSheet();
                return;
              }
              setDetailStyleDim(dim);
            }}
            style={[styles.slotPreviewFill, isArchived && styles.archivedPreview]}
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
            accessibilityLabel={t('remake.removeDimRefA11y', { dim: info.dimLabel })}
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
    const hasArchivedCustom = archivedCustomImageIds.size > 0;
    const isBlockedCustom =
      hasArchivedCustom &&
      remakeCustomImages.some((img) => blockedArchiveKeySet.has(`custom:${img.id}`));
    return (
      <View style={styles.slotCol}>
        <View style={styles.slotHeader}>
          <View style={styles.slotTitleGroup}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <WandSparkles size={14} color={COLORS.textMuted} />
            </View>
            <Text style={styles.slotTitle} numberOfLines={1}>
              {t('remake.customSlot')}
            </Text>
          </View>
          {hasArchivedCustom ? (
            <Text
              style={[
                styles.slotMeta,
                styles.slotMetaArchived,
                isBlockedCustom && styles.slotMetaError,
              ]}
              numberOfLines={1}
            >
              {t('remake.archived')}
            </Text>
          ) : imageCount > 1 ? (
            <Text style={styles.slotMeta} numberOfLines={1}>
              {t('remake.customCount', { count: imageCount })}
            </Text>
          ) : null}
        </View>

        <View
          style={[
            styles.mediaSlotFilled,
            hasArchivedCustom && styles.mediaSlotArchived,
            isBlockedCustom && styles.mediaSlotBlocked,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hasArchivedCustom ? t('remake.customArchivedA11y') : t('remake.editCustomA11y')}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setCustomSheetOpen(true);
            }}
            style={[styles.slotPreviewFill, hasArchivedCustom && styles.archivedPreview]}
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
            accessibilityLabel={t('remake.removeCustomA11y')}
            hitSlop={10}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              useWorkbenchStore.getState().clearRemakeCustomDraft();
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
        title={t('remake.title')}
        leftKind="close"
        fallbackHref="/"
        rightAccessory={
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('remake.generateVideoA11y')}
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
              <Text style={[styles.headerGenerateText, { color: accent.onPrimary }]}>{t('common.generate')}</Text>
            )}
          </SpringPressable>
        }
      />

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom:
              styleDrawerOpen && styleDrawerDetent === 'medium'
                ? Math.max(28, mediumHeight - 40)
                : hasStyleCustomized
                  ? Math.max(insets.bottom + 136, 148)
                  : Math.max(insets.bottom + 84, 96),
          },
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
                  <Text style={styles.carouselPlaceholderText}>{t('remake.loadingTemplates')}</Text>
                </>
              ) : (
                <>
                  <Text style={styles.carouselPlaceholderText}>
                    {exploreError ? t('remake.templatesFailed') : t('remake.templatesEmpty')}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('remake.retryTemplatesA11y')}
                    onPress={() => void useWorkbenchStore.getState().loadLiveExplore()}
                    style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
                  >
                    <View style={styles.headChipPill}>
                      <Text style={styles.headChipText}>{t('common.retry')}</Text>
                    </View>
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

      {/* Floating Apple Liquid Glass Bottom Styling Toolbar */}
      <View
        pointerEvents="box-none"
        style={[
          styles.styleSection,
          { paddingBottom: Math.max(insets.bottom + SPACING.xs, SPACING.md) },
        ]}
      >
        <View
          pointerEvents="none"
          style={[styles.styleDockScrim, { height: Math.max(insets.bottom + 80, 92) }]}
        >
          <GradientScrim stops={DOCK_SCRIM_STOPS} />
        </View>

        {hasStyleCustomized ? (
          <View pointerEvents="box-none" style={styles.styleDockResetRow}>
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={t('remake.resetStyleRefsA11y')}
              haptic
              onPress={() => useWorkbenchStore.getState().resetStyleOverrides()}
            >
              <GlassSurface variant="floating" interactive style={styles.resetIconBtn}>
                <RotateCcw size={17} color={COLORS.textPrimary} strokeWidth={1.9} />
              </GlassSurface>
            </SpringPressable>
          </View>
        ) : null}

        <GlassSurface variant="floating" interactive style={styles.styleDockPill}>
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
            style={styles.styleDockTrack}
          />
        </GlassSurface>
      </View>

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
        archivedHistoryIds={archivedHistoryIdsByDim[activeStyleDim]}
        onPressArchivedHistoryItem={(dim, item) => {
          const eff = resolveStyleHistoryEffectiveMedia(item);
          openArchivedSheetForItem({
            key: `history:${dim}:${item.id}`,
            kind: dim,
            label: t('remake.dimRef', { dim: getStyleDimLabel(dim, locale) }),
            title: item.label,
            imageSource: item.uri,
            dim,
            historyId: item.id,
            isDefault: isHistoryItemDefault(styleDefaults[dim], item.id),
            canFallbackToOriginal:
              eff.isExtractedActive && checkLocalUriExists(item.sourceUri),
          });
        }}
        mockPresets={nonFollowPresets}
        liveCatalog={publicCatalog}
        onChangeDim={(nextDim) => {
          setManagingHistory(false);
          setDockActionTarget(null);
          useWorkbenchStore.getState().setActiveStyleDim(nextDim);
        }}
        onOpenCustom={() => setCustomSheetOpen(true)}
        onCancel={handleCancelStyleDrawer}
        onConfirm={handleConfirmStyleDrawer}
        onReset={() => useWorkbenchStore.getState().resetStyleOverrides()}
        onOpenAddReference={handleOpenAddReference}
        onOpenCustomSheet={handleOpenCustomReferenceSheet}
        onSelectCustomCard={() =>
          useWorkbenchStore.getState().setStyleOverride(activeStyleDim, CUSTOM_STYLE_OVERRIDE_ID)
        }
        onRemoveCustom={(dim) => useWorkbenchStore.getState().removeStyleCustomImage(dim)}
        onSelectHistoryItem={(dim, historyId) =>
          useWorkbenchStore.getState().selectStyleReferenceHistoryItem(dim, historyId)
        }
        onRemoveHistoryItem={(dim, historyId) => {
          const remainingCount = (styleReferenceHistory[dim] ?? []).filter(
            (item) => item.id !== historyId,
          ).length;
          useWorkbenchStore.getState().removeStyleReferenceHistoryItem(dim, historyId);
          if (remainingCount === 0) {
            setManagingHistory(false);
          }
        }}
        onLongPressItem={setDockActionTarget}
        onToggleDefaultItem={handleToggleDefaultFromDock}
        onSelectLiveCard={(card) =>
          useWorkbenchStore.getState().setPublicStyleSelection(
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
        onSelectMockPreset={(presetId) =>
          useWorkbenchStore.getState().setStyleOverride(activeStyleDim, presetId)
        }
        onClearDim={clearStyleDim}
      />

      {/* Styling Card Preview Detail Sheet */}
      <BottomSheetModal
        visible={Boolean(activeDetailData)}
        title={activeDetailData ? t('remake.dimRef', { dim: activeDetailData.dimLabel }) : t('remake.styleRefTitle')}
        presentation="overlay"
        onClose={() => setDetailStyleDim(null)}
        footer={
          activeDetailData ? (
            <>
              <InkButton
                label={t('remake.removeRef')}
                variant="secondary"
                onPress={() => {
                  clearStyleDim(activeDetailData.dim);
                  setDetailStyleDim(null);
                }}
                style={{ flex: 1 }}
              />
              <InkButton
                label={t('remake.changeDim', { dim: activeDetailData.dimLabel })}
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
                  {t('remake.setDefaultDim', { dim: activeDetailData.dimLabel })}
                </Text>
                <Switch
                  accessibilityLabel={t('remake.setDefaultDim', { dim: activeDetailData.dimLabel })}
                  value={activeDetailData.isDefault}
                  onValueChange={(nextVal) => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    if (nextVal) {
                      useWorkbenchStore.getState().setActiveStyleAsDefault(activeDetailData.dim);
                    } else {
                      useWorkbenchStore.getState().clearStyleDefault(activeDetailData.dim);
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
                  { value: 'extracted', label: t('remake.extractedImage') },
                  { value: 'original', label: t('remake.originalImage') },
                ]}
                onChange={(mode) =>
                  useWorkbenchStore.getState().commitStyleExtractMode(activeDetailData.dim, mode)
                }
              />
            ) : null}
          </View>
        ) : null}
      </BottomSheetModal>

      {/* Drawer Item Long-Press Action Sheet */}
      <BottomSheetModal
        visible={Boolean(activeDockAction)}
        title={
          activeDockAction
            ? t('remake.dimOptions', { dim: activeDockAction.dimLabel })
            : t('remake.styleOptionsFallback')
        }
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
                    {t('identities.currentDefault')}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.dockActionButtons}>
              {activeDockAction.isArchived && activeDockAction.target.kind === 'history' ? (
                <InkButton
                  label={t('remake.repickImage')}
                  icon={<ImagePlus size={16} color={accent.onPrimary} strokeWidth={2} />}
                  onPress={() => {
                    const target = activeDockAction.target;
                    setDockActionTarget(null);
                    if (target.kind === 'history') {
                      void handleReplaceArchivedItem({
                        key: `history:${target.dim}:${target.item.id}`,
                        kind: target.dim,
                        label: t('remake.dimRef', { dim: activeDockAction.dimLabel }),
                        title: target.item.label,
                        imageSource: target.item.uri,
                        dim: target.dim,
                        historyId: target.item.id,
                        isDefault: activeDockAction.isDefault,
                        canFallbackToOriginal: activeDockAction.canFallbackToOriginal,
                      });
                    }
                  }}
                />
              ) : (
                <InkButton
                  label={
                    activeDockAction.isDefault
                      ? t('remake.unsetDefaultDim', { dim: activeDockAction.dimLabel })
                      : t('remake.setDefaultDim', { dim: activeDockAction.dimLabel })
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
                    const store = useWorkbenchStore.getState();
                    if (activeDockAction.isDefault) {
                      store.clearStyleDefault(activeDockAction.dim);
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
                      store.setStyleDefault(activeDockAction.dim, entry, { select: true });
                    }
                    setDockActionTarget(null);
                  }}
                />
              )}

              {activeDockAction.target.kind === 'history' ? (
                <>
                  <InkButton
                    label={t('remake.removeAsset')}
                    variant="secondary"
                    icon={<Trash2 size={16} color={COLORS.error} strokeWidth={1.9} />}
                    onPress={() => {
                      useWorkbenchStore.getState().removeStyleReferenceHistoryItem(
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
                      label={t('remake.batchRemoveAssets')}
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
        title={t('remake.chooseIdentityTitle')}
        scrollable={false}
        sheetSize="medium"
        onClose={() => setPickerOpen(false)}
        onDismiss={flushPickerPostDismiss}
        footer={
          <>
            <InkButton
              label={t('common.importFromAlbum')}
              variant="secondary"
              icon={<ImagePlus size={16} color={COLORS.textPrimary} />}
              loading={pickingAlbumIdentity}
              disabled={submitting}
              onPress={() => void handleStartAlbumImport(true)}
              style={{ flex: 1 }}
            />
            <InkButton
              label={t('studio.title')}
              disabled={pickingAlbumIdentity || submitting}
              onPress={() => {
                closePickerAndRun(() => {
                  useWorkbenchStore.getState().prepareStudio('fresh');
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
                onRetry={() => void useWorkbenchStore.getState().loadMoreLiveTasks()}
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
                  useWorkbenchStore.getState().selectIdentityForRemake(item.id);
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
                    cachePolicy="disk"
                    transition={150}
                  />
                </View>
                <Text style={styles.identityName} numberOfLines={1}>
                  {localizeIdentityName(item.id, item.name, locale)}
                </Text>
                {isDef ? <Text style={[styles.defaultTagText, { color: accent.primary }]}>{t('remake.defaultTag')}</Text> : null}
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
          const created = await useWorkbenchStore.getState().importAlbumIdentity({
            ...payload,
            selectForRemake: true,
          });
          if (created) {
            setAlbumImportOpen(false);
          }
        }}
      />

      <RemakeGenerateSheet
        visible={generateSheetOpen}
        durationSec={billableDurationSec}
        options={qualityTierOptions}
        selectedTier={effectiveQualityTier}
        submitting={dispatchingSubmit}
        syncingAssets={hasSyncingAssets}
        onSelectTier={setSelectedQualityTier}
        onClose={() => setGenerateSheetOpen(false)}
        onConfirm={() => void handleConfirmGenerate()}
      />

      <ArchivedAssetSheet
        visible={archivedSheetVisible}
        items={
          archiveSheetFromSubmit
            ? blockedArchivedSlots
            : archivedSheetTarget
              ? [archivedSheetTarget]
              : []
        }
        onClose={() => {
          setArchivedSheetVisible(false);
          setArchivedSheetTarget(null);
          setArchiveSheetFromSubmit(false);
        }}
        onReplace={(item) => void handleReplaceArchivedItem(item)}
        onRemove={handleRemoveArchivedItem}
        onFallbackToOriginal={(item) => {
          if (item.dim && item.historyId) {
            useWorkbenchStore.getState().switchArchivedStyleHistoryToOriginal(item.dim, item.historyId);
          }
          if (!archiveSheetFromSubmit) {
            setArchivedSheetVisible(false);
            setArchivedSheetTarget(null);
          }
        }}
        onContinueGenerate={() => {
          setArchivedSheetVisible(false);
          setArchivedSheetTarget(null);
          setBlockedArchiveKeys([]);
          setArchiveSheetFromSubmit(false);
          if (dataMode === 'live') {
            useWorkbenchStore.getState().preuploadRemakeLocalAssets();
          }
          setSelectedQualityTier(effectiveQualityTier);
          setGenerateSheetOpen(true);
        }}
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
        onApplyDirect={(dim, input) => useWorkbenchStore.getState().applyStyleDirectImage(dim, input)}
        onStartExtract={(dim, input, opts) =>
          useWorkbenchStore.getState().startStyleElementExtract(dim, input, opts)
        }
        onCommitMode={(dim, mode) => useWorkbenchStore.getState().commitStyleExtractMode(dim, mode)}
      />

      <RemakeCustomSheet
        visible={customSheetOpen}
        initialPrompt={remakeCustomPrompt}
        initialImages={remakeCustomImages}
        allowedCustomMax={allowedCustomMax}
        remainingTotal={remainingCustomTotal}
        archivedImageIds={archivedCustomImageIds}
        onReplaceArchivedImage={(imageId) => {
          void handleReplaceArchivedItem({
            key: `custom:${imageId}`,
            kind: 'custom',
            label: t('remake.customRefLabel'),
            title: t('remake.customRefLabel'),
            customImageId: imageId,
          });
        }}
        onClose={() => setCustomSheetOpen(false)}
        onSave={(draft) => useWorkbenchStore.getState().setRemakeCustomDraft(draft)}
      />

      <RecentProjectPickerSheet
        visible={isRecentPickerVisible}
        active={focused}
        initialPrimaryTab={resolvedRecentPickerPrimaryTab}
        onSelectVideo={(video, opts) => {
          useWorkbenchStore.getState().setRefVideo(video);
          closeRecentProjectPicker();
          triggerRefHighlight();
          if (opts?.trimmedNotice) {
            showToast(t('remake.trimmedNotice'), 'info');
          }
        }}
        onImportLink={importReferenceLinkToRemake}
        onLinkImported={() => {
          closeRecentProjectPicker();
          triggerRefHighlight();
        }}
        onOpenTemplateSearch={handleOpenTemplateSearch}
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
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    elevation: 6,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
  },
  styleDockScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  styleDockResetRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: SPACING.sm,
  },
  styleDockPill: {
    width: '100%',
    borderRadius: RADII.pill,
  },
  styleDockTrack: {
    backgroundColor: 'transparent',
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
  slotMetaArchived: {
    color: COLORS.warning,
    fontWeight: '600',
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
  mediaSlotArchived: {
    borderColor: COLORS.warningBorder,
  },
  mediaSlotBlocked: {
    borderColor: COLORS.errorBorder,
  },
  archivedPreview: {
    opacity: 0.42,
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
  headChipBtn: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headChipPill: {
    height: 32,
    paddingHorizontal: 12,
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
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
