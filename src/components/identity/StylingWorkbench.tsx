import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Accessibility,
  AlertCircle,
  Armchair,
  Camera,
  Check,
  Gem,
  LayoutGrid,
  Lock,
  Palette,
  PawPrint,
  RotateCcw,
  Scissors,
  Search,
  Shirt,
  Shuffle,
  Sparkles,
  Unlock,
  Upload,
  User,
  WandSparkles,
  X,
} from 'lucide-react-native';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { getApiBaseUrl } from '@/config/env';
import {
  APP_PUBLIC_ASSET_MARKET,
  PublicStyleCatalogError,
  type PublicStyleCard,
} from '@/domain/influencer/public-style-assets';
import {
  getMergedStylingCategory,
  isPublicCatalogCardPicked,
  isPublicCatalogCardPreviewing,
  isStylingSlotSupported,
  FALLBACK_STYLING_TAXONOMY,
  RETOUCH_PROMPT_SUGGESTIONS,
  STYLING_ASPECT_RATIOS,
  STYLING_FRAMINGS,
  STYLING_MENU_CATEGORIES,
  STYLING_PRESETS,
  STYLING_RETOUCH_CATEGORY_ID,
  applyCustomUploadToDraft,
  applyGalleryTemplateToDraft,
  applyRetouchPromptSuggestion,
  applyStylingOptionToDraft,
  applyPresetToStylingDraft,
  buildRetouchTaskTitle,
  clearStylingCategoryDraft,
  compileStylingRecipePrompt,
  compileStylingRequestPayload,
  filterStylingPresetsByCategory,
  findStylingOption,
  getAvailablePresetCategories,
  getGalleryTemplateDisplayTitle,
  getGalleryVariantLabel,
  getStylingCategory,
  getStylingCategoryLabel,
  getStylingOptionLabel,
  hasAnyStylingDraftSelection,
  hasRetouchDraftInput,
  hasStylingCategorySelection,
  isGarmentOrDiagramStylingSlot,
  isStylingPreviewSelected,
  quoteStylingGenerationCredits,
  randomizeUnlockedStylingDraft,
  resolveLiveStylingRailMode,
  resolveRetouchOverlayLayout,
  resolveRetouchReferenceSlot,
  resolveStylingBodyTypeAssetKey,
  resolveStylingPresetPreview,
  resolveStylingPreviewActionLabel,
  resolveStylingPreviewSource,
  resolveStylingStageDisplayMode,
  resolveStylingTierSpec,
  type StylingCustomUploadItem,
  type StylingCustomUploadMap,
  type StylingGenerationTierId,
  type StylingPresetFilterId,
} from '@/domain/influencer/styling';
import {
  getFemaleHairstyleById,
  matchesFemaleHairstyleQuery,
} from '@/domain/influencer/hairstyles';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import type {
  IdentityAspectRatio,
  IdentityFraming,
  ReferenceTemplateItem,
  Selection,
  StylingRefSlot,
  StylingReferenceInput,
} from '@/domain/influencer/types';
import { createPublicStyleBrowseSeed, usePublicStyleCatalog } from '@/services/api/use-public-style-catalog';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import { BeforeAfterCompare, type CompareDisplayMode } from './BeforeAfterCompare';
import { RetouchComposer } from './RetouchComposer';

export interface StylingWorkbenchHandle {
  handleHeaderAction: () => void;
}

interface StylingWorkbenchProps {
  active: boolean;
  workbenchRef?: Ref<StylingWorkbenchHandle>;
  onResultModeChange?: (isResultMode: boolean) => void;
  onRetouchModeChange?: (isRetouchMode: boolean) => void;
}

interface PreviewTargetState {
  catId: string;
  itemId: string;
  title: string;
  imageSource: string | number;
  isContain: boolean;
  isGalleryTemplate?: boolean;
  isCustomUpload?: boolean;
  slot?: StylingRefSlot;
  refUrl?: string;
  variants?: { key: string; label: string; url: string; thumbUrl?: string }[];
  activeVariantKey?: string;
  revision?: string;
  market?: 'cn';
}

type StylingGalleryItem = ReferenceTemplateItem & { mockImage?: string | number };

const MOCK_OPTION_IMAGES: Record<string, readonly (keyof typeof MEDIA_ASSETS)[]> = {
  accessory: ['starmiroGalaVelvet', 'starmiroChineseStyle', 'starmiroStreetOotd'],
  animal: ['starmiroPetCat'],
  costume: ['starmiroHomeKnit', 'starmiroStreetOotd', 'starmiroSunsetBeach', 'starmiroKpopStage', 'starmiroChineseStyle', 'starmiroGalaVelvet'],
  furniture: ['starmiroHomeKnit', 'starmiroGalaVelvet'],
  hair: [
    'starmiroGalaVelvet',
    'starmiroModelBase',
    'starmiroChineseStyle',
    'starmiroHomeKnit',
    'starmiroKpopStage',
    'starmiroSunsetBeach',
    'starmiroStreetOotd',
  ],
  pose: ['preset01Sheet', 'preset38Sheet', 'preset36Sheet', 'preset15Sheet'],
  scene: ['starmiroHomeKnit', 'starmiroStreetOotd', 'starmiroChineseStyle', 'starmiroGalaVelvet', 'starmiroSunsetBeach'],
  style: ['starmiroGalaVelvet', 'starmiroVirtualCool', 'starmiroChineseStyle', 'starmiroStreetOotd'],
};

function resolveBuiltInOptionImage(category: string, optionId: string): number | undefined {
  if (category !== 'body_type') return undefined;
  const assetKey = resolveStylingBodyTypeAssetKey(optionId);
  return assetKey ? (MEDIA_ASSETS[assetKey] as number) : undefined;
}

function mockStylingOptionImage(category: string, option: string): string | number | undefined {
  const matchingPreset = STYLING_PRESETS.find((preset) =>
    preset.references[category as StylingRefSlot]?.template_id === option,
  );
  if (matchingPreset) return MEDIA_ASSETS[matchingPreset.previewAssetKey] as number;
  const images = MOCK_OPTION_IMAGES[category];
  if (!images?.length) return undefined;
  const index = getMergedStylingCategory(FALLBACK_STYLING_TAXONOMY, category)?.options.findIndex((item) => item.id === option) ?? -1;
  return index < 0 ? undefined : MEDIA_ASSETS[images[index % images.length]] as number;
}

