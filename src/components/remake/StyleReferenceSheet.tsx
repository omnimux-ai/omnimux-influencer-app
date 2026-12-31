import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  Check,
  ChevronLeft,
  Clapperboard,
  Download,
  Film,
  Gem,
  ImagePlus,
  Link2,
  RefreshCw,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { ExploreTemplatePickerGrid } from '@/components/ui/ExploreTemplatePickerGrid';
import { InkButton } from '@/components/ui/InkButton';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  VideoFrameScrubber,
  isPlayableVideoUri,
  type ScrubberVideoSource,
  type VideoFrameScrubberHandle,
} from '@/components/ui/VideoFrameScrubber';
import { buildTemplateRefVideo } from '@/domain/influencer/explore-adapter';
import { resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import { classifyMediaSaveError } from '@/domain/influencer/media-save';
import {
  normalizePickedVideoDurationSec,
  validateImageCandidate,
} from '@/domain/influencer/media-validation';
import {
  formatFrameTimeSec,
  formatStyleExtractCredits,
  getStyleExtractDimMeta,
  inferPickedStyleMediaKind,
  resolveStyleReferenceContainer,
  resolveStyleSheetBackPhase,
  resolveStyleTemplateFooterSummary,
  validateStyleFrameVideoCandidate,
  type StyleReferenceSheetPhase,
  type StyleScrubberOrigin,
} from '@/domain/influencer/style-extract';
import { localizeTemplateTitle } from '@/domain/influencer/mock-catalog-en';
import { useLocale, useT } from '@/i18n';
import type {
  MediaVideoMeta,
  RefImageItem,
  StyleDimensionId,
  StyleExtractRecord,
} from '@/domain/influencer/types';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { saveMediaToPhotoLibrary } from '@/services/api/media-save-service';
import type { HeroTemplateItem } from '@/services/api/starmiro-catalog';
import { optimizeLocalImageForUpload } from '@/services/media/image-upload-optimizer';
import { cleanupCapturedFrameFile } from '@/services/media/video-frame-capture';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import type { SubmitNavigationOptions } from '@/stores/workbench/types';
import { useWorkbenchStore } from '@/stores/workbench-store';
import type { StyleReferenceInput } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface StyleReferenceSheetProps {
  visible: boolean;
  dim: StyleDimensionId;
  refVideo: MediaVideoMeta | null;
  existingRecord: StyleExtractRecord | null;
  existingCustomImage: RefImageItem | null;
  extractAvailable: boolean;
  creditsCost: number;
  onClose: () => void;
  onApplyDirect: (dim: StyleDimensionId, input: StyleReferenceInput) => void;
  onStartExtract: (
    dim: StyleDimensionId,
    input: StyleReferenceInput,
    opts?: SubmitNavigationOptions,
  ) => Promise<boolean>;
  onCommitMode: (dim: StyleDimensionId, viewMode: 'extracted' | 'original') => void;
}

function cleanupTempCachedVideo(uri?: string | null): void {
  if (!uri || Platform.OS === 'web') return;
  if (!uri.startsWith('file://') || !uri.includes('starmiro-extract-')) return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best-effort temp video cleanup.
  }
}

