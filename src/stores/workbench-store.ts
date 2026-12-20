import { Asset as ExpoAsset } from 'expo-asset';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { getOrCreateInstallDeviceId } from '@/services/auth/device-id';
import { getApiBaseUrl, type DataMode } from '@/config/env';
import {
  canUseFreeOnboardingMultiview,
  shouldShowDailyFreeStylingBadge,
} from '@/domain/influencer/app-billing';
import {
  isSessionExpiredError,
  requiresLoginForAction,
  type LoginGateReason,
} from '@/domain/influencer/auth-gate';
import {
  EXPLORE_ALL_CATEGORIES_KEY,
  mapExploreFeedResponseToTemplates,
  mapExploreSnapshotToTemplates,
  shouldResetExploreTemplatesOnCategoryLoad,
  type ExploreCategoryOption,
  type ExploreFeedMode,
} from '@/domain/influencer/explore-adapter';
import {
  filterIdentitiesForScope,
  isLiveAccountScope,
  resolveIdentityStorageScope,
  type AccountStorageScope,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  buildAlbumImportedIdentity,
  validateAlbumIdentityCandidates,
  type AlbumPhotoCandidate,
} from '@/domain/influencer/identity-import';
import {
  DEFAULT_FEMALE_BODY_PRESET_ID,
  DEFAULT_MODULE_MODEL_ID,
  DEFAULT_MODULE_MODEL_VERSION,
  DEFAULT_MODULE_RESOLUTION,
  MODULE_CARD_LABELS,
  buildModuleBaseFullbodyPrompt,
  buildModuleCardStylingRequest,
  buildModuleFaceCardPrompt,
  buildModuleLegacyStylingCompositePrompt,
  buildModuleStylingCompositePrompt,
  collectModuleSubTaskIds,
  getFemaleBodyPreset,
  isIdentityModule,
  normalizeIdentityModuleName,
  quoteIdentityModuleCredits,
  reconcileModuleIdentitiesWithTasks,
  resolveModuleStylingGatewayCaps,
  suggestModuleName,
} from '@/domain/influencer/identity-module';
import {
  compileIdentitySubmissionPrompt,
  countCapturedShots,
  getIdentityModelMeta,
  getViewModeSpec,
  isIdentityDesignReady,
  quoteIdentityGenerationCredits,
  resolveSelectableIdentityModels,
  SHOT_SLOT_ORDER,
  suggestIdentityName,
  type ImageModelPriceEntry,
} from '@/domain/influencer/identity-design';
import {
  DEFAULT_PRICING_CONFIG,
  areTaskListsEqual,
  filterVisibleWorkTasks,
  hasActiveGatewayTasks,
  hydrateMultiviewTasks,
  mergeGatewayCharactersIntoIdentities,
  mergeLocalVideoTaskMetadata,
  normalizeGatewayTask,
  prependTaskToWorks,
  resolvePreferredVideoResolution,
  type GatewayCapabilities,
  type LivePricingConfig,
  type LocalTaskMetadata,
} from '@/domain/influencer/live-adapters';
import {
  LOCAL_WORK_TASK_PREFIX,
  buildLocalImportedWorkTask,
  extractDirectVideoTitleFromUrl,
  filterLocalWorksForScope,
  isLocalImportedTask,
  resolveNextWorksFilterAfterImport,
  sanitizeImportedWorkTitle,
  type ValidatedLocalWorkAlbumItem,
} from '@/domain/influencer/local-works';
import {
  LOCAL_VIDEO_UPLOAD_CACHE_MAX_ENTRIES,
  buildOptimisticStylingTask,
  buildOptimisticTask,
  buildScopedLocalUploadCacheKey,
  buildScopedVideoSourceCacheKey,
  createScopedUploadCache,
  filterUnreplacedOptimisticTasks,
  isOptimisticTask,
  isOptimisticTaskId,
  mergeWorksWithOptimisticTasks,
  shouldEagerPreuploadLocalVideo,
} from '@/domain/influencer/optimistic-tasks';
import {
  buildLinkImportTelemetryHeaders,
  buildSourceImportIdField,
  extractReportableRejectedUrl,
  isValidResearchImportId,
  mapClassifyErrorToTelemetryCode,
  shouldReportLinkTelemetry,
  type LinkImportReportPayload,
} from '@/domain/influencer/link-telemetry';
import { isDirectHttpMediaUrl, isOwnedGatewayReferenceUrl } from '@/domain/influencer/media-save';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import {
  DEFAULT_UPLOAD_CONCURRENCY,
  addHiddenWorkId,
  filterHiddenTasks,
  mergeRefreshedLivePricing,
  runWithConcurrencyLimit,
} from '@/domain/influencer/network-resilience';
import {
  TASKS_PAGE_SIZE,
  computeTaskPageHasMore,
  flattenUniqueTaskPages,
} from '@/domain/influencer/pagination';
import {
  CREDITS_PER_USD,
  RAW_QUOTA_PER_USD,
  normalizeBillableVideoDurationSec,
  quoteCharacterCredits,
  quoteRemakeVideoCredits,
} from '@/domain/influencer/pricing';
import {
  APP_PUBLIC_ASSET_MARKET,
  PUBLIC_STYLE_USAGE,
  publicStyleReferenceKey,
  type PublicStyleAsset,
  type PublicStyleSelection,
} from '@/domain/influencer/public-style-assets';
import { isVideoResolutionAvailable } from '@/domain/influencer/remake-quality';
import {
  STYLE_DIMENSION_ORDER,
  syncStyleSelectionOrder,
  updateStyleSelectionOrder,
  type StyleSessionSnapshot,
} from '@/domain/influencer/remake-style-dock';
import {
  CUSTOM_STYLE_OVERRIDE_ID,
  DEFAULT_STYLE_OVERRIDES,
  FOLLOW_STYLE_OVERRIDE_ID,
  REMAKE_CUSTOM_MAX_IMAGES,
  REMAKE_CUSTOM_PROMPT_MAX_LENGTH,
  applyStyleCustomImage,
  applyStyleOverrideState,
  buildMotionImageTags,
  buildMotionReferencePlan,
  compileRemakePrompt,
  countOmittedCustomRefImages,
  motionPromptReferences,
  pinDefaultIdentityFirst,
  prepareRemakeStyleReferences,
  removeStyleCustomImageState,
  resolveActiveRemakeIdentity,
  resolveNextSelectedIdentityId,
  resolveRemakeMotionMode,
  type MotionImageRefPlanItem,
} from '@/domain/influencer/remake-recipe';
import {
  RESEARCH_PLATFORM_META,
  applySelectedExtractedVariant,
  buildSafeVideoUploadFileName,
  classifyExtractUrl,
  formatResearchGatewayError,
  isResearchMediaExpired,
  normalizeGatewayResearchVideo,
  validateExtractedVideoForRemake,
} from '@/domain/influencer/research-video';
import { createIdempotentRequestId } from '@/domain/influencer/request-id';
import {
  MAX_SESSION_REALTIME_SIGNALS,
  compactSessionSignals,
  createFeedEvent,
  type FeedEventType,
  type SessionRealtimeSignal,
} from '@/domain/influencer/recommendation-events';
import {
  STYLE_EXTRACT_DIM_META,
  STYLE_EXTRACT_UNIT_USD,
  computeNextExtractPollDelayMs,
  isRemakeSubmitBlockedByStyleExtracts,
  isStyleExtractActiveStatus,
  quoteStyleExtractCredits,
  resolveActiveCustomRefMedia,
} from '@/domain/influencer/style-extract';
import {
  STYLING_PRESETS,
  STYLING_REF_SLOTS,
  buildMultiviewHandoffFromStyling,
  compileStylingRecipePrompt,
  compileStylingRequestPayload,
  getStylingCategoryLabel,
  hasExplicitCostumeSelection,
  hasNonStudioSceneSelection,
  isSystemTemplateReference,
  quoteStylingGenerationCredits,
  resolveStylingSupportedModes,
  resolveStylingTierSpec,
  type StylingGenerationTierId,
} from '@/domain/influencer/styling';
import type {
  ExtractSourceKind,
  ExtractedVideoInfo,
  FemaleBodyPresetId,
  IdentityAspectRatio,
  IdentityFraming,
  IdentityModelVersion,
  IdentityModuleCardSlot,
  IdentityModuleMetadata,
  IdentityReferenceUpload,
  IdentityResolution,
  IdentityShots,
  IdentityViewMode,
  ImageUpscaleModelOption,
  InfluencerTask,
  MediaVideoMeta,
  OptimisticSubmissionPhase,
  RefImageItem,
  Selection,
  ShotSlotId,
  StreamerIdentity,
  StyleCustomImages,
  StyleDimensionId,
  StyleExtractRecord,
  StyleOverrides,
  StylingRefSlot,
  StylingReferenceInput,
  TaskKind,
  UpscaleImageItem,
  UpscaleImageSource,
  UpscaleVideoSource,
  VideoGenerationResolution,
} from '@/domain/influencer/types';
import {
  DEFAULT_IMAGE_UPSCALE_OPTIONS,
  DEFAULT_VIDEO_UPSCALE_OPTIONS,
  VIDEO_UPSCALE_SCENE_LABELS,
  VIDEO_UPSCALE_STYLE_LABELS,
  compileImageUpscaleRequest,
  compileVideoUpscaleRequest,
  getImageUpscaleModelLabel,
  getVideoUpscaleModelLabel,
  resolveActiveImageUpscaleModel,
  resolveActiveVideoUpscaleModel,
  validateUpscaleImageCandidate,
  type ImageUpscaleFormState,
  type VideoUpscaleFormState,
} from '@/domain/influencer/upscale';
import { feedEventQueue } from '@/services/analytics/feed-event-queue';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import {
  resolveBundledAssetToLocalFile,
  resolveLocalFileMeta,
} from '@/services/api/media-probe';
import { uploadLocalMediaToGateway } from '@/services/api/media-upload';
import { cleanupCapturedFrameFile } from '@/services/media/video-frame-capture';
import {
  downloadExtractedVideoToCache,
  type CachedExtractedVideo,
} from '@/services/api/research-media-service';
import {
  EXTRACT_COVERS,
  HERO_TEMPLATES,
  INITIAL_STARMIR_WORKS,
  STYLE_PRESETS,
  VIEW_MODE_DEMO_ASSETS,
  createInitialIdentities,
  type HeroTemplateItem,
} from '@/services/api/starmiro-catalog';
import {
  clearLegacyUnscopedHiddenWorksStorage,
  loadHiddenWorkIds,
  saveHiddenWorkIds,
} from '@/services/storage/hidden-works-storage';
import {
  clearLegacyUnscopedIdentityStorage,
  loadPersistedIdentities,
  persistLocalIdentityImages,
  savePersistedIdentities,
} from '@/services/storage/identity-storage';
import {
  cleanupTempLocalFile,
  deletePersistedLocalWorkFiles,
  downloadAndPersistLocalWorkCover,
  loadPersistedLocalWorks,
  persistLocalWorkMediaFile,
  savePersistedLocalWorks,
} from '@/services/storage/local-works-storage';
import {
  WORK_MEDIA_CACHE_CONCURRENCY,
  WORK_MEDIA_CACHE_FAIL_COOLDOWN_MS,
  WORK_MEDIA_CACHE_MAX_BYTES,
  attachCachedMediaToTasks,
  pruneWorkCacheEntriesLru,
  selectPendingWorkCacheJobs,
  serializeCachedTasksSnapshot,
  type WorkCacheSlot,
  type WorkMediaCacheEntry,
  type WorkMediaCacheJob,
  type WorkMediaCacheManifest,
} from '@/domain/influencer/work-media-cache';
import {
  deleteCachedWorkFiles,
  downloadWorkMediaToCache,
  loadWorkMediaCache,
  saveWorkMediaCacheManifest,
} from '@/services/storage/work-media-cache-storage';
import {
  FAVORITE_TEMPLATE_FEED_CATEGORY_ID,
  mergeFavoriteTemplateLists,
  parseGatewayFavoritesResponse,
  toggleFavoriteTemplateList,
  type FavoriteTemplateRecord,
} from '@/domain/influencer/template-favorites';
import {
  createDefaultUserPreferences,
  fromUserPreferencesDto,
  mergeGuestAndAccountPreferences,
  rankTemplatesLocallyByPreferences,
  toUserPreferencesDto,
  type UserCreatorPreferences,
} from '@/domain/influencer/user-preferences';
import {
  loadStoredTemplateFavorites,
  saveStoredTemplateFavorites,
} from '@/services/storage/favorites-storage';
import {
  loadStoredUserPreferences,
  saveStoredUserPreferences,
} from '@/services/storage/preferences-storage';
import { useAuthStore } from './auth-store';
import { useToastStore } from './toast-store';

export type WorksFilter = 'all' | 'character' | 'video' | 'running';
export type StudioEntryMode = 'fresh' | 'prefill';
export type RemakeScrollTarget = 'top' | 'style' | null;
export type MultiViewSubmitResult =
  | { status: 'submitted' }
  | { status: 'login_required'; reason: LoginGateReason }
  | { status: 'paywall_required'; requiredCredits: number }
  | { status: 'failed' };

const LOCK_360_CREDITS_FALLBACK = 4;
const DEFAULT_GATEWAY_CAPABILITIES: GatewayCapabilities = {
  creationEnabled: null,
  video1080pAvailable: null,
  characterAvailable: null,
  referenceImageAvailable: null,
  multiviewAvailable: null,
};
const DEMO_WORK_IDS = new Set(INITIAL_STARMIR_WORKS.map((w) => w.task_id));
const uploadedBundledAssetUrls = new Map<number | string, string>();
const localImageUploadCache = createScopedUploadCache();
const localVideoUploadCache = createScopedUploadCache({
  maxEntries: LOCAL_VIDEO_UPLOAD_CACHE_MAX_ENTRIES,
});

interface OptimisticJobContext {
  token: string;
  requestId: string;
  scope: IdentityStorageScope | null;
  isJobActive: () => boolean;
  markCreating: () => void;
}

interface OptimisticJobResult {
  created: InfluencerTask | null | undefined;
  localMeta?: LocalTaskMetadata;
  extraSuccessState?: Partial<WorkbenchState>;
}

interface OptimisticSubmissionJob {
  taskId: string;
  requestId: string;
  kind: TaskKind;
  scope: IdentityStorageScope | null;
  quotedCredits: number;
  parentTaskId?: string;
  fallbackErrorMessage: string;
  isUploadsReady: (scope: IdentityStorageScope | null) => boolean;
  execute: (ctx: OptimisticJobContext) => Promise<OptimisticJobResult>;
  onRetryStart?: (state: WorkbenchState) => Partial<WorkbenchState>;
  onRollback?: (state: WorkbenchState) => Partial<WorkbenchState>;
}

const optimisticSubmissionJobs = new Map<string, OptimisticSubmissionJob>();
let syncLiveTasksInFlight: Promise<void> | null = null;
let loadMoreTasksInFlight: Promise<void> | null = null;
let syncLiveTasksEpoch = 0;
let hydrateSessionEpoch = 0;
let rawLiveTaskPages: InfluencerTask[][] = [];
let pricingRefreshEpoch = 0;
let exploreFeedRequestEpoch = 0;
const generatingMultiViewTaskIds = new Set<string>();
const moduleFullbodyDispatchInFlight = new Set<string>();
let workCacheEpoch = 0;
let pendingWorkCacheQueue: WorkMediaCacheJob[] = [];
let activeWorkCacheWorkers = 0;
const failedWorkCacheCooldown = new Map<string, number>();
let protectedPreviewTaskId: string | null = null;
let lastPersistedSnapshotKey = '';
let styleExtractRunSeq = 0;
const activeStyleExtractTokens = new Map<StyleDimensionId, number>();
const activeStyleExtractTimers = new Map<StyleDimensionId, ReturnType<typeof setTimeout>>();

const MOCK_STYLE_EXTRACT_ASSETS: Record<StyleDimensionId, number> = {
  outfit: MEDIA_ASSETS.starmiroGalaVelvet as number,
  hair: MEDIA_ASSETS.starmiroModelBase as number,
  accessory: MEDIA_ASSETS.starmiroStreetOotd as number,
  scene: MEDIA_ASSETS.starmiroSunsetBeach as number,
};

async function reportBlindSpotLinkImport(
  payload: LinkImportReportPayload,
): Promise<string | undefined> {
  const auth = useAuthStore.getState();
  if (
    !shouldReportLinkTelemetry({
      dataMode: auth.dataMode,
      isGuest: auth.isGuest,
      token: auth.token,
    }) ||
    !auth.token
  ) {
    return undefined;
  }
  try {
    const clientSurface = Platform.OS;
    const appVersion = Constants.expoConfig?.version ?? '1.0.0';
    const headers = buildLinkImportTelemetryHeaders({
      clientSurface,
      appVersion,
    });
    const res = await gatewayApi.reportLinkImport(
      auth.token,
      {
        ...payload,
        client_surface: clientSurface,
        app_version: appVersion,
      },
      headers,
    );
    return isValidResearchImportId(res?.import_id) ? res.import_id : undefined;
  } catch {
    return undefined;
  }
}

function clearStyleExtractTimer(dim: StyleDimensionId): void {
  const timer = activeStyleExtractTimers.get(dim);
  if (timer) {
    clearTimeout(timer);
    activeStyleExtractTimers.delete(dim);
  }
}

let protectedStyleSessionUris = new Set<string>();

function collectStyleSnapshotUris(snapshot: StyleSessionSnapshot): Set<string> {
  const uris = new Set<string>();
  for (const item of Object.values(snapshot.styleCustomImages)) {
    if (item?.uri) uris.add(item.uri);
  }
  for (const rec of Object.values(snapshot.styleExtracts)) {
    if (rec?.sourceUri) uris.add(rec.sourceUri);
    if (rec?.extractedUri) uris.add(rec.extractedUri);
  }
  for (const item of snapshot.remakeCustomImages ?? []) {
    if (item?.uri) uris.add(item.uri);
  }
  return uris;
}

function cleanupStyleUriIfUnprotected(uri?: string | null): void {
  if (!uri || protectedStyleSessionUris.has(uri)) return;
  cleanupCapturedFrameFile(uri);
}

function cancelStyleExtractRun(dim: StyleDimensionId, discardUri?: string | null): void {
  activeStyleExtractTokens.delete(dim);
  clearStyleExtractTimer(dim);
  if (discardUri) {
    cleanupStyleUriIfUnprotected(discardUri);
  }
}

function cancelAllStyleExtractRuns(
  extracts?: Partial<Record<StyleDimensionId, StyleExtractRecord>>,
  customImages?: StyleCustomImages,
): void {
  for (const dim of Array.from(activeStyleExtractTokens.keys())) {
    cancelStyleExtractRun(dim);
  }
  for (const timer of activeStyleExtractTimers.values()) {
    clearTimeout(timer);
  }
  activeStyleExtractTimers.clear();
  if (extracts) {
    for (const rec of Object.values(extracts)) {
      if (rec?.sourceUri) cleanupStyleUriIfUnprotected(rec.sourceUri);
    }
  }
  if (customImages) {
    for (const item of Object.values(customImages)) {
      if (item?.uri) cleanupStyleUriIfUnprotected(item.uri);
    }
  }
}

async function resolveMockStyleExtractUri(dim: StyleDimensionId, fallbackUri: string): Promise<string> {
  try {
    const asset = ExpoAsset.fromModule(MOCK_STYLE_EXTRACT_ASSETS[dim]);
    await asset.downloadAsync().catch(() => undefined);
    if (asset.localUri) return asset.localUri;
    if (asset.uri) return asset.uri;
  } catch {
    // Fallback to source URI if asset module resolution is unavailable.
  }
  return fallbackUri;
}

function scheduleStyleExtractTimer(
  dim: StyleDimensionId,
  delayMs: number,
  fn: () => void,
): void {
  clearStyleExtractTimer(dim);
  const timer = setTimeout(() => {
    activeStyleExtractTimers.delete(dim);
    fn();
  }, delayMs);
  activeStyleExtractTimers.set(dim, timer);
}

function bumpSyncTasksEpoch(): void {
  syncLiveTasksEpoch += 1;
  syncLiveTasksInFlight = null;
  loadMoreTasksInFlight = null;
}

function getCurrentStorageScope(): IdentityStorageScope | null {
  const auth = useAuthStore.getState();
  return resolveIdentityStorageScope({
    dataMode: auth.dataMode,
    isGuest: auth.isGuest,
    token: auth.token,
    accountKey: auth.accountKey,
  });
}

function sanitizeLiveMediaDrafts(
  state: Pick<
    WorkbenchState,
    'refVideo' | 'extractedVideo' | 'upscaleVideoSource' | 'upscaleImageSource'
  >,
  clearTaskBound: boolean,
): Pick<
  WorkbenchState,
  'refVideo' | 'extractedVideo' | 'upscaleVideoSource' | 'upscaleImageSource'
> {
  const refVideo =
    state.refVideo &&
    !state.refVideo.uri.startsWith('mock://') &&
    (!clearTaskBound || state.refVideo.sourceKind !== 'work')
      ? state.refVideo
      : null;

  const extractedVideo = state.extractedVideo?.isMock ? null : state.extractedVideo;

  const uv = state.upscaleVideoSource;
  const upscaleVideoSource =
    uv && !uv.isMock && (!clearTaskBound || uv.kind !== 'task')
      ? uv.kind === 'local' && uv.uri.startsWith('mock://')
        ? null
        : uv
      : null;

  const ui = state.upscaleImageSource;
  let upscaleImageSource: UpscaleImageSource | null = null;
  if (ui) {
    if (ui.kind === 'local') {
      const items = ui.items.filter(
        (item) =>
          !item.isMock &&
          typeof item.uri === 'string' &&
          !item.uri.startsWith('mock://'),
      );
      upscaleImageSource = items.length > 0 ? { kind: 'local', items } : null;
    } else if (!ui.isMock && !clearTaskBound) {
      upscaleImageSource = ui;
    }
  }

  return {
    refVideo,
    extractedVideo,
    upscaleVideoSource,
    upscaleImageSource,
  };
}

export interface SubmitNavigationOptions {
  onRetrySubmitted?: () => void;
}

export interface SubmitRemakeOptions extends SubmitNavigationOptions {
  resolution?: VideoGenerationResolution;
}

export interface StyleReferenceInput {
  uri: string;
  label: string;
  sourceKind: 'video_frame' | 'album' | 'preset';
  sourceTimeSec?: number;
  sourceDurationSec?: number;
  sourceAspectRatio?: string;
  mimeType?: string;
  bytes?: number;
  remoteUrl?: string;
}

export interface SaveIdentityInput {
  name: string;
  shots: IdentityShots;
  shotMeta?: Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>>;
  setAsDefault?: boolean;
}

export interface ImportAlbumIdentityInput {
  name: string;
  photos: AlbumPhotoCandidate[];
  setAsDefault: boolean;
  selectForRemake?: boolean;
}

export interface StudioGenerationInput {
  viewMode: IdentityViewMode;
  modelId: string;
  modelVersion?: IdentityModelVersion;
  prompt: string;
  aspectRatio: IdentityAspectRatio;
  framing?: IdentityFraming;
  resolution: IdentityResolution;
  identityLock: boolean;
  shots: IdentityShots;
  remoteShots?: Partial<Record<ShotSlotId, string>>;
  shotMeta?: Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>>;
  title?: string;
  useFreeOnboardingMultiview?: boolean;
}

export interface StudioGenerationDraft {
  status: 'idle' | 'uploading' | 'generating' | 'succeeded' | 'failed';
  requestId?: string;
  taskId?: string;
  progress: number;
  imageUri?: string | number;
  remoteUrl?: string;
  error?: string;
  viewMode: IdentityViewMode;
  modelId: string;
  modelVersion?: IdentityModelVersion;
  prompt: string;
  aspectRatio: IdentityAspectRatio;
  framing?: IdentityFraming;
  resolution: IdentityResolution;
  identityLock: boolean;
  shots: IdentityShots;
  remoteShots: Partial<Record<ShotSlotId, string>>;
  shotMeta: Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>>;
  creditsUsed?: number;
}

export interface StylingHistoryEntry {
  id: string;
  title: string;
  imageUri: string | number;
  remoteUrl?: string;
  subjectUri: string | number;
  taskId?: string;
  modelId: string;
  modelVersion?: IdentityModelVersion;
  resolution: IdentityResolution;
  aspectRatio: IdentityAspectRatio;
  framing?: IdentityFraming;
  presetId?: string;
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  prompt?: string;
}

export interface CreateIdentityModuleInput {
  name?: string;
  bodyPresetId: FemaleBodyPresetId;
  modelId?: string;
  modelVersion?: IdentityModelVersion;
  resolution?: IdentityResolution;
  frontUri: string | number;
  frontRemoteUrl?: string;
  frontMeta?: { bytes?: number; mimeType?: string };
  extraUri?: string | number;
  extraRemoteUrl?: string;
  extraMeta?: { bytes?: number; mimeType?: string };
  setAsDefault?: boolean;
}

export interface StylingGenerationInput {
  source?: 'styling' | 'retouch';
  subjectUri: string | number;
  remoteSubjectUrl?: string;
  subjectMeta?: { bytes?: number; mimeType?: string };
  moduleIdentityId?: string;
  tierId: StylingGenerationTierId;
  aspectRatio: IdentityAspectRatio;
  framing?: IdentityFraming;
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  customUploadSlots?: Partial<
    Record<StylingRefSlot, { uri: string | number; bytes?: number; mimeType?: string }>
  >;
  presetId?: string;
  recipePresetId?: string;
  prompt?: string;
  title?: string;
}

export interface StylingGenerationDraft {
  status: 'idle' | 'uploading' | 'generating' | 'succeeded' | 'failed';
  requestId?: string;
  taskId?: string;
  progress: number;
  error?: string;
  activeHistoryId?: string;
}

interface PrepareRemakeOpts {
  identityId?: string;
  video?: MediaVideoMeta;
  styleDim?: StyleDimensionId;
  scrollToStyle?: boolean;
  openVideoPicker?: boolean;
}

interface WorkbenchState {
  hydratedScope: IdentityStorageScope | null;
  identities: StreamerIdentity[];
  defaultIdentityId: string;
  selectedIdentityId: string | null;
  studioEntryMode: StudioEntryMode;
  studioPrefillIdentityId: string | null;
  studioGeneration: StudioGenerationDraft | null;
  stylingGeneration: StylingGenerationDraft | null;
  stylingHistory: StylingHistoryEntry[];

  refVideo: MediaVideoMeta | null;
  activeStyleDim: StyleDimensionId;
  styleOverrides: StyleOverrides;
  styleCustomImages: StyleCustomImages;
  styleExtracts: Partial<Record<StyleDimensionId, StyleExtractRecord>>;
  publicStyleSelections: Partial<Record<StyleDimensionId, PublicStyleSelection>>;
  publicStyleAssets: Partial<Record<StyleDimensionId, PublicStyleAsset>>;
  styleSelectionOrder: StyleDimensionId[];
  remakeCustomPrompt: string;
  remakeCustomImages: RefImageItem[];
  remakeScrollTarget: RemakeScrollTarget;
  remakeAutoOpenPicker: boolean;

  liveExploreHero: HeroTemplateItem[];
  liveExploreTemplates: HeroTemplateItem[];
  loadingExplore: boolean;
  exploreLoaded: boolean;
  exploreError: boolean;
  exploreCategory: string;
  exploreTemplatesCategory: string | null;
  exploreCategories: ExploreCategoryOption[];
  exploreCursor: string | null;
  exploreHasMore: boolean;
  loadingMoreExplore: boolean;
  exploreLoadMoreError: boolean;
  exploreFeedMode: ExploreFeedMode;
  exploreSessionId: string;
  dislikedTemplateIds: string[];
  favoriteTemplates: FavoriteTemplateRecord[];
  favoritesLoaded: boolean;
  sessionSignals: SessionRealtimeSignal[];
  userPreferences: UserCreatorPreferences | null;
  preferencesLoaded: boolean;
  gatewayCapabilities: GatewayCapabilities;
  localVideoMetaByTaskId: Record<string, LocalTaskMetadata>;

  extractedVideo: ExtractedVideoInfo | null;
  extracting: boolean;
  extractError: string | null;

  worksFilter: WorksFilter;
  optimisticTasks: InfluencerTask[];
  localWorks: InfluencerTask[];
  works: InfluencerTask[];
  hiddenWorkIds: string[];
  workMediaCacheEntries: Record<string, WorkMediaCacheEntry>;
  submitting: boolean;
  submittingUpscale: boolean;
  syncingTasks: boolean;
  tasksSyncError: string | null;
  tasksLoadedOnce: boolean;
  tasksPage: number;
  tasksTotal: number | null;
  tasksHasMore: boolean;
  loadingMoreTasks: boolean;
  tasksLoadMoreError: string | null;

  upscaleVideoSource: UpscaleVideoSource | null;
  upscaleImageSource: UpscaleImageSource | null;

  pricingConfig: LivePricingConfig;
  imageModelPricesUsd: Record<string, ImageModelPriceEntry>;
  imageModelVersionPricesUsd: Record<
    string,
    Partial<Record<string, Partial<Record<IdentityResolution, number>>>>
  >;
  videoResolutionPricesUsd: Partial<Record<VideoGenerationResolution, number>>;
  pendingMultiviewTaskIds: Record<string, boolean>;

  hydrateForSession: (
    mode: DataMode,
    token: string | null,
    opts?: { isGuest?: boolean; accountKey?: string | null },
  ) => Promise<void>;
  saveUserPreferences: (prefs: UserCreatorPreferences) => Promise<void>;
  skipCreatorOnboarding: () => Promise<void>;
  setExploreCategory: (category: string) => void;
  loadExploreFeed: (opts?: {
    category?: string;
    refresh?: boolean;
    loadMore?: boolean;
  }) => Promise<void>;
  loadLiveExplore: () => Promise<void>;
  recordFeedEvent: (input: {
    event_type: FeedEventType;
    template_id?: string;
    rec_trace_id?: string;
    category?: string;
    tags?: string[];
    position?: number;
    watch_ms?: number;
    duration_ms?: number;
    loop_count?: number;
  }) => void;
  dislikeTemplate: (
    template: Pick<HeroTemplateItem, 'id' | 'category' | 'tags' | 'recTraceId'>,
  ) => void;
  toggleFavoriteTemplate: (template: HeroTemplateItem) => Promise<boolean>;
  refreshLivePricing: () => Promise<boolean>;

  setDefaultIdentity: (id: string) => void;
  selectIdentityForRemake: (id: string | null) => void;
  prepareStudio: (mode: StudioEntryMode, identityId?: string) => void;
  clearStudioGeneration: () => void;
  generateIdentityPreview: (
    input: StudioGenerationInput,
    opts?: SubmitNavigationOptions,
  ) => Promise<boolean>;
  commitGeneratedIdentity: (opts: {
    name: string;
    setAsDefault?: boolean;
  }) => StreamerIdentity | null;
  clearStylingGeneration: () => void;
  preuploadLocalImage: (
    source: string | number,
    opts?: { tag?: string; knownMeta?: { bytes?: number; mimeType?: string } },
  ) => void;
  preuploadLocalVideo: (params: {
    uri: string;
    fileName: string;
    container: 'mp4' | 'mov' | 'other' | string;
    bytes?: number;
    mimeType?: string;
    maxBytes?: number;
    sourcePlatform?: ExtractSourceKind;
    force?: boolean;
  }) => void;
  preuploadRefVideo: (refVideo: MediaVideoMeta | null | undefined) => void;
  preuploadUpscaleImage: (item: UpscaleImageItem, activeModel: ImageUpscaleModelOption) => void;
  generateStylingPreview: (
    input: StylingGenerationInput,
    opts?: SubmitNavigationOptions,
  ) => Promise<boolean>;
  retryOptimisticTask: (taskId: string) => Promise<boolean>;
  commitStylingLook: (opts: {
    entryId?: string;
    name?: string;
    setAsDefault?: boolean;
  }) => StreamerIdentity | null;
  generateMultiviewFromStylingResult: (
    entry: StylingHistoryEntry,
    opts?: SubmitNavigationOptions,
  ) => Promise<boolean>;
  saveTaskAsIdentity: (taskId: string) => StreamerIdentity | null;
  saveNewIdentity: (input: SaveIdentityInput) => Promise<boolean>;
  importAlbumIdentity: (input: ImportAlbumIdentityInput) => Promise<StreamerIdentity | null>;
  createIdentityModule: (
    input: CreateIdentityModuleInput,
    opts?: SubmitNavigationOptions,
  ) => Promise<boolean>;
  triggerModuleBaseFullbodyCard: (
    moduleId: string,
    faceRemoteUrl?: string,
  ) => Promise<boolean>;
  regenerateModuleCard: (
    identityId: string,
    slot: Extract<IdentityModuleCardSlot, 'face' | 'base_fullbody'>,
    opts?: SubmitNavigationOptions,
  ) => Promise<boolean>;
  renameIdentity: (identityId: string, nextName: string) => boolean;

  prepareRemake: (opts?: PrepareRemakeOpts) => void;
  clearRemakeScrollTarget: () => void;
  clearRemakeAutoOpenPicker: () => void;
  setRefVideo: (video: MediaVideoMeta | null) => void;
  updateRefVideoDuration: (durationSec: number) => void;
  setActiveStyleDim: (dim: StyleDimensionId) => void;
  setStyleOverride: (dim: StyleDimensionId, presetId: string) => void;
  setPublicStyleSelection: (
    dim: StyleDimensionId,
    selection: PublicStyleSelection,
    asset?: PublicStyleAsset,
  ) => void;
  resetStyleOverrides: () => void;
  setRemakeCustomDraft: (draft: { prompt: string; images: RefImageItem[] }) => void;
  clearRemakeCustomDraft: () => void;
  pinStyleSessionSnapshot: (snapshot: StyleSessionSnapshot) => void;
  releaseStyleSessionSnapshot: () => void;
  restoreStyleSessionSnapshot: (snapshot: StyleSessionSnapshot) => void;
  setStyleCustomImage: (dim: StyleDimensionId, item: RefImageItem) => void;
  removeStyleCustomImage: (dim: StyleDimensionId) => void;
  applyStyleDirectImage: (dim: StyleDimensionId, input: StyleReferenceInput) => void;
  startStyleElementExtract: (dim: StyleDimensionId, input: StyleReferenceInput) => Promise<boolean>;
  setStyleExtractViewMode: (dim: StyleDimensionId, viewMode: 'extracted' | 'original') => void;
  commitStyleExtractMode: (dim: StyleDimensionId, viewMode: 'extracted' | 'original') => void;
  submitRemakeGeneration: (opts?: SubmitRemakeOptions) => Promise<boolean>;

  extractVideoFromUrl: (
    rawUrl: string,
    opts?: {
      quality?: string;
      silent?: boolean;
      onRetryAfterPaywall?: () => Promise<void>;
    },
  ) => Promise<{ ok: true; info: ExtractedVideoInfo } | { ok: false; reason: string }>;
  importReferenceLinkToRemake: (
    rawUrl: string,
  ) => Promise<{ ok: true } | { ok: false; reason: string }>;
  importWorkFromLink: (
    rawUrl: string,
  ) => Promise<{ ok: true; task: InfluencerTask } | { ok: false; reason: string }>;
  importWorksFromAlbum: (
    items: ValidatedLocalWorkAlbumItem[],
  ) => Promise<{ ok: true; tasks: InfluencerTask[] } | { ok: false; reason: string }>;
  selectExtractedVariant: (spec: string) => void;
  ensureExtractedVideoCached: () => Promise<CachedExtractedVideo>;
  handoffExtractedToRemake: (
    opts?: { silent?: boolean },
  ) => Promise<{ ok: true } | { ok: false; reason: string }>;
  markExtractedSaved: (silent?: boolean) => void;
  clearExtractedVideo: () => void;
  clearExtractError: () => void;

