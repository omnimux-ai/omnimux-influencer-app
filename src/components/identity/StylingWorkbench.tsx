import { getMediaBaseUrl } from '@/config/env';
import { useLikenessConsentGate } from '@/components/ui/LikenessConsentSheet';
import { summarizeDiagnosticError } from '@/domain/influencer/error-observability';
import { normalizeTaxonomyMediaUrls } from '@/domain/influencer/media-url';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import {
  X,
} from 'lucide-react-native';
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  BackHandler,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import {
  canUseFreeOnboardingSingleView,
  shouldShowDailyFreeStylingBadge,
} from '@/domain/influencer/app-billing';
import {
  filterFemalePropOptions,
  type FemalePropCategoryId,
} from '@/domain/influencer/female-props';
import {
  appendRetouchTemplateFrameReference,
} from '@/domain/influencer/retouch-template-frame';
import {
  DEFAULT_STYLING_ASPECT_RATIO,
  DEFAULT_STYLING_CLOUD_SUBCATEGORY,
  DEFAULT_STYLING_OUTPUT_VIEW_MODE,
  MAX_STYLING_TOTAL_IMAGES,
  THREE_VIEW_ALLOWED_CATEGORIES,
  THREE_VIEW_LOCKED_ASPECT_RATIO,
  getMergedStylingCategory,
  isCategoryAllowedInThreeView,
  isSlotAllowedInThreeView,
  isStudioSheetViewMode,
  isStylingSlotSupported,
  FALLBACK_STYLING_TAXONOMY,
  RETOUCH_PROMPT_SUGGESTIONS,
  STYLING_ASPECT_RATIOS,
  STYLING_MENU_CATEGORIES,
  STYLING_MENU_CATEGORY_BY_ID,
  STYLING_PRESETS,
  STYLING_PRESET_BY_ID,
  STYLING_REF_SLOTS,
  STYLING_RETOUCH_CATEGORY_ID,
  applyCustomUploadToDraft,
  applyRetouchPromptSuggestion,
  applyStylingOptionToDraft,
  applyPresetToStylingDraft,
  buildRetouchTaskTitle,
  clearStylingCategoryDraft,
  filterStylingPresetsByCategory,
  findStylingOption,
  formatStylingAspectRatioLabel,
  getAvailablePresetCategories,
  getRetouchCloudPickCategories,
  getRetouchReferenceKey,
  getStylingCategory,
  getStylingCategoryLabel,
  getStylingOptionLabel,
  hasAnyStylingDraftSelection,
  hasRetouchDraftInput,
  hasStylingCategorySelection,
  isStylingPreviewSelected,
  ONBOARDING_LIVE_SCREENSHOT_PROMPT,
  quoteStylingGenerationCredits,
  randomizeUnlockedStylingDraft,
  resolveInitialStylingActiveCategory,
  resolveInitialStylingPrompt,
  resolveOnboardingStudioGuideStep,
  resolveRetouchOverlayLayout,
  resolveRetouchReferenceSlot,
  resolveStylingImageBudget,
  resolveStylingRailMode,
  resolveStylingStageDisplayMode,
  validateStylingReadiness,
  resolveStylingTierSpec,
  toggleRetouchCloudReference,
  type StylingCloudArtStyle,
  type StylingCustomUploadItem,
  type StylingCustomUploadMap,
  type StylingGenerationTierId,
  type StylingOutputViewMode,
  type StylingPresetFilterId,
} from '@/domain/influencer/styling';
import {
  getFemaleHairstyleByAssetId,
  getFemaleHairstyleById,
  type FemaleHairstyleCategoryId,
} from '@/domain/influencer/hairstyles';
import {
  DEFAULT_MAKEUP_INTENSITY,
  getFemaleMakeupById,
  getMakeupIntensityLabel,
  shouldShowMakeupIntensityControl,
  type FemaleMakeupCategoryId,
  type MakeupIntensityId,
} from '@/domain/influencer/makeups';
import {
  type PublicStyleCard,
} from '@/domain/influencer/public-style-assets';
import {
  getMakeupIntensityLabelLocalized,
  getStylingAspectRatioLabelLocalized,
  getStylingCategoryLabelLocalized,
  getStylingOptionLabelLocalized,
  getStylingPresetLabelLocalized,
} from '@/domain/influencer/styling-labels-en';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import { resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import { useLocale, useT } from '@/i18n';
import type {
  IdentityAspectRatio,
  Selection,
  StylingRefSlot,
  StylingReferenceInput,
  StylingTaxonomyOption,
} from '@/domain/influencer/types';
import { pickValidatedAlbumImages } from '@/services/api/album-picker';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { optimizeLocalImageForUpload } from '@/services/media/image-upload-optimizer';
import {
  createPublicStyleBrowseSeed,
  getInitialPublicStyleBrowseSeed,
  usePublicStyleCatalog,
} from '@/services/api/use-public-style-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import {
  COLORS,
} from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { RetouchComposer } from './RetouchComposer';

import { stylingWorkbenchStyles as styles } from './styling/styles';
import {
  CLOUD_CONTAIN_SLOTS,
  countDistinctActiveVisualRefs,
  formatCredits,
  makeSubjectDraftId,
  resolveBuiltInOptionImage,
  subjectKey,
  type PreviewTargetState,
  type StylingSubjectDraft,
  type StylingWorkbenchHandle,
  type StylingWorkbenchProps,
} from './styling/StylingWorkbenchHelpers';
import { StylingStagePreview } from './styling/StylingStagePreview';
import {
  StylingRetouchCloudPickTray,
  StylingRetouchSheets,
} from './styling/StylingRetouchSection';
import { StylingOptionRails } from './styling/StylingOptionRails';
import {
  StylingConfirmSheets,
  StylingSpecSelectors,
} from './styling/StylingConfirmSheet';

export type { StylingWorkbenchHandle };

