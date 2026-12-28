import { NativeModules, Platform } from 'react-native';
import { normalizeSystemLocale, type AppLocale } from '@/domain/i18n';

function readIntlLocale(): string | null {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().locale;
    return typeof resolved === 'string' && resolved.trim() ? resolved.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Reads the best-effort host OS/browser locale tag without requiring native extra dependencies.
 */
export function detectSystemLocaleTag(): string | null {
  try {
    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined') {
        const preferred =
          Array.isArray(navigator.languages) && navigator.languages.length > 0
            ? navigator.languages[0]
            : navigator.language;
        if (typeof preferred === 'string' && preferred.trim()) {
          return preferred.trim();
        }
      }
      return readIntlLocale();
    }

    if (Platform.OS === 'ios') {
      const settings = NativeModules?.SettingsManager?.settings as
        | { AppleLanguages?: unknown; AppleLocale?: unknown }
        | undefined;
      const appleLanguages = Array.isArray(settings?.AppleLanguages)
        ? settings.AppleLanguages
        : [];
      if (typeof appleLanguages[0] === 'string' && appleLanguages[0].trim()) {
        return appleLanguages[0].trim();
      }
      if (typeof settings?.AppleLocale === 'string' && settings.AppleLocale.trim()) {
        return settings.AppleLocale.trim();
      }
      return readIntlLocale();
    }

    if (Platform.OS === 'android') {
      const id = (
        NativeModules?.I18nManager as { localeIdentifier?: unknown } | undefined
      )?.localeIdentifier;
      if (typeof id === 'string' && id.trim()) {
        return id.trim();
      }
      return readIntlLocale();
    }
  } catch {
    // Fall through to Intl detection.
  }
  return readIntlLocale();
}

export function detectSystemLocale(): AppLocale {
  return normalizeSystemLocale(detectSystemLocaleTag());
}
