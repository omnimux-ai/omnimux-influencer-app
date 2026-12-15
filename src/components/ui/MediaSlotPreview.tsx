import { Image, type ImageSource } from 'expo-image';
import type { VideoThumbnail } from 'expo-video';
import { Film, Image as ImageIcon } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import {
  NativeThumbnailExtractor,
  cacheThumbnail,
  thumbnailCache,
} from '@/components/ui/VideoCardPreview';
import { resolveMediaSlotSource } from '@/domain/influencer/remake-recipe';
import { COLORS } from '@/theme/tokens';

export interface MediaSlotPreviewProps {
  imageSource?: string | number | null;
  videoUri?: string | null;
  fallbackImageSource?: string | number | null;
  emptyKind?: 'image' | 'video';
  accessibilityLabel?: string;
}

/**
 * Renders media inside a fixed-aspect slot without black bars:
 * an ambient blurred backdrop fills the container while the foreground
 * keeps `contentFit="contain"` for full uncropped framing, plus async
 * native video first-frame extraction and non-blocking loading feedback.
 */
export function MediaSlotPreview(props: MediaSlotPreviewProps) {
  const [failedImageKey, setFailedImageKey] = useState<string | null>(null);
  const [failedVideoKey, setFailedVideoKey] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [thumbEntry, setThumbEntry] = useState<{
    uri: string;
    thumb: VideoThumbnail;
  } | null>(null);

  const probe = resolveMediaSlotSource({
    imageSource: props.imageSource,
    videoUri: props.videoUri,
    fallbackImageSource: props.fallbackImageSource,
  });

  const resolved = resolveMediaSlotSource({
    imageSource: props.imageSource,
    imageFailed: probe.kind === 'image' && failedImageKey === probe.key,
    videoUri: props.videoUri,
    videoThumbFailed:
      (probe.kind === 'video_thumbnail' && failedVideoKey === probe.key) ||
      (Platform.OS === 'web' && !thumbnailCache.has(props.videoUri?.trim() ?? '')),
    fallbackImageSource: props.fallbackImageSource,
  });

  const handleExtracted = useCallback((targetUri: string, thumb: VideoThumbnail) => {
    cacheThumbnail(targetUri, thumb);
    setThumbEntry({ uri: targetUri, thumb });
  }, []);

  const handleVideoFailed = useCallback((targetUri: string) => {
    setFailedVideoKey(`vid:${targetUri}`);
  }, []);

  if (resolved.kind === 'empty') {
    const Icon = props.emptyKind === 'video' ? Film : ImageIcon;
    return (
      <View style={styles.root}>
        <Icon size={22} color={COLORS.textMuted} />
      </View>
    );
  }

  let renderSource: ImageSource | VideoThumbnail | number | null = null;
  let isLoading = false;

  if (resolved.kind === 'video_thumbnail') {
    const cachedThumb =
      (thumbEntry?.uri === resolved.uri ? thumbEntry.thumb : null) ??
      thumbnailCache.get(resolved.uri) ??
      null;

    if (!cachedThumb) {
      return (
        <View style={styles.root}>
          <NativeThumbnailExtractor
            uri={resolved.uri}
            onExtracted={handleExtracted}
            onFailed={handleVideoFailed}
          />
          <ActivityIndicator size="small" color={COLORS.textSecondary} />
        </View>
      );
    }
    renderSource = cachedThumb;
  } else {
    renderSource = typeof resolved.source === 'string' ? { uri: resolved.source } : resolved.source;
    isLoading = resolved.isRemote && loadedKey !== resolved.key;
  }

  return (
    <View style={styles.root}>
      <Image
        source={renderSource}
        accessibilityLabel=""
        recyclingKey={`bg:${resolved.key}`}
        style={styles.backdropImage}
        contentFit="cover"
        contentPosition="center"
        blurRadius={32}
        cachePolicy="memory-disk"
        transition={{ duration: 180, effect: 'cross-dissolve' }}
      />
      <View pointerEvents="none" style={styles.backdropScrim} />
      <Image
        source={renderSource}
        accessibilityLabel={props.accessibilityLabel ?? ''}
        recyclingKey={`fg:${resolved.key}`}
        style={styles.foregroundImage}
        contentFit="contain"
        contentPosition="center"
        cachePolicy="memory-disk"
        priority="high"
        transition={{ duration: 180, effect: 'cross-dissolve' }}
        onLoad={() => setLoadedKey(resolved.key)}
        onError={() => {
          if (resolved.kind === 'image') {
            setFailedImageKey(resolved.key);
          }
        }}
      />
      {isLoading ? (
        <View pointerEvents="none" style={styles.loadingOverlay}>
          <ActivityIndicator size="small" color={COLORS.textSecondary} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdropImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.14 }],
  },
  backdropScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(9, 9, 11, 0.22)',
  },
  foregroundImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
