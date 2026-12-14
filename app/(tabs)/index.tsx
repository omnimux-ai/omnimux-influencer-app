import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ChevronDown, ChevronUp, Play, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import type { ExplorePresetItem, MotionMode } from '@/domain/influencer/types';
import {
  MOCK_CHARACTER_PRESETS,
  MOCK_MOTION_PRESETS,
  MOCK_TRENDS,
} from '@/services/api/mock-adapter';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

type ExploreShelf = 'trends' | 'presets' | 'influencers';

const MODE_LABEL: Record<MotionMode, string> = {
  motion: '动作迁移',
  replace: '主体替换',
  recreate: '爆款复刻',
};

export default function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const isGuest = useAuthStore((s) => s.isGuest);
  const credits = useAuthStore((s) => s.credits);
  const openLoginGate = useAuthStore((s) => s.openLoginGate);

  const setSurface = useWorkbenchStore((s) => s.setSurface);
  const setMotionMode = useWorkbenchStore((s) => s.setMotionMode);
  const setRefVideo = useWorkbenchStore((s) => s.setRefVideo);
  const addRefImage = useWorkbenchStore((s) => s.addRefImage);
  const applyPresetLook = useWorkbenchStore((s) => s.applyPresetLook);
  const showToast = useToastStore((s) => s.show);

  const [shelf, setShelf] = useState<ExploreShelf>('trends');
  const [feedIndex, setFeedIndex] = useState(0);
  const [selectedPreset, setSelectedPreset] = useState<ExplorePresetItem | null>(null);
  const [sheetView, setSheetView] = useState<'preview' | 'sheet'>('preview');

  const feedList = shelf === 'trends' ? MOCK_TRENDS : MOCK_MOTION_PRESETS;
  const activeVideo = feedList[feedIndex % feedList.length];

  const handleRemake = () => {
    setSurface('video');
    setMotionMode(activeVideo.mode);
    setRefVideo({
      uri: `mock://${activeVideo.id}.mp4`,
      fileName: `${activeVideo.title}.mp4`,
      container: 'mp4',
      durationSec: activeVideo.duration,
      rawDurationSec: activeVideo.duration,
      width: 1080,
      height: 1920,
      fps: 30,
      cover: activeVideo.coverAsset,
    });
    showToast(`已套用「${activeVideo.title}」`, 'success');
    router.push('/(tabs)/create');
  };

  return (
    <View style={styles.root}>
      {/* Floating Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <SegmentedTrack
          value={shelf}
          onChange={(next) => {
            setShelf(next);
            setFeedIndex(0);
          }}
          options={[
            { value: 'trends', label: '热门趋势' },
            { value: 'presets', label: '动作模板' },
            { value: 'influencers', label: 'AI 角色' },
          ]}
          style={styles.headerTabs}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isGuest ? '登录账户' : `积分余额 ${credits}`}
          onPress={() => {
            if (isGuest) openLoginGate();
            else router.push('/(tabs)/me');
          }}
          style={styles.creditPill}
        >
          <Sparkles size={14} color={COLORS.brandLight} />
          <Text style={styles.creditText}>{isGuest ? '登录' : credits}</Text>
        </Pressable>
      </View>

      {shelf !== 'influencers' ? (
        <View style={styles.feedStage}>
          <Image
            source={activeVideo.coverAsset}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
          <View style={styles.feedScrim} />

          <View style={styles.rail}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="上一条"
              onPress={() => setFeedIndex((i) => (i - 1 + feedList.length) % feedList.length)}
              style={styles.railBtn}
            >
              <ChevronUp size={20} color={COLORS.textPrimary} />
            </Pressable>
            <View style={styles.dots}>
              {feedList.map((item, idx) => (
                <View
                  key={item.id}
                  style={[styles.dot, idx === feedIndex % feedList.length && styles.dotActive]}
                />
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="下一条"
              onPress={() => setFeedIndex((i) => (i + 1) % feedList.length)}
              style={styles.railBtn}
            >
              <ChevronDown size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <View style={styles.feedFooter}>
            <View style={styles.badgeRow}>
              <View style={styles.glassBadge}>
                <Text style={styles.badgeText}>{MODE_LABEL[activeVideo.mode]}</Text>
              </View>
              <View style={styles.glassBadge}>
                <Text style={styles.badgeText}>{activeVideo.duration}s</Text>
              </View>
            </View>
            <Text style={styles.feedTitle}>{activeVideo.title}</Text>
            <InkButton
              label="拍同款"
              icon={<Play size={16} color={COLORS.textOnInk} fill={COLORS.textOnInk} />}
              onPress={handleRemake}
            />
          </View>
        </View>
      ) : (
        <FlatList
          data={MOCK_CHARACTER_PRESETS}
          numColumns={2}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.gridContent, { paddingTop: insets.top + 68 }]}
          columnWrapperStyle={styles.gridRow}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`预览角色 ${item.name}`}
              onPress={() => {
                setSheetView('preview');
                setSelectedPreset(item);
              }}
              style={styles.presetCard}
            >
              <Image source={item.previewAsset} style={StyleSheet.absoluteFill} contentFit="cover" />
              <View style={styles.presetOverlay}>
                <Text style={styles.presetName}>{item.name}</Text>
                <Text style={styles.presetTier}>{item.tierLabel}</Text>
              </View>
            </Pressable>
          )}
        />
      )}

      <BottomSheetModal
        visible={selectedPreset !== null}
        title={selectedPreset?.name ?? ''}
        onClose={() => setSelectedPreset(null)}
        footer={
          selectedPreset ? (
            <>
              <InkButton
                label="套用外观"
                variant="secondary"
                onPress={() => {
                  applyPresetLook(selectedPreset.tier, selectedPreset.selection);
                  setSelectedPreset(null);
                  showToast('已套用外观，点击特征可锁定', 'success');
                  router.push('/(tabs)/create');
                }}
                style={{ flex: 1 }}
              />
              <InkButton
                label="用它拍视频"
                onPress={() => {
                  setSurface('video');
                  addRefImage({
                    id: `preset-${selectedPreset.id}`,
                    label: selectedPreset.name,
                    uri: `mock://${selectedPreset.id}.webp`,
                    localAsset: selectedPreset.previewAsset,
                  });
                  setSelectedPreset(null);
                  showToast('已加入参考图片', 'success');
                  router.push('/(tabs)/create');
                }}
                style={{ flex: 1 }}
              />
            </>
          ) : null
        }
      >
        {selectedPreset ? (
          <>
            <SegmentedTrack
              value={sheetView}
              onChange={setSheetView}
              options={[
                { value: 'preview', label: '角色主图' },
                { value: 'sheet', label: '多视角设定图' },
              ]}
            />
            <Image
              source={sheetView === 'preview' ? selectedPreset.previewAsset : selectedPreset.sheetAsset}
              style={styles.sheetImage}
              contentFit="contain"
            />
          </>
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
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    paddingHorizontal: 14,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTabs: {
    flex: 1,
    backgroundColor: 'rgba(20, 20, 22, 0.86)',
  },
  creditPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(20, 20, 22, 0.86)',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  creditText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  feedStage: {
    flex: 1,
    backgroundColor: COLORS.surfaceMedia,
  },
  feedScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(9, 9, 11, 0.28)',
  },
  rail: {
    position: 'absolute',
    right: 12,
    bottom: 142,
    alignItems: 'center',
    gap: 8,
  },
  railBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(20, 20, 22, 0.80)',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: {
    gap: 6,
    paddingVertical: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
  },
  dotActive: {
    height: 18,
    backgroundColor: COLORS.textPrimary,
  },
  feedFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 16,
    gap: 12,
    backgroundColor: 'rgba(9, 9, 11, 0.62)',
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  glassBadge: {
    height: 26,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  feedTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  gridContent: {
    paddingHorizontal: 12,
    paddingBottom: 24,
    gap: 8,
  },
  gridRow: {
    gap: 8,
  },
  presetCard: {
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  presetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.28)',
    gap: 2,
  },
  presetName: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  presetTier: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  sheetImage: {
    width: '100%',
    height: 320,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceMedia,
  },
});
