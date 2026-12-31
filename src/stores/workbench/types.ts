import { type DataMode } from '@/config/env';
import type { MakeupIntensityId } from '@/domain/influencer/makeups';
import { type LoginGateReason } from '@/domain/influencer/auth-gate';
import { type ExploreCategoryOption, type ExploreFeedMode } from '@/domain/influencer/explore-adapter';
import { type IdentityStorageScope } from '@/domain/influencer/identity-scope';
import { type AlbumPhotoCandidate } from '@/domain/influencer/identity-import';
import { type ImageModelPriceEntry } from '@/domain/influencer/identity-design';
import { type GatewayCapabilities, type LivePricingConfig, type LocalTaskMetadata } from '@/domain/influencer/live-adapters';
import { type ValidatedLocalWorkAlbumItem } from '@/domain/influencer/local-works';
import { type GatewayFileStatusEntry } from '@/domain/influencer/asset-availability';
import { type PublicStyleAsset, type PublicStyleSelection } from '@/domain/influencer/public-style-assets';
import { type StyleSessionSnapshot } from '@/domain/influencer/remake-style-dock';
import { type FeedEventType, type SessionRealtimeSignal } from '@/domain/influencer/recommendation-events';
import { type StyleDefaultEntry, type StyleDefaultsByDim } from '@/domain/influencer/style-defaults';
import { type StylingCloudArtStyle, type StylingCustomUploadItem, type StylingCustomUploadMap, type StylingGenerationTierId, type StylingOutputViewMode } from '@/domain/influencer/styling';
import { type CharacterDesignCloudRef, type CnCharacterCloudSlot } from '@/domain/influencer/character-design-cn';
import { type CharacterDesignDraftState } from '@/domain/influencer/character-design-state';
import type { CharacterTier, ExtractSourceKind, ExtractedVideoInfo, IdentityAspectRatio, IdentityFraming, IdentityModelVersion, IdentityResolution, ImageUpscaleModelOption, InfluencerTask, MediaVideoMeta, RefImageItem, Selection, StreamerIdentity, StyleCustomImages, StyleDimensionId, StyleExtractRecord, StyleOverrides, StyleReferenceHistoryByDim, StyleReferenceHistoryItem, StylingRefSlot, StylingReferenceInput, TaskKind, UpscaleImageItem, UpscaleImageSource, UpscaleVideoSource, VideoGenerationResolution, VideoQualityTier } from '@/domain/influencer/types';
import { type ImageUpscaleFormState, type VideoUpscaleFormState } from '@/domain/influencer/upscale';
import { type CachedExtractedVideo } from '@/services/api/research-media-service';
import { type HeroTemplateItem } from '@/services/api/starmiro-catalog';
import { type WorkCacheSlot, type WorkMediaCacheEntry } from '@/domain/influencer/work-media-cache';
import { type TaskCompletionNotice } from '@/domain/influencer/task-lifecycle';
import { type FavoriteTemplateRecord } from '@/domain/influencer/template-favorites';
import { type ExploreSearchSource, type HotSearchKeyword, type RecentSearchRecord } from '@/domain/influencer/template-search';
import { type UserCreatorPreferences } from '@/domain/influencer/user-preferences';

export type WorksFilter = 'all' | 'character' | 'video' | 'running';
export type StudioEntryMode = 'fresh' | 'prefill';
export type RemakeScrollTarget = 'top' | 'style' | null;
export type MultiViewSubmitResult =
  | { status: 'submitted' }
  | { status: 'login_required'; reason: LoginGateReason }
  | { status: 'paywall_required'; requiredCredits: number }
  | { status: 'failed' };

export type UploadedRemoteFile = {
  url: string;
  fileId?: string;
  expiresAt?: number;
  retentionClass?: string;
};

export type ExploreCategoryCacheEntry = {
  hero: HeroTemplateItem[];
  templates: HeroTemplateItem[];
  categories: ExploreCategoryOption[];
  cursor: string | null;
  hasMore: boolean;
  feedMode: ExploreFeedMode;
  savedAt: number;
};

export interface OptimisticJobContext {
  token: string;
  requestId: string;
  scope: IdentityStorageScope | null;
  isJobActive: () => boolean;
  markCreating: () => void;
}

export interface OptimisticJobResult {
  created: InfluencerTask | null | undefined;
  localMeta?: LocalTaskMetadata;
  extraSuccessState?: Partial<WorkbenchState>;
}

