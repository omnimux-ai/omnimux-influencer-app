import { Asset as ExpoAsset } from 'expo-asset';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { VideoView, useVideoPlayer, type VideoPlayer } from 'expo-video';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Gem,
  ImagePlus,
  Pause,
  Play,
  RefreshCw,
  Upload,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AmbientMediaImage, FULL_BLEED_VIDEO_STYLE } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { classifyMediaSaveError } from '@/domain/influencer/media-save';
import {
  normalizePickedVideoDurationSec,
  resolvePickedVideoContainer,
  validateImageCandidate,
  validateVideoCandidate,
} from '@/domain/influencer/media-validation';
import {
  STYLE_FILMSTRIP_COUNT,
  buildFilmstripSampleTimes,
  clampFrameTimeSec,
  formatFrameTimeSec,
  formatStyleExtractCredits,
  getStyleExtractDimMeta,
} from '@/domain/influencer/style-extract';
import type {
  MediaVideoMeta,
  RefImageItem,
  StyleDimensionId,
  StyleExtractRecord,
} from '@/domain/influencer/types';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { saveMediaToPhotoLibrary } from '@/services/api/media-save-service';
import {
  captureNativeVideoFrameToFile,
  captureWebVideoFrameToFile,
  cleanupCapturedFrameFile,
  generateNativeFilmstrip,
  generateWebFilmstrip,
  releaseFilmstripFrames,
  type FilmstripFrame,
} from '@/services/media/video-frame-capture';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import type { StyleReferenceInput } from '@/stores/workbench-store';
import { COLORS, RADII, SPACING, TOUCH_TARGET_MIN } from '@/theme/tokens';

type SheetPhase = 'source' | 'scrubber' | 'ready' | 'compare' | 'error';

interface ScrubberVideoSource {
  uri: string;
  fileName: string;
  durationSec: number;
  cover?: string | number;
  isRealVideo: boolean;
}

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
  onStartExtract: (dim: StyleDimensionId, input: StyleReferenceInput) => Promise<boolean>;
  onCommitMode: (dim: StyleDimensionId, viewMode: 'extracted' | 'original') => void;
}

function isPlayableVideoUri(uri?: string | null): boolean {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed || trimmed.startsWith('mock://')) return false;
  return (
    trimmed.startsWith('file://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('ph://')
  );
}