export function StylingWorkbench(props: StylingWorkbenchProps) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const insets = useSafeAreaInsets();
  const { width: winWidth } = useWindowDimensions();
  const { reduceMotion } = useAccessibilityPrefs();
  const router = useRouter();
  const showToast = useToastStore((s) => s.show);

  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const token = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const billingMe = useAuthStore((s) => s.billingMe);
  const storageScope = resolveIdentityStorageScope({
    dataMode,
    isGuest,
    token,
    accountKey,
  });
  const identities = useWorkbenchStore((s) => s.identities);
  const defaultIdentityId = useWorkbenchStore((s) => s.defaultIdentityId);
  const studioEntryMode = useWorkbenchStore((s) => s.studioEntryMode);
  const studioPrefillIdentityId = useWorkbenchStore((s) => s.studioPrefillIdentityId);
  const studioInitialSubject = useWorkbenchStore((s) => s.studioInitialSubject);
  const gatewayCapabilities = useWorkbenchStore((s) => s.gatewayCapabilities);
  const pricingConfig = useWorkbenchStore((s) => s.pricingConfig);
  const imageModelPricesUsd = useWorkbenchStore((s) => s.imageModelPricesUsd);
  const imageModelVersionPricesUsd = useWorkbenchStore((s) => s.imageModelVersionPricesUsd);
  const setStylingDraft = useWorkbenchStore((s) => s.setStylingDraft);
  const clearStylingDraft = useWorkbenchStore((s) => s.clearStylingDraft);

  const preuploadLocalImage = useWorkbenchStore((s) => s.preuploadLocalImage);
  const refreshLivePricing = useWorkbenchStore((s) => s.refreshLivePricing);
  const likenessConsent = useLikenessConsentGate();
  const generateStylingPreview = useWorkbenchStore((s) => s.generateStylingPreview);

  const savedDraft = useMemo(() => {
    if (studioEntryMode !== 'fresh' || studioInitialSubject || props.guideMode) {
      return null;
    }
    const stored = useWorkbenchStore.getState().stylingDraft;
    return stored && stored.scope === storageScope ? stored.data : null;
  }, [props.guideMode, storageScope, studioEntryMode, studioInitialSubject]);

  useEffect(() => {
    if (dataMode === 'live') {
      void refreshLivePricing();
    }
  }, [dataMode, refreshLivePricing]);

  const taxonomy = useMemo(() => {
    const raw =
      dataMode === 'live' && gatewayCapabilities.styling?.taxonomy?.categories?.length
        ? gatewayCapabilities.styling.taxonomy
        : FALLBACK_STYLING_TAXONOMY;
    return normalizeTaxonomyMediaUrls(raw, getMediaBaseUrl());
  }, [dataMode, gatewayCapabilities.styling]);

  const initialPrefillTarget = useMemo(
    () =>
      studioEntryMode === 'prefill'
        ? (identities.find((x) => x.id === (studioPrefillIdentityId ?? defaultIdentityId)) ?? null)
        : null,
    [defaultIdentityId, identities, studioEntryMode, studioPrefillIdentityId],
  );

  const initialSubjects = useMemo<StylingSubjectDraft[]>(() => {
    if (studioInitialSubject) {
      return [
        {
          id: 'initial-studio-subject',
          uri: studioInitialSubject.uri,
          remoteUrl: undefined,
          meta: studioInitialSubject.meta,
        },
      ];
    }
    if (initialPrefillTarget) {
      const seen = new Set<string>();
      const collected: StylingSubjectDraft[] = [];
      const canUseIdentity =
        dataMode === 'mock' ||
        (!initialPrefillTarget.isDemo && initialPrefillTarget.viewMode !== 'multiview_8');
      if (canUseIdentity) {
        for (const slot of ['front', 'half', 'full'] as const) {
          const candidate = initialPrefillTarget.shots[slot];
          if (!candidate || (dataMode === 'live' && typeof candidate !== 'string')) continue;
          const key = subjectKey(candidate);
          if (seen.has(key)) continue;
          seen.add(key);
          collected.push({
            id: `prefill-${slot}`,
            uri: candidate,
            remoteUrl: initialPrefillTarget.remoteShots?.[slot],
            meta: initialPrefillTarget.shotMeta?.[slot],
          });
        }
        if (collected.length === 0 && initialPrefillTarget.previewAsset) {
          const candidate = initialPrefillTarget.previewAsset;
          if (dataMode === 'mock' || typeof candidate === 'string') {
            collected.push({
              id: 'prefill-preview',
              uri: candidate,
              remoteUrl: initialPrefillTarget.remoteShots?.front,
              meta: initialPrefillTarget.shotMeta?.front,
            });
          }
        }
      }
      if (collected.length > 0) {
        return collected;
      }
    }
    if (dataMode === 'mock' && props.guideMode !== 'onboarding_live_portrait') {
      return [
        {
          id: 'mock-default-subject',
          uri: MEDIA_ASSETS.starmiroModelBase as number,
          remoteUrl: undefined,
          meta: undefined,
        },
      ];
    }
    return [];
  }, [dataMode, initialPrefillTarget, props.guideMode, studioInitialSubject]);

  const [subjectState, setSubjectState] = useState<{
    items: StylingSubjectDraft[];
    activeIndex: number;
  }>(() => ({
    items: savedDraft ? (savedDraft.subjects as StylingSubjectDraft[]) : initialSubjects,
    activeIndex: savedDraft ? savedDraft.activeSubjectIndex : 0,
  }));
  const [failedSubjectUris, setFailedSubjectUris] = useState<Record<string, boolean>>({});
  const subjects = subjectState.items;
  const safeActiveSubjectIndex =
    subjects.length === 0 ? 0 : Math.min(subjectState.activeIndex, subjects.length - 1);
  const activeSubject = subjects[safeActiveSubjectIndex] ?? null;
  const subjectUri = activeSubject?.uri ?? null;
  const hasMultipleSubjects = subjects.length > 1;

  const [activeCat, setActiveCat] = useState<string | null>(() =>
    resolveInitialStylingActiveCategory(props.guideMode),
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string | undefined>(
    () => savedDraft?.selectedPresetId,
  );
  const [baseRecipeId, setBaseRecipeId] = useState<string | undefined>(
    () => savedDraft?.baseRecipeId,
  );
  const [presetCategoryFilter, setPresetCategoryFilter] = useState<StylingPresetFilterId>('all');
  const [makeupCategoryFilter, setMakeupCategoryFilter] = useState<FemaleMakeupCategoryId>('all');
  const [makeupIntensity, setMakeupIntensity] = useState<MakeupIntensityId>(
    () => (savedDraft?.makeupIntensity as MakeupIntensityId | undefined) ?? DEFAULT_MAKEUP_INTENSITY,
  );
  const [hairCategoryFilter, setHairCategoryFilter] = useState<FemaleHairstyleCategoryId>('all');
  const [propCategoryFilter, setPropCategoryFilter] = useState<FemalePropCategoryId>('all');
  const [selection, setSelection] = useState<Selection>(() => savedDraft?.selection ?? {});
  const [cloudReferences, setCloudReferences] = useState<
    Partial<Record<StylingRefSlot, StylingReferenceInput>>
  >(() => savedDraft?.cloudReferences ?? {});
  const [cloudSubcategoryFilters, setCloudSubcategoryFilters] = useState<
    Partial<Record<StylingRefSlot, string>>
  >(() => ({ ...DEFAULT_STYLING_CLOUD_SUBCATEGORY }));
  const [cloudBrowseSeeds, setCloudBrowseSeeds] = useState<
    Partial<Record<StylingRefSlot, string>>
  >(() => {
    const initial: Partial<Record<StylingRefSlot, string>> = {};
    for (const slot of STYLING_REF_SLOTS) {
      initial[slot] = getInitialPublicStyleBrowseSeed(slot);
    }
    return initial;
  });
  const [cloudArtStyle, setCloudArtStyle] = useState<StylingCloudArtStyle | null>(
    () => savedDraft?.cloudArtStyle ?? null,
  );
  const [artStyleSubcategoryFilter, setArtStyleSubcategoryFilter] = useState<string>('all');
  const [artStyleBrowseSeed, setArtStyleBrowseSeed] = useState<string>(() =>
    getInitialPublicStyleBrowseSeed('art_style'),
  );
  const [customUploads, setCustomUploads] = useState<StylingCustomUploadMap>(
    () => savedDraft?.customUploads ?? {},
  );
  const [guideDismissed, setGuideDismissed] = useState(false);
  const [importedCustomUploads, setImportedCustomUploads] = useState<StylingCustomUploadMap>({});
  const [locks, setLocks] = useState<Record<string, boolean>>(() => savedDraft?.locks ?? {});
  const [previewDraft, setPreviewTarget] = useState<PreviewTargetState | null>(null);

  const [outputViewMode, setOutputViewMode] = useState<StylingOutputViewMode>(
    () =>
      props.initialOutputViewMode ??
      savedDraft?.outputViewMode ??
      DEFAULT_STYLING_OUTPUT_VIEW_MODE,
  );
  const isStudioSheet = isStudioSheetViewMode(outputViewMode);

  const [tierId, setTierId] = useState<StylingGenerationTierId>(
    () => savedDraft?.tierId ?? 'fast',
  );
  const [aspectRatio, setAspectRatio] = useState<IdentityAspectRatio>(
    () => savedDraft?.aspectRatio ?? DEFAULT_STYLING_ASPECT_RATIO,
  );
  const [prompt, setPrompt] = useState(
    () => savedDraft?.prompt ?? resolveInitialStylingPrompt(props.guideMode),
  );

  const [retouchPrompt, setRetouchPrompt] = useState(() => savedDraft?.retouchPrompt ?? '');
  const [retouchReferences, setRetouchReferences] = useState<StylingCustomUploadItem[]>(
    () => savedDraft?.retouchReferences ?? [],
  );
  const [pickingRetouchRefs, setPickingRetouchRefs] = useState(false);
  const [pickingSubjects, setPickingSubjects] = useState(false);
  const [retouchSpecSheetOpen, setRetouchSpecSheetOpen] = useState(false);
  const [retouchSourceSheetOpen, setRetouchSourceSheetOpen] = useState(false);
  const [retouchTemplateSheetOpen, setRetouchTemplateSheetOpen] = useState(false);
  const [retouchCloudPickMode, setRetouchCloudPickMode] = useState(false);
  const [retouchCloudCat, setRetouchCloudCat] = useState<StylingRefSlot>('costume');
  const [retouchCloudPropFilter, setRetouchCloudPropFilter] = useState<FemalePropCategoryId>('all');
  const [cloudBrowseSeed, setCloudBrowseSeed] = useState<string | undefined>(undefined);
  const [prevDataMode, setPrevDataMode] = useState(dataMode);
  const retouchCloudSnapshotRef = useRef<StylingCustomUploadItem[]>([]);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  if (prevDataMode !== dataMode) {
    setPrevDataMode(dataMode);
    setRetouchSourceSheetOpen(false);
    setRetouchTemplateSheetOpen(false);
    setRetouchCloudPickMode(false);
    setRetouchCloudPropFilter('all');
    setCloudBrowseSeed(undefined);
    setCloudReferences({});
    setCloudArtStyle(null);
    setMakeupIntensity(DEFAULT_MAKEUP_INTENSITY);
    setPreviewTarget(null);
  }
  const [stageHeight, setStageHeight] = useState(0);
  const [stageWidth, setStageWidth] = useState(() =>
    Platform.OS === 'web' ? Math.min(winWidth, 430) : winWidth,
  );
  const [subjectStripViewportWidth, setSubjectStripViewportWidth] = useState(0);

  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [confirmSheetOpen, setConfirmSheetOpen] = useState(false);
  const [dispatchingSubmit, setDispatchingSubmit] = useState(false);
  const stylingSubmitGuardRef = useRef(false);
  const cardsRailScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const propCardsRailRef = useRef<FlatList<StylingTaxonomyOption>>(null);
  const cloudCardsRailRef = useRef<FlatList<PublicStyleCard>>(null);
  const artStyleCardsRailRef = useRef<FlatList<PublicStyleCard>>(null);
  const subjectPagerRef = useRef<FlatList<StylingSubjectDraft>>(null);
  const subjectStripScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const pagerIndexRef = useRef(safeActiveSubjectIndex);
  const programmaticScrollTargetRef = useRef<number | null>(null);
  const lastSyncedStageWidthRef = useRef(0);
  const lastStageDisplayModeRef = useRef<string | null>(null);

  // Dead result stage removed; generation always routes optimistically to /works.
  const isRetouchMode = activeCat === STYLING_RETOUCH_CATEGORY_ID || retouchCloudPickMode;
  const onRetouchModeChange = props.onRetouchModeChange;
  useEffect(() => {
    onRetouchModeChange?.(isRetouchMode);
  }, [isRetouchMode, onRetouchModeChange]);

  useEffect(() => {
    if (!storageScope || studioEntryMode !== 'fresh' || studioInitialSubject || props.guideMode) {
      return;
    }
    setStylingDraft(storageScope, {
      subjects,
      activeSubjectIndex: safeActiveSubjectIndex,
      selection,
      selectedPresetId,
      baseRecipeId,
      makeupIntensity,
      cloudReferences,
      cloudArtStyle,
      customUploads,
      locks,
      outputViewMode,
      tierId,
      aspectRatio,
      prompt,
      retouchPrompt,
      retouchReferences,
    });
  }, [
    aspectRatio,
    baseRecipeId,
    cloudArtStyle,
    cloudReferences,
    customUploads,
    locks,
    makeupIntensity,
    outputViewMode,
    prompt,
    props.guideMode,
    retouchPrompt,
    retouchReferences,
    safeActiveSubjectIndex,
    selectedPresetId,
    selection,
    setStylingDraft,
    storageScope,
    studioEntryMode,
    studioInitialSubject,
    subjects,
    tierId,
  ]);

  if (
    isStudioSheet &&
    activeCat !== null &&
    activeCat !== 'preset' &&
    !isCategoryAllowedInThreeView(activeCat)
  ) {
    setActiveCat('makeup');
  }

  useEffect(() => {
    if (!retouchCloudPickMode || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setRetouchReferences(retouchCloudSnapshotRef.current);
      setRetouchCloudPickMode(false);
      setActiveCat(STYLING_RETOUCH_CATEGORY_ID);
      setPreviewTarget(null);
      return true;
    });
    return () => sub.remove();
  }, [retouchCloudPickMode]);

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
    if (dataMode !== 'live') return;
    for (const subject of subjects) {
      if (typeof subject.uri !== 'string' || subject.remoteUrl) continue;
      preuploadLocalImage(subject.uri, { tag: 'styling-subject', knownMeta: subject.meta });
    }
  }, [dataMode, preuploadLocalImage, subjects]);

  const activeTierSpec = useMemo(
    () => resolveStylingTierSpec(tierId, gatewayCapabilities.styling),
    [gatewayCapabilities.styling, tierId],
  );
  const activeModelSpec = useMemo(
    () => gatewayCapabilities.styling?.models?.find((m) => m.id === activeTierSpec.modelId),
    [activeTierSpec.modelId, gatewayCapabilities.styling?.models],
  );

  const supportedAspectRatios = useMemo(() => {
    if (dataMode !== 'live') return null;
    const modelRatios = gatewayCapabilities.styling?.models?.find(
      (m) => m.id === activeTierSpec.modelId,
    )?.aspectRatios;
    if (modelRatios?.length) return modelRatios;
    const capRatios = gatewayCapabilities.styling?.aspectRatios;
    return capRatios?.length ? capRatios : null;
  }, [
    activeTierSpec.modelId,
    dataMode,
    gatewayCapabilities.styling?.aspectRatios,
    gatewayCapabilities.styling?.models,
  ]);

  const effectiveAspectRatio: IdentityAspectRatio = useMemo(() => {
    if (!supportedAspectRatios?.length || supportedAspectRatios.includes(aspectRatio)) {
      return aspectRatio;
    }
    if (supportedAspectRatios.includes(DEFAULT_STYLING_ASPECT_RATIO)) {
      return DEFAULT_STYLING_ASPECT_RATIO;
    }
    return supportedAspectRatios[0];
  }, [aspectRatio, supportedAspectRatios]);

  const aspectRatioOptions = useMemo(
    () =>
      STYLING_ASPECT_RATIOS.map((item) => ({
        value: item.value,
        label: item.label,
        disabled: Boolean(
          supportedAspectRatios?.length && !supportedAspectRatios.includes(item.value),
        ),
      })),
    [supportedAspectRatios],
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
  const freeOnboardingSingleView = useMemo(
    () =>
      canUseFreeOnboardingSingleView(billingMe, {
        outputViewMode,
        isOnboardingGuide: props.guideMode === 'onboarding_live_portrait',
        modelId: activeTierSpec.modelId,
        resolution: activeTierSpec.resolution,
      }),
    [activeTierSpec.modelId, activeTierSpec.resolution, billingMe, outputViewMode, props.guideMode],
  );
  const dailyFreeStyling = useMemo(
    () =>
      shouldShowDailyFreeStylingBadge(billingMe, {
        modelId: activeTierSpec.modelId,
        resolution: activeTierSpec.resolution,
      }),
    [activeTierSpec.modelId, activeTierSpec.resolution, billingMe],
  );
  const stylingPriceLabel = freeOnboardingSingleView
    ? t('styling.freeOnce')
    : dailyFreeStyling.free
      ? t('styling.dailyFreeBadge', {
          remaining: dailyFreeStyling.remaining,
          limit: dailyFreeStyling.limit,
        })
      : formatCredits(quotedCredits);

  const effectiveSubmitAspectRatio: IdentityAspectRatio = isStudioSheet
    ? THREE_VIEW_LOCKED_ASPECT_RATIO
    : effectiveAspectRatio;

  // Generation dispatches optimistically to /works; only dispatchingSubmit tracks in-flight submit.
  const isGenerating = dispatchingSubmit;

  const activeMenuSpec = useMemo(
    () =>
      activeCat
        ? (STYLING_MENU_CATEGORY_BY_ID.get(activeCat) ?? STYLING_MENU_CATEGORIES[0])
        : null,
    [activeCat],
  );
  const activeSlot = activeMenuSpec?.slot;
  const activeSlotSupported = isStylingSlotSupported(activeSlot, dataMode, gatewayCapabilities.styling);
  const isLiveCloudSlot =
    dataMode === 'live' &&
    Boolean(activeSlot && activeSlotSupported) &&
    (!isStudioSheet || isSlotAllowedInThreeView(activeSlot!));
  const isLiveArtStyleCat = dataMode === 'live' && activeCat === 'style' && !isStudioSheet;
  const activeCloudSubcategory = activeSlot
    ? (cloudSubcategoryFilters[activeSlot] ?? DEFAULT_STYLING_CLOUD_SUBCATEGORY[activeSlot] ?? 'all')
    : 'all';
  const activeCloudBrowseSeed = activeSlot ? cloudBrowseSeeds[activeSlot] : undefined;

  const cloudCatalog = usePublicStyleCatalog(isLiveCloudSlot ? activeSlot : undefined, {
    enabled: isLiveCloudSlot && Boolean(activeCloudBrowseSeed),
    browseSeed: activeCloudBrowseSeed,
    subcategory: activeSlot === 'hair' ? undefined : activeCloudSubcategory,
    facets: activeSlot === 'style' ? { style_kind: 'lighting' } : undefined,
  });

  const artStyleCatalog = usePublicStyleCatalog('style', {
    enabled: isLiveArtStyleCat,
    browseSeed: artStyleBrowseSeed,
    subcategory: artStyleSubcategoryFilter,
    facets: { style_kind: 'art_style' },
  });

  const visibleCloudCards = useMemo(() => {
    if (!isLiveCloudSlot || !activeSlot) return [];
    if (activeSlot === 'hair' && hairCategoryFilter !== 'all') {
      return cloudCatalog.cards.filter(
        (card) => getFemaleHairstyleByAssetId(card.asset.id)?.category === hairCategoryFilter,
      );
    }
    return cloudCatalog.cards;
  }, [activeSlot, cloudCatalog.cards, hairCategoryFilter, isLiveCloudSlot]);

  useEffect(() => {
    cardsRailScrollRef.current?.scrollTo({ x: 0, animated: false });
    propCardsRailRef.current?.scrollToOffset({ offset: 0, animated: false });
    cloudCardsRailRef.current?.scrollToOffset({ offset: 0, animated: false });
    artStyleCardsRailRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [
    activeCat,
    activeCloudSubcategory,
    artStyleSubcategoryFilter,
    hairCategoryFilter,
    makeupCategoryFilter,
    propCategoryFilter,
  ]);

  const presetCategories = useMemo(
    () => getAvailablePresetCategories(STYLING_PRESETS),
    [],
  );
  const effectiveCategoryFilter: StylingPresetFilterId =
    presetCategoryFilter === 'all' || presetCategories.some((c) => c.id === presetCategoryFilter)
      ? presetCategoryFilter
      : 'all';
  const availablePresets = useMemo(
    () => filterStylingPresetsByCategory(STYLING_PRESETS, effectiveCategoryFilter),
    [effectiveCategoryFilter],
  );
  const previewTarget = previewDraft;

  const activeCategoryData = useMemo(
    () =>
      !activeCat || activeCat === 'preset' || activeCat === STYLING_RETOUCH_CATEGORY_ID
        ? undefined
        : getMergedStylingCategory(taxonomy, activeCat, getMediaBaseUrl()),
    [activeCat, taxonomy],
  );

  const visibleCategoryOptions = useMemo(() => {
    const opts = activeCategoryData?.options ?? [];
    if (activeMenuSpec?.id === 'makeup') {
      const effectiveMakeupCategory = isLiveCloudSlot ? activeCloudSubcategory : makeupCategoryFilter;
      if (effectiveMakeupCategory !== 'all') {
        return opts.filter((opt) => getFemaleMakeupById(opt.id)?.category === effectiveMakeupCategory);
      }
    }
    if (activeMenuSpec?.id === 'hair' && hairCategoryFilter !== 'all') {
      return opts.filter((opt) => getFemaleHairstyleById(opt.id)?.category === hairCategoryFilter);
    }
    if (activeMenuSpec?.id === 'furniture') {
      return filterFemalePropOptions(opts, propCategoryFilter);
    }
    return opts;
  }, [
    activeCategoryData?.options,
    activeCloudSubcategory,
    activeMenuSpec?.id,
    hairCategoryFilter,
    isLiveCloudSlot,
    makeupCategoryFilter,
    propCategoryFilter,
  ]);

  const retouchRefSlot = useMemo(
    () => resolveRetouchReferenceSlot(dataMode, gatewayCapabilities.styling),
    [dataMode, gatewayCapabilities.styling],
  );
  const retouchCloudCategories = useMemo(
    () => getRetouchCloudPickCategories(dataMode, gatewayCapabilities.styling),
    [dataMode, gatewayCapabilities.styling],
  );
  const activeCloudCategory = useMemo(() => {
    if (retouchCloudCategories.some((cat) => cat.slot === retouchCloudCat)) {
      return retouchCloudCategories.find((cat) => cat.slot === retouchCloudCat) ?? null;
    }
    return retouchCloudCategories[0] ?? null;
  }, [retouchCloudCat, retouchCloudCategories]);
  const activeCloudSlot: StylingRefSlot = activeCloudCategory?.slot ?? 'costume';
  const retouchSelectedKeys = useMemo(
    () => new Set(retouchReferences.map((item) => getRetouchReferenceKey(item))),
    [retouchReferences],
  );
  const retouchSelectedSlots = useMemo(() => {
    const slots = new Set<StylingRefSlot>();
    for (const item of retouchReferences) {
      if (item.publicAsset?.usage) {
        slots.add(item.publicAsset.usage);
      } else if (item.id?.startsWith('mock-costume-')) {
        slots.add('costume');
      } else if (item.id?.startsWith('mock-scene-')) {
        slots.add('scene');
      } else if (item.id?.startsWith('mock-prop-')) {
        slots.add('furniture');
      } else if (item.id?.startsWith('mock-hair-')) {
        slots.add('hair');
      } else if (item.id?.startsWith('mock-makeup-')) {
        slots.add('makeup');
      } else if (item.id?.startsWith('mock-acc-')) {
        slots.add('accessory');
      } else if (item.id?.startsWith('mock-style-')) {
        slots.add('style');
      } else if (item.id?.startsWith('mock-pose-')) {
        slots.add('pose');
      } else if (item.id?.startsWith('mock-animal-')) {
        slots.add('animal');
      }
    }
    return slots;
  }, [retouchReferences]);
  useEffect(() => {
    if (dataMode !== 'live' || retouchReferences.length === 0) return;
    for (const ref of retouchReferences) {
      if (ref.publicAsset) continue;
      if (typeof ref.uri === 'string' && ref.uri.startsWith('http')) continue;
      preuploadLocalImage(ref.uri, {
        tag: `styling-ref-${retouchRefSlot ?? 'style'}`,
        knownMeta: { bytes: ref.bytes, mimeType: ref.mimeType },
      });
    }
  }, [dataMode, preuploadLocalImage, retouchRefSlot, retouchReferences]);
  const activeStylingCustomCount = useMemo(
    () => countDistinctActiveVisualRefs(customUploads, cloudReferences, isStudioSheet),
    [cloudReferences, customUploads, isStudioSheet],
  );
  const stylingBudget = useMemo(
    () =>
      resolveStylingImageBudget({
        mode: 'styling',
        dataMode,
        capabilities: gatewayCapabilities.styling,
        modelSpec: activeModelSpec,
        subjectCount: subjects.length,
        customUploadCount: activeStylingCustomCount,
      }),
    [
      activeModelSpec,
      activeStylingCustomCount,
      dataMode,
      gatewayCapabilities.styling,
      subjects.length,
    ],
  );
  const retouchBudget = useMemo(
    () =>
      resolveStylingImageBudget({
        mode: 'retouch',
        dataMode,
        capabilities: gatewayCapabilities.styling,
        modelSpec: activeModelSpec,
        subjectCount: subjects.length,
        retouchReferenceCount: retouchReferences.length,
        hasRetouchRefSlot: Boolean(retouchRefSlot),
      }),
    [
      activeModelSpec,
      dataMode,
      gatewayCapabilities.styling,
      retouchRefSlot,
      retouchReferences.length,
      subjects.length,
    ],
  );
  const activeBudget = isRetouchMode ? retouchBudget : stylingBudget;
  const hasRetouchInput = hasRetouchDraftInput({
    prompt: retouchPrompt,
    references: retouchReferences,
  });
  const retouchChipsLayout = useMemo(
    () =>
      resolveRetouchOverlayLayout({
        stageHeight,
        hasSubject: subjects.length > 0,
        hasSubjectStrip: hasMultipleSubjects && !keyboardVisible,
        keyboardVisible,
      }),
    [stageHeight, subjects.length, hasMultipleSubjects, keyboardVisible],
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
    const tags: { catId: string; targetCatId: string; label: string; locked: boolean }[] = [];
    for (const catId of ['makeup', 'costume', 'hair', 'hair_colour', 'scene', 'lighting', 'style', 'accessory', 'pose', 'body_type', 'furniture', 'animal']) {
      if (catId === 'hair_colour' && (selection.hair?.length || customUploads.hair || cloudReferences.hair)) {
        continue;
      }
      if (catId === 'style' && cloudArtStyle) {
        tags.push({
          catId,
          targetCatId: 'style',
          label: cloudArtStyle.title,
          locked: Boolean(locks.style),
        });
        continue;
      }
      const slot = STYLING_MENU_CATEGORY_BY_ID.get(catId)?.slot;
      const custom = slot ? customUploads[slot] : undefined;
      const cloudRef = slot ? cloudReferences[slot] : undefined;
      const targetCatId = catId === 'hair_colour' ? 'hair' : catId;
      if (custom) {
        tags.push({
          catId,
          targetCatId,
          label: t('styleDock.customLabel', {
            dim: getStylingCategoryLabelLocalized(catId, getStylingCategoryLabel(catId), locale),
          }),
          locked: Boolean(locks[targetCatId]),
        });
        continue;
      }
      if (cloudRef) {
        tags.push({
          catId,
          targetCatId,
          label:
            cloudRef.title ||
            getStylingCategoryLabelLocalized(catId, getStylingCategoryLabel(catId), locale),
          locked: Boolean(locks[targetCatId]),
        });
        continue;
      }
      const pickedOpt = selection[catId]?.[0];
      if (pickedOpt) {
        const opt = findStylingOption(taxonomy, catId, pickedOpt);
        tags.push({
          catId,
          targetCatId,
          label: getStylingOptionLabelLocalized(
            pickedOpt,
            getStylingOptionLabel(pickedOpt, opt?.label_en),
            locale,
          ),
          locked: Boolean(locks[targetCatId]),
        });
      }
    }
    return tags;
  }, [cloudArtStyle, cloudReferences, customUploads, locale, locks, selection, t, taxonomy]);

  const confirmMediaItems = useMemo(() => {
    if (!confirmSheetOpen) return [];
    const items: { key: string; label: string; source: string | number; isContain?: boolean }[] = [];
    subjects.forEach((subj, idx) => {
      items.push({
        key: `subject-${subj.id}`,
        label:
          subjects.length > 1
            ? t('styling.subjectIndexed', { index: idx + 1 })
            : t('compare.original'),
        source: subj.uri,
      });
    });
    const activeRecipeId = selectedPresetId ?? baseRecipeId;
    const activeRecipePreset = activeRecipeId
      ? STYLING_PRESET_BY_ID.get(activeRecipeId)
      : undefined;
    if (activeRecipePreset) {
      items.push({
        key: `preset-${activeRecipePreset.id}`,
        label: getStylingPresetLabelLocalized(
          activeRecipePreset.id,
          activeRecipePreset.label,
          locale,
        ),
        source: MEDIA_ASSETS[activeRecipePreset.previewAssetKey] as number,
      });
    }
    for (const menu of STYLING_MENU_CATEGORIES) {
      const catLabel = getStylingCategoryLabelLocalized(
        menu.id,
        getStylingCategoryLabel(menu.id),
        locale,
      );
      if (
        menu.slot &&
        customUploads[menu.slot] &&
        (!isStudioSheet || isSlotAllowedInThreeView(menu.slot))
      ) {
        items.push({
          key: `custom-${menu.id}`,
          label: t('styleDock.customLabel', { dim: catLabel }),
          source: customUploads[menu.slot]!.uri,
          isContain: true,
        });
      } else if (
        menu.slot &&
        cloudReferences[menu.slot] &&
        (!isStudioSheet || isSlotAllowedInThreeView(menu.slot))
      ) {
        const ref = cloudReferences[menu.slot]!;
        const baseLabel = ref.title || catLabel;
        const showIntensity =
          menu.slot === 'makeup' &&
          makeupIntensity !== DEFAULT_MAKEUP_INTENSITY &&
          shouldShowMakeupIntensityControl({
            hasMakeupSelectionOrRef: true,
            makeupRefAssetId: ref.template_id,
          });
        items.push({
          key: `cloud-${menu.id}`,
          label: showIntensity
            ? `${baseLabel} ${getMakeupIntensityLabelLocalized(makeupIntensity, getMakeupIntensityLabel(makeupIntensity), locale)}`
            : baseLabel,
          source: ref.url,
          isContain: CLOUD_CONTAIN_SLOTS.has(menu.slot),
        });
      }
    }
    if (!isStudioSheet && cloudArtStyle) {
      items.push({
        key: `art-style-${cloudArtStyle.assetId}`,
        label: cloudArtStyle.title,
        source: cloudArtStyle.imageUrl,
        isContain: false,
      });
    }
    const bodyOptId = selection.body_type?.[0];
    if (bodyOptId) {
      const bodyImg = resolveBuiltInOptionImage('body_type', bodyOptId);
      if (bodyImg) {
        const opt = findStylingOption(taxonomy, 'body_type', bodyOptId);
        items.push({
          key: 'body_type',
          label: getStylingOptionLabelLocalized(
            bodyOptId,
            getStylingOptionLabel(bodyOptId, opt?.label_en),
            locale,
          ),
          source: bodyImg,
          isContain: true,
        });
      }
    }
    const furnitureOptId =
      !isStudioSheet && !customUploads.furniture && !cloudReferences.furniture
        ? selection.furniture?.[0]
        : undefined;
    if (furnitureOptId) {
      const furnitureImg = resolveBuiltInOptionImage('furniture', furnitureOptId);
      if (furnitureImg) {
        const opt = findStylingOption(taxonomy, 'furniture', furnitureOptId);
        items.push({
          key: 'furniture',
          label: getStylingOptionLabelLocalized(
            furnitureOptId,
            getStylingOptionLabel(furnitureOptId, opt?.label_en),
            locale,
          ),
          source: furnitureImg,
          isContain: true,
        });
      }
    }
    return items;
  }, [
    baseRecipeId,
    cloudArtStyle,
    cloudReferences,
    confirmSheetOpen,
    customUploads,
    isStudioSheet,
    locale,
    makeupIntensity,
    selectedPresetId,
    selection.body_type,
    selection.furniture,
    subjects,
    t,
    taxonomy,
  ]);

  const confirmPromptSummaryItems = useMemo(() => {
    if (!confirmSheetOpen) return [];
    const items: { key: string; categoryLabel: string; valueLabel: string; swatch?: string }[] = [];
    const hasBodyMedia = Boolean(
      selection.body_type?.[0] && resolveBuiltInOptionImage('body_type', selection.body_type[0]),
    );
    const hasFurnitureMedia = Boolean(
      !isStudioSheet &&
        !customUploads.furniture &&
        !cloudReferences.furniture &&
        selection.furniture?.[0] &&
        resolveBuiltInOptionImage('furniture', selection.furniture[0]),
    );
    const summaryCategories = isStudioSheet
      ? THREE_VIEW_ALLOWED_CATEGORIES
      : [
          'makeup',
          'hair',
          'hair_colour',
          'costume',
          'accessory',
          'pose',
          'body_type',
          'furniture',
          'animal',
          'scene',
          'lighting',
          'style',
        ];
    for (const catId of summaryCategories) {
      if (isStudioSheet && !isCategoryAllowedInThreeView(catId)) continue;
      if (catId === 'body_type' && hasBodyMedia) continue;
      if (catId === 'furniture' && hasFurnitureMedia) continue;
      if (catId === 'style' && cloudArtStyle) continue;
      const slot = STYLING_MENU_CATEGORY_BY_ID.get(catId)?.slot;
      if (slot && (customUploads[slot] || cloudReferences[slot])) continue;
      const optId = selection[catId]?.[0];
      if (!optId) continue;
      const opt = findStylingOption(taxonomy, catId, optId);
      const baseValueLabel = getStylingOptionLabelLocalized(
        optId,
        getStylingOptionLabel(optId, opt?.label_en),
        locale,
      );
      const showIntensity =
        catId === 'makeup' &&
        makeupIntensity !== DEFAULT_MAKEUP_INTENSITY &&
        shouldShowMakeupIntensityControl({
          hasMakeupSelectionOrRef: true,
          selectedMakeupId: optId,
        });
      items.push({
        key: catId,
        categoryLabel: getStylingCategoryLabelLocalized(
          catId,
          getStylingCategoryLabel(catId),
          locale,
        ),
        valueLabel: showIntensity
          ? `${baseValueLabel} ${getMakeupIntensityLabelLocalized(makeupIntensity, getMakeupIntensityLabel(makeupIntensity), locale)}`
          : baseValueLabel,
        swatch: opt?.swatch,
      });
    }
    return items;
  }, [cloudArtStyle, cloudReferences, confirmSheetOpen, customUploads, isStudioSheet, locale, makeupIntensity, selection, taxonomy]);

  const readinessCheck = useMemo(() => {
    const activeRefCount = countDistinctActiveVisualRefs(
      customUploads,
      cloudReferences,
      isStudioSheet,
    );
    return validateStylingReadiness({
      subjectCount: subjects.length,
      activeReferenceCount: activeRefCount,
      maxSubjectImages: stylingBudget.maxSubjectImages,
      maxTotalImages: stylingBudget.maxTotalImages,
      aspectRatio: effectiveSubmitAspectRatio,
      outputViewMode,
      locale,
    });
  }, [
    cloudReferences,
    customUploads,
    effectiveSubmitAspectRatio,
    isStudioSheet,
    locale,
    outputViewMode,
    stylingBudget.maxSubjectImages,
    stylingBudget.maxTotalImages,
    subjects.length,
  ]);

  const applyGuidedLivePortraitAfterImport = () => {
    if (props.guideMode === 'onboarding_live_portrait' && !guideDismissed) {
      setOutputViewMode('single');
      setActiveCat(null);
      setPrompt((prev) => (prev.trim() ? prev : ONBOARDING_LIVE_SCREENSHOT_PROMPT));
    }
  };

  const replaceWithSingleSubject = (
    uri: string | number,
    opts?: { meta?: { bytes?: number; mimeType?: string }; closeSheet?: boolean; guided?: boolean },
  ) => {
    setSubjectState({
      items: [{ id: makeSubjectDraftId('subj'), uri, remoteUrl: undefined, meta: opts?.meta }],
      activeIndex: 0,
    });
    setFailedSubjectUris({});
    if (opts?.guided) {
      applyGuidedLivePortraitAfterImport();
    }
    if (opts?.closeSheet) {
      setPhotoSheetOpen(false);
    }
    setPreviewTarget(null);
  };

  const handleRemoveSubject = (index: number) => {
    void Haptics.selectionAsync().catch(() => undefined);
    if (subjects.length <= 1) {
      setFailedSubjectUris({});
    }
    setSubjectState((prev) => {
      if (index < 0 || index >= prev.items.length) return prev;
      const nextItems = prev.items.filter((_, i) => i !== index);
      let nextIndex = prev.activeIndex;
      if (nextItems.length === 0) {
        nextIndex = 0;
      } else if (index < nextIndex) {
        nextIndex = Math.max(0, nextIndex - 1);
      } else if (nextIndex >= nextItems.length) {
        nextIndex = nextItems.length - 1;
      }
      return { items: nextItems, activeIndex: nextIndex };
    });
  };

  const runPickSubjectsFromAlbum = async (mode: 'append' | 'replace' = 'replace') => {
    if (pickingSubjects) return;
    const isAppend = mode === 'append' && subjects.length > 0;
    const limit = isAppend
      ? activeBudget.remainingSubjectSlots
      : Math.max(1, activeBudget.allowedSubjectMax);
    if (limit <= 0) {
      showToast(
        t('styling.totalLimitToast', { max: activeBudget.maxTotalImages }),
        'info',
      );
      return;
    }
    setPickingSubjects(true);
    try {
      const res = await pickValidatedAlbumImages({
        limit,
        maxLimit: activeBudget.maxSubjectImages,
      });
      if (res.status === 'canceled') return;
      if (res.status === 'error') {
        showToast(res.reason, 'error');
        return;
      }
      if (res.skippedCount > 0 && res.firstError) {
        showToast(
          t('albumImport.skippedImages', {
            count: res.skippedCount,
            reason: res.firstError,
          }),
          'info',
        );
      }
      const nextDrafts: StylingSubjectDraft[] = res.images.map((cand, idx) => ({
        id: makeSubjectDraftId(`subj-${idx}`),
        uri: cand.uri,
        remoteUrl: undefined,
        meta: {
          bytes: cand.bytes > 0 ? cand.bytes : undefined,
          mimeType: cand.mimeType,
        },
      }));
      if (isAppend) {
        const seen = new Set(subjects.map((item) => subjectKey(item.uri)));
        const uniqueIncoming = nextDrafts.filter((item) => {
          const key = subjectKey(item.uri);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        if (uniqueIncoming.length === 0) {
          return;
        }
        const cap = Math.max(subjects.length, activeBudget.allowedSubjectMax);
        setSubjectState((prev) => {
          const prevSeen = new Set(prev.items.map((item) => subjectKey(item.uri)));
          const added = uniqueIncoming.filter((item) => {
            const key = subjectKey(item.uri);
            if (prevSeen.has(key)) return false;
            prevSeen.add(key);
            return true;
          });
          if (added.length === 0) return prev;
          const merged = [...prev.items, ...added].slice(0, Math.max(prev.items.length, cap));
          return {
            items: merged,
            activeIndex: prev.items.length < merged.length ? prev.items.length : merged.length - 1,
          };
        });
      } else {
        setSubjectState({ items: nextDrafts, activeIndex: 0 });
        setFailedSubjectUris({});
      }
      applyGuidedLivePortraitAfterImport();
      setPhotoSheetOpen(false);
      setPreviewTarget(null);
    } finally {
      setPickingSubjects(false);
    }
  };

  const handlePickSubjectsFromAlbum = (mode: 'append' | 'replace' = 'replace') => {
    likenessConsent.ensureConsent(() => {
      void runPickSubjectsFromAlbum(mode);
    });
  };

  const runTakeSubjectPhoto = async () => {
    const maxCap = Math.max(0, activeBudget.allowedSubjectMax);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.granted) {
        const res = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.9,
        });
        if (!res.canceled && res.assets[0]) {
          const asset = res.assets[0];
          const metaInfo = await resolveLocalFileMeta({
            uri: asset.uri,
            knownBytes: asset.fileSize,
            knownMime: asset.mimeType,
            fallbackMime: 'image/jpeg',
          });
          const optimized = await optimizeLocalImageForUpload({
            uri: asset.uri,
            bytes: metaInfo.bytes > 0 ? metaInfo.bytes : asset.fileSize,
            mimeType: metaInfo.mimeType,
            width: asset.width > 0 ? asset.width : undefined,
            height: asset.height > 0 ? asset.height : undefined,
          });
          const effectiveBytes = optimized.bytes ?? (metaInfo.bytes > 0 ? metaInfo.bytes : asset.fileSize);
          if (effectiveBytes && effectiveBytes > 0) {
            const check = validateImageCandidate(
              { bytes: effectiveBytes, mimeType: optimized.mimeType },
              locale,
            );
            if (!check.ok) {
              showToast(check.reason || t('onboarding.imageInvalid'), 'error');
              return;
            }
          }
          const draft: StylingSubjectDraft = {
            id: makeSubjectDraftId('cam'),
            uri: optimized.uri,
            remoteUrl: undefined,
            meta: {
              bytes: effectiveBytes,
              mimeType: optimized.mimeType,
            },
          };
          if (subjects.length > 0 && subjects.length >= maxCap) {
            showToast(
              t('styling.totalLimitToast', { max: activeBudget.maxTotalImages }),
              'info',
            );
            return;
          }
          setSubjectState((prev) => {
            if (prev.items.length === 0) {
              return { items: [draft], activeIndex: 0 };
            }
            if (prev.items.length >= maxCap) {
              return prev;
            }
            const merged = [...prev.items, draft];
            return { items: merged, activeIndex: merged.length - 1 };
          });
          if (subjects.length === 0) {
            setFailedSubjectUris({});
          }
          applyGuidedLivePortraitAfterImport();
          setPhotoSheetOpen(false);
          setPreviewTarget(null);
          return;
        }
        return;
      }
    } catch (err) {
      const diag = summarizeDiagnosticError(err);
      console.warn('[StylingWorkbench] take subject photo failed', {
        dataMode,
        ...diag,
      });
    }
    if (dataMode === 'live') {
      showToast(t('styling.cameraUnavailable'), 'error');
      return;
    }
    if (subjects.length === 0) {
      replaceWithSingleSubject(MEDIA_ASSETS.starmiroModelBase as number, { closeSheet: true });
      return;
    }
    if (subjects.length >= maxCap) {
      showToast(
        t('styling.totalLimitToast', { max: activeBudget.maxTotalImages }),
        'info',
      );
      return;
    }
    const existingKeys = new Set(subjects.map((item) => subjectKey(item.uri)));
    const fallbackCandidates: number[] = [
      MEDIA_ASSETS.starmiroModelBase as number,
      MEDIA_ASSETS.starmiroHomeKnit as number,
    ];
    const nextAsset = fallbackCandidates.find((asset) => !existingKeys.has(subjectKey(asset)));
    if (nextAsset === undefined) {
      setPhotoSheetOpen(false);
      return;
    }
    setSubjectState((prev) => {
      if (prev.items.length >= maxCap) return prev;
      if (prev.items.some((item) => subjectKey(item.uri) === subjectKey(nextAsset))) return prev;
      const merged = [
        ...prev.items,
        { id: makeSubjectDraftId('mock-cam'), uri: nextAsset },
      ];
      return { items: merged, activeIndex: merged.length - 1 };
    });
    setPhotoSheetOpen(false);
  };

  const handleTakeSubjectPhoto = () => {
    likenessConsent.ensureConsent(() => {
      void runTakeSubjectPhoto();
    });
  };

  const commitCustomUpload = (
    slot: StylingRefSlot,
    upload: NonNullable<StylingCustomUploadMap[StylingRefSlot]>,
  ) => {
    void Haptics.selectionAsync().catch(() => undefined);
    if (dataMode === 'live') {
      preuploadLocalImage(upload.uri, {
        tag: `styling-ref-${slot}`,
        knownMeta: { bytes: upload.bytes, mimeType: upload.mimeType },
      });
    }
    setImportedCustomUploads((prev) => ({ ...prev, [slot]: upload }));
    const nextDraft = applyCustomUploadToDraft({
      catId: slot === 'style' ? 'lighting' : slot,
      slot,
      upload,
      prevSelection: selection,
      prevReferences: cloudReferences,
      prevCustomUploads: customUploads,
    });
    setSelection(nextDraft.selection);
    setCloudReferences(nextDraft.references);
    setCustomUploads(nextDraft.customUploads);
    setSelectedPresetId(undefined);
    setPreviewTarget((prev) =>
      prev?.isCustomUpload && prev.slot === slot
        ? { ...prev, itemId: String(upload.uri), imageSource: upload.uri }
        : null,
    );
    requestAnimationFrame(() => {
      cardsRailScrollRef.current?.scrollTo({ x: 0, animated: true });
      propCardsRailRef.current?.scrollToOffset({ offset: 0, animated: true });
    });
  };

  const handlePickCustomReference = async (slot: StylingRefSlot) => {
    const isReplacingExistingSlot = Boolean(customUploads[slot] || cloudReferences[slot]);
    if (!isReplacingExistingSlot && stylingBudget.totalCount >= stylingBudget.maxTotalImages) {
      showToast(
        t('styling.totalLimitToast', { max: stylingBudget.maxTotalImages }),
        'info',
      );
      return;
    }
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
      const optimized = await optimizeLocalImageForUpload({
        uri: asset.uri,
        bytes: metaInfo.bytes > 0 ? metaInfo.bytes : asset.fileSize,
        mimeType: metaInfo.mimeType,
        width: asset.width > 0 ? asset.width : undefined,
        height: asset.height > 0 ? asset.height : undefined,
      });
      const effectiveBytes = optimized.bytes ?? (metaInfo.bytes > 0 ? metaInfo.bytes : asset.fileSize);
      if (effectiveBytes && effectiveBytes > 0) {
        const check = validateImageCandidate(
          { bytes: effectiveBytes, mimeType: optimized.mimeType },
          locale,
        );
        if (!check.ok) {
          showToast(check.reason || t('styling.refInvalid'), 'error');
          return;
        }
      }
      commitCustomUpload(slot, {
        uri: optimized.uri,
        bytes: effectiveBytes,
        mimeType: optimized.mimeType,
      });
    } catch (err) {
      const diag = summarizeDiagnosticError(err);
      console.warn('[StylingWorkbench] pick custom reference failed', {
        slot,
        dataMode,
        ...diag,
      });
      if (dataMode === 'mock') {
        commitCustomUpload(slot, { uri: MEDIA_ASSETS.starmiroHomeKnit as number });
        return;
      }
      showToast(t('styling.refPickFailed'), 'error');
    }
  };

  const applyPresetSelection = (presetId: string) => {
    const preset = STYLING_PRESET_BY_ID.get(presetId);
    if (!preset) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setSelectedPresetId(preset.id);
    setBaseRecipeId(preset.id);
    const nextDraft = applyPresetToStylingDraft({
      preset: { ...preset, references: {} },
      prevSelection: selection,
      prevReferences: cloudReferences,
      prevCustomUploads: customUploads,
      locks,
    });
    setSelection(nextDraft.selection);
    setCloudReferences(nextDraft.references);
    setCustomUploads(nextDraft.customUploads);
    if (!locks.style) {
      setCloudArtStyle(null);
    }
  };

  const activeGuideStep = useMemo(
    () =>
      resolveOnboardingStudioGuideStep({
        guideMode: props.guideMode,
        dismissed: guideDismissed,
        hasSubject: Boolean(subjectUri),
        isResultMode: false,
        isRetouchMode,
        isGenerating,
        hasActiveCategoryTray: activeCat !== null,
      }),
    [
      activeCat,
      guideDismissed,
      isGenerating,
      isRetouchMode,
      props.guideMode,
      subjectUri,
    ],
  );
  const onGuideStepChange = props.onGuideStepChange;
  useEffect(() => {
    onGuideStepChange?.(activeGuideStep);
  }, [activeGuideStep, onGuideStepChange]);

  const toggleTaxonomyOption = (
    catId: string,
    optionId: string,
    slot?: StylingRefSlot,
  ) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setSelectedPresetId(undefined);
    const currentSelected = selection[catId]?.[0] === optionId;

    if (currentSelected) {
      const nextSelection = { ...selection };
      delete nextSelection[catId];
      setSelection(nextSelection);
      if (
        !hasAnyStylingDraftSelection({
          selection: nextSelection,
          references: cloudReferences,
          customUploads,
          cloudArtStyle,
        })
      ) {
        setBaseRecipeId(undefined);
      }
      return;
    }

    const nextDraft = applyStylingOptionToDraft({
      catId,
      optionId,
      slot,
      prevSelection: selection,
      prevReferences: cloudReferences,
      prevCustomUploads: customUploads,
    });
    setSelection(nextDraft.selection);
    setCloudReferences(nextDraft.references);
    setCustomUploads(nextDraft.customUploads);
    if (catId === 'style') {
      setCloudArtStyle(null);
    }
  };

  const randomizeUnlocked = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    setSelectedPresetId(undefined);
    setBaseRecipeId(undefined);
    const nextDraft = randomizeUnlockedStylingDraft({
      taxonomy,
      prevSelection: selection,
      prevReferences: cloudReferences,
      prevCustomUploads: customUploads,
      locks,
      includeTemplateUrls: false,
    });
    setSelection(nextDraft.selection);
    setCloudReferences(nextDraft.references);
    setCustomUploads(nextDraft.customUploads);
    if (!locks.style) {
      setCloudArtStyle(null);
    }
    setPreviewTarget(null);
  };

  const handlePickRetouchReferences = async () => {
    if (pickingRetouchRefs) return;
    const remainingSlots = retouchBudget.remainingRetouchReferenceSlots;
    if (remainingSlots <= 0) {
      showToast(
        !retouchBudget.retouchSupportsMultipleReferences
          ? t('styling.retouchSingleRefToast')
          : t('styling.totalLimitToast', { max: retouchBudget.maxTotalImages }),
        'info',
      );
      return;
    }
    setPickingRetouchRefs(true);
    try {
      const res = await pickValidatedAlbumImages({
        limit: remainingSlots,
        maxLimit: MAX_STYLING_TOTAL_IMAGES - 1,
      });
      if (res.status === 'canceled') return;
      if (res.status === 'error') {
        showToast(res.reason, 'error');
        return;
      }
      if (res.skippedCount > 0 && res.firstError) {
        showToast(
          t('albumImport.skippedImages', {
            count: res.skippedCount,
            reason: res.firstError,
          }),
          'info',
        );
      }
      setRetouchReferences((prev) => {
        const seen = new Set(prev.map((item) => subjectKey(item.uri)));
        const next = [...prev];
        for (const cand of res.images) {
          if (next.length >= retouchBudget.allowedRetouchReferenceMax) break;
          if (!cand.uri || seen.has(cand.uri)) continue;
          seen.add(cand.uri);
          next.push({
            uri: cand.uri,
            bytes: cand.bytes > 0 ? cand.bytes : undefined,
            mimeType: cand.mimeType,
          });
        }
        return next;
      });
    } finally {
      setPickingRetouchRefs(false);
    }
  };

  const handleOpenRetouchSourcePicker = () => {
    if (pickingRetouchRefs) return;
    if (retouchBudget.remainingRetouchReferenceSlots <= 0) {
      showToast(
        !retouchBudget.retouchSupportsMultipleReferences
          ? t('styling.retouchSingleRefToast')
          : t('styling.totalLimitToast', { max: retouchBudget.maxTotalImages }),
        'info',
      );
      return;
    }
    Keyboard.dismiss();
    setRetouchSourceSheetOpen(true);
  };

  const handleOpenRetouchTemplateFrameSheet = () => {
    setRetouchSourceSheetOpen(false);
    Keyboard.dismiss();
    setRetouchTemplateSheetOpen(true);
  };

  const handleAddRetouchTemplateFrame = (candidate: StylingCustomUploadItem) => {
    if (retouchBudget.remainingRetouchReferenceSlots <= 0) {
      showToast(
        !retouchBudget.retouchSupportsMultipleReferences
          ? t('styling.retouchSingleRefToast')
          : t('styling.totalLimitToast', { max: retouchBudget.maxTotalImages }),
        'info',
      );
      return;
    }
    setRetouchReferences((prev) => {
      const res = appendRetouchTemplateFrameReference({
        current: prev,
        candidate,
        maxReferences: retouchBudget.allowedRetouchReferenceMax,
        supportsMultipleReferences: retouchBudget.retouchSupportsMultipleReferences,
        maxTotalImages: retouchBudget.maxTotalImages,
        locale,
      });
      if (!res.ok) {
        return prev;
      }
      return res.next;
    });
  };

  const handleEnterRetouchCloudPick = () => {
    setRetouchSourceSheetOpen(false);
    Keyboard.dismiss();
    retouchCloudSnapshotRef.current = retouchReferences.map((item) => ({ ...item }));
    if (!cloudBrowseSeed) {
      setCloudBrowseSeed(createPublicStyleBrowseSeed());
    }
    const nextCat = retouchCloudCategories.some((cat) => cat.slot === retouchCloudCat)
      ? retouchCloudCat
      : (retouchCloudCategories[0]?.slot ?? 'costume');
    setRetouchCloudCat(nextCat);
    setRetouchCloudPropFilter('all');
    setPreviewTarget(null);
    setRetouchCloudPickMode(true);
  };

  const handleCancelRetouchCloudPick = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    setRetouchReferences(retouchCloudSnapshotRef.current);
    setRetouchCloudPickMode(false);
    setActiveCat(STYLING_RETOUCH_CATEGORY_ID);
    setPreviewTarget(null);
  };

  const handleConfirmRetouchCloudPick = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    setRetouchCloudPickMode(false);
    setActiveCat(STYLING_RETOUCH_CATEGORY_ID);
    setPreviewTarget(null);
  };

  const handleToggleRetouchCloudItem = (candidate: StylingCustomUploadItem) => {
    const res = toggleRetouchCloudReference({
      current: retouchReferences,
      candidate,
      maxReferences: retouchBudget.allowedRetouchReferenceMax,
      supportsMultipleReferences: retouchBudget.retouchSupportsMultipleReferences,
      maxTotalImages: retouchBudget.maxTotalImages,
    });
    if (res.action === 'limit_reached') {
      showToast(res.reason, 'info');
      return;
    }
    void Haptics.selectionAsync().catch(() => undefined);
    const key = getRetouchReferenceKey(candidate);
    setRetouchReferences(res.next);
    if (res.action === 'added') {
      setPreviewTarget({
        catId: activeCloudSlot,
        itemId: key,
        title: candidate.title || t('styling.cloudAssetDefault'),
        imageSource: candidate.uri,
        isContain: Boolean(candidate.isContain || candidate.isStudioGrey),
        isStudioGrey: Boolean(candidate.isStudioGrey),
      });
    } else if (previewTarget?.itemId === key) {
      setPreviewTarget(null);
    }
  };

  const handlePreviewRetouchQueueItem = (item: StylingCustomUploadItem) => {
    const key = getRetouchReferenceKey(item);
    setPreviewTarget({
      catId: item.publicAsset?.usage ?? activeCloudSlot,
      itemId: key,
      title: item.title || t('styling.retouchRefDefault'),
      imageSource: item.uri,
      isContain: Boolean(item.isContain || item.isStudioGrey),
      isStudioGrey: Boolean(item.isStudioGrey),
    });
  };

  const handleRemoveRetouchReference = (index: number) => {
    setRetouchReferences((prev) => prev.filter((_, i) => i !== index));
  };

  const handleResetDraft = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    clearStylingDraft(storageScope ?? undefined);
    setSubjectState({ items: [], activeIndex: 0 });
    setSelectedPresetId(undefined);
    setBaseRecipeId(undefined);
    setSelection({});
    setCloudReferences({});
    setCloudArtStyle(null);
    setCustomUploads({});
    setImportedCustomUploads({});
    setLocks({});
    setMakeupIntensity(DEFAULT_MAKEUP_INTENSITY);
    setOutputViewMode(props.initialOutputViewMode ?? DEFAULT_STYLING_OUTPUT_VIEW_MODE);
    setTierId('fast');
    setAspectRatio(DEFAULT_STYLING_ASPECT_RATIO);
    setPrompt('');
    setRetouchPrompt('');
    setRetouchReferences([]);
    setPreviewTarget(null);
    showToast(t('styling.draftResetToast'), 'info');
  };

  const handleStartRetouchGenerate = async (promptOverride?: string) => {
    const effectiveRetouchPrompt = promptOverride ?? retouchPrompt;
    const effectiveHasRetouch = hasRetouchDraftInput({
      prompt: effectiveRetouchPrompt,
      references: retouchReferences,
    });
    if (stylingSubmitGuardRef.current || isGenerating || !effectiveHasRetouch) return;
    if (promptOverride !== undefined && promptOverride !== retouchPrompt) {
      setRetouchPrompt(promptOverride);
    }
    if (retouchBudget.hasOverflow) {
      showToast(
        !retouchBudget.retouchSupportsMultipleReferences && retouchReferences.length > 1
          ? t('styling.retouchSingleRefError')
          : retouchBudget.retouchSupportsMultipleReferences &&
              retouchReferences.length > retouchBudget.maxRetouchReferences
            ? t('styling.retouchMaxRefError', { max: retouchBudget.maxRetouchReferences })
            : t('styling.totalLimitToast', { max: retouchBudget.maxTotalImages }),
        'error',
      );
      return;
    }
    Keyboard.dismiss();
    if (subjects.length === 0 || !subjectUri) {
      showToast(t('styling.uploadSubjectRetouch'), 'info');
      setPhotoSheetOpen(true);
      return;
    }
    stylingSubmitGuardRef.current = true;
    setDispatchingSubmit(true);
    try {
      const title = buildRetouchTaskTitle(effectiveRetouchPrompt, retouchReferences.length > 0);
      const navigateToWorks = () => {
        setRetouchSpecSheetOpen(false);
        setPreviewTarget(null);
        router.dismissTo('/works');
      };
      const ok = await generateStylingPreview(
        {
          source: 'retouch',
          subjectUri: subjects[0].uri,
          remoteSubjectUrl: subjects[0].remoteUrl,
          subjectMeta: subjects[0].meta,
          subjectItems: subjects.map((item) => ({
            uri: item.uri,
            remoteUrl: item.remoteUrl,
            meta: item.meta,
          })),
          tierId,
          aspectRatio: effectiveAspectRatio,
          selection: {},
          references: {},
          retouchReferenceUploads: retouchReferences,
          prompt: effectiveRetouchPrompt,
          title,
        },
        { onRetrySubmitted: navigateToWorks },
      );
      if (ok) {
        navigateToWorks();
      }
    } finally {
      stylingSubmitGuardRef.current = false;
      setDispatchingSubmit(false);
    }
  };

  const handleStartGenerate = async (promptOverride?: string) => {
    if (stylingSubmitGuardRef.current || isGenerating) return;
    if (!subjectUri) {
      setConfirmSheetOpen(false);
      setPhotoSheetOpen(true);
      return;
    }
    const effectivePrompt = promptOverride ?? prompt;
    if (promptOverride !== undefined && promptOverride !== prompt) {
      setPrompt(promptOverride);
    }
    stylingSubmitGuardRef.current = true;
    setDispatchingSubmit(true);
    try {
      const activeRecipeId = selectedPresetId ?? baseRecipeId;
      const activePreset = activeRecipeId
        ? STYLING_PRESET_BY_ID.get(activeRecipeId)
        : undefined;
      const isOnboardingLivePortrait = props.guideMode === 'onboarding_live_portrait';
      const title =
        (activePreset
          ? getStylingPresetLabelLocalized(activePreset.id, activePreset.label, locale)
          : undefined) ??
        (activeRecipeTags[0]?.label ||
          (isOnboardingLivePortrait
            ? t('styling.defaultLiveLookTitle')
            : t('styling.defaultCustomLookTitle')));
      const navigateToWorks = () => {
        setGuideDismissed(true);
        setConfirmSheetOpen(false);
        setPreviewTarget(null);
        router.dismissTo('/works');
      };
      const ok = await generateStylingPreview(
        {
          outputViewMode,
          subjectUri: subjects[0].uri,
          remoteSubjectUrl: subjects[0].remoteUrl,
          subjectMeta: subjects[0].meta,
          subjectItems: subjects.map((item) => ({
            uri: item.uri,
            remoteUrl: item.remoteUrl,
            meta: item.meta,
          })),
          tierId,
          aspectRatio: effectiveSubmitAspectRatio,
          selection,
          references: cloudReferences,
          cloudArtStyle: isStudioSheet ? null : cloudArtStyle,
          customUploadSlots: customUploads,
          makeupIntensity,
          presetId: selectedPresetId,
          recipePresetId: activeRecipeId,
          prompt: effectivePrompt,
          title,
          autoSaveAsDefaultIdentity: isOnboardingLivePortrait,
        },
        { onRetrySubmitted: navigateToWorks },
      );
      if (ok) {
        navigateToWorks();
      }
    } finally {
      stylingSubmitGuardRef.current = false;
      setDispatchingSubmit(false);
    }
  };

  const canSkipConfirmForOnboarding =
    props.guideMode === 'onboarding_live_portrait' &&
    outputViewMode === 'single' &&
    Boolean(subjectUri);

  const imperativeHandlersRef = useRef<StylingWorkbenchHandle>({
    handleHeaderAction() {},
    handleBackPress() {
      return false;
    },
  });
  useEffect(() => {
    imperativeHandlersRef.current = {
      handleHeaderAction() {
        if (retouchCloudPickMode) {
          handleConfirmRetouchCloudPick();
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
        if (canSkipConfirmForOnboarding) {
          void handleStartGenerate(
            prompt.trim() ? prompt : ONBOARDING_LIVE_SCREENSHOT_PROMPT,
          );
          return;
        }
        setConfirmSheetOpen(true);
      },
      handleBackPress() {
        if (retouchTemplateSheetOpen) {
          setRetouchTemplateSheetOpen(false);
          return true;
        }
        if (retouchSourceSheetOpen) {
          setRetouchSourceSheetOpen(false);
          return true;
        }
        if (retouchCloudPickMode) {
          handleCancelRetouchCloudPick();
          return true;
        }
        return false;
      },
    };
  });

  useImperativeHandle(
    props.workbenchRef,
    () => ({
      handleHeaderAction: () => imperativeHandlersRef.current.handleHeaderAction(),
      handleBackPress: () => imperativeHandlersRef.current.handleBackPress?.() ?? false,
    }),
    [],
  );

  const isPreviewSelected = useMemo(
    () =>
      isStylingPreviewSelected({
        previewTarget,
        selectedPresetId,
        selection,
        references: cloudReferences,
        customUploads,
        cloudArtStyle,
      }),
    [cloudArtStyle, cloudReferences, customUploads, previewTarget, selectedPresetId, selection],
  );
  const isSubjectImageFailed =
    subjectUri !== null && Boolean(failedSubjectUris[subjectKey(subjectUri)]);
  const activeCatLocked = Boolean(activeCat && locks[activeCat]);
  const hasCustomSlotUpload = Boolean(activeSlot && customUploads[activeSlot]);
  const activeImportedUpload = activeSlot ? importedCustomUploads[activeSlot] : undefined;
  const railMode = resolveStylingRailMode(activeMenuSpec?.id ?? '');
  const canClearActiveCat = activeMenuSpec
    ? hasStylingCategorySelection({
        catId: activeMenuSpec.id,
        slot: activeMenuSpec.slot,
        subCategoryId: activeMenuSpec.subCategoryId,
        selectedPresetId,
        baseRecipeId,
        selection,
        references: cloudReferences,
        customUploads,
        cloudArtStyle,
      }) || Boolean(activeSlot && importedCustomUploads[activeSlot])
    : false;

  const handleClearActiveCategory = () => {
    if (!activeMenuSpec || !canClearActiveCat) return;
    void Haptics.selectionAsync().catch(() => undefined);
    const nextDraft = clearStylingCategoryDraft({
      catId: activeMenuSpec.id,
      slot: activeMenuSpec.slot,
      subCategoryId: activeMenuSpec.subCategoryId,
      prevSelection: selection,
      prevReferences: cloudReferences,
      prevCustomUploads: customUploads,
      prevCloudArtStyle: cloudArtStyle,
      locks,
      prevSelectedPresetId: selectedPresetId,
      prevBaseRecipeId: baseRecipeId,
    });
    setSelection(nextDraft.selection);
    setCloudReferences(nextDraft.references);
    setCustomUploads(nextDraft.customUploads);
    setCloudArtStyle(nextDraft.cloudArtStyle ?? null);
    setSelectedPresetId(nextDraft.selectedPresetId);
    setBaseRecipeId(nextDraft.baseRecipeId);
    if (activeMenuSpec.id === 'preset' || activeMenuSpec.id === 'makeup') {
      if (activeMenuSpec.id === 'makeup' || !locks.makeup) {
        setMakeupIntensity(DEFAULT_MAKEUP_INTENSITY);
      }
    }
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
    viewModeStage: 'edit',
    hasResultEntry: false,
    hasSubject: Boolean(subjectUri),
    hasPreviewTarget: Boolean(previewTarget),
  });

  useEffect(() => {
    const prevMode = lastStageDisplayModeRef.current;
    const prevWidth = lastSyncedStageWidthRef.current;
    lastStageDisplayModeRef.current = stageDisplayMode;
    lastSyncedStageWidthRef.current = stageWidth;

    if (stageDisplayMode !== 'subject' || stageWidth <= 0 || subjects.length === 0) {
      programmaticScrollTargetRef.current = null;
      return;
    }

    const remountedOrResized = prevMode !== 'subject' || prevWidth !== stageWidth;
    if (remountedOrResized) {
      pagerIndexRef.current = safeActiveSubjectIndex;
      programmaticScrollTargetRef.current = null;
      if (subjects.length > 1) {
        subjectPagerRef.current?.scrollToOffset({
          offset: safeActiveSubjectIndex * stageWidth,
          animated: false,
        });
      }
      return;
    }

    if (safeActiveSubjectIndex !== pagerIndexRef.current) {
      const shouldAnimate = !reduceMotion && subjects.length > 1;
      programmaticScrollTargetRef.current = shouldAnimate ? safeActiveSubjectIndex : null;
      pagerIndexRef.current = safeActiveSubjectIndex;
      subjectPagerRef.current?.scrollToOffset({
        offset: safeActiveSubjectIndex * stageWidth,
        animated: shouldAnimate,
      });
    }
  }, [safeActiveSubjectIndex, subjects.length, stageWidth, stageDisplayMode, reduceMotion]);

  useEffect(() => {
    if (!hasMultipleSubjects || subjectStripViewportWidth <= 0) return;
    const itemCenter = safeActiveSubjectIndex * (48 + 8) + 24;
    subjectStripScrollRef.current?.scrollTo({
      x: Math.max(0, itemCenter - subjectStripViewportWidth / 2),
      animated: !reduceMotion,
    });
  }, [
    safeActiveSubjectIndex,
    hasMultipleSubjects,
    subjectStripViewportWidth,
    reduceMotion,
    isRetouchMode,
    keyboardVisible,
    stageDisplayMode,
  ]);

  const syncPagerIndexFromOffset = (offsetX: number, emitHaptic: boolean) => {
    if (stageWidth <= 0 || subjects.length <= 1) return;
    const liveIdx = Math.max(
      0,
      Math.min(subjects.length - 1, Math.round(offsetX / stageWidth)),
    );
    if (liveIdx !== pagerIndexRef.current) {
      pagerIndexRef.current = liveIdx;
      if (emitHaptic) {
        void Haptics.selectionAsync().catch(() => undefined);
      }
      setSubjectState((prev) =>
        prev.activeIndex === liveIdx ? prev : { ...prev, activeIndex: liveIdx },
      );
    }
  };

  const handleSubjectPagerScrollBeginDrag = () => {
    programmaticScrollTargetRef.current = null;
  };

  const handleSubjectPagerScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (stageWidth <= 0 || subjects.length <= 1) return;
    const offsetX = event.nativeEvent.contentOffset.x;
    if (programmaticScrollTargetRef.current !== null) {
      if (Math.abs(offsetX - programmaticScrollTargetRef.current * stageWidth) < 2) {
        programmaticScrollTargetRef.current = null;
      }
      return;
    }
    syncPagerIndexFromOffset(offsetX, true);
  };

  const handleSubjectPagerScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    programmaticScrollTargetRef.current = null;
    syncPagerIndexFromOffset(event.nativeEvent.contentOffset.x, false);
  };

  const handleSubjectImageLoad = (targetUri: string | number | null = subjectUri) => {
    if (targetUri === null) return;
    const key = subjectKey(targetUri);
    if (failedSubjectUris[key]) {
      setFailedSubjectUris((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleSubjectImageError = (targetUri: string | number | null = subjectUri) => {
    if (targetUri === null) return;
    const key = subjectKey(targetUri);
    setFailedSubjectUris((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };


  const retouchComposerNode = (
    <RetouchComposer
      prompt={retouchPrompt}
      onChangePrompt={setRetouchPrompt}
      references={retouchReferences}
      referenceSupported={Boolean(retouchRefSlot)}
      maxReferences={retouchBudget.allowedRetouchReferenceMax}
      maxRetouchReferences={retouchBudget.maxRetouchReferences}
      maxTotalImages={retouchBudget.maxTotalImages}
      supportsMultipleReferences={retouchBudget.retouchSupportsMultipleReferences}
      pickingReferences={pickingRetouchRefs}
      onPickReferences={handleOpenRetouchSourcePicker}
      onRemoveReference={handleRemoveRetouchReference}
      suggestions={RETOUCH_PROMPT_SUGGESTIONS}
      chipsLayout={retouchChipsLayout}
      onSelectSuggestion={(suggestionId) =>
        setRetouchPrompt((prev) => applyRetouchPromptSuggestion(prev, suggestionId))
      }
      specResolution={activeTierSpec.resolution}
      specAspectRatio={getStylingAspectRatioLabelLocalized(
        effectiveAspectRatio,
        formatStylingAspectRatioLabel(effectiveAspectRatio),
        locale,
      )}
      quotedCreditsLabel={stylingPriceLabel}
      onOpenSpecSheet={() => {
        Keyboard.dismiss();
        setRetouchSpecSheetOpen(true);
      }}
      canSubmit={
        hasRetouchInput && !retouchBudget.hasOverflow && !isGenerating && !dispatchingSubmit
      }
      submitting={dispatchingSubmit || isGenerating}
      onSubmit={() => void handleStartRetouchGenerate()}
      onSubmitPrompt={(latest) => void handleStartRetouchGenerate(latest)}
    />
  );

  return (
    <View style={styles.root}>
      <StylingStagePreview
        accent={accent}
        t={t}
        locale={locale}
        dataMode={dataMode}
        props={props}
        activeBudget={activeBudget}
        stylingBudget={stylingBudget}
        applyPresetSelection={applyPresetSelection}
        cloudArtStyle={cloudArtStyle}
        cloudReferences={cloudReferences}
        customUploads={customUploads}
        failedSubjectUris={failedSubjectUris}
        handleCancelRetouchCloudPick={handleCancelRetouchCloudPick}
        handleConfirmRetouchCloudPick={handleConfirmRetouchCloudPick}
        handlePickSubjectsFromAlbum={handlePickSubjectsFromAlbum}
        handlePreviewRetouchQueueItem={handlePreviewRetouchQueueItem}
        handleRemoveSubject={handleRemoveSubject}
        handleResetDraft={handleResetDraft}
        handleSubjectImageError={handleSubjectImageError}
        handleSubjectImageLoad={handleSubjectImageLoad}
        handleSubjectPagerScroll={handleSubjectPagerScroll}
        handleSubjectPagerScrollBeginDrag={handleSubjectPagerScrollBeginDrag}
        handleSubjectPagerScrollEnd={handleSubjectPagerScrollEnd}
        handleTakeSubjectPhoto={handleTakeSubjectPhoto}
        hasMultipleSubjects={hasMultipleSubjects}
        importedCustomUploads={importedCustomUploads}
        isPreviewSelected={isPreviewSelected}
        isRetouchMode={isRetouchMode}
        isStudioSheet={isStudioSheet}
        isSubjectImageFailed={isSubjectImageFailed}
        keyboardVisible={keyboardVisible}
        previewTarget={previewTarget}
        prompt={prompt}
        randomizeUnlocked={randomizeUnlocked}
        retouchComposer={retouchComposerNode}
        replaceWithSingleSubject={replaceWithSingleSubject}
        retouchCloudPickMode={retouchCloudPickMode}
        retouchReferences={retouchReferences}
        safeActiveSubjectIndex={safeActiveSubjectIndex}
        selectedPresetId={selectedPresetId}
        selection={selection}
        setBaseRecipeId={setBaseRecipeId}
        setCloudArtStyle={setCloudArtStyle}
        setCloudReferences={setCloudReferences}
        setCustomUploads={setCustomUploads}
        setPhotoSheetOpen={setPhotoSheetOpen}
        setPreviewTarget={setPreviewTarget}
        setSelectedPresetId={setSelectedPresetId}
        setSelection={setSelection}
        setStageHeight={setStageHeight}
        setStageWidth={setStageWidth}
        setSubjectState={setSubjectState}
        setSubjectStripViewportWidth={setSubjectStripViewportWidth}
        showToast={showToast}
        stageDisplayMode={stageDisplayMode}
        stageWidth={stageWidth}
        subjectPagerRef={subjectPagerRef}
        subjectStripScrollRef={subjectStripScrollRef}
        subjectUri={subjectUri}
        subjects={subjects}
        toggleTaxonomyOption={toggleTaxonomyOption}
      />

      {/* Unified Bottom Dock (Filter Tray + Category Toolbar) */}
      {!(isRetouchMode && keyboardVisible) ? (
        <View style={[styles.bottomDock, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          <>
            {activeGuideStep ? (
              <View style={styles.guideStrip}>
                <View style={[styles.guideStepBadge, { backgroundColor: accent.container }]}>
                  <Text style={[styles.guideStepText, { color: accent.onContainer }]}>
                    {activeGuideStep === 'pick_photo' ? '1/2' : '2/2'}
                  </Text>
                </View>
                <Text style={styles.guideStripText} numberOfLines={1}>
                  {activeGuideStep === 'pick_photo'
                    ? t('styling.guidePickPhoto')
                    : t('styling.guideReady')}
                </Text>
                <View style={styles.guideStripActions}>
                  {activeGuideStep === 'ready_to_generate' ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('styling.guideGenerateA11y')}
                      hitSlop={6}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => undefined);
                        const nextPrompt = prompt.trim() ? prompt : ONBOARDING_LIVE_SCREENSHOT_PROMPT;
                        setOutputViewMode('single');
                        if (canSkipConfirmForOnboarding) {
                          void handleStartGenerate(nextPrompt);
                          return;
                        }
                        setPrompt(nextPrompt);
                        setConfirmSheetOpen(true);
                      }}
                      style={({ pressed }) => [styles.guideActionBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.guideActionText}>{t('styling.guideGenerate')}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('styling.closeGuideA11y')}
                    hitSlop={6}
                    onPress={() => setGuideDismissed(true)}
                    style={({ pressed }) => [styles.guideCloseBtn, pressed && styles.pressed]}
                  >
                    <X size={14} color={COLORS.textSecondary} />
                  </Pressable>
                </View>
              </View>
            ) : null}
            {retouchCloudPickMode ? (
              <StylingRetouchCloudPickTray
                accent={accent}
                t={t}
                locale={locale}
                dataMode={dataMode}
                activeCloudSlot={activeCloudSlot}
                cloudBrowseSeed={cloudBrowseSeed}
                handleToggleRetouchCloudItem={handleToggleRetouchCloudItem}
                retouchBudget={retouchBudget}
                previewTarget={previewTarget}
                retouchCloudCategories={retouchCloudCategories}
                retouchCloudPropFilter={retouchCloudPropFilter}
                retouchReferences={retouchReferences}
                retouchSelectedKeys={retouchSelectedKeys}
                retouchSelectedSlots={retouchSelectedSlots}
                setRetouchCloudCat={setRetouchCloudCat}
                setRetouchCloudPropFilter={setRetouchCloudPropFilter}
              />
            ) : (
              <StylingOptionRails
                accent={accent}
                t={t}
                locale={locale}
                activeCat={activeCat}
                activeCatLocked={activeCatLocked}
                activeCloudSubcategory={activeCloudSubcategory}
                activeImportedUpload={activeImportedUpload}
                activeMenuSpec={activeMenuSpec}
                activeSlot={activeSlot}
                activeSlotSupported={activeSlotSupported}
                activeSubCategoryData={activeSubCategoryData}
                applyPresetSelection={applyPresetSelection}
                artStyleCardsRailRef={artStyleCardsRailRef}
                artStyleCatalog={artStyleCatalog}
                artStyleSubcategoryFilter={artStyleSubcategoryFilter}
                availablePresets={availablePresets}
                baseRecipeId={baseRecipeId}
                canClearActiveCat={canClearActiveCat}
                cardsRailScrollRef={cardsRailScrollRef}
                cloudArtStyle={cloudArtStyle}
                cloudCardsRailRef={cloudCardsRailRef}
                cloudCatalog={cloudCatalog}
                cloudReferences={cloudReferences}
                customUploads={customUploads}
                effectiveCategoryFilter={effectiveCategoryFilter}
                hairCategoryFilter={hairCategoryFilter}
                handleClearActiveCategory={handleClearActiveCategory}
                handlePickCustomReference={handlePickCustomReference}
                hasCustomSlotUpload={hasCustomSlotUpload}
                hasGuideStrip={Boolean(activeGuideStep)}
                hasRetouchInput={hasRetouchInput}
                isLiveArtStyleCat={isLiveArtStyleCat}
                isLiveCloudSlot={isLiveCloudSlot}
                isStudioSheet={isStudioSheet}
                makeupCategoryFilter={makeupCategoryFilter}
                makeupIntensity={makeupIntensity}
                presetCategories={presetCategories}
                previewTarget={previewTarget}
                propCardsRailRef={propCardsRailRef}
                propCategoryFilter={propCategoryFilter}
                railMode={railMode}
                selectedPresetId={selectedPresetId}
                selection={selection}
                setActiveCat={setActiveCat}
                setArtStyleBrowseSeed={setArtStyleBrowseSeed}
                setArtStyleSubcategoryFilter={setArtStyleSubcategoryFilter}
                setBaseRecipeId={setBaseRecipeId}
                setCloudArtStyle={setCloudArtStyle}
                setCloudBrowseSeeds={setCloudBrowseSeeds}
                setCloudReferences={setCloudReferences}
                setCloudSubcategoryFilters={setCloudSubcategoryFilters}
                setCustomUploads={setCustomUploads}
                setHairCategoryFilter={setHairCategoryFilter}
                setLocks={setLocks}
                setMakeupCategoryFilter={setMakeupCategoryFilter}
                setMakeupIntensity={setMakeupIntensity}
                setPresetCategoryFilter={setPresetCategoryFilter}
                setPreviewTarget={setPreviewTarget}
                setPropCategoryFilter={setPropCategoryFilter}
                setSelectedPresetId={setSelectedPresetId}
                setSelection={setSelection}
                showToast={showToast}
                stylingBudget={stylingBudget}
                subjects={subjects}
                toggleTaxonomyOption={toggleTaxonomyOption}
                visibleCategoryOptions={visibleCategoryOptions}
                visibleCloudCards={visibleCloudCards}
              />
            )}
          </>
        </View>
      ) : null}

      <StylingRetouchSheets
        accent={accent}
        t={t}
        handleAddRetouchTemplateFrame={handleAddRetouchTemplateFrame}
        handleEnterRetouchCloudPick={handleEnterRetouchCloudPick}
        handleOpenRetouchTemplateFrameSheet={handleOpenRetouchTemplateFrameSheet}
        handlePickRetouchReferences={handlePickRetouchReferences}
        pickingRetouchRefs={pickingRetouchRefs}
        retouchCloudCategories={retouchCloudCategories}
        retouchSourceSheetOpen={retouchSourceSheetOpen}
        retouchSpecSheetOpen={retouchSpecSheetOpen}
        retouchTemplateSheetOpen={retouchTemplateSheetOpen}
        setRetouchSourceSheetOpen={setRetouchSourceSheetOpen}
        setRetouchSpecSheetOpen={setRetouchSpecSheetOpen}
        setRetouchTemplateSheetOpen={setRetouchTemplateSheetOpen}
        specSelectors={
          <StylingSpecSelectors
            t={t}
            outputViewMode={outputViewMode}
            setOutputViewMode={setOutputViewMode}
            tierId={tierId}
            setTierId={setTierId}
            isStudioSheet={isStudioSheet}
            effectiveAspectRatio={effectiveAspectRatio}
            setAspectRatio={setAspectRatio}
            aspectRatioOptions={aspectRatioOptions}
          />
        }
      />

      <StylingConfirmSheets
        accent={accent}
        t={t}
        activeBudget={activeBudget}
        confirmMediaItems={confirmMediaItems}
        confirmPromptSummaryItems={confirmPromptSummaryItems}
        confirmSheetOpen={confirmSheetOpen}
        dailyFreeStyling={dailyFreeStyling}
        dataMode={dataMode}
        dispatchingSubmit={dispatchingSubmit}
        freeOnboardingSingleView={freeOnboardingSingleView}
        handlePickSubjectsFromAlbum={handlePickSubjectsFromAlbum}
        handleStartGenerate={handleStartGenerate}
        handleTakeSubjectPhoto={handleTakeSubjectPhoto}
        isGenerating={isGenerating}
        isSubjectImageFailed={isSubjectImageFailed}
        likenessConsentSheet={likenessConsent.sheet}
        photoSheetOpen={photoSheetOpen}
        pickingSubjects={pickingSubjects}
        prompt={prompt}
        props={props}
        readinessCheck={readinessCheck}
        replaceWithSingleSubject={replaceWithSingleSubject}
        setConfirmSheetOpen={setConfirmSheetOpen}
        setPhotoSheetOpen={setPhotoSheetOpen}
        setPrompt={setPrompt}
        specSelectors={
          <StylingSpecSelectors
            t={t}
            showViewMode
            outputViewMode={outputViewMode}
            setOutputViewMode={setOutputViewMode}
            tierId={tierId}
            setTierId={setTierId}
            isStudioSheet={isStudioSheet}
            effectiveAspectRatio={effectiveAspectRatio}
            setAspectRatio={setAspectRatio}
            aspectRatioOptions={aspectRatioOptions}
          />
        }
        stylingPriceLabel={stylingPriceLabel}
        subjects={subjects}
      />
    </View>
  );
}
