import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, Play, Search, Trash2, X } from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  TemplateVideoPreviewModal,
  type TemplatePreviewOutcomePayload,
} from '@/components/ui/TemplateVideoPreviewModal';
import { useSafeBack } from '@/components/ui/useSafeBack';
import { getApiBaseUrl } from '@/config/env';
import {
  buildTemplateRefVideo,
  chunkTemplateRows,
  formatTemplateDurationSec,
  mapExploreSnapshotToTemplates,
  type ExploreCatalogTemplate,
} from '@/domain/influencer/explore-adapter';
import { scheduleImagePrefetch } from '@/services/media/image-prefetch-scheduler';
import { buildLinkImportTelemetryHeaders } from '@/domain/influencer/link-telemetry';
import {
  localizeHotSearchKeyword,
  mapGatewayExploreSearchResponse,
  normalizeTemplateSearchQuery,
  parseTemplateSearchMode,
  resolveTemplateSearchPreviewActionLabel,
  searchTemplatesLocally,
  type ExploreSearchSource,
} from '@/domain/influencer/template-search';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { useHotSearchesQuery } from '@/services/api/queries';
import { VIDEO_REF_TEMPLATES, type HeroTemplateItem } from '@/services/api/starmiro-catalog';
import { localizeTemplateTitle } from '@/domain/influencer/mock-catalog-en';
import { useLocale, useT } from '@/i18n';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

const SEARCH_DEBOUNCE_MS = 280;
const SEARCH_PAGE_SIZE = 20;
const TEMPLATE_CARD_SCRIM_STOPS = [
  { offset: '55%', color: COLORS.mediaScrim, opacity: 0 },
  { offset: '100%', color: COLORS.mediaScrim, opacity: 0.82 },
] as const;

