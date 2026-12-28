import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { computeCompareSplitCardSize } from '@/domain/influencer/styling';
import { useI18n } from '@/stores/locale-store';
import { COLORS, RADII, SQUIRCLE } from '@/theme/tokens';

export type CompareDisplayMode = 'before' | 'split' | 'after';

const SPLIT_CARD_GAP = 10;

interface BeforeAfterCompareProps {
  beforeSource: string | number;
  afterSource: string | number;
  mode: CompareDisplayMode;
  beforeLabel?: string;
  afterLabel?: string;
  onSelectMode?: (nextMode: CompareDisplayMode) => void;
}

interface SingleCompareStageProps {
  mode: 'before' | 'after';
  beforeSource: string | number;
  afterSource: string | number;
  beforeLabel: string;
  afterLabel: string;
}

function SingleCompareStage(props: SingleCompareStageProps) {
  const { mode, beforeSource, afterSource, beforeLabel, afterLabel } = props;
  const [peekingBefore, setPeekingBefore] = useState(false);

  const showingBefore = mode === 'before' || (mode === 'after' && peekingBefore);
  const activeSource = showingBefore ? beforeSource : afterSource;
  const activeLabel = showingBefore ? beforeLabel : afterLabel;

  return (
    <View style={styles.singleRoot}>
      <Pressable
        style={styles.singlePressable}
        disabled={mode !== 'after'}
        accessibilityLabel={activeLabel}
        onPressIn={() => {
          if (mode === 'after') setPeekingBefore(true);
        }}
        onPressOut={() => setPeekingBefore(false)}
      >
        <MediaSlotPreview imageSource={activeSource} accessibilityLabel={activeLabel} />
        <View pointerEvents="none" style={styles.cardFooter}>
          <GradientScrim
            stops={[
              { offset: '0%', color: COLORS.bgApp, opacity: 0 },
              { offset: '55%', color: COLORS.bgApp, opacity: 0.36 },
              { offset: '100%', color: COLORS.bgApp, opacity: 0.74 },
            ]}
          />
          <Text
            style={[styles.cardLabel, !showingBefore && styles.singleLabelRight]}
            numberOfLines={1}
          >
            {activeLabel}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

export function BeforeAfterCompare(props: BeforeAfterCompareProps) {
  const { t } = useI18n();
  const { beforeSource, afterSource, mode, onSelectMode } = props;
  const beforeLabel = props.beforeLabel ?? t('studio.original');
  const afterLabel = props.afterLabel ?? t('studio.styled');

  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (
      width > 0 &&
      height > 0 &&
      (Math.abs(width - containerSize.width) > 1 || Math.abs(height - containerSize.height) > 1)
    ) {
      setContainerSize({ width, height });
    }
  };

  if (mode === 'split') {
    const splitSize = computeCompareSplitCardSize({
      containerWidth: containerSize.width,
      containerHeight: containerSize.height,
      gap: SPLIT_CARD_GAP,
    });
    const hasMeasuredSize = splitSize.cardWidth > 0 && splitSize.cardHeight > 0;
    const measuredFrameStyle = hasMeasuredSize
      ? { width: splitSize.cardWidth, height: splitSize.cardHeight }
      : styles.splitCardFallback;

    const splitCards = [
      {
        key: 'before' as const,
        source: beforeSource,
        label: beforeLabel,
        isAfter: false,
      },
      {
        key: 'after' as const,
        source: afterSource,
        label: afterLabel,
        isAfter: true,
      },
    ];

    return (
      <View style={styles.splitStage} onLayout={handleLayout}>
        <View style={styles.splitRow}>
          {splitCards.map((card) => (
            <Pressable
              key={card.key}
              accessibilityRole="button"
              accessibilityLabel={t('studio.viewCard', { label: card.label })}
              onPress={() => onSelectMode?.(card.key)}
              style={({ pressed }) => [
                styles.splitCard,
                card.isAfter && styles.splitCardAfter,
                measuredFrameStyle,
                pressed && styles.splitCardPressed,
              ]}
            >
              <MediaSlotPreview imageSource={card.source} accessibilityLabel={card.label} />
              <View pointerEvents="none" style={styles.cardFooter}>
                <GradientScrim
                  stops={[
                    { offset: '0%', color: COLORS.bgApp, opacity: 0 },
                    { offset: '55%', color: COLORS.bgApp, opacity: 0.36 },
                    { offset: '100%', color: COLORS.bgApp, opacity: 0.74 },
                  ]}
                />
                <Text style={styles.cardLabel} numberOfLines={1}>
                  {card.label}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  return (
    <SingleCompareStage
      key={mode}
      mode={mode}
      beforeSource={beforeSource}
      afterSource={afterSource}
      beforeLabel={beforeLabel}
      afterLabel={afterLabel}
    />
  );
}

const styles = StyleSheet.create({
  singleRoot: {
    flex: 1,
    width: '100%',
    height: '100%',
    position: 'relative',
    backgroundColor: COLORS.surfaceMedia,
    overflow: 'hidden',
  },
  singlePressable: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  splitStage: {
    flex: 1,
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPLIT_CARD_GAP,
    width: '100%',
  },
  splitCardFallback: {
    flex: 1,
    aspectRatio: 2 / 3,
  },
  splitCard: {
    ...SQUIRCLE,
    position: 'relative',
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
  },
  splitCardAfter: {
    borderColor: COLORS.borderStrong,
  },
  splitCardPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.94,
  },
  cardFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 18,
    paddingBottom: 9,
    paddingHorizontal: 10,
    justifyContent: 'flex-end',
  },
  cardLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  singleLabelRight: {
    textAlign: 'right',
  },
});
