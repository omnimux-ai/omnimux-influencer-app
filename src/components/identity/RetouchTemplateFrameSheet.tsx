import { Download, ChevronLeft } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { ExploreTemplatePickerGrid } from '@/components/ui/ExploreTemplatePickerGrid';
import { InkButton } from '@/components/ui/InkButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  VideoFrameScrubber,
  isPlayableVideoUri,
  type ScrubberVideoSource,
  type VideoFrameScrubberHandle,
} from '@/components/ui/VideoFrameScrubber';
import { buildTemplateRefVideo } from '@/domain/influencer/explore-adapter';
import { classifyMediaSaveError } from '@/domain/influencer/media-save';
import {
  buildRetouchTemplateFrameReference,
  resolveRetouchTemplateFrameBackPhase,
  resolveRetouchTemplateFrameTitle,
  type RetouchTemplateFramePhase,
} from '@/domain/influencer/retouch-template-frame';
import { resolveStyleTemplateFooterSummary } from '@/domain/influencer/style-extract';
import type { StylingCustomUploadItem } from '@/domain/influencer/styling';
import { localizeTemplateTitle } from '@/domain/influencer/mock-catalog-en';
import { useLocale, useT } from '@/i18n';
import { saveMediaToPhotoLibrary } from '@/services/api/media-save-service';
import type { HeroTemplateItem } from '@/services/api/starmiro-catalog';
import { cleanupCapturedFrameFile } from '@/services/media/video-frame-capture';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import * as Haptics from 'expo-haptics';

export interface RetouchTemplateFrameSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectFrame: (item: StylingCustomUploadItem) => void;
}

