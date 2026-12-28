import type { StylingTaxonomyData } from './types';

export const DEFAULT_MEDIA_BASE_URL = 'https://files.omnimux.ai';

const LEGACY_MEDIA_REWRITE_PREFIXES = [
  '/influencer/options/',
  '/reference-templates/',
  '/asset-catalog/v1/',
] as const;

export function normalizeMediaBaseUrl(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_MEDIA_BASE_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && parsed.host) {
      return parsed.origin.replace(/\/+$/, '');
    }
  } catch {
    // Fall back to default media origin below.
  }
  return DEFAULT_MEDIA_BASE_URL;
}

export function rewriteLegacyMediaUrl(rawUrl: string, mediaBaseUrl?: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return rawUrl;
  const targetOrigin = normalizeMediaBaseUrl(mediaBaseUrl);
  if (targetOrigin === DEFAULT_MEDIA_BASE_URL) return rawUrl;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' &&
      parsed.origin === DEFAULT_MEDIA_BASE_URL &&
      LEGACY_MEDIA_REWRITE_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix))
    ) {
      return `${targetOrigin}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // Keep non-URL strings unchanged.
  }
  return rawUrl;
}

export function normalizeTaxonomyMediaUrls(
  taxonomy: StylingTaxonomyData,
  mediaBaseUrl?: string,
): StylingTaxonomyData {
  if (
    normalizeMediaBaseUrl(mediaBaseUrl) === DEFAULT_MEDIA_BASE_URL ||
    !Array.isArray(taxonomy.categories)
  ) {
    return taxonomy;
  }
  return {
    ...taxonomy,
    categories: taxonomy.categories.map((category) => ({
      ...category,
      options: Array.isArray(category.options)
        ? category.options.map((opt) =>
            opt.imageUrl
              ? { ...opt, imageUrl: rewriteLegacyMediaUrl(opt.imageUrl, mediaBaseUrl) }
              : opt,
          )
        : category.options,
    })),
  };
}
