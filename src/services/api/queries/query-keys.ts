import type { AppEdition, AppLocale } from '@/domain/influencer/app-edition';

export interface QueryScope {
  edition: AppEdition;
  apiOrigin: string;
  accountKey: string;
  locale: AppLocale;
}

export function normalizeQueryScope(scope: {
  edition: AppEdition;
  apiOrigin: string;
  accountKey?: string | null;
  locale: AppLocale;
}): QueryScope {
  return {
    edition: scope.edition,
    apiOrigin: scope.apiOrigin.trim().replace(/\/+$/, ''),
    accountKey: scope.accountKey?.trim() || 'guest',
    locale: scope.locale,
  };
}

export function exploreFeedQueryKey(
  scope: QueryScope,
  category: string,
  sessionId?: string,
) {
  const norm = normalizeQueryScope(scope);
  return [
    'explore-feed',
    norm.edition,
    norm.apiOrigin,
    norm.accountKey,
    norm.locale,
    category.trim() || 'recommended',
    sessionId?.trim() || '',
  ] as const;
}

export function hotSearchesQueryKey(scope: QueryScope, limit: number = 10) {
  const norm = normalizeQueryScope(scope);
  return [
    'hot-searches',
    norm.edition,
    norm.apiOrigin,
    norm.accountKey,
    norm.locale,
    Math.max(1, Math.min(20, Math.round(limit))),
  ] as const;
}

export function gatewayOptionsQueryKey(scope: QueryScope) {
  const norm = normalizeQueryScope(scope);
  return [
    'gateway-options',
    norm.edition,
    norm.apiOrigin,
    norm.accountKey,
    norm.locale,
  ] as const;
}

export function billingCatalogQueryKey(scope: QueryScope) {
  const norm = normalizeQueryScope(scope);
  return [
    'billing-catalog',
    norm.edition,
    norm.apiOrigin,
    norm.accountKey,
    norm.locale,
  ] as const;
}

export function characterTaxonomyQueryKey(scope: QueryScope) {
  const norm = normalizeQueryScope(scope);
  return [
    'character-taxonomy',
    norm.edition,
    norm.apiOrigin,
    norm.locale,
  ] as const;
}
