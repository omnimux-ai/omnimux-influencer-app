import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Volume2, VolumeX } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { HeroTemplateItem } from '@/services/api/starmiro-catalog';
import { COLORS, RADII } from '@/theme/tokens';

interface ReferenceTemplateCarouselProps {
  items: HeroTemplateItem[];
  active: boolean;
  onApply: (item: HeroTemplateItem) => void;
}

const SLIDE_INTERVAL_MS = 4500;

export function ReferenceTemplateCarousel(props: ReferenceTemplateCarouselProps) {
  const [index, setIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  const [scaleAnim] = useState(() => new Animated.Value(1));
  const [txAnim] = useState(() => new Animated.Value(0));
  const elapsedRef = useRef(0);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!props.active || reduceMotion) {
      scaleAnim.setValue(1);
      txAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(scaleAnim, {
            toValue: 1.07,
            duration: 5800,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(txAnim, {
            toValue: -4,
            duration: 5800,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(scaleAnim, {
            toValue: 1,
            duration: 5800,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(txAnim, {
            toValue: 0,
            duration: 5800,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [props.active, reduceMotion, scaleAnim, txAnim]);

  useEffect(() => {
    if (!props.active) return;
    const timer = setInterval(() => {
      elapsedRef.current += 500;
      if (elapsedRef.current >= SLIDE_INTERVAL_MS) {
        elapsedRef.current = 0;
        setIndex((prev) => (prev + 1) % props.items.length);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [props.active, props.items.length]);

  useEffect(() => {
    elapsedRef.current = 0;
  }, [index]);

  const count = props.items.length;
  const safeIndex = count > 0 ? index % count : 0;
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) >= 36 && count > 0) {
            setIndex((prev) => (prev + (g.dx < 0 ? 1 : -1) + count) % count);
          }
        },
      }),
    [count],
  );

  const current = props.items[safeIndex] ?? props.items[0];
  if (!current) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.card} {...panResponder.panHandlers}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="切换下一条参考视频模板"
          onPress={() => setIndex((prev) => (prev + 1) % props.items.length)}
          style={StyleSheet.absoluteFill}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { transform: [{ scale: scaleAnim }, { translateX: txAnim }] },
            ]}
          >
            <Image
              source={current.coverAsset}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              contentPosition="top"
            />
          </Animated.View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={muted ? '开启声音' : '静音'}
          onPress={() => setMuted((m) => !m)}
          style={({ pressed }) => [styles.muteBtn, pressed && styles.pressed]}
        >
          {muted ? (
            <VolumeX size={20} color="#FFFFFF" />
          ) : (
            <Volume2 size={20} color="#FFFFFF" />
          )}
        </Pressable>

        <View style={styles.frostedBar}>
          <Text style={styles.title} numberOfLines={1}>
            {current.title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`做同款 ${current.title}`}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              props.onApply(current);
            }}
            style={({ pressed }) => [styles.remakeBtn, pressed && styles.remakePressed]}
          >
            <Text style={styles.remakeLabel}>做同款</Text>
          </Pressable>
        </View>
      </View>

      {props.items.length > 8 ? (
        <View style={styles.counterPill}>
          <Text style={styles.counterText}>
            {safeIndex + 1} / {props.items.length}
          </Text>
        </View>
      ) : (
        <View style={styles.dots}>
          {props.items.map((item, idx) => {
            const active = idx === safeIndex;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`模板 ${idx + 1}`}
                onPress={() => setIndex(idx)}
                hitSlop={8}
                style={[styles.dot, active && styles.dotActive]}
              />
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: 12,
    marginBottom: 2,
  },
  card: {
    width: 248,
    height: 314,
    borderRadius: RADII.media,
    overflow: 'hidden',
    backgroundColor: '#14161B',
  },
  muteBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 3,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frostedBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 4,
    height: 60,
    paddingLeft: 14,
    paddingRight: 12,
    backgroundColor: COLORS.glassBar,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.glassBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  remakeBtn: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: COLORS.glassButton,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  remakePressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    transform: [{ scale: 0.96 }],
  },
  remakeLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  dotActive: {
    backgroundColor: '#FFFFFF',
  },
  counterPill: {
    height: 22,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    justifyContent: 'center',
  },
  counterText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    transform: [{ scale: 0.92 }],
  },
});
