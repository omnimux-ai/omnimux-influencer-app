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
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { WorkCaptionAction } from '@/components/works/WorkCaptionAction';
import { useWorkCaption } from '@/stores/work-caption-store';
import { WorkCaptionSheet } from '@/components/works/WorkCaptionSheet';
import { getEditionCapabilities } from '@/config/env';
import { canWriteWorkCaption } from '@/domain/influencer/work-caption';
import { resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import {
  isLocalImportedTask,
  isLocalWorkMediaUpscalable,
} from '@/domain/influencer/local-works';
import { resolveWorkPreviewMeasuredRatio } from '@/domain/influencer/media-framing';
import { resolveTaskSaveTarget } from '@/domain/influencer/media-save';
import { localizeTaskTitle } from '@/domain/influencer/mock-catalog-en';
import { isNativeShareCompleted } from '@/domain/influencer/product-analytics';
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
  resolveVideoThumbnailCacheKey,
  resolveWorkCardMedia,
  shouldPreferVideoFirstFramePreview,
} from '@/domain/influencer/work-preview';
import {
  extractImageGalleryTasks,
  extractPlayableVideoGalleryTasks,
  resolveWorkPreviewActiveIndex,
} from '@/domain/influencer/works-video-prewarm';
import { useLocale, useT } from '@/i18n';
import { getPrefetchNetworkMode } from '@/services/media/network-cost';
import {
  acquireThumbnailExtractionPause,
  resolveCachedVideoPosterSync,
} from '@/services/media/video-thumbnail-service';
import { verifyCachedWorkFileExists } from '@/services/storage/work-media-cache-storage';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { acquireWorkCachePlaybackYield, useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SQUIRCLE } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import { BottomSheetModal } from './BottomSheetModal';
import { ContentReportSheet } from './ContentReportSheet';
import {
  FullscreenImageViewer,
  type FullscreenGalleryItem,
  type FullscreenImageViewerActionItem,
} from './FullscreenImageViewer';
import {
  FullscreenVideoViewer,
  type FullscreenVideoGalleryItem,
} from './FullscreenVideoViewer';
import { InkButton } from './InkButton';
import { ModalActionNotice } from './ModalActionNotice';
import { useMeasuredMediaRatios } from './useMeasuredMediaRatios';
import { captureProductEvent } from '@/services/analytics/product-analytics';
import { useMediaSaveAction } from './useMediaSaveAction';

interface WorkPreviewModalProps {
  task: InfluencerTask | null;
  tasks?: readonly InfluencerTask[];
  onSelectTask?: (taskId: string) => void;
  onEndReached?: () => void;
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

function buildVideoGalleryItems(params: {
  videoGalleryTasks: readonly InfluencerTask[];
  activeVideoIndex: number;
  storageScope: ReturnType<typeof resolveIdentityStorageScope>;
  getRatio: (source: string | number | null | undefined) => number | null;
  locale: ReturnType<typeof useLocale>;
}): FullscreenVideoGalleryItem[] {
  const { videoGalleryTasks, activeVideoIndex, storageScope, getRatio, locale } = params;
  if (videoGalleryTasks.length <= 1) return [];
  return videoGalleryTasks.map((item, idx) => {
    const itemPlayable = resolvePlayableTaskVideoUri(item) ?? '';
    const itemRemote = resolveRemoteTaskVideoUri(item);
    const itemCached =
      typeof item.cached_video_uri === 'string' && item.cached_video_uri.trim().startsWith('file://')
        ? item.cached_video_uri.trim()
        : null;
    const itemPreferFirstFrame = shouldPreferVideoFirstFramePreview(item);
    const itemThumbKey = resolveVideoThumbnailCacheKey(item);
    const itemCachedImg =
      typeof item.cached_image_uri === 'string' && item.cached_image_uri.trim().startsWith('file://')
        ? item.cached_image_uri.trim()
        : null;
    const rawFallbackPoster = itemPreferFirstFrame
      ? null
      : (itemCachedImg ?? item.image_uri ?? null);
    const withinPosterWindow = Math.abs(idx - activeVideoIndex) <= 1;
    const itemPoster = itemPreferFirstFrame
      ? withinPosterWindow
        ? resolveCachedVideoPosterSync({
            cacheKey: itemThumbKey,
            uri: itemPlayable,
            remoteUri: itemRemote,
            scope: storageScope,
          })
        : null
      : rawFallbackPoster;
    const itemMeasured =
      (itemPlayable ? getRatio(itemPlayable) : null) ??
      (rawFallbackPoster !== null ? getRatio(rawFallbackPoster) : null);
    return {
      key: item.task_id,
      uri: itemPlayable,
      cachedUri: itemCached,
      fallbackUri: itemRemote && itemRemote !== itemPlayable ? itemRemote : null,
      posterSource: itemPoster,
      aspectRatio: resolveTaskMediaAspectRatio(item, itemMeasured),
      durationSec: item.duration_sec ?? null,
      title: localizeTaskTitle(item.title, locale),
      thumbCacheKey: itemThumbKey,
    };
  });
}

function WorkPreviewModalContent(props: WorkPreviewModalProps) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const brandName = getEditionCapabilities().brandName[locale];
  const enableContentReport = getEditionCapabilities().enableContentReport;
  const { task, tasks, onSelectTask, onEndReached, onClose } = props;
  const localizedTitle = task ? localizeTaskTitle(task.title, locale) : '';
  const router = useRouter();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const token = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const showToast = useToastStore((s) => s.show);

