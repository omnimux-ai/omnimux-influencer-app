import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { getApiBaseUrl, getAppEdition, getMediaBaseUrl, getPublicAssetMarket } from '@/config/env';
import { parseGatewayCharacterTaxonomy } from '@/domain/influencer/character-design-taxonomy';
import type { PublicStylePage } from '@/domain/influencer/public-style-assets';
import { DEFAULT_STYLING_CLOUD_SUBCATEGORY } from '@/domain/influencer/styling-taxonomy';
import { useLocale } from '@/i18n';
import { gatewayApi } from '@/services/api/gateway-client';
import { getInitialPublicStyleBrowseSeed } from '@/services/api/public-style-browse-seed';
import { characterTaxonomyQueryKey } from '@/services/api/queries/query-keys';
import { scheduleImagePrefetch } from '@/services/media/image-prefetch-scheduler';
import { getPrefetchNetworkMode } from '@/services/media/network-cost';
import { useAuthStore } from '@/stores/auth-store';

const WARMUP_DELAY_MS = 2200;
const CATALOG_FRESHNESS_MS = 5 * 60_000;
const CATALOG_GC_MS = 15 * 60_000;
const TAXONOMY_STALE_MS = 10 * 60_000;
const TAXONOMY_GC_MS = 30 * 60_000;

interface CatalogPageParam {
  page: number;
  version: string | undefined;
}

/**
 * Best-effort Wi-Fi-only idle warmup for dynamic cloud style catalogs and character taxonomy.
 * Defers until Home finishes settling so cold start and active feed media keep priority.
 */
export function useIdleCatalogWarmup({ enabled }: { enabled: boolean }): void {
  const queryClient = useQueryClient();
  const locale = useLocale();
  const token = useAuthStore((s) => s.token);
  const warmedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const edition = getAppEdition();
    const apiBaseUrl = getApiBaseUrl();
    const mediaBaseUrl = getMediaBaseUrl();
    const market = getPublicAssetMarket();
    const sessionKey = `${apiBaseUrl}|${market}|${locale}`;
    if (warmedKeyRef.current === sessionKey) return;

    let cancelled = false;
    let rafId: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const runWarmup = () => {
      if (cancelled) return;
      if (getPrefetchNetworkMode() !== 'unrestricted') return;
      if (warmedKeyRef.current === sessionKey) return;
      warmedKeyRef.current = sessionKey;

      void queryClient
        .prefetchQuery({
          queryKey: ['public-style-collections', apiBaseUrl, market] as const,
          staleTime: CATALOG_FRESHNESS_MS,
          gcTime: CATALOG_GC_MS,
          queryFn: ({ signal }) => gatewayApi.fetchPublicStyleCollections(signal),
        })
        .catch(() => undefined);

      const warmupSlots = edition === 'cn'
        ? (['costume', 'hair', 'makeup'] as const)
        : (['costume', 'hair'] as const);
      for (const usage of warmupSlots) {
        const cleanSubcategory = DEFAULT_STYLING_CLOUD_SUBCATEGORY[usage] ?? '';
        const shuffleSeed = getInitialPublicStyleBrowseSeed(usage);
        const queryKey = [
          'public-style-assets',
          apiBaseUrl,
          market,
          locale,
          usage,
          cleanSubcategory,
          '',
          '',
          shuffleSeed,
        ] as const;

        void queryClient
          .fetchInfiniteQuery({
            queryKey,
            initialPageParam: { page: 1, version: undefined } as CatalogPageParam,
            staleTime: CATALOG_FRESHNESS_MS,
            gcTime: CATALOG_FRESHNESS_MS,
            queryFn: ({ signal, pageParam }) =>
              gatewayApi.fetchPublicStyleAssets(usage, {
                page: pageParam.page,
                version: pageParam.version,
                subcategory: cleanSubcategory || undefined,
                shuffleSeed,
                signal,
              }),
            getNextPageParam: (page: PublicStylePage) =>
              page.hasMore ? { page: page.page + 1, version: page.version } : undefined,
          })
          .then((data) => {
            if (cancelled) return;
            const firstAssets = data.pages[0]?.assets ?? [];
            const thumbUrls = firstAssets
              .slice(0, 6)
              .map((asset) => asset.imageUrl)
              .filter((url): url is string => Boolean(url));
            if (thumbUrls.length > 0) {
              scheduleImagePrefetch(thumbUrls, { priority: 'idle', limit: 12 });
            }
          })
          .catch(() => undefined);
      }

      if (edition !== 'cn') {
        void queryClient
          .prefetchQuery({
            queryKey: characterTaxonomyQueryKey({
              edition,
              apiOrigin: apiBaseUrl,
              accountKey: 'public',
              locale,
            }),
            staleTime: TAXONOMY_STALE_MS,
            gcTime: TAXONOMY_GC_MS,
            queryFn: async () => {
              const raw = await gatewayApi.fetchTaxonomy(token);
              return parseGatewayCharacterTaxonomy(raw, { apiBaseUrl, mediaBaseUrl });
            },
          })
          .catch(() => undefined);
      }
    };

    rafId = requestAnimationFrame(() => {
      if (cancelled) return;
      timer = setTimeout(runWarmup, WARMUP_DELAY_MS);
    });

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (timer) clearTimeout(timer);
    };
  }, [enabled, locale, queryClient, token]);
}
