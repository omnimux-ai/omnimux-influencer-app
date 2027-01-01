import { Asset as ExpoAsset } from 'expo-asset';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { AppState, Platform } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { getApiBaseUrl, getInitialDataMode, getMediaBaseUrl, type DataMode } from '@/config/env';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { tActive } from '@/i18n/translate';
import { isSessionExpiredError } from '@/domain/influencer/auth-gate';
import {
  runPreSubmitBalanceGate,
  type PreSubmitBalanceGateParams,
  type PreSubmitBalanceGateResult,
} from '@/domain/influencer/balance-gate';
import { summarizeDiagnosticError } from '@/domain/influencer/error-observability';
import { isLiveAccountScope, resolveIdentityStorageScope, type AccountStorageScope, type IdentityStorageScope } from '@/domain/influencer/identity-scope';
import { areTaskListsEqual, filterVisibleWorkTasks, hasActiveGatewayTasks, hydrateMultiviewTasks, mergeGatewayCharactersIntoIdentities, mergeLocalVideoTaskMetadata, normalizeGatewayTask, prependTaskToWorks, reconcileAutoDefaultIdentityTasks, restoreLocalExploreTemplateMetadata, type GatewayCapabilities } from '@/domain/influencer/live-adapters';
import { isLocalImportedTask } from '@/domain/influencer/local-works';
import { LOCAL_VIDEO_UPLOAD_CACHE_MAX_ENTRIES, buildScopedLocalUploadCacheKey, buildScopedVideoSourceCacheKey, createScopedUploadCache, filterUnreplacedOptimisticTasks, isOptimisticTask, mergeWorksWithOptimisticTasks } from '@/domain/influencer/optimistic-tasks';
import { buildLinkImportTelemetryHeaders, isValidResearchImportId, shouldReportLinkTelemetry, type LinkImportReportPayload } from '@/domain/influencer/link-telemetry';
import { isDirectHttpMediaUrl, isOwnedGatewayReferenceUrl } from '@/domain/influencer/media-save';
import { isHttpSchemeUrl, isPublicHttpsMediaUrl, resolveReusableRemoteUrl } from '@/domain/influencer/remote-media-expiry';
import { validateImageCandidate } from '@/domain/influencer/media-validation';
import { filterHiddenTasks } from '@/domain/influencer/network-resilience';
import { flattenUniqueTaskPages } from '@/domain/influencer/pagination';
import { type StyleSessionSnapshot } from '@/domain/influencer/remake-style-dock';
import { pinDefaultIdentityFirst, resolveNextSelectedIdentityId } from '@/domain/influencer/remake-recipe';
import { buildSafeVideoUploadFileName } from '@/domain/influencer/research-video';
import { createIdempotentRequestId } from '@/domain/influencer/request-id';
import { collectStyleRefHistoryPersistedFileNames, collectStyleRefHistoryUris, patchStyleReferenceHistoryItem } from '@/domain/influencer/style-reference-history';
import { STYLING_PRESETS, isSlotAllowedInThreeView, isStudioSheetViewMode } from '@/domain/influencer/styling';
import type { ExtractSourceKind, ImageUpscaleModelOption, InfluencerTask, MediaVideoMeta, StreamerIdentity, StyleCustomImages, StyleDimensionId, StyleExtractRecord, StyleReferenceHistoryItem, StylingRefSlot, UpscaleImageItem, UpscaleImageSource } from '@/domain/influencer/types';
import { validateUpscaleImageCandidate } from '@/domain/influencer/upscale';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { resolveBundledAssetToLocalFile, resolveLocalFileMeta } from '@/services/api/media-probe';
import { uploadLocalMediaToGateway } from '@/services/api/media-upload';
import { shouldCheckLocalVideoForNormalization } from '@/domain/influencer/video-container-check';
import { cleanupCapturedFrameFile } from '@/services/media/video-frame-capture';
import { optimizeLocalImageForUpload } from '@/services/media/image-upload-optimizer';
import { inspectLocalVideoGatewayCompliance, normalizeReferenceVideoForGateway } from '@/services/media/video-normalizer';
import { downloadExtractedVideoToCache } from '@/services/api/research-media-service';
import { HERO_TEMPLATES } from '@/services/api/starmiro-catalog';
import { savePersistedIdentities } from '@/services/storage/identity-storage';
import { WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT, WORK_MEDIA_CACHE_CONCURRENCY, WORK_MEDIA_CACHE_FAIL_COOLDOWN_MS, WORK_MEDIA_CACHE_MAX_BYTES, attachCachedMediaToTasks, pruneWorkCacheEntriesLru, selectPendingWorkCacheJobs, serializeCachedTasksSnapshot, serializePendingTemplateMetadata, type WorkMediaCacheEntry, type WorkMediaCacheJob } from '@/domain/influencer/work-media-cache';
import { detectTaskLifecycleTransitions, pruneRecentlyCompletedMap } from '@/domain/influencer/task-lifecycle';
import { resolvePlayableTaskVideoUri, resolveRemoteTaskVideoUri, resolveVideoThumbnailCacheKey } from '@/domain/influencer/work-preview';
import { canAutoDownloadHeavyWorkVideo } from '@/services/media/network-cost';
import { prefetchVideoThumbnail } from '@/services/media/video-thumbnail-service';
import { clearPrebufferedWorkVideos } from '@/services/media/work-video-prebuffer';
import { cancelScheduledWorkMediaCacheManifest, deleteCachedWorkFiles, downloadWorkMediaToCache, flushScheduledWorkMediaCacheManifest, saveWorkMediaCacheManifest, scheduleSaveWorkMediaCacheManifest } from '@/services/storage/work-media-cache-storage';
import { deletePersistedStyleReferenceFiles, persistStyleReferenceFile, savePersistedStyleReferenceHistory } from '@/services/storage/style-reference-history-storage';
import { useAuthStore } from '../auth-store';
import { useToastStore } from '../toast-store';
import { type ExploreCategoryCacheEntry, type OptimisticSubmissionJob, type StylingGenerationInput, type StylingSubjectUploadInput, type UploadedRemoteFile, type WorkbenchGet, type WorkbenchOptimisticHelpers, type WorkbenchSet, type WorkbenchState, type WorksFilter } from './types';

