import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_FEMALE_BODY_PRESET_ID,
  FEMALE_BODY_PRESETS,
  getFemaleBodyPreset,
  isFemaleBodyPresetId,
  normalizeIdentityName,
} from '../body-presets';
import {
  STYLING_PRESETS,
  STUDIO_SHEET_HEADLESS_FULL_BODY_RULE,
  STUDIO_SHEET_LOCKED_ASPECT_RATIO,
  THREE_VIEW_LOCKED_ASPECT_RATIO,
  compileSixViewStylingPrompt,
  compileStylingRecipePrompt,
  compileStylingRequestPayload,
  compileThreeViewStylingPrompt,
  getStylingOutputViewModeLabel,
  isStudioSheetViewMode,
  parseStylingOutputViewModeParam,
} from '../styling';
import { buildOptimisticStylingTask } from '../optimistic-tasks';
import { parsePersistedIdentityPayloadRaw } from '../identity-scope';

const SAFETY_FORBIDDEN_WORDS = ['无头', '无血迹', '无解剖细节', '切口', '·'];

describe('three-view styling compiler', () => {
  it('compiles bare-photo universal three-panel prompt without styling overrides or violent words', () => {
    const prompt = compileThreeViewStylingPrompt({
      selection: {},
    });

    expect(prompt).toContain('横向三格人物设定图');
    expect(prompt).toContain(STUDIO_SHEET_HEADLESS_FULL_BODY_RULE);
    expect(prompt).toContain('左格（BODY FRONT, HEADLESS）');
    expect(prompt).toContain('中格（BODY BACK, HEADLESS）');
    expect(prompt).toContain('右格（PORTRAIT FRONT, WITH HEAD）');
    expect(prompt).toContain('completely headless ghost mannequin');
    expect(prompt).toContain('generous empty backdrop headroom above neck base');
    expect(prompt).toContain('natural unstretched body proportions');
    expect(prompt).toContain('never vertically stretch or enlarge the body to fill headroom');
    expect(prompt).toContain('zero trailing hair on shoulders, chest, or back');
    expect(prompt).toContain('no on-image text or panel labels');
    expect(prompt).toContain('绝不纵向拉长');
    expect(prompt).toContain('18% 中灰无缝背景');
    expect(prompt).toContain('自动移除全部配饰');
    expect(prompt).not.toContain('头部与后颈完整自然');
    expect(prompt).not.toContain('【目标妆造设定】');
    expect(Array.from(prompt).length).toBeLessThanOrEqual(2000);
    for (const bad of SAFETY_FORBIDDEN_WORDS) {
      expect(prompt).not.toContain(bad);
    }
  });

  it('keeps only body_type, makeup, hair, and costume when overlaying a styling preset and strips scene/pose/style/accessories', () => {
    const newChinese = STYLING_PRESETS.find((p) => p.id === 'styling-new-chinese-chic')!;
    const prompt = compileThreeViewStylingPrompt({
      presetId: newChinese.id,
      selection: newChinese.selection,
    });

    expect(prompt).toContain('【目标妆造设定】');
    expect(prompt).toContain(STUDIO_SHEET_HEADLESS_FULL_BODY_RULE);
    expect(prompt).toContain('左格（BODY FRONT, HEADLESS）');
    expect(prompt).toContain('中格（BODY BACK, HEADLESS）');
    expect(prompt).toContain('右格（PORTRAIT FRONT, WITH HEAD）');
    expect(prompt).toContain('绝不纵向拉长');
    expect(prompt).toContain('- 妆容：');
    expect(prompt).toContain('- 发型：');
    expect(prompt).toContain('- 服装：');
    expect(prompt).toContain('一律省略');
    expect(prompt).toContain('18% 中灰无缝背景');
    expect(prompt).not.toContain('头部与后颈完整自然');
    expect(prompt).not.toContain('青石板');
    expect(prompt).not.toContain('老庭院');
    expect(prompt).not.toContain('木廊柱');
    expect(prompt).not.toContain('柯达胶片');
    expect(Array.from(prompt).length).toBeLessThanOrEqual(2000);
    for (const bad of SAFETY_FORBIDDEN_WORDS) {
      expect(prompt).not.toContain(bad);
    }
  });

  it('accepts custom hair and costume references while ignoring disallowed slots and keeping scaffold intact under truncation', () => {
    const longUserNote = '保留左脸颊浅浅酒窝细节'.repeat(220);
    const prompt = compileThreeViewStylingPrompt({
      selection: {
        scene: ['golden_beach'],
        pose: ['over_shoulder'],
        animal: ['sitting_cat'],
      },
      customUploadSlots: {
        hair: { uri: 'file:///hair.jpg' },
        costume: { uri: 'file:///costume.jpg' },
        scene: { uri: 'file:///scene.jpg' },
      },
      userPrompt: longUserNote,
      maxRunes: 2000,
    });

    expect(Array.from(prompt).length).toBeLessThanOrEqual(2000);
    expect(prompt).toContain(STUDIO_SHEET_HEADLESS_FULL_BODY_RULE);
    expect(prompt).toContain('背景与质感：');
    expect(prompt).toContain('补充要求：');
    expect(prompt).not.toContain('海岸');
    expect(prompt).not.toContain('坐猫');
    for (const bad of SAFETY_FORBIDDEN_WORDS) {
      expect(prompt).not.toContain(bad);
    }
  });

  it('allows zero-selection three-view payload, locks 3:2, gates retouch mode, and filters non-hair/costume refs', () => {
    const prompt = compileStylingRecipePrompt({
      outputViewMode: 'three_view',
      selection: {},
    });
    expect(prompt).toBeTruthy();

    const compiledSupported = compileStylingRequestPayload({
      outputViewMode: 'three_view',
      subjectImages: ['https://example.com/subject.jpg'],
      selection: { scene: ['golden_beach'], makeup: ['soft_glam'] },
      references: {
        hair: {
          slot: 'hair',
          url: 'https://files.omnimux.ai/reference-templates/hair/v1/front.png',
          market: 'cn',
          template_id: 'hair-soft-waves',
          revision: 'r1',
          variant: 'front',
          title: '微卷长发',
        },
        costume: {
          slot: 'costume',
          url: 'https://files.omnimux.ai/reference-templates/opc-costume/v1/front.webp',
          market: 'cn',
          template_id: 'opc-costume-001',
          revision: 'r1',
          variant: 'front',
          title: '米白针织',
        },
        scene: {
          slot: 'scene',
          url: 'https://files.omnimux.ai/reference-templates/shisei/v1/scene/front.webp',
          market: 'cn',
          template_id: 'scene-cafe',
          revision: 'r1',
          variant: 'front',
          title: '午后咖啡',
        },
      },
      presetId: 'styling-new-chinese-chic',
      prompt,
      aspectRatio: '9:16',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '1K',
      supportedModes: ['styling', 'retouch'],
    });

    expect(compiledSupported.ok).toBe(true);
    if (compiledSupported.ok) {
      expect(compiledSupported.payload.mode).toBe('retouch');
      expect(compiledSupported.payload.aspect_ratio).toBe(THREE_VIEW_LOCKED_ASPECT_RATIO);
      expect(compiledSupported.payload.selection).toEqual({});
      expect(compiledSupported.payload.preset_id).toBeUndefined();
      expect(compiledSupported.payload.framing).toBeUndefined();
      expect(compiledSupported.payload.references).toEqual([
        {
          slot: 'hair',
          url: 'https://files.omnimux.ai/reference-templates/hair/v1/front.png',
          template_id: 'hair-soft-waves',
          revision: 'r1',
          variant: 'front',
          title: '微卷长发',
        },
        {
          slot: 'costume',
          url: 'https://files.omnimux.ai/reference-templates/opc-costume/v1/front.webp',
          template_id: 'opc-costume-001',
          revision: 'r1',
          variant: 'front',
          title: '米白针织',
        },
      ]);
    }

    const compiledLegacyGateway = compileStylingRequestPayload({
      outputViewMode: 'three_view',
      subjectImages: ['https://example.com/subject.jpg'],
      selection: {},
      prompt,
      aspectRatio: '1:1',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '1K',
      supportedModes: [],
    });

    expect(compiledLegacyGateway.ok).toBe(true);
    if (compiledLegacyGateway.ok) {
      expect(compiledLegacyGateway.payload.mode).toBeUndefined();
      expect(compiledLegacyGateway.payload.aspect_ratio).toBe('3:2');
    }
  });
});

