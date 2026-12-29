import { describe, expect, it } from 'bun:test';
import {
  CHARACTER_OVERVIEW_PREVIEW_PATH,
  FALLBACK_CHARACTER_DESIGN_TAXONOMY,
  extractCharacterDesignBundledKey,
} from '../character-design-taxonomy';

interface BunFileLike {
  readonly size: number;
  text: () => Promise<string>;
  exists: () => Promise<boolean>;
}

const bunRuntime = (globalThis as unknown as { Bun: { file: (u: URL) => BunFileLike } }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);
const MAX_SINGLE_ASSET_BYTES = 50 * 1024;
const MAX_TOTAL_DIR_BYTES = Math.round(1.6 * 1024 * 1024);

describe('character-design bundled compressed assets', () => {
  it('extracts deterministic keys for options, tiers, and overview while returning null for unknown URLs', () => {
    expect(
      extractCharacterDesignBundledKey(
        'https://files.omnimux.ai/influencer/options/368ca9b731c93417.webp',
      ),
    ).toBe('368ca9b731c93417');
    expect(
      extractCharacterDesignBundledKey(
        'https://media.shuangziyun.cn/influencer/options/74881C1F97176CD2.webp?v=1',
      ),
    ).toBe('74881c1f97176cd2');
    expect(
      extractCharacterDesignBundledKey('/influencer-character-types/cat.webp'),
    ).toBe('tier_cat');
    expect(
      extractCharacterDesignBundledKey('https://omnimux.ai/influencer-character-types/dog.webp'),
    ).toBe('tier_dog');
    expect(
      extractCharacterDesignBundledKey(CHARACTER_OVERVIEW_PREVIEW_PATH),
    ).toBe('overview_preview');
    expect(
      extractCharacterDesignBundledKey('https://files.omnimux.ai/influencer/options/future-item.png'),
    ).toBeNull();
    expect(extractCharacterDesignBundledKey('https://example.com/other.webp')).toBeNull();
    expect(extractCharacterDesignBundledKey('')).toBeNull();
  });

  it('bundles every fallback taxonomy image and overview preview within strict size budgets', async () => {
    const mediaModuleSrc = await bunRuntime
      .file(new URL('src/assets/character-design-media.ts', REPO_ROOT_URL))
      .text();

    const expectedKeys = new Set<string>(['overview_preview']);
    for (const tier of FALLBACK_CHARACTER_DESIGN_TAXONOMY.tiers) {
      const key = extractCharacterDesignBundledKey(tier.imageUrl);
      expect(key).not.toBeNull();
      if (key) expectedKeys.add(key);
    }
    for (const cat of FALLBACK_CHARACTER_DESIGN_TAXONOMY.categories) {
      for (const opt of cat.options) {
        if (!opt.imageUrl) continue;
        const key = extractCharacterDesignBundledKey(opt.imageUrl);
        expect(key).not.toBeNull();
        if (key) expectedKeys.add(key);
      }
    }

    expect(expectedKeys.size).toBe(143);

    let totalBytes = 0;
    for (const key of expectedKeys) {
      expect(mediaModuleSrc).toContain(
        `require('../../assets/character-design/${key}.webp')`,
      );
      const file = bunRuntime.file(
        new URL(`assets/character-design/${key}.webp`, REPO_ROOT_URL),
      );
      expect(await file.exists()).toBe(true);
      expect(file.size).toBeGreaterThanOrEqual(100);
      expect(file.size).toBeLessThanOrEqual(MAX_SINGLE_ASSET_BYTES);
      totalBytes += file.size;
    }

    expect(totalBytes).toBeLessThanOrEqual(MAX_TOTAL_DIR_BYTES);
  });
});
