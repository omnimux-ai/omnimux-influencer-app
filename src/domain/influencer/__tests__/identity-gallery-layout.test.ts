import { describe, expect, it } from 'bun:test';
import {
  buildIdentityGalleryRows,
  type IdentityGalleryRow,
} from '../identity-gallery-layout';
import { MAX_WIDE_CARD_RATIO, MIN_WIDE_CARD_RATIO } from '../work-preview';

interface Item {
  id: string;
  ratio: number | null;
}

function shapeRows(rows: readonly IdentityGalleryRow<Item>[]) {
  return rows.map((row) => {
    switch (row.kind) {
      case 'featured-portrait':
        return `FP:${row.item.id}`;
      case 'featured-wide':
        return `FW:${row.item.id}`;
      case 'section-header':
        return `H:${row.title}`;
      case 'wide':
        return `W:${row.item.id}`;
      case 'solo-portrait':
        return `SP:${row.item.id}`;
      case 'pair':
        return `P:${row.items[0].id},${row.items[1].id}`;
    }
  });
}

function assertInvariants(items: readonly Item[], rows: readonly IdentityGalleryRow<Item>[]) {
  const seenIds: string[] = [];
  const rowKeys = new Set<string>();

  for (const row of rows) {
    expect(rowKeys.has(row.key)).toBe(false);
    rowKeys.add(row.key);
    if (row.kind === 'pair') {
      expect(row.items.length).toBe(2);
      seenIds.push(row.items[0].id, row.items[1].id);
    } else if (row.kind !== 'section-header') {
      seenIds.push(row.item.id);
    }
    if (row.kind === 'wide' || row.kind === 'featured-wide') {
      expect(row.aspectRatio).toBeGreaterThanOrEqual(MIN_WIDE_CARD_RATIO);
      expect(row.aspectRatio).toBeLessThanOrEqual(MAX_WIDE_CARD_RATIO);
    }
  }

  expect(seenIds.length).toBe(items.length);
  expect(new Set(seenIds)).toEqual(new Set(items.map((x) => x.id)));
}

function run(items: readonly Item[], maxBackfillWideSpan?: number) {
  const rows = buildIdentityGalleryRows(items, {
    getKey: (x) => x.id,
    getAspectRatio: (x) => x.ratio,
    maxBackfillWideSpan,
  });
  assertInvariants(items, rows);
  return rows;
}

describe('buildIdentityGalleryRows', () => {
  it('handles empty and single-item lists without emitting a section header', () => {
    expect(run([])).toEqual([]);
    expect(shapeRows(run([{ id: 'p1', ratio: 0.75 }]))).toEqual(['FP:p1']);
    expect(shapeRows(run([{ id: 'w1', ratio: 1.5 }]))).toEqual(['FW:w1']);
  });

  it('eliminates the half-empty void beside a default portrait followed by wide cards', () => {
    const rows = run([
      { id: 'def_p', ratio: 0.75 },
      { id: 'w1', ratio: 1.5 },
      { id: 'w2', ratio: 16 / 9 },
    ]);
    expect(shapeRows(rows)).toEqual(['FP:def_p', 'H:其他形象', 'W:w1', 'W:w2']);
  });

  it('promotes unpaired portraits to full-width solo-portrait split cards', () => {
    expect(
      shapeRows(
        run([
          { id: 'def_p', ratio: 0.75 },
          { id: 'p2', ratio: 0.75 },
          { id: 'w1', ratio: 1.5 },
          { id: 'w2', ratio: 1.5 },
        ]),
      ),
    ).toEqual(['FP:def_p', 'H:其他形象', 'SP:p2', 'W:w1', 'W:w2']);

    expect(
      shapeRows(
        run([
          { id: 'def_p', ratio: 0.75 },
          { id: 'p2', ratio: 0.75 },
          { id: 'p3', ratio: 0.75 },
          { id: 'p4', ratio: 0.75 },
        ]),
      ),
    ).toEqual(['FP:def_p', 'H:其他形象', 'P:p2,p3', 'SP:p4']);
  });

  it('pairs portraits across up to maxBackfillWideSpan wide cards and respects the span cap', () => {
    expect(
      shapeRows(
        run([
          { id: 'def_p', ratio: 0.75 },
          { id: 'w1', ratio: 1.5 },
          { id: 'p2', ratio: 0.75 },
          { id: 'w2', ratio: 1.5 },
          { id: 'p3', ratio: 0.75 },
        ]),
      ),
    ).toEqual(['FP:def_p', 'H:其他形象', 'W:w1', 'P:p2,p3', 'W:w2']);

    expect(
      shapeRows(
        run(
          [
            { id: 'def_p', ratio: 0.75 },
            { id: 'p2', ratio: 0.75 },
            { id: 'w1', ratio: 1.5 },
            { id: 'w2', ratio: 1.5 },
            { id: 'p3', ratio: 0.75 },
          ],
          1,
        ),
      ),
    ).toEqual(['FP:def_p', 'H:其他形象', 'SP:p2', 'W:w1', 'W:w2', 'SP:p3']);
  });

  it('promotes a landscape default to featured-wide and packs remaining items cleanly', () => {
    const rows = run([
      { id: 'def_w', ratio: 1.5 },
      { id: 'p1', ratio: 0.75 },
      { id: 'w2', ratio: 1.5 },
    ]);
    expect(shapeRows(rows)).toEqual(['FW:def_w', 'H:其他形象', 'SP:p1', 'W:w2']);
  });

  it('preserves conservation, uniqueness, and full-width invariants across mixed sequences', () => {
    let seed = 42;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    for (let trial = 0; trial < 40; trial += 1) {
      const len = trial % 13;
      const items: Item[] = Array.from({ length: len }, (_, i) => {
        const roll = nextRand();
        const ratio = roll < 0.1 ? null : roll < 0.55 ? 0.75 : roll < 0.9 ? 1.5 : 3.2;
        return { id: `id_${trial}_${i}`, ratio };
      });
      run(items);
    }
  });
});
