export const WORK_VIDEO_PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2] as const;
export type WorkVideoPlaybackRate = (typeof WORK_VIDEO_PLAYBACK_RATES)[number];

export const WORK_VIDEO_DEFAULT_RATE: WorkVideoPlaybackRate = 1;
export const WORK_VIDEO_HOLD_RATE: WorkVideoPlaybackRate = 2;
export const WORK_VIDEO_HOLD_MS = 365;

export function resolveWorkVideoHold(x: number, width: number): 'speed' | 'more' | null {
  if (!Number.isFinite(x) || !Number.isFinite(width) || width <= 0 || x < 0 || x > width) return null;
  const fraction = x / width;
  return fraction < 0.24 || fraction > 0.76 ? 'speed' : 'more';
}

export type VideoPlaybackIntent = 'preserve' | 'play' | 'pause';

interface VideoRateTarget {
  readonly playing: boolean;
  playbackRate: number;
  play: () => void;
  pause: () => void;
}

export function applyVideoPlaybackIntent(
  player: VideoRateTarget,
  preferredRate: number | null,
  intent: VideoPlaybackIntent,
  canPlay = true,
): void {
  if (intent === 'pause') {
    player.pause();
    return;
  }
  if (!canPlay || (intent === 'preserve' && !player.playing)) return;
  // Expo sets AVPlayer.rate directly on iOS. A nonzero write can start playback.
  if (preferredRate !== null && player.playbackRate !== preferredRate) {
    player.playbackRate = preferredRate;
  }
  if (intent === 'play') player.play();
}
