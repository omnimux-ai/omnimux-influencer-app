import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { getApiBaseUrl } from '@/config/env';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { tActive } from '@/i18n/translate';
import { buildMockScreenshotAnalysis, parseScreenshotAnalysisDto } from '@/domain/influencer/screenshot-analysis';
import { toGatewayCreatorRole } from '@/domain/influencer/recommendation-taxonomy';
import { EXPLORE_ALL_CATEGORIES_KEY, mapExploreFeedResponseToTemplates, mapExploreSnapshotToTemplates, mapGatewayExploreItem, shouldResetExploreTemplatesOnCategoryLoad, type GatewayExploreItem } from '@/domain/influencer/explore-adapter';
import { buildLinkImportTelemetryHeaders } from '@/domain/influencer/link-telemetry';
import { mergeRefreshedLivePricing } from '@/domain/influencer/network-resilience';
import { MAX_SESSION_REALTIME_SIGNALS, compactSessionSignals, createFeedEvent } from '@/domain/influencer/recommendation-events';
import { feedEventQueue } from '@/services/analytics/feed-event-queue';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { HERO_TEMPLATES, VIDEO_REF_TEMPLATES } from '@/services/api/starmiro-catalog';
import { FAVORITE_TEMPLATE_FEED_CATEGORY_ID, resolveFavoriteCatalogTemplates, toggleFavoriteTemplateList } from '@/domain/influencer/template-favorites';
import { isValidShareTemplateId } from '@/domain/influencer/template-share';
import { mapGatewayHotSearchResponse, removeRecentSearchItem, resolveHotSearchDisplayList, upsertRecentSearchList } from '@/domain/influencer/template-search';
import { createDefaultUserPreferences, rankTemplatesLocallyByPreferences, toUserPreferencesDto } from '@/domain/influencer/user-preferences';
import { saveStoredTemplateFavorites } from '@/services/storage/favorites-storage';
import { saveStoredRecentSearches } from '@/services/storage/search-history-storage';
import { getOrCreateInstallDeviceId } from '@/services/auth/device-id';
import { saveStoredUserPreferences } from '@/services/storage/preferences-storage';
import { saveExploreFeedCache } from '@/services/storage/explore-feed-cache-storage';
import { useAuthStore } from '../auth-store';
import { useReferralStore } from '../referral-store';
import { type ExploreSlice, type WorkbenchGet, type WorkbenchSet } from './types';
import {
  wbRuntime,
  exploreCategoryCache,
  rememberExploreCategoryCache,
  getCurrentStorageScope,
} from './runtime';

export function createExploreSlice(
  set: WorkbenchSet,
  get: WorkbenchGet,
): ExploreSlice {
  return {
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

    const reqEpoch = isLoadMore ? wbRuntime.exploreFeedRequestEpoch : ++wbRuntime.exploreFeedRequestEpoch;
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
      if (reqEpoch !== wbRuntime.exploreFeedRequestEpoch) {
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
      if (reqEpoch !== wbRuntime.exploreFeedRequestEpoch) {
        return;
      }
      if (!isLoadMore && err instanceof GatewayError && err.status === 404) {
        try {
          const snapshot = await gatewayApi.fetchExplore(token);
          if (reqEpoch !== wbRuntime.exploreFeedRequestEpoch) {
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
          if (reqEpoch === wbRuntime.exploreFeedRequestEpoch) {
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
      if (reqEpoch === wbRuntime.exploreFeedRequestEpoch) {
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
    const reqEpoch = ++wbRuntime.pricingRefreshEpoch;
    try {
      const [pricingRes, groupsRes, optionsRes] = await Promise.allSettled([
        gatewayApi.fetchPricing(startToken),
        startToken ? gatewayApi.fetchUserGroups(startToken) : Promise.resolve(null),
        startToken ? gatewayApi.fetchOptions(startToken) : Promise.resolve(null),
      ]);
      const latestAuth = useAuthStore.getState();
      if (
        reqEpoch !== wbRuntime.pricingRefreshEpoch ||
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

  };
}
