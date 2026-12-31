import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export type AppleAuthSignInResult =
  | {
      status: 'authorized';
      identityToken: string;
      authorizationCode?: string;
      user?: string;
      fullName?: string;
    }
  | {
      status: 'cancelled';
    };

interface NativeStarmiroAppleAuth {
  isAvailable(): boolean;
  signIn(nonceHash: string): Promise<AppleAuthSignInResult>;
}

function getNativeModule(): NativeStarmiroAppleAuth | null {
  if (Platform.OS !== 'ios') {
    return null;
  }
  try {
    return requireOptionalNativeModule<NativeStarmiroAppleAuth>('StarmiroAppleAuth');
  } catch {
    return null;
  }
}

export const StarmiroAppleAuth = {
  isNativeAvailable(): boolean {
    const mod = getNativeModule();
    if (!mod) return false;
    try {
      return Boolean(mod.isAvailable());
    } catch {
      return false;
    }
  },

  async signIn(nonceHash: string): Promise<AppleAuthSignInResult> {
    const mod = getNativeModule();
    if (!mod) {
      throw new Error('当前预览环境暂不支持原生 Apple 登录，请使用验证码或网页授权登录');
    }
    return mod.signIn(nonceHash);
  },
};
