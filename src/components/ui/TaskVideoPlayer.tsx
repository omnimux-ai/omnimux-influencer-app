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
      style={StyleSheet.absoluteFill}
      contentFit="contain"
      nativeControls
    />
  );
}
