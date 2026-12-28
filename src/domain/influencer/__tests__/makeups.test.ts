import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_MAKEUP_INTENSITY,
  FEMALE_MAKEUP_CATEGORIES,
  FEMALE_MAKEUPS,
  MAKEUP_INTENSITY_OPTIONS,
  buildMakeupTransferPromptFragment,
  filterFemaleMakeupOptions,
  getFemaleMakeupByAssetId,
  getFemaleMakeupById,
  isBareSkinMakeupSelection,
  mergeFemaleMakeupOptions,
  shouldShowMakeupIntensityControl,
  FEMALE_MAKEUP_TAXONOMY_OPTIONS,
} from '../makeups';
import {
  RETOUCH_CLOUD_PICK_CATEGORY_ORDER,
  STYLING_CLOUD_SUBCATEGORY_FILTERS,
  STYLING_REF_SLOTS,
  THREE_VIEW_ALLOWED_REF_SLOTS,
  compileStylingRecipePrompt,
  isStylingSlotSupported,
  resolveStylingPreviewActionLabel,
} from '../styling';
import { parseGatewayCapabilities } from '../live-adapters';

describe('female makeup catalog', () => {
  it('contains 24 unique women-only looks across 5 scene categories and preserves all 6 legacy IDs', () => {
    expect(FEMALE_MAKEUPS).toHaveLength(24);
    expect(new Set(FEMALE_MAKEUPS.map((m) => m.id)).size).toBe(24);
    expect(new Set(FEMALE_MAKEUPS.map((m) => m.assetId)).size).toBe(24);

    const legacyIds = [
      'no_makeup',
      'fresh_daily',
      'soft_glam',
      'editorial_bold',
      'retro_red_lip',
      'cool_smoky',
    ];
    for (const id of legacyIds) {
      expect(getFemaleMakeupById(id)).toBeDefined();
    }

    const categories = FEMALE_MAKEUP_CATEGORIES.map((c) => c.id);
    expect(categories).toEqual([
      'all',
      'bare_daily',
      'live_camera',
      'mood_editorial',
      'stage_glam',
      'chinese_heritage',
    ]);

    expect(filterFemaleMakeupOptions(FEMALE_MAKEUP_TAXONOMY_OPTIONS, 'bare_daily')).toHaveLength(5);
    expect(filterFemaleMakeupOptions(FEMALE_MAKEUP_TAXONOMY_OPTIONS, 'live_camera')).toHaveLength(5);
    expect(
      filterFemaleMakeupOptions(FEMALE_MAKEUP_TAXONOMY_OPTIONS, 'mood_editorial'),
    ).toHaveLength(6);
    expect(filterFemaleMakeupOptions(FEMALE_MAKEUP_TAXONOMY_OPTIONS, 'stage_glam')).toHaveLength(5);
    expect(
      filterFemaleMakeupOptions(FEMALE_MAKEUP_TAXONOMY_OPTIONS, 'chinese_heritage'),
    ).toHaveLength(3);

    for (const item of FEMALE_MAKEUPS) {
      expect(item.titleZh).not.toContain('·');
      expect(item.titleZh).not.toContain('✦');
      expect(item.promptZh).not.toContain('·');
      expect(item.promptZh).not.toContain('✦');
      expect(item.assetId.startsWith('makeup-')).toBe(true);
      expect(getFemaleMakeupByAssetId(item.assetId)?.id).toBe(item.id);
    }
  });

  it('hides intensity control when no makeup or bare skin is selected', () => {
    expect(DEFAULT_MAKEUP_INTENSITY).toBe('standard');
    expect(MAKEUP_INTENSITY_OPTIONS.map((o) => o.labelZh)).toEqual([
      '清淡自然',
      '标准上镜',
      '浓妆抗灯',
    ]);

    expect(isBareSkinMakeupSelection({ selectedMakeupId: 'no_makeup' })).toBe(true);
    expect(isBareSkinMakeupSelection({ makeupRefAssetId: 'makeup-bare-skin' })).toBe(true);
    expect(isBareSkinMakeupSelection({ makeupRefAssetId: 'makeup-pure-peach' })).toBe(false);

    expect(
      shouldShowMakeupIntensityControl({
        hasMakeupSelectionOrRef: false,
        selectedMakeupId: 'pure_peach',
      }),
    ).toBe(false);
    expect(
      shouldShowMakeupIntensityControl({
        hasMakeupSelectionOrRef: true,
        selectedMakeupId: 'no_makeup',
      }),
    ).toBe(false);
    expect(
      shouldShowMakeupIntensityControl({
        hasMakeupSelectionOrRef: true,
        makeupRefAssetId: 'makeup-bare-skin',
      }),
    ).toBe(false);
    expect(
      shouldShowMakeupIntensityControl({
        hasMakeupSelectionOrRef: true,
        makeupRefAssetId: 'makeup-pure-peach',
      }),
    ).toBe(true);
  });

  it('builds anti-leakage makeup transfer prompts with intensity, studio-sheet cleanup, and stylized guard', () => {
    const cloudBold = buildMakeupTransferPromptFragment({
      hasMakeupReference: true,
      makeupRefTitle: '纯欲白桃妆',
      makeupRefAssetId: 'makeup-pure-peach',
      intensity: 'bold',
    });
    expect(cloudBold).toContain('妆容严格参考所选妆容参考图（纯欲白桃妆）');
    expect(cloudBold).toContain('严禁混入参考图模特的脸型五官、发型或衣物');
    expect(cloudBold).toContain('浓妆抗灯档');
    expect(cloudBold).toContain('保留真实年轻女性细微毛孔');

    const studioClean = buildMakeupTransferPromptFragment({
      hasMakeupReference: true,
      makeupRefTitle: '清冷碎钻妆',
      makeupRefAssetId: 'makeup-cold-crystal',
      intensity: 'standard',
      isStudioSheet: true,
    });
    expect(studioClean).toContain('自动省略眼下碎钻贴饰');

    const stylized = buildMakeupTransferPromptFragment({
      hasMakeupReference: false,
      selectedMakeupId: 'retro_red_lip',
      intensity: 'light',
      isNonPhotoreal: true,
    });
    expect(stylized).toContain('清淡自然档');
    expect(stylized).not.toContain('细微毛孔');

    const merged = mergeFemaleMakeupOptions([
      { id: 'fresh_daily', label_en: 'Fresh natural', swatch: '#e4988a' },
      { id: 'custom_gw_look', label_en: 'Custom look', fragment: 'soft blush' },
    ]);
    expect(merged.length).toBe(25);
    expect(merged.some((o) => o.id === 'custom_gw_look')).toBe(true);
  });

  it('wires makeup slot across styling helpers and fail-closes when Gateway omits it', () => {
    expect(STYLING_REF_SLOTS).toContain('makeup');
    expect(new Set(STYLING_REF_SLOTS).size).toBe(STYLING_REF_SLOTS.length);
    expect(THREE_VIEW_ALLOWED_REF_SLOTS).toContain('makeup');
    expect(new Set(THREE_VIEW_ALLOWED_REF_SLOTS).size).toBe(THREE_VIEW_ALLOWED_REF_SLOTS.length);
    expect(RETOUCH_CLOUD_PICK_CATEGORY_ORDER).toContain('makeup');
    expect(new Set(RETOUCH_CLOUD_PICK_CATEGORY_ORDER).size).toBe(
      RETOUCH_CLOUD_PICK_CATEGORY_ORDER.length,
    );
    expect(STYLING_CLOUD_SUBCATEGORY_FILTERS.makeup?.length).toBe(6);
    expect(resolveStylingPreviewActionLabel({ catId: 'makeup', isSelected: false })).toBe(
      '选用此妆容',
    );

    const parsed = parseGatewayCapabilities({
      styling: {
        reference_slots: ['costume', 'hair', 'makeup'],
      },
    });
    expect(parsed.styling?.referenceSlots).toEqual(['costume', 'hair', 'makeup']);
    expect(isStylingSlotSupported('makeup', 'live', parsed.styling)).toBe(true);
    expect(
      isStylingSlotSupported('makeup', 'live', {
        ...parsed.styling!,
        referenceSlots: ['costume', 'hair'],
      }),
    ).toBe(false);
    expect(isStylingSlotSupported('makeup', 'mock', undefined)).toBe(true);
    expect(isStylingSlotSupported('makeup', 'live', { ...parsed.styling!, referenceSlots: [] })).toBe(
      false,
    );

    const compiledWithRef = compileStylingRecipePrompt({
      selection: {},
      references: {
        makeup: {
          slot: 'makeup',
          url: 'https://files.omnimux.ai/asset-catalog/v1/media/makeup-pure-peach.png',
          market: 'cn',
          template_id: 'makeup-pure-peach',
          revision: 'rev1',
          variant: 'front',
          title: '纯欲白桃妆',
        },
      },
      makeupIntensity: 'bold',
    });
    expect(compiledWithRef).toContain('纯欲白桃妆');
    expect(compiledWithRef).toContain('浓妆抗灯档');
    expect(compiledWithRef).toContain('严禁混入参考图模特的脸型五官、发型或衣物');

    const compiledThreeView = compileStylingRecipePrompt({
      outputViewMode: 'three_view',
      selection: {},
      references: {
        makeup: {
          slot: 'makeup',
          url: 'https://files.omnimux.ai/asset-catalog/v1/media/makeup-cold-crystal.png',
          market: 'cn',
          template_id: 'makeup-cold-crystal',
          revision: 'rev1',
          variant: 'front',
          title: '清冷碎钻妆',
        },
      },
      makeupIntensity: 'standard',
    });
    expect(compiledThreeView).toContain('自动省略眼下碎钻贴饰');
  });
});
