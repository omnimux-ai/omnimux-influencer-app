import { Image } from 'expo-image';
import { VideoView, useVideoPlayer, type VideoContentFit } from 'expo-video';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { FULL_BLEED_VIDEO_STYLE, type AmbientMediaSource } from '@/components/ui/AmbientMediaImage';
import { useVideoNaturalSize } from '@/components/ui/useVideoNaturalSize';
import { resolveAmbientOverscan } from '@/domain/influencer/media-framing';

interface TaskVideoPlayerProps {
  uri: string;
  posterSource?: AmbientMediaSource | null;
  contentFit?: VideoContentFit;
  onVideoSize?: (size: { width: number; height: number }) => void;
}

const BACKDROP_BLUR = 18;
const BACKDROP_OVERSCAN = resolveAmbientOverscan(BACKDROP_BLUR);

export function TaskVideoPlayer(props: TaskVideoPlayerProps) {
  const { uri, posterSource, contentFit = 'contain', onVideoSize } = props;
  const videoViewRef = useRef<VideoView | null>(null);

  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.play();
  });

  const { handleFirstFrameRender } = useVideoNaturalSize({
    player,
    uri,
    videoViewRef,
    onVideoSize,
  });

  return (
    <View style={styles.root}>
      {posterSource ? (
        <Image
          source={posterSource}
          accessibilityLabel=""
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={styles.backdrop}
          contentFit="cover"
          contentPosition="center"
          blurRadius={BACKDROP_BLUR}
          cachePolicy="memory-disk"
        />
      ) : null}
      <VideoView
        ref={videoViewRef}
        player={player}
        style={FULL_BLEED_VIDEO_STYLE}
        contentFit={contentFit}
        nativeControls
        playsInline
        onFirstFrameRender={handleFirstFrameRender}
      />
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
  },
  backdrop: {
    position: 'absolute',
    top: -BACKDROP_OVERSCAN,
    right: -BACKDROP_OVERSCAN,
    bottom: -BACKDROP_OVERSCAN,
    left: -BACKDROP_OVERSCAN,
  },
});