function deriveInitialSheetState(
  rec: StyleExtractRecord | null,
  custom: RefImageItem | null,
): {
  phase: SheetPhase;
  draftInput: StyleReferenceInput | null;
  viewMode: 'extracted' | 'original';
} {
  if (rec?.status === 'succeeded' && (rec.extractedUri || rec.extractedRemoteUrl)) {
    return {
      phase: 'compare',
      viewMode: rec.viewMode === 'original' ? 'original' : 'extracted',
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
    draftInput: null,
  };
}

interface ScrubberPlayerHostProps {
  video: ScrubberVideoSource;
  onPlayerReady: (player: VideoPlayer | null) => void;
  onDurationResolved: (durationSec: number) => void;
  onTimeSync: (timeSec: number) => void;
  onPlayingSync: (playing: boolean) => void;
  onFilmstripReady: (frames: FilmstripFrame[]) => void;
}

function ScrubberPlayerHost(props: ScrubberPlayerHostProps) {
  const playableUri = props.video.isRealVideo ? props.video.uri : null;
  const filmstripLoadedForUriRef = useRef<string | null>(null);
  const lastDurationRef = useRef(props.video.durationSec);
  const callbacksRef = useRef(props);
  useEffect(() => {
    callbacksRef.current = props;
  });

  const player = useVideoPlayer(playableUri, (p) => {
    p.loop = true;
    p.muted = true;
    p.timeUpdateEventInterval = 0.2;
  });

  useEffect(() => {
    callbacksRef.current.onPlayerReady(playableUri ? player : null);
    return () => callbacksRef.current.onPlayerReady(null);
  }, [player, playableUri]);

  useEffect(() => {
    if (!playableUri) return;
    let active = true;
    const maybeLoadStrip = async () => {
      if (!active || filmstripLoadedForUriRef.current === playableUri) return;
      filmstripLoadedForUriRef.current = playableUri;
      const dur =
        Number.isFinite(player.duration) && player.duration > 0
          ? player.duration
          : lastDurationRef.current;
      if (dur > 0) {
        lastDurationRef.current = dur;
        callbacksRef.current.onDurationResolved(dur);
      }
      try {
        const frames =
          Platform.OS === 'web'
            ? await generateWebFilmstrip(playableUri, dur || 10, STYLE_FILMSTRIP_COUNT)
            : await generateNativeFilmstrip(player, dur || 10, STYLE_FILMSTRIP_COUNT);
        if (active && frames.length > 0) {
          callbacksRef.current.onFilmstripReady(frames);
        }
      } catch {
        // Fallback filmstrip uses video cover frames when extraction is blocked.
      }
    };

    const statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') {
        void maybeLoadStrip();
      }
    });
    const playSub = player.addListener('playingChange', ({ isPlaying }) => {
      callbacksRef.current.onPlayingSync(isPlaying);
    });
    const timeSub = player.addListener('timeUpdate', ({ currentTime }) => {
      if (player.playing) {
        callbacksRef.current.onTimeSync(currentTime);
      }
    });
    const sourceSub = player.addListener('sourceLoad', ({ duration }) => {
      if (Number.isFinite(duration) && duration > 0) {
        lastDurationRef.current = duration;
        callbacksRef.current.onDurationResolved(duration);
      }
      void maybeLoadStrip();
    });

    if (player.status === 'readyToPlay') {
      void maybeLoadStrip();
    }

    return () => {
      active = false;
      statusSub.remove();
      playSub.remove();
      timeSub.remove();
      sourceSub.remove();
    };
  }, [player, playableUri]);

  if (!playableUri) {
    return (
      <MediaSlotPreview
        imageSource={props.video.cover}
        emptyKind="video"
        accessibilityLabel={props.video.fileName}
      />
    );
  }

  return (
    <VideoView
      player={player}
      style={FULL_BLEED_VIDEO_STYLE}
      contentFit="contain"
      nativeControls={false}
    />
  );
}

