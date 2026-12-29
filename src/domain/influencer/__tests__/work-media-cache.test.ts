import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import { getWorkMediaCacheFileName } from '../identity-scope';
import type { InfluencerTask } from '../types';
import {
  WORK_MEDIA_CACHE_AUTO_BUDGET_RATIO,
  WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT,
  WORK_MEDIA_CACHE_DIR_NAME,
  WORK_MEDIA_CACHE_MAX_BYTES,
  attachCachedMediaToTasks,
  buildWorkCacheFileName,
  doesCacheRecordMatchRemoteUrl,
  extractWorkCacheFileName,
  normalizeRemoteCacheKeyUrl,
  pruneWorkCacheEntriesLru,
  reanchorWorkCacheFileUri,
  rewriteWorkCacheManifestScope,
  selectPendingWorkCacheJobs,
  serializeCachedTasksSnapshot,
  type WorkMediaCacheEntry,
} from '../work-media-cache';

interface BunFileReader {
  file: (u: URL) => { text: () => Promise<string> };
}

const readRepoText = (relPath: string) =>
  (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('work media cache domain contracts', () => {
  it('validates per-account work cache manifest file names', () => {
    expect(getWorkMediaCacheFileName('user_42')).toBe('starmiro-work-cache-v1-user_42.json');
    expect(getWorkMediaCacheFileName('user_u_1234abcd')).toBe(
      'starmiro-work-cache-v1-user_u_1234abcd.json',
    );
    expect(() => getWorkMediaCacheFileName('mock' as 'user_1')).toThrow(
      /Invalid work media cache scope/,
    );
    expect(() => getWorkMediaCacheFileName('guest' as 'user_1')).toThrow(
      /Invalid work media cache scope/,
    );
  });

  it('builds collision-resistant cache filenames while preserving supported extensions', () => {
    const vidMp4 = buildWorkCacheFileName(
      'task_vid_1',
      'video',
      'https://files.omnimux.ai/out/clip.mp4?sig=1',
    );
    const vidMov = buildWorkCacheFileName(
      'task_vid_2',
      'video',
      'https://cdn.example.com/clip.MOV',
    );
    const imgWebp = buildWorkCacheFileName(
      'task_char_1',
      'image',
      'https://files.omnimux.ai/look.webp?v=2',
    );
    const mvPng = buildWorkCacheFileName(
      'task_char_1',
      'multiview',
      'https://files.omnimux.ai/360.png',
    );

    expect(vidMp4).toMatch(/^task_vid_1-[0-9a-f]{8}-video\.mp4$/);
    expect(vidMov).toMatch(/^task_vid_2-[0-9a-f]{8}-video\.mov$/);
    expect(imgWebp).toMatch(/^task_char_1-[0-9a-f]{8}-image\.webp$/);
    expect(mvPng).toMatch(/^task_char_1-[0-9a-f]{8}-multiview\.png$/);
    expect(
      buildWorkCacheFileName('task/a', 'video', 'https://files.omnimux.ai/1.mp4'),
    ).not.toBe(buildWorkCacheFileName('task:a', 'video', 'https://files.omnimux.ai/1.mp4'));
  });

  it('re-anchors cache URIs across iOS container rotations and blocks path traversal', () => {
    const oldUri = `file:///var/mobile/Containers/Data/Application/OLD-UUID/Library/Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_10/task_1-1234abcd-video.mp4`;
    expect(extractWorkCacheFileName(oldUri, 'user_10')).toBe('task_1-1234abcd-video.mp4');
    expect(extractWorkCacheFileName(oldUri, 'user_99')).toBeNull();
    expect(
      reanchorWorkCacheFileUri(
        oldUri,
        `file:///var/mobile/Containers/Data/Application/NEW-UUID/Library/Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_10/`,
        'user_10',
      ),
    ).toBe(
      `file:///var/mobile/Containers/Data/Application/NEW-UUID/Library/Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_10/task_1-1234abcd-video.mp4`,
    );

    expect(
      extractWorkCacheFileName(
        `file:///Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_10/../secrets.json`,
        'user_10',
      ),
    ).toBeNull();
    expect(
      extractWorkCacheFileName(
        `file:///Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_10/%2e%2e%2fsecrets.mp4`,
        'user_10',
      ),
    ).toBeNull();
  });

  it('normalizes signed remote URLs so rotating query tokens stay a cache hit', () => {
    const urlA =
      'HTTPS://FILES.OMNIMUX.AI/v1/tasks/t1/artifacts/video/content?access=tok1&expires=100';
    const urlB =
      'https://files.omnimux.ai/v1/tasks/t1/artifacts/video/content?access=tok2&expires=200';
    const urlOther = 'https://files.omnimux.ai/v1/tasks/t2/artifacts/video/content?access=tok2';

    expect(normalizeRemoteCacheKeyUrl(urlA)).toBe(
      'https://files.omnimux.ai/v1/tasks/t1/artifacts/video/content',
    );
    expect(normalizeRemoteCacheKeyUrl(urlA)).toBe(normalizeRemoteCacheKeyUrl(urlB));
    expect(
      doesCacheRecordMatchRemoteUrl(
        {
          taskId: 't1',
          slot: 'video',
          fileName: 't1.mp4',
          localUri: 'file:///Caches/t1.mp4',
          remoteUrl: urlA,
          bytes: 1024,
          cachedAt: 1,
          lastAccessedAt: 1,
        },
        urlB,
      ),
    ).toBe(true);
    expect(
      doesCacheRecordMatchRemoteUrl(
        {
          taskId: 't1',
          slot: 'video',
          fileName: 't1.mp4',
          localUri: 'file:///Caches/t1.mp4',
          remoteUrl: urlA,
          bytes: 1024,
          cachedAt: 1,
          lastAccessedAt: 1,
        },
        urlOther,
      ),
    ).toBe(false);
  });

  it('selects pending cache jobs with priority for newly completed videos while filtering ineligible tasks', () => {
    const tasks: InfluencerTask[] = [
      {
        task_id: 'local_work_1',
        kind: 'video',
        status: 'succeeded',
        progress: 100,
        title: '本地导入',
        storage_origin: 'local',
        video_uri: 'https://cdn.example.com/local.mp4',
      },
      {
        task_id: 'extract_1',
        kind: 'style_extract',
        status: 'succeeded',
        progress: 100,
        title: '提取元素',
        image_uri: 'https://cdn.example.com/extract.png',
      },
      {
        task_id: 'running_1',
        kind: 'video',
        status: 'running',
        progress: 50,
        title: '生成中',
        video_uri: 'https://cdn.example.com/running.mp4',
      },
      {
        task_id: 'char_1',
        kind: 'character',
        status: 'succeeded',
        progress: 100,
        title: '角色形象',
        image_uri: 'https://files.omnimux.ai/char.png',
        multiview_uri: 'https://files.omnimux.ai/char-360.png',
      },
      {
        task_id: 'vid_cached',
        kind: 'video',
        status: 'succeeded',
        progress: 100,
        title: '已缓存视频',
        video_uri: 'https://files.omnimux.ai/cached.mp4?access=new',
      },
      {
        task_id: 'vid_priority',
        kind: 'video',
        status: 'succeeded',
        progress: 100,
        title: '新完成视频',
        video_uri: 'https://files.omnimux.ai/new.mp4',
        image_uri: 'https://files.omnimux.ai/new-thumb.jpg',
      },
    ];

    const existingEntries: Record<string, WorkMediaCacheEntry> = {
      vid_cached: {
        video: {
          taskId: 'vid_cached',
          slot: 'video',
          fileName: 'vid_cached.mp4',
          localUri: 'file:///Caches/vid_cached.mp4',
          remoteUrl: 'https://files.omnimux.ai/cached.mp4?access=old',
          bytes: 5000,
          cachedAt: 10,
          lastAccessedAt: 10,
        },
      },
    };

    const jobs = selectPendingWorkCacheJobs(tasks, existingEntries, {
      maxTasks: 2,
      priorityTaskIds: new Set(['vid_priority']),
    });

    expect(jobs.map((j) => `${j.taskId}:${j.slot}:${j.priority}`)).toEqual([
      'vid_priority:image:320',
      'vid_priority:video:300',
      'char_1:image:200',
      'char_1:multiview:160',
    ]);
  });

  it('caps auto video caching to 6 recent videos, prioritizes covers before auto videos, and stops LRU redownload loops', () => {
    const tasks: InfluencerTask[] = Array.from({ length: 12 }, (_, idx) => ({
      task_id: `vid_${idx}`,
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: `视频 ${idx}`,
      video_uri: `https://files.omnimux.ai/vid_${idx}.mp4`,
      image_uri: `https://files.omnimux.ai/vid_${idx}.jpg`,
    }));

    const initialJobs = selectPendingWorkCacheJobs(tasks, {}, {
      maxTasks: 12,
      maxAutoVideos: WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT,
      allowAutoVideo: true,
      maxBytes: WORK_MEDIA_CACHE_MAX_BYTES,
    });
    const autoVideos = initialJobs.filter((j) => j.slot === 'video');
    const autoImages = initialJobs.filter((j) => j.slot === 'image');
    expect(autoVideos.map((j) => j.taskId)).toEqual([
      'vid_0',
      'vid_1',
      'vid_2',
      'vid_3',
      'vid_4',
      'vid_5',
    ]);
    expect(autoImages).toHaveLength(12);
    expect(initialJobs[0].slot).toBe('image');
    expect(initialJobs[11].slot).toBe('image');
    expect(initialJobs[12].slot).toBe('video');

    // When cellular/constrained disables auto videos, covers and priority videos still enqueue.
    const cellularJobs = selectPendingWorkCacheJobs(tasks, {}, {
      allowAutoVideo: false,
      priorityTaskIds: new Set(['vid_10']),
    });
    expect(cellularJobs.filter((j) => j.slot === 'video').map((j) => j.taskId)).toEqual([
      'vid_10',
    ]);
    expect(cellularJobs.filter((j) => j.slot === 'image')).toHaveLength(12);

    // When cached bytes already hit the auto budget ceiling, older missing videos are not re-downloaded.
    const ceilingBytes = Math.floor(WORK_MEDIA_CACHE_MAX_BYTES * WORK_MEDIA_CACHE_AUTO_BUDGET_RATIO);
    const fullEntries: Record<string, WorkMediaCacheEntry> = {
      vid_0: {
        video: {
          taskId: 'vid_0',
          slot: 'video',
          fileName: 'vid_0.mp4',
          localUri: 'file:///Caches/vid_0.mp4',
          remoteUrl: 'https://files.omnimux.ai/vid_0.mp4',
          bytes: ceilingBytes,
          cachedAt: 1,
          lastAccessedAt: 1,
        },
      },
    };
    const overBudgetJobs = selectPendingWorkCacheJobs(tasks, fullEntries, {
      maxTasks: 12,
      maxAutoVideos: WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT,
      allowAutoVideo: true,
      maxBytes: WORK_MEDIA_CACHE_MAX_BYTES,
    });
    expect(overBudgetJobs.filter((j) => j.slot === 'video')).toEqual([]);
    expect(overBudgetJobs.filter((j) => j.slot === 'image')).toHaveLength(12);
  });

  it('attaches cached URIs to matching tasks and preserves object references when unchanged', () => {
    const tasks: InfluencerTask[] = [
      {
        task_id: 'v1',
        kind: 'video',
        status: 'succeeded',
        progress: 100,
        title: '成片',
        video_uri: 'https://files.omnimux.ai/v1.mp4?sig=2',
        image_uri: 'https://files.omnimux.ai/v1.jpg',
      },
      {
        task_id: 'c1',
        kind: 'character',
        status: 'succeeded',
        progress: 100,
        title: '形象',
        image_uri: 'https://files.omnimux.ai/c1.png',
      },
    ];

    const entries: Record<string, WorkMediaCacheEntry> = {
      v1: {
        video: {
          taskId: 'v1',
          slot: 'video',
          fileName: 'v1-video.mp4',
          localUri: 'file:///Caches/v1-video.mp4',
          remoteUrl: 'https://files.omnimux.ai/v1.mp4?sig=1',
          bytes: 2048,
          cachedAt: 100,
          lastAccessedAt: 100,
        },
      },
    };

    const firstPass = attachCachedMediaToTasks(tasks, entries);
    expect(firstPass[0].cached_video_uri).toBe('file:///Caches/v1-video.mp4');
    expect(firstPass[0].video_uri).toBe('https://files.omnimux.ai/v1.mp4?sig=2');
    expect(firstPass[1]).toBe(tasks[1]);

    const secondPass = attachCachedMediaToTasks(firstPass, entries);
    expect(secondPass).toBe(firstPass);
  });

  it('evicts oldest records under LRU budget while protecting active and removing hidden tasks', () => {
    const entries: Record<string, WorkMediaCacheEntry> = {
      old_hidden: {
        video: {
          taskId: 'old_hidden',
          slot: 'video',
          fileName: 'hidden.mp4',
          localUri: 'file:///Caches/hidden.mp4',
          remoteUrl: 'https://files.omnimux.ai/hidden.mp4',
          bytes: 100,
          cachedAt: 1,
          lastAccessedAt: 1,
        },
      },
      protected_old: {
        video: {
          taskId: 'protected_old',
          slot: 'video',
          fileName: 'protected.mp4',
          localUri: 'file:///Caches/protected.mp4',
          remoteUrl: 'https://files.omnimux.ai/protected.mp4',
          bytes: 400,
          cachedAt: 2,
          lastAccessedAt: 2,
        },
      },
      evict_me: {
        video: {
          taskId: 'evict_me',
          slot: 'video',
          fileName: 'evict.mp4',
          localUri: 'file:///Caches/evict.mp4',
          remoteUrl: 'https://files.omnimux.ai/evict.mp4',
          bytes: 500,
          cachedAt: 5,
          lastAccessedAt: 5,
        },
      },
      newest_keep: {
        video: {
          taskId: 'newest_keep',
          slot: 'video',
          fileName: 'keep.mp4',
          localUri: 'file:///Caches/keep.mp4',
          remoteUrl: 'https://files.omnimux.ai/keep.mp4',
          bytes: 400,
          cachedAt: 10,
          lastAccessedAt: 10,
        },
      },
    };

    const pruned = pruneWorkCacheEntriesLru(entries, {
      maxBytes: 850,
      protectedTaskIds: new Set(['protected_old']),
      hiddenTaskIds: new Set(['old_hidden']),
    });

    expect(pruned.totalBytes).toBe(800);
    expect(Object.keys(pruned.nextEntries).sort()).toEqual(['newest_keep', 'protected_old']);
    expect(pruned.removedRecords.map((r) => r.taskId).sort()).toEqual(['evict_me', 'old_hidden']);
  });

  it('serializes only real succeeded gateway works and strips mock or transient cache fields', () => {
    const snapshot = serializeCachedTasksSnapshot([
      {
        task_id: 'w_demo',
        kind: 'video',
        status: 'succeeded',
        progress: 100,
        title: '演示',
        video_uri: 'mock://demo.mp4',
        image_uri: 101,
      },
      {
        task_id: 'gw_1',
        kind: 'video',
        status: 'succeeded',
        progress: 100,
        title: '真实成片',
        video_uri: 'https://files.omnimux.ai/real.mp4',
        image_uri: 'https://files.omnimux.ai/real.jpg',
        cached_video_uri: 'file:///Caches/gw_1.mp4',
        cached_image_uri: 'file:///Caches/gw_1.jpg',
        artifacts: [{ type: 'video', content_url: 'https://files.omnimux.ai/real.mp4' }],
      },
      {
        task_id: 'gw_running',
        kind: 'video',
        status: 'running',
        progress: 60,
        title: '进行中',
      },
    ]);

    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]).toEqual({
      task_id: 'gw_1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '真实成片',
      video_uri: 'https://files.omnimux.ai/real.mp4',
      image_uri: 'https://files.omnimux.ai/real.jpg',
    });
  });

  it('wires store lifecycle, atomic cache storage, and resilient playback across components', async () => {
    const [playerSrc, videoViewerSrc, modalSrc, storeSrc, storageSrc] = await Promise.all([
      readRepoText('src/components/ui/TaskVideoPlayer.tsx'),
      readRepoText('src/components/ui/FullscreenVideoViewer.tsx'),
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
      readModuleOrSplitSource('src/stores/workbench-store.ts'),
      readRepoText('src/services/storage/work-media-cache-storage.ts'),
    ]);

    expect(playerSrc).not.toContain('·');
    expect(playerSrc).toContain('TOUCH_TARGET_MIN');
    expect(playerSrc).toContain("t('viewer.videoLoadFailed')");
    expect(ZH_CN_MESSAGES['viewer.videoLoadFailed']).toBe('视频加载失败');
    expect(EN_MESSAGES['viewer.videoLoadFailed']).toBeTruthy();
    expect(EN_MESSAGES['viewer.videoLoadFailed']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(playerSrc).toContain('onCacheInvalidated');
    expect(playerSrc).toContain('shouldAttachGatewayAuth');
    expect(playerSrc).toContain('FULL_BLEED_VIDEO_STYLE');
    expect(playerSrc).toContain('playsInline');

    expect(modalSrc).toContain('touchWorkMediaCache');
    expect(modalSrc).toContain('invalidateWorkMediaCache');
    expect(modalSrc).toContain('verifyCachedWorkFileExists');
    expect(modalSrc).toContain('mediaKey={task?.task_id}');
    expect(videoViewerSrc).toContain('key={stageKey}');

    expect(storeSrc).toContain('loadWorkMediaCache');
    expect(storeSrc).toContain('enqueueAutoCacheWorks');
    expect(storeSrc).toContain('touchWorkMediaCache');
    expect(storeSrc).toContain('invalidateWorkMediaCache');

    expect(storageSrc).toContain('Paths.cache');
    expect(storageSrc).toContain('hasValidIsoBmffHeader');
    expect(storageSrc).toContain('downloaded.move(');
    expect(storageSrc).toContain('shouldAttachGatewayAuth');
  });

  it('rewrites work cache manifest paths across legacy-to-host scope migration without failing on corrupt JSON', () => {
    const manifest = JSON.stringify({
      version: 1,
      entries: {
        t1: {
          video: {
            taskId: 't1',
            slot: 'video',
            fileName: 't1-vid.mp4',
            localUri: `file:///Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_5/t1-vid.mp4`,
            remoteUrl: 'https://api.shuangziyun.cn/v1/t1.mp4',
            bytes: 1024,
            cachedAt: 1,
            lastAccessedAt: 1,
          },
          image: {
            taskId: 't1',
            slot: 'image',
            fileName: 't1-img.jpg',
            localUri: `file:///Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_99/t1-img.jpg`,
            remoteUrl: 'https://api.shuangziyun.cn/v1/t1.jpg',
            bytes: 512,
            cachedAt: 1,
            lastAccessedAt: 1,
          },
        },
      },
      cachedTasks: [
        {
          task_id: 't1',
          kind: 'video',
          status: 'succeeded',
          progress: 100,
          title: 'Test',
          video_uri: `file:///Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_5/t1-vid.mp4`,
          cached_image_uri: `file:///Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_5/t1-img.jpg`,
        },
      ],
    });
    const rewritten = JSON.parse(
      rewriteWorkCacheManifestScope(manifest, 'user_5', 'user_h_deadbeef_5'),
    );
    expect(rewritten.entries.t1.video.localUri).toBe(
      `file:///Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_h_deadbeef_5/t1-vid.mp4`,
    );
    expect(rewritten.entries.t1.image.localUri).toBe(
      `file:///Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_99/t1-img.jpg`,
    );
    expect(rewritten.cachedTasks[0].video_uri).toBe(
      `file:///Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_h_deadbeef_5/t1-vid.mp4`,
    );
    expect(rewritten.cachedTasks[0].cached_image_uri).toBe(
      `file:///Caches/${WORK_MEDIA_CACHE_DIR_NAME}/user_h_deadbeef_5/t1-img.jpg`,
    );

    expect(rewriteWorkCacheManifestScope('{corrupt', 'user_5', 'user_h_deadbeef_5')).toBe(
      '{corrupt',
    );
    expect(rewriteWorkCacheManifestScope('{"version":2}', 'user_5', 'user_h_deadbeef_5')).toBe(
      '{"version":2}',
    );
  });
});