  setWorksFilter: (filter: WorksFilter) => void;
  prepareUpscaleVideo: (source?: UpscaleVideoSource | null) => void;
  setUpscaleVideoSource: (source: UpscaleVideoSource | null) => void;
  submitVideoUpscale: (
    form: VideoUpscaleFormState,
    opts?: SubmitNavigationOptions,
  ) => Promise<boolean>;
  prepareUpscaleImage: (source?: UpscaleImageSource | null) => void;
  setUpscaleImageSource: (source: UpscaleImageSource | null) => void;
  submitImageUpscale: (
    form: ImageUpscaleFormState,
    opts?: SubmitNavigationOptions,
  ) => Promise<boolean>;
  generateMultiViewForTask: (
    taskId: string,
    opts?: { deferGate?: boolean },
  ) => Promise<MultiViewSubmitResult>;
  deleteWork: (taskId: string) => void;
  touchWorkMediaCache: (taskId: string) => void;
  invalidateWorkMediaCache: (taskId: string, slot: WorkCacheSlot) => void;
  syncLiveTasks: (opts?: { fresh?: boolean }) => Promise<void>;
  loadMoreLiveTasks: () => Promise<void>;
}

function buildSnapshotSignature(tasks: readonly InfluencerTask[]): string {
  return serializeCachedTasksSnapshot(tasks)
    .map(
      (t) =>
        `${t.task_id}:${t.status}:${t.video_uri ?? ''}:${typeof t.image_uri === 'string' ? t.image_uri : ''}:${typeof t.multiview_uri === 'string' ? t.multiview_uri : ''}:${t.title}`,
    )
    .join('|');
}

function resetWorkCacheRuntimeState(): void {
  workCacheEpoch += 1;
  pendingWorkCacheQueue = [];
  failedWorkCacheCooldown.clear();
  protectedPreviewTaskId = null;
  lastPersistedSnapshotKey = '';
}

function clearWorkCacheFailureCooldown(scope: AccountStorageScope, taskId: string): void {
  failedWorkCacheCooldown.delete(`${scope}:${taskId}:video`);
  failedWorkCacheCooldown.delete(`${scope}:${taskId}:image`);
  failedWorkCacheCooldown.delete(`${scope}:${taskId}:multiview`);
}

function enqueueAutoCacheWorks(
  scope: IdentityStorageScope | null,
  token: string | null,
  tasks: readonly InfluencerTask[],
  opts?: { priorityTaskIds?: ReadonlySet<string>; bypassCooldown?: boolean },
): void {
  if (Platform.OS === 'web' || !token || !isLiveAccountScope(scope)) {
    return;
  }

  const jobs = selectPendingWorkCacheJobs(
    tasks,
    useWorkbenchStore.getState().workMediaCacheEntries,
    { priorityTaskIds: opts?.priorityTaskIds },
  );
  if (jobs.length === 0) {
    return;
  }

  const now = Date.now();
  let changed = false;

  for (const job of jobs) {
    const cooldownKey = `${scope}:${job.taskId}:${job.slot}`;
    const cooldownUntil = failedWorkCacheCooldown.get(cooldownKey);
    if (!opts?.bypassCooldown && cooldownUntil !== undefined && cooldownUntil > now) {
      continue;
    }

    const existingIdx = pendingWorkCacheQueue.findIndex(
      (q) => q.taskId === job.taskId && q.slot === job.slot,
    );
    if (existingIdx >= 0) {
      if (job.priority > pendingWorkCacheQueue[existingIdx].priority) {
        pendingWorkCacheQueue[existingIdx] = job;
        changed = true;
      }
      continue;
    }

    pendingWorkCacheQueue.push(job);
    changed = true;
  }

  if (!changed && activeWorkCacheWorkers >= WORK_MEDIA_CACHE_CONCURRENCY) {
    return;
  }

  pendingWorkCacheQueue.sort((a, b) => b.priority - a.priority);

  const epoch = workCacheEpoch;
  const pumpWorker = async () => {
    try {
      while (pendingWorkCacheQueue.length > 0) {
        if (epoch !== workCacheEpoch || getCurrentStorageScope() !== scope) {
          return;
        }
        const auth = useAuthStore.getState();
        if (auth.dataMode !== 'live' || auth.token !== token) {
          return;
        }

        const nextJob = pendingWorkCacheQueue.shift();
        if (!nextJob) break;

        const record = await downloadWorkMediaToCache({
          scope,
          job: nextJob,
          token,
        });

        if (epoch !== workCacheEpoch || getCurrentStorageScope() !== scope) {
          return;
        }

        if (!record) {
          failedWorkCacheCooldown.set(
            `${scope}:${nextJob.taskId}:${nextJob.slot}`,
            Date.now() + WORK_MEDIA_CACHE_FAIL_COOLDOWN_MS,
          );
          continue;
        }

        failedWorkCacheCooldown.delete(`${scope}:${nextJob.taskId}:${nextJob.slot}`);

        const currentState = useWorkbenchStore.getState();
        const prevEntries = currentState.workMediaCacheEntries;
        const prevTaskEntry = prevEntries[nextJob.taskId] ?? {};
        const updatedEntries: Record<string, WorkMediaCacheEntry> = {
          ...prevEntries,
          [nextJob.taskId]: {
            ...prevTaskEntry,
            [nextJob.slot]: record,
          },
        };

        const protectedSet = protectedPreviewTaskId
          ? new Set([protectedPreviewTaskId])
          : undefined;
        const hiddenSet = new Set(currentState.hiddenWorkIds);
        const pruned = pruneWorkCacheEntriesLru(updatedEntries, {
          maxBytes: WORK_MEDIA_CACHE_MAX_BYTES,
          protectedTaskIds: protectedSet,
          hiddenTaskIds: hiddenSet,
        });

        if (pruned.removedRecords.length > 0) {
          deleteCachedWorkFiles(scope, pruned.removedRecords);
        }

        const nextWorks = attachCachedMediaToTasks(
          currentState.works,
          pruned.nextEntries,
        );
        const worksChanged = !areTaskListsEqual(currentState.works, nextWorks);

        useWorkbenchStore.setState({
          workMediaCacheEntries: pruned.nextEntries,
          ...(worksChanged ? { works: nextWorks } : {}),
        });

        lastPersistedSnapshotKey = buildSnapshotSignature(nextWorks);
        void saveWorkMediaCacheManifest(scope, {
          version: 1,
          entries: pruned.nextEntries,
          cachedTasks: nextWorks,
        });
      }
    } finally {
      activeWorkCacheWorkers = Math.max(0, activeWorkCacheWorkers - 1);
      if (
        pendingWorkCacheQueue.length > 0 &&
        activeWorkCacheWorkers < WORK_MEDIA_CACHE_CONCURRENCY &&
        epoch === workCacheEpoch &&
        getCurrentStorageScope() === scope
      ) {
        activeWorkCacheWorkers += 1;
        void pumpWorker();
      }
    }
  };

  while (
    activeWorkCacheWorkers < WORK_MEDIA_CACHE_CONCURRENCY &&
    pendingWorkCacheQueue.length > 0
  ) {
    activeWorkCacheWorkers += 1;
    void pumpWorker();
  }
}

