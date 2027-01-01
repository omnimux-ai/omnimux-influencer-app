import { describe, expect, it } from 'bun:test';
import {
  applyCharacterDesignPreset,
  buildCharacterDesignPayload,
  buildCharacterDesignTaskTitle,
  canKeepCharacterEditor,
  canSubmitCharacterDesign,
  clearCharacterDesignCategory,
  countLockedCharacterCategories,
  countSelectedCharacterTraits,
  createInitialCharacterDesignState,
  quoteCharacterDesignCredits,
  rollUnlockedCharacterDesign,
  switchCharacterDesignTier,
  toggleCharacterDesignLock,
  toggleCharacterDesignOption,
} from '../character-design-state';
import {
  CHARACTER_DESIGN_PRESETS,
  FALLBACK_CHARACTER_DESIGN_TAXONOMY,
  getCharacterDesignOverviewPreviewUrl,
  getOrderedCategoriesForCharacterTier,
  normalizeCharacterMediaUrl,
  parseGatewayCharacterTaxonomy,
} from '../character-design-taxonomy';

const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

describe('character-design taxonomy & presets', () => {
  it('ships complete 5-tier, 21-category, 208-option fallback catalog with clean bilingual labels', () => {
    expect(FALLBACK_CHARACTER_DESIGN_TAXONOMY.tiers.map((t) => t.id)).toEqual([
      'normal',
      'freak',
      'total',
      'cats',
      'dogs',
    ]);
    expect(FALLBACK_CHARACTER_DESIGN_TAXONOMY.categories.length).toBe(21);
    const totalOptions = FALLBACK_CHARACTER_DESIGN_TAXONOMY.categories.reduce(
      (sum, cat) => sum + cat.options.length,
      0,
    );
    expect(totalOptions).toBe(208);

    for (const tier of FALLBACK_CHARACTER_DESIGN_TAXONOMY.tiers) {
      expect(tier.labelZh.length).toBeGreaterThan(0);
      expect(tier.labelEn.length).toBeGreaterThan(0);
      expect(CJK_RE.test(tier.labelEn)).toBe(false);
      expect(tier.imageUrl.startsWith('https://')).toBe(true);
    }

    for (const cat of FALLBACK_CHARACTER_DESIGN_TAXONOMY.categories) {
      expect(cat.labelZh.length).toBeGreaterThan(0);
      expect(cat.labelEn.length).toBeGreaterThan(0);
      expect(cat.shortLabelZh.length).toBeGreaterThan(0);
      expect(cat.shortLabelEn.length).toBeGreaterThan(0);
      expect(CJK_RE.test(cat.labelEn)).toBe(false);
      expect(CJK_RE.test(cat.shortLabelEn)).toBe(false);
      expect(`${cat.labelZh}${cat.labelEn}`).not.toContain('·');
      expect(`${cat.labelZh}${cat.labelEn}`).not.toContain('✦');
      for (const opt of cat.options) {
        expect(opt.labelZh.length).toBeGreaterThan(0);
        expect(opt.labelEn.length).toBeGreaterThan(0);
        expect(CJK_RE.test(opt.labelEn)).toBe(false);
        expect(`${opt.labelZh}${opt.labelEn}`).not.toContain('·');
        expect(`${opt.labelZh}${opt.labelEn}`).not.toContain('✦');
      }
    }
  });

  it('validates every preset selection against its tier visibility', () => {
    for (const preset of CHARACTER_DESIGN_PRESETS) {
      const visible = getOrderedCategoriesForCharacterTier(preset.tier);
      const validByCat = new Map(visible.map((c) => [c.id, new Set(c.options.map((o) => o.id))]));
      for (const [catId, vals] of Object.entries(preset.selection)) {
        const allowed = validByCat.get(catId);
        expect(allowed).toBeDefined();
        for (const val of vals) {
          expect(allowed?.has(val)).toBe(true);
        }
      }
    }
  });

  it('normalizes relative API paths and regional CDN origins', () => {
    expect(
      normalizeCharacterMediaUrl('/influencer-character-types/cat.webp', {
        apiBaseUrl: 'https://cn.example.com/',
        mediaBaseUrl: 'https://cdn.example.com',
      }),
    ).toBe('https://cn.example.com/influencer-character-types/cat.webp');

    expect(
      normalizeCharacterMediaUrl('https://files.omnimux.ai/influencer/options/abc.webp', {
        apiBaseUrl: 'https://cn.example.com',
        mediaBaseUrl: 'https://cdn.example.com',
      }),
    ).toBe('https://cdn.example.com/influencer/options/abc.webp');

    expect(getCharacterDesignOverviewPreviewUrl('https://cn.example.com/')).toBe(
      'https://cn.example.com/images/influencer/character-design-preview.webp',
    );
  });

  it('parses live taxonomy payloads and falls back safely on malformed input', () => {
    const parsedFallback = parseGatewayCharacterTaxonomy(null);
    expect(parsedFallback.categories.length).toBe(21);

    const parsedLive = parseGatewayCharacterTaxonomy(
      {
        data: {
          version: 2,
          tier_group: {
            options: [{ id: 'cats', label_en: 'Cats', imageUrl: '/influencer-character-types/cat.webp' }],
          },
          category_priority: ['animal_breed'],
          categories: [
            {
              id: 'animal_breed',
              label_en: 'Breed',
              kind: 'text',
              max: 1,
              options: [{ id: 'cat_british_shorthair', label_en: 'British shorthair', visibleIn: ['cats'] }],
            },
          ],
        },
      },
      { apiBaseUrl: 'https://api.example.com' },
    );
    expect(parsedLive.version).toBe(2);
    expect(parsedLive.tiers[0].imageUrl).toBe('https://api.example.com/influencer-character-types/cat.webp');
    expect(parsedLive.categories[0].options[0].labelZh).toBe('英国短毛猫');
  });

  it('pins visible facial traits before server priority for people and keeps animal ordering', () => {
    const humanOrder = getOrderedCategoriesForCharacterTier('normal').map((c) => c.id);
    expect(humanOrder.slice(0, 9)).toEqual([
      'freak_head', 'eye_shape', 'eye_color', 'freak_face',
      'gender', 'body_type', 'hair', 'hair_colour', 'aesthetic',
    ]);
    const custom = {
      ...FALLBACK_CHARACTER_DESIGN_TAXONOMY,
      categoryPriority: ['accessory', 'hair', 'eye_shape'],
      categories: FALLBACK_CHARACTER_DESIGN_TAXONOMY.categories.filter((c) => c.id !== 'freak_head'),
    };
    const ids = getOrderedCategoriesForCharacterTier('normal', custom).map((c) => c.id);
    expect(ids.slice(0, 5)).toEqual(['eye_shape', 'eye_color', 'freak_face', 'accessory', 'hair']);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain('freak_head');
    expect(humanOrder).not.toContain('animal_breed');

    const catOrder = getOrderedCategoriesForCharacterTier('cats').map((c) => c.id);
    expect(catOrder.slice(0, 3)).toEqual(['animal_breed', 'coat_color', 'coat_pattern']);
    expect(catOrder).not.toContain('facial_hair');
  });
});

