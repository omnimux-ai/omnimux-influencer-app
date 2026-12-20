import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_FEMALE_BODY_PRESET_ID,
  DEFAULT_MODULE_MODEL_ID,
  DEFAULT_MODULE_MODEL_VERSION,
  DEFAULT_MODULE_RESOLUTION,
  FEMALE_BODY_PRESETS,
  MODULE_ANTI_MANNEQUIN_DIRECTIVE,
  MODULE_CARD_ORDER,
  MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE,
  MODULE_PROMPT_MAX_RUNES,
  buildModuleBaseFullbodyPrompt,
  buildModuleCardStylingRequest,
  buildModuleFaceCardPrompt,
  buildModuleLegacyBaseFullbodyPrompt,
  buildModuleLegacyStylingCompositePrompt,
  buildModuleOutfitCardPrompt,
  buildModulePoseFusionPrompt,
  buildModuleStylingCompositePrompt,
  collectModuleSubTaskIds,
  formatIdentityModuleSummaryLabel,
  getFemaleBodyPreset,
  hasCostumeIntentInPrompt,
  hasRealSceneIntentInPrompt,
  isIdentityModule,
  normalizeIdentityModuleName,
  quoteIdentityModuleCredits,
  reconcileModuleIdentitiesWithTasks,
  resolveModuleStylingGatewayCaps,
  resolveModuleVideoHumanCards,
  suggestModuleName,
} from '../identity-module';
import { resolveIdentitySaveTarget } from '../media-save';
import { quoteIdentityGenerationCredits } from '../pricing';
import {
  DEFAULT_STYLE_OVERRIDES,
  buildMotionReferencePlan,
  buildMotionImageTags,
  compileRemakePrompt,
  motionPromptReferences,
} from '../remake-recipe';
import type { InfluencerTask, StreamerIdentity, StylingCapabilityOptions } from '../types';

interface BunFileLike {
  size: number;
  exists: () => Promise<boolean>;
}

