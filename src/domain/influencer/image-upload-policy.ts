import { ALLOWED_IMAGE_MIME_TYPES } from './media-validation';

export const IMAGE_UPLOAD_MAX_EDGE_PX = 2048;
export const IMAGE_UPLOAD_TRIGGER_BYTES = 1_500_000;
export const IMAGE_UPLOAD_TARGET_MAX_BYTES = 4_800_000;
export const IMAGE_UPLOAD_MIN_DIM_PX = 300;
export const IMAGE_UPLOAD_PRIMARY_QUALITY = 0.85;
export const IMAGE_UPLOAD_RETRY_QUALITY = 0.75;

const OPTIMIZABLE_IMAGE_MIMES = new Set([
  ...ALLOWED_IMAGE_MIME_TYPES,
  'image/heic',
  'image/heif',
]);

export interface ImageUploadOptimizationInput {
  width?: number;
  height?: number;
  bytes?: number;
  mimeType?: string;
  exempt?: boolean;
}

export type ImageUploadOptimizationPlan =
  | {
      shouldOptimize: false;
      reason: 'exempt' | 'unsupported_mime' | 'within_limits';
    }
  | {
      shouldOptimize: true;
      reason: 'oversized_dimensions' | 'oversized_bytes';
      targetWidth?: number;
      targetHeight?: number;
      primaryQuality: number;
      retryQuality: number;
      targetMaxBytes: number;
    };

function normalizeMime(raw?: string): string {
  const stripped = (raw ?? '').split(';')[0].trim().toLowerCase();
  if (stripped === 'image/jpg') return 'image/jpeg';
  return stripped;
}

/**
 * Decides whether a non-upscale local image should be resized/re-encoded to JPEG
 * before validation and upload while respecting the 300px minimum edge floor.
 */
export function planImageUploadOptimization(
  input: ImageUploadOptimizationInput,
): ImageUploadOptimizationPlan {
  if (input.exempt === true) {
    return { shouldOptimize: false, reason: 'exempt' };
  }

  const mime = normalizeMime(input.mimeType);
  if (mime && !OPTIMIZABLE_IMAGE_MIMES.has(mime)) {
    return { shouldOptimize: false, reason: 'unsupported_mime' };
  }

  const hasDims =
    typeof input.width === 'number' &&
    Number.isFinite(input.width) &&
    input.width > 0 &&
    typeof input.height === 'number' &&
    Number.isFinite(input.height) &&
    input.height > 0;
  const w = hasDims ? Math.round(input.width!) : 0;
  const h = hasDims ? Math.round(input.height!) : 0;
  const maxEdge = Math.max(w, h);
  const minEdge = Math.min(w, h);

  let targetWidth: number | undefined;
  let targetHeight: number | undefined;
  if (hasDims && maxEdge > IMAGE_UPLOAD_MAX_EDGE_PX) {
    const rawScale = IMAGE_UPLOAD_MAX_EDGE_PX / maxEdge;
    const minAllowedScale = minEdge >= IMAGE_UPLOAD_MIN_DIM_PX ? IMAGE_UPLOAD_MIN_DIM_PX / minEdge : 1;
    const effectiveScale = Math.min(1, Math.max(rawScale, minAllowedScale));
    if (effectiveScale < 0.999) {
      targetWidth = Math.max(IMAGE_UPLOAD_MIN_DIM_PX, Math.round(w * effectiveScale));
      targetHeight = Math.max(IMAGE_UPLOAD_MIN_DIM_PX, Math.round(h * effectiveScale));
    }
  }

  const hasBytes =
    typeof input.bytes === 'number' && Number.isFinite(input.bytes) && input.bytes > 0;
  const needsBytesCompression = hasBytes && input.bytes! > IMAGE_UPLOAD_TRIGGER_BYTES;

  if (targetWidth !== undefined && targetHeight !== undefined) {
    return {
      shouldOptimize: true,
      reason: 'oversized_dimensions',
      targetWidth,
      targetHeight,
      primaryQuality: IMAGE_UPLOAD_PRIMARY_QUALITY,
      retryQuality: IMAGE_UPLOAD_RETRY_QUALITY,
      targetMaxBytes: IMAGE_UPLOAD_TARGET_MAX_BYTES,
    };
  }

  if (needsBytesCompression) {
    return {
      shouldOptimize: true,
      reason: 'oversized_bytes',
      primaryQuality: IMAGE_UPLOAD_PRIMARY_QUALITY,
      retryQuality: IMAGE_UPLOAD_RETRY_QUALITY,
      targetMaxBytes: IMAGE_UPLOAD_TARGET_MAX_BYTES,
    };
  }

  return { shouldOptimize: false, reason: 'within_limits' };
}
