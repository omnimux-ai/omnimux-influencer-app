import { Image } from 'expo-image';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowUp,
  ChevronRight,
  Focus,
  Gem,
  MonitorUp,
  Play,
  Plus,
  Search,
  Sparkles,
  User,
  UserCheck,
  Users,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  TemplateVideoPreviewModal,
  type TemplatePreviewOutcomePayload,
} from '@/components/ui/TemplateVideoPreviewModal';
import { VideoCardPreview } from '@/components/ui/VideoCardPreview';
import { WorkPreviewModal } from '@/components/ui/WorkPreviewModal';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { useActiveTasksPolling } from '@/components/ui/useActiveTasksPolling';
import { useMeasuredMediaRatios } from '@/components/ui/useMeasuredMediaRatios';
import {
  clampHomeScrollY,
  resolveCategorySwitchScrollTarget,
  resolveHomeScrollChromeState,
  resolveHomeStickyTopPadding,
  type HomeCategoryBarAnchor,
} from '@/domain/influencer/home-scroll';
import { useIdleCatalogWarmup } from '@/services/api/use-idle-catalog-warmup';
import { scheduleImagePrefetch } from '@/services/media/image-prefetch-scheduler';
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
import { buildImpressionDedupeKey } from '@/domain/influencer/recommendation-events';
import {
  FAVORITE_TEMPLATE_FEED_CATEGORY_ID,
  resolveFavoriteCatalogTemplates,
} from '@/domain/influencer/template-favorites';
import { isValidShareTemplateId } from '@/domain/influencer/template-share';
import { rankTemplatesLocallyByPreferences } from '@/domain/influencer/user-preferences';
import { shouldShowHomeUpdateBadge } from '@/domain/influencer/app-update';
import {
  HERO_BASE_HEIGHT,
  HERO_BODY_OVERLAP,
  resolveHeroContentPosition,
  resolveHeroHeight,
} from '@/domain/influencer/hero-framing';
import { resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import {
  isActiveTaskStatus,
  selectHomeRecentWorks,
} from '@/domain/influencer/live-adapters';
import {
  IDLE_TASK_SYNC_STALE_MS,
  hasPendingWorkTasks,
  isTaskPendingCompletion,
  resolveTaskPollingIntervalMs,
} from '@/domain/influencer/task-lifecycle';
import {
  clampWideCardAspectRatio,
  classifyMediaOrientation,
  formatActiveTaskStatusLabel,
  resolveRemoteTaskVideoUri,
  resolveTaskMediaAspectRatio,
  resolveVideoThumbnailCacheKey,
  resolveWorkCardMedia,
  shouldContainTaskImage,
  shouldPreferVideoFirstFramePreview,
} from '@/domain/influencer/work-preview';
import { VIDEO_REF_TEMPLATES, type HeroTemplateItem } from '@/services/api/starmiro-catalog';
import { clearFailedThumbnailMemory } from '@/services/media/video-thumbnail-service';
import { useAppUpdateStore } from '@/stores/app-update-store';
import { localizeTaskTitle, localizeTemplateTitle } from '@/domain/influencer/mock-catalog-en';
import { useLocale, useT } from '@/i18n';
import { getPrefetchNetworkMode } from '@/services/media/network-cost';
import { prebufferWorkVideo } from '@/services/media/work-video-prebuffer';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import {
  COLORS,
  MOTION_SPRINGS,
  RADII,
  SPACING,
  SQUIRCLE,
  TOUCH_TARGET_MIN,
  TYPOGRAPHY,
} from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

const HERO_POSTER_FRAMING = { width: 1080, height: 1440 } as const;
const MAX_HOME_AUTOPLAY_CARDS = 1;
const HOME_AUTOPLAY_SETTLE_DELAY_MS = 500;
const HOME_RECENT_WORKS_VISIBLE_MAX_Y = 280;
const HOME_FEED_VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 50,
  minimumViewTime: 800,
};
const HERO_GRADIENT_STOPS = [
  { offset: '0%', color: COLORS.mediaScrim, opacity: 0.54 },
  { offset: '26%', color: COLORS.mediaScrim, opacity: 0 },
  { offset: '62%', color: COLORS.mediaScrim, opacity: 0 },
  { offset: '84%', color: COLORS.mediaScrim, opacity: 0.72 },
  { offset: '100%', color: COLORS.mediaScrim, opacity: 1 },
] as const;
const RECENT_FADE_STOPS = [
  { offset: '0%', color: COLORS.surfaceSoft, opacity: 0 },
  { offset: '28%', color: COLORS.surfaceSoft, opacity: 0.85 },
  { offset: '34%', color: COLORS.surfaceSoft, opacity: 1 },
  { offset: '100%', color: COLORS.surfaceSoft, opacity: 1 },
] as const;
const TEMPLATE_CARD_SCRIM_STOPS = [
  { offset: '55%', color: COLORS.mediaScrim, opacity: 0 },
  { offset: '100%', color: COLORS.mediaScrim, opacity: 0.82 },
] as const;

const EMPTY_SESSION_SIGNALS = {
  recentOpenedTemplateIds: [],
  recentRemakedTemplateIds: [],
  categoryCounts: {},
  tagCounts: {},
} as unknown as ReturnType<typeof useWorkbenchStore.getState>['sessionSignals'];