  const storageScope = resolveIdentityStorageScope({
    dataMode,
    isGuest,
    token,
    accountKey,
  });
  const networkMode = getPrefetchNetworkMode();

  const identities = useWorkbenchStore((s) => s.identities);

  const [multiViewTaskId, setMultiViewTaskId] = useState<string | null>(null);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [reportTaskId, setReportTaskId] = useState<string | null>(null);
  const [videoPanel, setVideoPanel] = useState<{ key: string; mode: 'share' | 'edit' } | null>(null);
  const pendingPostDismissRef = useRef<(() => void) | null>(null);
  const pendingPostDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const taskId = task?.task_id ?? null;
  const taskStatus = task?.status ?? null;
  const showingMultiView = Boolean(taskId && multiViewTaskId === taskId);
  const saveAction = useMediaSaveAction({
    targetKey: taskId ? `${storageScope}:${taskId}:${showingMultiView ? 'mv' : 'main'}` : null,
  });
  const savingMedia = saveAction.busy;
  const confirmingDelete = Boolean(taskId && confirmDeleteTaskId === taskId);
  const reportingWork = Boolean(taskId && reportTaskId === taskId);

  const playableVideoUri = resolvePlayableTaskVideoUri(task);
  const remoteVideoUri = resolveRemoteTaskVideoUri(task);
  const cachedVideoUri =
    typeof task?.cached_video_uri === 'string' && task.cached_video_uri.trim().startsWith('file://')
      ? task.cached_video_uri.trim()
      : null;
  const isImagePreview = Boolean(task && !playableVideoUri && task.status !== 'failed');
  const isVideoPreview = Boolean(task && playableVideoUri && task.status !== 'failed');
  const availableCaptionKey = task && canWriteWorkCaption(getEditionCapabilities().edition, task)
    ? `${storageScope}:${task.task_id}`
    : null;
  const caption = useWorkCaption(availableCaptionKey ? task : null);
  const writingCaption = Boolean(availableCaptionKey && videoPanel?.key === availableCaptionKey);
  const isFailedSheet = Boolean(task && task.status === 'failed');
  const isRemoteActiveVideo = Boolean(
    isVideoPreview && playableVideoUri && !playableVideoUri.startsWith('file://'),
  );

  // Pause queued thumbnail extraction across the entire fullscreen video preview session.
  useEffect(() => {
    if (!isVideoPreview) return undefined;
    return acquireThumbnailExtractionPause();
  }, [isVideoPreview]);

  // Suspend background full-file work cache downloads while streaming remote video
  // so foreground playback keeps full bandwidth without abort/resume thrashing on swipes.
  useEffect(() => {
    if (!isVideoPreview || !isRemoteActiveVideo) return undefined;
    return acquireWorkCachePlaybackYield('work-preview-video');
  }, [isVideoPreview, isRemoteActiveVideo]);

