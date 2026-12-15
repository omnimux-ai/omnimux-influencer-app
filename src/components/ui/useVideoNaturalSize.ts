import type { VideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { Platform } from 'react-native';
import { resolveVideoTrackDimensions } from '@/domain/influencer/media-framing';

interface WebHtmlVideoLike {
  videoWidth?: number;
  videoHeight?: number;
  addEventListener?: (event: string, listener: () => void) => void;
  removeEventListener?: (event: string, listener: () => void) => void;
}

interface WebVideoRefShape {
  nativeRef?: {
    current?: WebHtmlVideoLike | null;
  };
}

/**
 * Observes a playing video's natural dimensions across iOS, Android, and Web (H5).
 * - Native: inspects `player.videoTrack?.size` and `player.availableVideoTracks`
 *   on mount and on first-frame render, plus listens to `videoTrackChange` / `sourceLoad`.
 * - Web (H5): inspects the underlying HTMLVideoElement immediately (catching cached videos
 *   where `loadstart` fired before mount) and subscribes to `loadedmetadata`, `loadeddata`,
 *   and `resize` events directly.
 */
export function useVideoNaturalSize(params: {
  player: VideoPlayer;
  uri: string;
  videoViewRef: RefObject<VideoView | null>;
  onVideoSize?: (size: { width: number; height: number }) => void;
}) {
  const { player, uri, videoViewRef, onVideoSize } = params;
  const onVideoSizeRef = useRef(onVideoSize);

  useEffect(() => {
    onVideoSizeRef.current = onVideoSize;
  }, [onVideoSize]);

  const reportSize = useCallback((width?: number, height?: number) => {
    if (
      typeof width === 'number' &&
      typeof height === 'number' &&
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width > 0 &&
      height > 0
    ) {
      onVideoSizeRef.current?.({ width, height });
    }
  }, []);

  const readNativePlayerSize = useCallback(() => {
    try {
      const size = resolveVideoTrackDimensions(player);
      if (size) {
        reportSize(size.width, size.height);
      }
    } catch {
      // Native player may already be released during rapid modal transitions.
    }
  }, [player, reportSize]);

  const readWebVideoElementSize = useCallback(() => {
    const webVideo = (videoViewRef.current as unknown as WebVideoRefShape | null)?.nativeRef
      ?.current;
    reportSize(webVideo?.videoWidth, webVideo?.videoHeight);
    return webVideo ?? null;
  }, [reportSize, videoViewRef]);

  const handleFirstFrameRender = useCallback(() => {
    if (Platform.OS === 'web') {
      readWebVideoElementSize();
      return;
    }
    readNativePlayerSize();
  }, [readNativePlayerSize, readWebVideoElementSize]);

  useEffect(() => {
    let trackSub: { remove: () => void } | null = null;
    let loadSub: { remove: () => void } | null = null;

    readNativePlayerSize();
    try {
      trackSub = player.addListener('videoTrackChange', ({ videoTrack }) => {
        reportSize(videoTrack?.size?.width, videoTrack?.size?.height);
      });
      loadSub = player.addListener('sourceLoad', ({ availableVideoTracks }) => {
        const size = resolveVideoTrackDimensions({ availableVideoTracks });
        if (size) {
          reportSize(size.width, size.height);
        }
      });
    } catch {
      // Native player may already be released during rapid modal transitions.
    }

    if (Platform.OS !== 'web') {
      return () => {
        try {
          trackSub?.remove();
          loadSub?.remove();
        } catch {
          // Ignore cleanup errors on released native player.
        }
      };
    }

    const webVideo = readWebVideoElementSize();
    const handleMeta = () => {
      readWebVideoElementSize();
    };
    webVideo?.addEventListener?.('loadedmetadata', handleMeta);
    webVideo?.addEventListener?.('loadeddata', handleMeta);
    webVideo?.addEventListener?.('resize', handleMeta);

    return () => {
      try {
        trackSub?.remove();
        loadSub?.remove();
      } catch {
        // Ignore cleanup errors on released player.
      }
      webVideo?.removeEventListener?.('loadedmetadata', handleMeta);
      webVideo?.removeEventListener?.('loadeddata', handleMeta);
      webVideo?.removeEventListener?.('resize', handleMeta);
    };
  }, [player, uri, reportSize, readNativePlayerSize, readWebVideoElementSize]);

  return {
    handleFirstFrameRender,
  };
}