function RetouchTemplateFrameSheetContent(
  props: Omit<RetouchTemplateFrameSheetProps, 'visible'>,
) {
  const dataMode = useAuthStore((s) => s.dataMode);
  const authToken = useAuthStore((s) => s.token);
  const t = useT();
  const locale = useLocale();
  const showToast = useToastStore((s) => s.show);
  const clearToast = useToastStore((s) => s.clear);

  const [phase, setPhase] = useState<RetouchTemplateFramePhase>('template');
  const [selectedTemplate, setSelectedTemplate] = useState<HeroTemplateItem | null>(null);
  const [scrubberVideo, setScrubberVideo] = useState<ScrubberVideoSource | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [savingFrame, setSavingFrame] = useState(false);

  const scrubberRef = useRef<VideoFrameScrubberHandle | null>(null);

  useEffect(() => {
    clearToast();
  }, [clearToast]);

  const busy = capturing || savingFrame;
  const backPhase = resolveRetouchTemplateFrameBackPhase(phase);

  const handleRequestClose = () => {
    if (busy) return;
    scrubberRef.current?.pause();
    props.onClose();
  };

  const handleNavigateBack = () => {
    if (!backPhase || busy) return;
    if (phase === 'scrubber') {
      scrubberRef.current?.pause();
      scrubberRef.current?.releaseFilmstrip();
    }
    setPhase(backPhase);
  };

  const handleConfirmTemplateSelection = () => {
    if (!selectedTemplate) return;
    const video = buildTemplateRefVideo(selectedTemplate, dataMode);
    if (!video) {
      showToast(t('retouch.templateUnavailable'), 'info');
      return;
    }
    void Haptics.selectionAsync().catch(() => undefined);
    setScrubberVideo({
      uri: video.uri,
      fileName: video.fileName,
      durationSec: Math.max(0.5, video.durationSec || 10),
      cover: video.cover,
      isRealVideo: isPlayableVideoUri(video.uri),
    });
    setPhase('scrubber');
  };

  const handleSaveFrameToAlbum = async () => {
    if (savingFrame || capturing || !scrubberRef.current) return;
    setSavingFrame(true);
    let capturedUri: string | null = null;
    let isTempFile = false;
    try {
      const frame = await scrubberRef.current.captureCurrentFrame();
      capturedUri = frame.uri;
      isTempFile = frame.isTempFile;
      await saveMediaToPhotoLibrary({
        source: frame.uri,
        mediaKind: 'image',
        token: authToken,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined,
      );
      showToast(t('common.savedToPhotos'), 'success');
    } catch (err) {
      showToast(classifyMediaSaveError(err, locale).message, 'error');
    } finally {
      if (isTempFile && capturedUri) {
        cleanupCapturedFrameFile(capturedUri);
      }
      setSavingFrame(false);
    }
  };

  const handleConfirmScrubbedFrame = async () => {
    if (capturing || savingFrame || !scrubberRef.current || !scrubberVideo) return;
    setCapturing(true);
    try {
      const frame = await scrubberRef.current.captureCurrentFrame();
      void Haptics.selectionAsync().catch(() => undefined);
      const token = Math.random().toString(16).slice(2, 6);
      const candidate = buildRetouchTemplateFrameReference({
        id: `template-frame-${Date.now()}-${token}`,
        uri: frame.uri,
        templateTitle: scrubberVideo.fileName,
        bytes: frame.bytes,
        mimeType: frame.mimeType,
        locale,
      });
      props.onSelectFrame(candidate);
      scrubberRef.current?.pause();
      props.onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('retouch.captureFailed'), 'error');
    } finally {
      setCapturing(false);
    }
  };

  const renderFooter = () => {
    if (phase === 'template') {
      const localizedTpl = selectedTemplate
        ? {
            ...selectedTemplate,
            title: localizeTemplateTitle(selectedTemplate.id, selectedTemplate.title, locale),
          }
        : null;
      return (
        <View key="footer-template" style={styles.footerPhaseRow}>
          <Text style={styles.templateFooterSummary} numberOfLines={1}>
            {resolveStyleTemplateFooterSummary(localizedTpl, locale)}
          </Text>
          <InkButton
            label={t('retouch.captureFrame')}
            disabled={!selectedTemplate}
            onPress={handleConfirmTemplateSelection}
            style={styles.templateConfirmBtn}
          />
        </View>
      );
    }

    return (
      <View key="footer-scrubber" style={styles.footerPhaseRow}>
        <InkButton
          label={t('retouch.saveFrame')}
          variant="secondary"
          icon={<Download size={16} color={COLORS.textPrimary} />}
          loading={savingFrame}
          disabled={capturing}
          onPress={() => void handleSaveFrameToAlbum()}
          style={{ flex: 1 }}
        />
        <InkButton
          label={t('retouch.selectFrame')}
          loading={capturing}
          disabled={savingFrame}
          onPress={() => void handleConfirmScrubbedFrame()}
          style={{ flex: 1 }}
        />
      </View>
    );
  };

  return (
    <BottomSheetModal
      visible
      title={resolveRetouchTemplateFrameTitle(phase, locale)}
      headerLeft={
        backPhase ? (
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('retouch.backPrevStep')}
            disabled={busy}
            haptic
            onPress={handleNavigateBack}
            style={[styles.headerBackBtn, busy && styles.disabledBtn]}
          >
            <ChevronLeft size={20} color={COLORS.textPrimary} />
          </SpringPressable>
        ) : undefined
      }
      presentation="overlay"
      avoidKeyboard={false}
      scrollable={phase !== 'template'}
      sheetSize={phase === 'template' ? 'tall' : 'auto'}
      dismissible={!busy}
      onClose={handleRequestClose}
      footer={renderFooter()}
    >
      {phase === 'template' ? (
        <ExploreTemplatePickerGrid
          active
          selectedTemplateId={selectedTemplate?.id ?? null}
          onSelectTemplate={setSelectedTemplate}
        />
      ) : null}

      {phase === 'scrubber' && scrubberVideo ? (
        <VideoFrameScrubber key={scrubberVideo.uri} ref={scrubberRef} video={scrubberVideo} />
      ) : null}
    </BottomSheetModal>
  );
}

export function RetouchTemplateFrameSheet(props: RetouchTemplateFrameSheetProps) {
  if (!props.visible) return null;
  const { visible: _visible, ...contentProps } = props;
  return <RetouchTemplateFrameSheetContent {...contentProps} />;
}

const styles = StyleSheet.create({
  headerBackBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.42,
  },
  footerPhaseRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  templateFooterSummary: {
    flex: 1,
    alignSelf: 'center',
    fontSize: 13,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  templateConfirmBtn: {
    flex: 0,
    minWidth: 112,
  },
});