interface BunRuntime {
  file: (u: URL) => BunFileLike;
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;

function makeSampleModule(overrides?: Partial<StreamerIdentity>): StreamerIdentity {
  return {
    id: 'mod_test_01',
    name: '开播日常模组',
    shotsCount: 2,
    has360: false,
    polishLevel: 'studio',
    polishLabel: '形象模组',
    makeupId: 'gpt-image-2.6',
    makeupLabel: '164 匀称',
    previewAsset: 'https://cdn.example.com/fullbody.png',
    assetKind: 'module',
    shots: {
      front: 'https://cdn.example.com/face.png',
      full: 'https://cdn.example.com/fullbody.png',
    },
    remoteShots: {
      front: 'https://cdn.example.com/face.png',
      full: 'https://cdn.example.com/fullbody.png',
    },
    module: {
      bodyPresetId: 'female_164_standard',
      modelId: DEFAULT_MODULE_MODEL_ID,
      modelVersion: DEFAULT_MODULE_MODEL_VERSION,
      resolution: DEFAULT_MODULE_RESOLUTION,
      sourceFrontUri: 'https://cdn.example.com/src_front.jpg',
      sourceFrontRemoteUrl: 'https://cdn.example.com/src_front.jpg',
      cards: {
        face: {
          slot: 'face',
          label: '人脸标准',
          aspectRatio: '2:3',
          status: 'ready',
          uri: 'https://cdn.example.com/face.png',
          remoteUrl: 'https://cdn.example.com/face.png',
          taskId: 'task_face_1',
        },
        base_fullbody: {
          slot: 'base_fullbody',
          label: '素衣全身',
          aspectRatio: '2:3',
          status: 'ready',
          uri: 'https://cdn.example.com/fullbody.png',
          remoteUrl: 'https://cdn.example.com/fullbody.png',
          taskId: 'task_full_1',
        },
        body_mannequin: {
          slot: 'body_mannequin',
          label: '身材标尺',
          aspectRatio: '1:1',
          status: 'ready',
          uri: 101,
          isPreset: true,
        },
        pose_mannequin: {
          slot: 'pose_mannequin',
          label: '姿态白模',
          aspectRatio: '2:3',
          status: 'ready',
          uri: 102,
          isPreset: true,
        },
      },
    },
    ...overrides,
  };
}

describe('identity-module domain invariants', () => {
  it('ships 5 strictly women-only calibrated body/pose presets with bundled WebPs <= 300 KiB', async () => {
    expect(FEMALE_BODY_PRESETS).toHaveLength(5);
    expect(DEFAULT_FEMALE_BODY_PRESET_ID).toBe('female_164_standard');
    expect(DEFAULT_MODULE_MODEL_ID).toBe('gpt-image-2.6');
    expect(DEFAULT_MODULE_MODEL_VERSION).toBe('sunburst');
    expect(DEFAULT_MODULE_RESOLUTION).toBe('2K');

    const ids = new Set<string>();
    const labels = new Set<string>();
    const forbiddenTerms = ['男', '男性', '男装', '男士', 'male', 'menswear', '宠物替身'];

    for (const preset of FEMALE_BODY_PRESETS) {
      expect(ids.has(preset.id)).toBe(false);
      expect(labels.has(preset.label)).toBe(false);
      ids.add(preset.id);
      labels.add(preset.label);
      expect(preset.bodyDesc).toContain('女性');
      expect(preset.label).not.toContain('·');

      for (const bad of forbiddenTerms) {
        expect(preset.bodyDesc.toLowerCase()).not.toContain(bad);
        expect(preset.label.toLowerCase()).not.toContain(bad);
      }

      for (const fileName of [preset.bodyFileName, preset.poseFileName]) {
        const file = bunRuntime.file(
          new URL(`../../../../assets/starmiro/modules/${fileName}`, import.meta.url),
        );
        expect(await file.exists()).toBe(true);
        expect(file.size).toBeGreaterThan(1024);
        expect(file.size).toBeLessThanOrEqual(300 * 1024);
      }
    }
    expect(getFemaleBodyPreset('unknown_id').id).toBe('female_164_standard');
  });

  it('builds standardized prompts <= 2000 runes with anti-mannequin lock and zero middle dots', () => {
    const prompts = [
      buildModuleFaceCardPrompt(false),
      buildModuleFaceCardPrompt(true),
      buildModuleBaseFullbodyPrompt('female_164_standard'),
      buildModulePoseFusionPrompt('female_168_balanced'),
      buildModuleOutfitCardPrompt('针织开衫与百褶裙'),
      buildModuleStylingCompositePrompt({
        bodyPresetId: 'female_164_curvy',
        hasCustomCostumeImage: true,
        extraSlotOrder: ['scene', 'accessory'],
        stylingRecipePrompt: '法式温柔妆造，自然柔光。',
      }),
      buildModuleStylingCompositePrompt({
        bodyPresetId: 'female_175_tall',
        hasCustomCostumeImage: false,
        stylingRecipePrompt: 'A'.repeat(2500),
      }),
    ];

    for (const p of prompts) {
      expect(Array.from(p).length).toBeLessThanOrEqual(MODULE_PROMPT_MAX_RUNES);
      expect(p).not.toContain('·');
      expect(p).not.toContain('男装');
      expect(p).not.toContain('男士');
      expect(p).not.toContain('宠物替身');
    }

    expect(buildModuleBaseFullbodyPrompt('female_164_standard')).toContain(
      MODULE_ANTI_MANNEQUIN_DIRECTIVE,
    );
    const tryOnWithCostume = buildModuleStylingCompositePrompt({
      bodyPresetId: 'female_164_curvy',
      hasCustomCostumeImage: true,
      extraSlotOrder: ['scene'],
      stylingRecipePrompt: '韩系淡妆',
    });
    expect(tryOnWithCostume).toContain(MODULE_ANTI_MANNEQUIN_DIRECTIVE);
    expect(tryOnWithCostume).toContain('【图 2：服装、鞋饰与道具 1:1 锁定】');
    expect(tryOnWithCostume).toContain('【图 3：人脸与发型锁定】');
    expect(tryOnWithCostume).toContain('图 4 仅作场景参考');
    expect(tryOnWithCostume).toContain('暗部黑位');
    expect(tryOnWithCostume).toContain('反色晕染');
    expect(tryOnWithCostume).not.toContain('纯白无影棚背景（#FFFFFF）');

    const tryOnWithoutCostume = buildModuleStylingCompositePrompt({
      bodyPresetId: 'female_158_petite',
      hasCustomCostumeImage: false,
    });
    expect(tryOnWithoutCostume).toContain('纯白无影棚背景（#FFFFFF）');
    expect(tryOnWithoutCostume).toContain('【图 2：人脸与发型锁定】');
    expect(tryOnWithoutCostume).not.toContain('【图 3：人脸与发型锁定】');

    expect(hasRealSceneIntentInPrompt('真实木框玻璃窗旁旧咖啡馆餐桌')).toBe(true);
    expect(hasRealSceneIntentInPrompt('深灰城市柏油路面与白色道路标线')).toBe(true);
    expect(hasRealSceneIntentInPrompt('纯白无影棚背景（#FFFFFF）咖啡馆风格服装')).toBe(false);
    expect(hasRealSceneIntentInPrompt('')).toBe(false);

    const tryOnWithRecipeScene = buildModuleStylingCompositePrompt({
      bodyPresetId: 'female_164_standard',
      hasCustomCostumeImage: false,
      stylingRecipePrompt: '午后咖啡馆窗边自然光实拍',
    });
    expect(tryOnWithRecipeScene).not.toContain('纯白无影棚背景（#FFFFFF）');
    expect(tryOnWithRecipeScene).toContain('严禁强行保留纯白棚拍底色');

    const tryOnWithSceneSelection = buildModuleStylingCompositePrompt({
      bodyPresetId: 'female_164_standard',
      hasCustomCostumeImage: false,
      hasSceneSelection: true,
    });
    expect(tryOnWithSceneSelection).not.toContain('纯白无影棚背景（#FFFFFF）');
    expect(tryOnWithSceneSelection).toContain('环境色温反色');

    // Default plain-outfit fallback prevents grey mannequin bodysuit/barefoot leaks
    expect(hasCostumeIntentInPrompt('复古水洗丹宁女装穿搭')).toBe(true);
    expect(hasCostumeIntentInPrompt('女性利落极简廓形西装穿搭')).toBe(true);
    expect(hasCostumeIntentInPrompt('高雅端庄适合礼服与晚宴')).toBe(false);
    expect(hasCostumeIntentInPrompt('深色衣物边缘自然融入环境阴影')).toBe(false);
    expect(hasCostumeIntentInPrompt('')).toBe(false);

    expect(tryOnWithCostume).not.toContain(MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE);
    expect(tryOnWithoutCostume).toContain(MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE);
    expect(
      buildModuleStylingCompositePrompt({
        bodyPresetId: 'female_164_standard',
        hasCustomCostumeImage: false,
        stylingRecipePrompt: '发型采用编发盘髻（高雅端庄适合礼服与晚宴）',
      }),
    ).toContain(MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE);
    expect(
      buildModuleStylingCompositePrompt({
        bodyPresetId: 'female_164_standard',
        hasCustomCostumeImage: false,
        hasCostumeSelection: true,
        stylingRecipePrompt: '韩系淡妆',
      }),
    ).not.toContain(MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE);
    expect(
      buildModuleStylingCompositePrompt({
        bodyPresetId: 'female_164_standard',
        hasCustomCostumeImage: false,
        stylingRecipePrompt: '复古水洗丹宁女装穿搭',
      }),
    ).not.toContain(MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE);

    expect(
      buildModuleLegacyStylingCompositePrompt({
        bodyPresetId: 'female_164_standard',
        hasPoseRef: true,
        poseImageIndex: 2,
        stylingRecipePrompt: '发型采用中分内扣短波波',
      }),
    ).toContain(MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE);
    expect(
      buildModuleLegacyStylingCompositePrompt({
        bodyPresetId: 'female_164_standard',
        hasPoseRef: true,
        poseImageIndex: 2,
        hasCostumeRef: true,
        stylingRecipePrompt: '发型采用中分内扣短波波',
      }),
    ).not.toContain(MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE);
    expect(
      buildModuleLegacyStylingCompositePrompt({
        bodyPresetId: 'female_164_standard',
        hasPoseRef: true,
        poseImageIndex: 2,
        hasCostumeSelection: true,
        stylingRecipePrompt: '女性利落极简廓形西装穿搭',
      }),
    ).not.toContain(MODULE_DEFAULT_PLAIN_OUTFIT_DIRECTIVE);
  });

  it('strictly excludes cold-grey mannequin cards from video motion references', () => {
    const mod = makeSampleModule();
    expect(isIdentityModule(mod)).toBe(true);
    expect(MODULE_CARD_ORDER).toEqual(['base_fullbody', 'face', 'body_mannequin', 'pose_mannequin']);

    const humanCards = resolveModuleVideoHumanCards(mod);
    expect(humanCards.map((c) => c.slot)).toEqual(['face', 'base_fullbody']);

    const plan = buildMotionReferencePlan({ identity: mod });
    const urls = plan.map((p) => p.remoteUrl ?? String(p.assetModule ?? p.localUri ?? ''));
    expect(urls).toContain('https://cdn.example.com/face.png');
    expect(urls).toContain('https://cdn.example.com/fullbody.png');
    expect(urls).not.toContain('101');
    expect(urls).not.toContain('102');

    const submitted = plan.map((item) => ({ item, imageIndex: item.imageIndex }));
    expect(buildMotionImageTags(submitted, plan.length)).toEqual(['人脸标准卡', '素衣全身卡']);
    const prompt = compileRemakePrompt(
      DEFAULT_STYLE_OVERRIDES,
      {},
      motionPromptReferences(submitted),
    );
    expect(prompt).toBe('');
  });

  it('reconciles two-phase module generation tasks and triggers step 2 cleanly', () => {
    const pendingModule = makeSampleModule({
      previewAsset: 'https://cdn.example.com/src_front.jpg',
      module: {
        bodyPresetId: 'female_164_standard',
        modelId: 'gpt-image-2.6',
        modelVersion: 'sunburst',
        resolution: '2K',
        sourceFrontUri: 'https://cdn.example.com/src_front.jpg',
        sourceFrontRemoteUrl: 'https://cdn.example.com/src_front.jpg',
        cards: {
          face: {
            slot: 'face',
            label: '人脸标准',
            aspectRatio: '2:3',
            status: 'running',
            taskId: 't_face',
          },
          base_fullbody: {
            slot: 'base_fullbody',
            label: '素衣全身',
            aspectRatio: '2:3',
            status: 'pending',
          },
          body_mannequin: {
            slot: 'body_mannequin',
            label: '身材标尺',
            aspectRatio: '1:1',
            status: 'ready',
            uri: 101,
            isPreset: true,
          },
          pose_mannequin: {
            slot: 'pose_mannequin',
            label: '姿态白模',
            aspectRatio: '2:3',
            status: 'ready',
            uri: 102,
            isPreset: true,
          },
        },
      },
    });

    expect(Array.from(collectModuleSubTaskIds([pendingModule]))).toEqual(['t_face']);

    const step1DoneTask = {
      task_id: 't_face',
      kind: 'styling',
      status: 'succeeded',
      progress: 100,
      image_uri: 'https://cdn.example.com/face_done.png',
    } as InfluencerTask;

    const r1 = reconcileModuleIdentitiesWithTasks([pendingModule], [step1DoneTask]);
    expect(r1.changed).toBe(true);
    expect(r1.modulesReadyForFullbody).toHaveLength(1);
    expect(r1.newlyCompletedModules).toHaveLength(0);
    expect(r1.identities[0].module?.cards.face?.status).toBe('ready');
    expect(r1.identities[0].module?.cards.face?.remoteUrl).toBe('https://cdn.example.com/face_done.png');

    const withStep2Task: StreamerIdentity = {
      ...r1.identities[0],
      module: {
        ...r1.identities[0].module!,
        cards: {
          ...r1.identities[0].module!.cards,
          base_fullbody: {
            slot: 'base_fullbody',
            label: '素衣全身',
            aspectRatio: '2:3',
            status: 'running',
            taskId: 't_full',
          },
        },
      },
    };
    const step2DoneTask = {
      task_id: 't_full',
      kind: 'styling',
      status: 'succeeded',
      progress: 100,
      image_uri: 'https://cdn.example.com/full_done.png',
    } as InfluencerTask;
    const r2 = reconcileModuleIdentitiesWithTasks([withStep2Task], [step1DoneTask, step2DoneTask]);
    expect(r2.newlyCompletedModules).toHaveLength(1);
    expect(r2.identities[0].previewAsset).toBe('https://cdn.example.com/full_done.png');

    const step2FailedTask = {
      task_id: 't_full',
      kind: 'styling',
      status: 'failed',
      progress: 0,
      fail_reason: '审核未通过',
    } as InfluencerTask;
    const r3 = reconcileModuleIdentitiesWithTasks([withStep2Task], [step2FailedTask]);
    expect(r3.identities[0].module?.cards.base_fullbody?.status).toBe('failed');
    expect(r3.identities[0].module?.cards.base_fullbody?.failReason).toBe('审核未通过');
  });

  it('normalizes names, deduplicates suggestions, quotes 2x per-card credits, and saves active card overrides', () => {
    expect(normalizeIdentityModuleName('  开播·日常   形象模组超长名称测试1234567890  ')).toHaveLength(24);
    expect(normalizeIdentityModuleName('开播·日常')).toBe('开播 日常');
    expect(suggestModuleName('female_164_standard', [])).toBe('我的形象 164');
    expect(suggestModuleName('female_164_standard', ['我的形象 164'])).toBe('我的形象 164 2');

    const perCard = quoteIdentityGenerationCredits({
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
    });
    const modCredits = quoteIdentityModuleCredits({
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
    });
    expect(modCredits).toBe(Math.round(perCard * 2 * 100) / 100);

    const mod = makeSampleModule();
    const saveTarget = resolveIdentitySaveTarget(mod, false, {
      source: 'https://cdn.example.com/face.png',
      label: '开播日常模组-人脸标准',
    });
    expect(saveTarget?.source).toBe('https://cdn.example.com/face.png');
    expect(saveTarget?.label).toBe('开播日常模组-人脸标准');
  });

  it('gates mode: "retouch" and 2:3 ratio cleanly between legacy and modern Gateways', () => {
    const legacyCaps: StylingCapabilityOptions = {
      defaultModel: 'gpt-image-2.6',
      aspectRatios: ['3:4', '9:16', '1:1', '16:9'],
      defaultAspectRatio: '3:4',
      framings: ['closeup', 'half_body', 'full_body'],
      defaultFraming: 'half_body',
      referenceSlots: ['costume', 'pose', 'scene', 'style', 'accessory', 'furniture', 'animal', 'hair'],
      maxSubjectImages: 3,
      maxReferenceImages: 7,
      maxPromptCharacters: 2000,
      models: [
        {
          id: 'gpt-image-2.6',
          available: true,
          versions: ['flare', 'sunburst'],
          defaultVersion: 'flare',
          maxReferenceImages: 7,
          resolutions: ['1K', '2K'],
          defaultResolution: '1K',
          aspectRatios: ['3:4', '9:16', '1:1', '16:9'],
        },
      ],
    };
    const modernCaps: StylingCapabilityOptions = {
      ...legacyCaps,
      modes: ['styling', 'retouch'],
      aspectRatios: ['2:3', '3:4', '9:16'],
      models: [
        {
          ...legacyCaps.models[0],
          aspectRatios: ['2:3', '3:4', '9:16'],
        },
      ],
    };

    expect(resolveModuleStylingGatewayCaps(undefined)).toEqual({
      supportsRetouchMode: false,
      aspectRatio: '3:4',
    });
    expect(resolveModuleStylingGatewayCaps(legacyCaps)).toEqual({
      supportsRetouchMode: false,
      aspectRatio: '3:4',
    });
    expect(resolveModuleStylingGatewayCaps(modernCaps)).toEqual({
      supportsRetouchMode: true,
      aspectRatio: '2:3',
    });

    const legacyFace = buildModuleCardStylingRequest({
      slot: 'face',
      requestId: 'styl_face_legacy',
      bodyPresetId: 'female_164_standard',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
      caps: legacyCaps,
      frontUrl: 'https://cdn.example.com/front.jpg',
      extraUrl: 'https://cdn.example.com/side.jpg',
    });
    expect(legacyFace.mode).toBeUndefined();
    expect('mode' in legacyFace).toBe(false);
    expect(legacyFace.framing).toBe('half_body');
    expect(legacyFace.aspect_ratio).toBe('3:4');
    expect(legacyFace.subject_images).toEqual([
      'https://cdn.example.com/front.jpg',
      'https://cdn.example.com/side.jpg',
    ]);
    expect(legacyFace.references).toEqual([]);
    expect(legacyFace.prompt).toContain('3:4 竖幅');

    const legacyFull = buildModuleCardStylingRequest({
      slot: 'base_fullbody',
      requestId: 'styl_full_legacy',
      bodyPresetId: 'female_164_curvy',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
      caps: legacyCaps,
      faceUrl: 'https://cdn.example.com/face.png',
      poseUrl: 'https://cdn.example.com/pose.webp',
    });
    expect('mode' in legacyFull).toBe(false);
    expect(legacyFull.framing).toBe('full_body');
    expect(legacyFull.aspect_ratio).toBe('3:4');
    expect(legacyFull.subject_images).toEqual(['https://cdn.example.com/face.png']);
    expect(legacyFull.references).toEqual([
      { slot: 'pose', url: 'https://cdn.example.com/pose.webp', title: '身材姿态白模' },
    ]);
    expect(legacyFull.prompt).toContain('【图 1：人脸与发型锁定】');
    expect(legacyFull.prompt).toContain('【图 2：姿态、身高体型与头颈比例锁定】');
    expect(legacyFull.prompt).toContain('图 2 仅作为姿态、身高与体型围度的结构参考');
    expect(legacyFull.prompt).not.toContain('·');

    const modernFull = buildModuleCardStylingRequest({
      slot: 'base_fullbody',
      requestId: 'styl_full_modern',
      bodyPresetId: 'female_164_curvy',
      modelId: 'gpt-image-2.6',
      modelVersion: 'sunburst',
      resolution: '2K',
      caps: modernCaps,
      faceUrl: 'https://cdn.example.com/face.png',
      poseUrl: 'https://cdn.example.com/pose.webp',
    });
    expect(modernFull.mode).toBe('retouch');
    expect(modernFull.framing).toBeUndefined();
    expect(modernFull.aspect_ratio).toBe('2:3');
    expect(modernFull.subject_images).toEqual([
      'https://cdn.example.com/pose.webp',
      'https://cdn.example.com/face.png',
    ]);
    expect(modernFull.references).toEqual([]);
    expect(modernFull.prompt).toContain('2:3 竖幅');

    const legacyCompositeWithCostume = buildModuleLegacyStylingCompositePrompt({
      bodyPresetId: 'female_164_standard',
      hasPoseRef: true,
      poseImageIndex: 3,
      hasSceneRef: true,
      stylingRecipePrompt: '法式茶歇裙',
    });
    expect(legacyCompositeWithCostume).toContain('【图 1：人脸与发型锁定】');
    expect(legacyCompositeWithCostume).toContain('【图 3：姿态、身高体型与头颈比例锁定】');
    expect(legacyCompositeWithCostume).toContain('图 3 仅作为姿态、身高与体型围度的结构参考');
    expect(legacyCompositeWithCostume).toContain('法式茶歇裙');
    expect(legacyCompositeWithCostume).not.toContain('·');

    const legacyCompositeCustomPose = buildModuleLegacyStylingCompositePrompt({
      bodyPresetId: 'female_164_standard',
      hasPoseRef: false,
      stylingRecipePrompt: '自然站姿',
    });
    expect(legacyCompositeCustomPose).not.toContain('防白模串味');
    expect(Array.from(buildModuleLegacyBaseFullbodyPrompt('female_175_tall')).length).toBeLessThanOrEqual(
      MODULE_PROMPT_MAX_RUNES,
    );
  });

  it('deduplicates repeated body-preset tokens when formatting module summary labels', () => {
    const cases: [string, Parameters<typeof formatIdentityModuleSummaryLabel>[1], string][] = [
      ['我的形象 164', 'female_164_standard', '我的形象 164 匀称'],
      ['我的形象 164 2', 'female_164_curvy', '我的形象 164 2 丰润'],
      ['我的形象 164 匀称', 'female_164_standard', '我的形象 164 匀称'],
      ['开播日常模组', 'female_168_balanced', '开播日常模组 168 舒展'],
      ['我的形象 1640', 'female_164_standard', '我的形象 1640 164 匀称'],
      ['164cm 日常', 'female_164_standard', '164cm 日常 匀称'],
      ['  ', 'female_158_petite', '158 娇小'],
    ];

    for (const [name, presetId, expected] of cases) {
      const result = formatIdentityModuleSummaryLabel(name, presetId);
      expect(result).toBe(expected);
      expect(result).not.toContain('·');
    }
  });
});
