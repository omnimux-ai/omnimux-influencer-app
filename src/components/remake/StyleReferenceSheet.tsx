import { Asset as ExpoAsset } from 'expo-asset';
import { File } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { VideoView, useVideoPlayer, type VideoPlayer } from 'expo-video';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Download,
  Film,
  Gem,
  ImagePlus,
  Link2,
  Pause,
  Play,
  RefreshCw,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AmbientMediaImage, FULL_BLEED_VIDEO_STYLE } from '@/components/ui/AmbientMediaImage';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { LazyLoadFooter } from '@/components/ui/LazyLoadFooter';
import { MediaSlotPreview } from '@/components/ui/MediaSlotPreview';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  buildTemplateRefVideo,
  chunkTemplateRows,
  extractHomeFeedCategories,
  filterTemplatesByCategory,
  formatTemplateDurationSec,
  isLiveExploreCategoryStale,
  resolveVisibleLiveExploreTemplates,
  shouldAutoLoadExplore,
} from '@/domain/influencer/explore-adapter';
import { classifyMediaSaveError } from '@/domain/influencer/media-save';
import {
  normalizePickedVideoDurationSec,
  validateImageCandidate,
} from '@/domain/influencer/media-validation';
import {
  STYLE_FILMSTRIP_COUNT,
  buildFilmstripSampleTimes,
  clampFrameTimeSec,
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
import {
  FAVORITE_TEMPLATE_FEED_CATEGORY_ID,
  resolveFavoriteCatalogTemplates,
} from '@/domain/influencer/template-favorites';
import type {
  MediaVideoMeta,
  RefImageItem,
  StyleDimensionId,
  StyleExtractRecord,
} from '@/domain/influencer/types';
import { rankTemplatesLocallyByPreferences } from '@/domain/influencer/user-preferences';
import { resolveLocalFileMeta } from '@/services/api/media-probe';
import { saveMediaToPhotoLibrary } from '@/services/api/media-save-service';
import {
  VIDEO_REF_TEMPLATES,
  type HeroTemplateItem,
} from '@/services/api/starmiro-catalog';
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
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

interface ScrubberVideoSource {
  uri: string;
  fileName: string;
  durationSec: number;
  cover?: string | number;
  isRealVideo: boolean;
}

const TEMPLATE_SCRIM_STOPS = [
  { offset: '0%', color: COLORS.mediaScrim, opacity: 0 },
  { offset: '100%', color: COLORS.mediaScrim, opacity: 0.84 },
];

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
  const accent = useThemeAccent();
  const showToast = useToastStore((s) => s.show);
  const clearToast = useToastStore((s) => s.clear);
  const dataMode = useAuthStore((s) => s.dataMode);
  const authToken = useAuthStore((s) => s.token);
  const preuploadLocalImage = useWorkbenchStore((s) => s.preuploadLocalImage);
  const importStyleReferenceVideoFromLink = useWorkbenchStore(
    (s) => s.importStyleReferenceVideoFromLink,
  );
  const liveExploreTemplates = useWorkbenchStore((s) => s.liveExploreTemplates);
  const loadingExplore = useWorkbenchStore((s) => s.loadingExplore);
  const exploreLoaded = useWorkbenchStore((s) => s.exploreLoaded);
  const exploreError = useWorkbenchStore((s) => s.exploreError);
  const exploreCategory = useWorkbenchStore((s) => s.exploreCategory);
  const exploreTemplatesCategory = useWorkbenchStore((s) => s.exploreTemplatesCategory);
  const exploreCategories = useWorkbenchStore((s) => s.exploreCategories);
  const exploreHasMore = useWorkbenchStore((s) => s.exploreHasMore);
  const loadingMoreExplore = useWorkbenchStore((s) => s.loadingMoreExplore);
  const exploreLoadMoreError = useWorkbenchStore((s) => s.exploreLoadMoreError);
  const exploreFeedMode = useWorkbenchStore((s) => s.exploreFeedMode);
  const dislikedTemplateIds = useWorkbenchStore((s) => s.dislikedTemplateIds);
  const favoriteTemplates = useWorkbenchStore((s) => s.favoriteTemplates);
  const sessionSignals = useWorkbenchStore((s) => s.sessionSignals);
  const userPreferences = useWorkbenchStore((s) => s.userPreferences);
  const setExploreCategory = useWorkbenchStore((s) => s.setExploreCategory);
  const loadExploreFeed = useWorkbenchStore((s) => s.loadExploreFeed);

  const dimMeta = getStyleExtractDimMeta(props.dim);

  const [initial] = useState(() =>
    deriveInitialSheetState(props.existingRecord, props.existingCustomImage),
  );
  const [phase, setPhase] = useState<StyleReferenceSheetPhase>(initial.phase);
  const [scrubberOrigin, setScrubberOrigin] = useState<StyleScrubberOrigin>('current');
  const [draftFromVideo, setDraftFromVideo] = useState(initial.draftFromVideo);
  const [pickingMedia, setPickingMedia] = useState(false);
  const [scrubberVideo, setScrubberVideo] = useState<ScrubberVideoSource | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [filmstrip, setFilmstrip] = useState<FilmstripFrame[]>([]);
  const [stripWidth, setStripWidth] = useState(1);
  const [capturing, setCapturing] = useState(false);
  const [savingFrame, setSavingFrame] = useState(false);
  const [submittingExtract, setSubmittingExtract] = useState(false);

  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkAuthorized, setLinkAuthorized] = useState(false);
  const [linkImporting, setLinkImporting] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [manualRefreshingTemplates, setManualRefreshingTemplates] = useState(false);

  const [draftInput, setDraftInput] = useState<StyleReferenceInput | null>(initial.draftInput);
  const [viewMode, setViewMode] = useState<'extracted' | 'original'>(initial.viewMode);
  const [peekingOriginal, setPeekingOriginal] = useState(false);

  const playerRef = useRef<VideoPlayer | null>(null);
  const filmstripRef = useRef<FilmstripFrame[]>([]);
  const pendingTempUrisRef = useRef<Set<string>>(new Set());
  const pendingTempVideoUrisRef = useRef<Set<string>>(new Set());
  const existingSourceUriRef = useRef(props.existingRecord?.sourceUri);
  const existingCustomUriRef = useRef(props.existingCustomImage?.uri);
  const templateListRef = useRef<FlatList<HeroTemplateItem[]> | null>(null);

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

  const cleanupTempVideos = useCallback(() => {
    for (const uri of pendingTempVideoUrisRef.current) {
      cleanupTempCachedVideo(uri);
    }
    pendingTempVideoUrisRef.current.clear();
  }, []);

  useEffect(() => {
    clearToast();
    return () => {
      releaseFilmstripFrames(filmstripRef.current);
      cleanupUncommittedDraft();
      cleanupTempVideos();
    };
  }, [cleanupTempVideos, cleanupUncommittedDraft, clearToast]);

  const busy = pickingMedia || linkImporting || capturing || savingFrame || submittingExtract;

  const catalogTemplates = dataMode === 'live' ? liveExploreTemplates : VIDEO_REF_TEMPLATES;
  const shouldLocalRank = dataMode === 'mock' || exploreFeedMode === 'fallback_popular';
  const favoriteCatalogTemplates = useMemo(() => {
    const dislikedSet = new Set(dislikedTemplateIds);
    return resolveFavoriteCatalogTemplates(favoriteTemplates, catalogTemplates, dataMode).filter(
      (item) => !dislikedSet.has(item.id),
    );
  }, [favoriteTemplates, catalogTemplates, dataMode, dislikedTemplateIds]);

  const templateCategories = useMemo(
    () =>
      extractHomeFeedCategories(
        catalogTemplates,
        dataMode === 'live' ? exploreCategories : undefined,
        { hasFavorites: favoriteCatalogTemplates.length > 0 },
      ),
    [catalogTemplates, dataMode, exploreCategories, favoriteCatalogTemplates.length],
  );
  const activeTemplateCategory = templateCategories.some((c) => c.id === exploreCategory)
    ? exploreCategory
    : 'recommended';
  const isTemplateCategoryStale =
    dataMode === 'live' &&
    isLiveExploreCategoryStale(exploreTemplatesCategory, activeTemplateCategory);

  useEffect(() => {
    if (
      phase === 'template' &&
      shouldAutoLoadExplore({
        focused: true,
        dataMode,
        exploreLoaded,
        loadingExplore,
        exploreError,
        templateCount: liveExploreTemplates.length,
        categoryMismatch: isTemplateCategoryStale,
      })
    ) {
      void loadExploreFeed({ category: activeTemplateCategory, refresh: false });
    }
  }, [
    phase,
    dataMode,
    exploreLoaded,
    loadingExplore,
    exploreError,
    liveExploreTemplates.length,
    isTemplateCategoryStale,
    activeTemplateCategory,
    loadExploreFeed,
  ]);

  const rawTemplates = useMemo(
    () =>
      dataMode === 'live'
        ? resolveVisibleLiveExploreTemplates(
            liveExploreTemplates,
            exploreTemplatesCategory,
            activeTemplateCategory,
          )
        : VIDEO_REF_TEMPLATES,
    [dataMode, liveExploreTemplates, exploreTemplatesCategory, activeTemplateCategory],
  );

  const baseTemplates = useMemo(() => {
    const dislikedSet = new Set(dislikedTemplateIds);
    const visible =
      dislikedSet.size > 0
        ? rawTemplates.filter((item) => !dislikedSet.has(item.id))
        : rawTemplates;
    return shouldLocalRank
      ? rankTemplatesLocallyByPreferences(visible, {
          preferences: userPreferences,
          sessionSignals,
          dislikedTemplateIds,
          favoriteTemplates,
        })
      : visible;
  }, [
    rawTemplates,
    shouldLocalRank,
    userPreferences,
    sessionSignals,
    dislikedTemplateIds,
    favoriteTemplates,
  ]);

  const filteredTemplates = useMemo(
    () =>
      activeTemplateCategory === FAVORITE_TEMPLATE_FEED_CATEGORY_ID
        ? favoriteCatalogTemplates
        : filterTemplatesByCategory(baseTemplates, activeTemplateCategory),
    [activeTemplateCategory, baseTemplates, favoriteCatalogTemplates],
  );
  const templateRows = useMemo(() => chunkTemplateRows(filteredTemplates, 2), [filteredTemplates]);
  const selectedTemplate = useMemo(
    () => filteredTemplates.find((item) => item.id === selectedTemplateId) ?? null,
    [filteredTemplates, selectedTemplateId],
  );

  const handleRequestClose = () => {
    if (busy) return;
    cleanupUncommittedDraft();
    cleanupTempVideos();
    releaseAllStripFrames();
    setPlaying(false);
    props.onClose();
  };

  const openScrubberWithVideo = (video: ScrubberVideoSource, origin: StyleScrubberOrigin) => {
    releaseAllStripFrames();
    const durationSec = Math.max(0.5, video.durationSec || 10);
    const initialTime = clampFrameTimeSec(Math.min(1.2, durationSec * 0.15), durationSec);
    setScrubberOrigin(origin);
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
    openScrubberWithVideo(
      {
        uri: props.refVideo.uri,
        fileName: props.refVideo.fileName || '参考视频',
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
        const check = validateStyleFrameVideoCandidate({
          container,
          durationSec: rawDurationSec,
        });
        if (!check.ok) {
          showToast(check.reason, 'error');
          return;
        }
        openScrubberWithVideo(
          {
            uri: asset.uri,
            fileName: asset.fileName || '相册视频',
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
      setDraftFromVideo(false);
      setPhase('ready');
    } catch {
      const perm = await ImagePicker.getMediaLibraryPermissionsAsync().catch(() => null);
      if (perm && perm.status === 'denied' && perm.canAskAgain === false) {
        showToast('未开启相册访问权限，请在系统设置中允许星镜拍访问照片', 'error');
      } else {
        showToast('无法读取相册素材，请重试', 'error');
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
        cleanupUncommittedDraft();
        cleanupTempVideos();
        releaseAllStripFrames();
        props.onClose();
      } else {
        setLinkError(res.reason);
      }
    } finally {
      setLinkImporting(false);
    }
  };

  const handleSelectTemplateCategory = (categoryId: string) => {
    templateListRef.current?.scrollToOffset({ offset: 0, animated: false });
    setSelectedTemplateId(null);
    setExploreCategory(categoryId);
    if (dataMode === 'live' && categoryId !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID) {
      void loadExploreFeed({ category: categoryId, refresh: true });
    }
  };

  const handleRefreshTemplates = async () => {
    if (dataMode !== 'live') return;
    setManualRefreshingTemplates(true);
    try {
      await loadExploreFeed({ category: activeTemplateCategory, refresh: true });
    } finally {
      setManualRefreshingTemplates(false);
    }
  };

  const handleLoadMoreTemplates = () => {
    if (
      dataMode === 'live' &&
      activeTemplateCategory !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID &&
      exploreHasMore &&
      !loadingMoreExplore &&
      !exploreLoadMoreError &&
      !loadingExplore
    ) {
      void loadExploreFeed({ category: activeTemplateCategory, loadMore: true });
    }
  };

  const handleConfirmTemplateSelection = () => {
    if (!selectedTemplate) return;
    const video = buildTemplateRefVideo(selectedTemplate, dataMode);
    if (!video) {
      showToast('该模板暂不可截取画面', 'info');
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
        throw new Error('模板画面加载失败，请从相册选取图片或视频');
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
      setDraftFromVideo(true);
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
    cleanupTempVideos();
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
        cleanupTempVideos();
        releaseAllStripFrames();
        props.onClose();
      }
    } finally {
      setSubmittingExtract(false);
    }
  };

  const handleCommitComparison = () => {
    props.onCommitMode(props.dim, viewMode);
    cleanupTempVideos();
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

  const backPhase = resolveStyleSheetBackPhase({
    phase,
    scrubberOrigin,
    draftFromVideo,
  });

  const handleNavigateBack = () => {
    if (!backPhase || busy) return;
    if (phase === 'scrubber') {
      setPlaying(false);
      releaseAllStripFrames();
    }
    setPhase(backPhase);
  };

  const sheetTitle =
    phase === 'link'
      ? '链接导入'
      : phase === 'template'
        ? '模板导入'
        : phase === 'scrubber'
          ? '截取画面'
          : dimMeta.title;

  const extractedPreviewUri =
    props.existingRecord?.extractedUri || props.existingRecord?.extractedRemoteUrl || '';
  const compareDisplayUri =
    peekingOriginal || viewMode === 'original'
      ? draftInput?.uri || props.existingRecord?.sourceUri || ''
      : extractedPreviewUri || draftInput?.uri || '';

  const showEmptyTemplates =
    dataMode === 'live' &&
    activeTemplateCategory !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID &&
    baseTemplates.length === 0;

  const renderFooter = () => {
    if (phase === 'link') {
      return (
        <View key="footer-link" style={styles.footerPhaseRow}>
          <InkButton
            label="返回"
            variant="secondary"
            disabled={linkImporting}
            onPress={() => setPhase('source')}
            style={{ flex: 1 }}
          />
          <InkButton
            label="导入"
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
      return (
        <View key="footer-template" style={styles.footerPhaseRow}>
          <Text style={styles.templateFooterSummary} numberOfLines={1}>
            {resolveStyleTemplateFooterSummary(selectedTemplate)}
          </Text>
          <InkButton
            label="截取画面"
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
        </View>
      );
    }

    if (phase === 'ready' || phase === 'error') {
      return (
        <View key={`footer-${phase}`} style={styles.footerPhaseRow}>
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
            accessibilityLabel="返回上一步"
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
              accessibilityLabel="从当前视频截取"
              haptic
              onPress={handleOpenCurrentVideoScrubber}
              style={styles.heroCard}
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
                  <Film size={16} color={accent.primary} />
                  <Text style={styles.heroTitle}>从当前视频截取</Text>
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
              accessibilityLabel="相册导入照片或视频"
              disabled={pickingMedia}
              haptic
              onPress={() => void handlePickAlbumMedia()}
              containerStyle={styles.actionTileWrap}
              style={[styles.actionTile, pickingMedia && styles.disabledBtn]}
            >
              <ImagePlus size={22} color={COLORS.textPrimary} />
              <Text style={styles.actionTileTitle} numberOfLines={1}>
                相册导入
              </Text>
              <Text style={styles.actionTileSub} numberOfLines={1}>
                照片 / 视频
              </Text>
            </SpringPressable>

            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel="链接导入视频"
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
                链接导入
              </Text>
              <Text style={styles.actionTileSub} numberOfLines={1}>
                视频链接
              </Text>
            </SpringPressable>

            <SpringPressable
              accessibilityRole="button"
              accessibilityLabel="模板导入视频"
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
                模板导入
              </Text>
              <Text style={styles.actionTileSub} numberOfLines={1}>
                热门模板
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
              placeholder="粘贴视频分享链接或直链"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              multiline
              textAlignVertical="top"
              accessibilityLabel="视频链接输入框"
              style={styles.linkInput}
            />
            {linkUrlInput.trim().length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空链接输入"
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
            accessibilityLabel="确认已获得链接内容使用授权"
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
              我已获得使用该链接内容的必要授权，且依法有权对其进行使用。
            </Text>
          </Pressable>
        </View>
      ) : null}

      {phase === 'template' ? (
        <View style={styles.templateRoot}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.templateTabScroll}
            contentContainerStyle={styles.templateTabBarContent}
            accessibilityRole="tablist"
          >
            {templateCategories.map((cat) => {
              const active = cat.id === activeTemplateCategory;
              return (
                <Pressable
                  key={cat.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`分类 ${cat.label}`}
                  onPress={() => {
                    if (cat.id === activeTemplateCategory) return;
                    void Haptics.selectionAsync().catch(() => undefined);
                    handleSelectTemplateCategory(cat.id);
                  }}
                  style={({ pressed }) => [styles.templateTabBtn, pressed && styles.pressed]}
                >
                  <Text
                    style={[styles.templateTabText, active && styles.templateTabTextActive]}
                    numberOfLines={1}
                  >
                    {cat.label}
                  </Text>
                  {active ? (
                    <View
                      style={[
                        styles.templateTabIndicator,
                        { backgroundColor: accent.primary },
                      ]}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.templateGridWrap}>
            {showEmptyTemplates ? (
              loadingExplore ||
              (isTemplateCategoryStale && !exploreError) ||
              (!exploreLoaded && !exploreError) ? (
                <View style={styles.templateLoadingWrap}>
                  <View style={styles.templateRow}>
                    <View style={styles.templatePlaceholderCard}>
                      <ActivityIndicator size="small" color={COLORS.textSecondary} />
                    </View>
                    <View style={styles.templatePlaceholderCard} />
                  </View>
                  <View style={styles.templateRow}>
                    <View style={styles.templatePlaceholderCard} />
                    <View style={styles.templatePlaceholderCard} />
                  </View>
                </View>
              ) : (
                <View style={styles.templateStateBox}>
                  <Film size={26} color={COLORS.textMuted} />
                  <Text style={styles.templateStateText}>
                    {exploreError ? '推荐模板加载失败' : '暂无可用推荐模板'}
                  </Text>
                  <InkButton
                    label={exploreError ? '重试' : '刷新'}
                    variant="secondary"
                    onPress={() =>
                      void loadExploreFeed({ category: activeTemplateCategory, refresh: true })
                    }
                    style={styles.templateStateBtn}
                  />
                </View>
              )
            ) : filteredTemplates.length === 0 ? (
              <View style={styles.templateStateBox}>
                <Film size={26} color={COLORS.textMuted} />
                <Text style={styles.templateStateText}>当前分类暂无可推荐模板</Text>
                <InkButton
                  label="返回推荐"
                  variant="secondary"
                  onPress={() => handleSelectTemplateCategory('recommended')}
                  style={styles.templateStateBtn}
                />
              </View>
            ) : (
              <FlatList<HeroTemplateItem[]>
                ref={templateListRef}
                data={templateRows}
                keyExtractor={(row, idx) => row.map((item) => item.id).join('_') || `tpl_${idx}`}
                contentContainerStyle={styles.templateListContent}
                showsVerticalScrollIndicator={false}
                initialNumToRender={4}
                maxToRenderPerBatch={4}
                windowSize={5}
                refreshControl={
                  dataMode === 'live' ? (
                    <RefreshControl
                      refreshing={manualRefreshingTemplates}
                      onRefresh={() => void handleRefreshTemplates()}
                      tintColor={accent.primary}
                      colors={[accent.primary]}
                    />
                  ) : undefined
                }
                onEndReachedThreshold={0.4}
                onEndReached={handleLoadMoreTemplates}
                ListFooterComponent={
                  dataMode === 'live' &&
                  activeTemplateCategory !== FAVORITE_TEMPLATE_FEED_CATEGORY_ID ? (
                    <LazyLoadFooter
                      loadingMore={loadingMoreExplore}
                      error={exploreLoadMoreError}
                      onRetry={() =>
                        void loadExploreFeed({ category: activeTemplateCategory, loadMore: true })
                      }
                    />
                  ) : undefined
                }
                renderItem={({ item: row, index }) => (
                  <View style={[styles.templateRow, index > 0 && styles.templateRowNext]}>
                    {row.map((item) => {
                      const selected = item.id === selectedTemplateId;
                      const durationLabel = formatTemplateDurationSec(item.duration);
                      return (
                        <Pressable
                          key={item.id}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: selected }}
                          accessibilityLabel={
                            durationLabel
                              ? `选择模板 ${item.title} ${durationLabel}`
                              : `选择模板 ${item.title}`
                          }
                          onPress={() => {
                            void Haptics.selectionAsync().catch(() => undefined);
                            setSelectedTemplateId((prev) =>
                              prev === item.id ? null : item.id,
                            );
                          }}
                          style={({ pressed }) => [
                            styles.templateCard,
                            selected && {
                              borderWidth: 2,
                              borderColor: accent.border,
                            },
                            pressed && styles.pressed,
                          ]}
                        >
                          <Image
                            source={item.coverAsset}
                            style={StyleSheet.absoluteFill}
                            contentFit="cover"
                            contentPosition="top"
                            recyclingKey={item.id}
                            cachePolicy="memory-disk"
                          />
                          <View pointerEvents="none" style={styles.templateBottomScrim}>
                            <GradientScrim stops={TEMPLATE_SCRIM_STOPS} />
                          </View>
                          <View pointerEvents="none" style={styles.templateMetaRow}>
                            <Text style={styles.templateTitle} numberOfLines={1}>
                              {item.title}
                            </Text>
                            {durationLabel ? (
                              <Text style={styles.templateDuration} numberOfLines={1}>
                                {durationLabel}
                              </Text>
                            ) : null}
                          </View>
                          <View
                            pointerEvents="none"
                            style={[
                              styles.templateRadioCircle,
                              selected && {
                                borderWidth: 1.5,
                                borderColor: COLORS.textPrimary,
                                backgroundColor: accent.primary,
                              },
                            ]}
                          >
                            {selected ? (
                              <Check size={14} color={accent.onPrimary} strokeWidth={2.8} />
                            ) : null}
                          </View>
                        </Pressable>
                      );
                    })}
                    {row.length === 1 ? <View style={styles.templateGridSpacer} /> : null}
                  </View>
                )}
              />
            )}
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
              <View style={[styles.playheadCap, { backgroundColor: accent.primary }]} />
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
              <ActivityIndicator color={accent.primary} />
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
  templateRoot: {
    flex: 1,
    minHeight: 0,
    gap: SPACING.sm,
  },
  templateTabScroll: {
    flexGrow: 0,
  },
  templateTabBarContent: {
    gap: 4,
    paddingBottom: 2,
  },
  templateTabBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  templateTabText: {
    fontSize: 14,
    fontWeight: '400',
    color: COLORS.textSecondary,
  },
  templateTabTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  templateTabIndicator: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 6,
    height: 2,
    borderRadius: RADII.pill,
  },
  templateGridWrap: {
    flex: 1,
    minHeight: 0,
  },
  templateListContent: {
    paddingBottom: SPACING.md,
  },
  templateLoadingWrap: {
    gap: 10,
  },
  templateRow: {
    flexDirection: 'row',
    gap: 10,
  },
  templateRowNext: {
    marginTop: 10,
  },
  templatePlaceholderCard: {
    ...SQUIRCLE,
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateCard: {
    ...SQUIRCLE,
    flex: 1,
    aspectRatio: 3 / 4,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    position: 'relative',
  },
  templateGridSpacer: {
    flex: 1,
  },
  templateBottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 44,
  },
  templateMetaRow: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    zIndex: 3,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 6,
  },
  templateTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    color: COLORS.textPrimary,
    textShadowColor: COLORS.textShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  templateDuration: {
    flexShrink: 0,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
    textShadowColor: COLORS.textShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  templateRadioCircle: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mediaDim,
    borderWidth: 1.5,
    borderColor: COLORS.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateStateBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.xxl,
  },
  templateStateText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  templateStateBtn: {
    minWidth: 120,
    flex: 0,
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
  scrubberBody: {
    gap: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  scrubberStage: {
    ...SQUIRCLE,
    width: 196,
    aspectRatio: 3 / 4,
    alignSelf: 'center',
    borderRadius: RADII.media,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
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
    ...SQUIRCLE,
    height: 60,
    borderRadius: RADII.xs,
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
    borderRadius: RADII.pill,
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
