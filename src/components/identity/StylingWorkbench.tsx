import { getMediaBaseUrl } from '@/config/env';
import { useLikenessConsentGate } from '@/components/ui/LikenessConsentSheet';
import { normalizeTaxonomyMediaUrls } from '@/domain/influencer/media-url';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import {
  Accessibility,
  Armchair,
  Camera,
  Check,
  Clapperboard,
  Cloud,
  Gem,
  Images,
  LayoutGrid,
  Lock,
  Palette,
  PawPrint,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Shirt,
  Shuffle,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  Upload,
  User,
  WandSparkles,
  X,
} from 'lucide-react-native';
import {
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
  BackHandler,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getFemalePropMediaAsset } from '@/assets/female-prop-media';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import {
  canUseFreeOnboardingSingleView,
  shouldShowDailyFreeStylingBadge,
} from '@/domain/influencer/app-billing';
import {
  FEMALE_PROP_CATEGORIES,
  filterFemalePropOptions,
  type FemalePropCategoryId,
} from '@/domain/influencer/female-props';
import {
  appendRetouchTemplateFrameReference,
  resolveRetouchSourceSheetOptions,
} from '@/domain/influencer/retouch-template-frame';
import {
  DEFAULT_STYLING_ASPECT_RATIO,
  DEFAULT_STYLING_CLOUD_SUBCATEGORY,
  DEFAULT_STYLING_OUTPUT_VIEW_MODE,
  MAX_STYLING_TOTAL_IMAGES,
  STYLING_ART_STYLE_SUBCATEGORY_FILTERS,
  STYLING_CLOUD_SUBCATEGORY_FILTERS,
  THREE_VIEW_ALLOWED_CATEGORIES,
  THREE_VIEW_LOCKED_ASPECT_RATIO,
  applyCloudReferenceToDraft,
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
  resolveStylingBodyTypeAssetKey,
  resolveStylingImageBudget,
  resolveStylingPresetPreview,
  resolveStylingPreviewActionLabel,
  resolveStylingRailMode,
  resolveStylingStageDisplayMode,
  validateStylingReadiness,
  resolveStylingTierSpec,
  toggleRetouchCloudReference,
  type OnboardingStudioGuideStep,
  type StylingCloudArtStyle,
  type StylingCustomUploadItem,
  type StylingCustomUploadMap,
  type StylingGenerationTierId,
  type StylingGuideMode,
  type StylingOutputViewMode,
  type StylingPresetFilterId,
} from '@/domain/influencer/styling';
import {
  FEMALE_HAIRSTYLE_CATEGORIES,
  getFemaleHairstyleByAssetId,
  getFemaleHairstyleById,
  type FemaleHairstyleCategoryId,
} from '@/domain/influencer/hairstyles';
import {
  DEFAULT_MAKEUP_INTENSITY,
  FEMALE_MAKEUP_CATEGORIES,
  MAKEUP_INTENSITY_OPTIONS,
  getFemaleMakeupById,
  getMakeupIntensityLabel,
  shouldShowMakeupIntensityControl,
  type FemaleMakeupCategoryId,
  type MakeupIntensityId,
} from '@/domain/influencer/makeups';
import {
  publicStyleReferenceKey,
  selectPublicStyleAsset,
  toStylingPublicReference,
  type PublicStyleCard,
} from '@/domain/influencer/public-style-assets';
import {
  getArtStyleSubcategoryLabelLocalized,
  getCloudSubcategoryLabelLocalized,
  getMakeupIntensityLabelLocalized,
  getStylingAspectRatioLabelLocalized,
  getStylingCategoryLabelLocalized,
  getStylingOptionLabelLocalized,
  getStylingPresetCategoryLabelLocalized,
  getStylingPresetLabelLocalized,
} from '@/domain/influencer/styling-labels-en';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import { resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import { useLocale, useT } from '@/i18n';
import type { AppLocale } from '@/domain/influencer/app-edition';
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
  usePublicStyleCatalog,
} from '@/services/api/use-public-style-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { AspectRatioPicker } from '@/components/ui/AspectRatioPicker';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { RetouchCloudCatalogRail } from './RetouchCloudCatalogRail';
import { RetouchCloudPickBar } from './RetouchCloudPickBar';
import { RetouchComposer } from './RetouchComposer';
import { RetouchTemplateFrameSheet } from './RetouchTemplateFrameSheet';

export interface StylingWorkbenchHandle {
  handleHeaderAction: () => void;
  handleBackPress?: () => boolean;
}

interface StylingWorkbenchProps {
  active: boolean;
  initialOutputViewMode?: StylingOutputViewMode;
  guideMode?: StylingGuideMode;
  workbenchRef?: Ref<StylingWorkbenchHandle>;
  onResultModeChange?: (isResultMode: boolean) => void;
  onRetouchModeChange?: (isRetouchMode: boolean) => void;
  onGuideStepChange?: (step: OnboardingStudioGuideStep | null) => void;
}

interface PreviewTargetState {
  catId: string;
  itemId: string;
  title: string;
  imageSource: string | number;
  isContain: boolean;
  isStudioGrey?: boolean;
  isCustomUpload?: boolean;
  slot?: StylingRefSlot;
  cloudRef?: StylingReferenceInput;
  artStyle?: StylingCloudArtStyle;
}

const CLOUD_CONTAIN_SLOTS = new Set<StylingRefSlot>([
  'costume',
  'accessory',
  'pose',
  'furniture',
  'animal',
]);

function countDistinctActiveVisualRefs(
  customUploads: StylingCustomUploadMap,
  cloudReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>,
  isStudioSheet: boolean,
): number {
  const slots = new Set<StylingRefSlot>();
  for (const [k, v] of Object.entries(customUploads)) {
    const slot = k as StylingRefSlot;
    if (!v || (isStudioSheet && !isSlotAllowedInThreeView(slot))) continue;
    slots.add(slot);
  }
  for (const [k, v] of Object.entries(cloudReferences)) {
    const slot = k as StylingRefSlot;
    if (!v || (isStudioSheet && !isSlotAllowedInThreeView(slot))) continue;
    slots.add(slot);
  }
  return slots.size;
}

function buildCloudPreviewTarget(
  card: PublicStyleCard,
  slot: StylingRefSlot,
  catId: string = slot,
): PreviewTargetState | null {
  try {
    const selected = selectPublicStyleAsset(
      card.asset,
      slot,
      card.variant ?? card.asset.defaultVariant,
      card.title,
    );
    const ref = toStylingPublicReference(selected);
    return {
      catId,
      itemId: publicStyleReferenceKey(selected.ref),
      title: selected.title,
      imageSource: selected.imageUrl,
      isContain: CLOUD_CONTAIN_SLOTS.has(slot),
      slot,
      cloudRef: ref,
    };
  } catch {
    return null;
  }
}

function buildArtStylePreviewTarget(card: PublicStyleCard): PreviewTargetState | null {
  const variantKey = card.variant ?? card.asset.defaultVariant;
  const imageUrl =
    card.asset.variants.find((v) => v.key === variantKey)?.imageUrl ??
    card.asset.variants[0]?.imageUrl ??
    card.asset.imageUrl;
  if (!imageUrl) return null;
  const cardKey = publicStyleReferenceKey({
    asset_id: card.asset.id,
    revision: card.asset.revision,
    variant: variantKey,
    usage: 'style',
  });
  return {
    catId: 'style',
    itemId: cardKey,
    title: card.title,
    imageSource: imageUrl,
    isContain: false,
    artStyle: {
      key: cardKey,
      assetId: card.asset.id,
      title: card.title,
      description: card.asset.description ?? card.title,
      imageUrl,
      subCategory: card.asset.subCategory,
    },
  };
}

interface StylingSubjectDraft {
  id: string;
  uri: string | number;
  remoteUrl?: string;
  meta?: { bytes?: number; mimeType?: string };
}

function makeSubjectDraftId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function subjectKey(uri: string | number): string {
  return String(uri);
}

function resolveBuiltInOptionImage(category: string, optionId: string): string | number | undefined {
  if (category === 'body_type') {
    const assetKey = resolveStylingBodyTypeAssetKey(optionId);
    return assetKey ? (MEDIA_ASSETS[assetKey] as string | number) : undefined;
  }
  if (category === 'furniture') {
    return getFemalePropMediaAsset(optionId) as string | number | undefined;
  }
  return undefined;
}

