import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Check, Film, FolderOpen, Link2, Search, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  TemplateVideoPreviewModal,
  type TemplatePreviewOutcomePayload,
} from '@/components/ui/TemplateVideoPreviewModal';
import {
  buildTemplateRefVideo,
  chunkTemplateRows,
  extractHomeFeedCategories,
  filterTemplatesByCategory,
  formatTemplateDurationSec,
  getExploreCategoryLabel,
  isLiveExploreCategoryStale,
  resolveVisibleLiveExploreTemplates,
  shouldAutoLoadExplore,
} from '@/domain/influencer/explore-adapter';
import { localizeTemplateTitle } from '@/domain/influencer/mock-catalog-en';
import {
  REFERENCE_PICKER_PRIMARY_TABS,
  buildRecentProjectItems,
  evaluateRecentVideoEligibility,
  formatPickerDuration,
  getReferencePickerPrimaryTabLabel,
  resolveReferencePickerFooterSummary,
  type AlbumVideoSummary,
  type DemoVideoCandidate,
  type RecentProjectItem,
  type ReferencePickerPrimaryTab,
} from '@/domain/influencer/recent-projects';
import { useLocale, useT } from '@/i18n';
import { buildImpressionDedupeKey } from '@/domain/influencer/recommendation-events';
import {
  FAVORITE_TEMPLATE_FEED_CATEGORY_ID,
  resolveFavoriteCatalogTemplates,
} from '@/domain/influencer/template-favorites';
import type { MediaVideoMeta } from '@/domain/influencer/types';
import { rankTemplatesLocallyByPreferences } from '@/domain/influencer/user-preferences';
import {
  DEMO_VIDEOS,
  VIDEO_REF_TEMPLATES,
  type HeroTemplateItem,
} from '@/services/api/starmiro-catalog';
import {
  RECENT_ALBUM_PAGE_SIZE,
  ensureAlbumVideoReadPermission,
  fetchRecentAlbumVideoPage,
  openAlbumPermissionSettings,
  openLimitedAlbumVideoPicker,
  pickSystemAlbumVideoToRefMeta,
  resolveAlbumVideoToRefMeta,
  subscribeAlbumLibraryChanges,
  type AlbumPermissionState,
} from '@/services/media/recent-album-videos';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface RecentProjectPickerSheetProps {
  visible: boolean;
  active?: boolean;
  initialPrimaryTab?: ReferencePickerPrimaryTab;
  onSelectVideo: (video: MediaVideoMeta, opts?: { trimmedNotice?: boolean }) => void;
  onImportLink: (rawUrl: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
  onLinkImported: () => void;
  onOpenTemplateSearch?: () => void;
  onClose: () => void;
}

const DEMO_CANDIDATES: DemoVideoCandidate[] = DEMO_VIDEOS.map((item, idx) => ({
  id: `demo_${idx}`,
  title: item.title,
  durationSec: item.duration,
  coverAsset: item.coverAsset,
}));

const TEMPLATE_PICKER_VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 50,
  minimumViewTime: 800,
};

const TEMPLATE_SCRIM_STOPS = [
  { offset: '0%', color: COLORS.mediaScrim, opacity: 0 },
  { offset: '100%', color: COLORS.mediaScrim, opacity: 0.84 },
];

const TAB_FADE_RIGHT_STOPS = [
  { offset: '0%', color: COLORS.bgApp, opacity: 0 },
  { offset: '100%', color: COLORS.bgApp, opacity: 1 },
];

interface AlbumSnapshot {
  permissionState: AlbumPermissionState;
  canAskAgain: boolean;
  items: AlbumVideoSummary[];
  hasMore: boolean;
}

// Cache the first album page snapshot across sheet opens for instant reopen rendering.
let cachedAlbumSnapshot: AlbumSnapshot | null = null;

async function loadAlbumFirstPageSnapshot(requestIfUndetermined: boolean): Promise<AlbumSnapshot> {
  try {
    const perm = await ensureAlbumVideoReadPermission({ requestIfUndetermined });
    if (perm.state !== 'granted' && perm.state !== 'limited') {
      return {
        permissionState: perm.state,
        canAskAgain: perm.canAskAgain,
        items: [],
        hasMore: false,
      };
    }
    const page = await fetchRecentAlbumVideoPage({
      offset: 0,
      limit: RECENT_ALBUM_PAGE_SIZE,
    });
    return {
      permissionState: perm.state,
      canAskAgain: perm.canAskAgain,
      items: page.items,
      hasMore: page.hasMore,
    };
  } catch {
    return {
      permissionState: 'unavailable',
      canAskAgain: false,
      items: [],
      hasMore: false,
    };
  }
}

export function RecentProjectPickerSheet(props: RecentProjectPickerSheetProps) {
  if (!props.visible) {
    return null;
  }
  return <RecentProjectPickerContent {...props} />;
}

