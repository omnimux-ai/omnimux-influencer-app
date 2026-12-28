import { Check, RefreshCw } from 'lucide-react-native';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import type { DataMode } from '@/config/env';
import type { FemalePropCategoryId } from '@/domain/influencer/female-props';
import {
  getPublicStyleAssetTitle,
  type PublicStyleCard,
} from '@/domain/influencer/public-style-assets';
import {
  getRetouchReferenceKey,
  type StylingCustomUploadItem,
} from '@/domain/influencer/styling';
import type { StylingRefSlot } from '@/domain/influencer/types';
import {
  MOCK_RETOUCH_CLOUD_ASSETS,
  getMockCloudAssetLabel,
  type MockRetouchCloudAssetItem,
} from '@/services/api/starmiro-catalog';
import { usePublicStyleCatalog } from '@/services/api/use-public-style-catalog';
import { useI18n } from '@/stores/locale-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface RetouchCloudCatalogRailProps {
  activeSlot: StylingRefSlot;
  dataMode: DataMode;
  browseSeed?: string;
  propSubCategory: FemalePropCategoryId;
  selectedKeys: ReadonlySet<string>;
  previewKey: string | null;
  onToggleItem: (item: StylingCustomUploadItem) => void;
}

const CONTAIN_SLOTS = new Set<StylingRefSlot>(['furniture', 'accessory']);

function buildLiveCandidate(
  card: PublicStyleCard,
  slot: StylingRefSlot,
  locale: 'zh-CN' | 'en',
): StylingCustomUploadItem | null {
  const variantKey = card.variant ?? card.asset.defaultVariant;
  const variant =
    card.asset.variants.find((item) => item.key === variantKey) ?? card.asset.variants[0];
  if (!variant?.imageUrl) return null;
  return {
    uri: variant.imageUrl,
    title: getPublicStyleAssetTitle(card.asset, locale),
    source: 'cloud',
    publicAsset: {
      asset_id: card.asset.id,
      revision: card.asset.revision,
      variant: variant.key,
      usage: slot,
    },
    isContain: CONTAIN_SLOTS.has(slot),
  };
}

function buildMockCandidate(
  item: MockRetouchCloudAssetItem,
  locale: 'zh-CN' | 'en',
): StylingCustomUploadItem {
  return {
    id: item.id,
    uri: item.asset,
    title: getMockCloudAssetLabel(item, locale),
    source: 'cloud',
    isContain: Boolean(item.isContain),
    isStudioGrey: Boolean(item.isStudioGrey),
  };
}

