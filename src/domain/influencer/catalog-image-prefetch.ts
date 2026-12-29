import type { PublicStyleCard } from './public-style-assets';

const MAX_SEEN_PREFETCH_URLS = 500;

function extractRemoteImageUrl(source: unknown): string | null {
  if (typeof source === 'string') {
    const trimmed = source.trim();
    return trimmed.startsWith('https://') ? trimmed : null;
  }
  if (source && typeof source === 'object' && 'uri' in source) {
    const uri = (source as { uri?: unknown }).uri;
    if (typeof uri === 'string') {
      const trimmed = uri.trim();
      return trimmed.startsWith('https://') ? trimmed : null;
    }
  }
  return null;
}

/**
 * Collects unseen remote `https://` cover URLs (bounded by `limit`) for `Image.prefetch`.
 */
export function collectImageSourcePrefetchUrls(
  sources: readonly unknown[],
  seen: Set<string>,
  limit = 16,
): string[] {
  if (limit <= 0 || sources.length === 0) return [];
  const next: string[] = [];
  for (const source of sources) {
    if (next.length >= limit) break;
    const url = extractRemoteImageUrl(source);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    next.push(url);
    if (seen.size > MAX_SEEN_PREFETCH_URLS) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) seen.delete(oldest);
    }
  }
  return next;
}

/**
 * Extracts only verified thumbnail URLs (`card.asset.imageUrl`) for prefetching.
 * Never falls back to full-resolution variant URLs to protect mobile bandwidth and memory.
 */
export function collectCatalogThumbPrefetchUrls(
  cards: readonly PublicStyleCard[],
  seen: Set<string>,
  limit = 24,
): string[] {
  if (limit <= 0 || cards.length === 0) return [];
  return collectImageSourcePrefetchUrls(
    cards.map((card) => card.asset.imageUrl),
    seen,
    limit,
  );
}
