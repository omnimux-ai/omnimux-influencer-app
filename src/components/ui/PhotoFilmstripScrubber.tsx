import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { memo, useCallback, useEffect, useRef } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import type { AmbientMediaSource } from '@/components/ui/AmbientMediaImage';
import {
  SCRUBBER_ACTIVE_HEIGHT,
  SCRUBBER_ACTIVE_SLOT,
  SCRUBBER_ACTIVE_WIDTH,
  SCRUBBER_GAP,
  SCRUBBER_INACTIVE_HEIGHT,
  SCRUBBER_INACTIVE_WIDTH,
  SCRUBBER_STEP,
  computeScrubberOffsetForIndex,
  resolveScrubberIndexFromOffset,
} from '@/domain/influencer/identity-photos-grid';
import { useT } from '@/i18n';
import { COLORS, RADII, SQUIRCLE } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface PhotoFilmstripItem {
  key: string;
  source: AmbientMediaSource;
  useContain?: boolean;
  isMarked?: boolean;
  accessibilityLabel?: string;
}

export interface PhotoFilmstripScrubberProps {
  items: readonly PhotoFilmstripItem[];
  activeIndex: number;
  viewportWidth: number;
  reduceMotion: boolean;
  onSelectIndex: (nextIndex: number) => void;
}

const ACTIVE_SCALE_X = SCRUBBER_ACTIVE_WIDTH / SCRUBBER_INACTIVE_WIDTH;
const ACTIVE_SCALE_Y = SCRUBBER_ACTIVE_HEIGHT / SCRUBBER_INACTIVE_HEIGHT;

const FilmstripSlice = memo(function FilmstripSlice({
  item,
  index,
  isActive,
  accentPrimary,
  onPressIndex,
}: {
  item: PhotoFilmstripItem;
  index: number;
  isActive: boolean;
  accentPrimary: string;
  onPressIndex: (index: number) => void;
}) {
  const t = useT();
  const handlePress = useCallback(() => {
    onPressIndex(index);
  }, [index, onPressIndex]);

  return (
    <View style={styles.sliceSlot}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          item.accessibilityLabel ?? t('viewer.switchSlideA11y', { index: index + 1 })
        }
        accessibilityState={{ selected: isActive }}
        hitSlop={4}
        onPress={handlePress}
        style={[
          styles.slice,
          isActive
            ? [
                styles.sliceActive,
                {
                  borderColor: item.isMarked ? accentPrimary : COLORS.textPrimary,
                },
              ]
            : styles.sliceInactive,
        ]}
      >
        <Image
          source={item.source}
          recyclingKey={item.key}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition={item.useContain ? 'center' : 'top'}
          cachePolicy="memory-disk"
          enforceEarlyResizing
        />
      </Pressable>
    </View>
  );
});

/**
 * Centered virtualized filmstrip scrubber that tracks and drives horizontal
 * fullscreen gallery paging using transform scaling to prevent layout reflow.
 */
export function PhotoFilmstripScrubber(props: PhotoFilmstripScrubberProps) {
  const { items, activeIndex, viewportWidth, reduceMotion, onSelectIndex } = props;
  const accent = useThemeAccent();
  const listRef = useRef<FlatList<PhotoFilmstripItem>>(null);
  const draggingRef = useRef(false);
  const hasMountedRef = useRef(false);
  const lastReportedIndexRef = useRef(activeIndex);
  const onSelectIndexRef = useRef(onSelectIndex);

  useEffect(() => {
    onSelectIndexRef.current = onSelectIndex;
  }, [onSelectIndex]);

  const sidePadding = Math.max(0, (viewportWidth - SCRUBBER_ACTIVE_SLOT) / 2);

  useEffect(() => {
    lastReportedIndexRef.current = activeIndex;
    if (draggingRef.current) return;
    const x = computeScrubberOffsetForIndex(activeIndex, SCRUBBER_STEP, items.length);
    const shouldAnimate = hasMountedRef.current && !reduceMotion;
    hasMountedRef.current = true;
    listRef.current?.scrollToOffset({ offset: x, animated: shouldAnimate });
  }, [activeIndex, items.length, reduceMotion]);

  const settleToCurrent = useCallback(() => {
    draggingRef.current = false;
    const x = computeScrubberOffsetForIndex(
      lastReportedIndexRef.current,
      SCRUBBER_STEP,
      items.length,
    );
    listRef.current?.scrollToOffset({ offset: x, animated: !reduceMotion });
  }, [items.length, reduceMotion]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!draggingRef.current) return;
      const nextIdx = resolveScrubberIndexFromOffset(
        event.nativeEvent.contentOffset.x,
        SCRUBBER_STEP,
        items.length,
      );
      if (nextIdx !== lastReportedIndexRef.current) {
        lastReportedIndexRef.current = nextIdx;
        void Haptics.selectionAsync().catch(() => undefined);
        onSelectIndexRef.current(nextIdx);
      }
    },
    [items.length],
  );

  const handleScrollEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const vx = event.nativeEvent.velocity?.x ?? 0;
      if (Math.abs(vx) < 0.05) {
        settleToCurrent();
      }
    },
    [settleToCurrent],
  );

  const handlePressIndex = useCallback(
    (index: number) => {
      if (index === lastReportedIndexRef.current) return;
      draggingRef.current = false;
      lastReportedIndexRef.current = index;
      void Haptics.selectionAsync().catch(() => undefined);
      onSelectIndexRef.current(index);
      listRef.current?.scrollToOffset({
        offset: computeScrubberOffsetForIndex(index, SCRUBBER_STEP, items.length),
        animated: !reduceMotion,
      });
    },
    [items.length, reduceMotion],
  );

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<PhotoFilmstripItem>) => (
      <FilmstripSlice
        item={item}
        index={index}
        isActive={index === activeIndex}
        accentPrimary={accent.primary}
        onPressIndex={handlePressIndex}
      />
    ),
    [accent.primary, activeIndex, handlePressIndex],
  );

  if (items.length <= 1) return null;

  return (
    <View style={styles.container}>
      <FlatList
        ref={listRef}
        data={items}
        horizontal
        bounces
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        decelerationRate="fast"
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={5}
        keyExtractor={(item) => item.key}
        extraData={activeIndex}
        getItemLayout={(_, index) => ({
          length: SCRUBBER_STEP,
          offset: SCRUBBER_STEP * index,
          index,
        })}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: sidePadding },
        ]}
        onScrollBeginDrag={() => {
          draggingRef.current = true;
        }}
        onScroll={handleScroll}
        onScrollEndDrag={handleScrollEndDrag}
        onMomentumScrollEnd={settleToCurrent}
        renderItem={renderItem}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: SCRUBBER_ACTIVE_HEIGHT + 8,
    justifyContent: 'center',
  },
  content: {
    alignItems: 'center',
  },
  sliceSlot: {
    width: SCRUBBER_STEP,
    height: SCRUBBER_ACTIVE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SCRUBBER_GAP / 2,
  },
  slice: {
    ...SQUIRCLE,
    width: SCRUBBER_INACTIVE_WIDTH,
    height: SCRUBBER_INACTIVE_HEIGHT,
    borderRadius: RADII.xs / 2,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
  },
  sliceInactive: {
    opacity: 0.72,
    transform: [{ scaleX: 1 }, { scaleY: 1 }],
  },
  sliceActive: {
    borderWidth: 1.5,
    opacity: 1,
    transform: [{ scaleX: ACTIVE_SCALE_X }, { scaleY: ACTIVE_SCALE_Y }],
    zIndex: 2,
  },
});
