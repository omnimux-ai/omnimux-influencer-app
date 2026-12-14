import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Download, Share2, Trash2 } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { resolveTaskSaveTarget } from '@/domain/influencer/media-save';
import type { InfluencerTask } from '@/domain/influencer/types';
import {
  resolvePlayableTaskVideoUri,
  resolveRemakeFromTaskPlan,
} from '@/domain/influencer/work-preview';
import { saveMediaToPhotoLibrary } from '@/services/api/media-save-service';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { BottomSheetModal } from './BottomSheetModal';
import { InkButton } from './InkButton';
import { TaskVideoPlayer } from './TaskVideoPlayer';

interface WorkPreviewModalProps {
  task: InfluencerTask | null;
  onClose: () => void;
}

export function WorkPreviewModal(props: WorkPreviewModalProps) {
  const { task } = props;
  const router = useRouter();
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const showToast = useToastStore((s) => s.show);

  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const generateMultiViewForTask = useWorkbenchStore((s) => s.generateMultiViewForTask);
  const deleteWork = useWorkbenchStore((s) => s.deleteWork);

  const [multiViewTaskId, setMultiViewTaskId] = useState<string | null>(null);
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);

  const taskId = task?.task_id ?? null;
  const showingMultiView = Boolean(taskId && multiViewTaskId === taskId);
  const savingMedia = Boolean(taskId && savingTaskId === taskId);
  const confirmingDelete = Boolean(taskId && confirmDeleteTaskId === taskId);

  const playableVideoUri = resolvePlayableTaskVideoUri(task);

  const closeModal = () => {
    setMultiViewTaskId(null);
    setConfirmDeleteTaskId(null);
    props.onClose();
  };

  const handleSavePreviewMedia = async () => {
    if (!task || savingMedia) return;
    const targetTaskId = task.task_id;
    const target = resolveTaskSaveTarget(task, showingMultiView);
    if (!target) {
      showToast('暂无可保存的媒体文件', 'error');
      return;
    }
    setSavingTaskId(targetTaskId);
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
      setSavingTaskId((curr) => (curr === targetTaskId ? null : curr));
    }
  };

  const handleRemake = () => {
    if (!task) return;
    const plan = resolveRemakeFromTaskPlan(
      task,
      dataMode,
      MEDIA_ASSETS.starmiroHomeKnit as number,
    );
    closeModal();
    if (plan.needsLiveVideoPicker) {
      prepareRemake();
      showToast('Live 模式请在爆款复刻中选取真实参考视频', 'info');
      router.push('/remake');
      return;
    }
    prepareRemake({ video: plan.video });
    router.push('/remake');
  };

  const handleShare = () => {
    if (!task) return;
    const shareUrl = task.video_uri ?? '';
    void Share.share({
      message: shareUrl ? `星镜拍成片 ${task.title} ${shareUrl}` : `星镜拍成片 ${task.title}`,
    });
  };

  const handleModalClose = () => {
    if (confirmingDelete) {
      setConfirmDeleteTaskId(null);
      return;
    }
    closeModal();
  };

  let footer: ReactNode;
  if (task) {
    if (confirmingDelete) {
      footer = (
        <>
          <InkButton
            label="取消"
            variant="secondary"
            onPress={() => setConfirmDeleteTaskId(null)}
            style={{ flex: 1 }}
          />
          <InkButton
            label="确认删除"
            variant="danger"
            onPress={() => {
              deleteWork(task.task_id);
              closeModal();
            }}
            style={{ flex: 1 }}
          />
        </>
      );
    } else if (task.status === 'failed') {
      footer = (
        <>
          <InkButton
            label="删除作品"
            variant="danger"
            onPress={() => setConfirmDeleteTaskId(task.task_id)}
            style={{ flex: 1 }}
          />
          <InkButton
            label="重新生成"
            onPress={() => {
              closeModal();
              prepareRemake();
              router.push('/remake');
            }}
            style={{ flex: 1 }}
          />
        </>
      );
    } else {
      footer = (
        <>
          <InkButton
            label="保存相册"
            icon={<Download size={15} color={COLORS.textOnInk} />}
            loading={savingMedia}
            onPress={() => void handleSavePreviewMedia()}
            style={{ flex: 1, paddingHorizontal: 12 }}
          />
          <InkButton
            label="拍同款"
            variant="secondary"
            disabled={savingMedia}
            onPress={handleRemake}
            style={{ flex: 1, paddingHorizontal: 12 }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="删除作品"
            accessibilityState={{ disabled: savingMedia }}
            disabled={savingMedia}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setConfirmDeleteTaskId(task.task_id);
            }}
            style={({ pressed }) => [
              styles.actionIconBtn,
              savingMedia && styles.iconBtnDisabled,
              pressed && !savingMedia && styles.pressed,
            ]}
          >
            <Trash2 size={18} color={COLORS.error} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="分享"
            onPress={handleShare}
            style={({ pressed }) => [styles.actionIconBtn, pressed && styles.pressed]}
          >
            <Share2 size={18} color={COLORS.textPrimary} />
          </Pressable>
        </>
      );
    }
  }

  return (
    <BottomSheetModal
      visible={task !== null}
      title={confirmingDelete ? '确认删除作品' : (task?.title ?? '')}
      fullscreen={!confirmingDelete && task?.status !== 'failed'}
      onClose={handleModalClose}
      footer={footer}
    >
      {task ? (
        confirmingDelete ? (
          <Text style={styles.confirmDesc}>
            删除后将从本地作品列表移除「{task.title}」。
          </Text>
        ) : task.status === 'failed' ? (
          <View style={styles.failDetailCard}>
            <Text style={styles.failReason}>
              {task.fail_reason || '生成超时，系统已自动退回星钻。'}
            </Text>
          </View>
        ) : (
          <View style={styles.previewBody}>
            <View style={styles.previewMediaBox}>
              {playableVideoUri ? (
                <TaskVideoPlayer uri={playableVideoUri} />
              ) : (
                <Image
                  source={
                    showingMultiView && task.multiview_uri
                      ? task.multiview_uri
                      : task.image_uri ?? (MEDIA_ASSETS.starmiroHomeKnit as number)
                  }
                  style={StyleSheet.absoluteFill}
                  contentFit={showingMultiView ? 'contain' : 'cover'}
                  contentPosition={showingMultiView ? 'center' : 'top'}
                />
              )}
            </View>

            {task.kind === 'character' ? (
              <View style={styles.mvActionRow}>
                {task.multiview_uri ? (
                  <InkButton
                    label={showingMultiView ? '查看主图' : '360° 定妆图'}
                    variant="secondary"
                    onPress={() =>
                      setMultiViewTaskId((curr) => (curr === task.task_id ? null : task.task_id))
                    }
                    style={{ flex: 1 }}
                  />
                ) : (
                  <InkButton
                    label="生成 360° 定妆"
                    trailingLabel="✦ 4"
                    variant="secondary"
                    onPress={() => {
                      void generateMultiViewForTask(task.task_id);
                      closeModal();
                    }}
                    style={{ flex: 1 }}
                  />
                )}
              </View>
            ) : null}

            {task.params?.length ? (
              <View style={styles.paramTagsRow}>
                {task.params.map((p) => (
                  <View key={p} style={styles.paramChip}>
                    <Text style={styles.paramText}>{p}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        )
      ) : null}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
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
  confirmDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  actionIconBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnDisabled: {
    opacity: 0.42,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
