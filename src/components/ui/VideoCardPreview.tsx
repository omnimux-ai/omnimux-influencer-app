import { VideoView, useVideoPlayer, type VideoSource, type VideoThumbnail } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { AmbientMediaImage, FULL_BLEED_VIDEO_STYLE } from '@/components/ui/AmbientMediaImage';
import { useVideoNaturalSize } from '@/components/ui/useVideoNaturalSize';
import { getApiBaseUrl } from '@/config/env';
import { isDirectHttpMediaUrl, shouldAttachGatewayAuth } from '@/domain/influencer/media-save';

interface VideoCardPreviewProps {
  uri: string;
  fallbackUri?: string | null;
  cacheKey?: string | null;
  authToken?: string | null;
  mode: 'autoplay' | 'thumbnail';
  active: boolean;
  contentFit?: 'cover' | 'contain';
  onMediaDimensions?: (width: number, height: number) => void;
  onCacheInvalidated?: () => void;
}

const MAX_THUMBNAIL_CACHE = 48;

export const thumbnailCache = new Map<string, VideoThumbnail>();

export function buildVideoCardSource(uri: string, authToken?: string | null): VideoSource {
  if (
    Platform.OS !== 'web' &&
    authToken &&
    isDirectHttpMediaUrl(uri) &&
    shouldAttachGatewayAuth(uri, getApiBaseUrl())
  ) {
    return {
      uri,
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    };
  }
  return uri;
}

export function cacheThumbnail(uri: string, thumb: VideoThumbnail) {
  if (thumbnailCache.has(uri)) {
    thumbnailCache.delete(uri);
  } else if (thumbnailCache.size >= MAX_THUMBNAIL_CACHE) {
    const oldestKey = thumbnailCache.keys().next().value;
    if (oldestKey !== undefined) {
      thumbnailCache.delete(oldestKey);
    }
  }
  thumbnailCache.set(uri, thumb);
}

function PlayerVideoSurface({
  uri,
  fallbackUri,
  authToken,
  active,
  loop,
  contentFit = 'cover',
  onMediaDimensions,
  onCacheInvalidated,
}: {
  uri: string;
  fallbackUri?: string | null;
  authToken?: string | null;
  active: boolean;
  loop: boolean;
  contentFit?: 'cover' | 'contain';
  onMediaDimensions?: (width: number, height: number) => void;
  onCacheInvalidated?: () => void;
}) {
  const [activeUri, setActiveUri] = useState(uri);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [fallbackFromUri, setFallbackFromUri] = useState<string | null>(null);
  const videoViewRef = useRef<VideoView | null>(null);
  const onCacheInvalidatedRef = useRef(onCacheInvalidated);
  useEffect(() => {
    onCacheInvalidatedRef.current = onCacheInvalidated;
  }, [onCacheInvalidated]);

  if (uri !== activeUri && (!active || failedUri === activeUri) && fallbackFromUri !== uri) {
    setActiveUri(uri);
  }

  const videoSource = useMemo(
    () => buildVideoCardSource(activeUri, authToken),
    [activeUri, authToken],
  );

  const player = useVideoPlayer(videoSource, (instance) => {
    instance.loop = loop;
    instance.muted = true;
    if (Platform.OS !== 'web') {
      try {
        instance.audioMixingMode = 'mixWithOthers';
      } catch {
        // Ignore platform differences when setting audio mixing mode.
      }
    }
    if (active) {
      instance.play();
    }
  });

  const handleVideoSize = useCallback(
    (size: { width: number; height: number }) => {
      onMediaDimensions?.(size.width, size.height);
    },
    [onMediaDimensions],
  );

  const { handleFirstFrameRender } = useVideoNaturalSize({
    player,
    uri: activeUri,
    videoViewRef,
    onVideoSize: handleVideoSize,
  });

  useEffect(() => {
    let cancelled = false;
    const sub = player.addListener('statusChange', ({ status }) => {
      if (cancelled) return;
      if (status === 'error') {
        if (
          activeUri.startsWith('file://') &&
          fallbackUri &&
          fallbackUri !== activeUri &&
          fallbackFromUri !== activeUri
        ) {
          setFallbackFromUri(activeUri);
          onCacheInvalidatedRef.current?.();
          setActiveUri(fallbackUri);
          return;
        }
        setFailedUri(activeUri);
      } else if (status === 'readyToPlay') {
        setFailedUri((prev) => (prev === activeUri ? null : prev));
      }
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [player, activeUri, fallbackUri, fallbackFromUri]);

  useEffect(() => {
    try {
      if (active) {
        player.play();
      } else {
        player.pause();
      }
    } catch {
      // Native player may already be released during rapid transitions.
    }
  }, [player, active]);

  if (failedUri === activeUri) {
    return null;
  }

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <VideoView
        ref={videoViewRef}
        player={player}
        style={FULL_BLEED_VIDEO_STYLE}
        contentFit={contentFit}
        nativeControls={false}
        playsInline
        allowsPictureInPicture={false}
        fullscreenOptions={{ enable: false }}
        onFirstFrameRender={handleFirstFrameRender}
      />
    </View>
  );
}

export function NativeThumbnailExtractor({
  uri,
  authToken,
  onExtracted,
  onFailed,
}: {
  uri: string;
  authToken?: string | null;
  onExtracted: (targetUri: string, thumb: VideoThumbnail) => void;
  onFailed: (targetUri: string) => void;
}) {
  const videoSource = useMemo(() => buildVideoCardSource(uri, authToken), [uri, authToken]);
  const player = useVideoPlayer(videoSource, (instance) => {
    instance.muted = true;
    try {
      instance.audioMixingMode = 'mixWithOthers';
    } catch {
      // Ignore platform differences when setting audio mixing mode.
    }
  });

  useEffect(() => {
    let cancelled = false;
    let requested = false;

    const triggerExtract = () => {
      if (cancelled || requested) return;
      requested = true;
      void player
        .generateThumbnailsAsync([0], { maxWidth: 480 })
        .then((thumbs) => {
          if (cancelled) return;
          const first = thumbs[0];
          if (first) {
            onExtracted(uri, first);
          } else {
            onFailed(uri);
          }
        })
        .catch(() => {
          if (!cancelled) {
            onFailed(uri);
          }
        });
    };

    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') {
        triggerExtract();
      } else if (status === 'error') {
        if (!cancelled) onFailed(uri);
      }
    });

    if (player.status === 'readyToPlay') {
      triggerExtract();
    } else if (player.status === 'error') {
      onFailed(uri);
    }

    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [player, uri, onExtracted, onFailed]);

  return null;
}

