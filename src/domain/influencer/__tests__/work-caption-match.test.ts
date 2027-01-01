import { describe, expect, test } from 'bun:test';
import { buildTemplateRefVideo } from '../explore-adapter';
import {
  areTaskListsEqual,
  mergeLocalVideoTaskMetadata,
  restoreLocalExploreTemplateMetadata,
} from '../live-adapters';
import type { InfluencerTask } from '../types';
import {
  CAPTION_CATEGORIES,
  captionSourceTemplate,
  captionSourceTitle,
  matchCaptionCategory,
} from '../work-caption-match';
import { serializeCachedTasksSnapshot } from '../work-media-cache';

function video(overrides?: Partial<InfluencerTask>): InfluencerTask {
  return {
    task_id: 'work-1',
    kind: 'video',
    status: 'succeeded',
    progress: 100,
    title: '爆款成片',
    video_uri: 'https://example.com/work.mp4',
    ...overrides,
  };
}

const template = {
  id: 'template-1',
  title: '清冷新中式回眸',
  category: '氛围感',
  duration: 10,
  coverAsset: 'https://example.com/cover.webp',
  remoteVideoUrl: 'https://example.com/template.mp4',
};

describe('work caption matching', () => {
  test.each(['live', 'mock'] as const)('retains the selected template metadata in %s mode', (mode) => {
    const refVideo = buildTemplateRefVideo(template, mode);
    expect(refVideo?.exploreTemplate).toEqual({
      id: template.id,
      title: template.title,
      category: template.category,
    });
    const task = video({ exploreTemplate: refVideo?.exploreTemplate });
    expect(matchCaptionCategory(task, [])).toBe('mood');
    expect(captionSourceTitle(task, [])).toBe(template.title);
    expect(captionSourceTemplate(task, [])?.id).toBe(template.id);
  });

  test('recognizes the ten catalog categories and the streetwear alias', () => {
    const categories = [
      '手势舞', '生活随拍', '氛围感', '国风', '甜妹互动', '变装卡点',
      '女团', '妆造美学', '质感穿搭', '爵士',
    ];
    expect(categories.map((category) => matchCaptionCategory(
      video({ exploreTemplate: { id: template.id, title: template.title, category } }),
      [],
    ))).toEqual([...CAPTION_CATEGORIES]);
    expect(matchCaptionCategory(
      video({ exploreTemplate: { id: template.id, title: template.title, category: 'ootd' } }),
      [],
    )).toBe('outfit');
  });

  test('uses a clear title for older works and asks when the cue is missing or ambiguous', () => {
    expect(matchCaptionCategory(video({ title: '秋天的通勤穿搭' }), [])).toBe('outfit');
    expect(matchCaptionCategory(video({ title: '韩系女团卡点热舞' }), [])).toBe('kpop');
    expect(matchCaptionCategory(video({ title: '国风手势舞' }), [])).toBeNull();
    expect(matchCaptionCategory(video({ title: 'https://example.com/国风' }), [])).toBeNull();
    expect(matchCaptionCategory(video({ mode: 'motion', input: { prompt: '爵士舞' } }), [])).toBeNull();
  });

  test('follows the original video through successive upscales', () => {
    const base = video({
      exploreTemplate: { id: template.id, title: template.title, category: 'guofeng' },
    });
    const first = video({
      task_id: 'up-1', kind: 'video_upscale', title: '超清视频',
      input: { source_task_id: base.task_id },
    });
    const next = video({
      task_id: 'up-2', kind: 'video_upscale', title: '超清视频',
      input: { source_task_id: first.task_id },
    });
    expect(matchCaptionCategory(next, [first, base])).toBe('guofeng');
    expect(captionSourceTitle(next, [first, base])).toBe(template.title);
    expect(captionSourceTemplate(next, [first, base])?.id).toBe(template.id);
    expect(matchCaptionCategory(next, [])).toBeNull();
    expect(matchCaptionCategory({ ...next, status: 'running' }, [first, base])).toBeNull();
  });

  test('does not classify cyclic sources, image results, failed tasks, or locally imported sources', () => {
    const upscale = video({ kind: 'video_upscale', title: '手势舞', input: { source_task_id: 'work-1' } });
    expect(matchCaptionCategory(upscale, [upscale])).toBeNull();
    expect(matchCaptionCategory(video({ title: '手势舞', kind: 'styling' }), [])).toBeNull();
    expect(matchCaptionCategory(video({ title: '手势舞', status: 'failed' }), [])).toBeNull();
    expect(matchCaptionCategory(video({ title: '手势舞', storage_origin: 'local' }), [])).toBeNull();
    expect(matchCaptionCategory(upscale, [video({ title: '手势舞', storage_origin: 'local' })])).toBeNull();
  });

  test('retains the template across live task synchronization and existing cached work hydration', () => {
    const cloud = video();
    const source = { id: template.id, title: template.title, category: template.category };
    const before = [cloud];
    const after = mergeLocalVideoTaskMetadata(before, {
      [cloud.task_id]: { title: cloud.title, exploreTemplate: source },
    });
    expect(areTaskListsEqual(before, after)).toBe(false);
    const cached = serializeCachedTasksSnapshot(after);
    const sameAccountMeta = restoreLocalExploreTemplateMetadata({}, cached);
    const synced = mergeLocalVideoTaskMetadata(before, sameAccountMeta)[0];
    expect(synced?.exploreTemplate).toEqual(source);
    expect(mergeLocalVideoTaskMetadata(before, {})[0]?.exploreTemplate).toBeUndefined();
    expect(restoreLocalExploreTemplateMetadata(sameAccountMeta, cached)).toBe(sameAccountMeta);
  });
});
