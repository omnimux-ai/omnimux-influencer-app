import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  MEDIA_SAVE_MIN_BUSY_MS,
  MEDIA_SAVE_SUCCESS_HOLD_MS,
  classifyMediaSaveError,
  formatMediaSaveButtonLabel,
  formatMediaSaveSuccessMessage,
  shouldShowPostSaveNotice,
  type MediaSaveFeedbackNotice,
  type MediaSavePhase,
  type ResolvedSaveTarget,
} from '@/domain/influencer/media-save';
import { translate, useLocale } from '@/i18n';
import { captureProductEvent } from '@/services/analytics/product-analytics';
import { saveMediaToPhotoLibrary } from '@/services/api/media-save-service';

const POST_SAVE_NOTICE_DURATION_MS = 3200;

interface MediaSaveHookState {
  forKey: string | null;
  phase: MediaSavePhase;
  downloadProgress: number | null;
  notice: MediaSaveFeedbackNotice | null;
  inPhotos?: boolean;
}

interface UseMediaSaveActionOptions {
  targetKey: string | null;
  idleLabel?: string;
}

export function useMediaSaveAction(options: UseMediaSaveActionOptions) {
  const locale = useLocale();
  const { targetKey, idleLabel = translate(locale, 'common.saveToPhotos') } = options;
  const [saveState, setSaveState] = useState<MediaSaveHookState>({
    forKey: targetKey,
    phase: 'idle',
    downloadProgress: null,
    notice: null,
  });

  const isCurrentTarget = saveState.forKey === targetKey;
  // Discard the old phase immediately. A → B → A must not revive a cancelled download.
  if (!isCurrentTarget) {
    setSaveState({ forKey: targetKey, phase: 'idle', downloadProgress: null, notice: null });
  }
  const phase: MediaSavePhase = isCurrentTarget ? saveState.phase : 'idle';
  const downloadProgress = isCurrentTarget ? saveState.downloadProgress : null;
  const notice = isCurrentTarget ? saveState.notice : null;

  const mountedRef = useRef(true);
  const runIdRef = useRef(0);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRetryRef = useRef<{
    resolveTarget: () => ResolvedSaveTarget | null;
    token?: string | null;
  } | null>(null);
  const awaitingSettingsReturnRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    clearTimers();
    awaitingSettingsReturnRef.current = false;
    lastRetryRef.current = null;
    setSaveState({
      forKey: targetKey,
      phase: 'idle',
      downloadProgress: null,
      notice: null,
    });
  }, [clearTimers, targetKey]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      clearTimers();
    };
  }, [clearTimers]);

  useEffect(() => {
    runIdRef.current += 1;
    clearTimers();
    awaitingSettingsReturnRef.current = false;
    lastRetryRef.current = null;
  }, [targetKey, clearTimers]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && awaitingSettingsReturnRef.current) {
        awaitingSettingsReturnRef.current = false;
        setSaveState((curr) =>
          curr.notice?.actionKind === 'open_settings' ? { ...curr, notice: null } : curr,
        );
      }
    });
    return () => sub.remove();
  }, []);

  const dismissNotice = useCallback(() => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    awaitingSettingsReturnRef.current = false;
    setSaveState((curr) => (curr.forKey === targetKey ? { ...curr, notice: null } : curr));
  }, [targetKey]);

  const runSave = useCallback(
    async (
      resolveTarget: () => ResolvedSaveTarget | null,
      token?: string | null,
    ): Promise<boolean> => {
      if (phase === 'downloading' || phase === 'saving') {
        return false;
      }
      if (phase === 'saved') {
        void Haptics.selectionAsync().catch(() => undefined);
        return saveState.inPhotos === true;
      }

      const target = resolveTarget();
      if (!target) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
          () => undefined,
        );
        setSaveState({
          forKey: targetKey,
          phase: 'idle',
          downloadProgress: null,
          notice: {
            tone: 'error',
            message: translate(locale, 'viewer.noSavableMedia'),
          },
        });
        return false;
      }

      lastRetryRef.current = { resolveTarget, token };
      clearTimers();
      awaitingSettingsReturnRef.current = false;

      const runKey = targetKey;
      const currentRunId = ++runIdRef.current;
      const startedAt = Date.now();
      setSaveState({
        forKey: runKey,
        phase: 'saving',
        downloadProgress: null,
        notice: null,
      });

      try {
        const delivery = await saveMediaToPhotoLibrary({
          source: target.source,
          mediaKind: target.mediaKind,
          token,
          onStageChange: (stage) => {
            if (!mountedRef.current || runIdRef.current !== currentRunId) return;
            setSaveState((curr) => ({
              forKey: runKey,
              phase: stage,
              downloadProgress: stage === 'downloading' ? curr.downloadProgress : null,
              notice: null,
            }));
          },
          onDownloadProgress: (percent) => {
            if (!mountedRef.current || runIdRef.current !== currentRunId) return;
            setSaveState((curr) =>
              curr.forKey === runKey
                ? { ...curr, downloadProgress: percent }
                : curr,
            );
          },
        });

        const remainingMs = MEDIA_SAVE_MIN_BUSY_MS - (Date.now() - startedAt);
        if (remainingMs > 0) {
          // Resolve the caller even if the target changes during the minimum busy interval.
          await new Promise<void>((resolve) => setTimeout(resolve, remainingMs));
        }

        if (!mountedRef.current || runIdRef.current !== currentRunId) {
          return false;
        }

        const nextNotice: MediaSaveFeedbackNotice | null = shouldShowPostSaveNotice(target, delivery)
          ? {
              tone: target.isFallbackCover || delivery === 'opened_tab' ? 'info' : 'success',
              message: formatMediaSaveSuccessMessage(target, delivery),
            }
          : null;

        setSaveState({
          forKey: runKey,
          phase: 'saved',
          downloadProgress: null,
          notice: nextNotice,
          inPhotos: delivery === 'photo_library' && !target.isFallbackCover,
        });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => undefined,
        );

        if (nextNotice) {
          noticeTimerRef.current = setTimeout(() => {
            if (mountedRef.current && runIdRef.current === currentRunId) {
              setSaveState((curr) =>
                curr.forKey === runKey ? { ...curr, notice: null } : curr,
              );
            }
          }, POST_SAVE_NOTICE_DURATION_MS);
        }

        holdTimerRef.current = setTimeout(() => {
          if (mountedRef.current && runIdRef.current === currentRunId) {
            setSaveState((curr) =>
              curr.forKey === runKey ? { ...curr, phase: 'idle' } : curr,
            );
          }
        }, MEDIA_SAVE_SUCCESS_HOLD_MS);
        const savedToAlbum = delivery === 'photo_library' && !target.isFallbackCover;
        if (savedToAlbum) {
          captureProductEvent('work_exported', {
            media_type: target.mediaKind,
            destination: 'album',
          });
        }
        return savedToAlbum;
      } catch (err) {
        if (!mountedRef.current || runIdRef.current !== currentRunId) {
          return false;
        }
        clearTimers();
        const classified = classifyMediaSaveError(err);
        const hapticType =
          classified.code === 'permission_denied'
            ? Haptics.NotificationFeedbackType.Warning
            : Haptics.NotificationFeedbackType.Error;
        void Haptics.notificationAsync(hapticType).catch(() => undefined);
        setSaveState({
          forKey: runKey,
          phase: 'idle',
          downloadProgress: null,
          notice: {
            tone: classified.code === 'permission_denied' ? 'warning' : 'error',
            message: classified.message,
            actionKind: classified.actionKind,
          },
        });
        return false;
      }
    },
    [clearTimers, locale, phase, saveState.inPhotos, targetKey],
  );

  const handleNoticeAction = useCallback(() => {
    if (!notice?.actionKind) return;
    if (notice.actionKind === 'open_settings') {
      awaitingSettingsReturnRef.current = true;
      void Linking.openSettings().catch(() => {
        awaitingSettingsReturnRef.current = false;
      });
      return;
    }
    if (notice.actionKind === 'retry' && lastRetryRef.current) {
      const { resolveTarget, token } = lastRetryRef.current;
      void runSave(resolveTarget, token);
    }
  }, [notice, runSave]);

  const busy = phase === 'downloading' || phase === 'saving';
  const label = formatMediaSaveButtonLabel(phase, downloadProgress, idleLabel);
  const actionLabel =
    notice?.actionKind === 'open_settings'
      ? translate(locale, 'common.goSettings')
      : notice?.actionKind === 'retry'
        ? translate(locale, 'common.retry')
        : undefined;

  return {
    phase,
    inPhotos: isCurrentTarget && saveState.inPhotos === true,
    busy,
    label,
    downloadProgress,
    notice,
    actionLabel,
    runSave,
    handleNoticeAction,
    dismissNotice,
    reset,
  };
}
