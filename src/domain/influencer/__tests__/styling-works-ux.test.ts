import { describe, expect, it } from 'bun:test';
import { getFemaleHairstyleByAssetId } from '../hairstyles';
import { collectRemakeStyleReferenceImages, prepareRemakeStyleReferences } from '../remake-recipe';
import {
  STYLING_MENU_CATEGORIES,
  STYLING_MENU_CATEGORY_BY_ID,
  STYLING_MENU_CATEGORY_BY_SLOT,
  STYLING_PRESETS,
  STYLING_PRESET_BY_ID,
  getMergedStylingCategory,
  validateStylingReadiness,
} from '../styling';
import {
  computeAsymptoticTaskProgress,
  computeTaskElapsedSec,
  formatElapsedDuration,
  getTaskExpectedDurationRange,
  parseTaskCreatedAtMs,
} from '../task-wait-guidance';

interface BunFileReader {
  file: (u: URL) => { text: () => Promise<string> };
}

function readRepoText(relPath: string): Promise<string> {
  return (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();
}

describe('styling workbench speed and UX contracts (#329)', () => {
  it('validates styling readiness in O(1) without prompt or payload compilation', async () => {
    expect(
      validateStylingReadiness({
        subjectCount: 0,
        activeReferenceCount: 0,
        maxSubjectImages: 3,
        maxTotalImages: 6,
        locale: 'zh-CN',
      }).ok,
    ).toBe(false);

    expect(
      validateStylingReadiness({
        subjectCount: 4,
        activeReferenceCount: 0,
        maxSubjectImages: 3,
        maxTotalImages: 6,
        locale: 'en',
      }).ok,
    ).toBe(false);

    expect(
      validateStylingReadiness({
        subjectCount: 2,
        activeReferenceCount: 5,
        maxSubjectImages: 3,
        maxTotalImages: 6,
        locale: 'zh-CN',
      }).ok,
    ).toBe(false);

    expect(
      validateStylingReadiness({
        subjectCount: 1,
        activeReferenceCount: 2,
        maxSubjectImages: 3,
        maxTotalImages: 6,
        outputViewMode: 'single',
        locale: 'en',
      }),
    ).toEqual({ ok: true });

    const wbSrc = await readRepoText('src/components/identity/StylingWorkbench.tsx');
    expect(wbSrc).not.toContain('compileStylingRecipePrompt');
    expect(wbSrc).not.toContain('compileStylingRequestPayload');
    expect(wbSrc).not.toContain('BeforeAfterCompare');
    expect(wbSrc).not.toContain('stylingHistory');
    expect(wbSrc).toContain('if (!confirmSheetOpen) return [];');
    expect(wbSrc).toContain('validateStylingReadiness(');
  });

  it('keeps O(1) catalog lookup maps in parity and caches merged hair category by base URL', () => {
    for (const preset of STYLING_PRESETS) {
      expect(STYLING_PRESET_BY_ID.get(preset.id)).toBe(preset);
    }
    for (const cat of STYLING_MENU_CATEGORIES) {
      expect(STYLING_MENU_CATEGORY_BY_ID.get(cat.id)).toBe(cat);
      if (cat.slot) {
        expect(STYLING_MENU_CATEGORY_BY_SLOT.get(cat.slot)).toBe(cat);
      }
    }
    expect(getFemaleHairstyleByAssetId('missing-asset-id')).toBeUndefined();
    const firstHair = getMergedStylingCategory(undefined, 'hair', 'https://media.example.com');
    const secondHair = getMergedStylingCategory(undefined, 'hair', 'https://media.example.com');
    const otherHair = getMergedStylingCategory(undefined, 'hair', 'https://other.example.com');
    expect(firstHair).toBe(secondHair);
    expect(firstHair).not.toBe(otherHair);
  });

  it('counts remake style reference slots identically without building prompt strings', () => {
    const params = {
      mode: 'mock' as const,
      overrides: {
        outfit: 'knit',
        hair: 'follow',
        accessory: 'custom',
        scene: 'warm_home',
      },
      customImages: {
        accessory: {
          id: 'c1',
          dim: 'accessory' as const,
          label: 'Pearl',
          uri: 'file:///tmp/pearl.jpg',
        },
      },
      mockPresets: {
        outfit: [{ id: 'knit', name: 'Knit', prompt: 'long prompt', asset: 101 }],
        scene: [{ id: 'warm_home', name: 'Home', prompt: 'home prompt', asset: 202 }],
      },
    };
    expect(collectRemakeStyleReferenceImages(params)).toEqual(
      prepareRemakeStyleReferences(params).styleRefs,
    );
  });

  it('isolates stylingDraft by account scope in store and removes dead preCheck prompt compile', async () => {
    const storeSrc = await readRepoText('src/stores/workbench-store.ts');
    expect(storeSrc).toContain('stylingDraft: { scope: string; data: StylingWorkbenchDraft } | null;');
    expect(storeSrc).toContain('...(scopeChanged ? { stylingDraft: null } : {}),');
    expect(storeSrc).toContain('onNormalizeProgress');
    expect(storeSrc).not.toContain('const preCheckPrompt = compileStylingRecipePrompt');
  });
});

describe('task wait-time guidance and asymptotic progress (#330)', () => {
  it('parses numeric epoch seconds and milliseconds and formats elapsed time cleanly', () => {
    const sec = 1_700_000_000;
    expect(parseTaskCreatedAtMs(sec)).toBe(sec * 1000);
    expect(parseTaskCreatedAtMs(sec * 1000)).toBe(sec * 1000);
    expect(parseTaskCreatedAtMs(undefined)).toBeNull();
    expect(parseTaskCreatedAtMs(0)).toBeNull();

    expect(computeTaskElapsedSec(sec, sec * 1000 + 84_500)).toBe(84);
    expect(formatElapsedDuration(12, 'zh-CN')).toBe('12 秒');
    expect(formatElapsedDuration(84, 'zh-CN')).toBe('1 分 24 秒');
    expect(formatElapsedDuration(12, 'en')).toBe('12s');
    expect(formatElapsedDuration(84, 'en')).toBe('1m 24s');
    expect(formatElapsedDuration(84, 'zh-CN')).not.toContain('·');
    expect(formatElapsedDuration(84, 'en')).not.toContain('·');
  });

  it('returns honest localized expected duration ranges by task kind', () => {
    expect(getTaskExpectedDurationRange({ kind: 'image_upscale' }, 'zh-CN').label).toBe('10 到 30 秒');
    expect(getTaskExpectedDurationRange({ kind: 'image_upscale' }, 'en').label).toBe('10 to 30s');
    expect(getTaskExpectedDurationRange({ kind: 'styling' }, 'zh-CN').maxSec).toBe(60);
    expect(getTaskExpectedDurationRange({ kind: 'character' }, 'zh-CN').maxSec).toBe(90);
    expect(getTaskExpectedDurationRange({ kind: 'video_upscale' }, 'en').maxSec).toBe(150);
    expect(getTaskExpectedDurationRange({ kind: 'video', mode: 'replace' }, 'en').maxSec).toBe(180);
  });

  it('advances smoothly along an asymptotic curve strictly below 0.95 while preserving granular values', () => {
    const startSec = 1_700_000_000;
    const p1 = computeAsymptoticTaskProgress({
      status: 'running',
      rawProgress: 68,
      createdAt: startSec,
      nowMs: startSec * 1000 + 10_000,
      kind: 'video',
    });
    const p2 = computeAsymptoticTaskProgress({
      status: 'running',
      rawProgress: 68,
      createdAt: startSec,
      nowMs: startSec * 1000 + 120_000,
      kind: 'video',
    });
    const pLong = computeAsymptoticTaskProgress({
      status: 'running',
      rawProgress: 68,
      createdAt: startSec,
      nowMs: startSec * 1000 + 3_600_000,
      kind: 'video',
    });
    expect(p2).toBeGreaterThan(p1);
    expect(pLong).toBeLessThan(0.95);
    expect(pLong).toBeGreaterThan(0.9);

    // Granular provider progress passes through unchanged (capped < 0.95 while running).
    expect(
      computeAsymptoticTaskProgress({
        status: 'running',
        rawProgress: 52,
        createdAt: startSec,
        nowMs: startSec * 1000 + 10_000,
        kind: 'video',
      }),
    ).toBeCloseTo(0.52, 5);

    expect(
      computeAsymptoticTaskProgress({
        status: 'succeeded',
        rawProgress: 100,
        kind: 'video',
      }),
    ).toBe(1);
  });
});
