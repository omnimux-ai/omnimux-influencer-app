import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef } from 'react';
import { getApiBaseUrl } from '@/config/env';
import {
  APP_PUBLIC_ASSET_MARKET,
  buildPublicStyleCards,
  type PublicStyleUsage,
} from '@/domain/influencer/public-style-assets';
import { gatewayApi, GatewayError } from './gateway-client';

const CATALOG_FRESHNESS_MS = 60_000;

export function createPublicStyleBrowseSeed(): string {
  return Math.random().toString(36).slice(2).padStart(12, '0');
}

export function usePublicStyleCatalog(
  usage: PublicStyleUsage | undefined,
  {
    enabled,
    browseSeed,
    search = '',
    subcategory,
    facets,
  }: {
    enabled: boolean;
    browseSeed?: string;
    search?: string;
    subcategory?: string;
    facets?: Readonly<Record<string, string>>;
  },
) {
  const apiBaseUrl = getApiBaseUrl();
  const active = enabled && Boolean(usage && browseSeed);
  const query = search.trim();
  const cleanSubcategory = subcategory && subcategory !== 'all' ? subcategory.trim() : '';
  const facetsKey = facets
    ? Object.keys(facets)
        .sort()
        .map((k) => {
          const val = facets[k]?.trim();
          return val ? `${k}=${val}` : '';
        })
        .filter(Boolean)
        .join('&')
    : '';
  const shuffleSeed = query ? undefined : browseSeed;
  const requestKey = `${apiBaseUrl}|${usage ?? ''}|${cleanSubcategory}|${facetsKey}|${query}|${shuffleSeed ?? ''}`;
  const loadMoreInFlightKeyRef = useRef<string | null>(null);
  const queryClient = useQueryClient();
  const itemsKey = useMemo(
    () =>
      ['public-style-assets', apiBaseUrl, APP_PUBLIC_ASSET_MARKET, usage, cleanSubcategory, facetsKey, query, shuffleSeed] as const,
    [apiBaseUrl, usage, cleanSubcategory, facetsKey, query, shuffleSeed],
  );
  const collectionsKey = useMemo(
    () => ['public-style-collections', apiBaseUrl, APP_PUBLIC_ASSET_MARKET] as const,
    [apiBaseUrl],
  );
  const items = useInfiniteQuery({
    queryKey: itemsKey,
    enabled: active,
    initialPageParam: { page: 1, version: undefined as string | undefined },
    gcTime: shuffleSeed ? CATALOG_FRESHNESS_MS : undefined,
    staleTime: CATALOG_FRESHNESS_MS,
    retry: false,
    queryFn: ({ signal, pageParam }) => gatewayApi.fetchPublicStyleAssets(
      usage!, { ...pageParam, subcategory: cleanSubcategory || undefined, facets, q: query, shuffleSeed, signal },
    ),
    getNextPageParam: (page) => (
      page.hasMore ? { page: page.page + 1, version: page.version } : undefined
    ),
  });

  const version = items.data?.pages[0]?.version;
  const includeFeatured = active && Boolean(version) && !query;
  const collections = useQuery({
    queryKey: [...collectionsKey, version],
    enabled: includeFeatured,
    staleTime: CATALOG_FRESHNESS_MS,
    retry: 1,
    queryFn: ({ signal }) => gatewayApi.fetchPublicStyleCollections(signal),
  });
  const relevant = useMemo(
    () =>
      collections.data?.version === version && usage
        ? (collections.data?.collections ?? []).filter((collection) =>
            collection.items.some((item) => !item.usage || item.usage === usage),
          )
        : [],
    [collections.data, version, usage],
  );
  const relevantIdsKey = useMemo(
    () => relevant.map((collection) => collection.id).join(','),
    [relevant],
  );
  const featuredKey = useMemo(
    () =>
      ['public-style-featured', apiBaseUrl, APP_PUBLIC_ASSET_MARKET, usage, version, relevantIdsKey] as const,
    [apiBaseUrl, usage, version, relevantIdsKey],
  );
  const featured = useQuery({
    queryKey: featuredKey,
    enabled: includeFeatured && relevant.length > 0,
    staleTime: CATALOG_FRESHNESS_MS,
    retry: 1,
    queryFn: ({ signal }) => Promise.all(relevant.map((collection) =>
      gatewayApi.fetchFeaturedStyleAssets(usage!, collection, version!, signal),
    )),
  });

  const cards = useMemo(
    () =>
      usage
        ? buildPublicStyleCards(
            items.data?.pages.flatMap((page) => page.assets) ?? [],
            !query ? featured.data?.flat() ?? [] : [],
            relevant,
            usage,
          )
        : [],
    [usage, items.data, query, featured.data, relevant],
  );

  const refresh = useCallback(() => {
    loadMoreInFlightKeyRef.current = null;
    void queryClient.invalidateQueries({ queryKey: collectionsKey });
    void queryClient.invalidateQueries({ queryKey: featuredKey });
    void queryClient.resetQueries({ queryKey: itemsKey, exact: true });
  }, [queryClient, collectionsKey, featuredKey, itemsKey]);

  const loadMore = useCallback(async () => {
    if (!active || !items.hasNextPage || items.isFetchingNextPage || loadMoreInFlightKeyRef.current === requestKey) {
      return;
    }
    loadMoreInFlightKeyRef.current = requestKey;
    try {
      await items.fetchNextPage({ throwOnError: true, cancelRefetch: false });
    } catch (err) {
      if (err instanceof GatewayError && err.status === 409) {
        void queryClient.invalidateQueries({ queryKey: collectionsKey });
        await queryClient.resetQueries({ queryKey: itemsKey, exact: true });
      }
    } finally {
      if (loadMoreInFlightKeyRef.current === requestKey) {
        loadMoreInFlightKeyRef.current = null;
      }
    }
  }, [active, items, requestKey, queryClient, collectionsKey, itemsKey]);

  const hasLoadedInitial = Boolean(items.data && items.data.pages.length > 0);
  const loading = enabled && Boolean(usage) && items.isPending;
  const error = items.isError && !items.isFetchNextPageError;
  const loadMoreError = items.isFetchNextPageError;
  const featuredError = includeFeatured && (collections.isError || featured.isError);
  const loadingMore = items.isFetchingNextPage;
  const hasMore = Boolean(items.hasNextPage);

  return useMemo(
    () => ({
      cards,
      hasLoadedInitial,
      loading,
      error,
      loadMoreError,
      featuredError,
      loadingMore,
      hasMore,
      refresh,
      loadMore,
    }),
    [
      cards,
      hasLoadedInitial,
      loading,
      error,
      loadMoreError,
      featuredError,
      loadingMore,
      hasMore,
      refresh,
      loadMore,
    ],
  );
}