const HomeTemplateCard = memo(function HomeTemplateCard({
  item,
  onPress,
}: {
  item: HeroTemplateItem;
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
          ? t('home.playTemplateDurA11y', { title: displayTitle, duration: durationLabel })
          : t('home.playTemplateA11y', { title: displayTitle })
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

const HomeTemplateRow = memo(function HomeTemplateRow({
  row,
  isFirst,
  onPressCard,
}: {
  row: HeroTemplateItem[];
  isFirst: boolean;
  onPressCard: (item: HeroTemplateItem) => void;
}) {
  return (
    <View
      style={[
        styles.templateRowWrap,
        isFirst ? styles.templateRowFirst : styles.templateRowNext,
      ]}
    >
      <View style={styles.templateRow}>
        {row.map((item) => (
          <HomeTemplateCard key={item.id} item={item} onPress={onPressCard} />
        ))}
        {row.length === 1 ? <View style={styles.templateGridSpacer} /> : null}
      </View>
    </View>
  );
});

const homeRowKeyExtractor = (row: HeroTemplateItem[], idx: number) =>
  row.map((item) => item.id).join('_') || `row_${idx}`;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const { template: sharedTemplateParam } = useLocalSearchParams<{
    template?: string | string[];
  }>();
  const focused = useIsFocused();
  const accent = useThemeAccent();
  const initialized = useAuthStore((s) => s.initialized);
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const token = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const storageScope = resolveIdentityStorageScope({
    dataMode,
    isGuest,
    token,
    accountKey,
  });
  const showToast = useToastStore((s) => s.show);
  const updateEvaluation = useAppUpdateStore((s) => s.evaluation);
  const dismissedReleaseKey = useAppUpdateStore((s) => s.dismissedReleaseKey);
  const showHomeUpdateDot = shouldShowHomeUpdateBadge(updateEvaluation, dismissedReleaseKey);

  const works = useWorkbenchStore((s) => s.works);
  const hydratedScope = useWorkbenchStore((s) => s.hydratedScope);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const tasksLoadedOnce = useWorkbenchStore((s) => s.tasksLoadedOnce);
  const tasksSyncError = useWorkbenchStore((s) => s.tasksSyncError);
  const pendingMultiviewTaskIds = useWorkbenchStore((s) => s.pendingMultiviewTaskIds);
  const tasksConsecutiveSyncErrors = useWorkbenchStore((s) => s.tasksConsecutiveSyncErrors);
  const recentlyCompletedTaskIds = useWorkbenchStore((s) => s.recentlyCompletedTaskIds);
  const localVideoMetaByTaskId = useWorkbenchStore((s) => s.localVideoMetaByTaskId);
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
  const sessionSignals = useWorkbenchStore((s) =>
    dataMode === 'mock' || s.exploreFeedMode === 'fallback_popular'
      ? s.sessionSignals
      : EMPTY_SESSION_SIGNALS,
  );
  const userPreferences = useWorkbenchStore((s) => s.userPreferences);

  const recentWorks = useMemo(() => selectHomeRecentWorks(works, 8), [works]);
  const runningMultiviewParentIds = useMemo(() => {
    const ids = new Set<string>();
    for (const w of works) {
      if (w.kind === 'multiview' && w.parent_task_id && isActiveTaskStatus(w.status)) {
        ids.add(w.parent_task_id);
      }
    }
    return ids;
  }, [works]);
  const hasActiveTasks = useMemo(
    () => hasPendingWorkTasks(works, pendingMultiviewTaskIds),
    [works, pendingMultiviewTaskIds],
  );
  const pollIntervalMs = useMemo(
    () =>
      resolveTaskPollingIntervalMs(works, {
        hasPendingMultiview: Object.keys(pendingMultiviewTaskIds).length > 0,
        consecutiveErrors: tasksConsecutiveSyncErrors,
      }) ?? undefined,
    [works, pendingMultiviewTaskIds, tasksConsecutiveSyncErrors],
  );
  const { getRatio, recordDimensions, onImageLoad } = useMeasuredMediaRatios();

  const [previewWorkId, setPreviewWorkId] = useState<string | null>(null);
  const [workPreviewOpened, setWorkPreviewOpened] = useState(false);
  const previewWork = previewWorkId
    ? works.find((w) => w.task_id === previewWorkId) ?? null
    : null;
  const [previewTemplate, setPreviewTemplate] = useState<HeroTemplateItem | null>(null);
  const [templatePreviewOpened, setTemplatePreviewOpened] = useState(false);
  const [previewSessionTemplates, setPreviewSessionTemplates] = useState<HeroTemplateItem[] | null>(
    null,
  );
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [thumbRefreshNonce, setThumbRefreshNonce] = useState(0);
  const { reduceMotion } = useAccessibilityPrefs();
  const [isCategoryBarSticky, setIsCategoryBarSticky] = useState(false);
  const [stickyInitialScrollX, setStickyInitialScrollX] = useState(0);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [backToTopMounted, setBackToTopMounted] = useState(false);
  const [isRecentWorksVisible, setIsRecentWorksVisible] = useState(true);
  const [autoplayReady, setAutoplayReady] = useState(false);

  const [scaleAnim] = useState(() => new Animated.Value(1));
  const [txAnim] = useState(() => new Animated.Value(0));
  const [backToTopOpacity] = useState(() => new Animated.Value(0));
  const [backToTopTranslateY] = useState(() => new Animated.Value(12));
  const [backToTopScale] = useState(() => new Animated.Value(0.92));

  const listRef = useRef<FlatList<HeroTemplateItem[]>>(null);
  const inlineCategoryScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const stickyCategoryScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const categoryScrollXRef = useRef(0);
  const scrollYRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const anchorRef = useRef<HomeCategoryBarAnchor>({
    bodyY: null,
    sectionY: null,
    categoryBarY: null,
  });
  const stickyThresholdRef = useRef<number | null>(null);
  const isStickyRef = useRef(false);
  const showBackToTopRef = useRef(false);
  const isRecentWorksVisibleRef = useRef(true);
  const stickyScrollSyncedRef = useRef(false);

  const pendingRemakeRef = useRef<HeroTemplateItem | null>(null);
  const pendingNavTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handledSharedTemplateRef = useRef<string | null>(null);
  const sharedTemplateRequestSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const seenImpressionsRef = useRef<Set<string>>(new Set());
  const impressionContextRef = useRef({
    exploreSessionId,
    activeCategory: exploreCategory,
    focused,
  });

  const handleSyncLiveTasks = useCallback(
    (opts?: { fresh?: boolean; staleTimeMs?: number }) =>
      useWorkbenchStore.getState().syncLiveTasks(opts),
    [],
  );

  useActiveTasksPolling({
    enabled: focused && dataMode === 'live' && !isGuest,
    hasActiveTasks,
    intervalMs: pollIntervalMs,
    onSync: handleSyncLiveTasks,
    idleStaleTimeMs: IDLE_TASK_SYNC_STALE_MS,
  });

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (pendingNavTimerRef.current) {
        clearTimeout(pendingNavTimerRef.current);
      }
    };
  }, []);

  const canStartHomeAutoplay =
    focused && isRecentWorksVisible && !previewWork && !previewTemplate && !reduceMotion;
  if (!canStartHomeAutoplay && autoplayReady) {
    setAutoplayReady(false);
  }

  useEffect(() => {
    if (!canStartHomeAutoplay) return;
    const timer = setTimeout(() => {
      setAutoplayReady(true);
    }, HOME_AUTOPLAY_SETTLE_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [canStartHomeAutoplay]);

  useEffect(() => {
    if (!focused || !isRecentWorksVisible || previewWork || previewTemplate || reduceMotion) {
      scaleAnim.setValue(1);
      txAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(scaleAnim, {
            toValue: 1.05,
            duration: 6000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(txAnim, {
            toValue: -4,
            duration: 6000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(scaleAnim, {
            toValue: 1,
            duration: 6000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(txAnim, {
            toValue: 0,
            duration: 6000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [focused, isRecentWorksVisible, previewWork, previewTemplate, reduceMotion, scaleAnim, txAnim]);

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

  const categories = useMemo(
    () =>
      extractHomeFeedCategories(
        catalogTemplates,
        dataMode === 'live' ? exploreCategories : undefined,
        { hasFavorites: favoriteCatalogTemplates.length > 0 },
      ),
    [catalogTemplates, dataMode, exploreCategories, favoriteCatalogTemplates.length],
  );
  const activeCategory = categories.some((c) => c.id === exploreCategory)
    ? exploreCategory
    : 'recommended';
  const hasCategoryBar = categories.length > 1;
  const stickyTopPadding = resolveHomeStickyTopPadding(insets.top);
  const isCategoryStale =
    dataMode === 'live' && isLiveExploreCategoryStale(exploreTemplatesCategory, activeCategory);

  const syncScrollChrome = useCallback(
    (nextScrollY: number) => {
      scrollYRef.current = nextScrollY;
      const next = resolveHomeScrollChromeState({
        scrollY: nextScrollY,
        anchor: anchorRef.current,
        stickyTopPadding,
        hasCategoryBar,
      });
      stickyThresholdRef.current = next.stickyThresholdY;
      if (next.stickyCategoryBar !== isStickyRef.current) {
        isStickyRef.current = next.stickyCategoryBar;
        if (next.stickyCategoryBar) {
          setStickyInitialScrollX(categoryScrollXRef.current);
        }
        setIsCategoryBarSticky(next.stickyCategoryBar);
      }
      if (next.showBackToTop !== showBackToTopRef.current) {
        showBackToTopRef.current = next.showBackToTop;
        if (next.showBackToTop) {
          setBackToTopMounted(true);
        }
        setShowBackToTop(next.showBackToTop);
      }
      const nextRecentVisible = nextScrollY <= HOME_RECENT_WORKS_VISIBLE_MAX_Y;
      if (nextRecentVisible !== isRecentWorksVisibleRef.current) {
        isRecentWorksVisibleRef.current = nextRecentVisible;
        setIsRecentWorksVisible(nextRecentVisible);
      }
    },
    [hasCategoryBar, stickyTopPadding],
  );

  useEffect(() => {
    syncScrollChrome(scrollYRef.current);
  }, [syncScrollChrome]);

  useEffect(() => {
    if (isCategoryBarSticky) {
      stickyScrollSyncedRef.current = false;
      stickyCategoryScrollRef.current?.scrollTo({
        x: categoryScrollXRef.current,
        animated: false,
      });
    } else {
      inlineCategoryScrollRef.current?.scrollTo({
        x: categoryScrollXRef.current,
        animated: false,
      });
    }
  }, [isCategoryBarSticky]);

  useEffect(() => {
    backToTopOpacity.stopAnimation();
    backToTopTranslateY.stopAnimation();
    backToTopScale.stopAnimation();

    if (showBackToTop) {
      if (reduceMotion) {
        backToTopTranslateY.setValue(0);
        backToTopScale.setValue(1);
        Animated.timing(backToTopOpacity, {
          toValue: 1,
          duration: 140,
          useNativeDriver: true,
        }).start();
        return;
      }
      Animated.parallel([
        Animated.timing(backToTopOpacity, {
          toValue: 1,
          duration: 160,
          useNativeDriver: true,
        }),
        Animated.spring(backToTopTranslateY, {
          toValue: 0,
          ...MOTION_SPRINGS.toast,
        }),
        Animated.spring(backToTopScale, {
          toValue: 1,
          ...MOTION_SPRINGS.toast,
        }),
      ]).start();
      return;
    }

    if (reduceMotion) {
      Animated.timing(backToTopOpacity, {
        toValue: 0,
        duration: 120,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && !showBackToTopRef.current) {
          setBackToTopMounted(false);
        }
      });
      return;
    }
    Animated.parallel([
      Animated.timing(backToTopOpacity, {
        toValue: 0,
        duration: 130,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(backToTopTranslateY, {
        toValue: 10,
        duration: 130,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(backToTopScale, {
        toValue: 0.92,
        duration: 130,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished && !showBackToTopRef.current) {
        setBackToTopMounted(false);
      }
    });
  }, [showBackToTop, reduceMotion, backToTopOpacity, backToTopTranslateY, backToTopScale]);

  const handleBodyLayout = useCallback(
    (e: LayoutChangeEvent) => {
      anchorRef.current.bodyY = e.nativeEvent.layout.y;
      syncScrollChrome(scrollYRef.current);
    },
    [syncScrollChrome],
  );

  const handleTemplatesSectionLayout = useCallback(
    (e: LayoutChangeEvent) => {
      anchorRef.current.sectionY = e.nativeEvent.layout.y;
      syncScrollChrome(scrollYRef.current);
    },
    [syncScrollChrome],
  );

  const handleCategoryBarLayout = useCallback(
    (e: LayoutChangeEvent) => {
      anchorRef.current.categoryBarY = e.nativeEvent.layout.y;
      syncScrollChrome(scrollYRef.current);
    },
    [syncScrollChrome],
  );

  const handleListLayout = useCallback((e: LayoutChangeEvent) => {
    viewportHeightRef.current = e.nativeEvent.layout.height;
  }, []);

  const handleListContentSizeChange = useCallback(
    (_w: number, contentHeight: number) => {
      if (viewportHeightRef.current <= 0) return;
      const clamped = clampHomeScrollY(
        scrollYRef.current,
        contentHeight,
        viewportHeightRef.current,
      );
      if (clamped !== scrollYRef.current) {
        syncScrollChrome(clamped);
      }
    },
    [syncScrollChrome],
  );

  const handleFeedScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      syncScrollChrome(e.nativeEvent.contentOffset.y);
    },
    [syncScrollChrome],
  );

  const handleInlineCategoryScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!isStickyRef.current) {
      categoryScrollXRef.current = Math.max(0, e.nativeEvent.contentOffset.x);
    }
  }, []);

  const handleStickyCategoryScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isStickyRef.current) {
      categoryScrollXRef.current = Math.max(0, e.nativeEvent.contentOffset.x);
    }
  }, []);

  const handleStickyCategoryLayout = useCallback(() => {
    if (stickyScrollSyncedRef.current) return;
    stickyScrollSyncedRef.current = true;
    stickyCategoryScrollRef.current?.scrollTo({
      x: categoryScrollXRef.current,
      animated: false,
    });
  }, []);

  const handleScrollToTop = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: !reduceMotion });
    if (reduceMotion) {
      syncScrollChrome(0);
    }
  }, [reduceMotion, syncScrollChrome]);

  useEffect(() => {
    if (
      shouldAutoLoadExplore({
        focused,
        dataMode,
        exploreLoaded,
        loadingExplore,
        exploreError,
        templateCount: liveExploreTemplates.length,
        categoryMismatch: isCategoryStale,
        hydrated: initialized && hydratedScope !== null,
      })
    ) {
      void useWorkbenchStore.getState().loadExploreFeed({ category: activeCategory, refresh: false });
    }
  }, [
    focused,
    initialized,
    hydratedScope,
    dataMode,
    exploreLoaded,
    loadingExplore,
    exploreError,
    liveExploreTemplates.length,
    isCategoryStale,
    activeCategory,
  ]);

  const rawTemplates = useMemo(
    () =>
      dataMode === 'live'
        ? resolveVisibleLiveExploreTemplates(
            liveExploreTemplates,
            exploreTemplatesCategory,
            activeCategory,
          )
        : VIDEO_REF_TEMPLATES,
    [dataMode, liveExploreTemplates, exploreTemplatesCategory, activeCategory],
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
      activeCategory === FAVORITE_TEMPLATE_FEED_CATEGORY_ID
        ? favoriteCatalogTemplates
        : filterTemplatesByCategory(baseTemplates, activeCategory),
    [activeCategory, baseTemplates, favoriteCatalogTemplates],
  );
  const templateRows = useMemo(() => chunkTemplateRows(filteredTemplates, 2), [filteredTemplates]);

  useIdleCatalogWarmup({
    enabled: focused && initialized && dataMode === 'live',
  });

  useEffect(() => {
    if (!focused || filteredTemplates.length === 0) return;
    scheduleImagePrefetch(
      filteredTemplates.slice(0, 18).map((item) => item.coverAsset),
      { priority: 'immediate', limit: 14 },
    );
  }, [focused, filteredTemplates]);

  const rawSharedTemplateId = Array.isArray(sharedTemplateParam)
    ? sharedTemplateParam[0]
    : sharedTemplateParam;

  useEffect(() => {
    if (!initialized || !focused) return;
    if (typeof rawSharedTemplateId !== 'string' || rawSharedTemplateId.trim().length === 0) {
      handledSharedTemplateRef.current = null;
      return;
    }
    const candidateId = rawSharedTemplateId.trim();
    if (handledSharedTemplateRef.current === candidateId) {
      return;
    }
    handledSharedTemplateRef.current = candidateId;

    if (
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      typeof window.history?.replaceState === 'function'
    ) {
      try {
        const cleaned = new URL(window.location.href);
        cleaned.searchParams.delete('template');
        window.history.replaceState(null, '', `${cleaned.pathname}${cleaned.search}${cleaned.hash}`);
      } catch {
        // Ignore history cleanup errors on restricted origins.
      }
    }
    router.setParams({ template: undefined });

    if (!isValidShareTemplateId(candidateId)) {
      showToast(t('home.shareInvalid'), 'info');
      return;
    }

    sharedTemplateRequestSeqRef.current += 1;
    const reqSeq = sharedTemplateRequestSeqRef.current;
    const currentFeedSnapshot = filteredTemplates;
    void useWorkbenchStore
      .getState()
      .resolveSharedTemplateById(candidateId)
      .then((result) => {
      if (!isMountedRef.current || sharedTemplateRequestSeqRef.current !== reqSeq) return;
      if (result.status === 'found') {
        const exists = currentFeedSnapshot.some((item) => item.id === result.template.id);
        setPreviewSessionTemplates(
          exists ? currentFeedSnapshot : [result.template, ...currentFeedSnapshot],
        );
        setTemplatePreviewOpened(true);
        setPreviewTemplate(result.template);
      } else if (result.status === 'not_found') {
        showToast(t('home.shareUnavailable'), 'info');
      } else {
        showToast(result.message, 'error');
      }
    });
  }, [
    initialized,
    focused,
    rawSharedTemplateId,
    router,
    filteredTemplates,
    showToast,
    t,
  ]);

  useEffect(() => {
    seenImpressionsRef.current.clear();
  }, [exploreSessionId]);

  useEffect(() => {
    impressionContextRef.current = {
      exploreSessionId,
      activeCategory,
      focused,
    };
  }, [exploreSessionId, activeCategory, focused]);

  const handleViewableItemsChanged = useCallback(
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
      if (!ctx.focused) return;
      const recordFeedEvent = useWorkbenchStore.getState().recordFeedEvent;
      for (const viewToken of viewableItems) {
        if (!viewToken.isViewable || !Array.isArray(viewToken.item)) continue;
        const rowIndex = viewToken.index ?? 0;
        (viewToken.item as HeroTemplateItem[]).forEach((tpl, colIdx) => {
          const key = buildImpressionDedupeKey(ctx.exploreSessionId, tpl.id, ctx.activeCategory);
          if (seenImpressionsRef.current.has(key)) return;
          seenImpressionsRef.current.add(key);
          recordFeedEvent({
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

  const handleSelectCategory = useCallback(
    (categoryId: string) => {
      const { setExploreCategory, recordFeedEvent, loadExploreFeed } = useWorkbenchStore.getState();
      setExploreCategory(categoryId);
      recordFeedEvent({
        event_type: 'category_select',
        category: categoryId,
      });
      if (dataMode === 'live' && categoryId !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID) {
        void loadExploreFeed({ category: categoryId, refresh: true });
      }
      const targetY = resolveCategorySwitchScrollTarget({
        scrollY: scrollYRef.current,
        stickyThresholdY: stickyThresholdRef.current,
        isSticky: isStickyRef.current,
      });
      if (targetY !== null) {
        listRef.current?.scrollToOffset({ offset: targetY, animated: false });
        syncScrollChrome(targetY);
      }
    },
    [dataMode, syncScrollChrome],
  );

  const handleRefreshExplore = useCallback(async () => {
    if (dataMode !== 'live') return;
    clearFailedThumbnailMemory();
    setThumbRefreshNonce((n) => n + 1);
    setManualRefreshing(true);
    const { loadExploreFeed, syncLiveTasks } = useWorkbenchStore.getState();
    try {
      await Promise.allSettled([
        loadExploreFeed({ category: activeCategory, refresh: true }),
        !isGuest ? syncLiveTasks({ fresh: true }) : Promise.resolve(),
      ]);
    } finally {
      setManualRefreshing(false);
    }
  }, [dataMode, activeCategory, isGuest]);

  const handleLoadMoreExplore = useCallback(() => {
    if (
      dataMode === 'live' &&
      activeCategory !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID &&
      exploreHasMore &&
      !loadingMoreExplore &&
      !exploreLoadMoreError &&
      !loadingExplore
    ) {
      void useWorkbenchStore.getState().loadExploreFeed({ category: activeCategory, loadMore: true });
    }
  }, [
    dataMode,
    exploreHasMore,
    loadingMoreExplore,
    exploreLoadMoreError,
    loadingExplore,
    activeCategory,
  ]);

  const handleTemplateOpen = useCallback(
    (tpl: HeroTemplateItem) => {
      useWorkbenchStore.getState().recordFeedEvent({
        event_type: 'template_open',
        template_id: tpl.id,
        rec_trace_id: tpl.recTraceId,
        category: tpl.category ?? activeCategory,
        tags: tpl.tags,
      });
    },
    [activeCategory],
  );

  const handlePreviewOutcome = useCallback(
    (payload: TemplatePreviewOutcomePayload) => {
      useWorkbenchStore.getState().recordFeedEvent({
        event_type: payload.outcome,
        template_id: payload.template.id,
        rec_trace_id: payload.template.recTraceId,
        category: payload.template.category ?? activeCategory,
        tags: payload.template.tags,
        watch_ms: payload.watchMs,
        duration_ms: payload.durationMs,
        loop_count: payload.loopCount,
      });
    },
    [activeCategory],
  );

  const filteredTemplatesRef = useRef<HeroTemplateItem[]>(filteredTemplates);
  useEffect(() => {
    filteredTemplatesRef.current = filteredTemplates;
  }, [filteredTemplates]);

  const handleOpenTemplatePreview = useCallback(
    (tpl: HeroTemplateItem) => {
      setPreviewSessionTemplates(filteredTemplatesRef.current);
      setTemplatePreviewOpened(true);
      setPreviewTemplate(tpl);
    },
    [setPreviewSessionTemplates, setPreviewTemplate],
  );

  const handleCloseTemplatePreview = useCallback(() => {
    setPreviewTemplate(null);
    setPreviewSessionTemplates(null);
  }, [setPreviewSessionTemplates, setPreviewTemplate]);

  const handleDislikeTemplate = useCallback(
    (tpl: HeroTemplateItem) => {
      const sourceList = previewSessionTemplates ?? filteredTemplates;
      const currentIdx = sourceList.findIndex((item) => item.id === tpl.id);
      const remaining = sourceList.filter((item) => item.id !== tpl.id);
      useWorkbenchStore.getState().dislikeTemplate(tpl);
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
      filteredTemplates,
      previewSessionTemplates,
      previewTemplate?.id,
      setPreviewSessionTemplates,
      setPreviewTemplate,
    ],
  );

  const handleToggleFavoriteTemplate = useCallback(
    (tpl: HeroTemplateItem) => {
      const wasFavorited = favoriteTemplateIds.includes(tpl.id);
      if (activeCategory === FAVORITE_TEMPLATE_FEED_CATEGORY_ID && wasFavorited) {
        const sourceList = previewSessionTemplates ?? favoriteCatalogTemplates;
        const currentIdx = sourceList.findIndex((item) => item.id === tpl.id);
        const remaining = sourceList.filter((item) => item.id !== tpl.id);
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
      void useWorkbenchStore.getState().toggleFavoriteTemplate(tpl);
    },
    [
      activeCategory,
      favoriteCatalogTemplates,
      favoriteTemplateIds,
      previewSessionTemplates,
      previewTemplate?.id,
      setPreviewSessionTemplates,
      setPreviewTemplate,
    ],
  );

  const flushPendingRemake = useCallback(() => {
    if (pendingNavTimerRef.current) {
      clearTimeout(pendingNavTimerRef.current);
      pendingNavTimerRef.current = null;
    }
    const target = pendingRemakeRef.current;
    if (!target) return;
    pendingRemakeRef.current = null;

    const prepareRemake = useWorkbenchStore.getState().prepareRemake;
    const video = buildTemplateRefVideo(target, dataMode);
    if (!video) {
      prepareRemake();
      showToast(t('home.liveTemplateFallback'), 'info');
      router.push('/remake');
      return;
    }

    prepareRemake({ video });
    router.push('/remake');
  }, [dataMode, router, showToast, t]);

  const handleTemplateRemake = (tpl: HeroTemplateItem) => {
    useWorkbenchStore.getState().recordFeedEvent({
      event_type: 'remake_click',
      template_id: tpl.id,
      rec_trace_id: tpl.recTraceId,
      category: tpl.category ?? activeCategory,
      tags: tpl.tags,
    });
    pendingRemakeRef.current = tpl;
    setPreviewTemplate(null);
    setPreviewSessionTemplates(null);
    if (pendingNavTimerRef.current) {
      clearTimeout(pendingNavTimerRef.current);
    }
    pendingNavTimerRef.current = setTimeout(flushPendingRemake, Platform.OS === 'ios' ? 200 : 16);
  };

  const heroHeight = resolveHeroHeight(insets.top, windowHeight);
  const heroContentPosition = resolveHeroContentPosition(HERO_POSTER_FRAMING);

  const renderAllWorksButton = (docked: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('home.allWorks')}
      onPress={() => router.push('/works')}
      style={({ pressed }) => [
        styles.recentAllZone,
        docked && styles.recentAllZoneDocked,
        pressed && styles.recentAllZonePressed,
      ]}
    >
      {locale === 'en' ? (
        <Text style={styles.recentAllText}>{t('home.allShort')}</Text>
      ) : (
        <View style={styles.recentAllChars}>
          <Text style={styles.recentAllText}>{t('home.allVerticalTop')}</Text>
          <Text style={styles.recentAllText}>{t('home.allVerticalBottom')}</Text>
        </View>
      )}
      <View style={styles.recentAllIconCircle}>
        <ChevronRight size={12} color={COLORS.textPrimary} strokeWidth={2.2} />
      </View>
    </Pressable>
  );

  const renderCategoryTabs = (variant: 'inline' | 'sticky') => {
    const isStickyBar = variant === 'sticky';
    return (
      <ScrollView
        ref={isStickyBar ? stickyCategoryScrollRef : inlineCategoryScrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={isStickyBar ? handleStickyCategoryScroll : handleInlineCategoryScroll}
        contentOffset={isStickyBar ? { x: stickyInitialScrollX, y: 0 } : undefined}
        onLayout={isStickyBar ? handleStickyCategoryLayout : undefined}
        contentContainerStyle={styles.categoryBar}
      >
        {categories.map((cat) => {
          const active = cat.id === activeCategory;
          const catLabel =
            locale === 'en' ? getExploreCategoryLabel(cat.id, 'en') : cat.label;
          return (
            <SpringPressable
              key={cat.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={t('home.categoryA11y', { label: catLabel })}
              hitSlop={{ top: 6, bottom: 6 }}
              haptic
              onPress={() => handleSelectCategory(cat.id)}
              style={styles.categoryPill}
            >
              <View
                style={[
                  styles.categoryPillInner,
                  active && { backgroundColor: accent.primary },
                ]}
              >
                <Text
                  style={[
                    styles.categoryText,
                    active && { color: accent.onPrimary, fontWeight: '600' },
                  ]}
                >
                  {catLabel}
                </Text>
              </View>
            </SpringPressable>
          );
        })}
      </ScrollView>
    );
  };

  const showEmptyExplore =
    dataMode === 'live' &&
    activeCategory !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID &&
    baseTemplates.length === 0;

  const handleRetryLoadMoreExplore = useCallback(() => {
    void useWorkbenchStore.getState().loadExploreFeed({ category: activeCategory, loadMore: true });
  }, [activeCategory]);

  const listFooterElement = useMemo(
    () =>
      dataMode === 'live' &&
      !showEmptyExplore &&
      activeCategory !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID ? (
        <LazyLoadFooter
          loadingMore={loadingMoreExplore}
          error={exploreLoadMoreError}
          onRetry={handleRetryLoadMoreExplore}
        />
      ) : undefined,
    [
      activeCategory,
      dataMode,
      exploreLoadMoreError,
      handleRetryLoadMoreExplore,
      loadingMoreExplore,
      showEmptyExplore,
    ],
  );

  const renderTemplateRow = useCallback(
    ({ item: row, index }: { item: HeroTemplateItem[]; index: number }) => (
      <HomeTemplateRow row={row} isFirst={index === 0} onPressCard={handleOpenTemplatePreview} />
    ),
    [handleOpenTemplatePreview],
  );

  return (
    <View style={styles.root}>
      <FlatList<HeroTemplateItem[]>
        ref={listRef}
        style={styles.scroll}
        data={showEmptyExplore ? [] : templateRows}
        keyExtractor={homeRowKeyExtractor}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 72, 80) }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        onLayout={handleListLayout}
        onContentSizeChange={handleListContentSizeChange}
        onScroll={handleFeedScroll}
        scrollEventThrottle={32}
        refreshControl={
          dataMode === 'live' ? (
            <RefreshControl
              refreshing={manualRefreshing}
              onRefresh={() => void handleRefreshExplore()}
              tintColor={accent.primary}
              colors={[accent.primary]}
            />
          ) : undefined
        }
        onEndReachedThreshold={0.4}
        onEndReached={handleLoadMoreExplore}
        viewabilityConfig={HOME_FEED_VIEWABILITY_CONFIG}
        onViewableItemsChanged={handleViewableItemsChanged}
        ListFooterComponent={listFooterElement}
        ListHeaderComponent={
          <View>
            {/* Fixed Influencer Hero Poster */}
            <View style={[styles.hero, { height: heroHeight }]}>
              <Animated.View
                style={[
                  StyleSheet.absoluteFill,
                  { transform: [{ scale: scaleAnim }, { translateX: txAnim }] },
                ]}
              >
                <Image
                  source={MEDIA_ASSETS.starmiroGalaVelvet as number}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  contentPosition={heroContentPosition}
                  enforceEarlyResizing
                />
              </Animated.View>

              <GradientScrim stops={HERO_GRADIENT_STOPS} />
            </View>

            {/* Top Navbar Floating over Hero */}
            <View
              pointerEvents="box-none"
              style={[styles.navbar, { top: Math.max(insets.top + 6, 14) }]}
            >
              <View style={styles.navActions}>
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={t('currency.topUp')}
                  haptic
                  onPress={() => router.push('/recharge')}
                >
                  <GlassSurface variant="clear" interactive style={styles.circleBtn}>
                    <Gem size={20} color={accent.primary} strokeWidth={2} />
                  </GlassSurface>
                </SpringPressable>
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={showHomeUpdateDot ? t('home.meHasUpdateA11y') : t('home.meA11y')}
                  haptic
                  onPress={() => router.push('/me')}
                  containerStyle={styles.circleBtnWrap}
                >
                  <GlassSurface variant="clear" interactive style={styles.circleBtn}>
                    <User size={20} color={COLORS.textPrimary} strokeWidth={2} />
                  </GlassSurface>
                  {showHomeUpdateDot ? (
                    <View
                      pointerEvents="none"
                      style={[styles.updateDot, { backgroundColor: accent.primary }]}
                    />
                  ) : null}
                </SpringPressable>
              </View>
            </View>

            {/* Home Body Overlapping Hero Fade */}
            <View onLayout={handleBodyLayout} style={styles.body}>
              {/* Row 1: Asymmetric Primary (动作复刻) vs Secondary (形象设计) Creation Actions */}
              <View style={styles.heroActionRow}>
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={t('home.actionRemake')}
                  haptic
                  onPress={() => {
                    useWorkbenchStore.getState().prepareRemake();
                    router.push('/remake');
                  }}
                  containerStyle={styles.primaryCardWrap}
                  style={[styles.primaryCard, { backgroundColor: accent.primary }]}
                >
                  <View style={[styles.primaryIconBox, { backgroundColor: accent.onPrimary }]}>
                    <Plus size={18} color={accent.primary} strokeWidth={2.5} />
                  </View>
                  <View style={styles.primaryCardFoot}>
                    <Text
                      style={[styles.primaryCardLabel, { color: accent.onPrimary }]}
                      numberOfLines={1}
                    >
                      {t('home.actionRemake')}
                    </Text>
                    <ChevronRight size={18} color={accent.onPrimary} strokeWidth={2.2} />
                  </View>
                </SpringPressable>

                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={t('home.actionStudio')}
                  haptic
                  onPress={() => {
                    useWorkbenchStore.getState().prepareStudio('fresh');
                    router.push('/identity-studio');
                  }}
                  containerStyle={styles.secondaryCardWrap}
                  style={styles.secondaryCard}
                  pressedStyle={styles.secondaryCardPressed}
                >
                  <View style={styles.secondaryIconBox}>
                    <Sparkles size={17} color={accent.primary} strokeWidth={2} />
                  </View>
                  <Text style={styles.secondaryCardLabel} numberOfLines={1}>
                    {t('home.actionStudio')}
                  </Text>
                </SpringPressable>
              </View>

              {/* Row 2: Unified Recent Works Card (Scrollable Portrait Items + Right-Edge 全部) */}
              {recentWorks.length > 0 ? (
                <View style={styles.recentUnifiedCard}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.recentScroll}
                    contentContainerStyle={styles.recentScrollContent}
                  >
                    {(() => {
                      let autoplayCount = 0;
                      return recentWorks.map((item) => {
                        const media = resolveWorkCardMedia(item);
                        const preferFirstFrame = shouldPreferVideoFirstFramePreview(item);
                        const thumbCacheKey = resolveVideoThumbnailCacheKey(item);
                        const remoteVideoUri = resolveRemoteTaskVideoUri(item);
                        const cardMeasuredRatio =
                          getRatio(thumbCacheKey ?? media.videoPreviewUri) ??
                          (preferFirstFrame ? null : getRatio(media.posterSource));
                        const ratio = resolveTaskMediaAspectRatio(item, cardMeasuredRatio);
                        const isLandscape = classifyMediaOrientation(ratio) === 'landscape';
                        const wideWidth = isLandscape
                          ? Math.min(164, Math.round(92 * clampWideCardAspectRatio(ratio)))
                          : undefined;
                        const hasChildMultiviewRunning = runningMultiviewParentIds.has(item.task_id);
                        const isRunning =
                          isTaskPendingCompletion(item) ||
                          (item.status === 'succeeded' &&
                            item.multiview_status === 'running' &&
                            !hasChildMultiviewRunning);

                        if (isRunning) {
                          const statusLabel = isTaskPendingCompletion(item)
                            ? formatActiveTaskStatusLabel(item, { compact: true, locale })
                            : t('home.stylingStatus');
                          return (
                            <Pressable
                              key={item.task_id}
                              accessibilityRole="button"
                              accessibilityLabel={t('home.activeTaskA11y', {
                                title: localizeTaskTitle(item.title, locale),
                                status: statusLabel,
                              })}
                              accessibilityState={{ busy: true }}
                              onPress={() => {
                                useWorkbenchStore.getState().setWorksFilter('all');
                                router.push('/works');
                              }}
                              style={({ pressed }) => [
                                styles.recentCard,
                                { borderColor: accent.border },
                                wideWidth !== undefined && { width: wideWidth },
                                pressed && styles.pressed,
                              ]}
                            >
                              {media.posterSource !== null ? (
                                <AmbientMediaImage
                                  source={media.posterSource}
                                  fit={isLandscape ? 'ambient-contain' : 'cover'}
                                  contentPosition={isLandscape ? 'center' : 'top'}
                                  blurRadius={10}
                                  opacity={0.34}
                                  loadingPlaceholder="none"
                                  onLoad={onImageLoad(media.posterSource)}
                                />
                              ) : null}
                              <View pointerEvents="none" style={styles.recentRunningOverlay}>
                                <ActivityIndicator size="small" color={accent.primary} />
                              </View>
                            </Pressable>
                          );
                        }

                        const shouldAutoplay =
                          !reduceMotion &&
                          Boolean(media.videoPreviewUri) &&
                          autoplayCount < MAX_HOME_AUTOPLAY_CARDS;
                        if (shouldAutoplay) autoplayCount += 1;
                        const previewMode = shouldAutoplay ? 'autoplay' : 'thumbnail';
                        const effectivePosterSource = preferFirstFrame ? null : media.posterSource;
                        const useContain =
                          isLandscape ||
                          shouldContainTaskImage(item, {
                            measuredRatio: cardMeasuredRatio,
                          });
                        const isJustCompleted = Boolean(recentlyCompletedTaskIds[item.task_id]);
                        const transitionPlaceholder =
                          localVideoMetaByTaskId[item.task_id]?.cover ?? media.posterSource ?? null;

                        return (
                          <Pressable
                            key={item.task_id}
                            accessibilityRole="button"
                            accessibilityLabel={
                              isJustCompleted
                                ? t('home.previewWorkJustDoneA11y', {
                                    title: localizeTaskTitle(item.title, locale),
                                  })
                                : t('home.previewWorkA11y', {
                                    title: localizeTaskTitle(item.title, locale),
                                  })
                            }
                            onPressIn={() => {
                              if (
                                Platform.OS !== 'web' &&
                                media.videoPreviewUri &&
                                !media.videoPreviewUri.startsWith('file://')
                              ) {
                                prebufferWorkVideo({
                                  uri: media.videoPreviewUri,
                                  authToken: token,
                                  cacheKey: thumbCacheKey,
                                  scope: storageScope,
                                  networkMode: getPrefetchNetworkMode(),
                                });
                              }
                            }}
                            onPress={() => {
                              if (isJustCompleted) {
                                useWorkbenchStore.getState().acknowledgeCompletedTask(item.task_id);
                              }
                              setWorkPreviewOpened(true);
                              setPreviewWorkId(item.task_id);
                            }}
                            style={({ pressed }) => [
                              styles.recentCard,
                              isJustCompleted && { borderColor: accent.border, borderWidth: 1.5 },
                              wideWidth !== undefined && { width: wideWidth },
                              pressed && styles.pressed,
                            ]}
                          >
                            {effectivePosterSource !== null ? (
                              <AmbientMediaImage
                                source={effectivePosterSource}
                                fit={useContain ? 'ambient-contain' : 'cover'}
                                contentPosition={useContain ? 'center' : 'top'}
                                blurRadius={12}
                                onLoad={onImageLoad(effectivePosterSource)}
                              />
                            ) : !media.videoPreviewUri ? (
                              <View style={styles.recentPlaceholder}>
                                <Play size={20} color={COLORS.textSecondary} />
                              </View>
                            ) : null}
                            {media.videoPreviewUri ? (
                              <VideoCardPreview
                                key={item.task_id}
                                uri={media.videoPreviewUri}
                                fallbackUri={
                                  remoteVideoUri && remoteVideoUri !== media.videoPreviewUri
                                    ? remoteVideoUri
                                    : null
                                }
                                cacheKey={thumbCacheKey}
                                authToken={token}
                                placeholderSource={transitionPlaceholder}
                                scope={storageScope}
                                priority={isJustCompleted}
                                refreshNonce={thumbRefreshNonce}
                                mode={previewMode}
                                active={
                                  focused &&
                                  isRecentWorksVisible &&
                                  autoplayReady &&
                                  previewWork === null &&
                                  previewTemplate === null &&
                                  previewMode === 'autoplay'
                                }
                                contentFit={useContain ? 'contain' : 'cover'}
                                onCacheInvalidated={() =>
                                  useWorkbenchStore.getState().invalidateWorkMediaCache(item.task_id, 'video')
                                }
                                onMediaDimensions={(w, h) =>
                                  recordDimensions(thumbCacheKey ?? media.videoPreviewUri, w, h)
                                }
                              />
                            ) : null}
                          </Pressable>
                        );
                      });
                    })()}
                  </ScrollView>

                  <View pointerEvents="none" style={styles.recentFadeMask}>
                    <GradientScrim direction="horizontal" stops={RECENT_FADE_STOPS} />
                  </View>

                  {renderAllWorksButton(true)}
                </View>
              ) : (
                <View style={[styles.recentUnifiedCard, styles.recentUnifiedEmpty]}>
                  <View style={styles.recentEmptyBody}>
                    {dataMode === 'live' && !isGuest && !tasksLoadedOnce && syncingTasks ? (
                      <ActivityIndicator size="small" color={COLORS.textSecondary} />
                    ) : dataMode === 'live' && !isGuest && tasksSyncError ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('home.recentSyncRetryA11y')}
                        onPress={() => void useWorkbenchStore.getState().syncLiveTasks({ fresh: true })}
                        style={({ pressed }) => [styles.recentRetryBtn, pressed && styles.pressed]}
                      >
                        <Text
                          style={[styles.recentRetryText, { color: accent.primary }]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                        >
                          {t('home.recentSyncFailed')}
                        </Text>
                      </Pressable>
                    ) : (
                      <Text
                        style={styles.recentEmptyText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {t('home.recentEmpty')}
                      </Text>
                    )}
                  </View>
                  <View style={styles.recentEmptyDivider} />
                  {renderAllWorksButton(false)}
                </View>
              )}

              {/* Row 3: Popular Tools (2x2) */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>{t('home.toolsTitle')}</Text>
                <View style={styles.toolsGrid}>
                  <View style={styles.toolsRow}>
                    <SpringPressable
                      accessibilityRole="button"
                      accessibilityLabel={t('home.toolCharacterDesign')}
                      haptic
                      onPress={() => router.push('/character-design')}
                      containerStyle={styles.toolCardWrap}
                      style={[styles.toolCard, styles.toolCardHighlight]}
                      pressedStyle={styles.toolCardPressed}
                    >
                      <Users size={15} color={accent.primary} strokeWidth={1.9} />
                      <Text
                        style={styles.toolLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {t('home.toolCharacterDesign')}
                      </Text>
                    </SpringPressable>

                    <SpringPressable
                      accessibilityRole="button"
                      accessibilityLabel={t('home.toolIdentities')}
                      haptic
                      onPress={() => router.push('/identities')}
                      containerStyle={styles.toolCardWrap}
                      style={styles.toolCard}
                      pressedStyle={styles.toolCardPressed}
                    >
                      <UserCheck size={15} color={COLORS.textPrimary} strokeWidth={1.9} />
                      <Text
                        style={styles.toolLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {t('home.toolIdentities')}
                      </Text>
                    </SpringPressable>
                  </View>

                  <View style={styles.toolsRow}>
                    <SpringPressable
                      accessibilityRole="button"
                      accessibilityLabel={t('home.toolUpscaleVideo')}
                      haptic
                      onPress={() => {
                        useWorkbenchStore.getState().prepareUpscaleVideo(null);
                        router.push('/upscale-video');
                      }}
                      containerStyle={styles.toolCardWrap}
                      style={styles.toolCard}
                      pressedStyle={styles.toolCardPressed}
                    >
                      <MonitorUp size={15} color={COLORS.textPrimary} strokeWidth={1.9} />
                      <Text
                        style={styles.toolLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {t('home.toolUpscaleVideo')}
                      </Text>
                    </SpringPressable>

                    <SpringPressable
                      accessibilityRole="button"
                      accessibilityLabel={t('home.toolUpscaleImage')}
                      haptic
                      onPress={() => {
                        useWorkbenchStore.getState().prepareUpscaleImage(null);
                        router.push('/upscale-image');
                      }}
                      containerStyle={styles.toolCardWrap}
                      style={styles.toolCard}
                      pressedStyle={styles.toolCardPressed}
                    >
                      <Focus size={15} color={COLORS.textPrimary} strokeWidth={1.9} />
                      <Text
                        style={styles.toolLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {t('home.toolUpscaleImage')}
                      </Text>
                    </SpringPressable>
                  </View>
                </View>
              </View>

              {/* Row 4: Viral Templates Header & Filter */}
              <View onLayout={handleTemplatesSectionLayout} style={styles.section}>
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>{t('home.templatesTitle')}</Text>
                  <SpringPressable
                    accessibilityRole="button"
                    accessibilityLabel={t('home.searchTemplatesA11y')}
                    haptic
                    onPress={() => router.push('/search')}
                    style={styles.sectionSearchBtn}
                    pressedStyle={styles.sectionSearchBtnPressed}
                  >
                    <Search size={18} color={COLORS.textPrimary} strokeWidth={2} />
                  </SpringPressable>
                </View>

                {hasCategoryBar ? (
                  <View
                    onLayout={handleCategoryBarLayout}
                    pointerEvents={isCategoryBarSticky ? 'none' : 'auto'}
                    accessibilityElementsHidden={isCategoryBarSticky}
                    importantForAccessibility={isCategoryBarSticky ? 'no-hide-descendants' : 'auto'}
                    style={[
                      styles.inlineCategoryWrap,
                      isCategoryBarSticky && styles.inlineCategoryHidden,
                    ]}
                  >
                    {renderCategoryTabs('inline')}
                  </View>
                ) : null}

                {showEmptyExplore ? (
                  loadingExplore || (isCategoryStale && !exploreError) || (!exploreLoaded && !exploreError) ? (
                    <View style={styles.templateRow}>
                      <View style={styles.templatePlaceholderCard}>
                        <ActivityIndicator size="small" color={COLORS.textSecondary} />
                      </View>
                      <View style={styles.templatePlaceholderCard} />
                    </View>
                  ) : (
                    <View style={styles.templateStateCard}>
                      <Text style={styles.templateStateText}>
                        {exploreError ? t('home.templatesLoadFailed') : t('home.templatesEmpty')}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={exploreError ? t('home.templatesRetryA11y') : t('home.templatesRefreshA11y')}
                        hitSlop={4}
                        onPress={() => void useWorkbenchStore.getState().loadExploreFeed({ category: activeCategory, refresh: true })}
                        style={({ pressed }) => [styles.templateRetryBtn, pressed && styles.pressed]}
                      >
                        <Text style={styles.templateRetryText}>
                          {exploreError ? t('common.retry') : t('common.refresh')}
                        </Text>
                      </Pressable>
                    </View>
                  )
                ) : null}
              </View>
            </View>
          </View>
        }
        renderItem={renderTemplateRow}
      />

      {isCategoryBarSticky && hasCategoryBar ? (
        <View style={styles.stickyCategoryWrap}>
          <GlassSurface
            variant="chrome"
            style={[styles.stickyCategoryGlass, { paddingTop: stickyTopPadding }]}
          >
            {renderCategoryTabs('sticky')}
          </GlassSurface>
        </View>
      ) : null}

      {showBackToTop || backToTopMounted ? (
        <Animated.View
          pointerEvents={showBackToTop ? 'box-none' : 'none'}
          accessibilityElementsHidden={!showBackToTop}
          importantForAccessibility={showBackToTop ? 'auto' : 'no-hide-descendants'}
          style={[
            styles.backToTopWrap,
            {
              bottom: Math.max(insets.bottom + 16, 24),
              opacity: backToTopOpacity,
              transform: [{ translateY: backToTopTranslateY }, { scale: backToTopScale }],
            },
          ]}
        >
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('home.scrollToTopA11y')}
            hitSlop={6}
            haptic
            disabled={!showBackToTop}
            onPress={handleScrollToTop}
          >
            <GlassSurface
              variant="floating"
              allowLiquidGlass={false}
              style={styles.backToTopBtn}
            >
              <ArrowUp size={20} color={COLORS.textPrimary} strokeWidth={2.2} />
            </GlassSurface>
          </SpringPressable>
        </Animated.View>
      ) : null}

      {/* Work Preview Sheet */}
      {workPreviewOpened || previewWork !== null ? (
        <WorkPreviewModal
          task={previewWork}
          tasks={recentWorks}
          onSelectTask={(nextId) => {
            useWorkbenchStore.getState().acknowledgeCompletedTask(nextId);
            setPreviewWorkId(nextId);
          }}
          onClose={() => setPreviewWorkId(null)}
          navigateToWorksOnSubmit
        />
      ) : null}

      {templatePreviewOpened || previewTemplate !== null ? (
        <TemplateVideoPreviewModal
          template={previewTemplate}
          templates={previewSessionTemplates ?? filteredTemplates}
          active={focused}
          onClose={handleCloseTemplatePreview}
          onRemake={handleTemplateRemake}
          onDismiss={flushPendingRemake}
          onTemplateOpen={handleTemplateOpen}
          onPreviewOutcome={handlePreviewOutcome}
          onDislikeTemplate={handleDislikeTemplate}
          favoriteTemplateIds={favoriteTemplateIds}
          onToggleFavorite={handleToggleFavoriteTemplate}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  scroll: {
    flex: 1,
  },
  hero: {
    height: HERO_BASE_HEIGHT,
    width: '100%',
    overflow: 'hidden',
    backgroundColor: COLORS.bgApp,
  },
  navbar: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  navActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  circleBtnWrap: {
    position: 'relative',
  },
  circleBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 8,
    height: 8,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
    borderColor: COLORS.bgApp,
  },
  body: {
    marginTop: -HERO_BODY_OVERLAP,
    paddingHorizontal: SPACING.lg,
    gap: SPACING.xl,
  },
  heroActionRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  primaryCardWrap: {
    flex: 1.55,
  },
  primaryCard: {
    ...SQUIRCLE,
    minHeight: 108,
    paddingVertical: 15,
    paddingHorizontal: 16,
    borderRadius: RADII.media,
    justifyContent: 'space-between',
  },
  primaryIconBox: {
    ...SQUIRCLE,
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  primaryCardLabel: {
    ...TYPOGRAPHY.titleHero,
    fontSize: 19,
    lineHeight: 24,
    flexShrink: 1,
  },
  secondaryCardWrap: {
    flex: 1,
  },
  secondaryCard: {
    ...SQUIRCLE,
    minHeight: 108,
    paddingVertical: 15,
    paddingHorizontal: 16,
    borderRadius: RADII.media,
    backgroundColor: COLORS.surfaceSoft,
    justifyContent: 'space-between',
  },
  secondaryCardPressed: {
    backgroundColor: COLORS.surfaceElevated,
  },
  secondaryIconBox: {
    ...SQUIRCLE,
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryCardLabel: {
    ...TYPOGRAPHY.cardTitle,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  recentUnifiedCard: {
    ...SQUIRCLE,
    height: 104,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    overflow: 'hidden',
    position: 'relative',
  },
  recentUnifiedEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recentScroll: {
    flex: 1,
  },
  recentScrollContent: {
    paddingLeft: 6,
    paddingRight: 58,
    paddingVertical: 6,
    gap: 7,
    alignItems: 'center',
  },
  recentCard: {
    ...SQUIRCLE,
    width: 62,
    height: 92,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  recentRunningOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 2,
    backgroundColor: COLORS.glassBar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentFadeMask: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 72,
  },
  recentAllZone: {
    width: 48,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  recentAllZoneDocked: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
  },
  recentAllZonePressed: {
    backgroundColor: COLORS.surfaceHistory,
  },
  recentAllChars: {
    alignItems: 'center',
  },
  recentAllText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 15,
    color: COLORS.textPrimary,
  },
  recentAllIconCircle: {
    width: 19,
    height: 19,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentEmptyBody: {
    flex: 1,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentEmptyDivider: {
    width: StyleSheet.hairlineWidth,
    height: '56%',
    backgroundColor: COLORS.borderLight,
  },
  recentEmptyText: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  recentRetryBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recentRetryText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  section: {
    gap: SPACING.md,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TOUCH_TARGET_MIN,
  },
  sectionSearchBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionSearchBtnPressed: {
    backgroundColor: COLORS.surfaceElevated,
  },
  sectionTitle: {
    ...TYPOGRAPHY.titleSection,
    color: COLORS.textPrimary,
  },
  toolsGrid: {
    gap: SPACING.sm,
  },
  toolsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  toolCardWrap: {
    flex: 1,
  },
  toolCard: {
    ...SQUIRCLE,
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  toolCardHighlight: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  toolCardPressed: {
    backgroundColor: COLORS.surfaceElevated,
  },
  toolLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  inlineCategoryWrap: {
    marginHorizontal: -SPACING.lg,
  },
  inlineCategoryHidden: {
    opacity: 0,
  },
  stickyCategoryWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    elevation: 12,
  },
  stickyCategoryGlass: {
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.borderLight,
  },
  backToTopWrap: {
    position: 'absolute',
    right: SPACING.lg,
    zIndex: 20,
    elevation: 12,
  },
  backToTopBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    gap: 6,
  },
  categoryPill: {
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryPillInner: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  templateRowWrap: {
    paddingHorizontal: 16,
  },
  templateRowFirst: {
    marginTop: 10,
  },
  templateRowNext: {
    marginTop: 12,
  },
  templateRow: {
    flexDirection: 'row',
    gap: 10,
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
  templateStateCard: {
    ...SQUIRCLE,
    padding: 20,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  templateStateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  templateRetryBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 18,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateRetryText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
