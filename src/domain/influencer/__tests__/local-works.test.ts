import { describe, expect, it } from 'bun:test';
import { getLocalWorksStorageFileName } from '../identity-scope';
import {
  LOCAL_WORK_TASK_PREFIX,
  MAX_LOCAL_WORK_IMAGE_BYTES,
  MAX_LOCAL_WORK_VIDEO_BYTES,
  PERSISTED_LOCAL_WORKS_DIR_NAME,
  buildLocalImportedWorkTask,
  extractDirectVideoTitleFromUrl,
  extractPersistedLocalWorkFileName,
  filterLocalWorksForScope,
  inferLocalWorkFileExtension,
  isLocalImportedTask,
  isLocalWorkMediaUpscalable,
  mergeWorksWithLocalImports,
  reanchorPersistedLocalWorkUri,
  resolveNextWorksFilterAfterImport,
  sanitizeImportedWorkTitle,
  validateLocalWorkAlbumCandidate,
} from '../local-works';
import { resolveTaskSaveTarget } from '../media-save';
import type { InfluencerTask } from '../types';
import {
  buildUpscaleImageSourceFromTask,
  buildUpscaleVideoSourceFromTask,
  isSelectableUpscaleImageWork,
  isSelectableUpscaleVideoWork,
  isUpscalableImageTask,
  isUpscalableVideoTask,
} from '../upscale';
import { resolveRemakeFromTaskPlan } from '../work-preview';

