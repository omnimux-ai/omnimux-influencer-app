import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import {
  filterVisibleWorkTasks,
  normalizeGatewayTask,
  parseGatewayCapabilities,
  selectHomeRecentWorks,
} from '../live-adapters';
import { CUSTOM_STYLE_OVERRIDE_ID, DEFAULT_STYLE_OVERRIDES } from '../remake-recipe';
import {
  STYLE_EXTRACT_ASPECT_RATIO,
  STYLE_EXTRACT_DEFAULT_CREDITS,
  STYLE_EXTRACT_DIMENSIONS,
  STYLE_EXTRACT_DIM_META,
  STYLE_EXTRACT_MAX_POLL_MS,
  STYLE_EXTRACT_MIN_POLL_MS,
  STYLE_EXTRACT_MODEL,
  STYLE_EXTRACT_MODEL_VERSION,
  buildFilmstripSampleTimes,
  clampFrameTimeSec,
  computeNextExtractPollDelayMs,
  detectImageFormatFromHeader,
  formatFrameTimeSec,
  formatStyleExtractCredits,
  getStyleExtractDimMeta,
  inferPickedStyleMediaKind,
  isRemakeSubmitBlockedByStyleExtracts,
  isStyleExtractDimension,
  quoteStyleExtractCredits,
  resolveActiveCustomRefMedia,
  resolveStyleReferenceContainer,
  resolveStyleSheetBackPhase,
  resolveStyleTemplateFooterSummary,
  validateStyleFrameVideoCandidate,
} from '../style-extract';
import type { InfluencerTask, StyleDimensionId, StyleExtractRecord } from '../types';

function makeExtractRecord(
  dim: StyleDimensionId,
  overrides: Partial<StyleExtractRecord> = {},
): StyleExtractRecord {
  return {
    dim,
    status: 'succeeded',
    progress: 100,
    sourceKind: 'video_frame',
    sourceLabel: `自选${STYLE_EXTRACT_DIM_META[dim].label}`,
    sourceUri: `file:///tmp/${dim}-source.jpg`,
    viewMode: 'extracted',
    extractedUri: `https://files.omnimux.ai/${dim}-cutout.png`,
    extractedRemoteUrl: `https://files.omnimux.ai/${dim}-cutout.png`,
    updatedAt: 1700000000000,
    ...overrides,
  };
}

