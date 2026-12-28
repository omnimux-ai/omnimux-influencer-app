import {
  DEFAULT_LOCALE_PREFERENCE,
  FALLBACK_LOCALE,
  type AppLocale,
  type LocalePreference,
} from './types';

export function isAppLocale(value: unknown): value is AppLocale {
  return value === 'zh-CN' || value === 'en';
}

export function isLocalePreference(value: unknown): value is LocalePreference {
  return value === 'system' || isAppLocale(value);
}

/**
 * Normalizes a BCP-47 or POSIX locale tag into a supported AppLocale.
 * Any Chinese tag resolves to `zh-CN`; other non-empty tags resolve to `en`;
 * empty/missing values fall back to `zh-CN`.
 */
export function normalizeSystemLocale(raw?: string | null): AppLocale {
  if (typeof raw !== 'string') return FALLBACK_LOCALE;
  const normalized = raw.trim().replace(/_/g, '-').toLowerCase();
  if (!normalized) return FALLBACK_LOCALE;
  if (normalized === 'zh' || normalized.startsWith('zh-')) {
    return 'zh-CN';
  }
  return 'en';
}

export function resolveEffectiveLocale(
  preference: LocalePreference,
  systemLocale: AppLocale,
): AppLocale {
  if (preference === 'zh-CN' || preference === 'en') {
    return preference;
  }
  return systemLocale;
}

export function parseStoredLocalePreference(raw?: string | null): LocalePreference {
  if (!raw) return DEFAULT_LOCALE_PREFERENCE;
  try {
    const parsed = JSON.parse(raw) as { preference?: unknown } | string;
    if (typeof parsed === 'string') {
      return isLocalePreference(parsed) ? parsed : DEFAULT_LOCALE_PREFERENCE;
    }
    if (parsed && typeof parsed === 'object' && isLocalePreference(parsed.preference)) {
      return parsed.preference;
    }
    return DEFAULT_LOCALE_PREFERENCE;
  } catch {
    const trimmed = raw.trim();
    return isLocalePreference(trimmed) ? trimmed : DEFAULT_LOCALE_PREFERENCE;
  }
}

export function formatAcceptLanguageHeader(locale: AppLocale): string {
  return locale === 'en' ? 'en-US,en;q=0.9' : 'zh-CN,zh;q=0.9';
}

export function formatHtmlLang(locale: AppLocale): string {
  return locale === 'en' ? 'en' : 'zh-CN';
}
