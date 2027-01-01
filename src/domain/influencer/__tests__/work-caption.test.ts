import { describe, expect, test } from 'bun:test';
import type { InfluencerTask } from '../types';
import { buildWorkCaptions, canWriteWorkCaption } from '../work-caption';
import { CAPTION_CATEGORIES, type CaptionCategory } from '../work-caption-match';

const video: InfluencerTask = {
  task_id: 'finished',
  title: '成片',
  progress: 100,
  kind: 'video',
  status: 'succeeded',
  video_uri: 'https://example.com/work.mp4',
};

const cues: Record<CaptionCategory, string> = {
  gesture: '比心', daily: '下班', mood: '回眸', guofeng: '提灯', sweet: '眨眼',
  change: '响指', kpop: '甜酷', beauty: '眼妆', outfit: '通勤', jazz: '慢摇',
};

describe('social captions for finished works', () => {
  test('only offers captions on playable CN videos, including local and upscaled videos', () => {
    expect(canWriteWorkCaption('cn', video)).toBe(true);
    expect(canWriteWorkCaption('cn', { ...video, video_uri: 'file:///imported.mp4' })).toBe(true);
    expect(canWriteWorkCaption('cn', { ...video, kind: 'video_upscale', video_uri: undefined, cached_video_uri: 'file:///upscaled.mp4' })).toBe(true);
    expect(canWriteWorkCaption('global', video)).toBe(false);
    expect(canWriteWorkCaption('cn', { ...video, status: 'failed' })).toBe(false);
    expect(canWriteWorkCaption('cn', { ...video, status: 'running' })).toBe(false);
    expect(canWriteWorkCaption('cn', { ...video, kind: 'image_upscale' })).toBe(false);
    expect(canWriteWorkCaption('cn', { ...video, video_uri: 'mock://video' })).toBe(false);
    expect(canWriteWorkCaption('cn', { ...video, video_uri: undefined })).toBe(false);
  });

  test('keeps a motion cue ahead of mood and varies generic openings across works', () => {
    const drafts = buildWorkCaptions('gesture', '清甜比心手势舞', 'douyin', 'work-1');
    expect(drafts[0]?.body).toContain('比心');
    expect(drafts[1]?.body).toContain('奶茶');
    expect(drafts).toHaveLength(4);
    const generic = buildWorkCaptions('gesture', '', 'douyin', 'work-1');
    expect(generic).toEqual(buildWorkCaptions('gesture', '', 'douyin', 'work-1'));
    expect(generic[0]).not.toEqual(buildWorkCaptions('gesture', '', 'douyin', 'work-2')[0]);
    expect(generic[0]?.body).not.toContain('work-1');
  });

  test.each(CAPTION_CATEGORIES)('%s uses a curated cue without quoting the original title', (category) => {
    const cue = cues[category];
    for (const platform of ['douyin', 'xiaohongshu'] as const) {
      const plain = buildWorkCaptions(category, '', platform);
      const title = `#${cue} @作者 个人经历 https://example.com`;
      const specific = buildWorkCaptions(category, title, platform);
      expect(specific[0]).not.toEqual(plain[0]);
      expect(specific[0].title + specific[0].body).toContain(cue);
      for (const drafts of [plain, specific]) {
        expect(new Set(drafts.map((draft) => draft.body)).size).toBe(drafts.length);
        expect(drafts.length).toBeGreaterThanOrEqual(3);
        expect(drafts.some((draft) => draft.body.includes('？'))).toBe(true);
        for (const draft of drafts) {
          expect(draft.title + draft.body).not.toMatch(/@|#|作者|个人经历|http|教程|求赞|关注我/u);
          if (platform === 'douyin') {
            expect(draft.title).toBe('');
            expect(draft.body.length).toBeGreaterThanOrEqual(8);
            expect(draft.body.length).toBeLessThanOrEqual(30);
          } else {
            expect(draft.title.length).toBeGreaterThanOrEqual(7);
            expect(draft.title.length).toBeLessThanOrEqual(20);
            expect(draft.body.length).toBeGreaterThanOrEqual(10);
            expect(draft.body.length).toBeLessThanOrEqual(45);
            expect(draft.body).not.toContain(draft.title);
          }
        }
      }
    }
  });
});
