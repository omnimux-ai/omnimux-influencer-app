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
      translate('zh-CN', 'workPreview.shareTitle', { brand: '创造她', title: '复古写真' }),
    ).toBe('创造她 复古写真');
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
    expect(tActive('store.auth.accountFallback', undefined, 'cn')).toBe('创造她账户');
    expect(tActive('store.auth.accountFallback', undefined, 'global')).toBe('Starmiro账户');
    expect(translate('zh-CN', 'invite.posterBadge', undefined, 'global')).toBe('Starmiro');
    expect(translate('zh-CN', 'invite.posterBadge', undefined, 'cn')).toBe('创造她');
    expect(translate('en', 'update.forceHint', undefined, 'global')).toBe(
      'Please update to the latest version of Starmiro to continue.',
    );
    expect(translate('zh-CN', 'update.forceHint', undefined, 'global')).toBe(
      '当前版本已停止兼容，请升级至最新版Starmiro继续使用。',
    );
    expect(translate('en', 'update.storeHint', undefined, 'global')).toBe(
      'Install the latest version from TestFlight or the App Store.',
    );
    expect(translate('zh-CN', 'invite.signInBtn', { brand: 'CustomBrand' }, 'global')).toBe(
      '登录CustomBrand账号',
    );
  });

  it('falls back to zh-CN catalog when given an unexpected runtime locale key', () => {
    const unknownLocale = 'fr' as unknown as 'zh-CN';
    expect(translate(unknownLocale, 'common.confirm')).toBe(ZH_CN_MESSAGES['common.confirm']);
  });
});
