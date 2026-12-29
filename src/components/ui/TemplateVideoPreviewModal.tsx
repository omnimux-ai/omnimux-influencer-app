import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { VideoView, useVideoPlayer, type VideoPlayer, type VideoPlayerStatus } from 'expo-video';
import { Bookmark, EyeOff, Flag, MoreHorizontal, Play, Share2, Volume2, VolumeX, X } from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FULL_BLEED_VIDEO_STYLE } from '@/components/ui/AmbientMediaImage';
import { ContentReportSheet } from '@/components/ui/ContentReportSheet';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { TemplateShareSheet } from '@/components/ui/TemplateShareSheet';
import { ToastHost } from '@/components/ui/ToastHost';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { useVideoNaturalSize } from '@/components/ui/useVideoNaturalSize';
import { getEditionCapabilities } from '@/config/env';
import {
  INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE,
  resolveAdjacentTemplateIndex,
  resolveAmbientOverscan,
  resolveFullscreenMediaFit,
  resolveReconciledActiveTemplateIndex,
  resolveTemplateModalPlaybackState,
  resolveTemplatePreviewFeed,
  resolveVerticalPagerIndex,
  shouldShowTemplateSharpCover,
  type TemplateModalPlaybackState,
} from '@/domain/influencer/media-framing';
import { collectImageSourcePrefetchUrls } from '@/domain/influencer/catalog-image-prefetch';
import { classifyPreviewWatchOutcome } from '@/domain/influencer/recommendation-events';
import type { TemplateShareTargetId } from '@/domain/influencer/template-share';
import type { HeroTemplateItem } from '@/services/api/starmiro-catalog';
import { localizeTemplateTitle } from '@/domain/influencer/mock-catalog-en';
import { useLocale, useT } from '@/i18n';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface TemplatePreviewOutcomePayload {
  template: HeroTemplateItem;
  outcome: 'quick_skip' | 'preview_loop_ge2' | 'preview_complete';
  watchMs: number;
  durationMs: number;
  loopCount: number;
}

export interface TemplateVideoPreviewModalProps {
  template: HeroTemplateItem | null;
  templates?: HeroTemplateItem[];
  active: boolean;
  onClose: () => void;
  onRemake: (template: HeroTemplateItem) => void;
  onDismiss?: () => void;
  onTemplateOpen?: (template: HeroTemplateItem) => void;
  onPreviewOutcome?: (payload: TemplatePreviewOutcomePayload) => void;
  onDislikeTemplate?: (template: HeroTemplateItem) => void;
  onShareTemplate?: (payload: { template: HeroTemplateItem; channel: TemplateShareTargetId }) => void;
  favoriteTemplateIds?: readonly string[];
  onToggleFavorite?: (template: HeroTemplateItem) => void;
  primaryActionLabel?: string;
}

interface FullscreenVideoStageProps {
  uri: string;
  active: boolean;
  paused: boolean;
  muted: boolean;
  contentFit: 'cover' | 'contain';
  onVideoSize?: (size: { width: number; height: number }) => void;
  onFirstFrame?: () => void;
  onLoop?: () => void;
  onTogglePause: () => void;
}

interface SessionAnchorState {
  openedTemplateId: string | null;
  activeIndex: number;
  activeId: string | null;
  sessionKey: number;
}

interface TemplatePreviewSlideProps {
  template: HeroTemplateItem;
  pageHeight: number;
  canvasWidth: number | undefined;
  isActive: boolean;
  shouldPrebuffer: boolean;
  modalActive: boolean;
  closing: boolean;
  muted: boolean;
  paused: boolean;
  bottomInset: number;
  onTogglePause: () => void;
  onLoop?: () => void;
  onRemake: (template: HeroTemplateItem) => void;
  isFavorited: boolean;
  accentPrimary: string;
  onToggleFavorite?: (template: HeroTemplateItem) => void;
  primaryActionLabel: string;
}

const BACKDROP_BLUR = 20;
const BACKDROP_OVERSCAN = resolveAmbientOverscan(BACKDROP_BLUR);
const DRAG_SETTLE_DELAY_MS = 120;
const WEB_SCROLL_SETTLE_DELAY_MS = 80;
const INITIAL_SCROLL_GUARD_TIMEOUT_MS = 280;

const BOTTOM_SCRIM_STOPS = [
  { offset: '0%', color: COLORS.mediaScrim, opacity: 0 },
  { offset: '42%', color: COLORS.mediaScrim, opacity: 0.48 },
  { offset: '100%', color: COLORS.mediaScrim, opacity: 0.92 },
];

function applyPlayerMute(player: VideoPlayer, muted: boolean) {
  player.muted = muted;
}

