import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import {
  ChevronRight,
  Download,
  Gem,
  Play,
  Plus,
  Shirt,
  Sparkles,
  User,
  UserCheck,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import {
  HERO_BASE_HEIGHT,
  resolveHeroContentPosition,
  resolveHeroHeight,
} from '@/domain/influencer/hero-framing';
import {
  HERO_TEMPLATES,
  RECENT_REEL,
  type RecentReelItem,
} from '@/services/api/starmiro-catalog';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

const HERO_SLIDE_MS = 3800;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const focused = useIsFocused();
  const dataMode = useAuthStore((s) => s.dataMode);
  const showToast = useToastStore((s) => s.show);

  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const liveExploreHero = useWorkbenchStore((s) => s.liveExploreHero);
  const liveExploreTemplates = useWorkbenchStore((s) => s.liveExploreTemplates);

  const heroList =
    dataMode === 'live' && liveExploreHero.length > 0 ? liveExploreHero : HERO_TEMPLATES;
  const recentList: RecentReelItem[] =
    dataMode === 'live' && liveExploreTemplates.length > 0
      ? liveExploreTemplates.slice(0, 4).map((t) => ({
          id: t.id,
          name: t.title,
          duration: t.duration,
          coverAsset: t.coverAsset,
          remoteVideoUrl: t.remoteVideoUrl,
          width: t.width,
          height: t.height,
          fps: t.fps,
        }))
      : RECENT_REEL;

  const [heroIndex, setHeroIndex] = useState(0);
  const [previewItem, setPreviewItem] = useState<RecentReelItem | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);

  const elapsedRef = useRef(0);
  const [scaleAnim] = useState(() => new Animated.Value(1));
  const [txAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!focused || previewItem || reduceMotion) {
      scaleAnim.setValue(1);
      txAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(scaleAnim, {
            toValue: 1.05,
            duration: 6000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(txAnim, {
            toValue: -4,
            duration: 6000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(scaleAnim, {
            toValue: 1,
            duration: 6000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(txAnim, {
            toValue: 0,
            duration: 6000,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [focused, previewItem, reduceMotion, scaleAnim, txAnim]);

  useEffect(() => {
    if (!focused || previewItem) return;
    const timer = setInterval(() => {
      elapsedRef.current += 500;
      if (elapsedRef.current >= HERO_SLIDE_MS) {
        elapsedRef.current = 0;
        setHeroIndex((prev) => (prev + 1) % heroList.length);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [focused, previewItem, heroList.length]);

  const safeHeroIndex = heroList.length > 0 ? heroIndex % heroList.length : 0;
  const currentHero = heroList[safeHeroIndex] ?? heroList[0];
  const heroHeight = resolveHeroHeight(insets.top, windowHeight);
  const heroContentPosition = resolveHeroContentPosition(currentHero);

  const handleOpenHeroTemplate = () => {
    if (dataMode === 'live') {
      if (currentHero.remoteVideoUrl) {
        prepareRemake({
          video: {
            uri: currentHero.remoteVideoUrl,
            fileName: currentHero.title,
            container: 'mp4',
            durationSec: currentHero.duration,
            rawDurationSec: currentHero.duration,
            width: currentHero.width ?? 1080,
            height: currentHero.height ?? 1920,
            fps: currentHero.fps ?? 30,
            cover: currentHero.coverAsset,
            sourceKind: 'explore',
          },
        });
        showToast(`已将「${currentHero.title}」加入参考视频`, 'success');
        router.push('/remake');
        return;
      }
      prepareRemake();
      showToast('Live 模式请在爆款复刻中选取真实参考视频', 'info');
      router.push('/remake');
      return;
    }
    prepareRemake({
      video: {
        uri: `mock://${currentHero.id}.mp4`,
        fileName: currentHero.title,
        container: 'mp4',
        durationSec: currentHero.duration,
        rawDurationSec: currentHero.duration,
        width: 1080,
        height: 1920,
        cover: currentHero.coverAsset,
        sourceKind: 'mock',
      },
    });
    showToast(`已将「${currentHero.title}」加入参考视频`, 'success');
    router.push('/remake');
  };

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 20, 28) }}
        showsVerticalScrollIndicator={false}
      >
        {/* Pure Dynamic Hero Showcase */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="点击将当前动态灵感模板加入参考视频"
          onPress={handleOpenHeroTemplate}
          style={[styles.hero, { height: heroHeight }]}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { transform: [{ scale: scaleAnim }, { translateX: txAnim }] },
            ]}
          >
            <Image
              source={currentHero.coverAsset}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              contentPosition={heroContentPosition}
            />
          </Animated.View>

          <GradientScrim
            stops={[
              { offset: '0%', color: '#09090B', opacity: 0.58 },
              { offset: '26%', color: '#09090B', opacity: 0 },
              { offset: '68%', color: '#09090B', opacity: 0 },
              { offset: '88%', color: '#09090B', opacity: 0.68 },
              { offset: '100%', color: '#09090B', opacity: 1 },
            ]}
          />

          <View style={styles.heroDots}>
            {heroList.map((item, idx) => {
              const active = idx === safeHeroIndex;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`灵感模板 ${idx + 1}`}
                  onPress={(e) => {
                    e.stopPropagation();
                    elapsedRef.current = 0;
                    setHeroIndex(idx);
                  }}
                  hitSlop={8}
                  style={[styles.heroDot, active && styles.heroDotActive]}
                />
              );
            })}
          </View>
        </Pressable>

        {/* Top Navbar Floating over Hero */}
        <View style={[styles.navbar, { top: Math.max(insets.top + 6, 14) }]}>
          <Text style={styles.brandTitle}>星镜拍</Text>
          <View style={styles.navActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="充值星钻"
              onPress={() => router.push('/recharge')}
              style={({ pressed }) => [styles.circleBtn, styles.diamondBtn, pressed && styles.pressed]}
            >
              <Gem size={20} color={COLORS.brandRose} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="我的"
              onPress={() => router.push('/me')}
              style={({ pressed }) => [styles.circleBtn, pressed && styles.pressed]}
            >
              <User size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>
        </View>

        {/* Home Body Overlapping Hero Fade */}
        <View style={styles.body}>
          {/* Dual Primary White Action Cards */}
          <View style={styles.primaryDuoRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="爆款复刻"
              onPress={() => {
                prepareRemake();
                router.push('/remake');
              }}
              style={({ pressed }) => [styles.whiteCard, pressed && styles.whiteCardPressed]}
            >
              <View style={styles.whiteCardIconBox}>
                <Plus size={18} color="#FFFFFF" strokeWidth={2.3} />
              </View>
              <Text style={styles.whiteCardLabel}>爆款复刻</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="形象设计"
              onPress={() => {
                prepareStudio('fresh');
                router.push('/identity-studio');
              }}
              style={({ pressed }) => [styles.whiteCard, pressed && styles.whiteCardPressed]}
            >
              <View style={styles.whiteCardIconBox}>
                <Sparkles size={18} color="#FFFFFF" strokeWidth={2} />
              </View>
              <Text style={styles.whiteCardLabel}>形象设计</Text>
            </Pressable>
          </View>

          {/* 4 Quick Streamer Tools */}
          <View style={styles.toolsRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="我的形象"
              onPress={() => router.push('/identities')}
              style={({ pressed }) => [styles.toolTile, pressed && styles.pressed]}
            >
              <UserCheck size={22} color={COLORS.textPrimary} strokeWidth={1.8} />
              <Text style={styles.toolLabel} numberOfLines={1}>
                我的形象
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="视频提取"
              onPress={() => router.push('/extract')}
              style={({ pressed }) => [styles.toolTile, pressed && styles.pressed]}
            >
              <Download size={22} color={COLORS.textPrimary} strokeWidth={1.8} />
              <Text style={styles.toolLabel} numberOfLines={1}>
                视频提取
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="妆造精修"
              onPress={() => {
                prepareStudio('prefill');
                router.push('/identity-studio');
              }}
              style={({ pressed }) => [styles.toolTile, pressed && styles.pressed]}
            >
              <Sparkles size={22} color={COLORS.textPrimary} strokeWidth={1.8} />
              <Text style={styles.toolLabel} numberOfLines={1}>
                妆造精修
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="高定换装"
              onPress={() => {
                prepareRemake({ styleDim: 'outfit', scrollToStyle: true });
                router.push('/remake');
              }}
              style={({ pressed }) => [styles.toolTile, pressed && styles.pressed]}
            >
              <Shirt size={22} color={COLORS.textPrimary} strokeWidth={1.8} />
              <Text style={styles.toolLabel} numberOfLines={1}>
                高定换装
              </Text>
            </Pressable>
          </View>

          {/* Recent Reel Strip */}
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>近期成片</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="全部作品"
                onPress={() => router.push('/works')}
                style={({ pressed }) => [styles.sectionLink, pressed && styles.pressed]}
              >
                <Text style={styles.sectionLinkText}>全部</Text>
                <ChevronRight size={15} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.recentGrid}>
              {recentList.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`预览成片 ${item.name}`}
                  onPress={() => setPreviewItem(item)}
                  style={({ pressed }) => [styles.recentCard, pressed && styles.pressed]}
                >
                  <Image
                    source={item.coverAsset}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    contentPosition="top"
                  />
                  <GradientScrim
                    stops={[
                      { offset: '50%', color: '#09090B', opacity: 0 },
                      { offset: '100%', color: '#09090B', opacity: 0.84 },
                    ]}
                  />
                  <View style={styles.recentDurWrap}>
                    <Text style={styles.recentDur}>{item.duration}s</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Work Preview Sheet */}
      <BottomSheetModal
        visible={previewItem !== null}
        title={previewItem?.name ?? ''}
        onClose={() => setPreviewItem(null)}
        footer={
          <>
            <InkButton
              label="关闭"
              variant="secondary"
              onPress={() => setPreviewItem(null)}
              style={{ flex: 1 }}
            />
            <InkButton
              label="拍同款"
              icon={<Play size={15} color={COLORS.textOnInk} fill={COLORS.textOnInk} />}
              onPress={() => {
                const target = previewItem;
                setPreviewItem(null);
                if (dataMode === 'live') {
                  if (target?.remoteVideoUrl) {
                    prepareRemake({
                      video: {
                        uri: target.remoteVideoUrl,
                        fileName: target.name,
                        container: 'mp4',
                        durationSec: target.duration,
                        rawDurationSec: target.duration,
                        width: target.width ?? 1080,
                        height: target.height ?? 1920,
                        fps: target.fps ?? 30,
                        cover: target.coverAsset,
                        sourceKind: 'explore',
                      },
                    });
                    showToast(`已将「${target.name}」加入参考视频`, 'success');
                    router.push('/remake');
                    return;
                  }
                  prepareRemake();
                  showToast('Live 模式请在爆款复刻中选取真实参考视频', 'info');
                  router.push('/remake');
                  return;
                }
                if (target) {
                  prepareRemake({
                    video: {
                      uri: `mock://${target.id}.mp4`,
                      fileName: target.name,
                      container: 'mp4',
                      durationSec: target.duration,
                      rawDurationSec: target.duration,
                      width: 1080,
                      height: 1920,
                      cover: target.coverAsset,
                      sourceKind: 'mock',
                    },
                  });
                }
                router.push('/remake');
              }}
              style={{ flex: 1 }}
            />
          </>
        }
      >
        {previewItem ? (
          <View style={styles.previewBox}>
            <Image
              source={previewItem.coverAsset}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              contentPosition="top"
            />
          </View>
        ) : null}
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  scroll: {
    flex: 1,
  },
  hero: {
    height: HERO_BASE_HEIGHT,
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#120B16',
  },
  navbar: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 0.4,
    color: COLORS.textPrimary,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  navActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  circleBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(14, 14, 18, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  diamondBtn: {
    backgroundColor: 'rgba(20, 14, 22, 0.68)',
    borderColor: COLORS.brandRoseBorder,
  },
  heroDots: {
    position: 'absolute',
    bottom: 58,
    left: 0,
    right: 0,
    zIndex: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroDot: {
    width: 6,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.34)',
  },
  heroDotActive: {
    width: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  body: {
    marginTop: -44,
    paddingHorizontal: 16,
    gap: 14,
  },
  primaryDuoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  whiteCard: {
    flex: 1,
    height: 104,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: RADII.media,
    backgroundColor: COLORS.surfaceInk,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 6,
  },
  whiteCardPressed: {
    backgroundColor: COLORS.surfaceInkHover,
    transform: [{ scale: 0.97 }],
  },
  whiteCardIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#121216',
    alignItems: 'center',
    justifyContent: 'center',
  },
  whiteCardLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textOnInk,
  },
  toolsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  toolTile: {
    flex: 1,
    height: 76,
    paddingHorizontal: 4,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceTile,
    borderWidth: 1,
    borderColor: COLORS.surfaceTileBorder,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  toolLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.92)',
  },
  section: {
    gap: 10,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  sectionLink: {
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 8,
    marginVertical: -6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  sectionLinkText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  recentGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  recentCard: {
    flex: 1,
    aspectRatio: 9 / 14,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  recentDurWrap: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
  },
  recentDur: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  previewBox: {
    height: 340,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
