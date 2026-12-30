import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Archive, Check, Plus, RefreshCw, RotateCcw, Star, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  FlatList,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { SegmentedTrack, type SegmentedOption } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { useLazyListPagination } from '@/components/ui/useLazyListPagination';
import type { DataMode } from '@/config/env';
import type {
  PublicStyleCard,
  PublicStyleSelection,
} from '@/domain/influencer/public-style-assets';
import {
  CUSTOM_STYLE_OVERRIDE_ID,
  FOLLOW_STYLE_OVERRIDE_ID,
} from '@/domain/influencer/remake-recipe';
import {
  computeStyleDrawerHeights,
  resolveStyleDockLeadingSlotKinds,
  resolveStyleDrawerDetentFromGrabberDrag,
  resolveStyleDrawerDetentFromScroll,
  type StyleDockTabId,
  type StyleDrawerDetent,
} from '@/domain/influencer/remake-style-dock';
import {
  getStyleDefaultKey,
  isHistoryItemDefault,
  isMockPresetDefault,
  isPublicCardDefault,
  pinDefaultHistoryFirst,
  pinDefaultLiveCardFirst,
  pinDefaultMockPresetFirst,
  type StyleDefaultEntry,
} from '@/domain/influencer/style-defaults';
import {
  getMockStylePresetLabelLocalized,
  getStylingCategoryLabelLocalized,
} from '@/domain/influencer/styling-labels-en';
import type {
  RefImageItem,
  StyleDimensionId,
  StyleExtractRecord,
  StyleReferenceHistoryItem,
} from '@/domain/influencer/types';
import { useLocale, useT } from '@/i18n';
import type { StylePresetItem } from '@/services/api/starmiro-catalog';
import { COLORS, MOTION_SPRINGS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export type StyleGridItem =
  | { kind: 'custom'; id: string }
  | { kind: 'add'; id: string }
  | { kind: 'history'; id: string; item: StyleReferenceHistoryItem }
  | { kind: 'live'; id: string; card: PublicStyleCard }
  | { kind: 'mock'; id: string; preset: StylePresetItem };

export type StyleDockActionTarget =
  | { kind: 'history'; dim: StyleDimensionId; item: StyleReferenceHistoryItem }
  | { kind: 'live'; dim: StyleDimensionId; card: PublicStyleCard }
  | { kind: 'mock'; dim: StyleDimensionId; preset: StylePresetItem };

const GRID_COLUMNS = 3;
const GRID_GAP = 10;

export interface RemakeStyleDockProps {
  visible: boolean;
  blockHardwareBack: boolean;
  detent: StyleDrawerDetent;
  onDetentChange: (next: StyleDrawerDetent) => void;
  activeDim: StyleDimensionId;
  activeDimLabel: string;
  dimOptions: SegmentedOption<StyleDockTabId>[];
  dataMode: DataMode;
  browseSeed?: string;
  selectedOverrideId: string;
  selectedPublicSelection?: PublicStyleSelection;
  defaultEntry?: StyleDefaultEntry;
  managingHistory: boolean;
  onManagingHistoryChange: (next: boolean) => void;
  showCustomCard: boolean;
  customImage: RefImageItem | null;
  extractRecord: StyleExtractRecord | null;
  extractGenerating: boolean;
  extractFailed: boolean;
  hasStyleCustomized: boolean;
  historyItems: readonly StyleReferenceHistoryItem[];
  archivedHistoryIds?: ReadonlySet<string>;
  onPressArchivedHistoryItem?: (dim: StyleDimensionId, item: StyleReferenceHistoryItem) => void;
  mockPresets: readonly StylePresetItem[];
  liveCatalog: {
    cards: PublicStyleCard[];
    loading: boolean;
    loadingMore: boolean;
    hasMore: boolean;
    hasLoadedInitial: boolean;
    error: boolean;
    featuredError: boolean;
    loadMoreError: boolean;
    refresh: () => void;
    loadMore: () => Promise<void>;
  };
  onChangeDim: (dim: StyleDimensionId) => void;
  onOpenCustom: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  onReset: () => void;
  onOpenAddReference: () => void;
  onOpenCustomSheet: () => void;
  onSelectCustomCard: () => void;
  onRemoveCustom: (dim: StyleDimensionId) => void;
  onSelectHistoryItem: (dim: StyleDimensionId, historyId: string) => void;
  onRemoveHistoryItem: (dim: StyleDimensionId, historyId: string) => void;
  onLongPressItem: (target: StyleDockActionTarget) => void;
  onToggleDefaultItem: (target: StyleDockActionTarget) => void;
  onSelectLiveCard: (card: PublicStyleCard) => void;
  onSelectMockPreset: (presetId: string) => void;
  onClearDim: (dim: StyleDimensionId) => void;
}

export function RemakeStyleDock(props: RemakeStyleDockProps) {
  const {
    visible,
    blockHardwareBack,
    detent,
    onDetentChange,
    onCancel,
    onConfirm,
    onReset,
    liveCatalog,
  } = props;
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const localizedDimLabel = getStylingCategoryLabelLocalized(
    props.activeDim,
    props.activeDimLabel,
    locale,
  );
  const effectiveWidth = Platform.OS === 'web' ? Math.min(windowWidth, 430) : windowWidth;
  const cardWidth = Math.max(
    88,
    Math.floor((effectiveWidth - SPACING.lg * 2 - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS),
  );

  const { tallHeight, mediumOffsetY } = useMemo(
    () =>
      computeStyleDrawerHeights({
        windowHeight,
        topInset: insets.top,
      }),
    [windowHeight, insets.top],
  );

  const [prevVisible, setPrevVisible] = useState(visible);
  const [closingOut, setClosingOut] = useState(false);
  const { reduceMotion } = useAccessibilityPrefs();
  const [translateY] = useState(
    () => new Animated.Value(visible ? (detent === 'tall' ? 0 : mediumOffsetY) : tallHeight),
  );

  if (prevVisible !== visible) {
    setPrevVisible(visible);
    setClosingOut(!visible);
  }
  const isManagingHistory = props.managingHistory && props.historyItems.length > 0;
  const setManagingHistory = props.onManagingHistoryChange;

  const listRef = useRef<FlatList<StyleGridItem>>(null);
  const detentRef = useRef<StyleDrawerDetent>(detent);
  const visibleRef = useRef(visible);
  const lastDetentChangeAtRef = useRef(0);
  const onDetentChangeRef = useRef(onDetentChange);
  const onCancelRef = useRef(onCancel);
  const isManagingHistoryRef = useRef(isManagingHistory);
  const setManagingHistoryRef = useRef(setManagingHistory);

  useEffect(() => {
    detentRef.current = detent;
    visibleRef.current = visible;
    onDetentChangeRef.current = onDetentChange;
    onCancelRef.current = onCancel;
    isManagingHistoryRef.current = isManagingHistory;
    setManagingHistoryRef.current = setManagingHistory;
  }, [detent, visible, onDetentChange, onCancel, isManagingHistory, setManagingHistory]);

  const commitDetentChange = useCallback((next: StyleDrawerDetent) => {
    if (next === detentRef.current) return;
    const now = Date.now();
    if (now - lastDetentChangeAtRef.current < 240) return;
    lastDetentChangeAtRef.current = now;
    detentRef.current = next;
    onDetentChangeRef.current(next);
  }, []);

  const mounted = visible || closingOut;

  useEffect(() => {
    if (!mounted) return;
    const targetY = visible
      ? detent === 'tall'
        ? 0
        : mediumOffsetY
      : tallHeight;

    if (visible) {
      if (reduceMotion) {
        translateY.setValue(targetY);
        return;
      }
      Animated.spring(translateY, {
        toValue: targetY,
        ...MOTION_SPRINGS.sheet,
      }).start();
    } else {
      Animated.timing(translateY, {
        toValue: targetY,
        duration: reduceMotion ? 0 : 210,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && !visibleRef.current) {
          setClosingOut(false);
        }
      });
    }
  }, [mounted, visible, detent, mediumOffsetY, tallHeight, reduceMotion, translateY]);

  useEffect(() => {
    if (!visible || blockHardwareBack || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isManagingHistoryRef.current) {
        setManagingHistoryRef.current(false);
        return true;
      }
      onCancelRef.current();
      return true;
    });
    return () => sub.remove();
  }, [visible, blockHardwareBack]);

  useEffect(() => {
    if (visible) {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  }, [props.activeDim, visible]);

  const grabberPanResponder = useMemo(() => {
    const dragStartOffset = detent === 'tall' ? 0 : mediumOffsetY;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 6,
      onPanResponderMove: (_, gesture) => {
        const clamped = Math.max(0, Math.min(mediumOffsetY, dragStartOffset + gesture.dy));
        translateY.setValue(clamped);
      },
      onPanResponderRelease: (_, gesture) => {
        const next = resolveStyleDrawerDetentFromGrabberDrag({
          current: detent,
          dy: gesture.dy,
          vy: gesture.vy,
        });
        if (next !== detent) {
          onDetentChange(next);
          return;
        }
        const snapTo = detent === 'tall' ? 0 : mediumOffsetY;
        if (reduceMotion) {
          translateY.setValue(snapTo);
        } else {
          Animated.spring(translateY, {
            toValue: snapTo,
            ...MOTION_SPRINGS.sheet,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        const snapTo = detent === 'tall' ? 0 : mediumOffsetY;
        translateY.setValue(snapTo);
      },
    });
  }, [onDetentChange, detent, mediumOffsetY, reduceMotion, translateY]);

  const catalogLoadError = liveCatalog.error || liveCatalog.featuredError;
  const gridPagination = useLazyListPagination({
    enabled: visible && props.dataMode === 'live',
    axis: 'vertical',
    hasLoadedInitial: liveCatalog.hasLoadedInitial,
    hasMore: liveCatalog.hasMore,
    loading: liveCatalog.loading,
    loadingMore: liveCatalog.loadingMore,
    hasError: liveCatalog.error || liveCatalog.loadMoreError,
    itemsCount: liveCatalog.cards.length,
    resetKey: `${props.dataMode}:${props.activeDim}:${props.browseSeed ?? ''}`,
    onLoadMore: liveCatalog.loadMore,
  });

  const activeCustomInHistory = useMemo(
    () =>
      Boolean(
        props.customImage?.id &&
          props.historyItems.some((item) => item.id === props.customImage?.id),
      ),
    [props.customImage?.id, props.historyItems],
  );

  const gridItems = useMemo<StyleGridItem[]>(() => {
    const leadingKinds = resolveStyleDockLeadingSlotKinds({
      selectedOverrideId: props.selectedOverrideId,
      hasCustomImage: props.showCustomCard && Boolean(props.customImage?.uri),
      extractStatus: props.showCustomCard ? props.extractRecord?.status : null,
      activeCustomInHistory,
    });
    const items: StyleGridItem[] = leadingKinds.map((kind) =>
      kind === 'custom' ? { kind: 'custom', id: 'custom' } : { kind: 'add', id: 'add' },
    );
    for (const historyItem of pinDefaultHistoryFirst(props.historyItems, props.defaultEntry)) {
      items.push({ kind: 'history', id: `history-${historyItem.id}`, item: historyItem });
    }
    if (props.dataMode === 'live') {
      const orderedLiveCards = pinDefaultLiveCardFirst(liveCatalog.cards, props.defaultEntry);
      for (const card of orderedLiveCards) {
        items.push({ kind: 'live', id: card.key, card });
      }
    } else {
      const filteredPresets = props.mockPresets.filter(
        (preset) => preset.id !== FOLLOW_STYLE_OVERRIDE_ID,
      );
      for (const preset of pinDefaultMockPresetFirst(filteredPresets, props.defaultEntry)) {
        items.push({ kind: 'mock', id: `mock-${preset.id}`, preset });
      }
    }
    return items;
  }, [
    props.selectedOverrideId,
    props.showCustomCard,
    props.customImage?.uri,
    props.extractRecord?.status,
    activeCustomInHistory,
    props.historyItems,
    props.defaultEntry,
    props.dataMode,
    liveCatalog.cards,
    props.mockPresets,
  ]);

  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const scrollY = event.nativeEvent.contentOffset.y;
      const next = resolveStyleDrawerDetentFromScroll({
        current: detentRef.current,
        scrollY,
      });
      if (next !== detentRef.current) {
        commitDetentChange(next);
      }
    },
    [commitDetentChange],
  );

  const handleListScrollEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const scrollY = event.nativeEvent.contentOffset.y;
      const velocityY = event.nativeEvent.velocity?.y;
      const next = resolveStyleDrawerDetentFromScroll({
        current: detentRef.current,
        scrollY,
        velocityY,
      });
      if (next !== detentRef.current) {
        commitDetentChange(next);
      }
    },
    [commitDetentChange],
  );

  if (!mounted) {
    return null;
  }

  return (
    <Animated.View
      accessibilityViewIsModal={props.detent === 'tall' && !props.blockHardwareBack}
      style={[
        styles.drawer,
        {
          height: tallHeight,
          transform: [{ translateY }],
        },
      ]}
    >
      <GlassSurface variant="chrome" style={StyleSheet.absoluteFill} />
      <View {...grabberPanResponder.panHandlers}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            props.detent === 'medium'
              ? t('styleDock.expandA11y')
              : t('styleDock.collapseA11y')
          }
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            commitDetentChange(props.detent === 'medium' ? 'tall' : 'medium');
          }}
          style={styles.grabberZone}
        >
          <View style={styles.grabberBar} />
        </Pressable>

        <View style={styles.drawerHeader}>
          {isManagingHistory ? (
            <>
              <Text style={styles.manageTitle}>{t('styleDock.manageTitle')}</Text>
              <SpringPressable
                accessibilityRole="button"
                accessibilityLabel={t('styleDock.exitManageA11y')}
                haptic
                onPress={() => setManagingHistory(false)}
                style={styles.doneManageBtn}
              >
                <View style={[styles.doneManagePill, { backgroundColor: accent.primary }]}>
                  <Text style={[styles.doneManageBtnText, { color: accent.onPrimary }]}>
                    {t('common.done')}
                  </Text>
                </View>
              </SpringPressable>
            </>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('styleDock.cancelA11y')}
                hitSlop={{ left: 4, right: 4 }}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  onCancel();
                }}
                style={({ pressed }) => [styles.cancelIconBtn, pressed && styles.pressed]}
              >
                <View style={styles.drawerIconPillControl}>
                  <X size={16} color={COLORS.textPrimary} />
                </View>
              </Pressable>

              <View style={styles.drawerHeaderActions}>
                {props.dataMode === 'live' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('styleDock.refreshA11y')}
                    hitSlop={{ left: 4, right: 4 }}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      liveCatalog.refresh();
                    }}
                    style={({ pressed }) => [styles.refreshBtn, pressed && styles.pressed]}
                  >
                    <View style={styles.drawerIconPill}>
                      <RefreshCw size={15} color={COLORS.textSecondary} />
                    </View>
                  </Pressable>
                ) : null}
                {props.hasStyleCustomized ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('styleDock.resetA11y')}
                    hitSlop={{ left: 4, right: 4 }}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      onReset();
                    }}
                    style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}
                  >
                    <View style={styles.drawerIconPillControl}>
                      <RotateCcw size={15} color={COLORS.textPrimary} />
                    </View>
                  </Pressable>
                ) : null}
                <SpringPressable
                  accessibilityRole="button"
                  accessibilityLabel={t('styleDock.confirmA11y')}
                  hitSlop={{ left: 4, right: 4 }}
                  haptic
                  onPress={onConfirm}
                  style={styles.confirmIconBtn}
                >
                  <View style={[styles.drawerIconPill, { backgroundColor: accent.primary }]}>
                    <Check size={16} color={accent.onPrimary} strokeWidth={2.5} />
                  </View>
                </SpringPressable>
              </View>
            </>
          )}
        </View>
      </View>

      <View style={styles.trackWrap}>
        <SegmentedTrack<StyleDockTabId>
          value={props.activeDim}
          onChange={(next) => {
            setManagingHistory(false);
            if (next === 'custom') {
              props.onOpenCustom();
            } else {
              props.onChangeDim(next);
            }
          }}
          options={props.dimOptions}
        />
      </View>

      <FlatList<StyleGridItem>
        ref={listRef}
        data={gridItems}
        extraData={`${isManagingHistory ? '1' : '0'}:${props.selectedOverrideId}:${props.customImage?.id ?? ''}:${props.selectedPublicSelection?.ref.asset_id ?? ''}:${getStyleDefaultKey(props.defaultEntry)}:${props.archivedHistoryIds ? Array.from(props.archivedHistoryIds).join(',') : ''}`}
        numColumns={GRID_COLUMNS}
        keyExtractor={(item) => item.id}
        style={styles.gridList}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={[
          styles.gridContent,
          {
            paddingBottom:
              Math.max(insets.bottom + 20, 28) + (detent === 'medium' ? mediumOffsetY : 0),
          },
        ]}
        showsVerticalScrollIndicator={false}
        bounces
        alwaysBounceVertical
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={handleListScroll}
        onScrollEndDrag={handleListScrollEndDrag}
        onEndReached={gridPagination.handleEndReached}
        onEndReachedThreshold={0.4}
        onLayout={gridPagination.handleLayout}
        onContentSizeChange={gridPagination.handleContentSizeChange}
        onScrollBeginDrag={gridPagination.handleScrollBeginDrag}
        ListFooterComponent={
          props.dataMode === 'live' ? (
            <>
              {liveCatalog.loading || catalogLoadError || liveCatalog.cards.length === 0 ? (
                <View style={styles.catalogState}>
                  {liveCatalog.loading ||
                  (liveCatalog.cards.length === 0 && liveCatalog.loadingMore) ? (
                    <Text style={styles.catalogStateText}>{t('styleDock.loadingAssets')}</Text>
                  ) : (
                    <>
                      <Text style={styles.catalogStateText}>
                        {catalogLoadError ? t('styleDock.loadFailed') : t('styleDock.emptyAssets')}
                      </Text>
                      {catalogLoadError ? (
                        <InkButton
                          label={t('common.retry')}
                          variant="secondary"
                          onPress={liveCatalog.refresh}
                        />
                      ) : null}
                    </>
                  )}
                </View>
              ) : null}
              <LazyLoadFooter
                orientation="vertical"
                loadingMore={liveCatalog.loadingMore}
                error={liveCatalog.loadMoreError}
                onRetry={() => void liveCatalog.loadMore()}
              />
            </>
          ) : undefined
        }
        renderItem={({ item }) => {
          if (item.kind === 'custom') {
            const selected =
              !isManagingHistory && props.selectedOverrideId === CUSTOM_STYLE_OVERRIDE_ID;
            return (
              <View
                style={[
                  styles.recipeCard,
                  { width: cardWidth },
                  isManagingHistory && styles.dimmedCard,
                  selected && {
                    borderColor: accent.border,
                    backgroundColor: accent.container,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    props.extractGenerating
                      ? t('styleDock.generatingPct', { pct: props.extractRecord?.progress ?? 0 })
                      : props.extractFailed
                        ? t('styleDock.resetCustomA11y', { dim: localizedDimLabel })
                        : t('styleDock.customLabel', { dim: localizedDimLabel })
                  }
                  accessibilityState={{ selected }}
                  onPress={() => {
                    if (isManagingHistory) {
                      setManagingHistory(false);
                      return;
                    }
                    if (props.extractGenerating) return;
                    void Haptics.selectionAsync().catch(() => undefined);
                    if (props.extractFailed || selected) {
                      props.onOpenCustomSheet();
                    } else {
                      props.onSelectCustomCard();
                    }
                  }}
                  style={({ pressed }) => [
                    styles.recipeCardInner,
                    pressed && !props.extractGenerating && styles.pressed,
                  ]}
                >
                  <View style={styles.recipeMediaBox}>
                    <MediaSlotPreview
                      imageSource={
                        props.extractGenerating || props.extractFailed
                          ? props.extractRecord?.sourceUri
                          : props.customImage?.uri
                      }
                      emptyKind="image"
                    />
                    {props.extractGenerating ? (
                      <View style={styles.recipeMediaPendingOverlay}>
                        <ActivityIndicator size="small" color={accent.primary} />
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.recipeName,
                      selected && styles.recipeNameSelected,
                      props.extractFailed && styles.recipeNameError,
                    ]}
                    numberOfLines={1}
                  >
                    {props.extractGenerating
                      ? t('styleDock.generatingPct', {
                          pct: Math.max(0, Math.min(99, props.extractRecord?.progress ?? 0)),
                        })
                      : props.extractFailed
                        ? t('styleDock.failed')
                        : t('styleDock.customLabel', { dim: localizedDimLabel })}
                  </Text>
                </Pressable>
                {!isManagingHistory ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('styleDock.removeCustomA11y', { dim: localizedDimLabel })}
                    hitSlop={11}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      props.onRemoveCustom(props.activeDim);
                    }}
                    style={({ pressed }) => [styles.recipeRemoveBtn, pressed && styles.pressed]}
                  >
                    <X size={12} color={COLORS.textPrimary} />
                  </Pressable>
                ) : null}
              </View>
            );
          }

          if (item.kind === 'add') {
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('styleDock.addDimRefA11y', { dim: localizedDimLabel })}
                onPress={() => {
                  if (isManagingHistory) {
                    setManagingHistory(false);
                    return;
                  }
                  void Haptics.selectionAsync().catch(() => undefined);
                  props.onOpenAddReference();
                }}
                style={({ pressed }) => [
                  styles.recipeCard,
                  { width: cardWidth },
                  isManagingHistory && styles.dimmedCard,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.addStyleBox}>
                  <Plus size={22} color={COLORS.textSecondary} />
                </View>
                <Text style={styles.recipeName} numberOfLines={1}>
                  {t('styleDock.addRef')}
                </Text>
              </Pressable>
            );
          }

          if (item.kind === 'history') {
            const historyItem = item.item;
            const isArchived =
              !isManagingHistory && Boolean(props.archivedHistoryIds?.has(historyItem.id));
            const selected =
              !isManagingHistory &&
              !isArchived &&
              props.selectedOverrideId === CUSTOM_STYLE_OVERRIDE_ID &&
              props.customImage?.id === historyItem.id;
            const isDefault =
              !isManagingHistory && isHistoryItemDefault(props.defaultEntry, historyItem.id);
            const target: StyleDockActionTarget = {
              kind: 'history',
              dim: props.activeDim,
              item: historyItem,
            };
            return (
              <View
                style={[
                  styles.recipeCard,
                  { width: cardWidth },
                  isArchived && styles.historyCardArchived,
                  selected && {
                    borderColor: accent.border,
                    backgroundColor: accent.container,
                  },
                  isManagingHistory && styles.historyCardRemoving,
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={
                    isManagingHistory
                      ? t('styleDock.removeItemA11y', { label: historyItem.label })
                      : isArchived
                        ? t('styleDock.archivedItemA11y', { label: historyItem.label })
                        : isDefault
                          ? t('styleDock.defaultItemA11y', { label: historyItem.label })
                          : historyItem.label
                  }
                  accessibilityHint={
                    isManagingHistory
                      ? undefined
                      : isArchived
                        ? t('styleDock.archivedHint')
                        : t('styleDock.defaultRemoveHint')
                  }
                  accessibilityActions={
                    isManagingHistory
                      ? undefined
                      : isArchived
                        ? [
                            {
                              name: 'replace',
                              label: t('styleDock.replaceItemA11y', { label: historyItem.label }),
                            },
                            {
                              name: 'delete',
                              label: t('styleDock.removeItemA11y', { label: historyItem.label }),
                            },
                          ]
                        : [
                            {
                              name: 'toggleDefault',
                              label: isDefault
                                ? t('styleDock.unsetDefaultDimA11y', { dim: localizedDimLabel })
                                : t('styleDock.setDefaultDimA11y', { dim: localizedDimLabel }),
                            },
                            {
                              name: 'delete',
                              label: t('styleDock.removeItemA11y', { label: historyItem.label }),
                            },
                          ]
                  }
                  onAccessibilityAction={(event) => {
                    if (event.nativeEvent.actionName === 'delete') {
                      void Haptics.selectionAsync().catch(() => undefined);
                      props.onRemoveHistoryItem(props.activeDim, historyItem.id);
                    } else if (event.nativeEvent.actionName === 'replace' && isArchived) {
                      void Haptics.selectionAsync().catch(() => undefined);
                      props.onPressArchivedHistoryItem?.(props.activeDim, historyItem);
                    } else if (event.nativeEvent.actionName === 'toggleDefault' && !isArchived) {
                      void Haptics.selectionAsync().catch(() => undefined);
                      props.onToggleDefaultItem(target);
                    }
                  }}
                  delayLongPress={350}
                  onLongPress={() => {
                    if (isManagingHistory) return;
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
                      () => undefined,
                    );
                    props.onLongPressItem(target);
                  }}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    if (isManagingHistory) {
                      props.onRemoveHistoryItem(props.activeDim, historyItem.id);
                      return;
                    }
                    if (isArchived) {
                      props.onPressArchivedHistoryItem?.(props.activeDim, historyItem);
                      return;
                    }
                    if (selected) {
                      props.onClearDim(props.activeDim);
                    } else {
                      props.onSelectHistoryItem(props.activeDim, historyItem.id);
                    }
                  }}
                  style={({ pressed }) => [styles.recipeCardInner, pressed && styles.pressed]}
                >
                  <View style={[styles.recipeMediaBox, isArchived && styles.dimmedCard]}>
                    <MediaSlotPreview imageSource={historyItem.uri} emptyKind="image" />
                  </View>
                  <View style={styles.recipeNameRow}>
                    {isArchived ? (
                      <View
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                      >
                        <Archive size={11} color={COLORS.warning} strokeWidth={2} />
                      </View>
                    ) : isDefault ? (
                      <View
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                      >
                        <Star
                          size={11}
                          color={accent.primary}
                          fill={accent.primary}
                          strokeWidth={2}
                        />
                      </View>
                    ) : null}
                    <Text
                      style={[
                        styles.recipeName,
                        selected && styles.recipeNameSelected,
                        isDefault && !selected && !isArchived && { color: accent.onContainer },
                        isArchived && styles.recipeNameArchived,
                        isManagingHistory && styles.recipeNameRemove,
                      ]}
                      numberOfLines={1}
                    >
                      {isManagingHistory
                        ? t('archived.remove')
                        : isArchived
                          ? t('remakeSheet.archived')
                          : historyItem.label}
                    </Text>
                  </View>
                </Pressable>
                {isManagingHistory ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('styleDock.removeItemA11y', { label: historyItem.label })}
                    hitSlop={10}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      props.onRemoveHistoryItem(props.activeDim, historyItem.id);
                    }}
                    style={({ pressed }) => [styles.historyRemoveBtn, pressed && styles.pressed]}
                  >
                    <X size={13} color={COLORS.textOnInk} strokeWidth={2.6} />
                  </Pressable>
                ) : null}
              </View>
            );
          }

          if (item.kind === 'live') {
            const { asset, variant, title } = item.card;
            const selectedRef = props.selectedPublicSelection?.ref;
            const selected =
              !isManagingHistory &&
              selectedRef?.asset_id === asset.id &&
              selectedRef.revision === asset.revision &&
              (!variant || selectedRef.variant === variant);
            const isDefault =
              !isManagingHistory && isPublicCardDefault(props.defaultEntry, item.card);
            const target: StyleDockActionTarget = {
              kind: 'live',
              dim: props.activeDim,
              card: item.card,
            };
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={
                  isDefault ? t('styleDock.defaultItemA11y', { label: title }) : title
                }
                accessibilityHint={isManagingHistory ? undefined : t('styleDock.defaultHint')}
                accessibilityActions={
                  isManagingHistory
                    ? undefined
                    : [
                        {
                          name: 'toggleDefault',
                          label: isDefault
                            ? t('styleDock.unsetDefaultDimA11y', { dim: localizedDimLabel })
                            : t('styleDock.setDefaultDimA11y', { dim: localizedDimLabel }),
                        },
                      ]
                }
                onAccessibilityAction={(event) => {
                  if (event.nativeEvent.actionName === 'toggleDefault') {
                    void Haptics.selectionAsync().catch(() => undefined);
                    props.onToggleDefaultItem(target);
                  }
                }}
                delayLongPress={350}
                onLongPress={() => {
                  if (isManagingHistory) return;
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
                    () => undefined,
                  );
                  props.onLongPressItem(target);
                }}
                onPress={() => {
                  if (isManagingHistory) {
                    setManagingHistory(false);
                    return;
                  }
                  void Haptics.selectionAsync().catch(() => undefined);
                  if (selected) {
                    props.onClearDim(props.activeDim);
                  } else {
                    props.onSelectLiveCard(item.card);
                  }
                }}
                style={({ pressed }) => [
                  styles.recipeCard,
                  { width: cardWidth },
                  isManagingHistory && styles.dimmedCard,
                  selected && {
                    borderColor: accent.border,
                    backgroundColor: accent.container,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.recipeMediaBox}>
                  {(() => {
                    const liveImageUrl = variant
                      ? (asset.variants.find((v) => v.key === variant)?.imageUrl ??
                        asset.imageUrl ??
                        asset.variants[0]?.imageUrl)
                      : (asset.imageUrl ??
                        asset.variants.find((v) => v.key === asset.defaultVariant)?.imageUrl ??
                        asset.variants[0]?.imageUrl);
                    return liveImageUrl ? (
                      <Image
                        source={{ uri: liveImageUrl }}
                        accessibilityLabel=""
                        style={styles.recipeImg}
                        contentFit="cover"
                        contentPosition="top"
                        cachePolicy="memory-disk"
                        enforceEarlyResizing
                        recyclingKey={item.card.asset.id}
                      />
                    ) : (
                      <MediaSlotPreview emptyKind="image" />
                    );
                  })()}
                </View>
                <View style={styles.recipeNameRow}>
                  {isDefault ? (
                    <View
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                    >
                      <Star
                        size={11}
                        color={accent.primary}
                        fill={accent.primary}
                        strokeWidth={2}
                      />
                    </View>
                  ) : null}
                  <Text
                    style={[
                      styles.recipeName,
                      selected && styles.recipeNameSelected,
                      isDefault && !selected && { color: accent.onContainer },
                    ]}
                    numberOfLines={1}
                  >
                    {title}
                  </Text>
                </View>
              </Pressable>
            );
          }

          const preset = item.preset;
          const presetLabel = getMockStylePresetLabelLocalized(preset.id, preset.name, locale);
          const selected = !isManagingHistory && preset.id === props.selectedOverrideId;
          const isDefault =
            !isManagingHistory && isMockPresetDefault(props.defaultEntry, preset.id);
          const target: StyleDockActionTarget = {
            kind: 'mock',
            dim: props.activeDim,
            preset,
          };
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={
                isDefault ? t('styleDock.defaultItemA11y', { label: presetLabel }) : presetLabel
              }
              accessibilityHint={isManagingHistory ? undefined : t('styleDock.defaultHint')}
              accessibilityActions={
                isManagingHistory
                  ? undefined
                  : [
                      {
                        name: 'toggleDefault',
                        label: isDefault
                          ? t('styleDock.unsetDefaultDimA11y', { dim: localizedDimLabel })
                          : t('styleDock.setDefaultDimA11y', { dim: localizedDimLabel }),
                      },
                    ]
              }
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === 'toggleDefault') {
                  void Haptics.selectionAsync().catch(() => undefined);
                  props.onToggleDefaultItem(target);
                }
              }}
              delayLongPress={350}
              onLongPress={() => {
                if (isManagingHistory) return;
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
                  () => undefined,
                );
                props.onLongPressItem(target);
              }}
              onPress={() => {
                if (isManagingHistory) {
                  setManagingHistory(false);
                  return;
                }
                void Haptics.selectionAsync().catch(() => undefined);
                if (selected) {
                  props.onClearDim(props.activeDim);
                } else {
                  props.onSelectMockPreset(preset.id);
                }
              }}
              style={({ pressed }) => [
                styles.recipeCard,
                { width: cardWidth },
                isManagingHistory && styles.dimmedCard,
                selected && {
                  borderColor: accent.border,
                  backgroundColor: accent.container,
                },
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.recipeMediaBox}>
                <Image
                  source={preset.asset}
                  accessibilityLabel=""
                  style={styles.recipeImg}
                  contentFit="cover"
                  contentPosition="top"
                  cachePolicy="memory-disk"
                  enforceEarlyResizing
                  recyclingKey={preset.id}
                />
              </View>
              <View style={styles.recipeNameRow}>
                {isDefault ? (
                  <View
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    <Star
                      size={11}
                      color={accent.primary}
                      fill={accent.primary}
                      strokeWidth={2}
                    />
                  </View>
                ) : null}
                <Text
                  style={[
                    styles.recipeName,
                    selected && styles.recipeNameSelected,
                    isDefault && !selected && { color: accent.onContainer },
                  ]}
                  numberOfLines={1}
                >
                  {presetLabel}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  drawer: {
    ...SQUIRCLE,
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 40,
    elevation: 16,
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    overflow: 'hidden',
  },
  grabberZone: {
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grabberBar: {
    width: 36,
    height: 4,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.grabber,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xs,
    gap: SPACING.sm,
  },
  cancelIconBtn: {
    width: 36,
    height: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  refreshBtn: {
    width: 36,
    height: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtn: {
    width: 36,
    height: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmIconBtn: {
    width: 36,
    height: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerIconPill: {
    width: 32,
    height: 32,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerIconPillControl: {
    width: 32,
    height: 32,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manageTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  doneManageBtn: {
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
  },
  doneManagePill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneManageBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  trackWrap: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  gridList: {
    flex: 1,
    minHeight: 0,
  },
  gridContent: {
    paddingHorizontal: SPACING.lg,
    gap: GRID_GAP,
  },
  gridRow: {
    gap: GRID_GAP,
  },
  recipeCard: {
    ...SQUIRCLE,
    padding: 4,
    borderRadius: RADII.sm,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    gap: 6,
  },
  recipeCardInner: {
    width: '100%',
    alignItems: 'center',
    gap: 6,
  },
  recipeMediaBox: {
    ...SQUIRCLE,
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    position: 'relative',
  },
  recipeMediaPendingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.glassBar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addStyleBox: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: RADII.chip,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeImg: {
    width: '100%',
    height: '100%',
  },
  recipeRemoveBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mediaOverlayDim,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyCardArchived: {
    borderColor: COLORS.warningBorder,
  },
  historyCardRemoving: {
    borderColor: COLORS.errorBorder,
    backgroundColor: COLORS.errorBg,
  },
  historyRemoveBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.error,
    borderWidth: 1.5,
    borderColor: COLORS.bgApp,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmedCard: {
    opacity: 0.42,
  },
  recipeNameRow: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingBottom: 2,
    paddingHorizontal: 2,
  },
  recipeName: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  recipeNameSelected: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  recipeNameArchived: {
    color: COLORS.warning,
    fontWeight: '600',
  },
  recipeNameError: {
    color: COLORS.error,
  },
  recipeNameRemove: {
    color: COLORS.error,
    fontWeight: '600',
  },
  catalogState: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 12,
  },
  catalogStateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
