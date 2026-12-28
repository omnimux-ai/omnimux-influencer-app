export type AppLocale = 'zh-CN' | 'en';

export type LocalePreference = 'system' | AppLocale;

export const DEFAULT_LOCALE_PREFERENCE: LocalePreference = 'system';

export const FALLBACK_LOCALE: AppLocale = 'zh-CN';

export const LOCALE_STORAGE_KEY = 'starmiro_locale_pref_v1';

export type TranslationParams = Readonly<Record<string, string | number>>;