function StyleReferenceSheetContent(props: Omit<StyleReferenceSheetProps, 'visible'>) {
  const showToast = useToastStore((s) => s.show);
  const clearToast = useToastStore((s) => s.clear);
  const dataMode = useAuthStore((s) => s.dataMode);
  const authToken = useAuthStore((s) => s.token);
  const preuploadLocalImage = useWorkbenchStore((s) => s.preuploadLocalImage);
  const dimMeta = getStyleExtractDimMeta(props.dim);

  const [initial] = useState(() =>
    deriveInitialSheetState(props.existingRecord, props.existingCustomImage),
  );
  const [phase, setPhase] = useState<SheetPhase>(initial.phase);
  const [pickingMedia, setPickingMedia] = useState(false);
  const [scrubberVideo, setScrubberVideo] = useState<ScrubberVideoSource | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [filmstrip, setFilmstrip] = useState<FilmstripFrame[]>([]);
  const [stripWidth, setStripWidth] = useState(1);
  const [capturing, setCapturing] = useState(false);
  const [savingFrame, setSavingFrame] = useState(false);
  const [submittingExtract, setSubmittingExtract] = useState(false);

  const [draftInput, setDraftInput] = useState<StyleReferenceInput | null>(initial.draftInput);
  const [viewMode, setViewMode] = useState<'extracted' | 'original'>(initial.viewMode);
  const [peekingOriginal, setPeekingOriginal] = useState(false);

  const playerRef = useRef<VideoPlayer | null>(null);
  const filmstripRef = useRef<FilmstripFrame[]>([]);
  const pendingTempUrisRef = useRef<Set<string>>(new Set());
  const existingSourceUriRef = useRef(props.existingRecord?.sourceUri);
  const existingCustomUriRef = useRef(props.existingCustomImage?.uri);
  useEffect(() => {
    filmstripRef.current = filmstrip;
    existingSourceUriRef.current = props.existingRecord?.sourceUri;
    existingCustomUriRef.current = props.existingCustomImage?.uri;
  }, [filmstrip, props.existingCustomImage?.uri, props.existingRecord?.sourceUri]);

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

  const releaseAllStripFrames = useCallback(() => {
    setFilmstrip((prev) => {
      if (prev.length > 0) {
        releaseFilmstripFrames(prev);
      }
      return [];
    });
  }, []);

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

  useEffect(() => {
    clearToast();
    return () => {
      releaseFilmstripFrames(filmstripRef.current);
      cleanupUncommittedDraft();
    };
  }, [cleanupUncommittedDraft, clearToast]);

  const handleRequestClose = () => {
    cleanupUncommittedDraft();
    releaseAllStripFrames();
    setPlaying(false);
    props.onClose();
  };

  const openScrubberWithVideo = (video: ScrubberVideoSource) => {
    releaseAllStripFrames();
    const durationSec = Math.max(0.5, video.durationSec || 10);
    const initialTime = clampFrameTimeSec(Math.min(1.2, durationSec * 0.15), durationSec);
    setScrubberVideo({ ...video, durationSec });
    setCurrentTimeSec(initialTime);
    setPlaying(false);
    if (!video.isRealVideo) {
      const sampleTimes = buildFilmstripSampleTimes(durationSec, STYLE_FILMSTRIP_COUNT);
      setFilmstrip(sampleTimes.map((timeSec) => ({ timeSec })));
    }
    setPhase('scrubber');
  };

  const handleOpenCurrentVideoScrubber = () => {
    if (!props.refVideo) return;
    openScrubberWithVideo({
      uri: props.refVideo.uri,
      fileName: props.refVideo.fileName || '参考视频',
      durationSec: props.refVideo.durationSec || 10,
      cover: props.refVideo.cover,
      isRealVideo: isPlayableVideoUri(props.refVideo.uri),
    });
  };

  const handlePickLocalImage = async () => {
    if (pickingMedia) return;
    setPickingMedia(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.92,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const meta = await resolveLocalFileMeta({
        uri: asset.uri,
        knownBytes: asset.fileSize,
        knownMime: asset.mimeType,
        fallbackMime: 'image/jpeg',
      });
      if (meta.bytes > 0) {
        const check = validateImageCandidate(meta);
        if (!check.ok) {
          showToast(check.reason || '图片格式或大小不符合要求', 'error');
          return;
        }
      }
      setDraftInput({
        uri: asset.uri,
        label: `自选${dimMeta.label}`,
        sourceKind: 'album',
        mimeType: meta.mimeType,
        bytes: meta.bytes > 0 ? meta.bytes : asset.fileSize,
      });
      setPhase('ready');
    } catch {
      showToast('无法读取相册图片，请重试', 'error');
    } finally {
      setPickingMedia(false);
    }
  };

  const handlePickLocalVideo = async () => {
    if (pickingMedia) return;
    setPickingMedia(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        allowsEditing: false,
        quality: 1,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const container = resolvePickedVideoContainer({
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
      });
      const durationSec = normalizePickedVideoDurationSec(asset.duration, Platform.OS) ?? 10;
      const check = validateVideoCandidate({
        durationSec,
        width: asset.width ?? 1080,
        height: asset.height ?? 1920,
        container,
      });
      if (check.status === 'invalid') {
        showToast(check.reason || '视频不符合要求，请更换后重试', 'error');
        return;
      }
      openScrubberWithVideo({
        uri: asset.uri,
        fileName: asset.fileName || '相册视频',
        durationSec,
        isRealVideo: true,
      });
    } catch {
      showToast('无法读取相册视频，请重试', 'error');
    } finally {
      setPickingMedia(false);
    }
  };

  const seekToTime = useCallback(
    (nextTime: number) => {
      if (!scrubberVideo) return;
      const clamped = clampFrameTimeSec(nextTime, scrubberVideo.durationSec);
      setCurrentTimeSec(clamped);
      const player = playerRef.current;
      if (player) {
        try {
          if (player.playing) {
            player.pause();
            setPlaying(false);
          }
          player.currentTime = clamped;
        } catch {
          // Ignore seek errors while unloading.
        }
      }
    },
    [scrubberVideo],
  );

  const togglePlayPause = () => {
    const player = playerRef.current;
    if (!player) return;
    try {
      if (player.playing) {
        player.pause();
        setPlaying(false);
      } else {
        player.play();
        setPlaying(true);
      }
    } catch {
      // Ignore toggle error.
    }
  };

  const resolveCurrentCapturedFrame = async (): Promise<StyleReferenceInput> => {
    if (!scrubberVideo) {
      throw new Error('请先选择要截取的视频');
    }
    const dur = Math.max(0.5, scrubberVideo.durationSec || 10);
    const safeTime = clampFrameTimeSec(currentTimeSec, dur);

    if (scrubberVideo.isRealVideo) {
      if (Platform.OS === 'web') {
        const frame = await captureWebVideoFrameToFile(scrubberVideo.uri, safeTime, dur, 1080);
        pendingTempUrisRef.current.add(frame.uri);
        return {
          uri: frame.uri,
          label: `自选${dimMeta.label}`,
          sourceKind: 'video_frame',
          sourceTimeSec: frame.timeSec,
          sourceDurationSec: dur,
          mimeType: frame.mimeType,
          bytes: frame.bytes,
        };
      }
      const player = playerRef.current;
      if (!player) {
        throw new Error('视频播放器尚未就绪，请稍候重试');
      }
      const frame = await captureNativeVideoFrameToFile(player, safeTime, dur, 1080);
      pendingTempUrisRef.current.add(frame.uri);
      return {
        uri: frame.uri,
        label: `自选${dimMeta.label}`,
        sourceKind: 'video_frame',
        sourceTimeSec: frame.timeSec,
        sourceDurationSec: dur,
        mimeType: frame.mimeType,
        bytes: frame.bytes,
      };
    }

    if (typeof scrubberVideo.cover === 'number') {
      const asset = ExpoAsset.fromModule(scrubberVideo.cover);
      await asset.downloadAsync().catch(() => undefined);
      const resolvedUri = asset.localUri ?? asset.uri;
      if (!resolvedUri) {
        throw new Error('模板画面加载失败，请尝试上传本地图片');
      }
      return {
        uri: resolvedUri,
        label: `自选${dimMeta.label}`,
        sourceKind: 'video_frame',
        sourceTimeSec: safeTime,
        sourceDurationSec: dur,
        mimeType: 'image/jpeg',
      };
    }

    if (typeof scrubberVideo.cover === 'string' && scrubberVideo.cover) {
      return {
        uri: scrubberVideo.cover,
        label: `自选${dimMeta.label}`,
        sourceKind: 'video_frame',
        sourceTimeSec: safeTime,
        sourceDurationSec: dur,
        mimeType: 'image/jpeg',
        ...(scrubberVideo.cover.startsWith('http') ? { remoteUrl: scrubberVideo.cover } : {}),
      };
    }

    throw new Error('当前模板缺少可截取的画面');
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
      showToast('已保存到相册', 'success');
    } catch (err) {
      showToast(classifyMediaSaveError(err).message, 'error');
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
      setPhase('ready');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '截取画面失败，请重试', 'error');
    } finally {
      setCapturing(false);
    }
  };

  const handleUseOriginalDirect = () => {
    if (!draftInput) return;
    pendingTempUrisRef.current.delete(draftInput.uri);
    props.onApplyDirect(props.dim, draftInput);
    releaseAllStripFrames();
    props.onClose();
  };

  const handleTriggerExtract = async () => {
    if (!draftInput || submittingExtract) return;
    setSubmittingExtract(true);
    try {
      pendingTempUrisRef.current.delete(draftInput.uri);
      const started = await props.onStartExtract(props.dim, draftInput);
      if (started) {
        releaseAllStripFrames();
        props.onClose();
      }
    } finally {
      setSubmittingExtract(false);
    }
  };

  const handleCommitComparison = () => {
    props.onCommitMode(props.dim, viewMode);
    releaseAllStripFrames();
    props.onClose();
  };

  const sampleFramesToRender = useMemo<FilmstripFrame[]>(() => {
    if (filmstrip.length > 0) return filmstrip;
    const dur = scrubberVideo?.durationSec ?? 10;
    return buildFilmstripSampleTimes(dur, STYLE_FILMSTRIP_COUNT).map((timeSec) => ({ timeSec }));
  }, [filmstrip, scrubberVideo?.durationSec]);

  const progressRatio = useMemo(() => {
    const dur = scrubberVideo?.durationSec ?? 1;
    if (dur <= 0) return 0;
    return Math.max(0, Math.min(1, currentTimeSec / dur));
  }, [currentTimeSec, scrubberVideo?.durationSec]);

  const handleStripSeekFromX = (locationX: number) => {
    if (!scrubberVideo || stripWidth <= 1) return;
    const ratio = Math.max(0, Math.min(1, locationX / stripWidth));
    seekToTime(ratio * scrubberVideo.durationSec);
  };

  const extractedPreviewUri =
    props.existingRecord?.extractedUri || props.existingRecord?.extractedRemoteUrl || '';
  const compareDisplayUri =
    peekingOriginal || viewMode === 'original'
      ? draftInput?.uri || props.existingRecord?.sourceUri || ''
      : extractedPreviewUri || draftInput?.uri || '';

  const renderFooter = () => {
    if (phase === 'scrubber') {
      return (
        <>
          <InkButton
            label="保存画面"
            variant="secondary"
            icon={<Download size={16} color={COLORS.textPrimary} />}
            loading={savingFrame}
            disabled={capturing}
            onPress={() => void handleSaveFrameToAlbum()}
            style={{ flex: 1 }}
          />
          <InkButton
            label="选定画面"
            loading={capturing}
            disabled={savingFrame}
            onPress={() => void handleConfirmScrubbedFrame()}
            style={{ flex: 1 }}
          />
        </>
      );
    }

    if (phase === 'ready' || phase === 'error') {
      return (
        <>
          <InkButton
            label="直接用原图"
            variant="secondary"
            disabled={submittingExtract || !draftInput}
            onPress={handleUseOriginalDirect}
            style={{ flex: 1 }}
          />
          <InkButton
            label={phase === 'error' ? '重新提取' : dimMeta.extractBtnLabel}
            trailingIcon={
              props.extractAvailable ? <Gem size={14} color={COLORS.textOnInk} /> : undefined
            }
            trailingLabel={
              props.extractAvailable ? formatStyleExtractCredits(props.creditsCost) : undefined
            }
            disabled={!props.extractAvailable || !draftInput}
            loading={submittingExtract}
            onPress={() => void handleTriggerExtract()}
            style={{ flex: 1 }}
          />
        </>
      );
    }

    if (phase === 'compare') {
      return (
        <>
          <InkButton
            label="重新提取"
            variant="secondary"
            icon={<RefreshCw size={15} color={COLORS.textPrimary} />}
            disabled={!props.extractAvailable}
            loading={submittingExtract}
            onPress={() => void handleTriggerExtract()}
            style={{ flex: 1 }}
          />
          <InkButton
            label="使用参考"
            disabled={submittingExtract}
            onPress={handleCommitComparison}
            style={{ flex: 1 }}
          />
        </>
      );
    }

    return null;
  };

  return (
    <BottomSheetModal
      visible
      title={dimMeta.title}
      presentation="overlay"
      onClose={handleRequestClose}
      footer={renderFooter()}
    >
      {phase === 'source' ? (
        <View style={styles.sourceBody}>
          {props.refVideo ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="从当前视频截取"
              onPress={handleOpenCurrentVideoScrubber}
              style={({ pressed }) => [styles.heroCard, pressed && styles.pressed]}
            >
              <View style={styles.heroThumb}>
                <MediaSlotPreview
                  imageSource={props.refVideo.cover}
                  videoUri={props.refVideo.uri}
                  emptyKind="video"
                />
              </View>
              <View style={styles.heroMeta}>
                <View style={styles.heroTitleRow}>
                  <Film size={16} color={COLORS.brandRose} />
                  <Text style={styles.heroTitle}>从当前视频截取</Text>
                </View>
                <Text style={styles.heroSub} numberOfLines={1}>
                  {props.refVideo.fileName}
                </Text>
              </View>
              <Text style={styles.heroDuration}>
                {formatFrameTimeSec(props.refVideo.durationSec)}
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.twoColRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="上传本地图片"
              disabled={pickingMedia}
              onPress={() => void handlePickLocalImage()}
              style={({ pressed }) => [styles.actionTile, pressed && styles.pressed]}
            >
              <ImagePlus size={22} color={COLORS.textPrimary} />
              <Text style={styles.actionTileTitle}>上传本地图片</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="上传本地视频"
              disabled={pickingMedia}
              onPress={() => void handlePickLocalVideo()}
              style={({ pressed }) => [styles.actionTile, pressed && styles.pressed]}
            >
              <Upload size={22} color={COLORS.textPrimary} />
              <Text style={styles.actionTileTitle}>上传本地视频</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {phase === 'scrubber' && scrubberVideo ? (
        <View style={styles.scrubberBody}>
          <View style={styles.scrubberStage}>
            <ScrubberPlayerHost
              video={scrubberVideo}
              onPlayerReady={(p) => {
                playerRef.current = p;
              }}
              onDurationResolved={(dur) => {
                setScrubberVideo((curr) =>
                  curr && curr.durationSec !== dur ? { ...curr, durationSec: dur } : curr,
                );
              }}
              onTimeSync={(t) => {
                setCurrentTimeSec(t);
              }}
              onPlayingSync={(isPlaying) => {
                setPlaying(isPlaying);
              }}
              onFilmstripReady={(frames) => {
                releaseAllStripFrames();
                setFilmstrip(frames);
              }}
            />
          </View>

          <View style={styles.transportRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playing ? '暂停播放' : '播放视频'}
              disabled={!scrubberVideo.isRealVideo}
              onPress={togglePlayPause}
              style={({ pressed }) => [
                styles.transportBtn,
                !scrubberVideo.isRealVideo && styles.transportBtnDisabled,
                pressed && styles.pressed,
              ]}
            >
              {playing ? (
                <Pause size={18} color={COLORS.textPrimary} />
              ) : (
                <Play size={18} color={COLORS.textPrimary} />
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="后退 0.1 秒"
              onPress={() => seekToTime(currentTimeSec - 0.1)}
              style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
            >
              <ChevronLeft size={16} color={COLORS.textSecondary} />
              <Text style={styles.stepText}>-0.1s</Text>
            </Pressable>

            <Text style={styles.timeReadout}>
              {`${formatFrameTimeSec(currentTimeSec)} / ${formatFrameTimeSec(scrubberVideo.durationSec)}`}
            </Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="前进 0.1 秒"
              onPress={() => seekToTime(currentTimeSec + 0.1)}
              style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
            >
              <Text style={styles.stepText}>+0.1s</Text>
              <ChevronRight size={16} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          <View
            style={styles.filmstripTrack}
            onLayout={(e) => setStripWidth(Math.max(1, e.nativeEvent.layout.width))}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderTerminationRequest={() => false}
            onResponderGrant={(e) => handleStripSeekFromX(e.nativeEvent.locationX)}
            onResponderMove={(e) => handleStripSeekFromX(e.nativeEvent.locationX)}
            accessibilityRole="adjustable"
            accessibilityLabel="视频帧时间轴滑块"
          >
            <View style={styles.filmstripCells}>
              {sampleFramesToRender.map((frame, index) => (
                <View key={`${index}-${frame.timeSec}`} style={styles.filmstripCell}>
                  {frame.thumbnail || frame.uri || scrubberVideo.cover ? (
                    <Image
                      source={frame.thumbnail ?? frame.uri ?? scrubberVideo.cover}
                      style={styles.filmstripCellImg}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={styles.filmstripPlaceholder} />
                  )}
                </View>
              ))}
            </View>
            <View
              pointerEvents="none"
              style={[
                styles.playhead,
                {
                  left: Math.max(
                    2,
                    Math.min(stripWidth - 4, progressRatio * stripWidth - 1),
                  ),
                },
              ]}
            >
              <View style={styles.playheadCap} />
            </View>
          </View>
        </View>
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
                {props.existingRecord?.errorMessage || '元素提取失败，可重新提取或直接使用原图'}
              </Text>
            </View>
          ) : (
            <Text style={styles.hintText}>
              {props.extractAvailable
                ? dimMeta.summaryHint
                : '当前环境暂不支持元素提取，可点击直接用原图'}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="更换参考素材"
            onPress={() => setPhase('source')}
            style={({ pressed }) => [styles.switchSourceBtn, pressed && styles.pressed]}
          >
            <Text style={styles.switchSourceText}>更换素材</Text>
          </Pressable>
        </View>
      ) : null}

      {phase === 'compare' ? (
        <View style={styles.previewBody}>
          <SegmentedTrack<'extracted' | 'original'>
            value={viewMode}
            onChange={(next) => setViewMode(next)}
            options={[
              { value: 'extracted', label: '提取后' },
              { value: 'original', label: '提取前' },
            ]}
            style={styles.compareTrack}
          />
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityLabel="长按对比提取前原图"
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
              <ActivityIndicator color={COLORS.brandRose} />
            )}
          </Pressable>
          <Text style={styles.hintText}>长按画面可临时查看提取前原图</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="更换参考素材"
            onPress={() => setPhase('source')}
            style={({ pressed }) => [styles.switchSourceBtn, pressed && styles.pressed]}
          >
            <Text style={styles.switchSourceText}>更换素材</Text>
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
  sourceBody: {
    gap: SPACING.md,
  },
  heroCard: {
    minHeight: 74,
    padding: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  heroThumb: {
    width: 42,
    height: 56,
    borderRadius: RADII.chip,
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
  twoColRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  actionTile: {
    flex: 1,
    minHeight: 92,
    padding: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionTileTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  scrubberBody: {
    gap: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  scrubberStage: {
    width: '100%',
    maxWidth: 196,
    aspectRatio: 3 / 4,
    alignSelf: 'center',
    borderRadius: RADII.media,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  transportBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transportBtnDisabled: {
    opacity: 0.42,
  },
  stepBtn: {
    minHeight: TOUCH_TARGET_MIN,
    minWidth: TOUCH_TARGET_MIN,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  stepText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: COLORS.textSecondary,
  },
  timeReadout: {
    flex: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: COLORS.textPrimary,
  },
  filmstripTrack: {
    height: 60,
    borderRadius: RADII.chip,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceMedia,
    position: 'relative',
  },
  filmstripCells: {
    flex: 1,
    flexDirection: 'row',
  },
  filmstripCell: {
    flex: 1,
    height: '100%',
    borderRightWidth: 1,
    borderRightColor: COLORS.borderLight,
  },
  filmstripCellImg: {
    width: '100%',
    height: '100%',
  },
  filmstripPlaceholder: {
    flex: 1,
    backgroundColor: COLORS.surfaceControl,
  },
  playhead: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: COLORS.surfaceInk,
    alignItems: 'center',
  },
  playheadCap: {
    width: 10,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.brandRose,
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
    width: '100%',
    maxWidth: 196,
    aspectRatio: 3 / 4,
    borderRadius: RADII.media,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
    width: '100%',
    padding: SPACING.md,
    borderRadius: RADII.chip,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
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
