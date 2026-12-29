export type MediaFitMode = 'cover' | 'contain';

export interface MediaSize {
  width: number;
  height: number;
}

const DEFAULT_FALLBACK_RATIO = 3 / 4;
const DEFAULT_MIN_BOX_RATIO = 0.5625;
const DEFAULT_MAX_BOX_RATIO = 1.9;
const DEFAULT_MAX_HORIZONTAL_COVER_RATIO = 1.12;
const DEFAULT_MAX_SYMMETRIC_COVER_RATIO = 1.05;

function isPositiveFinite(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * Computes negative inset overscan for a blurred ambient backdrop so full 3-sigma
 * Gaussian blur feathering stays outside the parent overflow clip on iOS and Web CSS.
 */
export function resolveAmbientOverscan(blurRadius: number): number {
  const normalized = Number.isFinite(blurRadius) ? Math.max(0, blurRadius) : 0;
  return Math.max(24, Math.ceil(normalized * 3));
}

/**
 * Chooses foreground fit inside an ambient-backdrop container:
 * - Keeps uncropped `contain` by default (centered over blurred edge-fill).
 * - Optionally uses `cover` for single-subject studio assets when:
 *   1) Aspect ratios nearly match (<= min(1.05, maxHorizontalCoverRatio) in either
 *      direction), eliminating zoomed-backdrop ghosting on wide studio items; OR
 *   2) Asset is slightly wider than a portrait container (<= maxHorizontalCoverRatio),
 *      trimming empty horizontal studio margins while avoiding vertical cropping.
 */
export function resolveAmbientContainForegroundFit(params: {
  mediaWidth?: number;
  mediaHeight?: number;
  containerWidth?: number;
  containerHeight?: number;
  allowSlightHorizontalCover?: boolean;
  maxHorizontalCoverRatio?: number;
}): MediaFitMode {
  if (!params.allowSlightHorizontalCover) return 'contain';
  if (
    !isPositiveFinite(params.mediaWidth) ||
    !isPositiveFinite(params.mediaHeight) ||
    !isPositiveFinite(params.containerWidth) ||
    !isPositiveFinite(params.containerHeight)
  ) {
    return 'contain';
  }

  const mediaRatio = params.mediaWidth / params.mediaHeight;
  const containerRatio = params.containerWidth / params.containerHeight;
  const maxRatio = isPositiveFinite(params.maxHorizontalCoverRatio)
    ? params.maxHorizontalCoverRatio
    : DEFAULT_MAX_HORIZONTAL_COVER_RATIO;

  const symmetricLimit = Math.min(DEFAULT_MAX_SYMMETRIC_COVER_RATIO, maxRatio);
  const symmetricDelta = Math.max(mediaRatio / containerRatio, containerRatio / mediaRatio);
  if (symmetricDelta <= symmetricLimit) {
    return 'cover';
  }
  if (mediaRatio > containerRatio && mediaRatio / containerRatio <= maxRatio) {
    return 'cover';
  }
  return 'contain';
}

/**
 * Chooses fullscreen cover/video fit for vertical-first mobile & H5 modals:
 * - Portrait and square media (`ratio <= 1.05`) render full-bleed (`cover`).
 * - Genuinely landscape media (`ratio > 1.05`) on portrait viewports (`< 0.95`)
 *   falls back to `contain` over a blurred ambient backdrop so horizontal scenes
 *   are preserved without solid black letterbox bars.
 */
export function resolveFullscreenMediaFit(params: {
  mediaWidth?: number;
  mediaHeight?: number;
  containerWidth?: number;
  containerHeight?: number;
}): MediaFitMode {
  if (!isPositiveFinite(params.mediaWidth) || !isPositiveFinite(params.mediaHeight)) {
    return 'cover';
  }
  const mediaRatio = params.mediaWidth / params.mediaHeight;
  const containerRatio =
    isPositiveFinite(params.containerWidth) && isPositiveFinite(params.containerHeight)
      ? params.containerWidth / params.containerHeight
      : 0.5;

  if (mediaRatio > 1.05 && containerRatio < 0.95) {
    return 'contain';
  }
  return 'cover';
}

/**
 * Resolves a safely clamped aspect ratio for modal preview containers so
 * portrait, square, and 16:9 turnaround sheets hug their natural geometry.
 */
export function resolveAdaptiveMediaAspectRatio(params: {
  mediaWidth?: number;
  mediaHeight?: number;
  fallbackRatio?: number;
  minRatio?: number;
  maxRatio?: number;
}): number {
  const minRatio = isPositiveFinite(params.minRatio) ? params.minRatio : DEFAULT_MIN_BOX_RATIO;
  const maxRatio = isPositiveFinite(params.maxRatio) ? params.maxRatio : DEFAULT_MAX_BOX_RATIO;
  const effectiveMin = Math.min(minRatio, maxRatio);
  const effectiveMax = Math.max(minRatio, maxRatio);
  const fallback = isPositiveFinite(params.fallbackRatio)
    ? params.fallbackRatio
    : DEFAULT_FALLBACK_RATIO;

  const raw =
    isPositiveFinite(params.mediaWidth) && isPositiveFinite(params.mediaHeight)
      ? params.mediaWidth / params.mediaHeight
      : fallback;

  return Math.min(effectiveMax, Math.max(effectiveMin, raw));
}

/**
 * Fits a media preview frame strictly inside `(availableWidth, maxHeight)` while
 * matching the target aspect ratio without exposing letterbox or pillarbox bars.
 */
export function resolvePreviewBoxDimensions(params: {
  availableWidth: number;
  maxHeight: number;
  aspectRatio: number;
}): { width: number; height: number } | null {
  if (
    !isPositiveFinite(params.availableWidth) ||
    !isPositiveFinite(params.maxHeight) ||
    !isPositiveFinite(params.aspectRatio)
  ) {
    return null;
  }

  const boundedWidth = Math.max(1, Math.floor(params.availableWidth));
  const boundedMaxHeight = Math.max(1, Math.floor(params.maxHeight));
  const heightAtFullWidth = boundedWidth / params.aspectRatio;
  if (heightAtFullWidth <= boundedMaxHeight) {
    return {
      width: boundedWidth,
      height: Math.max(1, Math.floor(heightAtFullWidth)),
    };
  }

  const widthAtMaxHeight = Math.min(boundedWidth, boundedMaxHeight * params.aspectRatio);
  return {
    width: Math.max(1, Math.floor(widthAtMaxHeight)),
    height: boundedMaxHeight,
  };
}

export interface VideoTrackSizeLike {
  size?: {
    width?: number;
    height?: number;
  } | null;
}

export interface VideoPlayerTracksLike {
  videoTrack?: VideoTrackSizeLike | null;
  availableVideoTracks?: readonly (VideoTrackSizeLike | null | undefined)[] | null;
}

/**
 * Extracts valid positive natural dimensions from a native `VideoPlayer`'s active
 * `videoTrack` or falls back to the first valid entry in `availableVideoTracks`.
 */
export function resolveVideoTrackDimensions(
  playerLike: VideoPlayerTracksLike | null | undefined,
): MediaSize | null {
  if (!playerLike) return null;
  const activeSize = playerLike.videoTrack?.size;
  if (isPositiveFinite(activeSize?.width) && isPositiveFinite(activeSize?.height)) {
    return { width: activeSize.width, height: activeSize.height };
  }
  const tracks = playerLike.availableVideoTracks;
  if (Array.isArray(tracks)) {
    for (const track of tracks) {
      const size = track?.size;
      if (isPositiveFinite(size?.width) && isPositiveFinite(size?.height)) {
        return { width: size.width, height: size.height };
      }
    }
  }
  return null;
}

/**
 * Resolves the best already-measured aspect ratio for `WorkPreviewModal`:
 * - For playable videos, prefers the measured video ratio and falls back to the
 *   task's real poster ratio (avoiding a first-frame resize jump while never
 *   leaking an unrelated default fallback asset's cached ratio).
 * - For image/360 previews, uses the active image source's measured ratio.
 */
export function resolveWorkPreviewMeasuredRatio(params: {
  playableVideoUri: string | null;
  posterSource: string | number | null;
  activeImageSource: string | number;
  getRatio: (source: string | number | null | undefined) => number | null;
}): number | null {
  if (params.playableVideoUri) {
    return params.getRatio(params.playableVideoUri) ?? params.getRatio(params.posterSource);
  }
  return params.getRatio(params.activeImageSource);
}

export interface TemplateModalPlaybackState {
  id: string | null;
  muted: boolean;
  paused: boolean;
}

export const INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE: TemplateModalPlaybackState = {
  id: null,
  muted: false,
  paused: false,
};

/**
 * Resolves effective mute/pause flags for `TemplateVideoPreviewModal` and signals
 * whether persisted close/toggle state must reset on template open, close, or switch.
 */
export function resolveTemplateModalPlaybackState(params: {
  currentId: string | null;
  prevId: string | null;
  state: TemplateModalPlaybackState;
}): {
  muted: boolean;
  paused: boolean;
  shouldResetState: boolean;
} {
  const { currentId, prevId, state } = params;
  const changed = currentId !== prevId;
  const hasPersistedState = state.id !== null || state.muted || state.paused;
  if (changed) {
    return {
      muted: false,
      paused: false,
      shouldResetState: hasPersistedState,
    };
  }
  const active = currentId !== null && state.id === currentId;
  return {
    muted: active ? state.muted : false,
    paused: active ? state.paused : false,
    shouldResetState: false,
  };
}

/**
 * Builds the deduplicated vertical preview feed and starting index for
 * `TemplateVideoPreviewModal`, falling back to a single-item feed when the
 * selected template is omitted from or absent in the supplied list.
 */
export function resolveTemplatePreviewFeed<T extends { id: string }>(params: {
  template: T | null;
  templates?: readonly T[];
}): { items: T[]; initialIndex: number } {
  const { template, templates } = params;
  if (!template) {
    return { items: [], initialIndex: 0 };
  }

  const deduped: T[] = [];
  const seen = new Set<string>();
  if (Array.isArray(templates)) {
    for (const item of templates) {
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      deduped.push(item);
    }
  }

  const initialIndex = deduped.findIndex((item) => item.id === template.id);
  if (initialIndex >= 0) {
    return { items: deduped, initialIndex };
  }

  return { items: [template], initialIndex: 0 };
}

/**
 * Resolves the clamped page index for a vertical fullscreen `FlatList` pager
 * from its current `contentOffset.y` and viewport `pageHeight`.
 */
export function resolveVerticalPagerIndex(params: {
  offsetY: number;
  pageHeight: number;
  itemCount: number;
}): number {
  const { offsetY, pageHeight, itemCount } = params;
  if (!Number.isFinite(pageHeight) || pageHeight <= 0 || !Number.isFinite(itemCount)) {
    return 0;
  }
  const maxIndex = Math.floor(itemCount) - 1;
  if (maxIndex <= 0) {
    return 0;
  }
  if (!Number.isFinite(offsetY) || offsetY <= 0) {
    return 0;
  }
  return Math.min(maxIndex, Math.max(0, Math.round(offsetY / pageHeight)));
}

/**
 * Steps linearly by `delta` within `[0, itemCount - 1]` without wraparound.
 */
export function resolveAdjacentTemplateIndex(params: {
  currentIndex: number;
  delta: number;
  itemCount: number;
}): number {
  const { currentIndex, delta, itemCount } = params;
  if (
    !Number.isFinite(currentIndex) ||
    !Number.isFinite(delta) ||
    !Number.isFinite(itemCount) ||
    itemCount <= 1
  ) {
    return 0;
  }
  const maxIndex = Math.floor(itemCount) - 1;
  if (maxIndex <= 0) {
    return 0;
  }
  return Math.min(maxIndex, Math.max(0, Math.floor(currentIndex) + Math.trunc(delta)));
}

/**
 * Keeps the user anchored on their currently viewed template when the backing
 * feed list refreshes while the preview modal is open, falling back safely to
 * a clamped index if the active template was removed.
 */
export function resolveReconciledActiveTemplateIndex<T extends { id: string }>(params: {
  items: readonly T[];
  activeId: string | null;
  fallbackIndex: number;
}): number {
  const { items, activeId, fallbackIndex } = params;
  if (items.length === 0) {
    return 0;
  }
  if (activeId !== null) {
    const matchedIndex = items.findIndex((item) => item.id === activeId);
    if (matchedIndex >= 0) {
      return matchedIndex;
    }
  }
  const normalizedFallback = Number.isFinite(fallbackIndex) ? Math.floor(fallbackIndex) : 0;
  return Math.min(items.length - 1, Math.max(0, normalizedFallback));
}

export type AmbientMediaLoadingPlaceholderMode = 'none' | 'shimmer';
export type AmbientMediaLoadSettlement = 'idle' | 'loaded' | 'error';

/**
 * Checks whether a media source refers to a remote `http(s)://` URL that
 * requires network download & first-frame decoding before display.
 */
export function isRemoteMediaSource(source: unknown): boolean {
  if (typeof source === 'string') {
    return /^https?:\/\//i.test(source.trim());
  }
  if (source !== null && typeof source === 'object' && 'uri' in source) {
    const uri = (source as { uri?: unknown }).uri;
    return typeof uri === 'string' && /^https?:\/\//i.test(uri.trim());
  }
  return false;
}

/**
 * Resolves whether `AmbientMediaImage` should show the darkroom loading
 * placeholder for a cold remote cover without flashing cached assets or
 * lingering after terminal load/error settlement.
 */
export function resolveAmbientMediaLoadingState(params: {
  isRemote: boolean;
  loadingPlaceholder: AmbientMediaLoadingPlaceholderMode;
  loadedInCache: boolean;
  settledStatus: AmbientMediaLoadSettlement;
}): { showPlaceholder: boolean; isLoading: boolean } {
  if (params.loadingPlaceholder === 'none' || !params.isRemote) {
    return { showPlaceholder: false, isLoading: false };
  }
  if (params.settledStatus === 'loaded' || params.settledStatus === 'error') {
    return { showPlaceholder: false, isLoading: false };
  }
  if (params.loadedInCache) {
    return { showPlaceholder: false, isLoading: false };
  }
  return { showPlaceholder: true, isLoading: true };
}

/**
 * Keeps the sharp cover image visible for both `cover` and `contain` fullscreen
 * video previews until the video reports its first decoded frame, avoiding a
 * blurred backdrop/spinner flash during initial remote buffering.
 */
export function shouldShowTemplateSharpCover(params: {
  shouldMountVideo: boolean;
  videoFirstFrameReady: boolean;
}): boolean {
  return !(params.shouldMountVideo && params.videoFirstFrameReady);
}

/**
 * Cover-fit `AmbientMediaImage` instances never depend on measured container or
 * media aspect ratios, so skipping `onLayout`/`onLoad` dimension state updates
 * eliminates two wasted React re-renders per feed card.
 */
export function shouldMeasureAmbientImageDimensions(fit: 'cover' | 'ambient-contain'): boolean {
  return fit === 'ambient-contain';
}