export const wbRuntime = {
  refVideoBgNormalizeSeq: 0,
  syncLiveTasksInFlight: null as Promise<void> | null,
  loadMoreTasksInFlight: null as Promise<void> | null,
  syncLiveTasksEpoch: 0,
  lastFreshTasksSyncAtMs: 0,
  lastTasksSyncAtMs: 0,
  hydrateSessionEpoch: 0,
  activeHydrateKey: null as string | null,
  activeHydratePromise: null as Promise<void> | null,
  legacyStorageCleanedThisSession: false,
  deferredHydrationLoadedScope: null as IdentityStorageScope | null,
  deferredHydrationInFlight: null as Promise<void> | null,
  deferredHydrationTarget: null as {
    scope: IdentityStorageScope | null;
    mode: DataMode;
    epoch: number;
    scopeChanged: boolean;
  } | null,
  deferredHydrationTimer: null as ReturnType<typeof setTimeout> | null,
  rawLiveTaskPages: [] as InfluencerTask[][],
  pricingRefreshEpoch: 0,
  exploreFeedRequestEpoch: 0,
  cloudFileProbeEpoch: 0,
  lastCloudFileProbeAt: 0,
  workCacheEpoch: 0,
  pendingWorkCacheQueue: [] as WorkMediaCacheJob[],
  activeWorkCacheWorkers: 0,
  protectedPreviewTaskId: null as string | null,
  lastPersistedSnapshotKey: '',
  workCachePausedForBackground: false,
  activePlaybackYieldTokens: new Set<string>(),
  deferredPlaybackCacheTaskIds: new Set<string>(),
  styleHistorySaveTimer: null as ReturnType<typeof setTimeout> | null,
  styleHistorySaveScope: null as IdentityStorageScope | null,
  styleExtractRunSeq: 0,
  protectedStyleSessionUris: new Set<string>(),
  taskCompletionNoticeSeq: 0,
};

export const LOCK_360_CREDITS_FALLBACK = 4;
export const DEFAULT_GATEWAY_CAPABILITIES: GatewayCapabilities = {
  creationEnabled: null,
  video1080pAvailable: null,
  characterAvailable: null,
  referenceImageAvailable: null,
  multiviewAvailable: null,
};

export const IS_INITIAL_LIVE = getInitialDataMode() === 'live';
export const DEMO_WORK_IDS = new Set(['w1', 'w2', 'w3', 'w4', 'w5']);
export const EXPLORE_CATEGORY_CACHE_MAX = 8;

