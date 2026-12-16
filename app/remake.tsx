import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { Check, Film, Gem, ImagePlus, Link2, Plus, RefreshCw, Upload, X } from 'lucide-react-native';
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
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumImportSheet } from '@/components/identity/AlbumImportSheet';
import { RecentProjectPickerSheet } from '@/components/remake/RecentProjectPickerSheet';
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
import { quoteVideoCredits } from '@/domain/influencer/pricing';
import {
  shouldAutoOpenRecentProjectPicker,
  type RecentProjectTab,
} from '@/domain/influencer/recent-projects';
import {
  CUSTOM_STYLE_OVERRIDE_ID,
  hasCustomStyleOverrides,
  pinDefaultIdentityFirst,
  resolveActiveRemakeIdentity,
} from '@/domain/influencer/remake-recipe';
import {
  APP_PUBLIC_ASSET_MARKET,
  PUBLIC_STYLE_USAGE,
  selectPublicStyleAsset,
  type PublicStyleAsset,
  type PublicStyleCard,
} from '@/domain/influencer/public-style-assets';
import { getGalleryVariantLabel } from '@/domain/influencer/styling';
import {
  STYLE_EXTRACT_UNIT_USD,
  isRemakeSubmitBlockedByStyleExtracts,
  isStyleExtractActiveStatus,
  quoteStyleExtractCredits,
} from '@/domain/influencer/style-extract';
import type { StyleDimensionId } from '@/domain/influencer/types';
import { shouldContainIdentityImage } from '@/domain/influencer/work-preview';
import { pickIdentityImagesFromAlbum } from '@/services/api/album-picker';
import { createPublicStyleBrowseSeed, usePublicStyleCatalog } from '@/services/api/use-public-style-catalog';
import {
  STYLE_DIMS,
  STYLE_PRESETS,
  VIDEO_REF_TEMPLATES,
  type HeroTemplateItem,
  type StylePresetItem,
} from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, TOUCH_TARGET_MIN } from '@/theme/tokens';

type StyleStripItem =
  | { kind: 'custom'; id: string }
  | { kind: 'follow'; id: string }
  | { kind: 'add'; id: string }
  | { kind: 'live'; id: string; card: PublicStyleCard }
  | { kind: 'mock'; id: string; preset: StylePresetItem };

const STYLE_STRIP_SEP = () => <View style={styles.hStripSeparator} />;
const PICKER_LIST_SEP = () => <View style={styles.pickerSeparator} />;