  useEffect(() => {
    if (taskId && taskStatus === 'succeeded') {
      useWorkbenchStore.getState().touchWorkMediaCache(taskId, {
        deferDownload: isVideoPreview && isRemoteActiveVideo,
      });
      return () => {
        useWorkbenchStore.getState().releaseProtectedWorkCache(taskId);
      };
    }
    return undefined;
  }, [taskId, taskStatus, isVideoPreview, isRemoteActiveVideo]);

  const { getRatio, recordDimensions, onImageLoad } = useMeasuredMediaRatios();
  const preferFirstFrame = shouldPreferVideoFirstFramePreview(task);
  const cachedPosterSource =
    typeof task?.cached_image_uri === 'string' && task.cached_image_uri.trim().startsWith('file://')
      ? task.cached_image_uri.trim()
      : null;
  const thumbCacheKey = task ? resolveVideoThumbnailCacheKey(task) : null;
  const cachedExtractedThumb =
    preferFirstFrame && taskId
      ? resolveCachedVideoPosterSync({
          cacheKey: thumbCacheKey,
          uri: playableVideoUri,
          remoteUri: remoteVideoUri,
          scope: storageScope,
        })
      : null;
  const posterSource = preferFirstFrame ? null : (cachedPosterSource ?? task?.image_uri ?? null);
  const videoPosterSource = preferFirstFrame ? cachedExtractedThumb : posterSource;

  const videoGalleryTasks = useMemo(() => {
    const base = tasks && tasks.length > 0 ? extractPlayableVideoGalleryTasks(tasks) : [];
    if (task && isVideoPreview && !base.some((item) => item.task_id === task.task_id)) {
      return [task, ...base];
    }
    return base;
  }, [tasks, task, isVideoPreview]);

  const activeVideoIndex = useMemo(
    () =>
      resolveWorkPreviewActiveIndex(
        videoGalleryTasks.map((item) => ({ key: item.task_id })),
        taskId,
      ),
    [videoGalleryTasks, taskId],
  );

  const videoGalleryItems = buildVideoGalleryItems({
    videoGalleryTasks,
    activeVideoIndex,
    storageScope,
    getRatio,
    locale,
  });

  const imageGalleryTasks = useMemo(() => {
    const base = tasks && tasks.length > 0 ? extractImageGalleryTasks(tasks) : [];
    if (task && isImagePreview && !base.some((item) => item.task_id === task.task_id)) {
      return [task, ...base];
    }
    return base;
  }, [tasks, task, isImagePreview]);

  const activeImageIndex = useMemo(
    () =>
      resolveWorkPreviewActiveIndex(
        imageGalleryTasks.map((item) => ({ key: item.task_id })),
        taskId,
      ),
    [imageGalleryTasks, taskId],
  );

  const imageGalleryItems = useMemo<FullscreenGalleryItem[]>(() => {
    if (imageGalleryTasks.length <= 1 || showingMultiView) return [];
    return imageGalleryTasks.map((item) => {
      const media = resolveWorkCardMedia(item);
      const src = media.posterSource ?? (MEDIA_ASSETS.starmiroHomeKnit as number);
      return {
        key: item.task_id,
        source: src,
        thumbnailSource: src,
        aspectRatio: resolveTaskMediaAspectRatio(item, getRatio(src)),
        title: localizeTaskTitle(item.title, locale),
      };
    });
  }, [imageGalleryTasks, showingMultiView, getRatio, locale]);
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

  const { reset: resetSaveAction } = saveAction;
  const closeModal = useCallback(() => {
    resetSaveAction();
    setMultiViewTaskId(null);
    setConfirmDeleteTaskId(null);
    setReportTaskId(null);
    setVideoPanel(null);
    onClose();
  }, [onClose, resetSaveAction, setVideoPanel, setConfirmDeleteTaskId, setMultiViewTaskId, setReportTaskId]);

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