describe('style-extract domain rules', () => {
  it('locks model parameters and covers the 4 remake dimensions (excluding style)', () => {
    expect(STYLE_EXTRACT_MODEL).toBe('gpt-image-2.6');
    expect(STYLE_EXTRACT_MODEL_VERSION).toBe('flare');
    expect(STYLE_EXTRACT_ASPECT_RATIO).toBe('3:4');
    expect(STYLE_EXTRACT_DEFAULT_CREDITS).toBe(0.11);
    expect(STYLE_EXTRACT_DIMENSIONS).toEqual(['outfit', 'hair', 'accessory', 'scene']);

    for (const dim of STYLE_EXTRACT_DIMENSIONS) {
      expect(isStyleExtractDimension(dim)).toBe(true);
      const meta = getStyleExtractDimMeta(dim);
      expect(meta.extractBtnLabel.length).toBeGreaterThan(0);
      expect(meta.extractBtnLabel).not.toContain('·');
    }
    expect(STYLE_EXTRACT_DIM_META.accessory).toMatchObject({
      label: '配饰',
      title: '配饰参考',
      extractBtnLabel: '提取配饰',
      resultLabel: '配饰参考图',
    });
    expect(isStyleExtractDimension('style')).toBe(false);
    expect(isStyleExtractDimension('unknown')).toBe(false);
  });

  it('quotes and formats 0.11 credits deterministically across group ratios', () => {
    expect(quoteStyleExtractCredits()).toBe(0.11);
    expect(formatStyleExtractCredits(0.11)).toBe('0.11');
    expect(quoteStyleExtractCredits(0.011, 2)).toBe(0.22);
    expect(quoteStyleExtractCredits(0.011, 1, 0.25)).toBe(0.25);
    expect(formatStyleExtractCredits(1)).toBe('1');
  });

  it('blocks submit while accessory or scene (single or concurrent) extractions run and unlocks after resolution', () => {
    // Unblocked cleanly when idle/empty
    expect(
      isRemakeSubmitBlockedByStyleExtracts({
        overrides: { ...DEFAULT_STYLE_OVERRIDES },
        styleExtracts: {},
      }).blocked,
    ).toBe(false);

    // Single accessory extraction running -> blocked (even when UI switches back or accessory stays running)
    const accessoryRunning = isRemakeSubmitBlockedByStyleExtracts({
      overrides: { ...DEFAULT_STYLE_OVERRIDES, accessory: CUSTOM_STYLE_OVERRIDE_ID },
      styleExtracts: {
        accessory: makeExtractRecord('accessory', {
          status: 'running',
          progress: 45,
          extractedUri: undefined,
        }),
      },
    });
    expect(accessoryRunning.blocked).toBe(true);
    expect(accessoryRunning.reason).toBe('extracting');
    expect(accessoryRunning.generatingDims).toEqual(['accessory']);

    // Single scene extraction submitting -> blocked
    const sceneSubmitting = isRemakeSubmitBlockedByStyleExtracts({
      overrides: { ...DEFAULT_STYLE_OVERRIDES, scene: CUSTOM_STYLE_OVERRIDE_ID },
      styleExtracts: {
        scene: makeExtractRecord('scene', {
          status: 'submitting',
          progress: 8,
          extractedUri: undefined,
        }),
      },
    });
    expect(sceneSubmitting.blocked).toBe(true);
    expect(sceneSubmitting.generatingDims).toEqual(['scene']);

    // Concurrent accessory + scene: accessory finished, scene still running -> STILL blocked
    const partialDone = isRemakeSubmitBlockedByStyleExtracts({
      overrides: {
        ...DEFAULT_STYLE_OVERRIDES,
        accessory: CUSTOM_STYLE_OVERRIDE_ID,
        scene: CUSTOM_STYLE_OVERRIDE_ID,
      },
      styleExtracts: {
        accessory: makeExtractRecord('accessory', { status: 'succeeded' }),
        scene: makeExtractRecord('scene', { status: 'running', progress: 72, extractedUri: undefined }),
      },
      customImages: {
        accessory: {
          id: 'acc_ok',
          dim: 'accessory',
          label: '配饰参考图',
          uri: 'https://files.omnimux.ai/acc-cutout.png',
        },
      },
    });
    expect(partialDone.blocked).toBe(true);
    expect(partialDone.generatingDims).toEqual(['scene']);

    // Both finished -> unblocked!
    const bothDone = isRemakeSubmitBlockedByStyleExtracts({
      overrides: {
        ...DEFAULT_STYLE_OVERRIDES,
        accessory: CUSTOM_STYLE_OVERRIDE_ID,
        scene: CUSTOM_STYLE_OVERRIDE_ID,
      },
      styleExtracts: {
        accessory: makeExtractRecord('accessory', { status: 'succeeded' }),
        scene: makeExtractRecord('scene', { status: 'succeeded' }),
      },
      customImages: {
        accessory: { id: 'acc_ok', dim: 'accessory', label: '配饰参考图', uri: 'https://a.png' },
        scene: { id: 'sc_ok', dim: 'scene', label: '场景参考图', uri: 'https://b.png' },
      },
    });
    expect(bothDone.blocked).toBe(false);

    // Failed active custom dimension without custom image -> blocked until resolved or switched
    const failedAccessory = isRemakeSubmitBlockedByStyleExtracts({
      overrides: { ...DEFAULT_STYLE_OVERRIDES, accessory: CUSTOM_STYLE_OVERRIDE_ID },
      styleExtracts: {
        accessory: makeExtractRecord('accessory', {
          status: 'failed',
          progress: 0,
          extractedUri: undefined,
          errorMessage: '上游失败',
        }),
      },
    });
    expect(failedAccessory.blocked).toBe(true);
    expect(failedAccessory.reason).toBe('failed');
    expect(failedAccessory.failedActiveDims).toEqual(['accessory']);

    // Switching away to preset unlocks even if failed record existed earlier
    const switchedToPreset = isRemakeSubmitBlockedByStyleExtracts({
      overrides: { ...DEFAULT_STYLE_OVERRIDES, accessory: 'gala_pearl' },
      styleExtracts: {
        accessory: makeExtractRecord('accessory', { status: 'failed', extractedUri: undefined }),
      },
    });
    expect(switchedToPreset.blocked).toBe(false);
  });

  it('resolves extracted vs original media cleanly when switching compare mode', () => {
    const rec = makeExtractRecord('scene', {
      sourceUri: 'file:///tmp/frame.jpg',
      sourceRemoteUrl: 'https://files.omnimux.ai/frame.jpg',
      sourceMimeType: 'image/jpeg',
      sourceBytes: 12345,
      extractedUri: 'https://files.omnimux.ai/scene-cutout.png',
      extractedRemoteUrl: 'https://files.omnimux.ai/scene-cutout.png',
      viewMode: 'extracted',
    });
    expect(resolveActiveCustomRefMedia({ record: rec })).toMatchObject({
      uri: 'https://files.omnimux.ai/scene-cutout.png',
      remoteUrl: 'https://files.omnimux.ai/scene-cutout.png',
    });
    expect(
      resolveActiveCustomRefMedia({ record: { ...rec, viewMode: 'original' } }),
    ).toMatchObject({
      uri: 'file:///tmp/frame.jpg',
      remoteUrl: 'https://files.omnimux.ai/frame.jpg',
      mimeType: 'image/jpeg',
      bytes: 12345,
    });
  });

  it('clamps frame timestamps strictly below video duration and builds 8 monotonic filmstrip samples', () => {
    expect(clampFrameTimeSec(-2, 12)).toBe(0);
    expect(clampFrameTimeSec(12, 12)).toBeLessThan(12);
    expect(clampFrameTimeSec(11.99, 12)).toBe(11.92);

    const times = buildFilmstripSampleTimes(10, 8);
    expect(times).toHaveLength(8);
    for (let i = 1; i < times.length; i += 1) {
      expect(times[i]).toBeGreaterThanOrEqual(times[i - 1]);
      expect(times[i]).toBeLessThan(10);
    }
    expect(formatFrameTimeSec(12.34)).toBe('00:12.3');
  });

  it('detects PNG, WebP, and JPEG image magic bytes accurately', () => {
    expect(detectImageFormatFromHeader(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toEqual({
      ext: 'png',
      mimeType: 'image/png',
    });
    expect(
      detectImageFormatFromHeader(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
      ),
    ).toEqual({
      ext: 'webp',
      mimeType: 'image/webp',
    });
    expect(detectImageFormatFromHeader(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      ext: 'jpg',
      mimeType: 'image/jpeg',
    });
  });

  it('enforces >= 5s polling floor and honors 429 retry-after backoff', () => {
    expect(computeNextExtractPollDelayMs(1)).toBeGreaterThanOrEqual(STYLE_EXTRACT_MIN_POLL_MS);
    expect(computeNextExtractPollDelayMs(1, 2)).toBe(STYLE_EXTRACT_MIN_POLL_MS);
    expect(computeNextExtractPollDelayMs(1, 9.2)).toBe(9200);
    expect(computeNextExtractPollDelayMs(2, 60)).toBe(STYLE_EXTRACT_MAX_POLL_MS);
  });

  it('parses style_extract gateway options & filters style_extract tasks out of works', () => {
    const caps = parseGatewayCapabilities({
      availability: {
        style_extract: true,
      },
      style_extract: {
        model: 'gpt-image-2.6',
        model_version: 'flare',
        aspect_ratio: '3:4',
        dimensions: ['outfit', 'hair', 'accessory', 'scene', 'style'],
        credits_per_extract: 0.11,
        unit_price_usd: 0.011,
      },
    });
    expect(caps.styleExtractAvailable).toBe(true);
    expect(caps.styleExtract).toMatchObject({
      model: 'gpt-image-2.6',
      modelVersion: 'flare',
      aspectRatio: '3:4',
      dimensions: ['outfit', 'hair', 'accessory', 'scene'],
      creditsPerExtract: 0.11,
    });

    const extractTask = normalizeGatewayTask({
      task_id: 'se_task_1',
      kind: 'style_extract',
      status: 'succeeded',
      progress: 100,
      title: '',
      input: { dimension: 'accessory', model: 'gpt-image-2.6' },
      artifacts: [{ type: 'image', content_url: 'https://files.omnimux.ai/acc.png' }],
    });
    expect(extractTask.title).toBe('元素提取');
    expect(extractTask.params).toEqual(['元素提取', '配饰', 'Om Image 2.6']);

    const historicalStyleTask = normalizeGatewayTask({
      task_id: 'se_task_legacy_style',
      kind: 'style_extract',
      status: 'succeeded',
      progress: 100,
      title: '',
      input: { dimension: 'style', model: 'gpt-image-2.6' },
      artifacts: [{ type: 'image', content_url: 'https://files.omnimux.ai/style.png' }],
    });
    expect(historicalStyleTask.title).toBe('元素提取');
    expect(historicalStyleTask.params).toEqual(['元素提取', 'Om Image 2.6']);

    const tasks: InfluencerTask[] = [
      extractTask,
      {
        task_id: 'vid_1',
        kind: 'video',
        status: 'succeeded',
        progress: 100,
        title: '成片',
      },
    ];
    expect(filterVisibleWorkTasks(tasks).map((t) => t.task_id)).toEqual(['vid_1']);
    expect(selectHomeRecentWorks(tasks).map((t) => t.task_id)).toEqual(['vid_1']);
  });

  it('infers mixed album media types and validates style frame videos without duration limits', () => {
    expect(inferPickedStyleMediaKind({ type: 'video', uri: 'ph://abc' })).toBe('video');
    expect(inferPickedStyleMediaKind({ type: 'pairedVideo', uri: 'file:///a.mov' })).toBe('video');
    expect(inferPickedStyleMediaKind({ mimeType: 'video/quicktime', uri: 'file:///x' })).toBe('video');
    expect(inferPickedStyleMediaKind({ fileName: 'clip.M4V' })).toBe('video');
    expect(inferPickedStyleMediaKind({ type: 'image', mimeType: 'image/jpeg', fileName: 'look.jpg' })).toBe('image');

    expect(resolveStyleReferenceContainer({ mimeType: 'video/quicktime' })).toBe('mov');
    expect(resolveStyleReferenceContainer({ fileName: 'look.m4v' })).toBe('m4v');
    expect(resolveStyleReferenceContainer({ uri: 'file:///tmp/demo.mp4?v=1' })).toBe('mp4');
    expect(resolveStyleReferenceContainer({ fileName: 'movie.avi' })).toBe('other');

    // < 4s, > 30s, and unknown durations are all allowed because only a single frame is captured
    expect(validateStyleFrameVideoCandidate({ container: 'mp4', durationSec: 1.5 })).toEqual({
      ok: true,
      durationSec: 1.5,
    });
    expect(validateStyleFrameVideoCandidate({ container: 'mov', durationSec: 185 })).toEqual({
      ok: true,
      durationSec: 185,
    });
    expect(validateStyleFrameVideoCandidate({ container: 'm4v', durationSec: null })).toEqual({
      ok: true,
      durationSec: 10,
    });
    expect(validateStyleFrameVideoCandidate({ container: 'other', durationSec: 12 })).toEqual({
      ok: false,
      reason: '仅支持 MP4 或 MOV 格式视频',
    });
  });

  it('formats two-step template footer summaries and resolves phase back-navigation deterministically', () => {
    expect(resolveStyleTemplateFooterSummary(null)).toBe('选择模板截取画面');
    expect(resolveStyleTemplateFooterSummary({ title: '财阀千金晚宴回眸', duration: 12 })).toBe(
      '已选 财阀千金晚宴回眸 12s',
    );
    expect(resolveStyleTemplateFooterSummary({ title: ' ', duration: 10 })).toBe(
      '已选 1 个模板 10s',
    );
    expect(resolveStyleTemplateFooterSummary({ title: '韩系女团卡点热舞', duration: 13.83 })).toBe(
      '已选 韩系女团卡点热舞 14s',
    );
    expect(resolveStyleTemplateFooterSummary({ title: '清冷新中式回眸', duration: 0 })).toBe(
      '已选 清冷新中式回眸',
    );
    expect(resolveStyleTemplateFooterSummary({ title: '清冷新中式回眸', duration: null })).toBe(
      '已选 清冷新中式回眸',
    );

    expect(
      resolveStyleSheetBackPhase({ phase: 'source', scrubberOrigin: 'current', draftFromVideo: false }),
    ).toBeNull();
    expect(
      resolveStyleSheetBackPhase({ phase: 'link', scrubberOrigin: 'current', draftFromVideo: false }),
    ).toBe('source');
    expect(
      resolveStyleSheetBackPhase({ phase: 'template', scrubberOrigin: 'current', draftFromVideo: false }),
    ).toBe('source');
    expect(
      resolveStyleSheetBackPhase({ phase: 'scrubber', scrubberOrigin: 'template', draftFromVideo: false }),
    ).toBe('template');
    expect(
      resolveStyleSheetBackPhase({ phase: 'scrubber', scrubberOrigin: 'link', draftFromVideo: false }),
    ).toBe('link');
    expect(
      resolveStyleSheetBackPhase({ phase: 'scrubber', scrubberOrigin: 'album', draftFromVideo: false }),
    ).toBe('source');
    expect(
      resolveStyleSheetBackPhase({ phase: 'ready', scrubberOrigin: 'template', draftFromVideo: true }),
    ).toBe('scrubber');
    expect(
      resolveStyleSheetBackPhase({ phase: 'ready', scrubberOrigin: 'album', draftFromVideo: false }),
    ).toBe('source');
    expect(
      resolveStyleSheetBackPhase({ phase: 'compare', scrubberOrigin: 'current', draftFromVideo: true }),
    ).toBeNull();
  });

  it('enforces converged StyleReferenceSheet sources, two-step template selection, and clean copy', async () => {
    const reader = (
      globalThis as unknown as {
        Bun: { file: (u: URL) => { text: () => Promise<string> } };
      }
    ).Bun;
    const [sheetSrc, templateGridSrc] = await Promise.all([
      reader
        .file(new URL('../../../components/remake/StyleReferenceSheet.tsx', import.meta.url))
        .text(),
      reader
        .file(new URL('../../../components/ui/ExploreTemplatePickerGrid.tsx', import.meta.url))
        .text(),
    ]);

    expect(sheetSrc).toContain("mediaTypes: ['images', 'videos']");
    for (const [key, expectedZh] of [
      ['common.importFromAlbum', '相册导入'],
      ['styleRef.linkTitle', '链接导入'],
      ['styleRef.templateTitle', '模板导入'],
      ['retouch.captureFrame', '截取画面'],
    ] as const) {
      expect(sheetSrc).toContain(`t('${key}')`);
      expect(ZH_CN_MESSAGES[key]).toBe(expectedZh);
      expect(EN_MESSAGES[key]).toBeTruthy();
      expect(EN_MESSAGES[key]).not.toMatch(/[\u4e00-\u9fff·✦]/);
    }
    expect(sheetSrc).toContain('importStyleReferenceVideoFromLink');
    expect(sheetSrc).toContain('preuploadLocalImage');
    expect(sheetSrc).toContain('ExploreTemplatePickerGrid');
    expect(sheetSrc).toContain('VideoFrameScrubber');
    expect(sheetSrc).not.toContain('上传本地图片');
    expect(sheetSrc).not.toContain('上传本地视频');
    expect(sheetSrc).not.toContain('·');

    expect(templateGridSrc).toContain('formatTemplateDurationSec(item.duration)');
    expect(templateGridSrc).toContain('styles.templateMetaRow');
    expect(templateGridSrc).toContain('styles.templateDuration');
    expect(templateGridSrc).toMatch(/templateDuration:\s*\{[\s\S]*?flexShrink:\s*0[\s\S]*?tabular-nums/);
    expect(templateGridSrc).not.toContain('formatPickerDuration');
    expect(templateGridSrc).not.toContain('·');
  });
});
