import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useMemo } from 'react';
import { Platform } from 'react-native';
import { getApiBaseUrl, getAppEdition } from '@/config/env';
import { buildLinkImportTelemetryHeaders } from '@/domain/influencer/link-telemetry';
import {
  mapGatewayHotSearchResponse,
  resolveHotSearchDisplayList,
  type HotSearchKeyword,
} from '@/domain/influencer/template-search';
import { useLocale } from '@/i18n';
import { useAuthStore } from '@/stores/auth-store';
import { gatewayApi } from '../gateway-client';
import { hotSearchesQueryKey } from './query-keys';

const HOT_SEARCH_STALE_MS = 10 * 60_000;
const HOT_SEARCH_GC_MS = 20 * 60_000;

export function useHotSearchesQuery(params: { limit?: number; enabled?: boolean } = {}) {
  const { limit = 8, enabled = true } = params;
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const locale = useLocale();
  const edition = getAppEdition();
  const apiOrigin = getApiBaseUrl();

  const queryKey = useMemo(
    () =>
      hotSearchesQueryKey(
        { edition, apiOrigin, accountKey: accountKey ?? 'guest', locale },
        limit,
      ),
    [edition, apiOrigin, accountKey, locale, limit],
  );

  return useQuery<HotSearchKeyword[]>({
    queryKey,
    enabled,
    staleTime: HOT_SEARCH_STALE_MS,
    gcTime: HOT_SEARCH_GC_MS,
    queryFn: async ({ signal }) => {
      if (dataMode !== 'live') {
        return resolveHotSearchDisplayList([], limit, locale);
      }
      const headers = buildLinkImportTelemetryHeaders({
        clientSurface: Platform.OS,
        appVersion: Constants.expoConfig?.version ?? '1.0.0',
      });
      try {
        const res = await gatewayApi.fetchExploreHotSearches(token, limit, headers, { signal });
        return resolveHotSearchDisplayList(mapGatewayHotSearchResponse(res), limit, locale);
      } catch (err) {
        if (signal.aborted) throw err;
        return resolveHotSearchDisplayList([], limit, locale);
      }
    },
  });
}
