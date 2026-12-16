import { useCallback, useEffect, useRef, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import {
  canTriggerLazyLoad,
  shouldAutoLoadUnderfilledViewport,
} from '@/domain/influencer/pagination';

export interface UseLazyListPaginationOptions {
  enabled: boolean;
  axis?: 'vertical' | 'horizontal';
  hasLoadedInitial: boolean;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  hasError: boolean;
  itemsCount: number;
  resetKey: string;
  onLoadMore: () => void | Promise<void>;
}

export function useLazyListPagination(options: UseLazyListPaginationOptions) {
  const axis = options.axis ?? 'vertical';
  const [viewportExtent, setViewportExtent] = useState(0);
  const [contentState, setContentState] = useState<{ key: string; extent: number } | null>(null);
  const contentExtent = contentState && contentState.key === options.resetKey ? contentState.extent : null;

  const autoLoadStateRef = useRef<{ key: string; count: number }>({
    key: options.resetKey,
    count: 0,
  });
  const onLoadMoreRef = useRef(options.onLoadMore);

  useEffect(() => {
    onLoadMoreRef.current = options.onLoadMore;
  }, [options.onLoadMore]);

  useEffect(() => {
    autoLoadStateRef.current = { key: options.resetKey, count: 0 };
  }, [options.resetKey]);

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const next = axis === 'horizontal' ? event.nativeEvent.layout.width : event.nativeEvent.layout.height;
      if (Number.isFinite(next) && next > 0) {
        setViewportExtent((prev) => (Math.abs(prev - next) > 1 ? next : prev));
      }
    },
    [axis],
  );

  const handleContentSizeChange = useCallback(
    (width: number, height: number) => {
      const next = axis === 'horizontal' ? width : height;
      if (Number.isFinite(next) && next >= 0) {
        setContentState((prev) => {
          if (prev && prev.key === options.resetKey && Math.abs(prev.extent - next) <= 1) {
            return prev;
          }
          return { key: options.resetKey, extent: next };
        });
      }
    },
    [axis, options.resetKey],
  );

  const handleScrollBeginDrag = useCallback(() => {
    autoLoadStateRef.current = { key: options.resetKey, count: 0 };
  }, [options.resetKey]);

  const handleEndReached = useCallback(() => {
    if (
      canTriggerLazyLoad({
        enabled: options.enabled,
        hasLoadedInitial: options.hasLoadedInitial,
        hasMore: options.hasMore,
        loading: options.loading,
        loadingMore: options.loadingMore,
        hasError: options.hasError,
      })
    ) {
      void onLoadMoreRef.current();
    }
  }, [
    options.enabled,
    options.hasError,
    options.hasLoadedInitial,
    options.hasMore,
    options.loading,
    options.loadingMore,
  ]);

  useEffect(() => {
    if (
      !options.enabled ||
      !options.hasLoadedInitial ||
      !options.hasMore ||
      options.loading ||
      options.loadingMore ||
      options.hasError
    ) {
      return;
    }

    const measuredContent = options.itemsCount === 0 ? 0 : contentExtent;
    if (measuredContent === null || viewportExtent <= 0) {
      return;
    }

    const currentAutoLoadCount =
      autoLoadStateRef.current.key === options.resetKey ? autoLoadStateRef.current.count : 0;

    if (
      !shouldAutoLoadUnderfilledViewport({
        enabled: options.enabled,
        hasLoadedInitial: options.hasLoadedInitial,
        hasMore: options.hasMore,
        loading: options.loading,
        loadingMore: options.loadingMore,
        hasError: options.hasError,
        viewportExtent,
        contentExtent: measuredContent,
        autoLoadCount: currentAutoLoadCount,
      })
    ) {
      return;
    }

    const activeResetKey = options.resetKey;
    const timer = setTimeout(() => {
      const prevCount =
        autoLoadStateRef.current.key === activeResetKey ? autoLoadStateRef.current.count : 0;
      autoLoadStateRef.current = { key: activeResetKey, count: prevCount + 1 };
      void onLoadMoreRef.current();
    }, 120);

    return () => clearTimeout(timer);
  }, [
    contentExtent,
    options.enabled,
    options.hasError,
    options.hasLoadedInitial,
    options.hasMore,
    options.itemsCount,
    options.loading,
    options.loadingMore,
    options.resetKey,
    viewportExtent,
  ]);

  return {
    handleEndReached,
    handleLayout,
    handleContentSizeChange,
    handleScrollBeginDrag,
  };
}
