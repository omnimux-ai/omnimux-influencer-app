import { afterEach, describe, expect, it } from 'bun:test';
import { setActiveLocaleSnapshot } from '../../../i18n/active-locale';
import { EN_MESSAGES } from '../../../i18n/en';
import { tActive, translate } from '../../../i18n/translate';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';

describe('pure-TS i18n translate helpers', () => {
  afterEach(() => {
    setActiveLocaleSnapshot('zh-CN');
  });

  it('translates keys in zh-CN and en without importing react-native', () => {
    expect(translate('zh-CN', 'studio.title')).toBe(ZH_CN_MESSAGES['studio.title']);
    expect(translate('en', 'studio.title')).toBe(EN_MESSAGES['studio.title']);
    expect(translate('zh-CN', 'studio.viewSingle')).toBe('单视图');
    expect(translate('en', 'studio.viewSingle')).toBe('Single');
    expect(translate('zh-CN', 'studio.viewThree')).toBe('三视图');
    expect(translate('en', 'studio.viewThree')).toBe('3-View');
    expect(translate('zh-CN', 'studio.viewSix')).toBe('六视图');
    expect(translate('en', 'studio.viewSix')).toBe('6-View');
  });

  it('interpolates template placeholders consistently across locales', () => {
    expect(
      translate('zh-CN', 'workPreview.shareTitle', { brand: '星镜拍', title: '复古写真' }),
    ).toBe('星镜拍 复古写真');
    expect(
      translate('en', 'workPreview.shareTitle', { brand: 'Starmiro', title: 'Retro Look' }),
    ).toBe('Starmiro Retro Look');
  });

  it('switches tActive output when active locale snapshot changes', () => {
    setActiveLocaleSnapshot('en');
    expect(tActive('common.cancel')).toBe(EN_MESSAGES['common.cancel']);
    expect(tActive('store.auth.accountFallback')).toBe('Starmiro Account');

    setActiveLocaleSnapshot('zh-CN');
    expect(tActive('common.cancel')).toBe(ZH_CN_MESSAGES['common.cancel']);
    expect(tActive('store.auth.accountFallback')).toBe('星镜拍账户');
  });

  it('falls back to zh-CN catalog when given an unexpected runtime locale key', () => {
    const unknownLocale = 'fr' as unknown as 'zh-CN';
    expect(translate(unknownLocale, 'common.confirm')).toBe(ZH_CN_MESSAGES['common.confirm']);
  });
});
