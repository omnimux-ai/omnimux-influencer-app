import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import {
  Check,
  Clapperboard,
  Download,
  Flag,
  Orbit,
  Share2,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { getEditionCapabilities } from '@/config/env';
import {
  isLocalImportedTask,
  isLocalWorkMediaUpscalable,
} from '@/domain/influencer/local-works';
import { resolveWorkPreviewMeasuredRatio } from '@/domain/influencer/media-framing';
import { resolveTaskSaveTarget } from '@/domain/influencer/media-save';
import { isOptimisticTask } from '@/domain/influencer/optimistic-tasks';
import type { InfluencerTask } from '@/domain/influencer/types';
import {
  buildUpscaleImageSourceFromTask,
  buildUpscaleVideoSourceFromTask,
  isUpscalableImageTask,
  isUpscalableVideoTask,
  isVideoTaskKind,
} from '@/domain/influencer/upscale';
import {
  resolvePlayableTaskVideoUri,
  resolveRemakeFromTaskPlan,
  resolveRemoteTaskVideoUri,
  resolveTaskMediaAspectRatio,
  shouldPreferVideoFirstFramePreview,
} from '@/domain/influencer/work-preview';
import { useT } from '@/i18n';
import { verifyCachedWorkFileExists } from '@/services/storage/work-media-cache-storage';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SQUIRCLE } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { BottomSheetModal } from './BottomSheetModal';
import { ContentReportSheet } from './ContentReportSheet';
import {
  FullscreenImageViewer,
  type FullscreenImageViewerActionItem,
} from './FullscreenImageViewer';
import { FullscreenVideoViewer } from './FullscreenVideoViewer';
import { InkButton } from './InkButton';
import { ModalActionNotice } from './ModalActionNotice';
import { useMeasuredMediaRatios } from './useMeasuredMediaRatios';
import { useMediaSaveAction } from './useMediaSaveAction';

interface WorkPreviewModalProps {
  task: InfluencerTask | null;
  onClose: () => void;
  navigateToWorksOnSubmit?: boolean;
}

const MODAL_CLOSE_RETENTION_MS = 350;

export function WorkPreviewModal(props: WorkPreviewModalProps) {
  const hasTask = props.task !== null;
  const [mounted, setMounted] = useState(hasTask);
  if (hasTask && !mounted) {
    setMounted(true);
  }
  useEffect(() => {
    if (hasTask || !mounted) return;
    const timer = setTimeout(() => {
      setMounted(false);
    }, MODAL_CLOSE_RETENTION_MS);
    return () => clearTimeout(timer);
  }, [hasTask, mounted]);

  if (!mounted) {
    return null;
  }
  return <WorkPreviewModalContent {...props} />;
}

