import { getAppEdition } from '@/config/env';
import {
  getEditionCapabilitiesFor,
  type AppEdition,
  type AppLocale,
} from '@/domain/influencer/app-edition';
import { interpolateTemplate } from '@/domain/influencer/locale';
import { getActiveLocaleSnapshot } from './active-locale';
import { EN_MESSAGES } from './en';
import { ZH_CN_MESSAGES, type MessageKey } from './zh-CN';

const CATALOGS: Readonly<Record<AppLocale, Readonly<Record<MessageKey, string>>>> = {
  'zh-CN': ZH_CN_MESSAGES,
  en: EN_MESSAGES,
};

/**
 * Pure-TS message translator safe to import in stores, services, and Node/Bun tests
 * without pulling in `react-native` or Zustand store modules.
 */
export function translate(
  locale: AppLocale,
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
  editionOverride?: AppEdition,
): string {
  const catalog = CATALOGS[locale] ?? CATALOGS['zh-CN'];
  const template = catalog[key] ?? ZH_CN_MESSAGES[key];
  const needsBrand = template.includes('{{brand}}') && params?.brand === undefined;
  const resolvedParams = needsBrand
    ? {
        ...params,
        brand: getEditionCapabilitiesFor(editionOverride ?? getAppEdition()).brandName[locale] ??
          getEditionCapabilitiesFor(editionOverride ?? getAppEdition()).brandName['zh-CN'],
      }
    : params;
  return interpolateTemplate(template, resolvedParams);
}

/**
 * Translates a message key using the current pure-TS active locale snapshot.
 */
export function tActive(
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
  editionOverride?: AppEdition,
): string {
  return translate(getActiveLocaleSnapshot(), key, params, editionOverride);
}