function FullscreenVideoStage(props: FullscreenVideoStageProps) {
  const videoViewRef = useRef<VideoView | null>(null);
  const player = useVideoPlayer(props.uri, (instance) => {
    instance.loop = true;
    instance.muted = props.muted;
    instance.timeUpdateEventInterval = 0.5;
    if (Platform.OS !== 'web') {
      try {
        instance.bufferOptions = {
          preferredForwardBufferDuration: 3,
          maxBufferBytes: 12 * 1024 * 1024,
        };
      } catch {
        // Ignore unsupported buffer options on older runtimes.
      }
    }
    if (props.active && !props.paused) {
      instance.play();
    }
  });
  const [status, setStatus] = useState<VideoPlayerStatus>(player.status);
  const onLoopRef = useRef(props.onLoop);
  const lastTimeRef = useRef(0);
  const lastLoopAtRef = useRef(0);
  useEffect(() => {
    onLoopRef.current = props.onLoop;
  }, [props.onLoop]);
  const { handleFirstFrameRender } = useVideoNaturalSize({
    player,
    uri: props.uri,
    videoViewRef,
    onVideoSize: props.onVideoSize,
  });

  useEffect(() => {
    const emitLoop = () => {
      const now = Date.now();
      if (now - lastLoopAtRef.current < 1500) return;
      lastLoopAtRef.current = now;
      onLoopRef.current?.();
    };
    const subStatus = player.addListener('statusChange', ({ status: nextStatus }) => {
      setStatus(nextStatus);
    });
    const subEnd = player.addListener('playToEnd', emitLoop);
    const subTime = player.addListener('timeUpdate', ({ currentTime }) => {
      const duration = player.duration;
      const prevTime = lastTimeRef.current;
      lastTimeRef.current = currentTime;
      if (duration > 0 && prevTime > duration * 0.7 && currentTime < prevTime - 1) {
        emitLoop();
      }
    });
    return () => {
      subStatus.remove();
      subEnd.remove();
      subTime.remove();
    };
  }, [player]);

  useEffect(() => {
    try {
      applyPlayerMute(player, props.muted);
    } catch {
      // Native player may already be released during rapid modal dismissal.
    }
  }, [player, props.muted]);

  useEffect(() => {
    try {
      if (props.active && !props.paused) {
        player.play();
      } else {
        player.pause();
      }
    } catch {
      // Native player may already be released during rapid modal dismissal.
    }
  }, [player, props.active, props.paused]);

  const t = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.paused ? t('viewer.resumePlay') : t('viewer.pausePlay')}
      onPress={props.onTogglePause}
      style={StyleSheet.absoluteFill}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <VideoView
          ref={videoViewRef}
          player={player}
          style={FULL_BLEED_VIDEO_STYLE}
          contentFit={props.contentFit}
          nativeControls={false}
          playsInline
          onFirstFrameRender={() => {
            handleFirstFrameRender();
            props.onFirstFrame?.();
          }}
        />
      </View>

      {status === 'loading' && !props.paused ? (
        <View pointerEvents="none" style={styles.centerOverlay}>
          <View style={styles.loadingPill}>
            <ActivityIndicator size="small" color={COLORS.textPrimary} />
          </View>
        </View>
      ) : null}

      {status === 'error' ? (
        <View pointerEvents="none" style={styles.centerOverlay}>
          <View style={styles.errorChip}>
            <Text style={styles.errorChipText}>{t('viewer.videoPreviewFailed')}</Text>
          </View>
        </View>
      ) : null}

      {props.paused ? (
        <View pointerEvents="none" style={styles.centerOverlay}>
          <GlassSurface variant="clear" allowLiquidGlass={false} style={styles.pausedBadge}>
            <Play
              size={26}
              color={COLORS.textPrimary}
              fill={COLORS.textPrimary}
              style={styles.pausedIconOffset}
            />
          </GlassSurface>
        </View>
      ) : null}
    </Pressable>
  );
}

function FullscreenVideoPrebuffer({ uri }: { uri: string }) {
  useVideoPlayer(uri, (instance) => {
    instance.loop = false;
    instance.muted = true;
    if (Platform.OS !== 'web') {
      try {
        instance.bufferOptions = {
          preferredForwardBufferDuration: 2,
          maxBufferBytes: 6 * 1024 * 1024,
        };
      } catch {
        // Ignore unsupported buffer options on older runtimes.
      }
    }
    try {
      instance.pause();
    } catch {
      // Ignore native pause errors on teardown.
    }
  });
  return null;
}