export const exploreCategoryCache = new Map<string, ExploreCategoryCacheEntry>();
export function rememberExploreCategoryCache(category: string, entry: ExploreCategoryCacheEntry): void {
  exploreCategoryCache.delete(category);
  exploreCategoryCache.set(category, entry);
  while (exploreCategoryCache.size > EXPLORE_CATEGORY_CACHE_MAX) {
    const oldest = exploreCategoryCache.keys().next().value;
    if (oldest === undefined) break;
    exploreCategoryCache.delete(oldest);
  }
}
export const uploadedBundledAssetUrls = new Map<number | string, UploadedRemoteFile>();
export const localImageUploadCache = createScopedUploadCache<UploadedRemoteFile>();
export const localVideoUploadCache = createScopedUploadCache<UploadedRemoteFile>({
  maxEntries: LOCAL_VIDEO_UPLOAD_CACHE_MAX_ENTRIES,
});

export const optimisticSubmissionJobs = new Map<string, OptimisticSubmissionJob>();

export const CLOUD_FILE_PROBE_THROTTLE_MS = 30_000;
export const inFlightHistoryPreuploads = new Set<string>();
export const generatingMultiViewTaskIds = new Set<string>();

export const failedWorkCacheCooldown = new Map<string, number>();

export const activeWorkCacheAbortControllers = new Set<AbortController>();
export const STYLE_HISTORY_LAST_USED_SAVE_DEBOUNCE_MS = 800;

export const activeStyleExtractTokens = new Map<StyleDimensionId, number>();
export const activeStyleExtractTimers = new Map<StyleDimensionId, ReturnType<typeof setTimeout>>();

export const MOCK_STYLE_EXTRACT_ASSETS: Record<StyleDimensionId, number> = {
  outfit: MEDIA_ASSETS.starmiroGalaVelvet as number,
  hair: MEDIA_ASSETS.starmiroModelBase as number,
  accessory: MEDIA_ASSETS.starmiroStreetOotd as number,
  scene: MEDIA_ASSETS.starmiroSunsetBeach as number,
};