describe('six-view styling compiler', () => {
  it('compiles bare-photo universal 3x2 six-panel prompt with all three bottom-row full-body views headless', () => {
    const prompt = compileSixViewStylingPrompt({
      selection: {},
    });

    expect(prompt).toContain('横向 3:2 六格人物设定图');
    expect(prompt).toContain('构图：上排三格带头齐胸近景');
    expect(prompt).toContain(STUDIO_SHEET_HEADLESS_FULL_BODY_RULE);
    expect(prompt).toContain('上左');
    expect(prompt).toContain('上中');
    expect(prompt).toContain('上右');
    expect(prompt).toContain('下左（BODY FRONT, HEADLESS）');
    expect(prompt).toContain('下中（BODY RIGHT SIDE 90°, HEADLESS）');
    expect(prompt).toContain('下右（BODY BACK, HEADLESS）');
    expect(prompt).not.toContain('BODY BACK, WITH HEAD');
    expect(prompt).not.toContain('与下右头部等高');
    expect(prompt).not.toContain('头部与后颈完整自然');
    expect(prompt).toContain('completely headless ghost mannequin');
    expect(prompt).toContain('generous empty backdrop headroom above neck base');
    expect(prompt).toContain('natural unstretched body proportions');
    expect(prompt).toContain('never vertically stretch or enlarge the body to fill headroom');
    expect(prompt).toContain('zero trailing hair on shoulders, chest, or back');
    expect(prompt).toContain('no on-image text or panel labels');
    expect(prompt).toContain('绝不纵向拉长');
    expect(prompt).toContain('18% 中灰无缝背景');
    expect(prompt).not.toContain('【目标妆造设定】');
    expect(Array.from(prompt).length).toBeLessThanOrEqual(2000);
    for (const bad of SAFETY_FORBIDDEN_WORDS) {
      expect(prompt).not.toContain(bad);
    }
  });

  it('keeps only body_type, makeup, hair, and costume when overlaying a styling preset in six-view mode', () => {
    const newChinese = STYLING_PRESETS.find((p) => p.id === 'styling-new-chinese-chic')!;
    const prompt = compileSixViewStylingPrompt({
      presetId: newChinese.id,
      selection: newChinese.selection,
    });

    expect(prompt).toContain('【目标妆造设定】');
    expect(prompt).toContain('- 妆容：');
    expect(prompt).toContain('- 发型：');
    expect(prompt).toContain('- 服装：');
    expect(prompt).toContain('一律省略');
    expect(prompt).toContain('构图：上排三格带头齐胸近景');
    expect(prompt).toContain(STUDIO_SHEET_HEADLESS_FULL_BODY_RULE);
    expect(prompt).toContain('下左（BODY FRONT, HEADLESS）');
    expect(prompt).toContain('下中（BODY RIGHT SIDE 90°, HEADLESS）');
    expect(prompt).toContain('下右（BODY BACK, HEADLESS）');
    expect(prompt).not.toContain('BODY BACK, WITH HEAD');
    expect(prompt).not.toContain('与下右头部等高');
    expect(prompt).not.toContain('头部与后颈完整自然');
    expect(prompt).toContain('completely headless ghost mannequin');
    expect(prompt).toContain('generous empty backdrop headroom above neck base');
    expect(prompt).toContain('natural unstretched body proportions');
    expect(prompt).toContain('never vertically stretch or enlarge the body to fill headroom');
    expect(prompt).toContain('zero trailing hair on shoulders, chest, or back');
    expect(prompt).toContain('no on-image text or panel labels');
    expect(prompt).toContain('绝不纵向拉长');
    expect(prompt).toContain('18% 中灰无缝背景');
    expect(prompt).not.toContain('青石板');
    expect(prompt).not.toContain('老庭院');
    expect(prompt).not.toContain('木廊柱');
    expect(prompt).not.toContain('柯达胶片');
    expect(Array.from(prompt).length).toBeLessThanOrEqual(2000);
    for (const bad of SAFETY_FORBIDDEN_WORDS) {
      expect(prompt).not.toContain(bad);
    }

    for (const preset of STYLING_PRESETS) {
      const heavy = compileSixViewStylingPrompt({
        presetId: preset.id,
        selection: { ...preset.selection, body_type: ['tall_slender'] },
        makeupIntensity: 'bold',
        userPrompt: '保留左眼下泪痣，发丝自然轻盈',
      });
      expect(Array.from(heavy).length).toBeLessThanOrEqual(2000);
      expect(heavy).toContain('- 发型：');
      expect(heavy).toContain('- 服装：');
    }

    const customBoth = compileSixViewStylingPrompt({
      selection: {},
      customUploadSlots: {
        hair: { uri: 'file:///hair.jpg' },
        costume: { uri: 'file:///costume.jpg' },
      },
    });
    expect(Array.from(customBoth).length).toBeLessThanOrEqual(2000);
    expect(customBoth).toContain('自然补全与上衣风格协调的简洁纯色下装与平底鞋履）');
  });

  it('accepts custom hair and costume refs, strips disallowed slots, and preserves full 6-panel scaffold under truncation', () => {
    const longUserNote = '保留左脸颊浅浅酒窝细节'.repeat(220);
    const prompt = compileSixViewStylingPrompt({
      selection: {
        scene: ['golden_beach'],
        pose: ['over_shoulder'],
        animal: ['sitting_cat'],
      },
      customUploadSlots: {
        hair: { uri: 'file:///hair.jpg' },
        costume: { uri: 'file:///costume.jpg' },
        scene: { uri: 'file:///scene.jpg' },
      },
      userPrompt: longUserNote,
      maxRunes: 2000,
    });

    expect(Array.from(prompt).length).toBeLessThanOrEqual(2000);
    expect(prompt).toContain('构图：上排三格带头齐胸近景');
    expect(prompt).toContain(STUDIO_SHEET_HEADLESS_FULL_BODY_RULE);
    expect(prompt).toContain('下左（BODY FRONT, HEADLESS）');
    expect(prompt).toContain('下中（BODY RIGHT SIDE 90°, HEADLESS）');
    expect(prompt).toContain('下右（BODY BACK, HEADLESS）');
    expect(prompt).not.toContain('BODY BACK, WITH HEAD');
    expect(prompt).not.toContain('与下右头部等高');
    expect(prompt).not.toContain('头部与后颈完整自然');
    expect(prompt).toContain('completely headless ghost mannequin');
    expect(prompt).toContain('generous empty backdrop headroom above neck base');
    expect(prompt).toContain('natural unstretched body proportions');
    expect(prompt).toContain('never vertically stretch or enlarge the body to fill headroom');
    expect(prompt).toContain('zero trailing hair on shoulders, chest, or back');
    expect(prompt).toContain('no on-image text or panel labels');
    expect(prompt).toContain('背景与质感：');
    expect(prompt).toContain('补充要求：');
    expect(prompt).not.toContain('海岸');
    expect(prompt).not.toContain('坐猫');
    for (const bad of SAFETY_FORBIDDEN_WORDS) {
      expect(prompt).not.toContain(bad);
    }
  });

  it('allows zero-selection six-view payload, locks 3:2, gates retouch mode, and filters non-hair/costume refs', () => {
    const prompt = compileStylingRecipePrompt({
      outputViewMode: 'six_view',
      selection: {},
    });
    expect(prompt).toBeTruthy();

    const compiledSupported = compileStylingRequestPayload({
      outputViewMode: 'six_view',
      subjectImages: ['https://example.com/subject.jpg'],
      selection: { scene: ['golden_beach'], makeup: ['soft_glam'] },
      references: {
        hair: { slot: 'hair', url: 'https://example.com/hair.jpg' },
        scene: { slot: 'scene', url: 'https://example.com/scene.jpg' },
      },
      presetId: 'styling-new-chinese-chic',
      prompt,
      aspectRatio: '9:16',
      framing: 'half_body',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '1K',
      supportedModes: ['styling', 'retouch'],
    });

    expect(compiledSupported.ok).toBe(true);
    if (compiledSupported.ok) {
      expect(compiledSupported.payload.mode).toBe('retouch');
      expect(compiledSupported.payload.aspect_ratio).toBe(STUDIO_SHEET_LOCKED_ASPECT_RATIO);
      expect(compiledSupported.payload.selection).toEqual({});
      expect(compiledSupported.payload.preset_id).toBeUndefined();
      expect(compiledSupported.payload.framing).toBeUndefined();
      expect(compiledSupported.payload.references).toEqual([
        { slot: 'hair', url: 'https://example.com/hair.jpg' },
      ]);
    }

    const compiledLegacyGateway = compileStylingRequestPayload({
      outputViewMode: 'six_view',
      subjectImages: ['https://example.com/subject.jpg'],
      selection: {},
      prompt,
      aspectRatio: '1:1',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '1K',
      supportedModes: [],
    });

    expect(compiledLegacyGateway.ok).toBe(true);
    if (compiledLegacyGateway.ok) {
      expect(compiledLegacyGateway.payload.mode).toBeUndefined();
      expect(compiledLegacyGateway.payload.aspect_ratio).toBe('3:2');
    }

    const missingPrompt = compileStylingRequestPayload({
      outputViewMode: 'six_view',
      subjectImages: ['https://example.com/subject.jpg'],
      selection: {},
      prompt: '',
      aspectRatio: '3:2',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '1K',
    });
    expect(missingPrompt).toEqual({ ok: false, reason: '六视图提示词生成失败，请重试' });
  });

  it('parses route params, labels, and builds six-view optimistic tasks', () => {
    expect(parseStylingOutputViewModeParam('six_view')).toBe('six_view');
    expect(parseStylingOutputViewModeParam('three_view')).toBe('three_view');
    expect(parseStylingOutputViewModeParam('unknown')).toBe('single');
    expect(getStylingOutputViewModeLabel('six_view')).toBe('六视图');
    expect(getStylingOutputViewModeLabel('three_view')).toBe('三视图');
    expect(getStylingOutputViewModeLabel('single')).toBe('单视图');
    expect(isStudioSheetViewMode('six_view')).toBe(true);
    expect(isStudioSheetViewMode('three_view')).toBe(true);
    expect(isStudioSheetViewMode('single')).toBe(false);

    const task = buildOptimisticStylingTask({
      requestId: 'styl_test_six_view',
      title: '人物六视图',
      imageUri: 'file:///subject.jpg',
      outputViewMode: 'six_view',
      modelId: 'gpt-image-2.6',
      modelLabel: 'GPT Image 2.6',
      modelVersion: 'sunburst',
      resolution: '1K',
      aspectRatio: '3:2',
    });
    expect(task.input?.mode).toBe('retouch');
    expect(task.params?.[0]).toBe('六视图');
  });
});