export default function RemakeModalScreen() {
  const insets = useSafeAreaInsets();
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
  const setPublicStyleSelection = useWorkbenchStore((s) => s.setPublicStyleSelection);
  const resetStyleOverrides = useWorkbenchStore((s) => s.resetStyleOverrides);
  const styleCustomImages = useWorkbenchStore((s) => s.styleCustomImages);
  const removeStyleCustomImage = useWorkbenchStore((s) => s.removeStyleCustomImage);
  const styleExtracts = useWorkbenchStore((s) => s.styleExtracts);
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
  const styleStripRef = useRef<FlatList<StyleStripItem>>(null);
  const stylePanelYRef = useRef(0);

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
  const [styleSheetOpen, setStyleSheetOpen] = useState(false);
  const [styleSearch, setStyleSearch] = useState('');
  const [styleBrowseSeed, setStyleBrowseSeed] = useState<string>();
  useFocusEffect(useCallback(() => {
    setStyleBrowseSeed(createPublicStyleBrowseSeed());
    return () => setStyleBrowseSeed(undefined);
  }, []));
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
      pickerPostDismissRef.current = null;
    };
  }, []);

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
  const [stylePreview, setStylePreview] = useState<{
    dim: StyleDimensionId;
    asset: PublicStyleAsset;
    variant: string;
  } | null>(null);
  const usage = PUBLIC_STYLE_USAGE[activeStyleDim];
  const publicCatalog = usePublicStyleCatalog(usage, {
    enabled: focused && dataMode === 'live',
    browseSeed: styleBrowseSeed,
    search: styleSearch,
  });
  const catalogLoadError = publicCatalog.error || publicCatalog.featuredError;
  const styleStripPagination = useLazyListPagination({
    enabled: focused && dataMode === 'live',
    axis: 'horizontal',
    hasLoadedInitial: publicCatalog.hasLoadedInitial,
    hasMore: publicCatalog.hasMore,
    loading: publicCatalog.loading,
    loadingMore: publicCatalog.loadingMore,
    hasError: publicCatalog.error || publicCatalog.loadMoreError,
    itemsCount: publicCatalog.cards.length,
    resetKey: `${dataMode}:${activeStyleDim}:${styleSearch.trim()}:${styleBrowseSeed ?? ''}`,
    onLoadMore: publicCatalog.loadMore,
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

  useEffect(() => {
    styleStripRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [activeStyleDim, styleSearch]);
  const currentPreview = dataMode === 'live' && stylePreview?.dim === activeStyleDim &&
    stylePreview.asset.market === APP_PUBLIC_ASSET_MARKET && stylePreview.asset.usage === usage
    ? stylePreview : null;
  const currentVariant = currentPreview?.asset.variants.find((v) => v.key === currentPreview.variant);
  const [linkError, setLinkError] = useState<string | null>(null);

  const activeIdentity = useMemo(
    () => resolveActiveRemakeIdentity(identities, selectedIdentityId, defaultIdentityId),
    [identities, selectedIdentityId, defaultIdentityId],
  );

  useEffect(() => {
    if (!focused || !remakeScrollTarget) return;
    const timer = setTimeout(() => {
      if (remakeScrollTarget === 'style' && stylePanelYRef.current > 0) {
        scrollRef.current?.scrollTo({ y: Math.max(0, stylePanelYRef.current - 12), animated: true });
      } else if (remakeScrollTarget === 'top') {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
      clearRemakeScrollTarget();
    }, 180);
    return () => clearTimeout(timer);
  }, [focused, remakeScrollTarget, clearRemakeScrollTarget]);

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

  const quote = refVideo
    ? quoteVideoCredits(
        refVideo.durationSec,
        pricingConfig.videoPricePerSecUsd,
        pricingConfig.groupRatio,
      )
    : null;
  const fallbackQuote = quoteVideoCredits(
    10,
    pricingConfig.videoPricePerSecUsd,
    pricingConfig.groupRatio,
  );
  const cost = Math.round(quote?.credits ?? fallbackQuote?.credits ?? 21);
  const styleRefGate = isRemakeSubmitBlockedByStyleExtracts({
    overrides: styleOverrides,
    styleExtracts,
    customImages: styleCustomImages,
  });
  const canSubmit = Boolean(refVideo && activeIdentity && !styleRefGate.blocked);
  const hasStyleCustomized =
    hasCustomStyleOverrides(styleOverrides) ||
    Object.keys(styleCustomImages).length > 0 ||
    Object.keys(styleExtracts).length > 0;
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
  const showCustomStyleCard = Boolean(
    activeCustomImage || activeDimGenerating || activeDimFailed,
  );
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
  const styleStripItems = useMemo<StyleStripItem[]>(() => {
    const items: StyleStripItem[] = [];
    if (showCustomStyleCard) {
      items.push({ kind: 'custom', id: 'custom' });
    }
    items.push({ kind: 'follow', id: 'follow' });
    items.push({ kind: 'add', id: 'add' });
    if (dataMode === 'live') {
      for (const card of publicCatalog.cards) {
        items.push({ kind: 'live', id: card.key, card });
      }
    } else {
      for (const preset of nonFollowPresets) {
        items.push({ kind: 'mock', id: `mock-${preset.id}`, preset });
      }
    }
    return items;
  }, [dataMode, nonFollowPresets, publicCatalog.cards, showCustomStyleCard]);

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

  const handleOpenStyleReferenceSheet = () => {
    setStylePreview(null);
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

  const handleSubmit = async () => {
    const ok = await submitRemakeGeneration({
      onRetrySubmitted: () => router.dismissTo('/works'),
    });
    if (ok) {
      router.dismissTo('/works');
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <OverlayHeader
        title="爆款复刻"
        leftKind="close"
        fallbackHref="/"
        showCredits
        onCreditsPress={() => router.push('/recharge')}
      />

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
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
            active={focused && !isRecentPickerVisible && !pickerOpen && !albumImportOpen && !styleSheetOpen}
            onApply={handleApplyTemplate}
          />
        )}

        {/* Open Borderless Dual Portrait Slots with Below-Slot Action Rows */}
        <View style={styles.slotsSection}>
          <View style={styles.dualSlotRow}>
            <View style={styles.slotCol}>
              {activeIdentity ? (
                <View style={styles.mediaSlotFilled}>
                  <MediaSlotPreview
                    imageSource={activeIdentity.previewAsset}
                    emptyKind="image"
                  />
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

              <View style={styles.slotFootRow}>
                <Text style={styles.slotLabel} numberOfLines={1}>
                  出镜形象
                </Text>
                {activeIdentity ? (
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
                    style={({ pressed }) => [styles.slotActionBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.slotActionText}>换形象</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            <View style={styles.slotCol}>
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

              <View style={styles.slotFootRow}>
                <Text style={styles.slotLabel} numberOfLines={1}>
                  参考视频
                  {refVideo ? (
                    <Text style={styles.slotDuration}>{` ${Math.round(refVideo.durationSec)}s`}</Text>
                  ) : null}
                </Text>
                {refVideo ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="导入链接"
                    onPress={() => {
                      setLinkUrlInput('');
                      setLinkAuthorized(false);
                      setLinkError(null);
                      setLinkImportOpen(true);
                    }}
                    style={({ pressed }) => [styles.slotActionBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.slotActionText}>导入链接</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        </View>

        {/* Borderless 4-Dimension Modular Style Reference Templates */}
        <View
          onLayout={(e) => {
            stylePanelYRef.current = e.nativeEvent.layout.y;
          }}
          style={styles.styleSection}
        >
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>造型参考</Text>
            <View style={styles.catalogPanelActions}>
              {dataMode === 'live' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="刷新素材"
                  onPress={() => {
                    setStylePreview(null);
                    publicCatalog.refresh();
                  }}
                  style={styles.catalogRefresh}
                >
                  <RefreshCw size={17} color={COLORS.textSecondary} />
                </Pressable>
              ) : null}
              {hasStyleCustomized ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="重置造型参考"
                  onPress={() => {
                    setStylePreview(null);
                    resetStyleOverrides();
                  }}
                  style={({ pressed }) => [styles.headChipBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.headChipText}>重置</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <SegmentedTrack<StyleDimensionId>
            value={activeStyleDim}
            onChange={(dim) => {
              setStyleSearch('');
              setStylePreview(null);
              setActiveStyleDim(dim);
            }}
            options={STYLE_DIMS.map((d) => ({
              value: d.id,
              label: d.label,
              hasDot:
                styleOverrides[d.id] !== 'follow' ||
                isStyleExtractActiveStatus(styleExtracts[d.id]?.status),
            }))}
          />

          {dataMode === 'live' ? (
            <TextInput
              accessibilityLabel={`搜索${activeDimLabel}`}
              placeholder={`搜索${activeDimLabel}`}
              placeholderTextColor={COLORS.textMuted}
              value={styleSearch}
              onChangeText={(value) => {
                setStyleSearch(value);
                setStylePreview(null);
              }}
              style={styles.catalogSearch}
              returnKeyType="search"
            />
          ) : null}
          <FlatList<StyleStripItem>
            ref={styleStripRef}
            horizontal
            data={styleStripItems}
            keyExtractor={(item) => item.id}
            ItemSeparatorComponent={STYLE_STRIP_SEP}
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hStrip}
            initialNumToRender={8}
            maxToRenderPerBatch={8}
            windowSize={5}
            onEndReached={styleStripPagination.handleEndReached}
            onEndReachedThreshold={0.4}
            onLayout={styleStripPagination.handleLayout}
            onContentSizeChange={styleStripPagination.handleContentSizeChange}
            onScrollBeginDrag={styleStripPagination.handleScrollBeginDrag}
            ListFooterComponent={
              dataMode === 'live' ? (
                <LazyLoadFooter
                  orientation="horizontal"
                  loadingMore={publicCatalog.loadingMore}
                  error={publicCatalog.loadMoreError}
                  onRetry={() => void publicCatalog.loadMore()}
                />
              ) : undefined
            }
            renderItem={({ item }) => {
              if (item.kind === 'custom') {
                return (
                  <View
                    style={[
                      styles.recipeCard,
                      selectedPresetId === CUSTOM_STYLE_OVERRIDE_ID && styles.recipeCardSelected,
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        activeDimGenerating
                          ? `生成中 ${activeStyleStatusRecord?.progress ?? 0}%`
                          : activeDimFailed
                            ? `重新设置自选${activeDimLabel}`
                            : `选择自选${activeDimLabel}`
                      }
                      accessibilityState={{ selected: selectedPresetId === CUSTOM_STYLE_OVERRIDE_ID }}
                      onPress={() => {
                        if (activeDimGenerating) return;
                        void Haptics.selectionAsync().catch(() => undefined);
                        if (activeDimFailed) {
                          handleOpenStyleReferenceSheet();
                          return;
                        }
                        if (selectedPresetId === CUSTOM_STYLE_OVERRIDE_ID) {
                          handleOpenStyleReferenceSheet();
                        } else {
                          setStyleOverride(activeStyleDim, CUSTOM_STYLE_OVERRIDE_ID);
                        }
                      }}
                      style={({ pressed }) => [styles.recipeCardInner, pressed && !activeDimGenerating && styles.pressed]}
                    >
                      <View style={styles.recipeMediaBox}>
                        <MediaSlotPreview
                          imageSource={
                            activeDimGenerating || activeDimFailed
                              ? activeStyleStatusRecord?.sourceUri
                              : activeCustomImage?.uri
                          }
                          emptyKind="image"
                        />
                        {activeDimGenerating ? (
                          <View style={styles.recipeMediaPendingOverlay}>
                            <ActivityIndicator size="small" color={COLORS.brandRose} />
                          </View>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.recipeName,
                          selectedPresetId === CUSTOM_STYLE_OVERRIDE_ID && styles.recipeNameSelected,
                          activeDimFailed && styles.recipeNameError,
                        ]}
                        numberOfLines={1}
                      >
                        {activeDimGenerating
                          ? `生成中 ${Math.max(0, Math.min(99, activeStyleStatusRecord?.progress ?? 0))}%`
                          : activeDimFailed
                            ? '生成失败'
                            : `自选${activeDimLabel}`}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`移除自选${activeDimLabel}`}
                      hitSlop={11}
                      onPress={() => removeStyleCustomImage(activeStyleDim)}
                      style={({ pressed }) => [styles.recipeRemoveBtn, pressed && styles.pressed]}
                    >
                      <X size={12} color={COLORS.textPrimary} />
                    </Pressable>
                  </View>
                );
              }
              if (item.kind === 'follow') {
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: selectedPresetId === 'follow' }}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      setStylePreview(null);
                      setStyleOverride(activeStyleDim, 'follow');
                    }}
                    style={({ pressed }) => [
                      styles.recipeCard,
                      selectedPresetId === 'follow' && styles.recipeCardSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.followBox}>
                      <Film
                        size={24}
                        color={
                          selectedPresetId === 'follow' ? COLORS.brandRose : COLORS.textSecondary
                        }
                      />
                    </View>
                    <Text
                      style={[
                        styles.recipeName,
                        selectedPresetId === 'follow' && styles.recipeNameSelected,
                      ]}
                      numberOfLines={1}
                    >
                      跟随原片
                    </Text>
                  </Pressable>
                );
              }
              if (item.kind === 'add') {
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`添加${activeDimLabel}参考`}
                    onPress={handleOpenStyleReferenceSheet}
                    style={({ pressed }) => [styles.recipeCard, pressed && styles.pressed]}
                  >
                    <View style={styles.addStyleBox}>
                      <Plus size={22} color={COLORS.textSecondary} />
                    </View>
                    <Text style={styles.recipeName} numberOfLines={1}>
                      添加参考
                    </Text>
                  </Pressable>
                );
              }
              if (item.kind === 'live') {
                const { asset, variant, title } = item.card;
                const selectedRef = publicStyleSelections[activeStyleDim]?.ref;
                const selected = selectedRef?.asset_id === asset.id &&
                  selectedRef.revision === asset.revision && (!variant || selectedRef.variant === variant);
                const viewing = currentPreview?.asset.id === asset.id &&
                  (!variant || currentPreview.variant === variant);
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={title}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      setStylePreview({
                        dim: activeStyleDim,
                        asset: { ...asset, title },
                        variant: selected
                          ? selectedRef.variant
                          : variant ?? asset.defaultVariant,
                      });
                    }}
                    style={({ pressed }) => [
                      styles.recipeCard,
                      (selected || viewing) && styles.recipeCardSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.recipeMediaBox}>
                      <MediaSlotPreview imageSource={asset.imageUrl} emptyKind="image" />
                    </View>
                    <Text
                      style={[styles.recipeName, (selected || viewing) && styles.recipeNameSelected]}
                      numberOfLines={1}
                    >
                      {title}
                    </Text>
                  </Pressable>
                );
              }
              const preset = item.preset;
              const selected = preset.id === selectedPresetId;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    setStyleOverride(activeStyleDim, preset.id);
                  }}
                  style={({ pressed }) => [
                    styles.recipeCard,
                    selected && styles.recipeCardSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.recipeMediaBox}>
                    <Image
                      source={preset.asset}
                      accessibilityLabel=""
                      style={styles.recipeImg}
                      contentFit="cover"
                      contentPosition="top"
                    />
                  </View>
                  <Text
                    style={[styles.recipeName, selected && styles.recipeNameSelected]}
                    numberOfLines={1}
                  >
                    {preset.name}
                  </Text>
                </Pressable>
              );
            }}
          />

          {dataMode === 'live' && (publicCatalog.loading || catalogLoadError || !publicCatalog.cards.length) ? (
            <View style={styles.catalogState}>
              {publicCatalog.loading || (!publicCatalog.cards.length && publicCatalog.loadingMore) ? (
                <ActivityIndicator color={COLORS.brandRose} />
              ) : (
                <>
                  <Text style={styles.catalogStateText}>
                    {catalogLoadError ? '素材加载失败' : styleSearch.trim() ? '没有匹配素材' : '暂无公共素材'}
                  </Text>
                  {catalogLoadError ? (
                    <InkButton label="重试" variant="secondary" onPress={publicCatalog.refresh} />
                  ) : null}
                </>
              )}
            </View>
          ) : null}

          {currentPreview && currentVariant ? (
            <View style={styles.catalogPreview}>
              <View style={styles.catalogPreviewImage}>
                <AmbientMediaImage
                  source={currentVariant.imageUrl}
                  fit="ambient-contain"
                  allowSlightHorizontalCover
                  blurRadius={16}
                  accessibilityLabel={currentPreview.asset.title}
                />
              </View>
              <Text style={styles.catalogPreviewTitle}>{currentPreview.asset.title}</Text>
              {currentPreview.asset.variants.length > 1 ? (
                <ScrollView horizontal contentContainerStyle={styles.catalogVariantRow}>
                  {currentPreview.asset.variants.map((variant) => (
                    <Pressable
                      key={variant.key}
                      accessibilityRole="button"
                      accessibilityState={{ selected: variant.key === currentPreview.variant }}
                      onPress={() => setStylePreview({ ...currentPreview, variant: variant.key })}
                      style={[
                        styles.catalogVariant,
                        variant.key === currentPreview.variant && styles.recipeCardSelected,
                      ]}
                    >
                      <Text style={styles.catalogVariantText}>{getGalleryVariantLabel(variant)}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
              <InkButton
                label="使用参考"
                onPress={() => {
                  setPublicStyleSelection(
                    activeStyleDim,
                    selectPublicStyleAsset(currentPreview.asset, usage, currentPreview.variant),
                  );
                  setStylePreview(null);
                }}
              />
            </View>
          ) : null}

        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
        <InkButton
          label="生成视频"
          trailingIcon={<Gem size={14} color={COLORS.textOnInk} />}
          trailingLabel={`${cost} 星钻`}
          disabled={!canSubmit}
          loading={submitting}
          onPress={() => void handleSubmit()}
          style={{ flex: 1 }}
        />
      </View>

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
            {linkAuthorized ? <Check size={12} color={COLORS.textOnBrand} strokeWidth={2.8} /> : null}
          </View>
          <Text style={styles.consentText}>
            我已获得使用该链接内容的必要授权，且依法有权对其进行使用。
          </Text>
        </Pressable>
      </BottomSheetModal>

      <StyleReferenceSheet
        visible={styleSheetOpen}
        dim={activeStyleDim}
        refVideo={refVideo}
        existingRecord={activeStyleStatusRecord}
        existingCustomImage={activeCustomImage}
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
    paddingBottom: 28,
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
    gap: SPACING.sm,
  },
  styleSection: {
    paddingTop: SPACING.lg,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    gap: SPACING.md,
  },
  dualSlotRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  slotCol: {
    flex: 1,
    gap: SPACING.sm,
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
  slotFootRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  slotLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  slotDuration: {
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  slotActionBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.track,
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotActionText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  panelHead: {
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
  catalogPanelActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  catalogRefresh: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catalogSearch: {
    minHeight: TOUCH_TARGET_MIN,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.pill,
    paddingHorizontal: 14,
    color: COLORS.textPrimary,
    fontSize: 16,
  },
  catalogState: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  catalogStateText: {
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  hStripSeparator: {
    width: 10,
  },
  catalogPreview: {
    gap: 8,
  },
  catalogPreviewImage: {
    minHeight: 160,
    height: 190,
    borderRadius: RADII.card,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: COLORS.surfaceSoft,
  },
  catalogPreviewTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  catalogVariantRow: {
    gap: 8,
  },
  catalogVariant: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADII.pill,
  },
  catalogVariantText: {
    color: COLORS.textPrimary,
    fontSize: 14,
  },
  hStrip: {
    paddingBottom: 2,
  },
  recipeCard: {
    width: 94,
    padding: 4,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceCard,
    alignItems: 'center',
    gap: 6,
  },
  recipeCardSelected: {
    borderColor: COLORS.brandRoseBorder,
    backgroundColor: COLORS.brandRoseBg,
  },
  recipeCardInner: {
    width: '100%',
    alignItems: 'center',
    gap: 6,
  },
  recipeMediaBox: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.chip,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    position: 'relative',
  },
  recipeMediaPendingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.glassBar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeRemoveBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followBox: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.chip,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addStyleBox: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.chip,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeImg: {
    width: '100%',
    height: '100%',
  },
  recipeName: {
    paddingBottom: 2,
    paddingHorizontal: 2,
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  recipeNameSelected: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  recipeNameError: {
    color: COLORS.error,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.bgApp,
    flexDirection: 'row',
    alignItems: 'center',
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
