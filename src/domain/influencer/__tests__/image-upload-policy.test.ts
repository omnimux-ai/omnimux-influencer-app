import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import {
  IMAGE_UPLOAD_MAX_EDGE_PX,
  IMAGE_UPLOAD_MIN_DIM_PX,
  IMAGE_UPLOAD_PRIMARY_QUALITY,
  IMAGE_UPLOAD_RETRY_QUALITY,
  IMAGE_UPLOAD_TARGET_MAX_BYTES,
  IMAGE_UPLOAD_TRIGGER_BYTES,
  planImageUploadOptimization,
} from '../image-upload-policy';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const readRepoText = (relPath: string) =>
  (globalThis as unknown as { Bun: BunRuntime }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('image upload optimization policy', () => {
  it('always skips optimization when exempt is true (upscale protection)', () => {
    expect(
      planImageUploadOptimization({
        width: 4032,
        height: 3024,
        bytes: 8_000_000,
        mimeType: 'image/png',
        exempt: true,
      }),
    ).toEqual({ shouldOptimize: false, reason: 'exempt' });
  });

  it('downscales images exceeding 2048px while preserving aspect ratio and >=300px floor', () => {
    const plan = planImageUploadOptimization({
      width: 4032,
      height: 3024,
      bytes: 2_400_000,
      mimeType: 'image/jpeg',
    });
    expect(plan.shouldOptimize).toBe(true);
    if (plan.shouldOptimize) {
      expect(plan.reason).toBe('oversized_dimensions');
      expect(plan.targetWidth).toBe(IMAGE_UPLOAD_MAX_EDGE_PX);
      expect(plan.targetHeight).toBe(1536);
      expect(plan.primaryQuality).toBe(IMAGE_UPLOAD_PRIMARY_QUALITY);
      expect(plan.retryQuality).toBe(IMAGE_UPLOAD_RETRY_QUALITY);
      expect(plan.targetMaxBytes).toBe(IMAGE_UPLOAD_TARGET_MAX_BYTES);
    }

    const tallNarrow = planImageUploadOptimization({
      width: 400,
      height: 3200,
      bytes: 2_000_000,
      mimeType: 'image/png',
    });
    expect(tallNarrow.shouldOptimize).toBe(true);
    if (tallNarrow.shouldOptimize) {
      expect(tallNarrow.targetWidth).toBeGreaterThanOrEqual(IMAGE_UPLOAD_MIN_DIM_PX);
      expect(tallNarrow.targetHeight).toBeGreaterThanOrEqual(IMAGE_UPLOAD_MIN_DIM_PX);
    }
  });

  it('re-encodes images larger than 1.5 MB even when dimensions are already <=2048px', () => {
    const plan = planImageUploadOptimization({
      width: 1200,
      height: 1600,
      bytes: IMAGE_UPLOAD_TRIGGER_BYTES + 1,
      mimeType: 'image/png',
    });
    expect(plan).toEqual({
      shouldOptimize: true,
      reason: 'oversized_bytes',
      primaryQuality: IMAGE_UPLOAD_PRIMARY_QUALITY,
      retryQuality: IMAGE_UPLOAD_RETRY_QUALITY,
      targetMaxBytes: IMAGE_UPLOAD_TARGET_MAX_BYTES,
    });
  });

  it('skips compact images and unsupported mime types', () => {
    expect(
      planImageUploadOptimization({
        width: 1080,
        height: 1920,
        bytes: 800_000,
        mimeType: 'image/jpeg',
      }),
    ).toEqual({ shouldOptimize: false, reason: 'within_limits' });

    expect(
      planImageUploadOptimization({
        width: 3000,
        height: 3000,
        bytes: 5_000_000,
        mimeType: 'image/gif',
      }),
    ).toEqual({ shouldOptimize: false, reason: 'unsupported_mime' });
  });

  it('keeps upscale image paths strictly exempt and wires disk-streaming upload & passthrough pickers', async () => {
    const [
      upscaleImgSrc,
      upscaleVidSrc,
      styleSheetSrc,
      mediaSlotSrc,
      mediaProbeSrc,
      mediaUploadSrc,
      storeSrc,
    ] = await Promise.all([
      readRepoText('app/upscale-image.tsx'),
      readRepoText('app/upscale-video.tsx'),
      readRepoText('src/components/remake/StyleReferenceSheet.tsx'),
      readRepoText('src/components/ui/MediaSlotPreview.tsx'),
      readRepoText('src/services/api/media-probe.ts'),
      readRepoText('src/services/api/media-upload.ts'),
      readModuleOrSplitSource('src/stores/workbench-store.ts'),
    ]);

    expect(upscaleImgSrc).not.toContain('optimizeLocalImageForUpload');
    expect(upscaleImgSrc).toContain('Promise.all(');
    const upscaleFnStart = storeSrc.indexOf('async function uploadUpscaleLocalImageToGateway');
    const upscaleFnEnd = storeSrc.indexOf('function resolveLocalRefVideoCacheKey', upscaleFnStart);
    const upscaleFnBody = storeSrc.slice(
      upscaleFnStart,
      upscaleFnEnd > upscaleFnStart ? upscaleFnEnd : upscaleFnStart + 2500,
    );
    expect(upscaleFnBody).not.toContain('optimizeLocalImageForUpload');

    expect(upscaleVidSrc).toContain('VideoExportPreset.Passthrough');
    expect(upscaleVidSrc).toContain('UIImagePickerPreferredAssetRepresentationMode.Current');
    expect(styleSheetSrc).toContain('VideoExportPreset.Passthrough');
    expect(styleSheetSrc).toContain('UIImagePickerPreferredAssetRepresentationMode.Compatible');

    expect(mediaSlotSrc).toContain('cacheKey={effectiveThumbKey}');
    expect(mediaSlotSrc).toContain('scope={props.scope}');

    expect(mediaProbeSrc).toContain("if (mimeType.startsWith('video/'))");
    expect(mediaUploadSrc).toContain('createUploadTask');
    expect(mediaUploadSrc).toContain('UploadType.BINARY_CONTENT');
    expect(mediaUploadSrc).toContain('FileMode.ReadOnly');
    expect(mediaUploadSrc).toContain('readBytes(12)');
    expect(mediaUploadSrc).toContain('task.release()');
  });
});
