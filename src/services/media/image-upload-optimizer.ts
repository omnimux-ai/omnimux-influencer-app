import { File } from 'expo-file-system';
import {
  ImageManipulator,
  SaveFormat,
  type ImageManipulatorContext,
  type ImageRef,
} from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { planImageUploadOptimization } from '@/domain/influencer/image-upload-policy';

export interface OptimizeImageForUploadInput {
  uri: string;
  bytes?: number;
  mimeType?: string;
  width?: number;
  height?: number;
  exempt?: boolean;
}

export interface OptimizeImageForUploadResult {
  uri: string;
  bytes?: number;
  mimeType: string;
  width?: number;
  height?: number;
  optimized: boolean;
}

function normalizeFileUri(rawUri: string): string {
  const trimmed = rawUri.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('file://')) return trimmed;
  if (trimmed.startsWith('/')) return `file://${trimmed}`;
  return trimmed;
}

function readLocalFileSize(uri: string): number {
  try {
    const info = new File(uri).info();
    if (info.exists && typeof info.size === 'number' && info.size > 0) {
      return Math.round(info.size);
    }
  } catch {
    // Ignore file info errors and fall back cleanly.
  }
  return 0;
}

function safeDeleteLocalFile(uri: string | null | undefined, keepUri: string): void {
  if (!uri || uri === keepUri || !uri.startsWith('file://')) return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best-effort temp cleanup.
  }
}

/**
 * Downscales and re-encodes oversized non-upscale local `file://` images to JPEG
 * prior to validation and upload, falling back safely to the original asset on Web,
 * exempt upscale paths, errors, or size regressions.
 */
export async function optimizeLocalImageForUpload(
  input: OptimizeImageForUploadInput,
): Promise<OptimizeImageForUploadResult> {
  const baseMime = input.mimeType?.trim() || 'image/jpeg';
  const fallback: OptimizeImageForUploadResult = {
    uri: input.uri,
    ...(input.bytes && input.bytes > 0 ? { bytes: Math.round(input.bytes) } : {}),
    mimeType: baseMime,
    ...(input.width && input.width > 0 ? { width: Math.round(input.width) } : {}),
    ...(input.height && input.height > 0 ? { height: Math.round(input.height) } : {}),
    optimized: false,
  };

  if (Platform.OS === 'web' || !input.uri.trim().toLowerCase().startsWith('file://')) {
    return fallback;
  }

  const originalBytes =
    input.bytes && input.bytes > 0 ? Math.round(input.bytes) : readLocalFileSize(input.uri);
  const plan = planImageUploadOptimization({
    width: input.width,
    height: input.height,
    bytes: originalBytes > 0 ? originalBytes : undefined,
    mimeType: baseMime,
    exempt: input.exempt,
  });
  if (!plan.shouldOptimize) {
    return originalBytes > 0 && !fallback.bytes ? { ...fallback, bytes: originalBytes } : fallback;
  }

  let context: ImageManipulatorContext | null = null;
  let rendered: ImageRef | null = null;
  let firstTempUri: string | null = null;
  let secondTempUri: string | null = null;
  let committedUri: string | null = null;

  try {
    context = ImageManipulator.manipulate(input.uri);
    if (plan.targetWidth !== undefined && plan.targetHeight !== undefined) {
      context.resize({ width: plan.targetWidth, height: plan.targetHeight });
    }
    rendered = await context.renderAsync();

    const firstSaved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: plan.primaryQuality,
    });
    if (!firstSaved?.uri) {
      return fallback;
    }

    firstTempUri = normalizeFileUri(firstSaved.uri);
    let bestUri = firstTempUri;
    let bestBytes = readLocalFileSize(firstTempUri);
    let bestWidth = firstSaved.width || plan.targetWidth || input.width;
    let bestHeight = firstSaved.height || plan.targetHeight || input.height;

    if (bestBytes > plan.targetMaxBytes) {
      const retrySaved = await rendered.saveAsync({
        format: SaveFormat.JPEG,
        compress: plan.retryQuality,
      });
      if (retrySaved?.uri) {
        secondTempUri = normalizeFileUri(retrySaved.uri);
        const retryBytes = readLocalFileSize(secondTempUri);
        if (retryBytes > 0 && (bestBytes <= 0 || retryBytes < bestBytes)) {
          safeDeleteLocalFile(firstTempUri, secondTempUri);
          firstTempUri = null;
          bestUri = secondTempUri;
          bestBytes = retryBytes;
          bestWidth = retrySaved.width || bestWidth;
          bestHeight = retrySaved.height || bestHeight;
        } else {
          safeDeleteLocalFile(secondTempUri, bestUri);
          secondTempUri = null;
        }
      }
    }

    const resized = plan.targetWidth !== undefined && plan.targetHeight !== undefined;
    if (!resized && originalBytes > 0 && bestBytes > 0 && bestBytes >= originalBytes) {
      safeDeleteLocalFile(bestUri, input.uri);
      return fallback;
    }

    if (bestBytes <= 0) {
      safeDeleteLocalFile(bestUri, input.uri);
      return fallback;
    }

    committedUri = bestUri;
    return {
      uri: bestUri,
      bytes: bestBytes,
      mimeType: 'image/jpeg',
      ...(bestWidth && bestWidth > 0 ? { width: Math.round(bestWidth) } : {}),
      ...(bestHeight && bestHeight > 0 ? { height: Math.round(bestHeight) } : {}),
      optimized: true,
    };
  } catch {
    safeDeleteLocalFile(firstTempUri, input.uri);
    safeDeleteLocalFile(secondTempUri, input.uri);
    return fallback;
  } finally {
    if (!committedUri) {
      safeDeleteLocalFile(firstTempUri, input.uri);
      safeDeleteLocalFile(secondTempUri, input.uri);
    }
    try {
      rendered?.release?.();
    } catch {
      // Ignore native release error after save.
    }
    try {
      context?.release?.();
    } catch {
      // Ignore native release error after render.
    }
  }
}
