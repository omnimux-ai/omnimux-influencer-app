export type AppEdition = 'cn' | 'global';
export type AppLocale = 'zh-CN' | 'en';
export type PublicAssetMarket = 'cn' | 'global';
export type AppCurrency = 'CNY' | 'USD';

export interface AppEditionCapabilities {
  edition: AppEdition;
  brandName: Record<AppLocale, string>;
  defaultLocale: AppLocale;
  supportedLocales: readonly AppLocale[];
  defaultMarket: PublicAssetMarket;
  defaultCurrency: AppCurrency;
  deepLinkScheme: string;
  supportsCnSmsLogin: boolean;
  supportsWeChatLogin: boolean;
  supportsGoogleLogin: boolean;
  supportsEmailOtpLogin: boolean;
  supportsBrowserLogin: boolean;
  allowIosWebWalletFallback: boolean;
  enableContentReport: boolean;
}

/**
 * Per-edition capability matrix.
 * `global` defaults `defaultMarket` to `'cn'` while Gateway serves bilingual items
 * on `market=cn`; switch to `'global'` via the runtime market env override once enabled server-side.
 */
export const APP_EDITION_PROFILES: Readonly<Record<AppEdition, AppEditionCapabilities>> = {
  cn: {
    edition: 'cn',
    brandName: { 'zh-CN': '星镜拍', en: 'Starmiro' },
    defaultLocale: 'zh-CN',
    supportedLocales: ['zh-CN'],
    defaultMarket: 'cn',
    defaultCurrency: 'CNY',
    deepLinkScheme: 'xingjingpai',
    supportsCnSmsLogin: true,
    supportsWeChatLogin: true,
    supportsGoogleLogin: false,
    supportsEmailOtpLogin: false,
    supportsBrowserLogin: false,
    allowIosWebWalletFallback: true,
    enableContentReport: false,
  },
  global: {
    edition: 'global',
    brandName: { 'zh-CN': 'Starmiro', en: 'Starmiro' },
    defaultLocale: 'en',
    supportedLocales: ['en', 'zh-CN'],
    defaultMarket: 'cn',
    defaultCurrency: 'USD',
    deepLinkScheme: 'starmiro',
    supportsCnSmsLogin: false,
    supportsWeChatLogin: false,
    supportsGoogleLogin: true,
    supportsEmailOtpLogin: true,
    supportsBrowserLogin: true,
    allowIosWebWalletFallback: false,
    enableContentReport: true,
  },
};

export function normalizeAppEdition(raw: string | undefined): AppEdition {
  return raw?.trim().toLowerCase() === 'global' ? 'global' : 'cn';
}

export function normalizePublicAssetMarket(
  raw: string | undefined,
  fallback: PublicAssetMarket = 'cn',
): PublicAssetMarket {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'global' || normalized === 'cn') {
    return normalized;
  }
  return fallback;
}

export function getEditionCapabilitiesFor(edition: AppEdition): AppEditionCapabilities {
  return APP_EDITION_PROFILES[edition];
}
