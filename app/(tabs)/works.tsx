import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { AlertCircle, Play } from 'lucide-react-native';
import { useState } from 'react';
import {
  FlatList,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import type { InfluencerTask } from '@/domain/influencer/types';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore, type WorksFilter } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export default function WorksScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const openPaywall = useAuthStore((s) => s.openPaywall);
  const showToast = useToastStore((s) => s.show);

  const works = useWorkbenchStore((s) => s.works);
  const worksFilter = useWorkbenchStore((s) => s.worksFilter);
  const setWorksFilter = useWorkbenchStore((s) => s.setWorksFilter);
  const setSurface = useWorkbenchStore((s) => s.setSurface);
  const setMotionMode = useWorkbenchStore((s) => s.setMotionMode);
  const addRefImage = useWorkbenchStore((s) => s.addRefImage);
  const generateMultiViewForTask = useWorkbenchStore((s) => s.generateMultiViewForTask);
  const deleteWork = useWorkbenchStore((s) => s.deleteWork);

  const [previewTask, setPreviewTask] = useState<InfluencerTask | null>(null);
  const [showingMultiView, setShowingMultiView] = useState(false);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<InfluencerTask | null>(null);

  const filtered = works.filter((w) => {
    if (worksFilter === 'character') return w.kind === 'character';
    if (worksFilter === 'video') return w.kind === 'video';
    if (worksFilter === 'running') {
      return (
        w.status === 'running' ||
        w.status === 'analyzing' ||
        w.status === 'queued' ||
        w.multiview_status === 'running'
      );
    }
    return true;
  });

  const handleTurnToMotion = (item: InfluencerTask) => {
    setSurface('video');
    addRefImage({
      id: `work-${item.task_id}`,
      label: item.title,
      uri: typeof item.image_uri === 'string' ? item.image_uri : `mock://${item.task_id}.webp`,
      localAsset: typeof item.image_uri === 'number' ? item.image_uri : undefined,
    });
    showToast('已加入参考图片', 'success');
    router.push('/(tabs)/create');
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.filterBar}>
        <SegmentedTrack<WorksFilter>
          value={worksFilter}
          onChange={setWorksFilter}
          options={[
            { value: 'all', label: '全部' },
            { value: 'character', label: '角色' },
            { value: 'video', label: '视频' },
            { value: 'running', label: '进行中' },
          ]}
        />
      </View>

      <FlatList
        data={filtered}
        numColumns={2}
        keyExtractor={(item) => item.task_id}
        contentContainerStyle={styles.gridContent}
        columnWrapperStyle={styles.gridRow}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>暂无匹配作品</Text>
            <InkButton label="前往创作" onPress={() => router.push('/(tabs)/create')} />
          </View>
        }
        renderItem={({ item }) => {
          const isRunning =
            item.status === 'running' || item.status === 'analyzing' || item.status === 'queued';

          if (isRunning) {
            const label =
              item.status === 'analyzing'
                ? `拆解中 ${item.progress}%`
                : item.status === 'queued'
                  ? '排队中'
                  : `生成中 ${item.progress}%`;
            return (
              <View style={styles.card}>
                <View style={styles.statusPill}>
                  <Text style={[styles.statusText, { color: COLORS.brandLight }]}>{label}</Text>
                </View>
                <Text style={styles.runningTitle}>{item.title}</Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${item.progress}%` }]} />
                </View>
              </View>
            );
          }

          if (item.status === 'failed_credits') {
            return (
              <View style={styles.card}>
                <View style={styles.statusPill}>
                  <Text style={[styles.statusText, { color: COLORS.warning }]}>余额不足</Text>
                </View>
                <View style={styles.centerBox}>
                  <Text style={styles.needCredits}>需要 {item.needed_credits ?? 40} 积分</Text>
                  <InkButton
                    label="去充值"
                    onPress={() =>
                      openPaywall(item.needed_credits ?? 40, async () => {
                        showToast('充值到账后可重新提交', 'success');
                      })
                    }
                    style={{ minHeight: 36, paddingHorizontal: 14 }}
                  />
                </View>
              </View>
            );
          }

          if (item.status === 'failed') {
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setShowingMultiView(false);
                  setPreviewTask(item);
                }}
                style={styles.card}
              >
                <View style={styles.statusPill}>
                  <Text style={[styles.statusText, { color: COLORS.error }]}>已退回积分</Text>
                </View>
                <View style={styles.centerBox}>
                  <AlertCircle size={24} color={COLORS.textMuted} />
                  <Text style={styles.failHint}>点击查看原因</Text>
                </View>
              </Pressable>
            );
          }

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`查看作品 ${item.title}`}
              onPress={() => {
                setShowingMultiView(false);
                setPreviewTask(item);
              }}
              style={styles.card}
            >
              {item.image_uri ? (
                <Image
                  source={item.image_uri}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
              ) : null}
              <View style={styles.mediaScrim} />

              {item.kind === 'video' ? (
                <>
                  {item.duration_sec ? (
                    <View style={styles.durPill}>
                      <Text style={styles.durText}>{item.duration_sec}s</Text>
                    </View>
                  ) : null}
                  <View style={styles.playCircle}>
                    <Play size={18} color={COLORS.textPrimary} fill={COLORS.textPrimary} />
                  </View>
                </>
              ) : null}

              {item.kind === 'character' && item.multiview_status === 'succeeded' && item.multiview_uri ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="查看多视角设定图"
                  onPress={() => {
                    setShowingMultiView(true);
                    setPreviewTask(item);
                  }}
                  style={styles.mvTile}
                >
                  <Image source={item.multiview_uri} style={StyleSheet.absoluteFill} contentFit="cover" />
                </Pressable>
              ) : null}

              {item.kind === 'character' && item.multiview_status === 'running' ? (
                <View style={styles.mvTile}>
                  <Text style={styles.mvPending}>生成中</Text>
                </View>
              ) : null}

              {item.kind === 'character' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleTurnToMotion(item)}
                  style={styles.turnMotionBtn}
                >
                  <Play size={12} color={COLORS.textPrimary} fill={COLORS.textPrimary} />
                  <Text style={styles.turnMotionText}>转视频</Text>
                </Pressable>
              ) : null}
            </Pressable>
          );
        }}
      />

      {/* Fullscreen Preview */}
      <BottomSheetModal
        visible={previewTask !== null}
        title={previewTask?.title ?? ''}
        fullscreen={previewTask?.status !== 'failed'}
        onClose={() => setPreviewTask(null)}
        footer={
          previewTask ? (
            previewTask.status === 'failed' ? (
              <>
                <InkButton
                  label="删除作品"
                  variant="danger"
                  onPress={() => {
                    setConfirmDeleteTask(previewTask);
                    setPreviewTask(null);
                  }}
                  style={{ flex: 1 }}
                />
                <InkButton
                  label="重新生成"
                  onPress={() => {
                    setPreviewTask(null);
                    router.push('/(tabs)/create');
                  }}
                  style={{ flex: 1 }}
                />
              </>
            ) : previewTask.kind === 'character' ? (
              <InkButton
                label="转为视频"
                onPress={() => {
                  const target = previewTask;
                  setPreviewTask(null);
                  handleTurnToMotion(target);
                }}
                style={{ flex: 1 }}
              />
            ) : (
              <InkButton
                label="再生成同款"
                onPress={() => {
                  const mode = previewTask.mode ?? 'motion';
                  setPreviewTask(null);
                  setSurface('video');
                  setMotionMode(mode);
                  router.push('/(tabs)/create');
                }}
                style={{ flex: 1 }}
              />
            )
          ) : null
        }
      >
        {previewTask ? (
          previewTask.status === 'failed' ? (
            <View style={styles.failDetailCard}>
              <Text style={styles.failDetailTitle}>任务未能完成</Text>
              <Text style={styles.failDetailText}>
                {previewTask.fail_reason ?? '生成服务暂不可用，请稍后重试'}
              </Text>
            </View>
          ) : (
            <>
              {previewTask.kind === 'character' && previewTask.multiview_uri ? (
                <SegmentedTrack
                  value={showingMultiView ? 'mv' : 'main'}
                  onChange={(v) => setShowingMultiView(v === 'mv')}
                  options={[
                    { value: 'main', label: '角色主图' },
                    { value: 'mv', label: '多视角设定图' },
                  ]}
                />
              ) : null}

              <Image
                source={
                  showingMultiView && previewTask.multiview_uri
                    ? previewTask.multiview_uri
                    : previewTask.image_uri
                }
                style={styles.previewImg}
                contentFit="contain"
              />

              <View style={styles.chipRow}>
                {(previewTask.params ?? []).map((p) => (
                  <View key={p} style={styles.infoChip}>
                    <Text style={styles.infoChipText}>{p}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.actionRow}>
                {previewTask.kind === 'character' &&
                !previewTask.multiview_uri &&
                previewTask.multiview_status !== 'running' ? (
                  <InkButton
                    label="生成多视角 ✦ 4"
                    variant="secondary"
                    onPress={() => {
                      const id = previewTask.task_id;
                      setPreviewTask(null);
                      void generateMultiViewForTask(id);
                    }}
                    style={{ flex: 1 }}
                  />
                ) : null}
                <InkButton
                  label="分享导出"
                  variant="secondary"
                  onPress={() => {
                    void Share.share({
                      message: `OmniMux Influencer 作品：${previewTask.title}`,
                    });
                  }}
                  style={{ flex: 1 }}
                />
              </View>

              <InkButton
                label="删除作品"
                variant="secondary"
                onPress={() => {
                  setConfirmDeleteTask(previewTask);
                  setPreviewTask(null);
                }}
              />
            </>
          )
        ) : null}
      </BottomSheetModal>

      {/* Delete Confirmation */}
      <BottomSheetModal
        visible={confirmDeleteTask !== null}
        title={`删除「${confirmDeleteTask?.title ?? ''}」？`}
        onClose={() => setConfirmDeleteTask(null)}
        footer={
          confirmDeleteTask ? (
            <>
              <InkButton
                label="取消"
                variant="secondary"
                onPress={() => setConfirmDeleteTask(null)}
                style={{ flex: 1 }}
              />
              <InkButton
                label="删除作品"
                variant="danger"
                onPress={() => {
                  deleteWork(confirmDeleteTask.task_id);
                  setConfirmDeleteTask(null);
                }}
                style={{ flex: 1 }}
              />
            </>
          ) : null
        }
      >
        <Text style={styles.failDetailText}>
          删除后不可恢复，关联多视角设定图也将一并移除。
        </Text>
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  filterBar: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  gridContent: {
    padding: 8,
    gap: 4,
  },
  gridRow: {
    gap: 4,
  },
  card: {
    flex: 1,
    aspectRatio: 9 / 16,
    backgroundColor: COLORS.surfaceHistory,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.14)',
  },
  statusPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
    justifyContent: 'center',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  durPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
    justifyContent: 'center',
  },
  durText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  playCircle: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mvTile: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    width: 52,
    height: 52,
    borderRadius: RADII.chip,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    backgroundColor: 'rgba(12, 14, 20, 0.72)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mvPending: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.brandLight,
  },
  turnMotionBtn: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: RADII.chip,
    backgroundColor: COLORS.brand,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  turnMotionText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  runningTitle: {
    paddingHorizontal: 12,
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.brandLight,
  },
  centerBox: {
    padding: 12,
    alignItems: 'center',
    gap: 8,
  },
  needCredits: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  failHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  emptyBox: {
    paddingVertical: 64,
    alignItems: 'center',
    gap: 12,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  failDetailCard: {
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 6,
  },
  failDetailTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.error,
  },
  failDetailText: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  previewImg: {
    width: '100%',
    height: 360,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceMedia,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  infoChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  infoChipText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
});
