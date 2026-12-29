import type { ImageSource } from 'expo-image';
import type { CachedThumbnailMedia } from '@/services/media/video-thumbnail-service';
import { Film, Image as ImageIcon } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import {
  NativeThumbnailExtractor,
  cacheThumbnail,
  thumbnailCache,
} from '@/components/ui/VideoCardPreview';
import { resolveMediaSlotSource } from '@/domain/influencer/remake-recipe';
import type { IdentityStorageScope } from '@/domain/influencer/identity-scope';
import { COLORS } from '@/theme/tokens';

export interface MediaSlotPreviewProps {
  imageSource?: string | number | null;
  videoUri?: string | null;
  cacheKey?: string | null;
  authToken?: string | null;
  scope?: IdentityStorageScope | null;
  fallbackImageSource?: string | number | null;
  emptyKind?: 'image' | 'video';
  accessibilityLabel?: string;
}

/**
 * Renders media inside a fixed-aspect slot without black bars:
 * delegates to `AmbientMediaImage` (`ambient-contain`) for uncropped framing
 * over an overscanned blurred backdrop, plus async native video first-frame
 * extraction and non-blocking loading feedback.
 */
export function MediaSlotPreview(props: MediaSlotPreviewProps) {
  const [failedImageKey, setFailedImageKey] = useState<string | null>(null);
  const [failedVideoKey, setFailedVideoKey] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [thumbEntry, setThumbEntry] = useState<{
    key: string;
    thumb: CachedThumbnailMedia;
  } | null>(null);

  const probe = resolveMediaSlotSource({
    imageSource: props.imageSource,
    videoUri: props.videoUri,
    fallbackImageSource: props.fallbackImageSource,
  });

  const rawVideoUri = props.videoUri?.trim() ?? '';
  const probeThumbKey = props.cacheKey?.trim() || rawVideoUri;

  const resolved = resolveMediaSlotSource({
    imageSource: props.imageSource,
    imageFailed: probe.kind === 'image' && failedImageKey === probe.key,
    videoUri: props.videoUri,
    videoThumbFailed:
      (probe.kind === 'video_thumbnail' && failedVideoKey === probe.key) ||
      (Platform.OS === 'web' &&
        !thumbnailCache.has(probeThumbKey) &&
        !thumbnailCache.has(rawVideoUri)),
    fallbackImageSource: props.fallbackImageSource,
  });

  const effectiveThumbKey =
    resolved.kind === 'video_thumbnail'
      ? props.cacheKey?.trim() || resolved.uri
      : '';

  const handleExtracted = useCallback(
    (
      targetUri: string,
      thumb: CachedThumbnailMedia,
      dimensions?: { width?: number; height?: number },
    ) => {
      const storeKey = props.cacheKey?.trim() || targetUri;
      cacheThumbnail(storeKey, thumb, dimensions);
      if (targetUri !== storeKey) {
        cacheThumbnail(targetUri, thumb, dimensions);
      }
      setThumbEntry({ key: storeKey, thumb });
    },
    [props.cacheKey],
  );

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

  let renderSource: ImageSource | CachedThumbnailMedia | number | null = null;
  let isLoading = false;

  if (resolved.kind === 'video_thumbnail') {
    const cachedThumb =
      (thumbEntry?.key === effectiveThumbKey ? thumbEntry.thumb : null) ??
      thumbnailCache.get(effectiveThumbKey) ??
      thumbnailCache.get(resolved.uri) ??
      null;

    if (!cachedThumb) {
      return (
        <View style={styles.root}>
          <NativeThumbnailExtractor
            uri={resolved.uri}
            cacheKey={effectiveThumbKey}
            authToken={props.authToken}
            scope={props.scope}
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
      <AmbientMediaImage
        source={renderSource}
        fit="ambient-contain"
        blurRadius={14}
        loadingPlaceholder="none"
        accessibilityLabel={props.accessibilityLabel ?? ''}
        recyclingKey={
          resolved.kind === 'video_thumbnail' && effectiveThumbKey
            ? effectiveThumbKey
            : resolved.key
        }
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
