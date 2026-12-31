import { describe, expect, it } from 'bun:test';
import { quoteIdentityGenerationCredits } from '../identity-design';
import { quoteVideoCredits } from '../pricing';
import {
  DEFAULT_PRICING_CONFIG,
  areTaskListsEqual,
  buildIdentityFromCompletedTask,
  buildStreamerCharacterSelection,
  extractGatewayImageModelPrices,
  extractGatewayPricing,
  extractGatewayVersionedImagePrices,
  hasActiveGatewayTasks,
  hasOptionsBillingQuotes,
  hydrateMultiviewTasks,
  isActiveTaskStatus,
  isCharacterRouteUnavailableError,
  mergeGatewayCharactersIntoIdentities,
  mergeLocalVideoTaskMetadata,
  normalizeGatewayTask,
  parseGatewayCapabilities,
  prependTaskToWorks,
  resolvePreferredVideoResolution,
  selectHomeRecentWorks,
  selectRecentCompletedVideos,
  shouldUseDirectPhotoIdentityFallback,
} from '../live-adapters';
import { TAXONOMY_CATEGORIES } from '../taxonomy-data';
import type { InfluencerTask, PolishLevel, StreamerIdentity } from '../types';

describe('live gateway domain adapters', () => {
  it('builds strictly legal normal-tier taxonomy selections for all polish & makeup modes', () => {
    const polishLevels: PolishLevel[] = ['natural', 'studio', 'porcelain'];
    const makeupIds = ['raw', 'knit', 'gala', 'kpop', 'cn', 'beach'];

    for (const polish of polishLevels) {
      for (const makeup of makeupIds) {
        const selection = buildStreamerCharacterSelection(polish, makeup);
        for (const [catId, chosenIds] of Object.entries(selection)) {
          const cat = TAXONOMY_CATEGORIES.find((c) => c.id === catId);
          expect(cat).toBeDefined();
          for (const optId of chosenIds) {
            const opt = cat!.options.find((o) => o.id === optId);
            expect(opt).toBeDefined();
            expect(opt!.visibleIn).toContain('normal');
          }
        }
      }
    }
  });

  it('normalizes video and character multiview artifacts from gateway task payloads', () => {
    const videoTask: InfluencerTask = {
      task_id: 'v1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '',
      artifacts: [
        {
          type: 'video',
          mime_type: 'video/mp4',
          thumbnail_url: 'https://cdn.example.com/thumb.jpg',
          content_url: 'https://cdn.example.com/out.mp4',
        },
      ],
    };
    const normVideo = normalizeGatewayTask(videoTask);
    expect(normVideo.title).toBe('爆款成片');
    expect(normVideo.image_uri).toBe('https://cdn.example.com/thumb.jpg');
    expect(normVideo.video_uri).toBe('https://cdn.example.com/out.mp4');

    const charTask: InfluencerTask = {
      task_id: 'c1',
      kind: 'character',
      status: 'succeeded',
      progress: 100,
      title: '主播分身',
      artifacts: [
        { key: 'portrait', type: 'image', content_url: 'https://cdn.example.com/front.png' },
        { key: 'multiview_sheet', type: 'image', content_url: 'https://cdn.example.com/360.png' },
      ],
    };
    const normChar = normalizeGatewayTask(charTask);
    expect(normChar.image_uri).toBe('https://cdn.example.com/front.png');
    expect(normChar.multiview_uri).toBe('https://cdn.example.com/360.png');
    expect(normChar.multiview_status).toBe('succeeded');
  });

  it('detects active tasks including multiview_status running', () => {
    expect(
      hasActiveGatewayTasks([
        { task_id: '1', kind: 'video', status: 'succeeded', progress: 100, title: 'done' },
      ]),
    ).toBe(false);

    expect(
      hasActiveGatewayTasks([
        { task_id: '2', kind: 'video', status: 'analyzing', progress: 30, title: 'analyzing' },
      ]),
    ).toBe(true);

    expect(
      hasActiveGatewayTasks([
        {
          task_id: '3',
          kind: 'character',
          status: 'succeeded',
          progress: 100,
          title: 'mv',
          multiview_status: 'running',
        },
      ]),
    ).toBe(true);
  });

  it('merges succeeded gateway characters in place by gatewayTaskId and appends remote ones', () => {
    const local: StreamerIdentity[] = [
      {
        id: 'id_local',
        gatewayTaskId: 'c1',
        name: '本地新建妆',
        shotsCount: 2,
        has360: false,
        polishLevel: 'studio',
        polishLabel: '网感精修',
        makeupId: 'knit',
        makeupLabel: '纯欲水光',
        previewAsset: 'file://local.jpg',
        shots: { front: 'file://local.jpg' },
        remoteShots: { front: 'https://cdn.example.com/upload-front.jpg' },
        isDemo: false,
      },
    ];

    const tasks: InfluencerTask[] = [
      {
        task_id: 'c1',
        kind: 'character',
        status: 'succeeded',
        progress: 100,
        title: '角色 c1',
        artifacts: [
          { key: 'portrait', type: 'image', content_url: 'https://cdn.example.com/char-c1.png' },
          { key: 'multiview', type: 'image', content_url: 'https://cdn.example.com/char-c1-360.png' },
        ],
      },
      {
        task_id: 'c2',
        kind: 'character',
        status: 'succeeded',
        progress: 100,
        title: '云端旧形象',
        image_uri: 'https://cdn.example.com/char-c2.png',
      },
    ];

    const merged = mergeGatewayCharactersIntoIdentities(local, tasks);
    expect(merged.length).toBe(2);
    expect(merged[0].name).toBe('本地新建妆');
    expect(merged[0].previewAsset).toBe('https://cdn.example.com/char-c1.png');
    expect(merged[0].has360).toBe(true);
    expect(merged[0].remoteShots?.front).toBe('https://cdn.example.com/upload-front.jpg');
    expect(merged[1].id).toBe('gw_c2');
    expect(merged[1].previewAsset).toBe('https://cdn.example.com/char-c2.png');
  });

  it('heals stale localhost remoteShots/shots during gateway character merge and drops non-public metadata', () => {
    const publicUrl = 'https://api.example.cn/v1/tasks/c_heal/artifacts/image/content';
    const local: StreamerIdentity[] = [
      {
        id: 'gw_c_heal',
        gatewayTaskId: 'c_heal',
        name: '旧缓存形象',
        shotsCount: 1,
        has360: false,
        polishLevel: 'studio',
        polishLabel: '云端形象',
        makeupId: 'raw',
        makeupLabel: '已建档',
        previewAsset: publicUrl,
        shots: { front: 'http://localhost:3000/v1/tasks/c_heal/artifacts/image/content' },
        remoteShots: { front: 'http://localhost:3000/v1/tasks/c_heal/artifacts/image/content' },
        remoteShotExpiresAt: { front: 1_900_000_000_000 },
        remoteShotFileIds: { front: 'file_stale12345678' },
        isDemo: false,
      },
    ];
    const tasks: InfluencerTask[] = [
      {
        task_id: 'c_heal',
        kind: 'character',
        status: 'succeeded',
        progress: 100,
        title: '旧缓存形象',
        image_uri: publicUrl,
      },
    ];
    const merged = mergeGatewayCharactersIntoIdentities(local, tasks);
    expect(merged[0]?.previewAsset).toBe(publicUrl);
    expect(merged[0]?.shots.front).toBe(publicUrl);
    expect(merged[0]?.remoteShots?.front).toBe(publicUrl);
    expect(merged[0]?.remoteShotExpiresAt).toBeUndefined();
    expect(merged[0]?.remoteShotFileIds).toBeUndefined();

    const nonPublicTask: InfluencerTask = {
      task_id: 'c_local_only',
      kind: 'character',
      status: 'succeeded',
      progress: 100,
      title: '本地地址任务',
      image_uri: 'http://localhost:3000/v1/tasks/c_local_only/artifacts/image/content',
    };
    expect(buildIdentityFromCompletedTask(nonPublicTask)?.remoteShots).toBeUndefined();
  });

  it('extracts live pricing and group ratio with safe defaults', () => {
    expect(extractGatewayPricing(null, null)).toEqual(DEFAULT_PRICING_CONFIG);

    const parsed = extractGatewayPricing(
      {
        data: [
          { model_name: 'influencer-video-1080p', model_price: 0.42 },
          { model_name: 'influencer-character', model_price: 0.5 },
        ],
      },
      {
        vip: { ratio: 0.8 },
      },
    );
    expect(parsed).toEqual({
      videoPricePerSecUsd: 0.42,
      characterUnitPriceUsd: 0.5,
      groupRatio: 0.8,
      isLiveSynced: true,
    });
  });

  it('extracts unwrapped /api/pricing array with tiered billing_quote and ignores fixed scraper rows', () => {
    const liveUnwrappedRows = [
      {
        model_name: 'youtube-video',
        model_price: 0,
        billing_quote: {
          kind: 'fixed',
          unit: 'request',
          base_usd: 0.002857,
        },
      },
      {
        model_name: 'tiktok-video',
        model_price: 0.002857,
        billing_quote: {
          kind: 'fixed',
          unit: 'request',
          base_usd: 0.002857,
        },
      },
      {
        model_name: 'seedance-2-5',
        model_price: 0,
        billing_quote: {
          kind: 'linear',
          unit: 'second',
          base_usd: 0.8,
          groups: {
            'seedance-2-5-1080p-plus': { ratio: 0.376838, unit_usd: 0.3014704 },
            'seedance-2-5-720p': { ratio: 0.193015, unit_usd: 0.154412 },
            'seedance-2-5-720p-eco': { ratio: 0.091912, unit_usd: 0.0735296 },
            'seedance-2-5-720p-plus': { ratio: 0.266544, unit_usd: 0.2132352 },
          },
        },
      },
      {
        model_name: 'magi-2',
        model_price: 0,
        billing_quote: {
          kind: 'linear',
          unit: 'second',
          base_usd: 0.11,
          groups: {
            default: { ratio: 1, unit_usd: 0.11 },
          },
        },
      },
      {
        model_name: 'seedance-2-0',
        model_price: 0,
        billing_quote: {
          kind: 'tiered',
          unit: 'second',
          tiers: [
            { tier: '1080p', when: { input_media: 'none', resolution: '1080p' }, base_usd: 0.5214 },
            { tier: '1080p_input', when: { input_media: 'with_input', resolution: '1080p' }, base_usd: 0.317311 },
          ],
        },
      },
      {
        model_name: 'nano-banana-2-1',
        model_price: 0,
        billing_quote: {
          kind: 'tiered',
          unit: 'image',
          tiers: [
            { tier: '1k', when: { resolution: '1K' }, base_usd: 0.034 },
            { tier: '2k', when: { resolution: '2K' }, base_usd: 0.051 },
          ],
        },
      },
    ];

    const parsed = extractGatewayPricing(liveUnwrappedRows, { default: { ratio: 1 } });
    expect(parsed).toEqual({
      videoPricePerSecUsd: 0.2132352,
      characterUnitPriceUsd: 0.051,
      groupRatio: 1,
      isLiveSynced: true,
    });
    expect(Math.round(quoteVideoCredits(10, parsed.videoPricePerSecUsd, parsed.groupRatio)?.credits ?? 0)).toBe(21);

    const parsed1080 = extractGatewayPricing(
      liveUnwrappedRows,
      { default: { ratio: 1 } },
      {
        defaults: { resolution: '1080p' },
        video: { resolutions: { '1080p': { available: true }, '720p': { available: true } } },
      },
    );
    expect(parsed1080.videoPricePerSecUsd).toBe(0.3014704);
    expect(Math.round(quoteVideoCredits(10, parsed1080.videoPricePerSecUsd, parsed1080.groupRatio)?.credits ?? 0)).toBe(30);

    const parsedWithGpt26 = extractGatewayPricing(
      [
        ...liveUnwrappedRows,
        {
          model_name: 'gpt-image-2.6',
          model_price: 0,
          billing_quote: {
            kind: 'tiered',
            unit: 'image',
            tiers: [
              { tier: '1k', when: { version: 'flare', resolution: '1K' }, base_usd: 0.011 },
              { tier: '2k', when: { version: 'flare', resolution: '2K' }, base_usd: 0.022 },
            ],
          },
        },
      ],
      { default: { ratio: 1 } },
    );
    expect(parsedWithGpt26.characterUnitPriceUsd).toBe(0.022);

    const sunburstFirstRows = [
      {
        model_name: 'gpt-image-2.6',
        model_price: 0,
        billing_quote: {
          kind: 'tiered',
          unit: 'image',
          tiers: [
            { tier: 'sunburst_2k', when: { version: 'sunburst', resolution: '2K' }, base_usd: 0.6 },
            { tier: 'sunburst_1k', when: { version: 'sunburst', resolution: '1K' }, base_usd: 0.4 },
            { tier: 'flare_2k', when: { version: 'flare', resolution: '2K' }, base_usd: 0.08 },
            { tier: 'flare_1k', when: { version: 'flare', resolution: '1K' }, base_usd: 0.04 },
          ],
        },
      },
    ];
    expect(extractGatewayPricing(sunburstFirstRows, { default: { ratio: 1 } }).characterUnitPriceUsd).toBe(0.08);

    const officialFirstRows = [
      {
        model_name: 'gpt-image-2.6',
        model_price: 0,
        billing_quote: {
          kind: 'tiered',
          unit: 'image',
          tiers: [
            { tier: 'official_2k', when: { route: 'official', resolution: '2K' }, base_usd: 0.2 },
            { tier: 'ext_2k', when: { route: 'ext', resolution: '2K' }, base_usd: 0.05 },
          ],
        },
      },
    ];
    expect(extractGatewayPricing(officialFirstRows, { default: { ratio: 1 } }).characterUnitPriceUsd).toBe(0.05);

    const sunburstOnlyRows = [
      {
        model_name: 'gpt-image-2.6',
        model_price: 0,
        billing_quote: {
          kind: 'tiered',
          unit: 'image',
          tiers: [
            { tier: 'sunburst_2k', when: { version: 'sunburst', resolution: '2K' }, base_usd: 0.6 },
            { tier: 'sunburst_1k', when: { version: 'sunburst', resolution: '1K' }, base_usd: 0.4 },
          ],
        },
      },
    ];
    expect(extractGatewayPricing(sunburstOnlyRows, { default: { ratio: 1 } }).characterUnitPriceUsd).toBe(0.6);

    const liveOptionsOverride = extractGatewayPricing(
      sunburstFirstRows,
      { default: { ratio: 1 } },
      {
        character: {
          models: [
            {
              id: 'gpt-image-2.6',
              available: true,
              billing_quote: {
                kind: 'tiered',
                unit: 'image',
                groups: {
                  default: {
                    ratio: 1,
                    tiers: [{ tier: 'flare_2k', when: { version: 'flare', resolution: '2K' }, unit_usd: 0.022 }],
                  },
                },
              },
            },
          ],
        },
      },
    );
    expect(liveOptionsOverride.characterUnitPriceUsd).toBe(0.022);
  });

  it('extracts magi-2 pricing over legacy seedance models, parses capabilities, and hydrates tasks', () => {
    const pricingRows = [
      {
        model_name: 'seedance-2-0',
        model_price: 0,
        billing_quote: {
          kind: 'tiered',
          unit: 'second',
          tiers: [
            { tier: '1080p_input', when: { input_media: 'with_input', resolution: '1080p' }, base_usd: 0.317311 },
          ],
        },
      },
      {
        model_name: 'magi-2',
        model_price: 0,
        billing_quote: {
          kind: 'linear',
          unit: 'second',
          base_usd: 0.11,
          groups: {
            default: { ratio: 1, unit_usd: 0.11 },
          },
        },
      },
      {
        model_name: 'gpt-image-2.5-sunburst',
        model_price: 0,
        billing_quote: {
          kind: 'linear',
          unit: 'image',
          base_usd: 0.08,
        },
      },
    ];

    expect(extractGatewayPricing(pricingRows, { default: { ratio: 1 } })).toEqual({
      videoPricePerSecUsd: 0.11,
      characterUnitPriceUsd: 0.08,
      groupRatio: 1,
      isLiveSynced: true,
    });

    expect(
      parseGatewayCapabilities({
        creation_enabled: true,
        availability: { character: false, reference_image: false, multiview: false },
        video: { resolutions: { '1080p': { available: true } } },
      }),
    ).toEqual({
      creationEnabled: true,
      video1080pAvailable: true,
      videoResolutions: { '1080p': true },
      characterAvailable: false,
      referenceImageAvailable: false,
      multiviewAvailable: false,
    });

    const caps720p = parseGatewayCapabilities({
      creation_enabled: true,
      defaults: { resolution: '720p' },
      video: {
        resolutions: {
          '480p': { available: false },
          '720p': { available: true },
          '1080p': { available: false },
        },
      },
    });
    expect(caps720p.videoDefaultResolution).toBe('720p');
    expect(caps720p.videoResolutions).toEqual({
      '480p': false,
      '720p': true,
      '1080p': false,
    });
    expect(resolvePreferredVideoResolution(caps720p)).toBe('720p');
    expect(
      resolvePreferredVideoResolution({
        video1080pAvailable: false,
        videoDefaultResolution: '720p',
        videoResolutions: { '480p': true, '720p': false, '1080p': false },
      }),
    ).toBe('480p');
    expect(
      resolvePreferredVideoResolution({
        video1080pAvailable: false,
        videoResolutions: { '480p': false, '720p': false, '1080p': false },
      }),
    ).toBeNull();
    expect(resolvePreferredVideoResolution({ video1080pAvailable: null })).toBe('720p');

    const defaultResTask = normalizeGatewayTask({
      task_id: 'task_default_res',
      kind: 'video',
      status: 'running',
      title: '',
      input: { mode: 'motion', duration_sec: 10 },
    } as unknown as InfluencerTask);
    expect(defaultResTask.params).toEqual(['深度动捕', '720p', '10 秒']);

    expect(
      shouldUseDirectPhotoIdentityFallback({
        creationEnabled: true,
        video1080pAvailable: true,
        characterAvailable: false,
        referenceImageAvailable: true,
        multiviewAvailable: false,
      }),
    ).toBe(true);

    expect(
      shouldUseDirectPhotoIdentityFallback({
        creationEnabled: true,
        video1080pAvailable: true,
        characterAvailable: true,
        referenceImageAvailable: true,
        multiviewAvailable: true,
      }),
    ).toBe(false);

    expect(isCharacterRouteUnavailableError({ status: 503, code: 'creation_route_unavailable' })).toBe(true);
    expect(isCharacterRouteUnavailableError({ status: 400, code: 'reference_route_unavailable' })).toBe(true);
    expect(isCharacterRouteUnavailableError({ status: 402, code: 'insufficient_credits' })).toBe(false);
    expect(isCharacterRouteUnavailableError({ status: 400, code: 'invalid_request' })).toBe(false);

    const rawVideoTask = {
      task_id: 'task_v1',
      kind: 'video',
      status: 'running',
      title: '',
      input: {
        mode: 'motion',
        resolution: '1080p',
        duration_sec: 14,
      },
    } as unknown as InfluencerTask;

    const normVideo = normalizeGatewayTask(rawVideoTask);
    expect(normVideo.mode).toBe('motion');
    expect(normVideo.duration_sec).toBe(14);
    expect(normVideo.progress).toBe(68);
    expect(normVideo.params).toEqual(['深度动捕', '1080p', '14 秒']);

    const withMeta = mergeLocalVideoTaskMetadata([normVideo], {
      task_v1: { title: '莲花旋红袖国风舞', cover: 'https://files.omnimux.ai/thumb.webp' },
    });
    expect(withMeta[0].title).toBe('莲花旋红袖国风舞');
    expect(withMeta[0].image_uri).toBe('https://files.omnimux.ai/thumb.webp');

    // Regression: succeeded / failed video and image tasks must NOT inherit submission-time
    // placeholder cover (character/identity portrait or ref cover) when Gateway returns no thumbnail.
    const succeededVideoWithoutThumb = normalizeGatewayTask({
      task_id: 'task_v_done',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '',
      artifacts: [{ key: 'video', type: 'video', mime_type: 'video/mp4', content_url: 'https://files.omnimux.ai/done.mp4' }],
    });
    const succeededUpscaleWithoutThumb = normalizeGatewayTask({
      task_id: 'task_up_done',
      kind: 'video_upscale',
      status: 'succeeded',
      progress: 100,
      title: '',
      artifacts: [{ key: 'video', type: 'video', mime_type: 'video/mp4', content_url: 'https://files.omnimux.ai/up-done.mp4' }],
    });
    const succeededStylingWithoutArtifact: InfluencerTask = {
      task_id: 'task_styl_done',
      kind: 'styling',
      status: 'succeeded',
      progress: 100,
      title: '形象妆造',
    };
    const failedVideo: InfluencerTask = {
      task_id: 'task_v_fail',
      kind: 'video',
      status: 'failed',
      progress: 0,
      title: '爆款成片',
    };
    const activeStatuses: InfluencerTask['status'][] = [
      'waiting',
      'submitting',
      'queued',
      'analyzing',
      'running',
      'reconciling',
    ];
    const activeTasks: InfluencerTask[] = activeStatuses.map((status, idx) => ({
      task_id: `task_active_${idx}`,
      kind: 'video',
      status,
      progress: 40,
      title: '爆款成片',
    }));
    const succeededVideoWithGatewayThumb = normalizeGatewayTask({
      task_id: 'task_v_gw_thumb',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '',
      artifacts: [
        {
          key: 'video',
          type: 'video',
          mime_type: 'video/mp4',
          content_url: 'https://files.omnimux.ai/done-thumb.mp4',
          thumbnail_url: 'https://files.omnimux.ai/done-thumb.jpg',
        },
      ],
    });

    const metaByTaskId = {
      task_v_done: { title: '夜景旗袍慢摇', cover: 'https://files.omnimux.ai/identity.png' },
      task_up_done: { title: '原片超清', cover: 'https://files.omnimux.ai/identity.png' },
      task_styl_done: { title: '冷白妆造', cover: 'file:///bare-face.jpg' },
      task_v_fail: { title: '失败任务', cover: 'https://files.omnimux.ai/identity.png' },
      task_v_gw_thumb: { title: '带封面成片', cover: 'https://files.omnimux.ai/identity.png' },
      ...Object.fromEntries(
        activeTasks.map((t) => [t.task_id, { title: '进行中视频', cover: 'https://files.omnimux.ai/identity.png' }]),
      ),
    };

    const mergedDone = mergeLocalVideoTaskMetadata(
      [
        succeededVideoWithoutThumb,
        succeededUpscaleWithoutThumb,
        succeededStylingWithoutArtifact,
        failedVideo,
        succeededVideoWithGatewayThumb,
        ...activeTasks,
      ],
      metaByTaskId,
    );
    expect(mergedDone[0].title).toBe('夜景旗袍慢摇');
    expect(mergedDone[0].image_uri).toBeUndefined();
    expect(mergedDone[1].title).toBe('原片超清');
    expect(mergedDone[1].image_uri).toBeUndefined();
    expect(mergedDone[2].title).toBe('冷白妆造');
    expect(mergedDone[2].image_uri).toBeUndefined();
    expect(mergedDone[3].title).toBe('失败任务');
    expect(mergedDone[3].image_uri).toBeUndefined();
    expect(mergedDone[4].title).toBe('带封面成片');
    expect(mergedDone[4].image_uri).toBe('https://files.omnimux.ai/done-thumb.jpg');
    for (let i = 0; i < activeTasks.length; i += 1) {
      expect(mergedDone[5 + i].image_uri).toBe('https://files.omnimux.ai/identity.png');
    }

    const hydrated = hydrateMultiviewTasks([
      normalizeGatewayTask({
        task_id: 'char_1',
        kind: 'character',
        status: 'succeeded',
        progress: 100,
        title: '主形象',
        artifacts: [{ key: 'image', type: 'image', content_url: 'https://files.omnimux.ai/c.png' }],
      }),
      normalizeGatewayTask({
        task_id: 'mv_1',
        kind: 'multiview',
        status: 'succeeded',
        progress: 100,
        title: '',
        input: { parent_task_id: 'char_1' },
        artifacts: [{ key: 'image', type: 'image', content_url: 'https://files.omnimux.ai/mv.png' }],
      }),
    ]);
    expect(hydrated[0].multiview_uri).toBe('https://files.omnimux.ai/mv.png');
    expect(hydrated[0].multiview_status).toBe('succeeded');
  });

  it('selects only succeeded video results up to the recent limit', () => {
    const tasks: InfluencerTask[] = [
      { task_id: 'c1', kind: 'character', status: 'succeeded', progress: 100, title: '形象' },
      { task_id: 'v_run', kind: 'video', status: 'running', progress: 68, title: '生成中' },
      { task_id: 'v1', kind: 'video', status: 'succeeded', progress: 100, title: '成片 1' },
      { task_id: 'v_fail', kind: 'video', status: 'failed', progress: 0, title: '失败' },
      { task_id: 'v2', kind: 'video', status: 'succeeded', progress: 100, title: '成片 2' },
      { task_id: 'v3', kind: 'video', status: 'succeeded', progress: 100, title: '成片 3' },
      { task_id: 'v4', kind: 'video', status: 'succeeded', progress: 100, title: '成片 4' },
      { task_id: 'v5', kind: 'video', status: 'succeeded', progress: 100, title: '成片 5' },
    ];

    expect(selectRecentCompletedVideos([]).length).toBe(0);
    expect(selectRecentCompletedVideos(tasks).map((t) => t.task_id)).toEqual([
      'v1',
      'v2',
      'v3',
      'v4',
    ]);
    expect(selectRecentCompletedVideos(tasks, 2).map((t) => t.task_id)).toEqual(['v1', 'v2']);
  });

  it('extracts per-image model pricing, capabilities, and design identity metadata', () => {
    const prices = extractGatewayImageModelPrices({
      data: [
        {
          model_name: 'nano-banana-3',
          billing_quote: {
            unit: 'image',
            kind: 'tiered',
            tiers: [
              { when: { resolution: '1K', route: 'official' }, base_usd: 0.06, unit_usd: 0.03 },
              { when: { resolution: '1K', route: 'ext' }, base_usd: 0.04, unit_usd: 0.02 },
              { when: { resolution: '2K', route: 'ext' }, base_usd: 0.08, unit_usd: 0.04 },
            ],
          },
        },
        {
          model_name: 'nano-banana-2',
          billing_quote: {
            unit: 'image',
            kind: 'linear',
            base_usd: 0.04,
            groups: {
              vip: { ratio: 0.5, unit_usd: 0.02 },
            },
          },
        },
        {
          model_name: 'gpt-image-2.6',
          billing_quote: {
            unit: 'image',
            kind: 'tiered',
            tiers: [
              { when: { version: 'sunburst', resolution: '1K' }, base_usd: 0.4 },
              { when: { version: 'flare', resolution: '1K' }, base_usd: 0.04 },
              { when: { version: 'flare', resolution: '2K' }, base_usd: 0.08 },
            ],
          },
        },
        {
          model_name: 'nano-banana-2-lite',
          billing_quote: {
            unit: 'image',
            kind: 'linear',
            base_usd: 0.0336,
            groups: {
              default: { ratio: 1, unit_usd: 0.0336 },
            },
          },
        },
        {
          model_name: 'nano-banana-2-1',
          billing_quote: {
            unit: 'image',
            kind: 'tiered',
            tiers: [
              { when: { resolution: '1K' }, base_usd: 0.034 },
              { when: { resolution: '2K' }, base_usd: 0.051 },
            ],
          },
        },
        {
          model_name: 'seedream-5-5',
          billing_quote: {
            unit: 'image',
            kind: 'tiered',
            tiers: [
              { when: { size: '1K' }, base_usd: 0.02 },
              { when: { size: '1.5K' }, base_usd: 0.025 },
              { when: { size: '2K' }, base_usd: 0.035 },
            ],
          },
        },
      ],
    });

    expect(prices['nano-banana-3']).toEqual({
      defaultUsd: 0.04,
      byResolution: { '1K': 0.04, '2K': 0.08 },
    });
    expect(prices['gpt-image-2.6']).toEqual({
      defaultUsd: 0.04,
      byResolution: { '1K': 0.04, '2K': 0.08 },
    });
    expect(prices['nano-banana-2-lite']).toEqual({ defaultUsd: 0.0336 });
    expect(
      quoteIdentityGenerationCredits({
        modelId: 'nano-banana-2-lite',
        resolution: '1K',
        groupRatio: 1,
        imageModelPricesUsd: prices,
      }),
    ).toBe(0.34);
    expect(prices['nano-banana-2-1']).toEqual({
      defaultUsd: 0.034,
      byResolution: { '1K': 0.034, '2K': 0.051 },
    });
    expect(
      quoteIdentityGenerationCredits({
        modelId: 'nano-banana-2-1',
        resolution: '2K',
        groupRatio: 1,
        imageModelPricesUsd: prices,
      }),
    ).toBe(0.51);
    expect(prices['nano-banana-2']?.defaultUsd).toBe(0.04);
    expect(
      quoteIdentityGenerationCredits({
        modelId: 'nano-banana-2',
        resolution: '1K',
        groupRatio: 0.5,
        imageModelPricesUsd: prices,
      }),
    ).toBe(0.2);
    expect(prices['seedream-5-5']?.byResolution?.['1.5K']).toBe(0.025);
    expect(prices['seedream-5-5']?.byResolution?.['2K']).toBe(0.035);

    const caps = parseGatewayCapabilities({
      creation_enabled: true,
      availability: { character: true, reference_image: true, multiview: true },
      character: {
        view_modes: ['dual_sheet', 'portrait', 'turnaround_3', 'expression_4', 'multiview_8'],
        models: [
          {
            id: 'nano-banana-2-lite',
            available: true,
            supports_reference: true,
            max_reference_images: 4,
            resolutions: ['1K'],
            default_resolution: '1K',
            aspect_ratios: ['16:9', '3:4', '9:16', '1:1'],
          },
          {
            id: 'nano-banana-2-1',
            available: true,
            supports_reference: false,
            max_reference_images: 0,
            resolutions: ['1K', '2K'],
            default_resolution: '2K',
            aspect_ratios: ['16:9', '3:4', '9:16', '1:1'],
          },
          {
            id: 'seedream-5-5',
            available: true,
            supports_reference: false,
            max_reference_images: 0,
            resolutions: ['1K', '1.5K', '2K'],
            default_resolution: '2K',
            aspect_ratios: ['16:9', '3:4', '9:16', '1:1'],
          },
        ],
      },
    });
    expect(caps.supportsIdentityDesign).toBe(true);
    expect(caps.identityModels).toHaveLength(3);
    expect(caps.identityModels?.[0]).toMatchObject({
      id: 'nano-banana-2-lite',
      label: 'Om Banana 2 Lite',
      tag: '轻量锁脸',
      supportsReference: true,
      resolutions: ['1K'],
      defaultResolution: '1K',
    });
    expect(caps.identityModels?.[1]).toMatchObject({
      id: 'nano-banana-2-1',
      label: 'Om Banana 2.1',
      tag: '高清文生',
      supportsReference: false,
      maxReferenceImages: 0,
      resolutions: ['1K', '2K'],
      defaultResolution: '2K',
    });
    expect(caps.identityModels?.[2]).toMatchObject({
      id: 'seedream-5-5',
      supportsReference: false,
      maxReferenceImages: 0,
    });

    const nbLiteTask = normalizeGatewayTask({
      task_id: 'char_nb_lite_1',
      kind: 'character',
      status: 'succeeded',
      progress: 100,
      title: '甜妹双图',
      input: {
        view_mode: 'dual_sheet',
        model: 'nano-banana-2-lite',
        resolution: '1K',
        aspect_ratio: '16:9',
      },
      artifacts: [{ key: 'image', type: 'image', content_url: 'https://files.omnimux.ai/nb-lite.png' }],
    });
    expect(nbLiteTask.params).toEqual(['双图建档', 'Om Banana 2 Lite', '1K']);

    const designTask = normalizeGatewayTask({
      task_id: 'char_design_1',
      kind: 'character',
      status: 'succeeded',
      progress: 100,
      title: '清冷御姐',
      input: {
        view_mode: 'multiview_8',
        model: 'nano-banana-2-1',
        prompt: '高颅顶清冷御姐，黑色廓形西装',
        resolution: '2K',
        aspect_ratio: '16:9',
        identity_lock: false,
      },
      artifacts: [{ key: 'image', type: 'image', content_url: 'https://files.omnimux.ai/mv8.png' }],
    });
    expect(designTask.params).toEqual(['全景定妆', 'Om Banana 2.1', '2K']);

    const merged = mergeGatewayCharactersIntoIdentities([], [designTask]);
    expect(merged[0]).toMatchObject({
      sourceType: 'generated',
      viewMode: 'multiview_8',
      modelId: 'nano-banana-2-1',
      prompt: '高颅顶清冷御姐，黑色廓形西装',
      resolution: '2K',
      has360: true,
      multiviewAsset: 'https://files.omnimux.ai/mv8.png',
    });
  });

  it('parses styling capabilities, model versions, versioned prices, and styling task normalization', () => {
    const versionPrices = extractGatewayVersionedImagePrices([
      {
        model_name: 'gpt-image-2.6',
        billing_quote: {
          unit: 'image',
          kind: 'tiered',
          tiers: [
            { when: { version: 'flare', resolution: '1K' }, base_usd: 0.04 },
            { when: { version: 'flare', resolution: '2K' }, base_usd: 0.08 },
            { when: { version: 'sunburst', resolution: '1K' }, base_usd: 0.4 },
            { when: { version: 'sunburst', resolution: '2K' }, base_usd: 0.6 },
          ],
        },
      },
    ]);

    expect(versionPrices['gpt-image-2.6']).toEqual({
      flare: { '1K': 0.04, '2K': 0.08 },
      sunburst: { '1K': 0.4, '2K': 0.6 },
    });

    expect(
      quoteIdentityGenerationCredits({
        modelId: 'gpt-image-2.6',
        modelVersion: 'sunburst',
        resolution: '2K',
        groupRatio: 1,
        imageModelVersionPricesUsd: versionPrices,
      }),
    ).toBe(6);

    const caps = parseGatewayCapabilities({
      creation_enabled: true,
      availability: {
        character: true,
        reference_image: true,
        multiview: true,
        styling: true,
      },
      character: {
        view_modes: ['dual_sheet', 'portrait', 'multiview_8'],
        models: [
          {
            id: 'gpt-image-2.6',
            available: true,
            versions: ['flare', 'sunburst'],
            default_version: 'flare',
            supports_reference: true,
            max_reference_images: 4,
            resolutions: ['1K', '2K'],
            default_resolution: '1K',
            aspect_ratios: ['16:9', '3:4', '9:16', '1:1'],
          },
        ],
      },
      styling: {
        taxonomy_etag: 'etag-v2',
        default_model: 'gpt-image-2.6',
        modes: ['styling', 'retouch'],
        aspect_ratios: ['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '5:4', '4:5', '16:9', '9:16', '21:9'],
        default_aspect_ratio: 'auto',
        reference_slots: ['costume', 'pose', 'scene', 'style', 'accessory', 'furniture', 'animal'],
        max_subject_images: 3,
        max_reference_images: 7,
        max_prompt_characters: 2000,
        models: [
          {
            id: 'gpt-image-2.6',
            available: true,
            versions: ['flare', 'sunburst'],
            default_version: 'flare',
            max_reference_images: 16,
            resolutions: ['1K', '2K'],
            default_resolution: '1K',
            aspect_ratios: ['auto', '1:1', '3:4', '21:9'],
          },
        ],
      },
    });

    expect(caps.stylingAvailable).toBe(true);
    expect(caps.identityModels?.[0]).toMatchObject({
      id: 'gpt-image-2.6',
      versions: ['flare', 'sunburst'],
      defaultVersion: 'flare',
    });
    expect(caps.styling).toMatchObject({
      taxonomyEtag: 'etag-v2',
      defaultModel: 'gpt-image-2.6',
      defaultAspectRatio: 'auto',
      modes: ['styling', 'retouch'],
      aspectRatios: ['auto', '1:1', '3:2', '2:3', '4:3', '3:4', '5:4', '4:5', '16:9', '9:16', '21:9'],
      maxSubjectImages: 3,
      maxReferenceImages: 7,
    });
    expect(caps.styling?.models[0]?.versions).toEqual(['flare', 'sunburst']);
    expect(caps.styling?.models[0]?.aspectRatios).toEqual(['auto', '1:1', '3:4', '21:9']);
    expect(caps.styling?.referenceSlots).not.toContain('hair');
    expect(caps.styling?.referenceSlots).not.toContain('makeup');

    const capsWithHair = parseGatewayCapabilities({
      styling: {
        reference_slots: ['hair', 'makeup', 'costume', 'pose'],
        max_subject_images: 10,
        retouch_supports_multiple_references: true,
        retouch_max_reference_images: 9,
        retouch_max_total_images: 10,
      },
    });
    expect(capsWithHair.styling?.referenceSlots).toEqual(['hair', 'makeup', 'costume', 'pose']);
    expect(capsWithHair.styling?.maxSubjectImages).toBe(10);
    expect(capsWithHair.styling?.retouchSupportsMultipleReferences).toBe(true);
    expect(capsWithHair.styling?.retouchMaxReferenceImages).toBe(9);
    expect(capsWithHair.styling?.retouchMaxTotalImages).toBe(10);
    expect(caps.styling?.retouchSupportsMultipleReferences).toBeUndefined();
    expect(caps.styling?.retouchMaxReferenceImages).toBeUndefined();
    expect(caps.styling?.retouchMaxTotalImages).toBeUndefined();

    const stylingTask = normalizeGatewayTask({
      task_id: 'task_styl_1',
      kind: 'styling',
      status: 'succeeded',
      progress: 100,
      title: '',
      input: {
        model: 'gpt-image-2.6',
        model_version: 'sunburst',
        resolution: '2K',
      },
      artifacts: [{ key: 'image', type: 'image', content_url: 'https://files.omnimux.ai/styl.png' }],
    });
    expect(stylingTask.title).toBe('形象妆造');
    expect(stylingTask.image_uri).toBe('https://files.omnimux.ai/styl.png');
    expect(stylingTask.params).toEqual(['真人妆造', 'Om Image 2.6', 'sunburst', '2K']);

    const retouchTask = normalizeGatewayTask({
      task_id: 'task_retouch_1',
      kind: 'styling',
      status: 'succeeded',
      progress: 100,
      title: '',
      input: {
        mode: 'retouch',
        model: 'gpt-image-2.6',
        resolution: '1K',
        aspect_ratio: 'auto',
      },
      artifacts: [{ key: 'image', type: 'image', content_url: 'https://files.omnimux.ai/retouch.png' }],
    });
    expect(retouchTask.title).toBe('AI 修图');
    expect(retouchTask.mode).toBeUndefined();
    expect(retouchTask.image_uri).toBe('https://files.omnimux.ai/retouch.png');
    expect(retouchTask.params).toEqual(['AI 修图', 'Om Image 2.6', '1K']);

    const renamedRetouch = mergeLocalVideoTaskMetadata([retouchTask], {
      task_retouch_1: { title: '提取服饰', cover: 'https://files.omnimux.ai/cover.png' },
    });
    expect(renamedRetouch[0]?.title).toBe('提取服饰');

    const capsModelFallback = parseGatewayCapabilities({
      styling: {
        models: [{ id: 'gpt-image-2.6', available: true }],
      },
    });
    expect(capsModelFallback.styling?.models[0]?.aspectRatios).toEqual([
      'auto',
      '3:4',
      '9:16',
      '1:1',
      '16:9',
    ]);
  });

  it('normalizes video_upscale and image_upscale tasks and includes video_upscale in recent completed videos', () => {
    const caps = parseGatewayCapabilities({
      availability: {
        video_upscale: true,
        image_upscale: false,
      },
      upscale: {
        video: {
          default_model: 'volc-video-upscale-gen',
          max_input_bytes: 209715200,
          max_input_seconds: 600,
          containers: ['mp4', 'mov'],
          models: [{ id: 'volc-video-upscale-gen', available: true }],
        },
        image: {
          default_model: 'nano-banana-3',
          models: [{ id: 'nano-banana-3', available: false }],
        },
      },
    });
    expect(caps.videoUpscaleAvailable).toBe(true);
    expect(caps.imageUpscaleAvailable).toBe(false);
    expect(caps.videoUpscale?.models[0]?.id).toBe('volc-video-upscale-gen');

    const capsWithImageTags = parseGatewayCapabilities({
      video: {
        supports_image_tags: true,
        max_image_tag_characters: 20,
      },
    });
    expect(capsWithImageTags.videoSupportsImageTags).toBe(true);
    expect(capsWithImageTags.videoMaxImageTagCharacters).toBe(20);

    const capsWithoutImageTags = parseGatewayCapabilities({
      video: {
        resolutions: { '720p': { available: true } },
      },
    });
    expect(capsWithoutImageTags.videoSupportsImageTags).toBeUndefined();
    expect(capsWithoutImageTags.videoMaxImageTagCharacters).toBeUndefined();

    const upVideo = normalizeGatewayTask({
      task_id: 'up_v1',
      kind: 'video_upscale',
      status: 'succeeded',
      progress: 100,
      title: '',
      input: {
        model: 'volc-video-upscale-standard',
        resolution_limit: 1080,
        fps: 60,
        scene: 'ugc',
        enhance_style: 'hd',
      },
      artifacts: [
        {
          key: 'video',
          type: 'video',
          content_url: 'https://files.omnimux.ai/up.mp4',
          thumbnail_url: 'https://files.omnimux.ai/up.jpg',
        },
      ],
    });
    expect(upVideo.title).toBe('超清视频');
    expect(upVideo.video_uri).toBe('https://files.omnimux.ai/up.mp4');
    expect(upVideo.image_uri).toBe('https://files.omnimux.ai/up.jpg');
    expect(upVideo.params).toEqual(['标准高清', '短边 1080px', '60 fps', '日常随拍', '高清']);

    const upImage = normalizeGatewayTask({
      task_id: 'up_i1',
      kind: 'image_upscale',
      status: 'succeeded',
      progress: 100,
      title: '',
      input: {
        model: 'nano-banana-3',
        resolution: '4K',
        output_format: 'png',
      },
      artifacts: [{ key: 'image', type: 'image', content_url: 'https://files.omnimux.ai/up.png' }],
    });
    expect(upImage.title).toBe('超清图片');
    expect(upImage.image_uri).toBe('https://files.omnimux.ai/up.png');
    expect(upImage.params).toEqual(['细节精修', '4K', 'PNG']);

    const merged = mergeLocalVideoTaskMetadata([upVideo], {
      up_v1: { title: '我的原片' },
    });
    expect(merged[0]?.title).toBe('我的原片');

    expect(selectRecentCompletedVideos([upImage, upVideo], 4).map((t) => t.task_id)).toEqual([
      'up_v1',
    ]);
  });

  it('selects active tasks first and includes character, styling, image, and video works in Home recent strip', () => {
    const tasks: InfluencerTask[] = [
      { task_id: 'v_done', kind: 'video', status: 'succeeded', progress: 100, title: '成片视频' },
      { task_id: 'c_run', kind: 'character', status: 'running', progress: 42, title: '生成中形象' },
      { task_id: 'c_done', kind: 'character', status: 'succeeded', progress: 100, title: '已完成形象' },
      { task_id: 's_queue', kind: 'styling', status: 'queued', progress: 10, title: '排队妆造' },
      { task_id: 's_done', kind: 'styling', status: 'succeeded', progress: 100, title: '已完成妆造' },
      { task_id: 'mv_run', kind: 'multiview', status: 'submitting', progress: 20, title: '360° 定妆' },
      { task_id: 'up_img', kind: 'image_upscale', status: 'succeeded', progress: 100, title: '高清图片' },
      { task_id: 'up_vid_wait', kind: 'video_upscale', status: 'waiting', progress: 12, title: '高清视频' },
      { task_id: 'v_fail', kind: 'video', status: 'failed', progress: 0, title: '失败任务' },
      { task_id: 'c_credits', kind: 'character', status: 'failed_credits', progress: 0, title: '星钻不足' },
      {
        task_id: 'c_mv_running',
        kind: 'character',
        status: 'succeeded',
        progress: 100,
        title: '衍生360定妆',
        multiview_status: 'running',
      },
    ];

    expect(selectHomeRecentWorks([]).length).toBe(0);
    expect(selectHomeRecentWorks(tasks, 0).length).toBe(0);
    expect(selectHomeRecentWorks(tasks, 10).map((t) => t.task_id)).toEqual([
      'c_run',
      's_queue',
      'mv_run',
      'up_vid_wait',
      'c_mv_running',
      'v_done',
      'c_done',
      's_done',
      'up_img',
    ]);
    expect(selectHomeRecentWorks(tasks, 4).map((t) => t.task_id)).toEqual([
      'c_run',
      's_queue',
      'mv_run',
      'up_vid_wait',
    ]);
  });

  it('handles active status detection, work prepending dedupe, equality checks, and identity kind metadata', () => {
    expect(isActiveTaskStatus('running')).toBe(true);
    expect(isActiveTaskStatus('queued')).toBe(true);
    expect(isActiveTaskStatus('waiting')).toBe(true);
    expect(isActiveTaskStatus('analyzing')).toBe(true);
    expect(isActiveTaskStatus('submitting')).toBe(true);
    expect(isActiveTaskStatus('reconciling')).toBe(true);
    expect(isActiveTaskStatus('succeeded')).toBe(false);
    expect(isActiveTaskStatus('failed')).toBe(false);
    expect(isActiveTaskStatus(undefined)).toBe(false);

    const t1: InfluencerTask = { task_id: 't1', kind: 'video', status: 'running', progress: 25, title: '一' };
    const t2: InfluencerTask = { task_id: 't2', kind: 'character', status: 'succeeded', progress: 100, title: '二' };
    const t1Updated: InfluencerTask = { ...t1, progress: 68 };
    const optUploading: InfluencerTask = {
      task_id: 'local_sub_1',
      kind: 'styling',
      status: 'waiting',
      submission_phase: 'uploading',
      progress: 10,
      title: '修图',
    };
    const optCreating: InfluencerTask = {
      ...optUploading,
      submission_phase: 'creating',
    };
    const optQueued: InfluencerTask = {
      task_id: 'local_sub_1',
      kind: 'styling',
      status: 'waiting',
      progress: 10,
      title: '修图',
    };

    expect(prependTaskToWorks([t2, t1], t1Updated).map((x) => `${x.task_id}:${x.progress}`)).toEqual([
      't1:68',
      't2:100',
    ]);
    expect(areTaskListsEqual([t1, t2], [{ ...t1 }, { ...t2 }])).toBe(true);
    expect(areTaskListsEqual([t1, t2], [t1Updated, t2])).toBe(false);
    expect(areTaskListsEqual([optUploading], [optCreating])).toBe(false);
    expect(areTaskListsEqual([optCreating], [optQueued])).toBe(false);

    const upscalingBase: InfluencerTask = {
      task_id: 'vid_synth_1',
      kind: 'video',
      status: 'running',
      progress: undefined as unknown as number,
      title: '1080p 复刻',
      input: { mode: 'motion', resolution: '1080p', duration_sec: 10 },
    };
    const normUpscaling = normalizeGatewayTask({ ...upscalingBase, stage: 'upscaling' });
    expect(normUpscaling.progress).toBe(85);
    expect(areTaskListsEqual([upscalingBase], [normUpscaling])).toBe(false);

    const normDegraded = normalizeGatewayTask({
      ...upscalingBase,
      status: 'succeeded',
      progress: 100,
      delivered_resolution: '720p',
      resolution_degraded: true,
    });
    expect(normDegraded.params).toContain('720p');
    expect(normDegraded.params).not.toContain('1080p');
    expect(
      areTaskListsEqual(
        [normDegraded],
        [{ ...normDegraded, delivered_resolution: '1080p', resolution_degraded: false }],
      ),
    ).toBe(false);

    const stylingTask = normalizeGatewayTask({
      task_id: 'styl_meta',
      kind: 'styling',
      status: 'running',
      progress: 20,
      title: '',
    });
    expect(stylingTask.title).toBe('形象妆造');
    const renamed = mergeLocalVideoTaskMetadata([stylingTask], {
      styl_meta: { title: '晚宴丝绒妆', cover: 'file://sub.jpg' },
    });
    expect(renamed[0]?.title).toBe('晚宴丝绒妆');
    expect(renamed[0]?.image_uri).toBe('file://sub.jpg');

    const charTask = normalizeGatewayTask({
      task_id: 'char_custom',
      kind: 'character',
      status: 'succeeded',
      progress: 100,
      title: '专属形象',
      artifacts: [{ key: 'image', type: 'image', content_url: 'https://cdn.example.com/v.png' }],
    });
    const mergedIdentities = mergeGatewayCharactersIntoIdentities([], [charTask], {
      char_custom: { title: '冷白影棚妆' },
    });
    expect(mergedIdentities[0]?.name).toBe('冷白影棚妆');
    expect(mergedIdentities[0] ? 'kind' in mergedIdentities[0] : true).toBe(false);
  });

  it('prefers server-computed options.billing_quote without double-multiplying user group ratio and keeps pricing fallback for guest/legacy responses', () => {
    const optionsWithQuotes = {
      creation_enabled: true,
      defaults: { resolution: '720p' },
      availability: {
        character: true,
        styling: true,
        style_extract: true,
        image_upscale: true,
      },
      character: {
        types: ['normal', 'freak', 'total'],
        models: [
          {
            id: 'gpt-image-2.6',
            available: true,
            versions: ['flare', 'sunburst'],
            default_version: 'flare',
            billing_quote: {
              kind: 'tiered',
              unit: 'image',
              tiers: [
                { tier: '1k', when: { version: 'flare', resolution: '1K' }, base_usd: 0.04 },
                { tier: '2k', when: { version: 'flare', resolution: '2K' }, base_usd: 0.08 },
              ],
              groups: {
                default: {
                  ratio: 0.9,
                  tiers: [
                    { tier: '1k', when: { version: 'flare', resolution: '1K' }, unit_usd: 0.036 },
                    { tier: '2k', when: { version: 'flare', resolution: '2K' }, unit_usd: 0.072 },
                  ],
                },
              },
            },
          },
        ],
      },
      styling: {
        models: [
          {
            id: 'gpt-image-2.6',
            available: true,
            billing_quote: {
              kind: 'tiered',
              unit: 'image',
              groups: {
                default: {
                  ratio: 0.9,
                  tiers: [
                    { tier: '1k', when: { resolution: '1K' }, unit_usd: 0.036 },
                    { tier: '2k', when: { resolution: '2K' }, unit_usd: 0.072 },
                  ],
                },
              },
            },
          },
        ],
      },
      video: {
        resolutions: {
          '720p': {
            available: true,
            billing_quote: {
              kind: 'linear',
              unit: 'second',
              base_usd: 0.8,
              groups: {
                default: { ratio: 0.25, unit_usd: 0.2 },
              },
            },
          },
        },
      },
    };

    const pricingFallbackRows = [
      {
        model_name: 'gpt-image-2.6',
        billing_quote: {
          kind: 'tiered',
          unit: 'image',
          tiers: [
            { tier: '1k', when: { resolution: '1K' }, base_usd: 0.04 },
            { tier: '2k', when: { resolution: '2K' }, base_usd: 0.08 },
          ],
        },
      },
      {
        model_name: 'seedream-5-5',
        billing_quote: {
          kind: 'linear',
          unit: 'image',
          base_usd: 0.02,
        },
      },
    ];

    const groupsPayload = { default: { ratio: 0.8 } };
    const pricing = extractGatewayPricing(pricingFallbackRows, groupsPayload, optionsWithQuotes);
    expect(pricing).toEqual({
      videoPricePerSecUsd: 0.2,
      characterUnitPriceUsd: 0.072,
      groupRatio: 1,
      isLiveSynced: true,
    });
    expect(quoteVideoCredits(10, pricing.videoPricePerSecUsd, pricing.groupRatio)?.credits).toBe(20);

    const imagePrices = extractGatewayImageModelPrices(pricingFallbackRows, optionsWithQuotes, 0.8);
    expect(imagePrices['gpt-image-2.6']).toEqual({
      defaultUsd: 0.036,
      byResolution: { '1K': 0.036, '2K': 0.072 },
    });
    expect(imagePrices['seedream-5-5']).toEqual({ defaultUsd: 0.016 });

    expect(
      quoteIdentityGenerationCredits({
        modelId: 'gpt-image-2.6',
        resolution: '1K',
        groupRatio: pricing.groupRatio,
        imageModelPricesUsd: imagePrices,
      }),
    ).toBe(0.36);
    expect(
      quoteIdentityGenerationCredits({
        modelId: 'gpt-image-2.6',
        resolution: '2K',
        groupRatio: pricing.groupRatio,
        imageModelPricesUsd: imagePrices,
      }),
    ).toBe(0.72);

    const versionedPrices = extractGatewayVersionedImagePrices(pricingFallbackRows, optionsWithQuotes, 0.8);
    expect(versionedPrices['gpt-image-2.6']?.flare).toEqual({ '1K': 0.036, '2K': 0.072 });

    // Legacy / guest mode without options.billing_quote still applies groupsPayload.default.ratio.
    const legacyPricing = extractGatewayPricing(
      { video_per_second_usd: 0.2, character_usd: 0.04 },
      groupsPayload,
      { creation_enabled: true },
    );
    expect(legacyPricing).toEqual({
      videoPricePerSecUsd: 0.2,
      characterUnitPriceUsd: 0.04,
      groupRatio: 0.8,
      isLiveSynced: true,
    });
  });

  it('hardens quote parsing: rejects non-positive/unparseable quotes, applies fallbackGroupRatio to groups-less quotes, merges character/styling safely, and handles resolution-scoped video tiers', () => {
    // 1. dynamic / zero-ratio / empty quotes do not count as valid options quotes
    expect(
      hasOptionsBillingQuotes({
        character: {
          models: [
            { id: 'dyn', available: true, billing_quote: { kind: 'dynamic', unit: 'image', groups: {} } },
            { id: 'zero', available: true, billing_quote: { kind: 'linear', unit: 'image', base_usd: 0.04, groups: { default: { ratio: 0, unit_usd: 0 } } } },
          ],
        },
        video: {
          resolutions: {
            '720p': { available: true, billing_quote: [] },
            '480p': { available: true, billing_quote: { kind: 'linear', unit: 'second', base_usd: 0.8, groups: { default: { ratio: 0, unit_usd: 0 } } } },
          },
        },
      }),
    ).toBe(false);

    // 2. groups-less /options billing_quote inherits fallbackGroupRatio (user group ratio),
    // and character available:true + sunburst versions are preserved when styling is unavailable or partial
    const optionsPayload = {
      defaults: { resolution: '720p' },
      character: {
        models: [
          {
            id: 'gpt-image-2.6',
            available: true,
            billing_quote: {
              kind: 'tiered',
              unit: 'image',
              tiers: [
                { tier: '1k', when: { version: 'flare', resolution: '1K' }, base_usd: 0.04 },
                { tier: '2k', when: { version: 'sunburst', resolution: '2K' }, base_usd: 0.08 },
              ],
            },
          },
        ],
      },
      styling: {
        models: [
          {
            id: 'gpt-image-2.6',
            available: false,
            billing_quote: {
              kind: 'tiered',
              unit: 'image',
              groups: {
                default: {
                  ratio: 0.9,
                  tiers: [{ tier: '1.5k', when: { resolution: '1.5K' }, unit_usd: 0.99 }],
                },
              },
            },
          },
        ],
      },
      video: {
        resolutions: {
          '720p': {
            available: true,
            billing_quote: {
              kind: 'tiered',
              unit: 'second',
              tiers: [
                { tier: 'text', when: { input_media: 'text_only' }, unit_usd: 0.3 },
                { tier: 'with_in', when: { input_media: 'with_input' }, unit_usd: 0.2 },
              ],
            },
          },
        },
      },
    };

    const pricing = extractGatewayPricing(null, { default: { ratio: 0.5 } }, optionsPayload);
    expect(pricing).toEqual({
      videoPricePerSecUsd: 0.1,
      characterUnitPriceUsd: 0.04,
      groupRatio: 1,
      isLiveSynced: true,
    });

    const imagePrices = extractGatewayImageModelPrices(null, optionsPayload, 0.5);
    expect(imagePrices['gpt-image-2.6']).toEqual({
      defaultUsd: 0.02,
      byResolution: { '1K': 0.02, '2K': 0.04 },
    });

    const versionPrices = extractGatewayVersionedImagePrices(null, optionsPayload, 0.5);
    expect(versionPrices['gpt-image-2.6']?.flare).toEqual({ '1K': 0.02 });
    expect(versionPrices['gpt-image-2.6']?.sunburst).toEqual({ '2K': 0.04 });
  });

  it('unifies flare/ext > unversioned > sunburst/official tier priority across live options and legacy pricing, and defaults omitted version to flare', () => {
    const officialBeforeUnversioned = [
      {
        model_name: 'gpt-image-2.6',
        model_price: 0,
        billing_quote: {
          kind: 'tiered',
          unit: 'image',
          tiers: [
            { tier: 'official_2k', when: { route: 'official', resolution: '2K' }, base_usd: 0.25 },
            { tier: 'default_2k', when: { resolution: '2K' }, base_usd: 0.09 },
          ],
        },
      },
    ];
    expect(extractGatewayPricing(officialBeforeUnversioned, { default: { ratio: 1 } }).characterUnitPriceUsd).toBe(0.09);

    const optionsSunburstAndOfficialFirst = {
      character: {
        models: [
          {
            id: 'gpt-image-2.6',
            available: true,
            versions: ['Sunburst', 'Flare', 'flare'],
            supports_reference: true,
            max_reference_images: 4,
            resolutions: ['1K', '2K'],
            default_resolution: '1K',
            aspect_ratios: ['16:9'],
            billing_quote: {
              kind: 'tiered',
              unit: 'image',
              groups: {
                default: {
                  ratio: 1,
                  tiers: [
                    { tier: 'sunburst_1k', when: { version: 'sunburst', resolution: '1K' }, unit_usd: 0.4 },
                    { tier: 'official_1k', when: { route: 'official', resolution: '1K' }, unit_usd: 0.2 },
                    { tier: 'unversioned_1k', when: { resolution: '1K' }, unit_usd: 0.07 },
                    { tier: 'sunburst_2k', when: { version: 'sunburst', resolution: '2K' }, unit_usd: 0.6 },
                    { tier: 'ext_2k', when: { route: 'EXT', resolution: '2K' }, unit_usd: 0.05 },
                    { tier: 'flare_1k', when: { version: 'Flare', resolution: '1K' }, unit_usd: 0.04 },
                  ],
                },
              },
            },
          },
          {
            id: 'gpt-image-2.6-nores',
            available: true,
            versions: ['sunburst', 'flare'],
            default_version: 'sunburst',
            billing_quote: {
              kind: 'tiered',
              unit: 'image',
              groups: {
                default: {
                  ratio: 1,
                  tiers: [
                    { tier: 'sunburst', when: { version: 'sunburst' }, unit_usd: 0.5 },
                    { tier: 'flare', when: { version: 'flare' }, unit_usd: 0.06 },
                  ],
                },
              },
            },
          },
        ],
      },
    };

    const caps = parseGatewayCapabilities(optionsSunburstAndOfficialFirst);
    const gptModel = caps.identityModels?.find((m) => m.id === 'gpt-image-2.6');
    expect(gptModel?.versions).toEqual(['sunburst', 'flare']);
    expect(gptModel?.defaultVersion).toBe('flare');
    const explicitSunburstModel = caps.identityModels?.find((m) => m.id === 'gpt-image-2.6-nores');
    expect(explicitSunburstModel?.defaultVersion).toBe('sunburst');

    const prices = extractGatewayImageModelPrices(null, optionsSunburstAndOfficialFirst, 1);
    expect(prices['gpt-image-2.6']).toEqual({
      defaultUsd: 0.04,
      byResolution: { '1K': 0.04, '2K': 0.05 },
    });
    expect(prices['gpt-image-2.6-nores']).toEqual({ defaultUsd: 0.06 });

    const optionsUnversionedOverSunburst = {
      character: {
        models: [
          {
            id: 'gpt-image-2.6',
            available: true,
            billing_quote: {
              kind: 'tiered',
              unit: 'image',
              tiers: [
                { tier: 'sunburst_2k', when: { version: 'sunburst', resolution: '2K' }, base_usd: 0.6 },
                { tier: 'official_2k', when: { route: 'official', resolution: '2K' }, base_usd: 0.2 },
                { tier: 'plain_2k', when: { resolution: '2K' }, base_usd: 0.08 },
              ],
            },
          },
        ],
      },
    };
    expect(extractGatewayPricing(null, { default: { ratio: 1 } }, optionsUnversionedOverSunburst).characterUnitPriceUsd).toBe(0.08);
  });
});
