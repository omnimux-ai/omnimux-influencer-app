import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { getApiBaseUrl, getAppEdition, getMediaBaseUrl } from '@/config/env';
import {
  FALLBACK_CHARACTER_DESIGN_TAXONOMY,
  normalizeCharacterTaxonomyUrls,
  parseGatewayCharacterTaxonomy,
  type CharacterDesignTaxonomy,
} from '@/domain/influencer/character-design-taxonomy';
import { useLocale } from '@/i18n';
import { useAuthStore } from '@/stores/auth-store';
import { gatewayApi } from '../gateway-client';
import { characterTaxonomyQueryKey } from './query-keys';

const CHARACTER_TAXONOMY_STALE_MS = 10 * 60_000;
const CHARACTER_TAXONOMY_GC_MS = 30 * 60_000;

export function useCharacterTaxonomyQuery() {
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const locale = useLocale();
  const edition = getAppEdition();
  const apiOrigin = getApiBaseUrl();
  const mediaBaseUrl = getMediaBaseUrl();

  const urlOpts = useMemo(
    () => ({ apiBaseUrl: apiOrigin, mediaBaseUrl }),
    [apiOrigin, mediaBaseUrl],
  );

  const fallbackTaxonomy = useMemo(
    () => normalizeCharacterTaxonomyUrls(FALLBACK_CHARACTER_DESIGN_TAXONOMY, urlOpts),
    [urlOpts],
  );

  const queryKey = useMemo(
    () => characterTaxonomyQueryKey({ edition, apiOrigin, accountKey: 'public', locale }),
    [edition, apiOrigin, locale],
  );

  const query = useQuery<CharacterDesignTaxonomy>({
    queryKey,
    enabled: dataMode === 'live' && edition !== 'cn',
    staleTime: CHARACTER_TAXONOMY_STALE_MS,
    gcTime: CHARACTER_TAXONOMY_GC_MS,
    queryFn: async () => {
      const raw = await gatewayApi.fetchTaxonomy(token);
      return parseGatewayCharacterTaxonomy(raw, urlOpts);
    },
  });

  return {
    taxonomy: dataMode === 'live' && query.data ? query.data : fallbackTaxonomy,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}