function LiveCloudCatalogRail(props: RetouchCloudCatalogRailProps) {
  const { locale, t } = useI18n();
  const accent = useThemeAccent();
  const catalog = usePublicStyleCatalog(props.activeSlot, {
    enabled: true,
    browseSeed: props.browseSeed,
    facets: props.activeSlot === 'style' ? { style_kind: 'lighting' } : undefined,
  });

  const pagination = useLazyListPagination({
    enabled: true,
    axis: 'horizontal',
    hasLoadedInitial: catalog.hasLoadedInitial,
    hasMore: catalog.hasMore,
    loading: catalog.loading,
    loadingMore: catalog.loadingMore,
    hasError: catalog.error || catalog.loadMoreError,
    itemsCount: catalog.cards.length,
    resetKey: `${props.dataMode}:${props.activeSlot}:${props.browseSeed ?? ''}`,
    onLoadMore: catalog.loadMore,
  });

  if (catalog.loading && catalog.cards.length === 0) {
    return (
      <View style={styles.loadingRow} accessibilityLabel={t('retouch.loadingCloud')}>
        {[0, 1, 2, 3].map((idx) => (
          <View key={idx} style={styles.placeholderCard}>
            <View
              style={[
                styles.placeholderThumb,
                props.activeSlot === 'makeup' && styles.placeholderThumbSquare,
              ]}
            >
              {idx === 0 ? <ActivityIndicator size="small" color={COLORS.textMuted} /> : null}
            </View>
            <View style={styles.placeholderLabel} />
          </View>
        ))}
      </View>
    );
  }

  if (catalog.error && catalog.cards.length === 0) {
    return (
      <View style={styles.stateRow}>
        <Text style={styles.stateText}>{t('retouch.cloudLoadFailed')}</Text>
        <SpringPressable
          accessibilityRole="button"
          accessibilityLabel={t('retouch.retryLoadCloud')}
          onPress={catalog.refresh}
          style={styles.retryBtn}
        >
          <RefreshCw size={14} color={COLORS.textPrimary} />
          <Text style={styles.retryText}>{t('common.retry')}</Text>
        </SpringPressable>
      </View>
    );
  }

  if (catalog.hasLoadedInitial && catalog.cards.length === 0) {
    return (
      <View style={styles.stateRow}>
        <Text style={styles.stateText}>{t('retouch.cloudEmpty')}</Text>
      </View>
    );
  }

  return (
    <FlatList<PublicStyleCard>
      horizontal
      data={catalog.cards}
      keyExtractor={(card) => card.key}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.railContent}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={5}
      onLayout={pagination.handleLayout}
      onContentSizeChange={pagination.handleContentSizeChange}
      onScrollBeginDrag={pagination.handleScrollBeginDrag}
      onEndReachedThreshold={0.4}
      onEndReached={pagination.handleEndReached}
      ListFooterComponent={
        <LazyLoadFooter
          orientation="horizontal"
          loadingMore={catalog.loadingMore}
          error={catalog.loadMoreError}
          onRetry={() => void catalog.loadMore()}
        />
      }
      renderItem={({ item: card, index }) => {
        const candidate = buildLiveCandidate(card, props.activeSlot, locale);
        if (!candidate) return null;
        const displayTitle = getPublicStyleAssetTitle(card.asset, locale);
        const key = getRetouchReferenceKey(candidate);
        const picked = props.selectedKeys.has(key);
        const previewing = props.previewKey === key;
        const thumbUri = card.asset.imageUrl ?? candidate.uri;
        const isContain = Boolean(candidate.isContain);
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={displayTitle}
            accessibilityState={{ selected: picked }}
            onPress={() => props.onToggleItem(candidate)}
            style={styles.tplCard}
          >
            <View
              style={[
                styles.tplThumb,
                props.activeSlot === 'makeup' && styles.tplThumbSquare,
                previewing && styles.tplThumbPreview,
                picked && { borderColor: accent.primary },
              ]}
            >
              <AmbientMediaImage
                source={thumbUri}
                accessibilityLabel=""
                recyclingKey={`${props.activeSlot}:${card.key}`}
                fit={isContain ? 'ambient-contain' : 'cover'}
                contentPosition={isContain || props.activeSlot === 'makeup' ? 'center' : 'top'}
                allowSlightHorizontalCover={false}
                studioBackgroundColor={isContain ? COLORS.surfaceStudioGrey : undefined}
                cachePolicy="memory-disk"
                priority={index < 6 ? 'high' : 'normal'}
                blurRadius={8}
              />
              {picked ? (
                <View style={[styles.checkBadge, { backgroundColor: accent.primary }]}>
                  <Check size={12} color={accent.onPrimary} />
                </View>
              ) : null}
            </View>
            <Text
              style={[
                styles.tplName,
                (picked || previewing) && { color: accent.light, fontWeight: '600' },
              ]}
              numberOfLines={1}
            >
              {displayTitle}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}

function MockCloudCatalogRail(props: RetouchCloudCatalogRailProps) {
  const { locale, t } = useI18n();
  const accent = useThemeAccent();
  const items = useMemo(() => {
    const raw = MOCK_RETOUCH_CLOUD_ASSETS[props.activeSlot] ?? [];
    if (props.activeSlot === 'furniture' && props.propSubCategory !== 'all') {
      return raw.filter((item) => item.propSubCategory === props.propSubCategory);
    }
    return raw;
  }, [props.activeSlot, props.propSubCategory]);

  if (items.length === 0) {
    return (
      <View style={styles.stateRow}>
        <Text style={styles.stateText}>{t('retouch.cloudEmpty')}</Text>
      </View>
    );
  }

  return (
    <FlatList<MockRetouchCloudAssetItem>
      horizontal
      data={items}
      keyExtractor={(item) => item.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.railContent}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={5}
      renderItem={({ item }) => {
        const candidate = buildMockCandidate(item, locale);
        const displayLabel = getMockCloudAssetLabel(item, locale);
        const key = getRetouchReferenceKey(candidate);
        const picked = props.selectedKeys.has(key);
        const previewing = props.previewKey === key;
        const isContain = Boolean(item.isContain || item.isStudioGrey);
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={displayLabel}
            accessibilityState={{ selected: picked }}
            onPress={() => props.onToggleItem(candidate)}
            style={styles.tplCard}
          >
            <View
              style={[
                styles.tplThumb,
                props.activeSlot === 'makeup' && styles.tplThumbSquare,
                item.isStudioGrey && styles.tplThumbStudioGrey,
                previewing && styles.tplThumbPreview,
                picked && { borderColor: accent.primary },
              ]}
            >
              <AmbientMediaImage
                source={item.asset}
                accessibilityLabel=""
                recyclingKey={`${props.activeSlot}:${item.id}`}
                fit={isContain ? 'ambient-contain' : 'cover'}
                contentPosition={isContain || props.activeSlot === 'makeup' ? 'center' : 'top'}
                allowSlightHorizontalCover={false}
                studioBackgroundColor={item.isStudioGrey ? COLORS.surfaceStudioGrey : undefined}
                loadingPlaceholder="none"
                blurRadius={8}
              />
              {picked ? (
                <View style={[styles.checkBadge, { backgroundColor: accent.primary }]}>
                  <Check size={12} color={accent.onPrimary} />
                </View>
              ) : null}
            </View>
            <Text
              style={[
                styles.tplName,
                (picked || previewing) && { color: accent.light, fontWeight: '600' },
              ]}
              numberOfLines={1}
            >
              {displayLabel}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}

export function RetouchCloudCatalogRail(props: RetouchCloudCatalogRailProps) {
  if (props.dataMode === 'live') {
    return <LiveCloudCatalogRail {...props} />;
  }
  return <MockCloudCatalogRail {...props} />;
}

const styles = StyleSheet.create({
  railContent: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'flex-start',
  },
  loadingRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'flex-start',
  },
  placeholderCard: {
    width: 76,
    alignItems: 'center',
    gap: 4,
  },
  placeholderThumb: {
    ...SQUIRCLE,
    width: 76,
    height: 96,
    borderRadius: RADII.xs,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderThumbSquare: {
    height: 76,
  },
  placeholderLabel: {
    width: 48,
    height: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
  },
  stateRow: {
    minHeight: 116,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  stateText: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  retryBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  tplCard: {
    width: 76,
    alignItems: 'center',
    gap: 4,
  },
  tplThumb: {
    ...SQUIRCLE,
    width: 76,
    height: 96,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 2,
    borderColor: COLORS.mediaEdge,
    position: 'relative',
  },
  tplThumbSquare: {
    height: 76,
  },
  tplThumbStudioGrey: {
    backgroundColor: COLORS.surfaceStudioGrey,
  },
  tplThumbPreview: {
    borderColor: COLORS.surfaceInk,
  },
  checkBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 20,
    height: 20,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tplName: {
    width: '100%',
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
});