describe('character-design state invariants', () => {
  it('preserves the open guest draft through sign-in but isolates accounts and data modes', () => {
    expect(canKeepCharacterEditor('guest', 'user_a')).toBe(true);
    expect(canKeepCharacterEditor('user_a', 'user_a')).toBe(true);
    expect(canKeepCharacterEditor('user_a', 'guest')).toBe(false);
    expect(canKeepCharacterEditor('user_a', 'user_b')).toBe(false);
    expect(canKeepCharacterEditor('mock', 'user_a')).toBe(false);
    expect(canKeepCharacterEditor('guest', 'mock')).toBe(false);
  });

  it('defaults to normal tier with female character traits and gender locked', () => {
    const initial = createInitialCharacterDesignState();
    expect(initial.tier).toBe('normal');
    expect(initial.selection.gender).toEqual(['female']);
    expect(initial.locks.gender).toBe(true);
    expect(countSelectedCharacterTraits(initial)).toBe(6);
    expect(countLockedCharacterCategories(initial)).toBe(1);
    expect(canSubmitCharacterDesign(initial)).toBe(true);
  });

  it('drops incompatible traits and locks when switching from human to cats', () => {
    const initial = createInitialCharacterDesignState();
    const { state: next, droppedCount } = switchCharacterDesignTier(initial, 'cats');
    expect(next.tier).toBe('cats');
    expect(droppedCount).toBe(2); // ethnicity_origin_base and age are human-only
    expect(next.selection.ethnicity_origin_base).toBeUndefined();
    expect(next.selection.age).toBeUndefined();
    expect(next.selection.gender).toEqual(['female']);
    expect(next.locks.gender).toBe(true);
  });

  it('enforces multi-select FIFO replacement and lock ownership on explicit pick/clear', () => {
    let state = { tier: 'normal' as const, selection: {}, locks: {}, refPhoto: null };
    const r1 = toggleCharacterDesignOption(state, 'accessory', 'acc_glasses');
    expect(r1.replacedOldest).toBe(false);
    expect(r1.state.locks.accessory).toBe(true);

    const r2 = toggleCharacterDesignOption(r1.state, 'accessory', 'acc_headphones');
    const r3 = toggleCharacterDesignOption(r2.state, 'accessory', 'acc_jewelry');
    const r4 = toggleCharacterDesignOption(r3.state, 'accessory', 'acc_hat');
    expect(r4.replacedOldest).toBe(true);
    expect(r4.state.selection.accessory).toEqual(['acc_headphones', 'acc_jewelry', 'acc_hat']);

    const cleared = clearCharacterDesignCategory(r4.state, 'accessory');
    expect(cleared.selection.accessory).toBeUndefined();
    expect(cleared.locks.accessory).toBeUndefined();
  });

  it('skips locked categories during rollUnlockedCharacterDesign and writes no locks on preset apply', () => {
    const initial = createInitialCharacterDesignState();
    const locked = toggleCharacterDesignLock(initial, 'hair_colour');
    const { state: rolled, changedCategories } = rollUnlockedCharacterDesign(
      locked,
      FALLBACK_CHARACTER_DESIGN_TAXONOMY,
      () => 0,
    );
    expect(rolled.selection.gender).toEqual(['female']);
    expect(rolled.selection.hair_colour).toEqual(['hc_black']);
    expect(changedCategories).toBe(16);

    const catPreset = CHARACTER_DESIGN_PRESETS.find((p) => p.id === 'preset-cat-butler')!;
    const applied = applyCharacterDesignPreset(catPreset);
    expect(applied.tier).toBe('cats');
    expect(applied.locks).toEqual({});
    expect(buildCharacterDesignTaskTitle(applied, FALLBACK_CHARACTER_DESIGN_TAXONOMY, 'zh-CN')).toBe('英国短毛猫');
  });

  it('compiles Gateway payload with brief empty string and optional image_url', () => {
    const state = createInitialCharacterDesignState();
    expect(buildCharacterDesignPayload('char_1', state)).toEqual({
      request_id: 'char_1',
      surface: 'app',
      tier: 'normal',
      selection: state.selection,
      brief: '',
    });
    expect(buildCharacterDesignPayload('char_2', state, 'https://example.com/ref.jpg')).toEqual({
      request_id: 'char_2',
      surface: 'app',
      tier: 'normal',
      selection: state.selection,
      brief: '',
      image_url: 'https://example.com/ref.jpg',
    });
    expect(
      quoteCharacterDesignCredits({
        dataMode: 'mock',
        pricingConfig: { characterUnitPriceUsd: 0.4, groupRatio: 2 },
      }),
    ).toBe(4);
  });
});
