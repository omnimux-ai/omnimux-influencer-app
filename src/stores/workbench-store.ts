import { Asset as ExpoAsset } from 'expo-asset';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import {
  getApiBaseUrl,
  getAppEdition,
  getInitialDataMode,
  getMediaBaseUrl,
  getPublicAssetMarket,
  type DataMode,
} from '@/config/env';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { tActive } from '@/i18n/translate';
import {
  canUseFreeOnboardingSingleView,
  shouldShowDailyFreeStylingBadge,
} from '@/domain/influencer/app-billing';
import type { MakeupIntensityId } from '@/domain/influencer/makeups';
import {
  buildMockScreenshotAnalysis,
  parseScreenshotAnalysisDto,
} from '@/domain/influencer/screenshot-analysis';
import { toGatewayCreatorRole } from '@/domain/influencer/recommendation-taxonomy';
import {
  isSessionExpiredError,
  requiresLoginForAction,
  type LoginGateReason,
} from '@/domain/influencer/auth-gate';
import {
  EXPLORE_ALL_CATEGORIES_KEY,
  mapExploreFeedResponseToTemplates,
  mapExploreSnapshotToTemplates,
  mapGatewayExploreItem,
  shouldResetExploreTemplatesOnCategoryLoad,
  type ExploreCategoryOption,
  type ExploreFeedMode,
  type GatewayExploreItem,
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
import { normalizeIdentityName } from '@/domain/influencer/body-presets';
import { getStylingCategoryLabelLocalized } from '@/domain/influencer/styling-labels-en';
import {
  getVideoUpscaleSceneLabel,
  getVideoUpscaleStyleLabel,
} from '@/domain/influencer/upscale';
import {
  getIdentityModelMeta,
  type ImageModelPriceEntry,
} from '@/domain/influencer/identity-design';
import {
  DEFAULT_PRICING_CONFIG,
  areTaskListsEqual,
  buildIdentityFromCompletedTask,
  filterVisibleWorkTasks,
  hasActiveGatewayTasks,
  hydrateMultiviewTasks,
  mergeGatewayCharactersIntoIdentities,
  mergeLocalVideoTaskMetadata,
  normalizeGatewayTask,
  prependTaskToWorks,
  reconcileAutoDefaultIdentityTasks,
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
import {
  isGatewayStaleReferenceImageError,
  isTemporaryGatewayUploadUrl,
  resolveReusableRemoteUrl,
} from '@/domain/influencer/remote-media-expiry';
import {
  collectProbeableFileIds,
  replaceStyleHistoryItemMedia,
  resolveAssetAvailability,
  resolveAssetFileId,
  resolveStyleHistoryEffectiveMedia,
  type GatewayFileStatusEntry,
} from '@/domain/influencer/asset-availability';
import { checkLocalUriExists } from '@/services/storage/local-file-exists';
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
  quoteRemakeVideoTierCredits,
} from '@/domain/influencer/pricing';
import {
  PUBLIC_STYLE_USAGE,
  PublicStyleCatalogError,
  publicStyleReferenceKey,
  type PublicStyleAsset,
  type PublicStyleReference,
  type PublicStyleSelection,
} from '@/domain/influencer/public-style-assets';
import {
  isVideoQualityTierAvailable,
  isVideoResolutionAvailable,
} from '@/domain/influencer/remake-quality';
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
  motionCatalogRequests,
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
  MAX_STYLE_REF_HISTORY_PER_DIM,
  buildRefImageFromStyleHistory,
  buildStyleExtractRecordFromHistory,
  collectStyleRefHistoryPersistedFileNames,
  collectStyleRefHistoryUris,
  createEmptyStyleReferenceHistory,
  createStyleRefHistoryId,
  filterStyleReferenceHistoryForScope,
  getStyleRefHistoryDefaultLabel,
  isStyleRefHistoryId,
  mergeStyleReferenceHistoryByDim,
  patchStyleReferenceHistoryItem,
  removeStyleReferenceHistoryItemFromMap,
  upsertStyleReferenceHistoryItem,
} from '@/domain/influencer/style-reference-history';
import {
  applyStyleDefaultsToDraft,
  filterStyleDefaultsForScope,
  getStyleDefaultHistoryId,
  getStyleDefaultKey,
  isHistoryItemDefault,
  resolveDefaultStyleEntryFromActive,
  validateStyleDefaults,
  type StyleDefaultEntry,
  type StyleDefaultsByDim,
} from '@/domain/influencer/style-defaults';
import {
  STYLING_PRESETS,
  THREE_VIEW_LOCKED_ASPECT_RATIO,
  compileStylingRecipePrompt,
  compileStylingRequestPayload,
  getStylingCategoryLabel,
  getStylingOutputViewModeLabel,
  isSlotAllowedInThreeView,
  isStudioSheetViewMode,
  isVisualReferenceAccepted,
  quoteStylingGenerationCredits,
  resolveRetouchReferenceSlot,
  resolveStylingImageBudget,
  resolveStylingSupportedModes,
  resolveStylingTierSpec,
  type StylingCloudArtStyle,
  type StylingCustomUploadItem,
  type StylingGenerationTierId,
  type StylingOutputViewMode,
} from '@/domain/influencer/styling';
import type {
  ExtractSourceKind,
  ExtractedVideoInfo,
  IdentityAspectRatio,
  IdentityFraming,
  IdentityModelVersion,
  IdentityResolution,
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
  StyleReferenceHistoryByDim,
  StyleReferenceHistoryItem,
  StylingRefSlot,
  StylingReferenceInput,
  TaskKind,
  UpscaleImageItem,
  UpscaleImageSource,
  UpscaleVideoSource,
  VideoGenerationResolution,
  VideoQualityTier,
} from '@/domain/influencer/types';
import {
  DEFAULT_IMAGE_UPSCALE_OPTIONS,
  DEFAULT_VIDEO_UPSCALE_OPTIONS,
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
import {
  isGatewayVideoTimelineOrContainerError,
  shouldCheckLocalVideoForNormalization,
} from '@/domain/influencer/video-container-check';
import { cleanupCapturedFrameFile } from '@/services/media/video-frame-capture';
import { optimizeLocalImageForUpload } from '@/services/media/image-upload-optimizer';
import {
  inspectLocalVideoGatewayCompliance,
  isVideoNormalizerAvailable,
  normalizeReferenceVideoForGateway,
} from '@/services/media/video-normalizer';
import {
  downloadExtractedVideoToCache,
  type CachedExtractedVideo,
} from '@/services/api/research-media-service';
import {
  EXTRACT_COVERS,
  HERO_TEMPLATES,
  INITIAL_STARMIR_WORKS,
  STYLE_PRESETS,
  VIDEO_REF_TEMPLATES,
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
  WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT,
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
  detectTaskLifecycleTransitions,
  pruneRecentlyCompletedMap,
  type TaskCompletionNotice,
} from '@/domain/influencer/task-lifecycle';
import {
  resolvePlayableTaskVideoUri,
  resolveRemoteTaskVideoUri,
  resolveVideoThumbnailCacheKey,
} from '@/domain/influencer/work-preview';
import { canAutoDownloadHeavyWorkVideo } from '@/services/media/network-cost';
import { prefetchVideoThumbnail } from '@/services/media/video-thumbnail-service';
import {
  cancelScheduledWorkMediaCacheManifest,
  deleteCachedWorkFiles,
  downloadWorkMediaToCache,
  flushScheduledWorkMediaCacheManifest,
  loadWorkMediaCache,
  saveWorkMediaCacheManifest,
  scheduleSaveWorkMediaCacheManifest,
} from '@/services/storage/work-media-cache-storage';
import {
  FAVORITE_TEMPLATE_FEED_CATEGORY_ID,
  mergeFavoriteTemplateLists,
  parseGatewayFavoritesResponse,
  resolveFavoriteCatalogTemplates,
  toggleFavoriteTemplateList,
  type FavoriteTemplateRecord,
} from '@/domain/influencer/template-favorites';
import { isValidShareTemplateId } from '@/domain/influencer/template-share';
import {
  mapGatewayHotSearchResponse,
  removeRecentSearchItem,
  resolveHotSearchDisplayList,
  upsertRecentSearchList,
  type ExploreSearchSource,
  type HotSearchKeyword,
  type RecentSearchRecord,
} from '@/domain/influencer/template-search';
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
  loadStoredRecentSearches,
  saveStoredRecentSearches,
} from '@/services/storage/search-history-storage';
import { getOrCreateInstallDeviceId } from '@/services/auth/device-id';
import {
  loadStoredUserPreferences,
  saveStoredUserPreferences,
} from '@/services/storage/preferences-storage';
import {
  deletePersistedStyleReferenceFiles,
  loadPersistedStyleReferenceHistory,
  persistStyleReferenceFile,
  savePersistedStyleReferenceHistory,
} from '@/services/storage/style-reference-history-storage';
import {
  loadPersistedStyleDefaults,
  savePersistedStyleDefaults,
} from '@/services/storage/style-defaults-storage';
import {
  loadExploreFeedCache,
  saveExploreFeedCache,
} from '@/services/storage/explore-feed-cache-storage';
import { useAuthStore } from './auth-store';
import { useToastStore } from './toast-store';
import { useReferralStore } from './referral-store';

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
type UploadedRemoteFile = {
  url: string;
  fileId?: string;
  expiresAt?: number;
  retentionClass?: string;
};

const IS_INITIAL_LIVE = getInitialDataMode() === 'live';
const DEMO_WORK_IDS = new Set(['w1', 'w2', 'w3', 'w4', 'w5']);
const EXPLORE_CATEGORY_CACHE_MAX = 8;
type ExploreCategoryCacheEntry = {
  hero: HeroTemplateItem[];
  templates: HeroTemplateItem[];
  categories: ExploreCategoryOption[];
  cursor: string | null;
  hasMore: boolean;
  feedMode: ExploreFeedMode;
  savedAt: number;
};
const exploreCategoryCache = new Map<string, ExploreCategoryCacheEntry>();
function rememberExploreCategoryCache(category: string, entry: ExploreCategoryCacheEntry): void {
  exploreCategoryCache.delete(category);
  exploreCategoryCache.set(category, entry);
  while (exploreCategoryCache.size > EXPLORE_CATEGORY_CACHE_MAX) {
    const oldest = exploreCategoryCache.keys().next().value;
    if (oldest === undefined) break;
    exploreCategoryCache.delete(oldest);
  }
}
const uploadedBundledAssetUrls = new Map<number | string, UploadedRemoteFile>();
const localImageUploadCache = createScopedUploadCache<UploadedRemoteFile>();
const localVideoUploadCache = createScopedUploadCache<UploadedRemoteFile>({
  maxEntries: LOCAL_VIDEO_UPLOAD_CACHE_MAX_ENTRIES,
});
let refVideoBgNormalizeSeq = 0;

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
let activeHydrateKey: string | null = null;
let activeHydratePromise: Promise<void> | null = null;
let legacyStorageCleanedThisSession = false;
let deferredHydrationLoadedScope: IdentityStorageScope | null = null;
let deferredHydrationInFlight: Promise<void> | null = null;
let deferredHydrationTarget: {
  scope: IdentityStorageScope | null;
  mode: DataMode;
  epoch: number;
  scopeChanged: boolean;
} | null = null;
let deferredHydrationTimer: ReturnType<typeof setTimeout> | null = null;
let rawLiveTaskPages: InfluencerTask[][] = [];
let pricingRefreshEpoch = 0;
let exploreFeedRequestEpoch = 0;
let cloudFileProbeEpoch = 0;
let lastCloudFileProbeAt = 0;
const CLOUD_FILE_PROBE_THROTTLE_MS = 30_000;
const inFlightHistoryPreuploads = new Set<string>();
const generatingMultiViewTaskIds = new Set<string>();
let workCacheEpoch = 0;
let pendingWorkCacheQueue: WorkMediaCacheJob[] = [];
let activeWorkCacheWorkers = 0;
const failedWorkCacheCooldown = new Map<string, number>();
let protectedPreviewTaskId: string | null = null;
let lastPersistedSnapshotKey = '';
let workCachePausedForBackground = false;
const activeWorkCacheAbortControllers = new Set<AbortController>();
const STYLE_HISTORY_LAST_USED_SAVE_DEBOUNCE_MS = 800;
let styleHistorySaveTimer: ReturnType<typeof setTimeout> | null = null;
let styleHistorySaveScope: IdentityStorageScope | null = null;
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

function isStyleUriProtected(uri: string): boolean {
  if (!uri) return true;
  if (protectedStyleSessionUris.has(uri)) return true;
  const state = useWorkbenchStore.getState();
  if (collectStyleRefHistoryUris(state.styleReferenceHistory).has(uri)) return true;
  for (const item of Object.values(state.styleCustomImages)) {
    if (item?.uri === uri) return true;
  }
  for (const rec of Object.values(state.styleExtracts)) {
    if (rec?.sourceUri === uri || rec?.extractedUri === uri) return true;
  }
  for (const item of state.remakeCustomImages ?? []) {
    if (item?.uri === uri) return true;
  }
  return false;
}

function cleanupStyleUriIfUnprotected(uri?: string | null): void {
  if (!uri || isStyleUriProtected(uri)) return;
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
  qualityTier?: VideoQualityTier;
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
  remoteUrlExpiresAt?: number;
}

export interface StyleReferenceLinkVideo {
  uri: string;
  fileName: string;
  durationSec: number;
  cover?: string | number;
  isRealVideo: boolean;
  tempCacheUri?: string;
}

export interface ImportAlbumIdentityInput {
  name: string;
  photos: AlbumPhotoCandidate[];
  setAsDefault: boolean;
  selectForRemake?: boolean;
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

export interface StylingSubjectUploadInput {
  uri: string | number;
  remoteUrl?: string;
  remoteUrlExpiresAt?: number;
  meta?: { bytes?: number; mimeType?: string };
}

export interface StylingGenerationInput {
  source?: 'styling' | 'retouch';
  outputViewMode?: StylingOutputViewMode;
  subjectUri: string | number;
  remoteSubjectUrl?: string;
  subjectMeta?: { bytes?: number; mimeType?: string };
  subjectItems?: StylingSubjectUploadInput[];
  tierId: StylingGenerationTierId;
  aspectRatio: IdentityAspectRatio;
  framing?: IdentityFraming;
  selection: Selection;
  references?: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  cloudArtStyle?: StylingCloudArtStyle | null;
  makeupIntensity?: MakeupIntensityId;
  customUploadSlots?: Partial<
    Record<StylingRefSlot, { uri: string | number; bytes?: number; mimeType?: string }>
  >;
  retouchReferenceUploads?: StylingCustomUploadItem[];
  presetId?: string;
  recipePresetId?: string;
  prompt?: string;
  title?: string;
  autoSaveAsDefaultIdentity?: boolean;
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

export interface StudioInitialSubjectDraft {
  uri: string | number;
  meta?: { bytes?: number; mimeType?: string };
}

export type SharedTemplateResolution =
  | { status: 'found'; template: HeroTemplateItem }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

interface WorkbenchState {
  hydratedScope: IdentityStorageScope | null;
  identities: StreamerIdentity[];
  defaultIdentityId: string;
  selectedIdentityId: string | null;
  studioEntryMode: StudioEntryMode;
  studioPrefillIdentityId: string | null;
  studioInitialSubject: StudioInitialSubjectDraft | null;
  stylingGeneration: StylingGenerationDraft | null;
  stylingHistory: StylingHistoryEntry[];

  refVideo: MediaVideoMeta | null;
  activeStyleDim: StyleDimensionId;
  styleOverrides: StyleOverrides;
  styleCustomImages: StyleCustomImages;
  styleExtracts: Partial<Record<StyleDimensionId, StyleExtractRecord>>;
  styleReferenceHistory: StyleReferenceHistoryByDim;
  styleDefaults: StyleDefaultsByDim;
  publicStyleSelections: Partial<Record<StyleDimensionId, PublicStyleSelection>>;
  publicStyleAssets: Partial<Record<StyleDimensionId, PublicStyleAsset>>;
  styleSelectionOrder: StyleDimensionId[];
  remakeCustomPrompt: string;
  remakeCustomImages: RefImageItem[];
  remakeScrollTarget: RemakeScrollTarget;
  remakeAutoOpenPicker: boolean;
  remakeSearchPickSeq: number;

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
  recentSearches: RecentSearchRecord[];
  hotSearchKeywords: HotSearchKeyword[];
  hotSearchesLoaded: boolean;
  sessionSignals: SessionRealtimeSignal[];
  userPreferences: UserCreatorPreferences | null;
  preferencesLoaded: boolean;
  gatewayCapabilities: GatewayCapabilities;
  localVideoMetaByTaskId: Record<string, LocalTaskMetadata>;
  cloudFileStatusMap: Record<string, GatewayFileStatusEntry>;
  syncingAssetKeys: Record<string, true>;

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
  tasksConsecutiveSyncErrors: number;
  recentlyCompletedTaskIds: Record<string, number>;
  latestTaskCompletionNotice: TaskCompletionNotice | null;
  pendingPreviewTaskId: string | null;

  upscaleVideoSource: UpscaleVideoSource | null;
  upscaleImageSource: UpscaleImageSource | null;

  pricingConfig: LivePricingConfig;
  imageModelPricesUsd: Record<string, ImageModelPriceEntry>;
  imageModelVersionPricesUsd: Record<
    string,
    Partial<Record<string, Partial<Record<IdentityResolution, number>>>>
  >;
  videoResolutionPricesUsd: Partial<Record<VideoGenerationResolution, number>>;
  videoQualityTierPricesUsd: Partial<Record<VideoQualityTier, number>>;
  pendingMultiviewTaskIds: Record<string, boolean>;
  pendingAutoDefaultIdentityTaskIds: Record<string, boolean>;
  onboardingReadyIdentityId: string | null;
  dismissOnboardingReadySheet: () => void;
  analyzeLiveScreenshotAsync: (input: { remoteImageUrl?: string }) => Promise<void>;

  hydrateForSession: (
    mode: DataMode,
    token: string | null,
    opts?: { isGuest?: boolean; accountKey?: string | null },
  ) => Promise<void>;
  ensureDeferredHydration: () => Promise<void>;
  saveUserPreferences: (prefs: UserCreatorPreferences) => Promise<void>;
  skipCreatorOnboarding: () => Promise<void>;
  setExploreCategory: (category: string) => void;
  loadExploreFeed: (opts?: {
    category?: string;
    refresh?: boolean;
    loadMore?: boolean;
  }) => Promise<void>;
  loadLiveExplore: () => Promise<void>;
  resolveSharedTemplateById: (templateId: string) => Promise<SharedTemplateResolution>;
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
  addRecentSearch: (query: string) => void;
  removeRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;
  loadHotSearchKeywords: (force?: boolean) => Promise<HotSearchKeyword[]>;
  reportTemplateSearchQuery: (input: {
    query: string;
    resultCount: number;
    source: ExploreSearchSource;
  }) => Promise<{ recorded: boolean; queuedForCrawl: boolean }>;
  refreshLivePricing: () => Promise<boolean>;

  setDefaultIdentity: (id: string) => void;
  selectIdentityForRemake: (id: string | null) => void;
  prepareStudio: (
    mode: StudioEntryMode,
    identityId?: string,
    initialSubject?: StudioInitialSubjectDraft | null,
  ) => void;
  clearStylingGeneration: () => void;
  preuploadLocalImage: (
    source: string | number,
    opts?: { tag?: string; knownMeta?: { bytes?: number; mimeType?: string } },
  ) => Promise<void>;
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
  preuploadRefVideo: (
    refVideo: MediaVideoMeta | null | undefined,
    opts?: { force?: boolean },
  ) => void;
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
  saveTaskAsIdentity: (taskId: string) => StreamerIdentity | null;
  importAlbumIdentity: (input: ImportAlbumIdentityInput) => Promise<StreamerIdentity | null>;
  renameIdentity: (identityId: string, nextName: string) => boolean;

