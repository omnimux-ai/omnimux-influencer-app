import { readModuleOrSplitSource } from './repo-source';
import { afterEach, describe, expect, it, jest } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import { GatewayError, gatewayApi } from '../../../services/api/gateway-client';
import {
  MAX_HIDDEN_WORK_IDS,
  RequestTimeoutError,
  addHiddenWorkId,
  fetchWithTimeout,
  filterHiddenTasks,
  isRequestTimeoutError,
  normalizeHiddenWorkIds,
  runWithConcurrencyLimit,
  shouldClearTokenOnBootstrapError,
} from '../network-resilience';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('network-resilience & session preservation', () => {
  it('clears stored credentials only for explicit 401/403 auth failures', () => {
    expect(shouldClearTokenOnBootstrapError(new GatewayError('unauthorized', 'http_401', 401))).toBe(true);
    expect(shouldClearTokenOnBootstrapError(new GatewayError('forbidden', 'http_403', 403))).toBe(true);
    expect(shouldClearTokenOnBootstrapError({ status: 401 })).toBe(true);
    expect(shouldClearTokenOnBootstrapError({ isAuthOrScopeError: true })).toBe(true);

    expect(shouldClearTokenOnBootstrapError(new RequestTimeoutError(12_000))).toBe(false);
    expect(shouldClearTokenOnBootstrapError(new GatewayError('bad gateway', 'http_502', 502))).toBe(false);
    expect(shouldClearTokenOnBootstrapError(new GatewayError('rate limit', 'http_429', 429))).toBe(false);
    expect(shouldClearTokenOnBootstrapError(new TypeError('Network request failed'))).toBe(false);
    expect(shouldClearTokenOnBootstrapError(null)).toBe(false);
    expect(shouldClearTokenOnBootstrapError('offline')).toBe(false);
  });

  it('rejects hung requests with RequestTimeoutError while keeping caller aborts distinct', async () => {
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          },
          { once: true },
        );
      })) as typeof fetch;

    let timeoutCaught: unknown;
    try {
      await fetchWithTimeout('https://example.com/slow', {}, 25);
    } catch (error) {
      timeoutCaught = error;
    }
    expect(isRequestTimeoutError(timeoutCaught)).toBe(true);
    expect((timeoutCaught as RequestTimeoutError).timeoutMs).toBe(25);

    const callerController = new AbortController();
    setTimeout(() => callerController.abort(), 15);
    let callerAbortCaught: unknown;
    try {
      await fetchWithTimeout('https://example.com/cancelled', { signal: callerController.signal }, 5000);
    } catch (error) {
      callerAbortCaught = error;
    }
    expect(isRequestTimeoutError(callerAbortCaught)).toBe(false);
    expect((callerAbortCaught as Error).name).toBe('AbortError');
  });

  it('allows slow video upscale preparation while keeping video and image submissions bounded', async () => {
    jest.useFakeTimers();
    let calls = 0;
    let responseDelay = 42_000;
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        calls++;
        const timer = setTimeout(() => {
          resolve(Response.json({ success: true, data: { task_id: 'accepted', status: 'queued' } }));
        }, responseDelay);
        init?.signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(new Error('Aborted'));
          },
          { once: true },
        );
      })) as typeof fetch;

    try {
      const video = { media_type: 'video' as const, model: 'volc-video-upscale-gen' };
      for (const source of [
        { request_id: 'up-uploaded', video_url: 'https://media.example.com/clip.mp4' },
        { request_id: 'up-reused', source_task_id: 'work' },
      ]) {
        const pending = gatewayApi.createUpscale('', { ...video, ...source });
        jest.advanceTimersByTime(responseDelay);
        expect((await pending).task_id).toBe('accepted');
      }

      const image = gatewayApi.createUpscale('', {
        media_type: 'image',
        model: 'volc-image-upscale',
        request_id: 'up-image',
        source_task_id: 'photo',
      });
      jest.advanceTimersByTime(responseDelay);
      await expect(image).rejects.toMatchObject({ status: 408, code: 'request_timeout' });

      responseDelay = 310_000;
      const stalled = gatewayApi.createUpscale('', {
        ...video,
        request_id: 'up-stalled',
        source_task_id: 'work',
      });
      jest.advanceTimersByTime(responseDelay);
      await expect(stalled).rejects.toMatchObject({ status: 408, code: 'request_timeout' });
      expect(calls).toBe(4);
    } finally {
      jest.useRealTimers();
    }
  });

  it('caps upload concurrency and preserves deterministic index ordering', async () => {
    expect(await runWithConcurrencyLimit([], 3, async () => 1)).toEqual([]);

    const delaysMs = [40, 10, 30, 5, 25, 15, 5];
    let active = 0;
    let peak = 0;

    const results = await runWithConcurrencyLimit(delaysMs, 3, async (delay, index) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, delay));
      active -= 1;
      return `slot-${index}`;
    });

    expect(peak).toBeLessThanOrEqual(3);
    expect(peak).toBe(3);
    expect(results).toEqual([
      'slot-0',
      'slot-1',
      'slot-2',
      'slot-3',
      'slot-4',
      'slot-5',
      'slot-6',
    ]);
  });

  it('fails fast in runWithConcurrencyLimit without launching queued tail items', async () => {
    const started: number[] = [];
    await expect(
      runWithConcurrencyLimit([0, 1, 2, 3, 4], 2, async (item) => {
        started.push(item);
        if (item === 1) {
          throw new Error('upload failed');
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
        return item;
      }),
    ).rejects.toThrow('upload failed');

    expect(started.length).toBeLessThanOrEqual(3);
  });

  it('normalizes and caps hidden work tombstones and filters synced tasks', () => {
    const deduped = normalizeHiddenWorkIds(['  t_1 ', '', null, 't_2', 't_1', 42, 't_3']);
    expect(deduped).toEqual(['t_1', 't_2', 't_3']);

    let many: string[] = [];
    for (let i = 0; i < MAX_HIDDEN_WORK_IDS + 10; i += 1) {
      many = addHiddenWorkId(many, `task_${i}`);
    }
    expect(many.length).toBe(MAX_HIDDEN_WORK_IDS);
    expect(many[0]).toBe(`task_${MAX_HIDDEN_WORK_IDS + 9}`);
    expect(many).not.toContain('task_0');

    const tasks = [
      { task_id: 'task_keep_1', status: 'succeeded' },
      { task_id: 'task_deleted', status: 'succeeded' },
      { task_id: 'task_keep_2', status: 'running' },
    ];
    expect(filterHiddenTasks(tasks, ['task_deleted']).map((t) => t.task_id)).toEqual([
      'task_keep_1',
      'task_keep_2',
    ]);
  });
});