describe('local works domain contracts', () => {
  it('identifies local imported tasks by storage_origin or task_id prefix', () => {
    expect(
      isLocalImportedTask({ task_id: 'w1', storage_origin: 'gateway' }),
    ).toBe(false);
    expect(
      isLocalImportedTask({ task_id: 'w1' }),
    ).toBe(false);
    expect(
      isLocalImportedTask({ task_id: `${LOCAL_WORK_TASK_PREFIX}abc123` }),
    ).toBe(true);
    expect(
      isLocalImportedTask({ task_id: 'custom_id', storage_origin: 'local' }),
    ).toBe(true);
    expect(isLocalImportedTask(null)).toBe(false);
  });

  it('validates and scopes local works storage file names', () => {
    expect(getLocalWorksStorageFileName('mock')).toBe('starmiro-local-works-v1-mock.json');
    expect(getLocalWorksStorageFileName('guest')).toBe('starmiro-local-works-v1-guest.json');
    expect(getLocalWorksStorageFileName('user_12345')).toBe(
      'starmiro-local-works-v1-user_12345.json',
    );
    expect(() => getLocalWorksStorageFileName('invalid' as 'mock')).toThrow(
      /Invalid local works storage scope/,
    );
  });

  it('validates album image and video candidates and rejects invalid formats or sizes', () => {
    const validVideo = validateLocalWorkAlbumCandidate({
      uri: 'file:///tmp/dance.mov',
      mediaType: 'video',
      fileName: 'dance.mov',
      mimeType: 'video/quicktime',
      bytes: 12_000_000,
      width: 1080,
      height: 1920,
      durationSec: 18,
    });
    expect(validVideo.ok).toBe(true);
    if (validVideo.ok) {
      expect(validVideo.item.mimeType).toBe('video/quicktime');
      expect(validVideo.item.durationSec).toBe(18);
    }

    const validHeic = validateLocalWorkAlbumCandidate({
      uri: 'file:///tmp/look.heic',
      mediaType: 'image',
      fileName: 'IMG_0001.HEIC',
      mimeType: 'image/heic',
      bytes: 4_200_000,
      width: 1200,
      height: 1600,
    });
    expect(validHeic.ok).toBe(true);
    if (validHeic.ok) {
      expect(validHeic.item.mimeType).toBe('image/heic');
    }

    const emptyVideo = validateLocalWorkAlbumCandidate({
      uri: 'file:///tmp/empty.mp4',
      mediaType: 'video',
      mimeType: 'video/mp4',
      bytes: 0,
    });
    expect(emptyVideo.ok).toBe(false);

    const oversizedVideo = validateLocalWorkAlbumCandidate({
      uri: 'file:///tmp/huge.mp4',
      mediaType: 'video',
      mimeType: 'video/mp4',
      bytes: MAX_LOCAL_WORK_VIDEO_BYTES + 1,
    });
    expect(oversizedVideo.ok).toBe(false);

    const oversizedImage = validateLocalWorkAlbumCandidate({
      uri: 'file:///tmp/huge.jpg',
      mediaType: 'image',
      mimeType: 'image/jpeg',
      bytes: MAX_LOCAL_WORK_IMAGE_BYTES + 1,
    });
    expect(oversizedImage.ok).toBe(false);

    const unsupportedImage = validateLocalWorkAlbumCandidate({
      uri: 'file:///tmp/anim.gif',
      mediaType: 'image',
      fileName: 'anim.gif',
      mimeType: 'image/gif',
      bytes: 500_000,
    });
    expect(unsupportedImage.ok).toBe(false);

    const unsupportedVideo = validateLocalWorkAlbumCandidate({
      uri: 'file:///tmp/clip.avi',
      mediaType: 'video',
      fileName: 'clip.avi',
      mimeType: 'video/x-msvideo',
      bytes: 500_000,
    });
    expect(unsupportedVideo.ok).toBe(false);
  });

  it('sanitizes titles and extracts direct video titles safely', () => {
    expect(sanitizeImportedWorkTitle('look_summer.mp4', 'album', 'video')).toBe('look_summer');
    expect(
      sanitizeImportedWorkTitle(
        '550e8400-e29b-41d4-a716-446655440000.JPG',
        'album',
        'image',
      ),
    ).toBe('相册导入图片');
    expect(
      sanitizeImportedWorkTitle('   ', 'link', 'video', '抖音'),
    ).toBe('抖音导入视频');
    expect(
      extractDirectVideoTitleFromUrl('https://cdn.example.com/clips/%E5%A4%8F%E6%97%A5%E7%A9%BF%E6%90%AD.mp4?v=1'),
    ).toBe('夏日穿搭');
    expect(
      extractDirectVideoTitleFromUrl('https://cdn.example.com/abcdef0123456789abcdef0123456789.mp4'),
    ).toBe('链接导入视频');
  });

  it('infers extensions cleanly and protects against path traversal when re-anchoring URIs', () => {
    expect(inferLocalWorkFileExtension('video', 'video/quicktime', 'a.mp4')).toBe('mov');
    expect(inferLocalWorkFileExtension('image', 'image/heic', 'a.heic')).toBe('heic');
    expect(inferLocalWorkFileExtension('image', 'image/png', 'a')).toBe('png');

    const validUri = `file:///var/mobile/Containers/Data/Application/OLD-UUID/Documents/${PERSISTED_LOCAL_WORKS_DIR_NAME}/local_work_1.mp4`;
    expect(extractPersistedLocalWorkFileName(validUri)).toBe('local_work_1.mp4');
    expect(
      reanchorPersistedLocalWorkUri(
        validUri,
        `file:///var/mobile/Containers/Data/Application/NEW-UUID/Documents/${PERSISTED_LOCAL_WORKS_DIR_NAME}/`,
      ),
    ).toBe(
      `file:///var/mobile/Containers/Data/Application/NEW-UUID/Documents/${PERSISTED_LOCAL_WORKS_DIR_NAME}/local_work_1.mp4`,
    );

    expect(
      extractPersistedLocalWorkFileName(
        `file:///var/${PERSISTED_LOCAL_WORKS_DIR_NAME}/../secrets.json`,
      ),
    ).toBeNull();
    expect(
      extractPersistedLocalWorkFileName(
        `file:///var/${PERSISTED_LOCAL_WORKS_DIR_NAME}/%2e%2e%2fsecret.mp4`,
      ),
    ).toBeNull();
  });

  it('isolates mock-only works from live/guest scopes', () => {
    const mockLinkTask = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}m1`,
      mediaType: 'video',
      importSource: 'link',
      title: '测试链接',
      videoUri: 'mock://local-import-douyin.mp4',
      imageUri: 42,
      mockCoverKey: 'kpop',
    });
    const realFileTask = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}r1`,
      mediaType: 'image',
      importSource: 'album',
      title: '真实相册图',
      imageUri: 'file:///Documents/starmiro-local-works/local_work_r1.jpg',
    });

    expect(filterLocalWorksForScope([mockLinkTask, realFileTask], null)).toEqual([]);
    expect(filterLocalWorksForScope([mockLinkTask, realFileTask], 'mock')).toHaveLength(2);
    expect(filterLocalWorksForScope([mockLinkTask, realFileTask], 'guest')).toEqual([
      realFileTask,
    ]);
    expect(filterLocalWorksForScope([mockLinkTask, realFileTask], 'user_99')).toEqual([
      realFileTask,
    ]);
  });

  it('merges local imports with cloud/demo works, preserves order across sync, and adjusts active filter', () => {
    const olderLocal = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}old`,
      mediaType: 'video',
      importSource: 'album',
      title: '较早导入视频',
      videoUri: 'file:///Documents/starmiro-local-works/old.mp4',
      createdAt: 1_700_000_100_000,
    });
    const newerCloud: InfluencerTask = {
      task_id: 'gw_new',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '云端新作',
      created_at: 1_700_000_200, // unix seconds
    };
    const undatedDemo: InfluencerTask = {
      task_id: 'w1',
      kind: 'video',
      status: 'running',
      progress: 45,
      title: '纯欲针织手势舞',
    };

    const merged = mergeWorksWithLocalImports([olderLocal], [newerCloud, undatedDemo]);
    expect(merged.map((t) => t.task_id)).toEqual([
      'gw_new',
      `${LOCAL_WORK_TASK_PREFIX}old`,
      'w1',
    ]);

    const localImg = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}img`,
      mediaType: 'image',
      importSource: 'album',
      title: '相册图片',
      imageUri: 'file:///Documents/starmiro-local-works/img.jpg',
    });

    expect(resolveNextWorksFilterAfterImport('video', [olderLocal])).toBe('video');
    expect(resolveNextWorksFilterAfterImport('video', [localImg])).toBe('all');
    expect(resolveNextWorksFilterAfterImport('character', [localImg])).toBe('character');
    expect(resolveNextWorksFilterAfterImport('character', [olderLocal])).toBe('all');
    expect(resolveNextWorksFilterAfterImport('running', [olderLocal])).toBe('all');
    expect(resolveNextWorksFilterAfterImport('all', [localImg])).toBe('all');
  });

  it('gates cloud task upscales, builds safe local upscale/remake plans, and returns local save labels', () => {
    const localVideo = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}v1`,
      mediaType: 'video',
      importSource: 'link',
      title: '抖音参考视频',
      videoUri: 'file:///Documents/starmiro-local-works/local_work_v1.mov',
      imageUri: 'file:///Documents/starmiro-local-works/local_work_v1-cover.jpg',
      durationSec: 45,
      width: 1080,
      height: 1920,
      bytes: 15_000_000,
      mimeType: 'video/quicktime',
      sourceUrl: 'https://www.douyin.com/video/7400000000000000001',
      sourcePlatform: 'douyin',
    });
    const localImage = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}i1`,
      mediaType: 'image',
      importSource: 'album',
      title: '棚拍造型图',
      imageUri: 'file:///Documents/starmiro-local-works/local_work_i1.png',
      mimeType: 'image/png',
    });

    expect(isUpscalableVideoTask(localVideo, 'live')).toBe(false);
    expect(isUpscalableVideoTask(localVideo, 'mock')).toBe(false);
    expect(isUpscalableImageTask(localImage, 'live')).toBe(false);
    expect(isUpscalableImageTask(localImage, 'mock')).toBe(false);

    expect(isLocalWorkMediaUpscalable(localVideo, 'live')).toBe(true);
    expect(isLocalWorkMediaUpscalable(localImage, 'live')).toBe(true);

    const remakePlan = resolveRemakeFromTaskPlan(localVideo, 'live', 1);
    expect(remakePlan.needsLiveVideoPicker).toBe(false);
    if (!remakePlan.needsLiveVideoPicker) {
      expect(remakePlan.video.sourceKind).toBe('extract');
      expect(remakePlan.video.container).toBe('mov');
      expect(remakePlan.video.uri).toBe(localVideo.video_uri!);
      expect(remakePlan.video.bytes).toBe(15_000_000);
      expect(remakePlan.video.sourcePlatform).toBe('douyin');
    }

    const videoSave = resolveTaskSaveTarget(localVideo, false);
    expect(videoSave?.label).toBe('导入视频');
    const imageSave = resolveTaskSaveTarget(localImage, false);
    expect(imageSave?.label).toBe('导入图片');
  });

  it('omits fallbackCover for local imported videos without cover and supports sibling upscale work pickers', () => {
    const albumVideoNoCover = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}album_nocover`,
      mediaType: 'video',
      importSource: 'album',
      title: '相册纯视频',
      videoUri: 'file:///Documents/starmiro-local-works/album_nocover.mp4',
      durationSec: 12,
      width: 1080,
      height: 1920,
      mimeType: 'video/mp4',
    });
    const albumPlan = resolveRemakeFromTaskPlan(albumVideoNoCover, 'live', 999);
    expect(albumPlan.needsLiveVideoPicker).toBe(false);
    if (!albumPlan.needsLiveVideoPicker) {
      expect(albumPlan.video.cover).toBeUndefined();
      expect(albumPlan.video.sourceKind).toBe('album');
      expect(albumPlan.video.uri).toBe(albumVideoNoCover.video_uri!);
    }

    const localImage = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}local_img`,
      mediaType: 'image',
      importSource: 'album',
      title: '本地照片',
      imageUri: 'file:///Documents/starmiro-local-works/local_img.png',
      mimeType: 'image/png',
    });
    const mockOnlyVideo = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}mock_v`,
      mediaType: 'video',
      importSource: 'link',
      title: '演示视频',
      videoUri: 'mock://local-import-douyin.mp4',
      imageUri: 55,
    });
    const cloudVideo: InfluencerTask = {
      task_id: 'gw_v1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '云端视频',
      video_uri: 'https://cdn.example.com/cloud.mp4',
      duration_sec: 10,
    };
    const cloudImage: InfluencerTask = {
      task_id: 'gw_i1',
      kind: 'character',
      status: 'succeeded',
      progress: 100,
      title: '云端形象',
      image_uri: 'https://cdn.example.com/cloud.png',
    };

    expect(isUpscalableVideoTask(albumVideoNoCover, 'live')).toBe(false);
    expect(isUpscalableImageTask(localImage, 'live')).toBe(false);

    expect(isSelectableUpscaleVideoWork(albumVideoNoCover, 'live')).toBe(true);
    expect(isSelectableUpscaleVideoWork(cloudVideo, 'live')).toBe(true);
    expect(isSelectableUpscaleVideoWork(mockOnlyVideo, 'live')).toBe(false);
    expect(isSelectableUpscaleVideoWork(mockOnlyVideo, 'mock')).toBe(true);
    expect(isSelectableUpscaleVideoWork(localImage, 'live')).toBe(false);

    expect(isSelectableUpscaleImageWork(localImage, 'live')).toBe(true);
    expect(isSelectableUpscaleImageWork(cloudImage, 'live')).toBe(true);
    expect(isSelectableUpscaleImageWork(albumVideoNoCover, 'live')).toBe(false);

    expect(buildUpscaleVideoSourceFromTask(albumVideoNoCover, 'live')).toEqual({
      kind: 'local',
      uri: 'file:///Documents/starmiro-local-works/album_nocover.mp4',
      fileName: '相册纯视频.mp4',
      container: 'mp4',
      durationSec: 12,
      width: 1080,
      height: 1920,
      bytes: undefined,
      mimeType: 'video/mp4',
      cover: undefined,
      isMock: false,
    });
    expect(buildUpscaleVideoSourceFromTask(mockOnlyVideo, 'live')).toBeNull();
    expect(buildUpscaleVideoSourceFromTask(cloudVideo, 'live')).toEqual({
      kind: 'task',
      taskId: 'gw_v1',
      title: '云端视频',
      videoUri: 'https://cdn.example.com/cloud.mp4',
      cover: undefined,
      durationSec: 10,
      isMock: false,
    });

    const staleCoverCloudVideo: InfluencerTask = {
      task_id: 'gw_v_stale',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '历史缓存成片',
      video_uri: 'https://cdn.example.com/cloud-v2.mp4',
      cached_video_uri: 'file:///Caches/starmiro-work-cache/cloud-v2.mp4',
      image_uri: 'https://cdn.example.com/identity.png',
      duration_sec: 12,
    };
    expect(buildUpscaleVideoSourceFromTask(staleCoverCloudVideo, 'live')).toEqual({
      kind: 'task',
      taskId: 'gw_v_stale',
      title: '历史缓存成片',
      videoUri: 'file:///Caches/starmiro-work-cache/cloud-v2.mp4',
      cover: undefined,
      durationSec: 12,
      isMock: false,
    });

    const mockVideoTask: InfluencerTask = {
      task_id: 'mock_v1',
      kind: 'video',
      status: 'succeeded',
      progress: 100,
      title: '演示视频',
      video_uri: 'mock://demo.mp4',
      image_uri: 101,
      duration_sec: 10,
    };
    expect(buildUpscaleVideoSourceFromTask(mockVideoTask, 'mock')).toEqual({
      kind: 'task',
      taskId: 'mock_v1',
      title: '演示视频',
      videoUri: 'mock://demo.mp4',
      cover: 101,
      durationSec: 10,
      isMock: true,
    });

    expect(buildUpscaleImageSourceFromTask(localImage, 'live')).toEqual({
      kind: 'local',
      items: [
        {
          id: `${LOCAL_WORK_TASK_PREFIX}local_img`,
          uri: 'file:///Documents/starmiro-local-works/local_img.png',
          fileName: '本地照片.png',
          bytes: undefined,
          mimeType: 'image/png',
          width: undefined,
          height: undefined,
          isMock: false,
        },
      ],
    });
    expect(buildUpscaleImageSourceFromTask(cloudImage, 'live')).toEqual({
      kind: 'task',
      taskId: 'gw_i1',
      title: '云端形象',
      imageUri: 'https://cdn.example.com/cloud.png',
      isMock: false,
    });
  });

  it('retains valid source_import_id on link-imported tasks and propagates it into remake plans', () => {
    const validImportId = 'rvi_0123456789abcdef0123456789abcdef';
    const withValidImport = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}link_ok`,
      mediaType: 'video',
      importSource: 'link',
      title: '抖音导入参考',
      videoUri: 'file:///Documents/starmiro-local-works/link_ok.mp4',
      sourceUrl: 'https://www.douyin.com/video/1234567890123456789',
      sourcePlatform: 'douyin',
      sourceImportId: validImportId,
      durationSec: 12,
    });
    expect(withValidImport.source_import_id).toBe(validImportId);

    const remakePlan = resolveRemakeFromTaskPlan(withValidImport, 'live', 999);
    expect(remakePlan.needsLiveVideoPicker).toBe(false);
    if (!remakePlan.needsLiveVideoPicker) {
      expect(remakePlan.video.sourceImportId).toBe(validImportId);
    }

    const withInvalidImport = buildLocalImportedWorkTask({
      taskId: `${LOCAL_WORK_TASK_PREFIX}link_bad`,
      mediaType: 'video',
      importSource: 'link',
      title: '无效归因ID',
      videoUri: 'file:///Documents/starmiro-local-works/link_bad.mp4',
      sourceImportId: 'invalid_import_id',
      durationSec: 12,
    });
    expect(withInvalidImport.source_import_id).toBeUndefined();
    const invalidPlan = resolveRemakeFromTaskPlan(withInvalidImport, 'live', 999);
    expect(invalidPlan.needsLiveVideoPicker).toBe(false);
    if (!invalidPlan.needsLiveVideoPicker) {
      expect(invalidPlan.video.sourceImportId).toBeUndefined();
    }
  });
});