describe('female body presets and identity name helper', () => {
  it('provides 5 strictly women-only body presets and strips middle dots from names', () => {
    expect(FEMALE_BODY_PRESETS).toHaveLength(5);
    expect(isFemaleBodyPresetId('female_158_petite')).toBe(true);
    expect(isFemaleBodyPresetId('male_180')).toBe(false);
    expect(getFemaleBodyPreset(null).id).toBe(DEFAULT_FEMALE_BODY_PRESET_ID);
    expect(normalizeIdentityName('  开播·日常   形象名称测试超长文本1234567890  ')).toHaveLength(24);
    expect(normalizeIdentityName('开播·日常')).toBe('开播 日常');
  });
});

describe('legacy persisted module migration', () => {
  it('flattens legacy assetKind=module entries into standard portrait identities without losing generated cards', () => {
    const legacyRaw = JSON.stringify({
      defaultIdentityId: 'mod_legacy_1',
      identities: [
        {
          id: 'mod_legacy_1',
          name: '历史模组',
          assetKind: 'module',
          sourceType: 'generated',
          polishLevel: 'studio',
          polishLabel: '形象模组',
          makeupId: 'gpt-image-2.6',
          makeupLabel: 'GPT Image 2.6',
          module: {
            bodyPresetId: 'female_164_standard',
            sourceFrontUri: 'https://cdn.example.com/raw-front.jpg',
            cards: {
              face: {
                slot: 'face',
                label: '人脸标准',
                status: 'ready',
                uri: 'https://cdn.example.com/face.jpg',
                remoteUrl: 'https://cdn.example.com/face.jpg',
              },
              base_fullbody: {
                slot: 'base_fullbody',
                label: '素衣全身',
                status: 'ready',
                uri: 'https://cdn.example.com/full.jpg',
                remoteUrl: 'https://cdn.example.com/full.jpg',
              },
              body_mannequin: {
                slot: 'body_mannequin',
                label: '身材标尺',
                status: 'ready',
                isPreset: true,
                uri: 'mock://body.webp',
              },
            },
          },
        },
      ],
    });

    const parsed = parsePersistedIdentityPayloadRaw(legacyRaw);
    expect(parsed.identities).toHaveLength(1);
    const migrated = parsed.identities[0] as unknown as Record<string, unknown>;
    expect(migrated.assetKind).toBeUndefined();
    expect(migrated.module).toBeUndefined();
    expect(migrated.previewAsset).toBe('https://cdn.example.com/full.jpg');
    expect(migrated.shots).toEqual({
      front: 'https://cdn.example.com/face.jpg',
      full: 'https://cdn.example.com/full.jpg',
    });
    expect(migrated.remoteShots).toEqual({
      front: 'https://cdn.example.com/face.jpg',
      full: 'https://cdn.example.com/full.jpg',
    });
    expect(migrated.shotsCount).toBe(2);
    expect(parsed.defaultIdentityId).toBe('mod_legacy_1');
  });

  it('includes makeup visual reference slot in single and three-view studio prompts', () => {
    const threeView = compileThreeViewStylingPrompt({
      selection: { makeup: ['fresh_daily'] },
      references: {
        makeup: {
          slot: 'makeup',
          url: 'https://files.omnimux.ai/asset-catalog/v1/media/dyn/dyn-makeup-1/rev1.png',
          market: 'cn',
          template_id: 'dyn-makeup-1',
          revision: 'rev1',
          variant: 'front',
          title: '清透淡妆',
        },
      },
    });
    expect(threeView).toContain('- 妆容严格参考所选妆容参考图（清透淡妆）');
    expect(threeView).toContain('母版规范：自动省略眼下碎钻贴饰');

    const payload = compileStylingRequestPayload({
      outputViewMode: 'three_view',
      subjectImages: ['https://example.com/subject.jpg'],
      selection: { makeup: ['soft_glam'] },
      references: {
        makeup: {
          slot: 'makeup',
          url: 'https://files.omnimux.ai/asset-catalog/v1/media/dyn/dyn-makeup-1/rev1.png',
          market: 'cn',
          template_id: 'dyn-makeup-1',
          revision: 'rev1',
          variant: 'front',
          title: '清透淡妆',
        },
      },
      prompt: threeView,
      aspectRatio: '16:9',
      modelId: 'gpt-image-2.6',
      modelVersion: 'flare',
      resolution: '1K',
      supportedModes: ['styling', 'retouch'],
    });
    expect(payload.ok).toBe(true);
    if (payload.ok) {
      expect(payload.payload.references?.map((r) => r.slot)).toContain('makeup');
    }
  });
});
