import type { ImageLoadEventData } from 'expo-image';
import { useCallback, useRef, useState } from 'react';

const MAX_MEASURED_RATIO_CACHE = 256;
const MAX_LOAD_HANDLER_CACHE = 64;
const RATIO_CHANGE_EPSILON = 0.02;

const measuredRatioCache = new Map<string, number>();

export function mediaSourceCacheKey(
  source: string | number | null | undefined,
): string | null {
  if (typeof source === 'number') {
    return Number.isFinite(source) ? `num:${source}` : null;
  }
  if (typeof source === 'string') {
    const trimmed = source.trim();
    return trimmed ? `str:${trimmed}` : null;
  }
  return null;
}

function writeMeasuredRatio(key: string, ratio: number): boolean {
  const prev = measuredRatioCache.get(key);
  if (prev !== undefined) {
    measuredRatioCache.delete(key);
    measuredRatioCache.set(key, ratio);
    return Math.abs(prev - ratio) > RATIO_CHANGE_EPSILON;
  }

  if (measuredRatioCache.size >= MAX_MEASURED_RATIO_CACHE) {
    const oldestKey = measuredRatioCache.keys().next().value;
    if (oldestKey !== undefined) {
      measuredRatioCache.delete(oldestKey);
    }
  }
  measuredRatioCache.set(key, ratio);
  return true;
}

const NOOP_IMAGE_LOAD = () => undefined;

/**
 * Tracks decoded image/thumbnail aspect ratios across renders without causing
 * render loops on repeated identical `onLoad` events.
 */
export function useMeasuredMediaRatios() {
  const [version, setVersion] = useState(0);
  const handlerCacheRef = useRef<Map<string, (event: ImageLoadEventData) => void>>(new Map());

  const getRatio = useCallback(
    (source: string | number | null | undefined): number | null => {
      if (version < 0) return null;
      const key = mediaSourceCacheKey(source);
      if (!key) return null;
      const ratio = measuredRatioCache.get(key);
      return ratio !== undefined ? ratio : null;
    },
    [version],
  );

  const recordDimensions = useCallback(
    (
      source: string | number | null | undefined,
      width?: number,
      height?: number,
    ) => {
      const key = mediaSourceCacheKey(source);
      if (
        !key ||
        typeof width !== 'number' ||
        typeof height !== 'number' ||
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0
      ) {
        return;
      }
      const ratio = width / height;
      if (!Number.isFinite(ratio) || ratio <= 0) return;
      if (writeMeasuredRatio(key, ratio)) {
        setVersion((v) => v + 1);
      }
    },
    [],
  );

  const onImageLoad = useCallback(
    (source: string | number | null | undefined) => {
      const key = mediaSourceCacheKey(source);
      if (!key) return NOOP_IMAGE_LOAD;
      const cache = handlerCacheRef.current;
      const existing = cache.get(key);
      if (existing) return existing;
      const handler = (event: ImageLoadEventData) => {
        recordDimensions(source, event.source?.width, event.source?.height);
      };
      if (cache.size >= MAX_LOAD_HANDLER_CACHE) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) cache.delete(oldestKey);
      }
      cache.set(key, handler);
      return handler;
    },
    [recordDimensions],
  );

  return {
    getRatio,
    recordDimensions,
    onImageLoad,
  };
}
