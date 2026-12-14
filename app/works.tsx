import { Image } from 'expo-image';
import { useIsFocused, useRouter } from 'expo-router';
import { AlertCircle, Download, Play, Share2, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Share, StyleSheet, Text, View } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { TaskVideoPlayer } from '@/components/ui/TaskVideoPlayer';
import { hasActiveGatewayTasks } from '@/domain/influencer/live-adapters';
import { resolveTaskSaveTarget } from '@/domain/influencer/media-save';
import type { InfluencerTask } from '@/domain/influencer/types';
import { saveMediaToPhotoLibrary } from '@/services/api/media-save-service';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore, type WorksFilter } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export default function WorksScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const isGuest = useAuthStore((s) => s.isGuest);
  const openPaywall = useAuthStore((s) => s.openPaywall);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const showToast = useToastStore((s) => s.show);

  const works = useWorkbenchStore((s) => s.works);
  const worksFilter = useWorkbenchStore((s) => s.worksFilter);
  const setWorksFilter = useWorkbenchStore((s) => s.setWorksFilter);
  const syncingTasks = useWorkbenchStore((s) => s.syncingTasks);
  const pendingMultiviewTaskIds = useWorkbenchStore((s) => s.pendingMultiviewTaskIds);
  const syncLiveTasks = useWorkbenchStore((s) => s.syncLiveTasks);
  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const generateMultiViewForTask = useWorkbenchStore((s) => s.generateMultiViewForTask);
  const deleteWork = useWorkbenchStore((s) => s.deleteWork);

  const [previewTask, setPreviewTask] = useState<InfluencerTask | null>(null);
  const [showingMultiView, setShowingMultiView] = useState(false);
  const [savingMedia, setSavingMedia] = useState(false);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<InfluencerTask | null>(null);

  const hasActiveTasks =
    hasActiveGatewayTasks(works) || Object.keys(pendingMultiviewTaskIds).length > 0;

  useEffect(() => {
    if (!focused || dataMode !== 'live' || isGuest) return;
    void syncLiveTasks();
  }, [focused, dataMode, isGuest, syncLiveTasks]);

  useEffect(() => {
    if (!focused || dataMode !== 'live' || isGuest || !hasActiveTasks) return;
    const timer = setInterval(() => {
      void syncLiveTasks();
    }, 4500);
    return () => clearInterval(timer);
  }, [focused, dataMode, isGuest, hasActiveTasks, syncLiveTasks]);

  const filtered = works.filter((w) => {
    if (worksFilter === 'character') return w.kind === 'character';
    if (worksFilter === 'video') return w.kind === 'video';
    if (worksFilter === 'running') {
      return hasActiveGatewayTasks([w]);
    }
    return true;
  });

  const handleRemakeFromWork = (item: InfluencerTask) => {
    const candidateUri =
      item.video_uri && !item.video_uri.startsWith('mock://')
        ? item.video_uri
        : typeof item.image_uri === 'string' && item.image_uri.startsWith('http') && item.kind === 'video'
          ? item.image_uri
          : '';
    if (dataMode === 'live' && !candidateUri) {
      prepareRemake();
      showToast('Live 模式请在爆款复刻中选取真实参考视频', 'info');
      router.push('/remake');
      return;
    }
    prepareRemake({
      video: {
        uri: candidateUri || `mock://work-${item.task_id}.mp4`,
        fileName: item.title,
        container: 'mp4',
        durationSec: item.duration_sec ?? 10,
        rawDurationSec: item.duration_sec ?? 10,
        width: 1080,
        height: 1920,
        cover: item.image_uri ?? (MEDIA_ASSETS.starmiroHomeKnit as number),
        sourceKind: candidateUri ? 'work' : 'mock',
      },
    });
    router.push('/remake');
  };

  const canPlayVideoPreview = Boolean(
    previewTask &&
      previewTask.kind === 'video' &&
      previewTask.video_uri &&
      !previewTask.video_uri.startsWith('mock://'),
  );

  const handleSavePreviewMedia = async () => {
    if (!previewTask || savingMedia) return;
    const target = resolveTaskSaveTarget(previewTask, showingMultiView);
    if (!target) {
      showToast('暂无可保存的媒体文件', 'error');
      return;
    }
    setSavingMedia(true);
    try {
      await saveMediaToPhotoLibrary({
        source: target.source,
        mediaKind: target.mediaKind,
        token,
      });
      showToast(
        target.isFallbackCover
          ? '演示视频已将封面图保存至系统相册'
          : `已将${target.label}保存至系统相册`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败，请重试', 'error');
    } finally {
      setSavingMedia(false);
    }
  };

  return (
    <View style={styles.root}>
      <OverlayHeader
        title="作品"
        leftKind="back"
        onLeftPress={() => router.back()}
      />

      <View style={styles.filterBar}>
        <SegmentedTrack<WorksFilter>
          value={worksFilter}
          onChange={setWorksFilter}
          options={[
            { value: 'all', label: '全部' },
            { value: 'video', label: '视频' },
            { value: 'character', label: '形象' },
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
        refreshControl={
          <RefreshControl
            refreshing={syncingTasks}
            tintColor={COLORS.brandRose}
            onRefresh={() => {
              if (dataMode === 'live' && !isGuest) {
                void syncLiveTasks();
                void refreshProfile();
              }
            }}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {dataMode === 'live' ? '暂无云端生成作品' : '暂无匹配作品'}
            </Text>
            <InkButton
              label="去拍同款"
              onPress={() => {
                prepareRemake();
                router.push('/remake');
              }}
            />
          </View>
        }
        renderItem={({ item }) => {
          const isRunning =
            item.status === 'running' ||
            item.status === 'analyzing' ||
            item.status === 'queued' ||
            item.status === 'waiting' ||
            item.status === 'submitting' ||
            item.status === 'reconciling';

          if (isRunning) {
            const label =
              item.status === 'analyzing'
                ? `拆解中 ${item.progress}%`
                : item.status === 'submitting'
                  ? `深度解析 ${item.progress}%`
                  : item.status === 'reconciling'
                    ? `结果核对 ${item.progress}%`
                    : item.status === 'queued' || item.status === 'waiting'
                      ? '排队中'
                      : `生成中 ${item.progress}%`;
            return (
              <View style={styles.card}>
                {item.image_uri ? (
                  <Image
                    source={item.image_uri}
                    style={[StyleSheet.absoluteFill, { opacity: 0.35 }]}
                    contentFit="cover"
                    contentPosition="top"
                  />
                ) : null}
                <View style={styles.statusPill}>
                  <Text style={[styles.statusText, { color: COLORS.brandLight }]}>{label}</Text>
                </View>
                <Text style={styles.runningTitle} numberOfLines={2}>
                  {item.title}
                </Text>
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
                  <Text style={[styles.statusText, { color: COLORS.warning }]}>星钻不足</Text>
                </View>
                <View style={styles.centerBox}>
                  <Text style={styles.needCredits}>需要 {item.needed_credits ?? 35} 星钻</Text>
                  <InkButton
                    label="去充值"
                    onPress={() =>
                      openPaywall(item.needed_credits ?? 35, async () => {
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
                  <Text style={[styles.statusText, { color: COLORS.error }]}>已退回星钻</Text>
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
                  contentPosition="top"
                />
              ) : item.kind === 'video' ? (
                <Play size={26} color={COLORS.textSecondary} />
              ) : null}
              <GradientScrim
                stops={[
                  { offset: '0%', color: '#000000', opacity: 0.25 },
                  { offset: '45%', color: '#000000', opacity: 0 },
                  { offset: '100%', color: '#000000', opacity: 0.78 },
                ]}
              />

              {item.duration_sec ? (
                <View style={styles.durPill}>
                  <Text style={styles.durText}>{item.duration_sec}s</Text>
                </View>
              ) : null}

              <View style={styles.bottomBar}>
                <Text style={styles.workTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={(e) => {
                    e.stopPropagation();
                    handleRemakeFromWork(item);
                  }}
                  style={styles.actionChip}
                >
                  <Play size={11} color={COLORS.textOnBrand} fill={COLORS.textOnBrand} />
                  <Text style={styles.actionChipText}>拍同款</Text>
                </Pressable>
              </View>
            </Pressable>
          );
        }}
      />

      {/* Fullscreen / Failure Preview Modal */}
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
                    prepareRemake();
                    router.push('/remake');
                  }}
                  style={{ flex: 1 }}
                />
              </>
            ) : (
              <>
                <InkButton
                  label="保存相册"
                  icon={<Download size={15} color={COLORS.textOnInk} />}
                  loading={savingMedia}
                  onPress={() => void handleSavePreviewMedia()}
                  style={{ flex: 1, paddingHorizontal: 14 }}
                />
                <InkButton
                  label="拍同款"
                  variant="secondary"
                  disabled={savingMedia}
                  onPress={() => {
                    const target = previewTask;
                    setPreviewTask(null);
                    handleRemakeFromWork(target);
                  }}
                  style={{ flex: 1, paddingHorizontal: 14 }}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="分享"
                  onPress={() => {
                    const shareUrl = previewTask.video_uri ?? '';
                    void Share.share({
                      message: shareUrl ? `星镜拍成片 ${previewTask.title} ${shareUrl}` : `星镜拍成片 ${previewTask.title}`,
                    });
                  }}
                  style={({ pressed }) => [styles.shareIconBtn, pressed && styles.pressed]}
                >
                  <Share2 size={18} color={COLORS.textPrimary} />
                </Pressable>
              </>
            )
          ) : undefined
        }
      >
        {previewTask ? (
          previewTask.status === 'failed' ? (
            <View style={styles.failDetailCard}>
              <Text style={styles.failReason}>
                {previewTask.fail_reason || '生成超时，系统已自动退回星钻。'}
              </Text>
            </View>
          ) : (
            <View style={styles.previewBody}>
              <View style={styles.previewMediaBox}>
                {canPlayVideoPreview && previewTask.video_uri ? (
                  <TaskVideoPlayer uri={previewTask.video_uri} />
                ) : (
                  <Image
                    source={
                      showingMultiView && previewTask.multiview_uri
                        ? previewTask.multiview_uri
                        : previewTask.image_uri ?? (MEDIA_ASSETS.starmiroHomeKnit as number)
                    }
                    style={StyleSheet.absoluteFill}
                    contentFit={showingMultiView ? 'contain' : 'cover'}
                  />
                )}
              </View>

              {previewTask.kind === 'character' ? (
                <View style={styles.mvActionRow}>
                  {previewTask.multiview_uri ? (
                    <InkButton
                      label={showingMultiView ? '查看主图' : '360° 定妆图'}
                      variant="secondary"
                      onPress={() => setShowingMultiView((v) => !v)}
                      style={{ flex: 1 }}
                    />
                  ) : (
                    <InkButton
                      label="生成 360° 定妆"
                      trailingLabel="✦ 4"
                      variant="secondary"
                      onPress={() => {
                        void generateMultiViewForTask(previewTask.task_id);
                        setPreviewTask(null);
                      }}
                      style={{ flex: 1 }}
                    />
                  )}
                </View>
              ) : null}

              {previewTask.params?.length ? (
                <View style={styles.paramTagsRow}>
                  {previewTask.params.map((p) => (
                    <View key={p} style={styles.paramChip}>
                      <Text style={styles.paramText}>{p}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setConfirmDeleteTask(previewTask);
                  setPreviewTask(null);
                }}
                style={styles.deleteLink}
              >
                <Trash2 size={15} color={COLORS.error} />
                <Text style={styles.deleteLinkText}>删除该作品</Text>
              </Pressable>
            </View>
          )
        ) : null}
      </BottomSheetModal>

      {/* Delete Confirmation Sheet */}
      <BottomSheetModal
        visible={confirmDeleteTask !== null}
        title="确认删除作品"
        onClose={() => setConfirmDeleteTask(null)}
        footer={
          <>
            <InkButton
              label="取消"
              variant="secondary"
              onPress={() => setConfirmDeleteTask(null)}
              style={{ flex: 1 }}
            />
            <InkButton
              label="确认删除"
              variant="danger"
              onPress={() => {
                if (confirmDeleteTask) deleteWork(confirmDeleteTask.task_id);
                setConfirmDeleteTask(null);
              }}
              style={{ flex: 1 }}
            />
          </>
        }
      >
        <Text style={styles.confirmDesc}>
          删除后将从本地作品列表移除「{confirmDeleteTask?.title}」。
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
    paddingTop: 10,
    paddingBottom: 6,
  },
  gridContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 28,
    gap: 8,
  },
  gridRow: {
    gap: 8,
  },
  card: {
    flex: 1,
    maxWidth: '48.8%',
    aspectRatio: 9 / 15,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#1B1B1F',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    zIndex: 2,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.76)',
    justifyContent: 'center',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  runningTitle: {
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.brandLight,
  },
  centerBox: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
  },
  needCredits: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  failHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  durPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 2,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.76)',
    justifyContent: 'center',
  },
  durText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  bottomBar: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  workTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  actionChip: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: COLORS.brand,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textOnBrand,
  },
  emptyBox: {
    paddingTop: 72,
    alignItems: 'center',
    gap: 14,
  },
  emptyTitle: {
    fontSize: 15,
    color: COLORS.textSecondary,
  },
  failDetailCard: {
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  failReason: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  previewBody: {
    gap: 12,
  },
  previewMediaBox: {
    height: 400,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.bgApp,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  mvActionRow: {
    flexDirection: 'row',
  },
  paramTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  paramChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  paramText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  deleteLink: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  deleteLinkText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.error,
  },
  confirmDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  shareIconBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