function deriveInitialSheetState(
  rec: StyleExtractRecord | null,
  custom: RefImageItem | null,
): {
  phase: StyleReferenceSheetPhase;
  draftInput: StyleReferenceInput | null;
  viewMode: 'extracted' | 'original';
  draftFromVideo: boolean;
} {
  if (rec?.status === 'succeeded' && (rec.extractedUri || rec.extractedRemoteUrl)) {
    return {
      phase: 'compare',
      viewMode: rec.viewMode === 'original' ? 'original' : 'extracted',
      draftFromVideo: rec.sourceKind === 'video_frame',
      draftInput: {
        uri: rec.sourceUri,
        label: rec.sourceLabel,
        sourceKind: rec.sourceKind,
        sourceTimeSec: rec.sourceTimeSec,
        sourceDurationSec: rec.sourceDurationSec,
        sourceAspectRatio: rec.sourceAspectRatio,
        mimeType: rec.sourceMimeType,
        bytes: rec.sourceBytes,
        remoteUrl: rec.sourceRemoteUrl,
      },
    };
  }
  if (rec?.status === 'failed' && rec.sourceUri) {
    return {
      phase: 'error',
      viewMode: 'extracted',
      draftFromVideo: rec.sourceKind === 'video_frame',
      draftInput: {
        uri: rec.sourceUri,
        label: rec.sourceLabel,
        sourceKind: rec.sourceKind,
        sourceTimeSec: rec.sourceTimeSec,
        sourceDurationSec: rec.sourceDurationSec,
        sourceAspectRatio: rec.sourceAspectRatio,
        mimeType: rec.sourceMimeType,
        bytes: rec.sourceBytes,
        remoteUrl: rec.sourceRemoteUrl,
      },
    };
  }
  if (rec?.sourceUri) {
    return {
      phase: 'ready',
      viewMode: 'extracted',
      draftFromVideo: rec.sourceKind === 'video_frame',
      draftInput: {
        uri: rec.sourceUri,
        label: rec.sourceLabel,
        sourceKind: rec.sourceKind,
        sourceTimeSec: rec.sourceTimeSec,
        sourceDurationSec: rec.sourceDurationSec,
        sourceAspectRatio: rec.sourceAspectRatio,
        mimeType: rec.sourceMimeType,
        bytes: rec.sourceBytes,
        remoteUrl: rec.sourceRemoteUrl,
      },
    };
  }
  if (custom?.uri) {
    return {
      phase: 'ready',
      viewMode: 'extracted',
      draftFromVideo: false,
      draftInput: {
        uri: custom.uri,
        label: custom.label,
        sourceKind: 'album',
        mimeType: custom.mimeType,
        bytes: custom.bytes,
        remoteUrl: custom.remoteUrl,
      },
    };
  }
  return {
    phase: 'source',
    viewMode: 'extracted',
    draftFromVideo: false,
    draftInput: null,
  };
}

