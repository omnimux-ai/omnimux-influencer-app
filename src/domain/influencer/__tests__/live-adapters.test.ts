import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_PRICING_CONFIG,
  buildStreamerCharacterSelection,
  extractGatewayPricing,
  hasActiveGatewayTasks,
  hydrateMultiviewTasks,
  isCharacterRouteUnavailableError,
  mergeGatewayCharactersIntoIdentities,
  mergeLocalVideoTaskMetadata,
  normalizeGatewayTask,
  parseGatewayCapabilities,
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
        kind: 'self',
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
      videoPricePerSecUsd: 0.317311,
      characterUnitPriceUsd: 0.051,
      groupRatio: 1,
      isLiveSynced: true,
    });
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
      characterAvailable: false,
      referenceImageAvailable: false,
      multiviewAvailable: false,
    });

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
});
