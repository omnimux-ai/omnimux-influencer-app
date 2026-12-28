import { useCallback } from 'react';
import { NativeModules, Platform } from 'react-native';
import { getAppEdition } from '@/config/env';
import type { AppLocale } from '@/domain/influencer/app-edition';
import type { LocalePreference } from '@/domain/influencer/locale';
import { useLocaleStore } from '@/stores/locale-store';
import { EN_MESSAGES } from './en';
import { translate } from './translate';
import { ZH_CN_MESSAGES, type MessageKey } from './zh-CN';

export type { MessageKey, LocalePreference, AppLocale };
export { EN_MESSAGES, ZH_CN_MESSAGES, translate };

export function detectDeviceLocaleTag(): string | null {
  try {
    if (Platform.OS === 'ios') {
      const settings = (
        NativeModules as {
          SettingsManager?: {
            settings?: { AppleLocale?: string; AppleLanguages?: string[] };
          };
        }
      ).SettingsManager?.settings;
      const appleLocale = settings?.AppleLocale ?? settings?.AppleLanguages?.[0];
      if (typeof appleLocale === 'string' && appleLocale.trim()) {
        return appleLocale;
      }
    } else if (Platform.OS === 'android') {
      const localeId = (
        NativeModules as {
          I18nManager?: { localeIdentifier?: string };
        }
      ).I18nManager?.localeIdentifier;
      if (typeof localeId === 'string' && localeId.trim()) {
        return localeId;
      }
    }
  } catch {
    // Fall through to Intl detection.
  }

  try {
    const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
    if (typeof intlLocale === 'string' && intlLocale.trim()) {
      return intlLocale;
    }
  } catch {
    // Ignore unsupported Intl runtime.
  }

  return getAppEdition() === 'global' ? 'en-US' : 'zh-CN';
}

export function getActiveLocale(): AppLocale {
  return useLocaleStore.getState().locale;
}

export function useLocale(): AppLocale {
  return useLocaleStore((s) => s.locale);
}

export function useT() {
  const locale = useLocaleStore((s) => s.locale);
  return useCallback(
    (key: MessageKey, params?: Readonly<Record<string, string | number>>): string =>
      translate(locale, key, params),
    [locale],
  );
}
