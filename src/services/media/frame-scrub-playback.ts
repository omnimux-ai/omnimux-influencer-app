import type { VideoPlayer } from 'expo-video';
import { clampFrameTimeSec } from '@/domain/influencer/style-extract';
import {
  VIDEO_VIEWER_SCRUB_SEEK_THROTTLE_MS,
  VIDEO_VIEWER_TIME_UPDATE_INTERVAL_SEC,
} from '@/domain/influencer/video-viewer';

// Both clocks read the latest selection when they fire, including a stationary finger's last move.
function throttleLatest(intervalMs: number, run: () => void) {
  let nextAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function fire() {
    timer = undefined;
    nextAt = performance.now() + intervalMs;
    run();
  }
  return {
    schedule() {
      if (timer !== undefined) return;
      const wait = nextAt - performance.now();
      if (wait > 0) timer = setTimeout(fire, Math.ceil(wait));
      else fire();
    },
    reset() {
      clearTimeout(timer);
      timer = undefined;
      nextAt = 0;
    },
  };
}

export function createFrameScrubPlayback(
  initialDuration: number,
  ios: boolean,
  onTime: (timeSec: number) => void,
  onPlaying: (playing: boolean) => void,
) {
  let durationSec = initialDuration;
  let timeSec = clampFrameTimeSec(Math.min(1.2, durationSec * 0.15), durationSec);
  let player: VideoPlayer | null = null;
  let ready = false;
  let scrubbing = false;
  let playRequested = false;
  let lastPreview: number | undefined;

  function seek() {
    if (player && ready) player.currentTime = timeSec;
  }

  function enableScrubbing() {
    if (!ios || !ready || !player) return;
    // iOS remembers its chase target across normal seeks, initially zero. Anchor the
    // chase here so returning to a previous target cannot suppress the first preview.
    player.scrubbingModeOptions = { scrubbingModeEnabled: true };
    seek();
  }

  const previewSeek = throttleLatest(ios ? 1000 / 30 : VIDEO_VIEWER_SCRUB_SEEK_THROTTLE_MS, () => {
    if (timeSec !== lastPreview) seek();
    lastPreview = timeSec;
  });
  const readout = throttleLatest(VIDEO_VIEWER_TIME_UPDATE_INTERVAL_SEC * 1000, () => onTime(timeSec));

  function stop() {
    previewSeek.reset();
    readout.reset();
    playRequested = false;
    lastPreview = undefined;
    const wasScrubbing = scrubbing;
    scrubbing = false;
    if (wasScrubbing && ios && player) player.scrubbingModeOptions = { scrubbingModeEnabled: false };
    // Pause even while buffering, when player.playing can still be false.
    player?.pause();
  }

  function currentSelection() {
    return playRequested && player?.playing
      ? clampFrameTimeSec(player.currentTime, durationSec)
      : timeSec;
  }

  function commit(target = timeSec) {
    stop();
    timeSec = clampFrameTimeSec(target, durationSec);
    seek();
    onPlaying(false);
    onTime(timeSec);
  }

  function pause() {
    if (playRequested || scrubbing) commit(currentSelection());
  }

  return {
    get timeSec() { return timeSec; },
    get durationSec() { return durationSec; },
    get player() { return player; },

    attach(next: VideoPlayer | null) {
      if (next && next === player) return;
      try {
        stop();
      } catch {
        // useVideoPlayer may already have released the native handle during teardown.
      }
      player = next;
      ready = false;
    },
    ready() {
      if (!player || ready) return;
      ready = true;
      seek();
      if (scrubbing) enableScrubbing();
      onTime(timeSec);
    },
    setDuration(duration: number) {
      if (!Number.isFinite(duration) || duration <= 0 || duration === durationSec) return;
      durationSec = duration;
      const clamped = clampFrameTimeSec(timeSec, durationSec);
      if (clamped === timeSec) return;
      timeSec = clamped;
      seek();
      onTime(timeSec);
    },
    syncTime(time: number) {
      if (!playRequested || !Number.isFinite(time)) return;
      timeSec = clampFrameTimeSec(time, durationSec);
      readout.schedule();
    },
    syncPlaying(playing: boolean, status = player?.status) {
      if (!player) return;
      if (playing) {
        if (!playRequested) player.pause();
        return;
      }
      // Buffering preserves play intent. A system pause on a ready player must reset it.
      if (!playRequested || status === 'loading' || status === 'idle') return;
      if (ios && player.playing) return; // A delayed pause event after a new play.
      playRequested = false;
      readout.reset();
      if (status === 'readyToPlay') timeSec = clampFrameTimeSec(player.currentTime, durationSec);
      onPlaying(false);
      onTime(timeSec);
    },
    toggle() {
      if (!player) return;
      if (playRequested || scrubbing) return pause();
      playRequested = true;
      player.play();
      onPlaying(true);
    },
    pause,
    beginScrub() {
      timeSec = currentSelection();
      stop();
      onPlaying(false);
      scrubbing = true;
      enableScrubbing();
    },
    preview(target: number) {
      if (!scrubbing) return;
      timeSec = clampFrameTimeSec(target, durationSec);
      previewSeek.schedule();
      readout.schedule();
    },
    commit,
    step(deltaSec: number) {
      commit(currentSelection() + deltaSec);
    },
    captureTime() {
      pause();
      return timeSec;
    },
  };
}
