import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_IMAGE_UPSCALE_OPTIONS,
  DEFAULT_VIDEO_UPSCALE_OPTIONS,
  applyRecommendedVideoUpscaleDefaults,
  coerceImageUpscaleForm,
  coerceVideoUpscaleForm,
  compileImageUpscaleRequest,
  compileVideoUpscaleRequest,
  formatUpscaleCredits,
  isImageTaskKind,
  isUpscalableImageTask,
  isUpscalableVideoTask,
  isVideoTaskKind,
  parseUpscaleCapabilities,
  quoteImageUpscaleCredits,
  quoteVideoUpscaleCredits,
  resolveActiveImageUpscaleModel,
  resolveActiveVideoUpscaleModel,
  resolveRecommendedVideoUpscaleDefaults,
  shouldRefreshUpscaleCapabilitiesOnFocus,
  validateUpscaleImageCandidate,
  validateUpscaleVideoCandidate,
} from '../upscale';

function getDefaultImageUpscaleModel(id: 'volc-image-upscale' | 'nano-banana-3') {
  const model = DEFAULT_IMAGE_UPSCALE_OPTIONS.models.find((m) => m.id === id);
  if (!model) {
    throw new Error(`Missing default image upscale model: ${id}`);
  }
  return model;
}

const SAMPLE_GATEWAY_OPTIONS = {
  availability: {
    character: true,
    image_upscale: false,
    multiview: false,
    reference_image: true,
    styling: true,
    video_upscale: true,
  },
  upscale: {
    image: {
      default_model: 'nano-banana-3',
      models: [
        {
          available: false,
          default_resolution: '2K',
          id: 'nano-banana-3',
          max_images: 14,
          output_formats: ['png', 'jpg', 'jpeg'],
          resolutions: ['2K', '4K', '8K'],
        },
        {
          available: false,
          formats: ['jpeg', 'png', 'bmp'],
          id: 'volc-image-upscale',
          max_bytes: 5242880,
          max_height: 4064,
          max_images: 1,
          max_width: 2128,
          min_height: 50,
          min_width: 50,
          scale_factor: 2,
        },
      ],
    },
    video: {
      containers: ['mp4', 'mov', 'mkv', 'avi', 'ts', 'flv', 'wmv', 'm4v'],
      default_model: 'volc-video-upscale-gen',
      max_input_bytes: 209715200,
      max_input_seconds: 600,
      models: [
        {
          available: true,
          bitrate_levels: ['low', 'medium', 'high'],
          bitrate_max_kbps: 150000,
          bitrate_min_kbps: 10,
          default_resolution: '720p',
          fps_max: 120,
          fps_min: 15,
          id: 'volc-video-upscale-gen',
          max_long_edge: 1920,
          max_short_edge: 1080,
          min_long_edge: 360,
          min_short_edge: 360,
          require_sdr: true,
          resolutions: ['720p', '1080p', '2k', '4k'],
          supports_resolution_limit: false,
        },
        {
          available: true,
          bitrate_levels: ['low', 'medium', 'high'],
          bitrate_max_kbps: 150000,
          bitrate_min_kbps: 10,
          enhance_styles: ['hd', 'natural'],
          fps_max: 120,
          fps_min: 15,
          id: 'volc-video-upscale-standard',
          max_long_edge: 2560,
          max_short_edge: 1440,
          min_long_edge: 360,
          min_short_edge: 360,
          require_sdr: false,
          resolution_limit_max: 2160,
          resolution_limit_min: 128,
          resolutions: ['240p', '360p', '480p', '540p', '720p', '1080p', '2k', '4k'],
          scenes: ['common', 'ugc', 'short_series', 'aigc', 'old_film'],
          supports_resolution_limit: true,
        },
        {
          available: true,
          bitrate_levels: ['low', 'medium', 'high'],
          bitrate_max_kbps: 150000,
          bitrate_min_kbps: 10,
          fps_max: 120,
          fps_min: 15,
          id: 'volc-video-upscale-fast',
          max_long_edge: 2560,
          max_short_edge: 1440,
          min_long_edge: 360,
          min_short_edge: 360,
          require_sdr: false,
          resolution_limit_max: 2160,
          resolution_limit_min: 128,
          resolutions: ['240p', '360p', '480p', '540p', '720p', '1080p', '2k', '4k'],
          supports_resolution_limit: true,
        },
      ],
    },
  },
};

