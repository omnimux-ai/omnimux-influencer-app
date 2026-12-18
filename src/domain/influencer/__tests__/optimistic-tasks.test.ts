import { describe, expect, it } from 'bun:test';
import {
  LOCAL_UPLOAD_CACHE_MAX_ENTRIES,
  OPTIMISTIC_TASK_PREFIX,
  buildOptimisticStylingTask,
  buildScopedLocalUploadCacheKey,
  createOptimisticTaskId,
  createScopedUploadCache,
  filterUnreplacedOptimisticTasks,
  isOptimisticTask,
  isOptimisticTaskId,
  mergeWorksWithOptimisticTasks,
} from '../optimistic-tasks';
import type { InfluencerTask } from '../types';
import {
  attachCachedMediaToTasks,
  isCacheableGatewayWork,
  selectPendingWorkCacheJobs,
  serializeCachedTasksSnapshot,
} from '../work-media-cache';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const readRepoText = (relPath: string) =>
  (globalThis as unknown as { Bun: BunRuntime }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('optimistic submission tasks and scoped upload cache', () => {
  it('builds optimistic styling tasks with deterministic IDs and submission phases', () => {
    const uploadingTask = buildOptimisticStylingTask({
      requestId: 'styl_req_1',
      title: '自然窗光淡妆',
      imageUri: 'file:///photos/face.jpg',
      source: 'retouch',
      modelId: 'gpt-image-2.6',
      modelLabel: 'GPT Image 2.6',
      modelVersion: 'flare',
      resolution: '1K',
      aspectRatio: 'auto',
      prompt: '柔和自然窗光',
      initialPhase: 'uploading',
      createdAt: 1_700_000_000_000,
    });

    expect(uploadingTask.task_id).toBe(createOptimisticTaskId('styl_req_1'));
    expect(uploadingTask.task_id.startsWith(OPTIMISTIC_TASK_PREFIX)).toBe(true);
    expect(uploadingTask.request_id).toBe('styl_req_1');
    expect(uploadingTask.kind).toBe('styling');
    expect(uploadingTask.status).toBe('waiting');
    expect(uploadingTask.submission_phase).toBe('uploading');
    expect(uploadingTask.progress).toBe(10);
    expect(uploadingTask.input?.mode).toBe('retouch');
    expect(uploadingTask.input?.aspect_ratio).toBe('auto');
    expect(uploadingTask.input).not.toHaveProperty('framing');
    expect(uploadingTask.params).toEqual(['AI 修图', 'GPT Image 2.6', 'flare', '1K']);
    expect(isOptimisticTaskId(uploadingTask.task_id)).toBe(true);
    expect(isOptimisticTask(uploadingTask)).toBe(true);

    const creatingTask = buildOptimisticStylingTask({
      requestId: 'styl_req_2',
      title: '港风绒裙',
      imageUri: 'file:///photos/face2.jpg',
      source: 'styling',
      modelId: 'nano-banana-3',
      modelLabel: 'Nano Banana 3',
      resolution: '2K',
      aspectRatio: '4:5',
      presetId: 'hk_retro',
      initialPhase: 'creating',
      createdAt: 1_700_000_001_000,
    });

    expect(creatingTask.submission_phase).toBe('creating');
    expect(creatingTask.progress).toBe(24);
    expect(creatingTask.input?.mode).toBeUndefined();
    expect(creatingTask.input?.aspect_ratio).toBe('4:5');
    expect(creatingTask.input).not.toHaveProperty('framing');
    expect(creatingTask.params).toEqual(['真人妆造', 'Nano Banana 3', '2K']);
    expect(creatingTask.input?.preset_id).toBe('hk_retro');

    expect(isOptimisticTaskId('gw_123')).toBe(false);
    expect(isOptimisticTask({ task_id: 'gw_123' })).toBe(false);
    expect(isOptimisticTask({ task_id: 'gw_123', submission_phase: 'creating' })).toBe(true);
  });

  it('pins unreplaced optimistic tasks first across clock skew and drops replaced entries', () => {
    const opt1 = buildOptimisticStylingTask({
      requestId: 'req_1',
      title: '修图任务 1',
      imageUri: 'file:///a.jpg',
      source: 'retouch',
      modelId: 'gpt-image-2.6',
      modelLabel: 'GPT Image 2.6',
      resolution: '1K',
      aspectRatio: '3:4',
      framing: 'half_body',
      createdAt: 1_700_000_000_000,
    });
    const opt2 = buildOptimisticStylingTask({
      requestId: 'req_2',
      title: '修图任务 2',
      imageUri: 'file:///b.jpg',
      source: 'retouch',
      modelId: 'gpt-image-2.6',
      modelLabel: 'GPT Image 2.6',
      resolution: '1K',
      aspectRatio: '3:4',
      framing: 'half_body',
      createdAt: 1_700_000_005_000,
    });

    const localWork: InfluencerTask = {
      task_id: 'local_work_1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '本地导入',
      storage_origin: 'local',
      created_at: 1_800_000_000_000,
    };

    const serverAheadClock: InfluencerTask = {
      task_id: 'gw_real_old',
      request_id: 'req_other',
      kind: 'styling',
      status: 'running',
      progress: 50,
      title: '服务器时间超前任务',
      created_at: 1_900_000_000_000,
    };

    const mergedBeforeReplace = mergeWorksWithOptimisticTasks(
      [opt1, opt2],
      [localWork],
      [serverAheadClock, opt1],
    );
    expect(mergedBeforeReplace.map((t) => t.task_id)).toEqual([
      opt2.task_id,
      opt1.task_id,
      'gw_real_old',
      'local_work_1',
    ]);

    const realMatchByRequestId: InfluencerTask = {
      task_id: 'gw_real_1',
      request_id: 'req_1',
      kind: 'styling',
      status: 'queued',
      progress: 15,
      title: '修图任务 1',
      created_at: 1_700_000_010_000,
    };

    const remaining = filterUnreplacedOptimisticTasks([opt1, opt2], [realMatchByRequestId]);
    expect(remaining.map((t) => t.task_id)).toEqual([opt2.task_id]);

    const mergedAfterReplace = mergeWorksWithOptimisticTasks(
      [opt1, opt2],
      [localWork],
      [realMatchByRequestId, serverAheadClock],
    );
    expect(mergedAfterReplace.map((t) => t.task_id)).toEqual([
      opt2.task_id,
      'gw_real_old',
      'local_work_1',
      'gw_real_1',
    ]);
  });

  it('builds scoped local upload cache keys only for live account local URIs', () => {
    expect(buildScopedLocalUploadCacheKey('user_42', 'file:///var/mobile/photo.jpg')).toBe(
      'user_42::file:///var/mobile/photo.jpg',
    );
    expect(buildScopedLocalUploadCacheKey('user_42', 'ph://asset-1')).toBe('user_42::ph://asset-1');

    expect(buildScopedLocalUploadCacheKey('mock', 'file:///photo.jpg')).toBeNull();
    expect(buildScopedLocalUploadCacheKey('guest', 'file:///photo.jpg')).toBeNull();
    expect(buildScopedLocalUploadCacheKey(null, 'file:///photo.jpg')).toBeNull();
    expect(buildScopedLocalUploadCacheKey('user_42', 'https://files.omnimux.ai/a.jpg')).toBeNull();
    expect(buildScopedLocalUploadCacheKey('user_42', 'http://localhost/a.jpg')).toBeNull();
    expect(buildScopedLocalUploadCacheKey('user_42', 'mock://a.jpg')).toBeNull();
    expect(buildScopedLocalUploadCacheKey('user_42', 123)).toBeNull();
    expect(buildScopedLocalUploadCacheKey('user_42', '   ')).toBeNull();
  });

  it('coalesces concurrent uploads, honors TTL & LRU eviction, evicts failures, and isolates scopes', async () => {
    let clockMs = 1_000;
    const cache = createScopedUploadCache({
      maxEntries: 2,
      ttlMs: 5_000,
      now: () => clockMs,
    });

    let resolveUpload1!: (url: string) => void;
    let calls1 = 0;
    const p1 = cache.getOrStart('user_1::file:///1.jpg', () => {
      calls1 += 1;
      return new Promise<string>((resolve) => {
        resolveUpload1 = resolve;
      });
    });
    const p1Join = cache.getOrStart('user_1::file:///1.jpg', () => {
      calls1 += 1;
      return Promise.resolve('https://files.omnimux.ai/should-not-run.jpg');
    });

    expect(calls1).toBe(1);
    expect(cache.peekResolved('user_1::file:///1.jpg')).toBeUndefined();

    resolveUpload1('https://files.omnimux.ai/1.jpg');
    expect(await p1).toBe('https://files.omnimux.ai/1.jpg');
    expect(await p1Join).toBe('https://files.omnimux.ai/1.jpg');
    expect(cache.peekResolved('user_1::file:///1.jpg')).toBe('https://files.omnimux.ai/1.jpg');

    // TTL expiration check
    clockMs += 5_001;
    expect(cache.peekResolved('user_1::file:///1.jpg')).toBeUndefined();
    const refreshedUrl = await cache.getOrStart('user_1::file:///1.jpg', async () => {
      calls1 += 1;
      return 'https://files.omnimux.ai/1-refreshed.jpg';
    });
    expect(calls1).toBe(2);
    expect(refreshedUrl).toBe('https://files.omnimux.ai/1-refreshed.jpg');

    // Failure auto-eviction
    let failAttempts = 0;
    await expect(
      cache.getOrStart('user_1::file:///bad.jpg', async () => {
        failAttempts += 1;
        throw new Error('network error');
      }),
    ).rejects.toThrow('network error');
    expect(cache.peekResolved('user_1::file:///bad.jpg')).toBeUndefined();
    const retryOk = await cache.getOrStart('user_1::file:///bad.jpg', async () => {
      failAttempts += 1;
      return 'https://files.omnimux.ai/bad-recovered.jpg';
    });
    expect(failAttempts).toBe(2);
    expect(retryOk).toBe('https://files.omnimux.ai/bad-recovered.jpg');

    // LRU eviction (maxEntries = 2): touch 1.jpg so bad.jpg becomes oldest, then insert 2.jpg
    expect(cache.peekResolved('user_1::file:///1.jpg')).toBe(
      'https://files.omnimux.ai/1-refreshed.jpg',
    );
    await cache.getOrStart('user_2::file:///2.jpg', async () => 'https://files.omnimux.ai/2.jpg');
    expect(cache.peekResolved('user_1::file:///bad.jpg')).toBeUndefined();
    expect(cache.peekResolved('user_1::file:///1.jpg')).toBe(
      'https://files.omnimux.ai/1-refreshed.jpg',
    );
    expect(cache.peekResolved('user_2::file:///2.jpg')).toBe('https://files.omnimux.ai/2.jpg');

    // Scope isolation
    cache.clearScope('user_1');
    expect(cache.peekResolved('user_1::file:///1.jpg')).toBeUndefined();
    expect(cache.peekResolved('user_2::file:///2.jpg')).toBe('https://files.omnimux.ai/2.jpg');

    cache.clearAll();
    expect(cache.peekResolved('user_2::file:///2.jpg')).toBeUndefined();
    expect(LOCAL_UPLOAD_CACHE_MAX_ENTRIES).toBe(24);
  });

  it('excludes optimistic tasks from work media cache selection and snapshot serialization', () => {
    const optimisticSucceededLike: InfluencerTask = {
      ...buildOptimisticStylingTask({
        requestId: 'req_cache',
        title: '本地占位',
        imageUri: 'https://files.omnimux.ai/ignored.jpg',
        modelId: 'gpt-image-2.6',
        modelLabel: 'GPT Image 2.6',
        resolution: '1K',
        aspectRatio: '3:4',
        framing: 'half_body',
      }),
      status: 'succeeded',
    };

    expect(isCacheableGatewayWork(optimisticSucceededLike)).toBe(false);
    expect(selectPendingWorkCacheJobs([optimisticSucceededLike], {})).toEqual([]);
    expect(serializeCachedTasksSnapshot([optimisticSucceededLike])).toEqual([]);
    expect(attachCachedMediaToTasks([optimisticSucceededLike], {})).toEqual([
      optimisticSucceededLike,
    ]);
  });

  it('wires concurrent upload, optimistic jump, pre-upload, and failed retry across store and UI', async () => {
    const [storeSrc, workbenchSrc, worksSrc, previewModalSrc] = await Promise.all([
      readRepoText('src/stores/workbench-store.ts'),
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('app/works.tsx'),
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
    ]);

    expect(storeSrc).toContain('localImageUploadCache');
    expect(storeSrc).toContain('optimisticStylingJobs');
    expect(storeSrc).toContain('mergeWorksWithOptimisticTasks');
    expect(storeSrc).toContain('Promise.all([subjectPromise, refsPromise])');
    expect(storeSrc).toContain('retryOptimisticTask');
    expect(storeSrc).toContain('preuploadLocalImage');
    expect(storeSrc).toContain('!isOptimisticTask(w) && hasActiveGatewayTasks([w])');

    expect(workbenchSrc).toContain('preuploadLocalImage');
    expect(workbenchSrc).toContain('stylingSubmitGuardRef');
    expect(workbenchSrc).toContain('dispatchingSubmit');

    expect(worksSrc).toContain('isOptimisticTask');
    expect(worksSrc).toContain('retryOptimisticTask');
    expect(worksSrc).toContain('提交失败');
    expect(worksSrc).toContain('点击查看或重试');

    expect(previewModalSrc).toContain('isOptimisticTask');
    expect(previewModalSrc).toContain('retryOptimisticTask');
    expect(previewModalSrc).toContain('重试提交');
    expect(previewModalSrc).toContain('提交失败，未扣除星钻，可重试提交。');
  });
});
