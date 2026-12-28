import { NativeModules, Platform } from 'react-native';
import { create } from 'zustand';
import { getAppEdition } from '@/config/env';
import type { AppLocale } from '@/domain/influencer/app-edition';
import {
  resolveEffectiveLocale,
  type LocalePreference,
} from '@/domain/influencer/locale';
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

export const useLocaleStore = create<LocaleState>((set) => ({
  preference: 'system',
  locale: computeLocale('system'),
  hydrated: false,

  async hydrateLocale() {
    const epoch = ++localeHydrationEpoch;
    const stored = await loadLocalePreference();
    if (epoch !== localeHydrationEpoch) return;
    set({
      preference: stored,
      locale: computeLocale(stored),
      hydrated: true,
    });
  },

  setLocalePreference(preference) {
    localeHydrationEpoch += 1;
    set({
      preference,
      locale: computeLocale(preference),
      hydrated: true,
    });
    void saveLocalePreference(preference);
  },
}));
