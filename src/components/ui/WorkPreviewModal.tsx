import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import {
  Check,
  Clapperboard,
  Download,
  Gem,
  Orbit,
  Share2,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import {
  isLocalImportedTask,
  isLocalWorkMediaUpscalable,
} from '@/domain/influencer/local-works';
import {
  resolveAdaptiveMediaAspectRatio,
  resolvePreviewBoxDimensions,
  resolveWorkPreviewMeasuredRatio,
} from '@/domain/influencer/media-framing';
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
  clampWideCardAspectRatio,
  classifyMediaOrientation,
  resolvePlayableTaskVideoUri,
  resolveRemakeFromTaskPlan,
  resolveRemoteTaskVideoUri,
  resolveTaskMediaAspectRatio,
  shouldPreferVideoFirstFramePreview,
} from '@/domain/influencer/work-preview';
import { verifyCachedWorkFileExists } from '@/services/storage/work-media-cache-storage';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { BottomSheetModal } from './BottomSheetModal';
import {
  FullscreenImageViewer,
  type FullscreenImageViewerActionItem,
} from './FullscreenImageViewer';
import { InkButton } from './InkButton';
import { ModalActionNotice } from './ModalActionNotice';
import { TaskVideoPlayer } from './TaskVideoPlayer';
import { useMeasuredMediaRatios } from './useMeasuredMediaRatios';
import { useMediaSaveAction } from './useMediaSaveAction';

interface WorkPreviewModalProps {
  task: InfluencerTask | null;
  onClose: () => void;
  navigateToWorksOnSubmit?: boolean;
}

