import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import {
  ChevronRight,
  Focus,
  Gem,
  MonitorUp,
  Play,
  Plus,
  Rotate3d,
  Sparkles,
  User,
  UserCheck,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { TemplateVideoPreviewModal } from '@/components/ui/TemplateVideoPreviewModal';
import { VideoCardPreview } from '@/components/ui/VideoCardPreview';
import { WorkPreviewModal } from '@/components/ui/WorkPreviewModal';
import { useActiveTasksPolling } from '@/components/ui/useActiveTasksPolling';
import { useMeasuredMediaRatios } from '@/components/ui/useMeasuredMediaRatios';
import {
  buildTemplateRefVideo,
  chunkTemplateRows,
  extractExploreCategories,
  filterTemplatesByCategory,
  shouldAutoLoadExplore,
} from '@/domain/influencer/explore-adapter';
import { shouldShowHomeUpdateBadge } from '@/domain/influencer/app-update';
import {
  HERO_BASE_HEIGHT,
  HERO_BODY_OVERLAP,
  resolveHeroContentPosition,
  resolveHeroHeight,
} from '@/domain/influencer/hero-framing';
import {
  hasActiveGatewayTasks,
  isActiveTaskStatus,
  selectHomeRecentWorks,
} from '@/domain/influencer/live-adapters';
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
import { useAppUpdateStore } from '@/stores/app-update-store';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

const HERO_POSTER_FRAMING = { width: 1080, height: 1440 } as const;
const MAX_HOME_AUTOPLAY_CARDS = 4;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const focused = useIsFocused();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const token = useAuthStore((s) => s.token);
  const showToast = useToastStore((s) => s.show);
  const updateEvaluation = useAppUpdateStore((s) => s.evaluation);
  const dismissedReleaseKey = useAppUpdateStore((s) => s.dismissedReleaseKey);
  const showHomeUpdateDot = shouldShowHomeUpdateBadge(updateEvaluation, dismissedReleaseKey);

  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const prepareUpscaleVideo = useWorkbenchStore((s) => s.prepareUpscaleVideo);
  const prepareUpscaleImage = useWorkbenchStore((s) => s.prepareUpscaleImage);
  const works = useWorkbenchStore((s) => s.works);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const tasksLoadedOnce = useWorkbenchStore((s) => s.tasksLoadedOnce);
  const tasksSyncError = useWorkbenchStore((s) => s.tasksSyncError);
  const pendingMultiviewTaskIds = useWorkbenchStore((s) => s.pendingMultiviewTaskIds);
  const setWorksFilter = useWorkbenchStore((s) => s.setWorksFilter);
  const syncLiveTasks = useWorkbenchStore((s) => s.syncLiveTasks);
  const invalidateWorkMediaCache = useWorkbenchStore((s) => s.invalidateWorkMediaCache);
  const liveExploreTemplates = useWorkbenchStore((s) => s.liveExploreTemplates);
  const loadingExplore = useWorkbenchStore((s) => s.loadingExplore);
  const exploreLoaded = useWorkbenchStore((s) => s.exploreLoaded);
  const exploreError = useWorkbenchStore((s) => s.exploreError);
  const loadLiveExplore = useWorkbenchStore((s) => s.loadLiveExplore);

  const recentWorks = selectHomeRecentWorks(works, 8);
  const hasActiveTasks =
    hasActiveGatewayTasks(works) || Object.keys(pendingMultiviewTaskIds).length > 0;
  const { getRatio, recordDimensions, onImageLoad } = useMeasuredMediaRatios();

  const [previewWorkId, setPreviewWorkId] = useState<string | null>(null);
  const previewWork = previewWorkId
    ? works.find((w) => w.task_id === previewWorkId) ?? null
    : null;
  const [previewTemplate, setPreviewTemplate] = useState<HeroTemplateItem | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [reduceMotion, setReduceMotion] = useState(false);

  const [scaleAnim] = useState(() => new Animated.Value(1));
  const [txAnim] = useState(() => new Animated.Value(0));

  const pendingRemakeRef = useRef<HeroTemplateItem | null>(null);
  const pendingNavTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useActiveTasksPolling({
    enabled: focused && dataMode === 'live' && !isGuest,
    hasActiveTasks,
    onSync: syncLiveTasks,
  });

  useEffect(() => {
    if (
      shouldAutoLoadExplore({
        focused,
        dataMode,
        exploreLoaded,
        loadingExplore,
        exploreError,
        templateCount: liveExploreTemplates.length,
      })
    ) {
      void loadLiveExplore();
    }
  }, [
    focused,
    dataMode,
    exploreLoaded,
    loadingExplore,
    exploreError,
    liveExploreTemplates.length,
    loadLiveExplore,
  ]);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    return () => {
      if (pendingNavTimerRef.current) {
        clearTimeout(pendingNavTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!focused || previewWork || previewTemplate || reduceMotion) {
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
  }, [focused, previewWork, previewTemplate, reduceMotion, scaleAnim, txAnim]);

  const templateItems = dataMode === 'live' ? liveExploreTemplates : VIDEO_REF_TEMPLATES;
  const categories = useMemo(() => extractExploreCategories(templateItems), [templateItems]);
  const activeCategory = categories.some((c) => c.id === selectedCategory) ? selectedCategory : 'all';
  const filteredTemplates = useMemo(
    () => filterTemplatesByCategory(templateItems, activeCategory),
    [templateItems, activeCategory],
  );
  const templateRows = useMemo(() => chunkTemplateRows(filteredTemplates, 2), [filteredTemplates]);

  const flushPendingRemake = useCallback(() => {
    if (pendingNavTimerRef.current) {
      clearTimeout(pendingNavTimerRef.current);
      pendingNavTimerRef.current = null;
    }
    const target = pendingRemakeRef.current;
    if (!target) return;
    pendingRemakeRef.current = null;

    const video = buildTemplateRefVideo(target, dataMode);
    if (!video) {
      prepareRemake();
      showToast('Live 模式请在动作复刻中选取真实参考视频', 'info');
      router.push('/remake');
      return;
    }

    prepareRemake({ video });
    router.push('/remake');
  }, [dataMode, prepareRemake, router, showToast]);

  const handleTemplateRemake = (tpl: HeroTemplateItem) => {
    pendingRemakeRef.current = tpl;
    setPreviewTemplate(null);
    if (pendingNavTimerRef.current) {
      clearTimeout(pendingNavTimerRef.current);
    }
    pendingNavTimerRef.current = setTimeout(flushPendingRemake, Platform.OS === 'ios' ? 360 : 60);
  };

  const heroHeight = resolveHeroHeight(insets.top, windowHeight);
  const heroContentPosition = resolveHeroContentPosition(HERO_POSTER_FRAMING);

  const renderAllWorksButton = (docked: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="全部作品"
      onPress={() => router.push('/works')}
      style={({ pressed }) => [
        styles.recentAllZone,
        docked && styles.recentAllZoneDocked,
        pressed && styles.recentAllZonePressed,
      ]}
    >
      <View style={styles.recentAllChars}>
        <Text style={styles.recentAllText}>全</Text>
        <Text style={styles.recentAllText}>部</Text>
      </View>
      <View style={styles.recentAllIconCircle}>
        <ChevronRight size={12} color={COLORS.textPrimary} strokeWidth={2.2} />
      </View>
    </Pressable>
  );

  const showEmptyExplore = dataMode === 'live' && templateItems.length === 0;

  return (
    <View style={styles.root}>
      <FlatList<HeroTemplateItem[]>
        style={styles.scroll}
        data={showEmptyExplore ? [] : templateRows}
        keyExtractor={(row, idx) => row.map((item) => item.id).join('_') || `row_${idx}`}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 20, 28) }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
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
                />
              </Animated.View>

              <GradientScrim
                stops={[
                  { offset: '0%', color: '#09090B', opacity: 0.54 },
                  { offset: '26%', color: '#09090B', opacity: 0 },
                  { offset: '62%', color: '#09090B', opacity: 0 },
                  { offset: '84%', color: '#09090B', opacity: 0.72 },
                  { offset: '100%', color: '#09090B', opacity: 1 },
                ]}
              />
            </View>

            {/* Top Navbar Floating over Hero */}
            <View
              pointerEvents="box-none"
              style={[styles.navbar, { top: Math.max(insets.top + 6, 14) }]}
            >
              <View style={styles.navActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="充值星钻"
                  onPress={() => router.push('/recharge')}
                  style={({ pressed }) => [styles.circleBtn, styles.diamondBtn, pressed && styles.pressed]}
                >
                  <Gem size={20} color={COLORS.brandRose} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showHomeUpdateDot ? '我的，有新版本' : '我的'}
                  onPress={() => router.push('/me')}
                  style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]}
                >
                  <User size={20} color={COLORS.textPrimary} />
                  {showHomeUpdateDot ? <View pointerEvents="none" style={styles.updateDot} /> : null}
                </Pressable>
              </View>
            </View>

            {/* Home Body Overlapping Hero Fade */}
            <View style={styles.body}>
              {/* Row 1: Asymmetric Primary (动作复刻) vs Secondary (形象设计) Creation Actions */}
              <View style={styles.heroActionRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="动作复刻"
                  onPress={() => {
                    prepareRemake();
                    router.push('/remake');
                  }}
                  style={({ pressed }) => [styles.primaryCard, pressed && styles.primaryCardPressed]}
                >
                  <View style={styles.primaryIconBox}>
                    <Plus size={18} color={COLORS.surfaceInk} strokeWidth={2.4} />
                  </View>
                  <View style={styles.primaryCardFoot}>
                    <Text style={styles.primaryCardLabel} numberOfLines={1}>
                      动作复刻
                    </Text>
                    <ChevronRight size={17} color={COLORS.textOnInkMuted} strokeWidth={2.1} />
                  </View>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="形象设计"
                  onPress={() => {
                    prepareStudio('fresh');
                    router.push('/identity-studio');
                  }}
                  style={({ pressed }) => [styles.secondaryCard, pressed && styles.secondaryCardPressed]}
                >
                  <View style={styles.secondaryIconBox}>
                    <Sparkles size={17} color={COLORS.textPrimary} strokeWidth={2} />
                  </View>
                  <Text style={styles.secondaryCardLabel} numberOfLines={1}>
                    形象设计
                  </Text>
                </Pressable>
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
                        const hasChildMultiviewRunning = works.some(
                          (w) =>
                            w.kind === 'multiview' &&
                            w.parent_task_id === item.task_id &&
                            isActiveTaskStatus(w.status),
                        );
                        const isRunning =
                          isActiveTaskStatus(item.status) ||
                          (item.status === 'succeeded' &&
                            item.multiview_status === 'running' &&
                            !hasChildMultiviewRunning);

                        if (isRunning) {
                          const statusLabel = isActiveTaskStatus(item.status)
                            ? formatActiveTaskStatusLabel(item, { compact: true })
                            : '定妆中';
                          return (
                            <Pressable
                              key={item.task_id}
                              accessibilityRole="button"
                              accessibilityLabel={`查看进行中任务 ${item.title} ${statusLabel}`}
                              accessibilityState={{ busy: true }}
                              onPress={() => {
                                setWorksFilter('all');
                                router.push('/works');
                              }}
                              style={({ pressed }) => [
                                styles.recentCard,
                                styles.recentRunningCard,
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
                                <ActivityIndicator size="small" color={COLORS.brandRose} />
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

                        return (
                          <Pressable
                            key={item.task_id}
                            accessibilityRole="button"
                            accessibilityLabel={`预览作品 ${item.title}`}
                            onPress={() => setPreviewWorkId(item.task_id)}
                            style={({ pressed }) => [
                              styles.recentCard,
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
                            ) : (
                              <View style={styles.recentPlaceholder}>
                                <Play size={20} color={COLORS.textSecondary} />
                              </View>
                            )}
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
                                mode={previewMode}
                                active={
                                  focused &&
                                  previewWork === null &&
                                  previewTemplate === null &&
                                  previewMode === 'autoplay'
                                }
                                contentFit={useContain ? 'contain' : 'cover'}
                                onCacheInvalidated={() =>
                                  invalidateWorkMediaCache(item.task_id, 'video')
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
                    <GradientScrim
                      direction="horizontal"
                      stops={[
                        { offset: '0%', color: COLORS.surfaceSoft, opacity: 0 },
                        { offset: '28%', color: COLORS.surfaceSoft, opacity: 0.85 },
                        { offset: '34%', color: COLORS.surfaceSoft, opacity: 1 },
                        { offset: '100%', color: COLORS.surfaceSoft, opacity: 1 },
                      ]}
                    />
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
                        accessibilityLabel="重试同步近期作品"
                        onPress={() => void syncLiveTasks({ fresh: true })}
                        style={({ pressed }) => [styles.recentRetryBtn, pressed && styles.pressed]}
                      >
                        <Text
                          style={styles.recentRetryText}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                        >
                          同步失败，点此重试
                        </Text>
                      </Pressable>
                    ) : (
                      <Text
                        style={styles.recentEmptyText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        暂无近期作品，开始创作吧
                      </Text>
                    )}
                  </View>
                  <View style={styles.recentEmptyDivider} />
                  {renderAllWorksButton(false)}
                </View>
              )}

              {/* Row 3: Popular Tools */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>热门工具</Text>
                <View style={styles.toolsGrid}>
                  <View style={styles.toolsRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="我的形象"
                      onPress={() => router.push('/identities')}
                      style={({ pressed }) => [styles.toolCard, pressed && styles.toolCardPressed]}
                    >
                      <UserCheck size={16} color={COLORS.textPrimary} strokeWidth={1.9} />
                      <Text
                        style={styles.toolLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        我的形象
                      </Text>
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="多视角建模"
                      onPress={() => {
                        prepareStudio('fresh');
                        router.push('/multiview-modeling');
                      }}
                      style={({ pressed }) => [styles.toolCard, pressed && styles.toolCardPressed]}
                    >
                      <Rotate3d size={16} color={COLORS.textPrimary} strokeWidth={1.9} />
                      <Text
                        style={styles.toolLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        多视角建模
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.toolsRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="超清视频"
                      onPress={() => {
                        prepareUpscaleVideo(null);
                        router.push('/upscale-video');
                      }}
                      style={({ pressed }) => [styles.toolCard, pressed && styles.toolCardPressed]}
                    >
                      <MonitorUp size={16} color={COLORS.textPrimary} strokeWidth={1.9} />
                      <Text
                        style={styles.toolLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        超清视频
                      </Text>
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="超清图片"
                      onPress={() => {
                        prepareUpscaleImage(null);
                        router.push('/upscale-image');
                      }}
                      style={({ pressed }) => [styles.toolCard, pressed && styles.toolCardPressed]}
                    >
                      <Focus size={16} color={COLORS.textPrimary} strokeWidth={1.9} />
                      <Text
                        style={styles.toolLabel}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        超清图片
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              {/* Row 4: Viral Templates Header & Filter */}
              <View style={styles.section}>
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>爆款模板</Text>
                </View>

                {categories.length > 1 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.categoryBar}
                  >
                    {categories.map((cat) => {
                      const active = cat.id === activeCategory;
                      return (
                        <Pressable
                          key={cat.id}
                          accessibilityRole="tab"
                          accessibilityState={{ selected: active }}
                          accessibilityLabel={`分类 ${cat.label}`}
                          hitSlop={{ top: 6, bottom: 6 }}
                          onPress={() => {
                            void Haptics.selectionAsync().catch(() => undefined);
                            setSelectedCategory(cat.id);
                          }}
                          style={({ pressed }) => [
                            styles.categoryPill,
                            active && styles.categoryPillActive,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text style={[styles.categoryText, active && styles.categoryTextActive]}>
                            {cat.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : null}

                {showEmptyExplore ? (
                  loadingExplore || (!exploreLoaded && !exploreError) ? (
                    <View style={styles.templateRow}>
                      <View style={styles.templatePlaceholderCard}>
                        <ActivityIndicator size="small" color={COLORS.textSecondary} />
                      </View>
                      <View style={styles.templatePlaceholderCard} />
                    </View>
                  ) : (
                    <View style={styles.templateStateCard}>
                      <Text style={styles.templateStateText}>
                        {exploreError ? '爆款模板加载失败' : '暂无可用爆款模板'}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={exploreError ? '重试加载爆款模板' : '刷新爆款模板'}
                        hitSlop={4}
                        onPress={() => void loadLiveExplore()}
                        style={({ pressed }) => [styles.templateRetryBtn, pressed && styles.pressed]}
                      >
                        <Text style={styles.templateRetryText}>
                          {exploreError ? '重试' : '刷新'}
                        </Text>
                      </Pressable>
                    </View>
                  )
                ) : null}
              </View>
            </View>
          </View>
        }
        renderItem={({ item: row, index }) => (
          <View
            style={[
              styles.templateRowWrap,
              index === 0 ? styles.templateRowFirst : styles.templateRowNext,
            ]}
          >
            <View style={styles.templateRow}>
              {row.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`播放爆款模板 ${item.title}`}
                  onPress={() => setPreviewTemplate(item)}
                  style={({ pressed }) => [
                    styles.templateCard,
                    pressed && styles.templateCardPressed,
                  ]}
                >
                  <Image
                    source={item.coverAsset}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    contentPosition="top"
                  />
                  <View pointerEvents="none" style={styles.templatePlayBadge}>
                    <Play
                      size={12}
                      color="#FFFFFF"
                      fill="#FFFFFF"
                      style={styles.templatePlayIconOffset}
                    />
                  </View>
                  <GradientScrim
                    stops={[
                      { offset: '55%', color: '#09090B', opacity: 0 },
                      { offset: '100%', color: '#09090B', opacity: 0.82 },
                    ]}
                  />
                  <Text style={styles.templateTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                </Pressable>
              ))}
              {row.length === 1 ? <View style={styles.templateGridSpacer} /> : null}
            </View>
          </View>
        )}
      />

      {/* Work Preview Sheet */}
      <WorkPreviewModal
        task={previewWork}
        onClose={() => setPreviewWorkId(null)}
        navigateToWorksOnSubmit
      />

      <TemplateVideoPreviewModal
        template={previewTemplate}
        templates={filteredTemplates}
        active={focused}
        onClose={() => setPreviewTemplate(null)}
        onRemake={handleTemplateRemake}
        onDismiss={flushPendingRemake}
      />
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
  circleBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(14, 14, 16, 0.64)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  diamondBtn: {
    backgroundColor: 'rgba(14, 14, 16, 0.72)',
    borderColor: COLORS.brandRoseBorder,
  },
  updateDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brandRose,
    borderWidth: 1.5,
    borderColor: COLORS.bgApp,
  },
  body: {
    marginTop: -HERO_BODY_OVERLAP,
    paddingHorizontal: 16,
    gap: 14,
  },
  heroActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryCard: {
    flex: 1.55,
    minHeight: 104,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: RADII.media,
    backgroundColor: COLORS.surfaceInk,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 6,
  },
  primaryCardPressed: {
    backgroundColor: COLORS.surfaceInkHover,
    transform: [{ scale: 0.97 }],
  },
  primaryIconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.track,
    backgroundColor: COLORS.textOnInk,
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
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.2,
    color: COLORS.textOnInk,
    flexShrink: 1,
  },
  secondaryCard: {
    flex: 1,
    minHeight: 104,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: RADII.media,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    justifyContent: 'space-between',
  },
  secondaryCardPressed: {
    backgroundColor: COLORS.surfaceHistory,
    borderColor: COLORS.glassBorder,
    transform: [{ scale: 0.97 }],
  },
  secondaryIconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.track,
    backgroundColor: COLORS.surfaceTile,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryCardLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  recentUnifiedCard: {
    height: 104,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.surfaceTileBorder,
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
    width: 62,
    height: 92,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  recentRunningCard: {
    borderColor: COLORS.brandRoseBorder,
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
    color: COLORS.brandRose,
    textAlign: 'center',
  },
  section: {
    gap: 8,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 28,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  toolsGrid: {
    gap: 8,
  },
  toolsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  toolCard: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceTile,
    borderWidth: 1,
    borderColor: COLORS.surfaceTileBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  toolCardPressed: {
    backgroundColor: COLORS.surfaceSoft,
    borderColor: COLORS.borderStrong,
    transform: [{ scale: 0.97 }],
  },
  toolLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  categoryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  categoryPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 16,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryPillActive: {
    backgroundColor: COLORS.surfaceInk,
    borderColor: 'transparent',
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  categoryTextActive: {
    color: COLORS.textOnInk,
    fontWeight: '600',
  },
  templateRowWrap: {
    paddingHorizontal: 16,
  },
  templateRowFirst: {
    marginTop: 8,
  },
  templateRowNext: {
    marginTop: 10,
  },
  templateRow: {
    flexDirection: 'row',
    gap: 10,
  },
  templateCard: {
    flex: 1,
    aspectRatio: 2 / 3,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
  },
  templateCardPressed: {
    transform: [{ scale: 0.97 }],
  },
  templatePlayBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 3,
    width: 28,
    height: 28,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.52)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templatePlayIconOffset: {
    marginLeft: 1.5,
  },
  templateTitle: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    zIndex: 3,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  templateGridSpacer: {
    flex: 1,
  },
  templatePlaceholderCard: {
    flex: 1,
    aspectRatio: 2 / 3,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateStateCard: {
    padding: 20,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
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