  const handleSavePreviewMedia = async () => {
    if (!task) return false;
    return saveAction.runSave(() => {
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
        showToast(t('workPreview.livePickVideoHint'), 'info');
        router.push('/remake');
        return;
      }
      prepareRemake({ video: plan.video });
      router.push('/remake');
    });
  };

  const handleShare = () => {
    if (!task) return;
    const mediaType = isVideoTaskKind(task.kind) ? 'video' : 'image';
    const recordExport = (destination: 'system_share' | 'copy_link') => {
      captureProductEvent('work_exported', { media_type: mediaType, destination });
    };
    const runNativeShare = (content: Parameters<typeof Share.share>[0]) => {
      void Share.share(content)
        .then((result) => {
          if (isNativeShareCompleted(result.action, Share.dismissedAction)) {
            recordExport('system_share');
          }
        })
        .catch(() => undefined);
    };
    const runWebShare = (
      nav: { share: (data: { title?: string; text?: string; url?: string }) => Promise<void> },
      data: { title?: string; text?: string; url?: string },
    ) => {
      void nav
        .share(data)
        .then(() => {
          recordExport('system_share');
        })
        .catch(() => undefined);
    };
    if (isLocalImportedTask(task)) {
      const localFileUri = isVideoTaskKind(task.kind)
        ? (typeof task.video_uri === 'string' ? task.video_uri.trim() : '')
        : (typeof task.image_uri === 'string' ? task.image_uri.trim() : '');
      const remoteSourceUrl =
        task.source_url && /^https?:\/\//i.test(task.source_url) ? task.source_url : '';

      if (Platform.OS === 'web') {
        const nav = typeof navigator !== 'undefined' ? navigator : undefined;
        if (remoteSourceUrl && nav && typeof nav.share === 'function') {
          runWebShare(nav, {
            title: t('workPreview.shareTitle', { brand: brandName, title: localizedTitle }),
            text: `${localizedTitle} ${remoteSourceUrl}`,
            url: remoteSourceUrl,
          });
          return;
        }
        if (remoteSourceUrl && nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
          void nav.clipboard
            .writeText(remoteSourceUrl)
            .then(() => {
              recordExport('copy_link');
              showToast(t('workPreview.copiedSource'), 'success');
            })
            .catch(() => showToast(t('workPreview.copyUnsupported'), 'info'));
          return;
        }
        showToast(t('workPreview.localSavedHint'), 'info');
        return;
      }

      if (Platform.OS === 'ios' && localFileUri.startsWith('file://')) {
        runNativeShare({ url: localFileUri });
        return;
      }
      if (remoteSourceUrl) {
        runNativeShare({ message: `${localizedTitle} ${remoteSourceUrl}` });
        return;
      }
      runNativeShare({ message: localizedTitle });
      return;
    }

    if (Platform.OS === 'ios') {
      const candidateCachedUri = isVideoTaskKind(task.kind)
        ? cachedVideoUri
        : showingMultiView
          ? cachedMultiviewSource
          : cachedPosterSource;
      if (candidateCachedUri && verifyCachedWorkFileExists(candidateCachedUri)) {
        runNativeShare({ url: candidateCachedUri });
        return;
      }
    }

    const shareUrl = task.video_uri ?? '';
    const message = shareUrl
      ? t('workPreview.shareMessage', { brand: brandName, title: localizedTitle, url: shareUrl })
      : t('workPreview.shareMessageNoUrl', { brand: brandName, title: localizedTitle });
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      if (nav && typeof nav.share === 'function') {
        runWebShare(nav, {
          title: t('workPreview.shareTitle', { brand: brandName, title: localizedTitle }),
          text: message,
          ...(shareUrl ? { url: shareUrl } : {}),
        });
        return;
      }
      if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
        void nav.clipboard
          .writeText(shareUrl || message)
          .then(() => {
            recordExport('copy_link');
            showToast(t('workPreview.copiedWork'), 'success');
          })
          .catch(() => showToast(t('workPreview.copyUnsupported'), 'info'));
        return;
      }
      showToast(t('workPreview.webShareHint'), 'info');
      return;
    }
    runNativeShare({ message });
  };

  const isLocalTask = isLocalImportedTask(task);
  const isOptimistic = isOptimisticTask(task);

  const handleModalClose = () => {
    if (writingCaption) {
      setVideoPanel(null);
      return;
    }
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
      ? t('workPreview.deleteConfirmLocal', { title: localizedTitle })
      : isOptimistic
        ? t('workPreview.deleteConfirmOptimistic', { title: localizedTitle })
        : dataMode === 'live'
          ? t('workPreview.deleteConfirmLive', { title: localizedTitle })
          : t('workPreview.deleteConfirmMock', { title: localizedTitle })
    : '';

  const deleteConfirmFooter = task ? (
    <>
      <InkButton
        label={t('common.cancel')}
        variant="secondary"
        onPress={() => setConfirmDeleteTaskId(null)}
        style={{ flex: 1 }}
      />
      <InkButton
        label={t('workPreview.confirmDelete')}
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
          label: t('common.share'),
          accessibilityLabel: t('common.share'),
          icon: <Share2 size={availableCaptionKey ? 27 : 20} color={COLORS.textPrimary} strokeWidth={1.85} />,
          onPress: () => {
            if (availableCaptionKey) {
              setVideoPanel({ key: availableCaptionKey, mode: 'share' });
            } else {
              handleShare();
            }
          },
        }
      : null;

  const sharedRightAction: FullscreenImageViewerActionItem | null =
    task && (isImagePreview || isVideoPreview)
      ? {
          key: 'delete',
          label: t('workPreview.deleteWork'),
          accessibilityLabel: t('workPreview.deleteWork'),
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
            label: saveAction.phase === 'idle' ? t('common.save') : saveAction.label,
            accessibilityLabel: saveAction.label,
            tone: saveAction.phase === 'saved' ? 'success' : 'default',
            loading: savingMedia,
            icon:
              saveAction.phase === 'saved' ? (
                <Check size={availableCaptionKey ? 27 : 18} color={COLORS.success} strokeWidth={2.2} />
              ) : (
                <Download size={availableCaptionKey ? 27 : 18} color={COLORS.textPrimary} strokeWidth={1.85} />
              ),
            onPress: () => handleSavePreviewMedia(),
          },
          {
            key: 'remake',
            label: t('workPreview.remake'),
            accessibilityLabel: t('workPreview.remake'),
            disabled: savingMedia,
            icon: <Clapperboard size={availableCaptionKey ? 27 : 18} color={COLORS.textPrimary} strokeWidth={1.85} />,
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
  const showSaveAsIdentity = Boolean(
    task &&
      isImagePreview &&
      !isLocalTask &&
      (task.kind === 'styling' || task.kind === 'character') &&
      task.status === 'succeeded' &&
      task.image_uri,
  );
  const putUpscaleInMore = Boolean(
    imageUpscaleSource && (showCharacterMultiviewToggle || showSaveAsIdentity),
  );
  const putUpscaleInCenter = Boolean(imageUpscaleSource && !putUpscaleInMore);
  const savedAlready = Boolean(
    task &&
      showSaveAsIdentity &&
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
                  label: showingMultiView ? t('workPreview.viewMain') : t('workPreview.view360'),
                  accessibilityLabel: showingMultiView
                    ? t('workPreview.viewMainA11y')
                    : t('workPreview.view360A11y'),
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
          ...(showSaveAsIdentity
            ? [
                {
                  key: 'save-identity',
                  label: savedAlready
                    ? t('workPreview.savedIdentity')
                    : t('workPreview.saveAsIdentity'),
                  accessibilityLabel: savedAlready
                    ? t('workPreview.savedIdentityA11y')
                    : t('workPreview.saveAsIdentity'),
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
                  label: t('workPreview.upscale'),
                  accessibilityLabel: t('workPreview.upscale'),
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
                  label: t('workPreview.upscale'),
                  accessibilityLabel: t('workPreview.upscale'),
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

  const canUpscaleCurrentVideo = Boolean(
    task && isVideoPreview && isVideoTaskKind(task.kind) && (isLocalTask ? canUpscaleLocal : canUpscaleVideo),
  );
  const videoUpscaleSource =
    task && canUpscaleCurrentVideo ? buildUpscaleVideoSourceFromTask(task, dataMode) : null;

  const videoUpscaleActions: FullscreenImageViewerActionItem[] = videoUpscaleSource
    ? [{
        key: 'upscale',
        label: t('workPreview.upscale'),
        accessibilityLabel: t('workPreview.upscale'),
        disabled: savingMedia,
        icon: <Sparkles size={18} color={COLORS.textPrimary} strokeWidth={1.85} />,
        onPress: () => {
          closeAndRunAfterDismiss(() => {
            useWorkbenchStore.getState().prepareUpscaleVideo(videoUpscaleSource);
            router.push('/upscale-video');
          });
        },
      }]
    : [];
  const videoCenterActions = availableCaptionKey
    ? baseCenterActions
    : [...baseCenterActions, ...videoUpscaleActions];
  const videoMoreActions = availableCaptionKey
    ? [...videoUpscaleActions, ...reportMoreActions, ...(sharedRightAction ? [sharedRightAction] : [])]
    : reportMoreActions;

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
      title={t('workPreview.confirmDeleteTitle')}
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
            label={t('workPreview.deleteWork')}
            variant="danger"
            onPress={() => setConfirmDeleteTaskId(task.task_id)}
            style={{ flex: 1 }}
          />
          <InkButton
            label={isOptimistic ? t('workPreview.retrySubmit') : t('workPreview.regenerate')}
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
        title={localizedTitle}
        presentation="modal"
        galleryItems={imageGalleryItems.length > 1 ? imageGalleryItems : undefined}
        activeIndex={imageGalleryItems.length > 1 ? activeImageIndex : undefined}
        onActiveIndexChange={
          imageGalleryItems.length > 1
            ? (nextIndex) => {
                const nextTask = imageGalleryTasks[nextIndex];
                if (nextTask) {
                  setMultiViewTaskId(null);
                  setConfirmDeleteTaskId(null);
                  setReportTaskId(null);
                  setVideoPanel(null);
                  onSelectTask?.(nextTask.task_id);
                }
              }
            : undefined
        }
        onEndReached={imageGalleryItems.length > 1 ? onEndReached : undefined}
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
        posterSource={videoPosterSource}
        aspectRatio={effectiveRatio}
        durationSec={task?.duration_sec ?? null}
        title={localizedTitle}
        presentation="modal"
        suspended={confirmingDelete || reportingWork || writingCaption}
        galleryItems={videoGalleryItems.length > 1 ? videoGalleryItems : undefined}
        activeIndex={videoGalleryItems.length > 1 ? activeVideoIndex : undefined}
        onActiveIndexChange={
          videoGalleryItems.length > 1
            ? (nextIndex) => {
                const nextTask = videoGalleryTasks[nextIndex];
                if (nextTask) {
                  setConfirmDeleteTaskId(null);
                  setReportTaskId(null);
                  setVideoPanel(null);
                  onSelectTask?.(nextTask.task_id);
                }
              }
            : undefined
        }
        onEndReached={videoGalleryItems.length > 1 ? onEndReached : undefined}
        scope={storageScope}
        networkMode={networkMode}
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
        workCaption={availableCaptionKey ? (
          <WorkCaptionAction
            caption={caption}
            onEdit={() => setVideoPanel({ key: availableCaptionKey, mode: 'edit' })}
          />
        ) : undefined}
        centerActions={videoCenterActions}
        rightAction={availableCaptionKey ? null : sharedRightAction}
        moreActions={videoMoreActions}
        footerNotice={isVideoPreview && !writingCaption ? saveActionNoticeNode : undefined}
        overlay={
          task && writingCaption && videoPanel ? (
            <WorkCaptionSheet
              key={videoPanel.key}
              mode={videoPanel.mode}
              caption={caption}
              onClose={() => setVideoPanel(null)}
              onSave={handleSavePreviewMedia}
              onSystemShare={handleShare}
              saved={saveAction.inPhotos}
              saving={savingMedia}
              saveLabel={saveAction.label}
              saveNotice={saveActionNoticeNode}
            />
          ) : isVideoPreview ? activePreviewOverlayNode : undefined
        }
      />

      <BottomSheetModal
        visible={isFailedSheet}
        title={confirmingDelete ? t('workPreview.confirmDeleteTitle') : localizedTitle}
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
                    ? t('workPreview.optimisticFailFallback')
                    : t('workPreview.timeoutFailFallback'))}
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
