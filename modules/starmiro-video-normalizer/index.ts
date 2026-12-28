import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import { getActiveLocale, translate } from '@/domain/i18n';

export interface VideoContainerInspection {
  compliant: boolean;
  needsNormalization: boolean;
  reason: string;
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  sizeBytes: number;
}

export interface VideoNormalizationResult {
  normalized: boolean;
  mode?: 'passthrough' | 'transcode';
  uri: string;
  fileName?: string;
  mimeType: string;
  bytes: number;
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  reason: string;
}

interface NativeStarmiroVideoNormalizer {
  isAvailable(): boolean;
  inspectVideo(localUri: string): Promise<VideoContainerInspection>;
  normalizeVideo(localUri: string, force: boolean): Promise<VideoNormalizationResult>;
}

function getNativeModule(): NativeStarmiroVideoNormalizer | null {
  if (Platform.OS !== 'ios') {
    return null;
  }
  try {
    return requireOptionalNativeModule<NativeStarmiroVideoNormalizer>('StarmiroVideoNormalizer');
  } catch {
    return null;
  }
}

export const StarmiroVideoNormalizer = {
  isNativeAvailable(): boolean {
    const mod = getNativeModule();
    if (!mod) return false;
    try {
      return Boolean(mod.isAvailable());
    } catch {
      return false;
    }
  },

  async inspectVideo(localUri: string): Promise<VideoContainerInspection | null> {
    const mod = getNativeModule();
    if (!mod) return null;
    return mod.inspectVideo(localUri);
  },

  async normalizeVideo(
    localUri: string,
    opts?: { force?: boolean },
  ): Promise<VideoNormalizationResult> {
    const mod = getNativeModule();
    if (!mod) {
      throw new Error(translate('error.videoNormalizerUnavailable', undefined, getActiveLocale()));
    }
    return mod.normalizeVideo(localUri, Boolean(opts?.force));
  },
};
