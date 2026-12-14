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
import { useEffect, useState } from 'react';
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
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { TaskVideoPlayer } from '@/components/ui/TaskVideoPlayer';
import {
  HERO_BASE_HEIGHT,
  resolveHeroContentPosition,
  resolveHeroHeight,
} from '@/domain/influencer/hero-framing';
import { selectRecentCompletedVideos } from '@/domain/influencer/live-adapters';
import type { InfluencerTask } from '@/domain/influencer/types';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

const HERO_POSTER_FRAMING = { width: 1080, height: 1440 } as const;

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const focused = useIsFocused();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const showToast = useToastStore((s) => s.show);

  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const works = useWorkbenchStore((s) => s.works);
  const syncLiveTasks = useWorkbenchStore((s) => s.syncLiveTasks);

  const recentWorks = selectRecentCompletedVideos(works, 4);

  const [previewWork, setPreviewWork] = useState<InfluencerTask | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);

  const [scaleAnim] = useState(() => new Animated.Value(1));
  const [txAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!focused || dataMode !== 'live' || isGuest) return;
    void syncLiveTasks();
  }, [focused, dataMode, isGuest, syncLiveTasks]);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!focused || previewWork || reduceMotion) {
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
  }, [focused, previewWork, reduceMotion, scaleAnim, txAnim]);

  const heroHeight = resolveHeroHeight(insets.top, windowHeight);
  const heroContentPosition = resolveHeroContentPosition(HERO_POSTER_FRAMING);

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 20, 28) }}
        showsVerticalScrollIndicator={false}
      >
        {/* Fixed Influencer Hero Poster */}
        <View style={[styles.hero, { height: heroHeight }]}>
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { transform: [{ scale: scaleAnim }, { translateX: txAnim }] },
            ]}
          >
            <Image
              source={MEDIA_ASSETS.starmiroGalaVelvet as number}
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
        </View>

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

            {recentWorks.length > 0 ? (
              <View style={styles.recentGrid}>
                {recentWorks.map((item) => (
                  <Pressable
                    key={item.task_id}
                    accessibilityRole="button"
                    accessibilityLabel={`预览成片 ${item.title}`}
                    onPress={() => setPreviewWork(item)}
                    style={({ pressed }) => [styles.recentCard, pressed && styles.pressed]}
                  >
                    {item.image_uri ? (
                      <Image
                        source={item.image_uri}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        contentPosition="top"
                      />
                    ) : (
                      <View style={styles.recentPlaceholder}>
                        <Play size={20} color={COLORS.textSecondary} />
                      </View>
                    )}
                    <GradientScrim
                      stops={[
                        { offset: '50%', color: '#09090B', opacity: 0 },
                        { offset: '100%', color: '#09090B', opacity: 0.84 },
                      ]}
                    />
                    {item.duration_sec ? (
                      <View style={styles.recentDurWrap}>
                        <Text style={styles.recentDur}>{item.duration_sec}s</Text>
                      </View>
                    ) : null}
                  </Pressable>
                ))}
                {Array.from({ length: Math.max(0, 4 - recentWorks.length) }).map((_, idx) => (
                  <View key={`spacer_${idx}`} style={styles.recentSpacer} />
                ))}
              </View>
            ) : (
              <View style={styles.recentEmptyBox}>
                <Text style={styles.recentEmptyText}>
                  生成结果会保存到近期成片，开始第一次创作吧～
                </Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Work Preview Sheet */}
      <BottomSheetModal
        visible={previewWork !== null}
        title={previewWork?.title ?? ''}
        onClose={() => setPreviewWork(null)}
        footer={
          <>
            <InkButton
              label="关闭"
              variant="secondary"
              onPress={() => setPreviewWork(null)}
              style={{ flex: 1 }}
            />
            <InkButton
              label="拍同款"
              icon={<Play size={15} color={COLORS.textOnInk} fill={COLORS.textOnInk} />}
              onPress={() => {
                const target = previewWork;
                setPreviewWork(null);
                const candidateUri =
                  target?.video_uri && !target.video_uri.startsWith('mock://')
                    ? target.video_uri
                    : typeof target?.image_uri === 'string' &&
                        target.image_uri.startsWith('http') &&
                        target.kind === 'video'
                      ? target.image_uri
                      : '';
                if (dataMode === 'live' && !candidateUri) {
                  prepareRemake();
                  showToast('Live 模式请在爆款复刻中选取真实参考视频', 'info');
                  router.push('/remake');
                  return;
                }
                if (target) {
                  prepareRemake({
                    video: {
                      uri: candidateUri || `mock://work-${target.task_id}.mp4`,
                      fileName: target.title,
                      container: 'mp4',
                      durationSec: target.duration_sec ?? 10,
                      rawDurationSec: target.duration_sec ?? 10,
                      width: 1080,
                      height: 1920,
                      cover: target.image_uri ?? (MEDIA_ASSETS.starmiroHomeKnit as number),
                      sourceKind: candidateUri ? 'work' : 'mock',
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
        {previewWork ? (
          <View style={styles.previewBox}>
            {previewWork.video_uri && !previewWork.video_uri.startsWith('mock://') ? (
              <TaskVideoPlayer uri={previewWork.video_uri} />
            ) : (
              <Image
                source={previewWork.image_uri ?? (MEDIA_ASSETS.starmiroHomeKnit as number)}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition="top"
              />
            )}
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
  recentPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentSpacer: {
    flex: 1,
  },
  recentEmptyBox: {
    paddingHorizontal: 16,
    paddingVertical: 22,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentEmptyText: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
    textAlign: 'center',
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
