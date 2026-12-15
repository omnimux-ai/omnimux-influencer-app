import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/config/env';
import {
  orderFeaturedStyleAssets,
  type PublicStyleAsset,
  type PublicStyleUsage,
} from '@/domain/influencer/public-style-assets';
import { gatewayApi, GatewayError } from './gateway-client';

const CATALOG_FRESHNESS_MS = 60_000;
const CATALOG_REFRESH_MS = 120_000;

export function usePublicStyleCatalog(
  usage: PublicStyleUsage | undefined,
  { enabled, search = '' }: { enabled: boolean; search?: string },
) {
  const apiBaseUrl = getApiBaseUrl();
  const active = enabled && Boolean(usage);
  const queryClient = useQueryClient();
  const itemsKey = ['public-style-assets', apiBaseUrl, usage, search.trim()] as const;
  const items = useInfiniteQuery({
    queryKey: itemsKey,
    enabled: active,
    initialPageParam: { page: 1, version: undefined as string | undefined },
    staleTime: CATALOG_FRESHNESS_MS,
    refetchInterval: active ? CATALOG_REFRESH_MS : false,
    retry: false,
    queryFn: ({ signal, pageParam }) => gatewayApi.fetchPublicStyleAssets(
      usage!, { ...pageParam, q: search, signal },
    ),
    getNextPageParam: (page) => (
      page.hasMore ? { page: page.page + 1, version: page.version } : undefined
    ),
  });

  const version = items.data?.pages[0]?.version;
  const collections = useQuery({
    queryKey: ['public-style-collections', apiBaseUrl, version],
    enabled: active && Boolean(version) && !search.trim(),
    staleTime: CATALOG_FRESHNESS_MS,
    retry: false,
    queryFn: ({ signal }) => gatewayApi.fetchPublicStyleCollections(signal),
  });
  const relevant = collections.data?.version === version && usage
    ? (collections.data?.collections ?? []).filter((collection) =>
        collection.items.some((item) => !item.usage || item.usage === usage),
      )
    : [];
  const featuredKey = [
    'public-style-featured', apiBaseUrl, usage, version, relevant.map((collection) => collection.id),
  ] as const;
  const featured = useQuery({
    queryKey: featuredKey,
    enabled: active && !search.trim() && relevant.length > 0,
    staleTime: CATALOG_FRESHNESS_MS,
    retry: false,
    queryFn: ({ signal }) => Promise.all(relevant.map((collection) =>
      gatewayApi.fetchPublicStyleAssets(usage!, { collection: collection.id, version, signal }),
    )),
  });

  const all = new Map<string, PublicStyleAsset>();
  for (const page of items.data?.pages ?? []) {
    for (const asset of page.assets) all.set(asset.id, asset);
  }
  const featuredById = new Map<string, PublicStyleAsset>();
  for (const page of featured.data ?? []) {
    for (const asset of page.assets) featuredById.set(asset.id, asset);
  }
  const ordered = new Map<string, { asset: PublicStyleAsset; variant?: string }>();
  if (usage && !search.trim()) {
    for (const selection of orderFeaturedStyleAssets([...featuredById.values()], relevant, usage)) {
      const asset = featuredById.get(selection.ref.asset_id);
      if (asset && !ordered.has(asset.id)) {
        ordered.set(asset.id, { asset, variant: selection.ref.variant });
      }
    }
  }
  for (const asset of all.values()) {
    if (!ordered.has(asset.id)) ordered.set(asset.id, { asset });
  }

  return {
    cards: [...ordered.values()],
    loading: active && items.isPending,
    error: items.isError,
    loadingMore: items.isFetchingNextPage,
    hasMore: items.hasNextPage,
    refresh() {
      void queryClient.invalidateQueries({ queryKey: ['public-style-collections', apiBaseUrl] });
      void queryClient.invalidateQueries({ queryKey: featuredKey });
      void queryClient.resetQueries({ queryKey: itemsKey, exact: true });
    },
    async loadMore() {
      if (items.isFetchingNextPage) return;
      try {
        await items.fetchNextPage({ throwOnError: true, cancelRefetch: false });
      } catch (err) {
        if (err instanceof GatewayError && err.status === 409) {
          void queryClient.invalidateQueries({ queryKey: ['public-style-collections', apiBaseUrl] });
          await queryClient.resetQueries({ queryKey: itemsKey, exact: true });
        }
      }
    },
  };
}