export function VideoCardPreview(props: VideoCardPreviewProps) {
  const contentFit = props.contentFit ?? 'cover';
  const effectiveCacheKey = props.cacheKey?.trim() || props.uri;
  const [thumbEntry, setThumbEntry] = useState<{
    key: string;
    thumb: VideoThumbnail;
  } | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [fallbackActive, setFallbackActive] = useState<{
    forPrimary: string;
    fallback: string;
  } | null>(null);
  const onMediaDimensionsRef = useRef(props.onMediaDimensions);
  const onCacheInvalidatedRef = useRef(props.onCacheInvalidated);
  useEffect(() => {
    onMediaDimensionsRef.current = props.onMediaDimensions;
  }, [props.onMediaDimensions]);
  useEffect(() => {
    onCacheInvalidatedRef.current = props.onCacheInvalidated;
  }, [props.onCacheInvalidated]);

  const targetUri =
    fallbackActive &&
    fallbackActive.forPrimary === props.uri &&
    props.fallbackUri === fallbackActive.fallback
      ? fallbackActive.fallback
      : props.uri;

  const handleExtracted = useCallback(
    (extractedUri: string, nextThumb: VideoThumbnail) => {
      cacheThumbnail(effectiveCacheKey, nextThumb);
      if (extractedUri !== effectiveCacheKey) {
        cacheThumbnail(extractedUri, nextThumb);
      }
      setThumbEntry({ key: effectiveCacheKey, thumb: nextThumb });
      if (
        typeof nextThumb.width === 'number' &&
        typeof nextThumb.height === 'number' &&
        nextThumb.width > 0 &&
        nextThumb.height > 0
      ) {
        onMediaDimensionsRef.current?.(nextThumb.width, nextThumb.height);
      }
    },
    [effectiveCacheKey],
  );

  const handleFailed = useCallback(
    (failedTargetUri: string) => {
      if (
        failedTargetUri.startsWith('file://') &&
        props.fallbackUri &&
        props.fallbackUri !== failedTargetUri &&
        !(
          fallbackActive?.forPrimary === props.uri &&
          fallbackActive.fallback === props.fallbackUri
        )
      ) {
        onCacheInvalidatedRef.current?.();
        setFallbackActive({ forPrimary: props.uri, fallback: props.fallbackUri });
        return;
      }
      setFailedUri(failedTargetUri);
    },
    [props.uri, props.fallbackUri, fallbackActive],
  );

  const forwardDimensions = useCallback((width: number, height: number) => {
    onMediaDimensionsRef.current?.(width, height);
  }, []);

  if (props.mode === 'autoplay') {
    return (
      <PlayerVideoSurface
        uri={props.uri}
        fallbackUri={props.fallbackUri}
        authToken={props.authToken}
        active={props.active}
        loop
        contentFit={contentFit}
        onMediaDimensions={forwardDimensions}
        onCacheInvalidated={props.onCacheInvalidated}
      />
    );
  }

  const resolvedThumb =
    (thumbEntry?.key === effectiveCacheKey ? thumbEntry.thumb : null) ??
    thumbnailCache.get(effectiveCacheKey) ??
    thumbnailCache.get(props.uri) ??
    null;

  if (resolvedThumb) {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <AmbientMediaImage
          source={resolvedThumb}
          recyclingKey={props.uri}
          fit={contentFit === 'contain' ? 'ambient-contain' : 'cover'}
          contentPosition={contentFit === 'contain' ? 'center' : 'top'}
          blurRadius={12}
          onLoad={(e) => {
            if (e.source?.width && e.source?.height) {
              onMediaDimensionsRef.current?.(e.source.width, e.source.height);
            }
          }}
        />
      </View>
    );
  }

  const thumbFailed = failedUri === targetUri;
  if (Platform.OS !== 'web' && !thumbFailed) {
    return (
      <NativeThumbnailExtractor
        key={targetUri}
        uri={targetUri}
        authToken={props.authToken}
        onExtracted={handleExtracted}
        onFailed={handleFailed}
      />
    );
  }

  return (
    <PlayerVideoSurface
      uri={targetUri}
      fallbackUri={props.fallbackUri}
      authToken={props.authToken}
      active={false}
      loop={false}
      contentFit={contentFit}
      onMediaDimensions={forwardDimensions}
      onCacheInvalidated={props.onCacheInvalidated}
    />
  );
}
