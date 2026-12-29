import { useInfiniteQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useMemo } from 'react';
import { Platform } from 'react-native';
import { getApiBaseUrl, getAppEdition } from '@/config/env';
import { mapExploreFeedResponseToTemplates } from '@/domain/influencer/explore-adapter';
import { buildLinkImportTelemetryHeaders } from '@/domain/influencer/link-telemetry';
import { useLocale } from '@/i18n';
import { gatewayApi } from '../gateway-client';
import { exploreFeedQueryKey } from './query-keys';
import { useAuthStore } from '@/stores/auth-store';

const EXPLORE_FEED_STALE_MS = 2 * 60_000;
const EXPLORE_FEED_GC_MS = 10 * 60_000;

export function useExploreFeedQuery(params: {
  category: string;
  sessionId?: string;
  pageSize?: number;
  enabled?: boolean;
}) {
  const { category, sessionId, pageSize = 20, enabled = true } = params;
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const locale = useLocale();
  const edition = getAppEdition();
  const apiOrigin = getApiBaseUrl();

  const queryKey = useMemo(
    () =>
      exploreFeedQueryKey(
        { edition, apiOrigin, accountKey: accountKey ?? 'guest', locale },
        category,
        sessionId,
      ),
    [edition, apiOrigin, accountKey, locale, category, sessionId],
  );

  const query = useInfiniteQuery({
    queryKey,
    enabled: enabled && dataMode === 'live',
    initialPageParam: null as string | null,
    staleTime: EXPLORE_FEED_STALE_MS,
    gcTime: EXPLORE_FEED_GC_MS,
    queryFn: ({ pageParam, signal }) => {
      const headers = buildLinkImportTelemetryHeaders({
        clientSurface: Platform.OS,
        appVersion: Constants.expoConfig?.version ?? '1.0.0',
      });
      return gatewayApi.fetchExploreFeed(
        token,
        {
          category,
          cursor: pageParam,
          pageSize,
          sessionId,
        },
        headers,
        { signal },
      );
    },
    getNextPageParam: (lastPage) =>
      lastPage.has_more && lastPage.next_cursor ? lastPage.next_cursor : undefined,
  });

  const templates = useMemo(() => {
    const pages = query.data?.pages;
    if (!pages || pages.length === 0) return [];
    const seen = new Set<string>();
    const items = [];
    for (const page of pages) {
      const mapped = mapExploreFeedResponseToTemplates(page, apiOrigin);
      for (const item of mapped.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        items.push(item);
      }
    }
    return items;
  }, [query.data, apiOrigin]);

  return {
    ...query,
    templates,
  };
}
