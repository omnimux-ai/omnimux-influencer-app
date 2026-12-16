import { describe, expect, it } from 'bun:test';
import {
  inferSaveFileExtension,
  isDirectVideoDownloadUrl,
  isOwnedGatewayReferenceUrl,
  resolveIdentitySaveTarget,
  resolveTaskSaveTarget,
  shouldAttachGatewayAuth,
} from '../media-save';
import type { InfluencerTask, StreamerIdentity } from '../types';

describe('media save domain helpers', () => {
  it('infers safe media extensions across signed R2 URLs, .MOV, .webp, and extensionless paths', () => {
    expect(inferSaveFileExtension('https://cdn.example.com/out/render.mp4?X-Amz-Signature=abc', 'video')).toBe('mp4');
    expect(inferSaveFileExtension('https://cdn.example.com/clip.MOV#t=0', 'video')).toBe('mov');
    expect(inferSaveFileExtension('https://files.omnimux.ai/assets/no-ext', 'video')).toBe('mp4');
    expect(inferSaveFileExtension('https://files.omnimux.ai/img/look.webp?v=2', 'image')).toBe('webp');
    expect(inferSaveFileExtension('https://files.omnimux.ai/img/sheet.PNG', 'image')).toBe('png');
    expect(inferSaveFileExtension('https://files.omnimux.ai/img/portrait', 'image')).toBe('jpg');
  });

  it('attaches Bearer auth only on matching gateway origin without capability access token or research proxy', () => {
    expect(shouldAttachGatewayAuth('https://omnimux.ai/api/influencer/presets/1/asset/preview', 'https://omnimux.ai')).toBe(true);
    expect(shouldAttachGatewayAuth('https://omnimux.ai/v1/tasks/t1/artifacts/video/content?access=signed', 'https://omnimux.ai')).toBe(false);
    expect(shouldAttachGatewayAuth('https://omnimux.ai/api/research/v1/media?p=douyin&t=video', 'https://omnimux.ai')).toBe(false);
    expect(shouldAttachGatewayAuth('https://account.r2.cloudflarestorage.com/bucket/video.mp4', 'https://omnimux.ai')).toBe(false);
    expect(shouldAttachGatewayAuth('https://files.omnimux.ai/media/render.mp4', 'https://omnimux.ai')).toBe(false);
    expect(shouldAttachGatewayAuth('not-a-url', 'https://omnimux.ai')).toBe(false);
  });

  it('recognizes owned gateway files, explore media, and task artifacts while excluding research proxy and third-party URLs', () => {
    expect(isOwnedGatewayReferenceUrl('https://files.omnimux.ai/influencer-reference/clip.mp4', 'https://omnimux.ai')).toBe(true);
    expect(isOwnedGatewayReferenceUrl('https://omnimux.ai/v1/tasks/task_1/artifacts/video/content?sig=abc', 'https://omnimux.ai')).toBe(true);
    expect(isOwnedGatewayReferenceUrl('https://omnimux.ai/api/influencer/explore/media/app/tpl.mp4', 'https://omnimux.ai')).toBe(true);
    expect(isOwnedGatewayReferenceUrl('https://omnimux.ai/api/research/v1/media?p=douyin&t=video', 'https://omnimux.ai')).toBe(false);
    expect(isOwnedGatewayReferenceUrl('https://cdn.example.com/clip.mp4', 'https://omnimux.ai')).toBe(false);
    expect(isOwnedGatewayReferenceUrl('https://user:pass@files.omnimux.ai/clip.mp4', 'https://omnimux.ai')).toBe(false);
  });

  it('detects direct MP4/MOV URLs while rejecting short share links', () => {
    expect(isDirectVideoDownloadUrl('https://cdn.example.com/demo/clip.mp4?token=1')).toBe(true);
    expect(isDirectVideoDownloadUrl('https://cdn.example.com/demo/clip.MOV')).toBe(true);
    expect(isDirectVideoDownloadUrl('https://v.douyin.com/starmiro-demo-kpop12s/')).toBe(false);
    expect(isDirectVideoDownloadUrl('https://www.xiaohongshu.com/explore/12345')).toBe(false);
  });

  it('resolves work preview targets for live videos, mock fallback covers, portraits, and 360 sheets', () => {
    const liveVideo: InfluencerTask = {
      task_id: 'v1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: 'live clip',
      video_uri: 'https://files.omnimux.ai/render.mp4',
      image_uri: 'https://files.omnimux.ai/thumb.jpg',
    };
    expect(resolveTaskSaveTarget(liveVideo, false)).toEqual({
      source: 'https://files.omnimux.ai/render.mp4',
      mediaKind: 'video',
      label: '成片视频',
    });

    const mockVideo: InfluencerTask = {
      task_id: 'w1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: 'demo clip',
      video_uri: 'mock://demo.mp4',
      image_uri: 101,
    };
    expect(resolveTaskSaveTarget(mockVideo, false)).toEqual({
      source: 101,
      mediaKind: 'image',
      label: '封面图',
      isFallbackCover: true,
    });

    const charTask: InfluencerTask = {
      task_id: 'c1',
      kind: 'character',
      status: 'succeeded',
      progress: 100,
      title: '主播形象',
      image_uri: 'https://files.omnimux.ai/portrait.png',
      multiview_uri: 'https://files.omnimux.ai/sheet.png',
    };
    expect(resolveTaskSaveTarget(charTask, false)).toEqual({
      source: 'https://files.omnimux.ai/portrait.png',
      mediaKind: 'image',
      label: '形象主图',
    });
    expect(resolveTaskSaveTarget(charTask, true)).toEqual({
      source: 'https://files.omnimux.ai/sheet.png',
      mediaKind: 'image',
      label: '360° 定妆图',
    });

    expect(
      resolveTaskSaveTarget(
        {
          task_id: 'up_v',
          kind: 'video_upscale',
          status: 'succeeded',
          progress: 100,
          title: 'upscaled video',
          video_uri: 'https://files.omnimux.ai/up.mp4',
        },
        false,
      ),
    ).toEqual({
      source: 'https://files.omnimux.ai/up.mp4',
      mediaKind: 'video',
      label: '超清视频',
    });

    expect(
      resolveTaskSaveTarget(
        {
          task_id: 'up_i',
          kind: 'image_upscale',
          status: 'succeeded',
          progress: 100,
          title: 'upscaled image',
          image_uri: 'https://files.omnimux.ai/up.png',
        },
        false,
      ),
    ).toEqual({
      source: 'https://files.omnimux.ai/up.png',
      mediaKind: 'image',
      label: '超清图片',
    });

    expect(
      resolveTaskSaveTarget(
        {
          task_id: 'v_cached',
          kind: 'video',
          status: 'succeeded',
          progress: 100,
          title: 'cached video',
          video_uri: 'https://files.omnimux.ai/render.mp4',
          cached_video_uri: 'file:///Caches/render.mp4',
        },
        false,
      ),
    ).toEqual({
      source: 'file:///Caches/render.mp4',
      mediaKind: 'video',
      label: '成片视频',
    });

    expect(
      resolveTaskSaveTarget(
        {
          task_id: 'c_cached',
          kind: 'character',
          status: 'succeeded',
          progress: 100,
          title: 'cached char',
          image_uri: 'https://files.omnimux.ai/portrait.png',
          multiview_uri: 'https://files.omnimux.ai/sheet.png',
          cached_image_uri: 'file:///Caches/portrait.png',
          cached_multiview_uri: 'file:///Caches/sheet.png',
        },
        true,
      ),
    ).toEqual({
      source: 'file:///Caches/sheet.png',
      mediaKind: 'image',
      label: '360° 定妆图',
    });
  });

  it('resolves identity portrait and 360 turnaround save targets', () => {
    const identity: StreamerIdentity = {
      id: 'id_1',
      kind: 'self',
      name: '纯欲水光',
      shotsCount: 3,
      has360: true,
      polishLevel: 'studio',
      polishLabel: '网感精修',
      makeupId: 'knit',
      makeupLabel: '纯欲水光',
      previewAsset: 'https://files.omnimux.ai/portrait.webp',
      shots: { front: 'https://files.omnimux.ai/portrait.webp' },
      multiviewAsset: 'https://files.omnimux.ai/360.webp',
    };

    expect(resolveIdentitySaveTarget(identity, false)).toEqual({
      source: 'https://files.omnimux.ai/portrait.webp',
      mediaKind: 'image',
      label: '形象照',
    });
    expect(resolveIdentitySaveTarget(identity, true)).toEqual({
      source: 'https://files.omnimux.ai/360.webp',
      mediaKind: 'image',
      label: '360° 定妆图',
    });
  });
});
