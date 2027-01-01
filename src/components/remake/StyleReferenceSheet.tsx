import { File, Paths } from 'expo-file-system';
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
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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
import { validateAlbumIdentityCandidates } from '@/domain/influencer/identity-import';
import { resolveIdentityStorageScope } from '@/domain/influencer/identity-scope';
import { classifyMediaSaveError } from '@/domain/influencer/media-save';
import {
  isPickerCacheCopy,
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

export interface CharacterReferenceSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  onApply: (input: StyleReferenceInput) => void;
  sourceActions: ReactNode;
  ensureConsent: (action: () => void) => void;
  overlay: ReactNode;
}

type ReferenceSheetContentProps =
  | ({ kind: 'style' } & Omit<StyleReferenceSheetProps, 'visible'>)
  | ({ kind: 'character' } & Omit<CharacterReferenceSheetProps, 'visible'>);

function deleteOwnedCacheFile(uri: string): void {
  if (Platform.OS === 'web' || !uri.startsWith('file://')) return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Cache cleanup is best-effort.
  }
}

function cleanupTempCachedVideo(uri?: string | null): void {
  if (uri?.includes('starmiro-extract-')) deleteOwnedCacheFile(uri);
}

function cleanupAlbumPickerVideo(uri: string): void {
  if (Platform.OS === 'web') {
    if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
    return;
  }

  if (isPickerCacheCopy(uri, Paths.cache.uri)) deleteOwnedCacheFile(uri);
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
  const canCompare = rec?.status === 'succeeded' && Boolean(rec.extractedUri || rec.extractedRemoteUrl);
  if (rec && (canCompare || rec.sourceUri)) {
    return {
      phase: canCompare ? 'compare' : rec.status === 'failed' ? 'error' : 'ready',
      viewMode: canCompare && rec.viewMode === 'original' ? 'original' : 'extracted',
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

function ReferenceSheetContent(props: ReferenceSheetContentProps) {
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

  const style = props.kind === 'style' ? props : null;
  const character = props.kind === 'character' ? props : null;
  const dim = style?.dim;
  const referenceMeta = props.kind === 'style'
    ? getStyleExtractDimMeta(props.dim, locale)
    : { title: props.title };
  const dimMeta = 'label' in referenceMeta ? referenceMeta : null;
  const referenceLabel = dimMeta
    ? t('styleDock.customLabel', { dim: dimMeta.label })
    : t('charDesign.refThumbLabel');
  const existingRecord = style?.existingRecord ?? null;
  const existingCustomImage = style?.existingCustomImage ?? null;

  const [initial] = useState(() => deriveInitialSheetState(existingRecord, existingCustomImage));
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
  const albumVideoUriRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const existingSourceUri = existingRecord?.sourceUri;
  const existingCustomUri = existingCustomImage?.uri;
  const existingSourceUriRef = useRef(existingSourceUri);
  const existingCustomUriRef = useRef(existingCustomUri);

  useEffect(() => {
    existingSourceUriRef.current = existingSourceUri;
    existingCustomUriRef.current = existingCustomUri;
  }, [existingCustomUri, existingSourceUri]);

  useEffect(() => {
    if (!dim || dataMode !== 'live' || !draftInput?.uri || draftInput.remoteUrl) return;
    preuploadLocalImage(draftInput.uri, {
      tag: `style-extract-${dim}`,
      knownMeta: {
        bytes: draftInput.bytes,
        mimeType: draftInput.mimeType,
      },
    });
  }, [dataMode, dim, draftInput, preuploadLocalImage]);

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

  const cleanupAlbumVideo = useCallback(() => {
    const uri = albumVideoUriRef.current;
    albumVideoUriRef.current = null;
    if (uri) cleanupAlbumPickerVideo(uri);
  }, []);

  const cleanupTempVideos = useCallback(() => {
    cleanupAlbumVideo();
    for (const uri of pendingTempVideoUrisRef.current) {
      cleanupTempCachedVideo(uri);
    }
    pendingTempVideoUrisRef.current.clear();
  }, [cleanupAlbumVideo]);

  useEffect(() => {
    clearToast();
    return () => {
      cleanupUncommittedDraft();
      cleanupTempVideos();
    };
  }, [cleanupTempVideos, cleanupUncommittedDraft, clearToast]);

  const busy = pickingMedia || linkImporting || capturing || savingFrame || submittingExtract;

  const isSourceSessionActive = () =>
    mountedRef.current &&
    (!character || resolveIdentityStorageScope(useAuthStore.getState()) === storageScope);

  const chooseSource = (action: () => void) => {
    if (busy) return;
    const choose = () => {
      if (isSourceSessionActive()) action();
    };
    if (character) character.ensureConsent(choose);
    else choose();
  };

  const acceptCharacterReference = (input: StyleReferenceInput) => {
    if (!character) return;
    character.onApply(input);
    pendingTempUrisRef.current.delete(input.uri);
    cleanupTempVideos();
    character.onClose();
  };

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
    const refVideo = style?.refVideo;
    if (!refVideo) return;
    openScrubberWithVideo(
      {
        uri: refVideo.uri,
        fileName: refVideo.fileName || t('styleRef.currentVideo'),
        durationSec: refVideo.durationSec || 10,
        cover: refVideo.cover,
        isRealVideo: isPlayableVideoUri(refVideo.uri),
      },
      'current',
    );
  };

  const handlePickAlbumMedia = async () => {
    if (busy) return;
    setPickingMedia(true);
    let unclaimedVideoUri: string | null = null;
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
      if (mediaKind === 'video') unclaimedVideoUri = asset.uri;
      if (!isSourceSessionActive()) return;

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
        cleanupAlbumVideo();
        albumVideoUriRef.current = asset.uri;
        unclaimedVideoUri = null;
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
      if (!isSourceSessionActive()) return;
      const optimized = await optimizeLocalImageForUpload({
        uri: asset.uri,
        bytes: meta.bytes > 0 ? meta.bytes : asset.fileSize,
        mimeType: meta.mimeType,
        width: asset.width > 0 ? asset.width : undefined,
        height: asset.height > 0 ? asset.height : undefined,
      });
      const effectiveBytes = optimized.bytes ?? (meta.bytes > 0 ? meta.bytes : asset.fileSize);
      if (!isSourceSessionActive()) {
        if (optimized.optimized) deleteOwnedCacheFile(optimized.uri);
        return;
      }
      if (character) {
        const { accepted, firstError } = validateAlbumIdentityCandidates(
          [{ uri: optimized.uri, bytes: effectiveBytes ?? 0, mimeType: optimized.mimeType }],
          1,
          locale,
        );
        const photo = accepted[0];
        if (!photo) {
          if (optimized.optimized) deleteOwnedCacheFile(optimized.uri);
          showToast(firstError || t('onboarding.imageInvalid'), 'error');
          return;
        }
        acceptCharacterReference({ ...photo, label: referenceLabel, sourceKind: 'album' });
        return;
      }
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
        label: referenceLabel,
        sourceKind: 'album',
        mimeType: optimized.mimeType,
        bytes: effectiveBytes,
      });
      setDraftFromVideo(false);
      setPhase('ready');
    } catch {
      const perm = await ImagePicker.getMediaLibraryPermissionsAsync().catch(() => null);
      if (!isSourceSessionActive()) return;
      if (perm && perm.status === 'denied' && perm.canAskAgain === false) {
        showToast(t('styleRef.permDenied'), 'error');
      } else {
        showToast(t('styleRef.albumReadFailed'), 'error');
      }
    } finally {
      if (unclaimedVideoUri) cleanupAlbumPickerVideo(unclaimedVideoUri);
      if (mountedRef.current) setPickingMedia(false);
    }
  };

  const handleImportLink = async () => {
    if (linkImporting || !linkAuthorized || !linkUrlInput.trim()) return;
    setLinkError(null);
    setLinkImporting(true);
    try {
      const res = await importStyleReferenceVideoFromLink(linkUrlInput);
      if (!isSourceSessionActive()) {
        if (res.ok) cleanupTempCachedVideo(res.video.tempCacheUri);
        return;
      }
      if (res.ok) {
        if (character && dataMode === 'live' && !res.video.isRealVideo) {
          cleanupTempCachedVideo(res.video.tempCacheUri);
          setLinkError(t('store.wb.videoUrlUnavailable'));
          return;
        }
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
    } catch (err) {
      if (isSourceSessionActive()) {
        setLinkError(err instanceof Error && err.message ? err.message : t('store.wb.linkImportFailed'));
      }
    } finally {
      if (mountedRef.current) setLinkImporting(false);
    }
  };

  const handleConfirmTemplateSelection = () => {
    if (!selectedTemplate) return;
    const video = buildTemplateRefVideo(selectedTemplate, dataMode);
    const isRealVideo = isPlayableVideoUri(video?.uri);
    if (!video || (character && dataMode === 'live' && !isRealVideo)) {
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
        isRealVideo,
      },
      'template',
    );
  };

  const resolveCurrentCapturedFrame = async (): Promise<StyleReferenceInput | null> => {
    if (!scrubberRef.current) {
      throw new Error(t('styleRef.selectVideoFirst'));
    }
    const frame = await scrubberRef.current.captureCurrentFrame();
    if (!isSourceSessionActive()) {
      if (frame.isTempFile) cleanupCapturedFrameFile(frame.uri);
      return null;
    }
    if (frame.isTempFile) {
      pendingTempUrisRef.current.add(frame.uri);
    }
    return {
      uri: frame.uri,
      label: referenceLabel,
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
      if (!captured) return;
      await saveMediaToPhotoLibrary({
        source: captured.uri,
        mediaKind: 'image',
        token: authToken,
      });
      if (!isSourceSessionActive()) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      showToast(t('common.savedToPhotos'), 'success');
    } catch (err) {
      if (isSourceSessionActive()) showToast(classifyMediaSaveError(err, locale).message, 'error');
    } finally {
      if (mountedRef.current) setSavingFrame(false);
    }
  };

  const handleConfirmScrubbedFrame = async () => {
    if (capturing || savingFrame) return;
    setCapturing(true);
    try {
      const captured = await resolveCurrentCapturedFrame();
      if (!captured) return;
      void Haptics.selectionAsync().catch(() => undefined);
      if (character) {
        acceptCharacterReference(captured);
        return;
      }
      setDraftInput(captured);
      setDraftFromVideo(true);
      setPhase('ready');
    } catch (err) {
      if (isSourceSessionActive()) {
        showToast(err instanceof Error ? err.message : t('retouch.captureFailed'), 'error');
      }
    } finally {
      if (mountedRef.current) setCapturing(false);
    }
  };

  const handleUseOriginalDirect = () => {
    if (!style || !draftInput) return;
    pendingTempUrisRef.current.delete(draftInput.uri);
    style.onApplyDirect(style.dim, draftInput);
    cleanupTempVideos();
    props.onClose();
  };

  const handleTriggerExtract = async () => {
    if (!style || !draftInput || submittingExtract) return;
    setSubmittingExtract(true);
    try {
      pendingTempUrisRef.current.delete(draftInput.uri);
      const started = await style.onStartExtract(style.dim, draftInput, {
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
    if (!style) return;
    style.onCommitMode(style.dim, viewMode);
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
      if (scrubberOrigin === 'album') {
        cleanupAlbumVideo();
        setScrubberVideo(null);
      }
    }
    setPhase(backPhase);
  };

  const handleChangeSource = () => {
    cleanupAlbumVideo();
    setScrubberVideo(null);
    setPhase('source');
  };

  const sheetTitle =
    phase === 'link'
      ? t('styleRef.linkTitle')
      : phase === 'template'
        ? t('styleRef.templateTitle')
        : phase === 'scrubber'
          ? t('styleRef.captureTitle')
          : referenceMeta.title;

  const extractedPreviewUri =
    existingRecord?.extractedUri || existingRecord?.extractedRemoteUrl || '';
  const compareDisplayUri =
    peekingOriginal || viewMode === 'original'
      ? draftInput?.uri || existingRecord?.sourceUri || ''
      : extractedPreviewUri || draftInput?.uri || '';

  const renderFooter = () => {
    if (phase === 'link') {
      return (
        <View key="footer-link" style={styles.footerPhaseRow}>
          <InkButton
            label={t('common.back')}
            variant="secondary"
            disabled={linkImporting}
            onPress={handleChangeSource}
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

    if (style && dimMeta && (phase === 'ready' || phase === 'error')) {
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
              style.extractAvailable ? <Gem size={14} color={accent.onPrimary} /> : undefined
            }
            trailingLabel={
              style.extractAvailable ? formatStyleExtractCredits(style.creditsCost) : undefined
            }
            disabled={!style.extractAvailable || !draftInput}
            loading={submittingExtract}
            onPress={() => void handleTriggerExtract()}
            style={{ flex: 1 }}
          />
        </View>
      );
    }

    if (style && phase === 'compare') {
      return (
        <View key="footer-compare" style={styles.footerPhaseRow}>
          <InkButton
            label={t('styleRef.reExtract')}
            variant="secondary"
            icon={<RefreshCw size={15} color={COLORS.textPrimary} />}
            disabled={!style.extractAvailable}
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
      overlay={character?.overlay}
    >
      {phase === 'source' ? (
        <View style={styles.sourceBody}>
          {style?.refVideo ? (
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={t('styleRef.fromCurrentVideo')}
              haptic
              onPress={handleOpenCurrentVideoScrubber}
              style={styles.heroCard}
            >
              <View style={styles.heroThumb}>
                <MediaSlotPreview
                  imageSource={style.refVideo.cover}
                  videoUri={style.refVideo.uri}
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
                  {style.refVideo.fileName}
                </Text>
              </View>
              <Text style={styles.heroDuration}>
                {formatFrameTimeSec(style.refVideo.durationSec)}
              </Text>
            </SpringPressable>
          ) : null}

          <View style={styles.threeColRow}>
            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel={t('styleRef.albumPhotosVideos')}
              disabled={pickingMedia}
              haptic
              onPress={() => chooseSource(() => void handlePickAlbumMedia())}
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
              onPress={() => chooseSource(() => {
                setLinkError(null);
                setPhase('link');
              })}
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
              onPress={() => chooseSource(() => setPhase('template'))}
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
          {character?.sourceActions}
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

      {style && dimMeta && (phase === 'ready' || phase === 'error') && draftInput ? (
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
                {existingRecord?.errorMessage || t('styleRef.extractFailedFallback')}
              </Text>
            </View>
          ) : (
            <Text style={styles.hintText}>
              {style.extractAvailable
                ? dimMeta.summaryHint
                : t('styleRef.extractUnavailableHint')}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('styleRef.changeAssetA11y')}
            onPress={handleChangeSource}
            style={({ pressed }) => [styles.switchSourceBtn, pressed && styles.pressed]}
          >
            <Text style={styles.switchSourceText}>{t('styleRef.changeAsset')}</Text>
          </Pressable>
        </View>
      ) : null}

      {dimMeta && phase === 'compare' ? (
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
            onPress={handleChangeSource}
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
  return <ReferenceSheetContent key={props.dim} kind="style" {...contentProps} />;
}

export function CharacterReferenceSheet(props: CharacterReferenceSheetProps) {
  if (!props.visible) return null;
  const { visible: _visible, ...contentProps } = props;
  return <ReferenceSheetContent kind="character" {...contentProps} />;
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