  prepareRemake: (opts?: PrepareRemakeOpts) => void;
  clearRemakeScrollTarget: () => void;
  clearRemakeAutoOpenPicker: () => void;
  setRefVideo: (video: MediaVideoMeta | null) => void;
  commitPickedRefVideoFromSearch: (video: MediaVideoMeta) => void;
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
  selectStyleReferenceHistoryItem: (dim: StyleDimensionId, historyId: string) => void;
  removeStyleReferenceHistoryItem: (dim: StyleDimensionId, historyId: string) => void;
  probeRemakeCloudFiles: (opts?: { force?: boolean }) => Promise<void>;
  preuploadRemakeLocalAssets: () => void;
  preuploadStyleHistoryItem: (dim: StyleDimensionId, historyId: string) => void;
  replaceArchivedStyleHistoryItem: (
    dim: StyleDimensionId,
    historyId: string,
    picked: { uri: string; mimeType?: string; bytes?: number },
  ) => Promise<void>;
  switchArchivedStyleHistoryToOriginal: (dim: StyleDimensionId, historyId: string) => void;
  replaceArchivedCustomImage: (
    imageId: string,
    picked: { uri: string; mimeType?: string; bytes?: number },
  ) => void;
  setStyleDefault: (
    dim: StyleDimensionId,
    entry: StyleDefaultEntry,
    opts?: { select?: boolean },
  ) => void;
  setActiveStyleAsDefault: (dim: StyleDimensionId) => void;
  clearStyleDefault: (dim: StyleDimensionId) => void;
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
  importStyleReferenceVideoFromLink: (
    rawUrl: string,
  ) => Promise<{ ok: true; video: StyleReferenceLinkVideo } | { ok: false; reason: string }>;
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
  releaseProtectedWorkCache: (taskId: string) => void;
  invalidateWorkMediaCache: (taskId: string, slot: WorkCacheSlot) => void;
  syncLiveTasks: (opts?: { fresh?: boolean }) => Promise<void>;
  loadMoreLiveTasks: () => Promise<void>;
  acknowledgeCompletedTask: (taskId: string) => void;
  dismissTaskCompletionNotice: () => void;
  requestWorkPreview: (taskId: string) => void;
  consumePendingWorkPreview: () => string | null;
}

let taskCompletionNoticeSeq = 0;

function computeTaskLifecyclePatch(
  prevWorks: readonly InfluencerTask[],
  nextWorks: readonly InfluencerTask[],
  opts: {
    prevOptimistic?: readonly InfluencerTask[];
    token: string | null;
    scope: IdentityStorageScope | null;
    prevRecentlyCompleted: Record<string, number>;
    suppressNotice?: boolean;
  },
): Partial<WorkbenchState> {
  const transitions = detectTaskLifecycleTransitions(prevWorks, nextWorks, {
    prevOptimistic: opts.prevOptimistic,
  });
  const now = Date.now();
  const pruned = pruneRecentlyCompletedMap(opts.prevRecentlyCompleted, now);
  if (!transitions.anySettled) {
    return pruned !== opts.prevRecentlyCompleted
      ? { recentlyCompletedTaskIds: pruned }
      : {};
  }

  let nextRecently = pruned;
  if (transitions.newlySucceeded.length > 0) {
    nextRecently = { ...pruned };
    for (const task of transitions.newlySucceeded) {
      nextRecently[task.task_id] = now;
      const playableUri = resolvePlayableTaskVideoUri(task);
      const hasCachedVideo =
        typeof task.cached_video_uri === 'string' && task.cached_video_uri.trim().startsWith('file://');
      const willAutoCacheVideo =
        Platform.OS !== 'web' &&
        !hasCachedVideo &&
        Boolean(resolveRemoteTaskVideoUri(task)) &&
        canAutoDownloadHeavyWorkVideo();
      if (playableUri && !willAutoCacheVideo) {
        const remoteUri = resolveRemoteTaskVideoUri(task);
        prefetchVideoThumbnail({
          uri: playableUri,
          fallbackUri: remoteUri && remoteUri !== playableUri ? remoteUri : null,
          cacheKey: resolveVideoThumbnailCacheKey(task),
          authToken: opts.token,
          scope: opts.scope,
          priority: true,
        });
      }
    }
  }

  const noticeKind: 'succeeded' | 'failed' =
    transitions.newlySucceeded.length > 0 ? 'succeeded' : 'failed';
  const noticeTasks =
    noticeKind === 'succeeded' ? transitions.newlySucceeded : transitions.newlyFailed;
  const primaryTask = noticeTasks[0];
  taskCompletionNoticeSeq += 1;

  return {
    ...(nextRecently !== opts.prevRecentlyCompleted
      ? { recentlyCompletedTaskIds: nextRecently }
      : {}),
    ...(!opts.suppressNotice && primaryTask
      ? {
          latestTaskCompletionNotice: {
            id: `tc_${now}_${taskCompletionNoticeSeq}`,
            kind: noticeKind,
            tasks: noticeTasks,
            primaryTask,
            createdAt: now,
          },
        }
      : {}),
  };
}

function buildSnapshotSignature(tasks: readonly InfluencerTask[]): string {
  return serializeCachedTasksSnapshot(tasks)
    .map(
      (t) =>
        `${t.task_id}:${t.status}:${t.video_uri ?? ''}:${typeof t.image_uri === 'string' ? t.image_uri : ''}:${typeof t.multiview_uri === 'string' ? t.multiview_uri : ''}:${t.title}`,
    )
    .join('|');
}

function cancelDebouncedStyleHistorySave(): void {
  if (styleHistorySaveTimer) {
    clearTimeout(styleHistorySaveTimer);
    styleHistorySaveTimer = null;
  }
  styleHistorySaveScope = null;
}

function flushDebouncedStyleHistorySave(): void {
  if (!styleHistorySaveTimer) return;
  clearTimeout(styleHistorySaveTimer);
  styleHistorySaveTimer = null;
  const targetScope = styleHistorySaveScope;
  styleHistorySaveScope = null;
  if (targetScope) {
    void savePersistedStyleReferenceHistory(
      targetScope,
      useWorkbenchStore.getState().styleReferenceHistory,
    );
  }
}

function scheduleDebouncedStyleHistorySave(scope: IdentityStorageScope | null): void {
  if (!scope) return;
  styleHistorySaveScope = scope;
  if (styleHistorySaveTimer) {
    clearTimeout(styleHistorySaveTimer);
  }
  styleHistorySaveTimer = setTimeout(() => {
    styleHistorySaveTimer = null;
    const targetScope = styleHistorySaveScope;
    styleHistorySaveScope = null;
    if (targetScope && getCurrentStorageScope() === targetScope) {
      void savePersistedStyleReferenceHistory(
        targetScope,
        useWorkbenchStore.getState().styleReferenceHistory,
      );
    }
  }, STYLE_HISTORY_LAST_USED_SAVE_DEBOUNCE_MS);
  if (typeof (styleHistorySaveTimer as unknown as { unref?: () => void }).unref === 'function') {
    (styleHistorySaveTimer as unknown as { unref: () => void }).unref();
  }
}

function abortActiveWorkCacheDownloads(): void {
  for (const controller of activeWorkCacheAbortControllers) {
    try {
      controller.abort();
    } catch {
      // Ignore already-aborted controllers.
    }
  }
  activeWorkCacheAbortControllers.clear();
}

export function pauseWorkCacheForBackground(): void {
  workCachePausedForBackground = true;
  flushScheduledWorkMediaCacheManifest();
  flushDebouncedStyleHistorySave();
  abortActiveWorkCacheDownloads();
}

export function resumeWorkCacheFromBackground(): void {
  workCachePausedForBackground = false;
  const auth = useAuthStore.getState();
  const scope = getCurrentStorageScope();
  if (auth.dataMode === 'live' && auth.token && isLiveAccountScope(scope)) {
    enqueueAutoCacheWorks(scope, auth.token, useWorkbenchStore.getState().works);
  }
}

function resetWorkCacheRuntimeState(prevScope?: IdentityStorageScope | null): void {
  workCacheEpoch += 1;
  pendingWorkCacheQueue = [];
  failedWorkCacheCooldown.clear();
  protectedPreviewTaskId = null;
  lastPersistedSnapshotKey = '';
  abortActiveWorkCacheDownloads();
  cancelDebouncedStyleHistorySave();
  if (prevScope && isLiveAccountScope(prevScope)) {
    cancelScheduledWorkMediaCacheManifest(prevScope);
  }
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
  const hasPriority = Boolean(opts?.priorityTaskIds && opts.priorityTaskIds.size > 0);
  if (workCachePausedForBackground || (AppState.currentState && AppState.currentState !== 'active')) {
    if (!hasPriority) {
      return;
    }
  }

  const jobs = selectPendingWorkCacheJobs(
    tasks,
    useWorkbenchStore.getState().workMediaCacheEntries,
    {
      maxAutoVideos: WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT,
      allowAutoVideo: canAutoDownloadHeavyWorkVideo(),
      maxBytes: WORK_MEDIA_CACHE_MAX_BYTES,
      priorityTaskIds: opts?.priorityTaskIds,
    },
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
        if (
          epoch !== workCacheEpoch ||
          getCurrentStorageScope() !== scope ||
          workCachePausedForBackground
        ) {
          return;
        }
        const auth = useAuthStore.getState();
        if (auth.dataMode !== 'live' || auth.token !== token) {
          return;
        }

        const nextJob = pendingWorkCacheQueue.shift();
        if (!nextJob) break;

        const controller = new AbortController();
        activeWorkCacheAbortControllers.add(controller);
        const record = await downloadWorkMediaToCache({
          scope,
          job: nextJob,
          token,
          signal: controller.signal,
        }).finally(() => {
          activeWorkCacheAbortControllers.delete(controller);
        });

        if (epoch !== workCacheEpoch || getCurrentStorageScope() !== scope) {
          return;
        }

        if (!record) {
          if (!controller.signal.aborted) {
            failedWorkCacheCooldown.set(
              `${scope}:${nextJob.taskId}:${nextJob.slot}`,
              Date.now() + WORK_MEDIA_CACHE_FAIL_COOLDOWN_MS,
            );
          }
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

        if (nextJob.slot === 'video') {
          const cachedTask = nextWorks.find((w) => w.task_id === nextJob.taskId);
          if (cachedTask) {
            prefetchVideoThumbnail({
              uri: record.localUri,
              fallbackUri: nextJob.remoteUrl,
              cacheKey: resolveVideoThumbnailCacheKey(cachedTask),
              authToken: token,
              scope,
              priority: nextJob.priority >= 300,
            });
          }
        }

        scheduleSaveWorkMediaCacheManifest(scope, () => {
          const latest = useWorkbenchStore.getState();
          lastPersistedSnapshotKey = buildSnapshotSignature(latest.works);
          return {
            version: 1,
            entries: latest.workMediaCacheEntries,
            cachedTasks: latest.works,
          };
        });
      }
    } finally {
      activeWorkCacheWorkers = Math.max(0, activeWorkCacheWorkers - 1);
      if (
        !workCachePausedForBackground &&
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
  forceReupload?: boolean;
}): Promise<UploadedRemoteFile | null> {
  const { source } = params;
  if (source === undefined || source === null || source === '') return null;
  if (typeof source === 'string') {
    if (source.startsWith('http')) {
      return { url: source };
    }
    if (source.startsWith('mock://')) return null;
    const doUpload = async (): Promise<UploadedRemoteFile> => {
      const meta = await resolveLocalFileMeta({
        uri: source,
        knownBytes: params.knownMeta?.bytes,
        knownMime: params.knownMeta?.mimeType,
        fallbackMime: 'image/jpeg',
      });
      const optimized = await optimizeLocalImageForUpload({
        uri: source,
        bytes: meta.bytes > 0 ? meta.bytes : undefined,
        mimeType: meta.mimeType,
      });
      const effectiveBytes = optimized.bytes ?? (meta.bytes > 0 ? meta.bytes : 0);
      const effectiveMime = optimized.mimeType || meta.mimeType;
      if (effectiveBytes > 0) {
        const check = validateImageCandidate({ bytes: effectiveBytes, mimeType: effectiveMime });
        if (!check.ok) {
          throw new GatewayError(check.reason || tActive('store.wb.imageValidateFailed'));
        }
      }
      const ext =
        effectiveMime === 'image/png' ? 'png' : effectiveMime === 'image/webp' ? 'webp' : 'jpg';
      const uploaded = await uploadLocalMediaToGateway({
        token: params.token,
        localUri: optimized.uri,
        fileName: `${params.tag}-${Date.now()}.${ext}`,
        mimeType: effectiveMime,
        fileSize: effectiveBytes > 0 ? effectiveBytes : undefined,
        purpose: 'influencer_reusable_image',
      });
      if (!uploaded.fileUrl) {
        throw new GatewayError(tActive('store.wb.imageUploadFailed'));
      }
      return {
        url: uploaded.fileUrl,
        ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
        expiresAt: uploaded.expiresAt,
        ...(uploaded.retentionClass ? { retentionClass: uploaded.retentionClass } : {}),
      };
    };
    const cacheKey = buildScopedLocalUploadCacheKey(
      params.scope ?? getCurrentStorageScope(),
      source,
    );
    if (cacheKey) {
      if (params.forceReupload) {
        localImageUploadCache.deleteKey(cacheKey);
      }
      return await localImageUploadCache.getOrStart(cacheKey, doUpload);
    }
    return await doUpload();
  }
  const cachedBundled = !params.forceReupload ? uploadedBundledAssetUrls.get(source) : undefined;
  if (
    cachedBundled &&
    resolveReusableRemoteUrl({
      remoteUrl: cachedBundled.url,
      expiresAt: cachedBundled.expiresAt,
      hasLocalFallback: true,
    })
  ) {
    return cachedBundled;
  }
  const bundled = await resolveBundledAssetToLocalFile(source, params.tag);
  const uploaded = await uploadLocalMediaToGateway({
    token: params.token,
    localUri: bundled.localUri,
    fileName: bundled.fileName,
    mimeType: bundled.mimeType,
    purpose: 'influencer_reusable_image',
  });
  const entry: UploadedRemoteFile = {
    url: uploaded.fileUrl,
    ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
    expiresAt: uploaded.expiresAt,
    ...(uploaded.retentionClass ? { retentionClass: uploaded.retentionClass } : {}),
  };
  uploadedBundledAssetUrls.set(source, entry);
  return entry;
}

async function uploadUpscaleLocalImageToGateway(params: {
  token: string;
  item: UpscaleImageItem;
  activeModel: ImageUpscaleModelOption;
  tag: string;
  scope?: IdentityStorageScope | null;
  forceReupload?: boolean;
}): Promise<UploadedRemoteFile> {
  const { item } = params;
  const hasLocalFallback =
    typeof item.uri === 'string' && !item.uri.startsWith('http') && !item.uri.startsWith('mock://');
  const reusableRemote = !params.forceReupload
    ? resolveReusableRemoteUrl({
        remoteUrl: item.remoteUrl,
        expiresAt: item.remoteUrlExpiresAt,
        hasLocalFallback,
      })
    : undefined;
  if (reusableRemote) {
    return { url: reusableRemote, expiresAt: item.remoteUrlExpiresAt };
  }
  if (typeof item.uri === 'string' && item.uri.startsWith('mock://')) {
    throw new GatewayError(tActive('store.wb.livePickRealImage'));
  }
  if (typeof item.uri === 'string' && item.uri.startsWith('http')) {
    return { url: item.uri };
  }
  if (typeof item.uri !== 'string') {
    throw new GatewayError(tActive('store.wb.livePickImageFromAlbum'));
  }
  const sourceUri = item.uri;
  const doUpload = async (): Promise<UploadedRemoteFile> => {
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
      getActiveLocaleSnapshot(),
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
      purpose: 'influencer_reusable_image',
    });
    if (!uploaded.fileUrl) {
      throw new GatewayError('图片上传失败，请重新选择图片');
    }
    return {
      url: uploaded.fileUrl,
      ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
      expiresAt: uploaded.expiresAt,
      ...(uploaded.retentionClass ? { retentionClass: uploaded.retentionClass } : {}),
    };
  };
  const cacheKey = buildScopedLocalUploadCacheKey(
    params.scope ?? getCurrentStorageScope(),
    sourceUri,
  );
  if (cacheKey) {
    if (params.forceReupload) {
      localImageUploadCache.deleteKey(cacheKey);
    }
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
  forceReupload?: boolean;
}): Promise<{ fileUrl: string; fileId?: string; expiresAt?: number; bytes: number; mimeType: string }> {
  const fallbackMime = params.container === 'mov' ? 'video/quicktime' : 'video/mp4';
  if (isOwnedGatewayReferenceUrl(params.uri, getApiBaseUrl(), getMediaBaseUrl())) {
    return {
      fileUrl: params.uri,
      bytes: params.knownBytes ?? 0,
      mimeType: params.knownMime ?? fallbackMime,
    };
  }
  let resolvedBytes = params.knownBytes ?? 0;
  let resolvedMime = params.knownMime ?? fallbackMime;
  const doUpload = async (): Promise<UploadedRemoteFile> => {
    const videoMeta = await resolveLocalFileMeta({
      uri: params.uri,
      knownBytes: params.knownBytes,
      knownMime: params.knownMime,
      fallbackMime,
    });
    if (videoMeta.bytes <= 0) {
      throw new GatewayError(tActive('store.wb.videoReadFailed'));
    }
    if (params.maxBytes && params.maxBytes > 0 && videoMeta.bytes > params.maxBytes) {
      const mb = Math.max(1, Math.round(params.maxBytes / (1024 * 1024)));
      throw new GatewayError(tActive('store.wb.videoTooLarge', { mb }));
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
      purpose: 'influencer_app_reference_video',
    });
    if (!uploaded.fileUrl) {
      throw new GatewayError(tActive('store.wb.videoUploadFailed'));
    }
    return {
      url: uploaded.fileUrl,
      ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
      expiresAt: uploaded.expiresAt,
      ...(uploaded.retentionClass ? { retentionClass: uploaded.retentionClass } : {}),
    };
  };
  const cacheKey = buildScopedVideoSourceCacheKey(
    params.scope ?? getCurrentStorageScope(),
    params.uri,
  );
  if (cacheKey && params.forceReupload) {
    localVideoUploadCache.deleteKey(cacheKey);
  }
  const uploaded = cacheKey
    ? await localVideoUploadCache.getOrStart(cacheKey, doUpload)
    : await doUpload();
  return {
    fileUrl: uploaded.url,
    ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
    expiresAt: uploaded.expiresAt,
    bytes: resolvedBytes,
    mimeType: resolvedMime,
  };
}

