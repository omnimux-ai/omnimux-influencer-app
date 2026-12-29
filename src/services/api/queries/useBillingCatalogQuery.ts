import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { getApiBaseUrl, getAppEdition } from '@/config/env';
import {
  getDefaultAppBillingCatalog,
  type AppBillingCatalog,
} from '@/domain/influencer/app-billing';
import { useLocale } from '@/i18n';
import { useAuthStore } from '@/stores/auth-store';
import { gatewayApi } from '../gateway-client';
import { billingCatalogQueryKey } from './query-keys';

const BILLING_CATALOG_STALE_MS = 5 * 60_000;
const BILLING_CATALOG_GC_MS = 15 * 60_000;

export function useBillingCatalogQuery(params: { enabled?: boolean } = {}) {
  const { enabled = true } = params;
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const accountKey = useAuthStore((s) => s.accountKey);
  const locale = useLocale();
  const edition = getAppEdition();
  const apiOrigin = getApiBaseUrl();

  const queryKey = useMemo(
    () =>
      billingCatalogQueryKey({
        edition,
        apiOrigin,
        accountKey: accountKey ?? 'guest',
        locale,
      }),
    [edition, apiOrigin, accountKey, locale],
  );

  return useQuery<AppBillingCatalog>({
    queryKey,
    enabled: enabled && (dataMode !== 'live' || Boolean(token)),
    staleTime: BILLING_CATALOG_STALE_MS,
    gcTime: BILLING_CATALOG_GC_MS,
    queryFn: ({ signal }) => {
      if (dataMode !== 'live') {
        return getDefaultAppBillingCatalog(edition);
      }
      return gatewayApi.fetchBillingCatalog(token!, { signal });
    },
  });
}
