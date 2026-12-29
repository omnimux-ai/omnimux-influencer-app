import { describe, expect, it } from 'bun:test';
import {
  APP_EDITION_PROFILES,
  getEditionCapabilitiesFor,
  normalizeAppEdition,
  normalizePublicAssetMarket,
} from '../app-edition';

describe('app edition domain contract', () => {
  it('normalizes edition strings safely with cn fallback', () => {
    expect(normalizeAppEdition(undefined)).toBe('cn');
    expect(normalizeAppEdition('')).toBe('cn');
    expect(normalizeAppEdition('cn')).toBe('cn');
    expect(normalizeAppEdition('CN')).toBe('cn');
    expect(normalizeAppEdition('global')).toBe('global');
    expect(normalizeAppEdition('  Global ')).toBe('global');
    expect(normalizeAppEdition('unknown')).toBe('cn');
  });

  it('normalizes asset market values with explicit fallback', () => {
    expect(normalizePublicAssetMarket(undefined)).toBe('cn');
    expect(normalizePublicAssetMarket('global')).toBe('global');
    expect(normalizePublicAssetMarket(' GLOBAL ')).toBe('global');
    expect(normalizePublicAssetMarket('cn', 'global')).toBe('cn');
    expect(normalizePublicAssetMarket('eu', 'global')).toBe('global');
    expect(normalizePublicAssetMarket('', 'cn')).toBe('cn');
  });

  it('hard-disables WeChat, CN SMS, and iOS web wallet fallback in global edition', () => {
    const global = getEditionCapabilitiesFor('global');
    expect(global.brandName.en).toBe('Starmiro');
    expect(global.brandName['zh-CN']).toBe('Starmiro');
    expect(global.defaultLocale).toBe('en');
    expect(global.supportedLocales).toEqual(['en', 'zh-CN']);
    expect(global.defaultCurrency).toBe('USD');
    expect(global.deepLinkScheme).toBe('starmiro');
    expect(global.supportsCnSmsLogin).toBe(false);
    expect(global.supportsWeChatLogin).toBe(false);
    expect(global.supportsGoogleLogin).toBe(true);
    expect(global.supportsEmailOtpLogin).toBe(true);
    expect(global.supportsBrowserLogin).toBe(true);
    expect(global.allowIosWebWalletFallback).toBe(false);
    expect(global.enableContentReport).toBe(true);
  });

  it('preserves CN edition capabilities cleanly', () => {
    const cn = getEditionCapabilitiesFor('cn');
    expect(cn).toEqual(APP_EDITION_PROFILES.cn);
    expect(cn.brandName['zh-CN']).toBe('星镜拍');
    expect(cn.defaultLocale).toBe('zh-CN');
    expect(cn.supportedLocales).toEqual(['zh-CN']);
    expect(cn.defaultCurrency).toBe('CNY');
    expect(cn.deepLinkScheme).toBe('xingjingpai');
    expect(cn.supportsCnSmsLogin).toBe(true);
    expect(cn.supportsWeChatLogin).toBe(true);
    expect(cn.supportsGoogleLogin).toBe(false);
    expect(cn.supportsEmailOtpLogin).toBe(false);
    expect(cn.supportsBrowserLogin).toBe(false);
  });
});
