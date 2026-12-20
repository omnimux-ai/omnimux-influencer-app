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
  THREE_VIEW_LOCKED_ASPECT_RATIO,
  compileStylingRecipePrompt,
  compileStylingRequestPayload,
  compileThreeViewStylingPrompt,
} from '../styling';
import { parsePersistedIdentityPayloadRaw } from '../identity-scope';

const SAFETY_FORBIDDEN_WORDS = ['无头', '无血迹', '无解剖细节', '切口', '·'];

describe('three-view styling compiler', () => {
  it('compiles bare-photo universal three-panel prompt without styling overrides or violent words', () => {
    const prompt = compileThreeViewStylingPrompt({
      selection: {},
    });

    expect(prompt).toContain('横向三格人物设定参考图');
    expect(prompt).toContain('左格');
    expect(prompt).toContain('中格');
    expect(prompt).toContain('右格');
    expect(prompt).toContain('服装电商隐形人台构图');
    expect(prompt).toContain('水平肤色平面利落收束');
    expect(prompt).toContain('18% 中灰无缝背景');
    expect(prompt).toContain('不包含任何配饰或佩戴物品');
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
    expect(prompt).toContain('- 妆容：');
    expect(prompt).toContain('- 发型：');
    expect(prompt).toContain('- 服装：');
    expect(prompt).toContain('一律完全省略');
    expect(prompt).toContain('18% 中灰无缝背景');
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
    expect(prompt).toContain('三格统一背景与光照');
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
      expect(compiledSupported.payload.aspect_ratio).toBe(THREE_VIEW_LOCKED_ASPECT_RATIO);
      expect(compiledSupported.payload.selection).toEqual({});
      expect(compiledSupported.payload.preset_id).toBeUndefined();
      expect(compiledSupported.payload.framing).toBeUndefined();
      expect(compiledSupported.payload.references).toEqual([
        { slot: 'hair', url: 'https://example.com/hair.jpg' },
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
});