export interface OptimisticSubmissionJob {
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

export interface PrepareRemakeOpts {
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

export interface StylingDraftSubject {
  id: string;
  uri: string | number;
  remoteUrl?: string;
  meta?: { width?: number; height?: number; bytes?: number; mimeType?: string };
}

export interface StylingWorkbenchDraft {
  subjects: StylingDraftSubject[];
  activeSubjectIndex: number;
  selection: Selection;
  selectedPresetId: string | undefined;
  baseRecipeId: string | undefined;
  makeupIntensity: string;
  cloudReferences: Partial<Record<StylingRefSlot, StylingReferenceInput>>;
  cloudArtStyle: StylingCloudArtStyle | null;
  customUploads: StylingCustomUploadMap;
  locks: Record<string, boolean>;
  outputViewMode: StylingOutputViewMode;
  tierId: StylingGenerationTierId;
  aspectRatio: IdentityAspectRatio;
  prompt: string;
  retouchPrompt: string;
  retouchReferences: StylingCustomUploadItem[];
}

export interface CharacterDesignSubmitInput {
  tier: CharacterTier;
  selection: Selection;
  refPhoto: CharacterDesignDraftState['refPhoto'];
  title: string;
  cnDomestic?: boolean;
  cloudRefs?: Partial<Record<CnCharacterCloudSlot, CharacterDesignCloudRef>>;
  presetHint?: string;
}

export type CharacterDesignSubmitResult =
  | { ok: true; taskId: string }
  | { ok: false; reason: 'login' | 'paywall' | 'unavailable' };

export interface WorkbenchState {
  hydratedScope: IdentityStorageScope | null;
  identities: StreamerIdentity[];
  defaultIdentityId: string;
  selectedIdentityId: string | null;
  studioEntryMode: StudioEntryMode;
  studioPrefillIdentityId: string | null;
  studioInitialSubject: StudioInitialSubjectDraft | null;
  stylingDraft: { scope: string; data: StylingWorkbenchDraft } | null;
  stylingGeneration: StylingGenerationDraft | null;
  stylingHistory: StylingHistoryEntry[];
  characterDesignDraft: { scope: string; data: CharacterDesignDraftState } | null;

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
  setStylingDraft: (scope: string, data: StylingWorkbenchDraft) => void;
  clearStylingDraft: (scope?: string) => void;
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
  startStyleElementExtract: (
    dim: StyleDimensionId,
    input: StyleReferenceInput,
    opts?: SubmitNavigationOptions,
  ) => Promise<boolean>;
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
  setCharacterDesignDraft: (scope: string, data: CharacterDesignDraftState) => void;
  clearCharacterDesignDraft: (scope?: string) => void;
  submitCharacterDesign: (
    input: CharacterDesignSubmitInput,
    opts?: SubmitNavigationOptions,
  ) => Promise<CharacterDesignSubmitResult>;
  deleteWork: (taskId: string) => void;
  touchWorkMediaCache: (taskId: string, opts?: { deferDownload?: boolean }) => void;
  prewarmVisibleWorkVideos: (taskIds: readonly string[]) => void;
  releaseProtectedWorkCache: (taskId: string) => void;
  invalidateWorkMediaCache: (taskId: string, slot: WorkCacheSlot) => void;
  syncLiveTasks: (opts?: { fresh?: boolean; showLoading?: boolean; staleTimeMs?: number }) => Promise<void>;
  loadMoreLiveTasks: () => Promise<void>;
  acknowledgeCompletedTask: (taskId: string) => void;
  dismissTaskCompletionNotice: () => void;
  requestWorkPreview: (taskId: string) => void;
  consumePendingWorkPreview: () => string | null;
}


export type WorkbenchSet = (
  partial:
    | WorkbenchState
    | Partial<WorkbenchState>
    | ((state: WorkbenchState) => WorkbenchState | Partial<WorkbenchState>),
) => void;
export type WorkbenchGet = () => WorkbenchState;

export interface WorkbenchOptimisticHelpers {
  patchOptimisticTask: (taskId: string, patch: Partial<InfluencerTask>) => void;
  applyOptimisticStatePatch: (
    taskId: string,
    opts: {
      taskPatch?: Partial<InfluencerTask>;
      remove?: boolean;
      extraTransform?: (state: WorkbenchState) => Partial<WorkbenchState>;
    },
  ) => void;
  runOptimisticJob: (jobTaskId: string, activeToken: string) => Promise<void>;
  dispatchOptimisticJob: (
    task: InfluencerTask,
    job: OptimisticSubmissionJob,
    activeToken: string,
    extraInitialState?: Partial<WorkbenchState>,
  ) => void;
  persistStyleHistoryRecordAsync: (
    targetScope: IdentityStorageScope | null,
    dim: StyleDimensionId,
    storedItem: StyleReferenceHistoryItem,
    evictedItems: StyleReferenceHistoryItem[],
  ) => Promise<void>;
}

export type ExploreSlice = Pick<
  WorkbenchState,
  | 'saveUserPreferences'
  | 'dismissOnboardingReadySheet'
  | 'analyzeLiveScreenshotAsync'
  | 'skipCreatorOnboarding'
  | 'setExploreCategory'
  | 'loadExploreFeed'
  | 'loadLiveExplore'
  | 'resolveSharedTemplateById'
  | 'recordFeedEvent'
  | 'dislikeTemplate'
  | 'toggleFavoriteTemplate'
  | 'addRecentSearch'
  | 'removeRecentSearch'
  | 'clearRecentSearches'
  | 'loadHotSearchKeywords'
  | 'reportTemplateSearchQuery'
  | 'refreshLivePricing'
>;

export type StylingSlice = Pick<
  WorkbenchState,
  | 'setDefaultIdentity'
  | 'selectIdentityForRemake'
  | 'prepareStudio'
  | 'setStylingDraft'
  | 'clearStylingDraft'
  | 'clearStylingGeneration'
  | 'preuploadLocalImage'
  | 'preuploadLocalVideo'
  | 'preuploadRefVideo'
  | 'preuploadUpscaleImage'
  | 'generateStylingPreview'
  | 'retryOptimisticTask'
  | 'commitStylingLook'
  | 'renameIdentity'
  | 'saveTaskAsIdentity'
  | 'importAlbumIdentity'
>;

export type RemakeSlice = Pick<
  WorkbenchState,
  | 'prepareRemake'
  | 'clearRemakeScrollTarget'
  | 'clearRemakeAutoOpenPicker'
  | 'setRefVideo'
  | 'commitPickedRefVideoFromSearch'
  | 'updateRefVideoDuration'
  | 'setActiveStyleDim'
  | 'setStyleOverride'
  | 'setPublicStyleSelection'
  | 'resetStyleOverrides'
  | 'setRemakeCustomDraft'
  | 'clearRemakeCustomDraft'
  | 'pinStyleSessionSnapshot'
  | 'releaseStyleSessionSnapshot'
  | 'restoreStyleSessionSnapshot'
  | 'setStyleCustomImage'
  | 'removeStyleCustomImage'
  | 'selectStyleReferenceHistoryItem'
  | 'probeRemakeCloudFiles'
  | 'preuploadStyleHistoryItem'
  | 'preuploadRemakeLocalAssets'
  | 'replaceArchivedStyleHistoryItem'
  | 'switchArchivedStyleHistoryToOriginal'
  | 'replaceArchivedCustomImage'
  | 'removeStyleReferenceHistoryItem'
  | 'setStyleDefault'
  | 'setActiveStyleAsDefault'
  | 'clearStyleDefault'
  | 'applyStyleDirectImage'
  | 'startStyleElementExtract'
  | 'setStyleExtractViewMode'
  | 'commitStyleExtractMode'
  | 'submitRemakeGeneration'
  | 'extractVideoFromUrl'
  | 'importReferenceLinkToRemake'
  | 'importStyleReferenceVideoFromLink'
  | 'importWorkFromLink'
  | 'importWorksFromAlbum'
  | 'selectExtractedVariant'
  | 'ensureExtractedVideoCached'
  | 'handoffExtractedToRemake'
  | 'markExtractedSaved'
  | 'clearExtractedVideo'
  | 'clearExtractError'
>;

export type CharacterDesignSlice = Pick<
  WorkbenchState,
  | 'setCharacterDesignDraft'
  | 'clearCharacterDesignDraft'
  | 'submitCharacterDesign'
>;

export type WorksUpscaleSlice = Pick<
  WorkbenchState,
  | 'setWorksFilter'
  | 'prepareUpscaleVideo'
  | 'setUpscaleVideoSource'
  | 'prepareUpscaleImage'
  | 'setUpscaleImageSource'
  | 'submitVideoUpscale'
  | 'submitImageUpscale'
  | 'generateMultiViewForTask'
  | 'deleteWork'
  | 'touchWorkMediaCache'
  | 'prewarmVisibleWorkVideos'
  | 'releaseProtectedWorkCache'
  | 'invalidateWorkMediaCache'
  | 'syncLiveTasks'
  | 'loadMoreLiveTasks'
  | 'acknowledgeCompletedTask'
  | 'dismissTaskCompletionNotice'
  | 'requestWorkPreview'
  | 'consumePendingWorkPreview'
>;