function WorkPreviewModalContent(props: WorkPreviewModalProps) {
  const accent = useThemeAccent();
  const t = useT();
  const enableContentReport = getEditionCapabilities().enableContentReport;
  const { task } = props;
  const router = useRouter();
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const showToast = useToastStore((s) => s.show);

  const identities = useWorkbenchStore((s) => s.identities);

  const [multiViewTaskId, setMultiViewTaskId] = useState<string | null>(null);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [reportTaskId, setReportTaskId] = useState<string | null>(null);
  const pendingPostDismissRef = useRef<(() => void) | null>(null);
  const pendingPostDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const taskId = task?.task_id ?? null;
  const taskStatus = task?.status ?? null;
  const showingMultiView = Boolean(taskId && multiViewTaskId === taskId);
  const saveAction = useMediaSaveAction({
    targetKey: taskId ? `${taskId}:${showingMultiView ? 'mv' : 'main'}` : null,
  });
  const savingMedia = saveAction.busy;
  const confirmingDelete = Boolean(taskId && confirmDeleteTaskId === taskId);
  const reportingWork = Boolean(taskId && reportTaskId === taskId);

  useEffect(() => {
    if (taskId && taskStatus === 'succeeded') {
      useWorkbenchStore.getState().touchWorkMediaCache(taskId);
    }
  }, [taskId, taskStatus]);

  const playableVideoUri = resolvePlayableTaskVideoUri(task);
  const remoteVideoUri = resolveRemoteTaskVideoUri(task);
  const cachedVideoUri =
    typeof task?.cached_video_uri === 'string' && task.cached_video_uri.trim().startsWith('file://')
      ? task.cached_video_uri.trim()
      : null;
  const { getRatio, recordDimensions, onImageLoad } = useMeasuredMediaRatios();
  const preferFirstFrame = shouldPreferVideoFirstFramePreview(task);
  const cachedPosterSource =
    typeof task?.cached_image_uri === 'string' && task.cached_image_uri.trim().startsWith('file://')
      ? task.cached_image_uri.trim()
      : null;
  const posterSource = preferFirstFrame ? null : (cachedPosterSource ?? task?.image_uri ?? null);
  const cachedMultiviewSource =
    typeof task?.cached_multiview_uri === 'string' &&
    task.cached_multiview_uri.trim().startsWith('file://')
      ? task.cached_multiview_uri.trim()
      : null;
  const resolvedMultiviewSource = cachedMultiviewSource ?? task?.multiview_uri;
  const activeImageSource =
    showingMultiView && resolvedMultiviewSource
      ? resolvedMultiviewSource
      : posterSource ?? (MEDIA_ASSETS.starmiroHomeKnit as number);
  const measuredRatio = resolveWorkPreviewMeasuredRatio({
    playableVideoUri,
    posterSource,
    activeImageSource,
    getRatio,
  });
  const resolvedRatio = resolveTaskMediaAspectRatio(task, measuredRatio);
  const effectiveRatio = showingMultiView ? (measuredRatio ?? 16 / 9) : resolvedRatio;

  const flushPendingPostDismiss = useCallback(() => {
    if (pendingPostDismissTimerRef.current) {
      clearTimeout(pendingPostDismissTimerRef.current);
      pendingPostDismissTimerRef.current = null;
    }
    const action = pendingPostDismissRef.current;
    if (!action) return;
    pendingPostDismissRef.current = null;
    action();
  }, []);

  useEffect(() => {
    return () => {
      if (pendingPostDismissTimerRef.current) {
        clearTimeout(pendingPostDismissTimerRef.current);
        pendingPostDismissTimerRef.current = null;
      }
      pendingPostDismissRef.current = null;
    };
  }, []);

  const closeModal = useCallback(() => {
    saveAction.reset();
    setMultiViewTaskId(null);
    setConfirmDeleteTaskId(null);
    props.onClose();
  }, [saveAction, props]);

  const closeAndRunAfterDismiss = useCallback(
    (action: () => void) => {
      pendingPostDismissRef.current = action;
      closeModal();
      if (pendingPostDismissTimerRef.current) {
        clearTimeout(pendingPostDismissTimerRef.current);
      }
      pendingPostDismissTimerRef.current = setTimeout(
        flushPendingPostDismiss,
        Platform.OS === 'ios' ? 380 : 60,
      );
    },
    [closeModal, flushPendingPostDismiss],
  );

  const handleSavePreviewMedia = () => {
    if (!task) return;
    void saveAction.runSave(() => {
      let target = resolveTaskSaveTarget(task, showingMultiView);
      if (
        target &&
        typeof target.source === 'string' &&
        target.source.startsWith('file://') &&
        !isLocalImportedTask(task) &&
        !verifyCachedWorkFileExists(target.source)
      ) {
        const invalidSlot = isVideoTaskKind(task.kind)
          ? 'video'
          : showingMultiView
            ? 'multiview'
            : 'image';
        useWorkbenchStore.getState().invalidateWorkMediaCache(task.task_id, invalidSlot);
        const fallbackTask: InfluencerTask = {
          ...task,
          ...(invalidSlot === 'video' ? { cached_video_uri: undefined } : {}),
          ...(invalidSlot === 'image' ? { cached_image_uri: undefined } : {}),
          ...(invalidSlot === 'multiview' ? { cached_multiview_uri: undefined } : {}),
        };
        target = resolveTaskSaveTarget(fallbackTask, showingMultiView);
      }
      return target;
    }, token);
  };

  const handleRemake = () => {
    if (!task) return;
    const plan = resolveRemakeFromTaskPlan(
      task,
      dataMode,
      MEDIA_ASSETS.starmiroHomeKnit as number,
    );
    closeAndRunAfterDismiss(() => {
      const prepareRemake = useWorkbenchStore.getState().prepareRemake;
      if (plan.needsLiveVideoPicker) {
        prepareRemake();
        showToast('Live 模式请在动作复刻中选取真实参考视频', 'info');
        router.push('/remake');
        return;
      }
      prepareRemake({ video: plan.video });
      router.push('/remake');
    });
  };

  const handleShare = () => {
    if (!task) return;
    if (isLocalImportedTask(task)) {
      const localFileUri = isVideoTaskKind(task.kind)
        ? (typeof task.video_uri === 'string' ? task.video_uri.trim() : '')
        : (typeof task.image_uri === 'string' ? task.image_uri.trim() : '');
      const remoteSourceUrl =
        task.source_url && /^https?:\/\//i.test(task.source_url) ? task.source_url : '';

      if (Platform.OS === 'web') {
        const nav = typeof navigator !== 'undefined' ? navigator : undefined;
        if (remoteSourceUrl && nav && typeof nav.share === 'function') {
          void nav
            .share({
              title: `星镜拍 ${task.title}`,
              text: `${task.title} ${remoteSourceUrl}`,
              url: remoteSourceUrl,
            })
            .catch(() => undefined);
          return;
        }
        if (remoteSourceUrl && nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
          void nav.clipboard
            .writeText(remoteSourceUrl)
            .then(() => showToast('已复制来源链接', 'success'))
            .catch(() => showToast('当前浏览器不支持自动复制', 'info'));
          return;
        }
        showToast('已保存在本机，可点击保存相册导出', 'info');
        return;
      }

      if (Platform.OS === 'ios' && localFileUri.startsWith('file://')) {
        void Share.share({ url: localFileUri });
        return;
      }
      if (remoteSourceUrl) {
        void Share.share({ message: `${task.title} ${remoteSourceUrl}` });
        return;
      }
      void Share.share({ message: task.title });
      return;
    }

    if (Platform.OS === 'ios') {
      const candidateCachedUri = isVideoTaskKind(task.kind)
        ? cachedVideoUri
        : showingMultiView
          ? cachedMultiviewSource
          : cachedPosterSource;
      if (candidateCachedUri && verifyCachedWorkFileExists(candidateCachedUri)) {
        void Share.share({ url: candidateCachedUri });
        return;
      }
    }

    const shareUrl = task.video_uri ?? '';
    const message = shareUrl ? `星镜拍成片 ${task.title} ${shareUrl}` : `星镜拍成片 ${task.title}`;
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      if (nav && typeof nav.share === 'function') {
        void nav
          .share({
            title: `星镜拍 ${task.title}`,
            text: message,
            ...(shareUrl ? { url: shareUrl } : {}),
          })
          .catch(() => undefined);
        return;
      }
      if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
        void nav.clipboard
          .writeText(shareUrl || message)
          .then(() => showToast('已复制作品链接', 'success'))
          .catch(() => showToast('当前浏览器不支持自动复制', 'info'));
        return;
      }
      showToast('请长按视频或复制地址栏链接分享', 'info');
      return;
    }
    void Share.share({ message });
  };

  const isImagePreview = Boolean(task && !playableVideoUri && task.status !== 'failed');
  const isVideoPreview = Boolean(task && playableVideoUri && task.status !== 'failed');
  const isFailedSheet = Boolean(task && task.status === 'failed');
  const isLocalTask = isLocalImportedTask(task);
  const isOptimistic = isOptimisticTask(task);

  const handleModalClose = () => {
    if (confirmingDelete) {
      setConfirmDeleteTaskId(null);
      return;
    }
    if (reportingWork) {
      setReportTaskId(null);
      return;
    }
    closeModal();
  };

  const canUpscaleVideo = Boolean(task && isUpscalableVideoTask(task, dataMode));
  const canUpscaleImage = Boolean(task && isUpscalableImageTask(task, dataMode));
  const canUpscaleLocal = Boolean(task && isLocalWorkMediaUpscalable(task, dataMode));

  const deleteConfirmDesc = task
    ? isLocalTask
      ? `删除后将从本机移除「${task.title}」。`
      : isOptimistic
        ? `删除后将从列表移除「${task.title}」。`
        : dataMode === 'live'
          ? `删除后将从本机作品列表移除「${task.title}」，刷新后也不会重新出现。`
          : `删除后将从本地作品列表移除「${task.title}」。`
    : '';

  const deleteConfirmFooter = task ? (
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
          useWorkbenchStore.getState().deleteWork(task.task_id);
          closeModal();
        }}
        style={{ flex: 1 }}
      />
    </>
  ) : null;

  const sharedLeftAction: FullscreenImageViewerActionItem | null =
    task && (isImagePreview || isVideoPreview)
      ? {
          key: 'share',
          label: '分享',
          accessibilityLabel: '分享',
          icon: <Share2 size={20} color={COLORS.textPrimary} strokeWidth={1.85} />,
          onPress: () => handleShare(),
        }
      : null;

  const sharedRightAction: FullscreenImageViewerActionItem | null =
    task && (isImagePreview || isVideoPreview)
      ? {
          key: 'delete',
          label: '删除作品',
          accessibilityLabel: '删除作品',
          tone: 'danger',
          disabled: savingMedia,
          icon: <Trash2 size={20} color={COLORS.error} strokeWidth={1.85} />,
          onPress: () => {
            void Haptics.selectionAsync().catch(() => undefined);
            setConfirmDeleteTaskId(task.task_id);
          },
        }
      : null;

  const baseCenterActions: FullscreenImageViewerActionItem[] =
    task && (isImagePreview || isVideoPreview)
      ? [
          {
            key: 'save',
            label: saveAction.phase === 'idle' ? '保存' : saveAction.label,
            accessibilityLabel: saveAction.label,
            tone: saveAction.phase === 'saved' ? 'success' : 'default',
            loading: savingMedia,
            icon:
              saveAction.phase === 'saved' ? (
                <Check size={18} color={COLORS.success} strokeWidth={2.2} />
              ) : (
                <Download size={18} color={COLORS.textPrimary} strokeWidth={1.85} />
              ),
            onPress: () => handleSavePreviewMedia(),
          },
          {
            key: 'remake',
            label: '拍同款',
            accessibilityLabel: '拍同款',
            disabled: savingMedia,
            icon: <Clapperboard size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
            onPress: () => handleRemake(),
          },
        ]
      : [];

  const canUpscaleCurrentImage = Boolean(
    task && isImagePreview && (isLocalTask ? canUpscaleLocal && !isVideoTaskKind(task.kind) : canUpscaleImage),
  );
  const imageUpscaleSource =
    task && canUpscaleCurrentImage ? buildUpscaleImageSourceFromTask(task, dataMode) : null;
  const showCharacterMultiviewToggle = Boolean(
    task && isImagePreview && !isLocalTask && task.kind === 'character' && task.multiview_uri,
  );
  const showStylingSaveIdentity = Boolean(
    task &&
      isImagePreview &&
      !isLocalTask &&
      task.kind === 'styling' &&
      task.status === 'succeeded' &&
      task.image_uri,
  );
  const putUpscaleInMore = Boolean(
    imageUpscaleSource && (showCharacterMultiviewToggle || showStylingSaveIdentity),
  );
  const putUpscaleInCenter = Boolean(imageUpscaleSource && !putUpscaleInMore);
  const savedAlready = Boolean(
    task &&
      showStylingSaveIdentity &&
      identities.some((x) => x.gatewayTaskId === task.task_id || x.id === `gw_${task.task_id}`),
  );

  const imageCenterActions: FullscreenImageViewerActionItem[] =
    task && isImagePreview
      ? [
          ...baseCenterActions,
          ...(showCharacterMultiviewToggle
            ? [
                {
                  key: 'multiview-toggle',
                  label: showingMultiView ? '看主图' : '360° 图',
                  accessibilityLabel: showingMultiView ? '查看主图' : '360° 定妆图',
                  tone: (showingMultiView ? 'active' : 'default') as 'active' | 'default',
                  disabled: savingMedia,
                  icon: (
                    <Orbit
                      size={18}
                      color={showingMultiView ? accent.primary : COLORS.textPrimary}
                      strokeWidth={1.85}
                    />
                  ),
                  onPress: () =>
                    setMultiViewTaskId((curr) => (curr === task.task_id ? null : task.task_id)),
                },
              ]
            : []),
          ...(showStylingSaveIdentity
            ? [
                {
                  key: 'save-identity',
                  label: savedAlready ? '已存形象' : '存为形象',
                  accessibilityLabel: savedAlready ? '已存形象库' : '存为形象',
                  tone: (savedAlready ? 'active' : 'default') as 'active' | 'default',
                  disabled: savedAlready || savingMedia,
                  icon: savedAlready ? (
                    <UserCheck size={18} color={accent.primary} strokeWidth={1.85} />
                  ) : (
                    <UserPlus size={18} color={COLORS.textPrimary} strokeWidth={1.85} />
                  ),
                  onPress: () => {
                    useWorkbenchStore.getState().saveTaskAsIdentity(task.task_id);
                  },
                },
              ]
            : []),
          ...(putUpscaleInCenter && imageUpscaleSource
            ? [
                {
                  key: 'upscale',
                  label: '提升画质',
                  accessibilityLabel: '提升画质',
                  disabled: savingMedia,
                  icon: <Sparkles size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
                  onPress: () => {
                    closeAndRunAfterDismiss(() => {
                      useWorkbenchStore.getState().prepareUpscaleImage(imageUpscaleSource);
                      router.push('/upscale-image');
                    });
                  },
                },
              ]
            : []),
        ]
      : [];

  const reportMoreActions: FullscreenImageViewerActionItem[] =
    enableContentReport && task && !isLocalTask
      ? [
          {
            key: 'report',
            label: t('report.title'),
            accessibilityLabel: t('report.title'),
            disabled: savingMedia,
            icon: <Flag size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
            onPress: () => {
              setReportTaskId(task.task_id);
            },
          },
        ]
      : [];

  const imageMoreActions: FullscreenImageViewerActionItem[] =
    task && isImagePreview
      ? [
          ...(putUpscaleInMore && imageUpscaleSource
            ? [
                {
                  key: 'upscale',
                  label: '提升画质',
                  accessibilityLabel: '提升画质',
                  disabled: savingMedia,
                  icon: <Sparkles size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
                  onPress: () => {
                    closeAndRunAfterDismiss(() => {
                      useWorkbenchStore.getState().prepareUpscaleImage(imageUpscaleSource);
                      router.push('/upscale-image');
                    });
                  },
                },
              ]
            : []),
          ...reportMoreActions,
        ]
      : [];

  const videoMoreActions: FullscreenImageViewerActionItem[] =
    task && isVideoPreview ? reportMoreActions : [];

  const canUpscaleCurrentVideo = Boolean(
    task && isVideoPreview && isVideoTaskKind(task.kind) && (isLocalTask ? canUpscaleLocal : canUpscaleVideo),
  );
  const videoUpscaleSource =
    task && canUpscaleCurrentVideo ? buildUpscaleVideoSourceFromTask(task, dataMode) : null;

  const videoCenterActions: FullscreenImageViewerActionItem[] =
    task && isVideoPreview
      ? [
          ...baseCenterActions,
          ...(videoUpscaleSource
            ? [
                {
                  key: 'upscale',
                  label: '提升画质',
                  accessibilityLabel: '提升画质',
                  disabled: savingMedia,
                  icon: <Sparkles size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
                  onPress: () => {
                    closeAndRunAfterDismiss(() => {
                      useWorkbenchStore.getState().prepareUpscaleVideo(videoUpscaleSource);
                      router.push('/upscale-video');
                    });
                  },
                },
              ]
            : []),
        ]
      : [];

  const saveActionNoticeNode = saveAction.notice ? (
    <ModalActionNotice
      tone={saveAction.notice.tone}
      message={saveAction.notice.message}
      actionLabel={saveAction.actionLabel}
      onAction={saveAction.actionLabel ? saveAction.handleNoticeAction : undefined}
      onDismiss={saveAction.dismissNotice}
    />
  ) : undefined;

  const confirmDeleteOverlayNode = confirmingDelete ? (
    <BottomSheetModal
      visible
      presentation="overlay"
      title="确认删除作品"
      onClose={() => setConfirmDeleteTaskId(null)}
      footer={deleteConfirmFooter}
    >
      <Text style={styles.confirmDesc}>{deleteConfirmDesc}</Text>
    </BottomSheetModal>
  ) : undefined;

  const reportOverlayNode =
    enableContentReport && reportingWork && taskId ? (
      <ContentReportSheet
        visible
        targetType="work"
        targetId={taskId}
        onClose={() => setReportTaskId(null)}
      />
    ) : undefined;

  const activePreviewOverlayNode = confirmDeleteOverlayNode ?? reportOverlayNode;

  let failedSheetFooter: ReactNode;
  if (task && isFailedSheet) {
    if (confirmingDelete) {
      failedSheetFooter = deleteConfirmFooter;
    } else {
      failedSheetFooter = (
        <>
          <InkButton
            label="删除作品"
            variant="danger"
            onPress={() => setConfirmDeleteTaskId(task.task_id)}
            style={{ flex: 1 }}
          />
          <InkButton
            label={isOptimistic ? '重试提交' : '重新生成'}
            onPress={() => {
              if (isOptimistic) {
                const retryId = task.task_id;
                closeModal();
                void useWorkbenchStore.getState().retryOptimisticTask(retryId);
                return;
              }
              const targetKind = task.kind;
              closeAndRunAfterDismiss(() => {
                const store = useWorkbenchStore.getState();
                if (targetKind === 'character' || targetKind === 'multiview') {
                  store.prepareStudio('fresh');
                  router.push('/identity-studio?view=three_view' as '/identity-studio');
                } else if (targetKind === 'styling') {
                  store.prepareStudio('fresh');
                  router.push('/identity-studio');
                } else if (targetKind === 'video_upscale') {
                  store.prepareUpscaleVideo(null);
                  router.push('/upscale-video');
                } else if (targetKind === 'image_upscale') {
                  store.prepareUpscaleImage(null);
                  router.push('/upscale-image');
                } else {
                  store.prepareRemake();
                  router.push('/remake');
                }
              });
            }}
            style={{ flex: 1 }}
          />
        </>
      );
    }
  }

  return (
    <>
      <FullscreenImageViewer
        visible={isImagePreview}
        source={activeImageSource}
        aspectRatio={effectiveRatio}
        title={task?.title}
        presentation="modal"
        onClose={handleModalClose}
        onDismiss={flushPendingPostDismiss}
        onImageLoad={onImageLoad(activeImageSource)}
        leftAction={sharedLeftAction}
        centerActions={imageCenterActions}
        rightAction={sharedRightAction}
        moreActions={imageMoreActions}
        footerNotice={isImagePreview ? saveActionNoticeNode : undefined}
        overlay={isImagePreview ? activePreviewOverlayNode : undefined}
      />

      <FullscreenVideoViewer
        visible={isVideoPreview}
        uri={playableVideoUri}
        mediaKey={task?.task_id}
        cachedUri={cachedVideoUri}
        fallbackUri={
          remoteVideoUri && remoteVideoUri !== playableVideoUri
            ? remoteVideoUri
            : null
        }
        authToken={token}
        posterSource={posterSource}
        aspectRatio={effectiveRatio}
        durationSec={task?.duration_sec ?? null}
        title={task?.title}
        presentation="modal"
        suspended={confirmingDelete || reportingWork}
        onClose={handleModalClose}
        onDismiss={flushPendingPostDismiss}
        onCacheInvalidated={() => {
          if (task) {
            useWorkbenchStore.getState().invalidateWorkMediaCache(task.task_id, 'video');
          }
        }}
        onVideoSize={(size) => {
          if (playableVideoUri) {
            recordDimensions(playableVideoUri, size.width, size.height);
          }
        }}
        leftAction={sharedLeftAction}
        centerActions={videoCenterActions}
        rightAction={sharedRightAction}
        moreActions={videoMoreActions}
        footerNotice={isVideoPreview ? saveActionNoticeNode : undefined}
        overlay={isVideoPreview ? activePreviewOverlayNode : undefined}
      />

      <BottomSheetModal
        visible={isFailedSheet}
        title={confirmingDelete ? '确认删除作品' : (task?.title ?? '')}
        fullscreen={false}
        onClose={handleModalClose}
        onDismiss={flushPendingPostDismiss}
        footer={failedSheetFooter}
      >
        {task && isFailedSheet ? (
          confirmingDelete ? (
            <Text style={styles.confirmDesc}>{deleteConfirmDesc}</Text>
          ) : (
            <View style={styles.failDetailCard}>
              <Text style={styles.failReason}>
                {task.fail_reason ||
                  (isOptimistic
                    ? '提交失败，未扣除星钻，可重试提交。'
                    : '生成超时，系统已自动退回星钻。')}
              </Text>
            </View>
          )
        ) : null}
      </BottomSheetModal>
    </>
  );
}

const styles = StyleSheet.create({
  failDetailCard: {
    ...SQUIRCLE,
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
  },
  failReason: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  confirmDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
});