function makeHexToken(): string {
  const bytes = Crypto.getRandomBytes(6);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getDefaultRefVideo(): MediaVideoMeta {
  const first = HERO_TEMPLATES[0];
  return {
    uri: `mock://${first.id}.mp4`,
    fileName: first.title,
    container: 'mp4',
    durationSec: first.duration,
    rawDurationSec: first.duration,
    width: 1080,
    height: 1920,
    fps: 30,
    cover: first.coverAsset,
  };
}

function dedupeIdentities(list: StreamerIdentity[]): StreamerIdentity[] {
  const seen = new Set<string>();
  const result: StreamerIdentity[] = [];
  for (const item of list) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

function dedupeTasksById(list: InfluencerTask[]): InfluencerTask[] {
  const seen = new Set<string>();
  const result: InfluencerTask[] = [];
  for (const item of list) {
    if (!item.task_id || seen.has(item.task_id)) continue;
    seen.add(item.task_id);
    result.push(item);
  }
  return result;
}

async function uploadLocalOrAssetImageToGateway(params: {
  token: string;
  source: string | number;
  tag: string;
  knownMeta?: { bytes?: number; mimeType?: string };
  scope?: IdentityStorageScope | null;
}): Promise<string | null> {
  const { source } = params;
  if (source === undefined || source === null || source === '') return null;
  if (typeof source === 'string') {
    if (source.startsWith('http')) {
      return source;
    }
    if (source.startsWith('mock://')) return null;
    const doUpload = async (): Promise<string> => {
      const meta = await resolveLocalFileMeta({
        uri: source,
        knownBytes: params.knownMeta?.bytes,
        knownMime: params.knownMeta?.mimeType,
        fallbackMime: 'image/jpeg',
      });
      if (meta.bytes > 0) {
        const check = validateImageCandidate(meta);
        if (!check.ok) {
          throw new GatewayError(check.reason || '图片校验失败');
        }
      }
      const ext =
        meta.mimeType === 'image/png' ? 'png' : meta.mimeType === 'image/webp' ? 'webp' : 'jpg';
      const uploaded = await uploadLocalMediaToGateway({
        token: params.token,
        localUri: source,
        fileName: `${params.tag}-${Date.now()}.${ext}`,
        mimeType: meta.mimeType,
        fileSize: meta.bytes > 0 ? meta.bytes : undefined,
      });
      if (!uploaded.fileUrl) {
        throw new GatewayError('图片上传失败，请重新选择图片');
      }
      return uploaded.fileUrl;
    };
    const cacheKey = buildScopedLocalUploadCacheKey(
      params.scope ?? getCurrentStorageScope(),
      source,
    );
    if (cacheKey) {
      return await localImageUploadCache.getOrStart(cacheKey, doUpload);
    }
    return await doUpload();
  }
  let fileUrl = uploadedBundledAssetUrls.get(source);
  if (!fileUrl) {
    const bundled = await resolveBundledAssetToLocalFile(source, params.tag);
    const uploaded = await uploadLocalMediaToGateway({
      token: params.token,
      localUri: bundled.localUri,
      fileName: bundled.fileName,
      mimeType: bundled.mimeType,
    });
    fileUrl = uploaded.fileUrl;
    uploadedBundledAssetUrls.set(source, fileUrl);
  }
  return fileUrl;
}

async function uploadStudioShotsToGateway(params: {
  token: string;
  shots: IdentityShots;
  remoteShots?: Partial<Record<ShotSlotId, string>>;
  shotMeta?: Partial<Record<ShotSlotId, { bytes?: number; mimeType?: string }>>;
  scope?: IdentityStorageScope | null;
}): Promise<Partial<Record<ShotSlotId, string>>> {
  const result: Partial<Record<ShotSlotId, string>> = {
    ...(params.remoteShots ?? {}),
  };

  const pendingSlots = SHOT_SLOT_ORDER.filter((slot) => {
    const existing = result[slot];
    if (typeof existing === 'string' && existing.startsWith('http')) {
      return false;
    }
    const raw = params.shots[slot];
    return raw !== undefined && raw !== null && raw !== '';
  });

  const uploadedPairs = await runWithConcurrencyLimit(
    pendingSlots,
    DEFAULT_UPLOAD_CONCURRENCY,
    async (slot) => {
      const raw = params.shots[slot]!;
      const uploadedUrl = await uploadLocalOrAssetImageToGateway({
        token: params.token,
        source: raw,
        tag: `studio-${slot}`,
        knownMeta: params.shotMeta?.[slot],
        scope: params.scope,
      });
      return { slot, uploadedUrl };
    },
  );

  for (const { slot, uploadedUrl } of uploadedPairs) {
    if (uploadedUrl) {
      result[slot] = uploadedUrl;
    }
  }

  return result;
}

async function uploadUpscaleLocalImageToGateway(params: {
  token: string;
  item: UpscaleImageItem;
  activeModel: ImageUpscaleModelOption;
  tag: string;
  scope?: IdentityStorageScope | null;
}): Promise<string> {
  const { item } = params;
  if (item.remoteUrl) {
    return item.remoteUrl;
  }
  if (typeof item.uri === 'string' && item.uri.startsWith('mock://')) {
    throw new GatewayError('Live 模式请选取真实图片文件');
  }
  if (typeof item.uri === 'string' && item.uri.startsWith('http')) {
    return item.uri;
  }
  if (typeof item.uri !== 'string') {
    throw new GatewayError('Live 模式请从相册或云端作品选择图片');
  }
  const sourceUri = item.uri;
  const doUpload = async (): Promise<string> => {
    const meta = await resolveLocalFileMeta({
      uri: sourceUri,
      knownBytes: item.bytes,
      knownMime: item.mimeType,
      fallbackMime: 'image/jpeg',
    });
    const check = validateUpscaleImageCandidate(
      {
        fileNameOrUri: item.fileName || sourceUri,
        mimeType: meta.mimeType,
        bytes: meta.bytes > 0 ? meta.bytes : undefined,
        width: item.width,
        height: item.height,
      },
      params.activeModel,
    );
    if (!check.ok) {
      throw new GatewayError(check.reason);
    }
    const ext =
      meta.mimeType === 'image/png'
        ? 'png'
        : meta.mimeType === 'image/webp'
          ? 'webp'
          : meta.mimeType === 'image/bmp'
            ? 'bmp'
            : 'jpg';
    const uploaded = await uploadLocalMediaToGateway({
      token: params.token,
      localUri: sourceUri,
      fileName: `${params.tag}.${ext}`,
      mimeType: meta.mimeType,
      fileSize: meta.bytes > 0 ? meta.bytes : undefined,
    });
    if (!uploaded.fileUrl) {
      throw new GatewayError('图片上传失败，请重新选择图片');
    }
    return uploaded.fileUrl;
  };
  const cacheKey = buildScopedLocalUploadCacheKey(
    params.scope ?? getCurrentStorageScope(),
    sourceUri,
  );
  if (cacheKey) {
    return await localImageUploadCache.getOrStart(cacheKey, doUpload);
  }
  return await doUpload();
}

async function uploadLocalVideoToGateway(params: {
  token: string;
  uri: string;
  fileName: string;
  container: 'mp4' | 'mov' | 'other' | string;
  knownBytes?: number;
  knownMime?: string;
  maxBytes?: number;
  sourcePlatform?: ExtractSourceKind;
  scope?: IdentityStorageScope | null;
}): Promise<{ fileUrl: string; bytes: number; mimeType: string }> {
  const fallbackMime = params.container === 'mov' ? 'video/quicktime' : 'video/mp4';
  if (isOwnedGatewayReferenceUrl(params.uri, getApiBaseUrl())) {
    return {
      fileUrl: params.uri,
      bytes: params.knownBytes ?? 0,
      mimeType: params.knownMime ?? fallbackMime,
    };
  }
  let resolvedBytes = params.knownBytes ?? 0;
  let resolvedMime = params.knownMime ?? fallbackMime;
  const doUpload = async (): Promise<string> => {
    const videoMeta = await resolveLocalFileMeta({
      uri: params.uri,
      knownBytes: params.knownBytes,
      knownMime: params.knownMime,
      fallbackMime,
    });
    if (videoMeta.bytes <= 0) {
      throw new GatewayError('无法读取所选视频文件，请重新选取');
    }
    if (params.maxBytes && params.maxBytes > 0 && videoMeta.bytes > params.maxBytes) {
      const mb = Math.max(1, Math.round(params.maxBytes / (1024 * 1024)));
      throw new GatewayError(`视频大小不能超过 ${mb} MB`);
    }
    resolvedBytes = videoMeta.bytes;
    resolvedMime = videoMeta.mimeType;
    const safeFileName = buildSafeVideoUploadFileName(
      params.fileName,
      params.container === 'mov' ? 'mov' : 'mp4',
      params.sourcePlatform,
    );
    const uploaded = await uploadLocalMediaToGateway({
      token: params.token,
      localUri: params.uri,
      fileName: safeFileName,
      mimeType: videoMeta.mimeType,
      fileSize: videoMeta.bytes,
    });
    if (!uploaded.fileUrl) {
      throw new GatewayError('视频上传失败，请重新选取');
    }
    return uploaded.fileUrl;
  };
  const cacheKey = buildScopedVideoSourceCacheKey(
    params.scope ?? getCurrentStorageScope(),
    params.uri,
  );
  const fileUrl = cacheKey
    ? await localVideoUploadCache.getOrStart(cacheKey, doUpload)
    : await doUpload();
  return { fileUrl, bytes: resolvedBytes, mimeType: resolvedMime };
}

function isRefVideoReadyWithoutUpload(
  refVideo: MediaVideoMeta,
  scope: IdentityStorageScope | null,
): boolean {
  if (refVideo.uploadedGatewayUrl) return true;
  if (
    refVideo.sourceKind === 'explore' ||
    (refVideo.sourceKind === 'work' && isDirectHttpMediaUrl(refVideo.uri)) ||
    isOwnedGatewayReferenceUrl(refVideo.uri, getApiBaseUrl())
  ) {
    return true;
  }
  const cacheKey = buildScopedVideoSourceCacheKey(scope, refVideo.uri);
  return Boolean(cacheKey && localVideoUploadCache.peekResolved(cacheKey));
}

async function resolveAndUploadRefVideoToGateway(params: {
  token: string;
  refVideo: MediaVideoMeta;
  scope?: IdentityStorageScope | null;
}): Promise<{ fileUrl: string; localUri: string; bytes: number; mimeType: string }> {
  const { refVideo } = params;
  const fallbackMime = refVideo.container === 'mov' ? 'video/quicktime' : 'video/mp4';
  if (refVideo.uploadedGatewayUrl) {
    return {
      fileUrl: refVideo.uploadedGatewayUrl,
      localUri: refVideo.uri,
      bytes: refVideo.bytes ?? 0,
      mimeType: refVideo.mimeType ?? fallbackMime,
    };
  }
  if (
    refVideo.sourceKind === 'explore' ||
    (refVideo.sourceKind === 'work' && isDirectHttpMediaUrl(refVideo.uri)) ||
    isOwnedGatewayReferenceUrl(refVideo.uri, getApiBaseUrl())
  ) {
    return {
      fileUrl: refVideo.uri,
      localUri: refVideo.uri,
      bytes: refVideo.bytes ?? 0,
      mimeType: refVideo.mimeType ?? fallbackMime,
    };
  }

  let localVideoUri = refVideo.uri;
  let knownBytes = refVideo.bytes;
  let knownMime = refVideo.mimeType;

  const doResolveAndUpload = async (): Promise<string> => {
    if (isDirectHttpMediaUrl(localVideoUri)) {
      const downloaded = await downloadExtractedVideoToCache({
        downloadUrl: refVideo.downloadUrl || localVideoUri,
        expiresAt: refVideo.mediaExpiresAt,
        container: refVideo.container === 'mov' ? 'mov' : 'mp4',
        cacheKey: refVideo.sourcePlatform ?? 'ref',
      });
      localVideoUri = downloaded.localUri;
      knownBytes = downloaded.bytes;
      knownMime = downloaded.mimeType;
    }

    const videoMeta = await resolveLocalFileMeta({
      uri: localVideoUri,
      knownBytes,
      knownMime,
      fallbackMime,
    });
    if (videoMeta.bytes <= 0) {
      throw new GatewayError('无法读取参考视频文件，请重新提取或选取');
    }
    knownBytes = videoMeta.bytes;
    knownMime = videoMeta.mimeType;
    const safeFileName = buildSafeVideoUploadFileName(
      refVideo.fileName,
      refVideo.container === 'mov' ? 'mov' : 'mp4',
      refVideo.sourcePlatform,
    );
    const uploadedVid = await uploadLocalMediaToGateway({
      token: params.token,
      localUri: localVideoUri,
      fileName: safeFileName,
      mimeType: videoMeta.mimeType,
      fileSize: videoMeta.bytes,
    });
    if (!uploadedVid.fileUrl) {
      throw new GatewayError('参考视频上传失败，请重新选取');
    }
    return uploadedVid.fileUrl;
  };

  const cacheKey = buildScopedVideoSourceCacheKey(
    params.scope ?? getCurrentStorageScope(),
    refVideo.uri,
  );
  const fileUrl = cacheKey
    ? await localVideoUploadCache.getOrStart(cacheKey, doResolveAndUpload)
    : await doResolveAndUpload();

  return {
    fileUrl,
    localUri: localVideoUri,
    bytes: knownBytes ?? 0,
    mimeType: knownMime ?? fallbackMime,
  };
}

function pickMockStylingResultAsset(input: StylingGenerationInput): number {
  if (input.source === 'retouch') {
    const retouchPrompt = input.prompt ?? '';
    if (retouchPrompt.includes('咖啡')) {
      return MEDIA_ASSETS.starmiroCafeFilm as number;
    }
    if (retouchPrompt.includes('胶片') || retouchPrompt.includes('港风')) {
      return MEDIA_ASSETS.starmiroHkRetro as number;
    }
    if (retouchPrompt.includes('窗光') || retouchPrompt.includes('淡妆')) {
      return MEDIA_ASSETS.starmiroJpWindow as number;
    }
    if (input.customUploadSlots?.style) {
      return MEDIA_ASSETS.starmiroGalaVelvet as number;
    }
  }
  const resolvedPresetId = input.presetId ?? input.recipePresetId;
  if (resolvedPresetId) {
    const preset = STYLING_PRESETS.find((p) => p.id === resolvedPresetId);
    if (preset) return MEDIA_ASSETS[preset.previewAssetKey] as number;
  }
  const costume = input.selection.costume?.[0] ?? '';
  const scene = input.selection.scene?.[0] ?? '';
  const makeup = input.selection.makeup?.[0] ?? '';
  if (costume.includes('new_chinese') || costume.includes('new-chinese') || scene.includes('courtyard')) {
    return MEDIA_ASSETS.starmiroChineseStyle as number;
  }
  if (costume.includes('evening') || makeup === 'editorial_bold' || makeup === 'retro_red_lip') {
    return MEDIA_ASSETS.starmiroGalaVelvet as number;
  }
  if (scene.includes('beach') || costume.includes('linen')) {
    return MEDIA_ASSETS.starmiroSunsetBeach as number;
  }
  if (costume.includes('trench') || costume.includes('streetwear')) {
    return MEDIA_ASSETS.starmiroStreetOotd as number;
  }
  if (makeup === 'cool_smoky') {
    return MEDIA_ASSETS.starmiroKpopStage as number;
  }
  return MEDIA_ASSETS.starmiroHomeKnit as number;
}

function areStylingUploadsReadyInCache(
  input: StylingGenerationInput,
  scope: IdentityStorageScope | null,
): boolean {
  if (input.moduleIdentityId && input.source !== 'retouch') {
    return false;
  }
  const subjectReady =
    Boolean(input.remoteSubjectUrl && input.remoteSubjectUrl.startsWith('http')) ||
    (typeof input.subjectUri === 'string' && input.subjectUri.startsWith('http')) ||
    (() => {
      const key = buildScopedLocalUploadCacheKey(scope, input.subjectUri);
      return Boolean(key && localImageUploadCache.peekResolved(key));
    })();
  if (!subjectReady) return false;

  if (input.customUploadSlots) {
    for (const custom of Object.values(input.customUploadSlots)) {
      if (!custom) continue;
      if (typeof custom.uri === 'string' && custom.uri.startsWith('http')) {
        continue;
      }
      const key = buildScopedLocalUploadCacheKey(scope, custom.uri);
      if (!key || !localImageUploadCache.peekResolved(key)) {
        return false;
      }
    }
  }
  return true;
}

function doesOptimisticJobScopeMatch(
  jobScope: IdentityStorageScope | null,
  currentScope: IdentityStorageScope | null,
): boolean {
  return jobScope === null
    ? currentScope === null || isLiveAccountScope(currentScope)
    : currentScope === jobScope;
}

function reconcileRemainingOptimisticTasks(
  prevOptimistic: readonly InfluencerTask[],
  serverTasks: readonly InfluencerTask[],
): InfluencerTask[] {
  const remaining = filterUnreplacedOptimisticTasks(prevOptimistic, serverTasks);
  if (remaining.length !== prevOptimistic.length) {
    const remainingIds = new Set(remaining.map((t) => t.task_id));
    for (const oldOpt of prevOptimistic) {
      if (!remainingIds.has(oldOpt.task_id)) {
        const oldJob = optimisticSubmissionJobs.get(oldOpt.task_id);
        if (oldJob?.parentTaskId) {
          generatingMultiViewTaskIds.delete(oldJob.parentTaskId);
        }
        optimisticSubmissionJobs.delete(oldOpt.task_id);
      }
    }
  }
  return remaining;
}

export const useWorkbenchStore = create<WorkbenchState>((set, get) => {
  const patchOptimisticTask = (taskId: string, patch: Partial<InfluencerTask>) => {
    set((s) => ({
      optimisticTasks: s.optimisticTasks.map((t) =>
        t.task_id === taskId ? { ...t, ...patch } : t,
      ),
      works: s.works.map((w) => (w.task_id === taskId ? { ...w, ...patch } : w)),
    }));
  };

  const applyOptimisticStatePatch = (
    taskId: string,
    opts: {
      taskPatch?: Partial<InfluencerTask>;
      remove?: boolean;
      extraTransform?: (state: WorkbenchState) => Partial<WorkbenchState>;
    },
  ) => {
    set((s) => {
      const extra = opts.extraTransform ? opts.extraTransform(s) : {};
      const baseWorks = extra.works ?? s.works;
      const baseOptimistic = extra.optimisticTasks ?? s.optimisticTasks;
      const nextOptimistic = opts.remove
        ? baseOptimistic.filter((t) => t.task_id !== taskId)
        : opts.taskPatch
          ? baseOptimistic.map((t) =>
              t.task_id === taskId ? { ...t, ...opts.taskPatch } : t,
            )
          : baseOptimistic;
      const nextWorks = opts.remove
        ? baseWorks.filter((w) => w.task_id !== taskId)
        : opts.taskPatch
          ? baseWorks.map((w) =>
              w.task_id === taskId ? { ...w, ...opts.taskPatch } : w,
            )
          : baseWorks;
      return {
        ...extra,
        optimisticTasks: nextOptimistic,
        works: nextWorks,
      };
    });
  };

  const runOptimisticJob = async (jobTaskId: string, activeToken: string) => {
    const job = optimisticSubmissionJobs.get(jobTaskId);
    if (!job) return;
    const { scope: startScope, quotedCredits: quoted } = job;

    const isJobActive = (): boolean => {
      const latestAuth = useAuthStore.getState();
      return (
        optimisticSubmissionJobs.has(jobTaskId) &&
        latestAuth.dataMode === 'live' &&
        latestAuth.token === activeToken &&
        doesOptimisticJobScopeMatch(startScope, getCurrentStorageScope())
      );
    };

    const markCreating = () => {
      if (!isJobActive()) return;
      patchOptimisticTask(jobTaskId, {
        status: 'waiting',
        submission_phase: 'creating',
        progress: 24,
      });
    };

    try {
      const { created, localMeta, extraSuccessState } = await job.execute({
        token: activeToken,
        requestId: job.requestId,
        scope: startScope,
        isJobActive,
        markCreating,
      });

      if (!isJobActive()) return;
      optimisticSubmissionJobs.delete(jobTaskId);

      const nextMetaMap =
        created?.task_id && localMeta
          ? { ...get().localVideoMetaByTaskId, [created.task_id]: localMeta }
          : get().localVideoMetaByTaskId;
      const normalizedCreated = created?.task_id
        ? mergeLocalVideoTaskMetadata([normalizeGatewayTask(created)], nextMetaMap)[0]
        : null;

      bumpSyncTasksEpoch();
      set((s) => {
        const nextOptimistic = s.optimisticTasks.filter((t) => t.task_id !== jobTaskId);
        const baseWorks = s.works.filter(
          (t) => t.task_id !== jobTaskId && !isLocalImportedTask(t) && !isOptimisticTask(t),
        );
        const nextBase = normalizedCreated
          ? prependTaskToWorks(baseWorks, normalizedCreated)
          : baseWorks;
        return {
          ...extraSuccessState,
          localVideoMetaByTaskId: nextMetaMap,
          optimisticTasks: nextOptimistic,
          works: mergeWorksWithOptimisticTasks(nextOptimistic, s.localWorks, nextBase),
        };
      });

      void get().syncLiveTasks({ fresh: true });
      void useAuthStore.getState().refreshProfile();
    } catch (err) {
      if (!isJobActive()) return;
      if (isSessionExpiredError(err)) {
        optimisticSubmissionJobs.delete(jobTaskId);
        applyOptimisticStatePatch(jobTaskId, {
          remove: true,
          extraTransform: job.onRollback,
        });
        await useAuthStore.getState().handleSessionExpired();
        return;
      }
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        applyOptimisticStatePatch(jobTaskId, {
          taskPatch: {
            status: 'failed_credits',
            submission_phase: undefined,
            progress: 0,
            ...(quoted > 0 ? { needed_credits: quoted } : {}),
            fail_reason: err.message || '星钻不足',
          },
          extraTransform: job.onRollback,
        });
        useAuthStore.getState().openPaywall(quoted, async () => {
          await get().retryOptimisticTask(jobTaskId);
        });
        return;
      }
      const message = err instanceof Error ? err.message : job.fallbackErrorMessage;
      applyOptimisticStatePatch(jobTaskId, {
        taskPatch: {
          status: 'failed',
          submission_phase: undefined,
          progress: 0,
          fail_reason: message,
        },
        extraTransform: job.onRollback,
      });
      useToastStore.getState().show(message, 'error');
    }
  };

  const dispatchOptimisticJob = (
    task: InfluencerTask,
    job: OptimisticSubmissionJob,
    activeToken: string,
    extraInitialState?: Partial<WorkbenchState>,
  ) => {
    optimisticSubmissionJobs.set(task.task_id, job);
    set((s) => {
      const startPatch = job.onRetryStart ? job.onRetryStart(s) : {};
      const worksAfterStart = startPatch.works ?? s.works;
      const nextOptimistic = [
        task,
        ...(startPatch.optimisticTasks ?? s.optimisticTasks).filter(
          (t) => t.task_id !== task.task_id,
        ),
      ];
      const baseWorks = worksAfterStart.filter(
        (t) => !isLocalImportedTask(t) && !isOptimisticTask(t),
      );
      return {
        ...startPatch,
        ...extraInitialState,
        optimisticTasks: nextOptimistic,
        works: mergeWorksWithOptimisticTasks(nextOptimistic, s.localWorks, baseWorks),
        worksFilter: 'all' as WorksFilter,
      };
    });
    void runOptimisticJob(task.task_id, activeToken);
  };

  return {
  hydratedScope: null,
  identities: pinDefaultIdentityFirst(createInitialIdentities(), 'id_knit'),
  defaultIdentityId: 'id_knit',
  selectedIdentityId: 'id_knit',
  studioEntryMode: 'fresh',
  studioPrefillIdentityId: null,
  studioGeneration: null,
  stylingGeneration: null,
  stylingHistory: [],

  refVideo: getDefaultRefVideo(),
  activeStyleDim: 'outfit',
  styleOverrides: { ...DEFAULT_STYLE_OVERRIDES },
  styleCustomImages: {},
  styleExtracts: {},
  publicStyleSelections: {},
  publicStyleAssets: {},
  styleSelectionOrder: [],
  remakeCustomPrompt: '',
  remakeCustomImages: [],
  remakeScrollTarget: null,
  remakeAutoOpenPicker: false,

  liveExploreHero: [],
  liveExploreTemplates: [],
  loadingExplore: false,
  exploreLoaded: false,
  exploreError: false,
  exploreCategory: 'recommended',
  exploreTemplatesCategory: null,
  exploreCategories: [],
  exploreCursor: null,
  exploreHasMore: false,
  loadingMoreExplore: false,
  exploreLoadMoreError: false,
  exploreFeedMode: 'fallback_popular',
  exploreSessionId: makeHexToken(),
  dislikedTemplateIds: [],
  favoriteTemplates: [],
  favoritesLoaded: false,
  sessionSignals: [],
  userPreferences: null,
  preferencesLoaded: false,
  gatewayCapabilities: { ...DEFAULT_GATEWAY_CAPABILITIES },
  localVideoMetaByTaskId: {},

  extractedVideo: null,
  extracting: false,
  extractError: null,

  worksFilter: 'all',
  optimisticTasks: [],
  localWorks: [],
  works: INITIAL_STARMIR_WORKS,
  hiddenWorkIds: [],
  workMediaCacheEntries: {},
  submitting: false,
  submittingUpscale: false,
  syncingTasks: false,
  tasksSyncError: null,
  tasksLoadedOnce: false,
  tasksPage: 0,
  tasksTotal: null,
  tasksHasMore: false,
  loadingMoreTasks: false,
  tasksLoadMoreError: null,

  upscaleVideoSource: null,
  upscaleImageSource: null,

  pricingConfig: DEFAULT_PRICING_CONFIG,
  imageModelPricesUsd: {},
  imageModelVersionPricesUsd: {},
  videoResolutionPricesUsd: {},
  pendingMultiviewTaskIds: {},

  async hydrateForSession(mode, token, opts) {
    const isGuest = opts?.isGuest ?? (mode === 'live' && !token);
    const accountKey = opts?.accountKey ?? null;
    const targetScope = resolveIdentityStorageScope({
      dataMode: mode,
      isGuest,
      token,
      accountKey,
    });
    const reqEpoch = ++hydrateSessionEpoch;
    bumpSyncTasksEpoch();

    const currentStyle = get();
    const prevScope = currentStyle.hydratedScope;
    const scopeChanged = prevScope !== targetScope;
    protectedStyleSessionUris.clear();
    cancelAllStyleExtractRuns(currentStyle.styleExtracts);
    const overrides = { ...currentStyle.styleOverrides };
    const nextPublicAssets = mode === 'mock' ? {} : { ...currentStyle.publicStyleAssets };
    for (const dim of Object.keys(overrides) as StyleDimensionId[]) {
      const preset = overrides[dim];
      if (!preset || preset === FOLLOW_STYLE_OVERRIDE_ID || preset === CUSTOM_STYLE_OVERRIDE_ID) continue;
      const selected = currentStyle.publicStyleSelections[dim];
      if ((mode === 'live' && (selected?.market !== APP_PUBLIC_ASSET_MARKET || publicStyleReferenceKey(selected.ref) !== preset)) ||
          (mode === 'mock' && selected)) {
        overrides[dim] = FOLLOW_STYLE_OVERRIDE_ID;
        delete nextPublicAssets[dim];
      }
    }

    const currRefVideo = currentStyle.refVideo;
    const preLiveDrafts =
      mode === 'live' && scopeChanged ? sanitizeLiveMediaDrafts(currentStyle, true) : null;
    if (scopeChanged) {
      rawLiveTaskPages = [];
      resetWorkCacheRuntimeState();
      optimisticSubmissionJobs.clear();
      generatingMultiViewTaskIds.clear();
      moduleFullbodyDispatchInFlight.clear();
      localImageUploadCache.clearAll();
      localVideoUploadCache.clearAll();
      feedEventQueue.clear();
      exploreFeedRequestEpoch += 1;
    }
    const activeExploreSessionId = scopeChanged ? makeHexToken() : currentStyle.exploreSessionId;
    feedEventQueue.configureSession({
      sessionId: activeExploreSessionId,
      getAuth: () => {
        const auth = useAuthStore.getState();
        return {
          dataMode: auth.dataMode,
          isGuest: auth.isGuest,
          token: auth.token,
        };
      },
      getHeaders: () =>
        buildLinkImportTelemetryHeaders({
          clientSurface: Platform.OS,
          appVersion: Constants.expoConfig?.version ?? '1.0.0',
        }),
    });

    const rawCustomImages = currentStyle.remakeCustomImages ?? [];
    const nextCustomImages = rawCustomImages
      .filter((img) => {
        if (mode === 'live') {
          return Boolean(img.uri && !img.uri.startsWith('mock://'));
        }
        return Boolean(img.uri);
      })
      .map((img) => {
        if (scopeChanged && img.remoteUrl) {
          const { remoteUrl: _drop, ...rest } = img;
          return rest;
        }
        return img;
      });

    set({
      styleOverrides: overrides,
      styleExtracts: {},
      publicStyleAssets: nextPublicAssets,
      styleSelectionOrder: syncStyleSelectionOrder(
        currentStyle.styleSelectionOrder,
        overrides,
        currentStyle.styleCustomImages,
        {},
      ),
      remakeCustomImages: nextCustomImages,
      syncingTasks: false,
      loadingMoreTasks: false,
      tasksLoadMoreError: null,
      ...(mode === 'mock' ? { publicStyleSelections: {} } : {}),
      ...(scopeChanged
        ? {
            hydratedScope: targetScope,
            ...(mode === 'mock'
              ? {
                  identities: pinDefaultIdentityFirst(createInitialIdentities(), 'id_knit'),
                  defaultIdentityId: 'id_knit',
                  selectedIdentityId: 'id_knit',
                  optimisticTasks: [],
                  localWorks: [],
                  works: INITIAL_STARMIR_WORKS,
                  refVideo: currRefVideo ?? getDefaultRefVideo(),
                }
              : {
                  identities: [],
                  defaultIdentityId: '',
                  selectedIdentityId: null,
                  optimisticTasks: [],
                  localWorks: [],
                  works: [],
                  ...preLiveDrafts,
                }),
            studioPrefillIdentityId: null,
            studioGeneration: null,
            stylingGeneration: null,
            stylingHistory: [],
            hiddenWorkIds: [],
            workMediaCacheEntries: {},
            liveExploreHero: [],
            liveExploreTemplates: [],
            loadingExplore: false,
            exploreLoaded: false,
            exploreError: false,
            exploreCategory: 'recommended',
            exploreTemplatesCategory: null,
            exploreCategories: [],
            exploreCursor: null,
            exploreHasMore: false,
            loadingMoreExplore: false,
            exploreLoadMoreError: false,
            exploreFeedMode: 'fallback_popular',
            exploreSessionId: activeExploreSessionId,
            dislikedTemplateIds: [],
            favoriteTemplates: [],
            favoritesLoaded: false,
            sessionSignals: [],
            tasksSyncError: null,
            tasksLoadedOnce: false,
            tasksPage: 0,
            tasksTotal: null,
            tasksHasMore: false,
            localVideoMetaByTaskId: {},
            pendingMultiviewTaskIds: {},
          }
        : {}),
    });

    const [
      persisted,
      persistedHiddenIds,
      persistedLocalWorks,
      workCache,
      persistedPrefs,
      persistedFavorites,
    ] = await Promise.all([
      loadPersistedIdentities(targetScope),
      isLiveAccountScope(targetScope)
        ? loadHiddenWorkIds(targetScope)
        : Promise.resolve<string[]>([]),
      loadPersistedLocalWorks(targetScope),
      isLiveAccountScope(targetScope)
        ? loadWorkMediaCache(targetScope)
        : Promise.resolve<WorkMediaCacheManifest | null>(null),
      loadStoredUserPreferences(targetScope),
      loadStoredTemplateFavorites(targetScope),
      clearLegacyUnscopedIdentityStorage(),
      clearLegacyUnscopedHiddenWorksStorage(),
    ]);

    const latestAuth = useAuthStore.getState();
    const latestScope = resolveIdentityStorageScope({
      dataMode: latestAuth.dataMode,
      isGuest: latestAuth.isGuest,
      token: latestAuth.token,
      accountKey: latestAuth.accountKey,
    });
    if (
      reqEpoch !== hydrateSessionEpoch ||
      latestAuth.dataMode !== mode ||
      latestAuth.token !== token ||
      latestScope !== targetScope
    ) {
      return;
    }

    const sameScopeNonDemo = scopeChanged
      ? []
      : filterIdentitiesForScope(
          get().identities.filter((x) => !x.isDemo),
          targetScope,
        );
    const sameScopeLocalWorks = scopeChanged ? [] : get().localWorks;
    const mergedLocalWorks = filterLocalWorksForScope(
      dedupeTasksById([...sameScopeLocalWorks, ...persistedLocalWorks]),
      targetScope,
    );

    if (mode === 'mock') {
      const deduped = dedupeIdentities([
        ...persisted.identities,
        ...sameScopeNonDemo,
        ...createInitialIdentities(),
      ]);
      const defId =
        persisted.defaultIdentityId && deduped.some((x) => x.id === persisted.defaultIdentityId)
          ? persisted.defaultIdentityId
          : 'id_knit';
      const merged = pinDefaultIdentityFirst(deduped, defId);
      const selId = resolveNextSelectedIdentityId(merged, get().selectedIdentityId, defId);
      const nonLocalMockWorks = get().works.filter((w) => !isLocalImportedTask(w));
      const baseMockWorks = nonLocalMockWorks.length > 0 ? nonLocalMockWorks : INITIAL_STARMIR_WORKS;

      rawLiveTaskPages = [];
      optimisticSubmissionJobs.clear();
      generatingMultiViewTaskIds.clear();
      moduleFullbodyDispatchInFlight.clear();
      localImageUploadCache.clearAll();
      localVideoUploadCache.clearAll();
      set({
        hydratedScope: 'mock',
        identities: merged,
        defaultIdentityId: defId,
        selectedIdentityId: selId,
        refVideo: get().refVideo ?? getDefaultRefVideo(),
        optimisticTasks: [],
        localWorks: mergedLocalWorks,
        works: mergeWorksWithOptimisticTasks([], mergedLocalWorks, baseMockWorks),
        hiddenWorkIds: [],
        tasksSyncError: null,
        tasksLoadedOnce: false,
        tasksPage: 0,
        tasksTotal: null,
        tasksHasMore: false,
        loadingMoreTasks: false,
        tasksLoadMoreError: null,
        pricingConfig: DEFAULT_PRICING_CONFIG,
        videoResolutionPricesUsd: {},
        exploreError: false,
        userPreferences: persistedPrefs,
        preferencesLoaded: true,
        favoriteTemplates: persistedFavorites,
        favoritesLoaded: true,
        gatewayCapabilities: { ...DEFAULT_GATEWAY_CAPABILITIES },
        pendingMultiviewTaskIds: {},
        stylingGeneration: null,
      });
      return;
    }

    // Live Gateway Mode: strip mock:// artifacts, demo identities, and out-of-scope cloud identities.
    const dedupedLive = filterIdentitiesForScope(
      dedupeIdentities([...persisted.identities, ...sameScopeNonDemo]),
      targetScope,
    );
    const defId =
      persisted.defaultIdentityId && dedupedLive.some((x) => x.id === persisted.defaultIdentityId)
        ? persisted.defaultIdentityId
        : dedupedLive[0]?.id ?? '';
    const liveIdentities = pinDefaultIdentityFirst(dedupedLive, defId);
    const selId = resolveNextSelectedIdentityId(liveIdentities, get().selectedIdentityId, defId);

    const postLiveDrafts = sanitizeLiveMediaDrafts(get(), scopeChanged);
    const existingWorks = get().works;
    const nonLocalExistingWorks = existingWorks.filter(
      (w) => !isLocalImportedTask(w) && !isOptimisticTask(w),
    );
    const preservedOptimistic = !token || scopeChanged ? [] : get().optimisticTasks;
    const onlyDemoWorks =
      nonLocalExistingWorks.length > 0 &&
      nonLocalExistingWorks.every((w) => DEMO_WORK_IDS.has(w.task_id));
    const resolvedCacheEntries = workCache?.entries ?? {};
    const hydratedCachedWorks = workCache
      ? attachCachedMediaToTasks(
          filterHiddenTasks(workCache.cachedTasks, persistedHiddenIds),
          resolvedCacheEntries,
        )
      : [];
    const baseLiveWorksRaw =
      !token || scopeChanged || onlyDemoWorks
        ? []
        : filterHiddenTasks(nonLocalExistingWorks, persistedHiddenIds);
    const baseLiveWorks =
      baseLiveWorksRaw.length > 0
        ? attachCachedMediaToTasks(baseLiveWorksRaw, resolvedCacheEntries)
        : token
          ? hydratedCachedWorks
          : [];

    if (!token || scopeChanged || onlyDemoWorks) {
      rawLiveTaskPages = [];
    }
    if (!token || scopeChanged) {
      optimisticSubmissionJobs.clear();
      generatingMultiViewTaskIds.clear();
      moduleFullbodyDispatchInFlight.clear();
      localImageUploadCache.clearAll();
      localVideoUploadCache.clearAll();
    }
    set({
      hydratedScope: targetScope,
      identities: liveIdentities,
      defaultIdentityId: defId,
      selectedIdentityId: selId,
      ...postLiveDrafts,
      stylingGeneration: null,
      stylingHistory: get().stylingHistory.filter(
        (h) => typeof h.imageUri === 'string' && !h.imageUri.startsWith('mock://'),
      ),
      hiddenWorkIds: persistedHiddenIds,
      workMediaCacheEntries: resolvedCacheEntries,
      userPreferences: persistedPrefs,
      preferencesLoaded: true,
      favoriteTemplates: persistedFavorites,
      favoritesLoaded: true,
      optimisticTasks: preservedOptimistic,
      localWorks: mergedLocalWorks,
      works: mergeWorksWithOptimisticTasks(preservedOptimistic, mergedLocalWorks, baseLiveWorks),
      tasksSyncError: null,
      tasksLoadMoreError: null,
      loadingMoreTasks: false,
      ...(!token || scopeChanged || onlyDemoWorks
        ? { tasksPage: 0, tasksTotal: null, tasksHasMore: false }
        : {}),
      ...(token ? {} : { tasksLoadedOnce: false }),
      localVideoMetaByTaskId: !token ? {} : get().localVideoMetaByTaskId,
    });

    const jobs: Promise<unknown>[] = [get().loadLiveExplore()];
    if (token) {
      jobs.push(get().refreshLivePricing());
      if (isLiveAccountScope(targetScope)) {
        jobs.push(get().syncLiveTasks());
        jobs.push(
          (async () => {
            try {
              const dto = await gatewayApi.fetchUserPreferences(token);
              const remotePrefs = fromUserPreferencesDto(dto);
              if (!remotePrefs) return;
              const currentAuth = useAuthStore.getState();
              if (currentAuth.dataMode !== mode || currentAuth.token !== token) return;
              const merged = mergeGuestAndAccountPreferences(get().userPreferences, remotePrefs);
              if (merged) {
                set({ userPreferences: merged, preferencesLoaded: true });
                void saveStoredUserPreferences(targetScope, merged);
              }
            } catch {
              // Preferences endpoint is optional until Gateway rollout completes.
            }
          })(),
        );
        jobs.push(
          (async () => {
            try {
              const dto = await gatewayApi.fetchFavoriteTemplates(token);
              const remoteFavs = parseGatewayFavoritesResponse(dto, getApiBaseUrl());
              if (remoteFavs.length === 0) return;
              const currentAuth = useAuthStore.getState();
              if (currentAuth.dataMode !== mode || currentAuth.token !== token) return;
              const merged = mergeFavoriteTemplateLists(get().favoriteTemplates, remoteFavs);
              set({ favoriteTemplates: merged, favoritesLoaded: true });
              void saveStoredTemplateFavorites(targetScope, merged);
            } catch {
              // Favorites endpoint is optional until Gateway rollout completes.
            }
          })(),
        );
      }
    }
    await Promise.all(jobs);
  },

  async saveUserPreferences(prefs) {
    set({ userPreferences: prefs, preferencesLoaded: true });
    const scope = getCurrentStorageScope();
    await saveStoredUserPreferences(scope, prefs);
    const auth = useAuthStore.getState();
    if (auth.dataMode === 'live' && !auth.isGuest && auth.token) {
      void gatewayApi
        .upsertUserPreferences(auth.token, toUserPreferencesDto(prefs))
        .catch(() => undefined);
    }
    if (auth.dataMode === 'live' && get().exploreLoaded) {
      void get().loadExploreFeed({ category: get().exploreCategory, refresh: true });
    }
  },

  async skipCreatorOnboarding() {
    const now = Date.now();
    const prev = get().userPreferences ?? createDefaultUserPreferences(now);
    await get().saveUserPreferences({
      ...prev,
      onboardingStatus: 'skipped',
      skippedAt: now,
      updatedAt: now,
    });
    useAuthStore.getState().dismissOnboardingGuide();
  },

  setExploreCategory(category) {
    const nextCategory = category.trim() || 'recommended';
    set({ exploreCategory: nextCategory });
  },

  async loadExploreFeed(opts = {}) {
    const isLoadMore = Boolean(opts.loadMore);
    const state = get();
    const targetCategory = opts.category?.trim() || state.exploreCategory || 'recommended';

    if (isLoadMore) {
      if (
        state.loadingMoreExplore ||
        state.loadingExplore ||
        !state.exploreHasMore ||
        !state.exploreCursor
      ) {
        return;
      }
      set({ loadingMoreExplore: true, exploreLoadMoreError: false });
    } else {
      const shouldResetTemplates = shouldResetExploreTemplatesOnCategoryLoad(
        state.exploreTemplatesCategory,
        targetCategory,
      );
      set({
        exploreCategory: targetCategory,
        ...(shouldResetTemplates
          ? {
              liveExploreTemplates: [],
              exploreTemplatesCategory: null,
              exploreCursor: null,
              exploreHasMore: false,
            }
          : {}),
        loadingExplore: true,
        loadingMoreExplore: false,
        exploreError: false,
        exploreLoadMoreError: false,
      });
    }

    const reqEpoch = isLoadMore ? exploreFeedRequestEpoch : ++exploreFeedRequestEpoch;
    const token = useAuthStore.getState().token;
    const headers = buildLinkImportTelemetryHeaders({
      clientSurface: Platform.OS,
      appVersion: Constants.expoConfig?.version ?? '1.0.0',
    });

    try {
      const response = await gatewayApi.fetchExploreFeed(
        token,
        {
          category: targetCategory,
          cursor: isLoadMore ? state.exploreCursor : null,
          pageSize: 20,
          sessionId: state.exploreSessionId,
          refresh: Boolean(opts.refresh),
          sessionSignals:
            state.sessionSignals.length > 0 ? state.sessionSignals : undefined,
        },
        headers,
      );
      if (reqEpoch !== exploreFeedRequestEpoch) {
        return;
      }
      const mapped = mapExploreFeedResponseToTemplates(response, getApiBaseUrl());
      const dislikedSet = new Set(get().dislikedTemplateIds);
      const visibleItems =
        dislikedSet.size > 0
          ? mapped.items.filter((item) => !dislikedSet.has(item.id))
          : mapped.items;
      const visibleHero =
        dislikedSet.size > 0
          ? mapped.heroTemplates.filter((item) => !dislikedSet.has(item.id))
          : mapped.heroTemplates;

      if (isLoadMore) {
        const existing = get().liveExploreTemplates;
        const seenIds = new Set(existing.map((item) => item.id));
        const appended = visibleItems.filter((item) => !seenIds.has(item.id));
        set({
          liveExploreTemplates: appended.length > 0 ? [...existing, ...appended] : existing,
          exploreCursor: mapped.nextCursor,
          exploreHasMore: mapped.hasMore,
          exploreFeedMode: mapped.feedMode,
          exploreLoaded: true,
          exploreLoadMoreError: false,
        });
      } else {
        const prevCategories = get().exploreCategories;
        const nextCategories =
          targetCategory === 'recommended' || prevCategories.length === 0
            ? mapped.categories
            : prevCategories;
        set({
          liveExploreHero: visibleHero,
          liveExploreTemplates: visibleItems,
          exploreTemplatesCategory: targetCategory,
          exploreCategories: nextCategories,
          exploreCursor: mapped.nextCursor,
          exploreHasMore: mapped.hasMore,
          exploreFeedMode: mapped.feedMode,
          exploreLoaded: true,
          exploreError: false,
          exploreLoadMoreError: false,
        });
      }
    } catch (err) {
      if (reqEpoch !== exploreFeedRequestEpoch) {
        return;
      }
      if (!isLoadMore && err instanceof GatewayError && err.status === 404) {
        try {
          const snapshot = await gatewayApi.fetchExplore(token);
          if (reqEpoch !== exploreFeedRequestEpoch) {
            return;
          }
          const { heroTemplates, allTemplates } = mapExploreSnapshotToTemplates(
            snapshot,
            getApiBaseUrl(),
          );
          const current = get();
          const rankedAll = rankTemplatesLocallyByPreferences(allTemplates, {
            preferences: current.userPreferences,
            sessionSignals: current.sessionSignals,
            dislikedTemplateIds: current.dislikedTemplateIds,
          });
          const dislikedSet = new Set(current.dislikedTemplateIds);
          const visibleHero =
            dislikedSet.size > 0
              ? heroTemplates.filter((item) => !dislikedSet.has(item.id))
              : heroTemplates;
          set({
            liveExploreHero: visibleHero,
            liveExploreTemplates: rankedAll,
            exploreTemplatesCategory: EXPLORE_ALL_CATEGORIES_KEY,
            exploreCategories: [],
            exploreCursor: null,
            exploreHasMore: false,
            exploreFeedMode: 'fallback_popular',
            exploreLoaded: true,
            exploreError: false,
            exploreLoadMoreError: false,
          });
        } catch {
          if (reqEpoch === exploreFeedRequestEpoch) {
            set({ exploreError: true });
          }
        }
        return;
      }
      if (isLoadMore) {
        set({ exploreLoadMoreError: true });
      } else {
        set({ exploreError: true });
      }
    } finally {
      if (reqEpoch === exploreFeedRequestEpoch) {
        set(isLoadMore ? { loadingMoreExplore: false } : { loadingExplore: false });
      }
    }
  },

  async loadLiveExplore() {
    await get().loadExploreFeed({ category: get().exploreCategory, refresh: true });
  },

  recordFeedEvent(input) {
    const ev = createFeedEvent(input);
    feedEventQueue.enqueue(ev);
    const [nextSig] = compactSessionSignals([ev], 1);
    if (nextSig) {
      const merged = [...get().sessionSignals, nextSig];
      set({
        sessionSignals:
          merged.length > MAX_SESSION_REALTIME_SIGNALS
            ? merged.slice(merged.length - MAX_SESSION_REALTIME_SIGNALS)
            : merged,
      });
    }
  },

  dislikeTemplate(template) {
    const id = template.id.trim();
    if (!id) return;
    const prevDisliked = get().dislikedTemplateIds;
    const nextDisliked = prevDisliked.includes(id) ? prevDisliked : [...prevDisliked, id];
    set({
      dislikedTemplateIds: nextDisliked,
      liveExploreTemplates: get().liveExploreTemplates.filter((item) => item.id !== id),
      liveExploreHero: get().liveExploreHero.filter((item) => item.id !== id),
    });
    get().recordFeedEvent({
      event_type: 'dislike_template',
      template_id: id,
      rec_trace_id: template.recTraceId,
      category: template.category,
      tags: template.tags,
    });
  },

  async toggleFavoriteTemplate(template) {
    const id = template.id.trim();
    if (!id) return false;
    const { next, favorited } = toggleFavoriteTemplateList(get().favoriteTemplates, template);
    set({
      favoriteTemplates: next,
      favoritesLoaded: true,
      ...(next.length === 0 && get().exploreCategory === FAVORITE_TEMPLATE_FEED_CATEGORY_ID
        ? { exploreCategory: 'recommended' }
        : {}),
    });
    const scope = getCurrentStorageScope();
    void saveStoredTemplateFavorites(scope, next);
    get().recordFeedEvent({
      event_type: favorited ? 'template_favorite' : 'template_unfavorite',
      template_id: id,
      rec_trace_id: template.recTraceId,
      category: template.category,
      tags: template.tags,
    });
    const auth = useAuthStore.getState();
    if (auth.dataMode === 'live' && !auth.isGuest && auth.token) {
      const req = favorited
        ? gatewayApi.saveFavoriteTemplate(auth.token, id)
        : gatewayApi.removeFavoriteTemplate(auth.token, id);
      void req.catch(() => undefined);
    }
    return favorited;
  },

  async refreshLivePricing() {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live') return false;
    const startToken = auth.token;
    const reqEpoch = ++pricingRefreshEpoch;
    try {
      const [pricingRes, groupsRes, optionsRes] = await Promise.allSettled([
        gatewayApi.fetchPricing(startToken),
        startToken ? gatewayApi.fetchUserGroups(startToken) : Promise.resolve(null),
        startToken ? gatewayApi.fetchOptions(startToken) : Promise.resolve(null),
      ]);
      const latestAuth = useAuthStore.getState();
      if (
        reqEpoch !== pricingRefreshEpoch ||
        latestAuth.dataMode !== 'live' ||
        latestAuth.token !== startToken
      ) {
        return false;
      }
      const pricingData = pricingRes.status === 'fulfilled' ? pricingRes.value : null;
      const groupsData = groupsRes.status === 'fulfilled' ? groupsRes.value : null;
      const optionsData = optionsRes.status === 'fulfilled' ? optionsRes.value : null;
      const current = get();
      const merged = mergeRefreshedLivePricing(
        {
          pricingConfig: current.pricingConfig,
          imageModelPricesUsd: current.imageModelPricesUsd,
          imageModelVersionPricesUsd: current.imageModelVersionPricesUsd,
          videoResolutionPricesUsd: current.videoResolutionPricesUsd,
          gatewayCapabilities: current.gatewayCapabilities,
        },
        {
          pricingData,
          groupsData,
          optionsData,
          hasToken: Boolean(startToken),
        },
      );
      set({
        pricingConfig: merged.pricingConfig,
        imageModelPricesUsd: merged.imageModelPricesUsd,
        imageModelVersionPricesUsd: merged.imageModelVersionPricesUsd,
        videoResolutionPricesUsd: merged.videoResolutionPricesUsd,
        gatewayCapabilities: merged.gatewayCapabilities,
      });
      return merged.ok;
    } catch {
      return false;
    }
  },

  setDefaultIdentity(id) {
    const scope = getCurrentStorageScope();
    const target = get().identities.find((x) => x.id === id);
    if (!target) return;
    const pinned = pinDefaultIdentityFirst(get().identities, id);
    const nextIdentities = scope ? filterIdentitiesForScope(pinned, scope) : pinned;
    if (!nextIdentities.some((x) => x.id === id)) return;
    set({ identities: nextIdentities, defaultIdentityId: id, selectedIdentityId: id });
    void savePersistedIdentities(scope, nextIdentities, id);
    useToastStore.getState().show(`已将「${target.name}」设为默认`, 'success');
  },

  selectIdentityForRemake(id) {
    set({ selectedIdentityId: id });
  },

  prepareStudio(studioEntryMode, identityId) {
    set({
      studioEntryMode,
      studioPrefillIdentityId:
        studioEntryMode === 'prefill'
          ? (identityId ?? get().selectedIdentityId ?? get().defaultIdentityId)
          : null,
      studioGeneration: null,
    });
  },

  clearStudioGeneration() {
    set({ studioGeneration: null });
  },

  async generateIdentityPreview(input, opts) {
    if (!isIdentityDesignReady({ prompt: input.prompt, shots: input.shots })) {
      useToastStore.getState().show('请先采集参考照', 'error');
      return false;
    }

    const refCount = countCapturedShots(input.shots);
    const selectable = resolveSelectableIdentityModels({
      gatewayModels: get().gatewayCapabilities.identityModels,
      refCount,
      viewMode: input.viewMode,
    });
    const chosenModel = selectable.find((m) => m.id === input.modelId);
    if (chosenModel && !chosenModel.eligible) {
      useToastStore
        .getState()
        .show(chosenModel.disabledReason || '当前模型不支持此配置', 'error');
      return false;
    }

    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const isFreeOnboarding =
      Boolean(input.useFreeOnboardingMultiview) &&
      canUseFreeOnboardingMultiview(auth.billingMe, {
        modelId: input.modelId,
        modelVersion: input.modelVersion,
        resolution: input.resolution,
        viewMode: input.viewMode,
      }) &&
      refCount > 0;

    const pricing = get().pricingConfig;
    const quoted = quoteIdentityGenerationCredits({
      modelId: input.modelId,
      modelVersion: input.modelVersion,
      resolution: input.resolution,
      groupRatio: pricing.groupRatio,
      imageModelPricesUsd: get().imageModelPricesUsd,
      imageModelVersionPricesUsd: get().imageModelVersionPricesUsd,
      characterUnitPriceUsd: pricing.characterUnitPriceUsd,
    });

    const trimmedPrompt = input.prompt.trim();
    const submissionPrompt = compileIdentitySubmissionPrompt({
      prompt: trimmedPrompt,
      viewMode: input.viewMode,
      hasRefs: refCount > 0,
      identityLock: input.identityLock,
    });
    const finalTitle =
      (input.title || '').trim() ||
      suggestIdentityName({
        viewMode: input.viewMode,
        prompt: trimmedPrompt,
        identityLock: input.identityLock,
        hasRefs: refCount > 0,
      });
    const coverWhileRunning = input.shots.front ?? input.shots.half ?? input.shots.full ?? input.shots.side_full;
    const viewSpec = getViewModeSpec(input.viewMode);
    const modelMeta = getIdentityModelMeta(input.modelId);

    if (auth.dataMode === 'mock') {
      if (isFreeOnboarding) {
        auth.markMockOnboardingMultiviewConsumed();
      } else {
        if (auth.credits < quoted) {
          auth.openPaywall(quoted, async () => {
            const ok = await get().generateIdentityPreview(input, opts);
            if (ok) opts?.onRetrySubmitted?.();
          });
          return false;
        }

        useAuthStore.setState({
          rawQuota: Math.max(0, auth.rawQuota - quoted * 50_000),
          credits: Math.max(0, Math.round((auth.credits - quoted) * 100) / 100),
        });
      }

      const taskId = createIdempotentRequestId('char', makeHexToken());
      const newTask = normalizeGatewayTask({
        task_id: taskId,
        kind: 'character',
        status: 'running',
        progress: 25,
        title: finalTitle,
        ...(coverWhileRunning !== undefined ? { image_uri: coverWhileRunning } : {}),
        input: {
          view_mode: input.viewMode,
          model: input.modelId,
          ...(input.modelVersion && input.modelId === 'gpt-image-2.6'
            ? { model_version: input.modelVersion }
            : {}),
          ...(submissionPrompt ? { prompt: submissionPrompt } : {}),
          aspect_ratio: input.aspectRatio,
          ...(input.viewMode === 'portrait' && input.framing ? { framing: input.framing } : {}),
          resolution: input.resolution,
          identity_lock: input.identityLock,
        },
        params: [viewSpec.label, modelMeta.label, input.resolution],
      });

      bumpSyncTasksEpoch();
      set((s) => ({
        works: prependTaskToWorks(s.works, newTask),
        worksFilter: 'all',
        studioGeneration: null,
        localVideoMetaByTaskId: {
          ...s.localVideoMetaByTaskId,
          [taskId]: {
            title: finalTitle,
            ...(coverWhileRunning !== undefined ? { cover: coverWhileRunning } : {}),
          },
        },
      }));
      useToastStore.getState().show('已提交形象生成任务', 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 25);
        const done = nextProg >= 100;
        const demoImage = VIEW_MODE_DEMO_ASSETS[input.viewMode];

        if (!done) {
          set((s) => ({
            works: s.works.map((w) =>
              w.task_id === taskId ? { ...w, progress: nextProg } : w,
            ),
          }));
          setTimeout(tick, 1600);
          return;
        }

        const completedTask: InfluencerTask = {
          ...current,
          progress: 100,
          status: 'succeeded',
          image_uri: demoImage,
          ...(input.viewMode === 'multiview_8'
            ? { multiview_uri: demoImage, multiview_status: 'succeeded' as const }
            : {}),
        };
        const newId = `gw_${taskId}`;
        const nextShots: IdentityShots = {
          ...input.shots,
          front: input.shots.front ?? demoImage,
        };
        const identityRecord: StreamerIdentity = {
          id: newId,
          gatewayTaskId: taskId,
          name: finalTitle,
          shotsCount: Math.max(1, countCapturedShots(nextShots)),
          has360: input.viewMode === 'multiview_8',
          polishLevel: 'studio',
          polishLabel: viewSpec.badge,
          makeupId: input.modelId,
          makeupLabel: modelMeta.label,
          previewAsset: demoImage,
          shots: nextShots,
          ...(Object.keys(input.remoteShots ?? {}).length > 0 ? { remoteShots: input.remoteShots } : {}),
          ...(Object.keys(input.shotMeta ?? {}).length > 0 ? { shotMeta: input.shotMeta } : {}),
          ...(input.viewMode === 'multiview_8' ? { multiviewAsset: demoImage } : {}),
          sourceType: 'generated',
          viewMode: input.viewMode,
          modelId: input.modelId,
          ...(trimmedPrompt ? { prompt: trimmedPrompt } : {}),
          aspectRatio: input.aspectRatio,
          ...(input.viewMode === 'portrait' && input.framing ? { framing: input.framing } : {}),
          resolution: input.resolution,
          identityLock: input.identityLock,
          isDemo: false,
        };

        const currentList = get().identities;
        const existingIdx = currentList.findIndex(
          (x) => x.id === newId || x.gatewayTaskId === taskId,
        );
        const mergedIdentities =
          existingIdx >= 0
            ? currentList.map((x, idx) => (idx === existingIdx ? identityRecord : x))
            : [identityRecord, ...currentList];
        const nextDefaultId = newId;
        const nextIdentities = pinDefaultIdentityFirst(mergedIdentities, nextDefaultId);

        set((s) => ({
          works: s.works.map((w) => (w.task_id === taskId ? completedTask : w)),
          identities: nextIdentities,
          defaultIdentityId: nextDefaultId,
          selectedIdentityId: newId,
        }));
        void savePersistedIdentities('mock', nextIdentities, nextDefaultId);
        useToastStore.getState().show(`「${finalTitle}」已生成完成`, 'success');
      };
      setTimeout(tick, 1600);
      return true;
    }

    const activeToken = auth.token;
    if (!activeToken) {
      auth.openLoginGate('generate');
      return false;
    }

    if (get().gatewayCapabilities.creationEnabled === false) {
      useToastStore.getState().show('网关暂未开启移动端创建权限，请检查服务端配置', 'error');
      return false;
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('char', makeHexToken());
    const initialPhase: OptimisticSubmissionPhase =
      refCount === 0 ||
      SHOT_SLOT_ORDER.every((slot) => {
        const raw = input.shots[slot];
        if (raw === undefined || raw === null || raw === '') return true;
        const remote = input.remoteShots?.[slot];
        if (typeof remote === 'string' && remote.startsWith('http')) return true;
        if (typeof raw === 'string' && raw.startsWith('http')) return true;
        const key = buildScopedLocalUploadCacheKey(startScope, raw);
        return Boolean(key && localImageUploadCache.peekResolved(key));
      })
        ? 'creating'
        : 'uploading';

    const optimisticTask = buildOptimisticTask({
      requestId,
      kind: 'character',
      title: finalTitle,
      ...(coverWhileRunning !== undefined ? { imageUri: coverWhileRunning } : {}),
      initialPhase,
      input: {
        view_mode: input.viewMode,
        model: input.modelId,
        ...(input.modelVersion && input.modelId === 'gpt-image-2.6'
          ? { model_version: input.modelVersion }
          : {}),
        ...(submissionPrompt ? { prompt: submissionPrompt } : {}),
        aspect_ratio: input.aspectRatio,
        ...(input.viewMode === 'portrait' && input.framing ? { framing: input.framing } : {}),
        resolution: input.resolution,
        identity_lock: input.identityLock,
      },
      params: [viewSpec.label, modelMeta.label, input.resolution],
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'character',
        scope: startScope,
        quotedCredits: quoted,
        fallbackErrorMessage: '形象生成失败',
        isUploadsReady: (scope) =>
          refCount === 0 ||
          SHOT_SLOT_ORDER.every((slot) => {
            const raw = input.shots[slot];
            if (raw === undefined || raw === null || raw === '') return true;
            const remote = input.remoteShots?.[slot];
            if (typeof remote === 'string' && remote.startsWith('http')) return true;
            if (typeof raw === 'string' && raw.startsWith('http')) return true;
            const key = buildScopedLocalUploadCacheKey(scope, raw);
            return Boolean(key && localImageUploadCache.peekResolved(key));
          }),
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          const uploadedRemoteShots =
            refCount > 0
              ? await uploadStudioShotsToGateway({
                  token,
                  shots: input.shots,
                  remoteShots: input.remoteShots,
                  shotMeta: input.shotMeta,
                  scope,
                })
              : {};

          if (!isJobActive()) {
            return { created: null };
          }

          const referenceImages: IdentityReferenceUpload[] = [];
          for (const slot of SHOT_SLOT_ORDER) {
            const url = uploadedRemoteShots[slot];
            if (typeof url === 'string' && url) {
              referenceImages.push({ url, slot });
            }
          }

          markCreating();

          const deviceId = isFreeOnboarding ? await getOrCreateInstallDeviceId() : undefined;
          const created = await gatewayApi.createCharacter(
            token,
            {
              request_id: reqId,
              model: input.modelId,
              ...(input.modelVersion && input.modelId === 'gpt-image-2.6'
                ? { model_version: input.modelVersion }
                : {}),
              view_mode: input.viewMode,
              ...(submissionPrompt ? { prompt: submissionPrompt } : {}),
              aspect_ratio: input.aspectRatio,
              ...(input.viewMode === 'portrait' && input.framing ? { framing: input.framing } : {}),
              resolution: input.resolution,
              ...(isFreeOnboarding ? { use_free_onboarding_multiview: true } : {}),
              ...(referenceImages.length > 0
                ? {
                    reference_images: referenceImages,
                    identity_lock: input.identityLock,
                  }
                : {}),
            },
            deviceId ? { deviceId } : undefined,
          );

          return {
            created,
            localMeta: {
              title: finalTitle,
              ...(coverWhileRunning !== undefined ? { cover: coverWhileRunning } : {}),
            },
            extraSuccessState: {
              studioGeneration: null,
            },
          };
        },
      },
      activeToken,
      { studioGeneration: null },
    );

    return true;
  },

  commitGeneratedIdentity({ name, setAsDefault }) {
    const draft = get().studioGeneration;
    if (!draft || draft.status !== 'succeeded' || !draft.imageUri) {
      return null;
    }

    const viewSpec = getViewModeSpec(draft.viewMode);
    const modelMeta = getIdentityModelMeta(draft.modelId);
    const refCount = countCapturedShots(draft.shots);
    const finalName =
      name.trim() ||
      suggestIdentityName({
        viewMode: draft.viewMode,
        prompt: draft.prompt,
        identityLock: draft.identityLock,
        hasRefs: refCount > 0,
      });

    const newId = draft.taskId ? `gw_${draft.taskId}` : `id_${Date.now()}`;
    const nextShots: IdentityShots = {
      ...draft.shots,
      front: draft.shots.front ?? draft.imageUri,
    };
    const nextRemoteShots: Partial<Record<ShotSlotId, string>> = {
      ...draft.remoteShots,
      ...(typeof draft.remoteUrl === 'string' && !draft.remoteShots.front
        ? { front: draft.remoteUrl }
        : {}),
    };

    const identityRecord: StreamerIdentity = {
      id: newId,
      ...(draft.taskId ? { gatewayTaskId: draft.taskId } : {}),
      name: finalName,
      shotsCount: Math.max(1, countCapturedShots(nextShots)),
      has360: draft.viewMode === 'multiview_8',
      polishLevel: 'studio',
      polishLabel: viewSpec.badge,
      makeupId: draft.modelId,
      makeupLabel: modelMeta.label,
      previewAsset: draft.imageUri,
      shots: nextShots,
      ...(Object.keys(nextRemoteShots).length > 0 ? { remoteShots: nextRemoteShots } : {}),
      ...(Object.keys(draft.shotMeta).length > 0 ? { shotMeta: draft.shotMeta } : {}),
      ...(draft.viewMode === 'multiview_8' ? { multiviewAsset: draft.imageUri } : {}),
      sourceType: 'generated',
      viewMode: draft.viewMode,
      modelId: draft.modelId,
      ...(draft.prompt ? { prompt: draft.prompt } : {}),
      aspectRatio: draft.aspectRatio,
      ...(draft.framing ? { framing: draft.framing } : {}),
      resolution: draft.resolution,
      identityLock: draft.identityLock,
      isDemo: false,
    };

    const currentList = get().identities;
    const existingIdx = currentList.findIndex(
      (x) => x.id === newId || (draft.taskId && x.gatewayTaskId === draft.taskId),
    );
    const mergedIdentities =
      existingIdx >= 0
        ? currentList.map((x, idx) => (idx === existingIdx ? identityRecord : x))
        : [identityRecord, ...currentList];

    const nextDefaultId =
      setAsDefault !== false ? newId : get().defaultIdentityId || newId;
    const nextIdentities = pinDefaultIdentityFirst(mergedIdentities, nextDefaultId);

    const scope = getCurrentStorageScope();
    set({
      identities: nextIdentities,
      defaultIdentityId: nextDefaultId,
      selectedIdentityId: newId,
      studioGeneration: null,
    });

    void savePersistedIdentities(scope, nextIdentities, nextDefaultId);
    useToastStore
      .getState()
      .show(setAsDefault !== false ? '已存入形象库并设为默认' : '已存入形象库', 'success');
    return identityRecord;
  },

  clearStylingGeneration() {
    set({ stylingGeneration: null });
  },

  preuploadLocalImage(source, opts) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    const cacheKey = buildScopedLocalUploadCacheKey(scope, source);
    if (!cacheKey) return;
    void uploadLocalOrAssetImageToGateway({
      token: auth.token,
      source,
      tag: opts?.tag ?? 'styling-preupload',
      knownMeta: opts?.knownMeta,
      scope,
    }).catch(() => undefined);
  },

  preuploadLocalVideo(params) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    if (!params.force && !shouldEagerPreuploadLocalVideo(params.bytes)) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    if (!params.uri || params.uri.startsWith('mock://')) return;
    const activeToken = auth.token;
    void uploadLocalVideoToGateway({
      token: activeToken,
      uri: params.uri,
      fileName: params.fileName,
      container: params.container,
      knownBytes: params.bytes,
      knownMime: params.mimeType,
      maxBytes: params.maxBytes,
      sourcePlatform: params.sourcePlatform,
      scope,
    })
      .then((res) => {
        if (getCurrentStorageScope() !== scope || useAuthStore.getState().token !== activeToken) {
          return;
        }
        const latestSource = get().upscaleVideoSource;
        if (
          latestSource?.kind === 'local' &&
          latestSource.uri === params.uri &&
          !latestSource.uploadedGatewayUrl
        ) {
          set({
            upscaleVideoSource: {
              ...latestSource,
              ...(res.bytes > 0 ? { bytes: res.bytes } : {}),
              mimeType: res.mimeType,
              uploadedGatewayUrl: res.fileUrl,
            },
          });
        }
      })
      .catch(() => undefined);
  },

  preuploadRefVideo(refVideo) {
    const auth = useAuthStore.getState();
    if (!refVideo || auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    if (refVideo.uri.startsWith('mock://') || isRefVideoReadyWithoutUpload(refVideo, scope)) {
      return;
    }
    const activeToken = auth.token;
    void resolveAndUploadRefVideoToGateway({
      token: activeToken,
      refVideo,
      scope,
    })
      .then((res) => {
        if (getCurrentStorageScope() !== scope || useAuthStore.getState().token !== activeToken) {
          return;
        }
        const latestRef = get().refVideo;
        if (latestRef && latestRef.uri === refVideo.uri && !latestRef.uploadedGatewayUrl) {
          set({
            refVideo: {
              ...latestRef,
              uri: res.localUri,
              ...(res.bytes > 0 ? { bytes: res.bytes } : {}),
              mimeType: res.mimeType,
              uploadedGatewayUrl: res.fileUrl,
            },
          });
        }
      })
      .catch(() => undefined);
  },

  preuploadUpscaleImage(item, activeModel) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    if (item.remoteUrl || typeof item.uri !== 'string' || item.uri.startsWith('http') || item.uri.startsWith('mock://')) {
      return;
    }
    const activeToken = auth.token;
    void uploadUpscaleLocalImageToGateway({
      token: activeToken,
      item,
      activeModel,
      tag: `upscale-img-pre-${Date.now()}`,
      scope,
    })
      .then((fileUrl) => {
        if (getCurrentStorageScope() !== scope || useAuthStore.getState().token !== activeToken) {
          return;
        }
        const latestSource = get().upscaleImageSource;
        if (latestSource?.kind === 'local') {
          let changed = false;
          const nextItems = latestSource.items.map((entry) => {
            if (entry.uri === item.uri && !entry.remoteUrl) {
              changed = true;
              return { ...entry, remoteUrl: fileUrl };
            }
            return entry;
          });
          if (changed) {
            set({
              upscaleImageSource: {
                kind: 'local',
                items: nextItems,
              },
            });
          }
        }
      })
      .catch(() => undefined);
  },

  async generateStylingPreview(input, opts) {
    const auth = useAuthStore.getState();
    if (!input.subjectUri || (auth.dataMode === 'live' && typeof input.subjectUri !== 'string')) {
      useToastStore.getState().show('请先上传素颜原片', 'error');
      return false;
    }

    const caps = get().gatewayCapabilities.styling;
    const tierSpec = resolveStylingTierSpec(input.tierId, caps);
    const pricing = get().pricingConfig;
    const quoted = quoteStylingGenerationCredits({
      tierSpec,
      groupRatio: pricing.groupRatio,
      imageModelPricesUsd: get().imageModelPricesUsd,
      imageModelVersionPricesUsd: get().imageModelVersionPricesUsd,
    });

    const preCheckRefs: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
    if (input.references) {
      for (const [slotKey, ref] of Object.entries(input.references)) {
        if (ref && !isSystemTemplateReference(ref)) {
          preCheckRefs[slotKey as StylingRefSlot] = ref;
        }
      }
    }
    if (input.customUploadSlots) {
      for (const [slotKey, custom] of Object.entries(input.customUploadSlots)) {
        if (custom) {
          preCheckRefs[slotKey as StylingRefSlot] = {
            slot: slotKey as StylingRefSlot,
            url: 'https://placeholder.invalid/ref.jpg',
          };
        }
      }
    }

    const activeModuleIdentity =
      input.moduleIdentityId && input.source !== 'retouch'
        ? get().identities.find(
            (item) => item.id === input.moduleIdentityId && isIdentityModule(item),
          )
        : undefined;
    const activeModuleMeta = activeModuleIdentity?.module;

    const recipePresetId = input.recipePresetId ?? input.presetId;
    const rawPreCheckPrompt = compileStylingRecipePrompt({
      source: input.source,
      presetId: recipePresetId,
      selection: input.selection,
      references: preCheckRefs,
      customUploadSlots: input.customUploadSlots,
      userPrompt: input.prompt,
      taxonomy: auth.dataMode === 'live' ? caps?.taxonomy : undefined,
      preserveUnselectedOriginal: !activeModuleMeta,
    });

    const moduleCaps = activeModuleMeta
      ? resolveModuleStylingGatewayCaps(caps, tierSpec.modelId)
      : undefined;
    const preCheckRefsForPayload: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {
      ...preCheckRefs,
    };
    const preCheckHasModuleCostume = Boolean(
      activeModuleMeta && moduleCaps?.supportsRetouchMode && preCheckRefsForPayload.costume,
    );
    if (preCheckHasModuleCostume) {
      delete preCheckRefsForPayload.costume;
    }
    const preCheckHasLegacyPose = Boolean(
      activeModuleMeta && !moduleCaps?.supportsRetouchMode && !preCheckRefsForPayload.pose,
    );
    if (preCheckHasLegacyPose) {
      preCheckRefsForPayload.pose = {
        slot: 'pose',
        url: 'https://placeholder.invalid/pose.jpg',
        title: '身材姿态白模',
      };
    }
    const preCheckOrderedRefSlots = STYLING_REF_SLOTS.filter((slot) =>
      Boolean(preCheckRefsForPayload[slot]?.url?.trim()),
    );
    const preCheckPoseIdx = preCheckOrderedRefSlots.indexOf('pose');
    const preCheckHasCostumeSelection = hasExplicitCostumeSelection({
      selection: input.selection,
      presetId: recipePresetId,
      userPrompt: input.prompt,
    });
    const preCheckPrompt = activeModuleMeta
      ? moduleCaps?.supportsRetouchMode
        ? buildModuleStylingCompositePrompt({
            bodyPresetId: activeModuleMeta.bodyPresetId,
            hasCustomCostumeImage: preCheckHasModuleCostume,
            hasCostumeSelection: preCheckHasCostumeSelection,
            hasSceneSelection: hasNonStudioSceneSelection({
              selection: input.selection,
              presetId: recipePresetId,
            }),
            extraSlotOrder: preCheckOrderedRefSlots,
            stylingRecipePrompt: rawPreCheckPrompt,
          })
        : buildModuleLegacyStylingCompositePrompt({
            bodyPresetId: activeModuleMeta.bodyPresetId,
            hasPoseRef: preCheckHasLegacyPose,
            poseImageIndex:
              preCheckHasLegacyPose && preCheckPoseIdx >= 0 ? 2 + preCheckPoseIdx : undefined,
            hasCostumeRef: Boolean(preCheckRefsForPayload.costume),
            hasCostumeSelection: preCheckHasCostumeSelection,
            hasSceneRef: Boolean(preCheckRefsForPayload.scene),
            hasSceneSelection: hasNonStudioSceneSelection({
              selection: input.selection,
              presetId: recipePresetId,
            }),
            stylingRecipePrompt: rawPreCheckPrompt,
          })
      : rawPreCheckPrompt;
    const preCheckSubjectImages = activeModuleMeta
      ? moduleCaps?.supportsRetouchMode
        ? preCheckHasModuleCostume
          ? [
              'https://placeholder.invalid/pose.jpg',
              'https://placeholder.invalid/costume.jpg',
              'https://placeholder.invalid/face.jpg',
            ]
          : [
              'https://placeholder.invalid/pose.jpg',
              'https://placeholder.invalid/face.jpg',
            ]
        : ['https://placeholder.invalid/face.jpg']
      : ['https://placeholder.invalid/subject.jpg'];
    const preCheckModelRatios =
      caps?.models?.find((m) => m.id === tierSpec.modelId)?.aspectRatios ?? caps?.aspectRatios;
    const preCheckAspectRatio =
      activeModuleMeta &&
      moduleCaps &&
      preCheckModelRatios &&
      preCheckModelRatios.length > 0 &&
      !preCheckModelRatios.includes(input.aspectRatio)
        ? moduleCaps.aspectRatio
        : input.aspectRatio;
    const preCheckFraming =
      activeModuleMeta && !moduleCaps?.supportsRetouchMode
        ? (input.framing ?? 'full_body')
        : input.framing;

    const preCheck = compileStylingRequestPayload({
      mode:
        input.source === 'retouch' || Boolean(activeModuleMeta && moduleCaps?.supportsRetouchMode)
          ? 'retouch'
          : undefined,
      subjectImages: preCheckSubjectImages,
      selection: input.selection,
      references: preCheckRefsForPayload,
      presetId: input.presetId,
      prompt: preCheckPrompt,
      aspectRatio: preCheckAspectRatio,
      ...(preCheckFraming ? { framing: preCheckFraming } : {}),
      modelId: tierSpec.modelId,
      modelVersion: tierSpec.modelVersion,
      resolution: tierSpec.resolution,
      taxonomy: caps?.taxonomy,
      models: caps?.models,
      supportedReferenceSlots: auth.dataMode === 'live' ? caps?.referenceSlots : undefined,
      supportedModes: resolveStylingSupportedModes(auth.dataMode, caps),
    });
    if (!preCheck.ok) {
      useToastStore.getState().show(preCheck.reason, 'error');
      return false;
    }

    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const historyTitle = (input.title || '').trim() || '定妆新造型';

    if (auth.dataMode === 'mock') {
      const dailyFree = shouldShowDailyFreeStylingBadge(auth.billingMe, {
        modelId: tierSpec.modelId,
        resolution: tierSpec.resolution,
      });
      if (dailyFree.free && auth.billingMe) {
        const nextUsed = auth.billingMe.benefits.daily_styling_1k_used + 1;
        const nextRemaining = Math.max(0, auth.billingMe.benefits.daily_styling_1k_limit - nextUsed);
        useAuthStore.setState({
          billingMe: {
            ...auth.billingMe,
            benefits: {
              ...auth.billingMe.benefits,
              daily_styling_1k_used: nextUsed,
              daily_styling_1k_remaining: nextRemaining,
            },
          },
        });
      } else {
        if (auth.credits < quoted) {
          auth.openPaywall(quoted, async () => {
            const ok = await get().generateStylingPreview(input, opts);
            if (ok) opts?.onRetrySubmitted?.();
          });
          return false;
        }

        useAuthStore.setState({
          rawQuota: Math.max(0, auth.rawQuota - quoted * 50_000),
          credits: Math.max(0, Math.round((auth.credits - quoted) * 100) / 100),
        });
      }

      const taskId = createIdempotentRequestId('styl', makeHexToken());
      const newTask = normalizeGatewayTask({
        task_id: taskId,
        kind: 'styling',
        status: 'running',
        progress: 25,
        title: historyTitle,
        image_uri: input.subjectUri,
        input: {
          ...(input.source === 'retouch' ? { mode: 'retouch' as const } : {}),
          model: tierSpec.modelId,
          ...(tierSpec.modelVersion ? { model_version: tierSpec.modelVersion } : {}),
          resolution: tierSpec.resolution,
          aspect_ratio: input.aspectRatio,
          ...(input.framing ? { framing: input.framing } : {}),
          ...(input.presetId ? { preset_id: input.presetId } : {}),
          ...(preCheckPrompt ? { prompt: preCheckPrompt } : {}),
        },
        params: [
          input.source === 'retouch'
            ? 'AI 修图'
            : activeModuleMeta
              ? '模组换装'
              : '真人妆造',
          getIdentityModelMeta(tierSpec.modelId).label,
          tierSpec.modelVersion || '',
          tierSpec.resolution,
        ].filter(Boolean),
      });

      bumpSyncTasksEpoch();
      set((s) => ({
        works: prependTaskToWorks(s.works, newTask),
        worksFilter: 'all',
        stylingGeneration: null,
        localVideoMetaByTaskId: {
          ...s.localVideoMetaByTaskId,
          [taskId]: {
            title: historyTitle,
            cover: input.subjectUri,
          },
        },
      }));
      useToastStore
        .getState()
        .show(input.source === 'retouch' ? '已提交 AI 修图任务' : '已提交妆造生成任务', 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 25);
        const done = nextProg >= 100;
        if (!done) {
          set((s) => ({
            works: s.works.map((w) =>
              w.task_id === taskId ? { ...w, progress: nextProg } : w,
            ),
          }));
          setTimeout(tick, 1600);
          return;
        }

        const resultAsset = pickMockStylingResultAsset(input);
        const newEntry: StylingHistoryEntry = {
          id: taskId,
          title: historyTitle,
          imageUri: resultAsset,
          subjectUri: input.subjectUri,
          taskId,
          modelId: tierSpec.modelId,
          ...(tierSpec.modelVersion ? { modelVersion: tierSpec.modelVersion } : {}),
          resolution: tierSpec.resolution,
          aspectRatio: input.aspectRatio,
          ...(input.framing ? { framing: input.framing } : {}),
          ...(input.presetId ? { presetId: input.presetId } : {}),
          selection: input.selection,
          references: input.references ?? {},
          ...(input.prompt?.trim() ? { prompt: input.prompt.trim() } : {}),
        };
        set((s) => ({
          works: s.works.map((w) =>
            w.task_id === taskId
              ? { ...w, progress: 100, status: 'succeeded', image_uri: resultAsset }
              : w,
          ),
          stylingHistory: [newEntry, ...s.stylingHistory.filter((h) => h.id !== taskId)].slice(0, 12),
        }));
        useToastStore.getState().show(`「${historyTitle}」已生成完成`, 'success');
      };
      setTimeout(tick, 1600);
      return true;
    }

    const activeToken = auth.token;
    if (!activeToken) {
      auth.openLoginGate('generate');
      return false;
    }

    if (get().gatewayCapabilities.creationEnabled === false) {
      useToastStore.getState().show('网关暂未开启移动端创建权限，请检查服务端配置', 'error');
      return false;
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('styl', makeHexToken());
    const initialPhase: OptimisticSubmissionPhase = areStylingUploadsReadyInCache(input, startScope)
      ? 'creating'
      : 'uploading';
    const optimisticTask = buildOptimisticStylingTask({
      requestId,
      title: historyTitle,
      imageUri: input.subjectUri,
      source: input.source,
      modelId: tierSpec.modelId,
      modelLabel: getIdentityModelMeta(tierSpec.modelId).label,
      modelVersion: tierSpec.modelVersion,
      resolution: tierSpec.resolution,
      aspectRatio: input.aspectRatio,
      ...(input.framing ? { framing: input.framing } : {}),
      presetId: input.presetId,
      prompt: preCheckPrompt,
      initialPhase,
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'styling',
        scope: startScope,
        quotedCredits: quoted,
        fallbackErrorMessage: '造型生成失败',
        isUploadsReady: (scope) => areStylingUploadsReadyInCache(input, scope),
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          const capsNow = get().gatewayCapabilities.styling;
          const tierSpecNow = resolveStylingTierSpec(input.tierId, capsNow);
          const recipePresetNow = input.recipePresetId ?? input.presetId;

          const customEntries = input.customUploadSlots
            ? Object.entries(input.customUploadSlots).filter(
                (
                  entry,
                ): entry is [
                  string,
                  NonNullable<(typeof input.customUploadSlots)[StylingRefSlot]>,
                ] => Boolean(entry[1]),
              )
            : [];

          const subjectPromise =
            input.remoteSubjectUrl && input.remoteSubjectUrl.startsWith('http')
              ? Promise.resolve<string | null>(input.remoteSubjectUrl)
              : uploadLocalOrAssetImageToGateway({
                  token,
                  source: input.subjectUri,
                  tag: 'styling-subject',
                  knownMeta: input.subjectMeta,
                  scope,
                });

          const refsPromise = runWithConcurrencyLimit(
            customEntries,
            DEFAULT_UPLOAD_CONCURRENCY,
            async ([slotKey, custom]) => {
              const slot = slotKey as StylingRefSlot;
              const uploadedRefUrl = await uploadLocalOrAssetImageToGateway({
                token,
                source: custom.uri,
                tag: `styling-ref-${slot}`,
                knownMeta: { bytes: custom.bytes, mimeType: custom.mimeType },
                scope,
              });
              return { slot, uploadedRefUrl };
            },
          );

          const [subjectUrl, uploadedSlots] = await Promise.all([subjectPromise, refsPromise]);
          if (!subjectUrl) {
            throw new GatewayError('原片上传失败，请重新选择照片');
          }

          if (
            typeof input.subjectUri === 'string' &&
            !input.subjectUri.startsWith('http') &&
            isJobActive()
          ) {
            const persistScope = getCurrentStorageScope();
            const identitiesNow = get().identities;
            const hasMatch = identitiesNow.some(
              (x) =>
                (x.shots.front === input.subjectUri || x.previewAsset === input.subjectUri) &&
                !x.remoteShots?.front,
            );
            if (hasMatch) {
              const nextIdentities = identitiesNow.map((x) =>
                (x.shots.front === input.subjectUri || x.previewAsset === input.subjectUri) &&
                !x.remoteShots?.front
                  ? { ...x, remoteShots: { ...x.remoteShots, front: subjectUrl } }
                  : x,
              );
              set({ identities: nextIdentities });
              if (isLiveAccountScope(persistScope)) {
                void savePersistedIdentities(persistScope, nextIdentities, get().defaultIdentityId);
              }
            }
          }

          if (!isJobActive()) {
            return { created: null };
          }

          const resolvedRefs: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
          if (input.references) {
            for (const [slotKey, ref] of Object.entries(input.references)) {
              if (ref && !isSystemTemplateReference(ref)) {
                resolvedRefs[slotKey as StylingRefSlot] = ref;
              }
            }
          }
          for (const { slot, uploadedRefUrl } of uploadedSlots) {
            if (!uploadedRefUrl) {
              throw new GatewayError('参考图上传失败，请重新选择图片');
            }
            resolvedRefs[slot] = {
              slot,
              url: uploadedRefUrl,
              title:
                input.source === 'retouch'
                  ? '修图参考图'
                  : `自选${getStylingCategoryLabel(slot)}`,
            };
          }

          markCreating();

          const rawCompiledPrompt = compileStylingRecipePrompt({
            source: input.source,
            presetId: recipePresetNow,
            selection: input.selection,
            references: resolvedRefs,
            customUploadSlots: input.customUploadSlots,
            userPrompt: input.prompt,
            taxonomy: useAuthStore.getState().dataMode === 'live' ? capsNow?.taxonomy : undefined,
            preserveUnselectedOriginal: !activeModuleMeta,
          });

          const refsForPayload: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {
            ...resolvedRefs,
          };
          let subjectImagesForPayload: string[] = [subjectUrl];
          let compiledPrompt = rawCompiledPrompt;
          let payloadMode: 'retouch' | undefined = input.source === 'retouch' ? 'retouch' : undefined;
          let payloadAspectRatio: IdentityAspectRatio = input.aspectRatio;
          let payloadFraming: IdentityFraming | undefined = input.framing;

          if (activeModuleMeta) {
            const moduleCapsNow = resolveModuleStylingGatewayCaps(capsNow, tierSpecNow.modelId);
            const presetSpec = getFemaleBodyPreset(activeModuleMeta.bodyPresetId);
            const poseSource = MEDIA_ASSETS[presetSpec.poseAssetKey] as number;
            const faceCard = activeModuleMeta.cards.face;
            const faceCandidate =
              faceCard?.status === 'ready'
                ? (faceCard.remoteUrl ?? faceCard.uri)
                : (activeModuleMeta.sourceFrontRemoteUrl ?? activeModuleMeta.sourceFrontUri ?? subjectUrl);
            const needsPoseUpload =
              moduleCapsNow.supportsRetouchMode || !refsForPayload.pose?.url?.trim();
            const [poseUrl, faceUrl] = await Promise.all([
              needsPoseUpload
                ? uploadLocalOrAssetImageToGateway({
                    token,
                    source: poseSource,
                    tag: `module-pose-${presetSpec.id}`,
                    scope,
                  })
                : Promise.resolve<string | null>(null),
              typeof faceCandidate === 'string' && faceCandidate.startsWith('http')
                ? Promise.resolve<string | null>(faceCandidate)
                : faceCandidate !== undefined && faceCandidate !== ''
                  ? uploadLocalOrAssetImageToGateway({
                      token,
                      source: faceCandidate,
                      tag: 'module-face',
                      scope,
                    })
                  : Promise.resolve<string | null>(subjectUrl),
            ]);
            if ((needsPoseUpload && !poseUrl) || !faceUrl) {
              throw new GatewayError('模组参考卡上传失败，请稍后重试');
            }
            if (!isJobActive()) {
              return { created: null };
            }
            if (moduleCapsNow.supportsRetouchMode) {
              const moduleCostumeUrl = refsForPayload.costume?.url?.trim();
              if (moduleCostumeUrl) {
                delete refsForPayload.costume;
                subjectImagesForPayload = [poseUrl!, moduleCostumeUrl, faceUrl];
              } else {
                subjectImagesForPayload = [poseUrl!, faceUrl];
              }
              const orderedExtraSlots = STYLING_REF_SLOTS.filter((slot) =>
                Boolean(refsForPayload[slot]?.url?.trim()),
              );
              const hasCostumeSelectionNow = hasExplicitCostumeSelection({
                selection: input.selection,
                presetId: recipePresetNow,
                userPrompt: input.prompt,
              });
              compiledPrompt = buildModuleStylingCompositePrompt({
                bodyPresetId: activeModuleMeta.bodyPresetId,
                hasCustomCostumeImage: Boolean(moduleCostumeUrl),
                hasCostumeSelection: hasCostumeSelectionNow,
                hasSceneSelection: hasNonStudioSceneSelection({
                  selection: input.selection,
                  presetId: recipePresetNow,
                }),
                extraSlotOrder: orderedExtraSlots,
                stylingRecipePrompt: rawCompiledPrompt,
              });
              payloadMode = 'retouch';
            } else {
              subjectImagesForPayload = [faceUrl];
              const injectedPose = Boolean(!refsForPayload.pose?.url?.trim() && poseUrl);
              if (injectedPose && poseUrl) {
                refsForPayload.pose = {
                  slot: 'pose',
                  url: poseUrl,
                  title: '身材姿态白模',
                };
              }
              const orderedSlotsNow = STYLING_REF_SLOTS.filter((slot) =>
                Boolean(refsForPayload[slot]?.url?.trim()),
              );
              const poseIdxNow = orderedSlotsNow.indexOf('pose');
              const hasCostumeSelectionNow = hasExplicitCostumeSelection({
                selection: input.selection,
                presetId: recipePresetNow,
                userPrompt: input.prompt,
              });
              compiledPrompt = buildModuleLegacyStylingCompositePrompt({
                bodyPresetId: activeModuleMeta.bodyPresetId,
                hasPoseRef: injectedPose,
                poseImageIndex: injectedPose && poseIdxNow >= 0 ? 2 + poseIdxNow : undefined,
                hasCostumeRef: Boolean(refsForPayload.costume),
                hasCostumeSelection: hasCostumeSelectionNow,
                hasSceneRef: Boolean(refsForPayload.scene),
                hasSceneSelection: hasNonStudioSceneSelection({
                  selection: input.selection,
                  presetId: recipePresetNow,
                }),
                stylingRecipePrompt: rawCompiledPrompt,
              });
              payloadMode = undefined;
              payloadFraming = input.framing ?? 'full_body';
            }
            const modelRatiosNow =
              capsNow?.models?.find((m) => m.id === tierSpecNow.modelId)?.aspectRatios ??
              capsNow?.aspectRatios;
            if (
              modelRatiosNow &&
              modelRatiosNow.length > 0 &&
              !modelRatiosNow.includes(input.aspectRatio)
            ) {
              payloadAspectRatio = moduleCapsNow.aspectRatio;
            }
          }

          const compiled = compileStylingRequestPayload({
            mode: payloadMode,
            subjectImages: subjectImagesForPayload,
            selection: input.selection,
            references: refsForPayload,
            presetId: input.presetId,
            prompt: compiledPrompt,
            aspectRatio: payloadAspectRatio,
            ...(payloadFraming ? { framing: payloadFraming } : {}),
            modelId: tierSpecNow.modelId,
            modelVersion: tierSpecNow.modelVersion,
            resolution: tierSpecNow.resolution,
            taxonomy: capsNow?.taxonomy,
            models: capsNow?.models,
            supportedReferenceSlots:
              useAuthStore.getState().dataMode === 'live' ? capsNow?.referenceSlots : undefined,
            supportedModes: resolveStylingSupportedModes(
              useAuthStore.getState().dataMode,
              capsNow,
            ),
          });
          if (!compiled.ok) {
            throw new GatewayError(compiled.reason);
          }

          const created = await gatewayApi.createStyling(token, {
            request_id: reqId,
            surface: 'app',
            ...compiled.payload,
          });

          return {
            created,
            localMeta: {
              title: historyTitle,
              cover: input.subjectUri,
            },
            extraSuccessState: {
              stylingGeneration: null,
            },
          };
        },
      },
      activeToken,
      { stylingGeneration: null },
    );

    return true;
  },

  async retryOptimisticTask(taskId) {
    const job = optimisticSubmissionJobs.get(taskId);
    if (!job) return false;
    const auth = useAuthStore.getState();
    const currentScope = getCurrentStorageScope();
    if (
      auth.dataMode !== 'live' ||
      !auth.token ||
      !doesOptimisticJobScopeMatch(job.scope, currentScope)
    ) {
      return false;
    }
    const existing = get().optimisticTasks.find((t) => t.task_id === taskId);
    if (!existing || existing.status === 'waiting') {
      return false;
    }
    const initialPhase: OptimisticSubmissionPhase = job.isUploadsReady(currentScope)
      ? 'creating'
      : 'uploading';
    applyOptimisticStatePatch(taskId, {
      taskPatch: {
        status: 'waiting',
        submission_phase: initialPhase,
        progress: initialPhase === 'creating' ? 24 : 10,
        fail_reason: undefined,
        needed_credits: undefined,
      },
      extraTransform: job.onRetryStart,
    });
    void runOptimisticJob(taskId, auth.token);
    return true;
  },

  commitStylingLook({ entryId, name, setAsDefault }) {
    const history = get().stylingHistory;
    const activeId = entryId ?? get().stylingGeneration?.activeHistoryId;
    const entry = history.find((h) => h.id === activeId) ?? history[0];
    if (!entry) return null;

    const finalName = (name ?? '').trim() || entry.title || '定制妆造形象';
    const newId = entry.taskId ? `gw_${entry.taskId}` : `styl_${Date.now()}`;
    const identityRecord: StreamerIdentity = {
      id: newId,
      ...(entry.taskId ? { gatewayTaskId: entry.taskId } : {}),
      name: finalName,
      shotsCount: 1,
      has360: false,
      polishLevel: 'studio',
      polishLabel: '真人妆造',
      makeupId: entry.modelId,
      makeupLabel: getIdentityModelMeta(entry.modelId).label,
      previewAsset: entry.imageUri,
      shots: { front: entry.imageUri },
      assetKind: 'single',
      ...(entry.remoteUrl ? { remoteShots: { front: entry.remoteUrl } } : {}),
      sourceType: 'generated',
      viewMode: 'portrait',
      modelId: entry.modelId,
      ...(entry.prompt ? { prompt: entry.prompt } : {}),
      aspectRatio: entry.aspectRatio,
      ...(entry.framing ? { framing: entry.framing } : {}),
      resolution: entry.resolution,
      identityLock: true,
      isDemo: false,
    };

    const currentList = get().identities;
    const existingIdx = currentList.findIndex(
      (x) => x.id === newId || (entry.taskId && x.gatewayTaskId === entry.taskId),
    );
    const mergedIdentities =
      existingIdx >= 0
        ? currentList.map((x, idx) => (idx === existingIdx ? identityRecord : x))
        : [identityRecord, ...currentList];

    const scope = getCurrentStorageScope();
    const nextDefaultId = setAsDefault !== false ? newId : get().defaultIdentityId || newId;
    const nextIdentities = pinDefaultIdentityFirst(mergedIdentities, nextDefaultId);
    set({
      identities: nextIdentities,
      defaultIdentityId: nextDefaultId,
      selectedIdentityId: newId,
    });
    void savePersistedIdentities(scope, nextIdentities, nextDefaultId);
    useToastStore
      .getState()
      .show(setAsDefault !== false ? '已存入形象库并设为默认' : '已存入形象库', 'success');
    return identityRecord;
  },

  async createIdentityModule(input, opts) {
    if (!input.frontUri) {
      useToastStore.getState().show('请先上传正脸参考照', 'error');
      return false;
    }

    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const bodyPresetId: FemaleBodyPresetId = input.bodyPresetId ?? DEFAULT_FEMALE_BODY_PRESET_ID;
    const preset = getFemaleBodyPreset(bodyPresetId);
    const modelId = input.modelId ?? DEFAULT_MODULE_MODEL_ID;
    const modelVersion = input.modelVersion ?? DEFAULT_MODULE_MODEL_VERSION;
    const resolution = input.resolution ?? DEFAULT_MODULE_RESOLUTION;
    const existingNames = get().identities.map((x) => x.name);
    const finalName =
      normalizeIdentityModuleName(input.name ?? '') ||
      suggestModuleName(bodyPresetId, existingNames);

    const pricing = get().pricingConfig;
    const quoted = quoteIdentityModuleCredits({
      modelId,
      modelVersion,
      resolution,
      groupRatio: pricing.groupRatio,
      imageModelPricesUsd: get().imageModelPricesUsd,
      imageModelVersionPricesUsd: get().imageModelVersionPricesUsd,
      characterUnitPriceUsd: pricing.characterUnitPriceUsd,
    });

    const now = Date.now();
    const moduleId = `mod_${now}_${makeHexToken().slice(0, 6)}`;
    const bodyAsset = MEDIA_ASSETS[preset.bodyAssetKey] as number;
    const poseAsset = MEDIA_ASSETS[preset.poseAssetKey] as number;

    if (auth.dataMode === 'mock') {
      if (auth.credits < quoted) {
        auth.openPaywall(quoted, async () => {
          const ok = await get().createIdentityModule(input, opts);
          if (ok) opts?.onRetrySubmitted?.();
        });
        return false;
      }

      useAuthStore.setState({
        rawQuota: Math.max(0, auth.rawQuota - quoted * 50_000),
        credits: Math.max(0, Math.round((auth.credits - quoted) * 100) / 100),
      });

      const faceTaskId = createIdempotentRequestId('styl', makeHexToken());
      const fullbodyTaskId = createIdempotentRequestId('styl', makeHexToken());
      const initialModuleMeta: IdentityModuleMetadata = {
        bodyPresetId,
        modelId,
        modelVersion,
        resolution,
        sourceFrontUri: input.frontUri,
        ...(input.extraUri ? { sourceExtraUri: input.extraUri } : {}),
        cards: {
          face: {
            slot: 'face',
            label: MODULE_CARD_LABELS.face,
            aspectRatio: '2:3',
            status: 'running',
            taskId: faceTaskId,
            updatedAt: now,
          },
          base_fullbody: {
            slot: 'base_fullbody',
            label: MODULE_CARD_LABELS.base_fullbody,
            aspectRatio: '2:3',
            status: 'pending',
            updatedAt: now,
          },
          body_mannequin: {
            slot: 'body_mannequin',
            label: MODULE_CARD_LABELS.body_mannequin,
            aspectRatio: '1:1',
            status: 'ready',
            uri: bodyAsset,
            isPreset: true,
            updatedAt: now,
          },
          pose_mannequin: {
            slot: 'pose_mannequin',
            label: MODULE_CARD_LABELS.pose_mannequin,
            aspectRatio: '2:3',
            status: 'ready',
            uri: poseAsset,
            isPreset: true,
            updatedAt: now,
          },
        },
      };

      const record: StreamerIdentity = {
        id: moduleId,
        name: finalName,
        shotsCount: 1,
        has360: false,
        polishLevel: 'studio',
        polishLabel: '形象模组',
        makeupId: modelId,
        makeupLabel: preset.label,
        previewAsset: input.frontUri,
        shots: { front: input.frontUri },
        assetKind: 'module',
        module: initialModuleMeta,
        sourceType: 'generated',
        viewMode: 'portrait',
        modelId,
        aspectRatio: '2:3',
        resolution,
        identityLock: true,
        isDemo: false,
      };

      const faceTask = normalizeGatewayTask({
        task_id: faceTaskId,
        kind: 'styling',
        status: 'running',
        progress: 30,
        title: `${finalName} 人脸标准`,
        image_uri: input.frontUri,
        input: {
          mode: 'retouch',
          model: modelId,
          model_version: modelVersion,
          resolution,
          aspect_ratio: '2:3',
          prompt: buildModuleFaceCardPrompt(Boolean(input.extraUri)),
        },
        params: ['形象建模', '人脸标准', modelVersion, resolution],
      });

      const nextDefaultId =
        input.setAsDefault !== false ? moduleId : get().defaultIdentityId || moduleId;
      const nextIdentities = pinDefaultIdentityFirst(
        dedupeIdentities([record, ...get().identities]),
        nextDefaultId,
      );

      bumpSyncTasksEpoch();
      set((s) => ({
        identities: nextIdentities,
        defaultIdentityId: nextDefaultId,
        selectedIdentityId: moduleId,
        works: prependTaskToWorks(s.works, faceTask),
        worksFilter: 'all',
        localVideoMetaByTaskId: {
          ...s.localVideoMetaByTaskId,
          [faceTaskId]: { title: `${finalName} 人脸标准`, cover: input.frontUri },
        },
      }));
      void savePersistedIdentities('mock', nextIdentities, nextDefaultId);
      useToastStore.getState().show('已提交形象模组生成任务', 'success');

      const updateModuleCard = (
        slot: 'face' | 'base_fullbody',
        patch: Partial<NonNullable<IdentityModuleMetadata['cards']['face']>>,
        coverUri?: string | number,
      ) => {
        const currentList = get().identities;
        const updatedList = currentList.map((item) => {
          if (item.id !== moduleId || !item.module) return item;
          const prevCard = item.module.cards[slot] ?? {
            slot,
            label: MODULE_CARD_LABELS[slot],
            aspectRatio: '2:3' as const,
            status: 'pending' as const,
          };
          const nextModule: IdentityModuleMetadata = {
            ...item.module,
            cards: {
              ...item.module.cards,
              [slot]: { ...prevCard, ...patch, updatedAt: Date.now() },
            },
          };
          const nextShots = { ...item.shots };
          if (slot === 'face' && patch.status === 'ready' && patch.uri) {
            nextShots.front = patch.uri;
          }
          if (slot === 'base_fullbody' && patch.status === 'ready' && patch.uri) {
            nextShots.full = patch.uri;
          }
          return {
            ...item,
            ...(coverUri ? { previewAsset: coverUri } : {}),
            shots: nextShots,
            shotsCount: Math.max(
              1,
              (nextModule.cards.face?.status === 'ready' ? 1 : 0) +
                (nextModule.cards.base_fullbody?.status === 'ready' ? 1 : 0),
            ),
            module: nextModule,
          };
        });
        set({ identities: updatedList });
        void savePersistedIdentities('mock', updatedList, get().defaultIdentityId || null);
      };

      const startMockFullbody = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const fullbodyTask = normalizeGatewayTask({
          task_id: fullbodyTaskId,
          kind: 'styling',
          status: 'running',
          progress: 30,
          title: `${finalName} 素衣全身`,
          image_uri: poseAsset,
          input: {
            mode: 'retouch',
            model: modelId,
            model_version: modelVersion,
            resolution,
            aspect_ratio: '2:3',
            prompt: buildModuleBaseFullbodyPrompt(bodyPresetId),
          },
          params: ['形象建模', '素衣全身', modelVersion, resolution],
        });
        set((s) => ({
          works: prependTaskToWorks(s.works, fullbodyTask),
          localVideoMetaByTaskId: {
            ...s.localVideoMetaByTaskId,
            [fullbodyTaskId]: { title: `${finalName} 素衣全身`, cover: input.frontUri },
          },
        }));
        updateModuleCard('base_fullbody', { status: 'running', taskId: fullbodyTaskId });

        const tickFullbody = () => {
          if (getCurrentStorageScope() !== 'mock') return;
          const current = get().works.find((w) => w.task_id === fullbodyTaskId);
          if (!current || current.status === 'succeeded' || current.status === 'failed') return;
          const nextProg = Math.min(100, current.progress + 35);
          if (nextProg < 100) {
            set((s) => ({
              works: s.works.map((w) =>
                w.task_id === fullbodyTaskId ? { ...w, progress: nextProg } : w,
              ),
            }));
            setTimeout(tickFullbody, 1400);
            return;
          }
          const resultAsset = MEDIA_ASSETS.starmiroHomeKnit as number;
          set((s) => ({
            works: s.works.map((w) =>
              w.task_id === fullbodyTaskId
                ? { ...w, progress: 100, status: 'succeeded', image_uri: resultAsset }
                : w,
            ),
          }));
          updateModuleCard('base_fullbody', { status: 'ready', uri: resultAsset }, resultAsset);
          useToastStore.getState().show(`「${finalName}」模组已生成完成`, 'success');
        };
        setTimeout(tickFullbody, 1400);
      };

      const tickFace = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === faceTaskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 35);
        if (nextProg < 100) {
          set((s) => ({
            works: s.works.map((w) =>
              w.task_id === faceTaskId ? { ...w, progress: nextProg } : w,
            ),
          }));
          setTimeout(tickFace, 1400);
          return;
        }
        const faceResult = input.frontUri;
        set((s) => ({
          works: s.works.map((w) =>
            w.task_id === faceTaskId
              ? { ...w, progress: 100, status: 'succeeded', image_uri: faceResult }
              : w,
          ),
        }));
        updateModuleCard('face', { status: 'ready', uri: faceResult });
        startMockFullbody();
      };
      setTimeout(tickFace, 1400);
      return true;
    }

    const activeToken = auth.token;
    const startScope = getCurrentStorageScope();
    if (!activeToken || !isLiveAccountScope(startScope)) {
      auth.openLoginGate('generate');
      return false;
    }
    if (get().gatewayCapabilities.creationEnabled === false) {
      useToastStore.getState().show('网关暂未开启移动端创建权限，请检查服务端配置', 'error');
      return false;
    }

    set({ submitting: true });
    try {
      const frontUploadPromise =
        input.frontRemoteUrl && input.frontRemoteUrl.startsWith('http')
          ? Promise.resolve<string | null>(input.frontRemoteUrl)
          : uploadLocalOrAssetImageToGateway({
              token: activeToken,
              source: input.frontUri,
              tag: 'module-src-front',
              knownMeta: input.frontMeta,
              scope: startScope,
            });
      const extraUploadPromise = input.extraUri
        ? input.extraRemoteUrl && input.extraRemoteUrl.startsWith('http')
          ? Promise.resolve<string | null>(input.extraRemoteUrl)
          : uploadLocalOrAssetImageToGateway({
              token: activeToken,
              source: input.extraUri,
              tag: 'module-src-extra',
              knownMeta: input.extraMeta,
              scope: startScope,
            })
        : Promise.resolve<string | null>(null);

      const [frontUrl, extraUrl] = await Promise.all([frontUploadPromise, extraUploadPromise]);
      if (!frontUrl) {
        useToastStore.getState().show('正脸参考照上传失败，请重新选择', 'error');
        return false;
      }

      const faceReqId = createIdempotentRequestId('styl', makeHexToken());
      const facePayload = buildModuleCardStylingRequest({
        slot: 'face',
        requestId: faceReqId,
        bodyPresetId,
        modelId,
        modelVersion,
        resolution,
        caps: get().gatewayCapabilities.styling,
        frontUrl,
        ...(extraUrl ? { extraUrl } : {}),
      });
      const created = await gatewayApi.createStyling(activeToken, facePayload);

      const createdTask = normalizeGatewayTask(created);
      const moduleMeta: IdentityModuleMetadata = {
        bodyPresetId,
        modelId,
        modelVersion,
        resolution,
        sourceFrontUri: input.frontUri,
        sourceFrontRemoteUrl: frontUrl,
        ...(input.extraUri ? { sourceExtraUri: input.extraUri } : {}),
        ...(extraUrl ? { sourceExtraRemoteUrl: extraUrl } : {}),
        cards: {
          face: {
            slot: 'face',
            label: MODULE_CARD_LABELS.face,
            aspectRatio: facePayload.aspect_ratio,
            status: 'running',
            taskId: createdTask.task_id,
            requestId: faceReqId,
            updatedAt: Date.now(),
          },
          base_fullbody: {
            slot: 'base_fullbody',
            label: MODULE_CARD_LABELS.base_fullbody,
            aspectRatio: facePayload.aspect_ratio,
            status: 'pending',
            updatedAt: Date.now(),
          },
          body_mannequin: {
            slot: 'body_mannequin',
            label: MODULE_CARD_LABELS.body_mannequin,
            aspectRatio: '1:1',
            status: 'ready',
            uri: bodyAsset,
            isPreset: true,
            updatedAt: Date.now(),
          },
          pose_mannequin: {
            slot: 'pose_mannequin',
            label: MODULE_CARD_LABELS.pose_mannequin,
            aspectRatio: '2:3',
            status: 'ready',
            uri: poseAsset,
            isPreset: true,
            updatedAt: Date.now(),
          },
        },
      };

      const record: StreamerIdentity = {
        id: moduleId,
        name: finalName,
        shotsCount: 1,
        has360: false,
        polishLevel: 'studio',
        polishLabel: '形象模组',
        makeupId: modelId,
        makeupLabel: preset.label,
        previewAsset: input.frontUri,
        shots: { front: input.frontUri },
        remoteShots: { front: frontUrl },
        assetKind: 'module',
        module: moduleMeta,
        sourceType: 'generated',
        viewMode: 'portrait',
        modelId,
        aspectRatio: facePayload.aspect_ratio,
        resolution,
        identityLock: true,
        isDemo: false,
      };

      const nextDefaultId =
        input.setAsDefault !== false ? moduleId : get().defaultIdentityId || moduleId;
      const nextIdentities = pinDefaultIdentityFirst(
        dedupeIdentities([record, ...get().identities]),
        nextDefaultId,
      );

      bumpSyncTasksEpoch();
      set((s) => ({
        identities: nextIdentities,
        defaultIdentityId: nextDefaultId,
        selectedIdentityId: moduleId,
        works: prependTaskToWorks(s.works, createdTask),
        worksFilter: 'all',
        localVideoMetaByTaskId: {
          ...s.localVideoMetaByTaskId,
          [createdTask.task_id]: { title: `${finalName} 人脸标准`, cover: input.frontUri },
        },
      }));
      void savePersistedIdentities(startScope, nextIdentities, nextDefaultId);
      void useAuthStore.getState().refreshProfile();
      useToastStore.getState().show('已提交形象模组，人脸完成后将自动合成全身卡', 'success');
      return true;
    } catch (err) {
      if (isSessionExpiredError(err)) {
        auth.handleSessionExpired();
        return false;
      }
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        useAuthStore.getState().openPaywall(quoted, async () => {
          const ok = await get().createIdentityModule(input, opts);
          if (ok) opts?.onRetrySubmitted?.();
        });
        return false;
      }
      const msg = err instanceof Error ? err.message : '形象模组提交失败';
      useToastStore.getState().show(msg, 'error');
      return false;
    } finally {
      set({ submitting: false });
    }
  },

  async triggerModuleBaseFullbodyCard(moduleId, faceRemoteUrl) {
    if (moduleFullbodyDispatchInFlight.has(moduleId)) {
      return false;
    }
    const auth = useAuthStore.getState();
    const startScope = getCurrentStorageScope();
    if (auth.dataMode !== 'live' || !auth.token || !isLiveAccountScope(startScope)) {
      return false;
    }
    const target = get().identities.find((x) => x.id === moduleId && isIdentityModule(x));
    const mod = target?.module;
    if (!target || !mod) return false;
    const faceSource =
      (faceRemoteUrl && faceRemoteUrl.startsWith('http') ? faceRemoteUrl : undefined) ??
      mod.cards.face?.remoteUrl ??
      mod.cards.face?.uri ??
      mod.sourceFrontRemoteUrl ??
      mod.sourceFrontUri;
    if (!faceSource) return false;

    moduleFullbodyDispatchInFlight.add(moduleId);
    const activeToken = auth.token;
    const preset = getFemaleBodyPreset(mod.bodyPresetId);
    const poseAsset = MEDIA_ASSETS[preset.poseAssetKey] as number;

    const patchFullbodyCard = (patch: Partial<NonNullable<IdentityModuleMetadata['cards']['base_fullbody']>>) => {
      const currList = get().identities;
      const nextList = currList.map((item) => {
        if (item.id !== moduleId || !item.module) return item;
        const prevCard = item.module.cards.base_fullbody ?? {
          slot: 'base_fullbody' as const,
          label: MODULE_CARD_LABELS.base_fullbody,
          aspectRatio: '2:3' as const,
          status: 'pending' as const,
        };
        return {
          ...item,
          module: {
            ...item.module,
            cards: {
              ...item.module.cards,
              base_fullbody: {
                ...prevCard,
                ...patch,
                updatedAt: Date.now(),
              },
            },
          },
        };
      });
      set({ identities: nextList });
      void savePersistedIdentities(startScope, nextList, get().defaultIdentityId || null);
    };

    try {
      const [poseUrl, faceUrl] = await Promise.all([
        uploadLocalOrAssetImageToGateway({
          token: activeToken,
          source: poseAsset,
          tag: `module-pose-${preset.id}`,
          scope: startScope,
        }),
        typeof faceSource === 'string' && faceSource.startsWith('http')
          ? Promise.resolve<string | null>(faceSource)
          : uploadLocalOrAssetImageToGateway({
              token: activeToken,
              source: faceSource,
              tag: 'module-face',
              scope: startScope,
            }),
      ]);

      if (!poseUrl || !faceUrl) {
        patchFullbodyCard({ status: 'failed', failReason: '姿态白模或人脸卡上传失败' });
        return false;
      }

      if (getCurrentStorageScope() !== startScope || useAuthStore.getState().token !== activeToken) {
        return false;
      }

      const reqId = createIdempotentRequestId('styl', makeHexToken());
      const fullbodyPayload = buildModuleCardStylingRequest({
        slot: 'base_fullbody',
        requestId: reqId,
        bodyPresetId: mod.bodyPresetId,
        modelId: mod.modelId,
        modelVersion: mod.modelVersion,
        resolution: mod.resolution,
        caps: get().gatewayCapabilities.styling,
        faceUrl,
        poseUrl,
      });
      const created = await gatewayApi.createStyling(activeToken, fullbodyPayload);

      const createdTask = normalizeGatewayTask(created);
      patchFullbodyCard({
        aspectRatio: fullbodyPayload.aspect_ratio,
        status: 'running',
        taskId: createdTask.task_id,
        requestId: reqId,
        failReason: undefined,
      });
      set((s) => ({
        works: prependTaskToWorks(s.works, createdTask),
        localVideoMetaByTaskId: {
          ...s.localVideoMetaByTaskId,
          [createdTask.task_id]: {
            title: `${target.name} 素衣全身`,
            cover: mod.cards.face?.uri ?? target.previewAsset,
          },
        },
      }));
      return true;
    } catch (err) {
      if (isSessionExpiredError(err)) {
        auth.handleSessionExpired();
        return false;
      }
      const msg =
        err instanceof GatewayError && err.isInsufficientCredits
          ? err.message || '星钻不足'
          : err instanceof Error
            ? err.message
            : '素衣全身卡提交失败';
      patchFullbodyCard({ status: 'failed', failReason: msg });
      useToastStore.getState().show(msg, 'error');
      return false;
    } finally {
      moduleFullbodyDispatchInFlight.delete(moduleId);
    }
  },

  async regenerateModuleCard(identityId, slot, opts) {
    const target = get().identities.find((x) => x.id === identityId && isIdentityModule(x));
    const mod = target?.module;
    if (!target || !mod) {
      useToastStore.getState().show('未找到对应形象模组', 'error');
      return false;
    }

    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const pricing = get().pricingConfig;
    const perCardCredits = quoteIdentityGenerationCredits({
      modelId: mod.modelId,
      modelVersion: mod.modelVersion,
      resolution: mod.resolution,
      groupRatio: pricing.groupRatio,
      imageModelPricesUsd: get().imageModelPricesUsd,
      imageModelVersionPricesUsd: get().imageModelVersionPricesUsd,
      characterUnitPriceUsd: pricing.characterUnitPriceUsd,
    });
    const preset = getFemaleBodyPreset(mod.bodyPresetId);
    const poseAsset = MEDIA_ASSETS[preset.poseAssetKey] as number;

    const patchCard = (
      patch: Partial<NonNullable<IdentityModuleMetadata['cards']['face']>>,
      scope: IdentityStorageScope | null,
      coverUri?: string | number,
    ) => {
      const nextList = get().identities.map((item) => {
        if (item.id !== identityId || !item.module) return item;
        const prevCard = item.module.cards[slot] ?? { slot, status: 'pending' as const };
        const nextModule: IdentityModuleMetadata = {
          ...item.module,
          cards: {
            ...item.module.cards,
            [slot]: { ...prevCard, ...patch, updatedAt: Date.now() },
          },
        };
        const nextShots = { ...item.shots };
        if (slot === 'face' && patch.status === 'ready' && patch.uri) {
          nextShots.front = patch.uri;
        }
        if (slot === 'base_fullbody' && patch.status === 'ready' && patch.uri) {
          nextShots.full = patch.uri;
        }
        return {
          ...item,
          ...(coverUri ? { previewAsset: coverUri } : {}),
          shots: nextShots,
          module: nextModule,
        };
      });
      set({ identities: nextList });
      void savePersistedIdentities(scope, nextList, get().defaultIdentityId || null);
    };

    if (auth.dataMode === 'mock') {
      if (auth.credits < perCardCredits) {
        auth.openPaywall(perCardCredits, async () => {
          const ok = await get().regenerateModuleCard(identityId, slot, opts);
          if (ok) opts?.onRetrySubmitted?.();
        });
        return false;
      }

      useAuthStore.setState({
        rawQuota: Math.max(0, auth.rawQuota - perCardCredits * 50_000),
        credits: Math.max(0, Math.round((auth.credits - perCardCredits) * 100) / 100),
      });

      const taskId = createIdempotentRequestId('styl', makeHexToken());
      const slotLabel = slot === 'face' ? '人脸标准' : '素衣全身';
      const newTask = normalizeGatewayTask({
        task_id: taskId,
        kind: 'styling',
        status: 'running',
        progress: 40,
        title: `${target.name} 重洗${slotLabel}`,
        image_uri: slot === 'face' ? mod.sourceFrontUri ?? target.previewAsset : poseAsset,
        input: {
          mode: 'retouch',
          model: mod.modelId,
          model_version: mod.modelVersion,
          resolution: mod.resolution,
          aspect_ratio: '2:3',
          prompt:
            slot === 'face'
              ? buildModuleFaceCardPrompt(Boolean(mod.sourceExtraUri))
              : buildModuleBaseFullbodyPrompt(mod.bodyPresetId),
        },
        params: ['形象建模', `重洗${slotLabel}`, mod.modelVersion, mod.resolution],
      });

      patchCard({ status: 'running', taskId, failReason: undefined }, 'mock');
      set((s) => ({
        works: prependTaskToWorks(s.works, newTask),
        worksFilter: 'all',
      }));
      useToastStore.getState().show(`已重新提交${slotLabel}`, 'success');

      setTimeout(() => {
        if (getCurrentStorageScope() !== 'mock') return;
        const resultAsset: string | number =
          slot === 'face'
            ? (mod.sourceFrontUri ?? (MEDIA_ASSETS.starmiroModelBase as number))
            : (MEDIA_ASSETS.starmiroHomeKnit as number);
        set((s) => ({
          works: s.works.map((w) =>
            w.task_id === taskId
              ? { ...w, progress: 100, status: 'succeeded', image_uri: resultAsset }
              : w,
          ),
        }));
        patchCard(
          { status: 'ready', uri: resultAsset, failReason: undefined },
          'mock',
          slot === 'base_fullbody' ? resultAsset : undefined,
        );
        useToastStore.getState().show(`「${target.name}」${slotLabel}已更新`, 'success');
      }, 1800);
      return true;
    }

    const activeToken = auth.token;
    const startScope = getCurrentStorageScope();
    if (!activeToken || !isLiveAccountScope(startScope)) {
      auth.openLoginGate('generate');
      return false;
    }
    if (get().gatewayCapabilities.creationEnabled === false) {
      useToastStore.getState().show('网关暂未开启移动端创建权限，请检查服务端配置', 'error');
      return false;
    }

    set({ submitting: true });
    try {
      const reqId = createIdempotentRequestId('styl', makeHexToken());
      let cardPayload: ReturnType<typeof buildModuleCardStylingRequest>;

      if (slot === 'face') {
        const srcFront = mod.sourceFrontRemoteUrl ?? mod.sourceFrontUri;
        if (!srcFront) {
          useToastStore.getState().show('缺少原始正脸参考照，无法重洗人脸卡', 'error');
          return false;
        }
        const [frontUrl, extraUrl] = await Promise.all([
          typeof srcFront === 'string' && srcFront.startsWith('http')
            ? Promise.resolve<string | null>(srcFront)
            : uploadLocalOrAssetImageToGateway({
                token: activeToken,
                source: srcFront,
                tag: 'module-src-front',
                scope: startScope,
              }),
          mod.sourceExtraRemoteUrl || mod.sourceExtraUri
            ? mod.sourceExtraRemoteUrl && mod.sourceExtraRemoteUrl.startsWith('http')
              ? Promise.resolve<string | null>(mod.sourceExtraRemoteUrl)
              : uploadLocalOrAssetImageToGateway({
                  token: activeToken,
                  source: mod.sourceExtraUri!,
                  tag: 'module-src-extra',
                  scope: startScope,
                })
            : Promise.resolve<string | null>(null),
        ]);
        if (!frontUrl) {
          useToastStore.getState().show('正脸参考照上传失败，请稍后重试', 'error');
          return false;
        }
        cardPayload = buildModuleCardStylingRequest({
          slot: 'face',
          requestId: reqId,
          bodyPresetId: mod.bodyPresetId,
          modelId: mod.modelId,
          modelVersion: mod.modelVersion,
          resolution: mod.resolution,
          caps: get().gatewayCapabilities.styling,
          frontUrl,
          ...(extraUrl ? { extraUrl } : {}),
        });
      } else {
        const faceSource =
          mod.cards.face?.remoteUrl ??
          mod.cards.face?.uri ??
          mod.sourceFrontRemoteUrl ??
          mod.sourceFrontUri;
        if (!faceSource) {
          useToastStore.getState().show('缺少人脸参考图，请先完成人脸卡', 'error');
          return false;
        }
        const [poseUrl, faceUrl] = await Promise.all([
          uploadLocalOrAssetImageToGateway({
            token: activeToken,
            source: poseAsset,
            tag: `module-pose-${preset.id}`,
            scope: startScope,
          }),
          typeof faceSource === 'string' && faceSource.startsWith('http')
            ? Promise.resolve<string | null>(faceSource)
            : uploadLocalOrAssetImageToGateway({
                token: activeToken,
                source: faceSource,
                tag: 'module-face',
                scope: startScope,
              }),
        ]);
        if (!poseUrl || !faceUrl) {
          useToastStore.getState().show('姿态白模或人脸卡上传失败，请稍后重试', 'error');
          return false;
        }
        cardPayload = buildModuleCardStylingRequest({
          slot: 'base_fullbody',
          requestId: reqId,
          bodyPresetId: mod.bodyPresetId,
          modelId: mod.modelId,
          modelVersion: mod.modelVersion,
          resolution: mod.resolution,
          caps: get().gatewayCapabilities.styling,
          faceUrl,
          poseUrl,
        });
      }

      const created = await gatewayApi.createStyling(activeToken, cardPayload);

      const createdTask = normalizeGatewayTask(created);
      const slotLabel = slot === 'face' ? '人脸标准' : '素衣全身';
      patchCard(
        {
          aspectRatio: cardPayload.aspect_ratio,
          status: 'running',
          taskId: createdTask.task_id,
          requestId: reqId,
          failReason: undefined,
        },
        startScope,
      );
      set((s) => ({
        works: prependTaskToWorks(s.works, createdTask),
        worksFilter: 'all',
        localVideoMetaByTaskId: {
          ...s.localVideoMetaByTaskId,
          [createdTask.task_id]: {
            title: `${target.name} 重洗${slotLabel}`,
            cover: mod.cards.face?.uri ?? target.previewAsset,
          },
        },
      }));
      void useAuthStore.getState().refreshProfile();
      useToastStore.getState().show(`已重新提交${slotLabel}`, 'success');
      return true;
    } catch (err) {
      if (isSessionExpiredError(err)) {
        auth.handleSessionExpired();
        return false;
      }
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        useAuthStore.getState().openPaywall(perCardCredits, async () => {
          const ok = await get().regenerateModuleCard(identityId, slot, opts);
          if (ok) opts?.onRetrySubmitted?.();
        });
        return false;
      }
      const msg = err instanceof Error ? err.message : '重洗提交失败';
      useToastStore.getState().show(msg, 'error');
      return false;
    } finally {
      set({ submitting: false });
    }
  },

  renameIdentity(identityId, nextName) {
    const normalized = normalizeIdentityModuleName(nextName);
    if (!normalized) {
      useToastStore.getState().show('名称不能为空', 'error');
      return false;
    }
    const currList = get().identities;
    if (!currList.some((x) => x.id === identityId)) {
      return false;
    }
    const nextList = currList.map((item) =>
      item.id === identityId ? { ...item, name: normalized } : item,
    );
    set({ identities: nextList });
    void savePersistedIdentities(
      getCurrentStorageScope(),
      nextList,
      get().defaultIdentityId || null,
    );
    return true;
  },

  async generateMultiviewFromStylingResult(entry, opts) {

    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const pricing = get().pricingConfig;
    const quoted = quoteIdentityGenerationCredits({
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
      groupRatio: pricing.groupRatio,
      imageModelPricesUsd: get().imageModelPricesUsd,
      imageModelVersionPricesUsd: get().imageModelVersionPricesUsd,
      characterUnitPriceUsd: pricing.characterUnitPriceUsd,
    });
    const mvTitle = `${entry.title || '妆造'} 360°`;

    if (auth.dataMode === 'mock') {
      if (auth.credits < quoted) {
        auth.openPaywall(quoted, async () => {
          const ok = await get().generateMultiviewFromStylingResult(entry, opts);
          if (ok) opts?.onRetrySubmitted?.();
        });
        return false;
      }

      useAuthStore.setState({
        rawQuota: Math.max(0, auth.rawQuota - quoted * 50_000),
        credits: Math.max(0, Math.round((auth.credits - quoted) * 100) / 100),
      });

      const taskId = createIdempotentRequestId('char', makeHexToken());
      const newTask = normalizeGatewayTask({
        task_id: taskId,
        kind: 'character',
        status: 'running',
        progress: 25,
        title: mvTitle,
        image_uri: entry.imageUri,
        input: {
          view_mode: 'multiview_8',
          model: 'gpt-image-2.6',
          model_version: 'sunburst',
          aspect_ratio: '16:9',
          resolution: '2K',
          identity_lock: true,
          ...(entry.prompt ? { prompt: entry.prompt } : {}),
        },
        params: ['全景定妆', 'GPT Image 2.6', '2K'],
      });

      bumpSyncTasksEpoch();
      set((s) => ({
        works: prependTaskToWorks(s.works, newTask),
        worksFilter: 'all',
        localVideoMetaByTaskId: {
          ...s.localVideoMetaByTaskId,
          [taskId]: {
            title: mvTitle,
            cover: entry.imageUri,
          },
        },
      }));
      useToastStore.getState().show('已提交 360° 定妆任务', 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 25);
        const done = nextProg >= 100;
        if (!done) {
          set((s) => ({
            works: s.works.map((w) =>
              w.task_id === taskId ? { ...w, progress: nextProg } : w,
            ),
          }));
          setTimeout(tick, 1600);
          return;
        }

        const mvAsset = MEDIA_ASSETS.starmiroMultiview360 as number;
        const completedTask: InfluencerTask = {
          ...current,
          progress: 100,
          status: 'succeeded',
          image_uri: mvAsset,
          multiview_uri: mvAsset,
          multiview_status: 'succeeded',
        };
        const mvId = `gw_${taskId}`;
        const record: StreamerIdentity = {
          id: mvId,
          gatewayTaskId: taskId,
          name: mvTitle,
          shotsCount: 1,
          has360: true,
          polishLevel: 'studio',
          polishLabel: '360°',
          makeupId: 'gpt-image-2.6',
          makeupLabel: '全景定妆',
          previewAsset: entry.imageUri,
          shots: { front: entry.imageUri },
          multiviewAsset: mvAsset,
          sourceType: 'generated',
          viewMode: 'multiview_8',
          modelId: 'gpt-image-2.6',
          aspectRatio: '16:9',
          resolution: '2K',
          identityLock: true,
          isDemo: false,
        };
        const nextIdentities = pinDefaultIdentityFirst(
          dedupeIdentities([record, ...get().identities]),
          mvId,
        );
        set((s) => ({
          works: s.works.map((w) => (w.task_id === taskId ? completedTask : w)),
          identities: nextIdentities,
          defaultIdentityId: mvId,
          selectedIdentityId: mvId,
        }));
        void savePersistedIdentities('mock', nextIdentities, mvId);
        useToastStore.getState().show(`「${mvTitle}」已生成完成`, 'success');
      };
      setTimeout(tick, 1600);
      return true;
    }

    const activeToken = auth.token;
    if (!activeToken) {
      auth.openLoginGate('generate');
      return false;
    }

    if (get().gatewayCapabilities.creationEnabled === false) {
      useToastStore.getState().show('网关暂未开启移动端创建权限，请检查服务端配置', 'error');
      return false;
    }

    if (!entry.remoteUrl && !entry.imageUri) {
      useToastStore.getState().show('缺少可用造型成片地址，无法发起多视角建档', 'error');
      return false;
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('char', makeHexToken());
    const isUploadsReady = (scope: IdentityStorageScope | null): boolean => {
      if (entry.remoteUrl && entry.remoteUrl.startsWith('http')) return true;
      if (typeof entry.imageUri === 'string' && entry.imageUri.startsWith('http')) return true;
      const key = buildScopedLocalUploadCacheKey(scope, entry.imageUri);
      return Boolean(key && localImageUploadCache.peekResolved(key));
    };

    const optimisticTask = buildOptimisticTask({
      requestId,
      kind: 'character',
      title: mvTitle,
      imageUri: entry.imageUri,
      initialPhase: isUploadsReady(startScope) ? 'creating' : 'uploading',
      input: {
        view_mode: 'multiview_8',
        model: 'gpt-image-2.6',
        model_version: 'sunburst',
        aspect_ratio: '16:9',
        resolution: '2K',
        identity_lock: true,
        ...(entry.prompt ? { prompt: entry.prompt } : {}),
      },
      params: ['全景定妆', 'GPT Image 2.6', '2K'],
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'character',
        scope: startScope,
        quotedCredits: quoted,
        fallbackErrorMessage: '三视图生成失败',
        isUploadsReady,
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          const refUrl =
            entry.remoteUrl ||
            (await uploadLocalOrAssetImageToGateway({
              token,
              source: entry.imageUri,
              tag: 'styling-mv-front',
              scope,
            }));
          if (!refUrl) {
            throw new GatewayError('缺少可用造型成片地址，无法发起多视角建档');
          }
          if (!isJobActive()) {
            return { created: null };
          }
          markCreating();
          const payload = buildMultiviewHandoffFromStyling({
            requestId: reqId,
            styledResultUrl: refUrl,
            prompt: entry.prompt,
          });
          const created = await gatewayApi.createCharacter(token, payload);
          return {
            created,
            localMeta: {
              title: mvTitle,
              cover: entry.imageUri,
            },
          };
        },
      },
      activeToken,
    );

    return true;
  },

  saveTaskAsIdentity(taskId) {
    const task = get().works.find((w) => w.task_id === taskId);
    if (!task || isLocalImportedTask(task) || task.status !== 'succeeded' || !task.image_uri) {
      return null;
    }
    if (task.kind !== 'styling' && task.kind !== 'character') {
      return null;
    }

    const newId = `gw_${task.task_id}`;
    const currentList = get().identities;
    const existing = currentList.find(
      (x) => x.id === newId || x.gatewayTaskId === task.task_id,
    );
    if (existing) {
      const scope = getCurrentStorageScope();
      const nextIdentities = pinDefaultIdentityFirst(currentList, existing.id);
      set({
        identities: nextIdentities,
        defaultIdentityId: existing.id,
        selectedIdentityId: existing.id,
      });
      void savePersistedIdentities(scope, nextIdentities, existing.id);
      useToastStore.getState().show('已在形象库中设为默认形象', 'success');
      return existing;
    }

    const modelId = task.input?.model || 'gpt-image-2.6';
    const viewMode = task.input?.view_mode ?? 'portrait';
    const viewSpec = getViewModeSpec(viewMode);
    const multiviewAsset =
      task.multiview_uri ??
      (viewMode === 'multiview_8' ? task.image_uri : undefined);
    const record: StreamerIdentity = {
      id: newId,
      gatewayTaskId: task.task_id,
      name: task.title || (task.kind === 'styling' ? '定制妆造形象' : '专属形象'),
      shotsCount: 1,
      has360: Boolean(multiviewAsset) || viewMode === 'multiview_8',
      polishLevel: 'studio',
      polishLabel: task.kind === 'styling' ? '真人妆造' : viewSpec.badge,
      makeupId: modelId,
      makeupLabel: getIdentityModelMeta(modelId).label,
      previewAsset: task.image_uri,
      shots: { front: task.image_uri },
      ...(typeof task.image_uri === 'string' && task.image_uri.startsWith('http')
        ? { remoteShots: { front: task.image_uri } }
        : {}),
      ...(multiviewAsset ? { multiviewAsset } : {}),
      sourceType: 'generated',
      viewMode,
      modelId,
      ...(task.input?.prompt ? { prompt: task.input.prompt } : {}),
      ...(task.input?.aspect_ratio ? { aspectRatio: task.input.aspect_ratio as IdentityAspectRatio } : {}),
      ...(task.input?.framing ? { framing: task.input.framing } : {}),
      ...(task.input?.resolution ? { resolution: task.input.resolution as IdentityResolution } : {}),
      identityLock: task.input?.identity_lock ?? true,
      isDemo: false,
    };

    const scope = getCurrentStorageScope();
    const nextIdentities = pinDefaultIdentityFirst([record, ...currentList], newId);
    set({
      identities: nextIdentities,
      defaultIdentityId: newId,
      selectedIdentityId: newId,
    });
    void savePersistedIdentities(scope, nextIdentities, newId);
    useToastStore.getState().show('已存入形象库并设为默认', 'success');
    return record;
  },

  async saveNewIdentity(input) {
    if (!input.shots.front) {
      useToastStore.getState().show('请先采集正脸照片', 'error');
      return false;
    }

    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const shotsCount = countCapturedShots(input.shots);
    const finalName = input.name.trim() || `${shotsCount}视角实拍形象`;

    if (auth.dataMode === 'mock') {
      const newId = `id_${Date.now()}`;
      const newIdentity: StreamerIdentity = {
        id: newId,
        name: finalName,
        shotsCount,
        has360: false,
        polishLevel: 'natural',
        polishLabel: '实拍采集',
        makeupId: 'raw',
        makeupLabel: `${shotsCount} 视角`,
        previewAsset: input.shots.front,
        shots: { ...input.shots },
        ...(input.shotMeta ? { shotMeta: input.shotMeta } : {}),
        sourceType: 'photo',
        isDemo: false,
      };

      const nextDefaultId =
        input.setAsDefault !== false ? newId : get().defaultIdentityId || newId;
      const nextIdentities = pinDefaultIdentityFirst(
        [newIdentity, ...get().identities],
        nextDefaultId,
      );

      set({
        identities: nextIdentities,
        defaultIdentityId: nextDefaultId,
        selectedIdentityId:
          input.setAsDefault !== false || !get().selectedIdentityId
            ? newId
            : get().selectedIdentityId,
        studioGeneration: null,
      });

      void savePersistedIdentities('mock', nextIdentities, nextDefaultId);
      useToastStore
        .getState()
        .show(`已免费保存 ${shotsCount} 视角实拍形象`, 'success');
      return true;
    }

    // Live Gateway Mode (direct 4-angle real-shot save without calling image generation)
    const activeToken = auth.token;
    const startScope = getCurrentStorageScope();
    if (!activeToken) {
      auth.openLoginGate('generate');
      return false;
    }

    if (typeof input.shots.front !== 'string') {
      useToastStore.getState().show('Live 模式请拍摄或从相册选取真实正脸照', 'error');
      return false;
    }

    set({ submitting: true });
    try {
      const remoteShots = await uploadStudioShotsToGateway({
        token: activeToken,
        shots: input.shots,
        shotMeta: input.shotMeta,
        scope: startScope,
      });
      if (getCurrentStorageScope() !== startScope || useAuthStore.getState().token !== activeToken) {
        return false;
      }
      const frontUrl = remoteShots.front;
      if (!frontUrl) {
        throw new GatewayError('Live 模式请上传真实正脸照片');
      }

      const newId = `id_${Date.now()}`;
      const newIdentity: StreamerIdentity = {
        id: newId,
        name: finalName,
        shotsCount,
        has360: false,
        polishLevel: 'natural',
        polishLabel: '实拍采集',
        makeupId: 'raw',
        makeupLabel: `${shotsCount} 视角`,
        previewAsset: frontUrl,
        shots: { ...input.shots },
        shotMeta: input.shotMeta,
        remoteShots,
        sourceType: 'photo',
        isDemo: false,
      };

      const nextDefaultId =
        input.setAsDefault !== false ? newId : get().defaultIdentityId || newId;
      const nextIdentities = pinDefaultIdentityFirst(
        [newIdentity, ...get().identities],
        nextDefaultId,
      );

      set({
        identities: nextIdentities,
        defaultIdentityId: nextDefaultId,
        selectedIdentityId:
          input.setAsDefault !== false || !get().selectedIdentityId
            ? newId
            : get().selectedIdentityId,
        studioGeneration: null,
      });

      void savePersistedIdentities(startScope, nextIdentities, nextDefaultId);
      useToastStore
        .getState()
        .show(`已免费保存 ${shotsCount} 视角实拍形象`, 'success');
      return true;
    } catch (err) {
      if (isSessionExpiredError(err)) {
        await auth.handleSessionExpired();
        return false;
      }
      useToastStore.getState().show(err instanceof Error ? err.message : '保存实拍形象失败', 'error');
      return false;
    } finally {
      set({ submitting: false });
    }
  },

  async importAlbumIdentity(input) {
    const { accepted, firstError } = validateAlbumIdentityCandidates(input.photos);
    if (accepted.length === 0) {
      useToastStore.getState().show(firstError || '请先选择有效的照片', 'error');
      return null;
    }

    const startScope = getCurrentStorageScope();
    set({ submitting: true });
    try {
      const newId = `id_album_${Date.now()}_${makeHexToken().slice(0, 6)}`;
      const persistedPhotos = await persistLocalIdentityImages(newId, accepted);
      if (getCurrentStorageScope() !== startScope) {
        return null;
      }
      const newIdentity = buildAlbumImportedIdentity({
        id: newId,
        name: input.name,
        existingNames: get().identities.map((x) => x.name),
        photos: persistedPhotos,
      });

      const scopedMerged = filterIdentitiesForScope(
        [newIdentity, ...get().identities],
        startScope,
      );
      const nextDefaultId =
        input.setAsDefault || !get().defaultIdentityId ? newId : get().defaultIdentityId;
      const nextIdentities = pinDefaultIdentityFirst(scopedMerged, nextDefaultId);
      const currSelected = get().selectedIdentityId;
      const nextSelectedId =
        input.selectForRemake || input.setAsDefault
          ? newId
          : currSelected === null
            ? null
            : currSelected || newId;

      set({
        identities: nextIdentities,
        defaultIdentityId: nextDefaultId,
        selectedIdentityId: nextSelectedId,
      });

      await savePersistedIdentities(startScope, nextIdentities, nextDefaultId);
      return newIdentity;
    } catch (err) {
      useToastStore.getState().show(err instanceof Error ? err.message : '导入形象失败', 'error');
      return null;
    } finally {
      set({ submitting: false });
    }
  },

  prepareRemake(opts = {}) {
    const state = get();
    const targetIdentityId =
      opts.identityId ??
      resolveNextSelectedIdentityId(
        state.identities,
        state.selectedIdentityId,
        state.defaultIdentityId,
      );
    set({
      selectedIdentityId: targetIdentityId,
      ...(opts.video ? { refVideo: opts.video } : {}),
      ...(opts.styleDim ? { activeStyleDim: opts.styleDim } : {}),
      remakeScrollTarget: opts.scrollToStyle ? 'style' : 'top',
      remakeAutoOpenPicker: opts.openVideoPicker ?? !opts.video,
    });
  },

  clearRemakeScrollTarget() {
    set({ remakeScrollTarget: null });
  },

  clearRemakeAutoOpenPicker() {
    set({ remakeAutoOpenPicker: false });
  },

  setRefVideo(refVideo) {
    set({ refVideo });
  },

  updateRefVideoDuration(durationSec) {
    const current = get().refVideo;
    if (!current) return;
    set({ refVideo: { ...current, durationSec } });
  },

  setActiveStyleDim(activeStyleDim) {
    set({ activeStyleDim });
  },

  setStyleOverride(dim, presetId) {
    const prevRec = get().styleExtracts[dim];
    const prevCustom = get().styleCustomImages[dim];
    const isFollow = presetId === FOLLOW_STYLE_OVERRIDE_ID;
    const shouldClearExtract =
      presetId !== CUSTOM_STYLE_OVERRIDE_ID &&
      (isFollow ||
        isStyleExtractActiveStatus(prevRec?.status) ||
        prevRec?.status === 'failed');
    if (shouldClearExtract) {
      cancelStyleExtractRun(dim, isFollow ? prevRec?.sourceUri : null);
    }
    if (isFollow && prevCustom?.uri && prevCustom.uri !== prevRec?.sourceUri) {
      cleanupStyleUriIfUnprotected(prevCustom.uri);
    }
    set((state) => {
      const selections = { ...state.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...state.publicStyleAssets };
      delete nextAssets[dim];
      const nextExtracts = { ...state.styleExtracts };
      if (shouldClearExtract) {
        delete nextExtracts[dim];
      }
      const applied = applyStyleOverrideState(state.styleOverrides, state.styleCustomImages, dim, presetId);
      return {
        ...applied,
        styleExtracts: nextExtracts,
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleSelectionOrder: updateStyleSelectionOrder(
          state.styleSelectionOrder,
          dim,
          !isFollow,
        ),
      };
    });
  },

  setPublicStyleSelection(dim, selection, asset) {
    if (selection.market !== APP_PUBLIC_ASSET_MARKET || selection.ref.usage !== PUBLIC_STYLE_USAGE[dim]) return;
    const prevRec = get().styleExtracts[dim];
    if (isStyleExtractActiveStatus(prevRec?.status) || prevRec?.status === 'failed') {
      cancelStyleExtractRun(dim);
    }
    set((state) => {
      const nextExtracts = { ...state.styleExtracts };
      if (isStyleExtractActiveStatus(prevRec?.status) || prevRec?.status === 'failed') {
        delete nextExtracts[dim];
      }
      const nextAssets = { ...state.publicStyleAssets };
      if (asset) {
        nextAssets[dim] = asset;
      } else {
        delete nextAssets[dim];
      }
      return {
        styleOverrides: { ...state.styleOverrides, [dim]: publicStyleReferenceKey(selection.ref) },
        publicStyleSelections: { ...state.publicStyleSelections, [dim]: selection },
        publicStyleAssets: nextAssets,
        styleExtracts: nextExtracts,
        styleSelectionOrder: updateStyleSelectionOrder(state.styleSelectionOrder, dim, true),
      };
    });
  },

  resetStyleOverrides() {
    cancelAllStyleExtractRuns(get().styleExtracts, get().styleCustomImages);
    set({
      styleOverrides: { ...DEFAULT_STYLE_OVERRIDES },
      styleCustomImages: {},
      styleExtracts: {},
      publicStyleSelections: {},
      publicStyleAssets: {},
      styleSelectionOrder: [],
      remakeCustomPrompt: '',
      remakeCustomImages: [],
    });
  },

  setRemakeCustomDraft(draft) {
    const nextPrompt = draft.prompt.trim().slice(0, REMAKE_CUSTOM_PROMPT_MAX_LENGTH);
    const seenUris = new Set<string>();
    const nextImages: RefImageItem[] = [];
    for (const item of draft.images) {
      const cleanUri = item.uri.trim();
      if (!cleanUri || seenUris.has(cleanUri)) continue;
      seenUris.add(cleanUri);
      nextImages.push({
        ...item,
        uri: cleanUri,
        label: item.label || '自定义参考图',
      });
      if (nextImages.length >= REMAKE_CUSTOM_MAX_IMAGES) break;
    }
    set({
      remakeCustomPrompt: nextPrompt,
      remakeCustomImages: nextImages,
    });
  },

  clearRemakeCustomDraft() {
    set({
      remakeCustomPrompt: '',
      remakeCustomImages: [],
    });
  },

  pinStyleSessionSnapshot(snapshot) {
    protectedStyleSessionUris = collectStyleSnapshotUris(snapshot);
  },

  releaseStyleSessionSnapshot() {
    const previouslyProtected = protectedStyleSessionUris;
    protectedStyleSessionUris = new Set();
    if (previouslyProtected.size === 0) return;
    const curr = get();
    const activeUris = collectStyleSnapshotUris({
      styleOverrides: curr.styleOverrides,
      publicStyleSelections: curr.publicStyleSelections,
      publicStyleAssets: curr.publicStyleAssets,
      styleCustomImages: curr.styleCustomImages,
      styleExtracts: curr.styleExtracts,
      styleSelectionOrder: curr.styleSelectionOrder,
      remakeCustomPrompt: curr.remakeCustomPrompt,
      remakeCustomImages: curr.remakeCustomImages,
    });
    for (const uri of previouslyProtected) {
      if (!activeUris.has(uri)) {
        cleanupCapturedFrameFile(uri);
      }
    }
  },

  restoreStyleSessionSnapshot(snapshot) {
    protectedStyleSessionUris = new Set();
    const curr = get();
    const snapshotUris = collectStyleSnapshotUris(snapshot);
    for (const dim of STYLE_DIMENSION_ORDER) {
      const currRec = curr.styleExtracts[dim];
      const snapRec = snapshot.styleExtracts[dim];
      if (currRec && currRec.requestId !== snapRec?.requestId) {
        const discardUri =
          currRec.sourceUri && !snapshotUris.has(currRec.sourceUri) ? currRec.sourceUri : null;
        cancelStyleExtractRun(dim, discardUri);
      }
      const currCustom = curr.styleCustomImages[dim];
      if (currCustom?.uri && !snapshotUris.has(currCustom.uri)) {
        cleanupCapturedFrameFile(currCustom.uri);
      }
    }
    set({
      styleOverrides: { ...snapshot.styleOverrides },
      publicStyleSelections: { ...snapshot.publicStyleSelections },
      publicStyleAssets: { ...snapshot.publicStyleAssets },
      styleCustomImages: { ...snapshot.styleCustomImages },
      styleExtracts: { ...snapshot.styleExtracts },
      styleSelectionOrder: [...snapshot.styleSelectionOrder],
      ...(snapshot.remakeCustomPrompt !== undefined
        ? { remakeCustomPrompt: snapshot.remakeCustomPrompt }
        : {}),
      ...(snapshot.remakeCustomImages !== undefined
        ? { remakeCustomImages: snapshot.remakeCustomImages.map((img) => ({ ...img })) }
        : {}),
    });
  },

  setStyleCustomImage(dim, item) {
    set((state) => {
      const selections = { ...state.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...state.publicStyleAssets };
      delete nextAssets[dim];
      return {
        ...applyStyleCustomImage(state.styleOverrides, state.styleCustomImages, dim, item),
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleSelectionOrder: updateStyleSelectionOrder(state.styleSelectionOrder, dim, true),
      };
    });
  },

  removeStyleCustomImage(dim) {
    const prevRec = get().styleExtracts[dim];
    const prevCustom = get().styleCustomImages[dim];
    cancelStyleExtractRun(dim, prevRec?.sourceUri);
    if (prevCustom?.uri && prevCustom.uri !== prevRec?.sourceUri) {
      cleanupStyleUriIfUnprotected(prevCustom.uri);
    }
    set((state) => {
      const nextExtracts = { ...state.styleExtracts };
      delete nextExtracts[dim];
      const removed = removeStyleCustomImageState(state.styleOverrides, state.styleCustomImages, dim);
      return {
        ...removed,
        styleExtracts: nextExtracts,
        styleSelectionOrder: syncStyleSelectionOrder(
          state.styleSelectionOrder,
          removed.styleOverrides,
          removed.styleCustomImages,
          nextExtracts,
        ),
      };
    });
  },

  applyStyleDirectImage(dim, input) {
    const prevRec = get().styleExtracts[dim];
    cancelStyleExtractRun(
      dim,
      prevRec?.sourceUri && prevRec.sourceUri !== input.uri ? prevRec.sourceUri : null,
    );
    const customItem: RefImageItem = {
      id: `custom-${dim}-${Date.now()}`,
      dim,
      label: input.label,
      uri: input.uri,
      bytes: input.bytes,
      mimeType: input.mimeType,
      remoteUrl: input.remoteUrl,
    };
    const nextRecord: StyleExtractRecord = {
      dim,
      status: 'idle',
      progress: 0,
      sourceKind: input.sourceKind,
      sourceLabel: input.label,
      sourceUri: input.uri,
      sourceTimeSec: input.sourceTimeSec,
      sourceDurationSec: input.sourceDurationSec,
      sourceAspectRatio: input.sourceAspectRatio,
      sourceMimeType: input.mimeType,
      sourceBytes: input.bytes,
      sourceRemoteUrl: input.remoteUrl,
      viewMode: 'original',
      updatedAt: Date.now(),
    };
    set((state) => {
      const selections = { ...state.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...state.publicStyleAssets };
      delete nextAssets[dim];
      return {
        ...applyStyleCustomImage(state.styleOverrides, state.styleCustomImages, dim, customItem),
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleExtracts: {
          ...state.styleExtracts,
          [dim]: nextRecord,
        },
        styleSelectionOrder: updateStyleSelectionOrder(state.styleSelectionOrder, dim, true),
      };
    });
  },

  async startStyleElementExtract(dim, input) {
    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const state = get();
    if (auth.dataMode === 'live' && state.gatewayCapabilities.styleExtractAvailable === false) {
      useToastStore.getState().show('当前环境暂不支持元素提取，可点击直接用原图', 'error');
      return false;
    }

    const cost = quoteStyleExtractCredits(
      state.gatewayCapabilities.styleExtract?.unitPriceUsd ?? STYLE_EXTRACT_UNIT_USD,
      state.pricingConfig.groupRatio,
      state.gatewayCapabilities.styleExtract?.creditsPerExtract,
    );
    if (auth.credits < cost) {
      auth.openPaywall(Math.max(1, Math.ceil(cost)), async () => {
        await get().startStyleElementExtract(dim, input);
      });
      return false;
    }

    const activeToken = auth.token;
    if (auth.dataMode === 'live' && !activeToken) {
      auth.openLoginGate('generate');
      return false;
    }

    const prevRec = state.styleExtracts[dim];
    cancelStyleExtractRun(
      dim,
      prevRec?.sourceUri && prevRec.sourceUri !== input.uri ? prevRec.sourceUri : null,
    );
    const runToken = ++styleExtractRunSeq;
    activeStyleExtractTokens.set(dim, runToken);

    const requestId = createIdempotentRequestId('styl', `${dim}${makeHexToken()}`);
    const startRecord: StyleExtractRecord = {
      dim,
      status: 'submitting',
      progress: 8,
      sourceKind: input.sourceKind,
      sourceLabel: input.label,
      sourceUri: input.uri,
      sourceTimeSec: input.sourceTimeSec,
      sourceDurationSec: input.sourceDurationSec,
      sourceAspectRatio: input.sourceAspectRatio,
      sourceMimeType: input.mimeType,
      sourceBytes: input.bytes,
      sourceRemoteUrl: input.remoteUrl,
      requestId,
      viewMode: 'extracted',
      creditsCost: cost,
      updatedAt: Date.now(),
    };

    set((curr) => {
      const selections = { ...curr.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...curr.publicStyleAssets };
      delete nextAssets[dim];
      const nextCustomImages = { ...curr.styleCustomImages };
      delete nextCustomImages[dim];
      return {
        styleOverrides: {
          ...curr.styleOverrides,
          [dim]: CUSTOM_STYLE_OVERRIDE_ID,
        },
        styleCustomImages: nextCustomImages,
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleExtracts: {
          ...curr.styleExtracts,
          [dim]: startRecord,
        },
        styleSelectionOrder: updateStyleSelectionOrder(curr.styleSelectionOrder, dim, true),
      };
    });

    const isRunActive = (expectedMode: DataMode) =>
      activeStyleExtractTokens.get(dim) === runToken &&
      useAuthStore.getState().dataMode === expectedMode &&
      (expectedMode === 'mock' || useAuthStore.getState().token === activeToken);

    const patchRecord = (patch: Partial<StyleExtractRecord>) => {
      set((curr) => {
        const currentRec = curr.styleExtracts[dim];
        if (!currentRec || currentRec.requestId !== requestId) return {};
        return {
          styleExtracts: {
            ...curr.styleExtracts,
            [dim]: {
              ...currentRec,
              ...patch,
              updatedAt: Date.now(),
            },
          },
        };
      });
    };

    if (auth.dataMode === 'mock') {
      const stages: [number, number][] = [
        [650, 34],
        [650, 68],
        [650, 88],
      ];
      const runMockStage = (stageIdx: number) => {
        if (!isRunActive('mock')) return;
        if (stageIdx < stages.length) {
          const [delay, pct] = stages[stageIdx];
          patchRecord({ status: 'running', progress: pct });
          scheduleStyleExtractTimer(dim, delay, () => runMockStage(stageIdx + 1));
          return;
        }
        void resolveMockStyleExtractUri(dim, input.uri).then((extractedUri) => {
          if (!isRunActive('mock')) return;
          activeStyleExtractTokens.delete(dim);
          const latestAuth = useAuthStore.getState();
          const rawCost = Math.round(cost * (RAW_QUOTA_PER_USD / CREDITS_PER_USD));
          useAuthStore.setState({
            rawQuota: Math.max(0, latestAuth.rawQuota - rawCost),
            credits: Math.max(0, Math.round((latestAuth.credits - cost) * 100) / 100),
          });
          set((curr) => {
            const existing = curr.styleExtracts[dim];
            if (!existing || existing.requestId !== requestId) return {};
            const completedRecord: StyleExtractRecord = {
              ...existing,
              status: 'succeeded',
              progress: 100,
              extractedUri,
              viewMode: 'extracted',
              errorMessage: undefined,
              updatedAt: Date.now(),
            };
            const media = resolveActiveCustomRefMedia({ record: completedRecord });
            const customItem: RefImageItem = {
              id: requestId,
              dim,
              label: STYLE_EXTRACT_DIM_META[dim].resultLabel,
              uri: media?.uri || extractedUri,
              mimeType: media?.mimeType,
            };
            return {
              ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, customItem),
              styleExtracts: {
                ...curr.styleExtracts,
                [dim]: completedRecord,
              },
            };
          });
        });
      };

      scheduleStyleExtractTimer(dim, 450, () => runMockStage(0));
      return true;
    }

    // Live Gateway Mode
    void (async () => {
      try {
        const token = activeToken as string;
        const remoteSourceUrl =
          input.remoteUrl && input.remoteUrl.startsWith('http')
            ? input.remoteUrl
            : await uploadLocalOrAssetImageToGateway({
                token,
                source: input.uri,
                tag: `style-extract-${dim}`,
                knownMeta: {
                  bytes: input.bytes,
                  mimeType: input.mimeType,
                },
              });

        if (!remoteSourceUrl) {
          throw new GatewayError('参考图上传失败，请重新选择图片或截取画面');
        }
        if (!isRunActive('live')) return;

        patchRecord({
          status: 'running',
          progress: 24,
          sourceRemoteUrl: remoteSourceUrl,
        });

        const created = await gatewayApi.createStyleExtract(token, {
          request_id: requestId,
          dimension: dim,
          image_url: remoteSourceUrl,
          source_kind: input.sourceKind,
          ...(typeof input.sourceTimeSec === 'number'
            ? { source_time_sec: input.sourceTimeSec }
            : {}),
          surface: 'app',
        });

        if (!isRunActive('live')) return;

        const finishSuccess = (rawTask: InfluencerTask) => {
          const normalizedTask = normalizeGatewayTask(rawTask);
          const resultUrl =
            typeof normalizedTask.image_uri === 'string' && normalizedTask.image_uri
              ? normalizedTask.image_uri
              : '';
          if (!resultUrl) {
            throw new GatewayError('元素提取未返回有效结果图，请重试');
          }
          activeStyleExtractTokens.delete(dim);
          set((curr) => {
            const existing = curr.styleExtracts[dim];
            if (!existing || existing.requestId !== requestId) return {};
            const completedRecord: StyleExtractRecord = {
              ...existing,
              taskId: normalizedTask.task_id || existing.taskId,
              status: 'succeeded',
              progress: 100,
              extractedUri: resultUrl,
              extractedRemoteUrl: resultUrl,
              viewMode: 'extracted',
              errorMessage: undefined,
              updatedAt: Date.now(),
            };
            const customItem: RefImageItem = {
              id: normalizedTask.task_id || requestId,
              dim,
              label: STYLE_EXTRACT_DIM_META[dim].resultLabel,
              uri: resultUrl,
              remoteUrl: resultUrl,
              mimeType: 'image/png',
            };
            return {
              ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, customItem),
              styleExtracts: {
                ...curr.styleExtracts,
                [dim]: completedRecord,
              },
            };
          });
          void useAuthStore.getState().refreshProfile();
        };

        const finishFailure = (message: string) => {
          activeStyleExtractTokens.delete(dim);
          patchRecord({
            status: 'failed',
            progress: 0,
            errorMessage: message,
          });
          useToastStore.getState().show(message, 'error');
        };

        patchRecord({
          taskId: created.task_id,
          status: 'running',
          progress: Math.max(28, Math.min(92, created.progress || 28)),
        });

        if (created.status === 'succeeded') {
          finishSuccess(created);
          return;
        }
        if (created.status === 'failed' || created.status === 'failed_credits') {
          finishFailure(created.fail_reason || '元素提取失败，请重新提取或使用原图');
          return;
        }

        const MAX_POLL_ATTEMPTS = 24;
        const pollNext = (attempt: number, retryAfterSec?: number) => {
          if (!isRunActive('live')) return;
          if (attempt > MAX_POLL_ATTEMPTS) {
            finishFailure('元素提取超时，请重新提取或直接使用原图');
            return;
          }
          const delayMs = computeNextExtractPollDelayMs(attempt, retryAfterSec);
          scheduleStyleExtractTimer(dim, delayMs, () => {
            if (!isRunActive('live')) return;
            void gatewayApi
              .getRequestStatus(token, requestId)
              .then((polled) => {
                if (!isRunActive('live')) return;
                if (polled.status === 'succeeded') {
                  finishSuccess(polled);
                  return;
                }
                if (polled.status === 'failed' || polled.status === 'failed_credits') {
                  finishFailure(
                    polled.fail_reason ||
                      (polled.status === 'failed_credits'
                        ? '星钻不足，请充值后再试'
                        : '元素提取失败，请重新提取或使用原图'),
                  );
                  return;
                }
                const nextPct =
                  typeof polled.progress === 'number' && polled.progress > 0
                    ? Math.min(95, Math.max(32, polled.progress))
                    : Math.min(92, 32 + attempt * 8);
                patchRecord({ status: 'running', progress: nextPct });
                pollNext(attempt + 1);
              })
              .catch((err) => {
                if (!isRunActive('live')) return;
                if (isSessionExpiredError(err)) {
                  activeStyleExtractTokens.delete(dim);
                  void useAuthStore.getState().handleSessionExpired();
                  patchRecord({
                    status: 'failed',
                    progress: 0,
                    errorMessage: '登录已失效，请重新登录后重试',
                  });
                  return;
                }
                if (err instanceof GatewayError && err.status === 429) {
                  pollNext(attempt + 1, err.retryAfterSec);
                  return;
                }
                if (attempt <= 3) {
                  pollNext(attempt + 1);
                  return;
                }
                finishFailure(
                  err instanceof Error ? err.message : '元素提取状态查询失败，请重试',
                );
              });
          });
        };

        pollNext(1);
      } catch (err) {
        if (!isRunActive('live')) return;
        activeStyleExtractTokens.delete(dim);
        if (isSessionExpiredError(err)) {
          void useAuthStore.getState().handleSessionExpired();
          patchRecord({
            status: 'failed',
            progress: 0,
            errorMessage: '登录已失效，请重新登录后重试',
          });
          return;
        }
        const message =
          err instanceof GatewayError && err.isInsufficientCredits
            ? '星钻不足，请先充值或直接用原图'
            : err instanceof Error
              ? err.message
              : '元素提取失败，请重新提取或使用原图';
        patchRecord({
          status: 'failed',
          progress: 0,
          errorMessage: message,
        });
        useToastStore.getState().show(message, 'error');
      }
    })();

    return true;
  },

  setStyleExtractViewMode(dim, viewMode) {
    set((curr) => {
      const existing = curr.styleExtracts[dim];
      if (!existing) return {};
      return {
        styleExtracts: {
          ...curr.styleExtracts,
          [dim]: {
            ...existing,
            viewMode,
            updatedAt: Date.now(),
          },
        },
      };
    });
  },

  commitStyleExtractMode(dim, viewMode) {
    set((curr) => {
      const existing = curr.styleExtracts[dim];
      if (!existing) return {};
      const nextRecord: StyleExtractRecord = {
        ...existing,
        viewMode,
        updatedAt: Date.now(),
      };
      const media = resolveActiveCustomRefMedia({
        record: nextRecord,
        customImage: curr.styleCustomImages[dim],
      });
      if (!media?.uri) {
        return {
          styleExtracts: {
            ...curr.styleExtracts,
            [dim]: nextRecord,
          },
        };
      }
      const nextCustomItem: RefImageItem = {
        id: curr.styleCustomImages[dim]?.id || existing.requestId || `custom-${dim}`,
        dim,
        label: media.label || STYLE_EXTRACT_DIM_META[dim].resultLabel,
        uri: media.uri,
        remoteUrl: media.remoteUrl,
        mimeType: media.mimeType,
        bytes: media.bytes,
      };
      const selections = { ...curr.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...curr.publicStyleAssets };
      delete nextAssets[dim];
      return {
        ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, nextCustomItem),
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleExtracts: {
          ...curr.styleExtracts,
          [dim]: nextRecord,
        },
        styleSelectionOrder: updateStyleSelectionOrder(curr.styleSelectionOrder, dim, true),
      };
    });
  },

  async submitRemakeGeneration(opts) {
    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const state = get();
    const activeIdentity = resolveActiveRemakeIdentity(
      state.identities,
      state.selectedIdentityId,
      state.defaultIdentityId,
    );

    if (!activeIdentity) {
      useToastStore.getState().show('请先创建或选择出镜形象', 'error');
      return false;
    }
    if (!state.refVideo) {
      useToastStore.getState().show('请先选取参考视频', 'error');
      return false;
    }

    const extractGate = isRemakeSubmitBlockedByStyleExtracts({
      overrides: state.styleOverrides,
      styleExtracts: state.styleExtracts,
      customImages: state.styleCustomImages,
    });
    if (extractGate.blocked) {
      const dimLabel = extractGate.activeDim
        ? STYLE_EXTRACT_DIM_META[extractGate.activeDim].label
        : '造型';
      useToastStore
        .getState()
        .show(
          extractGate.reason === 'failed'
            ? `${dimLabel}参考生成失败，请重新提取或使用原图`
            : `${dimLabel}参考正在生成中，请稍候`,
          'error',
        );
      return false;
    }

    const billableDuration = normalizeBillableVideoDurationSec(state.refVideo.durationSec);
    let targetResolution: VideoGenerationResolution;
    if (auth.dataMode === 'mock') {
      targetResolution = opts?.resolution ?? '720p';
    } else {
      if (!auth.token) {
        auth.openLoginGate('generate');
        return false;
      }
      if (state.gatewayCapabilities.creationEnabled === false) {
        useToastStore.getState().show('网关暂未开启移动端创建权限，请检查服务端配置', 'error');
        return false;
      }
      if (opts?.resolution) {
        if (!isVideoResolutionAvailable(opts.resolution, 'live', state.gatewayCapabilities)) {
          useToastStore.getState().show('当前所选视频质量暂不可用，请切换其他档位', 'error');
          return false;
        }
        targetResolution = opts.resolution;
      } else {
        const preferred = resolvePreferredVideoResolution(state.gatewayCapabilities);
        if (!preferred) {
          useToastStore.getState().show('当前视频生成通道暂不可用，请稍后重试', 'error');
          return false;
        }
        targetResolution = preferred;
      }
    }

    const pricing = state.pricingConfig;
    const quote = quoteRemakeVideoCredits({
      durationSec: billableDuration,
      resolution: targetResolution,
      dataMode: auth.dataMode,
      pricingConfig: pricing,
      videoResolutionPricesUsd: state.videoResolutionPricesUsd,
    });
    const needed =
      auth.dataMode === 'mock' ? (quote?.displayCredits ?? 21) : (quote?.displayCredits ?? 0);
    const resolvedMode = resolveRemakeMotionMode(state.styleOverrides);

    const { presetLabels, styleRefs, unavailableDims } = prepareRemakeStyleReferences({
      mode: auth.dataMode,
      overrides: state.styleOverrides,
      customImages: state.styleCustomImages,
      publicSelections: state.publicStyleSelections,
      publicAssets: state.publicStyleAssets,
      mockPresets: STYLE_PRESETS,
    });
    if (unavailableDims.length) {
      useToastStore.getState().show('请重新选择造型参考', 'error');
      return false;
    }

    const refPlan = buildMotionReferencePlan({
      identity: activeIdentity,
      styleRefs,
      customRefs: state.remakeCustomImages,
    });
    if (countOmittedCustomRefImages({ plan: refPlan, customRefs: state.remakeCustomImages }) > 0) {
      useToastStore.getState().show('参考图总数超过 10 张上限，请移除部分自定义或造型参考图', 'error');
      return false;
    }

    if (auth.dataMode === 'mock') {
      if (auth.credits < needed) {
        auth.openPaywall(needed, async () => {
          const ok = await get().submitRemakeGeneration(opts);
          if (ok) opts?.onRetrySubmitted?.();
        });
        return false;
      }

      useAuthStore.setState({
        rawQuota: Math.max(0, auth.rawQuota - needed * 50_000),
        credits: Math.max(0, Math.round((auth.credits - needed) * 100) / 100),
      });

      const sceneAsset =
        state.styleOverrides.scene === CUSTOM_STYLE_OVERRIDE_ID
          ? state.styleCustomImages.scene?.uri
          : state.styleOverrides.scene !== FOLLOW_STYLE_OVERRIDE_ID
            ? STYLE_PRESETS.scene.find((x) => x.id === state.styleOverrides.scene)?.asset
            : undefined;
      const outfitAsset =
        state.styleOverrides.outfit === CUSTOM_STYLE_OVERRIDE_ID
          ? state.styleCustomImages.outfit?.uri
          : state.styleOverrides.outfit !== FOLLOW_STYLE_OVERRIDE_ID
            ? STYLE_PRESETS.outfit.find((x) => x.id === state.styleOverrides.outfit)?.asset
            : undefined;
      const cover =
        sceneAsset ??
        outfitAsset ??
        state.refVideo.cover ??
        state.remakeCustomImages[0]?.uri ??
        activeIdentity.previewAsset;
      const mockPrompt = compileRemakePrompt(
        state.styleOverrides,
        presetLabels,
        refPlan,
        state.remakeCustomPrompt,
      );

      const taskId = createIdempotentRequestId('vid', makeHexToken());
      const cleanTitle = state.refVideo.fileName.replace(/\.[^.]+$/, '') || activeIdentity.name;
      const newTask: InfluencerTask = {
        task_id: taskId,
        kind: 'video',
        status: 'running',
        progress: 25,
        title: cleanTitle,
        mode: resolvedMode,
        duration_sec: billableDuration,
        credits: needed,
        image_uri: cover,
        input: {
          mode: resolvedMode,
          resolution: targetResolution,
          duration_sec: billableDuration,
          ...(mockPrompt ? { prompt: mockPrompt } : {}),
        },
        params: [activeIdentity.name, '深度动捕', targetResolution, `${billableDuration} 秒`],
      };

      bumpSyncTasksEpoch();
      set({
        works: prependTaskToWorks(get().works, newTask),
        worksFilter: 'all',
      });
      useToastStore.getState().show('已加入深度复刻队列', 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 38);
        const done = nextProg >= 100;
        set({
          works: get().works.map((w) =>
            w.task_id === taskId
              ? {
                  ...w,
                  progress: nextProg,
                  status: done ? 'succeeded' : w.status,
                }
              : w,
          ),
        });
        if (done) {
          useToastStore.getState().show(`「${newTask.title}」已生成完成`, 'success');
        } else {
          setTimeout(tick, 900);
        }
      };
      setTimeout(tick, 900);
      return true;
    }

    // Live Gateway Mode
    const activeToken = auth.token;
    const startScope = getCurrentStorageScope();
    if (!activeToken) {
      auth.openLoginGate('generate');
      return false;
    }

    if (state.refVideo.uri.startsWith('mock://')) {
      useToastStore.getState().show('Live 模式请选取在线模板或相册参考视频', 'error');
      return false;
    }

    if (!refPlan.some((item) => item.kind === 'identity' && (item.localUri || item.remoteUrl))) {
      useToastStore.getState().show('请先导入或创建出镜形象', 'error');
      return false;
    }

    const snapshotIdentity = activeIdentity;
    const snapshotRefVideo = state.refVideo;
    const snapshotOverrides = { ...state.styleOverrides };
    const snapshotPresetLabels = { ...presetLabels };
    const snapshotCustomPrompt = state.remakeCustomPrompt;
    const snapshotRefPlan = refPlan;
    const snapshotSourceImportId = snapshotRefVideo.sourceImportId;
    const snapshotRecTraceId = snapshotRefVideo.recTraceId?.trim() || undefined;

    const cleanTitle =
      snapshotRefVideo.fileName.replace(/\.[^.]+$/, '') || snapshotIdentity.name;
    const localCover =
      snapshotRefVideo.cover ?? state.remakeCustomImages[0]?.uri ?? snapshotIdentity.previewAsset;
    const requestId = createIdempotentRequestId('vid', makeHexToken());

    const isUploadsReady = (scope: IdentityStorageScope | null): boolean => {
      const imagesReady = snapshotRefPlan.every((planItem) => {
        if (planItem.remoteUrl && planItem.remoteUrl.startsWith('http')) return true;
        if (!planItem.localUri) return true;
        const key = buildScopedLocalUploadCacheKey(scope, planItem.localUri);
        return Boolean(key && localImageUploadCache.peekResolved(key));
      });
      return imagesReady && isRefVideoReadyWithoutUpload(snapshotRefVideo, scope);
    };

    const optimisticTask = buildOptimisticTask({
      requestId,
      kind: 'video',
      title: cleanTitle,
      ...(localCover !== undefined ? { imageUri: localCover } : {}),
      mode: resolvedMode,
      durationSec: billableDuration,
      credits: needed,
      initialPhase: isUploadsReady(startScope) ? 'creating' : 'uploading',
      input: {
        mode: resolvedMode,
        resolution: targetResolution,
        duration_sec: billableDuration,
      },
      params: [
        snapshotIdentity.name,
        '深度动捕',
        targetResolution,
        `${billableDuration} 秒`,
      ],
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'video',
        scope: startScope,
        quotedCredits: needed,
        fallbackErrorMessage: '提交失败，请重试',
        isUploadsReady,
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          type ResolvedPlanEntry = {
            planItem: MotionImageRefPlanItem;
            resolvedUrl?: string;
            identityCacheUpdate?: { slot: ShotSlotId; url: string };
            styleCustomCacheUpdate?: { dim: StyleDimensionId; localUri: string; url: string };
            customRefCacheUpdate?: { customId?: string; localUri: string; url: string };
          };

          const resolveImagesPromise = runWithConcurrencyLimit(
            snapshotRefPlan,
            DEFAULT_UPLOAD_CONCURRENCY,
            async (planItem): Promise<ResolvedPlanEntry> => {
              let resolvedUrl = planItem.remoteUrl;
              let identityCacheUpdate: ResolvedPlanEntry['identityCacheUpdate'];
              let styleCustomCacheUpdate: ResolvedPlanEntry['styleCustomCacheUpdate'];
              let customRefCacheUpdate: ResolvedPlanEntry['customRefCacheUpdate'];

              if (!resolvedUrl && planItem.localUri) {
                const uploadedUrl = await uploadLocalOrAssetImageToGateway({
                  token,
                  source: planItem.localUri,
                  tag: planItem.fileName,
                  knownMeta: {
                    bytes: planItem.bytes,
                    mimeType: planItem.mimeType,
                  },
                  scope,
                });
                if (!uploadedUrl) {
                  throw new GatewayError('参考图片上传失败，请重新选择图片');
                }
                resolvedUrl = uploadedUrl;

                if (planItem.kind === 'identity' && planItem.slot) {
                  identityCacheUpdate = { slot: planItem.slot, url: resolvedUrl };
                } else if (planItem.kind === 'style' && planItem.dim) {
                  styleCustomCacheUpdate = {
                    dim: planItem.dim,
                    localUri: planItem.localUri,
                    url: resolvedUrl,
                  };
                } else if (planItem.kind === 'custom' && !planItem.dim) {
                  customRefCacheUpdate = {
                    customId: planItem.customId,
                    localUri: planItem.localUri,
                    url: resolvedUrl,
                  };
                }
              }

              return {
                planItem,
                resolvedUrl,
                identityCacheUpdate,
                styleCustomCacheUpdate,
                customRefCacheUpdate,
              };
            },
          );

          const resolveVideoPromise = resolveAndUploadRefVideoToGateway({
            token,
            refVideo: snapshotRefVideo,
            scope,
          });

          const [resolvedEntries, resolvedVideo] = await Promise.all([
            resolveImagesPromise,
            resolveVideoPromise,
          ]);

          if (!isJobActive()) {
            return { created: null };
          }

          const uploadedImgs: string[] = [];
          const uploadedRefs: { item: MotionImageRefPlanItem; imageIndex: number }[] = [];
          const cachedRemoteShots: Partial<Record<ShotSlotId, string>> = {
            ...(snapshotIdentity.remoteShots ?? {}),
          };
          let updatedIdentityCache = false;
          const pendingStyleCacheUpdates: {
            dim: StyleDimensionId;
            localUri: string;
            url: string;
          }[] = [];
          const pendingCustomRefCacheUpdates: {
            customId?: string;
            localUri: string;
            url: string;
          }[] = [];

          for (const entry of resolvedEntries) {
            if (entry.identityCacheUpdate) {
              cachedRemoteShots[entry.identityCacheUpdate.slot] = entry.identityCacheUpdate.url;
              updatedIdentityCache = true;
            }
            if (entry.styleCustomCacheUpdate) {
              pendingStyleCacheUpdates.push(entry.styleCustomCacheUpdate);
            }
            if (entry.customRefCacheUpdate) {
              pendingCustomRefCacheUpdates.push(entry.customRefCacheUpdate);
            }
            if (entry.resolvedUrl) {
              let index = uploadedImgs.indexOf(entry.resolvedUrl);
              if (index < 0) index = uploadedImgs.push(entry.resolvedUrl) - 1;
              uploadedRefs.push({ item: entry.planItem, imageIndex: index + 1 });
            }
          }

          if (updatedIdentityCache && isJobActive()) {
            const persistScope = getCurrentStorageScope();
            const identitiesNow = get().identities;
            const targetIdentity = identitiesNow.find((x) => x.id === snapshotIdentity.id);
            if (targetIdentity) {
              const mergedShots = { ...(targetIdentity.remoteShots ?? {}), ...cachedRemoteShots };
              const nextIdentities = identitiesNow.map((x) =>
                x.id === snapshotIdentity.id ? { ...x, remoteShots: mergedShots } : x,
              );
              set({ identities: nextIdentities });
              if (persistScope) {
                void savePersistedIdentities(persistScope, nextIdentities, get().defaultIdentityId);
              }
            }
          }

          if (pendingStyleCacheUpdates.length > 0 && isJobActive()) {
            const currentStyleImages = get().styleCustomImages;
            let styleUpdated = false;
            const nextStyleCustomImages: StyleCustomImages = { ...currentStyleImages };
            for (const { dim, localUri, url } of pendingStyleCacheUpdates) {
              const existingCustom = nextStyleCustomImages[dim];
              if (existingCustom && existingCustom.uri === localUri && !existingCustom.remoteUrl) {
                nextStyleCustomImages[dim] = {
                  ...existingCustom,
                  remoteUrl: url,
                };
                styleUpdated = true;
              }
            }
            if (styleUpdated) {
              set({ styleCustomImages: nextStyleCustomImages });
            }
          }

          if (pendingCustomRefCacheUpdates.length > 0 && isJobActive()) {
            let changedCustomRefs = false;
            const nextCustomRefs = get().remakeCustomImages.map((img) => {
              const hit = pendingCustomRefCacheUpdates.find(
                (u) => (u.customId ? u.customId === img.id : true) && u.localUri === img.uri,
              );
              if (!hit || img.remoteUrl === hit.url) return img;
              changedCustomRefs = true;
              return { ...img, remoteUrl: hit.url };
            });
            if (changedCustomRefs) {
              set({ remakeCustomImages: nextCustomRefs });
            }
          }
          const latestRef = get().refVideo;
          if (
            latestRef &&
            latestRef.uri === snapshotRefVideo.uri &&
            !latestRef.uploadedGatewayUrl
          ) {
            set({
              refVideo: {
                ...latestRef,
                uri: resolvedVideo.localUri,
                ...(resolvedVideo.bytes > 0 ? { bytes: resolvedVideo.bytes } : {}),
                mimeType: resolvedVideo.mimeType,
                uploadedGatewayUrl: resolvedVideo.fileUrl,
              },
            });
          }

          markCreating();

          const finalMotionPrompt = compileRemakePrompt(
            snapshotOverrides,
            snapshotPresetLabels,
            motionPromptReferences(uploadedRefs),
            snapshotCustomPrompt,
          );
          const videoCaps = get().gatewayCapabilities;
          const imageTags = buildMotionImageTags(
            uploadedRefs,
            uploadedImgs.length,
            videoCaps.videoMaxImageTagCharacters,
          );
          const sendImageTags =
            videoCaps.videoSupportsImageTags === true &&
            imageTags.length === uploadedImgs.length &&
            imageTags.length > 0;

          const liveSourceImportId =
            get().refVideo?.uri === snapshotRefVideo.uri
              ? get().refVideo?.sourceImportId
              : undefined;

          const created = await gatewayApi.createVideo(token, {
            request_id: reqId,
            mode: resolvedMode,
            image_urls: uploadedImgs,
            ...(sendImageTags ? { image_tags: imageTags } : {}),
            video_url: resolvedVideo.fileUrl,
            resolution: targetResolution,
            ...(finalMotionPrompt ? { prompt: finalMotionPrompt } : {}),
            ...buildSourceImportIdField(liveSourceImportId ?? snapshotSourceImportId),
            ...(snapshotRecTraceId ? { rec_trace_id: snapshotRecTraceId } : {}),
          });

          return {
            created,
            localMeta: {
              title: cleanTitle,
              cover: localCover,
            },
          };
        },
      },
      activeToken,
    );

    return true;
  },

  async extractVideoFromUrl(rawUrl, opts) {
    set({ extractError: null });
    const silent = opts?.silent ?? false;
    const classified = classifyExtractUrl(rawUrl);
    if (!classified.ok) {
      const neutralReason =
        classified.code === 'empty'
          ? '请输入视频链接'
          : classified.code === 'photo_post'
            ? '暂不支持图文内容，请输入视频链接'
            : '暂不支持该链接格式，请检查链接或从相册选取视频';
      set({ extractError: neutralReason });
      const rejectCode = mapClassifyErrorToTelemetryCode(classified.code);
      const cleanRejectedUrl = extractReportableRejectedUrl(rawUrl);
      if (rejectCode && cleanRejectedUrl) {
        void reportBlindSpotLinkImport({
          entry_point: 'client_rejected',
          url: cleanRejectedUrl,
          error_code: rejectCode,
        });
      }
      return { ok: false, reason: neutralReason };
    }

    const auth = useAuthStore.getState();

    if (classified.kind === 'direct') {
      const meta = RESEARCH_PLATFORM_META.direct;
      const info: ExtractedVideoInfo = {
        id: `direct_${Date.now()}`,
        url: classified.url,
        canonicalUrl: classified.url,
        platformKey: 'direct',
        platform: meta.label,
        title: meta.mockTitle,
        durationSec: null,
        coverAsset: EXTRACT_COVERS[classified.presetKey],
        streamUrl: classified.url,
        downloadUrl: classified.url,
        selectedQuality: 'default',
        variants: [
          {
            spec: 'default',
            streamUrl: classified.url,
            downloadUrl: classified.url,
          },
        ],
        warnings: [],
        cachedLocalUris: {},
        savedToAlbum: false,
        isMock: false,
      };
      set({ extractedVideo: info });
      const cleanDirectUrl = extractReportableRejectedUrl(classified.url);
      if (cleanDirectUrl) {
        void reportBlindSpotLinkImport({
          entry_point: 'direct_imported',
          url: cleanDirectUrl,
          platform: 'direct',
        }).then((importId) => {
          if (!importId) return;
          const currState = get();
          if (currState.extractedVideo?.id === info.id) {
            set({ extractedVideo: { ...currState.extractedVideo, importId } });
          }
          if (
            currState.refVideo?.sourceUrl === classified.url &&
            !currState.refVideo.sourceImportId
          ) {
            set({ refVideo: { ...currState.refVideo, sourceImportId: importId } });
          }
        });
      }
      if (!silent) {
        useToastStore.getState().show('已导入参考链接', 'success');
      }
      return { ok: true, info };
    }

    if (auth.dataMode === 'mock') {
      const meta = RESEARCH_PLATFORM_META[classified.platform];
      const info: ExtractedVideoInfo = {
        id: `mock_${classified.platform}_${Date.now()}`,
        url: classified.url,
        canonicalUrl: classified.url,
        platformKey: classified.platform,
        platform: meta.label,
        title: meta.mockTitle,
        durationSec: meta.mockDurationSec,
        width: 1080,
        height: 1920,
        codec: 'h264',
        coverAsset: EXTRACT_COVERS[classified.presetKey],
        selectedQuality: '1080p',
        variants: [
          {
            spec: '1080p',
            width: 1080,
            height: 1920,
            codec: 'h264',
            streamUrl: `mock://extracted-${classified.platform}-1080p.mp4`,
            downloadUrl: `mock://extracted-${classified.platform}-1080p.mp4`,
          },
          {
            spec: '720p',
            width: 720,
            height: 1280,
            codec: 'h264',
            streamUrl: `mock://extracted-${classified.platform}-720p.mp4`,
            downloadUrl: `mock://extracted-${classified.platform}-720p.mp4`,
          },
        ],
        warnings: [],
        cachedLocalUris: {},
        savedToAlbum: false,
        isMock: true,
      };
      set({ extractedVideo: info });
      if (!silent) {
        useToastStore.getState().show('已导入参考链接', 'success');
      }
      return { ok: true, info };
    }

    if (requiresLoginForAction(auth) || !auth.token) {
      auth.openLoginGate('generate');
      return { ok: false, reason: '' };
    }

    set({ extracting: true });
    try {
      const dto = await gatewayApi.extractResearchVideo(
        auth.token,
        {
          url: classified.url,
          quality: opts?.quality ?? 'highest',
        },
        buildLinkImportTelemetryHeaders({
          clientSurface: Platform.OS,
          appVersion: Constants.expoConfig?.version ?? '1.0.0',
        }),
      );
      const info = normalizeGatewayResearchVideo(
        dto,
        getApiBaseUrl(),
        classified.url,
        EXTRACT_COVERS[classified.presetKey],
      );
      set({ extractedVideo: info });
      void auth.refreshProfile();
      if (!silent) {
        useToastStore.getState().show('已导入参考链接', 'success');
      }
      return { ok: true, info };
    } catch (err) {
      if (isSessionExpiredError(err)) {
        set({ extractError: null });
        await auth.handleSessionExpired();
        return { ok: false, reason: '' };
      }
      if (err instanceof GatewayError && err.isInsufficientCredits) {
        auth.openPaywall(1, async () => {
          if (opts?.onRetryAfterPaywall) {
            await opts.onRetryAfterPaywall();
          } else if (silent) {
            await get().importReferenceLinkToRemake(rawUrl);
          } else {
            await get().extractVideoFromUrl(rawUrl, opts);
          }
        });
        return { ok: false, reason: '' };
      }
      const reason =
        err instanceof GatewayError
          ? formatResearchGatewayError(err)
          : err instanceof Error && err.message
            ? err.message
            : '链接导入失败，请稍后重试';
      set({ extractError: reason });
      if (!silent) {
        useToastStore.getState().show(reason, 'error');
      }
      return { ok: false, reason };
    } finally {
      set({ extracting: false });
    }
  },

  async importReferenceLinkToRemake(rawUrl) {
    const res = await get().extractVideoFromUrl(rawUrl, { silent: true });
    if (!res.ok) {
      return { ok: false, reason: res.reason };
    }
    const handoff = await get().handoffExtractedToRemake({ silent: true });
    set({ extractedVideo: null, extractError: null });
    if (!handoff.ok) {
      return { ok: false, reason: handoff.reason };
    }
    return { ok: true };
  },

  async importWorkFromLink(rawUrl) {
    const startScope = getCurrentStorageScope();
    const res = await get().extractVideoFromUrl(rawUrl, {
      silent: true,
      onRetryAfterPaywall: async () => {
        await get().importWorkFromLink(rawUrl);
      },
    });
    if (!res.ok) {
      set({ extractedVideo: null });
      return { ok: false, reason: res.reason };
    }

    const info = res.info;
    const auth = useAuthStore.getState();

    try {
      const taskId = `${LOCAL_WORK_TASK_PREFIX}${makeHexToken()}`;
      let task: InfluencerTask;

      if (info.isMock || (auth.dataMode === 'mock' && info.platformKey !== 'direct')) {
        const presetKey = RESEARCH_PLATFORM_META[info.platformKey].presetKey;
        task = buildLocalImportedWorkTask({
          taskId,
          mediaType: 'video',
          importSource: 'link',
          title: sanitizeImportedWorkTitle(info.title, 'link', 'video', info.platform),
          videoUri: `mock://local-import-${info.platformKey}-${taskId}.mp4`,
          imageUri: info.coverAsset,
          durationSec: info.durationSec ?? undefined,
          width: info.width ?? 1080,
          height: info.height ?? 1920,
          sourceUrl: info.canonicalUrl,
          sourcePlatform: info.platformKey,
          sourceImportId: info.importId,
          platformLabel: info.platform,
          mockCoverKey: presetKey,
        });
      } else {
        if (info.platformKey !== 'direct' && isResearchMediaExpired(info.expiresAt)) {
          return { ok: false, reason: '提取链接已过期，请重新提取' };
        }
        const targetUrl = info.downloadUrl || info.streamUrl;
        if (!targetUrl) {
          return { ok: false, reason: '视频资源地址不可用' };
        }
        const container: 'mp4' | 'mov' =
          info.platformKey === 'direct' && /\.mov(\?|#|$)/i.test(targetUrl) ? 'mov' : 'mp4';

        const cached = await downloadExtractedVideoToCache({
          downloadUrl: targetUrl,
          expiresAt: info.platformKey === 'direct' ? undefined : info.expiresAt,
          container,
          cacheKey: `${info.platformKey}-${info.id}`,
        });

        let persistedVideoUri = cached.localUri;
        try {
          persistedVideoUri = await persistLocalWorkMediaFile({
            taskId,
            sourceUri: cached.localUri,
            mediaType: 'video',
            mimeType: cached.mimeType,
            fileName: `${taskId}.${container}`,
          });
        } finally {
          if (cached.localUri !== persistedVideoUri) {
            cleanupTempLocalFile(cached.localUri);
          }
        }

        const persistedCoverUri = await downloadAndPersistLocalWorkCover({
          taskId,
          coverUrl: info.coverUrl,
          expiresAt: info.platformKey === 'direct' ? undefined : info.expiresAt,
        });

        const resolvedTitle =
          info.platformKey === 'direct'
            ? extractDirectVideoTitleFromUrl(info.canonicalUrl)
            : sanitizeImportedWorkTitle(info.title, 'link', 'video', info.platform);

        task = buildLocalImportedWorkTask({
          taskId,
          mediaType: 'video',
          importSource: 'link',
          title: resolvedTitle,
          videoUri: persistedVideoUri,
          imageUri: persistedCoverUri,
          durationSec: info.durationSec ?? undefined,
          width: info.width,
          height: info.height,
          bytes: cached.bytes > 0 ? cached.bytes : info.fileSizeBytes,
          mimeType: cached.mimeType,
          sourceUrl: info.canonicalUrl,
          sourcePlatform: info.platformKey,
          sourceImportId: info.importId,
          platformLabel: info.platform,
        });
      }

      if (getCurrentStorageScope() !== startScope) {
        deletePersistedLocalWorkFiles(task);
        return { ok: false, reason: '账号状态已切换，请重新导入' };
      }

      bumpSyncTasksEpoch();
      let nextLocalSnapshot: InfluencerTask[] = [];
      set((s) => {
        const nextLocal = [task, ...s.localWorks.filter((w) => w.task_id !== task.task_id)];
        nextLocalSnapshot = nextLocal;
        const nonLocal = s.works.filter((w) => !isLocalImportedTask(w) && !isOptimisticTask(w));
        return {
          localWorks: nextLocal,
          works: mergeWorksWithOptimisticTasks(s.optimisticTasks, nextLocal, nonLocal),
          worksFilter: resolveNextWorksFilterAfterImport(s.worksFilter, [task]),
        };
      });
      void savePersistedLocalWorks(startScope, nextLocalSnapshot);
      return { ok: true, task };
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error && err.message ? err.message : '链接导入失败，请稍后重试',
      };
    } finally {
      set({ extractedVideo: null, extractError: null });
    }
  },

  async importWorksFromAlbum(items) {
    if (items.length === 0) {
      return { ok: false, reason: '请先选择要导入的照片或视频' };
    }

    const startScope = getCurrentStorageScope();
    const baseNow = Date.now();
    const createdTasks: InfluencerTask[] = [];

    try {
      for (let idx = 0; idx < items.length; idx += 1) {
        const item = items[idx];
        const taskId = `${LOCAL_WORK_TASK_PREFIX}${makeHexToken()}`;
        const persistedUri = await persistLocalWorkMediaFile({
          taskId,
          sourceUri: item.uri,
          mediaType: item.mediaType,
          mimeType: item.mimeType,
          fileName: item.fileName,
        });

        const task = buildLocalImportedWorkTask({
          taskId,
          mediaType: item.mediaType,
          importSource: 'album',
          title: sanitizeImportedWorkTitle(item.fileName, 'album', item.mediaType),
          ...(item.mediaType === 'video'
            ? { videoUri: persistedUri, durationSec: item.durationSec }
            : { imageUri: persistedUri }),
          width: item.width,
          height: item.height,
          bytes: item.bytes > 0 ? item.bytes : undefined,
          mimeType: item.mimeType,
          createdAt: baseNow - idx,
        });
        createdTasks.push(task);
      }

      if (getCurrentStorageScope() !== startScope) {
        for (const task of createdTasks) {
          deletePersistedLocalWorkFiles(task);
        }
        return { ok: false, reason: '账号状态已切换，请重新导入' };
      }

      const createdIds = new Set(createdTasks.map((t) => t.task_id));
      bumpSyncTasksEpoch();
      let nextLocalSnapshot: InfluencerTask[] = [];
      set((s) => {
        const nextLocal = [
          ...createdTasks,
          ...s.localWorks.filter((w) => !createdIds.has(w.task_id)),
        ];
        nextLocalSnapshot = nextLocal;
        const nonLocal = s.works.filter((w) => !isLocalImportedTask(w) && !isOptimisticTask(w));
        return {
          localWorks: nextLocal,
          works: mergeWorksWithOptimisticTasks(s.optimisticTasks, nextLocal, nonLocal),
          worksFilter: resolveNextWorksFilterAfterImport(s.worksFilter, createdTasks),
        };
      });
      void savePersistedLocalWorks(startScope, nextLocalSnapshot);
      return { ok: true, tasks: createdTasks };
    } catch (err) {
      for (const task of createdTasks) {
        deletePersistedLocalWorkFiles(task);
      }
      return {
        ok: false,
        reason: err instanceof Error && err.message ? err.message : '相册导入失败，请重试',
      };
    }
  },

  selectExtractedVariant(spec) {
    const curr = get().extractedVideo;
    if (!curr) return;
    const next = applySelectedExtractedVariant(curr, spec);
    if (next === curr) return;
    set({ extractedVideo: next });
  },

  async ensureExtractedVideoCached() {
    const curr = get().extractedVideo;
    if (!curr) {
      throw new Error('请先导入视频链接');
    }
    if (curr.isMock) {
      throw new Error('演示模式暂无真实视频文件');
    }
    const spec = curr.selectedQuality || 'default';
    const existingUri = curr.cachedLocalUris?.[spec];
    const targetUrl = curr.downloadUrl || curr.streamUrl;
    if (!targetUrl) {
      throw new Error('视频资源地址不可用');
    }
    const container: 'mp4' | 'mov' =
      curr.platformKey === 'direct' && /\.mov(\?|#|$)/i.test(targetUrl) ? 'mov' : 'mp4';

    const cached = await downloadExtractedVideoToCache({
      downloadUrl: targetUrl,
      expiresAt: curr.platformKey === 'direct' ? undefined : curr.expiresAt,
      existingLocalUri: existingUri,
      container,
      cacheKey: `${curr.platformKey}-${curr.id}-${spec}`,
    });

    const latest = get().extractedVideo;
    if (latest && latest.id === curr.id) {
      set({
        extractedVideo: {
          ...latest,
          cachedLocalUris: {
            ...(latest.cachedLocalUris ?? {}),
            [spec]: cached.localUri,
          },
        },
      });
    }
    return cached;
  },

  async handoffExtractedToRemake(opts) {
    const curr = get().extractedVideo;
    const silent = opts?.silent ?? false;
    if (!curr) {
      return { ok: false, reason: '请先导入视频链接' };
    }
    const auth = useAuthStore.getState();
    const validation = validateExtractedVideoForRemake(curr, auth.dataMode);
    if (!validation.ok) {
      if (!silent) {
        useToastStore.getState().show(validation.reason, 'error');
      }
      return { ok: false, reason: validation.reason };
    }

    if (curr.isMock || auth.dataMode === 'mock') {
      get().prepareRemake({
        video: {
          uri: `mock://extracted-${curr.platformKey}-${curr.id}.mp4`,
          fileName: curr.title,
          container: 'mp4',
          durationSec: validation.effectiveDurationSec,
          rawDurationSec: curr.durationSec ?? validation.effectiveDurationSec,
          width: validation.effectiveWidth,
          height: validation.effectiveHeight,
          cover: curr.coverAsset,
          sourceUrl: curr.canonicalUrl,
          sourcePlatform: curr.platformKey,
          sourcePlatformLabel: curr.platform,
          sourceKind: 'mock',
        },
      });
      if (validation.needsTrimNotice) {
        useToastStore.getState().show('已截取前 30 秒参考片段', 'info');
      } else {
        useToastStore.getState().show('已导入参考视频', 'success');
      }
      return { ok: true };
    }

    try {
      const cached = await get().ensureExtractedVideoCached();
      const latestExtracted = get().extractedVideo;
      const resolvedImportId =
        latestExtracted?.id === curr.id
          ? (latestExtracted.importId ?? curr.importId)
          : curr.importId;
      const container: 'mp4' | 'mov' = cached.mimeType === 'video/quicktime' ? 'mov' : 'mp4';
      get().prepareRemake({
        video: {
          uri: cached.localUri,
          fileName: curr.title,
          container,
          codec: curr.codec,
          durationSec: validation.effectiveDurationSec,
          rawDurationSec: curr.durationSec ?? validation.effectiveDurationSec,
          width: validation.effectiveWidth,
          height: validation.effectiveHeight,
          bytes: cached.bytes,
          mimeType: cached.mimeType,
          cover: curr.coverUrl ?? curr.coverAsset,
          sourceUrl: curr.canonicalUrl,
          sourcePlatform: curr.platformKey,
          sourcePlatformLabel: curr.platform,
          downloadUrl: curr.downloadUrl,
          mediaExpiresAt: curr.expiresAt,
          sourceImportId: resolvedImportId,
          sourceKind: 'extract',
        },
      });
      useToastStore.getState().show('已导入参考视频', 'success');
      return { ok: true };
    } catch (err) {
      const reason = err instanceof Error ? err.message : '准备参考视频失败，请重试';
      if (!silent) {
        useToastStore.getState().show(reason, 'error');
      }
      return { ok: false, reason };
    }
  },

  markExtractedSaved(silent = false) {
    const curr = get().extractedVideo;
    if (!curr) return;
    set({ extractedVideo: { ...curr, savedToAlbum: true } });
    if (!silent) {
      useToastStore.getState().show('已保存至系统相册', 'success');
    }
  },

  clearExtractedVideo() {
    set({ extractedVideo: null, extractError: null });
  },

  clearExtractError() {
    set({ extractError: null });
  },

  setWorksFilter(worksFilter) {
    set({ worksFilter });
  },

  prepareUpscaleVideo(source) {
    set({ upscaleVideoSource: source ?? null });
  },

  setUpscaleVideoSource(upscaleVideoSource) {
    set({ upscaleVideoSource });
  },

  prepareUpscaleImage(source) {
    set({ upscaleImageSource: source ?? null });
  },

  setUpscaleImageSource(upscaleImageSource) {
    set({ upscaleImageSource });
  },

  async submitVideoUpscale(form, opts) {
    const state = get();
    const source = state.upscaleVideoSource;
    if (!source) {
      useToastStore.getState().show('请先添加需要提升画质的原片视频', 'error');
      return false;
    }

    const auth = useAuthStore.getState();
    const options =
      auth.dataMode === 'live'
        ? (state.gatewayCapabilities.videoUpscale ?? {
            ...DEFAULT_VIDEO_UPSCALE_OPTIONS,
            models: DEFAULT_VIDEO_UPSCALE_OPTIONS.models.map((m) => ({ ...m, available: false })),
          })
        : DEFAULT_VIDEO_UPSCALE_OPTIONS;
    const activeModel = resolveActiveVideoUpscaleModel(
      options.models,
      form.modelId,
      options.defaultModel,
    );

    const validationCompile = compileVideoUpscaleRequest({
      sourceTaskId: source.kind === 'task' ? source.taskId : undefined,
      videoUrl: source.kind === 'local' ? source.uri : undefined,
      model: activeModel,
      form,
    });
    if (!validationCompile.ok) {
      useToastStore.getState().show(validationCompile.message, 'error');
      return false;
    }

    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    if (auth.dataMode === 'mock') {
      const taskId = createIdempotentRequestId('up', makeHexToken());
      const rawTitle = source.kind === 'task' ? source.title : source.fileName;
      const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || '超清视频';
      const p = validationCompile.payload;
      const params = [
        getVideoUpscaleModelLabel(activeModel.id),
        p.resolution_limit ? `短边 ${p.resolution_limit}px` : p.resolution ? p.resolution.toUpperCase() : '',
        p.fps ? `${p.fps} fps` : '',
        p.scene ? VIDEO_UPSCALE_SCENE_LABELS[p.scene] ?? p.scene : '',
        p.enhance_style ? VIDEO_UPSCALE_STYLE_LABELS[p.enhance_style] ?? p.enhance_style : '',
      ].filter(Boolean);

      const newTask: InfluencerTask = {
        task_id: taskId,
        kind: 'video_upscale',
        status: 'running',
        progress: 25,
        title: cleanTitle,
        duration_sec: source.durationSec,
        image_uri: source.cover ?? (MEDIA_ASSETS.trendUrban as number),
        video_uri:
          source.kind === 'task' && source.videoUri
            ? source.videoUri
            : source.kind === 'local'
              ? source.uri
              : 'mock://upscale-result.mp4',
        params,
        input: { ...p },
      };

      bumpSyncTasksEpoch();
      set({
        works: prependTaskToWorks(get().works, newTask),
        worksFilter: 'all',
      });
      useToastStore.getState().show('已加入超清视频队列', 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 38);
        const done = nextProg >= 100;
        set({
          works: get().works.map((w) =>
            w.task_id === taskId
              ? { ...w, progress: nextProg, status: done ? 'succeeded' : w.status }
              : w,
          ),
        });
        if (done) {
          useToastStore.getState().show(`「${newTask.title}」画质提升完成`, 'success');
        } else {
          setTimeout(tick, 900);
        }
      };
      setTimeout(tick, 900);
      return true;
    }

    const activeToken = auth.token;
    if (!activeToken) {
      auth.openLoginGate('generate');
      return false;
    }

    if (state.gatewayCapabilities.creationEnabled === false) {
      useToastStore.getState().show('网关暂未开启移动端创建权限，请检查服务端配置', 'error');
      return false;
    }
    if (state.gatewayCapabilities.videoUpscaleAvailable === false || !activeModel.available) {
      useToastStore.getState().show('云端视频超清暂不可用', 'error');
      return false;
    }

    if (source.kind === 'local') {
      if (source.uri.startsWith('mock://')) {
        useToastStore.getState().show('Live 模式请选取真实视频文件', 'error');
        return false;
      }
      if (
        options.maxInputBytes > 0 &&
        typeof source.bytes === 'number' &&
        source.bytes > options.maxInputBytes
      ) {
        const mb = Math.max(1, Math.round(options.maxInputBytes / (1024 * 1024)));
        useToastStore.getState().show(`视频大小不能超过 ${mb} MB`, 'error');
        return false;
      }
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('up', makeHexToken());
    const rawTitle = source.kind === 'task' ? source.title : source.fileName;
    const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || '超清视频';
    const p = validationCompile.payload;
    const params = [
      getVideoUpscaleModelLabel(activeModel.id),
      p.resolution_limit ? `短边 ${p.resolution_limit}px` : p.resolution ? p.resolution.toUpperCase() : '',
      p.fps ? `${p.fps} fps` : '',
      p.scene ? VIDEO_UPSCALE_SCENE_LABELS[p.scene] ?? p.scene : '',
      p.enhance_style ? VIDEO_UPSCALE_STYLE_LABELS[p.enhance_style] ?? p.enhance_style : '',
    ].filter(Boolean);

    const isUploadsReady = (scope: IdentityStorageScope | null): boolean => {
      if (source.kind === 'task') return true;
      if (source.uploadedGatewayUrl || isOwnedGatewayReferenceUrl(source.uri, getApiBaseUrl())) {
        return true;
      }
      const key = buildScopedVideoSourceCacheKey(scope, source.uri);
      return Boolean(key && localVideoUploadCache.peekResolved(key));
    };

    const optimisticTask = buildOptimisticTask({
      requestId,
      kind: 'video_upscale',
      title: cleanTitle,
      ...(source.cover !== undefined ? { imageUri: source.cover } : {}),
      ...(source.durationSec !== undefined ? { durationSec: source.durationSec } : {}),
      initialPhase: isUploadsReady(startScope) ? 'creating' : 'uploading',
      input: { ...p },
      params,
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'video_upscale',
        scope: startScope,
        quotedCredits: 0,
        fallbackErrorMessage: '提交失败，请重试',
        isUploadsReady,
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          let sourceTaskId: string | undefined;
          let videoUrl: string | undefined;

          if (source.kind === 'task') {
            sourceTaskId = source.taskId;
          } else {
            videoUrl = source.uploadedGatewayUrl;
            if (!videoUrl) {
              const uploaded = await uploadLocalVideoToGateway({
                token,
                uri: source.uri,
                fileName: source.fileName,
                container: source.container,
                knownBytes: source.bytes,
                knownMime: source.mimeType,
                maxBytes: options.maxInputBytes,
                scope,
              });
              videoUrl = uploaded.fileUrl;

              if (isJobActive()) {
                const latestSource = get().upscaleVideoSource;
                if (
                  latestSource?.kind === 'local' &&
                  latestSource.uri === source.uri &&
                  !latestSource.uploadedGatewayUrl
                ) {
                  set({
                    upscaleVideoSource: {
                      ...latestSource,
                      ...(uploaded.bytes > 0 ? { bytes: uploaded.bytes } : {}),
                      mimeType: uploaded.mimeType,
                      uploadedGatewayUrl: videoUrl,
                    },
                  });
                }
              }
            }
          }

          if (!isJobActive()) {
            return { created: null };
          }

          const compiled = compileVideoUpscaleRequest({
            sourceTaskId,
            videoUrl,
            model: activeModel,
            form,
          });
          if (!compiled.ok) {
            throw new GatewayError(compiled.message);
          }

          markCreating();

          const created = await gatewayApi.createUpscale(token, {
            request_id: reqId,
            ...compiled.payload,
          });

          return {
            created,
            localMeta: {
              title: cleanTitle,
              cover: source.cover,
            },
          };
        },
      },
      activeToken,
    );

    return true;
  },

  async submitImageUpscale(form, opts) {
    const state = get();
    const source = state.upscaleImageSource;
    if (!source || (source.kind === 'local' && source.items.length === 0)) {
      useToastStore.getState().show('请先添加需要提升画质的原图', 'error');
      return false;
    }

    const auth = useAuthStore.getState();
    const options =
      auth.dataMode === 'live'
        ? (state.gatewayCapabilities.imageUpscale ?? {
            ...DEFAULT_IMAGE_UPSCALE_OPTIONS,
            models: DEFAULT_IMAGE_UPSCALE_OPTIONS.models.map((m) => ({ ...m, available: false })),
          })
        : DEFAULT_IMAGE_UPSCALE_OPTIONS;
    const activeModel = resolveActiveImageUpscaleModel(
      options.models,
      form.modelId,
      options.defaultModel,
    );

    const validationCompile = compileImageUpscaleRequest({
      sourceTaskId: source.kind === 'task' ? source.taskId : undefined,
      imageUrls:
        source.kind === 'local'
          ? source.items.map((item) =>
              typeof item.uri === 'string' ? item.uri : `mock://asset-${item.id}.png`,
            )
          : undefined,
      model: activeModel,
      form,
    });
    if (!validationCompile.ok) {
      useToastStore.getState().show(validationCompile.message, 'error');
      return false;
    }

    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    if (auth.dataMode === 'mock') {
      const taskId = createIdempotentRequestId('up', makeHexToken());
      const rawTitle =
        source.kind === 'task'
          ? source.title
          : source.items.length > 1
            ? `批量超清 ${source.items.length} 张`
            : source.items[0].fileName;
      const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || '超清图片';
      const p = validationCompile.payload;
      const params = [
        getImageUpscaleModelLabel(activeModel.id),
        activeModel.id === 'volc-image-upscale' ? '2 倍' : p.resolution || '',
        p.output_format ? p.output_format.toUpperCase() : '',
      ].filter(Boolean);

      const newTask: InfluencerTask = {
        task_id: taskId,
        kind: 'image_upscale',
        status: 'running',
        progress: 25,
        title: cleanTitle,
        image_uri:
          source.kind === 'task'
            ? source.imageUri
            : source.items[0].uri,
        params,
        input: { ...p },
      };

      bumpSyncTasksEpoch();
      set({
        works: prependTaskToWorks(get().works, newTask),
        worksFilter: 'all',
      });
      useToastStore.getState().show('已加入超清图片队列', 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 38);
        const done = nextProg >= 100;
        set({
          works: get().works.map((w) =>
            w.task_id === taskId
              ? { ...w, progress: nextProg, status: done ? 'succeeded' : w.status }
              : w,
          ),
        });
        if (done) {
          useToastStore.getState().show(`「${newTask.title}」画质提升完成`, 'success');
        } else {
          setTimeout(tick, 900);
        }
      };
      setTimeout(tick, 900);
      return true;
    }

    const activeToken = auth.token;
    if (!activeToken) {
      auth.openLoginGate('generate');
      return false;
    }

    if (state.gatewayCapabilities.creationEnabled === false) {
      useToastStore.getState().show('网关暂未开启移动端创建权限，请检查服务端配置', 'error');
      return false;
    }
    if (state.gatewayCapabilities.imageUpscaleAvailable === false || !activeModel.available) {
      useToastStore.getState().show('云端暂未开启图片超清', 'error');
      return false;
    }

    if (source.kind === 'local') {
      for (const item of source.items) {
        if (typeof item.uri === 'string' && item.uri.startsWith('mock://')) {
          useToastStore.getState().show('Live 模式请选取真实图片文件', 'error');
          return false;
        }
        if (
          !item.remoteUrl &&
          !(typeof item.uri === 'string' && item.uri.startsWith('http')) &&
          typeof item.uri !== 'string'
        ) {
          useToastStore.getState().show('Live 模式请从相册或云端作品选择图片', 'error');
          return false;
        }
        if (!item.remoteUrl && !(typeof item.uri === 'string' && item.uri.startsWith('http'))) {
          const preCheck = validateUpscaleImageCandidate(
            {
              fileNameOrUri: item.fileName || String(item.uri),
              mimeType: item.mimeType,
              bytes: item.bytes && item.bytes > 0 ? item.bytes : undefined,
              width: item.width,
              height: item.height,
            },
            activeModel,
          );
          if (!preCheck.ok) {
            useToastStore.getState().show(preCheck.reason, 'error');
            return false;
          }
        }
      }
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('up', makeHexToken());
    const rawTitle =
      source.kind === 'task'
        ? source.title
        : source.items.length > 1
          ? `批量超清 ${source.items.length} 张`
          : source.items[0].fileName;
    const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || '超清图片';
    const coverUri = source.kind === 'task' ? source.imageUri : source.items[0].uri;
    const p = validationCompile.payload;
    const params = [
      getImageUpscaleModelLabel(activeModel.id),
      activeModel.id === 'volc-image-upscale' ? '2 倍' : p.resolution || '',
      p.output_format ? p.output_format.toUpperCase() : '',
    ].filter(Boolean);

    const isUploadsReady = (scope: IdentityStorageScope | null): boolean => {
      if (source.kind === 'task') return true;
      return source.items.every((item) => {
        if (item.remoteUrl) return true;
        if (typeof item.uri === 'string' && item.uri.startsWith('http')) return true;
        const key = buildScopedLocalUploadCacheKey(scope, item.uri);
        return Boolean(key && localImageUploadCache.peekResolved(key));
      });
    };

    const optimisticTask = buildOptimisticTask({
      requestId,
      kind: 'image_upscale',
      title: cleanTitle,
      imageUri: coverUri,
      initialPhase: isUploadsReady(startScope) ? 'creating' : 'uploading',
      input: { ...p },
      params,
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'image_upscale',
        scope: startScope,
        quotedCredits: 0,
        fallbackErrorMessage: '提交失败，请重试',
        isUploadsReady,
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          let sourceTaskId: string | undefined;
          let uploadedUrls: string[] | undefined;

          if (source.kind === 'task') {
            sourceTaskId = source.taskId;
          } else {
            const uploadBatchStamp = Date.now();
            const uploadedEntries = await runWithConcurrencyLimit(
              source.items,
              DEFAULT_UPLOAD_CONCURRENCY,
              async (item, index) => {
                const url = await uploadUpscaleLocalImageToGateway({
                  token,
                  item,
                  activeModel,
                  tag: `upscale-img-${uploadBatchStamp}-${index}`,
                  scope,
                });
                return { uri: item.uri, url };
              },
            );
            uploadedUrls = uploadedEntries.map((entry) => entry.url);

            if (isJobActive()) {
              const latestSource = get().upscaleImageSource;
              if (latestSource?.kind === 'local') {
                const urlByUri = new Map(uploadedEntries.map((e) => [e.uri, e.url]));
                let changed = false;
                const nextItems = latestSource.items.map((item) => {
                  const nextUrl = urlByUri.get(item.uri);
                  if (nextUrl && !item.remoteUrl) {
                    changed = true;
                    return { ...item, remoteUrl: nextUrl };
                  }
                  return item;
                });
                if (changed) {
                  set({
                    upscaleImageSource: {
                      kind: 'local',
                      items: nextItems,
                    },
                  });
                }
              }
            }
          }

          if (!isJobActive()) {
            return { created: null };
          }

          const compiled = compileImageUpscaleRequest({
            sourceTaskId,
            imageUrls: uploadedUrls,
            model: activeModel,
            form,
          });
          if (!compiled.ok) {
            throw new GatewayError(compiled.message);
          }

          markCreating();

          const created = await gatewayApi.createUpscale(token, {
            request_id: reqId,
            ...compiled.payload,
          });

          return {
            created,
            localMeta: {
              title: cleanTitle,
              cover: coverUri,
            },
          };
        },
      },
      activeToken,
    );

    return true;
  },

  async generateMultiViewForTask(taskId, opts) {
    const existingTarget = get().works.find((w) => w.task_id === taskId);
    const hasPendingOptimisticChild = Array.from(optimisticSubmissionJobs.values()).some(
      (job) => job.parentTaskId === taskId,
    );
    if (
      generatingMultiViewTaskIds.has(taskId) ||
      hasPendingOptimisticChild ||
      existingTarget?.multiview_status === 'running'
    ) {
      return { status: 'failed' };
    }
    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      if (!opts?.deferGate) {
        auth.openLoginGate('generate');
      }
      return { status: 'login_required', reason: 'generate' };
    }

    const pricing = get().pricingConfig;
    const lockCredits = Math.round(
      quoteCharacterCredits(pricing.characterUnitPriceUsd, pricing.groupRatio)?.credits ??
        LOCK_360_CREDITS_FALLBACK,
    );

    if (auth.dataMode === 'mock') {
      if (auth.credits < lockCredits) {
        if (!opts?.deferGate) {
          auth.openPaywall(lockCredits, async () => {
            await get().generateMultiViewForTask(taskId);
          });
        }
        return { status: 'paywall_required', requiredCredits: lockCredits };
      }
      useAuthStore.setState({
        credits: auth.credits - lockCredits,
        rawQuota: Math.max(0, auth.rawQuota - lockCredits * 50_000),
      });
      set({
        works: get().works.map((w) =>
          w.task_id === taskId ? { ...w, multiview_status: 'running' } : w,
        ),
        worksFilter: 'all',
      });
      useToastStore.getState().show('360° 定妆图已加入队列', 'success');
      setTimeout(() => {
        set({
          works: get().works.map((w) =>
            w.task_id === taskId
              ? {
                  ...w,
                  multiview_status: 'succeeded',
                  multiview_uri: MEDIA_ASSETS.starmiroMultiview360 as number,
                }
              : w,
          ),
        });
        useToastStore.getState().show('360° 定妆图生成完成', 'success');
      }, 1500);
      return { status: 'submitted' };
    }

    if (!auth.token) {
      if (!opts?.deferGate) {
        auth.openLoginGate('generate');
      }
      return { status: 'login_required', reason: 'generate' };
    }
    if (get().gatewayCapabilities.creationEnabled === false) {
      useToastStore.getState().show('网关暂未开启移动端创建权限，请检查服务端配置', 'error');
      return { status: 'failed' };
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('mv', makeHexToken());
    const mvTitle = `${existingTarget?.title || '专属形象'} 360°`;
    const mvCover = existingTarget?.image_uri;
    const prevParentStatus = existingTarget?.multiview_status ?? 'none';

    const optimisticTask = buildOptimisticTask({
      requestId,
      kind: 'multiview',
      title: mvTitle,
      ...(mvCover !== undefined ? { imageUri: mvCover } : {}),
      parentTaskId: taskId,
      initialPhase: 'creating',
    });

    dispatchOptimisticJob(
      optimisticTask,
      {
        taskId: optimisticTask.task_id,
        requestId,
        kind: 'multiview',
        scope: startScope,
        quotedCredits: lockCredits,
        parentTaskId: taskId,
        fallbackErrorMessage: '生成失败',
        isUploadsReady: () => true,
        onRetryStart: (s) => {
          generatingMultiViewTaskIds.add(taskId);
          return {
            works: s.works.map((w) =>
              w.task_id === taskId ? { ...w, multiview_status: 'running' as const } : w,
            ),
          };
        },
        onRollback: (s) => {
          generatingMultiViewTaskIds.delete(taskId);
          return {
            works: s.works.map((w) =>
              w.task_id === taskId ? { ...w, multiview_status: prevParentStatus } : w,
            ),
          };
        },
        execute: async ({ token, requestId: reqId }) => {
          try {
            const created = await gatewayApi.createMultiView(token, taskId, reqId);
            return {
              created,
              localMeta: {
                title: mvTitle,
                cover: mvCover,
              },
            };
          } finally {
            generatingMultiViewTaskIds.delete(taskId);
          }
        },
      },
      auth.token,
    );

    return { status: 'submitted' };
  },

  deleteWork(taskId) {
    if (isOptimisticTaskId(taskId) || get().optimisticTasks.some((w) => w.task_id === taskId)) {
      const job = optimisticSubmissionJobs.get(taskId);
      optimisticSubmissionJobs.delete(taskId);
      applyOptimisticStatePatch(taskId, {
        remove: true,
        extraTransform: job?.onRollback,
      });
      useToastStore.getState().show('已删除作品', 'success');
      return;
    }
    const target = get().works.find((w) => w.task_id === taskId);
    if (target?.multiview_status === 'running') {
      useToastStore.getState().show('定妆图生成中，完成后再删除', 'error');
      return;
    }
    bumpSyncTasksEpoch();
    if (target && isLocalImportedTask(target)) {
      const scope = getCurrentStorageScope();
      const nextLocalWorks = get().localWorks.filter((w) => w.task_id !== taskId);
      const nextWorks = get().works.filter((w) => w.task_id !== taskId);
      set({ localWorks: nextLocalWorks, works: nextWorks });
      deletePersistedLocalWorkFiles(target);
      void savePersistedLocalWorks(scope, nextLocalWorks);
      useToastStore.getState().show('已删除作品', 'success');
      return;
    }
    rawLiveTaskPages = rawLiveTaskPages.map((page) => page.filter((w) => w.task_id !== taskId));
    const nextWorks = get().works.filter((w) => w.task_id !== taskId);
    if (useAuthStore.getState().dataMode === 'live') {
      const scope = getCurrentStorageScope();
      const nextHiddenIds = addHiddenWorkId(get().hiddenWorkIds, taskId);
      const prevEntries = get().workMediaCacheEntries;
      const targetEntry = prevEntries[taskId];
      let nextEntries = prevEntries;
      if (targetEntry) {
        const { [taskId]: _removed, ...restEntries } = prevEntries;
        nextEntries = restEntries;
        if (isLiveAccountScope(scope)) {
          const removedRecords = [
            targetEntry.video,
            targetEntry.image,
            targetEntry.multiview,
          ].filter((r): r is NonNullable<typeof r> => Boolean(r));
          deleteCachedWorkFiles(scope, removedRecords);
        }
      }
      pendingWorkCacheQueue = pendingWorkCacheQueue.filter((j) => j.taskId !== taskId);
      set({
        works: nextWorks,
        hiddenWorkIds: nextHiddenIds,
        ...(nextEntries !== prevEntries ? { workMediaCacheEntries: nextEntries } : {}),
      });
      void saveHiddenWorkIds(scope, nextHiddenIds);
      if (isLiveAccountScope(scope)) {
        lastPersistedSnapshotKey = buildSnapshotSignature(nextWorks);
        void saveWorkMediaCacheManifest(scope, {
          version: 1,
          entries: nextEntries,
          cachedTasks: nextWorks,
        });
      }
    } else {
      set({ works: nextWorks });
    }
    useToastStore.getState().show('已删除作品', 'success');
  },

  touchWorkMediaCache(taskId) {
    protectedPreviewTaskId = taskId;
    const task = get().works.find((w) => w.task_id === taskId);
    if (!task || isLocalImportedTask(task) || task.status !== 'succeeded') {
      return;
    }
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) {
      return;
    }
    clearWorkCacheFailureCooldown(scope, taskId);

    const prevEntries = get().workMediaCacheEntries;
    const existing = prevEntries[taskId];
    if (existing) {
      const now = Date.now();
      const touched: WorkMediaCacheEntry = {
        ...(existing.video ? { video: { ...existing.video, lastAccessedAt: now } } : {}),
        ...(existing.image ? { image: { ...existing.image, lastAccessedAt: now } } : {}),
        ...(existing.multiview
          ? { multiview: { ...existing.multiview, lastAccessedAt: now } }
          : {}),
      };
      const nextEntries = {
        ...prevEntries,
        [taskId]: touched,
      };
      set({ workMediaCacheEntries: nextEntries });
      void saveWorkMediaCacheManifest(scope, {
        version: 1,
        entries: nextEntries,
        cachedTasks: get().works,
      });
    }

    const auth = useAuthStore.getState();
    if (auth.dataMode === 'live' && auth.token) {
      enqueueAutoCacheWorks(scope, auth.token, [task], {
        priorityTaskIds: new Set([taskId]),
        bypassCooldown: true,
      });
    }
  },

  invalidateWorkMediaCache(taskId, slot) {
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) {
      return;
    }
    clearWorkCacheFailureCooldown(scope, taskId);

    const prevEntries = get().workMediaCacheEntries;
    const existing = prevEntries[taskId];
    const removed = existing?.[slot];
    let nextEntries = prevEntries;

    if (existing && removed) {
      deleteCachedWorkFiles(scope, [removed]);
      const remaining: WorkMediaCacheEntry = { ...existing };
      delete remaining[slot];
      if (!remaining.video && !remaining.image && !remaining.multiview) {
        const { [taskId]: _drop, ...rest } = prevEntries;
        nextEntries = rest;
      } else {
        nextEntries = {
          ...prevEntries,
          [taskId]: remaining,
        };
      }
    }

    const nextWorks = attachCachedMediaToTasks(get().works, nextEntries);
    const worksChanged = !areTaskListsEqual(get().works, nextWorks);
    set({
      ...(nextEntries !== prevEntries ? { workMediaCacheEntries: nextEntries } : {}),
      ...(worksChanged ? { works: nextWorks } : {}),
    });

    lastPersistedSnapshotKey = buildSnapshotSignature(nextWorks);
    void saveWorkMediaCacheManifest(scope, {
      version: 1,
      entries: nextEntries,
      cachedTasks: nextWorks,
    });

    const targetTask = nextWorks.find((w) => w.task_id === taskId);
    const auth = useAuthStore.getState();
    if (targetTask && auth.dataMode === 'live' && auth.token) {
      enqueueAutoCacheWorks(scope, auth.token, [targetTask], {
        priorityTaskIds: new Set([taskId]),
        bypassCooldown: true,
      });
    }
  },

  async syncLiveTasks(opts) {
    const auth = useAuthStore.getState();
    const initialScope = getCurrentStorageScope();
    if (auth.dataMode !== 'live' || !auth.token || !isLiveAccountScope(initialScope)) return;

    if (syncLiveTasksInFlight) {
      await syncLiveTasksInFlight;
      if (!opts?.fresh) {
        return;
      }
      const latestAuth = useAuthStore.getState();
      if (
        latestAuth.dataMode !== 'live' ||
        !latestAuth.token ||
        !isLiveAccountScope(getCurrentStorageScope())
      ) {
        return;
      }
    }

    const epoch = syncLiveTasksEpoch;
    const latestAuth = useAuthStore.getState();
    const activeToken = latestAuth.token;
    const startScope = getCurrentStorageScope();
    if (latestAuth.dataMode !== 'live' || !activeToken || !isLiveAccountScope(startScope)) {
      return;
    }

    const applyRawTaskPages = (
      activeTok: string,
      prevActiveIds: Set<string>,
      hadActiveBefore: boolean,
      extraUpdates: Partial<WorkbenchState>,
    ) => {
      const metaMap = get().localVideoMetaByTaskId;
      const mergedRawItems = flattenUniqueTaskPages(rawLiveTaskPages);
      const rawNormalized = filterVisibleWorkTasks(mergedRawItems.map(normalizeGatewayTask));
      const withMultiview = hydrateMultiviewTasks(rawNormalized);
      const visibleTasks = filterHiddenTasks(withMultiview, get().hiddenWorkIds);
      const normalized = attachCachedMediaToTasks(
        mergeLocalVideoTaskMetadata(visibleTasks, metaMap),
        get().workMediaCacheEntries,
      );

      const prevIdentities = get().identities;
      const moduleSubTaskIds = collectModuleSubTaskIds(prevIdentities);
      const tasksForCharacterMerge =
        moduleSubTaskIds.size > 0
          ? normalized.filter((t) => !moduleSubTaskIds.has(t.task_id))
          : normalized;
      const mergedIdentities = mergeGatewayCharactersIntoIdentities(
        prevIdentities,
        tasksForCharacterMerge,
        metaMap,
      );
      const moduleReconcile = reconcileModuleIdentitiesWithTasks(
        mergedIdentities,
        normalized,
      );
      const reconciledIdentities = moduleReconcile.identities;
      const nextDefaultId =
        get().defaultIdentityId &&
        reconciledIdentities.some((x) => x.id === get().defaultIdentityId)
          ? get().defaultIdentityId
          : reconciledIdentities[0]?.id ?? '';
      const orderedIdentities = pinDefaultIdentityFirst(reconciledIdentities, nextDefaultId);
      const nextSelectedId = resolveNextSelectedIdentityId(
        orderedIdentities,
        get().selectedIdentityId,
        nextDefaultId,
      );

      const prevPending = get().pendingMultiviewTaskIds;
      const pendingMap = { ...prevPending };
      const readyForMultiview: string[] = [];
      for (const task of normalized) {
        if (
          pendingMap[task.task_id] &&
          task.status === 'succeeded' &&
          task.multiview_status !== 'running' &&
          task.multiview_status !== 'succeeded'
        ) {
          delete pendingMap[task.task_id];
          readyForMultiview.push(task.task_id);
        } else if (pendingMap[task.task_id] && task.status === 'failed') {
          delete pendingMap[task.task_id];
        }
      }

      const prevWorksNow = get().works;
      const prevOptimistic = get().optimisticTasks;
      const remainingOptimistic = reconcileRemainingOptimisticTasks(prevOptimistic, normalized);
      const mergedWorks = mergeWorksWithOptimisticTasks(
        remainingOptimistic,
        get().localWorks,
        normalized,
      );
      const worksChanged = !areTaskListsEqual(prevWorksNow, mergedWorks);
      const identitiesChanged =
        moduleReconcile.changed ||
        orderedIdentities.length !== prevIdentities.length ||
        orderedIdentities.some((item, idx) => {
          const prevItem = prevIdentities[idx];
          return (
            !prevItem ||
            item.id !== prevItem.id ||
            item.previewAsset !== prevItem.previewAsset ||
            item.multiviewAsset !== prevItem.multiviewAsset ||
            item.has360 !== prevItem.has360 ||
            item.name !== prevItem.name ||
            item.module !== prevItem.module
          );
        }) ||
        nextDefaultId !== get().defaultIdentityId;
      const pendingChanged =
        Object.keys(pendingMap).length !== Object.keys(prevPending).length ||
        Object.keys(pendingMap).some((k) => pendingMap[k] !== prevPending[k]);

      set({
        ...(remainingOptimistic.length !== prevOptimistic.length
          ? { optimisticTasks: remainingOptimistic }
          : {}),
        ...(worksChanged ? { works: mergedWorks } : {}),
        ...(identitiesChanged
          ? { identities: orderedIdentities, defaultIdentityId: nextDefaultId }
          : {}),
        ...(nextSelectedId !== get().selectedIdentityId
          ? { selectedIdentityId: nextSelectedId }
          : {}),
        ...(pendingChanged ? { pendingMultiviewTaskIds: pendingMap } : {}),
        ...extraUpdates,
      });

      if (identitiesChanged) {
        void savePersistedIdentities(startScope, orderedIdentities, nextDefaultId || null);
      }

      const snapshotKey = buildSnapshotSignature(normalized);
      if (snapshotKey !== lastPersistedSnapshotKey) {
        lastPersistedSnapshotKey = snapshotKey;
        void saveWorkMediaCacheManifest(startScope, {
          version: 1,
          entries: get().workMediaCacheEntries,
          cachedTasks: normalized,
        });
      }

      const newlyCompletedIds = new Set(
        normalized
          .filter((t) => prevActiveIds.has(t.task_id) && t.status === 'succeeded')
          .map((t) => t.task_id),
      );
      enqueueAutoCacheWorks(startScope, activeTok, normalized, {
        ...(newlyCompletedIds.size > 0 ? { priorityTaskIds: newlyCompletedIds } : {}),
      });

      const anyActiveFinished =
        hadActiveBefore &&
        (!hasActiveGatewayTasks(normalized) ||
          normalized.some(
            (t) => prevActiveIds.has(t.task_id) && !hasActiveGatewayTasks([t]),
          ));
      if (anyActiveFinished) {
        void useAuthStore.getState().refreshProfile();
      }

      for (const charTaskId of readyForMultiview) {
        void gatewayApi
          .createMultiView(activeTok, charTaskId, createIdempotentRequestId('mv', makeHexToken()))
          .then(() => {
            useToastStore.getState().show('已自动触发 360° 定妆图生成', 'success');
            return get().syncLiveTasks({ fresh: true });
          })
          .catch(() => undefined);
      }

      for (const readyMod of moduleReconcile.modulesReadyForFullbody) {
        if (!moduleFullbodyDispatchInFlight.has(readyMod.id)) {
          void get().triggerModuleBaseFullbodyCard(
            readyMod.id,
            readyMod.module?.cards.face?.remoteUrl,
          );
        }
      }

      for (const doneMod of moduleReconcile.newlyCompletedModules) {
        useToastStore.getState().show(`「${doneMod.name}」模组已生成完成`, 'success');
      }
    };

    const run = (async () => {
      set({ syncingTasks: true });
      try {
        const prevWorksAtStart = get().works;
        const prevActiveIds = new Set(
          prevWorksAtStart
            .filter((w) => !isOptimisticTask(w) && hasActiveGatewayTasks([w]))
            .map((w) => w.task_id),
        );
        const hadActiveBefore = prevActiveIds.size > 0;

        const res = await gatewayApi.listTasks(activeToken, 1, TASKS_PAGE_SIZE);
        if (
          epoch !== syncLiveTasksEpoch ||
          useAuthStore.getState().dataMode !== 'live' ||
          useAuthStore.getState().token !== activeToken ||
          getCurrentStorageScope() !== startScope
        ) {
          return;
        }

        const page1Items = res.items ?? [];
        const resolvedPageSize =
          typeof res.page_size === 'number' && res.page_size > 0 ? res.page_size : TASKS_PAGE_SIZE;
        const page1HasMore = computeTaskPageHasMore({
          itemsCount: page1Items.length,
          total: res.total,
          page: res.page ?? 1,
          pageSize: resolvedPageSize,
        });

        let nextPage = 1;
        let nextHasMore = page1HasMore;
        const resetPagination = opts?.fresh || rawLiveTaskPages.length <= 1 || !page1HasMore;
        if (resetPagination) {
          rawLiveTaskPages = [page1Items];
        } else {
          rawLiveTaskPages = [page1Items, ...rawLiveTaskPages.slice(1)];
          nextPage = rawLiveTaskPages.length;
          nextHasMore = computeTaskPageHasMore({
            itemsCount: rawLiveTaskPages[nextPage - 1]?.length ?? 0,
            total: res.total,
            page: nextPage,
            pageSize: resolvedPageSize,
          });
        }

        const nextTotal = typeof res.total === 'number' ? res.total : null;
        applyRawTaskPages(activeToken, prevActiveIds, hadActiveBefore, {
          tasksPage: nextPage,
          tasksTotal: nextTotal,
          tasksHasMore: nextHasMore,
          ...(resetPagination ? { tasksLoadMoreError: null, loadingMoreTasks: false } : {}),
          ...(get().tasksSyncError !== null ? { tasksSyncError: null } : {}),
          ...(!get().tasksLoadedOnce ? { tasksLoadedOnce: true } : {}),
        });
      } catch (err) {
        if (
          epoch !== syncLiveTasksEpoch ||
          useAuthStore.getState().dataMode !== 'live' ||
          useAuthStore.getState().token !== activeToken ||
          getCurrentStorageScope() !== startScope
        ) {
          return;
        }
        if (isSessionExpiredError(err)) {
          await useAuthStore.getState().handleSessionExpired({ deferGate: true });
          return;
        }
        set({
          tasksSyncError: err instanceof Error ? err.message : '作品同步失败，请下拉或点击重试',
        });
      }
    })();

    syncLiveTasksInFlight = run;
    try {
      await run;
    } finally {
      if (syncLiveTasksInFlight === run) {
        syncLiveTasksInFlight = null;
      }
      if (epoch === syncLiveTasksEpoch) {
        set({ syncingTasks: false });
      }
    }
  },

  async loadMoreLiveTasks() {
    const auth = useAuthStore.getState();
    const state = get();
    const startScope = getCurrentStorageScope();
    if (
      auth.dataMode !== 'live' ||
      !auth.token ||
      !isLiveAccountScope(startScope) ||
      !state.tasksLoadedOnce ||
      !state.tasksHasMore ||
      state.syncingTasks ||
      state.loadingMoreTasks ||
      syncLiveTasksInFlight ||
      loadMoreTasksInFlight
    ) {
      return;
    }

    const epoch = syncLiveTasksEpoch;
    const activeToken = auth.token;
    const nextPage = Math.max(2, state.tasksPage + 1);

    const run = (async () => {
      set({ loadingMoreTasks: true, tasksLoadMoreError: null });
      try {
        const prevWorksAtStart = get().works;
        const prevActiveIds = new Set(
          prevWorksAtStart
            .filter((w) => !isOptimisticTask(w) && hasActiveGatewayTasks([w]))
            .map((w) => w.task_id),
        );
        const hadActiveBefore = prevActiveIds.size > 0;

        const res = await gatewayApi.listTasks(activeToken, nextPage, TASKS_PAGE_SIZE);
        if (
          epoch !== syncLiveTasksEpoch ||
          useAuthStore.getState().dataMode !== 'live' ||
          useAuthStore.getState().token !== activeToken ||
          getCurrentStorageScope() !== startScope
        ) {
          return;
        }

        const incomingItems = res.items ?? [];
        const resolvedPageSize =
          typeof res.page_size === 'number' && res.page_size > 0 ? res.page_size : TASKS_PAGE_SIZE;
        const nextHasMore = computeTaskPageHasMore({
          itemsCount: incomingItems.length,
          total: res.total,
          page: res.page ?? nextPage,
          pageSize: resolvedPageSize,
        });

        if (incomingItems.length > 0) {
          const nextPages = [...rawLiveTaskPages];
          nextPages[nextPage - 1] = incomingItems;
          rawLiveTaskPages = nextPages;
        }

        const metaMap = get().localVideoMetaByTaskId;
        const mergedRawItems = flattenUniqueTaskPages(rawLiveTaskPages);
        const rawNormalized = filterVisibleWorkTasks(mergedRawItems.map(normalizeGatewayTask));
        const withMultiview = hydrateMultiviewTasks(rawNormalized);
        const visibleTasks = filterHiddenTasks(withMultiview, get().hiddenWorkIds);
        const normalized = attachCachedMediaToTasks(
          mergeLocalVideoTaskMetadata(visibleTasks, metaMap),
          get().workMediaCacheEntries,
        );

        const prevIdentities = get().identities;
        const mergedIdentities = mergeGatewayCharactersIntoIdentities(
          prevIdentities,
          normalized,
          metaMap,
        );
        const nextDefaultId =
          get().defaultIdentityId &&
          mergedIdentities.some((x) => x.id === get().defaultIdentityId)
            ? get().defaultIdentityId
            : mergedIdentities[0]?.id ?? '';
        const orderedIdentities = pinDefaultIdentityFirst(mergedIdentities, nextDefaultId);
        const nextSelectedId = resolveNextSelectedIdentityId(
          orderedIdentities,
          get().selectedIdentityId,
          nextDefaultId,
        );

        const prevPending = get().pendingMultiviewTaskIds;
        const pendingMap = { ...prevPending };
        for (const task of normalized) {
          if (pendingMap[task.task_id] && task.status === 'failed') {
            delete pendingMap[task.task_id];
          }
        }

        const prevOptimistic = get().optimisticTasks;
        const remainingOptimistic = reconcileRemainingOptimisticTasks(prevOptimistic, normalized);
        const mergedWorks = mergeWorksWithOptimisticTasks(
          remainingOptimistic,
          get().localWorks,
          normalized,
        );
        const worksChanged = !areTaskListsEqual(get().works, mergedWorks);
        const identitiesChanged =
          orderedIdentities.length !== prevIdentities.length ||
          orderedIdentities.some((item, idx) => {
            const prevItem = prevIdentities[idx];
            return (
              !prevItem ||
              item.id !== prevItem.id ||
              item.previewAsset !== prevItem.previewAsset ||
              item.multiviewAsset !== prevItem.multiviewAsset ||
              item.has360 !== prevItem.has360 ||
              item.name !== prevItem.name
            );
          }) ||
          nextDefaultId !== get().defaultIdentityId;

        set({
          ...(remainingOptimistic.length !== prevOptimistic.length
            ? { optimisticTasks: remainingOptimistic }
            : {}),
          ...(worksChanged ? { works: mergedWorks } : {}),
          ...(identitiesChanged
            ? { identities: orderedIdentities, defaultIdentityId: nextDefaultId }
            : {}),
          ...(nextSelectedId !== get().selectedIdentityId
            ? { selectedIdentityId: nextSelectedId }
            : {}),
          tasksPage: incomingItems.length > 0 ? nextPage : get().tasksPage,
          tasksTotal: typeof res.total === 'number' ? res.total : get().tasksTotal,
          tasksHasMore: nextHasMore,
          tasksLoadMoreError: null,
        });

        if (identitiesChanged) {
          void savePersistedIdentities(startScope, orderedIdentities, nextDefaultId || null);
        }

        const snapshotKey = buildSnapshotSignature(normalized);
        if (snapshotKey !== lastPersistedSnapshotKey) {
          lastPersistedSnapshotKey = snapshotKey;
          void saveWorkMediaCacheManifest(startScope, {
            version: 1,
            entries: get().workMediaCacheEntries,
            cachedTasks: normalized,
          });
        }
        enqueueAutoCacheWorks(startScope, activeToken, normalized);

        const anyActiveFinished =
          hadActiveBefore &&
          (!hasActiveGatewayTasks(normalized) ||
            normalized.some(
              (t) => prevActiveIds.has(t.task_id) && !hasActiveGatewayTasks([t]),
            ));
        if (anyActiveFinished) {
          void useAuthStore.getState().refreshProfile();
        }
      } catch (err) {
        if (
          epoch !== syncLiveTasksEpoch ||
          useAuthStore.getState().dataMode !== 'live' ||
          useAuthStore.getState().token !== activeToken ||
          getCurrentStorageScope() !== startScope
        ) {
          return;
        }
        if (isSessionExpiredError(err)) {
          await useAuthStore.getState().handleSessionExpired({ deferGate: true });
          return;
        }
        set({
          tasksLoadMoreError: err instanceof Error ? err.message : '加载更多失败，请重试',
        });
      }
    })();

    loadMoreTasksInFlight = run;
    try {
      await run;
    } finally {
      if (loadMoreTasksInFlight === run) {
        loadMoreTasksInFlight = null;
      }
      if (get().loadingMoreTasks && loadMoreTasksInFlight === null) {
        set({ loadingMoreTasks: false });
      }
    }
  },
  };
});
