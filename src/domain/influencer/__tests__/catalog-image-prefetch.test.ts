import { describe, expect, it } from 'bun:test';
import { collectCatalogThumbPrefetchUrls } from '../catalog-image-prefetch';
import type { PublicStyleCard } from '../public-style-assets';

function makeCard(id: string, imageUrl?: string, variantUrl = 'https://files.example.test/full.webp'): PublicStyleCard {
  return {
    key: id,
    title: id,
    asset: {
      id,
      market: 'cn',
      usage: 'animal',
      revision: 'rev1',
      title: id,
      imageUrl,
      defaultVariant: 'default',
      variants: [{ key: 'default', imageUrl: variantUrl }],
    },
  };
}

describe('collectCatalogThumbPrefetchUrls', () => {
  it('selects only https thumbnail URLs and never falls back to full-res variants', () => {
    const seen = new Set<string>();
    const cards = [
      makeCard('a', 'https://files.example.test/thumbs/a.webp'),
      makeCard('b', undefined, 'https://files.example.test/full/b.png'),
      makeCard('c', 'http://insecure.example.test/c.webp'),
      makeCard('d', 'https://files.example.test/thumbs/a.webp'),
    ];
    expect(collectCatalogThumbPrefetchUrls(cards, seen)).toEqual([
      'https://files.example.test/thumbs/a.webp',
    ]);
    expect(collectCatalogThumbPrefetchUrls(cards, seen)).toEqual([]);
  });

  it('respects limit and bounds seen set size to 500 entries', () => {
    const seen = new Set<string>();
    const many = Array.from({ length: 520 }, (_, i) =>
      makeCard(`id-${i}`, `https://files.example.test/thumbs/${i}.webp`),
    );
    const first = collectCatalogThumbPrefetchUrls(many, seen, 24);
    expect(first).toHaveLength(24);
    expect(collectCatalogThumbPrefetchUrls(many, seen, 600)).toHaveLength(496);
    expect(seen.size).toBe(500);
  });
});