export async function reportBlindSpotLinkImport(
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

export function clearStyleExtractTimer(dim: StyleDimensionId): void {
  const timer = activeStyleExtractTimers.get(dim);
  if (timer) {
    clearTimeout(timer);
    activeStyleExtractTimers.delete(dim);
  }
}


export function collectStyleSnapshotUris(snapshot: StyleSessionSnapshot): Set<string> {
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

let boundStoreApi: { getState: WorkbenchGet; setState: WorkbenchSet } | null = null;

export function bindWorkbenchStoreApi(api: {
  getState: WorkbenchGet;
  setState: WorkbenchSet;
}): void {
  boundStoreApi = api;
}

function getStoreState(): WorkbenchState {
  if (!boundStoreApi) {
    throw new Error('Workbench store runtime accessed before store initialization.');
  }
  return boundStoreApi.getState();
}

function setStoreState(
  partial:
    | WorkbenchState
    | Partial<WorkbenchState>
    | ((state: WorkbenchState) => WorkbenchState | Partial<WorkbenchState>),
): void {
  if (!boundStoreApi) {
    throw new Error('Workbench store runtime accessed before store initialization.');
  }
  boundStoreApi.setState(partial);
}

export function isStyleUriProtected(uri: string): boolean {
  if (!uri) return true;
  if (wbRuntime.protectedStyleSessionUris.has(uri)) return true;
  const state = getStoreState();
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

export function cleanupStyleUriIfUnprotected(uri?: string | null): void {
  if (!uri || isStyleUriProtected(uri)) return;
  cleanupCapturedFrameFile(uri);
}

export function cancelStyleExtractRun(dim: StyleDimensionId, discardUri?: string | null): void {
  activeStyleExtractTokens.delete(dim);
  clearStyleExtractTimer(dim);
  if (discardUri) {
    cleanupStyleUriIfUnprotected(discardUri);
  }
}

export function cancelAllStyleExtractRuns(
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

export async function resolveMockStyleExtractUri(dim: StyleDimensionId, fallbackUri: string): Promise<string> {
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

export function scheduleStyleExtractTimer(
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

export function bumpSyncTasksEpoch(): void {
  wbRuntime.syncLiveTasksEpoch += 1;
  wbRuntime.syncLiveTasksInFlight = null;
  wbRuntime.loadMoreTasksInFlight = null;
  wbRuntime.lastFreshTasksSyncAtMs = 0;
  wbRuntime.lastTasksSyncAtMs = 0;
}

export function getCurrentStorageScope(): IdentityStorageScope | null {
  const auth = useAuthStore.getState();
  return resolveIdentityStorageScope({
    dataMode: auth.dataMode,
    isGuest: auth.isGuest,
    token: auth.token,
    accountKey: auth.accountKey,
  });
}

export function sanitizeLiveMediaDrafts(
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


export function computeTaskLifecyclePatch(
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
  wbRuntime.taskCompletionNoticeSeq += 1;

  return {
    ...(nextRecently !== opts.prevRecentlyCompleted
      ? { recentlyCompletedTaskIds: nextRecently }
      : {}),
    ...(!opts.suppressNotice && primaryTask
      ? {
          latestTaskCompletionNotice: {
            id: `tc_${now}_${wbRuntime.taskCompletionNoticeSeq}`,
            kind: noticeKind,
            tasks: noticeTasks,
            primaryTask,
            createdAt: now,
          },
        }
      : {}),
  };
}

export function reconcileLiveTaskPages(params: {
  get: () => WorkbenchState;
  set: (partial: Partial<WorkbenchState>) => void;
  startScope: `user_${string}`;
  activeToken: string;
  prevActiveIds: Set<string>;
  hadActiveBefore: boolean;
  extraUpdates: Partial<WorkbenchState>;
  triggerAutoMultiview: boolean;
  alwaysPersistIfChanged?: boolean;
}): void {
  const {
    get,
    set,
    startScope,
    activeToken,
    prevActiveIds,
    hadActiveBefore,
    extraUpdates,
    triggerAutoMultiview,
  } = params;
  const current = get();
  const canUseLocalMetadata = current.hydratedScope === startScope &&
    getCurrentStorageScope() === startScope;
  const metaMap = canUseLocalMetadata
    ? restoreLocalExploreTemplateMetadata(current.localVideoMetaByTaskId, current.works)
    : {};
  const mergedRawItems = flattenUniqueTaskPages(wbRuntime.rawLiveTaskPages);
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
    { alreadyNormalized: true },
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
    resolveNextSelectedIdentityId(orderedIdentities, get().selectedIdentityId, nextDefaultId);

  const prevPending = get().pendingMultiviewTaskIds;
  const pendingMap = { ...prevPending };
  const readyForMultiview: string[] = [];
  for (const task of normalized) {
    if (
      triggerAutoMultiview &&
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

  const prevWorksNow = current.works;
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
  const pendingChanged =
    Object.keys(pendingMap).length !== Object.keys(prevPending).length ||
    Object.keys(pendingMap).some((k) => pendingMap[k] !== prevPending[k]);

  set({
    ...(canUseLocalMetadata && metaMap !== current.localVideoMetaByTaskId
      ? { localVideoMetaByTaskId: metaMap }
      : {}),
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

  if (worksChanged || params.alwaysPersistIfChanged || !wbRuntime.lastPersistedSnapshotKey) {
    const snapshotKey = buildSnapshotSignature(normalized);
    if (snapshotKey !== wbRuntime.lastPersistedSnapshotKey) {
      wbRuntime.lastPersistedSnapshotKey = snapshotKey;
      void saveWorkMediaCacheManifest(startScope, {
        version: 1,
        entries: get().workMediaCacheEntries,
        cachedTasks: normalized,
      });
    }
  }

  const newlyCompletedIds = triggerAutoMultiview
    ? new Set(
        normalized
          .filter((t) => prevActiveIds.has(t.task_id) && t.status === 'succeeded')
          .map((t) => t.task_id),
      )
    : null;
  enqueueAutoCacheWorks(
    startScope,
    activeToken,
    normalized,
    newlyCompletedIds && newlyCompletedIds.size > 0
      ? { priorityTaskIds: newlyCompletedIds }
      : undefined,
  );

  const anyActiveFinished =
    hadActiveBefore &&
    (!hasActiveGatewayTasks(normalized) ||
      normalized.some((t) => prevActiveIds.has(t.task_id) && !hasActiveGatewayTasks([t])));
  if (anyActiveFinished) {
    void useAuthStore.getState().refreshProfile();
  }

  if (triggerAutoMultiview) {
    for (const charTaskId of readyForMultiview) {
      void gatewayApi
        .createMultiView(activeToken, charTaskId, createIdempotentRequestId('mv', makeHexToken()))
        .then(() => {
          useToastStore.getState().show(tActive('store.wb.mvAutoTriggered'), 'success');
          return get().syncLiveTasks({ fresh: true });
        })
        .catch((err) => {
          console.warn('[workbench] auto createMultiView failed', {
            taskId: charTaskId,
            ...summarizeDiagnosticError(err),
          });
          useToastStore.getState().show(tActive('store.wb.mvAutoFailed'), 'error');
        });
    }
  }
}

export function buildSnapshotSignature(tasks: readonly InfluencerTask[]): string {
  const completed = serializeCachedTasksSnapshot(tasks)
    .map(
      (t) =>
        `${t.task_id}:${t.status}:${t.video_uri ?? ''}:${typeof t.image_uri === 'string' ? t.image_uri : ''}:${typeof t.multiview_uri === 'string' ? t.multiview_uri : ''}:${t.title}:${JSON.stringify(t.exploreTemplate) ?? ''}:${t.input?.source_task_id ?? ''}`,
    )
    .join('|');
  const pending = serializePendingTemplateMetadata(tasks);
  return pending.length ? `${completed}|${JSON.stringify(pending)}` : completed;
}

export function cancelDebouncedStyleHistorySave(): void {
  if (wbRuntime.styleHistorySaveTimer) {
    clearTimeout(wbRuntime.styleHistorySaveTimer);
    wbRuntime.styleHistorySaveTimer = null;
  }
  wbRuntime.styleHistorySaveScope = null;
}

export function flushDebouncedStyleHistorySave(): void {
  if (!wbRuntime.styleHistorySaveTimer) return;
  clearTimeout(wbRuntime.styleHistorySaveTimer);
  wbRuntime.styleHistorySaveTimer = null;
  const targetScope = wbRuntime.styleHistorySaveScope;
  wbRuntime.styleHistorySaveScope = null;
  if (targetScope) {
    void savePersistedStyleReferenceHistory(
      targetScope,
      getStoreState().styleReferenceHistory,
    );
  }
}

export function scheduleDebouncedStyleHistorySave(scope: IdentityStorageScope | null): void {
  if (!scope) return;
  wbRuntime.styleHistorySaveScope = scope;
  if (wbRuntime.styleHistorySaveTimer) {
    clearTimeout(wbRuntime.styleHistorySaveTimer);
  }
  wbRuntime.styleHistorySaveTimer = setTimeout(() => {
    wbRuntime.styleHistorySaveTimer = null;
    const targetScope = wbRuntime.styleHistorySaveScope;
    wbRuntime.styleHistorySaveScope = null;
    if (targetScope && getCurrentStorageScope() === targetScope) {
      void savePersistedStyleReferenceHistory(
        targetScope,
        getStoreState().styleReferenceHistory,
      );
    }
  }, STYLE_HISTORY_LAST_USED_SAVE_DEBOUNCE_MS);
  if (typeof (wbRuntime.styleHistorySaveTimer as unknown as { unref?: () => void }).unref === 'function') {
    (wbRuntime.styleHistorySaveTimer as unknown as { unref: () => void }).unref();
  }
}

export function abortActiveWorkCacheDownloads(): void {
  for (const controller of activeWorkCacheAbortControllers) {
    try {
      controller.abort();
    } catch {
      // Ignore already-aborted controllers.
    }
  }
  activeWorkCacheAbortControllers.clear();
}

export function isWorkCachePausedForPlayback(): boolean {
  return wbRuntime.activePlaybackYieldTokens.size > 0;
}

export function deferWorkCacheTaskAfterPlayback(taskId: string): void {
  if (!taskId) return;
  wbRuntime.deferredPlaybackCacheTaskIds.add(taskId);
}

/**
 * Suspends background full-file work media downloads while a foreground video plays,
 * aborting active downloads immediately so bandwidth prioritizes first-frame startup.
 * On the last release, deferred and queued downloads resume cleanly.
 */
export function acquireWorkCachePlaybackYield(
  token: string,
  opts?: { deferTaskId?: string | null },
): () => void {
  if (opts?.deferTaskId) {
    wbRuntime.deferredPlaybackCacheTaskIds.add(opts.deferTaskId);
  }
  wbRuntime.activePlaybackYieldTokens.add(token);
  if (wbRuntime.activePlaybackYieldTokens.size === 1) {
    abortActiveWorkCacheDownloads();
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    wbRuntime.activePlaybackYieldTokens.delete(token);
    if (wbRuntime.activePlaybackYieldTokens.size > 0 || wbRuntime.workCachePausedForBackground) {
      return;
    }
    const deferredIds = new Set(wbRuntime.deferredPlaybackCacheTaskIds);
    wbRuntime.deferredPlaybackCacheTaskIds.clear();
    const auth = useAuthStore.getState();
    const scope = getCurrentStorageScope();
    if (auth.dataMode === 'live' && auth.token && isLiveAccountScope(scope)) {
      enqueueAutoCacheWorks(
        scope,
        auth.token,
        getStoreState().works,
        deferredIds.size > 0
          ? { priorityTaskIds: deferredIds, bypassCooldown: true }
          : undefined,
      );
      if (wbRuntime.pendingWorkCacheQueue.length > 0) {
        pumpWorkCacheWorkers(scope, auth.token);
      }
    }
  };
}

export function pauseWorkCacheForBackground(): void {
  wbRuntime.workCachePausedForBackground = true;
  flushScheduledWorkMediaCacheManifest();
  flushDebouncedStyleHistorySave();
  abortActiveWorkCacheDownloads();
  clearPrebufferedWorkVideos();
}

export function resumeWorkCacheFromBackground(): void {
  wbRuntime.workCachePausedForBackground = false;
  if (isWorkCachePausedForPlayback()) return;
  const auth = useAuthStore.getState();
  const scope = getCurrentStorageScope();
  if (auth.dataMode === 'live' && auth.token && isLiveAccountScope(scope)) {
    enqueueAutoCacheWorks(scope, auth.token, getStoreState().works);
  }
}

export function resetWorkCacheRuntimeState(prevScope?: IdentityStorageScope | null): void {
  wbRuntime.workCacheEpoch += 1;
  wbRuntime.pendingWorkCacheQueue = [];
  wbRuntime.activePlaybackYieldTokens.clear();
  wbRuntime.deferredPlaybackCacheTaskIds.clear();
  failedWorkCacheCooldown.clear();
  wbRuntime.protectedPreviewTaskId = null;
  wbRuntime.lastPersistedSnapshotKey = '';
  abortActiveWorkCacheDownloads();
  clearPrebufferedWorkVideos();
  cancelDebouncedStyleHistorySave();
  if (prevScope && isLiveAccountScope(prevScope)) {
    cancelScheduledWorkMediaCacheManifest(prevScope);
  }
}

export function clearWorkCacheFailureCooldown(scope: AccountStorageScope, taskId: string): void {
  failedWorkCacheCooldown.delete(`${scope}:${taskId}:video`);
  failedWorkCacheCooldown.delete(`${scope}:${taskId}:image`);
  failedWorkCacheCooldown.delete(`${scope}:${taskId}:multiview`);
}

function pumpWorkCacheWorkers(scope: AccountStorageScope, token: string): void {
  if (
    wbRuntime.workCachePausedForBackground ||
    isWorkCachePausedForPlayback() ||
    wbRuntime.pendingWorkCacheQueue.length === 0
  ) {
    return;
  }

  const epoch = wbRuntime.workCacheEpoch;
  const pumpWorker = async () => {
    try {
      while (wbRuntime.pendingWorkCacheQueue.length > 0) {
        if (
          epoch !== wbRuntime.workCacheEpoch ||
          getCurrentStorageScope() !== scope ||
          wbRuntime.workCachePausedForBackground ||
          isWorkCachePausedForPlayback()
        ) {
          return;
        }
        const auth = useAuthStore.getState();
        if (auth.dataMode !== 'live' || auth.token !== token) {
          return;
        }

        const nextJob = wbRuntime.pendingWorkCacheQueue.shift();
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

        if (epoch !== wbRuntime.workCacheEpoch || getCurrentStorageScope() !== scope) {
          return;
        }

        if (!record) {
          if (controller.signal.aborted && isWorkCachePausedForPlayback()) {
            const exists = wbRuntime.pendingWorkCacheQueue.some(
              (q) => q.taskId === nextJob.taskId && q.slot === nextJob.slot,
            );
            if (!exists) {
              wbRuntime.pendingWorkCacheQueue.push(nextJob);
              wbRuntime.pendingWorkCacheQueue.sort((a, b) => b.priority - a.priority);
            }
            return;
          }
          if (!controller.signal.aborted) {
            failedWorkCacheCooldown.set(
              `${scope}:${nextJob.taskId}:${nextJob.slot}`,
              Date.now() + WORK_MEDIA_CACHE_FAIL_COOLDOWN_MS,
            );
          }
          continue;
        }

        failedWorkCacheCooldown.delete(`${scope}:${nextJob.taskId}:${nextJob.slot}`);

        const currentState = getStoreState();
        const prevEntries = currentState.workMediaCacheEntries;
        const prevTaskEntry = prevEntries[nextJob.taskId] ?? {};
        const updatedEntries: Record<string, WorkMediaCacheEntry> = {
          ...prevEntries,
          [nextJob.taskId]: {
            ...prevTaskEntry,
            [nextJob.slot]: record,
          },
        };

        const protectedSet = wbRuntime.protectedPreviewTaskId
          ? new Set([wbRuntime.protectedPreviewTaskId])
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

        setStoreState({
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
          const latest = getStoreState();
          wbRuntime.lastPersistedSnapshotKey = buildSnapshotSignature(latest.works);
          return {
            version: 1,
            entries: latest.workMediaCacheEntries,
            cachedTasks: latest.works,
          };
        });
      }
    } finally {
      wbRuntime.activeWorkCacheWorkers = Math.max(0, wbRuntime.activeWorkCacheWorkers - 1);
      if (
        !wbRuntime.workCachePausedForBackground &&
        !isWorkCachePausedForPlayback() &&
        wbRuntime.pendingWorkCacheQueue.length > 0 &&
        wbRuntime.activeWorkCacheWorkers < WORK_MEDIA_CACHE_CONCURRENCY &&
        epoch === wbRuntime.workCacheEpoch &&
        getCurrentStorageScope() === scope
      ) {
        wbRuntime.activeWorkCacheWorkers += 1;
        void pumpWorker();
      }
    }
  };

  while (
    wbRuntime.activeWorkCacheWorkers < WORK_MEDIA_CACHE_CONCURRENCY &&
    wbRuntime.pendingWorkCacheQueue.length > 0
  ) {
    wbRuntime.activeWorkCacheWorkers += 1;
    void pumpWorker();
  }
}

export function enqueueAutoCacheWorks(
  scope: IdentityStorageScope | null,
  token: string | null,
  tasks: readonly InfluencerTask[],
  opts?: {
    priorityTaskIds?: ReadonlySet<string>;
    viewportVideoTaskIds?: ReadonlySet<string>;
    bypassCooldown?: boolean;
  },
): void {
  if (Platform.OS === 'web' || !token || !isLiveAccountScope(scope)) {
    return;
  }
  const hasPriority = Boolean(opts?.priorityTaskIds && opts.priorityTaskIds.size > 0);
  if (wbRuntime.workCachePausedForBackground || (AppState.currentState && AppState.currentState !== 'active')) {
    if (!hasPriority) {
      return;
    }
  }

  const jobs = selectPendingWorkCacheJobs(
    tasks,
    getStoreState().workMediaCacheEntries,
    {
      maxAutoVideos: WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT,
      allowAutoVideo: canAutoDownloadHeavyWorkVideo(),
      maxBytes: WORK_MEDIA_CACHE_MAX_BYTES,
      priorityTaskIds: opts?.priorityTaskIds,
      viewportVideoTaskIds: opts?.viewportVideoTaskIds,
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

    const existingIdx = wbRuntime.pendingWorkCacheQueue.findIndex(
      (q) => q.taskId === job.taskId && q.slot === job.slot,
    );
    if (existingIdx >= 0) {
      if (job.priority > wbRuntime.pendingWorkCacheQueue[existingIdx].priority) {
        wbRuntime.pendingWorkCacheQueue[existingIdx] = job;
        changed = true;
      }
      continue;
    }

    wbRuntime.pendingWorkCacheQueue.push(job);
    changed = true;
  }

  if (isWorkCachePausedForPlayback()) {
    if (opts?.priorityTaskIds) {
      for (const taskId of opts.priorityTaskIds) {
        wbRuntime.deferredPlaybackCacheTaskIds.add(taskId);
      }
    }
    if (changed) {
      wbRuntime.pendingWorkCacheQueue.sort((a, b) => b.priority - a.priority);
    }
    return;
  }

  if (!changed && wbRuntime.activeWorkCacheWorkers >= WORK_MEDIA_CACHE_CONCURRENCY) {
    return;
  }

  wbRuntime.pendingWorkCacheQueue.sort((a, b) => b.priority - a.priority);
  pumpWorkCacheWorkers(scope, token);
}

export function makeHexToken(): string {
  const bytes = Crypto.getRandomBytes(6);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getDefaultRefVideo(): MediaVideoMeta {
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

export function dedupeIdentities(list: StreamerIdentity[]): StreamerIdentity[] {
  const seen = new Set<string>();
  const result: StreamerIdentity[] = [];
  for (const item of list) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export function dedupeTasksById(list: InfluencerTask[]): InfluencerTask[] {
  const seen = new Set<string>();
  const result: InfluencerTask[] = [];
  for (const item of list) {
    if (!item.task_id || seen.has(item.task_id)) continue;
    seen.add(item.task_id);
    result.push(item);
  }
  return result;
}

export async function uploadLocalOrAssetImageToGateway(params: {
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
    if (isHttpSchemeUrl(source)) {
      return isPublicHttpsMediaUrl(source) ? { url: source.trim() } : null;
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

export async function uploadUpscaleLocalImageToGateway(params: {
  token: string;
  item: UpscaleImageItem;
  activeModel: ImageUpscaleModelOption;
  tag: string;
  scope?: IdentityStorageScope | null;
  forceReupload?: boolean;
}): Promise<UploadedRemoteFile> {
  const { item } = params;
  const hasLocalFallback =
    typeof item.uri === 'string' && !isHttpSchemeUrl(item.uri) && !item.uri.startsWith('mock://');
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
  if (typeof item.uri === 'string' && isHttpSchemeUrl(item.uri)) {
    if (!isPublicHttpsMediaUrl(item.uri)) {
      throw new GatewayError(tActive('store.wb.imageUploadFailed'));
    }
    return { url: item.uri.trim() };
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

export async function uploadLocalVideoToGateway(params: {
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

export function isRefVideoReadyWithoutUpload(
  refVideo: MediaVideoMeta,
  scope: IdentityStorageScope | null,
): boolean {
  const hasLocalFallback =
    typeof refVideo.uri === 'string' &&
    !isHttpSchemeUrl(refVideo.uri) &&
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

export async function resolveAndUploadRefVideoToGateway(params: {
  token: string;
  refVideo: MediaVideoMeta;
  scope?: IdentityStorageScope | null;
  onNormalizeProgress?: (pct: number) => void;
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
    !isHttpSchemeUrl(refVideo.uri) &&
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
      onProgress: params.onNormalizeProgress
        ? (event) => {
            const pct = Math.min(20, Math.max(5, Math.round(5 + event.progress * 15)));
            params.onNormalizeProgress?.(pct);
          }
        : undefined,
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

export function pickMockStylingResultAsset(input: StylingGenerationInput): number {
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

export function resolveStylingSubjectItems(
  input: Pick<StylingGenerationInput, 'subjectUri' | 'remoteSubjectUrl' | 'subjectMeta' | 'subjectItems'>,
): StylingSubjectUploadInput[] {
  if (input.subjectItems && input.subjectItems.length > 0) {
    return input.subjectItems;
  }
  return input.subjectUri
    ? [{ uri: input.subjectUri, remoteUrl: input.remoteSubjectUrl, meta: input.subjectMeta }]
    : [];
}

export function lookupIdentityRemoteExpiry(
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

export function areStylingUploadsReadyInCache(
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
      !isHttpSchemeUrl(subject.uri) &&
      !subject.uri.startsWith('mock://');
    const reusableRemote = resolveReusableRemoteUrl({
      remoteUrl: subject.remoteUrl,
      expiresAt: lookupIdentityRemoteExpiry(identities, subject),
      hasLocalFallback,
    });
    const ready =
      Boolean(reusableRemote) ||
      (typeof subject.uri === 'string' && isPublicHttpsMediaUrl(subject.uri)) ||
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
      if (typeof ref.uri === 'string' && isPublicHttpsMediaUrl(ref.uri)) {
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
      if (typeof custom.uri === 'string' && isPublicHttpsMediaUrl(custom.uri)) {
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

export function doesOptimisticJobScopeMatch(
  jobScope: IdentityStorageScope | null,
  currentScope: IdentityStorageScope | null,
): boolean {
  return jobScope === null
    ? currentScope === null || isLiveAccountScope(currentScope)
    : currentScope === jobScope;
}

export function reconcileRemainingOptimisticTasks(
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



export function ensureSufficientBalanceBeforeSubmit(
  params: PreSubmitBalanceGateParams,
): Promise<PreSubmitBalanceGateResult> {
  return runPreSubmitBalanceGate(params, {
    getAuthSnapshot: () => {
      const auth = useAuthStore.getState();
      return {
        dataMode: auth.dataMode,
        isGuest: auth.isGuest,
        token: auth.token,
        credits: auth.credits,
        balanceSynced: auth.balanceSynced,
        billingMe: auth.billingMe,
      };
    },
    getScope: () => getCurrentStorageScope(),
    refreshProfile: (opts) => useAuthStore.getState().refreshProfile(opts),
    openLoginGate: (reason) => useAuthStore.getState().openLoginGate(reason),
    openPaywall: (requiredCredits, onResume) =>
      useAuthStore.getState().openPaywall(requiredCredits, onResume),
  });
}

export function createOptimisticJobHelpers(
  set: WorkbenchSet,
  get: WorkbenchGet,
): WorkbenchOptimisticHelpers {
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

      if (normalizedCreated?.exploreTemplate && isLiveAccountScope(startScope)) {
        const { works, workMediaCacheEntries } = get();
        void saveWorkMediaCacheManifest(startScope, {
          version: 1,
          entries: workMediaCacheEntries,
          cachedTasks: works,
        });
      }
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
    patchOptimisticTask,
    applyOptimisticStatePatch,
    runOptimisticJob,
    dispatchOptimisticJob,
    persistStyleHistoryRecordAsync,
  };
}

