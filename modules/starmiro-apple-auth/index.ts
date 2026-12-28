import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import { getActiveLocale, translate } from '@/domain/i18n';

export type AppleAuthSignInResult =
  | {
      status: 'authorized';
      identityToken: string;
      authorizationCode?: string;
      user?: string;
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
      throw new Error(translate('error.appleAuthUnavailable', undefined, getActiveLocale()));
    }
    return mod.signIn(nonceHash);
  },
};