function StyleReferenceSheetContent(props: Omit<StyleReferenceSheetProps, 'visible'>) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const showToast = useToastStore((s) => s.show);
  const clearToast = useToastStore((s) => s.clear);
  const dataMode = useAuthStore((s) => s.dataMode);
  const isGuest = useAuthStore((s) => s.isGuest);
  const authToken = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const storageScope = resolveIdentityStorageScope({
    dataMode,
    isGuest,
    token: authToken,
    accountKey,
  });
  const preuploadLocalImage = useWorkbenchStore((s) => s.preuploadLocalImage);
  const importStyleReferenceVideoFromLink = useWorkbenchStore(
    (s) => s.importStyleReferenceVideoFromLink,
  );

  const dimMeta = getStyleExtractDimMeta(props.dim, locale);

  const [initial] = useState(() =>
    deriveInitialSheetState(props.existingRecord, props.existingCustomImage),
  );
  const [phase, setPhase] = useState<StyleReferenceSheetPhase>(initial.phase);
  const [scrubberOrigin, setScrubberOrigin] = useState<StyleScrubberOrigin>('current');
  const [draftFromVideo, setDraftFromVideo] = useState(initial.draftFromVideo);
  const [pickingMedia, setPickingMedia] = useState(false);
  const [scrubberVideo, setScrubberVideo] = useState<ScrubberVideoSource | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [savingFrame, setSavingFrame] = useState(false);
  const [submittingExtract, setSubmittingExtract] = useState(false);

  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkAuthorized, setLinkAuthorized] = useState(false);
  const [linkImporting, setLinkImporting] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const [selectedTemplate, setSelectedTemplate] = useState<HeroTemplateItem | null>(null);

  const [draftInput, setDraftInput] = useState<StyleReferenceInput | null>(initial.draftInput);
  const [viewMode, setViewMode] = useState<'extracted' | 'original'>(initial.viewMode);
  const [peekingOriginal, setPeekingOriginal] = useState(false);

  const scrubberRef = useRef<VideoFrameScrubberHandle | null>(null);
  const pendingTempUrisRef = useRef<Set<string>>(new Set());
  const pendingTempVideoUrisRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const existingSourceUriRef = useRef(props.existingRecord?.sourceUri);
  const existingCustomUriRef = useRef(props.existingCustomImage?.uri);

  useEffect(() => {
    existingSourceUriRef.current = props.existingRecord?.sourceUri;
    existingCustomUriRef.current = props.existingCustomImage?.uri;
  }, [props.existingCustomImage?.uri, props.existingRecord?.sourceUri]);

  useEffect(() => {
    if (dataMode !== 'live' || !draftInput?.uri || draftInput.remoteUrl) return;
    preuploadLocalImage(draftInput.uri, {
      tag: `style-extract-${props.dim}`,
      knownMeta: {
        bytes: draftInput.bytes,
        mimeType: draftInput.mimeType,
      },
    });
  }, [dataMode, draftInput, preuploadLocalImage, props.dim]);

  const cleanupUncommittedDraft = useCallback(() => {
    for (const uri of pendingTempUrisRef.current) {
      if (
        uri !== existingSourceUriRef.current &&
        uri !== existingCustomUriRef.current
      ) {
        cleanupCapturedFrameFile(uri);
      }
    }
    pendingTempUrisRef.current.clear();
  }, []);

  const cleanupTempVideos = useCallback(() => {
    for (const uri of pendingTempVideoUrisRef.current) {
      cleanupTempCachedVideo(uri);
    }
    pendingTempVideoUrisRef.current.clear();
  }, []);

  useEffect(() => {
    clearToast();
    return () => {
      cleanupUncommittedDraft();
      cleanupTempVideos();
    };
  }, [cleanupTempVideos, cleanupUncommittedDraft, clearToast]);

  const busy = pickingMedia || linkImporting || capturing || savingFrame || submittingExtract;

  const handleRequestClose = () => {
    if (busy) return;
    scrubberRef.current?.pause();
    cleanupUncommittedDraft();
    cleanupTempVideos();
    props.onClose();
  };

  const openScrubberWithVideo = (video: ScrubberVideoSource, origin: StyleScrubberOrigin) => {
    const durationSec = Math.max(0.5, video.durationSec || 10);
    setScrubberOrigin(origin);
    setScrubberVideo({ ...video, durationSec });
    setPhase('scrubber');
  };

  const handleOpenCurrentVideoScrubber = () => {
    if (!props.refVideo) return;
    openScrubberWithVideo(
      {
        uri: props.refVideo.uri,
        fileName: props.refVideo.fileName || t('styleRef.currentVideo'),
        durationSec: props.refVideo.durationSec || 10,
        cover: props.refVideo.cover,
        isRealVideo: isPlayableVideoUri(props.refVideo.uri),
      },
      'current',
    );
  };

  const handlePickAlbumMedia = async () => {
    if (busy) return;
    setPickingMedia(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsEditing: false,
        quality: 0.92,
        videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const mediaKind = inferPickedStyleMediaKind({
        type: asset.type,
        mimeType: asset.mimeType,
        fileName: asset.fileName,
        uri: asset.uri,
      });

      if (mediaKind === 'video') {
        const container = resolveStyleReferenceContainer({
          uri: asset.uri,
          fileName: asset.fileName,
          mimeType: asset.mimeType,
        });
        const rawDurationSec = normalizePickedVideoDurationSec(asset.duration, Platform.OS);
        const check = validateStyleFrameVideoCandidate(
          {
            container,
            durationSec: rawDurationSec,
          },
          locale,
        );
        if (!check.ok) {
          showToast(check.reason, 'error');
          return;
        }
        openScrubberWithVideo(
          {
            uri: asset.uri,
            fileName: asset.fileName || t('styleRef.albumVideo'),
            durationSec: check.durationSec,
            isRealVideo: true,
          },
          'album',
        );
        return;
      }

      const meta = await resolveLocalFileMeta({
        uri: asset.uri,
        knownBytes: asset.fileSize,
        knownMime: asset.mimeType,
        fallbackMime: 'image/jpeg',
      });
      const optimized = await optimizeLocalImageForUpload({
        uri: asset.uri,
        bytes: meta.bytes > 0 ? meta.bytes : asset.fileSize,
        mimeType: meta.mimeType,
        width: asset.width > 0 ? asset.width : undefined,
        height: asset.height > 0 ? asset.height : undefined,
      });
      const effectiveBytes = optimized.bytes ?? (meta.bytes > 0 ? meta.bytes : asset.fileSize);
      if (effectiveBytes && effectiveBytes > 0) {
        const check = validateImageCandidate(
          { bytes: effectiveBytes, mimeType: optimized.mimeType },
          locale,
        );
        if (!check.ok) {
          showToast(check.reason || t('onboarding.imageInvalid'), 'error');
          return;
        }
      }
      setDraftInput({
        uri: optimized.uri,
        label: t('styleDock.customLabel', { dim: dimMeta.label }),
        sourceKind: 'album',
        mimeType: optimized.mimeType,
        bytes: effectiveBytes,
      });
      setDraftFromVideo(false);
      setPhase('ready');
    } catch {
      const perm = await ImagePicker.getMediaLibraryPermissionsAsync().catch(() => null);
      if (perm && perm.status === 'denied' && perm.canAskAgain === false) {
        showToast(t('styleRef.permDenied'), 'error');
      } else {
        showToast(t('styleRef.albumReadFailed'), 'error');
      }
    } finally {
      setPickingMedia(false);
    }
  };

  const handleImportLink = async () => {
    if (linkImporting || !linkAuthorized || !linkUrlInput.trim()) return;
    setLinkError(null);
    setLinkImporting(true);
    try {
      const res = await importStyleReferenceVideoFromLink(linkUrlInput);
      if (res.ok) {
        if (res.video.tempCacheUri) {
          pendingTempVideoUrisRef.current.add(res.video.tempCacheUri);
        }
        setLinkError(null);
        openScrubberWithVideo(
          {
            uri: res.video.uri,
            fileName: res.video.fileName,
            durationSec: res.video.durationSec,
            cover: res.video.cover,
            isRealVideo: res.video.isRealVideo,
          },
          'link',
        );
      } else if (res.reason === '') {
        scrubberRef.current?.pause();
        cleanupUncommittedDraft();
        cleanupTempVideos();
        props.onClose();
      } else {
        setLinkError(res.reason);
      }
    } finally {
      setLinkImporting(false);
    }
  };

  const handleConfirmTemplateSelection = () => {
    if (!selectedTemplate) return;
    const video = buildTemplateRefVideo(selectedTemplate, dataMode);
    if (!video) {
      showToast(t('retouch.templateUnavailable'), 'info');
      return;
    }
    void Haptics.selectionAsync().catch(() => undefined);
    openScrubberWithVideo(
      {
        uri: video.uri,
        fileName: video.fileName,
        durationSec: video.durationSec,
        cover: video.cover,
        isRealVideo: isPlayableVideoUri(video.uri),
      },
      'template',
    );
  };

  const resolveCurrentCapturedFrame = async (): Promise<StyleReferenceInput> => {
    if (!scrubberRef.current) {
      throw new Error(t('styleRef.selectVideoFirst'));
    }
    const frame = await scrubberRef.current.captureCurrentFrame();
    if (frame.isTempFile) {
      pendingTempUrisRef.current.add(frame.uri);
    }
    return {
      uri: frame.uri,
      label: t('styleDock.customLabel', { dim: dimMeta.label }),
      sourceKind: 'video_frame',
      sourceTimeSec: frame.timeSec,
      sourceDurationSec: frame.durationSec,
      mimeType: frame.mimeType,
      ...(frame.bytes !== undefined ? { bytes: frame.bytes } : {}),
      ...(frame.remoteUrl ? { remoteUrl: frame.remoteUrl } : {}),
    };
  };

  const handleSaveFrameToAlbum = async () => {
    if (savingFrame || capturing) return;
    setSavingFrame(true);
    try {
      const captured = await resolveCurrentCapturedFrame();
      await saveMediaToPhotoLibrary({
        source: captured.uri,
        mediaKind: 'image',
        token: authToken,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      showToast(t('common.savedToPhotos'), 'success');
    } catch (err) {
      showToast(classifyMediaSaveError(err, locale).message, 'error');
    } finally {
      setSavingFrame(false);
    }
  };

  const handleConfirmScrubbedFrame = async () => {
    if (capturing || savingFrame) return;
    setCapturing(true);
    try {
      const captured = await resolveCurrentCapturedFrame();
      void Haptics.selectionAsync().catch(() => undefined);
      setDraftInput(captured);
      setDraftFromVideo(true);
      setPhase('ready');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('retouch.captureFailed'), 'error');
    } finally {
      setCapturing(false);
    }
  };

  const handleUseOriginalDirect = () => {
    if (!draftInput) return;
    pendingTempUrisRef.current.delete(draftInput.uri);
    props.onApplyDirect(props.dim, draftInput);
    cleanupTempVideos();
    props.onClose();
  };

  const handleTriggerExtract = async () => {
    if (!draftInput || submittingExtract) return;
    setSubmittingExtract(true);
    try {
      pendingTempUrisRef.current.delete(draftInput.uri);
      const started = await props.onStartExtract(props.dim, draftInput, {
        onRetrySubmitted: () => {
          if (!mountedRef.current) return;
          cleanupTempVideos();
          props.onClose();
        },
      });
      if (started) {
        cleanupTempVideos();
        props.onClose();
      }
    } finally {
      setSubmittingExtract(false);
    }
  };

  const handleCommitComparison = () => {
    props.onCommitMode(props.dim, viewMode);
    cleanupTempVideos();
    props.onClose();
  };

  const backPhase = resolveStyleSheetBackPhase({
    phase,
    scrubberOrigin,
    draftFromVideo,
  });

  const handleNavigateBack = () => {
    if (!backPhase || busy) return;
    if (phase === 'scrubber') {
      scrubberRef.current?.pause();
      scrubberRef.current?.releaseFilmstrip();
    }
    setPhase(backPhase);
  };

  const sheetTitle =
    phase === 'link'
      ? t('styleRef.linkTitle')
      : phase === 'template'
        ? t('styleRef.templateTitle')
        : phase === 'scrubber'
          ? t('styleRef.captureTitle')
          : dimMeta.title;

  const extractedPreviewUri =
    props.existingRecord?.extractedUri || props.existingRecord?.extractedRemoteUrl || '';
  const compareDisplayUri =
    peekingOriginal || viewMode === 'original'
      ? draftInput?.uri || props.existingRecord?.sourceUri || ''
      : extractedPreviewUri || draftInput?.uri || '';

  const renderFooter = () => {
    if (phase === 'link') {
      return (
        <View key="footer-link" style={styles.footerPhaseRow}>
          <InkButton
            label={t('common.back')}
            variant="secondary"
            disabled={linkImporting}
            onPress={() => setPhase('source')}
            style={{ flex: 1 }}
          />
          <InkButton
            label={t('common.import')}
            variant="primary"
            loading={linkImporting}
            disabled={linkImporting || !linkAuthorized || !linkUrlInput.trim()}
            onPress={() => void handleImportLink()}
            style={{ flex: 1 }}
          />
        </View>
      );
    }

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

    if (phase === 'scrubber') {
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
    }

    if (phase === 'ready' || phase === 'error') {
      return (
        <View key={`footer-${phase}`} style={styles.footerPhaseRow}>
          <InkButton
            label={t('styleRef.useOriginalDirect')}
            variant="secondary"
            disabled={submittingExtract || !draftInput}
            onPress={handleUseOriginalDirect}
            style={{ flex: 1 }}
          />
          <InkButton
            label={phase === 'error' ? t('styleRef.reExtract') : dimMeta.extractBtnLabel}
            trailingIcon={
              props.extractAvailable ? <Gem size={14} color={accent.onPrimary} /> : undefined
            }
            trailingLabel={
              props.extractAvailable ? formatStyleExtractCredits(props.creditsCost) : undefined
            }
            disabled={!props.extractAvailable || !draftInput}
            loading={submittingExtract}
            onPress={() => void handleTriggerExtract()}
            style={{ flex: 1 }}
          />
        </View>
      );
    }

    if (phase === 'compare') {
      return (
        <View key="footer-compare" style={styles.footerPhaseRow}>
          <InkButton
            label={t('styleRef.reExtract')}
            variant="secondary"
            icon={<RefreshCw size={15} color={COLORS.textPrimary} />}
            disabled={!props.extractAvailable}
            loading={submittingExtract}
            onPress={() => void handleTriggerExtract()}
            style={{ flex: 1 }}
          />
          <InkButton
            label={t('styleRef.useRef')}
            disabled={submittingExtract}
            onPress={handleCommitComparison}
            style={{ flex: 1 }}
          />
        </View>
      );
    }

    return null;
  };

  return (
    <BottomSheetModal
      visible
      title={sheetTitle}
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
      scrollable={phase !== 'template'}
      sheetSize={phase === 'template' ? 'tall' : 'auto'}
      dismissible={!busy}
      onClose={handleRequestClose}
      footer={renderFooter()}
    >
      {phase === 'source' ? (
        <View style={styles.sourceBody}>
          {props.refVideo ? (
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={t('styleRef.fromCurrentVideo')}
              haptic
              onPress={handleOpenCurrentVideoScrubber}
              style={styles.heroCard}
            >
              <View style={styles.heroThumb}>
                <MediaSlotPreview
                  imageSource={props.refVideo.cover}
                  videoUri={props.refVideo.uri}
                  authToken={authToken}
                  scope={storageScope}
                  emptyKind="video"
                />
              </View>
              <View style={styles.heroMeta}>
                <View style={styles.heroTitleRow}>
                  <Film size={16} color={accent.primary} />
                  <Text style={styles.heroTitle}>{t('styleRef.fromCurrentVideo')}</Text>
                </View>
                <Text style={styles.heroSub} numberOfLines={1}>
                  {props.refVideo.fileName}
                </Text>
              </View>
              <Text style={styles.heroDuration}>
                {formatFrameTimeSec(props.refVideo.durationSec)}
              </Text>
            </SpringPressable>
          ) : null}

          <View style={styles.threeColRow}>
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={t('styleRef.albumPhotosVideos')}
              disabled={pickingMedia}
              haptic
              onPress={() => void handlePickAlbumMedia()}
              containerStyle={styles.actionTileWrap}
              style={[styles.actionTile, pickingMedia && styles.disabledBtn]}
            >
              <ImagePlus size={22} color={COLORS.textPrimary} />
              <Text style={styles.actionTileTitle} numberOfLines={1}>
                {t('common.importFromAlbum')}
              </Text>
              <Text style={styles.actionTileSub} numberOfLines={1}>
                {t('styleRef.albumSub')}
              </Text>
            </SpringPressable>

            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={t('styleRef.linkVideoA11y')}
              disabled={pickingMedia}
              haptic
              onPress={() => {
                setLinkError(null);
                setPhase('link');
              }}
              containerStyle={styles.actionTileWrap}
              style={[styles.actionTile, pickingMedia && styles.disabledBtn]}
            >
              <Link2 size={22} color={COLORS.textPrimary} />
              <Text style={styles.actionTileTitle} numberOfLines={1}>
                {t('styleRef.linkTitle')}
              </Text>
              <Text style={styles.actionTileSub} numberOfLines={1}>
                {t('styleRef.linkSub')}
              </Text>
            </SpringPressable>

            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={t('styleRef.templateVideoA11y')}
              disabled={pickingMedia}
              haptic
              onPress={() => {
                setPhase('template');
              }}
              containerStyle={styles.actionTileWrap}
              style={[styles.actionTile, pickingMedia && styles.disabledBtn]}
            >
              <Clapperboard size={22} color={COLORS.textPrimary} />
              <Text style={styles.actionTileTitle} numberOfLines={1}>
                {t('styleRef.templateTitle')}
              </Text>
              <Text style={styles.actionTileSub} numberOfLines={1}>
                {t('styleRef.templateSub')}
              </Text>
            </SpringPressable>
          </View>
        </View>
      ) : null}

      {phase === 'link' ? (
        <View style={styles.linkBody}>
          <View style={styles.linkInputWrap}>
            <TextInput
              value={linkUrlInput}
              onChangeText={(txt) => {
                setLinkUrlInput(txt);
                if (linkError) setLinkError(null);
              }}
              placeholder={t('styleRef.linkPlaceholder')}
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              multiline
              textAlignVertical="top"
              accessibilityLabel={t('workImport.linkInputA11y')}
              style={styles.linkInput}
            />
            {linkUrlInput.trim().length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('workImport.clearLinkA11y')}
                hitSlop={10}
                onPress={() => {
                  setLinkUrlInput('');
                  setLinkError(null);
                }}
                style={({ pressed }) => [styles.linkClearBtn, pressed && styles.pressed]}
              >
                <X size={14} color={COLORS.textSecondary} />
              </Pressable>
            ) : null}
          </View>

          {linkError ? <Text style={styles.linkErrorText}>{linkError}</Text> : null}

          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={t('workImport.rightsA11y')}
            accessibilityState={{ checked: linkAuthorized }}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setLinkAuthorized((prev) => !prev);
            }}
            style={({ pressed }) => [styles.consentRow, pressed && styles.pressed]}
          >
            <View
              style={[
                styles.consentBox,
                linkAuthorized && {
                  backgroundColor: accent.primary,
                  borderColor: accent.primary,
                },
              ]}
            >
              {linkAuthorized ? (
                <Check size={12} color={accent.onPrimary} strokeWidth={2.8} />
              ) : null}
            </View>
            <Text style={styles.consentText}>
              {t('workImport.rightsLabel')}
            </Text>
          </Pressable>
        </View>
      ) : null}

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

      {(phase === 'ready' || phase === 'error') && draftInput ? (
        <View style={styles.previewBody}>
          <View style={styles.previewFrame}>
            <AmbientMediaImage
              source={draftInput.uri}
              fit="ambient-contain"
              accessibilityLabel={dimMeta.title}
            />
          </View>
          {phase === 'error' ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>
                {props.existingRecord?.errorMessage || t('styleRef.extractFailedFallback')}
              </Text>
            </View>
          ) : (
            <Text style={styles.hintText}>
              {props.extractAvailable
                ? dimMeta.summaryHint
                : t('styleRef.extractUnavailableHint')}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('styleRef.changeAssetA11y')}
            onPress={() => setPhase('source')}
            style={({ pressed }) => [styles.switchSourceBtn, pressed && styles.pressed]}
          >
            <Text style={styles.switchSourceText}>{t('styleRef.changeAsset')}</Text>
          </Pressable>
        </View>
      ) : null}

      {phase === 'compare' ? (
        <View style={styles.previewBody}>
          <SegmentedTrack<'extracted' | 'original'>
            value={viewMode}
            onChange={(next) => setViewMode(next)}
            options={[
              { value: 'extracted', label: t('styleRef.afterExtract') },
              { value: 'original', label: t('styleRef.beforeExtract') },
            ]}
            style={styles.compareTrack}
          />
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityLabel={t('styleRef.longPressCompareA11y')}
            onPressIn={() => setPeekingOriginal(true)}
            onPressOut={() => setPeekingOriginal(false)}
            style={styles.previewFrame}
          >
            {compareDisplayUri ? (
              <AmbientMediaImage
                source={compareDisplayUri}
                fit="ambient-contain"
                accessibilityLabel={dimMeta.resultLabel}
              />
            ) : (
              <ActivityIndicator color={accent.primary} />
            )}
          </Pressable>
          <Text style={styles.hintText}>{t('styleRef.longPressHint')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('styleRef.changeAssetA11y')}
            onPress={() => setPhase('source')}
            style={({ pressed }) => [styles.switchSourceBtn, pressed && styles.pressed]}
          >
            <Text style={styles.switchSourceText}>{t('styleRef.changeAsset')}</Text>
          </Pressable>
        </View>
      ) : null}
    </BottomSheetModal>
  );
}

