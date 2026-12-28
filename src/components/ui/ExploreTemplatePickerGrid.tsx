import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Check, Film } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import {
  chunkTemplateRows,
  extractHomeFeedCategories,
  filterTemplatesByCategory,
  formatTemplateDurationSec,
  getExploreCategoryLabel,
  isLiveExploreCategoryStale,
  resolveVisibleLiveExploreTemplates,
  shouldAutoLoadExplore,
} from '@/domain/influencer/explore-adapter';
import {
  FAVORITE_TEMPLATE_FEED_CATEGORY_ID,
  resolveFavoriteCatalogTemplates,
} from '@/domain/influencer/template-favorites';
import { rankTemplatesLocallyByPreferences } from '@/domain/influencer/user-preferences';
import {
  VIDEO_REF_TEMPLATES,
  type HeroTemplateItem,
} from '@/services/api/starmiro-catalog';
import { localizeTemplateTitle } from '@/domain/influencer/mock-catalog-en';
import { useLocale, useT } from '@/i18n';
import { useAuthStore } from '@/stores/auth-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface ExploreTemplatePickerGridProps {
  active: boolean;
  selectedTemplateId: string | null;
  onSelectTemplate: (template: HeroTemplateItem | null) => void;
}

const TEMPLATE_SCRIM_STOPS = [
  { offset: '0%', color: COLORS.mediaScrim, opacity: 0 },
  { offset: '100%', color: COLORS.mediaScrim, opacity: 0.84 },
];

