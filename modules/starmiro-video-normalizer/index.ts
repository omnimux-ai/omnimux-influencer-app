import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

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

export interface VideoNormalizationProgressEvent {
  uri: string;
  phase: 'inspect' | 'pass1' | 'pass2';
  progress: number;
}

export interface NetworkCostStatus {
  isExpensive: boolean;
  isConstrained: boolean;
  isWifi: boolean;
  isSatisfied: boolean;
}

interface NativeEventSubscription {
  remove(): void;
}

interface NativeStarmiroVideoNormalizer {
  isAvailable(): boolean;
  getNetworkCostStatus?: () => NetworkCostStatus;
  inspectVideo(localUri: string): Promise<VideoContainerInspection>;
  normalizeVideo(localUri: string, force: boolean): Promise<VideoNormalizationResult>;
  cancelNormalization?: (localUri: string | null) => Promise<boolean>;
  addListener?: (
    eventName: 'onNormalizationProgress',
    listener: (event: VideoNormalizationProgressEvent) => void,
  ) => NativeEventSubscription;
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

  getNetworkCostStatus(): NetworkCostStatus | null {
    const mod = getNativeModule();
    if (!mod || typeof mod.getNetworkCostStatus !== 'function') return null;
    try {
      const status = mod.getNetworkCostStatus();
      if (!status || typeof status !== 'object') return null;
      return {
        isExpensive: Boolean(status.isExpensive),
        isConstrained: Boolean(status.isConstrained),
        isWifi: Boolean(status.isWifi),
        isSatisfied: Boolean(status.isSatisfied),
      };
    } catch {
      return null;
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
      throw new Error('当前环境不支持原生视频归一化');
    }
    return mod.normalizeVideo(localUri, Boolean(opts?.force));
  },

  async cancelNormalization(localUri?: string): Promise<boolean> {
    const mod = getNativeModule();
    if (!mod || typeof mod.cancelNormalization !== 'function') return false;
    try {
      return Boolean(await mod.cancelNormalization(localUri ?? null));
    } catch {
      return false;
    }
  },

  addNormalizationProgressListener(
    listener: (event: VideoNormalizationProgressEvent) => void,
  ): NativeEventSubscription {
    const mod = getNativeModule();
    if (!mod || typeof mod.addListener !== 'function') {
      return { remove: () => undefined };
    }
    try {
      return mod.addListener('onNormalizationProgress', listener);
    } catch {
      return { remove: () => undefined };
    }
  },
};