function formatCredits(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function buildPresetPreviewTarget(presetId: string | undefined): PreviewTargetState | null {
  const desc = resolveStylingPresetPreview(presetId);
  if (!desc) return null;
  return {
    catId: desc.catId,
    itemId: desc.itemId,
    title: desc.title,
    imageSource: MEDIA_ASSETS[desc.previewAssetKey] as number,
    isContain: desc.isContain,
  };
}

function mockPresetReferenceLabels(references: Partial<Record<StylingRefSlot, StylingReferenceInput>>) {
  return Object.fromEntries(Object.entries(references).map(([slot, ref]) => [slot, { ...ref, url: '' }]));
}

function renderCategoryIcon(catId: string, active: boolean): ReactNode {
  const color = active ? COLORS.textPrimary : COLORS.textMuted;
  const size = 18;
  switch (catId) {
    case STYLING_RETOUCH_CATEGORY_ID:
      return <WandSparkles size={size} color={color} />;
    case 'preset':
      return <Sparkles size={size} color={color} />;
    case 'makeup':
      return <Palette size={size} color={color} />;
    case 'hair':
      return <Scissors size={size} color={color} />;
    case 'costume':
      return <Shirt size={size} color={color} />;
    case 'accessory':
      return <Gem size={size} color={color} />;
    case 'scene':
      return <Camera size={size} color={color} />;
    case 'style':
      return <LayoutGrid size={size} color={color} />;
    case 'pose':
      return <User size={size} color={color} />;
    case 'body_type':
      return <Accessibility size={size} color={color} />;
    case 'furniture':
      return <Armchair size={size} color={color} />;
    case 'animal':
      return <PawPrint size={size} color={color} />;
    default:
      return <Sparkles size={size} color={color} />;
  }
}

export function StylingWorkbench(props: StylingWorkbenchProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const apiBaseUrl = getApiBaseUrl();
  const showToast = useToastStore((s) => s.show);

  const dataMode = useAuthStore((s) => s.dataMode);
  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const studioEntryMode = useWorkbenchStore((s) => s.studioEntryMode);
  const studioPrefillIdentityId = useWorkbenchStore((s) => s.studioPrefillIdentityId);
  const gatewayCapabilities = useWorkbenchStore((s) => s.gatewayCapabilities);
  const pricingConfig = useWorkbenchStore((s) => s.pricingConfig);
  const imageModelPricesUsd = useWorkbenchStore((s) => s.imageModelPricesUsd);
  const imageModelVersionPricesUsd = useWorkbenchStore((s) => s.imageModelVersionPricesUsd);
  const stylingGeneration = useWorkbenchStore((s) => s.stylingGeneration);
  const stylingHistory = useWorkbenchStore((s) => s.stylingHistory);
  const submitting = useWorkbenchStore((s) => s.submitting);

  const clearStylingGeneration = useWorkbenchStore((s) => s.clearStylingGeneration);
  const generateStylingPreview = useWorkbenchStore((s) => s.generateStylingPreview);
  const commitStylingLook = useWorkbenchStore((s) => s.commitStylingLook);
  const generateMultiviewFromStylingResult = useWorkbenchStore(
    (s) => s.generateMultiviewFromStylingResult,
  );
  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);

  const taxonomy = useMemo(
    () =>
      dataMode === 'live' && gatewayCapabilities.styling?.taxonomy?.categories?.length
        ? gatewayCapabilities.styling.taxonomy
        : FALLBACK_STYLING_TAXONOMY,
    [dataMode, gatewayCapabilities.styling?.taxonomy],
  );

  const initialSubject = useMemo(() => {
    const prefillTarget =
      studioEntryMode === 'prefill'
        ? identities.find((x) => x.id === (studioPrefillIdentityId ?? defaultIdentityId))
        : null;
    if (prefillTarget) {
      const candidate = prefillTarget.shots.front ?? prefillTarget.previewAsset;
      if (
        candidate &&
        (dataMode === 'mock' ||
          (typeof candidate === 'string' && !prefillTarget.isDemo && prefillTarget.viewMode !== 'multiview_8'))
      ) {
        return {
          uri: candidate,
          remoteUrl: prefillTarget.remoteShots?.front,
          meta: prefillTarget.shotMeta?.front,
        };
      }
    }
    if (dataMode === 'mock') {
      return {
        uri: MEDIA_ASSETS.starmiroModelBase as number,
        remoteUrl: undefined,
        meta: undefined,
      };
    }
    return { uri: null as string | number | null, remoteUrl: undefined, meta: undefined };
  }, [dataMode, defaultIdentityId, identities, studioEntryMode, studioPrefillIdentityId]);

  const [subjectUri, setSubjectUri] = useState<string | number | null>(initialSubject.uri);
  const [remoteSubjectUrl, setRemoteSubjectUrl] = useState<string | undefined>(
    initialSubject.remoteUrl,
  );
  const [subjectMeta, setSubjectMeta] = useState<{ bytes?: number; mimeType?: string } | undefined>(
    initialSubject.meta,
  );
  const [failedSubjectUri, setFailedSubjectUri] = useState<string | number | null>(null);

  const [activeCat, setActiveCat] = useState<string | null>('preset');
  const [selectedPresetId, setSelectedPresetId] = useState<string | undefined>(undefined);
  const [baseRecipeId, setBaseRecipeId] = useState<string | undefined>(undefined);
  const [presetCategoryFilter, setPresetCategoryFilter] = useState<StylingPresetFilterId>('all');
  const [selection, setSelection] = useState<Selection>({});
  const [draftReferences, setReferences] = useState<Partial<Record<StylingRefSlot, StylingReferenceInput>>>({});
  const [customUploads, setCustomUploads] = useState<StylingCustomUploadMap>({});
  const [importedCustomUploads, setImportedCustomUploads] = useState<StylingCustomUploadMap>({});
  const [locks, setLocks] = useState<Record<string, boolean>>({});
  const [previewDraft, setPreviewTarget] = useState<PreviewTargetState | null>(null);
  const [applyingPresetId, setApplyingPresetId] = useState<string>();
  const pendingPreset = useRef<AbortController | null>(null);

  const [tierId, setTierId] = useState<StylingGenerationTierId>('fast');
  const [aspectRatio, setAspectRatio] = useState<IdentityAspectRatio>('3:4');
  const [framing, setFraming] = useState<IdentityFraming>('half_body');
  const [prompt, setPrompt] = useState('');

  const [retouchPrompt, setRetouchPrompt] = useState('');
  const [retouchReference, setRetouchReference] = useState<StylingCustomUploadItem | null>(null);
  const [retouchSpecSheetOpen, setRetouchSpecSheetOpen] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [stageHeight, setStageHeight] = useState(0);

  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [confirmSheetOpen, setConfirmSheetOpen] = useState(false);
  const [railBrowseSeed, setRailBrowseSeed] = useState<string>();
  const [gallerySheetOpen, setGallerySheetOpen] = useState(false);
  const [multiviewSheetOpen, setMultiviewSheetOpen] = useState(false);
  const [multiviewSubmitting, setMultiviewSubmitting] = useState(false);
  const multiviewInFlightRef = useRef(false);
  const cardsRailScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const cardsRailFlatListRef = useRef<FlatList<PublicStyleCard>>(null);

  useFocusEffect(
    useCallback(() => {
      setRailBrowseSeed(createPublicStyleBrowseSeed());
      return () => setRailBrowseSeed(undefined);
    }, []),
  );

  const [galleryQuery, setGalleryQuery] = useState('');
  const galleryListRef = useRef<FlatList<StylingGalleryItem>>(null);

  const [viewModeStage, setViewModeStage] = useState<'edit' | 'result'>('edit');
  const [compareMode, setCompareMode] = useState<CompareDisplayMode>('split');
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | undefined>(undefined);

  const setStageMode = (nextMode: 'edit' | 'result') => {
    setViewModeStage(nextMode);
    props.onResultModeChange?.(nextMode === 'result');
  };

  const isRetouchMode =
    activeCat === STYLING_RETOUCH_CATEGORY_ID && viewModeStage !== 'result';
  const onRetouchModeChange = props.onRetouchModeChange;
  useEffect(() => {
    onRetouchModeChange?.(isRetouchMode);
  }, [isRetouchMode, onRetouchModeChange]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    return () => {
      pendingPreset.current?.abort();
      pendingPreset.current = null;
      clearStylingGeneration();
    };
  }, [clearStylingGeneration]);

  const cancelPendingPreset = useCallback(() => {
    if (!pendingPreset.current) return;
    pendingPreset.current.abort();
    pendingPreset.current = null;
    setApplyingPresetId(undefined);
  }, []);

  const markDraftEdited = () => {
    cancelPendingPreset();
  };

  const activeTierSpec = useMemo(
    () => resolveStylingTierSpec(tierId, gatewayCapabilities.styling),
    [gatewayCapabilities.styling, tierId],
  );

  const quotedCredits = useMemo(
    () =>
      quoteStylingGenerationCredits({
        tierSpec: activeTierSpec,
        groupRatio: pricingConfig.groupRatio,
        imageModelPricesUsd,
        imageModelVersionPricesUsd,
      }),
    [activeTierSpec, imageModelPricesUsd, imageModelVersionPricesUsd, pricingConfig.groupRatio],
  );

  const isGenerating =
    stylingGeneration?.status === 'uploading' || stylingGeneration?.status === 'generating';
  const isMultiviewBusy = submitting || multiviewSubmitting;
  const isResultBusy = isGenerating || isMultiviewBusy;

  const activeHistoryId =
    selectedHistoryId && stylingHistory.some((item) => item.id === selectedHistoryId)
      ? selectedHistoryId
      : (stylingGeneration?.activeHistoryId ?? stylingHistory[0]?.id);

  const activeResultEntry = useMemo(
    () =>
      stylingHistory.find((item) => item.id === activeHistoryId) ?? stylingHistory[0] ?? null,
    [activeHistoryId, stylingHistory],
  );

  const activeMenuSpec = useMemo(
    () =>
      activeCat
        ? (STYLING_MENU_CATEGORIES.find((m) => m.id === activeCat) ?? STYLING_MENU_CATEGORIES[0])
        : null,
    [activeCat],
  );
  const activeSlot = activeMenuSpec?.slot;
  const activeSlotSupported = isStylingSlotSupported(activeSlot, dataMode, gatewayCapabilities.styling);
  const railCatalog = usePublicStyleCatalog(activeSlotSupported ? activeSlot : undefined, {
    enabled: dataMode === 'live' && props.active && activeSlotSupported,
    browseSeed: railBrowseSeed,
  });
  const gallerySearchCatalog = usePublicStyleCatalog(activeSlotSupported ? activeSlot : undefined, {
    enabled:
      dataMode === 'live' &&
      gallerySheetOpen &&
      activeSlotSupported &&
      Boolean(galleryQuery.trim()),
    browseSeed: railBrowseSeed,
    search: galleryQuery,
  });
  const publicCatalog = galleryQuery.trim() ? gallerySearchCatalog : railCatalog;
  const catalogLoadError = publicCatalog.error || publicCatalog.featuredError;
  const railPagination = useLazyListPagination({
    enabled:
      dataMode === 'live' &&
      props.active &&
      activeSlotSupported &&
      railCatalog.cards.length > 0,
    axis: 'horizontal',
    hasLoadedInitial: railCatalog.hasLoadedInitial,
    hasMore: railCatalog.hasMore,
    loading: railCatalog.loading,
    loadingMore: railCatalog.loadingMore,
    hasError: railCatalog.error || railCatalog.loadMoreError,
    itemsCount: railCatalog.cards.length,
    resetKey: `${dataMode}:${activeCat}:${railBrowseSeed ?? ''}`,
    onLoadMore: railCatalog.loadMore,
  });
  const galleryPagination = useLazyListPagination({
    enabled: dataMode === 'live' && gallerySheetOpen && activeSlotSupported,
    axis: 'vertical',
    hasLoadedInitial: publicCatalog.hasLoadedInitial,
    hasMore: publicCatalog.hasMore,
    loading: publicCatalog.loading,
    loadingMore: publicCatalog.loadingMore,
    hasError: publicCatalog.error || publicCatalog.loadMoreError,
    itemsCount: publicCatalog.cards.length,
    resetKey: `${dataMode}:${activeCat}:${galleryQuery.trim()}:${railBrowseSeed ?? ''}:${gallerySheetOpen}`,
    onLoadMore: publicCatalog.loadMore,
  });

  useEffect(() => {
    cardsRailScrollRef.current?.scrollTo({ x: 0, animated: false });
    cardsRailFlatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [activeCat]);

  useEffect(() => {
    if (!gallerySheetOpen) return;
    galleryListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [activeCat, galleryQuery, gallerySheetOpen]);
  const { data: presetEligibility, refetch: refreshPresetEligibility } = useQuery<{ ids: string[]; retryable: boolean }>({
    queryKey: ['public-style-preset-eligibility', apiBaseUrl, APP_PUBLIC_ASSET_MARKET],
    enabled: dataMode === 'live' && props.active,
    staleTime: 60_000,
    refetchInterval: (query) => query.state.data?.retryable ? 30_000 : 120_000,
    queryFn: async ({ signal }) => {
      const approvals = await Promise.allSettled(STYLING_PRESETS.map(async (preset) => {
        await gatewayApi.fetchStylingPresetReferences(preset.references, {}, signal);
        return preset.id;
      }));
      return {
        ids: approvals.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []),
        retryable: approvals.some((result) => {
          if (result.status !== 'rejected' || result.reason instanceof PublicStyleCatalogError) return false;
          return !(result.reason instanceof GatewayError) ||
            result.reason.status === 408 || result.reason.status === 429 || result.reason.status >= 500;
        }),
      };
    },
  });
  const approvedPresetIds = presetEligibility?.ids;
  const approvedPresets = useMemo(
    () =>
      dataMode === 'mock'
        ? STYLING_PRESETS
        : STYLING_PRESETS.filter((preset) => approvedPresetIds?.includes(preset.id)),
    [approvedPresetIds, dataMode],
  );
  const presetCategories = useMemo(
    () => getAvailablePresetCategories(approvedPresets),
    [approvedPresets],
  );
  const effectiveCategoryFilter: StylingPresetFilterId =
    presetCategoryFilter === 'all' || presetCategories.some((c) => c.id === presetCategoryFilter)
      ? presetCategoryFilter
      : 'all';
  const availablePresets = useMemo(
    () => filterStylingPresetsByCategory(approvedPresets, effectiveCategoryFilter),
    [approvedPresets, effectiveCategoryFilter],
  );
  const previewTarget = previewDraft?.catId === 'preset' &&
    !approvedPresets.some((preset) => preset.id === previewDraft.itemId) ? null : previewDraft;
  const presetUnavailable = dataMode === 'live' && Boolean(selectedPresetId && !approvedPresetIds?.includes(selectedPresetId));
  const references = draftReferences;

  const activeCategoryData = useMemo(
    () =>
      !activeCat || activeCat === 'preset' || activeCat === STYLING_RETOUCH_CATEGORY_ID
        ? undefined
        : getMergedStylingCategory(taxonomy, activeCat),
    [activeCat, taxonomy],
  );

  const retouchRefSlot = useMemo(
    () => resolveRetouchReferenceSlot(dataMode, gatewayCapabilities.styling),
    [dataMode, gatewayCapabilities.styling],
  );
  const hasRetouchInput = hasRetouchDraftInput({
    prompt: retouchPrompt,
    reference: retouchReference,
  });
  const retouchChipsLayout = useMemo(
    () =>
      resolveRetouchOverlayLayout({
        stageHeight,
        hasSubject: Boolean(subjectUri),
        keyboardVisible,
      }),
    [stageHeight, subjectUri, keyboardVisible],
  );

  const activeSubCategoryId = activeMenuSpec?.subCategoryId;
  const activeSubCategoryData = useMemo(
    () =>
      activeSubCategoryId
        ? getStylingCategory(taxonomy, activeSubCategoryId)
        : undefined,
    [activeSubCategoryId, taxonomy],
  );

  const activeRecipeTags = useMemo(() => {
    const tags: { catId: string; label: string; locked: boolean }[] = [];
    for (const catId of ['makeup', 'costume', 'hair', 'scene', 'accessory', 'pose', 'body_type', 'furniture', 'animal']) {
      const slot = STYLING_MENU_CATEGORIES.find((m) => m.id === catId)?.slot;
      const custom = slot ? customUploads[slot] : undefined;
      const ref = slot ? references[slot] : undefined;
      const refItem = dataMode === 'mock' || ref?.market === APP_PUBLIC_ASSET_MARKET ? ref : undefined;
      if (custom) {
        tags.push({
          catId,
          label: `自选${getStylingCategoryLabel(catId)}`,
          locked: Boolean(locks[catId]),
        });
        continue;
      }
      if (refItem) {
        const pickedOpt = selection[catId]?.[0];
        const opt = pickedOpt ? findStylingOption(taxonomy, catId, pickedOpt) : undefined;
        tags.push({
          catId,
          label: pickedOpt
            ? getStylingOptionLabel(pickedOpt, opt?.label_en)
            : refItem.title || getStylingCategoryLabel(catId),
          locked: Boolean(locks[catId]),
        });
        continue;
      }
      const pickedOpt = selection[catId]?.[0];
      if (pickedOpt) {
        const opt = findStylingOption(taxonomy, catId, pickedOpt);
        tags.push({
          catId,
          label: getStylingOptionLabel(pickedOpt, opt?.label_en),
          locked: Boolean(locks[catId]),
        });
      }
    }
    return tags;
  }, [customUploads, dataMode, locks, references, selection, taxonomy]);

  const confirmThumbItems = useMemo(() => {
    const items: { key: string; label: string; source?: string | number; swatch?: string; isContain?: boolean }[] = [];
    if (subjectUri) {
      items.push({ key: 'subject', label: '原片', source: subjectUri });
    }
    const activeRecipeId = selectedPresetId ?? baseRecipeId;
    const activeRecipePreset = activeRecipeId
      ? STYLING_PRESETS.find((p) => p.id === activeRecipeId)
      : undefined;
    if (activeRecipePreset) {
      items.push({
        key: `preset-${activeRecipePreset.id}`,
        label: activeRecipePreset.label,
        source: MEDIA_ASSETS[activeRecipePreset.previewAssetKey] as number,
      });
    }
    for (const catId of ['makeup', 'hair', 'hair_colour', 'costume', 'accessory', 'scene', 'style', 'pose', 'furniture', 'animal', 'body_type']) {
      const slot = STYLING_MENU_CATEGORIES.find((m) => m.id === catId)?.slot;
      if (slot && customUploads[slot]) {
        items.push({
          key: catId,
          label: `自选${getStylingCategoryLabel(catId)}`,
          source: customUploads[slot]!.uri,
          isContain: true,
        });
        continue;
      }
      const ref = slot ? references[slot] : undefined;
      if (ref && (dataMode === 'mock' || ref.market === APP_PUBLIC_ASSET_MARKET)) {
        const pickedId = selection[catId]?.[0];
        const opt = pickedId ? findStylingOption(taxonomy, catId, pickedId) : undefined;
        items.push({
          key: catId,
          label: pickedId
            ? getStylingOptionLabel(pickedId, opt?.label_en)
            : ref.title || getStylingCategoryLabel(catId),
          source: dataMode === 'mock'
            ? mockStylingOptionImage(catId, pickedId ?? ref.template_id ?? '')
            : !ref.sourcePresetId || approvedPresetIds?.includes(ref.sourcePresetId)
              ? resolveStylingPreviewSource(ref.url, apiBaseUrl)
              : undefined,
          isContain: isGarmentOrDiagramStylingSlot(catId),
        });
        continue;
      }
      const optId = selection[catId]?.[0];
      if (!optId) continue;
      const opt = findStylingOption(taxonomy, catId, optId);
      items.push({
        key: catId,
        label: getStylingOptionLabel(optId, opt?.label_en),
        source:
          resolveBuiltInOptionImage(catId, optId) ??
          (dataMode === 'mock' ? mockStylingOptionImage(catId, optId) : undefined),
        swatch: opt?.swatch,
        isContain: isGarmentOrDiagramStylingSlot(catId),
      });
    }
    return items;
  }, [apiBaseUrl, approvedPresetIds, baseRecipeId, customUploads, dataMode, references, selectedPresetId, selection, subjectUri, taxonomy]);

  const readinessCheck = useMemo(() => {
    if (presetUnavailable) return { ok: false, reason: '套装素材暂不可用，请重试' };
    if (!subjectUri) return { ok: false, reason: '请先上传素颜原片' };
    const placeholderRefs: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {
      ...references,
    };
    for (const [k, v] of Object.entries(customUploads)) {
      if (v) {
        placeholderRefs[k as StylingRefSlot] = {
          slot: k as StylingRefSlot,
          url: 'https://placeholder.invalid/ref.jpg',
        };
      }
    }
    const compiledPrompt = compileStylingRecipePrompt({
      presetId: selectedPresetId ?? baseRecipeId,
      selection,
      references: placeholderRefs,
      customUploadSlots: customUploads,
      userPrompt: prompt,
      taxonomy: dataMode === 'live' ? gatewayCapabilities.styling?.taxonomy : undefined,
    });
    return compileStylingRequestPayload({
      subjectImages: ['https://placeholder.invalid/subject.jpg'],
      selection,
      references: placeholderRefs,
      presetId: selectedPresetId,
      prompt: compiledPrompt,
      aspectRatio,
      framing,
      modelId: activeTierSpec.modelId,
      modelVersion: activeTierSpec.modelVersion,
      resolution: activeTierSpec.resolution,
      taxonomy,
      models: gatewayCapabilities.styling?.models,
      supportedReferenceSlots:
        dataMode === 'live' ? gatewayCapabilities.styling?.referenceSlots : undefined,
    });
  }, [
    activeTierSpec.modelId,
    activeTierSpec.modelVersion,
    activeTierSpec.resolution,
    aspectRatio,
    baseRecipeId,
    customUploads,
    dataMode,
    framing,
    gatewayCapabilities.styling?.models,
    gatewayCapabilities.styling?.referenceSlots,
    gatewayCapabilities.styling?.taxonomy,
    presetUnavailable,
    prompt,
    references,
    selectedPresetId,
    selection,
    subjectUri,
    taxonomy,
  ]);

  const applySubjectAsset = async (asset: {
    uri: string;
    fileSize?: number;
    mimeType?: string;
  }) => {
    const metaInfo = await resolveLocalFileMeta({
      uri: asset.uri,
      knownBytes: asset.fileSize,
      knownMime: asset.mimeType,
      fallbackMime: 'image/jpeg',
    });
    if (metaInfo.bytes > 0) {
      const check = validateImageCandidate(metaInfo);
      if (!check.ok) {
        showToast(check.reason || '图片格式或大小不符合要求', 'error');
        return;
      }
    }
    setSubjectUri(asset.uri);
    setFailedSubjectUri(null);
    setRemoteSubjectUrl(undefined);
    setSubjectMeta({
      bytes: metaInfo.bytes > 0 ? metaInfo.bytes : asset.fileSize,
      mimeType: metaInfo.mimeType,
    });
    setPhotoSheetOpen(false);
    setPreviewTarget(null);
  };

  const handlePickSubjectFromAlbum = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (res.canceled) return;
      if (res.assets[0]) {
        await applySubjectAsset(res.assets[0]);
        return;
      }
    } catch {
      // Fallback handled below
    }
    if (dataMode === 'live') {
      showToast('请在相册选取本人正面照片', 'info');
      return;
    }
    setSubjectUri(MEDIA_ASSETS.starmiroModelBase as number);
    setRemoteSubjectUrl(undefined);
    setSubjectMeta(undefined);
    setPhotoSheetOpen(false);
  };

  const handleTakeSubjectPhoto = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.granted) {
        const res = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.9,
        });
        if (!res.canceled && res.assets[0]) {
          await applySubjectAsset(res.assets[0]);
          return;
        }
      }
    } catch {
      // Simulator fallback below
    }
    if (dataMode === 'live') {
      showToast('相机不可用，请从相册选取照片', 'error');
      return;
    }
    setSubjectUri(MEDIA_ASSETS.starmiroModelBase as number);
    setRemoteSubjectUrl(undefined);
    setSubjectMeta(undefined);
    setPhotoSheetOpen(false);
  };

  const commitCustomUpload = (
    slot: StylingRefSlot,
    upload: NonNullable<StylingCustomUploadMap[StylingRefSlot]>,
  ) => {
    markDraftEdited();
    void Haptics.selectionAsync().catch(() => undefined);
    setImportedCustomUploads((prev) => ({ ...prev, [slot]: upload }));
    const nextDraft = applyCustomUploadToDraft({
      catId: slot,
      slot,
      upload,
      prevSelection: selection,
      prevReferences: references,
      prevCustomUploads: customUploads,
    });
    setSelection(nextDraft.selection);
    setReferences(nextDraft.references);
    setCustomUploads(nextDraft.customUploads);
    setSelectedPresetId(undefined);
    setPreviewTarget((prev) =>
      prev?.isCustomUpload && prev.slot === slot
        ? { ...prev, itemId: String(upload.uri), imageSource: upload.uri }
        : null,
    );
    requestAnimationFrame(() => {
      cardsRailFlatListRef.current?.scrollToOffset({ offset: 0, animated: true });
      cardsRailScrollRef.current?.scrollTo({ x: 0, animated: true });
    });
  };

  const handlePickCustomReference = async (slot: StylingRefSlot) => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const metaInfo = await resolveLocalFileMeta({
        uri: asset.uri,
        knownBytes: asset.fileSize,
        knownMime: asset.mimeType,
        fallbackMime: 'image/jpeg',
      });
      if (metaInfo.bytes > 0) {
        const check = validateImageCandidate(metaInfo);
        if (!check.ok) {
          showToast(check.reason || '参考图格式或大小不符合要求', 'error');
          return;
        }
      }
      commitCustomUpload(slot, {
        uri: asset.uri,
        bytes: metaInfo.bytes > 0 ? metaInfo.bytes : asset.fileSize,
        mimeType: metaInfo.mimeType,
      });
    } catch {
      if (dataMode === 'mock') {
        commitCustomUpload(slot, { uri: MEDIA_ASSETS.starmiroHomeKnit as number });
      }
    }
  };

  const applyPresetSelection = useCallback(async (presetId: string) => {
    const preset = STYLING_PRESETS.find((p) => p.id === presetId);
    if (!preset || (dataMode === 'live' && !approvedPresetIds?.includes(presetId))) return;
    cancelPendingPreset();
    let presetReferences = dataMode === 'mock' ? mockPresetReferenceLabels(preset.references) : {};
    if (dataMode === 'live') {
      const request = new AbortController();
      pendingPreset.current = request;
      setApplyingPresetId(presetId);
      try {
        const approvedReferences = await gatewayApi.fetchStylingPresetReferences(preset.references, {}, request.signal);
        if (pendingPreset.current !== request || useAuthStore.getState().dataMode !== 'live') return;
        presetReferences = Object.fromEntries(Object.entries(approvedReferences).map(([slot, ref]) =>
          [slot, { ...ref, sourcePresetId: presetId }],
        ));
      } catch {
        if (pendingPreset.current === request) {
          showToast('套装素材暂不可用，请重试', 'error');
          void refreshPresetEligibility();
        }
        return;
      } finally {
        if (pendingPreset.current === request) cancelPendingPreset();
      }
    }
    void Haptics.selectionAsync().catch(() => undefined);
    setSelectedPresetId(preset.id);
    setBaseRecipeId(preset.id);
    setAspectRatio(preset.aspectRatio);
    setFraming(preset.framing);
    const nextDraft = applyPresetToStylingDraft({
      preset: { ...preset, references: presetReferences },
      prevSelection: selection,
      prevReferences: references,
      prevCustomUploads: customUploads,
      locks,
    });
    setSelection(nextDraft.selection);
    setReferences(nextDraft.references);
    setCustomUploads(nextDraft.customUploads);
  }, [approvedPresetIds, cancelPendingPreset, customUploads, dataMode, locks, references, refreshPresetEligibility, selection, showToast]);

  const toggleTaxonomyOption = (
    catId: string,
    optionId: string,
    slot?: StylingRefSlot,
  ) => {
    markDraftEdited();
    void Haptics.selectionAsync().catch(() => undefined);
    setSelectedPresetId(undefined);
    const currentSelected = selection[catId]?.[0] === optionId;

    if (currentSelected) {
      const nextSelection = { ...selection };
      delete nextSelection[catId];
      setSelection(nextSelection);
      let nextReferences = references;
      if (slot) {
        nextReferences = { ...references };
        delete nextReferences[slot];
        setReferences(nextReferences);
      }
      if (!hasAnyStylingDraftSelection({ selection: nextSelection, references: nextReferences, customUploads })) {
        setBaseRecipeId(undefined);
      }
      return;
    }

    const nextDraft = applyStylingOptionToDraft({
      catId, optionId, slot, prevSelection: selection,
      prevReferences: references, prevCustomUploads: customUploads,
    });
    setSelection(nextDraft.selection);
    setReferences(nextDraft.references);
    setCustomUploads(nextDraft.customUploads);
  };

  const randomizeUnlocked = () => {
    markDraftEdited();
    void Haptics.selectionAsync().catch(() => undefined);
    setSelectedPresetId(undefined);
    setBaseRecipeId(undefined);
    const nextDraft = randomizeUnlockedStylingDraft({
      taxonomy,
      prevSelection: selection,
      prevReferences: references,
      prevCustomUploads: customUploads,
      locks,
      includeTemplateUrls: false,
    });
    setSelection(nextDraft.selection);
    setReferences(nextDraft.references);
    setCustomUploads(nextDraft.customUploads);
    setPreviewTarget(null);
  };

  const mockGalleryItems = useMemo<StylingGalleryItem[]>(() => {
    const slot = activeMenuSpec?.slot;
    if (dataMode !== 'mock' || !slot) return [];
    const cat = getMergedStylingCategory(taxonomy, slot);
    const query = galleryQuery.trim().toLowerCase();
    return (cat?.options ?? [])
      .filter((o) => {
        const zh = getStylingOptionLabel(o.id, o.label_en);
        if (slot === 'hair') {
          return matchesFemaleHairstyleQuery(getFemaleHairstyleById(o.id), zh, o.label_en, query);
        }
        return !query || zh.toLowerCase().includes(query) || o.label_en.toLowerCase().includes(query);
      })
      .map((o) => ({
        id: o.id,
        slot,
        title_zh: getStylingOptionLabel(o.id, o.label_en),
        title: o.label_en,
        mockImage: mockStylingOptionImage(slot, o.id),
      }));
  }, [activeMenuSpec?.slot, dataMode, galleryQuery, taxonomy]);

  const displayedGalleryItems: StylingGalleryItem[] = dataMode === 'mock' ? mockGalleryItems
    : publicCatalog.cards.map(({ asset, variant, title }) => ({
        id: asset.id,
        market: asset.market,
        revision: asset.revision,
        slot: activeMenuSpec?.slot ?? '',
        title,
        thumb_url: asset.imageUrl,
        default_variant: variant ?? asset.defaultVariant,
        variants: asset.variants.map((entry) => ({
          key: entry.key,
          label: entry.label,
          label_key: entry.label_key,
          modality: entry.modality,
          angle: entry.angle,
          url: entry.imageUrl,
        })),
      }));

  const handleOpenGallery = () => {
    setGalleryQuery('');
    setGallerySheetOpen(true);
  };

  const openPublicAssetPreview = (
    card: PublicStyleCard,
    slot: StylingRefSlot,
    preferredVariantKey?: string,
  ) => {
    const catId = activeMenuSpec?.id;
    if (!catId || card.asset.market !== APP_PUBLIC_ASSET_MARKET) return;
    const targetVar =
      (preferredVariantKey
        ? card.asset.variants.find((v) => v.key === preferredVariantKey)
        : undefined) ??
      (card.variant
        ? card.asset.variants.find((v) => v.key === card.variant)
        : undefined) ??
      card.asset.variants.find((v) => v.key === card.asset.defaultVariant) ??
      card.asset.variants[0];
    if (!targetVar?.imageUrl) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setPreviewTarget({
      catId,
      itemId: card.asset.id,
      title: card.title,
      imageSource: targetVar.imageUrl,
      isContain: isGarmentOrDiagramStylingSlot(catId),
      isGalleryTemplate: true,
      revision: card.asset.revision,
      market: card.asset.market,
      slot,
      refUrl: targetVar.imageUrl,
      variants: card.asset.variants.map((v) => ({
        key: v.key,
        label: getGalleryVariantLabel(v),
        url: v.imageUrl,
      })),
      activeVariantKey: targetVar.key,
    });
  };

  const handlePickRetouchReference = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const metaInfo = await resolveLocalFileMeta({
        uri: asset.uri,
        knownBytes: asset.fileSize,
        knownMime: asset.mimeType,
        fallbackMime: 'image/jpeg',
      });
      if (metaInfo.bytes > 0) {
        const check = validateImageCandidate(metaInfo);
        if (!check.ok) {
          showToast(check.reason || '参考图格式或大小不符合要求', 'error');
          return;
        }
      }
      setRetouchReference({
        uri: asset.uri,
        bytes: metaInfo.bytes > 0 ? metaInfo.bytes : asset.fileSize,
        mimeType: metaInfo.mimeType,
      });
    } catch {
      if (dataMode === 'mock') {
        setRetouchReference({ uri: MEDIA_ASSETS.starmiroGalaVelvet as number });
        return;
      }
      showToast('无法打开相册，请检查照片访问权限', 'error');
    }
  };

  const handleStartRetouchGenerate = async () => {
    if (submitting || isGenerating || !hasRetouchInput) return;
    Keyboard.dismiss();
    if (!subjectUri) {
      showToast('请先上传需要修图的原片', 'info');
      setPhotoSheetOpen(true);
      return;
    }
    const title = buildRetouchTaskTitle(retouchPrompt, Boolean(retouchReference));
    const navigateToWorks = () => {
      setRetouchSpecSheetOpen(false);
      setPreviewTarget(null);
      router.dismissTo('/works');
    };
    const ok = await generateStylingPreview(
      {
        source: 'retouch',
        subjectUri,
        remoteSubjectUrl,
        subjectMeta,
        tierId,
        aspectRatio,
        framing,
        selection: {},
        references: {},
        customUploadSlots:
          retouchReference && retouchRefSlot
            ? { [retouchRefSlot]: retouchReference }
            : undefined,
        prompt: retouchPrompt,
        title,
      },
      { onRetrySubmitted: navigateToWorks },
    );
    if (ok) {
      navigateToWorks();
    }
  };

  useImperativeHandle(
    props.workbenchRef,
    () => ({
      handleHeaderAction() {
        if (pendingPreset.current) {
          showToast('正在选用套装', 'info');
          return;
        }
        if (viewModeStage === 'result') {
          setStageMode('edit');
          return;
        }
        if (activeCat === STYLING_RETOUCH_CATEGORY_ID) {
          void handleStartRetouchGenerate();
          return;
        }
        if (!subjectUri) {
          setPhotoSheetOpen(true);
          return;
        }
        setConfirmSheetOpen(true);
      },
    }),
  );

  const handleStartGenerate = async () => {
    if (pendingPreset.current || presetUnavailable || submitting) return;
    if (!subjectUri) {
      setConfirmSheetOpen(false);
      setPhotoSheetOpen(true);
      return;
    }
    const activeRecipeId = selectedPresetId ?? baseRecipeId;
    const activePreset = activeRecipeId
      ? STYLING_PRESETS.find((p) => p.id === activeRecipeId)
      : undefined;
    const title = activePreset?.label ?? (activeRecipeTags[0]?.label || '定制妆造');
    const navigateToWorks = () => {
      setConfirmSheetOpen(false);
      setPreviewTarget(null);
      router.dismissTo('/works');
    };
    const ok = await generateStylingPreview(
      {
        subjectUri,
        remoteSubjectUrl,
        subjectMeta,
        tierId,
        aspectRatio,
        framing,
        selection,
        references,
        customUploadSlots: customUploads,
        presetId: selectedPresetId,
        recipePresetId: activeRecipeId,
        prompt,
        title,
      },
      { onRetrySubmitted: navigateToWorks },
    );
    if (ok) {
      navigateToWorks();
    }
  };

  const handleSaveLook = () => {
    if (!activeResultEntry || isResultBusy) return;
    const saved = commitStylingLook({
      entryId: activeResultEntry.id,
      name: activeResultEntry.title,
      kind: 'self',
      setAsDefault: true,
    });
    if (saved) {
      router.replace('/identities');
    }
  };

  const handleRemakeFromLook = () => {
    if (!activeResultEntry || isResultBusy) return;
    const saved = commitStylingLook({
      entryId: activeResultEntry.id,
      name: activeResultEntry.title,
      kind: 'self',
      setAsDefault: true,
    });
    if (saved) {
      prepareRemake({ identityId: saved.id });
      router.push('/remake');
    }
  };

  const handleConfirmMultiview = async () => {
    if (!activeResultEntry || multiviewInFlightRef.current || submitting) return;
    multiviewInFlightRef.current = true;
    setMultiviewSubmitting(true);
    const navigateToWorks = () => {
      setMultiviewSheetOpen(false);
      router.dismissTo('/works');
    };
    try {
      const ok = await generateMultiviewFromStylingResult(activeResultEntry, {
        onRetrySubmitted: navigateToWorks,
      });
      if (ok) {
        navigateToWorks();
      }
    } finally {
      multiviewInFlightRef.current = false;
      setMultiviewSubmitting(false);
    }
  };

  const isPreviewSelected = useMemo(
    () =>
      isStylingPreviewSelected({
        previewTarget,
        selectedPresetId,
        selection,
        references,
        customUploads,
      }),
    [customUploads, previewTarget, references, selectedPresetId, selection],
  );
  const isApplyingPreview = previewTarget?.catId === 'preset' && previewTarget.itemId === applyingPresetId;
  const isSubjectImageFailed = subjectUri !== null && failedSubjectUri === subjectUri;
  const activeCatLocked = Boolean(activeCat && locks[activeCat]);
  const hasCustomSlotUpload = Boolean(activeSlot && customUploads[activeSlot]);
  const activeImportedUpload = activeSlot ? importedCustomUploads[activeSlot] : undefined;
  const railMode = resolveLiveStylingRailMode({
    activeCat: activeMenuSpec?.id ?? '',
    dataMode,
    slotSupported: activeSlotSupported,
    catalogLoading: railCatalog.loading,
    catalogError: railCatalog.error,
    catalogCardCount: railCatalog.cards.length,
    hasTaxonomyOptions: (activeCategoryData?.options.length ?? 0) > 0,
  });
  const canClearActiveCat = activeMenuSpec
    ? hasStylingCategorySelection({
        catId: activeMenuSpec.id,
        slot: activeMenuSpec.slot,
        subCategoryId: activeMenuSpec.subCategoryId,
        selectedPresetId,
        baseRecipeId,
        applyingPresetId,
        selection,
        references,
        customUploads,
      }) || Boolean(activeSlot && importedCustomUploads[activeSlot])
    : false;

  const handleClearActiveCategory = () => {
    if (!activeMenuSpec || !canClearActiveCat) return;
    markDraftEdited();
    void Haptics.selectionAsync().catch(() => undefined);
    const nextDraft = clearStylingCategoryDraft({
      catId: activeMenuSpec.id,
      slot: activeMenuSpec.slot,
      subCategoryId: activeMenuSpec.subCategoryId,
      prevSelection: selection,
      prevReferences: references,
      prevCustomUploads: customUploads,
      locks,
      prevSelectedPresetId: selectedPresetId,
      prevBaseRecipeId: baseRecipeId,
    });
    setSelection(nextDraft.selection);
    setReferences(nextDraft.references);
    setCustomUploads(nextDraft.customUploads);
    setSelectedPresetId(nextDraft.selectedPresetId);
    setBaseRecipeId(nextDraft.baseRecipeId);
    if (activeMenuSpec.id === 'preset') {
      setImportedCustomUploads((prev) => {
        const next: StylingCustomUploadMap = {};
        for (const s of Object.keys(prev) as StylingRefSlot[]) {
          if (locks[s] && prev[s]) next[s] = prev[s];
        }
        return next;
      });
    } else if (activeMenuSpec.slot) {
      const targetSlot = activeMenuSpec.slot;
      setImportedCustomUploads((prev) => {
        if (!prev[targetSlot]) return prev;
        const next = { ...prev };
        delete next[targetSlot];
        return next;
      });
    }
    if (previewTarget?.catId === activeMenuSpec.id) {
      setPreviewTarget(null);
    }
  };
  const stageDisplayMode = resolveStylingStageDisplayMode({
    viewModeStage,
    hasResultEntry: Boolean(activeResultEntry),
    hasSubject: Boolean(subjectUri),
    hasPreviewTarget: Boolean(previewTarget),
  });

  const handleSubjectImageLoad = () => {
    if (subjectUri !== null && failedSubjectUri === subjectUri) {
      setFailedSubjectUri(null);
    }
  };

  const handleSubjectImageError = () => {
    if (subjectUri !== null) {
      setFailedSubjectUri(subjectUri);
    }
  };

  const customUploadRailCard =
    activeMenuSpec && activeSlot && activeSlotSupported && activeImportedUpload
      ? (() => {
          const picked =
            Boolean(customUploads[activeSlot]) &&
            customUploads[activeSlot]?.uri === activeImportedUpload.uri;
          const itemId = String(activeImportedUpload.uri);
          const previewing = Boolean(
            previewTarget?.isCustomUpload &&
              previewTarget.slot === activeSlot &&
              previewTarget.itemId === itemId,
          );
          return (
            <Pressable
              key={`custom-upload-${activeSlot}`}
              accessibilityRole="button"
              accessibilityLabel={`相册导入${activeMenuSpec.label}参考图`}
              accessibilityState={{ selected: picked }}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                setPreviewTarget({
                  catId: activeMenuSpec.id,
                  itemId,
                  title: `自选${activeMenuSpec.label}`,
                  imageSource: activeImportedUpload.uri,
                  isContain: true,
                  isCustomUpload: true,
                  slot: activeSlot,
                });
              }}
              style={styles.tplCard}
            >
              <View
                style={[
                  styles.tplThumb,
                  styles.tplThumbMedia,
                  previewing && styles.tplThumbPreview,
                  picked && styles.tplThumbPicked,
                ]}
              >
                <AmbientMediaImage
                  source={activeImportedUpload.uri}
                  accessibilityLabel=""
                  fit="ambient-contain"
                  contentPosition="center"
                  allowSlightHorizontalCover
                  blurRadius={10}
                />
                {picked ? (
                  <View style={styles.checkBadge}>
                    <Check size={12} color={COLORS.textOnBrand} />
                  </View>
                ) : null}
              </View>
              <Text
                style={[styles.tplName, (picked || previewing) && styles.tplNamePicked]}
                numberOfLines={1}
              >
                相册导入
              </Text>
            </Pressable>
          );
        })()
      : null;

  const renderRetouchComposer = () => (
    <RetouchComposer
      prompt={retouchPrompt}
      onChangePrompt={setRetouchPrompt}
      reference={retouchReference}
      referenceSupported={Boolean(retouchRefSlot)}
      onPickReference={() => void handlePickRetouchReference()}
      onRemoveReference={() => setRetouchReference(null)}
      suggestions={RETOUCH_PROMPT_SUGGESTIONS}
      chipsLayout={retouchChipsLayout}
      onSelectSuggestion={(suggestionId) =>
        setRetouchPrompt((prev) => applyRetouchPromptSuggestion(prev, suggestionId))
      }
      specResolution={activeTierSpec.resolution}
      specAspectRatio={aspectRatio}
      quotedCreditsLabel={formatCredits(quotedCredits)}
      onOpenSpecSheet={() => {
        Keyboard.dismiss();
        setRetouchSpecSheetOpen(true);
      }}
      canSubmit={hasRetouchInput && !isGenerating}
      submitting={submitting || isGenerating}
      onSubmit={() => void handleStartRetouchGenerate()}
    />
  );

  const renderSpecSelectors = () => (
    <>
      <View style={styles.sheetSection}>
        <Text style={styles.sheetFieldLabel}>出图档位</Text>
        <SegmentedTrack<StylingGenerationTierId>
          value={tierId}
          onChange={(value) => {
            markDraftEdited();
            setTierId(value);
          }}
          options={[
            { value: 'fast', label: '快速 1K' },
            { value: 'natural', label: '写实 2K' },
            { value: 'studio', label: '精修 2K' },
          ]}
        />
      </View>

      <View style={styles.sheetSection}>
        <Text style={styles.sheetFieldLabel}>画幅比例</Text>
        <SegmentedTrack<IdentityAspectRatio>
          value={aspectRatio}
          onChange={(value) => {
            markDraftEdited();
            setAspectRatio(value);
          }}
          options={STYLING_ASPECT_RATIOS.map((r) => ({ value: r.value, label: r.label }))}
        />
      </View>

      <View style={styles.sheetSection}>
        <Text style={styles.sheetFieldLabel}>构图景别</Text>
        <SegmentedTrack<IdentityFraming>
          value={framing}
          onChange={(value) => {
            markDraftEdited();
            setFraming(value);
          }}
          options={STYLING_FRAMINGS.map((f) => ({ value: f.value, label: f.label }))}
        />
      </View>
    </>
  );

  return (
    <View style={styles.root}>
      {/* Main Preview Stage */}
      <View
        style={[
          styles.stageArea,
          stageDisplayMode === 'result' && compareMode === 'split' && styles.stageAreaSplit,
        ]}
      >
        {/* Top Protagonist Stage */}
        <View
          onLayout={(event) => setStageHeight(Math.round(event.nativeEvent.layout.height))}
          style={[
            styles.stageBox,
            viewModeStage === 'result' && styles.stageBoxTall,
            stageDisplayMode === 'result' && compareMode === 'split' && styles.stageBoxSplit,
          ]}
        >
          {stageDisplayMode === 'result' && activeResultEntry ? (
            <BeforeAfterCompare
              beforeSource={activeResultEntry.subjectUri}
              afterSource={activeResultEntry.imageUri}
              mode={compareMode}
              beforeLabel="原片"
              afterLabel={activeResultEntry.title}
              onSelectMode={setCompareMode}
            />
          ) : stageDisplayMode === 'preview' && previewTarget ? (
            <View style={StyleSheet.absoluteFill}>
              <AmbientMediaImage
                source={
                  (previewTarget.variants && previewTarget.activeVariantKey
                    ? resolveStylingPreviewSource(
                        previewTarget.variants.find((v) => v.key === previewTarget.activeVariantKey)
                          ?.url ?? previewTarget.imageSource,
                        apiBaseUrl,
                      )
                    : undefined) ?? previewTarget.imageSource
                }
                accessibilityLabel={previewTarget.title}
                recyclingKey={`${previewTarget.catId}:${previewTarget.itemId}:${previewTarget.activeVariantKey ?? ''}`}
                priority="high"
                fit={previewTarget.isContain ? 'ambient-contain' : 'cover'}
                contentPosition={previewTarget.isContain ? 'center' : 'top'}
                allowSlightHorizontalCover={previewTarget.isContain}
                blurRadius={16}
              />
              <View style={styles.stageTopBar}>
                {subjectUri ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="返回素颜原片"
                    onPress={() => setPreviewTarget(null)}
                    style={({ pressed }) => [styles.pipButton, pressed && styles.pipButtonPressed]}
                  >
                    <View style={styles.pipMediaFrame}>
                      {isSubjectImageFailed ? (
                        <View style={styles.pipFallbackBox}>
                          <User size={22} color={COLORS.textMuted} />
                        </View>
                      ) : (
                        <Image
                          source={subjectUri}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          contentPosition="top"
                          onLoad={handleSubjectImageLoad}
                          onError={handleSubjectImageError}
                        />
                      )}
                      <View pointerEvents="none" style={styles.pipLabelScrim}>
                        <GradientScrim
                          stops={[
                            { offset: '0%', color: COLORS.bgApp, opacity: 0 },
                            { offset: '55%', color: COLORS.bgApp, opacity: 0.34 },
                            { offset: '100%', color: COLORS.bgApp, opacity: 0.68 },
                          ]}
                        />
                        <Text style={styles.pipLabelText}>原片</Text>
                      </View>
                      <View pointerEvents="none" style={styles.pipInsetBorder} />
                    </View>
                  </Pressable>
                ) : previewTarget.catId === 'preset' ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setPhotoSheetOpen(true)}
                    style={styles.glassPill}
                  >
                    <Upload size={14} color={COLORS.textPrimary} />
                    <Text style={styles.glassPillText}>上传原片</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="关闭预览"
                    onPress={() => setPreviewTarget(null)}
                    style={styles.previewClose}
                  >
                    <X size={21} color={COLORS.textPrimary} />
                  </Pressable>
                )}
                {previewTarget.variants && previewTarget.variants.length > 1 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.variantScroll}
                    contentContainerStyle={styles.variantRow}
                  >
                    {previewTarget.variants.map((v) => {
                      const active = previewTarget.activeVariantKey === v.key;
                      return (
                        <Pressable
                          key={v.key}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() =>
                            setPreviewTarget((prev) =>
                              prev ? { ...prev, activeVariantKey: v.key } : null,
                            )
                          }
                          style={[styles.variantPill, active && styles.variantPillActive]}
                        >
                          <Text style={[styles.variantText, active && styles.variantTextActive]}>
                            {v.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : previewTarget.catId === 'preset' && subjectUri ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={randomizeUnlocked}
                    style={styles.glassPill}
                  >
                    <Shuffle size={14} color={COLORS.textPrimary} />
                    <Text style={styles.glassPillText}>随机搭配</Text>
                  </Pressable>
                ) : null}
              </View>
              {previewTarget.catId === 'preset' && isPreviewSelected ? (
                activeRecipeTags.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.recipeOverlay}
                    contentContainerStyle={styles.recipeOverlayContent}
                  >
                    {activeRecipeTags.map((tag) => (
                      <Pressable
                        key={tag.catId}
                        accessibilityRole="button"
                        onPress={() => {
                          setActiveCat(tag.catId);
                          setPreviewTarget(null);
                        }}
                        style={[styles.recipeChip, tag.locked && styles.recipeChipLocked]}
                      >
                        {tag.locked ? <Lock size={12} color={COLORS.brandRose} /> : null}
                        <Text style={styles.recipeChipText}>{tag.label}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : null
              ) : (
                <View style={styles.previewFooter}>
                  <Text style={styles.previewTitle} numberOfLines={1}>
                    {previewTarget.title}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isApplyingPreview ? '正在选用套装' : undefined}
                    accessibilityState={{ selected: isPreviewSelected, busy: isApplyingPreview, disabled: isApplyingPreview }}
                    disabled={isApplyingPreview}
                    onPress={() => {
                      if (previewTarget.catId === 'preset') {
                        markDraftEdited();
                        void applyPresetSelection(previewTarget.itemId);
                      } else if (previewTarget.market === APP_PUBLIC_ASSET_MARKET && previewTarget.slot) {
                        const slot = previewTarget.slot;
                        if (isPreviewSelected) {
                          markDraftEdited();
                          void Haptics.selectionAsync().catch(() => undefined);
                          setSelectedPresetId(undefined);
                          const nextReferences = { ...references };
                          delete nextReferences[slot];
                          setReferences(nextReferences);
                          if (!hasAnyStylingDraftSelection({ selection, references: nextReferences, customUploads })) {
                            setBaseRecipeId(undefined);
                          }
                          return;
                        }
                        const activeVar = previewTarget.variants?.find(
                          (v) => v.key === previewTarget.activeVariantKey,
                        );
                        const nextUrl = activeVar?.url ?? previewTarget.refUrl;
                        if (!nextUrl) return;
                        markDraftEdited();
                        void Haptics.selectionAsync().catch(() => undefined);
                        setSelectedPresetId(undefined);
                        const nextDraft = applyGalleryTemplateToDraft({
                          catId: previewTarget.catId,
                          slot,
                          templateId: previewTarget.itemId,
                          market: previewTarget.market,
                          revision: previewTarget.revision,
                          variantKey: activeVar?.key ?? previewTarget.activeVariantKey,
                          url: nextUrl,
                          title: previewTarget.title,
                          prevSelection: selection,
                          prevReferences: references,
                          prevCustomUploads: customUploads,
                        });
                        setSelection(nextDraft.selection);
                        setReferences(nextDraft.references);
                        setCustomUploads(nextDraft.customUploads);
                      } else if (previewTarget.isCustomUpload && previewTarget.slot) {
                        const slot = previewTarget.slot;
                        if (isPreviewSelected) {
                          markDraftEdited();
                          void Haptics.selectionAsync().catch(() => undefined);
                          setSelectedPresetId(undefined);
                          const nextCustomUploads = { ...customUploads };
                          delete nextCustomUploads[slot];
                          setCustomUploads(nextCustomUploads);
                          if (!hasAnyStylingDraftSelection({ selection, references, customUploads: nextCustomUploads })) {
                            setBaseRecipeId(undefined);
                          }
                          return;
                        }
                        const imported = importedCustomUploads[slot];
                        if (!imported) return;
                        markDraftEdited();
                        void Haptics.selectionAsync().catch(() => undefined);
                        setSelectedPresetId(undefined);
                        const nextDraft = applyCustomUploadToDraft({
                          catId: previewTarget.catId,
                          slot,
                          upload: imported,
                          prevSelection: selection,
                          prevReferences: references,
                          prevCustomUploads: customUploads,
                        });
                        setSelection(nextDraft.selection);
                        setReferences(nextDraft.references);
                        setCustomUploads(nextDraft.customUploads);
                      } else if (dataMode === 'mock' || !previewTarget.isGalleryTemplate) {
                        toggleTaxonomyOption(previewTarget.catId, previewTarget.itemId, previewTarget.slot);
                      }
                    }}
                    style={[styles.pickBtn, isPreviewSelected && styles.pickBtnSelected]}
                  >
                    {isApplyingPreview ? <ActivityIndicator size="small" color={COLORS.textOnInk} /> : (
                      <Text style={[styles.pickBtnText, isPreviewSelected && styles.pickBtnTextSelected]}>
                        {resolveStylingPreviewActionLabel({
                          catId: previewTarget.catId,
                          isSelected: isPreviewSelected,
                          isCustomUpload: previewTarget.isCustomUpload,
                        })}
                      </Text>
                    )}
                  </Pressable>
                </View>
              )}
            </View>
          ) : stageDisplayMode === 'subject' && subjectUri ? (
            <View style={StyleSheet.absoluteFill}>
              {isSubjectImageFailed ? (
                <View style={styles.emptyStage}>
                  <View style={styles.emptyIconCircle}>
                    <Camera size={24} color={COLORS.textMuted} />
                  </View>
                  <Text style={styles.emptyTitle}>原片加载失败</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setPhotoSheetOpen(true)}
                    style={styles.retryPill}
                  >
                    <RotateCcw size={14} color={COLORS.textPrimary} />
                    <Text style={styles.retryPillText}>重新选取</Text>
                  </Pressable>
                </View>
              ) : (
                <Image
                  source={subjectUri}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition="top"
                  onLoad={handleSubjectImageLoad}
                  onError={handleSubjectImageError}
                />
              )}
              <View style={styles.stageTopBar}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPhotoSheetOpen(true)}
                  style={styles.glassPill}
                >
                  <Upload size={14} color={COLORS.textPrimary} />
                  <Text style={styles.glassPillText}>换原片</Text>
                </Pressable>
                {!isRetouchMode ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={randomizeUnlocked}
                    style={styles.glassPill}
                  >
                    <Shuffle size={14} color={COLORS.textPrimary} />
                    <Text style={styles.glassPillText}>随机搭配</Text>
                  </Pressable>
                ) : null}
              </View>
              {isRetouchMode && !isSubjectImageFailed ? (
                <View pointerEvents="box-none" style={styles.retouchOverlay}>
                  {keyboardVisible ? (
                    <Pressable
                      accessible={false}
                      onPress={Keyboard.dismiss}
                      style={styles.retouchDismissBackdrop}
                    />
                  ) : null}
                  {renderRetouchComposer()}
                </View>
              ) : activeRecipeTags.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.recipeOverlay}
                  contentContainerStyle={styles.recipeOverlayContent}
                >
                  {activeRecipeTags.map((tag) => (
                    <Pressable
                      key={tag.catId}
                      accessibilityRole="button"
                      onPress={() => {
                        setActiveCat(tag.catId);
                        setPreviewTarget(null);
                      }}
                      style={[styles.recipeChip, tag.locked && styles.recipeChipLocked]}
                    >
                      {tag.locked ? <Lock size={12} color={COLORS.brandRose} /> : null}
                      <Text style={styles.recipeChipText}>{tag.label}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
            </View>
          ) : isRetouchMode ? (
            <View style={styles.emptyRetouchWrap}>
              <ScrollView
                style={styles.emptyStageScroll}
                contentContainerStyle={styles.emptyStageCompact}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}
              >
                <Pressable
                  accessible={false}
                  disabled={!keyboardVisible}
                  onPress={Keyboard.dismiss}
                  style={styles.emptyStagePress}
                >
                  <View style={styles.emptyIconCircle}>
                    <Camera size={24} color={COLORS.brandRose} />
                  </View>
                  <Text style={styles.emptyTitle}>上传素颜原片</Text>
                  <View style={styles.emptyBtnsRow}>
                    <InkButton
                      label="从相册选"
                      onPress={() => void handlePickSubjectFromAlbum()}
                      style={{ flex: 1 }}
                    />
                    <InkButton
                      label="立即拍照"
                      variant="secondary"
                      onPress={() => void handleTakeSubjectPhoto()}
                      style={{ flex: 1 }}
                    />
                  </View>
                  {dataMode === 'mock' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setSubjectUri(MEDIA_ASSETS.starmiroModelBase as number)}
                      style={styles.sampleTextBtn}
                    >
                      <Text style={styles.sampleTextLabel}>加载示例原片</Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              </ScrollView>
              {renderRetouchComposer()}
            </View>
          ) : (
            <View style={styles.emptyStageFill}>
              <View style={styles.emptyStage}>
                <View style={styles.emptyIconCircle}>
                  <Camera size={24} color={COLORS.brandRose} />
                </View>
                <Text style={styles.emptyTitle}>上传素颜原片</Text>
                <View style={styles.emptyBtnsRow}>
                  <InkButton
                    label="从相册选"
                    onPress={() => void handlePickSubjectFromAlbum()}
                    style={{ flex: 1 }}
                  />
                  <InkButton
                    label="立即拍照"
                    variant="secondary"
                    onPress={() => void handleTakeSubjectPhoto()}
                    style={{ flex: 1 }}
                  />
                </View>
                {dataMode === 'mock' ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSubjectUri(MEDIA_ASSETS.starmiroModelBase as number)}
                    style={styles.sampleTextBtn}
                  >
                    <Text style={styles.sampleTextLabel}>加载示例原片</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          )}

          {isGenerating ? (
            <View style={styles.generatingOverlay}>
              <ActivityIndicator size="small" color={COLORS.brandRose} />
              <Text style={styles.generatingTitle}>
                {stylingGeneration?.status === 'uploading'
                  ? '上传原片中'
                  : `生成造型中 ${stylingGeneration?.progress ?? 24}%`}
              </Text>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.max(12, stylingGeneration?.progress ?? 12)}%` },
                  ]}
                />
              </View>
            </View>
          ) : stylingGeneration?.status === 'failed' ? (
            <View style={styles.generatingOverlay}>
              <AlertCircle size={22} color={COLORS.error} />
              <Text style={styles.errorText} numberOfLines={2}>
                {stylingGeneration.error || '生成未完成'}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setConfirmSheetOpen(true)}
                style={styles.retryPill}
              >
                <RotateCcw size={14} color={COLORS.textPrimary} />
                <Text style={styles.retryPillText}>重试</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>

      {/* Unified Bottom Dock (Filter Tray + Category Toolbar) */}
      {!(isRetouchMode && keyboardVisible) ? (
        <View style={[styles.bottomDock, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {viewModeStage === 'result' ? (
          <>
            <View style={styles.resultControls}>
              <SegmentedTrack<CompareDisplayMode>
                value={compareMode}
                onChange={setCompareMode}
                style={styles.resultCompareTrack}
                options={[
                  { value: 'before', label: '看原片' },
                  { value: 'split', label: '左右对比' },
                  { value: 'after', label: '看成片' },
                ]}
              />
              {stylingHistory.length > 1 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.historyRow}
                >
                  {stylingHistory.map((item) => {
                    const active = item.id === activeResultEntry?.id;
                    return (
                      <Pressable
                        key={item.id}
                        accessibilityRole="button"
                        onPress={() => setSelectedHistoryId(item.id)}
                        style={styles.historyCard}
                      >
                        <View style={[styles.historyThumbWrap, active && styles.historyThumbActive]}>
                          <Image
                            source={item.imageUri}
                            style={StyleSheet.absoluteFill}
                            contentFit="cover"
                            contentPosition="top"
                          />
                        </View>
                        <Text style={styles.historyLabel} numberOfLines={1}>
                          {item.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>
            <View style={styles.resultFooter}>
              <InkButton
                label="存为形象"
                disabled={isResultBusy}
                onPress={handleSaveLook}
              />
              <View style={styles.resultSubRow}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isResultBusy}
                  onPress={() => setMultiviewSheetOpen(true)}
                  style={styles.secFooterBtn}
                >
                  <Text style={styles.secFooterText}>转三视图</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={isResultBusy}
                  onPress={handleRemakeFromLook}
                  style={styles.secFooterBtn}
                >
                  <Text style={styles.secFooterText}>去复刻</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={isResultBusy}
                  onPress={() => setStageMode('edit')}
                  style={styles.secFooterBtn}
                >
                  <Text style={styles.secFooterText}>微调重出</Text>
                </Pressable>
              </View>
            </View>
          </>
        ) : (
          <>
            {activeCat !== null &&
            activeMenuSpec !== null &&
            activeMenuSpec.id !== STYLING_RETOUCH_CATEGORY_ID ? (
              <>
                <View style={styles.templateTray}>
                  <View
                    style={[
                      styles.panelHead,
                      activeMenuSpec.id === 'preset' &&
                        presetCategories.length >= 2 &&
                        styles.panelHeadFlushRight,
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`清除${activeMenuSpec.label}`}
                      accessibilityState={{ disabled: !canClearActiveCat }}
                      disabled={!canClearActiveCat}
                      hitSlop={4}
                      onPress={handleClearActiveCategory}
                      style={({ pressed }) => [
                        styles.clearCatBtn,
                        !canClearActiveCat && styles.clearCatBtnDisabled,
                        pressed && canClearActiveCat && styles.miniToolBtnPressed,
                      ]}
                    >
                      <RotateCcw
                        size={14}
                        color={canClearActiveCat ? COLORS.textPrimary : COLORS.textSecondary}
                      />
                      <Text
                        style={[
                          styles.clearCatBtnText,
                          !canClearActiveCat && styles.clearCatBtnTextDisabled,
                        ]}
                      >
                        清除
                      </Text>
                    </Pressable>

                    {activeMenuSpec.id === 'preset' && presetCategories.length >= 2 ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.presetFilterScroll}
                        contentContainerStyle={styles.presetFilterContent}
                      >
                        {presetCategories.map((cat) => {
                          const picked = effectiveCategoryFilter === cat.id;
                          return (
                            <Pressable
                              key={cat.id}
                              accessibilityRole="button"
                              accessibilityState={{ selected: picked }}
                              onPress={() => {
                                void Haptics.selectionAsync().catch(() => undefined);
                                setPresetCategoryFilter(cat.id);
                              }}
                              style={[styles.subChip, picked && styles.subChipActive]}
                            >
                              <Text style={[styles.subChipText, picked && styles.subChipTextActive]}>
                                {cat.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    ) : (
                      <View style={styles.panelTools}>
                        {activeMenuSpec.id !== 'preset' ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={activeCatLocked ? '解除锁定' : '锁定当前项'}
                            accessibilityState={{ selected: activeCatLocked }}
                            hitSlop={4}
                            onPress={() => {
                              markDraftEdited();
                              const targetCatId = activeMenuSpec.id;
                              setLocks((prev) => ({ ...prev, [targetCatId]: !prev[targetCatId] }));
                            }}
                            style={({ pressed }) => [
                              styles.miniToolBtn,
                              activeCatLocked && styles.miniToolBtnOn,
                              pressed && styles.miniToolBtnPressed,
                            ]}
                          >
                            {activeCatLocked ? (
                              <Lock size={16} color={COLORS.brandRose} />
                            ) : (
                              <Unlock size={16} color={COLORS.textSecondary} />
                            )}
                          </Pressable>
                        ) : null}
                        {activeSlot && activeSlotSupported ? (
                          <>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={hasCustomSlotUpload ? '重新导入自传图' : '自传图'}
                              accessibilityState={{ selected: hasCustomSlotUpload }}
                              hitSlop={4}
                              onPress={() => void handlePickCustomReference(activeSlot)}
                              style={({ pressed }) => [
                                styles.miniToolBtn,
                                hasCustomSlotUpload && styles.miniToolBtnOn,
                                pressed && styles.miniToolBtnPressed,
                              ]}
                            >
                              <Upload
                                size={16}
                                color={hasCustomSlotUpload ? COLORS.brandRose : COLORS.textSecondary}
                              />
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="打开全库"
                              hitSlop={4}
                              onPress={handleOpenGallery}
                              style={({ pressed }) => [
                                styles.miniToolBtn,
                                pressed && styles.miniToolBtnPressed,
                              ]}
                            >
                              <Search size={16} color={COLORS.textSecondary} />
                            </Pressable>
                          </>
                        ) : null}
                      </View>
                    )}
                  </View>

                  {activeSubCategoryData ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.subStrip}
                    >
                      {activeSubCategoryData.options.map((opt) => {
                        const picked = selection[activeSubCategoryData.id]?.[0] === opt.id;
                        return (
                          <Pressable
                            key={opt.id}
                            accessibilityRole="button"
                            onPress={() => toggleTaxonomyOption(activeSubCategoryData.id, opt.id)}
                            style={[styles.subChip, picked && styles.subChipActive]}
                          >
                            {opt.swatch ? (
                              <View style={[styles.swatchDot, { backgroundColor: opt.swatch }]} />
                            ) : null}
                            <Text style={[styles.subChipText, picked && styles.subChipTextActive]}>
                              {getStylingOptionLabel(opt.id, opt.label_en)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : null}

                  {railMode === 'public_catalog_error' && !customUploadRailCard ? (
                    <View style={styles.railStateBox}>
                      <Text style={styles.galleryHint}>素材加载失败</Text>
                      <Pressable
                        accessibilityRole="button"
                        onPress={railCatalog.refresh}
                        style={styles.retryPill}
                      >
                        <RotateCcw size={14} color={COLORS.textPrimary} />
                        <Text style={styles.retryPillText}>重试</Text>
                      </Pressable>
                    </View>
                  ) : railMode === 'public_catalog_cards' &&
                    railCatalog.cards.length === 0 &&
                    !customUploadRailCard ? (
                    <View style={styles.railStateBox}>
                      <Text style={styles.galleryHint}>暂无公共素材</Text>
                    </View>
                  ) : railMode === 'public_catalog_cards' ? (
                    <FlatList<PublicStyleCard>
                      ref={cardsRailFlatListRef}
                      horizontal
                      data={railCatalog.cards}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.cardsRail}
                      keyExtractor={(card) => card.key}
                      initialNumToRender={8}
                      maxToRenderPerBatch={8}
                      windowSize={5}
                      onEndReached={railPagination.handleEndReached}
                      onEndReachedThreshold={0.4}
                      onLayout={railPagination.handleLayout}
                      onContentSizeChange={railPagination.handleContentSizeChange}
                      onScrollBeginDrag={railPagination.handleScrollBeginDrag}
                      ListHeaderComponent={customUploadRailCard ?? undefined}
                      ListFooterComponent={
                        <LazyLoadFooter
                          orientation="horizontal"
                          loadingMore={railCatalog.loadingMore}
                          error={railCatalog.loadMoreError}
                          onRetry={() => void railCatalog.loadMore()}
                        />
                      }
                      renderItem={({ item: card }) => {
                        const currentCatId = activeMenuSpec.id;
                        const picked = isPublicCatalogCardPicked({
                          activeRef: activeSlot ? references[activeSlot] : undefined,
                          assetId: card.asset.id,
                          revision: card.asset.revision,
                          cardVariant: card.variant,
                          defaultVariant: card.asset.defaultVariant,
                          market: card.asset.market,
                        });
                        const previewing = isPublicCatalogCardPreviewing({
                          previewTarget,
                          activeCat: currentCatId,
                          assetId: card.asset.id,
                          revision: card.asset.revision,
                          cardVariant: card.variant,
                        });
                        const imgSource = resolveStylingPreviewSource(
                          card.asset.imageUrl,
                          apiBaseUrl,
                        );
                        const isContain = isGarmentOrDiagramStylingSlot(currentCatId);

                        return (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={card.title}
                            accessibilityState={{ selected: picked }}
                            onPress={() =>
                              activeSlot &&
                              openPublicAssetPreview(
                                card,
                                activeSlot,
                                picked ? references[activeSlot]?.variant : card.variant,
                              )
                            }
                            style={styles.tplCard}
                          >
                            <View
                              style={[
                                styles.tplThumb,
                                styles.tplThumbMedia,
                                previewing && styles.tplThumbPreview,
                                picked && styles.tplThumbPicked,
                              ]}
                            >
                              {imgSource ? (
                                <AmbientMediaImage
                                  source={imgSource}
                                  accessibilityLabel=""
                                  fit={isContain ? 'ambient-contain' : 'cover'}
                                  contentPosition={isContain ? 'center' : 'top'}
                                  allowSlightHorizontalCover={isContain}
                                  blurRadius={10}
                                />
                              ) : (
                                <MediaSlotPreview emptyKind="image" />
                              )}
                              {picked ? (
                                <View style={styles.checkBadge}>
                                  <Check size={12} color={COLORS.textOnBrand} />
                                </View>
                              ) : null}
                            </View>
                            <Text
                              style={[
                                styles.tplName,
                                (picked || previewing) && styles.tplNamePicked,
                              ]}
                              numberOfLines={1}
                            >
                              {card.title}
                            </Text>
                          </Pressable>
                        );
                      }}
                    />
                  ) : (
                    <ScrollView
                      ref={cardsRailScrollRef}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.cardsRail}
                    >
                      {customUploadRailCard}
                      {railMode === 'public_catalog_error' ? (
                        <View style={styles.railErrorInline}>
                          <Text style={styles.galleryHint}>素材加载失败</Text>
                          <Pressable
                            accessibilityRole="button"
                            onPress={railCatalog.refresh}
                            style={styles.retryPill}
                          >
                            <RotateCcw size={14} color={COLORS.textPrimary} />
                            <Text style={styles.retryPillText}>重试</Text>
                          </Pressable>
                        </View>
                      ) : railMode === 'preset'
                        ? availablePresets.map((preset) => {
                            const picked = selectedPresetId === preset.id;
                            const previewing =
                              previewTarget?.catId === 'preset' && previewTarget.itemId === preset.id;
                            const presetAsset = MEDIA_ASSETS[preset.previewAssetKey] as number;
                            return (
                              <Pressable
                                key={preset.id}
                                accessibilityRole="button"
                                onPress={() => {
                                  if (dataMode === 'mock' && !subjectUri) {
                                    void applyPresetSelection(preset.id);
                                  }
                                  setPreviewTarget(buildPresetPreviewTarget(preset.id));
                                }}
                                style={styles.tplCard}
                              >
                                <View
                                  style={[
                                    styles.tplThumb,
                                    previewing && styles.tplThumbPreview,
                                    picked && styles.tplThumbPicked,
                                  ]}
                                >
                                  <Image
                                    source={presetAsset}
                                    accessibilityLabel=""
                                    style={StyleSheet.absoluteFill}
                                    contentFit="cover"
                                    contentPosition="top"
                                  />
                                  {picked ? (
                                    <View style={styles.checkBadge}>
                                      <Check size={12} color={COLORS.textOnBrand} />
                                    </View>
                                  ) : null}
                                </View>
                                <Text
                                  style={[styles.tplName, picked && styles.tplNamePicked]}
                                  numberOfLines={1}
                                >
                                  {preset.label}
                                </Text>
                              </Pressable>
                            );
                          })
                        : railMode === 'public_catalog_loading'
                          ? [0, 1, 2, 3].map((idx) => (
                              <View key={`rail-skeleton-${idx}`} style={styles.tplCard}>
                                <View style={[styles.tplThumb, styles.tplThumbMedia]} />
                                <View style={styles.skeletonLabel} />
                              </View>
                            ))
                          : (activeCategoryData?.options ?? []).map((opt) => {
                                const currentCatId = activeMenuSpec.id;
                                const picked = selection[currentCatId]?.[0] === opt.id;
                                const previewing =
                                  previewTarget?.catId === currentCatId && previewTarget.itemId === opt.id;
                                const label = getStylingOptionLabel(opt.id, opt.label_en);
                                const builtInImage = resolveBuiltInOptionImage(currentCatId, opt.id);
                                const optionImage =
                                  builtInImage ??
                                  (dataMode === 'mock' ? mockStylingOptionImage(currentCatId, opt.id) : undefined);
                                const isBodyTypeDiagram = currentCatId === 'body_type';
                                const isContain = isGarmentOrDiagramStylingSlot(currentCatId);

                                if (dataMode === 'live' && !optionImage && !opt.swatch) {
                                  return (
                                    <Pressable
                                      key={opt.id}
                                      accessibilityRole="button"
                                      accessibilityLabel={label}
                                      accessibilityState={{ selected: picked }}
                                      onPress={() => toggleTaxonomyOption(currentCatId, opt.id, activeMenuSpec.slot)}
                                      style={[styles.subChip, styles.quickTextChip, picked && styles.subChipActive]}
                                    >
                                      <Text style={[styles.subChipText, picked && styles.subChipTextActive]}>{label}</Text>
                                    </Pressable>
                                  );
                                }

                                return (
                                  <Pressable
                                    key={opt.id}
                                    accessibilityRole="button"
                                    accessibilityLabel={label}
                                    accessibilityState={{ selected: picked }}
                                    onPress={() => {
                                      if (optionImage) {
                                        void Haptics.selectionAsync().catch(() => undefined);
                                        setPreviewTarget({
                                          catId: currentCatId,
                                          itemId: opt.id,
                                          title: label,
                                          imageSource: optionImage,
                                          isContain,
                                          slot: activeMenuSpec.slot,
                                        });
                                      } else {
                                        toggleTaxonomyOption(currentCatId, opt.id, activeMenuSpec.slot);
                                      }
                                    }}
                                    style={styles.tplCard}
                                  >
                                    <View
                                      style={[
                                        styles.tplThumb,
                                        optionImage ? styles.tplThumbMedia : null,
                                        previewing && styles.tplThumbPreview,
                                        picked && styles.tplThumbPicked,
                                      ]}
                                    >
                                      {optionImage ? (
                                        <AmbientMediaImage
                                          source={optionImage}
                                          accessibilityLabel=""
                                          recyclingKey={`${currentCatId}:${opt.id}`}
                                          fit={isBodyTypeDiagram ? 'cover' : isContain ? 'ambient-contain' : 'cover'}
                                          contentPosition={isBodyTypeDiagram || isContain ? 'center' : 'top'}
                                          allowSlightHorizontalCover={!isBodyTypeDiagram && isContain}
                                          loadingPlaceholder={isBodyTypeDiagram ? 'none' : undefined}
                                          blurRadius={8}
                                        />
                                      ) : (
                                        <View style={[styles.swatchCardFill, { backgroundColor: opt.swatch ?? COLORS.surfaceSoft }]} />
                                      )}
                                      {picked ? (
                                        <View style={styles.checkBadge}>
                                          <Check size={12} color={COLORS.textOnBrand} />
                                        </View>
                                      ) : null}
                                    </View>
                                    <Text
                                      style={[styles.tplName, (picked || previewing) && styles.tplNamePicked]}
                                      numberOfLines={1}
                                    >
                                      {label}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                    </ScrollView>
                  )}
                </View>
                <View style={styles.dockHairline} />
              </>
            ) : null}

            <View style={styles.catMenuBar}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.catMenuRail}
              >
                {STYLING_MENU_CATEGORIES.map((cat) => {
                  const active = activeCat === cat.id;
                  const hasPick = hasStylingCategorySelection({
                    catId: cat.id,
                    slot: cat.slot,
                    subCategoryId: cat.subCategoryId,
                    selectedPresetId,
                    baseRecipeId,
                    applyingPresetId,
                    retouchHasDraft: hasRetouchInput,
                    selection,
                    references,
                    customUploads,
                  });
                  return (
                    <Pressable
                      key={cat.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => undefined);
                        if (activeCat === cat.id) {
                          if (cat.id === STYLING_RETOUCH_CATEGORY_ID) {
                            Keyboard.dismiss();
                          }
                          setActiveCat(null);
                          return;
                        }
                        if (cat.id !== STYLING_RETOUCH_CATEGORY_ID) {
                          Keyboard.dismiss();
                        }
                        if (cat.id === 'preset' && dataMode === 'live' && presetEligibility?.retryable) {
                          void refreshPresetEligibility({ cancelRefetch: false });
                        }
                        setActiveCat(cat.id);
                        setPreviewTarget(
                          cat.id === 'preset' ? buildPresetPreviewTarget(selectedPresetId) : null,
                        );
                      }}
                      style={[styles.catMenuItem, active && styles.catMenuItemActive]}
                    >
                      {renderCategoryIcon(cat.id, active)}
                      <Text style={[styles.catMenuLabel, active && styles.catMenuLabelActive]}>
                        {cat.label}
                      </Text>
                      {hasPick && cat.id !== 'preset' ? <View style={styles.catDot} /> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </>
        )}
      </View>
      ) : null}

      {/* Photo Source Sheet */}
      <BottomSheetModal
        visible={photoSheetOpen}
        title="素颜基准原片"
        presentation="overlay"
        onClose={() => setPhotoSheetOpen(false)}
      >
        <View style={styles.sheetGap}>
          <InkButton
            label="从相册选取"
            onPress={() => void handlePickSubjectFromAlbum()}
          />
          <InkButton
            label="立即拍照"
            variant="secondary"
            onPress={() => void handleTakeSubjectPhoto()}
          />
          {dataMode === 'mock' ? (
            <InkButton
              label="加载示例原片"
              variant="secondary"
              onPress={() => {
                setSubjectUri(MEDIA_ASSETS.starmiroModelBase as number);
                setRemoteSubjectUrl(undefined);
                setSubjectMeta(undefined);
                setPhotoSheetOpen(false);
              }}
            />
          ) : null}
          {subjectUri ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSubjectUri(null);
                setRemoteSubjectUrl(undefined);
                setSubjectMeta(undefined);
                setPhotoSheetOpen(false);
              }}
              style={styles.clearSubjectBtn}
            >
              <Text style={styles.clearSubjectText}>清除当前原片</Text>
            </Pressable>
          ) : null}
        </View>
      </BottomSheetModal>

      {/* Pre-Generate Confirm Sheet */}
      <BottomSheetModal
        visible={confirmSheetOpen}
        title="确认生成清单"
        presentation="overlay"
        onClose={() => {
          if (!submitting && !isGenerating) {
            setConfirmSheetOpen(false);
          }
        }}
        footerTop={
          !readinessCheck.ok && readinessCheck.reason ? (
            <Text style={styles.readinessHint}>{readinessCheck.reason}</Text>
          ) : undefined
        }
        footer={
          <InkButton
            label="开始生成"
            trailingIcon={<Gem size={14} color={COLORS.textOnInk} />}
            trailingLabel={formatCredits(quotedCredits)}
            loading={submitting || isGenerating}
            disabled={!readinessCheck.ok || submitting || isGenerating || Boolean(applyingPresetId)}
            onPress={() => void handleStartGenerate()}
            style={{ flex: 1 }}
          />
        }
      >
        <View style={styles.sheetGap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.confirmStrip}
          >
            {confirmThumbItems.map((item) => (
              <View key={item.key} style={styles.confirmItem}>
                <View style={styles.confirmThumb}>
                  {item.source ? (
                    <AmbientMediaImage
                      source={item.source}
                      fit={item.key === 'body_type' ? 'cover' : item.isContain ? 'ambient-contain' : 'cover'}
                      contentPosition={item.key === 'body_type' || item.isContain ? 'center' : 'top'}
                      allowSlightHorizontalCover={item.key !== 'body_type' && item.isContain}
                      loadingPlaceholder={item.key === 'body_type' ? 'none' : undefined}
                      blurRadius={8}
                    />
                  ) : (
                    <View
                      style={[
                        styles.swatchCardFill,
                        { backgroundColor: item.swatch ?? COLORS.surfaceSoft },
                      ]}
                    />
                  )}
                </View>
                <Text style={styles.confirmItemLabel} numberOfLines={1}>
                  {item.label}
                </Text>
              </View>
            ))}
          </ScrollView>

          {renderSpecSelectors()}

          <TextInput
            value={prompt}
            onChangeText={(value) => {
              markDraftEdited();
              setPrompt(value);
            }}
            placeholder="补充细节要求，如保留眼下小痣"
            placeholderTextColor={COLORS.textMuted}
            maxLength={500}
            style={styles.promptField}
          />
        </View>
      </BottomSheetModal>

      {/* AI Retouch Spec Settings Sheet */}
      <BottomSheetModal
        visible={retouchSpecSheetOpen}
        title="出图设置"
        presentation="overlay"
        onClose={() => setRetouchSpecSheetOpen(false)}
        footer={
          <InkButton
            label="完成"
            onPress={() => setRetouchSpecSheetOpen(false)}
            style={{ flex: 1 }}
          />
        }
      >
        <View style={styles.sheetGap}>{renderSpecSelectors()}</View>
      </BottomSheetModal>

      {/* Template Gallery Sheet */}
      <BottomSheetModal
        visible={gallerySheetOpen}
        title={`${activeMenuSpec?.label ?? '造型'}模板库`}
        presentation="overlay"
        scrollable={false}
        sheetSize="tall"
        onClose={() => setGallerySheetOpen(false)}
      >
        <View style={styles.gallerySheetBody}>
          <TextInput
            value={galleryQuery}
            onChangeText={setGalleryQuery}
            placeholder="搜索模板关键词"
            placeholderTextColor={COLORS.textMuted}
            style={styles.promptField}
          />
          {publicCatalog.loading ? (
            <View style={styles.galleryLoadingBox}>
              <ActivityIndicator size="small" color={COLORS.brandRose} />
            </View>
          ) : (
            <FlatList
              ref={galleryListRef}
              data={displayedGalleryItems}
              numColumns={3}
              style={styles.galleryFlatList}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              initialNumToRender={12}
              maxToRenderPerBatch={12}
              windowSize={5}
              keyExtractor={(item) => `${item.id}@${item.revision ?? ''}/${item.default_variant ?? ''}`}
              columnWrapperStyle={styles.galleryRow}
              contentContainerStyle={styles.galleryList}
              onEndReached={galleryPagination.handleEndReached}
              onEndReachedThreshold={0.4}
              onLayout={galleryPagination.handleLayout}
              onContentSizeChange={galleryPagination.handleContentSizeChange}
              onScrollBeginDrag={galleryPagination.handleScrollBeginDrag}
              ListEmptyComponent={
                dataMode === 'live' && publicCatalog.loadingMore ? (
                  <View style={styles.galleryLoadingBox}>
                    <ActivityIndicator size="small" color={COLORS.brandRose} />
                  </View>
                ) : !catalogLoadError ? (
                  <Text style={styles.galleryHint}>
                    {galleryQuery.trim() ? '没有匹配素材' : '暂无公共素材'}
                  </Text>
                ) : undefined
              }
              ListFooterComponent={dataMode === 'live' ? (
                catalogLoadError ? (
                  <View style={styles.galleryState}>
                    <Text style={styles.galleryHint}>素材加载失败</Text>
                    <InkButton label="重试" variant="secondary" onPress={publicCatalog.refresh} />
                  </View>
                ) : (
                  <LazyLoadFooter
                    loadingMore={publicCatalog.loadingMore}
                    error={publicCatalog.loadMoreError}
                    onRetry={() => void publicCatalog.loadMore()}
                  />
                )
              ) : undefined}
              renderItem={({ item }) => {
                const defaultVar = item.variants?.find((variant) => variant.key === item.default_variant) ?? item.variants?.[0];
                const imgSource = dataMode === 'mock' ? item.mockImage
                  : item.market === APP_PUBLIC_ASSET_MARKET ? resolveStylingPreviewSource(item.thumb_url, apiBaseUrl) : undefined;
                const title = dataMode === 'live'
                  ? item.title?.trim() || item.id
                  : getGalleryTemplateDisplayTitle(item);
                const activeSlot = activeMenuSpec?.slot;
                const galleryCatId = activeMenuSpec?.id;
                const isContain = Boolean(galleryCatId && isGarmentOrDiagramStylingSlot(galleryCatId));

                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={title}
                    onPress={() => {
                      if (!activeSlot || !galleryCatId) return;
                      if (dataMode === 'mock') {
                        if (selection[galleryCatId]?.[0] !== item.id) {
                          toggleTaxonomyOption(galleryCatId, item.id, activeSlot);
                        }
                        setGallerySheetOpen(false);
                        if (item.mockImage) {
                          setPreviewTarget({
                            catId: galleryCatId,
                            itemId: item.id,
                            title,
                            imageSource: item.mockImage,
                            isContain,
                            slot: activeSlot,
                          });
                        }
                        return;
                      }
                      if (item.market !== APP_PUBLIC_ASSET_MARKET || !defaultVar?.url) return;
                      void Haptics.selectionAsync().catch(() => undefined);
                      setGallerySheetOpen(false);
                      setPreviewTarget({
                        catId: galleryCatId,
                        itemId: item.id,
                        title,
                        imageSource: defaultVar.url,
                        isContain,
                        isGalleryTemplate: true,
                        revision: item.revision,
                        market: item.market,
                        slot: activeSlot,
                        refUrl: defaultVar.url,
                        variants: item.variants?.map((v) => ({
                          key: v.key,
                          label: getGalleryVariantLabel(v),
                          url: v.url,
                          thumbUrl: v.thumb_url,
                        })),
                        activeVariantKey: defaultVar?.key || 'default',
                      });
                    }}
                    style={styles.galleryCard}
                  >
                    <View style={styles.galleryThumb}>
                      {imgSource ? (
                        <AmbientMediaImage
                          source={imgSource}
                          accessibilityLabel=""
                          fit={isContain ? 'ambient-contain' : 'cover'}
                          contentPosition={isContain ? 'center' : 'top'}
                          allowSlightHorizontalCover={isContain}
                          blurRadius={10}
                        />
                      ) : <MediaSlotPreview emptyKind="image" />}
                    </View>
                    <Text style={styles.galleryLabel} numberOfLines={1}>
                      {title}
                    </Text>
                  </Pressable>
                );
              }}
            />
          )}
        </View>
      </BottomSheetModal>

      {/* 360 Multiview Handoff Sheet */}
      <BottomSheetModal
        visible={multiviewSheetOpen}
        title="转全景三视图"
        presentation="overlay"
        onClose={() => {
          if (!isMultiviewBusy) setMultiviewSheetOpen(false);
        }}
        footer={
          <InkButton
            label="生成三视图"
            loading={isMultiviewBusy}
            disabled={isMultiviewBusy}
            onPress={() => void handleConfirmMultiview()}
            style={{ flex: 1 }}
          />
        }
      >
        <View style={styles.sheetGap}>
          <Image
            source={MEDIA_ASSETS.starmiroMultiview360 as number}
            style={styles.multiviewSampleImg}
            contentFit="cover"
          />
          <Text style={styles.multiviewDesc}>
            以当前成片作为正脸基准，生成八视角定妆档案用于视频动作复刻。
          </Text>
        </View>
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  stageArea: {
    flex: 1,
    paddingTop: 8,
  },
  stageAreaSplit: {
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  stageBox: {
    flex: 1,
    minHeight: 220,
    borderRadius: 0,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 0,
    position: 'relative',
  },
  stageBoxTall: {
    minHeight: 300,
  },
  stageBoxSplit: {
    borderWidth: 0,
    backgroundColor: 'transparent',
    borderRadius: 0,
    overflow: 'visible',
  },
  emptyStageFill: {
    flex: 1,
  },
  emptyRetouchWrap: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
    justifyContent: 'space-between',
  },
  emptyStage: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 14,
  },
  emptyStageScroll: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  emptyStagePress: {
    width: '100%',
    alignItems: 'center',
    gap: 12,
  },
  emptyStageCompact: {
    flexGrow: 1,
    backgroundColor: COLORS.bgApp,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingTop: 18,
    paddingBottom: 10,
  },
  retouchOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 5,
    justifyContent: 'flex-end',
  },
  retouchDismissBackdrop: {
    flex: 1,
  },
  emptyIconCircle: {
    width: 54,
    height: 54,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  emptyBtnsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  sampleTextBtn: {
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  sampleTextLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.brandRose,
  },
  stageTopBar: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    zIndex: 6,
  },
  glassPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(18, 18, 20, 0.82)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  glassPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  pipButton: {
    width: 72,
    height: 96,
    borderRadius: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 5,
  },
  pipButtonPressed: {
    transform: [{ scale: 0.96 }],
    opacity: 0.92,
  },
  pipMediaFrame: {
    flex: 1,
    width: '100%',
    height: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  pipFallbackBox: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.surfaceCard,
    paddingBottom: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pipLabelScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 14,
    paddingBottom: 5,
    alignItems: 'center',
  },
  pipLabelText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    letterSpacing: 0.2,
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  pipInsetBorder: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.glassButton,
  },
  variantScroll: {
    flexShrink: 1,
    flexGrow: 0,
  },
  variantRow: {
    flexDirection: 'row',
    gap: 6,
  },
  variantPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(18, 18, 20, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  variantPillActive: {
    backgroundColor: COLORS.surfaceInk,
  },
  variantText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  variantTextActive: {
    color: COLORS.textOnInk,
  },
  previewFooter: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
  },
  previewTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  pickBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 16,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickBtnSelected: {
    backgroundColor: COLORS.brand,
  },
  pickBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textOnInk,
  },
  pickBtnTextSelected: {
    color: COLORS.textOnBrand,
  },
  recipeOverlay: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 10,
  },
  recipeOverlayContent: {
    gap: 6,
  },
  recipeChip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(18, 18, 20, 0.82)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  recipeChipLocked: {
    borderWidth: 1,
    borderColor: COLORS.brandRoseBorder,
  },
  recipeChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  generatingOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 10,
    zIndex: 8,
  },
  generatingTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    width: 148,
    height: 4,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.brand,
  },
  errorText: {
    fontSize: 13,
    color: COLORS.error,
    textAlign: 'center',
  },
  retryPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  bottomDock: {
    backgroundColor: COLORS.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  templateTray: {
    paddingTop: 6,
    paddingBottom: 6,
    gap: 6,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    gap: 8,
  },
  panelHeadFlushRight: {
    paddingRight: 0,
  },
  clearCatBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 12,
    paddingRight: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    flexShrink: 0,
  },
  clearCatBtnDisabled: {
    opacity: 0.42,
    backgroundColor: COLORS.surfaceSoft,
    borderColor: 'transparent',
  },
  clearCatBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  clearCatBtnTextDisabled: {
    color: COLORS.textSecondary,
  },
  presetFilterScroll: {
    flex: 1,
    minWidth: 0,
  },
  presetFilterContent: {
    paddingRight: 12,
    gap: 6,
    alignItems: 'center',
  },
  panelTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniToolBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniToolBtnOn: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRoseBorder,
  },
  miniToolBtnPressed: {
    transform: [{ scale: 0.96 }],
    opacity: 0.88,
  },
  subStrip: {
    paddingHorizontal: 12,
    gap: 6,
  },
  subChip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  subChipActive: {
    backgroundColor: COLORS.brandRoseBg,
  },
  quickTextChip: {
    minWidth: TOUCH_TARGET_MIN,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    alignSelf: 'center',
    justifyContent: 'center',
  },
  subChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  subChipTextActive: {
    color: COLORS.brandRose,
    fontWeight: '600',
  },
  swatchDot: {
    width: 12,
    height: 12,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  cardsRail: {
    paddingHorizontal: 12,
    gap: 8,
  },
  tplCard: {
    width: 76,
    alignItems: 'center',
    gap: 4,
  },
  tplThumb: {
    width: 76,
    height: 96,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 2,
    borderColor: 'transparent',
    position: 'relative',
  },
  tplThumbMedia: {
    borderColor: COLORS.borderLight,
  },
  tplThumbPreview: {
    borderColor: COLORS.surfaceInk,
  },
  tplThumbPicked: {
    borderColor: COLORS.brand,
  },
  skeletonLabel: {
    width: 52,
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceControl,
    marginTop: 2,
  },
  railStateBox: {
    minHeight: 116,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    gap: 10,
  },
  railErrorInline: {
    minHeight: 96,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 10,
  },
  swatchCardFill: {
    flex: 1,
  },
  checkBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 20,
    height: 20,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tplName: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  tplNamePicked: {
    color: COLORS.brandLight,
    fontWeight: '600',
  },
  dockHairline: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.borderLight,
    marginHorizontal: 12,
  },
  resultControls: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
    gap: 8,
  },
  resultCompareTrack: {
    backgroundColor: COLORS.surfaceSoft,
  },
  historyRow: {
    gap: 8,
  },
  historyCard: {
    width: 72,
    alignItems: 'center',
    gap: 4,
  },
  historyThumbWrap: {
    width: 72,
    height: 72,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  historyThumbActive: {
    borderColor: COLORS.brand,
  },
  historyLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  catMenuBar: {
    paddingTop: 4,
  },
  catMenuRail: {
    paddingHorizontal: 10,
    gap: 4,
  },
  catMenuItem: {
    minWidth: 56,
    minHeight: 50,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    position: 'relative',
  },
  catMenuItemActive: {
    backgroundColor: COLORS.surfaceControl,
  },
  catMenuLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  catMenuLabelActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  catDot: {
    position: 'absolute',
    top: 6,
    right: 9,
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brand,
  },
  resultFooter: {
    paddingHorizontal: 14,
    paddingTop: 4,
    gap: 8,
  },
  resultSubRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secFooterBtn: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secFooterText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  readinessHint: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
  sheetGap: {
    gap: 12,
  },
  sheetSection: {
    gap: 6,
  },
  sheetFieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  clearSubjectBtn: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearSubjectText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.error,
  },
  confirmStrip: {
    gap: 8,
  },
  confirmItem: {
    width: 64,
    alignItems: 'center',
    gap: 4,
  },
  confirmThumb: {
    width: 64,
    height: 84,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    position: 'relative',
  },
  confirmItemLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  promptField: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 16,
  },
  previewClose: {
    minWidth: TOUCH_TARGET_MIN,
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.pill,
  },
  galleryState: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  galleryHint: {
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  galleryLoadingBox: {
    paddingVertical: 28,
    alignItems: 'center',
  },
  gallerySheetBody: {
    flex: 1,
    minHeight: 0,
    gap: 12,
  },
  galleryFlatList: {
    flex: 1,
    minHeight: 0,
  },
  galleryList: {
    gap: 8,
    paddingBottom: 12,
  },
  galleryRow: {
    gap: 8,
  },
  galleryCard: {
    flex: 1,
    maxWidth: '32%',
    alignItems: 'center',
    gap: 4,
  },
  galleryThumb: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
  },
  galleryLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  multiviewSampleImg: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSoft,
  },
  multiviewDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
});
