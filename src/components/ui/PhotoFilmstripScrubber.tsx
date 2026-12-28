import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import {
  AmbientMediaImage,
  type AmbientMediaSource,
} from '@/components/ui/AmbientMediaImage';
import {
  SCRUBBER_ACTIVE_GAP,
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
import { useI18n } from '@/stores/locale-store';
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

/**
 * Centered iOS Photos style continuous filmstrip scrubber that tracks and drives
 * horizontal fullscreen gallery paging with haptic ticks per frame crossed.
 */
export function PhotoFilmstripScrubber(props: PhotoFilmstripScrubberProps) {
  const { t } = useI18n();
  const { items, activeIndex, viewportWidth, reduceMotion, onSelectIndex } = props;
  const accent = useThemeAccent();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const draggingRef = useRef(false);
  const hasMountedRef = useRef(false);
  const lastReportedIndexRef = useRef(activeIndex);

  const sidePadding = Math.max(0, (viewportWidth - SCRUBBER_ACTIVE_SLOT) / 2);

  useEffect(() => {
    lastReportedIndexRef.current = activeIndex;
    if (draggingRef.current) return;
    const x = computeScrubberOffsetForIndex(activeIndex, SCRUBBER_STEP, items.length);
    const shouldAnimate = hasMountedRef.current && !reduceMotion;
    hasMountedRef.current = true;
    scrollRef.current?.scrollTo({ x, animated: shouldAnimate });
  }, [activeIndex, items.length, reduceMotion]);

  const settleToCurrent = () => {
    draggingRef.current = false;
    const x = computeScrubberOffsetForIndex(
      lastReportedIndexRef.current,
      SCRUBBER_STEP,
      items.length,
    );
    scrollRef.current?.scrollTo({ x, animated: !reduceMotion });
  };

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!draggingRef.current) return;
    const nextIdx = resolveScrubberIndexFromOffset(
      event.nativeEvent.contentOffset.x,
      SCRUBBER_STEP,
      items.length,
    );
    if (nextIdx !== lastReportedIndexRef.current) {
      lastReportedIndexRef.current = nextIdx;
      void Haptics.selectionAsync().catch(() => undefined);
      onSelectIndex(nextIdx);
    }
  };

  const handleScrollEndDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const vx = event.nativeEvent.velocity?.x ?? 0;
    if (Math.abs(vx) < 0.05) {
      settleToCurrent();
    }
  };

  if (items.length <= 1) return null;

  return (
    <View style={styles.container}>
      <ScrollView
        ref={scrollRef}
        horizontal
        bounces
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        decelerationRate="fast"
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
      >
        {items.map((item, index) => {
          const isActive = index === activeIndex;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={item.accessibilityLabel ?? t('common.switchToPhotoIndex', { index: index + 1 })}
              accessibilityState={{ selected: isActive }}
              hitSlop={4}
              onPress={() => {
                if (index === lastReportedIndexRef.current) return;
                draggingRef.current = false;
                lastReportedIndexRef.current = index;
                void Haptics.selectionAsync().catch(() => undefined);
                onSelectIndex(index);
                scrollRef.current?.scrollTo({
                  x: computeScrubberOffsetForIndex(index, SCRUBBER_STEP, items.length),
                  animated: !reduceMotion,
                });
              }}
              style={[
                styles.slice,
                isActive
                  ? [
                      styles.sliceActive,
                      {
                        borderColor: item.isMarked ? accent.primary : COLORS.textPrimary,
                      },
                    ]
                  : styles.sliceInactive,
              ]}
            >
              <AmbientMediaImage
                source={item.source}
                fit={item.useContain ? 'ambient-contain' : 'cover'}
                contentPosition={item.useContain ? 'center' : 'top'}
                blurRadius={4}
              />
            </Pressable>
          );
        })}
      </ScrollView>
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
  slice: {
    ...SQUIRCLE,
    borderRadius: RADII.xs / 2,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
  },
  sliceInactive: {
    width: SCRUBBER_INACTIVE_WIDTH,
    height: SCRUBBER_INACTIVE_HEIGHT,
    marginHorizontal: SCRUBBER_GAP / 2,
    opacity: 0.72,
  },
  sliceActive: {
    width: SCRUBBER_ACTIVE_WIDTH,
    height: SCRUBBER_ACTIVE_HEIGHT,
    marginHorizontal: SCRUBBER_ACTIVE_GAP,
    borderWidth: 1.5,
    opacity: 1,
  },
});
