import { NativeModules, Platform } from 'react-native';
import { create } from 'zustand';
import { getAppEdition } from '@/config/env';
import type { AppLocale } from '@/domain/influencer/app-edition';
import {
  resolveEffectiveLocale,
  type LocalePreference,
} from '@/domain/influencer/locale';
import { setActiveLocaleSnapshot } from '@/i18n/active-locale';
import {
  loadLocalePreference,
  saveLocalePreference,
} from '@/services/storage/locale-storage';

function readSystemLocaleTag(): string | null {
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
  return null;
}

function computeLocale(preference: LocalePreference): AppLocale {
  return resolveEffectiveLocale({
    edition: getAppEdition(),
    preference,
    systemLocaleTag: readSystemLocaleTag(),
  });
}

let localeHydrationEpoch = 0;

interface LocaleState {
  preference: LocalePreference;
  locale: AppLocale;
  hydrated: boolean;
  hydrateLocale: () => Promise<void>;
  setLocalePreference: (preference: LocalePreference) => void;
}

const initialLocale = computeLocale('system');
setActiveLocaleSnapshot(initialLocale);

export const useLocaleStore = create<LocaleState>((set) => ({
  preference: 'system',
  locale: initialLocale,
  hydrated: false,

  async hydrateLocale() {
    if (getAppEdition() === 'cn') {
      set({
        preference: 'zh-CN',
        locale: initialLocale,
        hydrated: true,
      });
      return;
    }
    const epoch = ++localeHydrationEpoch;
    const stored = await loadLocalePreference();
    if (epoch !== localeHydrationEpoch) return;
    const nextLocale = computeLocale(stored);
    setActiveLocaleSnapshot(nextLocale);
    set({
      preference: stored,
      locale: nextLocale,
      hydrated: true,
    });
  },

  setLocalePreference(preference) {
    localeHydrationEpoch += 1;
    const nextLocale = computeLocale(preference);
    setActiveLocaleSnapshot(nextLocale);
    set({
      preference,
      locale: nextLocale,
      hydrated: true,
    });
    void saveLocalePreference(preference);
  },
}));