function isRefVideoReadyWithoutUpload(
  refVideo: MediaVideoMeta,
  scope: IdentityStorageScope | null,
): boolean {
  const hasLocalFallback =
    typeof refVideo.uri === 'string' &&
    !refVideo.uri.startsWith('http') &&
    !refVideo.uri.startsWith('mock://');
  if (
    resolveReusableRemoteUrl({
      remoteUrl: refVideo.uploadedGatewayUrl,
      expiresAt: refVideo.uploadedGatewayUrlExpiresAt,
      hasLocalFallback,
    })
  ) {
    return true;
  }
  if (
    refVideo.sourceKind === 'explore' ||
    (refVideo.sourceKind === 'work' && isDirectHttpMediaUrl(refVideo.uri)) ||
    isOwnedGatewayReferenceUrl(refVideo.uri, getApiBaseUrl(), getMediaBaseUrl())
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
}): Promise<{
  fileUrl: string;
  fileId?: string;
  expiresAt?: number;
  localUri: string;
  bytes: number;
  mimeType: string;
  normalized: boolean;
}> {
  const { refVideo } = params;
  const fallbackMime = refVideo.container === 'mov' ? 'video/quicktime' : 'video/mp4';
  let bypassRemoteShortcut = false;

  const hasLocalFallback =
    typeof refVideo.uri === 'string' &&
    !refVideo.uri.startsWith('http') &&
    !refVideo.uri.startsWith('mock://');
  const reusableUploadedUrl = resolveReusableRemoteUrl({
    remoteUrl: refVideo.uploadedGatewayUrl,
    expiresAt: refVideo.uploadedGatewayUrlExpiresAt,
    hasLocalFallback,
  });
  if (reusableUploadedUrl) {
    if (!refVideo.normalizedVerified && shouldCheckLocalVideoForNormalization(refVideo.uri)) {
      const inspection = await inspectLocalVideoGatewayCompliance(refVideo.uri);
      if (inspection && !inspection.compliant) {
        bypassRemoteShortcut = true;
      }
    }
    if (!bypassRemoteShortcut) {
      return {
        fileUrl: reusableUploadedUrl,
        expiresAt: refVideo.uploadedGatewayUrlExpiresAt,
        localUri: refVideo.uri,
        bytes: refVideo.bytes ?? 0,
        mimeType: refVideo.mimeType ?? fallbackMime,
        normalized: false,
      };
    }
  }
  if (
    !bypassRemoteShortcut &&
    (refVideo.sourceKind === 'explore' ||
      (refVideo.sourceKind === 'work' && isDirectHttpMediaUrl(refVideo.uri)) ||
      isOwnedGatewayReferenceUrl(refVideo.uri, getApiBaseUrl(), getMediaBaseUrl()))
  ) {
    return {
      fileUrl: refVideo.uri,
      localUri: refVideo.uri,
      bytes: refVideo.bytes ?? 0,
      mimeType: refVideo.mimeType ?? fallbackMime,
      normalized: false,
    };
  }

  let localVideoUri = refVideo.uri;
  let knownBytes = refVideo.bytes;
  let knownMime = refVideo.mimeType;
  let effectiveContainer: 'mp4' | 'mov' = refVideo.container === 'mov' ? 'mov' : 'mp4';
  let effectiveFileName = refVideo.fileName;
  let didNormalize = false;

  const doResolveAndUpload = async (): Promise<UploadedRemoteFile> => {
    if (isDirectHttpMediaUrl(localVideoUri)) {
      const downloaded = await downloadExtractedVideoToCache({
        downloadUrl: refVideo.downloadUrl || localVideoUri,
        expiresAt: refVideo.mediaExpiresAt,
        container: effectiveContainer,
        cacheKey: refVideo.sourcePlatform ?? 'ref',
      });
      localVideoUri = downloaded.localUri;
      knownBytes = downloaded.bytes;
      knownMime = downloaded.mimeType;
    }

    const normalized = await normalizeReferenceVideoForGateway({
      localUri: localVideoUri,
      fileName: effectiveFileName,
      mimeType: knownMime,
      bytes: knownBytes,
    });
    localVideoUri = normalized.uri;
    effectiveFileName = normalized.fileName;
    effectiveContainer = normalized.container;
    knownMime = normalized.mimeType;
    if (normalized.bytes && normalized.bytes > 0) {
      knownBytes = normalized.bytes;
    }
    didNormalize = normalized.normalized;

    const videoMeta = await resolveLocalFileMeta({
      uri: localVideoUri,
      knownBytes,
      knownMime,
      fallbackMime: effectiveContainer === 'mov' ? 'video/quicktime' : 'video/mp4',
    });
    if (videoMeta.bytes <= 0) {
      throw new GatewayError(tActive('store.wb.refVideoReadFailed'));
    }
    knownBytes = videoMeta.bytes;
    knownMime = videoMeta.mimeType;
    const safeFileName = buildSafeVideoUploadFileName(
      effectiveFileName,
      effectiveContainer,
      refVideo.sourcePlatform,
    );
    const uploadedVid = await uploadLocalMediaToGateway({
      token: params.token,
      localUri: localVideoUri,
      fileName: safeFileName,
      mimeType: videoMeta.mimeType,
      fileSize: videoMeta.bytes,
      purpose: 'influencer_app_reference_video',
    });
    if (!uploadedVid.fileUrl) {
      throw new GatewayError(tActive('store.wb.refVideoUploadFailed'));
    }
    return {
      url: uploadedVid.fileUrl,
      ...(uploadedVid.fileId ? { fileId: uploadedVid.fileId } : {}),
      expiresAt: uploadedVid.expiresAt,
      ...(uploadedVid.retentionClass ? { retentionClass: uploadedVid.retentionClass } : {}),
    };
  };

  const cacheKey = buildScopedVideoSourceCacheKey(
    params.scope ?? getCurrentStorageScope(),
    refVideo.uri,
  );
  if (bypassRemoteShortcut && cacheKey) {
    localVideoUploadCache.deleteKey(cacheKey);
  }
  const uploaded = cacheKey
    ? await localVideoUploadCache.getOrStart(cacheKey, doResolveAndUpload)
    : await doResolveAndUpload();

  return {
    fileUrl: uploaded.url,
    ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
    expiresAt: uploaded.expiresAt,
    localUri: localVideoUri,
    bytes: knownBytes ?? 0,
    mimeType: knownMime ?? (effectiveContainer === 'mov' ? 'video/quicktime' : 'video/mp4'),
    normalized: didNormalize,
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
  if (isStudioSheetViewMode(input.outputViewMode)) {
    return MEDIA_ASSETS.starmiroMultiview360 as number;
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

function resolveStylingSubjectItems(
  input: Pick<StylingGenerationInput, 'subjectUri' | 'remoteSubjectUrl' | 'subjectMeta' | 'subjectItems'>,
): StylingSubjectUploadInput[] {
  if (input.subjectItems && input.subjectItems.length > 0) {
    return input.subjectItems;
  }
  return input.subjectUri
    ? [{ uri: input.subjectUri, remoteUrl: input.remoteSubjectUrl, meta: input.subjectMeta }]
    : [];
}

function lookupIdentityRemoteExpiry(
  identities: readonly StreamerIdentity[],
  subject: Pick<StylingSubjectUploadInput, 'uri' | 'remoteUrl' | 'remoteUrlExpiresAt'>,
): number | undefined {
  if (subject.remoteUrlExpiresAt !== undefined) {
    return subject.remoteUrlExpiresAt;
  }
  if (!subject.remoteUrl) return undefined;
  for (const identity of identities) {
    if (!identity.remoteShots || !identity.remoteShotExpiresAt) continue;
    for (const slot of ['front', 'half', 'full', 'side_full'] as const) {
      if (
        identity.remoteShots[slot] === subject.remoteUrl &&
        identity.remoteShotExpiresAt[slot] !== undefined
      ) {
        return identity.remoteShotExpiresAt[slot];
      }
    }
  }
  return undefined;
}

function areStylingUploadsReadyInCache(
  input: StylingGenerationInput,
  scope: IdentityStorageScope | null,
  identities: readonly StreamerIdentity[] = [],
): boolean {
  const isStudioSheet = input.source !== 'retouch' && isStudioSheetViewMode(input.outputViewMode);
  const subjects = resolveStylingSubjectItems(input);
  if (subjects.length === 0) return false;
  for (const subject of subjects) {
    const hasLocalFallback =
      typeof subject.uri === 'string' &&
      !subject.uri.startsWith('http') &&
      !subject.uri.startsWith('mock://');
    const reusableRemote = resolveReusableRemoteUrl({
      remoteUrl: subject.remoteUrl,
      expiresAt: lookupIdentityRemoteExpiry(identities, subject),
      hasLocalFallback,
    });
    const ready =
      Boolean(reusableRemote) ||
      (typeof subject.uri === 'string' && subject.uri.startsWith('http')) ||
      (() => {
        const key = buildScopedLocalUploadCacheKey(scope, subject.uri);
        return Boolean(key && localImageUploadCache.peekResolved(key));
      })();
    if (!ready) return false;
  }

  if (input.source === 'retouch' && input.retouchReferenceUploads?.length) {
    for (const ref of input.retouchReferenceUploads) {
      if (ref.publicAsset) {
        continue;
      }
      if (typeof ref.uri === 'string' && ref.uri.startsWith('http')) {
        continue;
      }
      const key = buildScopedLocalUploadCacheKey(scope, ref.uri);
      if (!key || !localImageUploadCache.peekResolved(key)) {
        return false;
      }
    }
    return true;
  }

  if (input.customUploadSlots) {
    for (const [slotKey, custom] of Object.entries(input.customUploadSlots)) {
      if (!custom) continue;
      if (isStudioSheet && !isSlotAllowedInThreeView(slotKey as StylingRefSlot)) continue;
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
            fail_reason: err.message || tActive('currency.insufficient'),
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

  const persistStyleHistoryRecordAsync = async (
    targetScope: IdentityStorageScope | null,
    dim: StyleDimensionId,
    storedItem: StyleReferenceHistoryItem,
    evictedItems: StyleReferenceHistoryItem[],
  ) => {
    const oldSourceUri = storedItem.sourceUri;
    const oldExtractedUri = storedItem.extractedUri;
    const [persistedSourceUri, persistedExtractedUri] = await Promise.all([
      storedItem.sourceUri
        ? persistStyleReferenceFile({
            itemId: storedItem.id,
            role: 'src',
            sourceUri: storedItem.sourceUri,
            mimeType: storedItem.sourceMimeType ?? storedItem.mimeType,
          })
        : Promise.resolve(storedItem.sourceUri),
      storedItem.extractedUri
        ? persistStyleReferenceFile({
            itemId: storedItem.id,
            role: 'ext',
            sourceUri: storedItem.extractedUri,
            mimeType: 'image/png',
          })
        : Promise.resolve(storedItem.extractedUri),
    ]);

    const copiedDraft: Pick<StyleReferenceHistoryItem, 'uri' | 'sourceUri' | 'extractedUri'> = {
      uri:
        storedItem.viewMode === 'extracted' && persistedExtractedUri
          ? persistedExtractedUri
          : persistedSourceUri,
      sourceUri: persistedSourceUri,
      extractedUri: persistedExtractedUri,
    };

    if (targetScope !== getCurrentStorageScope()) {
      deletePersistedStyleReferenceFiles(
        [copiedDraft],
        collectStyleRefHistoryPersistedFileNames(get().styleReferenceHistory),
      );
      return;
    }

    const stillExists = (get().styleReferenceHistory[dim] ?? []).some(
      (entry) => entry.id === storedItem.id,
    );
    if (!stillExists) {
      deletePersistedStyleReferenceFiles(
        [copiedDraft],
        collectStyleRefHistoryPersistedFileNames(get().styleReferenceHistory),
      );
      return;
    }

    const didChangeUri =
      persistedSourceUri !== oldSourceUri || persistedExtractedUri !== oldExtractedUri;

    if (didChangeUri) {
      if (oldSourceUri && persistedSourceUri && oldSourceUri !== persistedSourceUri) {
        const fromKey = buildScopedLocalUploadCacheKey(targetScope, oldSourceUri);
        const toKey = buildScopedLocalUploadCacheKey(targetScope, persistedSourceUri);
        if (fromKey && toKey) {
          localImageUploadCache.transferKey(fromKey, toKey);
        }
      }
      if (oldExtractedUri && persistedExtractedUri && oldExtractedUri !== persistedExtractedUri) {
        const fromKey = buildScopedLocalUploadCacheKey(targetScope, oldExtractedUri);
        const toKey = buildScopedLocalUploadCacheKey(targetScope, persistedExtractedUri);
        if (fromKey && toKey) {
          localImageUploadCache.transferKey(fromKey, toKey);
        }
      }
      set((curr) => {
        const nextHistory = patchStyleReferenceHistoryItem(
          curr.styleReferenceHistory,
          dim,
          storedItem.id,
          (entry) => {
            const nextSource = persistedSourceUri || entry.sourceUri;
            const nextExtracted = persistedExtractedUri ?? entry.extractedUri;
            const nextUri =
              entry.viewMode === 'extracted' && nextExtracted ? nextExtracted : nextSource;
            return {
              ...entry,
              uri: nextUri,
              sourceUri: nextSource,
              ...(nextExtracted ? { extractedUri: nextExtracted } : {}),
            };
          },
        );
        const activeCustom = curr.styleCustomImages[dim];
        const nextCustomImages =
          activeCustom?.id === storedItem.id
            ? {
                ...curr.styleCustomImages,
                [dim]: {
                  ...activeCustom,
                  uri:
                    curr.styleExtracts[dim]?.viewMode === 'extracted' && persistedExtractedUri
                      ? persistedExtractedUri
                      : persistedSourceUri,
                },
              }
            : curr.styleCustomImages;
        const activeRec = curr.styleExtracts[dim];
        const nextExtracts =
          activeCustom?.id === storedItem.id && activeRec
            ? {
                ...curr.styleExtracts,
                [dim]: {
                  ...activeRec,
                  sourceUri: persistedSourceUri || activeRec.sourceUri,
                  ...(persistedExtractedUri ? { extractedUri: persistedExtractedUri } : {}),
                },
              }
            : curr.styleExtracts;
        return {
          styleReferenceHistory: nextHistory,
          styleCustomImages: nextCustomImages,
          styleExtracts: nextExtracts,
        };
      });
    }

    const latestHistory = get().styleReferenceHistory;
    await savePersistedStyleReferenceHistory(targetScope, latestHistory);

    if (evictedItems.length > 0) {
      deletePersistedStyleReferenceFiles(
        evictedItems,
        collectStyleRefHistoryPersistedFileNames(latestHistory),
      );
    }

    if (
      oldSourceUri &&
      persistedSourceUri !== oldSourceUri &&
      !isStyleUriProtected(oldSourceUri)
    ) {
      cleanupCapturedFrameFile(oldSourceUri);
    }
  };

  return {
  hydratedScope: null,
  identities: IS_INITIAL_LIVE ? [] : pinDefaultIdentityFirst(createInitialIdentities(), 'id_knit'),
  defaultIdentityId: IS_INITIAL_LIVE ? '' : 'id_knit',
  selectedIdentityId: IS_INITIAL_LIVE ? null : 'id_knit',
  studioEntryMode: 'fresh',
  studioPrefillIdentityId: null,
  studioInitialSubject: null,
  stylingGeneration: null,
  stylingHistory: [],

  refVideo: IS_INITIAL_LIVE ? null : getDefaultRefVideo(),
  activeStyleDim: 'outfit',
  styleOverrides: { ...DEFAULT_STYLE_OVERRIDES },
  styleCustomImages: {},
  styleExtracts: {},
  styleReferenceHistory: createEmptyStyleReferenceHistory(),
  styleDefaults: {},
  publicStyleSelections: {},
  publicStyleAssets: {},
  styleSelectionOrder: [],
  remakeCustomPrompt: '',
  remakeCustomImages: [],
  remakeScrollTarget: null,
  remakeAutoOpenPicker: false,
  remakeSearchPickSeq: 0,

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
  recentSearches: [],
  hotSearchKeywords: resolveHotSearchDisplayList([], 8, getActiveLocaleSnapshot()),
  hotSearchesLoaded: false,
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
  works: IS_INITIAL_LIVE ? [] : INITIAL_STARMIR_WORKS,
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
  tasksConsecutiveSyncErrors: 0,
  recentlyCompletedTaskIds: {},
  latestTaskCompletionNotice: null,
  pendingPreviewTaskId: null,

  upscaleVideoSource: null,
  upscaleImageSource: null,

  pricingConfig: DEFAULT_PRICING_CONFIG,
  imageModelPricesUsd: {},
  imageModelVersionPricesUsd: {},
  videoResolutionPricesUsd: {},
  videoQualityTierPricesUsd: {},
  pendingMultiviewTaskIds: {},
  pendingAutoDefaultIdentityTaskIds: {},
  onboardingReadyIdentityId: null,
  cloudFileStatusMap: {},
  syncingAssetKeys: {},

  async hydrateForSession(mode, token, opts) {
    const isGuest = opts?.isGuest ?? (mode === 'live' && !token);
    const accountKey = opts?.accountKey ?? null;
    const targetScope = resolveIdentityStorageScope({
      dataMode: mode,
      isGuest,
      token,
      accountKey,
    });
    const hydrateKey = `${mode}|${token ?? ''}|${isGuest}|${targetScope ?? ''}`;
    if (
      activeHydrateKey === hydrateKey &&
      (get().hydratedScope === targetScope || activeHydratePromise !== null)
    ) {
      return activeHydratePromise ?? Promise.resolve();
    }
    activeHydrateKey = hydrateKey;
    const reqEpoch = ++hydrateSessionEpoch;
    const run = (async () => {
    try {
    if (deferredHydrationTimer) {
      clearTimeout(deferredHydrationTimer);
      deferredHydrationTimer = null;
    }
    deferredHydrationInFlight = null;
    bumpSyncTasksEpoch();

    const currentStyle = get();
    const prevScope = currentStyle.hydratedScope;
    const scopeChanged = prevScope !== targetScope;
    if (scopeChanged) {
      deferredHydrationLoadedScope = null;
    }
    protectedStyleSessionUris.clear();
    cancelAllStyleExtractRuns(currentStyle.styleExtracts);
    const overrides = { ...currentStyle.styleOverrides };
    const nextPublicAssets = mode === 'mock' ? {} : { ...currentStyle.publicStyleAssets };
    const nextStyleCustomImages: StyleCustomImages = scopeChanged
      ? {}
      : { ...currentStyle.styleCustomImages };
    for (const dim of Object.keys(overrides) as StyleDimensionId[]) {
      const preset = overrides[dim];
      if (!preset || preset === FOLLOW_STYLE_OVERRIDE_ID) continue;
      if (preset === CUSTOM_STYLE_OVERRIDE_ID) {
        if (scopeChanged) {
          overrides[dim] = FOLLOW_STYLE_OVERRIDE_ID;
        }
        continue;
      }
      const selected = currentStyle.publicStyleSelections[dim];
      if ((mode === 'live' && (selected?.market !== getPublicAssetMarket() || publicStyleReferenceKey(selected.ref) !== preset)) ||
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
      resetWorkCacheRuntimeState(prevScope);
      exploreCategoryCache.clear();
      optimisticSubmissionJobs.clear();
      generatingMultiViewTaskIds.clear();
      localImageUploadCache.clearAll();
      localVideoUploadCache.clearAll();
      feedEventQueue.clear();
      exploreFeedRequestEpoch += 1;
      cloudFileProbeEpoch += 1;
      lastCloudFileProbeAt = 0;
      inFlightHistoryPreuploads.clear();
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
      styleCustomImages: nextStyleCustomImages,
      styleExtracts: {},
      publicStyleAssets: nextPublicAssets,
      styleSelectionOrder: syncStyleSelectionOrder(
        currentStyle.styleSelectionOrder,
        overrides,
        nextStyleCustomImages,
        {},
      ),
      ...(scopeChanged
        ? {
            styleReferenceHistory: createEmptyStyleReferenceHistory(),
            styleDefaults: {},
          }
        : {}),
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
            studioInitialSubject: null,
            stylingGeneration: null,
            stylingHistory: [],
            hiddenWorkIds: [],
            workMediaCacheEntries: {},
            tasksConsecutiveSyncErrors: 0,
            recentlyCompletedTaskIds: {},
            latestTaskCompletionNotice: null,
            pendingPreviewTaskId: null,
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
            recentSearches: [],
            hotSearchKeywords: resolveHotSearchDisplayList([], 8, getActiveLocaleSnapshot()),
            hotSearchesLoaded: false,
            sessionSignals: [],
            tasksSyncError: null,
            tasksLoadedOnce: false,
            tasksPage: 0,
            tasksTotal: null,
            tasksHasMore: false,
            localVideoMetaByTaskId: {},
            pendingMultiviewTaskIds: {},
            pendingAutoDefaultIdentityTaskIds: {},
            onboardingReadyIdentityId: null,
          }
        : {}),
    });

    // Paint cached Explore feed immediately without blocking behind unrelated storage reads.
    const exploreCachePromise =
      mode === 'live' ? loadExploreFeedCache(targetScope) : Promise.resolve(null);
    if (mode === 'live') {
      void exploreCachePromise.then((earlyCachedExplore) => {
        if (
          reqEpoch !== hydrateSessionEpoch ||
          !earlyCachedExplore ||
          earlyCachedExplore.templates.length === 0 ||
          get().liveExploreTemplates.length > 0
        ) {
          return;
        }
        set({
          liveExploreTemplates: earlyCachedExplore.templates,
          exploreCategories: earlyCachedExplore.categories,
          exploreTemplatesCategory: 'recommended',
          exploreFeedMode: earlyCachedExplore.feedMode,
          exploreLoaded: true,
        });
      });
    }

    const [
      persisted,
      persistedHiddenIds,
      persistedLocalWorks,
      workCache,
      persistedPrefs,
      persistedFavorites,
      cachedExplore,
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
      exploreCachePromise,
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
      if (activeHydrateKey === hydrateKey && reqEpoch === hydrateSessionEpoch) {
        activeHydrateKey = null;
      }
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

    deferredHydrationTarget = {
      scope: targetScope,
      mode,
      epoch: reqEpoch,
      scopeChanged,
    };
    const scheduleDeferred = () => {
      if (deferredHydrationLoadedScope === targetScope) return;
      if (deferredHydrationTimer) {
        clearTimeout(deferredHydrationTimer);
      }
      deferredHydrationTimer = setTimeout(() => {
        deferredHydrationTimer = null;
        void get().ensureDeferredHydration();
      }, 50);
      if (
        typeof (deferredHydrationTimer as unknown as { unref?: () => void }).unref === 'function'
      ) {
        (deferredHydrationTimer as unknown as { unref: () => void }).unref();
      }
    };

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
        tasksConsecutiveSyncErrors: 0,
        recentlyCompletedTaskIds: {},
        latestTaskCompletionNotice: null,
        pendingPreviewTaskId: null,
        pricingConfig: DEFAULT_PRICING_CONFIG,
        videoResolutionPricesUsd: {},
        videoQualityTierPricesUsd: {},
        exploreError: false,
        userPreferences: persistedPrefs,
        preferencesLoaded: true,
        favoriteTemplates: persistedFavorites,
        favoritesLoaded: true,
        gatewayCapabilities: { ...DEFAULT_GATEWAY_CAPABILITIES },
        pendingMultiviewTaskIds: {},
        pendingAutoDefaultIdentityTaskIds: {},
        onboardingReadyIdentityId: null,
        stylingGeneration: null,
        cloudFileStatusMap: {},
        syncingAssetKeys: {},
      });
      scheduleDeferred();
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
    if (workCache) {
      lastPersistedSnapshotKey = buildSnapshotSignature(workCache.cachedTasks);
    }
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
      localImageUploadCache.clearAll();
      localVideoUploadCache.clearAll();
    }
    const shouldSeedExploreCache = Boolean(
      cachedExplore &&
        cachedExplore.templates.length > 0 &&
        get().liveExploreTemplates.length === 0,
    );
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
      ...(shouldSeedExploreCache && cachedExplore
        ? {
            liveExploreTemplates: cachedExplore.templates,
            exploreCategories: cachedExplore.categories,
            exploreTemplatesCategory: 'recommended',
            exploreFeedMode: cachedExplore.feedMode,
            exploreLoaded: true,
          }
        : {}),
      optimisticTasks: preservedOptimistic,
      localWorks: mergedLocalWorks,
      works: mergeWorksWithOptimisticTasks(preservedOptimistic, mergedLocalWorks, baseLiveWorks),
      tasksSyncError: null,
      tasksLoadMoreError: null,
      loadingMoreTasks: false,
      ...(scopeChanged || !token
        ? {
            tasksConsecutiveSyncErrors: 0,
            recentlyCompletedTaskIds: {},
            latestTaskCompletionNotice: null,
            pendingPreviewTaskId: null,
          }
        : {}),
      ...(!token || scopeChanged || onlyDemoWorks
        ? { tasksPage: 0, tasksTotal: null, tasksHasMore: false }
        : {}),
      ...(token ? {} : { tasksLoadedOnce: false }),
      localVideoMetaByTaskId: !token ? {} : get().localVideoMetaByTaskId,
      ...(scopeChanged || !token ? { cloudFileStatusMap: {}, syncingAssetKeys: {} } : {}),
    });

    scheduleDeferred();

    const jobs: Promise<unknown>[] = [get().loadLiveExplore()];
    if (token) {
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
    } catch (err) {
      if (activeHydrateKey === hydrateKey && reqEpoch === hydrateSessionEpoch) {
        activeHydrateKey = null;
      }
      throw err;
    }
    })();
    activeHydratePromise = run;
    try {
      await run;
    } finally {
      if (activeHydratePromise === run) {
        activeHydratePromise = null;
      }
    }
  },

  async ensureDeferredHydration() {
    const target = deferredHydrationTarget;
    if (!target || deferredHydrationLoadedScope === target.scope) {
      return;
    }
    if (deferredHydrationInFlight) {
      await deferredHydrationInFlight;
      return;
    }
    if (deferredHydrationTimer) {
      clearTimeout(deferredHydrationTimer);
      deferredHydrationTimer = null;
    }

    const { scope: targetScope, mode, epoch: reqEpoch, scopeChanged } = target;
    const run = (async () => {
      const cleanupTasks: Promise<unknown>[] = [];
      if (!legacyStorageCleanedThisSession) {
        legacyStorageCleanedThisSession = true;
        cleanupTasks.push(
          clearLegacyUnscopedIdentityStorage(),
          clearLegacyUnscopedHiddenWorksStorage(),
        );
      }
      const [persistedStyleHistory, persistedStyleDefaults, persistedRecentSearches] =
        await Promise.all([
          loadPersistedStyleReferenceHistory(targetScope),
          loadPersistedStyleDefaults(targetScope),
          loadStoredRecentSearches(targetScope),
          ...cleanupTasks,
        ]);

      if (reqEpoch !== hydrateSessionEpoch || getCurrentStorageScope() !== targetScope) {
        return;
      }

      const mergedStyleHistory = filterStyleReferenceHistoryForScope(
        scopeChanged
          ? persistedStyleHistory
          : mergeStyleReferenceHistoryByDim(get().styleReferenceHistory, persistedStyleHistory),
        targetScope,
      );

      const mockPresetIdsByDim: Record<StyleDimensionId, string[]> | undefined =
        mode === 'mock'
          ? {
              outfit: STYLE_PRESETS.outfit
                .map((p) => p.id)
                .filter((id) => id !== FOLLOW_STYLE_OVERRIDE_ID),
              hair: STYLE_PRESETS.hair
                .map((p) => p.id)
                .filter((id) => id !== FOLLOW_STYLE_OVERRIDE_ID),
              accessory: STYLE_PRESETS.accessory
                .map((p) => p.id)
                .filter((id) => id !== FOLLOW_STYLE_OVERRIDE_ID),
              scene: STYLE_PRESETS.scene
                .map((p) => p.id)
                .filter((id) => id !== FOLLOW_STYLE_OVERRIDE_ID),
            }
          : undefined;
      const market = getPublicAssetMarket();
      const validatedDefaults = validateStyleDefaults({
        defaults: persistedStyleDefaults,
        scope: targetScope,
        history: mergedStyleHistory,
        mockPresetIdsByDim,
        expectedMarket: market,
      });
      const resolvedStyleDefaults: StyleDefaultsByDim = scopeChanged
        ? filterStyleDefaultsForScope(
            { ...validatedDefaults.validDefaults, ...get().styleDefaults },
            targetScope,
            market,
          )
        : get().styleDefaults;
      if (validatedDefaults.prunedDims.length > 0 && targetScope) {
        void savePersistedStyleDefaults(targetScope, resolvedStyleDefaults);
      }
      const currentAfterAsync = get();
      const draftWithDefaults = scopeChanged
        ? applyStyleDefaultsToDraft({
            defaults: resolvedStyleDefaults,
            history: mergedStyleHistory,
            currentOverrides: currentAfterAsync.styleOverrides,
            currentCustomImages: currentAfterAsync.styleCustomImages,
            currentExtracts: currentAfterAsync.styleExtracts,
            currentPublicSelections: currentAfterAsync.publicStyleSelections,
            currentPublicAssets: currentAfterAsync.publicStyleAssets,
            currentSelectionOrder: currentAfterAsync.styleSelectionOrder,
            onlyUnselectedDims: true,
            expectedMarket: market,
          })
        : null;

      deferredHydrationLoadedScope = targetScope;
      set({
        recentSearches: persistedRecentSearches,
        styleReferenceHistory: mergedStyleHistory,
        ...(scopeChanged
          ? {
              styleDefaults: resolvedStyleDefaults,
              ...(draftWithDefaults
                ? {
                    styleOverrides: draftWithDefaults.styleOverrides,
                    styleCustomImages: draftWithDefaults.styleCustomImages,
                    styleExtracts: draftWithDefaults.styleExtracts,
                    publicStyleSelections: draftWithDefaults.publicStyleSelections,
                    publicStyleAssets: draftWithDefaults.publicStyleAssets,
                    styleSelectionOrder: draftWithDefaults.styleSelectionOrder,
                  }
                : {}),
            }
          : {}),
      });

      if (mode !== 'live') return;
      const publicDefaultEntries = STYLE_DIMENSION_ORDER.map((dim) => ({
        dim,
        entry: resolvedStyleDefaults[dim],
      })).filter(
        (
          row,
        ): row is {
          dim: StyleDimensionId;
          entry: Extract<StyleDefaultEntry, { kind: 'public' }>;
        } => row.entry?.kind === 'public',
      );
      if (publicDefaultEntries.length === 0) return;

      const results = await Promise.allSettled(
        publicDefaultEntries.map(async ({ dim, entry }) => ({
          dim,
          entry,
          outcome: await gatewayApi.verifyPublicStyleReference(entry.selection.ref),
        })),
      );
      if (reqEpoch !== hydrateSessionEpoch || getCurrentStorageScope() !== targetScope) {
        return;
      }
      let defaultsChanged = false;
      let nextDefaults: StyleDefaultsByDim = { ...get().styleDefaults };
      const stateSnapshot = get();
      let nextOverrides = stateSnapshot.styleOverrides;
      let nextPublicSelections = stateSnapshot.publicStyleSelections;
      let nextPublicAssets = stateSnapshot.publicStyleAssets;
      let nextOrder = stateSnapshot.styleSelectionOrder;
      let draftChanged = false;

      for (const settled of results) {
        if (settled.status !== 'fulfilled') continue;
        const { dim, entry, outcome } = settled.value;
        const currentDefault = nextDefaults[dim];
        if (getStyleDefaultKey(currentDefault) !== getStyleDefaultKey(entry)) {
          continue;
        }
        const refKey = publicStyleReferenceKey(entry.selection.ref);

        if (outcome.status === 'valid' && currentDefault?.kind === 'public') {
          if (outcome.url !== currentDefault.selection.imageUrl) {
            const updatedSelection: PublicStyleSelection = {
              ...currentDefault.selection,
              imageUrl: outcome.url,
            };
            nextDefaults = {
              ...nextDefaults,
              [dim]: {
                ...currentDefault,
                selection: updatedSelection,
              },
            };
            defaultsChanged = true;
            const activeSel = nextPublicSelections[dim];
            if (
              nextOverrides[dim] === refKey &&
              activeSel &&
              publicStyleReferenceKey(activeSel.ref) === refKey
            ) {
              nextPublicSelections = {
                ...nextPublicSelections,
                [dim]: updatedSelection,
              };
              draftChanged = true;
            }
          }
          continue;
        }

        if (outcome.status === 'unavailable') {
          const pruned = { ...nextDefaults };
          delete pruned[dim];
          nextDefaults = pruned;
          defaultsChanged = true;
          if (nextOverrides[dim] === refKey) {
            nextOverrides = { ...nextOverrides, [dim]: FOLLOW_STYLE_OVERRIDE_ID };
            const selCopy = { ...nextPublicSelections };
            delete selCopy[dim];
            nextPublicSelections = selCopy;
            const assetCopy = { ...nextPublicAssets };
            delete assetCopy[dim];
            nextPublicAssets = assetCopy;
            nextOrder = updateStyleSelectionOrder(nextOrder, dim, false);
            draftChanged = true;
          }
        }
      }

      if (defaultsChanged || draftChanged) {
        set({
          ...(defaultsChanged ? { styleDefaults: nextDefaults } : {}),
          ...(draftChanged
            ? {
                styleOverrides: nextOverrides,
                publicStyleSelections: nextPublicSelections,
                publicStyleAssets: nextPublicAssets,
                styleSelectionOrder: nextOrder,
              }
            : {}),
        });
        if (defaultsChanged && targetScope) {
          void savePersistedStyleDefaults(targetScope, nextDefaults);
        }
      }
    })();

    deferredHydrationInFlight = run;
    try {
      await run;
    } finally {
      if (deferredHydrationInFlight === run) {
        deferredHydrationInFlight = null;
      }
    }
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

  dismissOnboardingReadySheet() {
    set({ onboardingReadyIdentityId: null });
  },

  async analyzeLiveScreenshotAsync(input) {
    const startScope = getCurrentStorageScope();
    const auth = useAuthStore.getState();
    const currentPrefs = get().userPreferences ?? createDefaultUserPreferences();
    try {
      let result = null;
      if (auth.dataMode === 'mock') {
        await new Promise((resolve) => setTimeout(resolve, 900));
        if (getCurrentStorageScope() !== startScope) return;
        result = buildMockScreenshotAnalysis(currentPrefs.creatorRole);
      } else if (
        auth.dataMode === 'live' &&
        !auth.isGuest &&
        auth.token &&
        input.remoteImageUrl
      ) {
        const dto = await gatewayApi.analyzeProfileScreenshot(auth.token, {
          image_url: input.remoteImageUrl,
          creator_role: toGatewayCreatorRole(currentPrefs.creatorRole),
          creator_track: currentPrefs.creatorRole,
          surface: 'app',
        });
        if (getCurrentStorageScope() !== startScope) return;
        result = parseScreenshotAnalysisDto(dto);
      }
      if (!result || getCurrentStorageScope() !== startScope) return;
      const latestPrefs = get().userPreferences ?? createDefaultUserPreferences();
      await get().saveUserPreferences({
        ...latestPrefs,
        ...(result.framing ? { detectedFraming: result.framing } : {}),
        ...(result.inferredStyleTags.length > 0
          ? { inferredStyleTags: result.inferredStyleTags }
          : {}),
        updatedAt: Date.now(),
      });
    } catch {
      // Non-blocking background enrichment: timeout or unsupported endpoint falls back silently.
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
      const cachedCategory = !opts.refresh ? exploreCategoryCache.get(targetCategory) : undefined;
      const shouldResetTemplates =
        !cachedCategory &&
        shouldResetExploreTemplatesOnCategoryLoad(state.exploreTemplatesCategory, targetCategory);
      set({
        exploreCategory: targetCategory,
        ...(cachedCategory
          ? {
              liveExploreHero: cachedCategory.hero,
              liveExploreTemplates: cachedCategory.templates,
              exploreTemplatesCategory: targetCategory,
              exploreCategories:
                cachedCategory.categories.length > 0
                  ? cachedCategory.categories
                  : state.exploreCategories,
              exploreCursor: cachedCategory.cursor,
              exploreHasMore: cachedCategory.hasMore,
              exploreFeedMode: cachedCategory.feedMode,
              exploreLoaded: true,
            }
          : shouldResetTemplates
            ? {
                liveExploreTemplates: [],
                exploreTemplatesCategory: null,
                exploreCursor: null,
                exploreHasMore: false,
              }
            : {}),
        loadingExplore: !cachedCategory,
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
        rememberExploreCategoryCache(targetCategory, {
          hero: visibleHero,
          templates: visibleItems,
          categories: nextCategories,
          cursor: mapped.nextCursor,
          hasMore: mapped.hasMore,
          feedMode: mapped.feedMode,
          savedAt: Date.now(),
        });
        if (targetCategory === 'recommended' && visibleItems.length > 0) {
          void saveExploreFeedCache(getCurrentStorageScope(), {
            feedMode: mapped.feedMode,
            categories: nextCategories,
            templates: visibleItems,
          });
        }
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
        const hasVisibleSameCategory =
          get().liveExploreTemplates.length > 0 &&
          get().exploreTemplatesCategory === targetCategory;
        if (!hasVisibleSameCategory) {
          set({ exploreError: true });
        }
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

  async resolveSharedTemplateById(templateId) {
    if (!isValidShareTemplateId(templateId)) {
      return { status: 'not_found' };
    }
    const id = templateId.trim();
    const auth = useAuthStore.getState();

    if (auth.dataMode === 'mock') {
      const mockCatalog = [...VIDEO_REF_TEMPLATES, ...HERO_TEMPLATES];
      const direct = mockCatalog.find((item) => item.id === id);
      if (direct) {
        return { status: 'found', template: direct };
      }
      const fromFav = resolveFavoriteCatalogTemplates(
        get().favoriteTemplates,
        mockCatalog,
        'mock',
      ).find((item) => item.id === id);
      return fromFav ? { status: 'found', template: fromFav } : { status: 'not_found' };
    }

    const cachedFeedItem = get().liveExploreTemplates.find((item) => item.id === id);
    if (cachedFeedItem) {
      return { status: 'found', template: cachedFeedItem };
    }

    const cachedFavItem = resolveFavoriteCatalogTemplates(
      get().favoriteTemplates,
      get().liveExploreTemplates,
      'live',
    ).find((item) => item.id === id);
    if (cachedFavItem) {
      return { status: 'found', template: cachedFavItem };
    }

    const apiBaseUrl = getApiBaseUrl();
    try {
      const raw = await gatewayApi.fetchExploreTemplateById(auth.token, id);
      const itemCandidate =
        raw && typeof raw === 'object' && 'item' in raw
          ? (raw.item as GatewayExploreItem | undefined)
          : (raw as GatewayExploreItem | undefined);
      const mapped = itemCandidate ? mapGatewayExploreItem(itemCandidate, apiBaseUrl) : null;
      if (mapped && mapped.id === id) {
        return { status: 'found', template: mapped };
      }
      return { status: 'not_found' };
    } catch (err) {
      if (err instanceof GatewayError && err.status === 404) {
        try {
          const snapshot = await gatewayApi.fetchExplore(auth.token);
          const { allTemplates } = mapExploreSnapshotToTemplates(snapshot, apiBaseUrl);
          const matched = allTemplates.find((item) => item.id === id);
          return matched ? { status: 'found', template: matched } : { status: 'not_found' };
        } catch {
          return { status: 'error', message: tActive('store.wb.templateLoadFailed') };
        }
      }
      return { status: 'error', message: tActive('store.wb.templateLoadFailed') };
    }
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

  addRecentSearch(query) {
    const next = upsertRecentSearchList(get().recentSearches, query);
    set({ recentSearches: next });
    void saveStoredRecentSearches(getCurrentStorageScope(), next);
  },

  removeRecentSearch(query) {
    const next = removeRecentSearchItem(get().recentSearches, query);
    set({ recentSearches: next });
    void saveStoredRecentSearches(getCurrentStorageScope(), next);
  },

  clearRecentSearches() {
    set({ recentSearches: [] });
    void saveStoredRecentSearches(getCurrentStorageScope(), []);
  },

  async loadHotSearchKeywords(force = false) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live') {
      const curated = resolveHotSearchDisplayList([], 8, getActiveLocaleSnapshot());
      set({ hotSearchKeywords: curated, hotSearchesLoaded: true });
      return curated;
    }
    if (!force && get().hotSearchesLoaded && get().hotSearchKeywords.length > 0) {
      return get().hotSearchKeywords;
    }
    const startMode = auth.dataMode;
    const startScope = getCurrentStorageScope();
    const headers = buildLinkImportTelemetryHeaders({
      clientSurface: Platform.OS,
      appVersion: Constants.expoConfig?.version ?? '1.0.0',
    });
    try {
      const res = await gatewayApi.fetchExploreHotSearches(auth.token, 8, headers);
      const mapped = mapGatewayHotSearchResponse(res);
      const resolved = resolveHotSearchDisplayList(mapped, 8, getActiveLocaleSnapshot());
      if (
        useAuthStore.getState().dataMode === startMode &&
        getCurrentStorageScope() === startScope
      ) {
        set({ hotSearchKeywords: resolved, hotSearchesLoaded: true });
      }
      return resolved;
    } catch {
      const fallback = resolveHotSearchDisplayList([], 8, getActiveLocaleSnapshot());
      if (
        useAuthStore.getState().dataMode === startMode &&
        getCurrentStorageScope() === startScope
      ) {
        set({ hotSearchKeywords: fallback, hotSearchesLoaded: false });
      }
      return fallback;
    }
  },

  async reportTemplateSearchQuery({ query, resultCount, source }) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live') {
      return { recorded: false, queuedForCrawl: false };
    }
    try {
      const deviceId = await getOrCreateInstallDeviceId();
      const headers = {
        ...buildLinkImportTelemetryHeaders({
          clientSurface: Platform.OS,
          appVersion: Constants.expoConfig?.version ?? '1.0.0',
        }),
        'X-Starmiro-Device-Id': deviceId,
      };
      const res = await gatewayApi.recordExploreSearchQuery(
        auth.token,
        {
          query,
          result_count: Math.max(0, Math.round(resultCount)),
          source,
        },
        headers,
      );
      return {
        recorded: Boolean(res?.recorded),
        queuedForCrawl: Boolean(res?.queued_for_crawl),
      };
    } catch {
      return { recorded: false, queuedForCrawl: false };
    }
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
      if (optionsData && typeof optionsData === 'object') {
        useReferralStore.getState().setOptionsCapability(
          (optionsData as { referral?: unknown }).referral,
        );
      }
      const current = get();
      const merged = mergeRefreshedLivePricing(
        {
          pricingConfig: current.pricingConfig,
          imageModelPricesUsd: current.imageModelPricesUsd,
          imageModelVersionPricesUsd: current.imageModelVersionPricesUsd,
          videoResolutionPricesUsd: current.videoResolutionPricesUsd,
          videoQualityTierPricesUsd: current.videoQualityTierPricesUsd,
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
        videoQualityTierPricesUsd: merged.videoQualityTierPricesUsd,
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
    useToastStore.getState().show(tActive('store.wb.defaultSetNamed', { name: target.name }), 'success');
  },

  selectIdentityForRemake(id) {
    set({ selectedIdentityId: id });
  },

  prepareStudio(studioEntryMode, identityId, initialSubject) {
    set({
      studioEntryMode,
      studioPrefillIdentityId:
        studioEntryMode === 'prefill'
          ? (identityId ?? get().selectedIdentityId ?? get().defaultIdentityId)
          : null,
      studioInitialSubject: initialSubject ?? null,
    });
  },

  clearStylingGeneration() {
    set({ stylingGeneration: null });
  },

  preuploadLocalImage(source, opts) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) {
      return Promise.resolve();
    }
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) {
      return Promise.resolve();
    }
    const cacheKey = buildScopedLocalUploadCacheKey(scope, source);
    if (!cacheKey) {
      return Promise.resolve();
    }
    return uploadLocalOrAssetImageToGateway({
      token: auth.token,
      source,
      tag: opts?.tag ?? 'styling-preupload',
      knownMeta: opts?.knownMeta,
      scope,
    }).then(
      () => undefined,
      () => undefined,
    );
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
          !resolveReusableRemoteUrl({
            remoteUrl: latestSource.uploadedGatewayUrl,
            expiresAt: latestSource.uploadedGatewayUrlExpiresAt,
            hasLocalFallback: true,
          })
        ) {
          set({
            upscaleVideoSource: {
              ...latestSource,
              ...(res.bytes > 0 ? { bytes: res.bytes } : {}),
              mimeType: res.mimeType,
              uploadedGatewayUrl: res.fileUrl,
              ...(res.fileId ? { uploadedGatewayFileId: res.fileId } : {}),
              ...(res.expiresAt !== undefined
                ? { uploadedGatewayUrlExpiresAt: res.expiresAt }
                : {}),
            },
          });
        }
      })
      .catch(() => undefined);
  },

  preuploadRefVideo(refVideo, opts) {
    const auth = useAuthStore.getState();
    if (!refVideo || auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    if (!opts?.force && !shouldEagerPreuploadLocalVideo(refVideo.bytes)) return;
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
        if (
          latestRef &&
          latestRef.uri === refVideo.uri &&
          !resolveReusableRemoteUrl({
            remoteUrl: latestRef.uploadedGatewayUrl,
            expiresAt: latestRef.uploadedGatewayUrlExpiresAt,
            hasLocalFallback: true,
          })
        ) {
          set({
            refVideo: {
              ...latestRef,
              uri: res.normalized ? res.localUri : latestRef.uri,
              ...(res.bytes > 0 ? { bytes: res.bytes } : {}),
              mimeType: res.mimeType,
              uploadedGatewayUrl: res.fileUrl,
              normalizedVerified: true,
              ...(res.fileId ? { uploadedGatewayFileId: res.fileId } : {}),
              ...(res.expiresAt !== undefined
                ? { uploadedGatewayUrlExpiresAt: res.expiresAt }
                : {}),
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
    if (
      resolveReusableRemoteUrl({
        remoteUrl: item.remoteUrl,
        expiresAt: item.remoteUrlExpiresAt,
        hasLocalFallback: true,
      }) ||
      typeof item.uri !== 'string' ||
      item.uri.startsWith('http') ||
      item.uri.startsWith('mock://')
    ) {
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
      .then((uploaded) => {
        if (getCurrentStorageScope() !== scope || useAuthStore.getState().token !== activeToken) {
          return;
        }
        const latestSource = get().upscaleImageSource;
        if (latestSource?.kind === 'local') {
          let changed = false;
          const nextItems = latestSource.items.map((entry) => {
            if (
              entry.uri === item.uri &&
              !resolveReusableRemoteUrl({
                remoteUrl: entry.remoteUrl,
                expiresAt: entry.remoteUrlExpiresAt,
                hasLocalFallback: true,
              })
            ) {
              changed = true;
              return {
                ...entry,
                remoteUrl: uploaded.url,
                ...(uploaded.expiresAt !== undefined
                  ? { remoteUrlExpiresAt: uploaded.expiresAt }
                  : {}),
              };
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
    const resolvedSubjects = resolveStylingSubjectItems(input);
    if (
      resolvedSubjects.length === 0 ||
      (auth.dataMode === 'live' && resolvedSubjects.some((item) => typeof item.uri !== 'string'))
    ) {
      useToastStore.getState().show(tActive('styling.uploadSubjectFirst'), 'error');
      return false;
    }
    const primarySubject = resolvedSubjects[0];

    const caps = get().gatewayCapabilities.styling;
    const tierSpec = resolveStylingTierSpec(input.tierId, caps);
    const tierModelSpec = caps?.models?.find((m) => m.id === tierSpec.modelId);
    const retouchRefSlot = resolveRetouchReferenceSlot(auth.dataMode, caps);
    const retouchUploads =
      input.source === 'retouch' ? (input.retouchReferenceUploads ?? []) : [];
    const pricing = get().pricingConfig;
    const quoted = quoteStylingGenerationCredits({
      tierSpec,
      groupRatio: pricing.groupRatio,
      imageModelPricesUsd: get().imageModelPricesUsd,
      imageModelVersionPricesUsd: get().imageModelVersionPricesUsd,
    });

    const isStudioSheet = input.source !== 'retouch' && isStudioSheetViewMode(input.outputViewMode);
    const effectiveOutputViewMode: StylingOutputViewMode = isStudioSheet
      ? input.outputViewMode!
      : 'single';
    const sheetModeLabel = getStylingOutputViewModeLabel(effectiveOutputViewMode);
    const defaultSheetTitle =
      effectiveOutputViewMode === 'six_view'
        ? tActive('store.wb.sheetTitleSix')
        : tActive('store.wb.sheetTitleThree');
    const effectiveAspectRatio: IdentityAspectRatio = isStudioSheet
      ? THREE_VIEW_LOCKED_ASPECT_RATIO
      : input.aspectRatio;

    const preCheckRefs: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
    if (input.references) {
      for (const [slotKey, ref] of Object.entries(input.references)) {
        const slot = slotKey as StylingRefSlot;
        if (isStudioSheet && !isSlotAllowedInThreeView(slot)) continue;
        if (ref && isVisualReferenceAccepted(ref)) {
          preCheckRefs[slot] = ref;
        }
      }
    }
    if (retouchUploads.length === 0 && input.customUploadSlots) {
      for (const [slotKey, custom] of Object.entries(input.customUploadSlots)) {
        const slot = slotKey as StylingRefSlot;
        if (isStudioSheet && !isSlotAllowedInThreeView(slot)) continue;
        if (custom) {
          preCheckRefs[slot] = {
            slot,
            url: 'https://placeholder.invalid/ref.jpg',
          };
        }
      }
    }
    const preCheckRetouchRefs: StylingReferenceInput[] =
      input.source === 'retouch' && retouchUploads.length > 0
        ? retouchUploads.flatMap((item, idx): StylingReferenceInput[] => {
            if (item.publicAsset) {
              return [
                {
                  slot: item.publicAsset.usage,
                  url: typeof item.uri === 'string' ? item.uri : '',
                  market: getPublicAssetMarket(),
                  template_id: item.publicAsset.asset_id,
                  revision: item.publicAsset.revision,
                  variant: item.publicAsset.variant,
                  title: item.title || tActive('styling.cloudAssetDefault'),
                },
              ];
            }
            if (!retouchRefSlot) return [];
            return [
              {
                slot: retouchRefSlot,
                url: `https://placeholder.invalid/retouch-ref-${idx}.jpg`,
                title: item.title || tActive('styling.retouchRefDefault'),
              },
            ];
          })
        : [];
    const budget = resolveStylingImageBudget({
      mode: input.source === 'retouch' ? 'retouch' : 'styling',
      dataMode: auth.dataMode,
      capabilities: caps,
      modelSpec: tierModelSpec,
      subjectCount: resolvedSubjects.length,
      customUploadCount: Object.keys(preCheckRefs).length,
      retouchReferenceCount: preCheckRetouchRefs.length,
      hasRetouchRefSlot: Boolean(retouchRefSlot),
    });

    const recipePresetId = input.recipePresetId ?? input.presetId;
    const preCheckPrompt = compileStylingRecipePrompt({
      source: input.source,
      outputViewMode: effectiveOutputViewMode,
      presetId: recipePresetId,
      selection: input.selection,
      references: preCheckRefs,
      cloudArtStyle: input.cloudArtStyle,
      customUploadSlots: retouchUploads.length > 0 ? undefined : input.customUploadSlots,
      makeupIntensity: input.makeupIntensity,
      retouchReferenceCount: preCheckRetouchRefs.length,
      userPrompt: input.prompt,
      taxonomy: auth.dataMode === 'live' ? caps?.taxonomy : undefined,
      preserveUnselectedOriginal: true,
    });

    const preCheck = compileStylingRequestPayload({
      mediaBaseUrl: getMediaBaseUrl(),
      mode: input.source === 'retouch' ? 'retouch' : undefined,
      outputViewMode: effectiveOutputViewMode,
      subjectImages: resolvedSubjects.map(
        (_, idx) => `https://placeholder.invalid/subject-${idx}.jpg`,
      ),
      selection: input.selection,
      references: preCheckRefs,
      ...(preCheckRetouchRefs.length > 0 ? { retouchReferences: preCheckRetouchRefs } : {}),
      maxSubjectImages: budget.maxSubjectImages,
      maxRetouchReferences: budget.maxRetouchReferences,
      maxTotalImages: budget.maxTotalImages,
      retouchSupportsMultipleReferences: budget.retouchSupportsMultipleReferences,
      presetId: input.presetId,
      prompt: preCheckPrompt,
      aspectRatio: effectiveAspectRatio,
      ...(input.framing && !isStudioSheet ? { framing: input.framing } : {}),
      modelId: tierSpec.modelId,
      modelVersion: tierSpec.modelVersion,
      resolution: tierSpec.resolution,
      taxonomy: caps?.taxonomy,
      models: caps?.models,
      supportedReferenceSlots: auth.dataMode === 'live' ? caps?.referenceSlots : undefined,
      supportedModes: resolveStylingSupportedModes(auth.dataMode, caps),
      locale: getActiveLocaleSnapshot(),
    });
    if (!preCheck.ok) {
      useToastStore.getState().show(preCheck.reason, 'error');
      return false;
    }

    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const rawTitle = (input.title || '').trim();
    const historyTitle = isStudioSheet
      ? rawTitle &&
        rawTitle !== '定制妆造' &&
        rawTitle !== '人物三视图' &&
        rawTitle !== '人物六视图' &&
        rawTitle !== 'Custom Look' &&
        rawTitle !== '3-View Sheet' &&
        rawTitle !== '6-View Sheet'
        ? `${rawTitle} ${sheetModeLabel}`
        : defaultSheetTitle
      : rawTitle || tActive('store.wb.newLookFallback');

    const useFreeOnboardingSingleView = Boolean(
      input.autoSaveAsDefaultIdentity &&
        effectiveOutputViewMode === 'single' &&
        canUseFreeOnboardingSingleView(auth.billingMe, {
          outputViewMode: effectiveOutputViewMode,
          isOnboardingGuide: true,
          modelId: tierSpec.modelId,
          resolution: tierSpec.resolution,
        }),
    );

    if (auth.dataMode === 'mock') {
      const dailyFree = shouldShowDailyFreeStylingBadge(auth.billingMe, {
        modelId: tierSpec.modelId,
        resolution: tierSpec.resolution,
      });
      if (useFreeOnboardingSingleView && auth.billingMe) {
        useAuthStore.setState({
          billingMe: {
            ...auth.billingMe,
            onboarding: {
              free_multiview_2k_available: false,
              free_single_view_1k_available: false,
              status: 'consumed',
            },
          },
        });
      } else if (dailyFree.free && auth.billingMe) {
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

      if (input.autoSaveAsDefaultIdentity) {
        void get().analyzeLiveScreenshotAsync({});
      }

      const taskId = createIdempotentRequestId('styl', makeHexToken());
      const newTask = normalizeGatewayTask({
        task_id: taskId,
        kind: 'styling',
        status: 'running',
        progress: 25,
        title: historyTitle,
        image_uri: primarySubject.uri,
        input: {
          ...(input.source === 'retouch' || isStudioSheet ? { mode: 'retouch' as const } : {}),
          model: tierSpec.modelId,
          ...(tierSpec.modelVersion ? { model_version: tierSpec.modelVersion } : {}),
          resolution: tierSpec.resolution,
          aspect_ratio: effectiveAspectRatio,
          ...(input.framing && !isStudioSheet ? { framing: input.framing } : {}),
          ...(!isStudioSheet && input.presetId ? { preset_id: input.presetId } : {}),
          ...(preCheckPrompt ? { prompt: preCheckPrompt } : {}),
        },
        params: [
          input.source === 'retouch'
            ? tActive('store.wb.retouchTaskTitle')
            : isStudioSheet
              ? sheetModeLabel
              : tActive('store.wb.stylingTaskTitle'),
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
            cover: primarySubject.uri,
          },
        },
      }));
      useToastStore
        .getState()
        .show(
          input.source === 'retouch'
            ? tActive('store.wb.retouchSubmitted')
            : tActive('store.wb.stylingSubmitted'),
          'success',
        );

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
          subjectUri: primarySubject.uri,
          taskId,
          modelId: tierSpec.modelId,
          ...(tierSpec.modelVersion ? { modelVersion: tierSpec.modelVersion } : {}),
          resolution: tierSpec.resolution,
          aspectRatio: effectiveAspectRatio,
          ...(input.framing && !isStudioSheet ? { framing: input.framing } : {}),
          ...(!isStudioSheet && input.presetId ? { presetId: input.presetId } : {}),
          selection: input.selection,
          references: input.references ?? {},
          ...(input.prompt?.trim() ? { prompt: input.prompt.trim() } : {}),
        };
        const succeededTask: InfluencerTask = {
          ...current,
          progress: 100,
          status: 'succeeded',
          image_uri: resultAsset,
        };
        let savedIdentities: StreamerIdentity[] | null = null;
        let savedDefaultId: string | null = null;
        const prevWorksForLifecycle = get().works;
        const nextWorksList = prevWorksForLifecycle.map((w) =>
          w.task_id === taskId ? succeededTask : w,
        );
        const lifecyclePatch = computeTaskLifecyclePatch(prevWorksForLifecycle, nextWorksList, {
          token: null,
          scope: 'mock',
          prevRecentlyCompleted: get().recentlyCompletedTaskIds,
          suppressNotice: Boolean(input.autoSaveAsDefaultIdentity),
        });
        set((s) => {
          const nextWorks = s.works.map((w) =>
            w.task_id === taskId ? succeededTask : w,
          );
          const nextHistory = [
            newEntry,
            ...s.stylingHistory.filter((h) => h.id !== taskId),
          ].slice(0, 12);
          if (!input.autoSaveAsDefaultIdentity) {
            return {
              works: nextWorks,
              stylingHistory: nextHistory,
              ...lifecyclePatch,
            };
          }
          const existingIdentity = s.identities.find(
            (x) => x.id === `gw_${taskId}` || x.gatewayTaskId === taskId,
          );
          const identityRecord =
            existingIdentity ?? buildIdentityFromCompletedTask(succeededTask);
          if (!identityRecord) {
            return {
              works: nextWorks,
              stylingHistory: nextHistory,
              ...lifecyclePatch,
            };
          }
          const nextIdentities = pinDefaultIdentityFirst(
            existingIdentity ? s.identities : [identityRecord, ...s.identities],
            identityRecord.id,
          );
          savedIdentities = nextIdentities;
          savedDefaultId = identityRecord.id;
          return {
            works: nextWorks,
            stylingHistory: nextHistory,
            identities: nextIdentities,
            defaultIdentityId: identityRecord.id,
            selectedIdentityId: identityRecord.id,
            onboardingReadyIdentityId: identityRecord.id,
            ...lifecyclePatch,
          };
        });
        if (savedIdentities && savedDefaultId) {
          void savePersistedIdentities('mock', savedIdentities, savedDefaultId);
        }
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
      useToastStore.getState().show(tActive('store.wb.creationDisabled'), 'error');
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
      imageUri: input.subjectItems?.[0]?.uri ?? input.subjectUri,
      source: input.source,
      outputViewMode: effectiveOutputViewMode,
      modelId: tierSpec.modelId,
      modelLabel: getIdentityModelMeta(tierSpec.modelId).label,
      modelVersion: tierSpec.modelVersion,
      resolution: tierSpec.resolution,
      aspectRatio: effectiveAspectRatio,
      ...(input.framing && !isStudioSheet ? { framing: input.framing } : {}),
      presetId: isStudioSheet ? undefined : input.presetId,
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
        fallbackErrorMessage: tActive('store.wb.stylingFailed'),
        isUploadsReady: (scope) =>
          areStylingUploadsReadyInCache(input, scope, get().identities),
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          const capsNow = get().gatewayCapabilities.styling;
          const tierSpecNow = resolveStylingTierSpec(input.tierId, capsNow);
          const tierModelSpecNow = capsNow?.models?.find((m) => m.id === tierSpecNow.modelId);
          const retouchSlotNow = resolveRetouchReferenceSlot(
            useAuthStore.getState().dataMode,
            capsNow,
          );
          const recipePresetNow = input.recipePresetId ?? input.presetId;

          const customEntries =
            retouchUploads.length === 0 && input.customUploadSlots
              ? Object.entries(input.customUploadSlots).filter(
                  (
                    entry,
                  ): entry is [
                    string,
                    NonNullable<(typeof input.customUploadSlots)[StylingRefSlot]>,
                  ] =>
                    Boolean(entry[1]) &&
                    (!isStudioSheet || isSlotAllowedInThreeView(entry[0] as StylingRefSlot)),
                )
              : [];

          const identitiesAtStart = get().identities;
          const subjectsPromise = runWithConcurrencyLimit(
            resolvedSubjects,
            DEFAULT_UPLOAD_CONCURRENCY,
            async (subject) => {
              const hasLocalFallback =
                typeof subject.uri === 'string' &&
                !subject.uri.startsWith('http') &&
                !subject.uri.startsWith('mock://');
              const cachedExpiresAt = lookupIdentityRemoteExpiry(identitiesAtStart, subject);
              const reusableRemote = resolveReusableRemoteUrl({
                remoteUrl: subject.remoteUrl,
                expiresAt: cachedExpiresAt,
                hasLocalFallback,
              });
              if (reusableRemote) {
                return {
                  subject,
                  url: reusableRemote,
                  expiresAt: cachedExpiresAt,
                  freshlyUploaded: false,
                  hasLocalFallback,
                };
              }
              const uploaded = await uploadLocalOrAssetImageToGateway({
                token,
                source: subject.uri,
                tag: 'styling-subject',
                knownMeta: subject.meta,
                scope,
              });
              return {
                subject,
                url: uploaded?.url ?? '',
                expiresAt: uploaded?.expiresAt,
                freshlyUploaded: true,
                hasLocalFallback,
              };
            },
          );

          const refsPromise = runWithConcurrencyLimit(
            customEntries,
            DEFAULT_UPLOAD_CONCURRENCY,
            async ([slotKey, custom]) => {
              const slot = slotKey as StylingRefSlot;
              const uploaded = await uploadLocalOrAssetImageToGateway({
                token,
                source: custom.uri,
                tag: `styling-ref-${slot}`,
                knownMeta: { bytes: custom.bytes, mimeType: custom.mimeType },
                scope,
              });
              return { slot, uploadedRefUrl: uploaded?.url ?? null };
            },
          );

          const pinnedRetouchPublicRefs: PublicStyleReference[] =
            input.source === 'retouch'
              ? retouchUploads.flatMap((item) => (item.publicAsset ? [item.publicAsset] : []))
              : [];
          const retouchPublicResolvePromise =
            pinnedRetouchPublicRefs.length > 0
              ? gatewayApi.resolvePublicStyleReferences(pinnedRetouchPublicRefs)
              : Promise.resolve<ReadonlyMap<string, string>>(new Map());

          const localRetouchUploads =
            input.source === 'retouch'
              ? retouchUploads.flatMap((item, index) =>
                  item.publicAsset ? [] : [{ index, item }],
                )
              : [];
          const retouchRefsPromise =
            localRetouchUploads.length > 0 && retouchSlotNow
              ? runWithConcurrencyLimit(
                  localRetouchUploads,
                  DEFAULT_UPLOAD_CONCURRENCY,
                  async ({ index, item: custom }) => {
                    const uploaded = await uploadLocalOrAssetImageToGateway({
                      token,
                      source: custom.uri,
                      tag: `styling-ref-${retouchSlotNow}`,
                      knownMeta: { bytes: custom.bytes, mimeType: custom.mimeType },
                      scope,
                    });
                    return {
                      index,
                      uploadedRefUrl: uploaded?.url ?? null,
                    };
                  },
                )
              : Promise.resolve<{ index: number; uploadedRefUrl: string | null }[]>([]);

          const [
            uploadedSubjectEntries,
            uploadedSlots,
            uploadedRetouchPairs,
            resolvedPublicUrlMap,
          ] = await Promise.all([
            subjectsPromise,
            refsPromise,
            retouchRefsPromise,
            retouchPublicResolvePromise,
          ]);
          const uploadedSubjectUrls: string[] = [];
          for (const entry of uploadedSubjectEntries) {
            if (!entry.url) {
              throw new GatewayError(tActive('store.wb.subjectUploadFailed'));
            }
            uploadedSubjectUrls.push(entry.url);
          }

          const persistPrimarySubjectRemote = (primaryUrl: string, primaryExpiresAt?: number) => {
            if (
              typeof primarySubject.uri !== 'string' ||
              primarySubject.uri.startsWith('http') ||
              !isJobActive()
            ) {
              return;
            }
            const persistScope = getCurrentStorageScope();
            const identitiesNow = get().identities;
            let changed = false;
            const nextIdentities = identitiesNow.map((x) => {
              if (x.shots.front !== primarySubject.uri && x.previewAsset !== primarySubject.uri) {
                return x;
              }
              const currentUrl = x.remoteShots?.front;
              const currentExpiry = x.remoteShotExpiresAt?.front;
              if (currentUrl === primaryUrl && currentExpiry === primaryExpiresAt) {
                return x;
              }
              changed = true;
              const nextRemoteShots = { ...x.remoteShots, front: primaryUrl };
              const nextRemoteShotExpiresAt = { ...x.remoteShotExpiresAt };
              if (primaryExpiresAt !== undefined) {
                nextRemoteShotExpiresAt.front = primaryExpiresAt;
              } else {
                delete nextRemoteShotExpiresAt.front;
              }
              return {
                ...x,
                remoteShots: nextRemoteShots,
                ...(Object.keys(nextRemoteShotExpiresAt).length > 0
                  ? { remoteShotExpiresAt: nextRemoteShotExpiresAt }
                  : {}),
              };
            });
            if (changed) {
              set({ identities: nextIdentities });
              if (isLiveAccountScope(persistScope)) {
                void savePersistedIdentities(persistScope, nextIdentities, get().defaultIdentityId);
              }
            }
          };

          persistPrimarySubjectRemote(
            uploadedSubjectEntries[0].url,
            uploadedSubjectEntries[0].expiresAt,
          );

          if (!isJobActive()) {
            return { created: null };
          }

          const resolvedRefs: Partial<Record<StylingRefSlot, StylingReferenceInput>> = {};
          if (input.references) {
            for (const [slotKey, ref] of Object.entries(input.references)) {
              const slot = slotKey as StylingRefSlot;
              if (isStudioSheet && !isSlotAllowedInThreeView(slot)) continue;
              if (ref && isVisualReferenceAccepted(ref)) {
                resolvedRefs[slot] = ref;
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
                  ? tActive('styling.retouchRefDefault')
                  : tActive('styleDock.customLabel', {
                      dim: getStylingCategoryLabelLocalized(
                        slot,
                        getStylingCategoryLabel(slot),
                        getActiveLocaleSnapshot(),
                      ),
                    }),
            };
          }
          const uploadedRetouchRefs: StylingReferenceInput[] = [];
          if (input.source === 'retouch' && retouchUploads.length > 0) {
            const uploadedRetouchByIndex = new Map<number, string | null>(
              uploadedRetouchPairs.map((pair) => [pair.index, pair.uploadedRefUrl]),
            );
            for (const [index, item] of retouchUploads.entries()) {
              if (item.publicAsset) {
                const resolvedUrl = resolvedPublicUrlMap.get(
                  publicStyleReferenceKey(item.publicAsset),
                );
                if (!resolvedUrl) {
                  throw new GatewayError(tActive('store.wb.refUnavailable'));
                }
                uploadedRetouchRefs.push({
                  slot: item.publicAsset.usage,
                  url: resolvedUrl,
                  market: getPublicAssetMarket(),
                  template_id: item.publicAsset.asset_id,
                  revision: item.publicAsset.revision,
                  variant: item.publicAsset.variant,
                  title: item.title || tActive('styling.cloudAssetDefault'),
                });
                continue;
              }
              if (!retouchSlotNow) {
                throw new GatewayError(tActive('store.wb.refSlotDisabled'));
              }
              const uploadedRefUrl = uploadedRetouchByIndex.get(index);
              if (!uploadedRefUrl) {
                throw new GatewayError(tActive('store.wb.refUploadFailed'));
              }
              uploadedRetouchRefs.push({
                slot: retouchSlotNow,
                url: uploadedRefUrl,
                title: item.title || tActive('styling.retouchRefDefault'),
              });
            }
          }

          const budgetNow = resolveStylingImageBudget({
            mode: input.source === 'retouch' ? 'retouch' : 'styling',
            dataMode: useAuthStore.getState().dataMode,
            capabilities: capsNow,
            modelSpec: tierModelSpecNow,
            subjectCount: uploadedSubjectUrls.length,
            customUploadCount: Object.keys(resolvedRefs).length,
            retouchReferenceCount: uploadedRetouchRefs.length,
            hasRetouchRefSlot: Boolean(retouchSlotNow),
          });

          markCreating();

          const compiledPrompt = compileStylingRecipePrompt({
            source: input.source,
            outputViewMode: effectiveOutputViewMode,
            presetId: recipePresetNow,
            selection: input.selection,
            references: resolvedRefs,
            cloudArtStyle: input.cloudArtStyle,
            customUploadSlots: retouchUploads.length > 0 ? undefined : input.customUploadSlots,
            makeupIntensity: input.makeupIntensity,
            retouchReferenceCount: uploadedRetouchRefs.length,
            userPrompt: input.prompt,
            taxonomy: useAuthStore.getState().dataMode === 'live' ? capsNow?.taxonomy : undefined,
            preserveUnselectedOriginal: true,
          });

          const compileStylingPayloadForUrls = (subjectUrls: string[]) =>
            compileStylingRequestPayload({
              mediaBaseUrl: getMediaBaseUrl(),
              mode: input.source === 'retouch' ? 'retouch' : undefined,
              outputViewMode: effectiveOutputViewMode,
              subjectImages: subjectUrls,
              selection: input.selection,
              references: resolvedRefs,
              ...(uploadedRetouchRefs.length > 0 ? { retouchReferences: uploadedRetouchRefs } : {}),
              maxSubjectImages: budgetNow.maxSubjectImages,
              maxRetouchReferences: budgetNow.maxRetouchReferences,
              maxTotalImages: budgetNow.maxTotalImages,
              retouchSupportsMultipleReferences: budgetNow.retouchSupportsMultipleReferences,
              presetId: input.presetId,
              prompt: compiledPrompt,
              aspectRatio: effectiveAspectRatio,
              ...(input.framing && !isStudioSheet ? { framing: input.framing } : {}),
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
              locale: getActiveLocaleSnapshot(),
            });

          const compiled = compileStylingPayloadForUrls(uploadedSubjectUrls);
          if (!compiled.ok) {
            throw new GatewayError(compiled.reason);
          }

          const useFreeOnboardingSingleViewNow = Boolean(
            input.autoSaveAsDefaultIdentity &&
              effectiveOutputViewMode === 'single' &&
              canUseFreeOnboardingSingleView(useAuthStore.getState().billingMe, {
                outputViewMode: effectiveOutputViewMode,
                isOnboardingGuide: true,
                modelId: tierSpecNow.modelId,
                resolution: tierSpecNow.resolution,
              }),
          );

          let finalSubjectUrls = uploadedSubjectUrls;
          let created: InfluencerTask;
          try {
            created = await gatewayApi.createStyling(token, {
              request_id: reqId,
              surface: 'app',
              ...(useFreeOnboardingSingleViewNow ? { use_free_onboarding_single_view: true } : {}),
              ...compiled.payload,
            });
          } catch (submitErr) {
            const staleSubjects = uploadedSubjectEntries.filter(
              (entry) =>
                !entry.freshlyUploaded &&
                entry.hasLocalFallback &&
                isTemporaryGatewayUploadUrl(entry.url),
            );
            if (!isGatewayStaleReferenceImageError(submitErr) || staleSubjects.length === 0) {
              throw submitErr;
            }
            const healedEntries = await runWithConcurrencyLimit(
              uploadedSubjectEntries,
              DEFAULT_UPLOAD_CONCURRENCY,
              async (entry) => {
                if (!staleSubjects.includes(entry)) {
                  return entry;
                }
                const reuploaded = await uploadLocalOrAssetImageToGateway({
                  token,
                  source: entry.subject.uri,
                  tag: 'styling-subject',
                  knownMeta: entry.subject.meta,
                  scope,
                  forceReupload: true,
                });
                if (!reuploaded?.url) {
                  throw submitErr;
                }
                return {
                  ...entry,
                  url: reuploaded.url,
                  expiresAt: reuploaded.expiresAt,
                  freshlyUploaded: true,
                };
              },
            );
            finalSubjectUrls = healedEntries.map((entry) => entry.url);
            persistPrimarySubjectRemote(healedEntries[0].url, healedEntries[0].expiresAt);
            const retryCompiled = compileStylingPayloadForUrls(finalSubjectUrls);
            if (!retryCompiled.ok) {
              throw submitErr;
            }
            const retryRequestId = createIdempotentRequestId('styl', makeHexToken());
            created = await gatewayApi.createStyling(token, {
              request_id: retryRequestId,
              surface: 'app',
              ...(useFreeOnboardingSingleViewNow ? { use_free_onboarding_single_view: true } : {}),
              ...retryCompiled.payload,
            });
          }

          if (input.autoSaveAsDefaultIdentity && finalSubjectUrls[0] && isJobActive()) {
            void get().analyzeLiveScreenshotAsync({ remoteImageUrl: finalSubjectUrls[0] });
          }

          return {
            created,
            localMeta: {
              title: historyTitle,
              cover: primarySubject.uri,
            },
            extraSuccessState: {
              stylingGeneration: null,
              ...(input.autoSaveAsDefaultIdentity && created?.task_id
                ? {
                    pendingAutoDefaultIdentityTaskIds: {
                      ...get().pendingAutoDefaultIdentityTaskIds,
                      [created.task_id]: true,
                    },
                  }
                : {}),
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

    const finalName = (name ?? '').trim() || entry.title || tActive('store.wb.customIdentityName');
    const newId = entry.taskId ? `gw_${entry.taskId}` : `styl_${Date.now()}`;
    const identityRecord: StreamerIdentity = {
      id: newId,
      ...(entry.taskId ? { gatewayTaskId: entry.taskId } : {}),
      name: finalName,
      shotsCount: 1,
      has360: false,
      polishLevel: 'studio',
      polishLabel: tActive('store.wb.stylingTaskTitle'),
      makeupId: entry.modelId,
      makeupLabel: getIdentityModelMeta(entry.modelId).label,
      previewAsset: entry.imageUri,
      shots: { front: entry.imageUri },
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
      .show(
        setAsDefault !== false
          ? tActive('store.wb.savedIdentityDefault')
          : tActive('store.wb.savedIdentity'),
        'success',
      );
    return identityRecord;
  },

  renameIdentity(identityId, nextName) {
    const normalized = normalizeIdentityName(nextName);
    if (!normalized) {
      useToastStore.getState().show(tActive('store.wb.nameEmpty'), 'error');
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
      useToastStore.getState().show(tActive('store.wb.setDefaultInLibrary'), 'success');
      return existing;
    }

    const record = buildIdentityFromCompletedTask(task);
    if (!record) {
      return null;
    }

    const scope = getCurrentStorageScope();
    const nextIdentities = pinDefaultIdentityFirst([record, ...currentList], record.id);
    set({
      identities: nextIdentities,
      defaultIdentityId: record.id,
      selectedIdentityId: record.id,
    });
    void savePersistedIdentities(scope, nextIdentities, record.id);
    useToastStore.getState().show(tActive('store.wb.savedIdentityDefault'), 'success');
    return record;
  },

  async importAlbumIdentity(input) {
    const { accepted, firstError } = validateAlbumIdentityCandidates(input.photos);
    if (accepted.length === 0) {
      useToastStore.getState().show(firstError || tActive('store.wb.pickValidPhoto'), 'error');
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
      for (let i = 0; i < accepted.length; i += 1) {
        const fromUri = accepted[i]?.uri;
        const toUri = persistedPhotos[i]?.uri;
        if (fromUri && toUri && fromUri !== toUri) {
          const fromKey = buildScopedLocalUploadCacheKey(startScope, fromUri);
          const toKey = buildScopedLocalUploadCacheKey(startScope, toUri);
          if (fromKey && toKey) {
            localImageUploadCache.transferKey(fromKey, toKey);
          }
        }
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
      useToastStore.getState().show(err instanceof Error ? err.message : tActive('store.wb.importIdentityFailed'), 'error');
      return null;
    } finally {
      set({ submitting: false });
    }
  },

  prepareRemake(opts = {}) {
    void get().ensureDeferredHydration();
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
    if (opts.video && !opts.video.normalizedVerified && shouldCheckLocalVideoForNormalization(opts.video.uri)) {
      const targetVideo = opts.video;
      const targetScope = getCurrentStorageScope();
      const seq = ++refVideoBgNormalizeSeq;
      void normalizeReferenceVideoForGateway({
        localUri: targetVideo.uri,
        fileName: targetVideo.fileName,
        mimeType: targetVideo.mimeType,
        bytes: targetVideo.bytes,
      })
        .then((normalized) => {
          if (seq !== refVideoBgNormalizeSeq || getCurrentStorageScope() !== targetScope) {
            return;
          }
          const curr = get().refVideo;
          if (!curr || curr.uri !== targetVideo.uri) return;
          set({
            refVideo: {
              ...curr,
              uri: normalized.uri,
              fileName: normalized.fileName,
              container: normalized.container,
              mimeType: normalized.mimeType,
              ...(normalized.bytes && normalized.bytes > 0 ? { bytes: normalized.bytes } : {}),
              normalizedVerified: true,
            },
          });
        })
        .catch(() => undefined);
    }
  },

  clearRemakeScrollTarget() {
    set({ remakeScrollTarget: null });
  },

  clearRemakeAutoOpenPicker() {
    set({ remakeAutoOpenPicker: false });
  },

  setRefVideo(refVideo) {
    set({ refVideo });
    const seq = ++refVideoBgNormalizeSeq;
    if (refVideo && !refVideo.normalizedVerified && shouldCheckLocalVideoForNormalization(refVideo.uri)) {
      const targetScope = getCurrentStorageScope();
      void normalizeReferenceVideoForGateway({
        localUri: refVideo.uri,
        fileName: refVideo.fileName,
        mimeType: refVideo.mimeType,
        bytes: refVideo.bytes,
      })
        .then((normalized) => {
          if (seq !== refVideoBgNormalizeSeq || getCurrentStorageScope() !== targetScope) {
            return;
          }
          const curr = get().refVideo;
          if (!curr || curr.uri !== refVideo.uri) return;
          set({
            refVideo: {
              ...curr,
              uri: normalized.uri,
              fileName: normalized.fileName,
              container: normalized.container,
              mimeType: normalized.mimeType,
              ...(normalized.bytes && normalized.bytes > 0 ? { bytes: normalized.bytes } : {}),
              normalizedVerified: true,
            },
          });
        })
        .catch(() => undefined);
    }
  },

  commitPickedRefVideoFromSearch(video) {
    set((state) => ({
      refVideo: video,
      remakeAutoOpenPicker: false,
      remakeSearchPickSeq: state.remakeSearchPickSeq + 1,
    }));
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
    if (selection.market !== getPublicAssetMarket() || selection.ref.usage !== PUBLIC_STYLE_USAGE[dim]) return;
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
        label: item.label || tActive('remakeSheet.customRefLabel'),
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
    const historyUris = collectStyleRefHistoryUris(curr.styleReferenceHistory);
    for (const uri of previouslyProtected) {
      if (!activeUris.has(uri) && !historyUris.has(uri)) {
        cleanupCapturedFrameFile(uri);
      }
    }
  },

  restoreStyleSessionSnapshot(snapshot) {
    protectedStyleSessionUris = new Set();
    const curr = get();
    const historyUris = collectStyleRefHistoryUris(curr.styleReferenceHistory);
    const snapshotUris = collectStyleSnapshotUris(snapshot);
    const nextOverrides: StyleOverrides = { ...snapshot.styleOverrides };
    const nextCustomImages: StyleCustomImages = { ...snapshot.styleCustomImages };
    const nextExtracts: Partial<Record<StyleDimensionId, StyleExtractRecord>> = {
      ...snapshot.styleExtracts,
    };

    for (const dim of STYLE_DIMENSION_ORDER) {
      const snapCustom = nextCustomImages[dim];
      if (
        nextOverrides[dim] === CUSTOM_STYLE_OVERRIDE_ID &&
        isStyleRefHistoryId(snapCustom?.id) &&
        !(curr.styleReferenceHistory[dim] ?? []).some((item) => item.id === snapCustom?.id)
      ) {
        nextOverrides[dim] = FOLLOW_STYLE_OVERRIDE_ID;
        delete nextCustomImages[dim];
        delete nextExtracts[dim];
      }

      const currRec = curr.styleExtracts[dim];
      const snapRec = nextExtracts[dim];
      if (currRec && currRec.requestId !== snapRec?.requestId) {
        const discardUri =
          currRec.sourceUri &&
          !snapshotUris.has(currRec.sourceUri) &&
          !historyUris.has(currRec.sourceUri)
            ? currRec.sourceUri
            : null;
        cancelStyleExtractRun(dim, discardUri);
      }
      const currCustom = curr.styleCustomImages[dim];
      if (
        currCustom?.uri &&
        !snapshotUris.has(currCustom.uri) &&
        !historyUris.has(currCustom.uri)
      ) {
        cleanupCapturedFrameFile(currCustom.uri);
      }
    }

    set({
      styleOverrides: nextOverrides,
      publicStyleSelections: { ...snapshot.publicStyleSelections },
      publicStyleAssets: { ...snapshot.publicStyleAssets },
      styleCustomImages: nextCustomImages,
      styleExtracts: nextExtracts,
      styleSelectionOrder: syncStyleSelectionOrder(
        snapshot.styleSelectionOrder,
        nextOverrides,
        nextCustomImages,
        nextExtracts,
      ),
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

  selectStyleReferenceHistoryItem(dim, historyId) {
    const targetItem = (get().styleReferenceHistory[dim] ?? []).find(
      (entry) => entry.id === historyId,
    );
    if (!targetItem) return;

    const prevRec = get().styleExtracts[dim];
    if (isStyleExtractActiveStatus(prevRec?.status) || prevRec?.status === 'failed') {
      cancelStyleExtractRun(dim);
    }

    const customItem = buildRefImageFromStyleHistory(targetItem);
    const extractRecord = buildStyleExtractRecordFromHistory(targetItem);
    const now = Date.now();
    const persistScope = getCurrentStorageScope();

    set((state) => {
      const selections = { ...state.publicStyleSelections };
      delete selections[dim];
      const nextAssets = { ...state.publicStyleAssets };
      delete nextAssets[dim];
      const nextHistory = patchStyleReferenceHistoryItem(
        state.styleReferenceHistory,
        dim,
        historyId,
        (entry) => ({ ...entry, lastUsedAt: now }),
      );
      return {
        ...applyStyleCustomImage(state.styleOverrides, state.styleCustomImages, dim, customItem),
        publicStyleSelections: selections,
        publicStyleAssets: nextAssets,
        styleExtracts: {
          ...state.styleExtracts,
          [dim]: extractRecord,
        },
        styleReferenceHistory: nextHistory,
        styleSelectionOrder: updateStyleSelectionOrder(state.styleSelectionOrder, dim, true),
      };
    });

    scheduleDebouncedStyleHistorySave(persistScope);
    const liveAuth = useAuthStore.getState();
    if (liveAuth.dataMode === 'live' && !liveAuth.isGuest && liveAuth.token) {
      get().preuploadStyleHistoryItem(dim, historyId);
    }
  },

  async probeRemakeCloudFiles(opts) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    const now = Date.now();
    if (!opts?.force && lastCloudFileProbeAt > 0 && now - lastCloudFileProbeAt < CLOUD_FILE_PROBE_THROTTLE_MS) {
      return;
    }
    const state = get();
    const candidates: { remoteFileId?: string | null; remoteUrl?: string | null }[] = [];
    const activeIdentity = state.identities.find((x) => x.id === state.selectedIdentityId);
    if (activeIdentity?.remoteShots) {
      for (const slot of ['front', 'half', 'full', 'side_full'] as ShotSlotId[]) {
        const url = activeIdentity.remoteShots[slot];
        const fid = activeIdentity.remoteShotFileIds?.[slot];
        if (url || fid) {
          candidates.push({ remoteFileId: fid, remoteUrl: url });
        }
      }
    }
    if (state.refVideo?.uploadedGatewayUrl || state.refVideo?.uploadedGatewayFileId) {
      candidates.push({
        remoteFileId: state.refVideo.uploadedGatewayFileId,
        remoteUrl: state.refVideo.uploadedGatewayUrl,
      });
    }
    for (const dim of STYLE_DIMENSION_ORDER) {
      const custom = state.styleCustomImages[dim];
      if (custom) {
        candidates.push({ remoteFileId: custom.remoteFileId, remoteUrl: custom.remoteUrl });
      }
      for (const h of state.styleReferenceHistory[dim] ?? []) {
        const eff = resolveStyleHistoryEffectiveMedia(h);
        if (eff.remoteFileId || eff.remoteUrl) {
          candidates.push({ remoteFileId: eff.remoteFileId, remoteUrl: eff.remoteUrl });
        }
      }
    }
    for (const img of state.remakeCustomImages) {
      if (img.remoteFileId || img.remoteUrl) {
        candidates.push({ remoteFileId: img.remoteFileId, remoteUrl: img.remoteUrl });
      }
    }
    const fileIds = collectProbeableFileIds(candidates);
    if (fileIds.length === 0) return;

    const reqEpoch = ++cloudFileProbeEpoch;
    lastCloudFileProbeAt = now;
    const activeToken = auth.token;
    let probeMap: Record<string, GatewayFileStatusEntry>;
    try {
      probeMap = await gatewayApi.checkFilesStatus(activeToken, fileIds);
    } catch {
      return;
    }
    const latestAuth = useAuthStore.getState();
    if (
      reqEpoch !== cloudFileProbeEpoch ||
      latestAuth.dataMode !== 'live' ||
      latestAuth.token !== activeToken ||
      getCurrentStorageScope() !== scope
    ) {
      return;
    }
    if (Object.keys(probeMap).length === 0) return;

    let historyChanged = false;
    let identitiesChanged = false;
    let customChanged = false;
    let refVideoChanged = false;
    let remakeCustomChanged = false;

    const curr = get();
    const nextCloudMap: Record<string, GatewayFileStatusEntry> = {
      ...curr.cloudFileStatusMap,
      ...probeMap,
    };

    const nextStyleHistory: StyleReferenceHistoryByDim = {
      outfit: [...curr.styleReferenceHistory.outfit],
      hair: [...curr.styleReferenceHistory.hair],
      accessory: [...curr.styleReferenceHistory.accessory],
      scene: [...curr.styleReferenceHistory.scene],
    };
    const nextStyleCustomImages: StyleCustomImages = { ...curr.styleCustomImages };
    const dimsToPreupload: { dim: StyleDimensionId; historyId: string }[] = [];

    for (const dim of STYLE_DIMENSION_ORDER) {
      nextStyleHistory[dim] = nextStyleHistory[dim].map((entry) => {
        const eff = resolveStyleHistoryEffectiveMedia(entry);
        const fid = eff.remoteFileId;
        const probe = fid ? probeMap[fid] : undefined;
        if (!probe) return entry;
        if (probe.status === 'active') {
          if (probe.expiresAt && probe.expiresAt !== eff.remoteUrlExpiresAt) {
            historyChanged = true;
            return {
              ...entry,
              remoteUrlExpiresAt: probe.expiresAt,
              ...(eff.isExtractedActive
                ? { extractedRemoteUrlExpiresAt: probe.expiresAt }
                : { sourceRemoteUrlExpiresAt: probe.expiresAt }),
            };
          }
          return entry;
        }
        const hasLocal = checkLocalUriExists(eff.uri);
        if (hasLocal && eff.remoteUrl) {
          historyChanged = true;
          const cleaned: StyleReferenceHistoryItem = {
            ...entry,
            ...(eff.isExtractedActive
              ? {
                  extractedRemoteUrl: undefined,
                  extractedRemoteFileId: undefined,
                  extractedRemoteUrlExpiresAt: undefined,
                }
              : {
                  sourceRemoteUrl: undefined,
                  sourceRemoteFileId: undefined,
                  sourceRemoteUrlExpiresAt: undefined,
                }),
            remoteUrl: undefined,
            remoteFileId: undefined,
            remoteUrlExpiresAt: undefined,
          };
          if (
            curr.styleOverrides[dim] === CUSTOM_STYLE_OVERRIDE_ID &&
            curr.styleCustomImages[dim]?.id === entry.id
          ) {
            dimsToPreupload.push({ dim, historyId: entry.id });
          }
          return cleaned;
        }
        return entry;
      });

      const custom = nextStyleCustomImages[dim];
      if (custom) {
        const fid = resolveAssetFileId(custom.remoteFileId, custom.remoteUrl);
        const probe = fid ? probeMap[fid] : undefined;
        if (probe) {
          if (probe.status === 'active' && probe.expiresAt && probe.expiresAt !== custom.remoteUrlExpiresAt) {
            nextStyleCustomImages[dim] = { ...custom, remoteUrlExpiresAt: probe.expiresAt };
            customChanged = true;
          } else if (probe.status !== 'active' && checkLocalUriExists(custom.uri) && custom.remoteUrl) {
            nextStyleCustomImages[dim] = {
              ...custom,
              remoteUrl: undefined,
              remoteFileId: undefined,
              remoteUrlExpiresAt: undefined,
            };
            customChanged = true;
          }
        }
      }
    }

    const nextIdentities = curr.identities.map((identity) => {
      if (!identity.remoteShots) return identity;
      let changed = false;
      const nextRemoteShots = { ...identity.remoteShots };
      const nextRemoteShotFileIds = { ...(identity.remoteShotFileIds ?? {}) };
      const nextRemoteShotExpiresAt = { ...(identity.remoteShotExpiresAt ?? {}) };
      for (const slot of ['front', 'half', 'full', 'side_full'] as ShotSlotId[]) {
        const url = nextRemoteShots[slot];
        const fid = resolveAssetFileId(nextRemoteShotFileIds[slot], url);
        const probe = fid ? probeMap[fid] : undefined;
        if (!probe) continue;
        if (probe.status === 'active') {
          if (probe.expiresAt && probe.expiresAt !== nextRemoteShotExpiresAt[slot]) {
            nextRemoteShotExpiresAt[slot] = probe.expiresAt;
            changed = true;
          }
        } else if (checkLocalUriExists(identity.shots[slot]) && url) {
          delete nextRemoteShots[slot];
          delete nextRemoteShotFileIds[slot];
          delete nextRemoteShotExpiresAt[slot];
          changed = true;
        }
      }
      if (!changed) return identity;
      identitiesChanged = true;
      return {
        ...identity,
        remoteShots: nextRemoteShots,
        remoteShotFileIds: nextRemoteShotFileIds,
        remoteShotExpiresAt: nextRemoteShotExpiresAt,
      };
    });

    let nextRefVideo = curr.refVideo;
    if (nextRefVideo) {
      const fid = resolveAssetFileId(nextRefVideo.uploadedGatewayFileId, nextRefVideo.uploadedGatewayUrl);
      const probe = fid ? probeMap[fid] : undefined;
      if (probe) {
        if (probe.status === 'active' && probe.expiresAt && probe.expiresAt !== nextRefVideo.uploadedGatewayUrlExpiresAt) {
          nextRefVideo = { ...nextRefVideo, uploadedGatewayUrlExpiresAt: probe.expiresAt };
          refVideoChanged = true;
        } else if (probe.status !== 'active' && checkLocalUriExists(nextRefVideo.uri) && nextRefVideo.uploadedGatewayUrl) {
          nextRefVideo = {
            ...nextRefVideo,
            uploadedGatewayUrl: undefined,
            uploadedGatewayFileId: undefined,
            uploadedGatewayUrlExpiresAt: undefined,
          };
          refVideoChanged = true;
        }
      }
    }

    const nextRemakeCustomImages = curr.remakeCustomImages.map((img) => {
      const fid = resolveAssetFileId(img.remoteFileId, img.remoteUrl);
      const probe = fid ? probeMap[fid] : undefined;
      if (!probe) return img;
      if (probe.status === 'active' && probe.expiresAt && probe.expiresAt !== img.remoteUrlExpiresAt) {
        remakeCustomChanged = true;
        return { ...img, remoteUrlExpiresAt: probe.expiresAt };
      }
      if (probe.status !== 'active' && checkLocalUriExists(img.uri) && img.remoteUrl) {
        remakeCustomChanged = true;
        return { ...img, remoteUrl: undefined, remoteFileId: undefined, remoteUrlExpiresAt: undefined };
      }
      return img;
    });

    set({
      cloudFileStatusMap: nextCloudMap,
      ...(historyChanged ? { styleReferenceHistory: nextStyleHistory } : {}),
      ...(customChanged ? { styleCustomImages: nextStyleCustomImages } : {}),
      ...(identitiesChanged ? { identities: nextIdentities } : {}),
      ...(refVideoChanged ? { refVideo: nextRefVideo } : {}),
      ...(remakeCustomChanged ? { remakeCustomImages: nextRemakeCustomImages } : {}),
    });

    if (historyChanged) {
      void savePersistedStyleReferenceHistory(scope, nextStyleHistory);
    }
    if (identitiesChanged) {
      void savePersistedIdentities(scope, nextIdentities, curr.defaultIdentityId);
    }
    for (const entry of dimsToPreupload) {
      get().preuploadStyleHistoryItem(entry.dim, entry.historyId);
    }
  },

  preuploadStyleHistoryItem(dim, historyId) {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    const item = (get().styleReferenceHistory[dim] ?? []).find((entry) => entry.id === historyId);
    if (!item) return;
    const eff = resolveStyleHistoryEffectiveMedia(item);
    const hasLocal = checkLocalUriExists(eff.uri);
    const probe = eff.remoteFileId ? get().cloudFileStatusMap[eff.remoteFileId] : undefined;
    const state = resolveAssetAvailability({
      remoteUrl: eff.remoteUrl,
      remoteFileId: eff.remoteFileId,
      remoteUrlExpiresAt: eff.remoteUrlExpiresAt,
      hasLocalFile: hasLocal,
      cloudProbe: probe,
    });
    if (state !== 'local_recoverable' || !hasLocal) return;
    const syncKey = `history:${dim}:${historyId}`;
    if (inFlightHistoryPreuploads.has(syncKey)) return;
    inFlightHistoryPreuploads.add(syncKey);
    const activeToken = auth.token;
    set((curr) => ({ syncingAssetKeys: { ...curr.syncingAssetKeys, [syncKey]: true } }));

    void uploadLocalOrAssetImageToGateway({
      token: activeToken,
      source: eff.uri,
      tag: `style-${dim}-pre`,
      knownMeta: {
        bytes: eff.isExtractedActive ? undefined : item.sourceBytes ?? item.bytes,
        mimeType: eff.isExtractedActive ? 'image/png' : item.sourceMimeType ?? item.mimeType,
      },
      scope,
    })
      .then((uploaded) => {
        if (!uploaded?.url || getCurrentStorageScope() !== scope || useAuthStore.getState().token !== activeToken) {
          return;
        }
        const curr = get();
        const nextHistory = patchStyleReferenceHistoryItem(
          curr.styleReferenceHistory,
          dim,
          historyId,
          (entry) => ({
            ...entry,
            remoteUrl: uploaded.url,
            ...(uploaded.fileId ? { remoteFileId: uploaded.fileId } : { remoteFileId: undefined }),
            ...(uploaded.expiresAt !== undefined
              ? { remoteUrlExpiresAt: uploaded.expiresAt }
              : { remoteUrlExpiresAt: undefined }),
            ...(eff.isExtractedActive
              ? {
                  extractedRemoteUrl: uploaded.url,
                  ...(uploaded.fileId
                    ? { extractedRemoteFileId: uploaded.fileId }
                    : { extractedRemoteFileId: undefined }),
                  ...(uploaded.expiresAt !== undefined
                    ? { extractedRemoteUrlExpiresAt: uploaded.expiresAt }
                    : { extractedRemoteUrlExpiresAt: undefined }),
                }
              : {
                  sourceRemoteUrl: uploaded.url,
                  ...(uploaded.fileId
                    ? { sourceRemoteFileId: uploaded.fileId }
                    : { sourceRemoteFileId: undefined }),
                  ...(uploaded.expiresAt !== undefined
                    ? { sourceRemoteUrlExpiresAt: uploaded.expiresAt }
                    : { sourceRemoteUrlExpiresAt: undefined }),
                }),
          }),
        );
        const activeCustom = curr.styleCustomImages[dim];
        const nextCustom =
          activeCustom?.id === historyId
            ? {
                ...curr.styleCustomImages,
                [dim]: {
                  ...activeCustom,
                  remoteUrl: uploaded.url,
                  ...(uploaded.fileId ? { remoteFileId: uploaded.fileId } : { remoteFileId: undefined }),
                  ...(uploaded.expiresAt !== undefined
                    ? { remoteUrlExpiresAt: uploaded.expiresAt }
                    : { remoteUrlExpiresAt: undefined }),
                },
              }
            : curr.styleCustomImages;
        const nextCloudMap = uploaded.fileId
          ? {
              ...curr.cloudFileStatusMap,
              [uploaded.fileId]: {
                status: 'active' as const,
                retentionClass: 'reusable_image' as const,
                ...(uploaded.expiresAt !== undefined ? { expiresAt: uploaded.expiresAt } : {}),
                checkedAt: Date.now(),
              },
            }
          : curr.cloudFileStatusMap;
        set({
          styleReferenceHistory: nextHistory,
          styleCustomImages: nextCustom,
          cloudFileStatusMap: nextCloudMap,
        });
        void savePersistedStyleReferenceHistory(scope, nextHistory);
      })
      .catch(() => {
        if (!checkLocalUriExists(eff.uri) && eff.remoteFileId) {
          set((curr) => ({
            cloudFileStatusMap: {
              ...curr.cloudFileStatusMap,
              [eff.remoteFileId!]: { status: 'missing', checkedAt: Date.now() },
            },
          }));
        }
      })
      .finally(() => {
        inFlightHistoryPreuploads.delete(syncKey);
        set((curr) => {
          if (!curr.syncingAssetKeys[syncKey]) return {};
          const next = { ...curr.syncingAssetKeys };
          delete next[syncKey];
          return { syncingAssetKeys: next };
        });
      });
  },

  preuploadRemakeLocalAssets() {
    const auth = useAuthStore.getState();
    if (auth.dataMode !== 'live' || auth.isGuest || !auth.token) return;
    const scope = getCurrentStorageScope();
    if (!isLiveAccountScope(scope)) return;
    const state = get();
    if (state.refVideo) {
      get().preuploadRefVideo(state.refVideo);
    }
    const activeIdentity = state.identities.find((x) => x.id === state.selectedIdentityId);
    if (activeIdentity) {
      for (const slot of ['front', 'half', 'full', 'side_full'] as ShotSlotId[]) {
        const localSrc = activeIdentity.shots[slot];
        const url = activeIdentity.remoteShots?.[slot];
        const fid = activeIdentity.remoteShotFileIds?.[slot];
        const probe = fid ? state.cloudFileStatusMap[fid] : undefined;
        if (
          localSrc &&
          checkLocalUriExists(localSrc) &&
          resolveAssetAvailability({
            remoteUrl: url,
            remoteFileId: fid,
            remoteUrlExpiresAt: activeIdentity.remoteShotExpiresAt?.[slot],
            hasLocalFile: true,
            cloudProbe: probe,
          }) === 'local_recoverable'
        ) {
          get().preuploadLocalImage(localSrc, {
            tag: `identity-${slot}-pre`,
            knownMeta: activeIdentity.shotMeta?.[slot],
          });
        }
      }
    }
    for (const dim of STYLE_DIMENSION_ORDER) {
      if (state.styleOverrides[dim] !== CUSTOM_STYLE_OVERRIDE_ID) continue;
      const custom = state.styleCustomImages[dim];
      if (!custom) continue;
      if (isStyleRefHistoryId(custom.id)) {
        get().preuploadStyleHistoryItem(dim, custom.id);
      } else if (checkLocalUriExists(custom.uri)) {
        get().preuploadLocalImage(custom.uri, {
          tag: `style-${dim}-pre`,
          knownMeta: { bytes: custom.bytes, mimeType: custom.mimeType },
        });
      }
    }
    for (const img of state.remakeCustomImages) {
      if (
        checkLocalUriExists(img.uri) &&
        !resolveReusableRemoteUrl({
          remoteUrl: img.remoteUrl,
          expiresAt: img.remoteUrlExpiresAt,
          hasLocalFallback: true,
        })
      ) {
        get().preuploadLocalImage(img.uri, {
          tag: `remake-custom-pre`,
          knownMeta: { bytes: img.bytes, mimeType: img.mimeType },
        });
      }
    }
  },

  async replaceArchivedStyleHistoryItem(dim, historyId, picked) {
    const scope = getCurrentStorageScope();
    const existing = (get().styleReferenceHistory[dim] ?? []).find((entry) => entry.id === historyId);
    if (!existing) return;
    const persistedUri = await persistStyleReferenceFile({
      itemId: historyId,
      role: 'src',
      sourceUri: picked.uri,
      mimeType: picked.mimeType,
    });
    const nextItem = replaceStyleHistoryItemMedia(existing, {
      uri: persistedUri,
      mimeType: picked.mimeType,
      bytes: picked.bytes,
      nowMs: Date.now(),
    });
    const nextCustomItem = buildRefImageFromStyleHistory(nextItem);
    const nextExtractRec = buildStyleExtractRecordFromHistory(nextItem);
    set((curr) => {
      const nextHistory = patchStyleReferenceHistoryItem(
        curr.styleReferenceHistory,
        dim,
        historyId,
        () => nextItem,
      );
      const nextCloud = { ...curr.cloudFileStatusMap };
      const oldEff = resolveStyleHistoryEffectiveMedia(existing);
      if (oldEff.remoteFileId) {
        delete nextCloud[oldEff.remoteFileId];
      }
      const nextSelections = { ...curr.publicStyleSelections };
      delete nextSelections[dim];
      const nextAssets = { ...curr.publicStyleAssets };
      delete nextAssets[dim];
      return {
        ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, nextCustomItem),
        publicStyleSelections: nextSelections,
        publicStyleAssets: nextAssets,
        styleExtracts: { ...curr.styleExtracts, [dim]: nextExtractRec },
        styleReferenceHistory: nextHistory,
        cloudFileStatusMap: nextCloud,
        styleSelectionOrder: updateStyleSelectionOrder(curr.styleSelectionOrder, dim, true),
      };
    });
    await savePersistedStyleReferenceHistory(scope, get().styleReferenceHistory);
    get().preuploadStyleHistoryItem(dim, historyId);
  },

  switchArchivedStyleHistoryToOriginal(dim, historyId) {
    const scope = getCurrentStorageScope();
    const existing = (get().styleReferenceHistory[dim] ?? []).find((entry) => entry.id === historyId);
    if (!existing || !checkLocalUriExists(existing.sourceUri)) return;
    const updated: StyleReferenceHistoryItem = {
      ...existing,
      viewMode: 'original',
      uri: existing.sourceUri,
      remoteUrl: existing.sourceRemoteUrl,
      remoteFileId: existing.sourceRemoteFileId,
      remoteUrlExpiresAt: existing.sourceRemoteUrlExpiresAt,
      lastUsedAt: Date.now(),
    };
    const nextCustomItem = buildRefImageFromStyleHistory(updated);
    const nextExtractRec = buildStyleExtractRecordFromHistory(updated);
    set((curr) => ({
      ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, nextCustomItem),
      styleExtracts: { ...curr.styleExtracts, [dim]: nextExtractRec },
      styleReferenceHistory: patchStyleReferenceHistoryItem(
        curr.styleReferenceHistory,
        dim,
        historyId,
        () => updated,
      ),
      styleSelectionOrder: updateStyleSelectionOrder(curr.styleSelectionOrder, dim, true),
    }));
    void savePersistedStyleReferenceHistory(scope, get().styleReferenceHistory);
    get().preuploadStyleHistoryItem(dim, historyId);
  },

  replaceArchivedCustomImage(imageId, picked) {
    set((curr) => {
      const target = curr.remakeCustomImages.find((img) => img.id === imageId);
      const nextCloud = { ...curr.cloudFileStatusMap };
      const oldFid = target ? resolveAssetFileId(target.remoteFileId, target.remoteUrl) : undefined;
      if (oldFid) delete nextCloud[oldFid];
      return {
        cloudFileStatusMap: nextCloud,
        remakeCustomImages: curr.remakeCustomImages.map((img) =>
          img.id === imageId
            ? {
                id: img.id,
                label: img.label,
                uri: picked.uri,
                ...(picked.mimeType ? { mimeType: picked.mimeType } : {}),
                ...(picked.bytes && picked.bytes > 0 ? { bytes: picked.bytes } : {}),
              }
            : img,
        ),
      };
    });
    get().preuploadLocalImage(picked.uri, {
      tag: 'remake-custom-pre',
      knownMeta: { bytes: picked.bytes, mimeType: picked.mimeType },
    });
  },

  removeStyleReferenceHistoryItem(dim, historyId) {
    const persistScope = getCurrentStorageScope();
    let removedEntry: StyleReferenceHistoryItem | null = null;
    let nextHistorySnapshot: StyleReferenceHistoryByDim | null = null;
    let defaultsCleared = false;
    let nextDefaultsSnapshot: StyleDefaultsByDim | null = null;

    set((state) => {
      const removed = removeStyleReferenceHistoryItemFromMap(
        state.styleReferenceHistory,
        dim,
        historyId,
      );
      if (!removed.removedItem) return {};
      removedEntry = removed.removedItem;
      nextHistorySnapshot = removed.nextHistory;

      let nextDefaults = state.styleDefaults;
      if (isHistoryItemDefault(state.styleDefaults[dim], historyId)) {
        nextDefaults = { ...state.styleDefaults };
        delete nextDefaults[dim];
        defaultsCleared = true;
        nextDefaultsSnapshot = nextDefaults;
      }

      const isActiveCustom =
        state.styleOverrides[dim] === CUSTOM_STYLE_OVERRIDE_ID &&
        state.styleCustomImages[dim]?.id === historyId;
      if (!isActiveCustom) {
        return {
          styleReferenceHistory: removed.nextHistory,
          ...(defaultsCleared ? { styleDefaults: nextDefaults } : {}),
        };
      }

      const nextExtracts = { ...state.styleExtracts };
      delete nextExtracts[dim];
      const cleared = removeStyleCustomImageState(
        state.styleOverrides,
        state.styleCustomImages,
        dim,
      );
      return {
        ...cleared,
        styleExtracts: nextExtracts,
        styleReferenceHistory: removed.nextHistory,
        ...(defaultsCleared ? { styleDefaults: nextDefaults } : {}),
        styleSelectionOrder: syncStyleSelectionOrder(
          state.styleSelectionOrder,
          cleared.styleOverrides,
          cleared.styleCustomImages,
          nextExtracts,
        ),
      };
    });

    if (!removedEntry || !nextHistorySnapshot) return;
    const latestHistory = nextHistorySnapshot;
    void savePersistedStyleReferenceHistory(persistScope, latestHistory);
    if (defaultsCleared && nextDefaultsSnapshot) {
      void savePersistedStyleDefaults(persistScope, nextDefaultsSnapshot);
    }
    deletePersistedStyleReferenceFiles(
      [removedEntry],
      collectStyleRefHistoryPersistedFileNames(latestHistory),
    );
  },

  setStyleDefault(dim, entry, opts) {
    const persistScope = getCurrentStorageScope();
    const scoped = filterStyleDefaultsForScope(
      { [dim]: entry },
      persistScope,
      getPublicAssetMarket(),
    )[dim];
    if (!scoped) return;

    const current = get();
    if (scoped.kind === 'history') {
      const exists = (current.styleReferenceHistory[dim] ?? []).some(
        (item) => item.id === scoped.historyId,
      );
      if (!exists) return;
    } else if (scoped.kind === 'mock') {
      const exists = (STYLE_PRESETS[dim] ?? []).some(
        (preset) => preset.id === scoped.presetId && preset.id !== FOLLOW_STYLE_OVERRIDE_ID,
      );
      if (!exists) return;
    }

    const nextDefaults: StyleDefaultsByDim = {
      ...current.styleDefaults,
      [dim]: scoped,
    };
    set({ styleDefaults: nextDefaults });
    void savePersistedStyleDefaults(persistScope, nextDefaults);

    if (opts?.select !== false) {
      if (scoped.kind === 'history') {
        get().selectStyleReferenceHistoryItem(dim, scoped.historyId);
      } else if (scoped.kind === 'mock') {
        get().setStyleOverride(dim, scoped.presetId);
      } else if (scoped.kind === 'public') {
        get().setPublicStyleSelection(dim, scoped.selection, scoped.asset);
      }
    }
  },

  setActiveStyleAsDefault(dim) {
    const state = get();
    const mode = useAuthStore.getState().dataMode;
    const entry = resolveDefaultStyleEntryFromActive({
      dim,
      mode,
      overrideId: state.styleOverrides[dim],
      customImage: state.styleCustomImages[dim] ?? null,
      publicSelection: state.publicStyleSelections[dim] ?? null,
      publicAsset: state.publicStyleAssets[dim] ?? null,
      historyItems: state.styleReferenceHistory[dim] ?? [],
      expectedMarket: getPublicAssetMarket(),
    });
    if (!entry) return;
    get().setStyleDefault(dim, entry, { select: false });
  },

  clearStyleDefault(dim) {
    const persistScope = getCurrentStorageScope();
    const current = get().styleDefaults;
    if (!current[dim]) return;
    const nextDefaults: StyleDefaultsByDim = { ...current };
    delete nextDefaults[dim];
    set({ styleDefaults: nextDefaults });
    void savePersistedStyleDefaults(persistScope, nextDefaults);
  },

  applyStyleDirectImage(dim, input) {
    const prevRec = get().styleExtracts[dim];
    cancelStyleExtractRun(
      dim,
      prevRec?.sourceUri && prevRec.sourceUri !== input.uri ? prevRec.sourceUri : null,
    );
    const now = Date.now();
    const persistScope = getCurrentStorageScope();
    const candidateItem: StyleReferenceHistoryItem = {
      id: createStyleRefHistoryId(dim, makeHexToken()),
      dim,
      label: getStyleRefHistoryDefaultLabel(dim, { hasExtracted: false, viewMode: 'original' }),
      sourceKind: input.sourceKind,
      uri: input.uri,
      ...(input.remoteUrl ? { remoteUrl: input.remoteUrl } : {}),
      ...(input.remoteUrl && input.remoteUrlExpiresAt !== undefined
        ? { remoteUrlExpiresAt: input.remoteUrlExpiresAt }
        : {}),
      ...(input.mimeType ? { mimeType: input.mimeType } : {}),
      ...(input.bytes !== undefined ? { bytes: input.bytes } : {}),
      sourceUri: input.uri,
      ...(input.remoteUrl ? { sourceRemoteUrl: input.remoteUrl } : {}),
      ...(input.remoteUrl && input.remoteUrlExpiresAt !== undefined
        ? { sourceRemoteUrlExpiresAt: input.remoteUrlExpiresAt }
        : {}),
      ...(input.mimeType ? { sourceMimeType: input.mimeType } : {}),
      ...(input.bytes !== undefined ? { sourceBytes: input.bytes } : {}),
      ...(input.sourceTimeSec !== undefined ? { sourceTimeSec: input.sourceTimeSec } : {}),
      ...(input.sourceDurationSec !== undefined ? { sourceDurationSec: input.sourceDurationSec } : {}),
      ...(input.sourceAspectRatio ? { sourceAspectRatio: input.sourceAspectRatio } : {}),
      viewMode: 'original',
      createdAt: now,
      lastUsedAt: now,
    };

    let storedItemForPersist: StyleReferenceHistoryItem | null = null;
    let evictedForPersist: StyleReferenceHistoryItem[] = [];

    set((state) => {
      const upserted = upsertStyleReferenceHistoryItem(
        state.styleReferenceHistory,
        candidateItem,
        MAX_STYLE_REF_HISTORY_PER_DIM,
        getStyleDefaultHistoryId(state.styleDefaults[dim]),
      );
      storedItemForPersist = upserted.storedItem;
      evictedForPersist = upserted.evictedItems;

      const customItem = buildRefImageFromStyleHistory(upserted.storedItem);
      const nextRecord = buildStyleExtractRecordFromHistory(upserted.storedItem);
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
        styleReferenceHistory: upserted.nextHistory,
        styleSelectionOrder: updateStyleSelectionOrder(state.styleSelectionOrder, dim, true),
      };
    });

    if (storedItemForPersist) {
      void persistStyleHistoryRecordAsync(
        persistScope,
        dim,
        storedItemForPersist,
        evictedForPersist,
      );
    }
  },

  async startStyleElementExtract(dim, input) {
    const auth = useAuthStore.getState();
    if (requiresLoginForAction(auth)) {
      auth.openLoginGate('generate');
      return false;
    }

    const state = get();
    if (auth.dataMode === 'live' && state.gatewayCapabilities.styleExtractAvailable === false) {
      useToastStore.getState().show(tActive('store.wb.extractUnavailable'), 'error');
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
      ...(input.remoteUrl && input.remoteUrlExpiresAt !== undefined
        ? { sourceRemoteUrlExpiresAt: input.remoteUrlExpiresAt }
        : {}),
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
          const persistScope = getCurrentStorageScope();
          let storedItemForPersist: StyleReferenceHistoryItem | null = null;
          let evictedForPersist: StyleReferenceHistoryItem[] = [];
          set((curr) => {
            const existing = curr.styleExtracts[dim];
            if (!existing || existing.requestId !== requestId) return {};
            const now = Date.now();
            const completedRecord: StyleExtractRecord = {
              ...existing,
              status: 'succeeded',
              progress: 100,
              extractedUri,
              viewMode: 'extracted',
              errorMessage: undefined,
              updatedAt: now,
            };
            const media = resolveActiveCustomRefMedia({ record: completedRecord });
            const resolvedUri = media?.uri || extractedUri;
            const candidateItem: StyleReferenceHistoryItem = {
              id: createStyleRefHistoryId(dim, makeHexToken()),
              dim,
              label: getStyleRefHistoryDefaultLabel(dim, {
                hasExtracted: true,
                viewMode: 'extracted',
              }),
              sourceKind: existing.sourceKind,
              uri: resolvedUri,
              ...(media?.mimeType ? { mimeType: media.mimeType } : {}),
              sourceUri: existing.sourceUri,
              ...(existing.sourceRemoteUrl ? { sourceRemoteUrl: existing.sourceRemoteUrl } : {}),
              ...(existing.sourceRemoteUrl && existing.sourceRemoteUrlExpiresAt !== undefined
                ? { sourceRemoteUrlExpiresAt: existing.sourceRemoteUrlExpiresAt }
                : {}),
              ...(existing.sourceMimeType ? { sourceMimeType: existing.sourceMimeType } : {}),
              ...(existing.sourceBytes !== undefined ? { sourceBytes: existing.sourceBytes } : {}),
              ...(existing.sourceTimeSec !== undefined ? { sourceTimeSec: existing.sourceTimeSec } : {}),
              ...(existing.sourceDurationSec !== undefined
                ? { sourceDurationSec: existing.sourceDurationSec }
                : {}),
              ...(existing.sourceAspectRatio
                ? { sourceAspectRatio: existing.sourceAspectRatio }
                : {}),
              extractedUri,
              viewMode: 'extracted',
              createdAt: now,
              lastUsedAt: now,
            };
            const upserted = upsertStyleReferenceHistoryItem(
              curr.styleReferenceHistory,
              candidateItem,
              MAX_STYLE_REF_HISTORY_PER_DIM,
              getStyleDefaultHistoryId(curr.styleDefaults[dim]),
            );
            storedItemForPersist = upserted.storedItem;
            evictedForPersist = upserted.evictedItems;
            const customItem: RefImageItem = {
              id: upserted.storedItem.id,
              dim,
              label: upserted.storedItem.label,
              uri: resolvedUri,
              mimeType: media?.mimeType,
            };
            return {
              ...applyStyleCustomImage(curr.styleOverrides, curr.styleCustomImages, dim, customItem),
              styleExtracts: {
                ...curr.styleExtracts,
                [dim]: completedRecord,
              },
              styleReferenceHistory: upserted.nextHistory,
            };
          });
          if (storedItemForPersist) {
            void persistStyleHistoryRecordAsync(
              persistScope,
              dim,
              storedItemForPersist,
              evictedForPersist,
            );
          }
        });
      };

      scheduleStyleExtractTimer(dim, 450, () => runMockStage(0));
      return true;
    }

    // Live Gateway Mode
    void (async () => {
      try {
        const token = activeToken as string;
        const hasLocalFallback =
          typeof input.uri === 'string' &&
          !input.uri.startsWith('http') &&
          !input.uri.startsWith('mock://');
        const reusableRemote = resolveReusableRemoteUrl({
          remoteUrl: input.remoteUrl,
          expiresAt: input.remoteUrlExpiresAt,
          hasLocalFallback,
        });
        const uploadedSource = reusableRemote
          ? { url: reusableRemote, expiresAt: input.remoteUrlExpiresAt }
          : await uploadLocalOrAssetImageToGateway({
              token,
              source: input.uri,
              tag: `style-extract-${dim}`,
              knownMeta: {
                bytes: input.bytes,
                mimeType: input.mimeType,
              },
            });
        const remoteSourceUrl = uploadedSource?.url;

        if (!remoteSourceUrl) {
          throw new GatewayError(tActive('store.wb.extractUploadFailed'));
        }
        if (!isRunActive('live')) return;

        patchRecord({
          status: 'running',
          progress: 24,
          sourceRemoteUrl: remoteSourceUrl,
          ...(uploadedSource.expiresAt !== undefined
            ? { sourceRemoteUrlExpiresAt: uploadedSource.expiresAt }
            : {}),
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
            throw new GatewayError(tActive('store.wb.extractNoImage'));
          }
          activeStyleExtractTokens.delete(dim);
          const persistScope = getCurrentStorageScope();
          let storedItemForPersist: StyleReferenceHistoryItem | null = null;
          let evictedForPersist: StyleReferenceHistoryItem[] = [];
          set((curr) => {
            const existing = curr.styleExtracts[dim];
            if (!existing || existing.requestId !== requestId) return {};
            const now = Date.now();
            const completedRecord: StyleExtractRecord = {
              ...existing,
              taskId: normalizedTask.task_id || existing.taskId,
              status: 'succeeded',
              progress: 100,
              extractedUri: resultUrl,
              extractedRemoteUrl: resultUrl,
              viewMode: 'extracted',
              errorMessage: undefined,
              updatedAt: now,
            };
            const candidateItem: StyleReferenceHistoryItem = {
              id: createStyleRefHistoryId(dim, makeHexToken()),
              dim,
              label: getStyleRefHistoryDefaultLabel(dim, {
                hasExtracted: true,
                viewMode: 'extracted',
              }),
              sourceKind: existing.sourceKind,
              uri: resultUrl,
              remoteUrl: resultUrl,
              mimeType: 'image/png',
              sourceUri: existing.sourceUri,
              ...(existing.sourceRemoteUrl ? { sourceRemoteUrl: existing.sourceRemoteUrl } : {}),
              ...(existing.sourceRemoteUrl && existing.sourceRemoteUrlExpiresAt !== undefined
                ? { sourceRemoteUrlExpiresAt: existing.sourceRemoteUrlExpiresAt }
                : {}),
              ...(existing.sourceMimeType ? { sourceMimeType: existing.sourceMimeType } : {}),
              ...(existing.sourceBytes !== undefined ? { sourceBytes: existing.sourceBytes } : {}),
              ...(existing.sourceTimeSec !== undefined ? { sourceTimeSec: existing.sourceTimeSec } : {}),
              ...(existing.sourceDurationSec !== undefined
                ? { sourceDurationSec: existing.sourceDurationSec }
                : {}),
              ...(existing.sourceAspectRatio
                ? { sourceAspectRatio: existing.sourceAspectRatio }
                : {}),
              extractedUri: resultUrl,
              extractedRemoteUrl: resultUrl,
              ...(normalizedTask.task_id || existing.taskId
                ? { extractTaskId: normalizedTask.task_id || existing.taskId }
                : {}),
              viewMode: 'extracted',
              createdAt: now,
              lastUsedAt: now,
            };
            const upserted = upsertStyleReferenceHistoryItem(
              curr.styleReferenceHistory,
              candidateItem,
              MAX_STYLE_REF_HISTORY_PER_DIM,
              getStyleDefaultHistoryId(curr.styleDefaults[dim]),
            );
            storedItemForPersist = upserted.storedItem;
            evictedForPersist = upserted.evictedItems;
            const customItem: RefImageItem = {
              id: upserted.storedItem.id,
              dim,
              label: upserted.storedItem.label,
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
              styleReferenceHistory: upserted.nextHistory,
            };
          });
          if (storedItemForPersist) {
            void persistStyleHistoryRecordAsync(
              persistScope,
              dim,
              storedItemForPersist,
              evictedForPersist,
            );
          }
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
          finishFailure(created.fail_reason || tActive('store.wb.extractFailed'));
          return;
        }

        const MAX_POLL_ATTEMPTS = 24;
        const pollNext = (attempt: number, retryAfterSec?: number) => {
          if (!isRunActive('live')) return;
          if (attempt > MAX_POLL_ATTEMPTS) {
            finishFailure(tActive('store.wb.extractTimeout'));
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
                        ? tActive('store.wb.extractLowCredits')
                        : tActive('store.wb.extractFailed')),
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
                    errorMessage: tActive('store.wb.extractSessionExpired'),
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
                  err instanceof Error ? err.message : tActive('store.wb.extractPollFailed'),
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
            ? tActive('store.wb.extractLowCreditsHint')
            : err instanceof Error
              ? err.message
              : tActive('store.wb.extractFailed');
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
    const persistScope = getCurrentStorageScope();
    let historyChanged = false;
    set((curr) => {
      const existing = curr.styleExtracts[dim];
      if (!existing) return {};
      const now = Date.now();
      const nextRecord: StyleExtractRecord = {
        ...existing,
        viewMode,
        updatedAt: now,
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
      const activeId = curr.styleCustomImages[dim]?.id || existing.requestId || `custom-${dim}`;
      const hasExtracted = Boolean(nextRecord.extractedUri || nextRecord.extractedRemoteUrl);
      const nextLabel = isStyleRefHistoryId(activeId)
        ? getStyleRefHistoryDefaultLabel(dim, { hasExtracted, viewMode })
        : (media.label || STYLE_EXTRACT_DIM_META[dim].resultLabel);
      const nextCustomItem: RefImageItem = {
        id: activeId,
        dim,
        label: nextLabel,
        uri: media.uri,
        remoteUrl: media.remoteUrl,
        ...(media.remoteUrl && media.remoteUrlExpiresAt !== undefined
          ? { remoteUrlExpiresAt: media.remoteUrlExpiresAt }
          : {}),
        mimeType: media.mimeType,
        bytes: media.bytes,
      };
      const nextHistory = isStyleRefHistoryId(activeId)
        ? patchStyleReferenceHistoryItem(
            curr.styleReferenceHistory,
            dim,
            activeId,
            (entry) => ({
              ...entry,
              label: nextLabel,
              uri: media.uri,
              ...(media.remoteUrl ? { remoteUrl: media.remoteUrl } : { remoteUrl: undefined }),
              ...(media.remoteUrl && media.remoteUrlExpiresAt !== undefined
                ? { remoteUrlExpiresAt: media.remoteUrlExpiresAt }
                : { remoteUrlExpiresAt: undefined }),
              ...(media.mimeType ? { mimeType: media.mimeType } : {}),
              ...(media.bytes !== undefined ? { bytes: media.bytes } : {}),
              viewMode,
              lastUsedAt: now,
            }),
          )
        : curr.styleReferenceHistory;
      historyChanged = nextHistory !== curr.styleReferenceHistory;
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
        styleReferenceHistory: nextHistory,
        styleSelectionOrder: updateStyleSelectionOrder(curr.styleSelectionOrder, dim, true),
      };
    });
    if (historyChanged) {
      scheduleDebouncedStyleHistorySave(persistScope);
    }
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
      useToastStore.getState().show(tActive('store.wb.selectIdentityFirst'), 'error');
      return false;
    }
    if (!state.refVideo) {
      useToastStore.getState().show(tActive('store.wb.selectRefVideoFirst'), 'error');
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
        : tActive('store.wb.styleFallback');
      useToastStore
        .getState()
        .show(
          extractGate.reason === 'failed'
            ? tActive('store.wb.dimRefFailed', { dim: dimLabel })
            : tActive('store.wb.dimRefPending', { dim: dimLabel }),
          'error',
        );
      return false;
    }

    const billableDuration = normalizeBillableVideoDurationSec(state.refVideo.durationSec);
    const hasQualityTiers = Boolean(
      state.gatewayCapabilities.videoQualityTiers &&
        Object.keys(state.gatewayCapabilities.videoQualityTiers).length > 0,
    );
    let targetResolution: VideoGenerationResolution;
    let targetQualityTier: VideoQualityTier | undefined;
    if (auth.dataMode === 'mock') {
      targetQualityTier = opts?.qualityTier ?? (opts?.resolution ? undefined : 'fast');
      targetResolution = targetQualityTier ? '720p' : (opts?.resolution ?? '720p');
    } else {
      if (!auth.token) {
        auth.openLoginGate('generate');
        return false;
      }
      if (state.gatewayCapabilities.creationEnabled === false) {
        useToastStore.getState().show(tActive('store.wb.creationDisabled'), 'error');
        return false;
      }
      if (opts?.qualityTier) {
        if (
          !isVideoQualityTierAvailable(
            opts.qualityTier,
            'live',
            state.gatewayCapabilities,
          )
        ) {
          useToastStore.getState().show(tActive('store.wb.qualityUnavailable'), 'error');
          return false;
        }
        targetResolution = '720p';
        if (hasQualityTiers) {
          targetQualityTier = opts.qualityTier;
        }
      } else if (opts?.resolution) {
        if (!isVideoResolutionAvailable(opts.resolution, 'live', state.gatewayCapabilities)) {
          useToastStore.getState().show(tActive('store.wb.qualityUnavailable'), 'error');
          return false;
        }
        targetResolution = opts.resolution;
      } else {
        const preferred = resolvePreferredVideoResolution(state.gatewayCapabilities);
        if (!preferred) {
          useToastStore.getState().show(tActive('store.wb.videoChannelUnavailable'), 'error');
          return false;
        }
        targetResolution = preferred;
      }
    }

    const pricing = state.pricingConfig;
    const tierQuote = targetQualityTier
      ? quoteRemakeVideoTierCredits({
          durationSec: billableDuration,
          tier: targetQualityTier,
          dataMode: auth.dataMode,
          pricingConfig: pricing,
          videoQualityTierPricesUsd: state.videoQualityTierPricesUsd,
          videoResolutionPricesUsd: state.videoResolutionPricesUsd,
        })
      : null;
    const quote =
      tierQuote ??
      quoteRemakeVideoCredits({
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
      useToastStore.getState().show(tActive('store.wb.repickStyleRef'), 'error');
      return false;
    }

    const refPlan = buildMotionReferencePlan({
      identity: activeIdentity,
      styleRefs,
      customRefs: state.remakeCustomImages,
    });
    if (countOmittedCustomRefImages({ plan: refPlan, customRefs: state.remakeCustomImages }) > 0) {
      useToastStore.getState().show(tActive('store.wb.refLimit10'), 'error');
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
          ...(targetQualityTier ? { quality_tier: targetQualityTier } : {}),
          duration_sec: billableDuration,
          ...(mockPrompt ? { prompt: mockPrompt } : {}),
        },
        params: [
          activeIdentity.name,
          tActive('store.wb.motionLabel'),
          targetQualityTier === 'fast'
            ? tActive('store.wb.tier720Fast')
            : targetQualityTier === 'pro'
              ? tActive('store.wb.tier720Pro')
              : targetResolution,
          tActive('remakeSheet.durationSec', { sec: billableDuration }),
        ],
      };

      bumpSyncTasksEpoch();
      set({
        works: prependTaskToWorks(get().works, newTask),
        worksFilter: 'all',
      });
      useToastStore.getState().show(tActive('store.wb.remakeQueued'), 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 38);
        const done = nextProg >= 100;
        const prevWorksForLifecycle = get().works;
        const nextWorks = prevWorksForLifecycle.map((w) =>
          w.task_id === taskId
            ? {
                ...w,
                progress: nextProg,
                status: done ? 'succeeded' : w.status,
              }
            : w,
        );
        const lifecyclePatch = done
          ? computeTaskLifecyclePatch(prevWorksForLifecycle, nextWorks, {
              token: null,
              scope: 'mock',
              prevRecentlyCompleted: get().recentlyCompletedTaskIds,
            })
          : {};
        set({
          works: nextWorks,
          ...lifecyclePatch,
        });
        if (!done) {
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
      useToastStore.getState().show(tActive('store.wb.livePickRefVideo'), 'error');
      return false;
    }

    if (!refPlan.some((item) => item.kind === 'identity' && (item.localUri || item.remoteUrl))) {
      useToastStore.getState().show(tActive('store.wb.createIdentityFirst'), 'error');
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
        if (planItem.catalogUses?.length) return true;
        if (
          resolveReusableRemoteUrl({
            remoteUrl: planItem.remoteUrl,
            expiresAt: planItem.remoteUrlExpiresAt,
            hasLocalFallback: Boolean(planItem.localUri),
          })
        ) {
          return true;
        }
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
        ...(targetQualityTier ? { quality_tier: targetQualityTier } : {}),
        duration_sec: billableDuration,
      },
      params: [
        snapshotIdentity.name,
        tActive('store.wb.motionLabel'),
        targetQualityTier === 'fast'
          ? tActive('store.wb.tier720Fast')
          : targetQualityTier === 'pro'
            ? tActive('store.wb.tier720Pro')
            : targetResolution,
        tActive('remakeSheet.durationSec', { sec: billableDuration }),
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
        fallbackErrorMessage: tActive('store.wb.submitFailed'),
        isUploadsReady,
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          type ResolvedPlanEntry = {
            planItem: MotionImageRefPlanItem;
            resolvedUrl?: string;
            resolvedFileId?: string;
            resolvedExpiresAt?: number;
            freshlyUploaded: boolean;
            identityCacheUpdate?: {
              slot: ShotSlotId;
              url: string;
              fileId?: string;
              expiresAt?: number;
            };
            styleCustomCacheUpdate?: {
              dim: StyleDimensionId;
              localUri: string;
              url: string;
              fileId?: string;
              expiresAt?: number;
            };
            customRefCacheUpdate?: {
              customId?: string;
              localUri: string;
              url: string;
              fileId?: string;
              expiresAt?: number;
            };
          };

          const catalogRequests = motionCatalogRequests(snapshotRefPlan);
          const publicUrlsPromise = catalogRequests.length
            ? gatewayApi.resolvePublicStyleReferences(catalogRequests)
            : Promise.resolve(new Map<string, string>());
          const resolveImagesPromise = Promise.all([
            publicUrlsPromise,
            runWithConcurrencyLimit(
              snapshotRefPlan,
              DEFAULT_UPLOAD_CONCURRENCY,
              async (planItem): Promise<ResolvedPlanEntry> => {
                let resolvedUrl = resolveReusableRemoteUrl({
                  remoteUrl: planItem.remoteUrl,
                  expiresAt: planItem.remoteUrlExpiresAt,
                  hasLocalFallback: Boolean(planItem.localUri),
                });
                let resolvedExpiresAt = resolvedUrl ? planItem.remoteUrlExpiresAt : undefined;
                let freshlyUploaded = false;
                let identityCacheUpdate: ResolvedPlanEntry['identityCacheUpdate'];
                let styleCustomCacheUpdate: ResolvedPlanEntry['styleCustomCacheUpdate'];
                let customRefCacheUpdate: ResolvedPlanEntry['customRefCacheUpdate'];

                const catalogRef = planItem.catalogUses?.[0]?.ref;
                if (catalogRef) {
                  const publicUrls = await publicUrlsPromise;
                  resolvedUrl = publicUrls.get(publicStyleReferenceKey(catalogRef));
                  if (!resolvedUrl) {
                    throw new PublicStyleCatalogError();
                  }
                  resolvedExpiresAt = undefined;
                } else if (!resolvedUrl && planItem.localUri) {
                  const uploaded = await uploadLocalOrAssetImageToGateway({
                    token,
                    source: planItem.localUri,
                    tag: planItem.fileName,
                    knownMeta: {
                      bytes: planItem.bytes,
                      mimeType: planItem.mimeType,
                    },
                    scope,
                  });
                  if (!uploaded?.url) {
                    throw new GatewayError(tActive('store.wb.refUploadFailed'));
                  }
                  resolvedUrl = uploaded.url;
                  resolvedExpiresAt = uploaded.expiresAt;
                  freshlyUploaded = true;

                  if (planItem.kind === 'identity' && planItem.slot) {
                    identityCacheUpdate = {
                      slot: planItem.slot,
                      url: resolvedUrl,
                      ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
                      expiresAt: resolvedExpiresAt,
                    };
                  } else if (planItem.kind === 'style' && planItem.dim) {
                    styleCustomCacheUpdate = {
                      dim: planItem.dim,
                      localUri: planItem.localUri,
                      url: resolvedUrl,
                      ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
                      expiresAt: resolvedExpiresAt,
                    };
                  } else if (planItem.kind === 'custom' && !planItem.dim) {
                    customRefCacheUpdate = {
                      customId: planItem.customId,
                      localUri: planItem.localUri,
                      url: resolvedUrl,
                      ...(uploaded.fileId ? { fileId: uploaded.fileId } : {}),
                      expiresAt: resolvedExpiresAt,
                    };
                  }
                }

                return {
                  planItem,
                  resolvedUrl,
                  ...(freshlyUploaded ? {} : {}),
                  resolvedExpiresAt,
                  freshlyUploaded,
                  identityCacheUpdate,
                  styleCustomCacheUpdate,
                  customRefCacheUpdate,
                };
              },
            ),
          ]).then(([, entries]) => entries);

          const resolveVideoPromise = resolveAndUploadRefVideoToGateway({
            token,
            refVideo: snapshotRefVideo,
            scope,
          });

          let [resolvedEntries, resolvedVideo] = await Promise.all([
            resolveImagesPromise,
            resolveVideoPromise,
          ]);

          if (!isJobActive()) {
            return { created: null };
          }

          const persistResolvedPlanCaches = (entries: ResolvedPlanEntry[]) => {
            if (!isJobActive()) return;
            const cachedRemoteShots: Partial<Record<ShotSlotId, string>> = {
              ...(snapshotIdentity.remoteShots ?? {}),
            };
            const cachedRemoteShotFileIds: Partial<Record<ShotSlotId, string>> = {
              ...(snapshotIdentity.remoteShotFileIds ?? {}),
            };
            const cachedRemoteShotExpiresAt: Partial<Record<ShotSlotId, number>> = {
              ...(snapshotIdentity.remoteShotExpiresAt ?? {}),
            };
            let updatedIdentityCache = false;
            const pendingStyleCacheUpdates: {
              dim: StyleDimensionId;
              localUri: string;
              url: string;
              fileId?: string;
              expiresAt?: number;
            }[] = [];
            const pendingCustomRefCacheUpdates: {
              customId?: string;
              localUri: string;
              url: string;
              fileId?: string;
              expiresAt?: number;
            }[] = [];

            for (const entry of entries) {
              if (entry.identityCacheUpdate) {
                cachedRemoteShots[entry.identityCacheUpdate.slot] = entry.identityCacheUpdate.url;
                if (entry.identityCacheUpdate.fileId) {
                  cachedRemoteShotFileIds[entry.identityCacheUpdate.slot] =
                    entry.identityCacheUpdate.fileId;
                } else {
                  delete cachedRemoteShotFileIds[entry.identityCacheUpdate.slot];
                }
                if (entry.identityCacheUpdate.expiresAt !== undefined) {
                  cachedRemoteShotExpiresAt[entry.identityCacheUpdate.slot] =
                    entry.identityCacheUpdate.expiresAt;
                } else {
                  delete cachedRemoteShotExpiresAt[entry.identityCacheUpdate.slot];
                }
                updatedIdentityCache = true;
              }
              if (entry.styleCustomCacheUpdate) {
                pendingStyleCacheUpdates.push(entry.styleCustomCacheUpdate);
              }
              if (entry.customRefCacheUpdate) {
                pendingCustomRefCacheUpdates.push(entry.customRefCacheUpdate);
              }
            }

            if (updatedIdentityCache) {
              const persistScope = getCurrentStorageScope();
              const identitiesNow = get().identities;
              const targetIdentity = identitiesNow.find((x) => x.id === snapshotIdentity.id);
              if (targetIdentity) {
                const mergedShots = { ...(targetIdentity.remoteShots ?? {}), ...cachedRemoteShots };
                const mergedShotFileIds = {
                  ...(targetIdentity.remoteShotFileIds ?? {}),
                  ...cachedRemoteShotFileIds,
                };
                const mergedShotExpiresAt = {
                  ...(targetIdentity.remoteShotExpiresAt ?? {}),
                  ...cachedRemoteShotExpiresAt,
                };
                const nextIdentities = identitiesNow.map((x) =>
                  x.id === snapshotIdentity.id
                    ? {
                        ...x,
                        remoteShots: mergedShots,
                        ...(Object.keys(mergedShotFileIds).length > 0
                          ? { remoteShotFileIds: mergedShotFileIds }
                          : {}),
                        ...(Object.keys(mergedShotExpiresAt).length > 0
                          ? { remoteShotExpiresAt: mergedShotExpiresAt }
                          : {}),
                      }
                    : x,
                );
                set({ identities: nextIdentities });
                if (persistScope) {
                  void savePersistedIdentities(persistScope, nextIdentities, get().defaultIdentityId);
                }
              }
            }

            if (pendingStyleCacheUpdates.length > 0) {
              const currentStyleImages = get().styleCustomImages;
              let styleUpdated = false;
              let historyRemoteUpdated = false;
              const nextStyleCustomImages: StyleCustomImages = { ...currentStyleImages };
              let nextStyleHistory = get().styleReferenceHistory;
              for (const { dim, localUri, url, fileId, expiresAt } of pendingStyleCacheUpdates) {
                const existingCustom = nextStyleCustomImages[dim];
                if (
                  existingCustom &&
                  existingCustom.uri === localUri &&
                  (existingCustom.remoteUrl !== url ||
                    existingCustom.remoteFileId !== fileId ||
                    existingCustom.remoteUrlExpiresAt !== expiresAt)
                ) {
                  nextStyleCustomImages[dim] = {
                    ...existingCustom,
                    remoteUrl: url,
                    ...(fileId ? { remoteFileId: fileId } : { remoteFileId: undefined }),
                    ...(expiresAt !== undefined
                      ? { remoteUrlExpiresAt: expiresAt }
                      : { remoteUrlExpiresAt: undefined }),
                  };
                  styleUpdated = true;
                  if (isStyleRefHistoryId(existingCustom.id)) {
                    const patched = patchStyleReferenceHistoryItem(
                      nextStyleHistory,
                      dim,
                      existingCustom.id,
                      (entry) => ({
                        ...entry,
                        remoteUrl: url,
                        ...(fileId ? { remoteFileId: fileId } : { remoteFileId: undefined }),
                        ...(expiresAt !== undefined
                          ? { remoteUrlExpiresAt: expiresAt }
                          : { remoteUrlExpiresAt: undefined }),
                        ...(entry.viewMode === 'original'
                          ? {
                              sourceRemoteUrl: url,
                              ...(fileId
                                ? { sourceRemoteFileId: fileId }
                                : { sourceRemoteFileId: undefined }),
                              ...(expiresAt !== undefined
                                ? { sourceRemoteUrlExpiresAt: expiresAt }
                                : { sourceRemoteUrlExpiresAt: undefined }),
                            }
                          : {
                              extractedRemoteUrl: url,
                              ...(fileId
                                ? { extractedRemoteFileId: fileId }
                                : { extractedRemoteFileId: undefined }),
                              ...(expiresAt !== undefined
                                ? { extractedRemoteUrlExpiresAt: expiresAt }
                                : { extractedRemoteUrlExpiresAt: undefined }),
                            }),
                      }),
                    );
                    if (patched !== nextStyleHistory) {
                      nextStyleHistory = patched;
                      historyRemoteUpdated = true;
                    }
                  }
                }
              }
              if (styleUpdated) {
                set({
                  styleCustomImages: nextStyleCustomImages,
                  ...(historyRemoteUpdated ? { styleReferenceHistory: nextStyleHistory } : {}),
                });
                if (historyRemoteUpdated) {
                  void savePersistedStyleReferenceHistory(getCurrentStorageScope(), nextStyleHistory);
                }
              }
            }

            if (pendingCustomRefCacheUpdates.length > 0) {
              let changedCustomRefs = false;
              const nextCustomRefs = get().remakeCustomImages.map((img) => {
                const hit = pendingCustomRefCacheUpdates.find(
                  (u) => (u.customId ? u.customId === img.id : true) && u.localUri === img.uri,
                );
                if (
                  !hit ||
                  (img.remoteUrl === hit.url &&
                    img.remoteFileId === hit.fileId &&
                    img.remoteUrlExpiresAt === hit.expiresAt)
                ) {
                  return img;
                }
                changedCustomRefs = true;
                return {
                  ...img,
                  remoteUrl: hit.url,
                  ...(hit.fileId ? { remoteFileId: hit.fileId } : { remoteFileId: undefined }),
                  ...(hit.expiresAt !== undefined
                    ? { remoteUrlExpiresAt: hit.expiresAt }
                    : { remoteUrlExpiresAt: undefined }),
                };
              });
              if (changedCustomRefs) {
                set({ remakeCustomImages: nextCustomRefs });
              }
            }
          };

          const assembleVideoPayload = (
            entries: ResolvedPlanEntry[],
            videoFileUrl: string,
          ) => {
            const uploadedImgs: string[] = [];
            const uploadedRefs: { item: MotionImageRefPlanItem; imageIndex: number }[] = [];
            for (const entry of entries) {
              if (entry.resolvedUrl) {
                let index = uploadedImgs.indexOf(entry.resolvedUrl);
                if (index < 0) index = uploadedImgs.push(entry.resolvedUrl) - 1;
                uploadedRefs.push({ item: entry.planItem, imageIndex: index + 1 });
              }
            }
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

            return {
              mode: resolvedMode,
              image_urls: uploadedImgs,
              ...(sendImageTags ? { image_tags: imageTags } : {}),
              video_url: videoFileUrl,
              resolution: targetResolution,
              ...(targetQualityTier ? { quality_tier: targetQualityTier } : {}),
              ...(finalMotionPrompt ? { prompt: finalMotionPrompt } : {}),
              ...buildSourceImportIdField(liveSourceImportId ?? snapshotSourceImportId),
              ...(snapshotRecTraceId ? { rec_trace_id: snapshotRecTraceId } : {}),
            };
          };

          persistResolvedPlanCaches(resolvedEntries);
          const latestRef = get().refVideo;
          if (
            latestRef &&
            latestRef.uri === snapshotRefVideo.uri &&
            (latestRef.uploadedGatewayUrl !== resolvedVideo.fileUrl ||
              latestRef.uploadedGatewayFileId !== resolvedVideo.fileId ||
              latestRef.uploadedGatewayUrlExpiresAt !== resolvedVideo.expiresAt)
          ) {
            set({
              refVideo: {
                ...latestRef,
                uri: resolvedVideo.normalized ? resolvedVideo.localUri : latestRef.uri,
                ...(resolvedVideo.bytes > 0 ? { bytes: resolvedVideo.bytes } : {}),
                mimeType: resolvedVideo.mimeType,
                uploadedGatewayUrl: resolvedVideo.fileUrl,
                ...(resolvedVideo.fileId
                  ? { uploadedGatewayFileId: resolvedVideo.fileId }
                  : { uploadedGatewayFileId: undefined }),
                ...(resolvedVideo.expiresAt !== undefined
                  ? { uploadedGatewayUrlExpiresAt: resolvedVideo.expiresAt }
                  : { uploadedGatewayUrlExpiresAt: undefined }),
              },
            });
          }

          markCreating();

          let baseCreatePayload = assembleVideoPayload(resolvedEntries, resolvedVideo.fileUrl);

          let created: InfluencerTask;
          try {
            created = await gatewayApi.createVideo(token, {
              request_id: reqId,
              ...baseCreatePayload,
            });
          } catch (submitErr) {
            const staleImageEntries = resolvedEntries.filter(
              (entry) =>
                !entry.freshlyUploaded &&
                !entry.planItem.catalogUses?.length &&
                entry.resolvedUrl &&
                isTemporaryGatewayUploadUrl(entry.resolvedUrl) &&
                entry.planItem.localUri,
            );
            if (isGatewayStaleReferenceImageError(submitErr) && staleImageEntries.length > 0) {
              const healedEntries = await runWithConcurrencyLimit(
                resolvedEntries,
                DEFAULT_UPLOAD_CONCURRENCY,
                async (entry): Promise<ResolvedPlanEntry> => {
                  if (!staleImageEntries.includes(entry) || !entry.planItem.localUri) {
                    return entry;
                  }
                  const uploaded = await uploadLocalOrAssetImageToGateway({
                    token,
                    source: entry.planItem.localUri,
                    tag: entry.planItem.fileName,
                    knownMeta: {
                      bytes: entry.planItem.bytes,
                      mimeType: entry.planItem.mimeType,
                    },
                    scope,
                    forceReupload: true,
                  });
                  if (!uploaded?.url) {
                    throw submitErr;
                  }
                  return {
                    planItem: entry.planItem,
                    resolvedUrl: uploaded.url,
                    resolvedExpiresAt: uploaded.expiresAt,
                    freshlyUploaded: true,
                    ...(entry.planItem.kind === 'identity' && entry.planItem.slot
                      ? {
                          identityCacheUpdate: {
                            slot: entry.planItem.slot,
                            url: uploaded.url,
                            expiresAt: uploaded.expiresAt,
                          },
                        }
                      : entry.planItem.kind === 'style' && entry.planItem.dim
                        ? {
                            styleCustomCacheUpdate: {
                              dim: entry.planItem.dim,
                              localUri: entry.planItem.localUri,
                              url: uploaded.url,
                              expiresAt: uploaded.expiresAt,
                            },
                          }
                        : entry.planItem.kind === 'custom' && !entry.planItem.dim
                          ? {
                              customRefCacheUpdate: {
                                customId: entry.planItem.customId,
                                localUri: entry.planItem.localUri,
                                url: uploaded.url,
                                expiresAt: uploaded.expiresAt,
                              },
                            }
                          : {}),
                  };
                },
              );
              resolvedEntries = healedEntries;
              persistResolvedPlanCaches(resolvedEntries);
              baseCreatePayload = assembleVideoPayload(resolvedEntries, resolvedVideo.fileUrl);
              const retryRequestId = createIdempotentRequestId('vid', makeHexToken());
              created = await gatewayApi.createVideo(token, {
                request_id: retryRequestId,
                ...baseCreatePayload,
              });
            } else {
              const canSelfHealVideo =
                isGatewayVideoTimelineOrContainerError(submitErr) &&
                isVideoNormalizerAvailable() &&
                !resolvedVideo.normalized;
              if (!canSelfHealVideo) {
                throw submitErr;
              }
              const sourceLocalUri = shouldCheckLocalVideoForNormalization(resolvedVideo.localUri)
                ? resolvedVideo.localUri
                : (
                    await downloadExtractedVideoToCache({
                      downloadUrl: resolvedVideo.fileUrl,
                      container: snapshotRefVideo.container === 'mov' ? 'mov' : 'mp4',
                      cacheKey: 'heal',
                    })
                  ).localUri;
              const healed = await normalizeReferenceVideoForGateway({
                localUri: sourceLocalUri,
                fileName: snapshotRefVideo.fileName,
                mimeType: resolvedVideo.mimeType,
                bytes: resolvedVideo.bytes,
                force: true,
              });
              const healedMeta = await resolveLocalFileMeta({
                uri: healed.uri,
                knownBytes: healed.bytes,
                knownMime: healed.mimeType,
                fallbackMime: 'video/mp4',
              });
              if (healedMeta.bytes <= 0) {
                throw submitErr;
              }
              const healedFileName = buildSafeVideoUploadFileName(
                healed.fileName,
                'mp4',
                snapshotRefVideo.sourcePlatform,
              );
              const healedUpload = await uploadLocalMediaToGateway({
                token,
                localUri: healed.uri,
                fileName: healedFileName,
                mimeType: 'video/mp4',
                fileSize: healedMeta.bytes,
              });
              if (!healedUpload.fileUrl) {
                throw submitErr;
              }
              const latestAfterHeal = get().refVideo;
              if (
                isJobActive() &&
                latestAfterHeal &&
                latestAfterHeal.uri === snapshotRefVideo.uri
              ) {
                set({
                  refVideo: {
                    ...latestAfterHeal,
                    uri: healed.uri,
                    container: 'mp4',
                    bytes: healedMeta.bytes,
                    mimeType: 'video/mp4',
                    uploadedGatewayUrl: healedUpload.fileUrl,
                    ...(healedUpload.fileId
                      ? { uploadedGatewayFileId: healedUpload.fileId }
                      : { uploadedGatewayFileId: undefined }),
                    ...(healedUpload.expiresAt !== undefined
                      ? { uploadedGatewayUrlExpiresAt: healedUpload.expiresAt }
                      : { uploadedGatewayUrlExpiresAt: undefined }),
                  },
                });
              }
              const healCacheKey = buildScopedVideoSourceCacheKey(scope, snapshotRefVideo.uri);
              if (healCacheKey) {
                localVideoUploadCache.setResolved(healCacheKey, {
                  url: healedUpload.fileUrl,
                  ...(healedUpload.fileId ? { fileId: healedUpload.fileId } : {}),
                  expiresAt: healedUpload.expiresAt,
                });
              }
              const retryRequestId = createIdempotentRequestId('vid', makeHexToken());
              created = await gatewayApi.createVideo(token, {
                ...baseCreatePayload,
                request_id: retryRequestId,
                video_url: healedUpload.fileUrl,
              });
            }
          }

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
    const classified = classifyExtractUrl(rawUrl, {
      locale: getActiveLocaleSnapshot(),
      edition: getAppEdition(),
    });
    if (!classified.ok) {
      const neutralReason =
        classified.code === 'empty'
          ? tActive('store.wb.enterVideoUrl')
          : classified.code === 'photo_post'
            ? tActive('store.wb.photoPostUnsupported')
            : tActive('store.wb.unsupportedLink');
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
        useToastStore.getState().show(tActive('store.wb.linkImported'), 'success');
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
        useToastStore.getState().show(tActive('store.wb.linkImported'), 'success');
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
        useToastStore.getState().show(tActive('store.wb.linkImported'), 'success');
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
          ? formatResearchGatewayError(err, {
              locale: getActiveLocaleSnapshot(),
              edition: getAppEdition(),
            })
          : err instanceof Error && err.message
            ? err.message
            : tActive('store.wb.linkImportFailed');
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

  async importStyleReferenceVideoFromLink(rawUrl) {
    const res = await get().extractVideoFromUrl(rawUrl, {
      silent: true,
      onRetryAfterPaywall: async () => undefined,
    });
    set({ extractedVideo: null, extractError: null });
    if (!res.ok) {
      return { ok: false, reason: res.reason };
    }

    const info = res.info;
    const auth = useAuthStore.getState();
    const durationSec = info.durationSec && info.durationSec > 0 ? info.durationSec : 12;

    if (info.isMock || (auth.dataMode === 'mock' && info.platformKey !== 'direct')) {
      return {
        ok: true,
        video: {
          uri: `mock://style-link-${info.platformKey}-${info.id}.mp4`,
          fileName: info.title,
          durationSec,
          cover: info.coverAsset,
          isRealVideo: false,
        },
      };
    }

    if (info.platformKey !== 'direct' && isResearchMediaExpired(info.expiresAt)) {
      return { ok: false, reason: tActive('store.wb.extractLinkExpired') };
    }

    const targetUrl = info.downloadUrl || info.streamUrl;
    if (!targetUrl) {
      return { ok: false, reason: tActive('store.wb.videoUrlUnavailable') };
    }

    const container: 'mp4' | 'mov' =
      info.platformKey === 'direct' && /\.mov(\?|#|$)/i.test(targetUrl) ? 'mov' : 'mp4';

    try {
      const cached = await downloadExtractedVideoToCache({
        downloadUrl: targetUrl,
        expiresAt: info.platformKey === 'direct' ? undefined : info.expiresAt,
        container,
        cacheKey: `style-${info.platformKey}-${info.id}`,
      });
      return {
        ok: true,
        video: {
          uri: cached.localUri,
          fileName: info.title,
          durationSec,
          cover: info.coverUrl ?? info.coverAsset,
          isRealVideo: true,
          ...(Platform.OS !== 'web' && cached.localUri.startsWith('file://')
            ? { tempCacheUri: cached.localUri }
            : {}),
        },
      };
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error && err.message ? err.message : tActive('store.wb.prepareRefFailed'),
      };
    }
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
          return { ok: false, reason: tActive('store.wb.extractLinkExpired') };
        }
        const targetUrl = info.downloadUrl || info.streamUrl;
        if (!targetUrl) {
          return { ok: false, reason: tActive('store.wb.videoUrlUnavailable') };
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
        return { ok: false, reason: tActive('store.wb.accountChangedReimport') };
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
        reason: err instanceof Error && err.message ? err.message : tActive('store.wb.linkImportFailed'),
      };
    } finally {
      set({ extractedVideo: null, extractError: null });
    }
  },

  async importWorksFromAlbum(items) {
    if (items.length === 0) {
      return { ok: false, reason: tActive('store.wb.pickMediaToImport') };
    }

    const startScope = getCurrentStorageScope();
    const baseNow = Date.now();
    const createdTasks: InfluencerTask[] = [];

    try {
      const copied = await runWithConcurrencyLimit(items, DEFAULT_UPLOAD_CONCURRENCY, async (item, idx) => {
        const taskId = `${LOCAL_WORK_TASK_PREFIX}${makeHexToken()}`;
        const persistedUri = await persistLocalWorkMediaFile({
          taskId,
          sourceUri: item.uri,
          mediaType: item.mediaType,
          mimeType: item.mimeType,
          fileName: item.fileName,
        });

        return buildLocalImportedWorkTask({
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
      });
      createdTasks.push(...copied);

      if (getCurrentStorageScope() !== startScope) {
        for (const task of createdTasks) {
          deletePersistedLocalWorkFiles(task);
        }
        return { ok: false, reason: tActive('store.wb.accountChangedReimport') };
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
        reason: err instanceof Error && err.message ? err.message : tActive('store.wb.albumImportFailed'),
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
      throw new Error(tActive('store.wb.importLinkFirst'));
    }
    if (curr.isMock) {
      throw new Error(tActive('store.wb.mockNoVideoFile'));
    }
    const spec = curr.selectedQuality || 'default';
    const existingUri = curr.cachedLocalUris?.[spec];
    const targetUrl = curr.downloadUrl || curr.streamUrl;
    if (!targetUrl) {
      throw new Error(tActive('store.wb.videoUrlUnavailable'));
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
      return { ok: false, reason: tActive('store.wb.importLinkFirst') };
    }
    const auth = useAuthStore.getState();
    const validation = validateExtractedVideoForRemake(
      curr,
      auth.dataMode,
      Date.now(),
      getActiveLocaleSnapshot(),
    );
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
        useToastStore.getState().show(tActive('store.wb.trimmed30s'), 'info');
      } else {
        useToastStore.getState().show(tActive('store.wb.videoImported'), 'success');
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
      const reason = err instanceof Error ? err.message : tActive('store.wb.prepareRefFailed');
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
      useToastStore.getState().show(tActive('store.wb.savedToAlbum'), 'success');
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
      useToastStore.getState().show(tActive('store.wb.addUpscaleVideoFirst'), 'error');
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
      locale: getActiveLocaleSnapshot(),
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
      const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || tActive('store.wb.upscaleVideoTitle');
      const p = validationCompile.payload;
      const params = [
        getVideoUpscaleModelLabel(activeModel.id),
        p.resolution_limit ? tActive('store.wb.shortEdgePx', { px: p.resolution_limit }) : p.resolution ? p.resolution.toUpperCase() : '',
        p.fps ? `${p.fps} fps` : '',
        p.scene ? getVideoUpscaleSceneLabel(p.scene, getActiveLocaleSnapshot()) : '',
        p.enhance_style ? getVideoUpscaleStyleLabel(p.enhance_style, getActiveLocaleSnapshot()) : '',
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
      useToastStore.getState().show(tActive('store.wb.upscaleVideoQueued'), 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 38);
        const done = nextProg >= 100;
        const prevWorksForLifecycle = get().works;
        const nextWorks = prevWorksForLifecycle.map((w) =>
          w.task_id === taskId
            ? { ...w, progress: nextProg, status: done ? 'succeeded' : w.status }
            : w,
        );
        const lifecyclePatch = done
          ? computeTaskLifecyclePatch(prevWorksForLifecycle, nextWorks, {
              token: null,
              scope: 'mock',
              prevRecentlyCompleted: get().recentlyCompletedTaskIds,
            })
          : {};
        set({
          works: nextWorks,
          ...lifecyclePatch,
        });
        if (!done) {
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
      useToastStore.getState().show(tActive('store.wb.creationDisabled'), 'error');
      return false;
    }
    if (state.gatewayCapabilities.videoUpscaleAvailable === false || !activeModel.available) {
      useToastStore.getState().show(tActive('store.wb.upscaleVideoUnavailable'), 'error');
      return false;
    }

    if (source.kind === 'local') {
      if (source.uri.startsWith('mock://')) {
        useToastStore.getState().show(tActive('store.wb.livePickRealVideo'), 'error');
        return false;
      }
      if (
        options.maxInputBytes > 0 &&
        typeof source.bytes === 'number' &&
        source.bytes > options.maxInputBytes
      ) {
        const mb = Math.max(1, Math.round(options.maxInputBytes / (1024 * 1024)));
        useToastStore.getState().show(tActive('store.wb.videoTooLarge', { mb }), 'error');
        return false;
      }
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('up', makeHexToken());
    const rawTitle = source.kind === 'task' ? source.title : source.fileName;
    const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || tActive('store.wb.upscaleVideoTitle');
    const p = validationCompile.payload;
    const params = [
      getVideoUpscaleModelLabel(activeModel.id),
      p.resolution_limit ? tActive('store.wb.shortEdgePx', { px: p.resolution_limit }) : p.resolution ? p.resolution.toUpperCase() : '',
      p.fps ? `${p.fps} fps` : '',
      p.scene ? getVideoUpscaleSceneLabel(p.scene, getActiveLocaleSnapshot()) : '',
      p.enhance_style ? getVideoUpscaleStyleLabel(p.enhance_style, getActiveLocaleSnapshot()) : '',
    ].filter(Boolean);

    const isUploadsReady = (scope: IdentityStorageScope | null): boolean => {
      if (source.kind === 'task') return true;
      const hasLocalFallback =
        typeof source.uri === 'string' &&
        !source.uri.startsWith('http') &&
        !source.uri.startsWith('mock://');
      if (
        resolveReusableRemoteUrl({
          remoteUrl: source.uploadedGatewayUrl,
          expiresAt: source.uploadedGatewayUrlExpiresAt,
          hasLocalFallback,
        }) ||
        isOwnedGatewayReferenceUrl(source.uri, getApiBaseUrl(), getMediaBaseUrl())
      ) {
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
        fallbackErrorMessage: tActive('store.wb.submitFailed'),
        isUploadsReady,
        execute: async ({ token, requestId: reqId, scope, isJobActive, markCreating }) => {
          let sourceTaskId: string | undefined;
          let videoUrl: string | undefined;

          if (source.kind === 'task') {
            sourceTaskId = source.taskId;
          } else {
            const hasLocalFallback =
              typeof source.uri === 'string' &&
              !source.uri.startsWith('http') &&
              !source.uri.startsWith('mock://');
            videoUrl = resolveReusableRemoteUrl({
              remoteUrl: source.uploadedGatewayUrl,
              expiresAt: source.uploadedGatewayUrlExpiresAt,
              hasLocalFallback,
            });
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
                  (latestSource.uploadedGatewayUrl !== videoUrl ||
                    latestSource.uploadedGatewayUrlExpiresAt !== uploaded.expiresAt)
                ) {
                  set({
                    upscaleVideoSource: {
                      ...latestSource,
                      ...(uploaded.bytes > 0 ? { bytes: uploaded.bytes } : {}),
                      mimeType: uploaded.mimeType,
                      uploadedGatewayUrl: videoUrl,
                      ...(uploaded.expiresAt !== undefined
                        ? { uploadedGatewayUrlExpiresAt: uploaded.expiresAt }
                        : { uploadedGatewayUrlExpiresAt: undefined }),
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
            locale: getActiveLocaleSnapshot(),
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
      useToastStore.getState().show(tActive('store.wb.addUpscaleImageFirst'), 'error');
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
      locale: getActiveLocaleSnapshot(),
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
            ? tActive('store.wb.batchUpscaleTitle', { count: source.items.length })
            : source.items[0].fileName;
      const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || tActive('store.wb.upscaleImageTitle');
      const p = validationCompile.payload;
      const params = [
        getImageUpscaleModelLabel(activeModel.id),
        activeModel.id === 'volc-image-upscale' ? tActive('store.wb.scale2x') : p.resolution || '',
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
      useToastStore.getState().show(tActive('store.wb.upscaleImageQueued'), 'success');

      const tick = () => {
        if (getCurrentStorageScope() !== 'mock') return;
        const current = get().works.find((w) => w.task_id === taskId);
        if (!current || current.status === 'succeeded' || current.status === 'failed') return;
        const nextProg = Math.min(100, current.progress + 38);
        const done = nextProg >= 100;
        const prevWorksForLifecycle = get().works;
        const nextWorks = prevWorksForLifecycle.map((w) =>
          w.task_id === taskId
            ? { ...w, progress: nextProg, status: done ? 'succeeded' : w.status }
            : w,
        );
        const lifecyclePatch = done
          ? computeTaskLifecyclePatch(prevWorksForLifecycle, nextWorks, {
              token: null,
              scope: 'mock',
              prevRecentlyCompleted: get().recentlyCompletedTaskIds,
            })
          : {};
        set({
          works: nextWorks,
          ...lifecyclePatch,
        });
        if (!done) {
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
      useToastStore.getState().show(tActive('store.wb.creationDisabled'), 'error');
      return false;
    }
    if (state.gatewayCapabilities.imageUpscaleAvailable === false || !activeModel.available) {
      useToastStore.getState().show(tActive('store.wb.upscaleImageUnavailable'), 'error');
      return false;
    }

    if (source.kind === 'local') {
      for (const item of source.items) {
        if (typeof item.uri === 'string' && item.uri.startsWith('mock://')) {
          useToastStore.getState().show(tActive('store.wb.livePickRealImage'), 'error');
          return false;
        }
        if (
          !item.remoteUrl &&
          !(typeof item.uri === 'string' && item.uri.startsWith('http')) &&
          typeof item.uri !== 'string'
        ) {
          useToastStore.getState().show(tActive('store.wb.livePickImageFromAlbum'), 'error');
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
            getActiveLocaleSnapshot(),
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
          ? tActive('store.wb.batchUpscaleTitle', { count: source.items.length })
          : source.items[0].fileName;
    const cleanTitle = rawTitle.replace(/\.[^.]+$/, '') || tActive('store.wb.upscaleImageTitle');
    const coverUri = source.kind === 'task' ? source.imageUri : source.items[0].uri;
    const p = validationCompile.payload;
    const params = [
      getImageUpscaleModelLabel(activeModel.id),
      activeModel.id === 'volc-image-upscale' ? tActive('store.wb.scale2x') : p.resolution || '',
      p.output_format ? p.output_format.toUpperCase() : '',
    ].filter(Boolean);

    const isUploadsReady = (scope: IdentityStorageScope | null): boolean => {
      if (source.kind === 'task') return true;
      return source.items.every((item) => {
        const hasLocalFallback =
          typeof item.uri === 'string' &&
          !item.uri.startsWith('http') &&
          !item.uri.startsWith('mock://');
        if (
          resolveReusableRemoteUrl({
            remoteUrl: item.remoteUrl,
            expiresAt: item.remoteUrlExpiresAt,
            hasLocalFallback,
          })
        ) {
          return true;
        }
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
        fallbackErrorMessage: tActive('store.wb.submitFailed'),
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
                const uploaded = await uploadUpscaleLocalImageToGateway({
                  token,
                  item,
                  activeModel,
                  tag: `upscale-img-${uploadBatchStamp}-${index}`,
                  scope,
                });
                return { uri: item.uri, url: uploaded.url, expiresAt: uploaded.expiresAt };
              },
            );
            uploadedUrls = uploadedEntries.map((entry) => entry.url);

            if (isJobActive()) {
              const latestSource = get().upscaleImageSource;
              if (latestSource?.kind === 'local') {
                const byUri = new Map(uploadedEntries.map((e) => [e.uri, e]));
                let changed = false;
                const nextItems = latestSource.items.map((item) => {
                  const hit = byUri.get(item.uri);
                  if (
                    hit &&
                    (item.remoteUrl !== hit.url || item.remoteUrlExpiresAt !== hit.expiresAt)
                  ) {
                    changed = true;
                    return {
                      ...item,
                      remoteUrl: hit.url,
                      ...(hit.expiresAt !== undefined
                        ? { remoteUrlExpiresAt: hit.expiresAt }
                        : { remoteUrlExpiresAt: undefined }),
                    };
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
            locale: getActiveLocaleSnapshot(),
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
      useToastStore.getState().show(tActive('store.wb.mvQueued'), 'success');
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
        useToastStore.getState().show(tActive('store.wb.mvDone'), 'success');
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
      useToastStore.getState().show(tActive('store.wb.creationDisabled'), 'error');
      return { status: 'failed' };
    }

    const startScope = getCurrentStorageScope();
    const requestId = createIdempotentRequestId('mv', makeHexToken());
    const mvTitle = `${existingTarget?.title || tActive('store.wb.signatureLook')} 360°`;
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
        fallbackErrorMessage: tActive('store.wb.generateFailed'),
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
      useToastStore.getState().show(tActive('store.wb.deletedWork'), 'success');
      return;
    }
    const target = get().works.find((w) => w.task_id === taskId);
    if (target?.multiview_status === 'running') {
      useToastStore.getState().show(tActive('store.wb.mvDeleteBlocked'), 'error');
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
      useToastStore.getState().show(tActive('store.wb.deletedWork'), 'success');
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
      scheduleSaveWorkMediaCacheManifest(scope, () => {
        const latest = get();
        return {
          version: 1,
          entries: latest.workMediaCacheEntries,
          cachedTasks: latest.works,
        };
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

  releaseProtectedWorkCache(taskId) {
    if (protectedPreviewTaskId === taskId) {
      protectedPreviewTaskId = null;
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
      const mergedIdentities = mergeGatewayCharactersIntoIdentities(
        prevIdentities,
        normalized,
        metaMap,
      );
      const autoDefaultResult = reconcileAutoDefaultIdentityTasks({
        identities: mergedIdentities,
        tasks: normalized,
        pendingTaskIds: get().pendingAutoDefaultIdentityTaskIds,
      });
      const reconciledIdentities = autoDefaultResult.identities;
      const nextDefaultId =
        autoDefaultResult.promotedIdentityId ??
        (get().defaultIdentityId &&
        reconciledIdentities.some((x) => x.id === get().defaultIdentityId)
          ? get().defaultIdentityId
          : reconciledIdentities[0]?.id ?? '');
      const orderedIdentities = pinDefaultIdentityFirst(reconciledIdentities, nextDefaultId);
      const nextSelectedId =
        autoDefaultResult.promotedIdentityId ??
        resolveNextSelectedIdentityId(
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
      const lifecyclePatch = computeTaskLifecyclePatch(prevWorksNow, mergedWorks, {
        prevOptimistic,
        token: activeTok,
        scope: startScope,
        prevRecentlyCompleted: get().recentlyCompletedTaskIds,
      });
      const worksChanged = !areTaskListsEqual(prevWorksNow, mergedWorks);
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
        ...(autoDefaultResult.pendingChanged
          ? { pendingAutoDefaultIdentityTaskIds: autoDefaultResult.pendingTaskIds }
          : {}),
        ...(autoDefaultResult.promotedIdentityId
          ? { onboardingReadyIdentityId: autoDefaultResult.promotedIdentityId }
          : {}),
        ...lifecyclePatch,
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
            useToastStore.getState().show(tActive('store.wb.mvAutoTriggered'), 'success');
            return get().syncLiveTasks({ fresh: true });
          })
          .catch(() => undefined);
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
          tasksConsecutiveSyncErrors: 0,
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
        set((s) => ({
          tasksSyncError: err instanceof Error ? err.message : tActive('store.wb.syncFailed'),
          tasksConsecutiveSyncErrors: s.tasksConsecutiveSyncErrors + 1,
        }));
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
        const autoDefaultResult = reconcileAutoDefaultIdentityTasks({
          identities: mergedIdentities,
          tasks: normalized,
          pendingTaskIds: get().pendingAutoDefaultIdentityTaskIds,
        });
        const reconciledIdentities = autoDefaultResult.identities;
        const nextDefaultId =
          autoDefaultResult.promotedIdentityId ??
          (get().defaultIdentityId &&
          reconciledIdentities.some((x) => x.id === get().defaultIdentityId)
            ? get().defaultIdentityId
            : reconciledIdentities[0]?.id ?? '');
        const orderedIdentities = pinDefaultIdentityFirst(reconciledIdentities, nextDefaultId);
        const nextSelectedId =
          autoDefaultResult.promotedIdentityId ??
          resolveNextSelectedIdentityId(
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

        const prevWorksNow = get().works;
        const prevOptimistic = get().optimisticTasks;
        const remainingOptimistic = reconcileRemainingOptimisticTasks(prevOptimistic, normalized);
        const mergedWorks = mergeWorksWithOptimisticTasks(
          remainingOptimistic,
          get().localWorks,
          normalized,
        );
        const lifecyclePatch = computeTaskLifecyclePatch(prevWorksNow, mergedWorks, {
          prevOptimistic,
          token: activeToken,
          scope: startScope,
          prevRecentlyCompleted: get().recentlyCompletedTaskIds,
        });
        const worksChanged = !areTaskListsEqual(prevWorksNow, mergedWorks);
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
          ...(autoDefaultResult.pendingChanged
            ? { pendingAutoDefaultIdentityTaskIds: autoDefaultResult.pendingTaskIds }
            : {}),
          ...(autoDefaultResult.promotedIdentityId
            ? { onboardingReadyIdentityId: autoDefaultResult.promotedIdentityId }
            : {}),
          tasksPage: incomingItems.length > 0 ? nextPage : get().tasksPage,
          tasksTotal: typeof res.total === 'number' ? res.total : get().tasksTotal,
          tasksHasMore: nextHasMore,
          tasksLoadMoreError: null,
          ...lifecyclePatch,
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
          tasksLoadMoreError: err instanceof Error ? err.message : tActive('store.wb.loadMoreFailed'),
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

  acknowledgeCompletedTask(taskId) {
    if (!taskId) return;
    set((s) => {
      if (!(taskId in s.recentlyCompletedTaskIds)) return {};
      const next = { ...s.recentlyCompletedTaskIds };
      delete next[taskId];
      return { recentlyCompletedTaskIds: next };
    });
  },

  dismissTaskCompletionNotice() {
    if (!get().latestTaskCompletionNotice) return;
    set({ latestTaskCompletionNotice: null });
  },

  requestWorkPreview(taskId) {
    if (!taskId) return;
    set({ pendingPreviewTaskId: taskId });
  },

  consumePendingWorkPreview() {
    const id = get().pendingPreviewTaskId;
    if (!id) return null;
    set({ pendingPreviewTaskId: null });
    return id;
  },
  };
});
