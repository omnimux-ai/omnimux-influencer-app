import {
  getEditionCapabilitiesFor,
  type AppEdition,
  type AppLocale,
} from './app-edition';

export type { AppLocale };

export type LocalePreference = 'system' | AppLocale;

export const LOCALE_PREFERENCE_STORAGE_KEY = 'starmiro_locale_pref_v1';

export const LOCALE_OPTION_ORDER: readonly LocalePreference[] = ['system', 'en', 'zh-CN'];

export function isValidAppLocale(value: unknown): value is AppLocale {
  return value === 'en' || value === 'zh-CN';
}

export function isValidLocalePreference(value: unknown): value is LocalePreference {
  return value === 'system' || isValidAppLocale(value);
}

/**
 * Maps a BCP-47 device locale tag (e.g. `en-US`, `zh-Hans-CN`, `zh_TW`) to a supported `AppLocale`.
 */
export function normalizeSystemLocale(rawTag: string | null | undefined): AppLocale | null {
  if (typeof rawTag !== 'string') return null;
  const normalized = rawTag.trim().replace(/_/g, '-').toLowerCase();
  if (!normalized) return null;
  if (normalized === 'zh' || normalized.startsWith('zh-')) {
    return 'zh-CN';
  }
  if (normalized === 'en' || normalized.startsWith('en-')) {
    return 'en';
  }
  return null;
}

/**
 * Resolves the effective runtime locale for an edition:
 * - Single-locale editions (e.g. `cn`) always return `defaultLocale`.
 * - Multi-locale editions (e.g. `global`) honor explicit preference, then matched device locale, then `defaultLocale`.
 */
export function resolveEffectiveLocale(params: {
  edition: AppEdition;
  preference: LocalePreference;
  systemLocaleTag?: string | null;
}): AppLocale {
  const caps = getEditionCapabilitiesFor(params.edition);
  if (caps.supportedLocales.length <= 1) {
    return caps.defaultLocale;
  }
  if (params.preference !== 'system' && caps.supportedLocales.includes(params.preference)) {
    return params.preference;
  }
  const detected = normalizeSystemLocale(params.systemLocaleTag);
  if (detected && caps.supportedLocales.includes(detected)) {
    return detected;
  }
  return caps.defaultLocale;
}

/**
 * Parses persisted device-local locale preference JSON safely, falling back to `'system'`.
 */
export function parseStoredLocalePreference(raw: string | null | undefined): LocalePreference {
  if (typeof raw !== 'string' || !raw.trim()) {
    return 'system';
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      isValidLocalePreference((parsed as { preference?: unknown }).preference)
    ) {
      return (parsed as { preference: LocalePreference }).preference;
    }
    return 'system';
  } catch {
    return 'system';
  }
}

export function extractTemplatePlaceholders(template: string): string[] {
  const found = new Set<string>();
  const matches = template.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
  for (const match of matches) {
    if (match[1]) {
      found.add(match[1]);
    }
  }
  return Array.from(found).sort();
}

export function interpolateTemplate(
  template: string,
  params?: Readonly<Record<string, string | number>>,
): string {
  if (!params) return template;
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (raw, key: string) => {
    const value = params[key];
    return value === undefined || value === null ? raw : String(value);
  });
}