const TemplatePreviewSlide = memo(function TemplatePreviewSlide(props: TemplatePreviewSlideProps) {
  const {
    template,
    pageHeight,
    canvasWidth,
    isActive,
    shouldPrebuffer,
    modalActive,
    closing,
    muted,
    paused,
    bottomInset,
    onTogglePause,
    onLoop,
    onRemake,
    isFavorited,
    accentPrimary,
    onToggleFavorite,
    primaryActionLabel,
  } = props;

  const t = useT();
  const locale = useLocale();
  const [coverSize, setCoverSize] = useState<{ id: string; width: number; height: number } | null>(
    null,
  );
  const [videoSize, setVideoSize] = useState<{ id: string; width: number; height: number } | null>(
    null,
  );
  const [renderedVideoUrl, setRenderedVideoUrl] = useState<string | null>(null);

  const remoteVideoUrl =
    typeof template.remoteVideoUrl === 'string' &&
    template.remoteVideoUrl.trim().startsWith('https://')
      ? template.remoteVideoUrl.trim()
      : null;
  const hasRemoteVideo = Boolean(remoteVideoUrl);
  const shouldMountVideo = Boolean(hasRemoteVideo && remoteVideoUrl && isActive && !closing);
  const mountKey = shouldMountVideo ? remoteVideoUrl : null;
  const [prevMountKey, setPrevMountKey] = useState<string | null>(mountKey);

  if (mountKey !== prevMountKey) {
    setPrevMountKey(mountKey);
    if (renderedVideoUrl !== null) {
      setRenderedVideoUrl(null);
    }
  }

  const activeCoverSize = coverSize && coverSize.id === template.id ? coverSize : null;
  const activeVideoSize = videoSize && videoSize.id === template.id ? videoSize : null;
  const coverFit = resolveFullscreenMediaFit({
    mediaWidth: activeCoverSize?.width ?? template.width,
    mediaHeight: activeCoverSize?.height ?? template.height,
    containerWidth: canvasWidth,
    containerHeight: pageHeight,
  });
  const videoFit = resolveFullscreenMediaFit({
    mediaWidth: activeVideoSize?.width ?? activeCoverSize?.width ?? template.width,
    mediaHeight: activeVideoSize?.height ?? activeCoverSize?.height ?? template.height,
    containerWidth: canvasWidth,
    containerHeight: pageHeight,
  });

  const videoFirstFrameReady = Boolean(remoteVideoUrl && renderedVideoUrl === remoteVideoUrl);
  const showSharpCover = shouldShowTemplateSharpCover({
    shouldMountVideo,
    videoFirstFrameReady,
  });
  const showAmbientBackdrop =
    coverFit !== 'cover' || (shouldMountVideo && videoFit === 'contain');

  return (
    <View style={[styles.slide, { height: pageHeight }]}>
      {showAmbientBackdrop ? (
        <Image
          source={template.coverAsset}
          recyclingKey={`bg:${template.id}`}
          accessibilityLabel=""
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={styles.ambientBackdrop}
          contentFit="cover"
          contentPosition="center"
          blurRadius={BACKDROP_BLUR}
          cachePolicy="memory-disk"
          enforceEarlyResizing
        />
      ) : null}
      {showSharpCover ? (
        <Image
          source={template.coverAsset}
          recyclingKey={`fg:${template.id}`}
          style={StyleSheet.absoluteFill}
          contentFit={coverFit}
          contentPosition="center"
          cachePolicy="memory-disk"
          enforceEarlyResizing
          onLoad={(event) => {
            const w = event.source?.width;
            const h = event.source?.height;
            if (w && h) {
              setCoverSize({ id: template.id, width: w, height: h });
            }
          }}
        />
      ) : null}

      {!shouldMountVideo && shouldPrebuffer && remoteVideoUrl ? (
        <FullscreenVideoPrebuffer key={`prebuf:${remoteVideoUrl}`} uri={remoteVideoUrl} />
      ) : null}

      {shouldMountVideo && remoteVideoUrl ? (
        <FullscreenVideoStage
          key={remoteVideoUrl}
          uri={remoteVideoUrl}
          active={modalActive}
          paused={paused}
          muted={muted}
          contentFit={videoFit}
          onVideoSize={(size) => {
            setVideoSize({ id: template.id, width: size.width, height: size.height });
          }}
          onFirstFrame={() => setRenderedVideoUrl(remoteVideoUrl)}
          onLoop={onLoop}
          onTogglePause={onTogglePause}
        />
      ) : null}

      <View
        pointerEvents="box-none"
        style={[styles.bottomOverlay, { paddingBottom: Math.max(bottomInset + 14, 24) }]}
      >
        <GradientScrim stops={BOTTOM_SCRIM_STOPS} />
        <View style={styles.bottomContent}>
          <Text style={styles.title} numberOfLines={2}>
            {localizeTemplateTitle(template.id, template.title, locale)}
          </Text>

          {onToggleFavorite ? (
            <View style={styles.bottomActionsRow}>
              <View style={styles.translucentCircleShell}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={isFavorited ? t('viewer.unfavoriteTemplate') : t('viewer.favoriteTemplate')}
                  accessibilityState={{ selected: isFavorited }}
                  onPress={() => onToggleFavorite(template)}
                  style={({ pressed }) => [styles.glassCircleBtn, pressed && styles.pressed]}
                >
                  <Bookmark
                    size={20}
                    color={isFavorited ? accentPrimary : COLORS.textPrimary}
                    fill={isFavorited ? accentPrimary : 'none'}
                    strokeWidth={1.9}
                  />
                </Pressable>
              </View>
              <InkButton
                label={primaryActionLabel}
                icon={<Play size={15} color={COLORS.textOnInk} fill={COLORS.textOnInk} />}
                onPress={() => onRemake(template)}
                style={styles.remakeCta}
              />
            </View>
          ) : (
            <InkButton
              label={primaryActionLabel}
              icon={<Play size={15} color={COLORS.textOnInk} fill={COLORS.textOnInk} />}
              onPress={() => onRemake(template)}
            />
          )}
        </View>
      </View>
    </View>
  );
});

const TEMPLATE_MODAL_CLOSE_RETENTION_MS = 350;

export function TemplateVideoPreviewModal(props: TemplateVideoPreviewModalProps) {
  const hasTemplate = props.template !== null;
  const [mounted, setMounted] = useState(hasTemplate);
  if (hasTemplate && !mounted) {
    setMounted(true);
  }
  useEffect(() => {
    if (hasTemplate || !mounted) return;
    const timer = setTimeout(() => {
      setMounted(false);
    }, TEMPLATE_MODAL_CLOSE_RETENTION_MS);
    return () => clearTimeout(timer);
  }, [hasTemplate, mounted]);

  if (!mounted) {
    return null;
  }
  return <TemplateVideoPreviewModalContent {...props} />;
}

