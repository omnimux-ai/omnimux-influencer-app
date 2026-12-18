import { describe, expect, it } from 'bun:test';
import {
  ALBUM_IMPORT_MAKEUP_LABEL,
  ALBUM_IMPORT_POLISH_LABEL,
} from '../identity-import';
import {
  CUSTOM_STYLE_OVERRIDE_ID,
  DEFAULT_STYLE_OVERRIDES,
  FOLLOW_STYLE_OVERRIDE_ID,
  FORBIDDEN_MOTION_EDIT_WORDS,
  REMAKE_CUSTOM_MAX_IMAGES,
  REMAKE_CUSTOM_PROMPT_MAX_LENGTH,
  REMAKE_CUSTOM_REFERENCE_GENERIC_DIRECTIVE,
  REMAKE_CUSTOM_REFERENCE_SLOT_DIRECTIVES,
  REMAKE_RELIGHTING_FUSION_DIRECTIVE,
  VIDEO_REALISM_FIDELITY_ANCHOR,
  applyStyleCustomImage,
  applyStyleOverrideState,
  buildMotionReferencePlan,
  buildRemakePresetPromptText,
  compileRemakePrompt,
  computeRemainingRemakeCustomImageSlots,
  countIdentityShots,
  countOmittedCustomRefImages,
  getFollowStyleDimensions,
  hasCustomStyleOverrides,
  hasRemakeCustomDraft,
  isPlayableVideoThumbnailUri,
  parseExtractLink,
  pinDefaultIdentityFirst,
  prepareRemakeStyleReferences,
  removeStyleCustomImageState,
  resolveActiveRemakeIdentity,
  resolveMediaSlotSource,
  resolveNextSelectedIdentityId,
  resolveRemakeMakeupDirective,
  resolveRemakeMotionMode,
  resolveRemakePolishDirective,
} from '../remake-recipe';
import { groupAdaptiveGridRows } from '../work-preview';

