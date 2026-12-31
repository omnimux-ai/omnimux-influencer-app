import { describe, expect, it } from 'bun:test';
import type { InfluencerTask } from '../types';
import {
  resolveTaskVideoBufferOptions,
  resolveVideoViewerStageKey,
  shouldPrebufferAdjacentVideoSlide,
} from '../video-viewer';
import {
  WORK_MEDIA_CACHE_AUTO_BUDGET_RATIO,
  WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT,
  WORK_MEDIA_CACHE_MAX_BYTES,
  WORK_MEDIA_CACHE_VIEWPORT_VIDEO_PRIORITY,
  selectPendingWorkCacheJobs,
  type WorkMediaCacheEntry,
} from '../work-media-cache';
import {
  WORKS_VIEWPORT_CELLULAR_PREBUFFER_LIMIT,
  WORKS_VIEWPORT_WIFI_PREBUFFER_LIMIT,
  WORKS_VIEWPORT_WIFI_VIDEO_CACHE_LIMIT,
  extractImageGalleryTasks,
  extractPlayableVideoGalleryTasks,
  resolveWorkPreviewActiveIndex,
  selectViewportWorkVideoPrewarmPlan,
} from '../works-video-prewarm';

describe('video playback buffer, stage key, and adjacent prebuffer policies', () => {
  it('tunes buffer options for fast start, steady ramp, and cellular prebuffer caps', () => {
    expect(
      resolveTaskVideoBufferOptions({ phase: 'fast_start', networkMode: 'unrestricted' }),
    ).toEqual({
      preferredForwardBufferDuration: 1.5,
      maxBufferBytes: 12 * 1024 * 1024,
      waitsToMinimizeStalling: false,
      minBufferForPlayback: 1,
    });
    expect(
      resolveTaskVideoBufferOptions({ phase: 'steady', networkMode: 'cellular' }),
    ).toEqual({
      preferredForwardBufferDuration: 4,
      maxBufferBytes: 12 * 1024 * 1024,
      waitsToMinimizeStalling: false,
      minBufferForPlayback: 1.5,
    });
    expect(
      resolveTaskVideoBufferOptions({
        phase: 'prebuffer',
        isLocalFile: false,
        networkMode: 'cellular',
      }),
    ).toEqual({
      preferredForwardBufferDuration: 1.5,
      maxBufferBytes: 2 * 1024 * 1024,
      waitsToMinimizeStalling: false,
      minBufferForPlayback: 0.75,
    });
    expect(
      resolveTaskVideoBufferOptions({
        phase: 'prebuffer',
        isLocalFile: false,
        networkMode: 'unrestricted',
      }),
    ).toEqual({
      preferredForwardBufferDuration: 2,
      maxBufferBytes: 4 * 1024 * 1024,
      waitsToMinimizeStalling: false,
      minBufferForPlayback: 1,
    });
    expect(
      resolveTaskVideoBufferOptions({
        phase: 'prebuffer',
        isLocalFile: true,
        networkMode: 'cellular',
      }).maxBufferBytes,
    ).toBe(4 * 1024 * 1024);
  });

  it('keeps stage key stable across remote-to-local upgrades and gallery swipes', () => {
    expect(
      resolveVideoViewerStageKey({
        mediaKey: 'task_42',
        uri: 'https://files.omnimux.ai/v42.mp4',
      }),
    ).toBe('task_42');
    expect(
      resolveVideoViewerStageKey({
        mediaKey: 'task_42',
        uri: 'file:///Caches/task_42.mp4',
      }),
    ).toBe('task_42');
    expect(
      resolveVideoViewerStageKey({
        mediaKey: 'task_42',
        uri: 'https://files.omnimux.ai/v42.mp4',
        isGallery: true,
      }),
    ).toBe('gallery');
    expect(
      resolveVideoViewerStageKey({
        mediaKey: null,
        uri: 'https://files.omnimux.ai/fallback.mp4',
      }),
    ).toBe('https://files.omnimux.ai/fallback.mp4');
    expect(resolveVideoViewerStageKey({ mediaKey: null, uri: null })).toBe('none');
  });

  it('gates adjacent slide prebuffering by network tier, platform, and local disk source', () => {
    expect(
      shouldPrebufferAdjacentVideoSlide({
        relativeOffset: 0,
        isLocalFile: false,
        networkMode: 'unrestricted',
      }),
    ).toBe(false);
    expect(
      shouldPrebufferAdjacentVideoSlide({
        relativeOffset: 2,
        isLocalFile: false,
        networkMode: 'unrestricted',
      }),
    ).toBe(false);
    expect(
      shouldPrebufferAdjacentVideoSlide({
        relativeOffset: -1,
        isLocalFile: false,
        networkMode: 'unrestricted',
      }),
    ).toBe(true);
    expect(
      shouldPrebufferAdjacentVideoSlide({
        relativeOffset: 1,
        isLocalFile: false,
        networkMode: 'unrestricted',
      }),
    ).toBe(true);
    expect(
      shouldPrebufferAdjacentVideoSlide({
        relativeOffset: -1,
        isLocalFile: false,
        networkMode: 'cellular',
      }),
    ).toBe(false);
    expect(
      shouldPrebufferAdjacentVideoSlide({
        relativeOffset: 1,
        isLocalFile: false,
        networkMode: 'cellular',
      }),
    ).toBe(true);
    expect(
      shouldPrebufferAdjacentVideoSlide({
        relativeOffset: 1,
        isLocalFile: false,
        networkMode: 'offline',
      }),
    ).toBe(false);
    expect(
      shouldPrebufferAdjacentVideoSlide({
        relativeOffset: 1,
        isLocalFile: true,
        networkMode: 'offline',
      }),
    ).toBe(true);
    expect(
      shouldPrebufferAdjacentVideoSlide({
        relativeOffset: 1,
        isLocalFile: false,
        networkMode: 'unrestricted',
        isWeb: true,
      }),
    ).toBe(false);
  });
});

