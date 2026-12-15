import { Image } from 'expo-image';
import { MoveHorizontal } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { COLORS, RADII } from '@/theme/tokens';

export type CompareDisplayMode = 'before' | 'split' | 'after';

interface BeforeAfterCompareProps {
  beforeSource: string | number;
  afterSource: string | number;
  mode: CompareDisplayMode;
  beforeLabel?: string;
  afterLabel?: string;
}

export function BeforeAfterCompare(props: BeforeAfterCompareProps) {
  const { beforeSource, afterSource, mode } = props;
  const beforeLabel = props.beforeLabel ?? '原片';
  const afterLabel = props.afterLabel ?? '定妆';

  const [containerWidth, setContainerWidth] = useState(0);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const widthRef = useRef(0);
  const startPageXRef = useRef(0);
  const startRatioRef = useRef(0.5);

  const handleLayout = (e: LayoutChangeEvent) => {
    const nextWidth = e.nativeEvent.layout.width;
    widthRef.current = nextWidth;
    if (nextWidth > 0 && Math.abs(nextWidth - containerWidth) > 1) {
      setContainerWidth(nextWidth);
    }
  };

  const handleGrant = (e: GestureResponderEvent) => {
    startPageXRef.current = e.nativeEvent.pageX;
    startRatioRef.current = splitRatio;
  };

  const handleMove = (e: GestureResponderEvent) => {
    const w = widthRef.current;
    if (w <= 0) return;
    const dx = e.nativeEvent.pageX - startPageXRef.current;
    setSplitRatio(Math.max(0.06, Math.min(0.94, startRatioRef.current + dx / w)));
  };

  const effectiveRatio = mode === 'before' ? 1 : mode === 'after' ? 0 : splitRatio;
  const effectiveAfterLeft = containerWidth > 0 ? containerWidth * effectiveRatio : 0;

  return (
    <View
      style={styles.root}
      onLayout={handleLayout}
      onStartShouldSetResponder={() => mode === 'split'}
      onMoveShouldSetResponder={() => mode === 'split'}
      onResponderTerminationRequest={() => false}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
    >
      <Image
        source={beforeSource}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition="top"
      />

      {mode === 'after' ? (
        <Image
          source={afterSource}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="top"
        />
      ) : mode === 'split' && containerWidth > 0 ? (
        <View
          pointerEvents="none"
          style={[
            styles.afterClip,
            {
              left: effectiveAfterLeft,
              width: Math.max(0, containerWidth - effectiveAfterLeft),
            },
          ]}
        >
          <Image
            source={afterSource}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: -effectiveAfterLeft,
              width: containerWidth,
              height: '100%',
            }}
            contentFit="cover"
            contentPosition="top"
          />
        </View>
      ) : null}

      {mode === 'split' && containerWidth > 0 ? (
        <View pointerEvents="none" style={[styles.divider, { left: effectiveAfterLeft - 1 }]}>
          <View style={styles.handle}>
            <MoveHorizontal size={18} color={COLORS.textOnInk} />
          </View>
        </View>
      ) : null}

      {mode !== 'after' ? (
        <View pointerEvents="none" style={[styles.labelPill, styles.labelLeft]}>
          <Text style={styles.labelText}>{beforeLabel}</Text>
        </View>
      ) : null}

      {mode !== 'before' ? (
        <View pointerEvents="none" style={[styles.labelPill, styles.labelRight]}>
          <Text style={styles.labelText} numberOfLines={1}>
            {afterLabel}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    position: 'relative',
    backgroundColor: COLORS.surfaceMedia,
    overflow: 'hidden',
  },
  afterClip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    overflow: 'hidden',
  },
  divider: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: COLORS.surfaceInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 40,
    height: 40,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelPill: {
    position: 'absolute',
    top: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(12, 12, 16, 0.78)',
    maxWidth: 132,
  },
  labelLeft: {
    left: 12,
  },
  labelRight: {
    right: 12,
  },
  labelText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
