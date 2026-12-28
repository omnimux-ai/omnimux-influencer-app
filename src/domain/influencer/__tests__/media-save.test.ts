import { describe, expect, it } from 'bun:test';
import {
  classifyMediaSaveError,
  computeMediaSaveProgressPercent,
  formatMediaSaveButtonLabel,
  inferSaveFileExtension,
  isDirectVideoDownloadUrl,
  isOwnedGatewayReferenceUrl,
  resolveIdentitySaveTarget,
  resolveTaskSaveTarget,
  shouldAttachGatewayAuth,
  shouldShowPostSaveNotice,
} from '../media-save';
import type { InfluencerTask, StreamerIdentity } from '../types';

const bunRuntime = (
  globalThis as unknown as {
    Bun: { file: (u: URL) => { text: () => Promise<string> } };
  }
).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);
const readRepoText = (relPath: string) =>
  bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();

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
    expect(
      isOwnedGatewayReferenceUrl(
        'https://media.shuangziyun.cn/influencer/catalog/app/media/clip.mp4',
        'https://api.shuangziyun.cn',
        'https://media.shuangziyun.cn',
      ),
    ).toBe(true);
    expect(
      isOwnedGatewayReferenceUrl(
        'https://files.omnimux.ai/influencer/catalog/app/media/clip.mp4',
        'https://api.shuangziyun.cn',
        'https://media.shuangziyun.cn',
      ),
    ).toBe(false);
    expect(
      isOwnedGatewayReferenceUrl(
        'http://media.shuangziyun.cn/influencer/catalog/app/media/clip.mp4',
        'https://api.shuangziyun.cn',
        'https://media.shuangziyun.cn',
      ),
    ).toBe(false);
    expect(
      isOwnedGatewayReferenceUrl(
        'https://user:pass@media.shuangziyun.cn/influencer/catalog/app/media/clip.mp4',
        'https://api.shuangziyun.cn',
        'https://media.shuangziyun.cn',
      ),
    ).toBe(false);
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

  it('computes clamped download progress percentages and phase button labels', () => {
    expect(computeMediaSaveProgressPercent(0, 1000)).toBe(0);
    expect(computeMediaSaveProgressPercent(642, 1000)).toBe(64);
    expect(computeMediaSaveProgressPercent(1500, 1000)).toBe(100);
    expect(computeMediaSaveProgressPercent(256, -1)).toBeNull();
    expect(computeMediaSaveProgressPercent(Number.NaN, 1000)).toBeNull();

    expect(formatMediaSaveButtonLabel('idle', null)).toBe('保存相册');
    expect(formatMediaSaveButtonLabel('downloading', 64)).toBe('下载中 64%');
    expect(formatMediaSaveButtonLabel('downloading', null)).toBe('下载中');
    expect(formatMediaSaveButtonLabel('saving', null)).toBe('保存中');
    expect(formatMediaSaveButtonLabel('saved', null)).toBe('已存相册');
  });

  it('suppresses redundant toast notices for routine native photo library saves while keeping special deliveries', () => {
    expect(shouldShowPostSaveNotice({ isFallbackCover: false }, 'photo_library')).toBe(false);
    expect(shouldShowPostSaveNotice({ isFallbackCover: true }, 'photo_library')).toBe(true);
    expect(shouldShowPostSaveNotice({ isFallbackCover: false }, 'download')).toBe(true);
    expect(shouldShowPostSaveNotice({ isFallbackCover: false }, 'opened_tab')).toBe(true);
  });

  it('classifies permission, timeout, missing source, and generic failures with actionable Chinese copy', () => {
    expect(
      classifyMediaSaveError({ code: 'permission_denied', message: '未开启相册写入权限' }),
    ).toEqual({
      code: 'permission_denied',
      message: '未开启相册写入权限',
      actionKind: 'open_settings',
    });

    expect(classifyMediaSaveError(new Error('Request permission denied'))).toEqual({
      code: 'permission_denied',
      message: '未开启相册写入权限',
      actionKind: 'open_settings',
    });

    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    expect(classifyMediaSaveError(abortErr)).toEqual({
      code: 'network_timeout',
      message: '下载超时，未保存到相册',
      actionKind: 'retry',
    });

    expect(classifyMediaSaveError(new Error('当前素材暂无可保存的真实文件'))).toEqual({
      code: 'missing_source',
      message: '当前素材暂无可保存的真实文件',
    });

    expect(classifyMediaSaveError(new Error('ECONNRESET'))).toEqual({
      code: 'save_failed',
      message: '保存失败，请重试',
      actionKind: 'retry',
    });
  });

  it('keeps modal toast visibility above native <Modal> and wires save feedback across preview screens', async () => {
    const [sheetSrc, toastStoreSrc, toastHostSrc, workPreviewSrc, identitiesSrc, hookSrc] =
      await Promise.all([
        readRepoText('src/components/ui/BottomSheetModal.tsx'),
        readRepoText('src/stores/toast-store.ts'),
        readRepoText('src/components/ui/ToastHost.tsx'),
        readRepoText('src/components/ui/WorkPreviewModal.tsx'),
        readRepoText('app/identities.tsx'),
        readRepoText('src/components/ui/useMediaSaveAction.ts'),
      ]);

    expect(toastStoreSrc).toContain('modalHostCount');
    expect(toastStoreSrc).toContain('registerModalToastHost');
    expect(toastStoreSrc).toContain('unregisterModalToastHost');
    expect(toastHostSrc).toContain('suppressedByModal = !props.inModal && modalHostCount > 0');

    expect(sheetSrc).toContain('<ToastHost');
    expect(sheetSrc).toContain('inModal');
    expect(sheetSrc).toContain('footerNoticeOverlay');
    expect(sheetSrc).toContain('props.footerNotice');

    expect(hookSrc).toContain('Linking.openSettings()');
    expect(hookSrc).toContain('MEDIA_SAVE_MIN_BUSY_MS');
    expect(hookSrc).toContain('MEDIA_SAVE_SUCCESS_HOLD_MS');

    for (const screenSrc of [workPreviewSrc, identitiesSrc]) {
      expect(screenSrc).toContain('useMediaSaveAction');
      expect(screenSrc).toContain('ModalActionNotice');
      expect(screenSrc).toContain('footerNotice=');
      expect(screenSrc).not.toContain('·');
    }
  });
});