describe('converged motion MVP remake recipe', () => {
  it('converges all remake combinations onto gateway motion mode', () => {
    expect(resolveRemakeMotionMode(DEFAULT_STYLE_OVERRIDES)).toBe('motion');
    expect(hasCustomStyleOverrides(DEFAULT_STYLE_OVERRIDES)).toBe(false);

    const outfitOnly = { ...DEFAULT_STYLE_OVERRIDES, outfit: 'velvet' };
    expect(resolveRemakeMotionMode(outfitOnly)).toBe('motion');
    expect(hasCustomStyleOverrides(outfitOnly)).toBe(true);

    const sceneOverride = { ...DEFAULT_STYLE_OVERRIDES, outfit: 'silk', scene: 'beach' };
    expect(resolveRemakeMotionMode(sceneOverride)).toBe('motion');
  });

  it('compiles @图片1..N only for identity and manual custom images while keeping presets prompt-only', () => {
    const plan = buildMotionReferencePlan({
      identity: {
        id: 'id_test',
        shots: { front: 'https://files.omnimux.ai/front.jpg', half: 'file:///half.jpg' },
        remoteShots: { front: 'https://files.omnimux.ai/front.jpg' },
        previewAsset: 'https://files.omnimux.ai/front.jpg',
      },
      styleRefs: [
        { dim: 'outfit', label: '自选服装', localUri: 'file:///custom-outfit.jpg' },
        { dim: 'scene', label: '自选场景', remoteUrl: 'https://files.omnimux.ai/custom-scene.jpg' },
      ],
      customRefs: [
        { id: 'c1', label: '定制发饰', uri: 'file:///custom.png' },
      ],
    });

    expect(plan).toHaveLength(5);
    expect(plan[0]).toMatchObject({ imageIndex: 1, kind: 'identity', roleLabel: '主出镜形象' });
    expect(plan[1]).toMatchObject({ imageIndex: 2, kind: 'identity', roleLabel: '人物多视角参考' });
    expect(plan[2]).toMatchObject({ imageIndex: 3, kind: 'style', roleLabel: '服装参考', detail: '自选服装' });
    expect(plan[3]).toMatchObject({ imageIndex: 4, kind: 'style', roleLabel: '场景参考', detail: '自选场景' });
    expect(plan[4]).toMatchObject({ imageIndex: 5, kind: 'custom', roleLabel: '自定义参考图' });

    const prompt = compileRemakePrompt(
      {
        name: '替换·晚宴本尊',
        polishLabel: '冷白通透',
        makeupLabel: '财阀千金',
        has360: true,
      },
      {
        ...DEFAULT_STYLE_OVERRIDES,
        outfit: CUSTOM_STYLE_OVERRIDE_ID,
        hair: 'wave',
        scene: CUSTOM_STYLE_OVERRIDE_ID,
      },
      {
        outfit: '自选服装',
        hair: '法式波浪（蓬松侧分法式大波浪长卷发）',
        scene: '自选场景',
      },
      plan,
    );

    expect(prompt).toContain('@图片1');
    expect(prompt).toContain('人物多视角参考 @图片2');
    expect(prompt).toContain('服装参考 @图片3（自选服装）');
    expect(prompt).toContain('场景参考 @图片4（自选场景）');
    expect(prompt).toContain('自定义参考图 @图片5（定制发饰）');
    expect(prompt).toContain('360° 一致性');
    expect(prompt).toContain('服装以 @图片3 为准');
    expect(prompt).toContain('场景以 @图片4 为准');
    expect(prompt).toContain('发型采用 法式波浪（蓬松侧分法式大波浪长卷发）');
    expect(prompt).not.toContain('发型参考 @图片');
    expect(prompt).not.toContain('参考参考');
    expect(prompt).not.toContain('·');
    for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
      expect(prompt).not.toContain(word);
    }
  });

  it('deduplicates repeated custom style URLs and enforces the 10-image gateway cap', () => {
    const customRefs = Array.from({ length: 12 }, (_, idx) => ({
      id: `c_${idx}`,
      label: `图${idx}`,
      uri: `https://files.omnimux.ai/custom-${idx}.jpg`,
    }));

    const sharedUrl = 'https://files.omnimux.ai/shared-custom.jpg';
    const plan = buildMotionReferencePlan({
      identity: {
        id: 'id_cap',
        shots: { front: 'https://files.omnimux.ai/front.jpg' },
        previewAsset: 'https://files.omnimux.ai/front.jpg',
      },
      styleRefs: [
        { dim: 'outfit', label: '自选服装', remoteUrl: sharedUrl },
        { dim: 'scene', label: '同图场景', remoteUrl: sharedUrl },
      ],
      customRefs,
    });

    expect(plan).toHaveLength(10);
    expect(plan.filter((item) => item.remoteUrl === sharedUrl)).toHaveLength(1);
    expect(plan[9].imageIndex).toBe(10);
  });

  it('counts captured streamer angles across front, half, full, and side_full slots', () => {
    expect(countIdentityShots({})).toBe(0);
    expect(countIdentityShots({ front: 'file://front.jpg' })).toBe(1);
    expect(
      countIdentityShots({
        front: 'file://a.jpg',
        half: 12,
        full: 'file://b.jpg',
        side_full: 'file://c.jpg',
      }),
    ).toBe(4);
  });

  it('includes side_full 4th shot, prioritizes generated preview, and adds anti-split-screen guidance for multi-panel view modes', () => {
    const plan = buildMotionReferencePlan({
      identity: {
        id: 'id_gen_mv',
        sourceType: 'generated',
        viewMode: 'turnaround_3',
        previewAsset: 'https://files.omnimux.ai/turnaround-3.png',
        shots: {
          front: 'https://files.omnimux.ai/front.jpg',
          half: 'https://files.omnimux.ai/half.jpg',
          full: 'https://files.omnimux.ai/full.jpg',
          side_full: 'https://files.omnimux.ai/side-full.jpg',
        },
        remoteShots: {
          front: 'https://files.omnimux.ai/front.jpg',
          half: 'https://files.omnimux.ai/half.jpg',
          full: 'https://files.omnimux.ai/full.jpg',
          side_full: 'https://files.omnimux.ai/side-full.jpg',
        },
      },
    });

    expect(plan).toHaveLength(5);
    expect(plan[0]).toMatchObject({
      imageIndex: 1,
      remoteUrl: 'https://files.omnimux.ai/turnaround-3.png',
      roleLabel: '主出镜形象',
    });
    expect(plan[4]).toMatchObject({
      imageIndex: 5,
      slot: 'side_full',
      roleLabel: '人物多视角参考',
      detail: '侧全身',
    });

    const prompt = compileRemakePrompt(
      {
        name: '三视图女主',
        polishLabel: '三视图',
        makeupLabel: 'Nano Banana 3',
        has360: false,
        viewMode: 'turnaround_3',
      },
      DEFAULT_STYLE_OVERRIDES,
      {},
      plan,
    );

    expect(prompt).toContain('人物多视角参考 @图片5（侧全身）');
    expect(prompt).toContain('禁止分屏或白底拼接布局');
    expect(prompt).not.toContain('·');
    for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
      expect(prompt).not.toContain(word);
    }
  });

  it('maps album-imported polish label to natural prompt wording and includes local multi-angle shots', () => {
    const plan = buildMotionReferencePlan({
      identity: {
        id: 'id_album_demo',
        sourceType: 'photo',
        shots: {
          front: 'file:///Documents/starmiro-identities/id_album_demo-front.jpg',
          half: 'file:///Documents/starmiro-identities/id_album_demo-half.png',
          full: 'file:///Documents/starmiro-identities/id_album_demo-full.webp',
        },
        previewAsset: 'file:///Documents/starmiro-identities/id_album_demo-front.jpg',
      },
    });

    expect(plan).toHaveLength(3);
    expect(plan.map((item) => item.localUri)).toEqual([
      'file:///Documents/starmiro-identities/id_album_demo-front.jpg',
      'file:///Documents/starmiro-identities/id_album_demo-half.png',
      'file:///Documents/starmiro-identities/id_album_demo-full.webp',
    ]);

    const prompt = compileRemakePrompt(
      {
        name: '相册形象 1',
        polishLabel: ALBUM_IMPORT_POLISH_LABEL,
        makeupLabel: ALBUM_IMPORT_MAKEUP_LABEL,
        has360: false,
      },
      DEFAULT_STYLE_OVERRIDES,
      {},
      plan,
    );

    expect(prompt).toContain('画面质感保持 原图自然保真');
    expect(prompt).not.toContain(`精修质感保持 ${ALBUM_IMPORT_POLISH_LABEL}`);
    expect(prompt).toContain('人物多视角参考 @图片2');
    expect(prompt).toContain('人物多视角参考 @图片3');
  });

  it('parses all 8 platforms, share text, direct URLs, and rejects empty input', () => {
    const empty = parseExtractLink('   ');
    expect(empty.ok).toBe(false);

    const dy = parseExtractLink('复制打开抖音 https://v.douyin.com/starmiro-demo/');
    expect(dy).toMatchObject({ ok: true, platform: '抖音', platformKey: 'douyin', presetKey: 'kpop' });

    const wx = parseExtractLink('https://weixin.qq.com/sph/APtsHSVBEW');
    expect(wx).toMatchObject({ ok: true, platform: '视频号', platformKey: 'wechat_channels', presetKey: 'gala' });

    const xhs = parseExtractLink('http://xhslink.com/abc123');
    expect(xhs).toMatchObject({ ok: true, platform: '小红书', platformKey: 'xiaohongshu', presetKey: 'knit' });

    const ks = parseExtractLink('https://v.kuaishou.com/demo');
    expect(ks).toMatchObject({ ok: true, platform: '快手', platformKey: 'kuaishou', presetKey: 'beach' });

    const tt = parseExtractLink('https://www.tiktok.com/@tiktok/video/7350810998023949599');
    expect(tt).toMatchObject({ ok: true, platform: 'TikTok', platformKey: 'tiktok', presetKey: 'kpop' });

    const bili = parseExtractLink('https://www.bilibili.com/video/BV1M1421t7hT');
    expect(bili).toMatchObject({ ok: true, platform: 'B站', platformKey: 'bilibili', presetKey: 'gala' });

    const ig = parseExtractLink('https://www.instagram.com/reel/DgvENhohMuK/');
    expect(ig).toMatchObject({ ok: true, platform: 'Instagram', platformKey: 'instagram', presetKey: 'beach' });

    const xPost = parseExtractLink('https://x.com/i/status/2132239928612499827');
    expect(xPost).toMatchObject({ ok: true, platform: 'X', platformKey: 'x', presetKey: 'knit' });

    const generic = parseExtractLink('https://example.com/video.mp4');
    expect(generic).toMatchObject({ ok: true, platform: '直链', platformKey: 'direct', presetKey: 'gala' });
  });

  it('honors explicit null removal for single-select remake identity and falls back when stale', () => {
    const items = [{ id: 'id_a' }, { id: 'id_b' }];
    expect(resolveActiveRemakeIdentity(items, null, 'id_a')).toBeNull();
    expect(resolveActiveRemakeIdentity(items, 'id_b', 'id_a')).toEqual({ id: 'id_b' });
    expect(resolveActiveRemakeIdentity(items, 'id_missing', 'id_b')).toEqual({ id: 'id_b' });
    expect(resolveActiveRemakeIdentity(items, 'id_missing', 'id_gone')).toEqual({ id: 'id_a' });
    expect(resolveActiveRemakeIdentity([], 'id_a', 'id_a')).toBeNull();

    expect(resolveNextSelectedIdentityId(items, null, 'id_a')).toBeNull();
    expect(resolveNextSelectedIdentityId(items, 'id_b', 'id_a')).toBe('id_b');
    expect(resolveNextSelectedIdentityId(items, 'id_missing', 'id_a')).toBe('id_a');
  });

  it('resolves slot visual sources across local assets, remote covers, video thumbnails, and fallbacks', () => {
    expect(resolveMediaSlotSource({ imageSource: 42 })).toEqual({
      kind: 'image',
      source: 42,
      key: 'img:42',
      isRemote: false,
    });

    expect(
      resolveMediaSlotSource({
        imageSource: 'https://files.omnimux.ai/cover.jpg',
        videoUri: 'https://files.omnimux.ai/clip.mp4',
      }),
    ).toEqual({
      kind: 'image',
      source: 'https://files.omnimux.ai/cover.jpg',
      key: 'img:https://files.omnimux.ai/cover.jpg',
      isRemote: true,
    });

    expect(
      resolveMediaSlotSource({
        imageSource: 'https://files.omnimux.ai/cover.jpg',
        imageFailed: true,
        videoUri: 'https://files.omnimux.ai/clip.mp4',
      }),
    ).toEqual({
      kind: 'video_thumbnail',
      uri: 'https://files.omnimux.ai/clip.mp4',
      key: 'vid:https://files.omnimux.ai/clip.mp4',
    });

    expect(
      resolveMediaSlotSource({
        imageSource: undefined,
        videoUri: 'file:///var/mobile/clip.mp4',
      }),
    ).toEqual({
      kind: 'video_thumbnail',
      uri: 'file:///var/mobile/clip.mp4',
      key: 'vid:file:///var/mobile/clip.mp4',
    });

    expect(isPlayableVideoThumbnailUri('mock://demo.mp4')).toBe(false);
    expect(
      resolveMediaSlotSource({
        imageSource: undefined,
        videoUri: 'mock://demo.mp4',
        fallbackImageSource: 101,
      }),
    ).toEqual({
      kind: 'fallback_image',
      source: 101,
      key: 'fb:101',
      isRemote: false,
    });

    expect(
      resolveMediaSlotSource({
        imageSource: 'https://files.omnimux.ai/broken.jpg',
        imageFailed: true,
        videoUri: 'file:///broken.mp4',
        videoThumbFailed: true,
      }),
    ).toEqual({ kind: 'empty' });
  });

  it('replaces follow-original per category with custom image and tags materials and prompt by category', () => {
    const outfitCustom = {
      id: 'style_outfit_1',
      dim: 'outfit' as const,
      label: '自选服装',
      uri: 'file:///outfit-custom.jpg',
    };
    const sceneCustom = {
      id: 'style_scene_2',
      dim: 'scene' as const,
      label: '自选场景',
      uri: 'https://files.omnimux.ai/scene-custom.png',
    };

    const step1 = applyStyleCustomImage(DEFAULT_STYLE_OVERRIDES, {}, 'outfit', outfitCustom);
    expect(step1.styleOverrides.outfit).toBe(CUSTOM_STYLE_OVERRIDE_ID);
    expect(step1.styleCustomImages.outfit).toEqual(outfitCustom);

    const step2 = applyStyleCustomImage(step1.styleOverrides, step1.styleCustomImages, 'scene', sceneCustom);
    expect(step2.styleOverrides.scene).toBe(CUSTOM_STYLE_OVERRIDE_ID);

    // Switching to a built-in preset preserves the uploaded custom photo in that category
    const switched = applyStyleOverrideState(step2.styleOverrides, step2.styleCustomImages, 'outfit', 'velvet');
    expect(switched.styleOverrides.outfit).toBe('velvet');
    expect(switched.styleCustomImages.outfit).toEqual(outfitCustom);

    // Explicitly selecting "follow" clears the category custom image
    const clearedToFollow = applyStyleOverrideState(step2.styleOverrides, step2.styleCustomImages, 'outfit', 'follow');
    expect(clearedToFollow.styleOverrides.outfit).toBe('follow');
    expect(clearedToFollow.styleCustomImages.outfit).toBeUndefined();

    // Removing the custom image restores "follow" when "custom" was active
    const removed = removeStyleCustomImageState(step2.styleOverrides, step2.styleCustomImages, 'outfit');
    expect(removed.styleOverrides.outfit).toBe('follow');
    expect(removed.styleCustomImages.outfit).toBeUndefined();

    const plan = buildMotionReferencePlan({
      identity: {
        id: 'id_cat',
        shots: { front: 'https://files.omnimux.ai/front.jpg' },
        previewAsset: 'https://files.omnimux.ai/front.jpg',
      },
      styleRefs: [
        { dim: 'outfit', label: outfitCustom.label, localUri: outfitCustom.uri },
        { dim: 'scene', label: sceneCustom.label, remoteUrl: sceneCustom.uri },
      ],
    });

    expect(plan).toHaveLength(3);
    expect(plan[1]).toMatchObject({
      imageIndex: 2,
      kind: 'style',
      dim: 'outfit',
      roleLabel: '服装参考',
      detail: '自选服装',
      localUri: 'file:///outfit-custom.jpg',
      fileName: 'style-outfit-custom',
    });
    expect(plan[2]).toMatchObject({
      imageIndex: 3,
      kind: 'style',
      dim: 'scene',
      roleLabel: '场景参考',
      detail: '自选场景',
      remoteUrl: 'https://files.omnimux.ai/scene-custom.png',
      fileName: 'style-scene-custom',
    });

    const prompt = compileRemakePrompt(
      {
        name: '主播A',
        polishLabel: '冷白通透',
        makeupLabel: '财阀千金',
        has360: false,
      },
      { ...DEFAULT_STYLE_OVERRIDES, outfit: CUSTOM_STYLE_OVERRIDE_ID, hair: 'wave', scene: CUSTOM_STYLE_OVERRIDE_ID },
      { outfit: '自选服装', hair: '法式波浪（蓬松侧分法式大波浪长卷发）', scene: '自选场景' },
      plan,
    );

    expect(prompt).toContain('服装参考 @图片2（自选服装）');
    expect(prompt).toContain('服装以 @图片2 为准');
    expect(prompt).not.toContain('发型参考 @图片');
    expect(prompt).toContain('发型采用 法式波浪（蓬松侧分法式大波浪长卷发）');
    expect(prompt).toContain('场景参考 @图片3（自选场景）');
    expect(prompt).toContain('场景以 @图片3 为准');
    expect(prompt).not.toContain('·');
    for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
      expect(prompt).not.toContain(word);
    }

    const withAccessory = applyStyleCustomImage(DEFAULT_STYLE_OVERRIDES, {}, 'accessory', {
      id: 'acc-custom',
      dim: 'accessory',
      label: '配饰参考图',
      uri: 'https://files.omnimux.ai/acc-custom.png',
    });
    expect(hasCustomStyleOverrides(withAccessory.styleOverrides)).toBe(true);
    const accPlan = buildMotionReferencePlan({
      identity: {
        id: 'id_cat',
        shots: { front: 'https://files.omnimux.ai/front.jpg' },
        previewAsset: 'https://files.omnimux.ai/front.jpg',
      },
      styleRefs: [{ dim: 'accessory', label: '配饰参考图', remoteUrl: 'https://files.omnimux.ai/acc-custom.png' }],
    });
    expect(accPlan[1]).toMatchObject({
      dim: 'accessory',
      roleLabel: '配饰参考',
    });
  });

  it('pins the default identity first without mutating input or scrambling remaining order', () => {
    const original = [
      { id: 'id_a', kind: 'landscape', ratio: 16 / 9 },
      { id: 'id_b', kind: 'portrait', ratio: 3 / 4 },
      { id: 'id_c', kind: 'portrait', ratio: 3 / 4 },
      { id: 'id_d', kind: 'landscape', ratio: 16 / 9 },
    ];
    const snapshot = original.map((x) => x.id);

    const pinnedMid = pinDefaultIdentityFirst(original, 'id_c');
    expect(pinnedMid.map((x) => x.id)).toEqual(['id_c', 'id_a', 'id_b', 'id_d']);
    expect(original.map((x) => x.id)).toEqual(snapshot);

    // Works with adaptive grid layout for both portrait and landscape defaults.
    const portraitRows = groupAdaptiveGridRows(pinnedMid, {
      getKey: (item) => item.id,
      getAspectRatio: (item) => item.ratio,
    });
    expect(portraitRows[0]).toMatchObject({ kind: 'pair' });
    if (portraitRows[0]?.kind === 'pair') {
      expect(portraitRows[0].items[0].id).toBe('id_c');
    }

    const pinnedLandscape = pinDefaultIdentityFirst(original, 'id_d');
    const wideRows = groupAdaptiveGridRows(pinnedLandscape, {
      getKey: (item) => item.id,
      getAspectRatio: (item) => item.ratio,
    });
    expect(wideRows[0]).toMatchObject({ kind: 'wide', item: { id: 'id_d' } });

    // Edge cases: already first, missing/other-tab ID, empty/null, single item.
    expect(pinDefaultIdentityFirst(original, 'id_a').map((x) => x.id)).toEqual(snapshot);
    expect(pinDefaultIdentityFirst(original, 'id_other_tab').map((x) => x.id)).toEqual(snapshot);
    expect(pinDefaultIdentityFirst(original, null).map((x) => x.id)).toEqual(snapshot);
    expect(pinDefaultIdentityFirst(original, undefined).map((x) => x.id)).toEqual(snapshot);
    expect(pinDefaultIdentityFirst([], 'id_a')).toEqual([]);
    expect(pinDefaultIdentityFirst([{ id: 'only' }], 'id_a')).toEqual([{ id: 'only' }]);
  });

  it('scopes @图片1 strictly to subject identity and instructs unspecified dimensions to follow the original video', () => {
    expect(getFollowStyleDimensions(DEFAULT_STYLE_OVERRIDES)).toEqual([
      'outfit',
      'hair',
      'accessory',
      'scene',
    ]);

    const defaultPrompt = compileRemakePrompt(
      {
        name: '本人日常妆',
        polishLabel: '自然保真',
        makeupLabel: '清透淡妆',
        has360: false,
      },
      DEFAULT_STYLE_OVERRIDES,
      {},
      [{ imageIndex: 1, kind: 'identity', roleLabel: '主出镜形象' }],
    );
    expect(defaultPrompt).toContain('@图片1 仅用于锁定人物面部五官、骨相与体型特征');
    expect(defaultPrompt).toContain('服装、发型、配饰、场景严格参考原视频并按原视频实际画面完整还原');
    expect(defaultPrompt).not.toContain('风格严格参考原视频');
    expect(defaultPrompt).not.toContain('·');
    expect(defaultPrompt).not.toMatch(/不穿|不戴|不佩戴/);
    for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
      expect(defaultPrompt).not.toContain(word);
    }

    const multiPanelPrompt = compileRemakePrompt(
      {
        name: '三视图女主',
        polishLabel: '三视图',
        makeupLabel: 'Nano Banana 3',
        has360: false,
        viewMode: 'turnaround_3',
      },
      DEFAULT_STYLE_OVERRIDES,
      {},
      [{ imageIndex: 1, kind: 'identity', roleLabel: '主出镜形象' }],
    );
    expect(multiPanelPrompt).toContain('仅提取 @图片1 中人物的面部外貌与身份特征');
    expect(multiPanelPrompt).not.toContain('外貌与穿搭');
    expect(multiPanelPrompt).toContain('服装、发型、配饰、场景严格参考原视频并按原视频实际画面完整还原');
    expect(multiPanelPrompt).not.toContain('风格严格参考原视频');

    const partialOverrides = {
      ...DEFAULT_STYLE_OVERRIDES,
      outfit: 'velvet',
      scene: CUSTOM_STYLE_OVERRIDE_ID,
    };
    const partialRefs = [
      { imageIndex: 1, kind: 'identity' as const, roleLabel: '主出镜形象' },
      { imageIndex: 2, kind: 'style' as const, roleLabel: '场景参考', detail: '自选场景', dim: 'scene' as const },
    ];
    expect(getFollowStyleDimensions(partialOverrides, partialRefs)).toEqual([
      'hair',
      'accessory',
    ]);
    const partialPrompt = compileRemakePrompt(
      {
        name: '晚宴本尊',
        polishLabel: '冷白通透',
        makeupLabel: '财阀千金',
        has360: true,
      },
      partialOverrides,
      { outfit: '丝绒礼服', scene: '自选场景' },
      partialRefs,
    );
    expect(partialPrompt).toContain('服装采用 丝绒礼服');
    expect(partialPrompt).not.toContain('服装参考 @图片');
    expect(partialPrompt).toContain('场景以 @图片2 为准');
    expect(partialPrompt).toContain('发型、配饰严格参考原视频并按原视频实际画面完整还原');
    expect(partialPrompt).not.toMatch(/服装[^，]*严格参考原视频/);
    expect(partialPrompt).not.toMatch(/场景[^，]*严格参考原视频/);
    for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
      expect(partialPrompt).not.toContain(word);
    }

    const allOverridden = {
      outfit: 'velvet',
      hair: 'wave',
      accessory: 'gala_pearl',
      scene: 'gala_hall',
    };
    expect(getFollowStyleDimensions(allOverridden)).toEqual([]);
    const allOverriddenPrompt = compileRemakePrompt(
      {
        name: '全改本尊',
        polishLabel: '冷白通透',
        makeupLabel: '财阀千金',
        has360: false,
      },
      allOverridden,
      {
        outfit: '丝绒礼服',
        hair: '法式波浪',
        accessory: '晚宴珍珠',
        scene: '晚宴大厅',
      },
    );
    expect(allOverriddenPrompt).toContain('@图片1 仅用于锁定人物面部五官、骨相与体型特征');
    expect(allOverriddenPrompt).not.toContain('严格参考原视频');
    expect(FOLLOW_STYLE_OVERRIDE_ID).toBe('follow');
  });

  it('builds prompt-only preset text cleanly for catalog metadata, hairstyles, and mock presets', async () => {
    expect(
      buildRemakePresetPromptText({
        title: '蝴蝶高层次剪',
        asset: {
          id: 'hair-butterfly-layers',
          title: '蝴蝶高层次剪',
          titleEn: 'Butterfly High-Layered Cut',
          description: 'Female hairstyle reference: long butterfly layered haircut, lifted voluminous roots',
          tags: ['蝴蝶剪', '显发量'],
        },
      }),
    ).toBe('蝴蝶高层次剪（long butterfly layered haircut, lifted voluminous roots）');

    expect(
      buildRemakePresetPromptText({
        title: '蝴蝶高层次剪',
        asset: {
          id: 'hair-butterfly-layers',
          title: '蝴蝶高层次剪',
          titleEn: 'Butterfly High-Layered Cut',
        },
      }),
    ).toContain('long butterfly layered haircut');

    expect(
      buildRemakePresetPromptText({
        title: '新中式客厅（白天）',
        asset: {
          id: 'shisei-scene-e003',
          title: '新中式客厅（白天）',
          titleEn: 'Neo-Chinese Living Room (Day)',
          tags: ['shisei', 'scene', 'indoor', 'male', '新中式客厅（白天）', '居家', 'all_season', 't1', 't2', 't3', 't4', 't5'],
        },
      }),
    ).toBe('新中式客厅（白天）（Neo-Chinese Living Room (Day)，indoor，居家，t1，t2，t3）');

    expect(
      buildRemakePresetPromptText({
        title: '卡其风衣',
        asset: {
          id: 'costume-smart-trench',
          title: '卡其风衣',
          titleEn: 'Sand trench coat',
          tags: ['costume', 'trench', 'urban', 'commute', 'autumn'],
        },
      }),
    ).toBe('卡其风衣（Sand trench coat，urban，commute，autumn）');

    expect(
      buildRemakePresetPromptText({
        title: '露肩针织',
        prompt: '奶白色斜露肩细绒针织毛衣，宽松柔软剪裁与自然衣袖褶皱',
      }),
    ).toBe('露肩针织（奶白色斜露肩细绒针织毛衣，宽松柔软剪裁与自然衣袖褶皱）');

    expect(buildRemakePresetPromptText({ title: '纯标题预设' })).toBe('纯标题预设');

    const catalogUrl = new URL('../../../services/api/starmiro-catalog.ts', import.meta.url);
    const catalogSrc = await (globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }).Bun.file(catalogUrl).text();
    const presetsMatch = catalogSrc.match(/export const STYLE_PRESETS:[\s\S]*?^\};/m);
    expect(presetsMatch).not.toBeNull();
    const presetsBlock = presetsMatch![0];
    const promptMatches = Array.from(
      presetsBlock.matchAll(/id:\s*'([^']+)',\s*\n\s*name:\s*'([^']+)',\s*\n\s*prompt:\s*'([^']+)'/g),
    );
    expect(promptMatches).toHaveLength(22);

    for (const match of promptMatches) {
      const id = match[1]!;
      const name = match[2]!;
      const promptText = match[3]!;
      expect(promptText.trim().length).toBeGreaterThan(0);
      const res = prepareRemakeStyleReferences({
        mode: 'mock',
        overrides: { ...DEFAULT_STYLE_OVERRIDES, outfit: id },
        customImages: {},
        mockPresets: { outfit: [{ id, name, prompt: promptText }] },
      });
      expect(res.styleRefs).toEqual([]);
      const compiled = res.presetLabels.outfit;
      expect(compiled).toBe(`${name}（${promptText}）`);
      expect(compiled).not.toContain('·');
      expect(compiled).not.toContain('✦');
      for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
        expect(compiled).not.toContain(word);
      }
    }
  });

  it('strips identity metadata pollution, neutralizes legacy beauty polish, and compiles video realism, isolation, and relighting anchors', () => {
    expect(VIDEO_REALISM_FIDELITY_ANCHOR).not.toContain('·');
    expect(VIDEO_REALISM_FIDELITY_ANCHOR).not.toContain('✦');
    expect(REMAKE_RELIGHTING_FUSION_DIRECTIVE).not.toContain('·');
    for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
      expect(VIDEO_REALISM_FIDELITY_ANCHOR).not.toContain(word);
      expect(REMAKE_RELIGHTING_FUSION_DIRECTIVE).not.toContain(word);
      for (const dir of Object.values(REMAKE_CUSTOM_REFERENCE_SLOT_DIRECTIVES)) {
        expect(dir).not.toContain(word);
        expect(dir).not.toContain('·');
      }
    }

    const pollutedIdentities = [
      { name: '双图主播', polishLabel: '双图', makeupLabel: 'GPT Image 2.6', has360: false, viewMode: 'dual_sheet' as const },
      { name: '三视主播', polishLabel: '三视图', makeupLabel: 'Nano Banana 3', has360: false, viewMode: 'turnaround_3' as const },
      { name: '妆造主播', polishLabel: '真人妆造', makeupLabel: 'GPT Image 2.6', has360: false, viewMode: 'portrait' as const },
      { name: '实拍主播', polishLabel: '实拍采集', makeupLabel: '4 视角', has360: false },
      { name: '云端主播', polishLabel: '云端形象', makeupLabel: '已建档', has360: false },
    ];
    for (const identity of pollutedIdentities) {
      const prompt = compileRemakePrompt(identity, DEFAULT_STYLE_OVERRIDES, {}, [
        { imageIndex: 1, kind: 'identity', roleLabel: '主出镜形象' },
      ]);
      expect(prompt).not.toContain('GPT Image');
      expect(prompt).not.toContain('Nano Banana');
      expect(prompt).not.toContain('精修质感保持 双图');
      expect(prompt).not.toContain('精修质感保持 三视图');
      expect(prompt).not.toContain('精修质感保持 真人妆造');
      expect(prompt).not.toContain('精修质感保持 实拍采集');
      expect(prompt).not.toContain('精修质感保持 云端形象');
      expect(prompt).not.toContain('妆容风格采用 4 视角');
      expect(prompt).not.toContain('妆容风格采用 已建档');
      expect(prompt).toContain('画面质感保持 原图自然保真');
      expect(prompt).toContain('妆容严格延续 @图片1 原有妆面与自然质感');
      expect(prompt).toContain(VIDEO_REALISM_FIDELITY_ANCHOR);
      expect(prompt.length).toBeLessThanOrEqual(3800);
      for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
        expect(prompt).not.toContain(word);
      }
    }

    expect(resolveRemakePolishDirective('网感精修')).toBe('画面质感保持 自然写实清透');
    expect(resolveRemakePolishDirective('冷白通透')).toBe('画面质感保持 自然写实清透');
    expect(resolveRemakeMakeupDirective('纯欲水光')).toBe('妆容风格采用 纯欲水光');

    const customPlan = buildMotionReferencePlan({
      identity: {
        id: 'id_multi_angles',
        shots: {
          front: 'https://files.omnimux.ai/front.jpg',
          half: 'https://files.omnimux.ai/half.jpg',
          full: 'https://files.omnimux.ai/full.jpg',
          side_full: 'https://files.omnimux.ai/side.jpg',
        },
        previewAsset: 'https://files.omnimux.ai/front.jpg',
      },
      styleRefs: [
        { dim: 'outfit', label: '自选服装', remoteUrl: 'https://files.omnimux.ai/outfit.jpg' },
        { dim: 'scene', label: '自选场景', remoteUrl: 'https://files.omnimux.ai/scene.jpg' },
      ],
    });
    expect(customPlan[1]?.detail).toBe('半身');
    expect(customPlan[2]?.detail).toBe('全身');
    expect(customPlan[3]?.detail).toBe('侧全身');

    const customPrompt = compileRemakePrompt(
      {
        name: '实拍女子',
        polishLabel: '实拍采集',
        makeupLabel: '4 视角',
        has360: false,
      },
      {
        ...DEFAULT_STYLE_OVERRIDES,
        outfit: CUSTOM_STYLE_OVERRIDE_ID,
        scene: CUSTOM_STYLE_OVERRIDE_ID,
      },
      { outfit: '自选服装', scene: '自选场景' },
      customPlan,
    );
    expect(customPrompt).toContain('人物多视角参考 @图片2（半身）');
    expect(customPrompt).toContain('人物多视角参考 @图片3（全身）');
    expect(customPrompt).toContain('人物多视角参考 @图片4（侧全身）');
    expect(customPrompt).toContain(REMAKE_CUSTOM_REFERENCE_SLOT_DIRECTIVES.outfit);
    expect(customPrompt).toContain(REMAKE_CUSTOM_REFERENCE_SLOT_DIRECTIVES.scene);
    expect(customPrompt).toContain(REMAKE_RELIGHTING_FUSION_DIRECTIVE);
    expect(customPrompt).toContain(VIDEO_REALISM_FIDELITY_ANCHOR);
    expect(customPrompt.length).toBeLessThanOrEqual(3800);
  });

  it('compiles supplementary custom prompt and custom reference images without conflicting with followDims', () => {
    expect(hasRemakeCustomDraft({ prompt: '   ', images: [] })).toBe(false);
    expect(hasRemakeCustomDraft({ prompt: '暖调窗光', images: [] })).toBe(true);
    expect(
      hasRemakeCustomDraft({
        prompt: '',
        images: [{ uri: 'file:///c1.jpg' }],
      }),
    ).toBe(true);

    const baseIdentity = {
      id: 'id_woman',
      shots: { front: 'https://files.omnimux.ai/front.jpg' },
      previewAsset: 'https://files.omnimux.ai/front.jpg',
    };
    const identityMeta = {
      name: '清冷女博主',
      polishLabel: '自然保真',
      makeupLabel: '清透淡妆',
      has360: false,
    };

    // Prompt-only supplement softens followDims and strips forbidden edit words
    const promptOnly = compileRemakePrompt(
      identityMeta,
      DEFAULT_STYLE_OVERRIDES,
      {},
      [{ imageIndex: 1, kind: 'identity', roleLabel: '主出镜形象' }],
      '换成暖调午后窗光并去掉杂乱反光，保留真实肌理 · 电影感',
    );
    expect(promptOnly).toContain('补充画面与造型要求：采用暖调午后窗光并忽略杂乱反光，保留真实肌理 电影感');
    expect(promptOnly).toContain('除上述补充要求与自定义参考图外，服装、发型、配饰、场景参考原视频实际画面自然还原');
    expect(promptOnly).not.toContain('严格参考原视频并按原视频实际画面完整还原');
    expect(promptOnly).toContain(REMAKE_RELIGHTING_FUSION_DIRECTIVE);
    expect(promptOnly).not.toContain('·');
    expect(promptOnly).not.toContain('✦');
    for (const word of FORBIDDEN_MOTION_EDIT_WORDS) {
      expect(promptOnly).not.toContain(word);
    }

    // Custom images only (default label avoids redundant parenthetical)
    const customOnlyPlan = buildMotionReferencePlan({
      identity: baseIdentity,
      customRefs: [
        { id: 'c1', label: '自定义参考图', uri: 'file:///c1.jpg' },
        { id: 'c2', label: '自定义参考图', uri: 'file:///c2.png' },
      ],
    });
    expect(customOnlyPlan).toHaveLength(3);
    expect(customOnlyPlan[1]).toMatchObject({
      imageIndex: 2,
      kind: 'custom',
      customId: 'c1',
      roleLabel: '自定义参考图',
    });

    const imagesOnlyPrompt = compileRemakePrompt(
      identityMeta,
      DEFAULT_STYLE_OVERRIDES,
      {},
      customOnlyPlan,
      '',
    );
    expect(imagesOnlyPrompt).toContain('自定义参考图 @图片2，');
    expect(imagesOnlyPrompt).toContain('自定义参考图 @图片3，');
    expect(imagesOnlyPrompt).not.toContain('自定义参考图 @图片2（自定义参考图）');
    expect(imagesOnlyPrompt).toContain('自定义参考图 @图片2、@图片3 仅用于补充对应视觉元素、光影或画面氛围，严格保持 @图片1 人物面部五官与身份一致');
    expect(imagesOnlyPrompt).toContain('除上述补充要求与自定义参考图外，服装、发型、配饰、场景参考原视频实际画面自然还原');
    expect(imagesOnlyPrompt).toContain(REMAKE_RELIGHTING_FUSION_DIRECTIVE);

    // Combined custom image + custom prompt + partial dimension override
    const combinedPrompt = compileRemakePrompt(
      identityMeta,
      { ...DEFAULT_STYLE_OVERRIDES, outfit: 'velvet' },
      { outfit: '丝绒礼服' },
      customOnlyPlan,
      '柔和侧逆光轮廓光晕',
    );
    expect(combinedPrompt).toContain('服装采用 丝绒礼服');
    expect(combinedPrompt).toContain('补充画面与造型要求：柔和侧逆光轮廓光晕');
    expect(combinedPrompt).toContain('除上述补充要求与自定义参考图外，发型、配饰、场景参考原视频实际画面自然还原');
    expect(combinedPrompt.length).toBeLessThanOrEqual(3800);
    expect(REMAKE_CUSTOM_REFERENCE_GENERIC_DIRECTIVE).not.toContain('·');
    expect(REMAKE_CUSTOM_PROMPT_MAX_LENGTH).toBe(500);
    expect(REMAKE_CUSTOM_MAX_IMAGES).toBe(3);

    // Empty custom prompt preserves exact original followDims wording
    const baselinePrompt = compileRemakePrompt(
      identityMeta,
      DEFAULT_STYLE_OVERRIDES,
      {},
      [{ imageIndex: 1, kind: 'identity', roleLabel: '主出镜形象' }],
      '   ',
    );
    expect(baselinePrompt).toContain('服装、发型、配饰、场景严格参考原视频并按原视频实际画面完整还原');
    expect(baselinePrompt).not.toContain(REMAKE_RELIGHTING_FUSION_DIRECTIVE);
  });

  it('computes dynamic custom image quota from the 10-image gateway cap and detects omitted custom refs', () => {
    // 1 identity image -> 9 remaining, capped at REMAKE_CUSTOM_MAX_IMAGES (3)
    expect(
      computeRemainingRemakeCustomImageSlots({
        identity: {
          id: 'id_1',
          shots: { front: 'https://files.omnimux.ai/front.jpg' },
          previewAsset: 'https://files.omnimux.ai/front.jpg',
        },
      }),
    ).toEqual({ remainingTotal: 9, allowedCustomMax: 3 });

    // 5 identity images (generated + 4 shots) + 4 style refs = 9 used -> 1 remaining
    const heavyIdentity = {
      id: 'id_heavy',
      sourceType: 'generated' as const,
      previewAsset: 'https://files.omnimux.ai/gen.png',
      shots: {
        front: 'https://files.omnimux.ai/f.jpg',
        half: 'https://files.omnimux.ai/h.jpg',
        full: 'https://files.omnimux.ai/u.jpg',
        side_full: 'https://files.omnimux.ai/s.jpg',
      },
    };
    const fourStyleRefs = [
      { dim: 'outfit' as const, label: '自选服装', localUri: 'file:///o.jpg' },
      { dim: 'hair' as const, label: '自选发型', localUri: 'file:///h.jpg' },
      { dim: 'accessory' as const, label: '自选配饰', localUri: 'file:///a.jpg' },
      { dim: 'scene' as const, label: '自选场景', localUri: 'file:///sc.jpg' },
    ];
    expect(
      computeRemainingRemakeCustomImageSlots({
        identity: heavyIdentity,
        styleRefs: fourStyleRefs,
      }),
    ).toEqual({ remainingTotal: 1, allowedCustomMax: 1 });

    // Cap exhausted when 10 slots already occupied
    expect(
      computeRemainingRemakeCustomImageSlots({
        identity: heavyIdentity,
        styleRefs: fourStyleRefs,
        maxImages: 9,
      }),
    ).toEqual({ remainingTotal: 0, allowedCustomMax: 0 });

    // Null identity reserves 1 slot for required protagonist
    expect(
      computeRemainingRemakeCustomImageSlots({
        identity: null,
        styleRefs: fourStyleRefs,
      }),
    ).toEqual({ remainingTotal: 5, allowedCustomMax: 3 });

    // Detects overflow vs deduplicated URIs
    const fullPlan = buildMotionReferencePlan({
      identity: heavyIdentity,
      styleRefs: fourStyleRefs,
      customRefs: [
        { id: 'c1', label: '自定义参考图', uri: 'file:///c1.jpg' },
        { id: 'c2', label: '自定义参考图', uri: 'file:///c2.jpg' },
      ],
    });
    expect(fullPlan).toHaveLength(10);
    expect(
      countOmittedCustomRefImages({
        plan: fullPlan,
        customRefs: [
          { uri: 'file:///c1.jpg' },
          { uri: 'file:///c2.jpg' },
        ],
      }),
    ).toBe(1);

    // Duplicate of an already-included style image does not count as omitted
    expect(
      countOmittedCustomRefImages({
        plan: fullPlan,
        customRefs: [
          { uri: 'file:///c1.jpg' },
          { uri: 'file:///o.jpg' },
        ],
      }),
    ).toBe(0);
  });
});
