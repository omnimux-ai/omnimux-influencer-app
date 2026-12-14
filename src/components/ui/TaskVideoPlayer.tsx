import { VideoView, useVideoPlayer } from 'expo-video';
import { StyleSheet } from 'react-native';

interface TaskVideoPlayerProps {
  uri: string;
}

export function TaskVideoPlayer(props: TaskVideoPlayerProps) {
  const player = useVideoPlayer(props.uri, (instance) => {
    instance.loop = true;
    instance.play();
  });

  return (
    <VideoView
      player={player}
      style={styles.player}
      contentFit="contain"
      nativeControls
      playsInline
    />
  );
}

const styles = StyleSheet.create({
  player: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
});
