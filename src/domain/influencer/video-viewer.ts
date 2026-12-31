import type { NetworkPrefetchMode } from './image-prefetch-policy';

export const VIDEO_VIEWER_DEFAULT_ASPECT_RATIO = 9 / 16;
export const VIDEO_VIEWER_SCRUB_SEEK_THROTTLE_MS = 70;
export const VIDEO_VIEWER_A11Y_STEP_SECONDS = 5;
export const VIDEO_VIEWER_TIME_UPDATE_INTERVAL_SEC = 0.1;

export type VideoPlayerBufferPhase = 'prebuffer' | 'fast_start' | 'steady';

export interface ResolvedVideoBufferOptions {
  preferredForwardBufferDuration: number;
  maxBufferBytes: number;
  waitsToMinimizeStalling: boolean;
  minBufferForPlayback: number;
}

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

/**
 * Resolves phase-tuned `expo-video` buffer options so foreground playback
 * prioritizes fast first-frame start before ramping to a steadier forward buffer,
 * while background/adjacent prebuffering stays bounded on cellular connections.
 */
export function resolveTaskVideoBufferOptions(params: {
  isLocalFile?: boolean;
  phase: VideoPlayerBufferPhase;
  networkMode?: NetworkPrefetchMode;
}): ResolvedVideoBufferOptions {
  if (params.phase === 'fast_start') {
    return {
      preferredForwardBufferDuration: 1.5,
      maxBufferBytes: 12 * 1024 * 1024,
      waitsToMinimizeStalling: false,
      minBufferForPlayback: 1,
    };
  }
  if (params.phase === 'steady') {
    return {
      preferredForwardBufferDuration: 4,
      maxBufferBytes: 12 * 1024 * 1024,
      waitsToMinimizeStalling: false,
      minBufferForPlayback: 1.5,
    };
  }
  if (params.networkMode === 'cellular' && !params.isLocalFile) {
    return {
      preferredForwardBufferDuration: 1.5,
      maxBufferBytes: 2 * 1024 * 1024,
      waitsToMinimizeStalling: false,
      minBufferForPlayback: 0.75,
    };
  }
  return {
    preferredForwardBufferDuration: 2,
    maxBufferBytes: 4 * 1024 * 1024,
    waitsToMinimizeStalling: false,
    minBufferForPlayback: 1,
  };
}

/**
 * Computes a stable React key for `FullscreenVideoViewerStage`.
 * - Gallery mode returns `'gallery'` so horizontal swipes promote adjacent players in place.
 * - Single-item mode keys on `mediaKey` alone so background cache upgrades (`https://` -> `file://`)
 *   never unmount or restart an actively playing video.
 */
export function resolveVideoViewerStageKey(params: {
  mediaKey?: string | null;
  uri?: string | null;
  isGallery?: boolean;
}): string {
  if (params.isGallery) {
    return 'gallery';
  }
  const cleanMediaKey = typeof params.mediaKey === 'string' ? params.mediaKey.trim() : '';
  if (cleanMediaKey) {
    return cleanMediaKey;
  }
  const cleanUri = typeof params.uri === 'string' ? params.uri.trim() : '';
  return cleanUri || 'none';
}

/**
 * Determines whether an adjacent slide (`relativeOffset` of `-1` or `+1`) should mount
 * a paused prebuffer player while the active video plays.
 */
export function shouldPrebufferAdjacentVideoSlide(params: {
  relativeOffset: number;
  isLocalFile: boolean;
  networkMode: NetworkPrefetchMode;
  isWeb?: boolean;
}): boolean {
  if (params.relativeOffset === 0 || Math.abs(params.relativeOffset) > 1) {
    return false;
  }
  if (params.isWeb) {
    return false;
  }
  if (params.isLocalFile) {
    return true;
  }
  if (params.networkMode === 'offline') {
    return false;
  }
  if (params.networkMode === 'cellular') {
    return params.relativeOffset === 1;
  }
  return true;
}
