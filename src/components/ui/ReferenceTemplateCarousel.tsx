import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { VideoView, useVideoPlayer, type VideoPlayer } from 'expo-video';
import { Volume2, VolumeX } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { FULL_BLEED_VIDEO_STYLE } from '@/components/ui/AmbientMediaImage';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { localizeTemplateTitle } from '@/domain/influencer/mock-catalog-en';
import { useLocale, useT } from '@/i18n';
import type { HeroTemplateItem } from '@/services/api/starmiro-catalog';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';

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
    if (Platform.OS !== 'web') {
      try {
        instance.bufferOptions = {
          preferredForwardBufferDuration: 2,
          maxBufferBytes: 6 * 1024 * 1024,
        };
      } catch {
        // Ignore unsupported buffer options on older runtimes.
      }
    }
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
        style={FULL_BLEED_VIDEO_STYLE}
        contentFit="cover"
        nativeControls={false}
        playsInline
      />
    </View>
  );
}

export function ReferenceTemplateCarousel(props: ReferenceTemplateCarouselProps) {
  const { reduceMotion } = useAccessibilityPrefs();
  const [index, setIndex] = useState(0);
  const [muted, setMuted] = useState(true);

  const [scaleAnim] = useState(() => new Animated.Value(1));
  const [txAnim] = useState(() => new Animated.Value(0));

  const count = props.items.length;
  const safeIndex = count > 0 ? ((index % count) + count) % count : 0;
  const current = props.items[safeIndex] ?? props.items[0];

  const remoteVideoUrl =
    typeof current?.remoteVideoUrl === 'string' &&
    current.remoteVideoUrl.startsWith('https://')
      ? current.remoteVideoUrl
      : null;
  const hasVideoPreview = Boolean(remoteVideoUrl);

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
    const timer = setTimeout(() => {
      setIndex((prev) => (prev + 1) % count);
    }, SLIDE_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [props.active, hasVideoPreview, count, safeIndex]);

  const t = useT();
  const locale = useLocale();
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
          accessibilityLabel={t('viewer.nextTemplateA11y')}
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
              cachePolicy="memory-disk"
              enforceEarlyResizing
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

        <GlassSurface variant="clear" interactive style={styles.muteShell}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={muted ? t('viewer.enableAudio') : t('viewer.mute')}
            onPress={() => setMuted((m) => !m)}
            style={({ pressed }) => [styles.muteBtn, pressed && styles.pressed]}
          >
            {muted ? (
              <VolumeX size={18} color={COLORS.textPrimary} />
            ) : (
              <Volume2 size={18} color={COLORS.textPrimary} />
            )}
          </Pressable>
        </GlassSurface>

        <GlassSurface variant="chrome" style={styles.frostedBar}>
          <Text style={styles.title} numberOfLines={1}>
            {localizeTemplateTitle(current.id, current.title, locale)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('viewer.remakeTemplateA11y', {
              title: localizeTemplateTitle(current.id, current.title, locale),
            })}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              props.onApply(current);
            }}
            style={({ pressed }) => [styles.remakeBtn, pressed && styles.remakePressed]}
          >
            <Text style={styles.remakeLabel}>{t('viewer.remakeCta')}</Text>
          </Pressable>
        </GlassSurface>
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
    ...SQUIRCLE,
    width: 248,
    height: 314,
    borderRadius: RADII.media,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
  },
  muteShell: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 3,
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
  },
  muteBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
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
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 16,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.glassButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  remakePressed: {
    backgroundColor: COLORS.grabber,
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