describe('Batch 1 store & service resilience contracts', () => {
  it('wires bounded timeouts, session resilience, single-flight sync, and tombstones', async () => {
    const bunFile = (
      globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }
    ).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();

    const [
      gatewaySrc,
      uploadSrc,
      sessionSrc,
      probeSrc,
      saveSrc,
      researchSrc,
      mediaValSrc,
      authStoreSrc,
      workbenchSrc,
    ] = await Promise.all([
      readRepoFile('src/services/api/gateway-client.ts'),
      readRepoFile('src/services/api/media-upload.ts'),
      readRepoFile('src/services/auth/secure-session.ts'),
      readRepoFile('src/services/api/media-probe.ts'),
      readRepoFile('src/services/api/media-save-service.ts'),
      readRepoFile('src/services/api/research-media-service.ts'),
      readRepoFile('src/domain/influencer/media-validation.ts'),
      readRepoFile('src/stores/auth-store.ts'),
      readModuleOrSplitSource('src/stores/workbench-store.ts'),
    ]);

    for (const src of [gatewaySrc, uploadSrc, sessionSrc, probeSrc, saveSrc, researchSrc, mediaValSrc]) {
      expect(src).toContain('fetchWithTimeout');
      expect(src).not.toMatch(/\bfetch\(/);
    }

    expect(authStoreSrc).toContain('shouldClearTokenOnBootstrapError');
    expect(authStoreSrc).toContain('INITIAL_DATA_MODE');
    expect(authStoreSrc).toContain("tActive('store.auth.accountFallback')");
    expect(ZH_CN_MESSAGES['store.auth.accountFallback']).toBe('{{brand}}账户');
    expect(EN_MESSAGES['store.auth.accountFallback']).toBeTruthy();
    expect(EN_MESSAGES['store.auth.accountFallback']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(authStoreSrc).toContain('bootstrapError');
    expect(authStoreSrc).toContain('awaitingWalletRefresh');
    expect(authStoreSrc).not.toContain('已切换至离线 Mock 演示模式');
    expect(authStoreSrc).not.toContain('已切换至网关 Live 联调模式');

    expect(workbenchSrc).toContain('runWithConcurrencyLimit');
    expect(workbenchSrc).toContain('syncLiveTasksInFlight');
    expect(workbenchSrc).toContain('syncLiveTasksEpoch');
    expect(workbenchSrc).toContain('generatingMultiViewTaskIds');
    expect(workbenchSrc).toContain('loadHiddenWorkIds');
    expect(workbenchSrc).toContain('saveHiddenWorkIds');
    expect(workbenchSrc).toContain('filterHiddenTasks');
    expect(workbenchSrc).toContain('tasksSyncError');
    expect(workbenchSrc).toContain('tasksLoadedOnce');
  });
});
