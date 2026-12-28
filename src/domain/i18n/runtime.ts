import { FALLBACK_LOCALE, type AppLocale } from './types';

let activeLocale: AppLocale = FALLBACK_LOCALE;

export function getActiveLocale(): AppLocale {
  return activeLocale;
}

export function setActiveLocale(locale: AppLocale): void {
  activeLocale = locale;
}

export function resolveLocale(locale?: AppLocale): AppLocale {
  return locale ?? activeLocale;
}
