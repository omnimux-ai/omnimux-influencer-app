import { describe, expect, it } from 'bun:test';
import type { InfluencerTask } from '../types';
import {
  resolvePlayableTaskVideoUri,
  resolveRemakeFromTaskPlan,
  resolveWorkCardMedia,
} from '../work-preview';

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
        cover: 99,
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
  });
});