export function StyleReferenceSheet(props: StyleReferenceSheetProps) {
  if (!props.visible) return null;
  const { visible: _visible, ...contentProps } = props;
  return <StyleReferenceSheetContent key={props.dim} {...contentProps} />;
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
  sourceBody: {
    gap: SPACING.md,
  },
  heroCard: {
    ...SQUIRCLE,
    minHeight: 74,
    padding: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  heroThumb: {
    ...SQUIRCLE,
    width: 42,
    height: 56,
    borderRadius: RADII.xs,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
  },
  heroMeta: {
    flex: 1,
    gap: 4,
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  heroSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  heroDuration: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    color: COLORS.textMuted,
  },
  threeColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionTileWrap: {
    flex: 1,
  },
  actionTile: {
    ...SQUIRCLE,
    width: '100%',
    minHeight: 98,
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionTileTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  actionTileSub: {
    fontSize: 12,
    fontWeight: '400',
    color: COLORS.textMuted,
  },
  linkBody: {
    gap: SPACING.md,
  },
  linkInputWrap: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    paddingLeft: 14,
    paddingRight: 44,
    paddingVertical: 12,
    position: 'relative',
  },
  linkInput: {
    minHeight: 92,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.textPrimary,
  },
  linkClearBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkErrorText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.error,
  },
  consentRow: {
    minHeight: TOUCH_TARGET_MIN,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 4,
  },
  consentBox: {
    width: 20,
    height: 20,
    marginTop: 2,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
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
  previewBody: {
    alignItems: 'center',
    gap: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  compareTrack: {
    width: '100%',
    maxWidth: 240,
  },
  previewFrame: {
    ...SQUIRCLE,
    width: 196,
    aspectRatio: 3 / 4,
    borderRadius: RADII.media,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintText: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  errorBanner: {
    ...SQUIRCLE,
    width: '100%',
    padding: SPACING.md,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.errorBg,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.error,
    textAlign: 'center',
  },
  switchSourceBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchSourceText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
