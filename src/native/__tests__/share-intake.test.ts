import { describe, expect, it } from 'bun:test';
import { parseShareDeepLink } from '../share-intake';

describe('share intake deep links', () => {
  it('routes supported platform share links to extract_link', () => {
    expect(
      parseShareDeepLink(
        'xingjingpai://share?uri=https%3A%2F%2Fv.douyin.com%2Fe3x2fjE%2F&kind=video',
      ),
    ).toEqual({
      kind: 'extract_link',
      url: 'https://v.douyin.com/e3x2fjE/',
      platformLabel: '抖音',
      sourceApp: undefined,
    });

    expect(
      parseShareDeepLink(
        'xingjingpai://extract?url=https%3A%2F%2Fweixin.qq.com%2Fsph%2FAPtsHSVBEW&src=wechat',
      ),
    ).toEqual({
      kind: 'extract_link',
      url: 'https://weixin.qq.com/sph/APtsHSVBEW',
      platformLabel: '视频号',
      sourceApp: 'wechat',
    });

    expect(
      parseShareDeepLink(
        'exp://127.0.0.1:8081/--/extract?url=https%3A%2F%2Fwww.bilibili.com%2Fvideo%2FBV1M1421t7hT',
      ),
    ).toEqual({
      kind: 'extract_link',
      url: 'https://www.bilibili.com/video/BV1M1421t7hT',
      platformLabel: 'B站',
      sourceApp: undefined,
    });
  });

  it('keeps local video files and images routed directly without forcing extraction', () => {
    expect(
      parseShareDeepLink('xingjingpai://share?uri=file%3A%2F%2F%2Fvar%2Fmobile%2Fclip.mp4&kind=video'),
    ).toEqual({
      kind: 'video',
      uri: 'file:///var/mobile/clip.mp4',
      sourceApp: undefined,
    });

    expect(
      parseShareDeepLink('xingjingpai://share?uri=https%3A%2F%2Fexample.com%2Fphoto.jpg&kind=image'),
    ).toEqual({
      kind: 'image',
      uri: 'https://example.com/photo.jpg',
      sourceApp: undefined,
    });

    expect(parseShareDeepLink('xingjingpai://other?uri=abc')).toBeNull();
  });
});
