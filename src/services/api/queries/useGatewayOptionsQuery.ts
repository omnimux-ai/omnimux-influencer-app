import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { getApiBaseUrl, getAppEdition } from '@/config/env';
import { useLocale } from '@/i18n';
import { useAuthStore } from '@/stores/auth-store';
import { gatewayApi } from '../gateway-client';
import { gatewayOptionsQueryKey } from './query-keys';

const GATEWAY_OPTIONS_STALE_MS = 5 * 60_000;
const GATEWAY_OPTIONS_GC_MS = 15 * 60_000;

export function useGatewayOptionsQuery(params: { enabled?: boolean } = {}) {
  const { enabled = true } = params;
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const locale = useLocale();
  const edition = getAppEdition();
  const apiOrigin = getApiBaseUrl();

  const queryKey = useMemo(
    () =>
      gatewayOptionsQueryKey({
        edition,
        apiOrigin,
        accountKey: accountKey ?? 'guest',
        locale,
      }),
    [edition, apiOrigin, accountKey, locale],
  );

  return useQuery<Record<string, unknown>>({
    queryKey,
    enabled: enabled && dataMode === 'live' && Boolean(token),
    staleTime: GATEWAY_OPTIONS_STALE_MS,
    gcTime: GATEWAY_OPTIONS_GC_MS,
    queryFn: ({ signal }) => gatewayApi.fetchOptions(token!, { signal }),
  });
}
