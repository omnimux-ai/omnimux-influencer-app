import { accountEn, accountZh } from './messages/account';
import { commonEn, commonZh } from './messages/common';
import { homeEn, homeZh } from './messages/home';
import { remakeEn, remakeZh } from './messages/remake';
import { studioEn, studioZh } from './messages/studio';
import { worksEn, worksZh } from './messages/works';
import { resolveLocale } from './runtime';
import type { AppLocale, TranslationParams } from './types';

export const ZH_MESSAGES = {
  ...commonZh,
  ...homeZh,
  ...remakeZh,
  ...studioZh,
  ...worksZh,
  ...accountZh,
} as const;

export const EN_MESSAGES: Record<keyof typeof ZH_MESSAGES, string> = {
  ...commonEn,
  ...homeEn,
  ...remakeEn,
  ...studioEn,
  ...worksEn,
  ...accountEn,
};

export type TranslationKey = keyof typeof ZH_MESSAGES;

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export function translate(
  key: TranslationKey,
  params?: TranslationParams,
  locale?: AppLocale,
): string {
  const effective = resolveLocale(locale);
  const table = effective === 'en' ? EN_MESSAGES : ZH_MESSAGES;
  return interpolate(table[key] ?? ZH_MESSAGES[key], params);
}

export const t = translate;

export function pickLocalized<T>(zh: T, en: T, locale?: AppLocale): T {
  return resolveLocale(locale) === 'en' ? en : zh;
}

export function formatGemsCount(count: number | string, locale?: AppLocale): string {
  if (resolveLocale(locale) === 'en') {
    const numeric = typeof count === 'number' ? count : Number(count);
    return numeric === 1 ? '1 Gem' : `${count} Gems`;
  }
  return `${count} 星钻`;
}

export * from './types';
export * from './locale';
export * from './runtime';
