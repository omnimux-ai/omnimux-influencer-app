import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, Play, Search, Trash2, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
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
import { buildLinkImportTelemetryHeaders } from '@/domain/influencer/link-telemetry';
import {
  mapGatewayExploreSearchResponse,
  normalizeTemplateSearchQuery,
  parseTemplateSearchMode,
  resolveTemplateSearchPreviewActionLabel,
  searchTemplatesLocally,
  type ExploreSearchSource,
} from '@/domain/influencer/template-search';
import { GatewayError, gatewayApi } from '@/services/api/gateway-client';
import { VIDEO_REF_TEMPLATES, type HeroTemplateItem } from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

const SEARCH_DEBOUNCE_MS = 280;
const SEARCH_PAGE_SIZE = 20;

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const { q: initialQueryParam, mode: modeParam } = useLocalSearchParams<{
    q?: string;
    mode?: string | string[];
  }>();
  const searchMode = useMemo(() => parseTemplateSearchMode(modeParam), [modeParam]);
  const previewPrimaryActionLabel = useMemo(
    () => resolveTemplateSearchPreviewActionLabel(searchMode),
    [searchMode],
  );
  const safeBack = useSafeBack(searchMode === 'pick' ? '/remake' : '/');
  const accent = useThemeAccent();

  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const showToast = useToastStore((s) => s.show);

  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const commitPickedRefVideoFromSearch = useWorkbenchStore((s) => s.commitPickedRefVideoFromSearch);
  const liveExploreTemplates = useWorkbenchStore((s) => s.liveExploreTemplates);
  const dislikedTemplateIds = useWorkbenchStore((s) => s.dislikedTemplateIds);
  const favoriteTemplates = useWorkbenchStore((s) => s.favoriteTemplates);
  const recentSearches = useWorkbenchStore((s) => s.recentSearches);
  const hotSearchKeywords = useWorkbenchStore((s) => s.hotSearchKeywords);
  const addRecentSearch = useWorkbenchStore((s) => s.addRecentSearch);
  const removeRecentSearch = useWorkbenchStore((s) => s.removeRecentSearch);
  const clearRecentSearches = useWorkbenchStore((s) => s.clearRecentSearches);
  const loadHotSearchKeywords = useWorkbenchStore((s) => s.loadHotSearchKeywords);
  const reportTemplateSearchQuery = useWorkbenchStore((s) => s.reportTemplateSearchQuery);
  const recordFeedEvent = useWorkbenchStore((s) => s.recordFeedEvent);
  const dislikeTemplate = useWorkbenchStore((s) => s.dislikeTemplate);
  const toggleFavoriteTemplate = useWorkbenchStore((s) => s.toggleFavoriteTemplate);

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
  const reqEpochRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const committedKeysRef = useRef<Set<string>>(new Set());
  const pendingRemakeRef = useRef<HeroTemplateItem | null>(null);
  const pendingNavTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const favoriteTemplateIds = useMemo(
    () => favoriteTemplates.map((item) => item.id),
    [favoriteTemplates],
  );

  const visibleResults = useMemo(() => {
    if (dislikedTemplateIds.length === 0) return results;
    const dislikedSet = new Set(dislikedTemplateIds);
    return results.filter((item) => !dislikedSet.has(item.id));
  }, [results, dislikedTemplateIds]);

  const resultRows = useMemo(() => chunkTemplateRows(visibleResults, 2), [visibleResults]);
  const hotRows = useMemo(() => chunkTemplateRows(hotSearchKeywords, 2), [hotSearchKeywords]);

  useEffect(() => {
    void loadHotSearchKeywords();
  }, [loadHotSearchKeywords, dataMode]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (pendingNavTimerRef.current) clearTimeout(pendingNavTimerRef.current);
    };
  }, []);

  const commitQueryForHistoryAndCrawl = useCallback(
    async (rawQuery: string, resultCount: number, source: ExploreSearchSource) => {
      const normalized = normalizeTemplateSearchQuery(rawQuery);
      if (!normalized) return;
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
    [addRecentSearch, reportTemplateSearchQuery],
  );

  const executeSearch = useCallback(
    async (
      rawQuery: string,
      opts: { loadMore?: boolean; commitSource?: ExploreSearchSource } = {},
    ) => {
      const query = normalizeTemplateSearchQuery(rawQuery);
      if (!query) {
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
      if (isLoadMore) {
        if (loadingMore || loading || !hasMore || !nextCursor) return;
        setLoadingMore(true);
        setLoadMoreError(false);
      } else {
        setActiveQuery(query);
        setQueuedNoticeQuery(null);
        setLoading(true);
        setLoadingMore(false);
        setSearchError(false);
        setLoadMoreError(false);
      }

      const epoch = isLoadMore ? reqEpochRef.current : ++reqEpochRef.current;

      if (dataMode === 'mock') {
        const matched = searchTemplatesLocally(VIDEO_REF_TEMPLATES, query).filter(
          (item) => !dislikedTemplateIds.includes(item.id),
        );
        if (epoch !== reqEpochRef.current) return;
        setResults(matched);
        setNextCursor(null);
        setHasMore(false);
        setLoading(false);
        setLoadingMore(false);
        setHasSearched(true);
        if (opts.commitSource) {
          addRecentSearch(query);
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
        );
        if (epoch !== reqEpochRef.current) return;
        const mapped = mapGatewayExploreSearchResponse(response, getApiBaseUrl());
        const dislikedSet = new Set(dislikedTemplateIds);
        const filtered = mapped.items.filter((item) => !dislikedSet.has(item.id));
        if (isLoadMore) {
          setResults((prev) => {
            const seen = new Set(prev.map((item) => item.id));
            const appended = filtered.filter((item) => !seen.has(item.id));
            return appended.length > 0 ? [...prev, ...appended] : prev;
          });
        } else {
          setResults(filtered);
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
        if (epoch !== reqEpochRef.current) return;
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
        if (epoch === reqEpochRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [
      addRecentSearch,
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
      const normalized = normalizeTemplateSearchQuery(activeQuery || inputText);
      if (normalized) {
        void commitQueryForHistoryAndCrawl(normalized, visibleResults.length, 'result_click');
      }
      setPreviewSessionTemplates(visibleResults);
      setPreviewTemplate(tpl);
    },
    [activeQuery, commitQueryForHistoryAndCrawl, inputText, visibleResults],
  );

  const handleCloseTemplatePreview = useCallback(() => {
    setPreviewTemplate(null);
    setPreviewSessionTemplates(null);
  }, []);

  const handleTemplateOpen = useCallback(
    (tpl: HeroTemplateItem) => {
      recordFeedEvent({
        event_type: 'template_open',
        template_id: tpl.id,
        rec_trace_id: tpl.recTraceId,
        category: tpl.category,
        tags: tpl.tags,
      });
    },
    [recordFeedEvent],
  );

  const handlePreviewOutcome = useCallback(
    (payload: TemplatePreviewOutcomePayload) => {
      recordFeedEvent({
        event_type: payload.outcome,
        template_id: payload.template.id,
        rec_trace_id: payload.template.recTraceId,
        category: payload.template.category,
        tags: payload.template.tags,
        watch_ms: payload.watchMs,
        duration_ms: payload.durationMs,
        loop_count: payload.loopCount,
      });
    },
    [recordFeedEvent],
  );

  const handleDislikeTemplate = useCallback(
    (tpl: HeroTemplateItem) => {
      const sourceList = previewSessionTemplates ?? visibleResults;
      const currentIdx = sourceList.findIndex((item) => item.id === tpl.id);
      const remaining = sourceList.filter((item) => item.id !== tpl.id);
      dislikeTemplate(tpl);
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
    [dislikeTemplate, previewSessionTemplates, previewTemplate?.id, visibleResults],
  );

  const handleToggleFavoriteTemplate = useCallback(
    (tpl: HeroTemplateItem) => {
      void toggleFavoriteTemplate(tpl);
    },
    [toggleFavoriteTemplate],
  );

  const flushPendingRemake = useCallback(() => {
    if (pendingNavTimerRef.current) {
      clearTimeout(pendingNavTimerRef.current);
      pendingNavTimerRef.current = null;
    }
    const target = pendingRemakeRef.current;
    if (!target) return;
    pendingRemakeRef.current = null;

    const video = buildTemplateRefVideo(target, dataMode);
    if (searchMode === 'pick') {
      if (!video) {
        showToast('该模板暂不可直接用作参考视频', 'info');
        return;
      }
      commitPickedRefVideoFromSearch(video);
      safeBack('/remake');
      return;
    }
    if (!video) {
      prepareRemake();
      showToast('Live 模式请在动作复刻中选取真实参考视频', 'info');
      router.push('/remake');
      return;
    }
    prepareRemake({ video });
    router.push('/remake');
  }, [commitPickedRefVideoFromSearch, dataMode, prepareRemake, router, safeBack, searchMode, showToast]);

  const handleTemplateRemake = useCallback(
    (tpl: HeroTemplateItem) => {
      recordFeedEvent({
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
    [flushPendingRemake, recordFeedEvent],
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
          accessibilityLabel="返回"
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
            placeholder="搜索爆款模板或风格"
            placeholderTextColor={COLORS.textMuted}
            returnKeyType="search"
            autoFocus={!initialQuery}
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="never"
            accessibilityLabel="搜索爆款模板输入框"
            style={styles.input}
          />
          {hasSubmitText ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="清空搜索词"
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
            accessibilityLabel="搜索"
            haptic
            onPress={() => handleExplicitSubmit(undefined, 'input')}
            style={[styles.submitPill, { backgroundColor: accent.primary }]}
          >
            <Text style={[styles.submitPillText, { color: accent.onPrimary }]}>搜索</Text>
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
                <Text style={styles.sectionTitle}>最近搜索</Text>
                {editingHistory ? (
                  <View style={styles.historyEditActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="清空全部最近搜索"
                      hitSlop={6}
                      onPress={() => {
                        clearRecentSearches();
                        setEditingHistory(false);
                      }}
                      style={({ pressed }) => [styles.textActionBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.textActionMuted}>清空</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="完成编辑最近搜索"
                      hitSlop={6}
                      onPress={() => setEditingHistory(false)}
                      style={({ pressed }) => [styles.textActionBtn, pressed && styles.pressed]}
                    >
                      <Text style={[styles.textActionAccent, { color: accent.primary }]}>完成</Text>
                    </Pressable>
                  </View>
                ) : (
                  <SpringPressable
                    accessibilityRole="button"
                    accessibilityLabel="管理最近搜索"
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
                      editingHistory ? `移除搜索记录 ${item.query}` : `搜索 ${item.query}`
                    }
                    haptic
                    hitSlop={{ top: 4, bottom: 4 }}
                    onPress={() => {
                      if (editingHistory) {
                        if (recentSearches.length <= 1) {
                          setEditingHistory(false);
                        }
                        removeRecentSearch(item.query);
                      } else {
                        handleExplicitSubmit(item.query, 'recent');
                      }
                    }}
                    style={[
                      styles.recentChip,
                      editingHistory && styles.recentChipEditing,
                    ]}
                  >
                    <Text style={styles.recentChipText} numberOfLines={1}>
                      {item.query}
                    </Text>
                    {editingHistory ? (
                      <X size={12} color={COLORS.textMuted} strokeWidth={2.2} />
                    ) : null}
                  </SpringPressable>
                ))}
              </View>
            </View>
          ) : null}

          {/* Hot Searches (WeChat-style 2-column grid) */}
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>大家在搜</Text>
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
                        accessibilityLabel={`热搜 ${rank} ${item.query}`}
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
          keyExtractor={(row, idx) => row.map((item) => item.id).join('_') || `search_row_${idx}`}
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
                <Text style={styles.stateTitle}>搜索失败</Text>
                <Text style={styles.stateHint}>请检查网络后重试</Text>
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel="重试搜索"
                  haptic
                  onPress={() => void executeSearch(activeQuery || inputText)}
                  style={styles.stateBtn}
                >
                  <Text style={styles.stateBtnText}>重试</Text>
                </SpringPressable>
              </View>
            ) : hasSearched && visibleResults.length === 0 ? (
              <View style={styles.emptyWrap}>
                <View style={styles.stateCard}>
                  <Text style={styles.stateTitle}>
                    {`未找到「${activeQuery || normalizeTemplateSearchQuery(inputText)}」相关模板`}
                  </Text>
                  <Text style={styles.stateHint}>
                    {dataMode === 'live' &&
                    queuedNoticeQuery &&
                    queuedNoticeQuery === (activeQuery || normalizeTemplateSearchQuery(inputText))
                      ? '已记录该搜索词，将持续补充相关模板'
                      : '换个风格或舞种关键词试试'}
                  </Text>
                  <SpringPressable
                    accessibilityRole="button"
                    accessibilityLabel="清空搜索"
                    haptic
                    onPress={handleClearInput}
                    style={styles.stateBtn}
                  >
                    <Text style={styles.stateBtnText}>清空搜索</Text>
                  </SpringPressable>
                </View>

                <View style={styles.section}>
                  <View style={styles.sectionHead}>
                    <Text style={styles.sectionTitle}>大家在搜</Text>
                  </View>
                  <View style={styles.chipWrap}>
                    {hotSearchKeywords.map((item) => (
                      <SpringPressable
                        key={item.query}
                        accessibilityRole="button"
                        accessibilityLabel={`搜索 ${item.query}`}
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
          renderItem={({ item: row, index }) => (
            <View style={[styles.templateRow, index > 0 && styles.templateRowNext]}>
              {row.map((item) => {
                const durationLabel = formatTemplateDurationSec(item.duration);
                return (
                  <SpringPressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={
                      durationLabel
                        ? `播放模板 ${item.title} ${durationLabel}`
                        : `播放模板 ${item.title}`
                    }
                    haptic
                    pressScale={0.97}
                    onPress={() => handleOpenTemplatePreview(item)}
                    containerStyle={styles.templateCardWrap}
                    style={styles.templateCard}
                  >
                    <Image
                      source={item.coverAsset}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      contentPosition="top"
                    />
                    <View pointerEvents="none" style={styles.templatePlayBadgeWrap}>
                      <GlassSurface
                        variant="clear"
                        allowLiquidGlass={false}
                        style={styles.templatePlayBadge}
                      >
                        <Play
                          size={12}
                          color={COLORS.textPrimary}
                          fill={COLORS.textPrimary}
                          style={styles.templatePlayIconOffset}
                        />
                      </GlassSurface>
                    </View>
                    <GradientScrim
                      stops={[
                        { offset: '55%', color: COLORS.mediaScrim, opacity: 0 },
                        { offset: '100%', color: COLORS.mediaScrim, opacity: 0.82 },
                      ]}
                    />
                    <View pointerEvents="none" style={styles.templateMetaRow}>
                      <Text style={styles.templateTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {durationLabel ? (
                        <Text style={styles.templateDuration} numberOfLines={1}>
                          {durationLabel}
                        </Text>
                      ) : null}
                    </View>
                  </SpringPressable>
                );
              })}
              {row.length === 1 ? <View style={styles.templateGridSpacer} /> : null}
            </View>
          )}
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
    gap: SPACING.sm,
  },
  recentChip: {
    minHeight: 38,
    maxWidth: '100%',
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recentChipEditing: {
    paddingRight: 10,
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
