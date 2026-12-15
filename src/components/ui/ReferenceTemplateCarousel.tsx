import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { VideoView, useVideoPlayer, type VideoPlayer } from 'expo-video';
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

function applyPlayerMute(player: VideoPlayer, muted: boolean) {
  player.muted = muted;
}

function CarouselVideoOverlay({
  uri,
  active,
  muted,
}: {
  uri: string;
  active: boolean;
  muted: boolean;
}) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = muted;
    if (active) {
      instance.play();
    }
  });

  useEffect(() => {
    try {
      applyPlayerMute(player, muted);
    } catch {
      // Native player may already be released during rapid card switching.
    }
  }, [player, muted]);

  useEffect(() => {
    try {
      if (active) {
        player.play();
      } else {
        player.pause();
      }
    } catch {
      // Native player may already be released during rapid card switching.
    }
  }, [player, active]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
      />
    </View>
  );
}

export function ReferenceTemplateCarousel(props: ReferenceTemplateCarouselProps) {
  const [index, setIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);

  const [scaleAnim] = useState(() => new Animated.Value(1));
  const [txAnim] = useState(() => new Animated.Value(0));
  const elapsedRef = useRef(0);

  const count = props.items.length;
  const safeIndex = count > 0 ? ((index % count) + count) % count : 0;
  const current = props.items[safeIndex] ?? props.items[0];

  const remoteVideoUrl =
    typeof current?.remoteVideoUrl === 'string' &&
    current.remoteVideoUrl.startsWith('https://')
      ? current.remoteVideoUrl
      : null;
  const hasVideoPreview = Boolean(props.active && remoteVideoUrl);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!props.active || reduceMotion || hasVideoPreview) {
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
  }, [props.active, reduceMotion, hasVideoPreview, scaleAnim, txAnim]);

  useEffect(() => {
    if (!props.active || hasVideoPreview || count <= 1) return;
    const timer = setInterval(() => {
      elapsedRef.current += 500;
      if (elapsedRef.current >= SLIDE_INTERVAL_MS) {
        elapsedRef.current = 0;
        setIndex((prev) => (prev + 1) % count);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [props.active, hasVideoPreview, count]);

  useEffect(() => {
    elapsedRef.current = 0;
  }, [safeIndex]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) >= 36 && count > 1) {
            void Haptics.selectionAsync().catch(() => undefined);
            setIndex((prev) => (prev + (g.dx < 0 ? 1 : -1) + count) % count);
          }
        },
      }),
    [count],
  );

  if (!current) return null;

  const stepBy = (delta: number) => {
    if (count <= 1) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setIndex((prev) => (prev + delta + count) % count);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.card} {...panResponder.panHandlers}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="切换下一条参考视频模板"
          onPress={() => stepBy(1)}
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

          {hasVideoPreview && remoteVideoUrl ? (
            <CarouselVideoOverlay
              key={remoteVideoUrl}
              uri={remoteVideoUrl}
              active={props.active}
              muted={muted}
            />
          ) : null}
        </Pressable>

        <View pointerEvents="none" style={styles.durationPill}>
          <Text style={styles.durationText}>{current.duration}s</Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={muted ? '开启声音' : '静音'}
          hitSlop={6}
          onPress={() => setMuted((m) => !m)}
          style={({ pressed }) => [styles.muteBtn, pressed && styles.pressed]}
        >
          {muted ? (
            <VolumeX size={18} color="#FFFFFF" />
          ) : (
            <Volume2 size={18} color="#FFFFFF" />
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    marginBottom: 2,
  },
  card: {
    width: 248,
    height: 314,
    borderRadius: RADII.media,
    overflow: 'hidden',
    backgroundColor: '#14161B',
  },
  durationPill: {
    position: 'absolute',
    top: 10,
    left: 10,
    zIndex: 3,
    height: 24,
    paddingHorizontal: 9,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.56)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
    justifyContent: 'center',
  },
  durationText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  muteBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 3,
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.48)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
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
  pressed: {
    transform: [{ scale: 0.92 }],
  },
});
