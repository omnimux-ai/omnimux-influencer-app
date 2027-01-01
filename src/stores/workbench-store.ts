import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { getApiBaseUrl, getPublicAssetMarket } from '@/config/env';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { filterIdentitiesForScope, isLiveAccountScope, resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import { DEFAULT_PRICING_CONFIG } from '@/domain/influencer/live-adapters';
import { filterLocalWorksForScope, isLocalImportedTask } from '@/domain/influencer/local-works';
import { isOptimisticTask, mergeWorksWithOptimisticTasks } from '@/domain/influencer/optimistic-tasks';
import { buildLinkImportTelemetryHeaders } from '@/domain/influencer/link-telemetry';
import { filterHiddenTasks } from '@/domain/influencer/network-resilience';
import { publicStyleReferenceKey, type PublicStyleSelection } from '@/domain/influencer/public-style-assets';
import { STYLE_DIMENSION_ORDER, syncStyleSelectionOrder, updateStyleSelectionOrder } from '@/domain/influencer/remake-style-dock';
import { CUSTOM_STYLE_OVERRIDE_ID, DEFAULT_STYLE_OVERRIDES, FOLLOW_STYLE_OVERRIDE_ID, pinDefaultIdentityFirst, resolveNextSelectedIdentityId } from '@/domain/influencer/remake-recipe';
import { createEmptyStyleReferenceHistory, filterStyleReferenceHistoryForScope, mergeStyleReferenceHistoryByDim } from '@/domain/influencer/style-reference-history';
import { applyStyleDefaultsToDraft, filterStyleDefaultsForScope, getStyleDefaultKey, validateStyleDefaults, type StyleDefaultEntry, type StyleDefaultsByDim } from '@/domain/influencer/style-defaults';
import type { StyleCustomImages, StyleDimensionId } from '@/domain/influencer/types';
import { feedEventQueue } from '@/services/analytics/feed-event-queue';
import { gatewayApi } from '@/services/api/gateway-client';
import { INITIAL_STARMIR_WORKS, STYLE_PRESETS, createInitialIdentities } from '@/services/api/starmiro-catalog';
import { clearLegacyUnscopedHiddenWorksStorage, loadHiddenWorkIds } from '@/services/storage/hidden-works-storage';
import { clearLegacyUnscopedIdentityStorage, loadPersistedIdentities } from '@/services/storage/identity-storage';
import { loadPersistedLocalWorks } from '@/services/storage/local-works-storage';
import { attachCachedMediaToTasks, type WorkMediaCacheManifest } from '@/domain/influencer/work-media-cache';
import { loadWorkMediaCache } from '@/services/storage/work-media-cache-storage';
import { mergeFavoriteTemplateLists, parseGatewayFavoritesResponse } from '@/domain/influencer/template-favorites';
import { resolveHotSearchDisplayList } from '@/domain/influencer/template-search';
import { fromUserPreferencesDto, mergeGuestAndAccountPreferences } from '@/domain/influencer/user-preferences';
import { loadStoredTemplateFavorites, saveStoredTemplateFavorites } from '@/services/storage/favorites-storage';
import { loadStoredRecentSearches } from '@/services/storage/search-history-storage';
import { loadStoredUserPreferences, saveStoredUserPreferences } from '@/services/storage/preferences-storage';
import { loadPersistedStyleReferenceHistory } from '@/services/storage/style-reference-history-storage';
import { loadPersistedStyleDefaults, savePersistedStyleDefaults } from '@/services/storage/style-defaults-storage';
import { loadExploreFeedCache } from '@/services/storage/explore-feed-cache-storage';
import { useAuthStore } from './auth-store';
import { create } from 'zustand';
import {
  acquireWorkCachePlaybackYield,
  bindWorkbenchStoreApi,
  pauseWorkCacheForBackground,
  resumeWorkCacheFromBackground,
  createOptimisticJobHelpers,
  wbRuntime,
  DEFAULT_GATEWAY_CAPABILITIES,
  IS_INITIAL_LIVE,
  DEMO_WORK_IDS,
  exploreCategoryCache,
  localImageUploadCache,
  localVideoUploadCache,
  optimisticSubmissionJobs,
  inFlightHistoryPreuploads,
  generatingMultiViewTaskIds,
  cancelAllStyleExtractRuns,
  bumpSyncTasksEpoch,
  getCurrentStorageScope,
  sanitizeLiveMediaDrafts,
  buildSnapshotSignature,
  resetWorkCacheRuntimeState,
  makeHexToken,
  getDefaultRefVideo,
  dedupeIdentities,
  dedupeTasksById,
} from './workbench/runtime';
import { createCharacterDesignSlice } from './workbench/character-design-slice';
import { createExploreSlice } from './workbench/explore-slice';
import { createStylingSlice } from './workbench/styling-slice';
import { createRemakeSlice } from './workbench/remake-slice';
import { createWorksUpscaleSlice } from './workbench/works-upscale-slice';
import type { WorkbenchState } from './workbench/types';

export {
  acquireWorkCachePlaybackYield,
  pauseWorkCacheForBackground,
  resumeWorkCacheFromBackground,
};
export type {
  WorksFilter,
  StudioEntryMode,
  RemakeScrollTarget,
  MultiViewSubmitResult,
  SubmitNavigationOptions,
  SubmitRemakeOptions,
  StyleReferenceInput,
  StyleReferenceLinkVideo,
  ImportAlbumIdentityInput,
  StylingHistoryEntry,
  StylingSubjectUploadInput,
  StylingGenerationInput,
  StylingGenerationDraft,
  StudioInitialSubjectDraft,
  SharedTemplateResolution,
  StylingDraftSubject,
  StylingWorkbenchDraft,
} from './workbench/types';

export const useWorkbenchStore = create<WorkbenchState>((set, get) => {
  const helpers = createOptimisticJobHelpers(set, get);
  return {
  hydratedScope: null,
  identities: IS_INITIAL_LIVE ? [] : pinDefaultIdentityFirst(createInitialIdentities(), 'id_knit'),
  defaultIdentityId: IS_INITIAL_LIVE ? '' : 'id_knit',
  selectedIdentityId: IS_INITIAL_LIVE ? null : 'id_knit',
  studioEntryMode: 'fresh',
  studioPrefillIdentityId: null,
  studioInitialSubject: null,
  stylingDraft: null,
  stylingGeneration: null,
  stylingHistory: [],
  characterDesignDraft: null,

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
      wbRuntime.activeHydrateKey === hydrateKey &&
      (get().hydratedScope === targetScope || wbRuntime.activeHydratePromise !== null)
    ) {
      return wbRuntime.activeHydratePromise ?? Promise.resolve();
    }
    wbRuntime.activeHydrateKey = hydrateKey;
    const reqEpoch = ++wbRuntime.hydrateSessionEpoch;
    const run = (async () => {
    try {
    if (wbRuntime.deferredHydrationTimer) {
      clearTimeout(wbRuntime.deferredHydrationTimer);
      wbRuntime.deferredHydrationTimer = null;
    }
    wbRuntime.deferredHydrationInFlight = null;
    bumpSyncTasksEpoch();

    const currentStyle = get();
    const prevScope = currentStyle.hydratedScope;
    const scopeChanged = prevScope !== targetScope;
    if (scopeChanged) {
      wbRuntime.deferredHydrationLoadedScope = null;
    }
    wbRuntime.protectedStyleSessionUris.clear();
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
      wbRuntime.rawLiveTaskPages = [];
      resetWorkCacheRuntimeState(prevScope);
      exploreCategoryCache.clear();
      optimisticSubmissionJobs.clear();
      generatingMultiViewTaskIds.clear();
      localImageUploadCache.clearAll();
      localVideoUploadCache.clearAll();
      feedEventQueue.clear();
      wbRuntime.exploreFeedRequestEpoch += 1;
      wbRuntime.cloudFileProbeEpoch += 1;
      wbRuntime.lastCloudFileProbeAt = 0;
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
            characterDesignDraft: null,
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
            ...(scopeChanged ? { stylingDraft: null } : {}),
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
          reqEpoch !== wbRuntime.hydrateSessionEpoch ||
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
      reqEpoch !== wbRuntime.hydrateSessionEpoch ||
      latestAuth.dataMode !== mode ||
      latestAuth.token !== token ||
      latestScope !== targetScope
    ) {
      if (wbRuntime.activeHydrateKey === hydrateKey && reqEpoch === wbRuntime.hydrateSessionEpoch) {
        wbRuntime.activeHydrateKey = null;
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

    wbRuntime.deferredHydrationTarget = {
      scope: targetScope,
      mode,
      epoch: reqEpoch,
      scopeChanged,
    };
    const scheduleDeferred = () => {
      if (wbRuntime.deferredHydrationLoadedScope === targetScope) return;
      if (wbRuntime.deferredHydrationTimer) {
        clearTimeout(wbRuntime.deferredHydrationTimer);
      }
      wbRuntime.deferredHydrationTimer = setTimeout(() => {
        wbRuntime.deferredHydrationTimer = null;
        void get().ensureDeferredHydration();
      }, 50);
      if (
        typeof (wbRuntime.deferredHydrationTimer as unknown as { unref?: () => void }).unref === 'function'
      ) {
        (wbRuntime.deferredHydrationTimer as unknown as { unref: () => void }).unref();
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

      wbRuntime.rawLiveTaskPages = [];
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
      wbRuntime.lastPersistedSnapshotKey = buildSnapshotSignature(workCache.cachedTasks);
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
      wbRuntime.rawLiveTaskPages = [];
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
      localVideoMetaByTaskId: !token ? {} : {
        ...workCache?.pendingTemplateMetadata,
        ...get().localVideoMetaByTaskId,
      },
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
      if (wbRuntime.activeHydrateKey === hydrateKey && reqEpoch === wbRuntime.hydrateSessionEpoch) {
        wbRuntime.activeHydrateKey = null;
      }
      throw err;
    }
    })();
    wbRuntime.activeHydratePromise = run;
    try {
      await run;
    } finally {
      if (wbRuntime.activeHydratePromise === run) {
        wbRuntime.activeHydratePromise = null;
      }
    }
  },

  async ensureDeferredHydration() {
    const target = wbRuntime.deferredHydrationTarget;
    if (!target || wbRuntime.deferredHydrationLoadedScope === target.scope) {
      return;
    }
    if (wbRuntime.deferredHydrationInFlight) {
      await wbRuntime.deferredHydrationInFlight;
      return;
    }
    if (wbRuntime.deferredHydrationTimer) {
      clearTimeout(wbRuntime.deferredHydrationTimer);
      wbRuntime.deferredHydrationTimer = null;
    }

    const { scope: targetScope, mode, epoch: reqEpoch, scopeChanged } = target;
    const run = (async () => {
      const cleanupTasks: Promise<unknown>[] = [];
      if (!wbRuntime.legacyStorageCleanedThisSession) {
        wbRuntime.legacyStorageCleanedThisSession = true;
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

      if (reqEpoch !== wbRuntime.hydrateSessionEpoch || getCurrentStorageScope() !== targetScope) {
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

      wbRuntime.deferredHydrationLoadedScope = targetScope;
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
      if (reqEpoch !== wbRuntime.hydrateSessionEpoch || getCurrentStorageScope() !== targetScope) {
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

    wbRuntime.deferredHydrationInFlight = run;
    try {
      await run;
    } finally {
      if (wbRuntime.deferredHydrationInFlight === run) {
        wbRuntime.deferredHydrationInFlight = null;
      }
    }
  },

    ...createExploreSlice(set, get),
    ...createStylingSlice(set, get, helpers),
    ...createCharacterDesignSlice(set, get, helpers),
    ...createRemakeSlice(set, get, helpers),
    ...createWorksUpscaleSlice(set, get, helpers),
  };
});

bindWorkbenchStoreApi({
  getState: useWorkbenchStore.getState,
  setState: useWorkbenchStore.setState,
});