function formatCredits(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function buildPresetPreviewTarget(
  presetId: string | undefined,
  locale: AppLocale = 'zh-CN',
): PreviewTargetState | null {
  const desc = resolveStylingPresetPreview(presetId);
  if (!desc) return null;
  return {
    catId: desc.catId,
    itemId: desc.itemId,
    title: getStylingPresetLabelLocalized(desc.itemId, desc.title, locale),
    imageSource: MEDIA_ASSETS[desc.previewAssetKey] as number,
    isContain: desc.isContain,
  };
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
    case 'lighting':
      return <Sun size={size} color={color} />;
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
      initial[slot] = createPublicStyleBrowseSeed();
    }
    return initial;
  });
  const [cloudArtStyle, setCloudArtStyle] = useState<StylingCloudArtStyle | null>(
    () => savedDraft?.cloudArtStyle ?? null,
  );
  const [artStyleSubcategoryFilter, setArtStyleSubcategoryFilter] = useState<string>('all');
  const [artStyleBrowseSeed, setArtStyleBrowseSeed] = useState<string>(() =>
    createPublicStyleBrowseSeed(),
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
    } catch {
      // Simulator fallback below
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
    } catch {
      if (dataMode === 'mock') {
        commitCustomUpload(slot, { uri: MEDIA_ASSETS.starmiroHomeKnit as number });
      }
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

  const renderBottomSubjectStrip = () => {
    if (!hasMultipleSubjects || keyboardVisible) return null;
    return (
      <View pointerEvents="box-none" style={styles.subjectStripCenterWrap}>
        <ScrollView
          ref={subjectStripScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onLayout={(e) => setSubjectStripViewportWidth(Math.round(e.nativeEvent.layout.width))}
          style={styles.subjectStripScroll}
          contentContainerStyle={styles.subjectStripContent}
        >
          {subjects.map((subj, idx) => {
            const active = idx === safeActiveSubjectIndex;
            const itemFailed = Boolean(failedSubjectUris[subjectKey(subj.uri)]);
            return (
              <Pressable
                key={subj.id}
                accessibilityRole="button"
                accessibilityLabel={t('styling.switchSubjectA11y', { index: idx + 1 })}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  setSubjectState((prev) => ({ ...prev, activeIndex: idx }));
                }}
                style={styles.subjectStripSlot}
              >
                <View
                  style={[
                    styles.subjectStripThumb,
                    active ? styles.subjectStripThumbActive : styles.subjectStripThumbInactive,
                  ]}
                >
                  {itemFailed ? (
                    <View style={styles.subjectStripFallback}>
                      <User size={18} color={COLORS.textMuted} />
                    </View>
                  ) : (
                    <Image
                      source={subj.uri}
                      accessibilityLabel=""
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      contentPosition="top"
                      cachePolicy="disk"
                      enforceEarlyResizing
                    />
                  )}
                  <View
                    pointerEvents="none"
                    style={[
                      styles.subjectStripThumbBorder,
                      active
                        ? [styles.subjectStripThumbBorderActive, { borderColor: accent.primary }]
                        : styles.subjectStripThumbBorderInactive,
                    ]}
                  />
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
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
          const activeMenuLabel = getStylingCategoryLabelLocalized(
            activeMenuSpec.id,
            activeMenuSpec.label,
            locale,
          );
          return (
            <Pressable
              key={`custom-upload-${activeSlot}`}
              accessibilityRole="button"
              accessibilityLabel={t('styling.importRefA11y', { label: activeMenuLabel })}
              accessibilityState={{ selected: picked }}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                setPreviewTarget({
                  catId: activeMenuSpec.id,
                  itemId,
                  title: t('styleDock.customLabel', { dim: activeMenuLabel }),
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
                  activeSlot === 'makeup' && styles.tplThumbSquare,
                  styles.tplThumbMedia,
                  previewing && styles.tplThumbPreview,
                  picked && { borderColor: accent.primary },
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
                  <View style={[styles.checkBadge, { backgroundColor: accent.primary }]}>
                    <Check size={12} color={accent.onPrimary} />
                  </View>
                ) : null}
              </View>
              <Text
                style={[styles.tplName, (picked || previewing) && { color: accent.light, fontWeight: '600' }]}
                numberOfLines={1}
              >
                {t('common.importFromAlbum')}
              </Text>
            </Pressable>
          );
        })()
      : null;

  const renderRetouchComposer = () => (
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

  const renderSpecSelectors = (opts?: { showViewMode?: boolean }) => (
    <>
      {opts?.showViewMode ? (
        <View style={styles.sheetSection}>
          <Text style={styles.sheetFieldLabel}>{t('styling.outputView')}</Text>
          <SegmentedTrack<StylingOutputViewMode>
            value={outputViewMode}
            onChange={setOutputViewMode}
            options={[
              { value: 'single', label: t('studio.viewSingle') },
              { value: 'three_view', label: t('studio.viewThree') },
              { value: 'six_view', label: t('studio.viewSix') },
            ]}
          />
        </View>
      ) : null}

      <View style={styles.sheetSection}>
        <Text style={styles.sheetFieldLabel}>{t('styling.outputTier')}</Text>
        <SegmentedTrack<StylingGenerationTierId>
          value={tierId}
          onChange={setTierId}
          options={[
            { value: 'fast', label: t('styling.tierFast') },
            { value: 'studio', label: t('styling.tierStudio') },
          ]}
        />
      </View>

      {!(opts?.showViewMode && isStudioSheet) ? (
        <View style={styles.sheetSection}>
          <Text style={styles.sheetFieldLabel}>{t('styling.aspectRatio')}</Text>
          <AspectRatioPicker
            value={effectiveAspectRatio}
            onChange={setAspectRatio}
            options={aspectRatioOptions}
          />
        </View>
      ) : null}
    </>
  );

  return (
    <View style={styles.root}>
      {/* Main Preview Stage */}
      <View style={styles.stageArea}>
        {/* Top Protagonist Stage */}
        <View
          onLayout={(event) => {
            const nextWidth = Math.round(event.nativeEvent.layout.width);
            const nextHeight = Math.round(event.nativeEvent.layout.height);
            if (nextWidth > 0) setStageWidth(nextWidth);
            if (nextHeight > 0) setStageHeight(nextHeight);
          }}
          style={styles.stageBox}
        >
          {stageDisplayMode === 'preview' && previewTarget ? (
            <View style={StyleSheet.absoluteFill}>
              <AmbientMediaImage
                source={previewTarget.imageSource}
                accessibilityLabel={previewTarget.title}
                recyclingKey={`${previewTarget.catId}:${previewTarget.itemId}`}
                priority="high"
                fit={previewTarget.isContain ? 'ambient-contain' : 'cover'}
                contentPosition={previewTarget.isContain ? 'center' : 'top'}
                allowSlightHorizontalCover={
                  previewTarget.isContain &&
                  !previewTarget.isStudioGrey &&
                  previewTarget.catId !== 'furniture' &&
                  !(
                    previewTarget.cloudRef &&
                    CLOUD_CONTAIN_SLOTS.has(previewTarget.catId as StylingRefSlot)
                  )
                }
                studioBackgroundColor={
                  previewTarget.isStudioGrey ||
                  previewTarget.catId === 'furniture' ||
                  (previewTarget.cloudRef &&
                    CLOUD_CONTAIN_SLOTS.has(previewTarget.catId as StylingRefSlot))
                    ? COLORS.surfaceStudioGrey
                    : undefined
                }
                loadingPlaceholder={
                  previewTarget.catId === 'body_type' || previewTarget.catId === 'furniture'
                    ? 'none'
                    : undefined
                }
                blurRadius={16}
              />
              <View style={styles.stageTopBar}>
                {subjectUri ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('styling.backToSubjectA11y')}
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
                          cachePolicy="disk"
                          enforceEarlyResizing
                          onLoad={() => handleSubjectImageLoad()}
                          onError={() => handleSubjectImageError()}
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
                        <Text style={styles.pipLabelText}>{t('compare.original')}</Text>
                      </View>
                      <View pointerEvents="none" style={styles.pipInsetBorder} />
                    </View>
                  </Pressable>
                ) : previewTarget.catId === 'preset' ? (
                  <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setPhotoSheetOpen(true)}
                      style={styles.glassPill}
                    >
                      <Upload size={14} color={COLORS.textPrimary} />
                      <Text style={styles.glassPillText}>{t('styling.uploadSubject')}</Text>
                    </Pressable>
                  </GlassSurface>
                ) : (
                  <GlassSurface variant="clear" interactive style={styles.previewCloseShell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('styling.closePreviewA11y')}
                      onPress={() => setPreviewTarget(null)}
                      style={styles.previewClose}
                    >
                      <X size={21} color={COLORS.textPrimary} />
                    </Pressable>
                  </GlassSurface>
                )}
                {previewTarget.catId === 'preset' && subjectUri ? (
                  <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('styling.randomizeA11y')}
                      onPress={randomizeUnlocked}
                      style={styles.stageActionIconBtn}
                    >
                      <Shuffle size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
                    </Pressable>
                  </GlassSurface>
                ) : null}
              </View>
              {retouchCloudPickMode || (previewTarget.catId === 'preset' && isPreviewSelected) ? null : (
                <GlassSurface variant="floating" style={styles.previewFooter}>
                  <Text style={styles.previewTitle} numberOfLines={1}>
                    {previewTarget.title}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: isPreviewSelected }}
                    onPress={() => {
                      if (previewTarget.catId === 'preset') {
                        applyPresetSelection(previewTarget.itemId);
                      } else if (previewTarget.isCustomUpload && previewTarget.slot) {
                        const slot = previewTarget.slot;
                        if (isPreviewSelected) {
                          void Haptics.selectionAsync().catch(() => undefined);
                          setSelectedPresetId(undefined);
                          const nextCustomUploads = { ...customUploads };
                          delete nextCustomUploads[slot];
                          setCustomUploads(nextCustomUploads);
                          if (
                            !hasAnyStylingDraftSelection({
                              selection,
                              references: cloudReferences,
                              customUploads: nextCustomUploads,
                            })
                          ) {
                            setBaseRecipeId(undefined);
                          }
                          return;
                        }
                        const imported = importedCustomUploads[slot];
                        if (!imported) return;
                        if (
                          !customUploads[slot] &&
                          !cloudReferences[slot] &&
                          stylingBudget.totalCount >= stylingBudget.maxTotalImages
                        ) {
                          showToast(
                            t('styling.totalLimitToast', { max: stylingBudget.maxTotalImages }),
                            'info',
                          );
                          return;
                        }
                        void Haptics.selectionAsync().catch(() => undefined);
                        setSelectedPresetId(undefined);
                        const nextDraft = applyCustomUploadToDraft({
                          catId: previewTarget.catId,
                          slot,
                          upload: imported,
                          prevSelection: selection,
                          prevReferences: cloudReferences,
                          prevCustomUploads: customUploads,
                        });
                        setSelection(nextDraft.selection);
                        setCloudReferences(nextDraft.references);
                        setCustomUploads(nextDraft.customUploads);
                      } else if (previewTarget.artStyle) {
                        const targetStyle = previewTarget.artStyle;
                        void Haptics.selectionAsync().catch(() => undefined);
                        setSelectedPresetId(undefined);
                        if (isPreviewSelected) {
                          setCloudArtStyle(null);
                          if (
                            !hasAnyStylingDraftSelection({
                              selection,
                              references: cloudReferences,
                              customUploads,
                              cloudArtStyle: null,
                            })
                          ) {
                            setBaseRecipeId(undefined);
                          }
                          return;
                        }
                        setSelection((prev) => {
                          if (!prev.style) return prev;
                          const next = { ...prev };
                          delete next.style;
                          return next;
                        });
                        setCloudArtStyle(targetStyle);
                      } else if (previewTarget.cloudRef && previewTarget.slot) {
                        const slot = previewTarget.slot;
                        if (isPreviewSelected) {
                          void Haptics.selectionAsync().catch(() => undefined);
                          setSelectedPresetId(undefined);
                          const nextRefs = { ...cloudReferences };
                          delete nextRefs[slot];
                          setCloudReferences(nextRefs);
                          if (
                            !hasAnyStylingDraftSelection({
                              selection,
                              references: nextRefs,
                              customUploads,
                              cloudArtStyle,
                            })
                          ) {
                            setBaseRecipeId(undefined);
                          }
                          return;
                        }
                        const currentRefCount = countDistinctActiveVisualRefs(
                          customUploads,
                          cloudReferences,
                          isStudioSheet,
                        );
                        const nextRefCount = countDistinctActiveVisualRefs(
                          customUploads,
                          { ...cloudReferences, [slot]: previewTarget.cloudRef },
                          isStudioSheet,
                        );
                        if (
                          nextRefCount > currentRefCount &&
                          subjects.length + nextRefCount > stylingBudget.maxTotalImages
                        ) {
                          showToast(
                            t('styling.totalLimitToast', { max: stylingBudget.maxTotalImages }),
                            'info',
                          );
                          return;
                        }
                        void Haptics.selectionAsync().catch(() => undefined);
                        setSelectedPresetId(undefined);
                        const nextDraft = applyCloudReferenceToDraft({
                          catId: previewTarget.catId,
                          slot,
                          reference: previewTarget.cloudRef,
                          prevSelection: selection,
                          prevReferences: cloudReferences,
                          prevCustomUploads: customUploads,
                        });
                        setSelection(nextDraft.selection);
                        setCloudReferences(nextDraft.references);
                        setCustomUploads(nextDraft.customUploads);
                      } else {
                        toggleTaxonomyOption(previewTarget.catId, previewTarget.itemId, previewTarget.slot);
                      }
                    }}
                    style={[
                      styles.pickBtn,
                      isPreviewSelected && { backgroundColor: accent.primary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pickBtnText,
                        isPreviewSelected && { color: accent.onPrimary },
                      ]}
                    >
                      {(() => {
                        if (previewTarget.catId === 'preset') {
                          return isPreviewSelected
                            ? t('styling.actionSelected')
                            : t('styling.actionUsePreset');
                        }
                        if (isPreviewSelected) {
                          return t('styling.actionCancelSelect');
                        }
                        return locale === 'en'
                          ? t('styling.actionUse')
                          : resolveStylingPreviewActionLabel({
                              catId: previewTarget.catId,
                              isSelected: isPreviewSelected,
                              isCustomUpload: previewTarget.isCustomUpload,
                            });
                      })()}
                    </Text>
                  </Pressable>
                </GlassSurface>
              )}
            </View>
          ) : stageDisplayMode === 'subject' && subjectUri ? (
            <View style={StyleSheet.absoluteFill}>
              <FlatList<StylingSubjectDraft>
                ref={subjectPagerRef}
                data={subjects}
                extraData={failedSubjectUris}
                keyExtractor={(item) => item.id}
                horizontal
                pagingEnabled
                decelerationRate="fast"
                directionalLockEnabled
                showsHorizontalScrollIndicator={false}
                scrollEnabled={hasMultipleSubjects}
                bounces={hasMultipleSubjects}
                overScrollMode="never"
                scrollsToTop={false}
                initialScrollIndex={safeActiveSubjectIndex}
                getItemLayout={(_, index) => ({
                  length: stageWidth,
                  offset: stageWidth * index,
                  index,
                })}
                windowSize={3}
                initialNumToRender={2}
                maxToRenderPerBatch={2}
                scrollEventThrottle={16}
                onScrollToIndexFailed={(info) => {
                  subjectPagerRef.current?.scrollToOffset({
                    offset: info.index * stageWidth,
                    animated: false,
                  });
                }}
                onScrollBeginDrag={handleSubjectPagerScrollBeginDrag}
                onScroll={handleSubjectPagerScroll}
                onMomentumScrollEnd={handleSubjectPagerScrollEnd}
                onScrollEndDrag={handleSubjectPagerScrollEnd}
                renderItem={({ item }) => {
                  const itemFailed = Boolean(failedSubjectUris[subjectKey(item.uri)]);
                  return (
                    <View style={[styles.subjectSlide, { width: stageWidth }]}>
                      {itemFailed ? (
                        <View style={styles.emptyStage}>
                          <View style={styles.emptyIconCircle}>
                            <Camera size={24} color={COLORS.textMuted} />
                          </View>
                          <Text style={styles.emptyTitle}>{t('styling.subjectLoadFailed')}</Text>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setPhotoSheetOpen(true)}
                            style={styles.retryPill}
                          >
                            <RotateCcw size={14} color={COLORS.textPrimary} />
                            <Text style={styles.retryPillText}>{t('styling.repick')}</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <Image
                          source={item.uri}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          contentPosition="top"
                          cachePolicy="disk"
                          enforceEarlyResizing
                          onLoad={() => handleSubjectImageLoad(item.uri)}
                          onError={() => handleSubjectImageError(item.uri)}
                        />
                      )}
                    </View>
                  );
                }}
              />
              {!retouchCloudPickMode ? (
                <View pointerEvents="box-none" style={styles.stageActionRail}>
                  {activeBudget.remainingSubjectSlots > 0 ? (
                    <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('styling.addMoreSubjectsA11y')}
                        onPress={() => setPhotoSheetOpen(true)}
                        style={styles.stageActionIconBtn}
                      >
                        <Plus size={19} color={COLORS.textPrimary} strokeWidth={2} />
                      </Pressable>
                    </GlassSurface>
                  ) : null}
                  <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('styling.removeSubjectA11y')}
                      onPress={() => handleRemoveSubject(safeActiveSubjectIndex)}
                      style={styles.stageActionIconBtn}
                    >
                      <Trash2 size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
                    </Pressable>
                  </GlassSurface>
                  {!isRetouchMode ? (
                    <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('styling.randomizeA11y')}
                        onPress={randomizeUnlocked}
                        style={styles.stageActionIconBtn}
                      >
                        <Shuffle size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
                      </Pressable>
                    </GlassSurface>
                  ) : null}
                  {subjects.length > 0 ||
                  selectedPresetId !== undefined ||
                  hasAnyStylingDraftSelection({
                    selection,
                    references: cloudReferences,
                    customUploads,
                    cloudArtStyle,
                  }) ||
                  prompt.trim().length > 0 ? (
                    <GlassSurface variant="clear" interactive style={styles.glassPillShell}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('styling.resetDraftA11y')}
                        onPress={handleResetDraft}
                        style={styles.stageActionIconBtn}
                      >
                        <RotateCcw size={17} color={COLORS.textPrimary} strokeWidth={1.9} />
                      </Pressable>
                    </GlassSurface>
                  ) : null}
                </View>
              ) : null}
              {isRetouchMode && !retouchCloudPickMode && !isSubjectImageFailed ? (
                <View pointerEvents="box-none" style={styles.retouchOverlay}>
                  {keyboardVisible ? (
                    <Pressable
                      accessible={false}
                      onPress={Keyboard.dismiss}
                      style={styles.retouchDismissBackdrop}
                    />
                  ) : null}
                  {hasMultipleSubjects && !keyboardVisible ? (
                    <View pointerEvents="box-none" style={styles.retouchSubjectStripWrap}>
                      {renderBottomSubjectStrip()}
                    </View>
                  ) : null}
                  {renderRetouchComposer()}
                </View>
              ) : !retouchCloudPickMode && hasMultipleSubjects && !keyboardVisible ? (
                <View pointerEvents="box-none" style={styles.subjectStripFloating}>
                  {renderBottomSubjectStrip()}
                </View>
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
                    <Camera size={24} color={accent.primary} />
                  </View>
                  <Text style={styles.emptyTitle}>{t('styling.uploadBareSubject')}</Text>
                  <View style={styles.emptyBtnsRow}>
                    <InkButton
                      label={t('styling.pickAlbumShort')}
                      onPress={() => void handlePickSubjectsFromAlbum('replace')}
                      style={{ flex: 1 }}
                    />
                    <InkButton
                      label={t('styling.takePhotoNow')}
                      variant="secondary"
                      onPress={() => void handleTakeSubjectPhoto()}
                      style={{ flex: 1 }}
                    />
                  </View>
                  {dataMode === 'mock' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        replaceWithSingleSubject(MEDIA_ASSETS.starmiroModelBase as number, {
                          guided: true,
                        });
                      }}
                      style={styles.sampleTextBtn}
                    >
                      <Text style={[styles.sampleTextLabel, { color: accent.primary }]}>
                        {t('styling.loadSample')}
                      </Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              </ScrollView>
              {!retouchCloudPickMode ? renderRetouchComposer() : null}
            </View>
          ) : (
            <View style={styles.emptyStageFill}>
              <View style={styles.emptyStage}>
                <View style={styles.emptyIconCircle}>
                  <Camera size={24} color={accent.primary} />
                </View>
                <Text style={styles.emptyTitle}>
                  {props.guideMode === 'onboarding_live_portrait'
                    ? t('styling.uploadLiveShot')
                    : t('styling.uploadBareSubject')}
                </Text>
                <View style={styles.emptyBtnsRow}>
                  <InkButton
                    label={t('styling.pickAlbumShort')}
                    onPress={() => void handlePickSubjectsFromAlbum('replace')}
                    style={{ flex: 1 }}
                  />
                  <InkButton
                    label={t('styling.takePhotoNow')}
                    variant="secondary"
                    onPress={() => void handleTakeSubjectPhoto()}
                    style={{ flex: 1 }}
                  />
                </View>
                {dataMode === 'mock' ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      replaceWithSingleSubject(MEDIA_ASSETS.starmiroModelBase as number, {
                        guided: true,
                      });
                    }}
                    style={styles.sampleTextBtn}
                  >
                    <Text style={[styles.sampleTextLabel, { color: accent.primary }]}>
                      {t('styling.loadSample')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          )}

          {retouchCloudPickMode ? (
            <View pointerEvents="box-none" style={styles.cloudPickBarWrap}>
              <RetouchCloudPickBar
                references={retouchReferences}
                activePreviewKey={previewTarget?.itemId ?? null}
                onSelectPreview={handlePreviewRetouchQueueItem}
                onCancel={handleCancelRetouchCloudPick}
                onConfirm={handleConfirmRetouchCloudPick}
              />
            </View>
          ) : null}

        </View>
      </View>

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
              <>
                <View style={styles.templateTray}>
                  <View style={styles.cloudTrayHead}>
                    <Text style={styles.cloudTrayTitle}>{t('styling.cloudAssetsTitle')}</Text>
                    <Text style={styles.cloudTrayCount}>
                      {`${retouchReferences.length}/${retouchBudget.allowedRetouchReferenceMax}`}
                    </Text>
                  </View>
                  {dataMode === 'mock' && activeCloudSlot === 'furniture' ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.subStrip}
                    >
                      {FEMALE_PROP_CATEGORIES.map((cat) => {
                        const picked = retouchCloudPropFilter === cat.id;
                        return (
                          <Pressable
                            key={cat.id}
                            accessibilityRole="button"
                            accessibilityState={{ selected: picked }}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              setRetouchCloudPropFilter(cat.id as FemalePropCategoryId);
                            }}
                            style={[
                              styles.subChip,
                              picked && { backgroundColor: accent.container },
                            ]}
                          >
                            <Text
                              style={[
                                styles.subChipText,
                                picked && { color: accent.onContainer, fontWeight: '600' },
                              ]}
                            >
                              {getCloudSubcategoryLabelLocalized(cat.id, cat.labelZh, locale)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : null}
                  <RetouchCloudCatalogRail
                    activeSlot={activeCloudSlot}
                    dataMode={dataMode}
                    browseSeed={cloudBrowseSeed}
                    propSubCategory={retouchCloudPropFilter}
                    selectedKeys={retouchSelectedKeys}
                    previewKey={previewTarget?.itemId ?? null}
                    onToggleItem={handleToggleRetouchCloudItem}
                  />
                </View>
                <View style={styles.dockHairline} />
                <View style={styles.catMenuBar}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.catMenuRail}
                  >
                    {retouchCloudCategories.map((cat) => {
                      const slot = cat.slot!;
                      const active = activeCloudSlot === slot;
                      const hasPick = retouchSelectedSlots.has(slot);
                      return (
                        <Pressable
                          key={cat.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => {
                            void Haptics.selectionAsync().catch(() => undefined);
                            setRetouchCloudCat(slot);
                            setRetouchCloudPropFilter('all');
                          }}
                          style={[styles.catMenuItem, active && styles.catMenuItemActive]}
                        >
                          {renderCategoryIcon(cat.id, active)}
                          <Text style={[styles.catMenuLabel, active && styles.catMenuLabelActive]}>
                            {getStylingCategoryLabelLocalized(cat.id, cat.label, locale)}
                          </Text>
                          {hasPick ? (
                            <View style={[styles.catDot, { backgroundColor: accent.primary }]} />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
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
                      accessibilityLabel={t('styling.clearDimA11y', {
                        label: getStylingCategoryLabelLocalized(
                          activeMenuSpec.id,
                          activeMenuSpec.label,
                          locale,
                        ),
                      })}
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
                        {t('styling.clearShort')}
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
                              style={[
                                styles.subChip,
                                picked && { backgroundColor: accent.container },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.subChipText,
                                  picked && { color: accent.onContainer, fontWeight: '600' },
                                ]}
                              >
                                {getStylingPresetCategoryLabelLocalized(cat.id, cat.label, locale)}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    ) : (
                      <View style={styles.panelTools}>
                        {(isLiveCloudSlot && activeSlot) || isLiveArtStyleCat ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('styling.shuffleBatchA11y')}
                            hitSlop={4}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              if (isLiveArtStyleCat) {
                                setArtStyleBrowseSeed(createPublicStyleBrowseSeed());
                                artStyleCardsRailRef.current?.scrollToOffset({
                                  offset: 0,
                                  animated: false,
                                });
                                return;
                              }
                              if (activeSlot) {
                                setCloudBrowseSeeds((prev) => ({
                                  ...prev,
                                  [activeSlot]: createPublicStyleBrowseSeed(),
                                }));
                                cloudCardsRailRef.current?.scrollToOffset({
                                  offset: 0,
                                  animated: false,
                                });
                              }
                            }}
                            style={({ pressed }) => [
                              styles.miniToolBtn,
                              pressed && styles.miniToolBtnPressed,
                            ]}
                          >
                            <RefreshCw size={16} color={COLORS.textSecondary} />
                          </Pressable>
                        ) : null}
                        {activeMenuSpec.id !== 'preset' ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                              activeCatLocked
                                ? t('styling.unlockItemA11y')
                                : t('styling.lockItemA11y')
                            }
                            accessibilityState={{ selected: activeCatLocked }}
                            hitSlop={4}
                            onPress={() => {
                              const targetCatId = activeMenuSpec.id;
                              setLocks((prev) => ({ ...prev, [targetCatId]: !prev[targetCatId] }));
                            }}
                            style={({ pressed }) => [
                              styles.miniToolBtn,
                              activeCatLocked && { backgroundColor: accent.container },
                              pressed && styles.miniToolBtnPressed,
                            ]}
                          >
                            {activeCatLocked ? (
                              <Lock size={16} color={accent.primary} />
                            ) : (
                              <Unlock size={16} color={COLORS.textSecondary} />
                            )}
                          </Pressable>
                        ) : null}
                        {activeSlot && activeSlotSupported ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                              hasCustomSlotUpload
                                ? t('styling.reuploadRefA11y')
                                : t('styling.uploadRefA11y')
                            }
                            accessibilityState={{ selected: hasCustomSlotUpload }}
                            hitSlop={4}
                            onPress={() => void handlePickCustomReference(activeSlot)}
                            style={({ pressed }) => [
                              styles.miniToolBtn,
                              hasCustomSlotUpload && { backgroundColor: accent.container },
                              pressed && styles.miniToolBtnPressed,
                            ]}
                          >
                            <Upload
                              size={16}
                              color={hasCustomSlotUpload ? accent.primary : COLORS.textSecondary}
                            />
                          </Pressable>
                        ) : null}
                      </View>
                    )}
                  </View>

                  {activeMenuSpec.id === 'hair' ||
                  (activeMenuSpec.id === 'makeup' && !isLiveCloudSlot) ||
                  (activeMenuSpec.id === 'furniture' && !isLiveCloudSlot) ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.subStrip}
                    >
                      {(activeMenuSpec.id === 'hair'
                        ? FEMALE_HAIRSTYLE_CATEGORIES
                        : activeMenuSpec.id === 'makeup'
                          ? FEMALE_MAKEUP_CATEGORIES
                          : FEMALE_PROP_CATEGORIES
                      ).map((cat) => {
                        const picked =
                          activeMenuSpec.id === 'hair'
                            ? hairCategoryFilter === cat.id
                            : activeMenuSpec.id === 'makeup'
                              ? makeupCategoryFilter === cat.id
                              : propCategoryFilter === cat.id;
                        return (
                          <Pressable
                            key={cat.id}
                            accessibilityRole="button"
                            accessibilityState={{ selected: picked }}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              if (activeMenuSpec.id === 'hair') {
                                setHairCategoryFilter(cat.id as FemaleHairstyleCategoryId);
                              } else if (activeMenuSpec.id === 'makeup') {
                                setMakeupCategoryFilter(cat.id as FemaleMakeupCategoryId);
                              } else {
                                setPropCategoryFilter(cat.id as FemalePropCategoryId);
                              }
                            }}
                            style={[
                              styles.subChip,
                              picked && { backgroundColor: accent.container },
                            ]}
                          >
                            <Text
                              style={[
                                styles.subChipText,
                                picked && { color: accent.onContainer, fontWeight: '600' },
                              ]}
                            >
                              {getCloudSubcategoryLabelLocalized(cat.id, cat.labelZh, locale)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : isLiveArtStyleCat ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.subStrip}
                    >
                      {STYLING_ART_STYLE_SUBCATEGORY_FILTERS.map((cat) => {
                        const picked = artStyleSubcategoryFilter === cat.id;
                        return (
                          <Pressable
                            key={cat.id}
                            accessibilityRole="button"
                            accessibilityState={{ selected: picked }}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              setArtStyleSubcategoryFilter(cat.id);
                            }}
                            style={[
                              styles.subChip,
                              picked && { backgroundColor: accent.container },
                            ]}
                          >
                            <Text
                              style={[
                                styles.subChipText,
                                picked && { color: accent.onContainer, fontWeight: '600' },
                              ]}
                            >
                              {getArtStyleSubcategoryLabelLocalized(cat.id, cat.label, locale)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : isLiveCloudSlot &&
                    activeSlot &&
                    activeSlot !== 'hair' &&
                    STYLING_CLOUD_SUBCATEGORY_FILTERS[activeSlot]?.length ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.subStrip}
                    >
                      {STYLING_CLOUD_SUBCATEGORY_FILTERS[activeSlot]!.map((cat) => {
                        const picked = activeCloudSubcategory === cat.id;
                        return (
                          <Pressable
                            key={cat.id}
                            accessibilityRole="button"
                            accessibilityState={{ selected: picked }}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              setCloudSubcategoryFilters((prev) => ({
                                ...prev,
                                [activeSlot]: cat.id,
                              }));
                            }}
                            style={[
                              styles.subChip,
                              picked && { backgroundColor: accent.container },
                            ]}
                          >
                            <Text
                              style={[
                                styles.subChipText,
                                picked && { color: accent.onContainer, fontWeight: '600' },
                              ]}
                            >
                              {getCloudSubcategoryLabelLocalized(cat.id, cat.label, locale)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : null}

                  {activeMenuSpec.id === 'makeup' &&
                  shouldShowMakeupIntensityControl({
                    hasMakeupSelectionOrRef: Boolean(
                      customUploads.makeup ||
                        cloudReferences.makeup ||
                        selection.makeup?.[0] ||
                        (previewTarget?.catId === 'makeup' && previewTarget.itemId),
                    ),
                    selectedMakeupId:
                      previewTarget?.catId === 'makeup' &&
                      !previewTarget.cloudRef &&
                      !previewTarget.isCustomUpload
                        ? previewTarget.itemId
                        : selection.makeup?.[0],
                    makeupRefAssetId:
                      previewTarget?.catId === 'makeup'
                        ? previewTarget.cloudRef?.template_id
                        : cloudReferences.makeup?.template_id,
                  }) ? (
                    <View
                      style={styles.makeupIntensityBar}
                      accessibilityLabel={t('styling.makeupIntensityA11y')}
                    >
                      <Text style={styles.makeupIntensityLabel}>
                        {t('styling.makeupIntensityLabel')}
                      </Text>
                      <View style={styles.makeupIntensityTrack}>
                        {MAKEUP_INTENSITY_OPTIONS.map((opt) => {
                          const active = makeupIntensity === opt.id;
                          const intensityLabel = getMakeupIntensityLabelLocalized(
                            opt.id,
                            opt.labelZh,
                            locale,
                          );
                          return (
                            <Pressable
                              key={opt.id}
                              accessibilityRole="button"
                              accessibilityLabel={t('styling.makeupIntensityItemA11y', {
                                label: intensityLabel,
                              })}
                              accessibilityState={{ selected: active }}
                              hitSlop={4}
                              onPress={() => {
                                void Haptics.selectionAsync().catch(() => undefined);
                                setMakeupIntensity(opt.id);
                              }}
                              style={[
                                styles.makeupIntensityChip,
                                active && { backgroundColor: accent.container },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.makeupIntensityChipText,
                                  active && { color: accent.onContainer, fontWeight: '600' },
                                ]}
                              >
                                {intensityLabel}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}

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
                            style={[
                              styles.subChip,
                              picked && { backgroundColor: accent.container },
                            ]}
                          >
                            {opt.swatch ? (
                              <View style={[styles.swatchDot, { backgroundColor: opt.swatch }]} />
                            ) : null}
                            <Text
                              style={[
                                styles.subChipText,
                                picked && { color: accent.onContainer, fontWeight: '600' },
                              ]}
                            >
                              {getStylingOptionLabelLocalized(
                                opt.id,
                                getStylingOptionLabel(opt.id, opt.label_en),
                                locale,
                              )}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : null}

                  {(() => {
                    const renderTaxonomyOptionCard = (opt: StylingTaxonomyOption) => {
                      const currentCatId = activeMenuSpec.id;
                      const picked = selection[currentCatId]?.[0] === opt.id;
                      const previewing =
                        previewTarget?.catId === currentCatId && previewTarget.itemId === opt.id;
                      const label = getStylingOptionLabelLocalized(
                        opt.id,
                        getStylingOptionLabel(opt.id, opt.label_en),
                        locale,
                      );
                      const builtInImage = resolveBuiltInOptionImage(currentCatId, opt.id);
                      const isPropCard = currentCatId === 'furniture';

                      if (!builtInImage && !opt.swatch) {
                        return (
                          <Pressable
                            key={opt.id}
                            accessibilityRole="button"
                            accessibilityLabel={label}
                            accessibilityState={{ selected: picked }}
                            onPress={() =>
                              toggleTaxonomyOption(currentCatId, opt.id, activeMenuSpec.slot)
                            }
                            style={[
                              styles.subChip,
                              styles.quickTextChip,
                              picked && { backgroundColor: accent.container },
                            ]}
                          >
                            <Text
                              style={[
                                styles.subChipText,
                                picked && { color: accent.onContainer, fontWeight: '600' },
                              ]}
                            >
                              {label}
                            </Text>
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
                            if (builtInImage) {
                              toggleTaxonomyOption(currentCatId, opt.id, activeMenuSpec.slot);
                              setPreviewTarget(
                                picked
                                  ? null
                                  : {
                                      catId: currentCatId,
                                      itemId: opt.id,
                                      title: label,
                                      imageSource: builtInImage,
                                      isContain: true,
                                      slot: activeMenuSpec.slot,
                                    },
                              );
                            } else {
                              toggleTaxonomyOption(currentCatId, opt.id, activeMenuSpec.slot);
                            }
                          }}
                          style={styles.tplCard}
                        >
                          <View
                            style={[
                              styles.tplThumb,
                              builtInImage ? styles.tplThumbMedia : null,
                              previewing && styles.tplThumbPreview,
                              picked && { borderColor: accent.primary },
                            ]}
                          >
                            {builtInImage ? (
                              <AmbientMediaImage
                                source={builtInImage}
                                accessibilityLabel=""
                                recyclingKey={`${currentCatId}:${opt.id}`}
                                fit={isPropCard ? 'ambient-contain' : 'cover'}
                                contentPosition="center"
                                allowSlightHorizontalCover={false}
                                studioBackgroundColor={
                                  isPropCard ? COLORS.surfaceStudioGrey : undefined
                                }
                                loadingPlaceholder="none"
                                blurRadius={8}
                              />
                            ) : (
                              <View
                                style={[
                                  styles.swatchCardFill,
                                  { backgroundColor: opt.swatch ?? COLORS.surfaceSoft },
                                ]}
                              />
                            )}
                            {picked ? (
                              <View style={[styles.checkBadge, { backgroundColor: accent.primary }]}>
                                <Check size={12} color={accent.onPrimary} />
                              </View>
                            ) : null}
                          </View>
                          <Text
                            style={[
                              styles.tplName,
                              (picked || previewing) && { color: accent.light, fontWeight: '600' },
                            ]}
                            numberOfLines={1}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    };

                    if (isLiveArtStyleCat) {
                      return (
                        <FlatList<PublicStyleCard>
                          ref={artStyleCardsRailRef}
                          horizontal
                          data={artStyleCatalog.cards}
                          keyExtractor={(card) => card.key}
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.cardsRail}
                          onEndReached={() => {
                            if (artStyleCatalog.hasMore && !artStyleCatalog.loadingMore) {
                              void artStyleCatalog.loadMore();
                            }
                          }}
                          onEndReachedThreshold={0.4}
                          initialNumToRender={8}
                          maxToRenderPerBatch={8}
                          windowSize={5}
                          ListEmptyComponent={
                            artStyleCatalog.loading ? (
                              <View style={styles.cloudSkeletonRow}>
                                {[0, 1, 2, 3, 4].map((idx) => (
                                  <View key={idx} style={styles.tplCard}>
                                    <View style={styles.cloudSkeletonThumb} />
                                    <View style={styles.cloudSkeletonLine} />
                                  </View>
                                ))}
                              </View>
                            ) : artStyleCatalog.error ? (
                              <View style={styles.cloudStateBox}>
                                <Text style={styles.cloudStateText}>
                                  {t('styling.stylesLoadFailed')}
                                </Text>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={t('styling.retryStylesA11y')}
                                  onPress={() => artStyleCatalog.refresh()}
                                  style={styles.cloudRetryBtn}
                                >
                                  <RotateCcw size={13} color={COLORS.textPrimary} />
                                  <Text style={styles.cloudRetryText}>{t('common.retry')}</Text>
                                </Pressable>
                              </View>
                            ) : (
                              <View style={styles.cloudStateBox}>
                                <Text style={styles.cloudStateText}>
                                  {t('styling.stylesEmpty')}
                                </Text>
                              </View>
                            )
                          }
                          ListFooterComponent={
                            artStyleCatalog.loadingMore ? (
                              <View style={styles.cloudFooterLoader}>
                                <ActivityIndicator size="small" color={COLORS.textSecondary} />
                              </View>
                            ) : undefined
                          }
                          renderItem={({ item: card, index }) => {
                            const variantKey = card.variant ?? card.asset.defaultVariant;
                            const cardRefKey = publicStyleReferenceKey({
                              asset_id: card.asset.id,
                              revision: card.asset.revision,
                              variant: variantKey,
                              usage: 'style',
                            });
                            const picked = cloudArtStyle?.key === cardRefKey;
                            const previewing =
                              previewTarget?.catId === 'style' &&
                              !previewTarget.slot &&
                              previewTarget.itemId === cardRefKey;
                            const thumbSource =
                              card.asset.imageUrl ??
                              card.asset.variants.find((v) => v.key === variantKey)?.imageUrl ??
                              card.asset.variants[0]?.imageUrl;
                            return (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={card.title}
                                accessibilityState={{ selected: picked }}
                                onPress={() => {
                                  const target = buildArtStylePreviewTarget(card);
                                  if (!target) return;
                                  void Haptics.selectionAsync().catch(() => undefined);
                                  setSelectedPresetId(undefined);
                                  if (picked) {
                                    setCloudArtStyle(null);
                                    if (
                                      !hasAnyStylingDraftSelection({
                                        selection,
                                        references: cloudReferences,
                                        customUploads,
                                        cloudArtStyle: null,
                                      })
                                    ) {
                                      setBaseRecipeId(undefined);
                                    }
                                    setPreviewTarget(null);
                                    return;
                                  }
                                  if (target.artStyle) {
                                    setSelection((prev) => {
                                      if (!prev.style) return prev;
                                      const next = { ...prev };
                                      delete next.style;
                                      return next;
                                    });
                                    setCloudArtStyle(target.artStyle);
                                  }
                                  setPreviewTarget(target);
                                }}
                                style={styles.tplCard}
                              >
                                <View
                                  style={[
                                    styles.tplThumb,
                                    styles.tplThumbMedia,
                                    previewing && styles.tplThumbPreview,
                                    picked && { borderColor: accent.primary },
                                  ]}
                                >
                                  {thumbSource ? (
                                    <AmbientMediaImage
                                      source={thumbSource}
                                      accessibilityLabel=""
                                      recyclingKey={cardRefKey}
                                      fit="cover"
                                      contentPosition="top"
                                      cachePolicy="memory-disk"
                                      priority={index < 6 ? 'high' : 'normal'}
                                      blurRadius={8}
                                    />
                                  ) : null}
                                  {picked ? (
                                    <View
                                      style={[
                                        styles.checkBadge,
                                        { backgroundColor: accent.primary },
                                      ]}
                                    >
                                      <Check size={12} color={accent.onPrimary} />
                                    </View>
                                  ) : null}
                                </View>
                                <Text
                                  style={[
                                    styles.tplName,
                                    (picked || previewing) && {
                                      color: accent.light,
                                      fontWeight: '600',
                                    },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {card.title}
                                </Text>
                              </Pressable>
                            );
                          }}
                        />
                      );
                    }

                    if (isLiveCloudSlot && activeSlot) {
                      if (
                        activeSlot === 'makeup' &&
                        cloudCatalog.hasLoadedInitial &&
                        !cloudCatalog.error &&
                        visibleCloudCards.length === 0
                      ) {
                        return (
                          <ScrollView
                            ref={cardsRailScrollRef}
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.cardsRail}
                          >
                            {customUploadRailCard}
                            {visibleCategoryOptions.map((opt) => renderTaxonomyOptionCard(opt))}
                          </ScrollView>
                        );
                      }
                      const activeCatId = activeMenuSpec.id;
                      const activeSlotRef = cloudReferences[activeSlot];
                      const activeRefKey =
                        activeSlotRef?.template_id && activeSlotRef?.revision
                          ? `${activeSlotRef.template_id}@${activeSlotRef.revision}/${activeSlotRef.variant ?? ''}`
                          : '';
                      const isContainSlot = CLOUD_CONTAIN_SLOTS.has(activeSlot);
                      return (
                        <FlatList<PublicStyleCard>
                          ref={cloudCardsRailRef}
                          horizontal
                          data={visibleCloudCards}
                          keyExtractor={(card) => card.key}
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.cardsRail}
                          ListHeaderComponent={customUploadRailCard ?? undefined}
                          onEndReached={() => {
                            if (cloudCatalog.hasMore && !cloudCatalog.loadingMore) {
                              void cloudCatalog.loadMore();
                            }
                          }}
                          onEndReachedThreshold={0.4}
                          initialNumToRender={8}
                          maxToRenderPerBatch={8}
                          windowSize={5}
                          ListEmptyComponent={
                            cloudCatalog.loading ? (
                              <View style={styles.cloudSkeletonRow}>
                                {[0, 1, 2, 3, 4].map((idx) => (
                                  <View key={idx} style={styles.tplCard}>
                                    <View
                                      style={[
                                        styles.cloudSkeletonThumb,
                                        activeSlot === 'makeup' && styles.cloudSkeletonThumbSquare,
                                      ]}
                                    />
                                    <View style={styles.cloudSkeletonLine} />
                                  </View>
                                ))}
                              </View>
                            ) : cloudCatalog.error ? (
                              <View style={styles.cloudStateBox}>
                                <Text style={styles.cloudStateText}>
                                  {t('styling.assetsLoadFailed')}
                                </Text>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={t('styling.retryAssetsA11y')}
                                  onPress={() => cloudCatalog.refresh()}
                                  style={styles.cloudRetryBtn}
                                >
                                  <RotateCcw size={13} color={COLORS.textPrimary} />
                                  <Text style={styles.cloudRetryText}>{t('common.retry')}</Text>
                                </Pressable>
                              </View>
                            ) : (
                              <View style={styles.cloudStateBox}>
                                <Text style={styles.cloudStateText}>
                                  {t('styling.assetsEmpty')}
                                </Text>
                              </View>
                            )
                          }
                          ListFooterComponent={
                            cloudCatalog.loadingMore ? (
                              <View style={styles.cloudFooterLoader}>
                                <ActivityIndicator size="small" color={COLORS.textSecondary} />
                              </View>
                            ) : undefined
                          }
                          renderItem={({ item: card, index }) => {
                            const variantKey = card.variant ?? card.asset.defaultVariant;
                            const cardRefKey = publicStyleReferenceKey({
                              asset_id: card.asset.id,
                              revision: card.asset.revision,
                              variant: variantKey,
                              usage: activeSlot,
                            });
                            const picked = activeRefKey === cardRefKey;
                            const previewing =
                              previewTarget?.catId === activeCatId &&
                              previewTarget.itemId === cardRefKey;
                            const thumbSource =
                              card.asset.imageUrl ??
                              card.asset.variants.find((v) => v.key === variantKey)?.imageUrl ??
                              card.asset.variants[0]?.imageUrl;
                            return (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={card.title}
                                accessibilityState={{ selected: picked }}
                                onPress={() => {
                                  const target = buildCloudPreviewTarget(
                                    card,
                                    activeSlot,
                                    activeCatId,
                                  );
                                  if (!target || !target.cloudRef) return;
                                  void Haptics.selectionAsync().catch(() => undefined);
                                  setSelectedPresetId(undefined);
                                  if (picked) {
                                    const nextRefs = { ...cloudReferences };
                                    delete nextRefs[activeSlot];
                                    setCloudReferences(nextRefs);
                                    if (
                                      !hasAnyStylingDraftSelection({
                                        selection,
                                        references: nextRefs,
                                        customUploads,
                                        cloudArtStyle,
                                      })
                                    ) {
                                      setBaseRecipeId(undefined);
                                    }
                                    setPreviewTarget(null);
                                    return;
                                  }
                                  const currentRefCount = countDistinctActiveVisualRefs(
                                    customUploads,
                                    cloudReferences,
                                    isStudioSheet,
                                  );
                                  const nextRefCount = countDistinctActiveVisualRefs(
                                    customUploads,
                                    { ...cloudReferences, [activeSlot]: target.cloudRef },
                                    isStudioSheet,
                                  );
                                  if (
                                    nextRefCount > currentRefCount &&
                                    subjects.length + nextRefCount > stylingBudget.maxTotalImages
                                  ) {
                                    showToast(
                                      t('styling.totalLimitToast', { max: stylingBudget.maxTotalImages }),
                                      'info',
                                    );
                                    return;
                                  }
                                  const nextDraft = applyCloudReferenceToDraft({
                                    catId: activeCatId,
                                    slot: activeSlot,
                                    reference: target.cloudRef,
                                    prevSelection: selection,
                                    prevReferences: cloudReferences,
                                    prevCustomUploads: customUploads,
                                  });
                                  setSelection(nextDraft.selection);
                                  setCloudReferences(nextDraft.references);
                                  setCustomUploads(nextDraft.customUploads);
                                  setPreviewTarget(target);
                                }}
                                style={styles.tplCard}
                              >
                                <View
                                  style={[
                                    styles.tplThumb,
                                    activeSlot === 'makeup' && styles.tplThumbSquare,
                                    styles.tplThumbMedia,
                                    previewing && styles.tplThumbPreview,
                                    picked && { borderColor: accent.primary },
                                  ]}
                                >
                                  {thumbSource ? (
                                    <AmbientMediaImage
                                      source={thumbSource}
                                      accessibilityLabel=""
                                      recyclingKey={cardRefKey}
                                      fit={isContainSlot ? 'ambient-contain' : 'cover'}
                                      contentPosition={
                                        isContainSlot || activeSlot === 'makeup' ? 'center' : 'top'
                                      }
                                      allowSlightHorizontalCover={false}
                                      studioBackgroundColor={
                                        isContainSlot ? COLORS.surfaceStudioGrey : undefined
                                      }
                                      cachePolicy="memory-disk"
                                      priority={index < 6 ? 'high' : 'normal'}
                                      blurRadius={8}
                                    />
                                  ) : null}
                                  {picked ? (
                                    <View
                                      style={[
                                        styles.checkBadge,
                                        { backgroundColor: accent.primary },
                                      ]}
                                    >
                                      <Check size={12} color={accent.onPrimary} />
                                    </View>
                                  ) : null}
                                </View>
                                <Text
                                  style={[
                                    styles.tplName,
                                    (picked || previewing) && {
                                      color: accent.light,
                                      fontWeight: '600',
                                    },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {card.title}
                                </Text>
                              </Pressable>
                            );
                          }}
                        />
                      );
                    }

                    if (railMode === 'taxonomy_options' && activeMenuSpec.id === 'furniture') {
                      return (
                        <FlatList<StylingTaxonomyOption>
                          ref={propCardsRailRef}
                          horizontal
                          data={visibleCategoryOptions}
                          keyExtractor={(opt) => opt.id}
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.cardsRail}
                          ListHeaderComponent={customUploadRailCard ?? undefined}
                          initialNumToRender={8}
                          maxToRenderPerBatch={8}
                          windowSize={5}
                          renderItem={({ item: opt }) => renderTaxonomyOptionCard(opt)}
                        />
                      );
                    }

                    return (
                      <ScrollView
                        ref={cardsRailScrollRef}
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.cardsRail}
                      >
                        {customUploadRailCard}
                        {railMode === 'preset'
                          ? availablePresets.map((preset) => {
                              const picked = selectedPresetId === preset.id;
                              const previewing =
                                previewTarget?.catId === 'preset' &&
                                previewTarget.itemId === preset.id;
                              const presetAsset = MEDIA_ASSETS[preset.previewAssetKey] as number;
                              return (
                                <Pressable
                                  key={preset.id}
                                  accessibilityRole="button"
                                  onPress={() => {
                                    if (picked) {
                                      void Haptics.selectionAsync().catch(() => undefined);
                                      setSelectedPresetId(undefined);
                                      setBaseRecipeId(undefined);
                                      setSelection({});
                                      setCloudReferences({});
                                      setCustomUploads({});
                                      setPreviewTarget(null);
                                      return;
                                    }
                                    applyPresetSelection(preset.id);
                                    setPreviewTarget(buildPresetPreviewTarget(preset.id, locale));
                                  }}
                                  style={styles.tplCard}
                                >
                                  <View
                                    style={[
                                      styles.tplThumb,
                                      previewing && styles.tplThumbPreview,
                                      picked && { borderColor: accent.primary },
                                    ]}
                                  >
                                    <Image
                                      source={presetAsset}
                                      accessibilityLabel=""
                                      style={StyleSheet.absoluteFill}
                                      contentFit="cover"
                                      contentPosition="top"
                                      cachePolicy="disk"
                                      enforceEarlyResizing
                                      recyclingKey={preset.id}
                                    />
                                    {picked ? (
                                      <View style={[styles.checkBadge, { backgroundColor: accent.primary }]}>
                                        <Check size={12} color={accent.onPrimary} />
                                      </View>
                                    ) : null}
                                  </View>
                                  <Text
                                    style={[
                                      styles.tplName,
                                      picked && { color: accent.light, fontWeight: '600' },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {getStylingPresetLabelLocalized(preset.id, preset.label, locale)}
                                  </Text>
                                </Pressable>
                              );
                            })
                          : visibleCategoryOptions.map((opt) => renderTaxonomyOptionCard(opt))}
                      </ScrollView>
                    );
                  })()}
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
                {STYLING_MENU_CATEGORIES.filter(
                  (cat) => !isStudioSheet || cat.id === 'preset' || isCategoryAllowedInThreeView(cat.id),
                ).map((cat) => {
                  const active = activeCat === cat.id;
                  const hasPick = hasStylingCategorySelection({
                    catId: cat.id,
                    slot: cat.slot,
                    subCategoryId: cat.subCategoryId,
                    selectedPresetId,
                    baseRecipeId,
                    retouchHasDraft: hasRetouchInput,
                    selection,
                    references: cloudReferences,
                    customUploads,
                    cloudArtStyle,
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
                        setActiveCat(cat.id);
                        setPreviewTarget(
                          cat.id === 'preset'
                            ? buildPresetPreviewTarget(selectedPresetId, locale)
                            : null,
                        );
                      }}
                      style={[styles.catMenuItem, active && styles.catMenuItemActive]}
                    >
                      {renderCategoryIcon(cat.id, active)}
                      <Text style={[styles.catMenuLabel, active && styles.catMenuLabelActive]}>
                        {getStylingCategoryLabelLocalized(cat.id, cat.label, locale)}
                      </Text>
                      {hasPick && cat.id !== 'preset' ? (
                        <View style={[styles.catDot, { backgroundColor: accent.primary }]} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            </>
            )}
          </>
      </View>
      ) : null}

      {/* AI Retouch Reference Source Sheet */}
      {/* app/identity-studio.tsx already wraps StylingWorkbench in KeyboardAvoidingView. */}
      {(() => {
        const retouchSourceOptions = resolveRetouchSourceSheetOptions({
          cloudCategoryCount: retouchCloudCategories.length,
        });
        return (
          <BottomSheetModal
            visible={retouchSourceSheetOpen}
            title={t('styling.addRefTitle')}
            presentation="overlay"
            avoidKeyboard={false}
            onClose={() => setRetouchSourceSheetOpen(false)}
          >
            <View style={styles.sheetGap}>
              {retouchSourceOptions.showCloudAssets ? (
                <InkButton
                  label={t('styling.cloudAssetsTitle')}
                  icon={<Cloud size={18} color={accent.onPrimary} strokeWidth={2} />}
                  onPress={handleEnterRetouchCloudPick}
                />
              ) : null}
              <InkButton
                label={t('common.pickFromAlbum')}
                variant={retouchSourceOptions.albumVariant}
                icon={
                  <Images
                    size={18}
                    color={
                      retouchSourceOptions.albumVariant === 'primary'
                        ? accent.onPrimary
                        : COLORS.textPrimary
                    }
                    strokeWidth={1.9}
                  />
                }
                loading={pickingRetouchRefs}
                onPress={() => {
                  setRetouchSourceSheetOpen(false);
                  void handlePickRetouchReferences();
                }}
              />
              <InkButton
                label={t('styling.templateFrameBtn')}
                variant="secondary"
                icon={<Clapperboard size={18} color={COLORS.textPrimary} strokeWidth={1.9} />}
                onPress={handleOpenRetouchTemplateFrameSheet}
              />
            </View>
          </BottomSheetModal>
        );
      })()}

      <RetouchTemplateFrameSheet
        visible={retouchTemplateSheetOpen}
        onClose={() => setRetouchTemplateSheetOpen(false)}
        onSelectFrame={handleAddRetouchTemplateFrame}
      />

      {/* Photo Source Sheet */}
      {/* app/identity-studio.tsx already wraps StylingWorkbench in KeyboardAvoidingView. */}
      <BottomSheetModal
        visible={photoSheetOpen}
        title={
          props.guideMode === 'onboarding_live_portrait'
            ? t('styling.pickLiveShotTitle')
            : subjects.length > 0 && !isSubjectImageFailed
              ? t('styling.addSubjectTitle')
              : t('styling.baseSubjectTitle')
        }
        presentation="overlay"
        avoidKeyboard={false}
        onClose={() => setPhotoSheetOpen(false)}
      >
        <View style={styles.sheetGap}>
          {subjects.length > 0 && activeBudget.remainingSubjectSlots > 0 ? (
            <InkButton
              label={t('styling.addFromAlbum')}
              loading={pickingSubjects}
              onPress={() => void handlePickSubjectsFromAlbum('append')}
            />
          ) : null}
          {subjects.length === 0 || isSubjectImageFailed ? (
            <InkButton
              label={subjects.length > 0 ? t('styling.repick') : t('common.pickFromAlbum')}
              variant={
                subjects.length > 0 && activeBudget.remainingSubjectSlots > 0
                  ? 'secondary'
                  : 'primary'
              }
              loading={
                pickingSubjects && !(subjects.length > 0 && activeBudget.remainingSubjectSlots > 0)
              }
              onPress={() => void handlePickSubjectsFromAlbum('replace')}
            />
          ) : null}
          {subjects.length === 0 || activeBudget.remainingSubjectSlots > 0 ? (
            <InkButton
              label={t('styling.takePhotoNow')}
              variant="secondary"
              onPress={() => void handleTakeSubjectPhoto()}
            />
          ) : null}
          {dataMode === 'mock' && subjects.length === 0 ? (
            <InkButton
              label={t('styling.loadSample')}
              variant="secondary"
              onPress={() => {
                replaceWithSingleSubject(MEDIA_ASSETS.starmiroModelBase as number, {
                  closeSheet: true,
                  guided: true,
                });
              }}
            />
          ) : null}
        </View>
      </BottomSheetModal>

      {likenessConsent.sheet}

      {/* Pre-Generate Confirm Sheet */}
      {/* app/identity-studio.tsx already wraps StylingWorkbench in KeyboardAvoidingView. */}
      <BottomSheetModal
        visible={confirmSheetOpen}
        title={t('styling.confirmSheetTitle')}
        presentation="overlay"
        avoidKeyboard={false}
        onClose={() => {
          if (!dispatchingSubmit && !isGenerating) {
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
            label={t('styling.startGenerate')}
            trailingIcon={
              freeOnboardingSingleView || dailyFreeStyling.free ? undefined : (
                <Gem size={14} color={accent.onPrimary} />
              )
            }
            trailingLabel={stylingPriceLabel}
            loading={dispatchingSubmit || isGenerating}
            disabled={!readinessCheck.ok || dispatchingSubmit || isGenerating}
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
            {confirmMediaItems.map((item) => (
              <View key={item.key} style={styles.confirmItem}>
                <View style={styles.confirmThumb}>
                  <AmbientMediaImage
                    source={item.source}
                    fit={item.key === 'body_type' ? 'cover' : item.isContain ? 'ambient-contain' : 'cover'}
                    contentPosition={item.key === 'body_type' || item.isContain ? 'center' : 'top'}
                    allowSlightHorizontalCover={
                      item.key !== 'body_type' && item.key !== 'furniture' && item.isContain
                    }
                    studioBackgroundColor={
                      item.key === 'furniture'
                        ? COLORS.surfaceStudioGrey
                        : undefined
                    }
                    loadingPlaceholder={
                      item.key === 'body_type' || item.key === 'furniture'
                        ? 'none'
                        : undefined
                    }
                    blurRadius={8}
                  />
                </View>
                <Text style={styles.confirmItemLabel} numberOfLines={1}>
                  {item.label}
                </Text>
              </View>
            ))}
          </ScrollView>

          {confirmPromptSummaryItems.length > 0 ? (
            <View style={styles.confirmSummaryBox}>
              {confirmPromptSummaryItems.map((item) => (
                <View key={item.key} style={styles.confirmSummaryItem}>
                  <Text style={styles.confirmSummaryCat}>{item.categoryLabel}</Text>
                  {item.swatch ? (
                    <View
                      style={[styles.confirmSummarySwatch, { backgroundColor: item.swatch }]}
                    />
                  ) : null}
                  <Text style={styles.confirmSummaryVal}>{item.valueLabel}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {renderSpecSelectors({ showViewMode: true })}

          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            placeholder={t('styling.promptPlaceholder')}
            placeholderTextColor={COLORS.textMuted}
            maxLength={500}
            style={styles.promptField}
          />
        </View>
      </BottomSheetModal>

      {/* AI Retouch Spec Settings Sheet */}
      {/* app/identity-studio.tsx already wraps StylingWorkbench in KeyboardAvoidingView. */}
      <BottomSheetModal
        visible={retouchSpecSheetOpen}
        title={t('styling.specSheetTitle')}
        presentation="overlay"
        avoidKeyboard={false}
        onClose={() => setRetouchSpecSheetOpen(false)}
        footer={
          <InkButton
            label={t('common.done')}
            onPress={() => setRetouchSpecSheetOpen(false)}
            style={{ flex: 1 }}
          />
        }
      >
        <View style={styles.sheetGap}>{renderSpecSelectors()}</View>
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
  stageActionRail: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 6,
    gap: 8,
    alignItems: 'flex-end',
  },
  stageActionIconBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassPillShell: {
    borderRadius: RADII.pill,
  },
  subjectSlide: {
    height: '100%',
    position: 'relative',
  },
  subjectStripFloating: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 12,
    zIndex: 6,
  },
  retouchSubjectStripWrap: {
    flexGrow: 0,
    flexShrink: 0,
    marginBottom: 8,
  },
  subjectStripCenterWrap: {
    width: '100%',
    flexGrow: 0,
    flexShrink: 0,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  subjectStripScroll: {
    height: 48,
    flexGrow: 0,
    flexShrink: 0,
    maxWidth: '100%',
  },
  subjectStripContent: {
    gap: 8,
    alignItems: 'center',
  },
  subjectStripSlot: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subjectStripThumb: {
    ...SQUIRCLE,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: 'transparent',
  },
  subjectStripThumbActive: {
    width: 48,
    height: 48,
  },
  subjectStripThumbInactive: {
    width: 44,
    height: 44,
  },
  subjectStripFallback: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subjectStripThumbBorder: {
    ...SQUIRCLE,
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADII.sm,
  },
  subjectStripThumbBorderActive: {
    borderWidth: 2,
  },
  subjectStripThumbBorderInactive: {
    borderWidth: 1,
    borderColor: COLORS.glassButton,
  },
  glassPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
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
    ...SQUIRCLE,
    width: 72,
    height: 96,
    borderRadius: RADII.sm,
    shadowColor: COLORS.pureBlack,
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
    ...SQUIRCLE,
    flex: 1,
    width: '100%',
    height: '100%',
    borderRadius: RADII.sm,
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
    textShadowColor: COLORS.textShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  pipInsetBorder: {
    ...SQUIRCLE,
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.glassButton,
  },
  cloudPickBarWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 10,
    zIndex: 11,
  },
  cloudTrayHead: {
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cloudTrayTitle: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  cloudTrayCount: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  previewFooter: {
    ...SQUIRCLE,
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
    borderRadius: RADII.card,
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
  pickBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textOnInk,
  },
  generatingOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: COLORS.mediaOverlayDim,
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
    backgroundColor: COLORS.progressTrackOnDark,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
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
  },
  guideStrip: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  guideStepBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  guideStepText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  guideStripText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  guideStripActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  guideActionBtn: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textOnInk,
  },
  guideCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    flexShrink: 0,
  },
  clearCatBtnDisabled: {
    opacity: 0.42,
    backgroundColor: COLORS.surfaceSoft,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniToolBtnPressed: {
    transform: [{ scale: 0.96 }],
    opacity: 0.88,
  },
  subStrip: {
    paddingHorizontal: 12,
    gap: 6,
  },
  makeupIntensityBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  makeupIntensityLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  makeupIntensityTrack: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  makeupIntensityChip: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  makeupIntensityChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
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
    alignItems: 'center',
  },
  tplCard: {
    width: 76,
    alignItems: 'center',
    gap: 4,
  },
  tplThumb: {
    ...SQUIRCLE,
    width: 76,
    height: 96,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 2,
    borderColor: 'transparent',
    position: 'relative',
  },
  tplThumbSquare: {
    height: 76,
  },
  tplThumbMedia: {
    borderColor: COLORS.mediaEdge,
  },
  tplThumbPreview: {
    borderColor: COLORS.surfaceInk,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  tplName: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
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
    ...SQUIRCLE,
    width: 72,
    height: 72,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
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
    ...SQUIRCLE,
    minWidth: 56,
    minHeight: 50,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADII.sm,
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
  confirmStrip: {
    gap: 8,
  },
  confirmItem: {
    width: 64,
    alignItems: 'center',
    gap: 4,
  },
  confirmThumb: {
    ...SQUIRCLE,
    width: 64,
    height: 84,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
    position: 'relative',
  },
  confirmItemLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  confirmSummaryBox: {
    ...SQUIRCLE,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  confirmSummaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  confirmSummaryCat: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  confirmSummarySwatch: {
    width: 10,
    height: 10,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  confirmSummaryVal: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  promptField: {
    ...SQUIRCLE,
    minHeight: 76,
    maxHeight: 112,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 16,
    lineHeight: 22,
  },
  previewCloseShell: {
    borderRadius: RADII.pill,
  },
  previewClose: {
    minWidth: TOUCH_TARGET_MIN,
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.pill,
  },
  cloudSkeletonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  cloudSkeletonThumb: {
    ...SQUIRCLE,
    width: 76,
    height: 96,
    borderRadius: RADII.xs,
    backgroundColor: COLORS.surfaceControl,
  },
  cloudSkeletonThumbSquare: {
    height: 76,
  },
  cloudSkeletonLine: {
    width: 52,
    height: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
  },
  cloudStateBox: {
    minHeight: 112,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cloudStateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  cloudRetryBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cloudRetryText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  cloudFooterLoader: {
    width: 44,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
