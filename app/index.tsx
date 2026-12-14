import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import {
  ChevronRight,
  Download,
  Gem,
  Play,
  Plus,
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

  const recentWorks = selectRecentCompletedVideos(works, 8);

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

  const renderAllWorksButton = (railPositionStyle?: typeof styles.recentAllRailDocked) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="全部作品"
      onPress={() => router.push('/works')}
      style={({ pressed }) => [
        styles.recentAllRail,
        railPositionStyle,
        pressed && styles.recentAllRailPressed,
      ]}
    >
      <View style={styles.recentAllChars}>
        <Text style={styles.recentAllText}>全</Text>
        <Text style={styles.recentAllText}>部</Text>
      </View>
      <View style={styles.recentAllIconCircle}>
        <ChevronRight size={13} color={COLORS.textPrimary} strokeWidth={2.2} />
      </View>
    </Pressable>
  );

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
          {/* Row 1: Asymmetric Primary (爆款复刻) vs Secondary (形象设计) Creation Actions */}
          <View style={styles.heroActionRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="爆款复刻"
              onPress={() => {
                prepareRemake();
                router.push('/remake');
              }}
              style={({ pressed }) => [styles.primaryCard, pressed && styles.primaryCardPressed]}
            >
              <View style={styles.primaryIconBox}>
                <Plus size={18} color={COLORS.surfaceInk} strokeWidth={2.4} />
              </View>
              <View style={styles.primaryCardFoot}>
                <Text style={styles.primaryCardLabel} numberOfLines={1}>
                  爆款复刻
                </Text>
                <ChevronRight size={17} color={COLORS.textOnInkMuted} strokeWidth={2.1} />
              </View>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="形象设计"
              onPress={() => {
                prepareStudio('fresh');
                router.push('/identity-studio');
              }}
              style={({ pressed }) => [styles.secondaryCard, pressed && styles.secondaryCardPressed]}
            >
              <View style={styles.secondaryIconBox}>
                <Sparkles size={17} color={COLORS.textPrimary} strokeWidth={2} />
              </View>
              <Text style={styles.secondaryCardLabel} numberOfLines={1}>
                形象设计
              </Text>
            </Pressable>
          </View>

          {/* Row 2: Recent Works Portrait Strip (No Section Title, Docked Vertical 全部 Button) */}
          {recentWorks.length > 0 ? (
            <View style={styles.recentStripWrap}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.recentScrollContent}
              >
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
                  </Pressable>
                ))}
              </ScrollView>

              <View pointerEvents="none" style={styles.recentFadeMask}>
                <GradientScrim
                  direction="horizontal"
                  stops={[
                    { offset: '0%', color: COLORS.bgApp, opacity: 0 },
                    { offset: '46%', color: COLORS.bgApp, opacity: 0.86 },
                    { offset: '70%', color: COLORS.bgApp, opacity: 1 },
                    { offset: '100%', color: COLORS.bgApp, opacity: 1 },
                  ]}
                />
              </View>

              {renderAllWorksButton(styles.recentAllRailDocked)}
            </View>
          ) : (
            <View style={styles.recentEmptyRow}>
              <View style={styles.recentEmptyBox}>
                <Text style={styles.recentEmptyText}>
                  生成结果会保存到近期成片，开始第一次创作吧～
                </Text>
              </View>
              {renderAllWorksButton()}
            </View>
          )}

          {/* Row 3: Popular Tools */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>热门工具</Text>
            <View style={styles.toolsRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="我的形象"
                onPress={() => router.push('/identities')}
                style={({ pressed }) => [styles.toolCard, pressed && styles.toolCardPressed]}
              >
                <View style={styles.toolCardLead}>
                  <View style={styles.toolIconBox}>
                    <UserCheck size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
                  </View>
                  <Text style={styles.toolLabel} numberOfLines={1}>
                    我的形象
                  </Text>
                </View>
                <ChevronRight size={15} color={COLORS.textMuted} strokeWidth={2} />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="视频提取"
                onPress={() => router.push('/extract')}
                style={({ pressed }) => [styles.toolCard, pressed && styles.toolCardPressed]}
              >
                <View style={styles.toolCardLead}>
                  <View style={styles.toolIconBox}>
                    <Download size={18} color={COLORS.textPrimary} strokeWidth={1.9} />
                  </View>
                  <Text style={styles.toolLabel} numberOfLines={1}>
                    视频提取
                  </Text>
                </View>
                <ChevronRight size={15} color={COLORS.textMuted} strokeWidth={2} />
              </Pressable>
            </View>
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
    marginTop: -40,
    paddingHorizontal: 16,
    gap: 18,
  },
  heroActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryCard: {
    flex: 1.55,
    minHeight: 84,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: RADII.media,
    backgroundColor: COLORS.surfaceInk,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 6,
  },
  primaryCardPressed: {
    backgroundColor: COLORS.surfaceInkHover,
    transform: [{ scale: 0.97 }],
  },
  primaryIconBox: {
    width: 34,
    height: 34,
    borderRadius: RADII.track,
    backgroundColor: COLORS.textOnInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  primaryCardLabel: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.2,
    color: COLORS.textOnInk,
    flexShrink: 1,
  },
  secondaryCard: {
    flex: 1,
    minHeight: 84,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: RADII.media,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    justifyContent: 'space-between',
  },
  secondaryCardPressed: {
    backgroundColor: COLORS.surfaceHistory,
    borderColor: COLORS.glassBorder,
    transform: [{ scale: 0.97 }],
  },
  secondaryIconBox: {
    width: 34,
    height: 34,
    borderRadius: RADII.track,
    backgroundColor: COLORS.surfaceTile,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryCardLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  recentStripWrap: {
    height: 122,
    marginHorizontal: -16,
    position: 'relative',
  },
  recentScrollContent: {
    paddingLeft: 16,
    paddingRight: 70,
    gap: 8,
    alignItems: 'center',
  },
  recentCard: {
    width: 82,
    height: 122,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.surfaceTileBorder,
  },
  recentPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentFadeMask: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 88,
  },
  recentAllRail: {
    width: 44,
    height: 122,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.surfaceTileBorder,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  recentAllRailDocked: {
    position: 'absolute',
    top: 0,
    right: 16,
  },
  recentAllRailPressed: {
    backgroundColor: COLORS.surfaceHistory,
    transform: [{ scale: 0.96 }],
  },
  recentAllChars: {
    alignItems: 'center',
  },
  recentAllText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 17,
    color: COLORS.textPrimary,
  },
  recentAllIconCircle: {
    width: 22,
    height: 22,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentEmptyRow: {
    flexDirection: 'row',
    gap: 8,
    height: 122,
  },
  recentEmptyBox: {
    flex: 1,
    height: 122,
    paddingHorizontal: 16,
    borderRadius: 12,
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
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  toolsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  toolCard: {
    flex: 1,
    minHeight: 54,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 12,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceTile,
    borderWidth: 1,
    borderColor: COLORS.surfaceTileBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  toolCardPressed: {
    backgroundColor: COLORS.surfaceSoft,
    borderColor: COLORS.borderStrong,
    transform: [{ scale: 0.97 }],
  },
  toolCardLead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  toolIconBox: {
    width: 38,
    height: 38,
    borderRadius: RADII.chip,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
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