export function ExploreTemplatePickerGrid({
  active,
  selectedTemplateId,
  onSelectTemplate,
}: ExploreTemplatePickerGridProps) {
  const accent = useThemeAccent();
  const locale = useLocale();
  const t = useT();
  const dataMode = useAuthStore((s) => s.dataMode);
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
  const dislikedTemplateIds = useWorkbenchStore((s) => s.dislikedTemplateIds);
  const favoriteTemplates = useWorkbenchStore((s) => s.favoriteTemplates);
  const sessionSignals = useWorkbenchStore((s) => s.sessionSignals);
  const userPreferences = useWorkbenchStore((s) => s.userPreferences);
  const setExploreCategory = useWorkbenchStore((s) => s.setExploreCategory);
  const loadExploreFeed = useWorkbenchStore((s) => s.loadExploreFeed);

  const [manualRefreshingTemplates, setManualRefreshingTemplates] = useState(false);
  const templateListRef = useRef<FlatList<HeroTemplateItem[]> | null>(null);

  const catalogTemplates = dataMode === 'live' ? liveExploreTemplates : VIDEO_REF_TEMPLATES;
  const shouldLocalRank = dataMode === 'mock' || exploreFeedMode === 'fallback_popular';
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
      active &&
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
    active,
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

  useEffect(() => {
    if (
      selectedTemplateId !== null &&
      !loadingExplore &&
      !isTemplateCategoryStale &&
      !filteredTemplates.some((item) => item.id === selectedTemplateId)
    ) {
      onSelectTemplate(null);
    }
  }, [filteredTemplates, isTemplateCategoryStale, loadingExplore, onSelectTemplate, selectedTemplateId]);

  const handleSelectTemplateCategory = (categoryId: string) => {
    templateListRef.current?.scrollToOffset({ offset: 0, animated: false });
    onSelectTemplate(null);
    setExploreCategory(categoryId);
    if (dataMode === 'live' && categoryId !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID) {
      void loadExploreFeed({ category: categoryId, refresh: true });
    }
  };

  const handleRefreshTemplates = async () => {
    if (dataMode !== 'live') return;
    setManualRefreshingTemplates(true);
    try {
      await loadExploreFeed({ category: activeTemplateCategory, refresh: true });
    } finally {
      setManualRefreshingTemplates(false);
    }
  };

  const handleLoadMoreTemplates = () => {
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
  };

  const showEmptyTemplates =
    dataMode === 'live' &&
    activeTemplateCategory !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID &&
    baseTemplates.length === 0;

  return (
    <View style={styles.templateRoot}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.templateTabScroll}
        contentContainerStyle={styles.templateTabBarContent}
        accessibilityRole="tablist"
      >
        {templateCategories.map((cat) => {
          const isSelected = cat.id === activeTemplateCategory;
          const catLabel = locale === 'en' ? getExploreCategoryLabel(cat.id, 'en') : cat.label;
          return (
            <Pressable
              key={cat.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={t('home.categoryA11y', { label: catLabel })}
              onPress={() => {
                if (cat.id === activeTemplateCategory) return;
                void Haptics.selectionAsync().catch(() => undefined);
                handleSelectTemplateCategory(cat.id);
              }}
              style={({ pressed }) => [styles.templateTabBtn, pressed && styles.pressed]}
            >
              <Text
                style={[styles.templateTabText, isSelected && styles.templateTabTextActive]}
                numberOfLines={1}
              >
                {catLabel}
              </Text>
              {isSelected ? (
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

      <View style={styles.templateGridWrap}>
        {showEmptyTemplates ? (
          loadingExplore ||
          (isTemplateCategoryStale && !exploreError) ||
          (!exploreLoaded && !exploreError) ? (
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
            <View style={styles.templateStateBox}>
              <Film size={26} color={COLORS.textMuted} />
              <Text style={styles.templateStateText}>
                {exploreError ? t('picker.failed') : t('picker.empty')}
              </Text>
              <InkButton
                label={exploreError ? t('common.retry') : t('common.refresh')}
                variant="secondary"
                onPress={() =>
                  void loadExploreFeed({ category: activeTemplateCategory, refresh: true })
                }
                style={styles.templateStateBtn}
              />
            </View>
          )
        ) : filteredTemplates.length === 0 ? (
          <View style={styles.templateStateBox}>
            <Film size={26} color={COLORS.textMuted} />
            <Text style={styles.templateStateText}>{t('picker.categoryEmpty')}</Text>
            <InkButton
              label={t('picker.backRecommended')}
              variant="secondary"
              onPress={() => handleSelectTemplateCategory('recommended')}
              style={styles.templateStateBtn}
            />
          </View>
        ) : (
          <FlatList<HeroTemplateItem[]>
            ref={templateListRef}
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
              <View style={[styles.templateRow, index > 0 && styles.templateRowNext]}>
                {row.map((item) => {
                  const selected = item.id === selectedTemplateId;
                  const durationLabel = formatTemplateDurationSec(item.duration);
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={
                        durationLabel
                          ? t('picker.selectTemplateDurA11y', {
                              title: localizeTemplateTitle(item.id, item.title, locale),
                              duration: durationLabel,
                            })
                          : t('picker.selectTemplateA11y', {
                              title: localizeTemplateTitle(item.id, item.title, locale),
                            })
                      }
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => undefined);
                        onSelectTemplate(selected ? null : item);
                      }}
                      style={({ pressed }) => [
                        styles.templateCard,
                        selected && {
                          borderWidth: 2,
                          borderColor: accent.border,
                        },
                        pressed && styles.pressed,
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
                          {localizeTemplateTitle(item.id, item.title, locale)}
                        </Text>
                        {durationLabel ? (
                          <Text style={styles.templateDuration} numberOfLines={1}>
                            {durationLabel}
                          </Text>
                        ) : null}
                      </View>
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
                  );
                })}
                {row.length === 1 ? <View style={styles.templateGridSpacer} /> : null}
              </View>
            )}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  templateRoot: {
    flex: 1,
    minHeight: 0,
    gap: SPACING.sm,
  },
  templateTabScroll: {
    flexGrow: 0,
  },
  templateTabBarContent: {
    gap: 4,
    paddingBottom: 2,
  },
  templateTabBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  templateTabText: {
    fontSize: 14,
    fontWeight: '400',
    color: COLORS.textSecondary,
  },
  templateTabTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  templateTabIndicator: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 6,
    height: 2,
    borderRadius: RADII.pill,
  },
  templateGridWrap: {
    flex: 1,
    minHeight: 0,
  },
  templateListContent: {
    paddingBottom: SPACING.md,
  },
  templateLoadingWrap: {
    gap: 10,
  },
  templateRow: {
    flexDirection: 'row',
    gap: 10,
  },
  templateRowNext: {
    marginTop: 10,
  },
  templatePlaceholderCard: {
    ...SQUIRCLE,
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateCard: {
    ...SQUIRCLE,
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    position: 'relative',
  },
  templateGridSpacer: {
    flex: 1,
  },
  templateBottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 44,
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
  templateRadioCircle: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mediaDim,
    borderWidth: 1.5,
    borderColor: COLORS.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateStateBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.xxl,
  },
  templateStateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  templateStateBtn: {
    minWidth: 120,
    flex: 0,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
