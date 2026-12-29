import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export type WeChatAuthResult =
  | {
      status: 'authorized';
      code: string;
      state: string;
    }
  | {
      status: 'cancelled';
    }
  | {
      status: 'denied';
    };

interface NativeStarmiroWeChatAuth {
  isSdkLinked(): boolean;
  canAuthorize(appId: string, universalLink: string): Promise<boolean>;
  cancelPendingAuth(): Promise<void>;
  authorize(appId: string, universalLink: string, state: string): Promise<WeChatAuthResult>;
}

function getNativeModule(): NativeStarmiroWeChatAuth | null {
  if (Platform.OS !== 'ios') {
    return null;
  }
  try {
    return requireOptionalNativeModule<NativeStarmiroWeChatAuth>('StarmiroWeChatAuth');
  } catch {
    return null;
  }
}

export const StarmiroWeChatAuth = {
  isSdkLinked(): boolean {
    const mod = getNativeModule();
    if (!mod) return false;
    try {
      return Boolean(mod.isSdkLinked());
    } catch {
      return false;
    }
  },

  async isNativeAvailable(appId: string | null | undefined, universalLink: string): Promise<boolean> {
    if (!appId || !appId.trim()) return false;
    const mod = getNativeModule();
    if (!mod) return false;
    try {
      if (!mod.isSdkLinked()) return false;
      return Boolean(await mod.canAuthorize(appId.trim(), universalLink));
    } catch {
      return false;
    }
  },

  async cancelPendingAuth(): Promise<void> {
    const mod = getNativeModule();
    if (!mod) return;
    try {
      await mod.cancelPendingAuth();
    } catch {
      // Best-effort native continuation cleanup.
    }
  },

  async authorize(params: {
    appId: string;
    universalLink: string;
    state: string;
  }): Promise<WeChatAuthResult> {
    if (Platform.OS !== 'ios') {
      throw new Error('WeChat native login is unsupported on this platform');
    }
    const mod = getNativeModule();
    if (!mod || !mod.isSdkLinked()) {
      throw new Error('WeChat OpenSDK is not linked in this build');
    }
    return mod.authorize(params.appId, params.universalLink, params.state);
  },
};
