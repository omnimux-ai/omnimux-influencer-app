import { VideoView, useVideoPlayer, type VideoThumbnail } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { AmbientMediaImage, FULL_BLEED_VIDEO_STYLE } from '@/components/ui/AmbientMediaImage';
import { useVideoNaturalSize } from '@/components/ui/useVideoNaturalSize';

interface VideoCardPreviewProps {
  uri: string;
  mode: 'autoplay' | 'thumbnail';
  active: boolean;
  contentFit?: 'cover' | 'contain';
  onMediaDimensions?: (width: number, height: number) => void;
}

const MAX_THUMBNAIL_CACHE = 24;

export const thumbnailCache = new Map<string, VideoThumbnail>();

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
  active,
  loop,
  contentFit = 'cover',
  onMediaDimensions,
}: {
  uri: string;
  active: boolean;
  loop: boolean;
  contentFit?: 'cover' | 'contain';
  onMediaDimensions?: (width: number, height: number) => void;
}) {
  const [activeUri, setActiveUri] = useState(uri);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const videoViewRef = useRef<VideoView | null>(null);

  if (uri !== activeUri && (!active || failedUri === activeUri)) {
    setActiveUri(uri);
  }

  const player = useVideoPlayer(activeUri, (instance) => {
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
        setFailedUri(activeUri);
      } else if (status === 'readyToPlay') {
        setFailedUri((prev) => (prev === activeUri ? null : prev));
      }
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [player, activeUri]);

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
  onExtracted,
  onFailed,
}: {
  uri: string;
  onExtracted: (targetUri: string, thumb: VideoThumbnail) => void;
  onFailed: (targetUri: string) => void;
}) {
  const player = useVideoPlayer(uri, (instance) => {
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
  const [thumbEntry, setThumbEntry] = useState<{
    uri: string;
    thumb: VideoThumbnail;
  } | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const onMediaDimensionsRef = useRef(props.onMediaDimensions);
  useEffect(() => {
    onMediaDimensionsRef.current = props.onMediaDimensions;
  }, [props.onMediaDimensions]);

  const handleExtracted = useCallback(
    (targetUri: string, nextThumb: VideoThumbnail) => {
      cacheThumbnail(targetUri, nextThumb);
      setThumbEntry({ uri: targetUri, thumb: nextThumb });
      if (
        typeof nextThumb.width === 'number' &&
        typeof nextThumb.height === 'number' &&
        nextThumb.width > 0 &&
        nextThumb.height > 0
      ) {
        onMediaDimensionsRef.current?.(nextThumb.width, nextThumb.height);
      }
    },
    [],
  );

  const handleFailed = useCallback((targetUri: string) => {
    setFailedUri(targetUri);
  }, []);

  const forwardDimensions = useCallback((width: number, height: number) => {
    onMediaDimensionsRef.current?.(width, height);
  }, []);

  if (props.mode === 'autoplay') {
    return (
      <PlayerVideoSurface
        uri={props.uri}
        active={props.active}
        loop
        contentFit={contentFit}
        onMediaDimensions={forwardDimensions}
      />
    );
  }

  const resolvedThumb =
    (thumbEntry?.uri === props.uri ? thumbEntry.thumb : null) ??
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

  const thumbFailed = failedUri === props.uri;
  if (Platform.OS !== 'web' && !thumbFailed) {
    return (
      <NativeThumbnailExtractor
        uri={props.uri}
        onExtracted={handleExtracted}
        onFailed={handleFailed}
      />
    );
  }

  return (
    <PlayerVideoSurface
      uri={props.uri}
      active={false}
      loop={false}
      contentFit={contentFit}
      onMediaDimensions={forwardDimensions}
    />
  );
}
