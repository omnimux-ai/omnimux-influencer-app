import { NativeModules, Platform } from 'react-native';
import { getAppEdition } from '@/config/env';
import type { AppLocale } from '@/domain/influencer/app-edition';
import { interpolateTemplate, type LocalePreference } from '@/domain/influencer/locale';
import { useLocaleStore } from '@/stores/locale-store';
import { EN_MESSAGES } from './en';
import { ZH_CN_MESSAGES, type MessageKey } from './zh-CN';

export type { MessageKey, LocalePreference, AppLocale };
export { EN_MESSAGES, ZH_CN_MESSAGES };

const CATALOGS: Readonly<Record<AppLocale, Readonly<Record<MessageKey, string>>>> = {
  'zh-CN': ZH_CN_MESSAGES,
  en: EN_MESSAGES,
};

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

export function translate(
  locale: AppLocale,
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  const catalog = CATALOGS[locale] ?? CATALOGS['zh-CN'];
  const template = catalog[key] ?? ZH_CN_MESSAGES[key];
  return interpolateTemplate(template, params);
}

export function getActiveLocale(): AppLocale {
  return useLocaleStore.getState().locale;
}

export function useLocale(): AppLocale {
  return useLocaleStore((s) => s.locale);
}

export function useT() {
  const locale = useLocaleStore((s) => s.locale);
  return (key: MessageKey, params?: Readonly<Record<string, string | number>>): string =>
    translate(locale, key, params);
}
