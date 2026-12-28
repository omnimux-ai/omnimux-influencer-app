import { useCallback } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';
import {
  DEFAULT_LOCALE_PREFERENCE,
  formatHtmlLang,
  pickLocalized,
  resolveEffectiveLocale,
  setActiveLocale,
  translate,
  type AppLocale,
  type LocalePreference,
  type TranslationKey,
  type TranslationParams,
} from '@/domain/i18n';
import { detectSystemLocale } from '@/services/i18n/system-locale';
import { loadLocalePreference, saveLocalePreference } from '@/services/storage/locale-storage';

interface LocaleState {
  preference: LocalePreference;
  systemLocale: AppLocale;
  locale: AppLocale;
  hydrated: boolean;
  hydrateLocalePreference: () => Promise<void>;
  setPreference: (preference: LocalePreference) => void;
  refreshSystemLocale: () => void;
}

function syncWebDocumentLocale(locale: AppLocale): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  try {
    if (document.documentElement) {
      document.documentElement.lang = formatHtmlLang(locale);
    }
    document.title = translate('brand.name', undefined, locale);
  } catch {
    // Ignore restricted DOM environments.
  }
}

function applyEffectiveLocale(locale: AppLocale): void {
  setActiveLocale(locale);
  syncWebDocumentLocale(locale);
}

const initialSystemLocale = detectSystemLocale();
const initialLocale = resolveEffectiveLocale(DEFAULT_LOCALE_PREFERENCE, initialSystemLocale);
applyEffectiveLocale(initialLocale);

let hydratePromise: Promise<void> | null = null;
let userMutatedBeforeHydrate = false;

export const useLocaleStore = create<LocaleState>((set, get) => ({
  preference: DEFAULT_LOCALE_PREFERENCE,
  systemLocale: initialSystemLocale,
  locale: initialLocale,
  hydrated: false,

  async hydrateLocalePreference() {
    if (get().hydrated) return;
    if (!hydratePromise) {
      hydratePromise = loadLocalePreference()
        .then((storedPref) => {
          const nextSystem = detectSystemLocale();
          const current = get();
          const nextPref = userMutatedBeforeHydrate ? current.preference : storedPref;
          const nextLocale = resolveEffectiveLocale(nextPref, nextSystem);
          applyEffectiveLocale(nextLocale);
          set({
            hydrated: true,
            preference: nextPref,
            systemLocale: nextSystem,
            locale: nextLocale,
          });
        })
        .finally(() => {
          hydratePromise = null;
        });
    }
    await hydratePromise;
  },

  setPreference(preference) {
    userMutatedBeforeHydrate = true;
    const nextSystem = get().systemLocale;
    const nextLocale = resolveEffectiveLocale(preference, nextSystem);
    applyEffectiveLocale(nextLocale);
    set({
      preference,
      locale: nextLocale,
      hydrated: true,
    });
    void saveLocalePreference(preference);
  },

  refreshSystemLocale() {
    const nextSystem = detectSystemLocale();
    const { preference, systemLocale, locale } = get();
    const nextLocale = resolveEffectiveLocale(preference, nextSystem);
    if (nextSystem !== systemLocale || nextLocale !== locale) {
      applyEffectiveLocale(nextLocale);
      set({ systemLocale: nextSystem, locale: nextLocale });
    }
  },
}));

export function useI18n() {
  const locale = useLocaleStore((s) => s.locale);
  const preference = useLocaleStore((s) => s.preference);
  const setPreference = useLocaleStore((s) => s.setPreference);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(key, params, locale),
    [locale],
  );

  const pick = useCallback(<T,>(zh: T, en: T) => pickLocalized(zh, en, locale), [locale]);

  return { locale, preference, setPreference, t, pick };
}
