import { describe, expect, it } from 'bun:test';
import { mapExploreSnapshotToTemplates } from '../explore-adapter';

describe('explore catalog adapter', () => {
  it('maps surface=app motion items, keeps hero order, resolves relative paths, and filters invalid clips', () => {
    const result = mapExploreSnapshotToTemplates(
      {
        version: 1,
        surface: 'app',
        hero: ['tpl_kpop_01', 'tpl_missing', 'tpl_guofeng_01', 'tpl_kpop_01'],
        presets: [
          {
            id: 'tpl_guofeng_01',
            title: '莲花旋红袖国风舞',
            mode: 'motion',
            videoUrl: 'https://files.omnimux.ai/influencer/catalog/app/media/clip1.mp4',
            thumbPath: 'https://files.omnimux.ai/influencer/catalog/app/media/thumb1.webp',
            durationSec: 14,
            category: 'guofeng',
            videoMetadata: {
              duration: 13.83,
              video_duration: 13.83,
              width: 1080,
              height: 1920,
              frame_rate: 30,
            },
          },
        ],
        community: [
          {
            id: 'tpl_kpop_01',
            title: '女团卡点舞台',
            mode: 'motion',
            videoUrl: '/api/influencer/explore/media/app/abcdef0123456789.mp4',
            thumbPath: '/api/influencer/explore/media/app/0123456789abcdef.webp',
            durationSec: 12,
            category: 'kpop',
          },
          {
            id: 'tpl_replace_ignored',
            title: '替换模式过滤',
            mode: 'replace',
            videoUrl: 'https://files.omnimux.ai/replace.mp4',
            thumbPath: 'https://files.omnimux.ai/replace.webp',
            durationSec: 10,
          },
          {
            id: 'tpl_short_ignored',
            title: '过短过滤',
            mode: 'motion',
            videoUrl: 'https://files.omnimux.ai/short.mp4',
            thumbPath: 'https://files.omnimux.ai/short.webp',
            durationSec: 2,
          },
          {
            id: 'tpl_http_ignored',
            title: '非HTTPS过滤',
            mode: 'motion',
            videoUrl: 'http://files.omnimux.ai/insecure.mp4',
            thumbPath: 'https://files.omnimux.ai/thumb.webp',
            durationSec: 10,
          },
        ],
      },
      'https://omnimux.ai/',
    );

    expect(result.allTemplates.map((t) => t.id)).toEqual(['tpl_guofeng_01', 'tpl_kpop_01']);
    expect(result.heroTemplates.map((t) => t.id)).toEqual(['tpl_kpop_01', 'tpl_guofeng_01']);

    expect(result.heroTemplates[0]).toEqual({
      id: 'tpl_kpop_01',
      title: '女团卡点舞台',
      duration: 12,
      coverAsset: 'https://omnimux.ai/api/influencer/explore/media/app/0123456789abcdef.webp',
      remoteVideoUrl: 'https://omnimux.ai/api/influencer/explore/media/app/abcdef0123456789.mp4',
      category: 'kpop',
      mode: 'motion',
    });

    expect(result.heroTemplates[1]).toMatchObject({
      id: 'tpl_guofeng_01',
      duration: 14,
      width: 1080,
      height: 1920,
      fps: 30,
    });
  });

  it('falls back to top community templates when hero ids are absent', () => {
    const result = mapExploreSnapshotToTemplates(
      {
        community: [
          {
            id: 'c1',
            title: '模板一',
            mode: 'motion',
            videoUrl: 'https://files.omnimux.ai/c1.mp4',
            thumbPath: 'https://files.omnimux.ai/c1.webp',
            durationSec: 8,
          },
        ],
      },
      'https://omnimux.ai',
    );

    expect(result.heroTemplates).toHaveLength(1);
    expect(result.heroTemplates[0].id).toBe('c1');
  });
});
