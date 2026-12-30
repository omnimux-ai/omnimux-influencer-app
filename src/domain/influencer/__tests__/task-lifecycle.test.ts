import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import { areTaskListsEqual } from '../live-adapters';
import {
  ACTIVE_POLL_INTERVAL_FAST_MS,
  ACTIVE_POLL_INTERVAL_NORMAL_MS,
  COMPLETION_HIGHLIGHT_TTL_MS,
  POLL_ERROR_BACKOFF_MAX_MS,
  countPendingWorkTasks,
  detectTaskLifecycleTransitions,
  getRunningTaskStageIndex,
  hasPendingWorkTasks,
  isTaskPendingCompletion,
  pruneRecentlyCompletedMap,
  resolveTaskCompletionFeedbackPlan,
  resolveTaskPollingIntervalMs,
  resolveTaskProgressRatio,
} from '../task-lifecycle';
import type { InfluencerTask } from '../types';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const readRepoText = (relPath: string) =>
  (globalThis as unknown as { Bun: BunRuntime }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

function makeTask(overrides: Partial<InfluencerTask> = {}): InfluencerTask {
  return {
    task_id: 't_1',
    kind: 'video',
    status: 'succeeded',
    progress: 100,
    title: '夜色宝蓝毛领氛围感',
    ...overrides,
  };
}

describe('task lifecycle domain logic', () => {
  it('treats active, unknown, multiview-running, and pending-artifact tasks as pending completion', () => {
    expect(isTaskPendingCompletion(makeTask({ status: 'running' }))).toBe(true);
    expect(isTaskPendingCompletion(makeTask({ status: 'queued' }))).toBe(true);
    expect(isTaskPendingCompletion(makeTask({ status: 'waiting' }))).toBe(true);
    expect(isTaskPendingCompletion(makeTask({ status: 'submitting' }))).toBe(true);
    expect(isTaskPendingCompletion(makeTask({ status: 'reconciling' }))).toBe(true);
    expect(isTaskPendingCompletion(makeTask({ status: 'analyzing' }))).toBe(true);
    expect(isTaskPendingCompletion(makeTask({ status: 'unknown' }))).toBe(true);
    expect(isTaskPendingCompletion(makeTask({ status: 'succeeded', multiview_status: 'running' }))).toBe(true);
    expect(isTaskPendingCompletion(makeTask({ status: 'succeeded', artifact_status: 'pending' }))).toBe(true);

    expect(isTaskPendingCompletion(makeTask({ status: 'succeeded', artifact_status: 'ready' }))).toBe(false);
    expect(isTaskPendingCompletion(makeTask({ status: 'succeeded', artifact_status: 'unavailable' }))).toBe(false);
    expect(isTaskPendingCompletion(makeTask({ status: 'failed' }))).toBe(false);
    expect(isTaskPendingCompletion(makeTask({ status: 'failed_credits' }))).toBe(false);
    expect(isTaskPendingCompletion(null)).toBe(false);

    const list = [
      makeTask({ task_id: 'a', status: 'running' }),
      makeTask({ task_id: 'b', status: 'succeeded', artifact_status: 'pending' }),
      makeTask({ task_id: 'c', status: 'succeeded', artifact_status: 'ready' }),
    ];
    expect(hasPendingWorkTasks(list)).toBe(true);
    expect(countPendingWorkTasks(list)).toBe(2);
    expect(hasPendingWorkTasks([makeTask({ status: 'succeeded' })], { c_1: true })).toBe(true);
    expect(hasPendingWorkTasks([makeTask({ status: 'succeeded' })])).toBe(false);
  });

  it('detects artifact_status changes in areTaskListsEqual so pending-to-ready triggers updates', () => {
    const prev = [makeTask({ status: 'succeeded', artifact_status: 'pending' })];
    const next = [makeTask({ status: 'succeeded', artifact_status: 'ready' })];
    expect(areTaskListsEqual(prev, next)).toBe(false);
    expect(areTaskListsEqual(next, [...next])).toBe(true);
  });

  it('resolves adaptive polling intervals with bounded exponential error backoff', () => {
    expect(resolveTaskPollingIntervalMs([])).toBeNull();
    expect(resolveTaskPollingIntervalMs([makeTask({ status: 'succeeded' })])).toBeNull();

    const queuedOnly = [makeTask({ status: 'queued' })];
    expect(resolveTaskPollingIntervalMs(queuedOnly)).toBe(ACTIVE_POLL_INTERVAL_NORMAL_MS);
    expect(resolveTaskPollingIntervalMs(queuedOnly, { consecutiveErrors: 1 })).toBe(
      ACTIVE_POLL_INTERVAL_NORMAL_MS * 2,
    );
    expect(resolveTaskPollingIntervalMs(queuedOnly, { consecutiveErrors: 3 })).toBe(
      POLL_ERROR_BACKOFF_MAX_MS,
    );

    const running = [makeTask({ status: 'running' })];
    expect(resolveTaskPollingIntervalMs(running)).toBe(ACTIVE_POLL_INTERVAL_FAST_MS);
    expect(resolveTaskPollingIntervalMs(running, { consecutiveErrors: 1 })).toBe(
      ACTIVE_POLL_INTERVAL_FAST_MS * 2,
    );
    expect(resolveTaskPollingIntervalMs(running, { consecutiveErrors: 2 })).toBe(
      POLL_ERROR_BACKOFF_MAX_MS,
    );

    expect(
      resolveTaskPollingIntervalMs([makeTask({ status: 'succeeded', artifact_status: 'pending' })]),
    ).toBe(ACTIVE_POLL_INTERVAL_FAST_MS);
    expect(
      resolveTaskPollingIntervalMs([makeTask({ status: 'unknown' })]),
    ).toBe(ACTIVE_POLL_INTERVAL_FAST_MS);
    expect(
      resolveTaskPollingIntervalMs([], { hasPendingMultiview: true }),
    ).toBe(ACTIVE_POLL_INTERVAL_FAST_MS);
  });

  it('detects normal, failed, and optimistic-to-succeeded transitions while ignoring pending artifacts', () => {
    const opt = makeTask({
      task_id: 'local_sub_req_fast',
      request_id: 'req_fast',
      status: 'waiting',
      submission_phase: 'creating',
      progress: 24,
    });
    const prev = [
      makeTask({ task_id: 'v_1', status: 'running', title: '华灯素缎旗袍侧颜' }),
      makeTask({ task_id: 'v_2', status: 'running', title: '等待产物中' }),
      makeTask({ task_id: 'c_1', status: 'running', kind: 'character', title: '港风妆造' }),
    ];
    const next = [
      makeTask({
        task_id: 'gw_fast',
        request_id: 'req_fast',
        status: 'succeeded',
        artifact_status: 'ready',
        title: '快速完成成片',
      }),
      makeTask({
        task_id: 'v_1',
        status: 'succeeded',
        artifact_status: 'ready',
        title: '华灯素缎旗袍侧颜',
      }),
      makeTask({
        task_id: 'v_2',
        status: 'succeeded',
        artifact_status: 'pending',
        title: '等待产物中',
      }),
      makeTask({
        task_id: 'c_1',
        status: 'failed',
        kind: 'character',
        title: '港风妆造',
      }),
    ];

    const res = detectTaskLifecycleTransitions(prev, next, { prevOptimistic: [opt] });
    expect(res.anySettled).toBe(true);
    expect(res.newlySucceeded.map((t) => t.task_id)).toEqual(['gw_fast', 'v_1']);
    expect(res.newlyFailed.map((t) => t.task_id)).toEqual(['c_1']);

    // Once v_2 moves from artifact_status pending -> ready, it emits completion.
    const nextAfterReady = next.map((t) =>
      t.task_id === 'v_2' ? { ...t, artifact_status: 'ready' } : t,
    );
    const secondPass = detectTaskLifecycleTransitions(next, nextAfterReady);
    expect(secondPass.newlySucceeded.map((t) => t.task_id)).toEqual(['v_2']);
    expect(secondPass.newlyFailed).toEqual([]);
  });

  it('plans completion feedback following DESIGN.md §7.5 Show-Don’t-Tell rules without middle dots', () => {
    const vid = makeTask({ task_id: 'v_1', kind: 'video', title: '旗袍侧颜' });
    const img = makeTask({ task_id: 'c_1', kind: 'character', title: '妆造主图' });

    // On /works with all filter -> card transforms in place, suppress floating banner.
    const inPlaceAll = resolveTaskCompletionFeedbackPlan({
      pathname: '/works',
      worksFilter: 'all',
      newlySucceeded: [vid],
      newlyFailed: [],
    });
    expect(inPlaceAll.haptic).toBe('success');
    expect(inPlaceAll.showFloatingBanner).toBe(false);
    expect(inPlaceAll.announcement).toBe('「旗袍侧颜」已完成');

    // On /works with matching video filter -> suppress floating banner.
    const inPlaceVideo = resolveTaskCompletionFeedbackPlan({
      pathname: '/works',
      worksFilter: 'video',
      newlySucceeded: [vid],
      newlyFailed: [],
    });
    expect(inPlaceVideo.showFloatingBanner).toBe(false);

    // On /works with mismatched character filter -> show floating banner.
    const mismatched = resolveTaskCompletionFeedbackPlan({
      pathname: '/works',
      worksFilter: 'character',
      newlySucceeded: [vid],
      newlyFailed: [],
    });
    expect(mismatched.showFloatingBanner).toBe(true);
    expect(mismatched.bannerMessage).toBe('「旗袍侧颜」已完成');

    // On /works with running filter -> completed card vanishes from filter, show floating banner!
    const runningTab = resolveTaskCompletionFeedbackPlan({
      pathname: '/works',
      worksFilter: 'running',
      newlySucceeded: [vid],
      newlyFailed: [],
    });
    expect(runningTab.showFloatingBanner).toBe(true);
    expect(runningTab.bannerKind).toBe('succeeded');
    expect(runningTab.bannerMessage).not.toContain('·');

    // On another route -> show floating banner with batch count.
    const offScreenBatch = resolveTaskCompletionFeedbackPlan({
      pathname: '/remake',
      worksFilter: 'all',
      newlySucceeded: [vid, img],
      newlyFailed: [],
    });
    expect(offScreenBatch.showFloatingBanner).toBe(true);
    expect(offScreenBatch.bannerMessage).toBe('2 个作品已完成');

    // Failure feedback uses error haptic and clear message.
    const failedPlan = resolveTaskCompletionFeedbackPlan({
      pathname: '/',
      worksFilter: 'all',
      newlySucceeded: [],
      newlyFailed: [img],
    });
    expect(failedPlan.haptic).toBe('error');
    expect(failedPlan.showFloatingBanner).toBe(true);
    expect(failedPlan.bannerKind).toBe('failed');
    expect(failedPlan.bannerMessage).toBe('「妆造主图」生成失败');
  });

  it('maps stage timelines, clamps progress ratios, and prunes expired completion highlights', () => {
    expect(
      getRunningTaskStageIndex({ status: 'waiting', submission_phase: 'uploading' }).stageIndex,
    ).toBe(0);
    expect(getRunningTaskStageIndex({ status: 'queued' }).stageIndex).toBe(0);
    expect(getRunningTaskStageIndex({ status: 'running' }).stageIndex).toBe(1);
    expect(getRunningTaskStageIndex({ status: 'running', stage: 'upscaling' }).stageIndex).toBe(2);
    const reconcilingZh = getRunningTaskStageIndex({ status: 'reconciling' }, 'zh-CN');
    expect(reconcilingZh.stageIndex).toBe(2);
    expect(reconcilingZh.hint).toContain('核对提交结果');
    expect(reconcilingZh.hint).not.toContain('后台生成中');
    expect(reconcilingZh.hint).not.toContain('·');

    const reconcilingEn = getRunningTaskStageIndex({ status: 'reconciling' }, 'en');
    expect(reconcilingEn.stageIndex).toBe(2);
    expect(reconcilingEn.hint).toContain('Verifying submission result');
    expect(reconcilingEn.hint).not.toContain('·');

    expect(resolveTaskProgressRatio({ status: 'running', progress: 0 })).toBe(0.06);
    expect(resolveTaskProgressRatio({ status: 'running', progress: 100 })).toBe(0.96);
    expect(resolveTaskProgressRatio({ status: 'running', progress: 50 })).toBe(0.5);
    expect(resolveTaskProgressRatio({ status: 'succeeded', progress: 100 })).toBe(1);
    expect(resolveTaskProgressRatio({ status: 'failed', progress: 40 })).toBe(0);

    const now = 2_000_000;
    const pruned = pruneRecentlyCompletedMap(
      {
        fresh: now - 1000,
        expired: now - COMPLETION_HIGHLIGHT_TTL_MS - 1,
      },
      now,
    );
    expect(pruned).toEqual({ fresh: now - 1000 });
  });

  it('wires global polling, fresh-on-resume, sourceChange extraction, and HIG status sheet across screens', async () => {
    const [layoutSrc, hostSrc, pollSrc, thumbSvcSrc, videoCardSrc, worksSrc, homeSrc] =
      await Promise.all([
        readRepoText('app/_layout.tsx'),
        readRepoText('src/components/ui/GlobalTaskLifecycleHost.tsx'),
        readRepoText('src/components/ui/useActiveTasksPolling.ts'),
        readRepoText('src/services/media/video-thumbnail-service.ts'),
        readRepoText('src/components/ui/VideoCardPreview.tsx'),
        readRepoText('app/works.tsx'),
        readRepoText('app/index.tsx'),
      ]);

    expect(layoutSrc).toContain('GlobalTaskLifecycleHost');
    expect(hostSrc).toContain('allowLiquidGlass={false}');
    expect(hostSrc).toContain('resolveTaskCompletionFeedbackPlan');
    expect(hostSrc).toContain('syncOnMountWhenIdle: false');

    expect(pollSrc).toContain('...(freshOnResume ? { fresh: true } : {})');
    expect(pollSrc).toContain('staleTimeMs: idleStaleTimeMs');
    expect(thumbSvcSrc).toContain("addListener('sourceChange'");
    expect(thumbSvcSrc).toContain('THUMBNAIL_MAX_CONCURRENCY = 2');
    expect(thumbSvcSrc).toContain('THUMBNAIL_RETRY_TIMES_SEC');
    expect(videoCardSrc).toContain('requestVideoThumbnail');
    expect(videoCardSrc).toContain('recyclingKey={effectiveCacheKey}');
    expect(videoCardSrc).toContain('placeholderSource');
    expect(videoCardSrc).toContain('refreshNonce');

    expect(worksSrc).toContain('hasDot: activeCount > 0');
    expect(worksSrc).toContain('WorkRunningStatusSheet');
    expect(worksSrc).toContain('WorkRunningProgressBar');
    expect(worksSrc).toContain('clearFailedThumbnailMemory');
    expect(worksSrc).toContain("t('works.emptyFilteredHint')");
    expect(ZH_CN_MESSAGES['works.emptyFilteredHint']).toBe('刚完成的任务已归入全部作品');
    expect(EN_MESSAGES['works.emptyFilteredHint']).toBeTruthy();
    expect(EN_MESSAGES['works.emptyFilteredHint']).not.toMatch(/[\u4e00-\u9fff·✦]/);

    expect(homeSrc).toContain('clearFailedThumbnailMemory');
    expect(homeSrc).toContain('refreshNonce={thumbRefreshNonce}');
  });
});
