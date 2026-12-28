import { getAppEdition } from '@/config/env';
import {
  getEditionCapabilitiesFor,
  type AppLocale,
} from '@/domain/influencer/app-edition';

let activeLocaleOverride: AppLocale | null = null;

/**
 * Updates the pure-TS active locale snapshot read by non-UI services (e.g. gateway HTTP headers).
 */
export function setActiveLocaleSnapshot(locale: AppLocale): void {
  activeLocaleOverride = locale;
}

/**
 * Reads the active locale snapshot without importing react-native or React hooks.
 */
export function getActiveLocaleSnapshot(): AppLocale {
  return activeLocaleOverride ?? getEditionCapabilitiesFor(getAppEdition()).defaultLocale;
}