function RecentProjectPickerContent(props: RecentProjectPickerSheetProps) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const { active = true, initialPrimaryTab = 'templates' } = props;
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const dataMode = useAuthStore((s) => s.dataMode);
  const showToast = useToastStore((s) => s.show);
  const liveExploreTemplates = useWorkbenchStore((s) => s.liveExploreTemplates);
  const loadingExplore = useWorkbenchStore((s) => s.loadingExplore);
  const exploreLoaded = useWorkbenchStore((s) => s.exploreLoaded);
  const exploreError = useWorkbenchStore((s) => s.exploreError);
  const exploreCategory = useWorkbenchStore((s) => s.exploreCategory);
  const exploreTemplatesCategory = useWorkbenchStore((s) => s.exploreTemplatesCategory);
  const exploreCategories = useWorkbenchStore((s) => s.exploreCategories);
  const exploreHasMore = useWorkbenchStore((s) => s.exploreHasMore);
  const loadingMoreExplore = useWorkbenchStore((s) => s.loadingMoreExplore);
  const exploreLoadMoreError = useWorkbenchStore((s) => s.exploreLoadMoreError);
  const exploreFeedMode = useWorkbenchStore((s) => s.exploreFeedMode);
  const exploreSessionId = useWorkbenchStore((s) => s.exploreSessionId);
  const dislikedTemplateIds = useWorkbenchStore((s) => s.dislikedTemplateIds);
  const favoriteTemplates = useWorkbenchStore((s) => s.favoriteTemplates);
  const sessionSignals = useWorkbenchStore((s) => s.sessionSignals);
  const userPreferences = useWorkbenchStore((s) => s.userPreferences);
  const setExploreCategory = useWorkbenchStore((s) => s.setExploreCategory);
  const loadExploreFeed = useWorkbenchStore((s) => s.loadExploreFeed);
  const recordFeedEvent = useWorkbenchStore((s) => s.recordFeedEvent);
  const dislikeTemplate = useWorkbenchStore((s) => s.dislikeTemplate);
  const toggleFavoriteTemplate = useWorkbenchStore((s) => s.toggleFavoriteTemplate);

  const [primaryTab, setPrimaryTab] = useState<ReferencePickerPrimaryTab>(initialPrimaryTab);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<HeroTemplateItem | null>(null);
  const [previewSessionTemplates, setPreviewSessionTemplates] = useState<HeroTemplateItem[] | null>(
    null,
  );
  const [manualRefreshingTemplates, setManualRefreshingTemplates] = useState(false);
  const [gridWidth, setGridWidth] = useState(() => Math.min(windowWidth, 430));

  const [permissionState, setPermissionState] = useState<AlbumPermissionState>(
    () => cachedAlbumSnapshot?.permissionState ?? 'loading',
  );
  const [canAskAgain, setCanAskAgain] = useState(() => cachedAlbumSnapshot?.canAskAgain ?? true);
  const [albumVideos, setAlbumVideos] = useState<AlbumVideoSummary[]>(
    () => cachedAlbumSnapshot?.items ?? [],
  );
  const [hasMoreAlbum, setHasMoreAlbum] = useState(() => cachedAlbumSnapshot?.hasMore ?? false);
  const [loadingAlbum, setLoadingAlbum] = useState(
    () => Platform.OS !== 'web' && !cachedAlbumSnapshot,
  );
  const [loadingMoreAlbum, setLoadingMoreAlbum] = useState(false);
  const [resolvingSelection, setResolvingSelection] = useState(false);
  const [pickingSystemAlbum, setPickingSystemAlbum] = useState(false);

  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkAuthorized, setLinkAuthorized] = useState(false);
  const [linkImporting, setLinkImporting] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const epochRef = useRef(0);
  const albumOffsetRef = useRef(cachedAlbumSnapshot?.items.length ?? 0);
  const albumLoadedRef = useRef(Boolean(cachedAlbumSnapshot));
  const resolveSeqRef = useRef(0);
  const preResolvedRef = useRef<
    Map<
      string,
      Promise<
        { ok: true; video: MediaVideoMeta; trimmedNotice: boolean } | { ok: false; reason: string }
      >
    >
  >(new Map());
  const templateListRef = useRef<FlatList<HeroTemplateItem[]> | null>(null);
  const recentListRef = useRef<FlatList<RecentProjectItem> | null>(null);
  const onCloseRef = useRef(props.onClose);
  const onSelectVideoRef = useRef(props.onSelectVideo);
  const pendingTemplateSelectRef = useRef<HeroTemplateItem | null>(null);
  const pendingTemplateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenTemplateImpressionsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    onCloseRef.current = props.onClose;
    onSelectVideoRef.current = props.onSelectVideo;
  }, [props.onClose, props.onSelectVideo]);

  useEffect(() => {
    return () => {
      if (pendingTemplateTimerRef.current) {
        clearTimeout(pendingTemplateTimerRef.current);
        pendingTemplateTimerRef.current = null;
      }
      pendingTemplateSelectRef.current = null;
    };
  }, []);

  const applyAlbumSnapshot = useCallback((snapshot: AlbumSnapshot) => {
    cachedAlbumSnapshot = snapshot;
    albumLoadedRef.current = true;
    albumOffsetRef.current = snapshot.items.length;
    setPermissionState(snapshot.permissionState);
    setCanAskAgain(snapshot.canAskAgain);
    setAlbumVideos(snapshot.items);
    setHasMoreAlbum(snapshot.hasMore);
    setLoadingAlbum(false);
  }, []);

  const refreshAlbumFirstPage = useCallback(async (requestIfUndetermined: boolean) => {
    const reqEpoch = ++epochRef.current;
    setLoadingAlbum(true);
    setPermissionState('loading');
    const snapshot = await loadAlbumFirstPageSnapshot(requestIfUndetermined);
    if (epochRef.current !== reqEpoch) return;
    applyAlbumSnapshot(snapshot);
  }, [applyAlbumSnapshot]);

  const loadMoreAlbum = useCallback(async () => {
    if (loadingAlbum || loadingMoreAlbum || !hasMoreAlbum) return;
    if (permissionState !== 'granted' && permissionState !== 'limited') return;
    const reqEpoch = epochRef.current;
    setLoadingMoreAlbum(true);
    try {
      const page = await fetchRecentAlbumVideoPage({
        offset: albumOffsetRef.current,
        limit: RECENT_ALBUM_PAGE_SIZE,
      });
      if (epochRef.current !== reqEpoch) return;
      albumOffsetRef.current += page.items.length;
      setAlbumVideos((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const next = [...prev];
        for (const item of page.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            next.push(item);
          }
        }
        return next;
      });
      setHasMoreAlbum(page.hasMore);
    } finally {
      if (epochRef.current === reqEpoch) {
        setLoadingMoreAlbum(false);
      }
    }
  }, [loadingAlbum, loadingMoreAlbum, hasMoreAlbum, permissionState]);

  useEffect(() => {
    if (primaryTab !== 'album' || Platform.OS === 'web') return;
    let isMounted = true;
    const reqEpoch = ++epochRef.current;
    void loadAlbumFirstPageSnapshot(!albumLoadedRef.current).then((snapshot) => {
      if (!isMounted || epochRef.current !== reqEpoch) return;
      applyAlbumSnapshot(snapshot);
    });
    return () => {
      isMounted = false;
      epochRef.current += 1;
    };
  }, [applyAlbumSnapshot, primaryTab]);

  useEffect(() => {
    if (permissionState !== 'granted' && permissionState !== 'limited') return;
    return subscribeAlbumLibraryChanges(() => {
      void refreshAlbumFirstPage(false);
    });
  }, [permissionState, refreshAlbumFirstPage]);

  useEffect(() => {
    if (Platform.OS === 'web' || !active) return;
    Keyboard.dismiss();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (linkImporting) return true;
      resolveSeqRef.current += 1;
      setResolvingSelection(false);
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [active, linkImporting]);

  const gridItems = useMemo(() => {
    if (primaryTab !== 'album') return [];
    return buildRecentProjectItems({
      albumVideos,
      dataMode,
      demoVideos: DEMO_CANDIDATES,
      locale,
    });
  }, [primaryTab, albumVideos, dataMode, locale]);

  const selectedItem = useMemo(
    () => gridItems.find((item) => item.key === selectedKey) ?? null,
    [gridItems, selectedKey],
  );

  const catalogTemplates = dataMode === 'live' ? liveExploreTemplates : VIDEO_REF_TEMPLATES;
  const shouldLocalRank = dataMode === 'mock' || exploreFeedMode === 'fallback_popular';
  const favoriteTemplateIds = useMemo(
    () => favoriteTemplates.map((item) => item.id),
    [favoriteTemplates],
  );
  const favoriteCatalogTemplates = useMemo(() => {
    const dislikedSet = new Set(dislikedTemplateIds);
    return resolveFavoriteCatalogTemplates(favoriteTemplates, catalogTemplates, dataMode).filter(
      (item) => !dislikedSet.has(item.id),
    );
  }, [favoriteTemplates, catalogTemplates, dataMode, dislikedTemplateIds]);

  const templateCategories = useMemo(
    () =>
      extractHomeFeedCategories(
        catalogTemplates,
        dataMode === 'live' ? exploreCategories : undefined,
        { hasFavorites: favoriteCatalogTemplates.length > 0 },
      ),
    [catalogTemplates, dataMode, exploreCategories, favoriteCatalogTemplates.length],
  );
  const activeTemplateCategory = templateCategories.some((c) => c.id === exploreCategory)
    ? exploreCategory
    : 'recommended';
  const isTemplateCategoryStale =
    dataMode === 'live' &&
    isLiveExploreCategoryStale(exploreTemplatesCategory, activeTemplateCategory);

  useEffect(() => {
    if (
      primaryTab === 'templates' &&
      shouldAutoLoadExplore({
        focused: true,
        dataMode,
        exploreLoaded,
        loadingExplore,
        exploreError,
        templateCount: liveExploreTemplates.length,
        categoryMismatch: isTemplateCategoryStale,
      })
    ) {
      void loadExploreFeed({ category: activeTemplateCategory, refresh: false });
    }
  }, [
    primaryTab,
    dataMode,
    exploreLoaded,
    loadingExplore,
    exploreError,
    liveExploreTemplates.length,
    isTemplateCategoryStale,
    activeTemplateCategory,
    loadExploreFeed,
  ]);

  const rawTemplates = useMemo(
    () =>
      dataMode === 'live'
        ? resolveVisibleLiveExploreTemplates(
            liveExploreTemplates,
            exploreTemplatesCategory,
            activeTemplateCategory,
          )
        : VIDEO_REF_TEMPLATES,
    [dataMode, liveExploreTemplates, exploreTemplatesCategory, activeTemplateCategory],
  );

  const baseTemplates = useMemo(() => {
    const dislikedSet = new Set(dislikedTemplateIds);
    const visible =
      dislikedSet.size > 0
        ? rawTemplates.filter((item) => !dislikedSet.has(item.id))
        : rawTemplates;
    return shouldLocalRank
      ? rankTemplatesLocallyByPreferences(visible, {
          preferences: userPreferences,
          sessionSignals,
          dislikedTemplateIds,
          favoriteTemplates,
        })
      : visible;
  }, [
    rawTemplates,
    shouldLocalRank,
    userPreferences,
    sessionSignals,
    dislikedTemplateIds,
    favoriteTemplates,
  ]);
  const filteredTemplates = useMemo(
    () =>
      activeTemplateCategory === FAVORITE_TEMPLATE_FEED_CATEGORY_ID
        ? favoriteCatalogTemplates
        : filterTemplatesByCategory(baseTemplates, activeTemplateCategory),
    [activeTemplateCategory, baseTemplates, favoriteCatalogTemplates],
  );
  const templateRows = useMemo(() => chunkTemplateRows(filteredTemplates, 2), [filteredTemplates]);
  const selectedTemplate = useMemo(
    () => filteredTemplates.find((item) => item.id === selectedTemplateId) ?? null,
    [filteredTemplates, selectedTemplateId],
  );

  useEffect(() => {
    seenTemplateImpressionsRef.current.clear();
  }, [exploreSessionId]);

  useEffect(() => {
    if (primaryTab === 'templates') {
      templateListRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  }, [primaryTab, activeTemplateCategory]);

  useEffect(() => {
    if (primaryTab === 'album') {
      recentListRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  }, [primaryTab]);

  const impressionContextRef = useRef({
    exploreSessionId,
    activeCategory: activeTemplateCategory,
    isTemplatesActive: active && primaryTab === 'templates',
    recordFeedEvent,
  });
  useEffect(() => {
    impressionContextRef.current = {
      exploreSessionId,
      activeCategory: activeTemplateCategory,
      isTemplatesActive: active && primaryTab === 'templates',
      recordFeedEvent,
    };
  }, [active, exploreSessionId, activeTemplateCategory, primaryTab, recordFeedEvent]);

  const handleTemplateViewableItemsChanged = useCallback(
    ({
      viewableItems,
    }: {
      viewableItems: {
        item: unknown;
        index?: number | null;
        isViewable: boolean;
      }[];
    }) => {
      const ctx = impressionContextRef.current;
      if (!ctx.isTemplatesActive) return;
      for (const viewToken of viewableItems) {
        if (!viewToken.isViewable || !Array.isArray(viewToken.item)) continue;
        const rowIndex = viewToken.index ?? 0;
        (viewToken.item as HeroTemplateItem[]).forEach((tpl, colIdx) => {
          const key = buildImpressionDedupeKey(ctx.exploreSessionId, tpl.id, ctx.activeCategory);
          if (seenTemplateImpressionsRef.current.has(key)) return;
          seenTemplateImpressionsRef.current.add(key);
          ctx.recordFeedEvent({
            event_type: 'template_impression',
            template_id: tpl.id,
            rec_trace_id: tpl.recTraceId,
            category: ctx.activeCategory,
            tags: tpl.tags,
            position: rowIndex * 2 + colIdx,
          });
        });
      }
    },
    [],
  );

  const handleSelectTemplateCategory = useCallback(
    (categoryId: string) => {
      templateListRef.current?.scrollToOffset({ offset: 0, animated: false });
      setSelectedTemplateId(null);
      setExploreCategory(categoryId);
      recordFeedEvent({
        event_type: 'category_select',
        category: categoryId,
      });
      if (dataMode === 'live' && categoryId !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID) {
        void loadExploreFeed({ category: categoryId, refresh: true });
      }
    },
    [dataMode, loadExploreFeed, recordFeedEvent, setExploreCategory],
  );

  const handleRefreshTemplates = useCallback(async () => {
    if (dataMode !== 'live') return;
    setManualRefreshingTemplates(true);
    try {
      await loadExploreFeed({ category: activeTemplateCategory, refresh: true });
    } finally {
      setManualRefreshingTemplates(false);
    }
  }, [dataMode, activeTemplateCategory, loadExploreFeed]);

  const handleLoadMoreTemplates = useCallback(() => {
    if (
      dataMode === 'live' &&
      activeTemplateCategory !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID &&
      exploreHasMore &&
      !loadingMoreExplore &&
      !exploreLoadMoreError &&
      !loadingExplore
    ) {
      void loadExploreFeed({ category: activeTemplateCategory, loadMore: true });
    }
  }, [
    dataMode,
    activeTemplateCategory,
    exploreHasMore,
    loadingMoreExplore,
    exploreLoadMoreError,
    loadingExplore,
    loadExploreFeed,
  ]);

  const handleTemplateOpen = useCallback(
    (tpl: HeroTemplateItem) => {
      recordFeedEvent({
        event_type: 'template_open',
        template_id: tpl.id,
        rec_trace_id: tpl.recTraceId,
        category: tpl.category ?? activeTemplateCategory,
        tags: tpl.tags,
      });
    },
    [activeTemplateCategory, recordFeedEvent],
  );

  const handlePreviewOutcome = useCallback(
    (payload: TemplatePreviewOutcomePayload) => {
      recordFeedEvent({
        event_type: payload.outcome,
        template_id: payload.template.id,
        rec_trace_id: payload.template.recTraceId,
        category: payload.template.category ?? activeTemplateCategory,
        tags: payload.template.tags,
        watch_ms: payload.watchMs,
        duration_ms: payload.durationMs,
        loop_count: payload.loopCount,
      });
    },
    [activeTemplateCategory, recordFeedEvent],
  );

  const handleOpenTemplatePreview = useCallback(
    (tpl: HeroTemplateItem) => {
      setPreviewSessionTemplates(filteredTemplates);
      setPreviewTemplate(tpl);
    },
    [filteredTemplates],
  );

  const handleCloseTemplatePreview = useCallback(() => {
    setPreviewTemplate(null);
    setPreviewSessionTemplates(null);
  }, []);

  const handleDislikeTemplate = useCallback(
    (tpl: HeroTemplateItem) => {
      const sourceList = previewSessionTemplates ?? filteredTemplates;
      const currentIdx = sourceList.findIndex((item) => item.id === tpl.id);
      const remaining = sourceList.filter((item) => item.id !== tpl.id);
      if (selectedTemplateId === tpl.id) {
        setSelectedTemplateId(null);
      }
      dislikeTemplate(tpl);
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
    [
      dislikeTemplate,
      filteredTemplates,
      previewSessionTemplates,
      previewTemplate?.id,
      selectedTemplateId,
    ],
  );

  const handleToggleFavoriteTemplate = useCallback(
    (tpl: HeroTemplateItem) => {
      const wasFavorited = favoriteTemplateIds.includes(tpl.id);
      if (activeTemplateCategory === FAVORITE_TEMPLATE_FEED_CATEGORY_ID && wasFavorited) {
        const sourceList = previewSessionTemplates ?? favoriteCatalogTemplates;
        const currentIdx = sourceList.findIndex((item) => item.id === tpl.id);
        const remaining = sourceList.filter((item) => item.id !== tpl.id);
        if (selectedTemplateId === tpl.id) {
          setSelectedTemplateId(null);
        }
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
      }
      void toggleFavoriteTemplate(tpl);
    },
    [
      activeTemplateCategory,
      favoriteCatalogTemplates,
      favoriteTemplateIds,
      previewSessionTemplates,
      previewTemplate?.id,
      selectedTemplateId,
      toggleFavoriteTemplate,
    ],
  );

  const commitTemplateAsReference = useCallback(
    (tpl: HeroTemplateItem) => {
      recordFeedEvent({
        event_type: 'remake_click',
        template_id: tpl.id,
        rec_trace_id: tpl.recTraceId,
        category: tpl.category ?? activeTemplateCategory,
        tags: tpl.tags,
      });
      const video = buildTemplateRefVideo(tpl, dataMode);
      if (!video) {
        showToast(t('refPicker.tplUnavailable'), 'info');
        return;
      }
      onSelectVideoRef.current(video);
    },
    [activeTemplateCategory, dataMode, recordFeedEvent, showToast, t],
  );

  const flushPendingTemplateSelect = useCallback(() => {
    if (pendingTemplateTimerRef.current) {
      clearTimeout(pendingTemplateTimerRef.current);
      pendingTemplateTimerRef.current = null;
    }
    const target = pendingTemplateSelectRef.current;
    if (!target) return;
    pendingTemplateSelectRef.current = null;
    commitTemplateAsReference(target);
  }, [commitTemplateAsReference]);

  const handlePreviewSelectTemplate = useCallback(
    (tpl: HeroTemplateItem) => {
      pendingTemplateSelectRef.current = tpl;
      setPreviewTemplate(null);
      setPreviewSessionTemplates(null);
      if (pendingTemplateTimerRef.current) {
        clearTimeout(pendingTemplateTimerRef.current);
      }
      pendingTemplateTimerRef.current = setTimeout(
        flushPendingTemplateSelect,
        16,
      );
    },
    [flushPendingTemplateSelect],
  );

  const handleConfirmTemplateSelection = () => {
    if (!selectedTemplate) return;
    commitTemplateAsReference(selectedTemplate);
  };

  const tileSize = Math.max(88, Math.floor((gridWidth - 4) / 3));
  const showLimitedPickMore = primaryTab === 'album' && permissionState === 'limited';

  const handleGridLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - gridWidth) > 1) {
      setGridWidth(nextWidth);
    }
  };

  const handleRequestOrOpenSettings = async () => {
    if (canAskAgain) {
      await refreshAlbumFirstPage(true);
    } else {
      await openAlbumPermissionSettings();
    }
  };

  const handleOpenLimitedPicker = async () => {
    await openLimitedAlbumVideoPicker();
    await refreshAlbumFirstPage(false);
  };

  const handlePickFromSystemAlbum = async () => {
    if (pickingSystemAlbum || resolvingSelection) return;
    setPickingSystemAlbum(true);
    try {
      const picked = await pickSystemAlbumVideoToRefMeta(dataMode);
      if (picked.status === 'picked') {
        props.onSelectVideo(picked.video, { trimmedNotice: picked.trimmedNotice });
      } else if (picked.status === 'error') {
        showToast(picked.reason, 'error');
      }
    } finally {
      setPickingSystemAlbum(false);
    }
  };

  const handleConfirmSelection = async () => {
    if (!selectedItem || resolvingSelection) return;
    const eligibility = evaluateRecentVideoEligibility(selectedItem.durationSec, dataMode, locale);
    if (!eligibility.eligible) {
      showToast(eligibility.reason || t('refPicker.videoUnavailable'), 'info');
      return;
    }

    if (selectedItem.kind === 'demo') {
      props.onSelectVideo(
        {
          uri: `mock://demo-${selectedItem.demo.title}.mp4`,
          fileName: selectedItem.demo.title,
          container: 'mp4',
          durationSec: selectedItem.demo.durationSec,
          rawDurationSec: selectedItem.demo.durationSec,
          width: 1080,
          height: 1920,
          cover: selectedItem.demo.coverAsset,
          sourceKind: 'mock',
        },
        { trimmedNotice: eligibility.needsMockTrimNotice },
      );
      return;
    }

    const reqSeq = ++resolveSeqRef.current;
    setResolvingSelection(true);
    try {
      const cachedPromise = preResolvedRef.current.get(selectedItem.album.id);
      const resolved = await (cachedPromise ??
        resolveAlbumVideoToRefMeta(selectedItem.album, dataMode));
      if (reqSeq !== resolveSeqRef.current) return;
      if (!resolved.ok) {
        showToast(resolved.reason, 'error');
        return;
      }
      props.onSelectVideo(resolved.video, { trimmedNotice: resolved.trimmedNotice });
    } finally {
      if (reqSeq === resolveSeqRef.current) {
        setResolvingSelection(false);
      }
    }
  };

  const handleImportLink = async () => {
    if (linkImporting || !linkAuthorized || !linkUrlInput.trim()) return;
    setLinkError(null);
    setLinkImporting(true);
    try {
      const res = await props.onImportLink(linkUrlInput);
      if (res.ok) {
        setLinkUrlInput('');
        setLinkAuthorized(false);
        setLinkError(null);
        props.onLinkImported();
      } else if (res.reason === '') {
        props.onClose();
      } else {
        setLinkError(res.reason);
      }
    } finally {
      setLinkImporting(false);
    }
  };

  const renderGridItem = ({ item }: { item: RecentProjectItem }) => {
    const selected = item.key === selectedKey;
    const eligibility = evaluateRecentVideoEligibility(item.durationSec, dataMode, locale);
    const durationLabel = formatPickerDuration(item.durationSec);
    const displayTitle =
      item.kind === 'demo'
        ? localizeTemplateTitle(item.demo.id, item.demo.title, locale)
        : item.title;

    return (
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: selected, disabled: !eligibility.eligible }}
        accessibilityLabel={`${displayTitle}${durationLabel ? ` ${durationLabel}` : ''}`}
        onPress={() => {
          if (!eligibility.eligible) {
            showToast(eligibility.reason || t('refPicker.videoUnavailable'), 'info');
            return;
          }
          void Haptics.selectionAsync().catch(() => undefined);
          setSelectedKey((prev) => {
            const next = prev === item.key ? null : item.key;
            if (next && item.kind === 'album' && !preResolvedRef.current.has(item.album.id)) {
              preResolvedRef.current.set(
                item.album.id,
                resolveAlbumVideoToRefMeta(item.album, dataMode),
              );
            }
            return next;
          });
        }}
        style={({ pressed }) => [
          styles.tile,
          { width: tileSize, height: tileSize },
          !eligibility.eligible && styles.tileIneligible,
          pressed && eligibility.eligible && styles.tilePressed,
        ]}
      >
        {item.kind === 'album' ? (
          <Image
            source={{ uri: item.album.thumbnailUri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
            recyclingKey={item.key}
            cachePolicy="memory-disk"
            enforceEarlyResizing
          />
        ) : (
          <Image
            source={item.demo.coverAsset}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
            cachePolicy="memory-disk"
            enforceEarlyResizing
            recyclingKey={item.key}
          />
        )}

        {durationLabel ? (
          <View pointerEvents="none" style={styles.tileBottomScrim}>
            <GradientScrim
              stops={[
                { offset: '0%', color: COLORS.mediaScrim, opacity: 0 },
                { offset: '100%', color: COLORS.mediaScrim, opacity: 0.56 },
              ]}
            />
          </View>
        ) : null}

        {durationLabel ? (
          <Text style={styles.tileDuration} numberOfLines={1}>
            {durationLabel}
          </Text>
        ) : null}

        <View
          pointerEvents="none"
          style={[
            styles.radioCircle,
            selected && {
              borderWidth: 1.5,
              borderColor: COLORS.textPrimary,
              backgroundColor: accent.primary,
            },
          ]}
        >
          {selected ? <Check size={14} color={accent.onPrimary} strokeWidth={2.8} /> : null}
        </View>

        {selected ? (
          <View
            pointerEvents="none"
            style={[styles.tileSelectedBorder, { borderColor: accent.border }]}
          />
        ) : null}
      </Pressable>
    );
  };

  const renderEmptyOrLoading = () => {
    if (loadingAlbum || permissionState === 'loading') {
      return (
        <View style={styles.stateBox}>
          <ActivityIndicator color={COLORS.textSecondary} />
          <Text style={styles.stateText}>{t('refPicker.loadingRecent')}</Text>
        </View>
      );
    }

    if (permissionState === 'denied') {
      return (
        <View style={styles.stateBox}>
          <FolderOpen size={26} color={COLORS.textMuted} />
          <Text style={styles.stateText}>{t('refPicker.noPerm')}</Text>
          <View style={styles.stateActions}>
            <InkButton
              label={canAskAgain ? t('refPicker.allowPhotos') : t('refPicker.openSettings')}
              onPress={() => void handleRequestOrOpenSettings()}
              style={styles.stateBtn}
            />
            <InkButton
              label={t('refPicker.systemPhotos')}
              variant="secondary"
              loading={pickingSystemAlbum}
              onPress={() => void handlePickFromSystemAlbum()}
              style={styles.stateBtn}
            />
          </View>
        </View>
      );
    }

    if (permissionState === 'unavailable') {
      return (
        <View style={styles.stateBox}>
          <FolderOpen size={26} color={COLORS.textMuted} />
          <Text style={styles.stateText}>{t('refPicker.pickFromDevice')}</Text>
          <View style={styles.stateActions}>
            <InkButton
              label={t('refPicker.systemPhotos')}
              loading={pickingSystemAlbum}
              onPress={() => void handlePickFromSystemAlbum()}
              style={styles.stateBtn}
            />
            <InkButton
              label={t('workImport.linkTitle')}
              variant="secondary"
              icon={<Link2 size={15} color={COLORS.textPrimary} />}
              onPress={() => setPrimaryTab('link')}
              style={styles.stateBtn}
            />
          </View>
        </View>
      );
    }

    return (
      <View style={styles.stateBox}>
        <FolderOpen size={26} color={COLORS.textMuted} />
        <Text style={styles.stateText}>{t('refPicker.emptyAlbum')}</Text>
        <View style={styles.stateActions}>
          <InkButton
            label={t('refPicker.systemPhotos')}
            variant="secondary"
            loading={pickingSystemAlbum}
            onPress={() => void handlePickFromSystemAlbum()}
            style={styles.stateBtn}
          />
          <InkButton
            label={t('workImport.linkTitle')}
            variant="secondary"
            icon={<Link2 size={15} color={COLORS.textPrimary} />}
            onPress={() => setPrimaryTab('link')}
            style={styles.stateBtn}
          />
        </View>
      </View>
    );
  };

  const selectedDurationLabel =
    primaryTab === 'templates'
      ? selectedTemplate
        ? formatTemplateDurationSec(selectedTemplate.duration)
        : ''
      : selectedItem
        ? formatPickerDuration(selectedItem.durationSec)
        : '';
  const hasCurrentSelection =
    primaryTab === 'templates' ? Boolean(selectedTemplate) : Boolean(selectedItem);
  const footerSummary = resolveReferencePickerFooterSummary({
    primaryTab,
    hasSelection: hasCurrentSelection,
    selectedDurationLabel,
    selectedTitle: selectedTemplate
      ? localizeTemplateTitle(selectedTemplate.id, selectedTemplate.title, locale)
      : null,
    locale,
  });

  const showEmptyTemplates =
    dataMode === 'live' &&
    activeTemplateCategory !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID &&
    baseTemplates.length === 0;

  return (
    <View style={[StyleSheet.absoluteFill, styles.overlayRoot]} accessibilityViewIsModal>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View
          style={[
            styles.header,
            { paddingTop: Math.max(insets.top, 8) },
            primaryTab !== 'templates' && styles.headerBordered,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('refPicker.closeA11y')}
            hitSlop={6}
            disabled={linkImporting}
            onPress={() => {
              resolveSeqRef.current += 1;
              setResolvingSelection(false);
              props.onClose();
            }}
            style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
          >
            <X size={22} color={COLORS.textPrimary} />
          </Pressable>

          <View style={styles.primaryTabList} accessibilityRole="tablist">
            {REFERENCE_PICKER_PRIMARY_TABS.map((tab) => {
              const active = tab.id === primaryTab;
              const tabLabel = getReferencePickerPrimaryTabLabel(tab.id, locale);
              return (
                <Pressable
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={tabLabel}
                  disabled={linkImporting}
                  onPress={() => {
                    if (tab.id === primaryTab) return;
                    if (resolvingSelection) {
                      resolveSeqRef.current += 1;
                      setResolvingSelection(false);
                    }
                    if (primaryTab === 'link') {
                      Keyboard.dismiss();
                    }
                    void Haptics.selectionAsync().catch(() => undefined);
                    setPrimaryTab(tab.id);
                    setSelectedKey(null);
                    setSelectedTemplateId(null);
                  }}
                  style={({ pressed }) => [styles.primaryTabBtn, pressed && styles.pressed]}
                >
                  <View
                    style={[
                      styles.primaryTabPill,
                      active && styles.primaryTabPillActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.primaryTabText,
                        active && styles.primaryTabTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {tabLabel}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        {primaryTab === 'templates' ? (
          <View style={styles.tabBarWrap}>
            <View style={styles.templateTabBarRow}>
              <View style={styles.templateTabBarWrap}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.templateTabBarContent}
                  accessibilityRole="tablist"
                >
                  {templateCategories.map((cat) => {
                    const active = cat.id === activeTemplateCategory;
                    const catLabel = getExploreCategoryLabel(cat.id, locale);
                    return (
                      <Pressable
                        key={cat.id}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={t('home.categoryA11y', { label: catLabel })}
                        onPress={() => {
                          if (cat.id === activeTemplateCategory) return;
                          void Haptics.selectionAsync().catch(() => undefined);
                          handleSelectTemplateCategory(cat.id);
                        }}
                        style={({ pressed }) => [styles.templateTabBtn, pressed && styles.pressed]}
                      >
                        <Text
                          style={[styles.tabText, active && styles.tabTextActive]}
                          numberOfLines={1}
                        >
                          {catLabel}
                        </Text>
                        {active ? (
                          <View
                            style={[
                              styles.templateTabIndicator,
                              { backgroundColor: accent.primary },
                            ]}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <View pointerEvents="none" style={styles.templateTabFadeRight}>
                  <GradientScrim direction="horizontal" stops={TAB_FADE_RIGHT_STOPS} />
                </View>
              </View>

              {props.onOpenTemplateSearch ? (
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={t('home.searchTemplatesA11y')}
                  hitSlop={4}
                  haptic
                  disabled={linkImporting}
                  onPress={props.onOpenTemplateSearch}
                  style={styles.templateSearchBtn}
                  pressedStyle={styles.templateSearchBtnPressed}
                >
                  <Search size={18} color={COLORS.textPrimary} strokeWidth={2} />
                </SpringPressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {primaryTab === 'templates' ? (
          <View key="templates-panel" style={styles.gridWrap}>
            {showEmptyTemplates ? (
              loadingExplore || (isTemplateCategoryStale && !exploreError) || (!exploreLoaded && !exploreError) ? (
                <View style={styles.templateLoadingWrap}>
                  <View style={styles.templateRow}>
                    <View style={styles.templatePlaceholderCard}>
                      <ActivityIndicator size="small" color={COLORS.textSecondary} />
                    </View>
                    <View style={styles.templatePlaceholderCard} />
                  </View>
                  <View style={styles.templateRow}>
                    <View style={styles.templatePlaceholderCard} />
                    <View style={styles.templatePlaceholderCard} />
                  </View>
                </View>
              ) : (
                <View style={styles.stateBox}>
                  <Film size={26} color={COLORS.textMuted} />
                  <Text style={styles.stateText}>
                    {exploreError ? t('picker.failed') : t('picker.empty')}
                  </Text>
                  <InkButton
                    label={exploreError ? t('common.retry') : t('common.refresh')}
                    variant="secondary"
                    onPress={() =>
                      void loadExploreFeed({ category: activeTemplateCategory, refresh: true })
                    }
                    style={styles.stateBtn}
                  />
                </View>
              )
            ) : filteredTemplates.length === 0 ? (
              <View style={styles.stateBox}>
                <Film size={26} color={COLORS.textMuted} />
                <Text style={styles.stateText}>{t('picker.categoryEmpty')}</Text>
                <InkButton
                  label={t('picker.backRecommended')}
                  variant="secondary"
                  onPress={() => handleSelectTemplateCategory('recommended')}
                  style={styles.stateBtn}
                />
              </View>
            ) : (
              <FlatList<HeroTemplateItem[]>
                ref={templateListRef}
                key="templates-feed-list"
                data={templateRows}
                keyExtractor={(row, idx) => row.map((item) => item.id).join('_') || `tpl_${idx}`}
                contentContainerStyle={styles.templateListContent}
                showsVerticalScrollIndicator={false}
                initialNumToRender={4}
                maxToRenderPerBatch={4}
                windowSize={5}
                refreshControl={
                  dataMode === 'live' ? (
                    <RefreshControl
                      refreshing={manualRefreshingTemplates}
                      onRefresh={() => void handleRefreshTemplates()}
                      tintColor={accent.primary}
                      colors={[accent.primary]}
                    />
                  ) : undefined
                }
                onEndReachedThreshold={0.4}
                onEndReached={handleLoadMoreTemplates}
                viewabilityConfig={TEMPLATE_PICKER_VIEWABILITY_CONFIG}
                onViewableItemsChanged={handleTemplateViewableItemsChanged}
                ListFooterComponent={
                  dataMode === 'live' &&
                  activeTemplateCategory !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID ? (
                    <LazyLoadFooter
                      loadingMore={loadingMoreExplore}
                      error={exploreLoadMoreError}
                      onRetry={() =>
                        void loadExploreFeed({ category: activeTemplateCategory, loadMore: true })
                      }
                    />
                  ) : undefined
                }
                renderItem={({ item: row, index }) => (
                  <View
                    style={[
                      styles.templateRow,
                      index > 0 && styles.templateRowNext,
                    ]}
                  >
                    {row.map((item) => {
                      const selected = item.id === selectedTemplateId;
                      const durationLabel = formatTemplateDurationSec(item.duration);
                      const tplTitle = localizeTemplateTitle(item.id, item.title, locale);
                      return (
                        <View
                          key={item.id}
                          style={[
                            styles.templateCard,
                            selected && {
                              borderWidth: 2,
                              borderColor: accent.border,
                            },
                          ]}
                        >
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                              durationLabel
                                ? t('refPicker.previewTplDurA11y', {
                                    title: tplTitle,
                                    duration: durationLabel,
                                  })
                                : t('refPicker.previewTplA11y', { title: tplTitle })
                            }
                            onPress={() => handleOpenTemplatePreview(item)}
                            style={({ pressed }) => [
                              styles.flex,
                              pressed && styles.tilePressed,
                            ]}
                          >
                            <Image
                              source={item.coverAsset}
                              style={StyleSheet.absoluteFill}
                              contentFit="cover"
                              contentPosition="top"
                              recyclingKey={item.id}
                              cachePolicy="memory-disk"
                              enforceEarlyResizing
                            />
                            <View pointerEvents="none" style={styles.templateBottomScrim}>
                              <GradientScrim stops={TEMPLATE_SCRIM_STOPS} />
                            </View>
                            <View pointerEvents="none" style={styles.templateMetaRow}>
                              <Text style={styles.templateTitle} numberOfLines={1}>
                                {tplTitle}
                              </Text>
                              {durationLabel ? (
                                <Text style={styles.templateDuration} numberOfLines={1}>
                                  {durationLabel}
                                </Text>
                              ) : null}
                            </View>
                          </Pressable>

                          <Pressable
                            accessibilityRole="radio"
                            accessibilityState={{ checked: selected }}
                            accessibilityLabel={t('picker.selectTemplateA11y', { title: tplTitle })}
                            onPress={() => {
                              void Haptics.selectionAsync().catch(() => undefined);
                              setSelectedTemplateId((prev) =>
                                prev === item.id ? null : item.id,
                              );
                            }}
                            style={styles.templateRadioHit}
                          >
                            <View
                              pointerEvents="none"
                              style={[
                                styles.templateRadioCircle,
                                selected && {
                                  borderWidth: 1.5,
                                  borderColor: COLORS.textPrimary,
                                  backgroundColor: accent.primary,
                                },
                              ]}
                            >
                              {selected ? (
                                <Check size={14} color={accent.onPrimary} strokeWidth={2.8} />
                              ) : null}
                            </View>
                          </Pressable>
                        </View>
                      );
                    })}
                    {row.length === 1 ? <View style={styles.templateGridSpacer} /> : null}
                  </View>
                )}
              />
            )}
          </View>
        ) : primaryTab === 'link' ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.linkBody}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.linkInputWrap}>
              <TextInput
                value={linkUrlInput}
                onChangeText={(txt) => {
                  setLinkUrlInput(txt);
                  if (linkError) setLinkError(null);
                }}
                placeholder={t('workImport.linkPlaceholder')}
                placeholderTextColor={COLORS.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                multiline
                textAlignVertical="top"
                style={styles.linkInput}
              />
              {linkUrlInput.trim().length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('workImport.clearLinkA11y')}
                  hitSlop={10}
                  onPress={() => {
                    setLinkUrlInput('');
                    setLinkError(null);
                  }}
                  style={({ pressed }) => [styles.linkClearBtn, pressed && styles.pressed]}
                >
                  <X size={14} color={COLORS.textSecondary} />
                </Pressable>
              ) : null}
            </View>

            {linkError ? <Text style={styles.linkErrorText}>{linkError}</Text> : null}

            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={t('workImport.rightsA11y')}
              accessibilityState={{ checked: linkAuthorized }}
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                setLinkAuthorized((prev) => !prev);
              }}
              style={({ pressed }) => [styles.consentRow, pressed && styles.pressed]}
            >
              <View
                style={[
                  styles.consentBox,
                  linkAuthorized && { backgroundColor: accent.primary, borderColor: accent.primary },
                ]}
              >
                {linkAuthorized ? (
                  <Check size={12} color={accent.onPrimary} strokeWidth={2.8} />
                ) : null}
              </View>
              <Text style={styles.consentText}>
                {t('workImport.rightsLabel')}
              </Text>
            </Pressable>
          </ScrollView>
        ) : (
          <View key="recent-panel" style={styles.gridWrap} onLayout={handleGridLayout}>
            {showLimitedPickMore ? (
              <View style={styles.limitedBanner}>
                <Text style={styles.limitedBannerText} numberOfLines={1}>
                  {t('refPicker.limitedBanner')}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('refPicker.pickMoreA11y')}
                  onPress={() => void handleOpenLimitedPicker()}
                  style={({ pressed }) => [styles.pickMoreBtn, pressed && styles.pressed]}
                >
                  <Text style={[styles.pickMoreText, { color: accent.primary }]} numberOfLines={1}>
                    {t('refPicker.pickMore')}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            {gridItems.length === 0 ? (
              renderEmptyOrLoading()
            ) : (
              <FlatList<RecentProjectItem>
                ref={recentListRef}
                key="recent-grid-list"
                data={gridItems}
                numColumns={3}
                keyExtractor={(item) => item.key}
                renderItem={renderGridItem}
                columnWrapperStyle={styles.gridRow}
                contentContainerStyle={styles.gridContent}
                showsVerticalScrollIndicator={false}
                removeClippedSubviews={Platform.OS !== 'web'}
                onEndReachedThreshold={0.4}
                onEndReached={() => {
                  if (hasMoreAlbum && !loadingMoreAlbum) {
                    void loadMoreAlbum();
                  }
                }}
                ListFooterComponent={
                  <LazyLoadFooter
                    loadingMore={loadingMoreAlbum}
                    error={false}
                    onRetry={() => void loadMoreAlbum()}
                  />
                }
              />
            )}
          </View>
        )}

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]}>
          {primaryTab === 'link' ? (
            <InkButton
              label={t('common.import')}
              variant="primary"
              loading={linkImporting}
              disabled={linkImporting || !linkAuthorized || !linkUrlInput.trim()}
              onPress={() => void handleImportLink()}
              style={styles.flex}
            />
          ) : (
            <>
              <Text style={styles.footerSummary} numberOfLines={1}>
                {footerSummary}
              </Text>
              <InkButton
                label={t('refPicker.nextStep')}
                variant="primary"
                loading={primaryTab === 'album' && resolvingSelection}
                disabled={
                  primaryTab === 'templates'
                    ? !selectedTemplate
                    : !selectedItem || resolvingSelection
                }
                onPress={() => {
                  if (primaryTab === 'templates') {
                    handleConfirmTemplateSelection();
                  } else {
                    void handleConfirmSelection();
                  }
                }}
                style={styles.nextBtn}
              />
            </>
          )}
        </View>
      </KeyboardAvoidingView>

      <TemplateVideoPreviewModal
        template={previewTemplate}
        templates={previewSessionTemplates ?? filteredTemplates}
        active={previewTemplate !== null}
        primaryActionLabel={t('refPicker.useReference')}
        onClose={handleCloseTemplatePreview}
        onRemake={handlePreviewSelectTemplate}
        onDismiss={flushPendingTemplateSelect}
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
  flex: {
    flex: 1,
  },
  overlayRoot: {
    zIndex: 850,
    elevation: 18,
    backgroundColor: COLORS.bgApp,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.xs,
    minHeight: 52,
    backgroundColor: COLORS.bgApp,
  },
  headerBordered: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.borderLight,
  },
  primaryTabList: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  primaryTabBtn: {
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  primaryTabPill: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryTabPillActive: {
    backgroundColor: COLORS.surfaceElevated,
  },
  primaryTabText: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  primaryTabTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  closeBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  limitedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: SPACING.lg,
    paddingRight: SPACING.sm,
    minHeight: TOUCH_TARGET_MIN,
    backgroundColor: COLORS.surfaceCard,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.borderLight,
  },
  limitedBannerText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  pickMoreBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickMoreText: {
    fontSize: 14,
    fontWeight: '500',
  },
  tabBarWrap: {
    backgroundColor: COLORS.bgApp,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.borderLight,
  },
  templateTabBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgApp,
    paddingRight: SPACING.xs,
  },
  templateTabBarWrap: {
    flex: 1,
    minWidth: 0,
    position: 'relative',
    backgroundColor: COLORS.bgApp,
  },
  templateTabBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 24,
  },
  templateSearchBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateSearchBtnPressed: {
    backgroundColor: COLORS.surfaceControl,
  },
  templateTabBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  templateTabIndicator: {
    position: 'absolute',
    bottom: 0,
    width: 22,
    height: 2.5,
    borderRadius: RADII.pill,
  },
  templateTabFadeRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 32,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  tabTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  templateLoadingWrap: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    gap: 10,
  },
  templateListContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
  },
  templateRow: {
    flexDirection: 'row',
    gap: 10,
  },
  templateRowNext: {
    marginTop: 10,
  },
  templateCard: {
    ...SQUIRCLE,
    flex: 1,
    aspectRatio: 2 / 3,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceMedia,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  templateBottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '38%',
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
  templateRadioHit: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    paddingTop: 8,
    paddingRight: 8,
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    zIndex: 3,
  },
  templateRadioCircle: {
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    borderWidth: 1.75,
    borderColor: COLORS.textPrimary,
    backgroundColor: COLORS.mediaDim,
    alignItems: 'center',
    justifyContent: 'center',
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
  gridWrap: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  gridContent: {
    gap: 2,
    paddingTop: 2,
    paddingBottom: SPACING.md,
  },
  gridRow: {
    gap: 2,
  },
  tile: {
    position: 'relative',
    backgroundColor: COLORS.surfaceMedia,
    overflow: 'hidden',
  },
  tileIneligible: {
    opacity: 0.46,
  },
  tilePressed: {
    opacity: 0.88,
  },
  tileBottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '18%',
  },
  tileDuration: {
    position: 'absolute',
    right: 6,
    bottom: 5,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  radioCircle: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    borderWidth: 1.75,
    borderColor: COLORS.textPrimary,
    backgroundColor: COLORS.mediaDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileSelectedBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 2,
  },
  stateBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    gap: SPACING.md,
  },
  stateText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  stateActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  stateBtn: {
    minWidth: 132,
  },
  linkBody: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  linkInputWrap: {
    position: 'relative',
  },
  linkInput: {
    ...SQUIRCLE,
    minHeight: 112,
    padding: SPACING.md,
    paddingRight: 38,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 16,
    lineHeight: 22,
  },
  linkClearBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkErrorText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.error,
  },
  consentRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  consentBox: {
    ...SQUIRCLE,
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    backgroundColor: COLORS.surfaceCard,
  },
  footerSummary: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  nextBtn: {
    minWidth: 108,
  },
  pressed: {
    opacity: 0.72,
  },
});
