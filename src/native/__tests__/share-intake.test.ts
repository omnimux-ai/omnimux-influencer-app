import { describe, expect, it } from 'bun:test';
import { parseShareDeepLink } from '../share-intake';

describe('share intake deep links', () => {
  it('routes local video files and images directly via share links', () => {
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
  });

  it('ignores deprecated extract and unknown routes', () => {
    expect(
      parseShareDeepLink(
        'xingjingpai://extract?url=https%3A%2F%2Fweixin.qq.com%2Fsph%2FAPtsHSVBEW&src=wechat',
      ),
    ).toBeNull();
    expect(parseShareDeepLink('xingjingpai://other?uri=abc')).toBeNull();
  });
});