describe('works video gallery extraction and viewport prewarm planner', () => {
  const sampleTasks: InfluencerTask[] = [
    {
      task_id: 'run_1',
      kind: 'video',
      status: 'running',
      progress: 50,
      title: 'Running',
      video_uri: 'https://files.omnimux.ai/run.mp4',
    },
    {
      task_id: 'fail_1',
      kind: 'video',
      status: 'failed',
      progress: 0,
      title: 'Failed',
      video_uri: 'https://files.omnimux.ai/fail.mp4',
    },
    {
      task_id: 'vid_ok_1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: 'Video 1',
      video_uri: 'https://files.omnimux.ai/v1.mp4',
    },
    {
      task_id: 'vid_ok_1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: 'Video 1 dup',
      video_uri: 'https://files.omnimux.ai/v1.mp4',
    },
    {
      task_id: 'img_ok_1',
      kind: 'character',
      status: 'succeeded',
      progress: 100,
      title: 'Look 1',
      image_uri: 'https://files.omnimux.ai/look1.png',
    },
    {
      task_id: 'vid_no_uri',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: 'Mock Video',
      image_uri: 101,
    },
    {
      task_id: 'vid_ok_2',
      kind: 'video_upscale',
      status: 'succeeded',
      progress: 100,
      title: 'Video 2',
      video_uri: 'https://files.omnimux.ai/v2.mp4',
    },
  ];

  it('extracts deduplicated playable video and image galleries and anchors by task_id', () => {
    const videos = extractPlayableVideoGalleryTasks(sampleTasks);
    expect(videos.map((t) => t.task_id)).toEqual(['vid_ok_1', 'vid_ok_2']);

    const images = extractImageGalleryTasks(sampleTasks);
    expect(images.map((t) => t.task_id)).toEqual(['img_ok_1', 'vid_no_uri']);

    expect(
      resolveWorkPreviewActiveIndex(
        [{ key: 'prepended' }, { key: 'vid_ok_1' }, { key: 'vid_ok_2' }],
        'vid_ok_2',
      ),
    ).toBe(2);
    expect(resolveWorkPreviewActiveIndex([{ key: 'vid_ok_1' }], 'missing')).toBe(0);
    expect(resolveWorkPreviewActiveIndex([], 'vid_ok_1')).toBe(0);
  });

  it('selects viewport-following cache and prebuffer tasks per network tier', () => {
    const tasks: InfluencerTask[] = Array.from({ length: 6 }, (_, i) => ({
      task_id: `v_${i}`,
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: `V${i}`,
      video_uri: `https://files.omnimux.ai/v_${i}.mp4`,
      ...(i === 0 ? { cached_video_uri: 'file:///Caches/v_0.mp4' } : {}),
    }));
    const entries: Record<string, WorkMediaCacheEntry> = {
      v_1: {
        video: {
          taskId: 'v_1',
          slot: 'video',
          fileName: 'v_1.mp4',
          localUri: 'file:///Caches/v_1.mp4',
          remoteUrl: 'https://files.omnimux.ai/v_1.mp4?access=old',
          bytes: 2048,
          cachedAt: 1,
          lastAccessedAt: 1,
        },
      },
    };

    const wifiPlan = selectViewportWorkVideoPrewarmPlan({
      visibleTasks: tasks,
      entries,
      networkMode: 'unrestricted',
    });
    expect(wifiPlan.wifiCacheTaskIds).toHaveLength(WORKS_VIEWPORT_WIFI_VIDEO_CACHE_LIMIT);
    expect(wifiPlan.wifiCacheTaskIds).toEqual(['v_2', 'v_3', 'v_4', 'v_5']);
    expect(wifiPlan.headPrebufferTasks.map((t) => t.task_id)).toEqual(
      ['v_2', 'v_3'].slice(0, WORKS_VIEWPORT_WIFI_PREBUFFER_LIMIT),
    );

    const cellularPlan = selectViewportWorkVideoPrewarmPlan({
      visibleTasks: tasks,
      entries,
      networkMode: 'cellular',
    });
    expect(cellularPlan.wifiCacheTaskIds).toEqual([]);
    expect(cellularPlan.headPrebufferTasks.map((t) => t.task_id)).toEqual(
      ['v_2'].slice(0, WORKS_VIEWPORT_CELLULAR_PREBUFFER_LIMIT),
    );

    const offlinePlan = selectViewportWorkVideoPrewarmPlan({
      visibleTasks: tasks,
      entries,
      networkMode: 'offline',
    });
    expect(offlinePlan).toEqual({ wifiCacheTaskIds: [], headPrebufferTasks: [] });
  });

  it('prioritizes viewport videos above passive images beyond the top-6 window while respecting budget', () => {
    const tasks: InfluencerTask[] = Array.from({ length: 12 }, (_, idx) => ({
      task_id: `vid_${idx}`,
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: `Video ${idx}`,
      video_uri: `https://files.omnimux.ai/vid_${idx}.mp4`,
      image_uri: `https://files.omnimux.ai/vid_${idx}.jpg`,
    }));

    const jobs = selectPendingWorkCacheJobs(tasks, {}, {
      maxTasks: 6,
      maxAutoVideos: WORK_MEDIA_CACHE_AUTO_VIDEO_LIMIT,
      allowAutoVideo: true,
      maxBytes: WORK_MEDIA_CACHE_MAX_BYTES,
      viewportVideoTaskIds: new Set(['vid_10']),
    });
    expect(jobs[0]).toMatchObject({
      taskId: 'vid_10',
      slot: 'video',
      priority: WORK_MEDIA_CACHE_VIEWPORT_VIDEO_PRIORITY,
    });
    expect(jobs[1].slot).toBe('image');

    const ceilingBytes = Math.floor(WORK_MEDIA_CACHE_MAX_BYTES * WORK_MEDIA_CACHE_AUTO_BUDGET_RATIO);
    const overBudget = selectPendingWorkCacheJobs(
      tasks,
      {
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
      },
      {
        maxTasks: 6,
        allowAutoVideo: true,
        maxBytes: WORK_MEDIA_CACHE_MAX_BYTES,
        viewportVideoTaskIds: new Set(['vid_10']),
      },
    );
    expect(overBudget.filter((j) => j.slot === 'video')).toEqual([]);
  });
});
