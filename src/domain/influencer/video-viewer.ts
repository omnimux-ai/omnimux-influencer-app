export const VIDEO_VIEWER_DEFAULT_ASPECT_RATIO = 9 / 16;
export const VIDEO_VIEWER_SCRUB_SEEK_THROTTLE_MS = 70;
export const VIDEO_VIEWER_A11Y_STEP_SECONDS = 5;
export const VIDEO_VIEWER_TIME_UPDATE_INTERVAL_SEC = 0.1;

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Formats video playback time into `m:ss` (under 1 hour) or `h:mm:ss` (`>= 1` hour).
 * Negative or non-finite values clamp cleanly to `0:00`.
 */
export function formatVideoPlaybackTime(seconds: number): string {
  const safeSeconds =
    typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
      ? Math.floor(seconds)
      : 0;
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const secs = safeSeconds % 60;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad2(minutes)}:${pad2(secs)}`;
  }
  return `${minutes}:${pad2(secs)}`;
}

/**
 * Resolves the effective video duration in seconds, preferring positive finite
 * player metadata over task fallback metadata.
 */
export function resolveVideoDurationSeconds(
  playerDuration?: number | null,
  fallbackDuration?: number | null,
): number {
  if (isPositiveFinite(playerDuration)) {
    return playerDuration;
  }
  if (isPositiveFinite(fallbackDuration)) {
    return fallbackDuration;
  }
  return 0;
}

/**
 * Computes normalized playback progress in `[0, 1]`, returning `0` when duration is unavailable.
 */
export function resolveVideoProgressRatio(currentTime: number, duration: number): number {
  if (!isPositiveFinite(duration)) {
    return 0;
  }
  const safeCurrent =
    typeof currentTime === 'number' && Number.isFinite(currentTime) && currentTime > 0
      ? currentTime
      : 0;
  return clamp(safeCurrent / duration, 0, 1);
}

/**
 * Maps a horizontal scrubber touch coordinate inside `trackWidth` to clamped video seconds.
 */
export function resolveScrubTimeFromPosition(params: {
  x: number;
  trackWidth: number;
  duration: number;
}): number {
  if (!isPositiveFinite(params.trackWidth) || !isPositiveFinite(params.duration)) {
    return 0;
  }
  const safeX = typeof params.x === 'number' && Number.isFinite(params.x) ? params.x : 0;
  const ratio = clamp(safeX / params.trackWidth, 0, 1);
  return ratio * params.duration;
}

/**
 * Steps current playback position by `deltaSeconds`, clamped strictly within `[0, duration]`.
 */
export function stepVideoPlaybackTime(params: {
  currentTime: number;
  duration: number;
  deltaSeconds: number;
}): number {
  if (!isPositiveFinite(params.duration)) {
    return 0;
  }
  const safeCurrent =
    typeof params.currentTime === 'number' && Number.isFinite(params.currentTime)
      ? clamp(params.currentTime, 0, params.duration)
      : 0;
  const safeDelta =
    typeof params.deltaSeconds === 'number' && Number.isFinite(params.deltaSeconds)
      ? params.deltaSeconds
      : 0;
  return clamp(safeCurrent + safeDelta, 0, params.duration);
}

/**
 * Returns true when an interactive scrub seek should be throttled inside `minIntervalMs`.
 */
export function shouldThrottleScrubSeek(
  lastSeekAtMs: number,
  nowMs: number,
  minIntervalMs: number = VIDEO_VIEWER_SCRUB_SEEK_THROTTLE_MS,
): boolean {
  if (!Number.isFinite(lastSeekAtMs) || !Number.isFinite(nowMs)) {
    return false;
  }
  const interval = Number.isFinite(minIntervalMs)
    ? Math.max(0, minIntervalMs)
    : VIDEO_VIEWER_SCRUB_SEEK_THROTTLE_MS;
  return nowMs - lastSeekAtMs < interval;
}

/**
 * Resolves the aspect ratio for the fullscreen video stage, prioritizing measured
 * video track dimensions before falling back to card metadata and `9 / 16`.
 */
export function resolveVideoStageAspectRatio(params: {
  measuredVideoRatio?: number | null;
  fallbackRatio?: number | null;
}): number {
  if (isPositiveFinite(params.measuredVideoRatio)) {
    return params.measuredVideoRatio;
  }
  if (isPositiveFinite(params.fallbackRatio)) {
    return params.fallbackRatio;
  }
  return VIDEO_VIEWER_DEFAULT_ASPECT_RATIO;
}