const SearchTemplateCard = memo(function SearchTemplateCard({
  item,
  onPress,
}: {
  item: ExploreCatalogTemplate;
  onPress: (item: HeroTemplateItem) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const displayTitle = localizeTemplateTitle(item.id, item.title, locale);
  const durationLabel = formatTemplateDurationSec(item.duration);
  const handlePress = useCallback(() => {
    onPress(item);
  }, [item, onPress]);
  return (
    <SpringPressable
      accessibilityRole="button"
      accessibilityLabel={
        durationLabel
          ? t('search.playTemplateDurA11y', { title: displayTitle, duration: durationLabel })
          : t('search.playTemplateA11y', { title: displayTitle })
      }
      haptic
      pressScale={0.97}
      onPress={handlePress}
      containerStyle={styles.templateCardWrap}
      style={styles.templateCard}
    >
      <Image
        source={item.coverAsset}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition="top"
        cachePolicy="memory-disk"
        enforceEarlyResizing
        recyclingKey={item.id}
      />
      <View pointerEvents="none" style={styles.templatePlayBadgeWrap}>
        <View style={styles.templatePlayBadge}>
          <Play
            size={12}
            color={COLORS.textPrimary}
            fill={COLORS.textPrimary}
            style={styles.templatePlayIconOffset}
          />
        </View>
      </View>
      <GradientScrim stops={TEMPLATE_CARD_SCRIM_STOPS} />
      <View pointerEvents="none" style={styles.templateMetaRow}>
        <Text style={styles.templateTitle} numberOfLines={1}>
          {displayTitle}
        </Text>
        {durationLabel ? (
          <Text style={styles.templateDuration} numberOfLines={1}>
            {durationLabel}
          </Text>
        ) : null}
      </View>
    </SpringPressable>
  );
});

const SearchTemplateRow = memo(function SearchTemplateRow({
  row,
  isNext,
  onPressCard,
}: {
  row: ExploreCatalogTemplate[];
  isNext: boolean;
  onPressCard: (item: HeroTemplateItem) => void;
}) {
  return (
    <View style={[styles.templateRow, isNext && styles.templateRowNext]}>
      {row.map((item) => (
        <SearchTemplateCard key={item.id} item={item} onPress={onPressCard} />
      ))}
      {row.length === 1 ? <View style={styles.templateGridSpacer} /> : null}
    </View>
  );
});

const searchRowKeyExtractor = (row: ExploreCatalogTemplate[], idx: number) =>
  row.map((item) => item.id).join('_') || `search_row_${idx}`;

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const t = useT();
  const locale = useLocale();
  const { q: initialQueryParam, mode: modeParam } = useLocalSearchParams<{
    q?: string;
    mode?: string | string[];
  }>();
  const searchMode = useMemo(() => parseTemplateSearchMode(modeParam), [modeParam]);
  const previewPrimaryActionLabel = useMemo(
    () => resolveTemplateSearchPreviewActionLabel(searchMode, locale),
    [searchMode, locale],
  );
  const safeBack = useSafeBack(searchMode === 'pick' ? '/remake' : '/');
  const accent = useThemeAccent();

  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);

  const liveExploreTemplates = useWorkbenchStore((s) => s.liveExploreTemplates);
  const dislikedTemplateIds = useWorkbenchStore((s) => s.dislikedTemplateIds);
  const favoriteTemplates = useWorkbenchStore((s) => s.favoriteTemplates);
  const recentSearches = useWorkbenchStore((s) => s.recentSearches);
  const hotSearchKeywords = useWorkbenchStore((s) => s.hotSearchKeywords);
  const hotSearchesQuery = useHotSearchesQuery({ limit: 8 });
  const effectiveHotSearchKeywords = hotSearchesQuery.data ?? hotSearchKeywords;

  const initialQuery = useMemo(
    () => (typeof initialQueryParam === 'string' ? normalizeTemplateSearchQuery(initialQueryParam) : ''),
    [initialQueryParam],
  );

  const [inputText, setInputText] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [editingHistory, setEditingHistory] = useState(false);

  const [results, setResults] = useState<ExploreCatalogTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [queuedNoticeQuery, setQueuedNoticeQuery] = useState<string | null>(null);

  const [previewTemplate, setPreviewTemplate] = useState<HeroTemplateItem | null>(null);
  const [previewSessionTemplates, setPreviewSessionTemplates] = useState<HeroTemplateItem[] | null>(
    null,
  );

  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const inputTextRef = useRef(inputText);
  const activeQueryRef = useRef(activeQuery);
  const visibleResultsRef = useRef<ExploreCatalogTemplate[]>([]);
  const reqEpochRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const inFlightQueryRef = useRef<string | null>(null);
  const loadingMoreRef = useRef(false);
  const searchCacheRef = useRef<
    Map<string, { items: ExploreCatalogTemplate[]; nextCursor: string | null; hasMore: boolean }>
  >(new Map());
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const committedKeysRef = useRef<Set<string>>(new Set());
  const pendingRemakeRef = useRef<HeroTemplateItem | null>(null);
  const pendingNavTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    inputTextRef.current = inputText;
    activeQueryRef.current = activeQuery;
  }, [inputText, activeQuery]);

  const favoriteTemplateIds = useMemo(
    () => favoriteTemplates.map((item) => item.id),
    [favoriteTemplates],
  );

  const visibleResults = useMemo(() => {
    if (dislikedTemplateIds.length === 0) return results;
    const dislikedSet = new Set(dislikedTemplateIds);
    return results.filter((item) => !dislikedSet.has(item.id));
  }, [results, dislikedTemplateIds]);

  const localizedHotSearchKeywords = useMemo(
    () =>
      effectiveHotSearchKeywords.map((item) =>
        item.source === 'curated'
          ? { ...item, query: localizeHotSearchKeyword(item.query, locale) }
          : item,
      ),
    [effectiveHotSearchKeywords, locale],
  );
  const resultRows = useMemo(() => chunkTemplateRows(visibleResults, 2), [visibleResults]);

  useEffect(() => {
    if (visibleResults.length === 0) return;
    scheduleImagePrefetch(
      visibleResults.slice(0, 16).map((item) => item.coverAsset),
      { priority: 'immediate', limit: 12 },
    );
  }, [visibleResults]);
  const hotRows = useMemo(
    () => chunkTemplateRows(localizedHotSearchKeywords, 2),
    [localizedHotSearchKeywords],
  );

  useEffect(() => {
    visibleResultsRef.current = visibleResults;
  }, [visibleResults]);

  useEffect(() => {
    const store = useWorkbenchStore.getState();
    void store.ensureDeferredHydration();
  }, [dataMode]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (pendingNavTimerRef.current) clearTimeout(pendingNavTimerRef.current);
    };
  }, []);

  const commitQueryForHistoryAndCrawl = useCallback(
    async (rawQuery: string, resultCount: number, source: ExploreSearchSource) => {
      const normalized = normalizeTemplateSearchQuery(rawQuery);
      if (!normalized) return;
      const { addRecentSearch, reportTemplateSearchQuery } = useWorkbenchStore.getState();
      addRecentSearch(normalized);
      const dedupeKey = normalized.toLowerCase();
      if (committedKeysRef.current.has(dedupeKey)) return;
      committedKeysRef.current.add(dedupeKey);
      const outcome = await reportTemplateSearchQuery({
        query: normalized,
        resultCount,
        source,
      });
      if (outcome.recorded && outcome.queuedForCrawl && resultCount === 0) {
        setQueuedNoticeQuery(normalized);
      }
    },
    [],
  );

  const executeSearch = useCallback(
    async (
      rawQuery: string,
      opts: { loadMore?: boolean; commitSource?: ExploreSearchSource } = {},
    ) => {
      const query = normalizeTemplateSearchQuery(rawQuery);
      if (!query) {
        searchAbortRef.current?.abort();
        searchAbortRef.current = null;
        inFlightQueryRef.current = null;
        loadingMoreRef.current = false;
        reqEpochRef.current += 1;
        setActiveQuery('');
        setResults([]);
        setLoading(false);
        setLoadingMore(false);
        setSearchError(false);
        setLoadMoreError(false);
        setNextCursor(null);
        setHasMore(false);
        setHasSearched(false);
        setQueuedNoticeQuery(null);
        return;
      }

      const isLoadMore = Boolean(opts.loadMore);
      const cacheKey = `${dataMode}:${query.toLowerCase()}`;
      if (isLoadMore) {
        if (loadingMoreRef.current || loadingMore || loading || !hasMore || !nextCursor) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
        setLoadMoreError(false);
      } else {
        // Do not self-cancel an identical in-flight debounced query on explicit submit.
        if (inFlightQueryRef.current === cacheKey && searchAbortRef.current) {
          if (opts.commitSource) {
            useWorkbenchStore.getState().addRecentSearch(query);
          }
          return;
        }
        searchAbortRef.current?.abort();
        searchAbortRef.current = null;
        inFlightQueryRef.current = null;
        loadingMoreRef.current = false;

        const cached = searchCacheRef.current.get(cacheKey);
        setActiveQuery(query);
        setQueuedNoticeQuery(null);
        setLoadingMore(false);
        setSearchError(false);
        setLoadMoreError(false);
        if (cached) {
          setResults(cached.items);
          setNextCursor(cached.nextCursor);
          setHasMore(cached.hasMore);
          setHasSearched(true);
          setLoading(false);
          if (opts.commitSource) {
            useWorkbenchStore.getState().addRecentSearch(query);
          }
          return;
        }
        setLoading(true);
      }

      const epoch = isLoadMore ? reqEpochRef.current : ++reqEpochRef.current;
      const controller = new AbortController();
      if (!isLoadMore) {
        searchAbortRef.current = controller;
        inFlightQueryRef.current = cacheKey;
      }

      if (dataMode === 'mock') {
        const matched = searchTemplatesLocally(VIDEO_REF_TEMPLATES, query).filter(
          (item) => !dislikedTemplateIds.includes(item.id),
        );
        if (epoch !== reqEpochRef.current) return;
        searchCacheRef.current.set(cacheKey, { items: matched, nextCursor: null, hasMore: false });
        if (searchCacheRef.current.size > 24) {
          const oldest = searchCacheRef.current.keys().next().value;
          if (oldest !== undefined) searchCacheRef.current.delete(oldest);
        }
        searchAbortRef.current = null;
        inFlightQueryRef.current = null;
        loadingMoreRef.current = false;
        setResults(matched);
        setNextCursor(null);
        setHasMore(false);
        setLoading(false);
        setLoadingMore(false);
        setHasSearched(true);
        if (opts.commitSource) {
          useWorkbenchStore.getState().addRecentSearch(query);
        }
        return;
      }

      const headers = buildLinkImportTelemetryHeaders({
        clientSurface: Platform.OS,
        appVersion: Constants.expoConfig?.version ?? '1.0.0',
      });

      try {
        const response = await gatewayApi.searchExploreTemplates(
          token,
          {
            query,
            cursor: isLoadMore ? nextCursor : null,
            pageSize: SEARCH_PAGE_SIZE,
          },
          headers,
          { signal: controller.signal },
        );
        if (epoch !== reqEpochRef.current || controller.signal.aborted) return;
        const mapped = mapGatewayExploreSearchResponse(response, getApiBaseUrl());
        const dislikedSet = new Set(dislikedTemplateIds);
        const filtered = mapped.items.filter((item) => !dislikedSet.has(item.id));
        if (isLoadMore) {
          setResults((prev) => {
            const seen = new Set(prev.map((item) => item.id));
            const appended = filtered.filter((item) => !seen.has(item.id));
            const merged = appended.length > 0 ? [...prev, ...appended] : prev;
            searchCacheRef.current.set(cacheKey, {
              items: merged,
              nextCursor: mapped.nextCursor,
              hasMore: mapped.hasMore,
            });
            return merged;
          });
        } else {
          setResults(filtered);
          searchCacheRef.current.set(cacheKey, {
            items: filtered,
            nextCursor: mapped.nextCursor,
            hasMore: mapped.hasMore,
          });
          if (searchCacheRef.current.size > 24) {
            const oldest = searchCacheRef.current.keys().next().value;
            if (oldest !== undefined) searchCacheRef.current.delete(oldest);
          }
        }
        setNextCursor(mapped.nextCursor);
        setHasMore(mapped.hasMore);
        setHasSearched(true);
        setSearchError(false);
        setLoadMoreError(false);
        if (opts.commitSource) {
          void commitQueryForHistoryAndCrawl(query, mapped.total, opts.commitSource);
        }
      } catch (err) {
        if (
          epoch !== reqEpochRef.current ||
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }
        if (!isLoadMore && err instanceof GatewayError && err.status === 404) {
          let pool = liveExploreTemplates;
          if (pool.length === 0) {
            try {
              const snapshot = await gatewayApi.fetchExplore(token);
              if (epoch !== reqEpochRef.current) return;
              pool = mapExploreSnapshotToTemplates(snapshot, getApiBaseUrl()).allTemplates;
            } catch {
              if (epoch !== reqEpochRef.current) return;
              setSearchError(true);
              setHasSearched(true);
              return;
            }
          }
          const dislikedSet = new Set(dislikedTemplateIds);
          const localMatched = searchTemplatesLocally(pool, query).filter(
            (item) => !dislikedSet.has(item.id),
          );
          setResults(localMatched);
          setNextCursor(null);
          setHasMore(false);
          setHasSearched(true);
          setSearchError(false);
          if (opts.commitSource) {
            void commitQueryForHistoryAndCrawl(query, localMatched.length, opts.commitSource);
          }
          return;
        }
        if (isLoadMore) {
          setLoadMoreError(true);
        } else {
          setSearchError(true);
          setHasSearched(true);
        }
      } finally {
        if (!isLoadMore && searchAbortRef.current === controller) {
          searchAbortRef.current = null;
          inFlightQueryRef.current = null;
        }
        if (isLoadMore) {
          loadingMoreRef.current = false;
        }
        if (epoch === reqEpochRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [
      commitQueryForHistoryAndCrawl,
      dataMode,
      dislikedTemplateIds,
      hasMore,
      liveExploreTemplates,
      loading,
      loadingMore,
      nextCursor,
      token,
    ],
  );

  const lastAppliedInitialQueryRef = useRef<string | null>(null);

  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (!initialQuery) {
      if (lastAppliedInitialQueryRef.current === null) return;
      lastAppliedInitialQueryRef.current = null;
      const timer = setTimeout(() => {
        setInputText('');
        void executeSearch('');
      }, 0);
      return () => clearTimeout(timer);
    }
    if (lastAppliedInitialQueryRef.current === initialQuery) return;
    lastAppliedInitialQueryRef.current = initialQuery;
    const timer = setTimeout(() => {
      inputRef.current?.blur();
      setInputText(initialQuery);
      void executeSearch(initialQuery);
    }, 0);
    return () => clearTimeout(timer);
    // Intentionally sync only when the route query parameter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const handleChangeText = useCallback(
    (text: string) => {
      setInputText(text);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      const normalized = normalizeTemplateSearchQuery(text);
      if (!normalized) {
        void executeSearch('');
        return;
      }
      debounceTimerRef.current = setTimeout(() => {
        void executeSearch(normalized);
      }, SEARCH_DEBOUNCE_MS);
    },
    [executeSearch],
  );

  const handleExplicitSubmit = useCallback(
    (overrideQuery?: string, source: ExploreSearchSource = 'input') => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const raw = overrideQuery ?? inputText;
      const normalized = normalizeTemplateSearchQuery(raw);
      if (!normalized) return;
      setEditingHistory(false);
      setInputText(normalized);
      inputRef.current?.blur();
      void executeSearch(normalized, { commitSource: source });
    },
    [executeSearch, inputText],
  );

  const handleClearInput = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setEditingHistory(false);
    setInputText('');
    void executeSearch('');
    inputRef.current?.focus();
  }, [executeSearch]);

  const handleOpenTemplatePreview = useCallback(
    (tpl: HeroTemplateItem) => {
      inputRef.current?.blur();
      const normalized = normalizeTemplateSearchQuery(
        activeQueryRef.current || inputTextRef.current,
      );
      if (normalized) {
        void commitQueryForHistoryAndCrawl(
          normalized,
          visibleResultsRef.current.length,
          'result_click',
        );
      }
      setPreviewSessionTemplates(visibleResultsRef.current);
      setPreviewTemplate(tpl);
    },
    [commitQueryForHistoryAndCrawl],
  );

  const handleCloseTemplatePreview = useCallback(() => {
    setPreviewTemplate(null);
    setPreviewSessionTemplates(null);
  }, []);

  const handleTemplateOpen = useCallback((tpl: HeroTemplateItem) => {
    useWorkbenchStore.getState().recordFeedEvent({
      event_type: 'template_open',
      template_id: tpl.id,
      rec_trace_id: tpl.recTraceId,
      category: tpl.category,
      tags: tpl.tags,
    });
  }, []);

  const handlePreviewOutcome = useCallback((payload: TemplatePreviewOutcomePayload) => {
    useWorkbenchStore.getState().recordFeedEvent({
      event_type: payload.outcome,
      template_id: payload.template.id,
      rec_trace_id: payload.template.recTraceId,
      category: payload.template.category,
      tags: payload.template.tags,
      watch_ms: payload.watchMs,
      duration_ms: payload.durationMs,
      loop_count: payload.loopCount,
    });
  }, []);

  const handleDislikeTemplate = useCallback(
    (tpl: HeroTemplateItem) => {
      const sourceList = previewSessionTemplates ?? visibleResults;
      const currentIdx = sourceList.findIndex((item) => item.id === tpl.id);
      const remaining = sourceList.filter((item) => item.id !== tpl.id);
      useWorkbenchStore.getState().dislikeTemplate(tpl);
      setResults((prev) => prev.filter((item) => item.id !== tpl.id));
      if (previewSessionTemplates) {
        setPreviewSessionTemplates(remaining.length > 0 ? remaining : null);
      }
      if (previewTemplate?.id === tpl.id) {
        setPreviewTemplate(
          remaining.length === 0
            ? null
            : (remaining[Math.min(Math.max(currentIdx, 0), remaining.length - 1)] ?? null),
        );
      }
    },
    [previewSessionTemplates, previewTemplate?.id, visibleResults],
  );

  const handleToggleFavoriteTemplate = useCallback((tpl: HeroTemplateItem) => {
    void useWorkbenchStore.getState().toggleFavoriteTemplate(tpl);
  }, []);

  const flushPendingRemake = useCallback(() => {
    if (pendingNavTimerRef.current) {
      clearTimeout(pendingNavTimerRef.current);
      pendingNavTimerRef.current = null;
    }
    const target = pendingRemakeRef.current;
    if (!target) return;
    pendingRemakeRef.current = null;

    const { prepareRemake, commitPickedRefVideoFromSearch } = useWorkbenchStore.getState();
    const showToast = useToastStore.getState().show;
    const video = buildTemplateRefVideo(target, dataMode);
    if (searchMode === 'pick') {
      if (!video) {
        showToast(t('search.templateNotUsable'), 'info');
        return;
      }
      commitPickedRefVideoFromSearch(video);
      safeBack('/remake');
      return;
    }
    if (!video) {
      prepareRemake();
      showToast(t('home.liveTemplateFallback'), 'info');
      router.push('/remake');
      return;
    }
    prepareRemake({ video });
    router.push('/remake');
  }, [dataMode, router, safeBack, searchMode, t]);

  const handleTemplateRemake = useCallback(
    (tpl: HeroTemplateItem) => {
      useWorkbenchStore.getState().recordFeedEvent({
        event_type: 'remake_click',
        template_id: tpl.id,
        rec_trace_id: tpl.recTraceId,
        category: tpl.category,
        tags: tpl.tags,
      });
      pendingRemakeRef.current = tpl;
      setPreviewTemplate(null);
      setPreviewSessionTemplates(null);
      if (pendingNavTimerRef.current) {
        clearTimeout(pendingNavTimerRef.current);
      }
      pendingNavTimerRef.current = setTimeout(flushPendingRemake, Platform.OS === 'ios' ? 360 : 60);
    },
    [flushPendingRemake],
  );

  const renderSearchRow = useCallback(
    ({ item: row, index }: { item: ExploreCatalogTemplate[]; index: number }) => (
      <SearchTemplateRow row={row} isNext={index > 0} onPressCard={handleOpenTemplatePreview} />
    ),
    [handleOpenTemplatePreview],
  );

  const showResultsView = normalizeTemplateSearchQuery(inputText).length > 0;
  const hasSubmitText = showResultsView;

  return (
    <View style={styles.root}>
      {/* Sticky Optical-Glass Search Header */}
      <GlassSurface
        variant="chrome"
        style={[styles.header, { paddingTop: Math.max(insets.top + 6, 14) }]}
      >
        <SpringPressable
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          hitSlop={6}
          haptic
          onPress={() => safeBack()}
          style={styles.backBtn}
          pressedStyle={styles.backBtnPressed}
        >
          <ChevronLeft
            size={22}
            color={COLORS.textPrimary}
            strokeWidth={2}
            style={styles.backIconOffset}
          />
        </SpringPressable>

        <View style={styles.inputShell}>
          <Search size={16} color={COLORS.textMuted} strokeWidth={2} />
          <TextInput
            ref={inputRef}
            value={inputText}
            onChangeText={handleChangeText}
            onSubmitEditing={() => handleExplicitSubmit(undefined, 'input')}
            placeholder={t('search.placeholder')}
            placeholderTextColor={COLORS.textMuted}
            returnKeyType="search"
            autoFocus={!initialQuery}
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="never"
            accessibilityLabel={t('search.inputA11y')}
            style={styles.input}
          />
          {hasSubmitText ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('search.clearQueryA11y')}
              hitSlop={8}
              onPress={handleClearInput}
              style={({ pressed }) => [styles.clearBtn, pressed && styles.pressed]}
            >
              <View style={styles.clearCircle}>
                <X size={12} color={COLORS.textPrimary} strokeWidth={2.4} />
              </View>
            </Pressable>
          ) : null}
        </View>

        {hasSubmitText ? (
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('common.search')}
            haptic
            onPress={() => handleExplicitSubmit(undefined, 'input')}
            style={[styles.submitPill, { backgroundColor: accent.primary }]}
          >
            <Text style={[styles.submitPillText, { color: accent.onPrimary }]}>{t('common.search')}</Text>
          </SpringPressable>
        ) : null}
      </GlassSurface>

      {!showResultsView ? (
        <ScrollView
          style={styles.bodyScroll}
          contentContainerStyle={[
            styles.discoveryContent,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          {/* Recent Searches */}
          {recentSearches.length > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>{t('search.recentTitle')}</Text>
                {editingHistory ? (
                  <View style={styles.historyEditActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('search.clearAllRecentA11y')}
                      hitSlop={6}
                      onPress={() => {
                        useWorkbenchStore.getState().clearRecentSearches();
                        setEditingHistory(false);
                      }}
                      style={({ pressed }) => [styles.textActionBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.textActionMuted}>{t('common.clearAll')}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('search.doneEditRecentA11y')}
                      hitSlop={6}
                      onPress={() => setEditingHistory(false)}
                      style={({ pressed }) => [styles.textActionBtn, pressed && styles.pressed]}
                    >
                      <Text style={[styles.textActionAccent, { color: accent.primary }]}>{t('common.done')}</Text>
                    </Pressable>
                  </View>
                ) : (
                  <SpringPressable
                    accessibilityRole="button"
                    accessibilityLabel={t('search.manageRecentA11y')}
                    hitSlop={6}
                    haptic
                    onPress={() => setEditingHistory(true)}
                    style={styles.trashBtn}
                  >
                    <Trash2 size={16} color={COLORS.textMuted} strokeWidth={1.9} />
                  </SpringPressable>
                )}
              </View>

              <View style={styles.chipWrap}>
                {recentSearches.map((item) => (
                  <SpringPressable
                    key={item.query}
                    accessibilityRole="button"
                    accessibilityLabel={
                      editingHistory
                        ? t('search.removeHistoryA11y', { query: item.query })
                        : t('search.searchQueryA11y', { query: item.query })
                    }
                    haptic
                    hitSlop={{ top: 4, bottom: 4 }}
                    onPress={() => {
                      if (editingHistory) {
                        if (recentSearches.length <= 1) {
                          setEditingHistory(false);
                        }
                        useWorkbenchStore.getState().removeRecentSearch(item.query);
                      } else {
                        handleExplicitSubmit(item.query, 'recent');
                      }
                    }}
                    style={styles.recentChip}
                  >
                    <View
                      style={[
                        styles.recentChipPill,
                        editingHistory && styles.recentChipEditing,
                      ]}
                    >
                      <Text style={styles.recentChipText} numberOfLines={1}>
                        {item.query}
                      </Text>
                      {editingHistory ? (
                        <X size={12} color={COLORS.textMuted} strokeWidth={2.2} />
                      ) : null}
                    </View>
                  </SpringPressable>
                ))}
              </View>
            </View>
          ) : null}

          {/* Hot Searches (2-column grid) */}
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>{t('search.hotTitle')}</Text>
            </View>

            <View style={styles.hotGrid}>
              {hotRows.map((row, rowIdx) => (
                <View key={`hot_row_${rowIdx}`} style={styles.hotRow}>
                  {row.map((item, colIdx) => {
                    const rank = rowIdx * 2 + colIdx + 1;
                    return (
                      <SpringPressable
                        key={item.query}
                        accessibilityRole="button"
                        accessibilityLabel={t('search.hotRankA11y', { rank, query: item.query })}
                        haptic
                        onPress={() => handleExplicitSubmit(item.query, 'hot')}
                        containerStyle={styles.hotCellWrap}
                        style={styles.hotCell}
                        pressedStyle={styles.hotCellPressed}
                      >
                        <Text
                          style={[
                            styles.hotRank,
                            rank <= 3 && { color: accent.primary },
                          ]}
                        >
                          {rank}
                        </Text>
                        <Text style={styles.hotKeyword} numberOfLines={1}>
                          {item.query}
                        </Text>
                      </SpringPressable>
                    );
                  })}
                  {row.length === 1 ? <View style={styles.hotCellSpacer} /> : null}
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      ) : (
        <FlatList<ExploreCatalogTemplate[]>
          style={styles.bodyScroll}
          data={loading || searchError ? [] : resultRows}
          keyExtractor={searchRowKeyExtractor}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={5}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.resultsContent,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (dataMode === 'live' && hasMore && !loadingMore && !loadMoreError && !loading) {
              void executeSearch(activeQuery, { loadMore: true });
            }
          }}
          ListHeaderComponent={
            loading ? (
              <View style={styles.templateRow}>
                <View style={styles.templatePlaceholderCard}>
                  <ActivityIndicator size="small" color={COLORS.textSecondary} />
                </View>
                <View style={styles.templatePlaceholderCard} />
              </View>
            ) : searchError ? (
              <View style={styles.stateCard}>
                <Text style={styles.stateTitle}>{t('search.failedTitle')}</Text>
                <Text style={styles.stateHint}>{t('search.failedHint')}</Text>
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={t('search.retryA11y')}
                  haptic
                  onPress={() => void executeSearch(activeQuery || inputText)}
                  style={styles.stateBtn}
                >
                  <Text style={styles.stateBtnText}>{t('common.retry')}</Text>
                </SpringPressable>
              </View>
            ) : hasSearched && visibleResults.length === 0 ? (
              <View style={styles.emptyWrap}>
                <View style={styles.stateCard}>
                  <Text style={styles.stateTitle}>
                    {t('search.emptyTitle', { query: activeQuery || normalizeTemplateSearchQuery(inputText) })}
                  </Text>
                  <Text style={styles.stateHint}>
                    {dataMode === 'live' &&
                    queuedNoticeQuery &&
                    queuedNoticeQuery === (activeQuery || normalizeTemplateSearchQuery(inputText))
                      ? t('search.emptyHintRecorded')
                      : t('search.emptyHintDefault')}
                  </Text>
                  <SpringPressable
                    accessibilityRole="button"
                    accessibilityLabel={t('search.clearSearch')}
                    haptic
                    onPress={handleClearInput}
                    style={styles.stateBtn}
                  >
                    <Text style={styles.stateBtnText}>{t('search.clearSearch')}</Text>
                  </SpringPressable>
                </View>

                <View style={styles.section}>
                  <View style={styles.sectionHead}>
                    <Text style={styles.sectionTitle}>{t('search.hotTitle')}</Text>
                  </View>
                  <View style={styles.chipWrap}>
                    {localizedHotSearchKeywords.map((item) => (
                      <SpringPressable
                        key={item.query}
                        accessibilityRole="button"
                        accessibilityLabel={t('search.searchQueryA11y', { query: item.query })}
                        haptic
                        hitSlop={{ top: 4, bottom: 4 }}
                        onPress={() => handleExplicitSubmit(item.query, 'hot')}
                        style={styles.recentChip}
                      >
                        <Text style={styles.recentChipText} numberOfLines={1}>
                          {item.query}
                        </Text>
                      </SpringPressable>
                    ))}
                  </View>
                </View>
              </View>
            ) : undefined
          }
          ListFooterComponent={
            dataMode === 'live' && !loading && !searchError && visibleResults.length > 0 ? (
              <LazyLoadFooter
                loadingMore={loadingMore}
                error={loadMoreError}
                onRetry={() => void executeSearch(activeQuery, { loadMore: true })}
              />
            ) : undefined
          }
          renderItem={renderSearchRow}
        />
      )}

      <TemplateVideoPreviewModal
        template={previewTemplate}
        templates={previewSessionTemplates ?? visibleResults}
        active={focused}
        primaryActionLabel={previewPrimaryActionLabel}
        onClose={handleCloseTemplatePreview}
        onRemake={handleTemplateRemake}
        onDismiss={flushPendingRemake}
        onTemplateOpen={handleTemplateOpen}
        onPreviewOutcome={handlePreviewOutcome}
        onDislikeTemplate={handleDislikeTemplate}
        favoriteTemplateIds={favoriteTemplateIds}
        onToggleFavorite={handleToggleFavoriteTemplate}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  header: {
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.borderLight,
  },
  backBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnPressed: {
    backgroundColor: COLORS.glassButton,
  },
  backIconOffset: {
    marginRight: 1.5,
  },
  inputShell: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    paddingLeft: 14,
    paddingRight: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  input: {
    flex: 1,
    minHeight: TOUCH_TARGET_MIN,
    fontSize: 16,
    lineHeight: 21,
    color: COLORS.textPrimary,
    paddingVertical: 0,
  },
  clearBtn: {
    width: 32,
    height: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearCircle: {
    width: 20,
    height: 20,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 16,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitPillText: {
    ...TYPOGRAPHY.label,
  },
  bodyScroll: {
    flex: 1,
  },
  discoveryContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xl,
    gap: SPACING.xl,
  },
  resultsContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
  },
  section: {
    gap: SPACING.md,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
  sectionTitle: {
    ...TYPOGRAPHY.titleSection,
    color: COLORS.textPrimary,
  },
  trashBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -10,
  },
  historyEditActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  textActionBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  textActionMuted: {
    ...TYPOGRAPHY.caption,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  textActionAccent: {
    ...TYPOGRAPHY.caption,
    fontWeight: '600',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 6,
    rowGap: 0,
  },
  recentChip: {
    minHeight: TOUCH_TARGET_MIN,
    maxWidth: '100%',
    justifyContent: 'center',
  },
  recentChipPill: {
    height: 32,
    maxWidth: '100%',
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  recentChipEditing: {
    paddingRight: 8,
    backgroundColor: COLORS.surfaceControl,
  },
  recentChipText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '500',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  hotGrid: {
    gap: SPACING.sm,
  },
  hotRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  hotCellWrap: {
    flex: 1,
  },
  hotCell: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceCard,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hotCellPressed: {
    backgroundColor: COLORS.surfaceElevated,
  },
  hotRank: {
    ...TYPOGRAPHY.label,
    width: 16,
    textAlign: 'center',
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  hotKeyword: {
    ...TYPOGRAPHY.label,
    fontWeight: '500',
    color: COLORS.textPrimary,
    flex: 1,
  },
  hotCellSpacer: {
    flex: 1,
  },
  templateRow: {
    flexDirection: 'row',
    gap: 10,
  },
  templateRowNext: {
    marginTop: 12,
  },
  templateCardWrap: {
    flex: 1,
  },
  templateCard: {
    ...SQUIRCLE,
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  templatePlayBadgeWrap: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 3,
  },
  templatePlayBadge: {
    width: 28,
    height: 28,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mediaDim,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templatePlayIconOffset: {
    marginLeft: 1.5,
  },
  templateMetaRow: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    zIndex: 3,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 6,
  },
  templateTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    color: COLORS.textPrimary,
    textShadowColor: COLORS.textShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  templateDuration: {
    flexShrink: 0,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
    textShadowColor: COLORS.textShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  templateGridSpacer: {
    flex: 1,
  },
  templatePlaceholderCard: {
    ...SQUIRCLE,
    flex: 1,
    aspectRatio: 2 / 3,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    gap: SPACING.xl,
  },
  stateCard: {
    ...SQUIRCLE,
    paddingHorizontal: 20,
    paddingVertical: 24,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  stateTitle: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  stateHint: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  stateBtn: {
    marginTop: SPACING.sm,
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 20,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateBtnText: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