function TemplateVideoPreviewModalContent(props: TemplateVideoPreviewModalProps) {
  const { reduceMotion } = useAccessibilityPrefs();
  const accent = useThemeAccent();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const favoriteIdSet = useMemo(
    () => new Set(props.favoriteTemplateIds ?? []),
    [props.favoriteTemplateIds],
  );

  const feed = useMemo(
    () =>
      resolveTemplatePreviewFeed({
        template: props.template,
        templates: props.templates,
      }),
    [props.template, props.templates],
  );

  const [sessionAnchor, setSessionAnchor] = useState<SessionAnchorState>(() => ({
    openedTemplateId: props.template?.id ?? null,
    activeIndex: feed.initialIndex,
    activeId: feed.items[feed.initialIndex]?.id ?? props.template?.id ?? null,
    sessionKey: props.template ? 1 : 0,
  }));
  const [sessionMuted, setSessionMuted] = useState(false);
  const [closing, setClosing] = useState(false);
  const [playbackState, setPlaybackState] = useState<TemplateModalPlaybackState>(
    INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE,
  );
  const [prevTemplateId, setPrevTemplateId] = useState<string | null>(
    feed.items[feed.initialIndex]?.id ?? props.template?.id ?? null,
  );
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number } | null>(null);
  const t = useT();
  const enableContentReport = getEditionCapabilities().enableContentReport;
  const [menuOpenForId, setMenuOpenForId] = useState<string | null>(null);
  const [shareSheetForId, setShareSheetForId] = useState<string | null>(null);
  const [reportSheetForId, setReportSheetForId] = useState<string | null>(null);
  const registerModalToastHost = useToastStore((s) => s.registerModalToastHost);
  const unregisterModalToastHost = useToastStore((s) => s.unregisterModalToastHost);

  const isModalOpen = props.template !== null;
  useEffect(() => {
    if (!isModalOpen) return;
    registerModalToastHost();
    return () => {
      unregisterModalToastHost();
    };
  }, [isModalOpen, registerModalToastHost, unregisterModalToastHost]);

  const incomingId = props.template?.id ?? null;
  let effectiveSessionKey = sessionAnchor.sessionKey;
  let effectiveActiveIndex = sessionAnchor.activeIndex;
  let effectiveSessionMuted = sessionMuted;
  let effectiveClosing = closing;

  if (incomingId !== sessionAnchor.openedTemplateId) {
    if (incomingId === null) {
      effectiveActiveIndex = 0;
      effectiveSessionMuted = false;
      effectiveClosing = false;
      setSessionAnchor({
        openedTemplateId: null,
        activeIndex: 0,
        activeId: null,
        sessionKey: sessionAnchor.sessionKey,
      });
    } else {
      effectiveSessionKey = sessionAnchor.sessionKey + 1;
      effectiveActiveIndex = feed.initialIndex;
      effectiveSessionMuted = false;
      effectiveClosing = false;
      setSessionAnchor({
        openedTemplateId: incomingId,
        activeIndex: feed.initialIndex,
        activeId: feed.items[feed.initialIndex]?.id ?? incomingId,
        sessionKey: effectiveSessionKey,
      });
    }
    if (sessionMuted) {
      setSessionMuted(false);
    }
    if (closing) {
      setClosing(false);
    }
    if (menuOpenForId !== null) {
      setMenuOpenForId(null);
    }
    if (shareSheetForId !== null) {
      setShareSheetForId(null);
    }
    if (reportSheetForId !== null) {
      setReportSheetForId(null);
    }
  } else if (incomingId !== null) {
    effectiveActiveIndex = resolveReconciledActiveTemplateIndex({
      items: feed.items,
      activeId: sessionAnchor.activeId,
      fallbackIndex: sessionAnchor.activeIndex,
    });
  }

  const activeTemplate = props.template
    ? (feed.items[effectiveActiveIndex] ?? props.template)
    : null;
  const currentId = activeTemplate?.id ?? null;

  const resolvedPlayback = resolveTemplateModalPlaybackState({
    currentId,
    prevId: prevTemplateId,
    state: playbackState,
  });
  if (currentId !== prevTemplateId) {
    setPrevTemplateId(currentId);
    if (resolvedPlayback.shouldResetState) {
      setPlaybackState(INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE);
    }
  }

  const menuOpen = Boolean(currentId && menuOpenForId === currentId);
  const shareSheetOpen = Boolean(currentId && shareSheetForId === currentId);
  const reportSheetOpen = Boolean(currentId && reportSheetForId === currentId);

  const effectiveMuted = effectiveClosing || resolvedPlayback.muted || effectiveSessionMuted;
  const effectivePaused = effectiveClosing || resolvedPlayback.paused || shareSheetOpen || reportSheetOpen;

  const pageHeight = Math.max(1, Math.round(canvasSize?.height ?? windowHeight));
  const listRef = useRef<FlatList<HeroTemplateItem> | null>(null);
  const pageHeightRef = useRef(pageHeight);
  const activeIndexRef = useRef(effectiveActiveIndex);
  const feedItemsRef = useRef(feed.items);
  const lastOffsetYRef = useRef(effectiveActiveIndex * pageHeight);
  const dragSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const webScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingInitialScrollIndexRef = useRef<number | null>(null);
  const prevAlignedHeightRef = useRef<number | null>(null);
  const prevAnchoredSessionKeyRef = useRef<number>(effectiveSessionKey);
  const activeTrackedTemplateRef = useRef<HeroTemplateItem | null>(null);
  const activeTrackedSessionKeyRef = useRef<number>(effectiveSessionKey);
  const activeStartedAtRef = useRef<number | null>(null);
  const activeLoopCountRef = useRef<number>(0);
  const flushedTemplateKeyRef = useRef<string | null>(null);
  const prefetchedCoverUrlsRef = useRef<Set<string>>(new Set());
  const onTemplateOpenRef = useRef(props.onTemplateOpen);
  const onPreviewOutcomeRef = useRef(props.onPreviewOutcome);

  useEffect(() => {
    if (!props.active || effectiveClosing || feed.items.length === 0) return;
    const upcomingSources = feed.items
      .slice(effectiveActiveIndex + 1, effectiveActiveIndex + 3)
      .map((item) => item.coverAsset);
    const urls = collectImageSourcePrefetchUrls(upcomingSources, prefetchedCoverUrlsRef.current, 4);
    if (urls.length > 0) {
      void Image.prefetch(urls, 'memory-disk').catch(() => undefined);
    }
  }, [props.active, effectiveClosing, feed.items, effectiveActiveIndex]);

  useEffect(() => {
    onTemplateOpenRef.current = props.onTemplateOpen;
    onPreviewOutcomeRef.current = props.onPreviewOutcome;
  }, [props.onTemplateOpen, props.onPreviewOutcome]);

  useEffect(() => {
    pageHeightRef.current = pageHeight;
    activeIndexRef.current = effectiveActiveIndex;
    feedItemsRef.current = feed.items;
  }, [pageHeight, effectiveActiveIndex, feed.items]);

  const flushActiveOutcome = useCallback((clickedRemake: boolean) => {
    const tpl = activeTrackedTemplateRef.current;
    const startedAt = activeStartedAtRef.current;
    if (!tpl || startedAt === null) return;
    const flushKey = `${activeTrackedSessionKeyRef.current}:${tpl.id}`;
    if (flushedTemplateKeyRef.current === flushKey) return;
    flushedTemplateKeyRef.current = flushKey;
    const watchMs = Math.max(0, Date.now() - startedAt);
    const durationMs = Math.max(0, Math.round((tpl.duration ?? 0) * 1000));
    const loopCount = activeLoopCountRef.current;
    activeStartedAtRef.current = null;
    activeLoopCountRef.current = 0;
    const outcome = classifyPreviewWatchOutcome({
      watchMs,
      durationMs,
      loopCount,
      clickedRemake,
    });
    if (outcome) {
      onPreviewOutcomeRef.current?.({
        template: tpl,
        outcome,
        watchMs,
        durationMs,
        loopCount,
      });
    }
  }, []);

  useEffect(() => {
    if (!activeTemplate || !props.active || effectiveClosing) {
      flushActiveOutcome(false);
      activeTrackedTemplateRef.current = null;
      return;
    }
    const prevTpl = activeTrackedTemplateRef.current;
    const prevSession = activeTrackedSessionKeyRef.current;
    if (prevTpl && (prevTpl.id !== activeTemplate.id || prevSession !== effectiveSessionKey)) {
      flushActiveOutcome(false);
    }
    if (!prevTpl || prevTpl.id !== activeTemplate.id || prevSession !== effectiveSessionKey) {
      activeTrackedTemplateRef.current = activeTemplate;
      activeTrackedSessionKeyRef.current = effectiveSessionKey;
      activeStartedAtRef.current = Date.now();
      activeLoopCountRef.current = 0;
      flushedTemplateKeyRef.current = null;
      onTemplateOpenRef.current?.(activeTemplate);
    }
  }, [activeTemplate, props.active, effectiveClosing, effectiveSessionKey, flushActiveOutcome]);

  useEffect(() => () => flushActiveOutcome(false), [flushActiveOutcome]);

  const clearScrollTimers = useCallback(() => {
    if (dragSettleTimerRef.current) {
      clearTimeout(dragSettleTimerRef.current);
      dragSettleTimerRef.current = null;
    }
    if (webScrollTimerRef.current) {
      clearTimeout(webScrollTimerRef.current);
      webScrollTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearScrollTimers, [clearScrollTimers]);

  // Guard initial Web scroll offset until initialScrollIndex settles (or user interacts).
  useEffect(() => {
    if (!props.template || feed.initialIndex <= 0) {
      pendingInitialScrollIndexRef.current = null;
      return;
    }
    pendingInitialScrollIndexRef.current = feed.initialIndex;
    lastOffsetYRef.current = feed.initialIndex * pageHeightRef.current;

    let rafId: number | null = null;
    if (Platform.OS === 'web' && typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(() => {
        listRef.current?.scrollToOffset({
          offset: feed.initialIndex * pageHeightRef.current,
          animated: false,
        });
      });
    }
    const guardTimeout = setTimeout(() => {
      pendingInitialScrollIndexRef.current = null;
    }, INITIAL_SCROLL_GUARD_TIMEOUT_MS);

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      clearTimeout(guardTimeout);
    };
  }, [effectiveSessionKey, props.template, feed.initialIndex]);

  // Re-align scroll offset if viewport height changes while open or list order shifts.
  useEffect(() => {
    if (!props.template || feed.items.length === 0) {
      prevAlignedHeightRef.current = null;
      return;
    }
    const sessionChanged = prevAnchoredSessionKeyRef.current !== effectiveSessionKey;
    prevAnchoredSessionKeyRef.current = effectiveSessionKey;
    const prevHeight = prevAlignedHeightRef.current;
    prevAlignedHeightRef.current = pageHeight;

    if (!sessionChanged && prevHeight !== null && prevHeight !== pageHeight) {
      listRef.current?.scrollToOffset({
        offset: activeIndexRef.current * pageHeight,
        animated: false,
      });
    }
  }, [effectiveSessionKey, props.template, feed.items.length, pageHeight]);

  const commitActiveIndex = useCallback(
    (nextIndex: number, options?: { haptic?: boolean }) => {
      const items = feedItemsRef.current;
      if (items.length === 0) return;
      const clamped = Math.min(items.length - 1, Math.max(0, nextIndex));
      const nextItem = items[clamped];
      if (!nextItem) return;

      const changed = clamped !== activeIndexRef.current || nextItem.id !== activeTemplate?.id;
      activeIndexRef.current = clamped;
      if (options?.haptic && changed) {
        void Haptics.selectionAsync().catch(() => undefined);
      }

      setSessionAnchor((prev) => {
        if (prev.activeIndex === clamped && prev.activeId === nextItem.id) {
          return prev;
        }
        return {
          ...prev,
          activeIndex: clamped,
          activeId: nextItem.id,
        };
      });
    },
    [activeTemplate?.id],
  );

  const handleCanvasLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    setCanvasSize((prev) =>
      prev && Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
        ? prev
        : { width, height },
    );
  };

  const activeRemoteVideoUrl =
    typeof activeTemplate?.remoteVideoUrl === 'string' &&
    activeTemplate.remoteVideoUrl.trim().startsWith('https://')
      ? activeTemplate.remoteVideoUrl.trim()
      : null;
  const activeHasRemoteVideo = Boolean(activeRemoteVideoUrl);

  const handleClose = useCallback(() => {
    clearScrollTimers();
    setMenuOpenForId(null);
    setShareSheetForId(null);
    setReportSheetForId(null);
    flushActiveOutcome(false);
    setClosing(true);
    setPlaybackState({ id: currentId, muted: true, paused: true });
    props.onClose();
  }, [clearScrollTimers, currentId, flushActiveOutcome, props]);

  const handleRemake = useCallback(
    (target: HeroTemplateItem) => {
      clearScrollTimers();
      setMenuOpenForId(null);
      setShareSheetForId(null);
      setReportSheetForId(null);
      flushActiveOutcome(true);
      setClosing(true);
      setPlaybackState({ id: target.id, muted: true, paused: true });
      props.onRemake(target);
    },
    [clearScrollTimers, flushActiveOutcome, props],
  );

  const handleActiveLoop = useCallback(() => {
    activeLoopCountRef.current += 1;
  }, []);

  const handleToggleFavorite = useCallback(
    (target: HeroTemplateItem) => {
      if (!props.onToggleFavorite) return;
      void Haptics.selectionAsync().catch(() => undefined);
      props.onToggleFavorite(target);
    },
    [props],
  );

  const handleDislikeCurrent = useCallback(() => {
    if (!activeTemplate || !props.onDislikeTemplate) return;
    setMenuOpenForId(null);
    setShareSheetForId(null);
    setReportSheetForId(null);
    flushedTemplateKeyRef.current = `${activeTrackedSessionKeyRef.current}:${activeTemplate.id}`;
    activeStartedAtRef.current = null;
    activeLoopCountRef.current = 0;
    const wasLastItem = feedItemsRef.current.length <= 1;
    props.onDislikeTemplate(activeTemplate);
    if (wasLastItem) {
      clearScrollTimers();
      setClosing(true);
      setPlaybackState({ id: activeTemplate.id, muted: true, paused: true });
      props.onClose();
    }
  }, [activeTemplate, clearScrollTimers, props]);

  const handleOpenShare = useCallback(() => {
    if (!activeTemplate) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setMenuOpenForId(null);
    setShareSheetForId(activeTemplate.id);
  }, [activeTemplate]);

  const handleOpenReport = useCallback(() => {
    if (!activeTemplate) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setMenuOpenForId(null);
    setReportSheetForId(activeTemplate.id);
  }, [activeTemplate]);

  const handleTogglePause = useCallback((id: string) => {
    setPlaybackState((prev) => {
      const currentPaused = prev.id === id ? prev.paused : false;
      return {
        id,
        muted: false,
        paused: !currentPaused,
      };
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setSessionMuted((prev) => !(effectiveClosing || resolvedPlayback.muted || prev));
  }, [effectiveClosing, resolvedPlayback.muted]);

  // Web keyboard & wheel safety: support Up/Down/PageUp/PageDown/Space/Escape and clear initial guard.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !props.template || !props.active) {
      return;
    }

    const clearPendingGuard = () => {
      pendingInitialScrollIndexRef.current = null;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }

      clearPendingGuard();
      const itemCount = feedItemsRef.current.length;

      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
        return;
      }

      if (event.key === ' ' && activeHasRemoteVideo && currentId) {
        event.preventDefault();
        handleTogglePause(currentId);
        return;
      }

      let delta = 0;
      if (event.key === 'ArrowDown' || event.key === 'PageDown') {
        delta = 1;
      } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
        delta = -1;
      }
      if (delta === 0 || itemCount <= 1) return;

      event.preventDefault();
      const nextIndex = resolveAdjacentTemplateIndex({
        currentIndex: activeIndexRef.current,
        delta,
        itemCount,
      });
      if (nextIndex === activeIndexRef.current) return;

      commitActiveIndex(nextIndex, { haptic: false });
      listRef.current?.scrollToOffset({
        offset: nextIndex * pageHeightRef.current,
        animated: !reduceMotion,
      });
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('wheel', clearPendingGuard, { passive: true });
    window.addEventListener('touchstart', clearPendingGuard, { passive: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('wheel', clearPendingGuard);
      window.removeEventListener('touchstart', clearPendingGuard);
    };
  }, [
    props.template,
    props.active,
    activeHasRemoteVideo,
    currentId,
    reduceMotion,
    handleClose,
    handleTogglePause,
    commitActiveIndex,
  ]);

  const handleScrollBeginDrag = useCallback(() => {
    pendingInitialScrollIndexRef.current = null;
    clearScrollTimers();
  }, [clearScrollTimers]);

  const handleMomentumScrollBegin = useCallback(() => {
    clearScrollTimers();
  }, [clearScrollTimers]);

  const handleMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      clearScrollTimers();
      const offsetY = event.nativeEvent.contentOffset.y;
      lastOffsetYRef.current = offsetY;
      const nextIndex = resolveVerticalPagerIndex({
        offsetY,
        pageHeight: pageHeightRef.current,
        itemCount: feedItemsRef.current.length,
      });
      commitActiveIndex(nextIndex, { haptic: true });
    },
    [clearScrollTimers, commitActiveIndex],
  );

  const handleScrollEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetY = event.nativeEvent.contentOffset.y;
      lastOffsetYRef.current = offsetY;
      if (dragSettleTimerRef.current) {
        clearTimeout(dragSettleTimerRef.current);
      }
      dragSettleTimerRef.current = setTimeout(() => {
        dragSettleTimerRef.current = null;
        const nextIndex = resolveVerticalPagerIndex({
          offsetY: lastOffsetYRef.current,
          pageHeight: pageHeightRef.current,
          itemCount: feedItemsRef.current.length,
        });
        commitActiveIndex(nextIndex, { haptic: true });
      }, DRAG_SETTLE_DELAY_MS);
    },
    [commitActiveIndex],
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetY = event.nativeEvent.contentOffset.y;
      const currentHeight = pageHeightRef.current;
      const pendingIdx = pendingInitialScrollIndexRef.current;
      if (pendingIdx !== null) {
        const expectedOffset = pendingIdx * currentHeight;
        if (Math.abs(offsetY - expectedOffset) <= currentHeight * 0.25) {
          pendingInitialScrollIndexRef.current = null;
        } else {
          return;
        }
      }

      lastOffsetYRef.current = offsetY;

      if (Platform.OS === 'web') {
        if (webScrollTimerRef.current) {
          clearTimeout(webScrollTimerRef.current);
          webScrollTimerRef.current = null;
        }
        const snappedIndex = resolveVerticalPagerIndex({
          offsetY,
          pageHeight: currentHeight,
          itemCount: feedItemsRef.current.length,
        });
        if (Math.abs(offsetY - snappedIndex * currentHeight) <= 2) {
          commitActiveIndex(snappedIndex, { haptic: false });
          return;
        }
        webScrollTimerRef.current = setTimeout(() => {
          webScrollTimerRef.current = null;
          const settledIndex = resolveVerticalPagerIndex({
            offsetY: lastOffsetYRef.current,
            pageHeight: pageHeightRef.current,
            itemCount: feedItemsRef.current.length,
          });
          commitActiveIndex(settledIndex, { haptic: false });
        }, WEB_SCROLL_SETTLE_DELAY_MS);
      }
    },
    [commitActiveIndex],
  );

  const renderSlide = useCallback(
    ({ item, index }: ListRenderItemInfo<HeroTemplateItem>) => {
      const isSlideActive = index === effectiveActiveIndex;
      const shouldPrebuffer =
        props.active && !effectiveClosing && index === effectiveActiveIndex + 1;
      return (
        <TemplatePreviewSlide
          template={item}
          pageHeight={pageHeight}
          canvasWidth={canvasSize?.width}
          isActive={isSlideActive}
          shouldPrebuffer={shouldPrebuffer}
          modalActive={props.active}
          closing={effectiveClosing}
          muted={effectiveMuted}
          paused={isSlideActive ? effectivePaused : false}
          bottomInset={insets.bottom}
          onTogglePause={() => handleTogglePause(item.id)}
          onLoop={isSlideActive ? handleActiveLoop : undefined}
          onRemake={handleRemake}
          isFavorited={favoriteIdSet.has(item.id)}
          accentPrimary={accent.primary}
          onToggleFavorite={props.onToggleFavorite ? handleToggleFavorite : undefined}
          primaryActionLabel={props.primaryActionLabel ?? t('viewer.remakeCta')}
        />
      );
    },
    [
      effectiveActiveIndex,
      pageHeight,
      canvasSize?.width,
      props.active,
      props.onToggleFavorite,
      props.primaryActionLabel,
      effectiveClosing,
      effectiveMuted,
      effectivePaused,
      insets.bottom,
      handleTogglePause,
      handleActiveLoop,
      handleRemake,
      favoriteIdSet,
      accent.primary,
      handleToggleFavorite,
      t,
    ],
  );

  return (
    <Modal
      visible={props.template !== null}
      transparent={false}
      animationType="fade"
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={handleClose}
      onDismiss={props.onDismiss}
    >
      <View style={styles.webBackdrop}>
        <View style={styles.canvas} onLayout={handleCanvasLayout}>
          {props.template && feed.items.length > 0 ? (
            <>
              <FlatList<HeroTemplateItem>
                ref={listRef}
                key={`template-feed-${effectiveSessionKey}`}
                style={styles.pagerList}
                data={feed.items}
                keyExtractor={(item) => item.id}
                renderItem={renderSlide}
                extraData={{
                  activeIndex: effectiveActiveIndex,
                  pageHeight,
                  muted: effectiveMuted,
                  paused: effectivePaused,
                  active: props.active,
                  closing: effectiveClosing,
                  favoriteTemplateIds: props.favoriteTemplateIds,
                }}
                pagingEnabled
                decelerationRate="fast"
                showsVerticalScrollIndicator={false}
                scrollEnabled={feed.items.length > 1}
                bounces={feed.items.length > 1}
                overScrollMode="never"
                directionalLockEnabled
                scrollsToTop={false}
                removeClippedSubviews={false}
                initialScrollIndex={feed.initialIndex}
                getItemLayout={(_, index) => ({
                  length: pageHeight,
                  offset: pageHeight * index,
                  index,
                })}
                windowSize={3}
                initialNumToRender={1}
                maxToRenderPerBatch={1}
                scrollEventThrottle={32}
                onScrollToIndexFailed={(info) => {
                  listRef.current?.scrollToOffset({
                    offset: info.index * pageHeightRef.current,
                    animated: false,
                  });
                }}
                onScrollBeginDrag={handleScrollBeginDrag}
                onMomentumScrollBegin={handleMomentumScrollBegin}
                onMomentumScrollEnd={handleMomentumScrollEnd}
                onScrollEndDrag={handleScrollEndDrag}
                onScroll={handleScroll}
              />

              <View
                pointerEvents="box-none"
                style={[styles.topBar, { top: Math.max(insets.top + 8, 16) }]}
              >
                <View style={styles.translucentCircleShell}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('viewer.closeTemplatePreview')}
                    onPress={handleClose}
                    style={({ pressed }) => [styles.glassCircleBtn, pressed && styles.pressed]}
                  >
                    <X size={20} color={COLORS.textPrimary} />
                  </Pressable>
                </View>

                <View style={styles.topRightGroup}>
                  {activeHasRemoteVideo ? (
                    <View style={styles.translucentCircleShell}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={effectiveMuted ? t('viewer.enableAudio') : t('viewer.mute')}
                        onPress={handleToggleMute}
                        style={({ pressed }) => [styles.glassCircleBtn, pressed && styles.pressed]}
                      >
                        {effectiveMuted ? (
                          <VolumeX size={19} color={COLORS.textPrimary} />
                        ) : (
                          <Volume2 size={19} color={COLORS.textPrimary} />
                        )}
                      </Pressable>
                    </View>
                  ) : null}

                  {activeTemplate ? (
                    <View style={styles.translucentCircleShell}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('common.moreActions')}
                        accessibilityState={{ expanded: menuOpen }}
                        onPress={() => setMenuOpenForId((prev) => (prev === currentId ? null : currentId))}
                        style={({ pressed }) => [styles.glassCircleBtn, pressed && styles.pressed]}
                      >
                        <MoreHorizontal size={20} color={COLORS.textPrimary} />
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              </View>

              {menuOpen && activeTemplate ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('common.closeMenu')}
                    onPress={() => setMenuOpenForId(null)}
                    style={styles.menuBackdrop}
                  />
                  <View
                    style={[
                      styles.actionMenu,
                      { top: Math.max(insets.top + 8, 16) + TOUCH_TARGET_MIN + 8 },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="menuitem"
                      accessibilityLabel={t('viewer.shareTemplate')}
                      onPress={handleOpenShare}
                      style={({ pressed }) => [styles.actionMenuItem, pressed && styles.pressed]}
                    >
                      <Share2 size={16} color={COLORS.textPrimary} strokeWidth={1.9} />
                      <Text style={styles.actionMenuText}>{t('common.share')}</Text>
                    </Pressable>
                    {props.onDislikeTemplate ? (
                      <>
                        <View style={styles.actionMenuDivider} />
                        <Pressable
                          accessibilityRole="menuitem"
                          accessibilityLabel={t('viewer.dislikeTemplate')}
                          onPress={handleDislikeCurrent}
                          style={({ pressed }) => [styles.actionMenuItem, pressed && styles.pressed]}
                        >
                          <EyeOff size={16} color={COLORS.textPrimary} strokeWidth={1.9} />
                          <Text style={styles.actionMenuText}>{t('viewer.dislikeTemplate')}</Text>
                        </Pressable>
                      </>
                    ) : null}
                    {enableContentReport ? (
                      <>
                        <View style={styles.actionMenuDivider} />
                        <Pressable
                          accessibilityRole="menuitem"
                          accessibilityLabel={t('report.title')}
                          onPress={handleOpenReport}
                          style={({ pressed }) => [styles.actionMenuItem, pressed && styles.pressed]}
                        >
                          <Flag size={16} color={COLORS.textPrimary} strokeWidth={1.9} />
                          <Text style={styles.actionMenuText}>{t('report.title')}</Text>
                        </Pressable>
                      </>
                    ) : null}
                  </View>
                </>
              ) : null}

              <TemplateShareSheet
                visible={shareSheetOpen}
                template={activeTemplate}
                onClose={() => setShareSheetForId(null)}
                onShareComplete={props.onShareTemplate}
              />

              {enableContentReport ? (
                <ContentReportSheet
                  visible={reportSheetOpen}
                  targetType="template"
                  targetId={activeTemplate?.id ?? null}
                  onClose={() => setReportSheetForId(null)}
                />
              ) : null}

              <ToastHost inModal bottomOffset={Math.max(insets.bottom + 14, 24) + 124} />
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? COLORS.backdropFullWeb : COLORS.pureBlack,
    alignItems: 'center',
  },
  canvas: {
    flex: 1,
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 430 : undefined,
    backgroundColor: COLORS.bgApp,
    overflow: 'hidden',
  },
  pagerList: {
    flex: 1,
  },
  slide: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: COLORS.bgApp,
  },
  ambientBackdrop: {
    position: 'absolute',
    top: -BACKDROP_OVERSCAN,
    right: -BACKDROP_OVERSCAN,
    bottom: -BACKDROP_OVERSCAN,
    left: -BACKDROP_OVERSCAN,
  },
  centerOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingPill: {
    width: 48,
    height: 48,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mediaDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mediaOverlayDim,
  },
  errorChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  pausedBadge: {
    width: 64,
    height: 64,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pausedIconOffset: {
    marginLeft: 2,
  },
  topBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  translucentCircleShell: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.floatingChrome,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.glassBorder,
  },
  glassCircleBtn: {
    flex: 1,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 18,
  },
  actionMenu: {
    position: 'absolute',
    right: 16,
    zIndex: 20,
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    overflow: 'hidden',
  },
  actionMenuItem: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionMenuDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.borderLight,
    marginHorizontal: 14,
  },
  actionMenuText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  bottomOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    paddingTop: 48,
    paddingHorizontal: 16,
  },
  bottomContent: {
    gap: 12,
  },
  bottomActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  remakeCta: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 23,
    color: COLORS.textPrimary,
    textShadowColor: COLORS.textShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