export function WorkPreviewModal(props: WorkPreviewModalProps) {
  const { task } = props;
  const router = useRouter();
  const { height: windowHeight } = useWindowDimensions();
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const showToast = useToastStore((s) => s.show);

  const identities = useWorkbenchStore((s) => s.identities);
  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);
  const prepareStudio = useWorkbenchStore((s) => s.prepareStudio);
  const prepareUpscaleVideo = useWorkbenchStore((s) => s.prepareUpscaleVideo);
  const prepareUpscaleImage = useWorkbenchStore((s) => s.prepareUpscaleImage);
  const generateMultiViewForTask = useWorkbenchStore((s) => s.generateMultiViewForTask);
  const saveTaskAsIdentity = useWorkbenchStore((s) => s.saveTaskAsIdentity);
  const deleteWork = useWorkbenchStore((s) => s.deleteWork);
  const retryOptimisticTask = useWorkbenchStore((s) => s.retryOptimisticTask);
  const touchWorkMediaCache = useWorkbenchStore((s) => s.touchWorkMediaCache);
  const invalidateWorkMediaCache = useWorkbenchStore((s) => s.invalidateWorkMediaCache);

  const [multiViewTaskId, setMultiViewTaskId] = useState<string | null>(null);
  const [submittingMultiView, setSubmittingMultiView] = useState(false);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [bodyWidth, setBodyWidth] = useState(0);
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

  useEffect(() => {
    if (taskId && taskStatus === 'succeeded') {
      touchWorkMediaCache(taskId);
    }
  }, [taskId, taskStatus, touchWorkMediaCache]);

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
  const isLandscapePreview =
    Boolean(playableVideoUri) && classifyMediaOrientation(effectiveRatio) === 'landscape';
  const maxPreviewHeight = Math.round(Math.min(Math.max(windowHeight * 0.56, 360), 500));
  const boxAspectRatio = resolveAdaptiveMediaAspectRatio({
    mediaWidth: effectiveRatio ?? undefined,
    mediaHeight: 1,
    fallbackRatio: 3 / 4,
  });
  const previewBoxDims = resolvePreviewBoxDimensions({
    availableWidth: bodyWidth,
    maxHeight: maxPreviewHeight,
    aspectRatio: boxAspectRatio,
  });

  const handlePreviewBodyLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - bodyWidth) > 1) {
      setBodyWidth(nextWidth);
    }
  };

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

  const closeModal = () => {
    saveAction.reset();
    setMultiViewTaskId(null);
    setConfirmDeleteTaskId(null);
    props.onClose();
  };

  const closeAndRunAfterDismiss = (action: () => void) => {
    pendingPostDismissRef.current = action;
    closeModal();
    if (pendingPostDismissTimerRef.current) {
      clearTimeout(pendingPostDismissTimerRef.current);
    }
    pendingPostDismissTimerRef.current = setTimeout(
      flushPendingPostDismiss,
      Platform.OS === 'ios' ? 380 : 60,
    );
  };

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
        invalidateWorkMediaCache(task.task_id, invalidSlot);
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

  const handleSubmitMultiView = async () => {
    if (!task || submittingMultiView || savingMedia) return;
    const targetTaskId = task.task_id;
    setSubmittingMultiView(true);
    try {
      const res = await generateMultiViewForTask(targetTaskId, {
        deferGate: true,
      });
      if (res.status === 'submitted') {
        if (props.navigateToWorksOnSubmit) {
          closeAndRunAfterDismiss(() => router.push('/works'));
        } else {
          closeModal();
        }
      } else if (res.status === 'login_required') {
        closeAndRunAfterDismiss(() =>
          useAuthStore.getState().openLoginGate(res.reason),
        );
      } else if (res.status === 'paywall_required') {
        closeAndRunAfterDismiss(() =>
          useAuthStore
            .getState()
            .openPaywall(res.requiredCredits, async () => {
              const retried = await useWorkbenchStore
                .getState()
                .generateMultiViewForTask(targetTaskId);
              if (retried.status === 'submitted' && props.navigateToWorksOnSubmit) {
                router.push('/works');
              }
            }),
        );
      }
    } finally {
      setSubmittingMultiView(false);
    }
  };

  const isImagePreview = Boolean(task && !playableVideoUri && task.status !== 'failed');
  const isSheetPreview = Boolean(task && !isImagePreview);
  const isFullscreenSheet = !confirmingDelete && task?.status !== 'failed';
  const isLocalTask = isLocalImportedTask(task);
  const isOptimistic = isOptimisticTask(task);

  const handleModalClose = () => {
    if (confirmingDelete) {
      setConfirmDeleteTaskId(null);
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
          deleteWork(task.task_id);
          closeModal();
        }}
        style={{ flex: 1 }}
      />
    </>
  ) : null;

  // Build iOS-Photos-style floating chrome actions when previewing an image work.
  const canUpscaleCurrentImage = Boolean(
    task && isImagePreview && (isLocalTask ? canUpscaleLocal && !isVideoTaskKind(task.kind) : canUpscaleImage),
  );
  const imageUpscaleSource =
    task && canUpscaleCurrentImage ? buildUpscaleImageSourceFromTask(task, dataMode) : null;
  const showCharacterMultiviewToggle = Boolean(
    task && isImagePreview && !isLocalTask && task.kind === 'character' && task.multiview_uri,
  );
  const showCharacterGenerateMultiview = Boolean(
    task && isImagePreview && !isLocalTask && task.kind === 'character' && !task.multiview_uri,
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

  const imageLeftAction: FullscreenImageViewerActionItem | null =
    task && isImagePreview
      ? {
          key: 'share',
          label: '分享',
          accessibilityLabel: '分享',
          icon: <Share2 size={20} color={COLORS.textPrimary} strokeWidth={1.85} />,
          onPress: handleShare,
        }
      : null;

  const imageRightAction: FullscreenImageViewerActionItem | null =
    task && isImagePreview
      ? {
          key: 'delete',
          label: '删除作品',
          accessibilityLabel: '删除作品',
          tone: 'danger',
          disabled: savingMedia,
          icon: <Trash2 size={20} color={COLORS.error} strokeWidth={1.85} />,
          onPress: () => setConfirmDeleteTaskId(task.task_id),
        }
      : null;

  const imageCenterActions: FullscreenImageViewerActionItem[] =
    task && isImagePreview
      ? [
          {
            key: 'save',
            label: saveAction.phase === 'idle' ? '保存' : saveAction.label,
            accessibilityLabel: saveAction.label,
            tone: saveAction.phase === 'saved' ? 'success' : 'default',
            loading: savingMedia,
            disabled: submittingMultiView,
            icon:
              saveAction.phase === 'saved' ? (
                <Check size={18} color={COLORS.success} strokeWidth={2.2} />
              ) : (
                <Download size={18} color={COLORS.textPrimary} strokeWidth={1.85} />
              ),
            onPress: handleSavePreviewMedia,
          },
          {
            key: 'remake',
            label: '拍同款',
            accessibilityLabel: '拍同款',
            disabled: savingMedia || submittingMultiView,
            icon: <Clapperboard size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
            onPress: () => handleRemake(),
          },
          ...(showCharacterMultiviewToggle
            ? [
                {
                  key: 'multiview-toggle',
                  label: showingMultiView ? '看主图' : '360° 图',
                  accessibilityLabel: showingMultiView ? '查看主图' : '360° 定妆图',
                  tone: (showingMultiView ? 'active' : 'default') as 'active' | 'default',
                  disabled: savingMedia || submittingMultiView,
                  icon: (
                    <Orbit
                      size={18}
                      color={showingMultiView ? COLORS.brandRose : COLORS.textPrimary}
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
                  disabled: savedAlready || savingMedia || submittingMultiView,
                  icon: savedAlready ? (
                    <UserCheck size={18} color={COLORS.brandRose} strokeWidth={1.85} />
                  ) : (
                    <UserPlus size={18} color={COLORS.textPrimary} strokeWidth={1.85} />
                  ),
                  onPress: () => {
                    saveTaskAsIdentity(task.task_id);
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
                  disabled: savingMedia || submittingMultiView,
                  icon: <Sparkles size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
                  onPress: () => {
                    closeAndRunAfterDismiss(() => {
                      prepareUpscaleImage(imageUpscaleSource);
                      router.push('/upscale-image');
                    });
                  },
                },
              ]
            : []),
        ]
      : [];

  const imageMoreActions: FullscreenImageViewerActionItem[] =
    task && isImagePreview
      ? [
          ...(showCharacterGenerateMultiview
            ? [
                {
                  key: 'generate-multiview',
                  label: '生成 360° 定妆',
                  accessibilityLabel: '生成 360° 定妆 4',
                  loading: submittingMultiView,
                  disabled: submittingMultiView || savingMedia,
                  icon: <Orbit size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
                  trailingIcon: <Gem size={13} color={COLORS.brandRose} />,
                  trailingLabel: '4',
                  onPress: () => {
                    void handleSubmitMultiView();
                  },
                },
              ]
            : []),
          ...(putUpscaleInMore && imageUpscaleSource
            ? [
                {
                  key: 'upscale',
                  label: '提升画质',
                  accessibilityLabel: '提升画质',
                  disabled: savingMedia || submittingMultiView,
                  icon: <Sparkles size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
                  onPress: () => {
                    closeAndRunAfterDismiss(() => {
                      prepareUpscaleImage(imageUpscaleSource);
                      router.push('/upscale-image');
                    });
                  },
                },
              ]
            : []),
        ]
      : [];

  // Build BottomSheetModal actions for video works and failed tasks.
  let footerTop: ReactNode;
  if (task && isSheetPreview && isFullscreenSheet) {
    if (isLocalTask && canUpscaleLocal && isVideoTaskKind(task.kind)) {
      const localVideoSource = buildUpscaleVideoSourceFromTask(task, dataMode);
      if (localVideoSource) {
        footerTop = (
          <InkButton
            label="提升画质"
            variant="secondary"
            disabled={savingMedia || submittingMultiView}
            onPress={() => {
              closeAndRunAfterDismiss(() => {
                prepareUpscaleVideo(localVideoSource);
                router.push('/upscale-video');
              });
            }}
            style={{ flex: 1 }}
          />
        );
      }
    } else if (isVideoTaskKind(task.kind) && canUpscaleVideo) {
      const videoSource = buildUpscaleVideoSourceFromTask(task, dataMode);
      if (videoSource) {
        footerTop = (
          <InkButton
            label="提升画质"
            variant="secondary"
            disabled={savingMedia || submittingMultiView}
            onPress={() => {
              closeAndRunAfterDismiss(() => {
                prepareUpscaleVideo(videoSource);
                router.push('/upscale-video');
              });
            }}
            style={{ flex: 1 }}
          />
        );
      }
    }
  }

  let footer: ReactNode;
  if (task && isSheetPreview) {
    if (confirmingDelete) {
      footer = deleteConfirmFooter;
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
            label={isOptimistic ? '重试提交' : '重新生成'}
            onPress={() => {
              if (isOptimistic) {
                const retryId = task.task_id;
                closeModal();
                void retryOptimisticTask(retryId);
                return;
              }
              const targetKind = task.kind;
              closeAndRunAfterDismiss(() => {
                if (targetKind === 'character' || targetKind === 'multiview') {
                  prepareStudio('fresh');
                  router.push('/multiview-modeling');
                } else if (targetKind === 'styling') {
                  prepareStudio('fresh');
                  router.push('/identity-studio');
                } else if (targetKind === 'video_upscale') {
                  prepareUpscaleVideo(null);
                  router.push('/upscale-video');
                } else if (targetKind === 'image_upscale') {
                  prepareUpscaleImage(null);
                  router.push('/upscale-image');
                } else {
                  prepareRemake();
                  router.push('/remake');
                }
              });
            }}
            style={{ flex: 1 }}
          />
        </>
      );
    } else {
      footer = (
        <>
          <InkButton
            label={saveAction.label}
            variant={saveAction.phase === 'saved' ? 'success' : 'primary'}
            icon={
              saveAction.phase === 'saved' ? (
                <Check size={15} color={COLORS.success} strokeWidth={2.4} />
              ) : (
                <Download size={15} color={COLORS.textOnInk} />
              )
            }
            loading={savingMedia}
            loadingLabel={saveAction.label}
            progress={saveAction.phase === 'downloading' ? saveAction.downloadProgress : null}
            disabled={submittingMultiView}
            onPress={handleSavePreviewMedia}
            style={{ flex: 1, paddingHorizontal: 12 }}
          />
          <InkButton
            label="拍同款"
            variant="secondary"
            disabled={savingMedia || submittingMultiView}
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
        leftAction={imageLeftAction}
        centerActions={imageCenterActions}
        rightAction={imageRightAction}
        moreActions={imageMoreActions}
        footerNotice={
          isImagePreview && saveAction.notice ? (
            <ModalActionNotice
              tone={saveAction.notice.tone}
              message={saveAction.notice.message}
              actionLabel={saveAction.actionLabel}
              onAction={saveAction.actionLabel ? saveAction.handleNoticeAction : undefined}
              onDismiss={saveAction.dismissNotice}
            />
          ) : undefined
        }
        overlay={
          isImagePreview && confirmingDelete ? (
            <BottomSheetModal
              visible
              presentation="overlay"
              title="确认删除作品"
              onClose={() => setConfirmDeleteTaskId(null)}
              footer={deleteConfirmFooter}
            >
              <Text style={styles.confirmDesc}>{deleteConfirmDesc}</Text>
            </BottomSheetModal>
          ) : undefined
        }
      />

      <BottomSheetModal
        visible={isSheetPreview}
        title={confirmingDelete ? '确认删除作品' : (task?.title ?? '')}
        fullscreen={isFullscreenSheet}
        onClose={handleModalClose}
        onDismiss={flushPendingPostDismiss}
        footerTop={footerTop}
        footer={footer}
        footerNotice={
          isSheetPreview && isFullscreenSheet && saveAction.notice ? (
            <ModalActionNotice
              tone={saveAction.notice.tone}
              message={saveAction.notice.message}
              actionLabel={saveAction.actionLabel}
              onAction={saveAction.actionLabel ? saveAction.handleNoticeAction : undefined}
              onDismiss={saveAction.dismissNotice}
            />
          ) : undefined
        }
      >
        {task && isSheetPreview ? (
          confirmingDelete ? (
            <Text style={styles.confirmDesc}>{deleteConfirmDesc}</Text>
          ) : task.status === 'failed' ? (
            <View style={styles.failDetailCard}>
              <Text style={styles.failReason}>
                {task.fail_reason ||
                  (isOptimistic
                    ? '提交失败，未扣除星钻，可重试提交。'
                    : '生成超时，系统已自动退回星钻。')}
              </Text>
            </View>
          ) : playableVideoUri ? (
            <View style={styles.previewBody} onLayout={handlePreviewBodyLayout}>
              <View
                style={
                  previewBoxDims
                    ? [
                        styles.previewMediaBox,
                        { width: previewBoxDims.width, height: previewBoxDims.height },
                      ]
                    : isLandscapePreview
                      ? [
                          styles.previewMediaBox,
                          styles.previewMediaBoxWide,
                          { aspectRatio: clampWideCardAspectRatio(effectiveRatio) },
                        ]
                      : [
                          styles.previewMediaBox,
                          { width: '100%', height: Math.min(400, maxPreviewHeight) },
                        ]
                }
              >
                <TaskVideoPlayer
                  key={task.task_id}
                  uri={playableVideoUri}
                  cachedUri={cachedVideoUri}
                  fallbackUri={
                    remoteVideoUri && remoteVideoUri !== playableVideoUri
                      ? remoteVideoUri
                      : null
                  }
                  authToken={token}
                  posterSource={posterSource}
                  contentFit="contain"
                  onCacheInvalidated={() => invalidateWorkMediaCache(task.task_id, 'video')}
                  onVideoSize={(size) => {
                    recordDimensions(playableVideoUri, size.width, size.height);
                  }}
                />
              </View>
            </View>
          ) : null
        ) : null}
      </BottomSheetModal>
    </>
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
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewMediaBox: {
    alignSelf: 'center',
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  previewMediaBoxWide: {
    height: undefined,
    width: '100%',
    backgroundColor: COLORS.surfaceCard,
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