describe('upscale domain helpers', () => {
  it('parses gateway upscale capabilities and deduplicates image output formats', () => {
    const parsed = parseUpscaleCapabilities(SAMPLE_GATEWAY_OPTIONS);
    expect(parsed.videoUpscaleAvailable).toBe(true);
    expect(parsed.imageUpscaleAvailable).toBe(false);
    expect(parsed.videoUpscale?.models.map((m) => m.id)).toEqual([
      'volc-video-upscale-gen',
      'volc-video-upscale-standard',
      'volc-video-upscale-fast',
    ]);
    expect(parsed.videoUpscale?.models[0].requireSdr).toBe(true);
    expect(parsed.videoUpscale?.models[1].scenes).toEqual([
      'common',
      'ugc',
      'short_series',
      'aigc',
      'old_film',
    ]);
    expect(parsed.imageUpscale?.models[0].outputFormats).toEqual(['png', 'jpeg']);
    expect(parsed.imageUpscale?.models[1].scaleFactor).toBe(2);
  });

  it('resolves active available models and coerces incompatible fields on model switch', () => {
    const genModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[0];
    const stdModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[1];
    const fastModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[2];

    const coercedGen = coerceVideoUpscaleForm(
      {
        modelId: genModel.id,
        resolution: '240p',
        resolutionLimit: '1080',
        fps: '60',
        bitrateLevel: 'high',
        bitrate: '8000',
        scene: 'ugc',
        enhanceStyle: 'hd',
      },
      genModel,
    );
    expect(coercedGen.resolutionLimit).toBe('');
    expect(coercedGen.resolution).toBe('720p');
    expect(coercedGen.scene).toBe('');
    expect(coercedGen.enhanceStyle).toBe('');
    expect(coercedGen.fps).toBe('60');
    expect(coercedGen.bitrateLevel).toBe('high');

    const coercedFast = coerceVideoUpscaleForm(
      {
        modelId: fastModel.id,
        resolution: '1080p',
        resolutionLimit: '720',
        fps: '',
        bitrateLevel: '',
        bitrate: '',
        scene: 'ugc',
        enhanceStyle: 'hd',
      },
      fastModel,
    );
    expect(coercedFast.resolutionLimit).toBe('720');
    expect(coercedFast.scene).toBe('');
    expect(coercedFast.enhanceStyle).toBe('');

    expect(
      resolveActiveVideoUpscaleModel(
        [
          { ...genModel, available: false },
          { ...stdModel, available: true },
        ],
        genModel.id,
        genModel.id,
      ).id,
    ).toBe(stdModel.id);

    const volcImg = getDefaultImageUpscaleModel('volc-image-upscale');
    const nb3 = getDefaultImageUpscaleModel('nano-banana-3');
    const coercedVolcImg = coerceImageUpscaleForm(
      { modelId: volcImg.id, resolution: '4K', outputFormat: 'png' },
      volcImg,
    );
    expect(coercedVolcImg.resolution).toBe('');
    expect(coercedVolcImg.outputFormat).toBe('');
    expect(DEFAULT_IMAGE_UPSCALE_OPTIONS.defaultModel).toBe('volc-image-upscale');
    expect(DEFAULT_IMAGE_UPSCALE_OPTIONS.models[0].id).toBe('volc-image-upscale');
    expect(
      resolveActiveImageUpscaleModel(
        [
          { ...nb3, available: false },
          { ...volcImg, available: true },
        ],
        'nano-banana-3',
        'nano-banana-3',
      ).id,
    ).toBe('volc-image-upscale');
    expect(
      resolveActiveImageUpscaleModel(
        [
          { ...volcImg, available: true },
          { ...nb3, available: false },
        ],
        'volc-image-upscale',
        'volc-image-upscale',
      ).id,
    ).toBe('volc-image-upscale');
  });

  it('validates video and image candidates against cloud limits', () => {
    const genModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[0];
    const stdModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[1];

    expect(
      validateUpscaleVideoCandidate(
        { fileNameOrUri: 'clip.mkv', bytes: 1024, durationSec: 30, width: 720, height: 1280 },
        DEFAULT_VIDEO_UPSCALE_OPTIONS,
        genModel,
      ),
    ).toEqual({ ok: true });

    expect(
      validateUpscaleVideoCandidate(
        { fileNameOrUri: 'clip.webm', bytes: 1024 },
        DEFAULT_VIDEO_UPSCALE_OPTIONS,
        genModel,
      ).ok,
    ).toBe(false);

    expect(
      validateUpscaleVideoCandidate(
        { fileNameOrUri: 'big.mp4', bytes: 201 * 1024 * 1024 },
        DEFAULT_VIDEO_UPSCALE_OPTIONS,
        genModel,
      ).ok,
    ).toBe(false);

    expect(
      validateUpscaleVideoCandidate(
        { fileNameOrUri: 'long.mp4', bytes: 1024, durationSec: 601 },
        DEFAULT_VIDEO_UPSCALE_OPTIONS,
        genModel,
      ).ok,
    ).toBe(false);

    expect(
      validateUpscaleVideoCandidate(
        { fileNameOrUri: '4k.mp4', bytes: 1024, width: 2160, height: 3840 },
        DEFAULT_VIDEO_UPSCALE_OPTIONS,
        genModel,
      ).ok,
    ).toBe(false);

    expect(
      validateUpscaleVideoCandidate(
        { fileNameOrUri: '2k.mp4', bytes: 1024, width: 1440, height: 2560 },
        DEFAULT_VIDEO_UPSCALE_OPTIONS,
        stdModel,
      ).ok,
    ).toBe(true);

    const nb3 = getDefaultImageUpscaleModel('nano-banana-3');
    const volcImg = getDefaultImageUpscaleModel('volc-image-upscale');
    expect(
      validateUpscaleImageCandidate({ fileNameOrUri: 'photo.webp', bytes: 8 * 1024 * 1024 }, nb3),
    ).toEqual({ ok: true });
    expect(
      validateUpscaleImageCandidate({ fileNameOrUri: 'photo.bmp', bytes: 1024 }, nb3).ok,
    ).toBe(false);
    expect(
      validateUpscaleImageCandidate({ fileNameOrUri: 'photo.bmp', bytes: 1024, width: 800, height: 1200 }, volcImg),
    ).toEqual({ ok: true });
    expect(
      validateUpscaleImageCandidate({ fileNameOrUri: 'photo.webp', bytes: 1024 }, volcImg).ok,
    ).toBe(false);
    expect(
      validateUpscaleImageCandidate({ fileNameOrUri: 'photo.png', bytes: 6 * 1024 * 1024 }, volcImg).ok,
    ).toBe(false);
    expect(
      validateUpscaleImageCandidate({ fileNameOrUri: 'photo.png', bytes: 1024, width: 3000, height: 1200 }, volcImg).ok,
    ).toBe(false);
  });

  it('compiles video upscale payloads with strict mutual exclusions and range checks', () => {
    const genModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[0];
    const stdModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[1];
    const fastModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[2];

    const missingSource = compileVideoUpscaleRequest({
      model: genModel,
      form: {
        modelId: genModel.id,
        resolution: '720p',
        resolutionLimit: '',
        fps: '',
        bitrateLevel: '',
        bitrate: '',
        scene: '',
        enhanceStyle: '',
      },
    });
    expect(missingSource.ok).toBe(false);

    const conflictSource = compileVideoUpscaleRequest({
      sourceTaskId: 'task_1',
      videoUrl: 'https://files.omnimux.ai/v.mp4',
      model: genModel,
      form: {
        modelId: genModel.id,
        resolution: '720p',
        resolutionLimit: '',
        fps: '',
        bitrateLevel: '',
        bitrate: '',
        scene: '',
        enhanceStyle: '',
      },
    });
    expect(conflictSource.ok).toBe(false);

    const genLimitRejected = compileVideoUpscaleRequest({
      sourceTaskId: 'task_1',
      model: genModel,
      form: {
        modelId: genModel.id,
        resolution: '720p',
        resolutionLimit: '1080',
        fps: '',
        bitrateLevel: '',
        bitrate: '',
        scene: '',
        enhanceStyle: '',
      },
    });
    expect(genLimitRejected.ok).toBe(false);
    if (!genLimitRejected.ok) {
      expect(genLimitRejected.fieldErrors.resolutionLimit).toBeDefined();
    }

    const stdWithLimit = compileVideoUpscaleRequest({
      videoUrl: 'https://files.omnimux.ai/v.mp4',
      model: stdModel,
      form: {
        modelId: stdModel.id,
        resolution: '1080p',
        resolutionLimit: '1080',
        fps: '60',
        bitrateLevel: 'high',
        bitrate: '12000',
        scene: 'ugc',
        enhanceStyle: 'hd',
      },
    });
    expect(stdWithLimit).toEqual({
      ok: true,
      payload: {
        media_type: 'video',
        model: 'volc-video-upscale-standard',
        video_url: 'https://files.omnimux.ai/v.mp4',
        resolution_limit: 1080,
        fps: 60,
        bitrate_level: 'high',
        bitrate: 12000,
        scene: 'ugc',
        enhance_style: 'hd',
      },
    });

    const fastOmitsScene = compileVideoUpscaleRequest({
      sourceTaskId: 'task_vid_1',
      model: fastModel,
      form: {
        modelId: fastModel.id,
        resolution: '2k',
        resolutionLimit: '',
        fps: '',
        bitrateLevel: '',
        bitrate: '',
        scene: 'ugc',
        enhanceStyle: 'hd',
      },
    });
    expect(fastOmitsScene).toEqual({
      ok: true,
      payload: {
        media_type: 'video',
        model: 'volc-video-upscale-fast',
        source_task_id: 'task_vid_1',
        resolution: '2k',
      },
    });

    const badRanges = compileVideoUpscaleRequest({
      sourceTaskId: 'task_vid_1',
      model: stdModel,
      form: {
        modelId: stdModel.id,
        resolution: '',
        resolutionLimit: '64',
        fps: '240',
        bitrateLevel: '',
        bitrate: '5',
        scene: '',
        enhanceStyle: '',
      },
    });
    expect(badRanges.ok).toBe(false);
    if (!badRanges.ok) {
      expect(badRanges.fieldErrors.resolutionLimit).toBeDefined();
      expect(badRanges.fieldErrors.fps).toBeDefined();
      expect(badRanges.fieldErrors.bitrate).toBeDefined();
    }
  });

  it('compiles image upscale payloads for single, multi, task, and volc 2x modes', () => {
    const nb3 = getDefaultImageUpscaleModel('nano-banana-3');
    const volcImg = getDefaultImageUpscaleModel('volc-image-upscale');

    expect(
      compileImageUpscaleRequest({
        imageUrls: ['https://files.omnimux.ai/1.png'],
        model: nb3,
        form: { modelId: nb3.id, resolution: '4K', outputFormat: 'jpeg' },
      }),
    ).toEqual({
      ok: true,
      payload: {
        media_type: 'image',
        model: 'nano-banana-3',
        image_url: 'https://files.omnimux.ai/1.png',
        resolution: '4K',
        output_format: 'jpeg',
      },
    });

    expect(
      compileImageUpscaleRequest({
        imageUrls: ['https://files.omnimux.ai/1.png', 'https://files.omnimux.ai/2.png'],
        model: nb3,
        form: { modelId: nb3.id, resolution: '2K', outputFormat: 'png' },
      }),
    ).toEqual({
      ok: true,
      payload: {
        media_type: 'image',
        model: 'nano-banana-3',
        image_urls: ['https://files.omnimux.ai/1.png', 'https://files.omnimux.ai/2.png'],
        resolution: '2K',
        output_format: 'png',
      },
    });

    expect(
      compileImageUpscaleRequest({
        imageUrls: Array.from({ length: 15 }, (_, i) => `https://files.omnimux.ai/${i}.png`),
        model: nb3,
        form: { modelId: nb3.id, resolution: '2K', outputFormat: 'png' },
      }).ok,
    ).toBe(false);

    expect(
      compileImageUpscaleRequest({
        sourceTaskId: 'task_char_1',
        model: volcImg,
        form: { modelId: volcImg.id, resolution: '4K', outputFormat: 'png' },
      }),
    ).toEqual({
      ok: true,
      payload: {
        media_type: 'image',
        model: 'volc-image-upscale',
        source_task_id: 'task_char_1',
      },
    });

    expect(
      compileImageUpscaleRequest({
        imageUrls: ['https://files.omnimux.ai/1.png', 'https://files.omnimux.ai/2.png'],
        model: volcImg,
        form: { modelId: volcImg.id, resolution: '', outputFormat: '' },
      }).ok,
    ).toBe(false);
  });

  it('classifies upscalable video and image tasks across Mock and Live modes', () => {
    expect(isVideoTaskKind('video')).toBe(true);
    expect(isVideoTaskKind('video_upscale')).toBe(true);
    expect(isVideoTaskKind('image_upscale')).toBe(false);

    expect(isImageTaskKind('character')).toBe(true);
    expect(isImageTaskKind('styling')).toBe(true);
    expect(isImageTaskKind('image_upscale')).toBe(true);
    expect(isImageTaskKind('video_upscale')).toBe(false);

    expect(
      isUpscalableVideoTask(
        {
          task_id: 'up_1',
          kind: 'video_upscale',
          status: 'succeeded',
          video_uri: 'https://files.omnimux.ai/up.mp4',
        },
        'live',
      ),
    ).toBe(true);
    expect(
      isUpscalableVideoTask(
        {
          task_id: 'up_2',
          kind: 'video_upscale',
          status: 'succeeded',
          video_uri: 'mock://up.mp4',
        },
        'live',
      ),
    ).toBe(false);
    expect(
      isUpscalableImageTask(
        {
          task_id: 'img_1',
          kind: 'image_upscale',
          status: 'succeeded',
          image_uri: 'https://files.omnimux.ai/up.png',
        },
        'live',
      ),
    ).toBe(true);
  });

  it('parses billing_quote from gateway options and ignores dynamic or malformed entries', () => {
    const payload = structuredClone(SAMPLE_GATEWAY_OPTIONS) as Record<string, unknown>;
    const upscale = payload.upscale as {
      image: { models: Record<string, unknown>[] };
      video: { models: Record<string, unknown>[] };
    };
    upscale.image.models[1].available = true;
    upscale.image.models[1].billing_quote = {
      kind: 'linear',
      unit: 'image',
      quantity_field: 'image_count',
      base_usd: 0.0008823529411764706,
      groups: { default: { ratio: 1, unit_usd: 0.0008823529411764706 } },
    };
    upscale.video.models[0].billing_quote = {
      kind: 'tiered',
      unit: 'second',
      quantity_field: 'seconds',
      dimensions: ['fps_tier', 'resolution'],
      groups: {
        default: {
          ratio: 1,
          tiers: [
            { tier: '720p_30', when: { resolution: '720p', fps_tier: 'lte30' }, unit_usd: 0.006127 },
            { tier: '1080p_60', when: { resolution: '1080p', fps_tier: '30_60' }, unit_usd: 0.02451 },
          ],
        },
      },
    };
    upscale.video.models[1].billing_quote = { kind: 'dynamic', groups: {} };

    const parsed = parseUpscaleCapabilities(payload);
    expect(parsed.imageUpscale?.models[1].billingQuote?.kind).toBe('linear');
    expect(parsed.imageUpscale?.models[1].billingQuote?.groups.default.unit_usd).toBeCloseTo(
      0.0008823529411764706,
      12,
    );
    expect(parsed.videoUpscale?.models[0].billingQuote?.kind).toBe('tiered');
    expect(parsed.videoUpscale?.models[1].billingQuote).toBeUndefined();
  });

  it('quotes image and video upscale credits accurately and never fabricates missing inputs', () => {
    const volcImg = getDefaultImageUpscaleModel('volc-image-upscale');
    const nb3 = getDefaultImageUpscaleModel('nano-banana-3');
    const imgQuote = quoteImageUpscaleCredits(
      volcImg,
      { resolution: '' },
      1,
    );
    expect(imgQuote).not.toBeNull();
    expect(formatUpscaleCredits(imgQuote!.credits)).toBe('0.0088');
    expect(
      quoteImageUpscaleCredits(nb3, { resolution: '2K' }, 2),
    ).toBeNull();

    const stdVideo = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[1];
    const localVideo = {
      kind: 'local' as const,
      uri: 'file:///clip.mp4',
      fileName: 'clip.mp4',
      container: 'mp4',
      durationSec: 10,
      width: 1080,
      height: 1920,
    };
    const q1080 = quoteVideoUpscaleCredits(
      stdVideo,
      { resolution: '1080p', resolutionLimit: '', fps: '' },
      localVideo,
    );
    expect(q1080?.credits).toBeCloseTo(0.003676 * 10 * 10, 6);
    expect(formatUpscaleCredits(q1080!.credits)).toBe('0.3676');

    const qLimit60 = quoteVideoUpscaleCredits(
      stdVideo,
      { resolution: '', resolutionLimit: '1440', fps: '60' },
      localVideo,
    );
    expect(qLimit60?.credits).toBeCloseTo(0.014706 * 10 * 10, 6);
    expect(formatUpscaleCredits(qLimit60!.credits)).toBe('1.47');

    expect(
      quoteVideoUpscaleCredits(
        stdVideo,
        { resolution: '1080p', resolutionLimit: '', fps: '' },
        { ...localVideo, durationSec: undefined },
      ),
    ).toBeNull();

    const fixedImageQuote = quoteImageUpscaleCredits(
      {
        ...volcImg,
        billingQuote: {
          kind: 'fixed',
          unit: 'request',
          base_usd: 0.05,
          groups: { default: { ratio: 1, unit_usd: 0.05 } },
        },
      },
      { resolution: '' },
      3,
    );
    expect(fixedImageQuote?.usd).toBeCloseTo(0.05, 12);
    expect(fixedImageQuote?.credits).toBeCloseTo(0.5, 12);

    const fixedVideoQuote = quoteVideoUpscaleCredits(
      {
        ...stdVideo,
        billingQuote: {
          kind: 'fixed',
          unit: 'request',
          base_usd: 0.2,
          groups: { default: { ratio: 0.5, unit_usd: 0.1 } },
        },
      },
      { resolution: '1080p', resolutionLimit: '', fps: '' },
      { ...localVideo, durationSec: undefined },
    );
    expect(fixedVideoQuote?.usd).toBeCloseTo(0.1, 12);
    expect(fixedVideoQuote?.credits).toBeCloseTo(1, 12);

    expect(
      quoteImageUpscaleCredits(
        {
          ...getDefaultImageUpscaleModel('nano-banana-3'),
          available: true,
          billingQuote: {
            kind: 'tiered',
            unit: 'image',
            groups: {
              default: {
                ratio: 1,
                tiers: [
                  { tier: 'ext_2k', when: { resolution: '2K', route: 'ext' }, unit_usd: 0.019 },
                  { tier: 'official_2k', when: { resolution: '2K', route: 'official' }, unit_usd: 0.06 },
                ],
              },
            },
          },
        },
        { resolution: '2K' },
        1,
      ),
    ).toBeNull();

    expect(
      quoteVideoUpscaleCredits(
        {
          ...stdVideo,
          billingQuote: {
            kind: 'tiered',
            unit: 'second',
            groups: {
              default: {
                ratio: 1,
                tiers: [
                  { tier: 'a', when: { resolution: '720p', fps_tier: 'lte30' }, unit_usd: 0.002 },
                  { tier: 'b', when: { resolution: '720p', fps_tier: 'lte30' }, unit_usd: 0.005 },
                ],
              },
            },
          },
        },
        { resolution: '720p', resolutionLimit: '', fps: '' },
        localVideo,
      ),
    ).toBeNull();

    expect(formatUpscaleCredits(100)).toBe('100');
    expect(formatUpscaleCredits(110)).toBe('110');
    expect(formatUpscaleCredits(1000)).toBe('1000');
    expect(formatUpscaleCredits(1.5)).toBe('1.5');
    expect(formatUpscaleCredits(99.999)).toBe('100');

    const qLimitPriority = quoteVideoUpscaleCredits(
      stdVideo,
      { resolution: '720p', resolutionLimit: '1440', fps: '60' },
      localVideo,
    );
    expect(qLimitPriority?.credits).toBeCloseTo(0.014706 * 10 * 10, 6);

    expect(
      quoteVideoUpscaleCredits(
        stdVideo,
        { resolution: '720p', resolutionLimit: 'abc', fps: '' },
        localVideo,
      ),
    ).toBeNull();
    expect(
      quoteVideoUpscaleCredits(
        stdVideo,
        { resolution: '720p', resolutionLimit: '', fps: 'abc' },
        localVideo,
      ),
    ).toBeNull();
    expect(
      quoteVideoUpscaleCredits(
        stdVideo,
        { resolution: '720p', resolutionLimit: '', fps: '240' },
        localVideo,
      ),
    ).toBeNull();

    const ratioOnlyLinear = quoteImageUpscaleCredits(
      {
        ...volcImg,
        billingQuote: {
          kind: 'linear',
          unit: 'image',
          base_usd: 0.2,
          groups: { vip: { ratio: 0.5 } },
        },
      },
      { resolution: '' },
      2,
    );
    expect(ratioOnlyLinear?.usd).toBeCloseTo(0.2, 12);
    expect(
      quoteImageUpscaleCredits(
        {
          ...volcImg,
          billingQuote: {
            kind: 'linear',
            unit: 'image',
            base_usd: 0.2,
            groups: { free: { ratio: 0, unit_usd: 0 } },
          },
        },
        { resolution: '' },
        1,
      ),
    ).toBeNull();
    expect(
      quoteImageUpscaleCredits(
        {
          ...volcImg,
          billingQuote: {
            kind: 'linear',
            unit: 'image',
            base_usd: 0.2,
            groups: {},
          },
        },
        { resolution: '' },
        1,
      ),
    ).toBeNull();
    expect(
      quoteImageUpscaleCredits(
        {
          ...getDefaultImageUpscaleModel('nano-banana-3'),
          available: true,
          billingQuote: {
            kind: 'tiered',
            unit: 'image',
            tiers: [{ tier: '2k', when: { resolution: '2K' }, base_usd: 0.05 }],
            groups: { free: { ratio: 0 } },
          },
        },
        { resolution: '2K' },
        1,
      ),
    ).toBeNull();
    expect(
      quoteVideoUpscaleCredits(
        stdVideo,
        { resolution: '6k', resolutionLimit: '', fps: '' },
        localVideo,
      ),
    ).toBeNull();
    expect(
      quoteVideoUpscaleCredits(
        stdVideo,
        { resolution: '', resolutionLimit: '50', fps: '' },
        localVideo,
      ),
    ).toBeNull();
  });

  it('requires focus refresh when capability is cached false or unset', () => {
    expect(shouldRefreshUpscaleCapabilitiesOnFocus(false, true)).toBe(true);
    expect(shouldRefreshUpscaleCapabilitiesOnFocus(undefined, false)).toBe(true);
    expect(shouldRefreshUpscaleCapabilitiesOnFocus(null, true)).toBe(true);
    expect(shouldRefreshUpscaleCapabilitiesOnFocus(true, false)).toBe(true);
    expect(shouldRefreshUpscaleCapabilitiesOnFocus(true, true)).toBe(false);
  });

  it('recommends natural video upscale defaults by source kind without overwriting user selections', () => {
    const genModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[0];
    const stdModel = DEFAULT_VIDEO_UPSCALE_OPTIONS.models[1];

    expect(resolveRecommendedVideoUpscaleDefaults({ kind: 'task' }, stdModel)).toEqual({
      scene: 'aigc',
      enhanceStyle: 'natural',
    });
    expect(resolveRecommendedVideoUpscaleDefaults({ kind: 'local' }, stdModel)).toEqual({
      scene: 'ugc',
      enhanceStyle: 'natural',
    });
    expect(resolveRecommendedVideoUpscaleDefaults(null, stdModel)).toEqual({
      scene: '',
      enhanceStyle: 'natural',
    });
    expect(resolveRecommendedVideoUpscaleDefaults({ kind: 'task' }, genModel)).toEqual({
      scene: '',
      enhanceStyle: '',
    });

    const autoFilled = applyRecommendedVideoUpscaleDefaults(
      {
        modelId: stdModel.id,
        resolution: '1080p',
        resolutionLimit: '',
        fps: '',
        bitrateLevel: '',
        bitrate: '',
        scene: '',
        enhanceStyle: '',
      },
      { kind: 'task' },
      stdModel,
    );
    expect(autoFilled.scene).toBe('aigc');
    expect(autoFilled.enhanceStyle).toBe('natural');

    const preservedManual = applyRecommendedVideoUpscaleDefaults(
      {
        modelId: stdModel.id,
        resolution: '1080p',
        resolutionLimit: '',
        fps: '',
        bitrateLevel: '',
        bitrate: '',
        scene: 'short_series',
        enhanceStyle: 'hd',
      },
      { kind: 'task' },
      stdModel,
    );
    expect(preservedManual.scene).toBe('short_series');
    expect(preservedManual.enhanceStyle).toBe('hd');
  });
});
