import type { PublicStyleCard } from './public-style-assets';

const MAX_SEEN_PREFETCH_URLS = 500;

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
  const next: string[] = [];
  for (const card of cards) {
    if (next.length >= limit) break;
    const url = card.asset.imageUrl?.trim();
    if (!url || !url.startsWith('https://') || seen.has(url)) continue;
    seen.add(url);
    next.push(url);
    if (seen.size > MAX_SEEN_PREFETCH_URLS) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) seen.delete(oldest);
    }
  }
  return next;
}
