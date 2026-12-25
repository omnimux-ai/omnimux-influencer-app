import { describe, expect, it } from 'bun:test';
import type { InfluencerTask, StreamerIdentity } from '../types';
import {
  DEFAULT_MAX_BACKFILL_WIDE_SPAN,
  DEFAULT_WIDE_CARD_RATIO,
  MAX_WIDE_CARD_RATIO,
  MIN_WIDE_CARD_RATIO,
  clampWideCardAspectRatio,
  classifyMediaOrientation,
  formatActiveTaskStatusLabel,
  groupAdaptiveGridRows,
  parseAspectRatioString,
  resolveIdentityMediaAspectRatio,
  resolvePlayableTaskVideoUri,
  resolveRemakeFromTaskPlan,
  resolveRemoteTaskVideoUri,
  resolveTaskMediaAspectRatio,
  resolveVideoThumbnailCacheKey,
  resolveWorkCardMedia,
  shouldContainIdentityImage,
  shouldContainTaskImage,
  shouldPreferVideoFirstFramePreview,
} from '../work-preview';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

describe('work preview domain helpers', () => {
  it('resolves playable video URIs and rejects mock, empty, and non-video tasks', () => {
    expect(
      resolvePlayableTaskVideoUri({
        kind: 'video',
        video_uri: '  https://files.omnimux.ai/out/clip.mp4  ',
      }),
    ).toBe('https://files.omnimux.ai/out/clip.mp4');

    expect(
      resolvePlayableTaskVideoUri({
        kind: 'video',
        video_uri: 'HTTP://cdn.example.com/clip.mp4',
      }),
    ).toBe('HTTP://cdn.example.com/clip.mp4');

    expect(
      resolvePlayableTaskVideoUri({
        kind: 'video',
        video_uri: 'file:///var/mobile/Containers/Data/clip.mp4',
      }),
    ).toBe('file:///var/mobile/Containers/Data/clip.mp4');

    expect(
      resolvePlayableTaskVideoUri({
        kind: 'video_upscale',
        video_uri: 'https://files.omnimux.ai/out/upscaled.mp4',
      }),
    ).toBe('https://files.omnimux.ai/out/upscaled.mp4');

    expect(
      resolvePlayableTaskVideoUri({
        kind: 'video',
        video_uri: 'mock://w3.mp4',
      }),
    ).toBeNull();

    expect(
      resolvePlayableTaskVideoUri({
        kind: 'video',
        video_uri: '   ',
      }),
    ).toBeNull();

    expect(
      resolvePlayableTaskVideoUri({
        kind: 'character',
        video_uri: 'https://files.omnimux.ai/out/clip.mp4',
      }),
    ).toBeNull();

    expect(resolvePlayableTaskVideoUri(null)).toBeNull();
    expect(resolvePlayableTaskVideoUri(undefined)).toBeNull();

    expect(
      resolvePlayableTaskVideoUri({
        kind: 'video',
        video_uri: 'https://files.omnimux.ai/out/clip.mp4',
        cached_video_uri: '  file:///Caches/starmiro-work-cache/user_1/clip.mp4  ',
      }),
    ).toBe('file:///Caches/starmiro-work-cache/user_1/clip.mp4');
    expect(
      resolveRemoteTaskVideoUri({
        kind: 'video',
        video_uri: '  https://files.omnimux.ai/out/clip.mp4  ',
      }),
    ).toBe('https://files.omnimux.ai/out/clip.mp4');
    expect(
      resolveRemoteTaskVideoUri({
        kind: 'video',
        video_uri: 'mock://demo.mp4',
      }),
    ).toBeNull();
  });

  it('resolves work card media for video-only live tasks, mixed media, mock covers, and characters', () => {
    expect(
      resolveWorkCardMedia({
        kind: 'video',
        video_uri: 'https://files.omnimux.ai/live-render.mp4',
      }),
    ).toEqual({
      posterSource: null,
      videoPreviewUri: 'https://files.omnimux.ai/live-render.mp4',
    });

    expect(
      resolveWorkCardMedia({
        kind: 'video',
        image_uri: 'https://files.omnimux.ai/thumb.webp',
        video_uri: 'https://files.omnimux.ai/live-render.mp4',
      }),
    ).toEqual({
      posterSource: 'https://files.omnimux.ai/thumb.webp',
      videoPreviewUri: 'https://files.omnimux.ai/live-render.mp4',
    });

    expect(
      resolveWorkCardMedia({
        kind: 'video',
        image_uri: 42,
        video_uri: 'mock://demo.mp4',
      }),
    ).toEqual({
      posterSource: 42,
      videoPreviewUri: null,
    });

    expect(
      resolveWorkCardMedia({
        kind: 'character',
        image_uri: 'https://files.omnimux.ai/char.png',
        video_uri: 'https://files.omnimux.ai/ignored.mp4',
      }),
    ).toEqual({
      posterSource: 'https://files.omnimux.ai/char.png',
      videoPreviewUri: null,
    });

    expect(
      resolveWorkCardMedia({
        kind: 'video',
        image_uri: 'https://files.omnimux.ai/thumb.webp',
        video_uri: 'https://files.omnimux.ai/live-render.mp4',
        cached_image_uri: 'file:///Caches/thumb.webp',
        cached_video_uri: 'file:///Caches/live-render.mp4',
      }),
    ).toEqual({
      posterSource: 'file:///Caches/thumb.webp',
      videoPreviewUri: 'file:///Caches/live-render.mp4',
    });
  });

  it('computes remake handoff plans across live video, live missing video, and mock tasks', () => {
    const liveVideoTask: InfluencerTask = {
      task_id: 'v_live_1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '爆款成片',
      duration_sec: 6,
      video_uri: 'https://files.omnimux.ai/render.mp4',
    };
    expect(resolveRemakeFromTaskPlan(liveVideoTask, 'live', 99)).toEqual({
      needsLiveVideoPicker: false,
      video: {
        uri: 'https://files.omnimux.ai/render.mp4',
        fileName: '爆款成片',
        container: 'mp4',
        durationSec: 6,
        rawDurationSec: 6,
        width: 1080,
        height: 1920,
        sourceKind: 'work',
      },
    });

    const liveNoVideoTask: InfluencerTask = {
      task_id: 'c_live_1',
      kind: 'character',
      status: 'succeeded',
      progress: 100,
      title: '主播形象',
      image_uri: 'https://files.omnimux.ai/char.png',
    };
    expect(resolveRemakeFromTaskPlan(liveNoVideoTask, 'live', 99)).toEqual({
      needsLiveVideoPicker: true,
    });

    const mockTask: InfluencerTask = {
      task_id: 'w3',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '财阀千金晚宴',
      duration_sec: 12,
      image_uri: 101,
      video_uri: 'mock://w3.mp4',
    };
    expect(resolveRemakeFromTaskPlan(mockTask, 'mock', 99)).toEqual({
      needsLiveVideoPicker: false,
      video: {
        uri: 'mock://work-w3.mp4',
        fileName: '财阀千金晚宴',
        container: 'mp4',
        durationSec: 12,
        rawDurationSec: 12,
        width: 1080,
        height: 1920,
        cover: 101,
        sourceKind: 'mock',
      },
    });

    const cachedLiveVideoTask: InfluencerTask = {
      task_id: 'v_live_cached',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '已缓存作品',
      duration_sec: 8,
      video_uri: 'https://files.omnimux.ai/render.mp4',
      image_uri: 'https://files.omnimux.ai/render.jpg',
      cached_video_uri: 'file:///Caches/v_live_cached.mp4',
      cached_image_uri: 'file:///Caches/v_live_cached.jpg',
    };
    expect(resolveRemakeFromTaskPlan(cachedLiveVideoTask, 'live', 99)).toEqual({
      needsLiveVideoPicker: false,
      video: {
        uri: 'file:///Caches/v_live_cached.mp4',
        fileName: '已缓存作品',
        container: 'mp4',
        durationSec: 8,
        rawDurationSec: 8,
        width: 1080,
        height: 1920,
        cover: 'file:///Caches/v_live_cached.jpg',
        sourceKind: 'work',
        uploadedGatewayUrl: 'https://files.omnimux.ai/render.mp4',
      },
    });
  });

  it('parses aspect ratio strings cleanly and rejects malformed inputs', () => {
    expect(parseAspectRatioString('16:9')).toBeCloseTo(16 / 9, 6);
    expect(parseAspectRatioString(' 3 / 4 ')).toBeCloseTo(0.75, 6);
    expect(parseAspectRatioString('1.5')).toBe(1.5);
    expect(parseAspectRatioString('')).toBeNull();
    expect(parseAspectRatioString('   ')).toBeNull();
    expect(parseAspectRatioString('16:0')).toBeNull();
    expect(parseAspectRatioString('-16:9')).toBeNull();
    expect(parseAspectRatioString('16:9:1')).toBeNull();
    expect(parseAspectRatioString('abc')).toBeNull();
    expect(parseAspectRatioString(null)).toBeNull();
  });

  it('classifies media orientation boundaries and clamps wide card aspect ratios', () => {
    expect(classifyMediaOrientation(1.16)).toBe('landscape');
    expect(classifyMediaOrientation(1.15)).toBe('square');
    expect(classifyMediaOrientation(1)).toBe('square');
    expect(classifyMediaOrientation(0.9)).toBe('square');
    expect(classifyMediaOrientation(0.89)).toBe('portrait');
    expect(classifyMediaOrientation(0.75)).toBe('portrait');
    expect(classifyMediaOrientation(null)).toBe('portrait');
    expect(classifyMediaOrientation(0)).toBe('portrait');
    expect(classifyMediaOrientation(Number.NaN)).toBe('portrait');

    expect(clampWideCardAspectRatio(16 / 9)).toBeCloseTo(16 / 9, 6);
    expect(clampWideCardAspectRatio(4 / 3)).toBeCloseTo(MIN_WIDE_CARD_RATIO, 6);
    expect(clampWideCardAspectRatio(4)).toBeCloseTo(MAX_WIDE_CARD_RATIO, 6);
    expect(clampWideCardAspectRatio(1.18)).toBeCloseTo(MIN_WIDE_CARD_RATIO, 6);
    expect(clampWideCardAspectRatio(null)).toBeCloseTo(DEFAULT_WIDE_CARD_RATIO, 6);
    expect(clampWideCardAspectRatio(-1)).toBeCloseTo(DEFAULT_WIDE_CARD_RATIO, 6);
  });

  it('resolves task and identity aspect ratios with measured priority and contain rules', () => {
    const dualSheetTask: Pick<InfluencerTask, 'kind' | 'input'> = {
      kind: 'character',
      input: {
        view_mode: 'dual_sheet',
        aspect_ratio: '3:4',
      },
    };
    expect(resolveTaskMediaAspectRatio(dualSheetTask, 1440 / 814)).toBeCloseTo(1440 / 814, 6);
    expect(resolveTaskMediaAspectRatio(dualSheetTask, null)).toBeCloseTo(0.75, 6);
    expect(
      resolveTaskMediaAspectRatio(
        { kind: 'character', input: { view_mode: 'turnaround_3' } },
        null,
      ),
    ).toBeCloseTo(16 / 9, 6);
    expect(resolveTaskMediaAspectRatio({ kind: 'multiview' }, null)).toBeCloseTo(16 / 9, 6);
    expect(resolveTaskMediaAspectRatio({ kind: 'video' }, null)).toBeNull();

    const identity: Pick<StreamerIdentity, 'aspectRatio' | 'viewMode'> = {
      viewMode: 'dual_sheet',
      aspectRatio: '16:9',
    };
    expect(resolveIdentityMediaAspectRatio(identity, 1.5)).toBe(1.5);
    expect(resolveIdentityMediaAspectRatio(identity, null)).toBeCloseTo(16 / 9, 6);
    expect(resolveIdentityMediaAspectRatio({ viewMode: 'expression_4' }, null)).toBe(1);
    expect(resolveIdentityMediaAspectRatio(null, null)).toBeNull();

    expect(
      shouldContainTaskImage({ kind: 'character', input: { view_mode: 'portrait' } }, { showingMultiView: true }),
    ).toBe(true);
    expect(shouldContainTaskImage({ kind: 'multiview' })).toBe(true);
    expect(shouldContainTaskImage({ kind: 'character', input: { view_mode: 'dual_sheet' } })).toBe(true);
    expect(shouldContainTaskImage({ kind: 'character', input: { view_mode: 'turnaround_3' } })).toBe(true);
    expect(shouldContainTaskImage({ kind: 'character', input: { view_mode: 'expression_4' } })).toBe(true);
    expect(shouldContainTaskImage({ kind: 'character', input: { view_mode: 'multiview_8' } })).toBe(true);
    expect(shouldContainTaskImage({ kind: 'video' }, { measuredRatio: 16 / 9 })).toBe(true);
    expect(shouldContainTaskImage({ kind: 'styling' }, { measuredRatio: 1 })).toBe(true);
    expect(
      shouldContainTaskImage(
        { kind: 'character', input: { view_mode: 'portrait', aspect_ratio: '3:4' } },
        { measuredRatio: 0.75 },
      ),
    ).toBe(false);
    expect(shouldContainTaskImage({ kind: 'video' }, { measuredRatio: 9 / 16 })).toBe(false);

    expect(shouldContainIdentityImage({ viewMode: 'dual_sheet' })).toBe(true);
    expect(shouldContainIdentityImage({ viewMode: 'portrait' }, { showingMultiView: true })).toBe(true);
    expect(shouldContainIdentityImage(undefined, { measuredRatio: 1.77 })).toBe(true);
    expect(shouldContainIdentityImage({ viewMode: 'portrait', aspectRatio: '3:4' })).toBe(false);
  });

  it('groups adaptive grid rows with bounded local backfill and active-task barriers', () => {
    interface Item {
      id: string;
      ratio: number | null;
      active?: boolean;
    }

    const shapeRows = (rows: ReturnType<typeof groupAdaptiveGridRows<Item>>) =>
      rows.map((r) => (r.kind === 'wide' ? r.item.id : r.items.map((x) => x.id)));

    const assertConservation = (
      items: readonly Item[],
      rows: ReturnType<typeof groupAdaptiveGridRows<Item>>,
    ) => {
      const flattenedIds = rows.flatMap((r) =>
        r.kind === 'wide' ? [r.item.id] : r.items.map((x) => x.id),
      );
      expect(flattenedIds.length).toBe(items.length);
      expect(new Set(flattenedIds)).toEqual(new Set(items.map((x) => x.id)));
      const keys = rows.map((r) => r.key);
      expect(new Set(keys).size).toBe(keys.length);
    };

    const runGroup = (
      items: Item[],
      extra?: { maxBackfillWideSpan?: number; canDeferWide?: (item: Item) => boolean },
    ) => {
      const rows = groupAdaptiveGridRows(items, {
        getKey: (item) => item.id,
        getAspectRatio: (item) => item.ratio,
        ...extra,
      });
      assertConservation(items, rows);
      return rows;
    };

    expect(DEFAULT_MAX_BACKFILL_WIDE_SPAN).toBe(2);
    expect(runGroup([])).toEqual([]);
    expect(runGroup([{ id: 'p1', ratio: 0.75 }])).toEqual([
      { kind: 'pair', key: 'pair:p1', items: [{ id: 'p1', ratio: 0.75 }] },
    ]);

    // Screenshot repro: odd portrait before a 3:2/16:9 wide card backfills from the next portrait.
    expect(
      shapeRows(
        runGroup([
          { id: 'p1', ratio: 0.75 },
          { id: 'p2', ratio: 0.75 },
          { id: 'p3', ratio: 0.75 },
          { id: 'w1', ratio: 1.5 },
          { id: 'p4', ratio: 0.75 },
          { id: 'p5', ratio: 0.56 },
        ]),
      ),
    ).toEqual([['p1', 'p2'], ['p3', 'p4'], 'w1', ['p5']]);

    const p1w1p2p3 = runGroup([
      { id: 'p1', ratio: 0.75 },
      { id: 'w1', ratio: 16 / 9 },
      { id: 'p2', ratio: 0.75 },
      { id: 'p3', ratio: 0.56 },
    ]);
    expect(shapeRows(p1w1p2p3)).toEqual([['p1', 'p2'], 'w1', ['p3']]);

    const alt = runGroup([
      { id: 'p1', ratio: 0.75 },
      { id: 'w1', ratio: 16 / 9 },
      { id: 'p2', ratio: 0.75 },
      { id: 'w2', ratio: 4 },
    ]);
    expect(shapeRows(alt)).toEqual([['p1', 'p2'], 'w1', 'w2']);
    expect(alt[2]?.kind === 'wide' ? alt[2].aspectRatio : 0).toBeCloseTo(MAX_WIDE_CARD_RATIO, 6);

    // Span limit: default allows jumping over 2 wide items, but not 3.
    expect(
      shapeRows(
        runGroup([
          { id: 'p1', ratio: 0.75 },
          { id: 'w1', ratio: 1.5 },
          { id: 'w2', ratio: 16 / 9 },
          { id: 'p2', ratio: 0.75 },
        ]),
      ),
    ).toEqual([['p1', 'p2'], 'w1', 'w2']);
    expect(
      shapeRows(
        runGroup([
          { id: 'p1', ratio: 0.75 },
          { id: 'w1', ratio: 1.5 },
          { id: 'w2', ratio: 16 / 9 },
          { id: 'w3', ratio: 1.5 },
          { id: 'p2', ratio: 0.75 },
        ]),
      ),
    ).toEqual([['p1'], 'w1', 'w2', 'w3', ['p2']]);

    // Trailing wide without a following portrait keeps the portrait above it.
    expect(
      shapeRows(
        runGroup([
          { id: 'p1', ratio: 0.75 },
          { id: 'w1', ratio: 1.5 },
        ]),
      ),
    ).toEqual([['p1'], 'w1']);

    // Active-task barriers: running portraits stay top-left; running wides never get jumped over.
    const guardActive = (item: Item) => !item.active;
    expect(
      shapeRows(
        runGroup(
          [
            { id: 'active_p1', ratio: 0.75, active: true },
            { id: 'done_w1', ratio: 1.5 },
            { id: 'done_p2', ratio: 0.75 },
          ],
          { canDeferWide: guardActive },
        ),
      ),
    ).toEqual([['active_p1', 'done_p2'], 'done_w1']);
    expect(
      shapeRows(
        runGroup(
          [
            { id: 'active_p1', ratio: 0.75, active: true },
            { id: 'active_w1', ratio: 1.5, active: true },
            { id: 'done_p2', ratio: 0.75 },
          ],
          { canDeferWide: guardActive },
        ),
      ),
    ).toEqual([['active_p1'], 'active_w1', ['done_p2']]);
    expect(
      shapeRows(
        runGroup(
          [
            { id: 'p1', ratio: 0.75 },
            { id: 'done_w1', ratio: 1.5 },
            { id: 'active_w2', ratio: 1.5, active: true },
            { id: 'done_p2', ratio: 0.75 },
          ],
          { canDeferWide: guardActive },
        ),
      ),
    ).toEqual([['p1'], 'done_w1', 'active_w2', ['done_p2']]);

    // Strict chronological opt-out preserves orphan half-rows.
    expect(
      shapeRows(
        runGroup(
          [
            { id: 'p1', ratio: 0.75 },
            { id: 'w1', ratio: 16 / 9 },
            { id: 'p2', ratio: 0.75 },
            { id: 'p3', ratio: 0.56 },
          ],
          { maxBackfillWideSpan: 0 },
        ),
      ),
    ).toEqual([['p1'], 'w1', ['p2', 'p3']]);

    const pairedAroundWide = runGroup([
      { id: 'p1', ratio: 0.75 },
      { id: 'p2', ratio: 1 },
      { id: 'w1', ratio: 16 / 9 },
      { id: 'p3', ratio: 0.75 },
      { id: 'p4', ratio: 0.75 },
    ]);
    expect(shapeRows(pairedAroundWide)).toEqual([['p1', 'p2'], 'w1', ['p3', 'p4']]);

    const consecutiveWide = runGroup([
      { id: 'w1', ratio: 16 / 9 },
      { id: 'w2', ratio: 1.5 },
    ]);
    expect(shapeRows(consecutiveWide)).toEqual(['w1', 'w2']);
  });

  it('formats active task status labels cleanly for both full cards and compact home strips', () => {
    expect(formatActiveTaskStatusLabel({ status: 'waiting', submission_phase: 'uploading', progress: 10 })).toBe(
      '上传素材中',
    );
    expect(
      formatActiveTaskStatusLabel(
        { status: 'waiting', submission_phase: 'uploading', progress: 10 },
        { compact: true },
      ),
    ).toBe('上传中');
    expect(formatActiveTaskStatusLabel({ status: 'waiting', submission_phase: 'creating', progress: 24 })).toBe(
      '提交任务中',
    );
    expect(
      formatActiveTaskStatusLabel(
        { status: 'waiting', submission_phase: 'creating', progress: 24 },
        { compact: true },
      ),
    ).toBe('提交中');
    expect(formatActiveTaskStatusLabel({ status: 'queued', progress: 15 })).toBe('排队中');
    expect(formatActiveTaskStatusLabel({ status: 'waiting', progress: 5 })).toBe('排队中');
    expect(formatActiveTaskStatusLabel({ status: 'analyzing', progress: 45 })).toBe('拆解中 45%');
    expect(formatActiveTaskStatusLabel({ status: 'submitting', progress: 28 })).toBe('深度解析 28%');
    expect(formatActiveTaskStatusLabel({ status: 'submitting', progress: 28 }, { compact: true })).toBe(
      '解析中 28%',
    );
    expect(formatActiveTaskStatusLabel({ status: 'reconciling', progress: 82 })).toBe('结果核对 82%');
    expect(formatActiveTaskStatusLabel({ status: 'reconciling', progress: 82 }, { compact: true })).toBe(
      '核对中 82%',
    );
    expect(formatActiveTaskStatusLabel({ status: 'running', progress: 140 })).toBe('生成中 100%');
    expect(formatActiveTaskStatusLabel({ status: 'running', progress: -5 })).toBe('生成中 0%');
    expect(formatActiveTaskStatusLabel({ status: 'running', progress: 85, stage: 'upscaling' })).toBe(
      '超清增强中',
    );
    expect(
      formatActiveTaskStatusLabel(
        { status: 'running', progress: 85, stage: 'upscaling' },
        { compact: true },
      ),
    ).toBe('超清增强');
  });

  it('prefers video first-frame preview only for succeeded cloud video works and builds stable thumbnail cache keys', () => {
    expect(
      shouldPreferVideoFirstFramePreview({
        kind: 'video',
        status: 'succeeded',
        video_uri: 'https://files.omnimux.ai/render.mp4',
      }),
    ).toBe(true);
    expect(
      shouldPreferVideoFirstFramePreview({
        kind: 'video_upscale',
        status: 'succeeded',
        cached_video_uri: 'file:///Caches/starmiro-work-cache/up.mp4',
      }),
    ).toBe(true);
    expect(
      shouldPreferVideoFirstFramePreview({
        kind: 'video',
        status: 'running',
        video_uri: 'https://files.omnimux.ai/render.mp4',
      }),
    ).toBe(false);
    expect(
      shouldPreferVideoFirstFramePreview({
        kind: 'video',
        status: 'failed',
        video_uri: 'https://files.omnimux.ai/render.mp4',
      }),
    ).toBe(false);
    expect(
      shouldPreferVideoFirstFramePreview({
        kind: 'video',
        status: 'succeeded',
        video_uri: 'mock://demo.mp4',
      }),
    ).toBe(false);
    expect(
      shouldPreferVideoFirstFramePreview({
        kind: 'video',
        status: 'succeeded',
        storage_origin: 'local',
        video_uri: 'file:///Documents/starmiro-local-works/import.mp4',
      }),
    ).toBe(false);
    expect(
      shouldPreferVideoFirstFramePreview({
        kind: 'character',
        status: 'succeeded',
        video_uri: 'https://files.omnimux.ai/ignored.mp4',
      }),
    ).toBe(false);
    expect(
      shouldPreferVideoFirstFramePreview({
        kind: 'styling',
        status: 'succeeded',
      }),
    ).toBe(false);
    expect(
      shouldPreferVideoFirstFramePreview({
        kind: 'image_upscale',
        status: 'succeeded',
      }),
    ).toBe(false);

    const keyRemoteA = resolveVideoThumbnailCacheKey({
      task_id: 'v_1',
      kind: 'video',
      video_uri: 'https://files.omnimux.ai/v1.mp4?access=sig1',
    });
    const keyRemoteRotated = resolveVideoThumbnailCacheKey({
      task_id: 'v_1',
      kind: 'video',
      video_uri: 'https://files.omnimux.ai/v1.mp4?access=sig2',
    });
    const keyUpgradedToCached = resolveVideoThumbnailCacheKey({
      task_id: 'v_1',
      kind: 'video',
      video_uri: 'https://files.omnimux.ai/v1.mp4?access=sig2',
      cached_video_uri: 'file:///Caches/starmiro-work-cache/v1.mp4',
    });
    expect(keyRemoteA).toBe('v_1:https://files.omnimux.ai/v1.mp4');
    expect(keyRemoteRotated).toBe(keyRemoteA);
    expect(keyUpgradedToCached).toBe(keyRemoteA);

    expect(
      resolveVideoThumbnailCacheKey({
        task_id: 'local_1',
        kind: 'video',
        video_uri: 'file:///Documents/starmiro-local-works/local.mp4',
      }),
    ).toBe('file:///Documents/starmiro-local-works/local.mp4');
    expect(
      resolveVideoThumbnailCacheKey({
        task_id: 'mock_1',
        kind: 'video',
        video_uri: 'mock://demo.mp4',
      }),
    ).toBeNull();
    expect(
      resolveVideoThumbnailCacheKey({
        task_id: 'char_1',
        kind: 'character',
        video_uri: 'https://files.omnimux.ai/ignored.mp4',
      }),
    ).toBeNull();
  });

  it('wires video first-frame preview, stable cache keys, fallback URI, and gateway auth across screens', async () => {
    const [worksSrc, homeSrc, upscaleSrc, modalSrc, videoCardSrc, thumbServiceSrc] =
      await Promise.all([
        readRepoText('app/works.tsx'),
        readRepoText('app/index.tsx'),
        readRepoText('app/upscale-video.tsx'),
        readRepoText('src/components/ui/WorkPreviewModal.tsx'),
        readRepoText('src/components/ui/VideoCardPreview.tsx'),
        readRepoText('src/services/media/video-thumbnail-service.ts'),
      ]);

    for (const src of [worksSrc, homeSrc, upscaleSrc, modalSrc]) {
      expect(src).toContain('shouldPreferVideoFirstFramePreview');
    }
    for (const src of [worksSrc, homeSrc, upscaleSrc]) {
      expect(src).toContain('resolveVideoThumbnailCacheKey');
    }
    for (const src of [worksSrc, homeSrc]) {
      expect(src).toContain('fallbackUri');
      expect(src).toContain('onCacheInvalidated');
    }
    expect(worksSrc).toContain('canDeferWide: (item) => !isActiveTaskStatus(item.status)');
    expect(thumbServiceSrc).toContain('shouldAttachGatewayAuth');
    expect(videoCardSrc).toContain('video-thumbnail-service');
    expect(videoCardSrc).toContain('fallbackUri');
    expect(videoCardSrc).toContain('onCacheInvalidated');
  });
});
