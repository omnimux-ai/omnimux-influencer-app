import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import { GatewayError } from '../../../services/api/gateway-client';
import { RequestTimeoutError } from '../network-resilience';
import {
  classifyDeviceBrowserResult,
  evaluateAuthConsentGate,
  evaluateWeChatNativePrecheck,
  NATIVE_AUTH_ERROR_MAP_ZH,
  formatNativeAuthErrorMessage,
  isGenericWeChatFallbackName,
  isSessionExpiredError,
  isTransientAuthNetworkError,
  runWithTransientAuthRetry,
  isValidCnMobile,
  isValidEmailAddress,
  isValidSmsOtpCode,
  isWeChatAuthCallbackUrl,
  maskCnMobileDisplay,
  maskEmailDisplay,
  normalizeCnMobileInput,
  normalizeEmailInput,
  parseNativeAuthLoginResponse,
  requiresLoginForAction,
  resolveLoginGateCopy,
  resolveVisibleAuthIconProviders,
  validateWeChatNativeAuthResult,
  type LoginGateReason,
} from '../auth-gate';

describe('auth gate domain rules', () => {
  it('requires login when guest or missing live token', () => {
    expect(requiresLoginForAction({ dataMode: 'live', isGuest: true, token: null })).toBe(true);
    expect(requiresLoginForAction({ dataMode: 'live', isGuest: true, token: 'tok' })).toBe(true);
    expect(requiresLoginForAction({ dataMode: 'live', isGuest: false, token: null })).toBe(true);
    expect(requiresLoginForAction({ dataMode: 'live', isGuest: false, token: '' })).toBe(true);
    expect(requiresLoginForAction({ dataMode: 'live', isGuest: false, token: 'tok' })).toBe(false);

    expect(requiresLoginForAction({ dataMode: 'mock', isGuest: true, token: null })).toBe(true);
    expect(requiresLoginForAction({ dataMode: 'mock', isGuest: false, token: null })).toBe(false);
  });

  it('treats HTTP 401 errors as session expiry without catching 403 or other statuses', () => {
    expect(isSessionExpiredError(new GatewayError('unauthorized', 'http_401', 401))).toBe(true);
    expect(isSessionExpiredError({ status: 401 })).toBe(true);

    expect(isSessionExpiredError(new GatewayError('forbidden', 'http_403', 403))).toBe(false);
    expect(isSessionExpiredError(new GatewayError('insufficient', 'http_402', 402))).toBe(false);
    expect(isSessionExpiredError(new GatewayError('server error', 'http_500', 500))).toBe(false);
    expect(isSessionExpiredError(new Error('401'))).toBe(false);
    expect(isSessionExpiredError(null)).toBe(false);
    expect(isSessionExpiredError(undefined)).toBe(false);
  });

  it('classifies Android Custom Tabs opened result without aborting polling', () => {
    expect(classifyDeviceBrowserResult({ type: 'opened' }, 'android')).toBe('opened_async');
    expect(classifyDeviceBrowserResult({ type: 'opened' }, 'ios')).toBe('opened_async');
    expect(classifyDeviceBrowserResult({}, 'android')).toBe('opened_async');

    expect(classifyDeviceBrowserResult({ type: 'cancel' }, 'ios')).toBe('closed');
    expect(classifyDeviceBrowserResult({ type: 'dismiss' }, 'ios')).toBe('closed');
    expect(classifyDeviceBrowserResult({ type: 'cancel' }, 'android')).toBe('closed');
    expect(classifyDeviceBrowserResult({ type: 'dismiss' }, 'android')).toBe('closed');

    expect(classifyDeviceBrowserResult({ type: 'locked' }, 'ios')).toBe('locked');
    expect(classifyDeviceBrowserResult({ type: 'locked' }, 'android')).toBe('locked');
  });

  it('returns concise login sheet titles without middle dots or redundant subtitle copy', () => {
    const reasons: LoginGateReason[] = ['generate', 'session_expired', 'account'];
    for (const reason of reasons) {
      const copy = resolveLoginGateCopy(reason);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.title).not.toContain('·');
      expect(copy.title).not.toContain('✦');
      expect('cardDesc' in copy).toBe(false);
    }
    expect(resolveLoginGateCopy('session_expired').title).toBe('重新登录');
    expect(resolveLoginGateCopy('account').title).toBe('登录星镜拍');
    expect(resolveLoginGateCopy('generate').title).toBe('登录星镜拍');
    expect(resolveLoginGateCopy('account', 'global', 'en').title).toBe('Sign in to Starmiro');
    expect(resolveLoginGateCopy('session_expired', 'global', 'en').title).toBe('Sign in again');
    expect(resolveLoginGateCopy('account', 'global', 'zh-CN').title).toBe('登录 Starmiro');
  });

  it('keeps Option 1 no-auto-submit login gate and safe modal dismissal ordering in stores and UI', async () => {
    const bunFile = (
      globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }
    ).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
    const [authStoreSrc, workbenchSrc, rechargeSrc, workPreviewSrc, paywallSrc, authLoginSrc, nativeIntentSrc] =
      await Promise.all([
        readRepoFile('src/stores/auth-store.ts'),
        readModuleOrSplitSource('src/stores/workbench-store.ts'),
        readRepoFile('app/recharge.tsx'),
        readRepoFile('src/components/ui/WorkPreviewModal.tsx'),
        readRepoFile('src/components/ui/PaywallModal.tsx'),
        readRepoFile('src/components/ui/AuthLoginSheet.tsx'),
        readRepoFile('app/+native-intent.tsx'),
      ]);

    expect(authStoreSrc).not.toContain('pendingAfterLogin');
    expect(workbenchSrc).not.toMatch(/openLoginGate\(\s*\(/);
    expect(rechargeSrc).not.toMatch(/openLoginGate\(\s*\(/);
    expect(workPreviewSrc).toContain('closeAndRunAfterDismiss');
    expect(workPreviewSrc).toContain('onDismiss=');
    expect(paywallSrc).toContain('<AuthLoginSheet />');
    expect(authLoginSrc).toContain('resolveLoginGateCopy');
    expect(authLoginSrc).toContain('resolveVisibleAuthIconProviders');
    expect(authLoginSrc).not.toContain('cardDesc');
    expect(authLoginSrc).not.toContain('登录后同步形象');
    expect(authStoreSrc).toContain('signInWithWeChatNative');
    expect(authStoreSrc).toContain('validateWeChatNativeAuthResult');
    expect(authLoginSrc).toContain('fallbackToBrowser');
    const weChatStoreSection = authStoreSrc.slice(
      authStoreSrc.indexOf('async signInWithWeChatNative()'),
      authStoreSrc.indexOf('async signInWithAppleToken('),
    );
    expect(weChatStoreSection.length).toBeGreaterThan(0);
    expect(weChatStoreSection).not.toContain('fallbackToBrowser');
    const weChatSheetSection = authLoginSrc.slice(
      authLoginSrc.indexOf("if (providerId === 'wechat')"),
      authLoginSrc.indexOf('try {\n      await signInWithDeviceFlow();'),
    );
    expect(weChatSheetSection.length).toBeGreaterThan(0);
    expect(weChatSheetSection).not.toContain('fallbackToBrowser');
    expect(weChatSheetSection.trimEnd().endsWith('return;\n    }')).toBe(true);
    expect(nativeIntentSrc).toContain('isWeChatAuthCallbackUrl');
  });

  it('resolves visible circular auth icon providers per platform and mode', () => {
    expect(resolveVisibleAuthIconProviders({ platform: 'ios', dataMode: 'live' })).toEqual([
      'apple',
      'wechat',
    ]);
    expect(resolveVisibleAuthIconProviders({ platform: 'ios', dataMode: 'live' })).not.toContain(
      'browser',
    );
    expect(resolveVisibleAuthIconProviders({ platform: 'ios', dataMode: 'mock' })).toEqual([
      'apple',
      'wechat',
      'browser',
    ]);
    expect(resolveVisibleAuthIconProviders({ platform: 'android', dataMode: 'mock' })).toEqual([
      'apple',
      'wechat',
      'browser',
    ]);
    expect(resolveVisibleAuthIconProviders({ platform: 'web', dataMode: 'mock' })).toEqual([
      'apple',
      'wechat',
      'browser',
    ]);
    expect(resolveVisibleAuthIconProviders({ platform: 'android', dataMode: 'live' })).toEqual([
      'wechat',
    ]);
    expect(
      resolveVisibleAuthIconProviders({ platform: 'android', dataMode: 'live' }),
    ).not.toContain('browser');
    expect(resolveVisibleAuthIconProviders({ platform: 'web', dataMode: 'live' })).toEqual([
      'wechat',
    ]);
    expect(resolveVisibleAuthIconProviders({ platform: 'web', dataMode: 'live' })).not.toContain(
      'browser',
    );
    expect(
      resolveVisibleAuthIconProviders({ platform: 'ios', dataMode: 'live', edition: 'global' }),
    ).toEqual(['apple', 'google', 'browser']);
    expect(
      resolveVisibleAuthIconProviders({ platform: 'ios', dataMode: 'mock', edition: 'global' }),
    ).toEqual(['apple', 'google', 'browser']);
    expect(
      resolveVisibleAuthIconProviders({ platform: 'android', dataMode: 'live', edition: 'global' }),
    ).toEqual(['google', 'browser']);
    expect(
      resolveVisibleAuthIconProviders({ platform: 'web', dataMode: 'live', edition: 'global' }),
    ).toEqual(['google', 'browser']);
    expect(
      resolveVisibleAuthIconProviders({ platform: 'ios', dataMode: 'live', edition: 'global' }),
    ).not.toContain('wechat');
  });

  it('normalizes, validates, and masks email addresses and English auth errors', () => {
    expect(normalizeEmailInput('  Alice@Example.COM ')).toBe('alice@example.com');
    expect(isValidEmailAddress('alice@example.com')).toBe(true);
    expect(isValidEmailAddress('not-an-email')).toBe(false);
    expect(isValidEmailAddress('a@b')).toBe(false);
    expect(maskEmailDisplay('alice@example.com')).toBe('al***@example.com');
    expect(maskEmailDisplay('a@example.com')).toBe('a***@example.com');
    expect(maskEmailDisplay('al***@example.com')).toBe('al***@example.com');

    expect(
      formatNativeAuthErrorMessage(
        new GatewayError('Verification code is incorrect or has expired', 'otp_invalid', 400),
        'en',
        'global',
      ),
    ).toBe('Verification code is invalid or expired. Request a new code.');
    expect(
      formatNativeAuthErrorMessage(new GatewayError('http_404', 'http_404', 404), 'en', 'global'),
    ).toBe('This sign-in method is not enabled yet. Please use Apple or browser sign-in.');
    expect(
      formatNativeAuthErrorMessage(new GatewayError('http_404', 'http_404', 404), 'zh-CN', 'global'),
    ).toBe('当前登录方式暂未开放，请使用 Apple 或浏览器授权登录');
    expect(
      formatNativeAuthErrorMessage(new GatewayError('http_404', 'http_404', 404), 'zh-CN', 'cn'),
    ).toBe('当前登录方式暂未开放，请改用手机号验证码、Apple 或微信登录');
    expect(
      formatNativeAuthErrorMessage(
        new GatewayError('Apple authentication is not enabled', 'http_404', 404),
        'zh-CN',
        'global',
      ),
    ).toBe('当前暂未开放 Apple 登录，请使用验证码或网页授权登录');
    expect(
      formatNativeAuthErrorMessage(
        new GatewayError('Apple authentication is not enabled', 'http_404', 404),
        'zh-CN',
        'cn',
      ),
    ).toBe('当前暂未开放 Apple 登录，请改用手机号验证码或微信登录');
    expect(
      formatNativeAuthErrorMessage(new GatewayError('http_501', 'http_501', 501), 'zh-CN', 'cn'),
    ).toBe('当前登录方式暂未开放，请改用手机号验证码、Apple 或微信登录');
    expect(
      formatNativeAuthErrorMessage(
        new GatewayError('Invalid URL (POST /api/user/auth/email/send)', 'http_404', 404),
        'zh-CN',
        'cn',
      ),
    ).toBe('当前登录方式暂未开放，请改用手机号验证码、Apple 或微信登录');
    expect(
      formatNativeAuthErrorMessage(
        new GatewayError('Multiple accounts share this email address', 'http_409', 409),
        'zh-CN',
        'global',
      ),
    ).toBe('该邮箱关联了多个账号，请使用浏览器授权登录');
    expect(
      formatNativeAuthErrorMessage(
        new GatewayError('Multiple accounts share this email address', 'http_409', 409),
        'zh-CN',
        'cn',
      ),
    ).toBe('该邮箱关联了多个账号，请更换其他登录方式或联系客服');
    expect(
      formatNativeAuthErrorMessage(
        new GatewayError('This email address is not allowed by the administrator\'s email policy.', 'http_400', 400),
        'zh-CN',
      ),
    ).toBe('该邮箱域名暂不支持登录，请更换邮箱或使用其他方式');
    expect(formatNativeAuthErrorMessage(new Error('中文错误'), 'en', 'global')).toBe(
      'Sign-in failed. Please try again.',
    );
    expect(() => parseNativeAuthLoginResponse(null, 'en', 'global')).toThrow(
      'Unexpected sign-in response. Please try again.',
    );
    expect(
      parseNativeAuthLoginResponse({ data: { require_verification: true } }, 'en', 'global'),
    ).toEqual({
      kind: 'mfa_required',
      message: 'Two-factor authentication is enabled. Please sign in via browser.',
    });
    expect(
      parseNativeAuthLoginResponse({ data: { require_verification: true } }, 'zh-CN', 'global'),
    ).toEqual({
      kind: 'mfa_required',
      message: '当前账号已开启双重验证，请使用浏览器授权登录',
    });
    expect(
      parseNativeAuthLoginResponse({ data: { require_verification: true } }, 'zh-CN', 'cn'),
    ).toEqual({
      kind: 'mfa_required',
      message: '当前账号已开启双重验证，请更换其他登录方式或联系客服',
    });
    expect(
      parseNativeAuthLoginResponse({ data: { require_verification: true } }, 'en', 'cn'),
    ).toEqual({
      kind: 'mfa_required',
      message: 'Two-factor authentication is enabled. Please use another sign-in method or contact support.',
    });
  });

  it('normalizes, validates, and masks mainland China mobile numbers and OTP codes', () => {
    expect(normalizeCnMobileInput('+86 138-1234-5678')).toBe('13812345678');
    expect(normalizeCnMobileInput('86139000011119')).toBe('13900001111');
    expect(normalizeCnMobileInput('12345')).toBe('12345');

    expect(isValidCnMobile('13812345678')).toBe(true);
    expect(isValidCnMobile('+86 199 0000 1234')).toBe(true);
    expect(isValidCnMobile('12345678901')).toBe(false);
    expect(isValidCnMobile('1381234567')).toBe(false);

    expect(isValidSmsOtpCode('123456')).toBe(true);
    expect(isValidSmsOtpCode(' 009911 ')).toBe(true);
    expect(isValidSmsOtpCode('12345')).toBe(false);
    expect(isValidSmsOtpCode('12a456')).toBe(false);

    expect(maskCnMobileDisplay('13812345678')).toBe('138****5678');
    expect(maskCnMobileDisplay('+86 13812345678')).toBe('138****5678');
    expect(maskCnMobileDisplay('138****5678')).toBe('138****5678');
  });

  it('parses native auth login success and MFA challenge responses', () => {
    const ok = parseNativeAuthLoginResponse({
      access_token: 'tok_mobile_123',
      token_type: 'Bearer',
      expires_at: 1799999999,
      scopes: ['profile:read', 'influencer_creation:write'],
      user: {
        id: 42,
        username: 'sms_demo',
        display_name: '测试用户',
        quota: 500000,
        phone_masked: '138****5678',
        wechat_open_bound: true,
        apple_bound: false,
      },
    });
    expect(ok).toEqual({
      kind: 'authenticated',
      accessToken: 'tok_mobile_123',
      tokenType: 'Bearer',
      expiresAt: 1799999999,
      scopes: ['profile:read', 'influencer_creation:write'],
      user: {
        id: 42,
        username: 'sms_demo',
        display_name: '测试用户',
        quota: 500000,
        phone_masked: '138****5678',
        wechat_open_bound: true,
        apple_bound: false,
      },
    });

    const mfa = parseNativeAuthLoginResponse({
      data: {
        require_verification: true,
        flow_token: 'ft_123',
        expires_at: 1799999999,
        methods: ['totp'],
      },
    });
    expect(mfa.kind).toBe('mfa_required');
    expect(() => parseNativeAuthLoginResponse({})).toThrow('登录响应异常，请稍后重试');
  });

  it('maps Gateway PR #380 English auth errors to concise Chinese copy without middle dots', () => {
    const cases: [string, string][] = [
      ['SMS authentication is not enabled', '当前暂未开放手机验证码登录，请改用 Apple 或微信登录'],
      ['Too many requests, please try again later', '操作过于频繁，请稍后再试'],
      ['Verification code must be 6 digits', '请输入 6 位数字验证码'],
      ['Verification code is incorrect or has expired', '验证码错误或已过期，请重新获取'],
      ['Two-factor authentication is required', '当前账号已开启双重验证，请更换其他登录方式或联系客服'],
      ['New user registration has been disabled by administrator', '当前暂未开放新用户注册'],
      ['User has been banned', '该账号已被停用，请联系客服'],
      ['Turnstile token is empty', '当前需完成安全校验，请稍后重试或更换其他登录方式'],
      ['Turnstile verification failed, please refresh and try again!', '当前需完成安全校验，请稍后重试或更换其他登录方式'],
      ['Apple authentication is not enabled', '当前暂未开放 Apple 登录，请改用手机号验证码或微信登录'],
      ['Invalid Apple identity token', 'Apple 登录凭据验证失败，请重试'],
      ['Invalid nonce', 'Apple 登录校验已过期，请重试'],
      ['WeChat authentication is not enabled', '当前暂未开放微信登录，请改用手机号验证码或 Apple 登录'],
      [
        'WeChat login and registration has not been enabled by administrator',
        '当前暂未开放微信登录，请改用手机号验证码或 Apple 登录',
      ],
      ['WeChat app ID is not configured', '当前安装包未配置微信登录参数，请改用手机号验证码或 Apple 登录'],
      ['WeChat native login is unsupported on this platform', '当前设备暂不支持拉起微信登录，请改用手机号验证码登录'],
      ['WeChat OpenSDK is not linked in this build', '当前安装包暂未集成微信登录，请改用手机号验证码或 Apple 登录'],
      ['Failed to register WeChat OpenSDK', '微信登录初始化失败，请改用手机号验证码或 Apple 登录'],
      ['Failed to open WeChat authorization', '拉起微信失败，请确认已安装微信后重试，或改用手机号验证码登录'],
      [
        'The operation couldn’t be completed. (com.apple.AuthenticationServices.AuthorizationError error 1000.)',
        '当前设备暂不可用 Apple 登录，请检查本机 Apple 账户设置或改用验证码登录',
      ],
      [
        'The operation couldn’t be completed. (com.apple.AuthenticationServices.AuthorizationError error 1004.)',
        'Apple 登录请求失败，请检查网络后重试',
      ],
    ];

    for (const [input, expected] of cases) {
      const result = formatNativeAuthErrorMessage(new GatewayError(input, 'auth_err', 400));
      expect(result).toBe(expected);
      expect(result).not.toContain('·');
      expect(result).not.toContain('✦');
      if (input.toLowerCase().includes('wechat')) {
        expect(result).not.toContain('网页授权');
      }
    }
    for (const [needle] of NATIVE_AUTH_ERROR_MAP_ZH) {
      const cnResult = formatNativeAuthErrorMessage(new GatewayError(needle, 'auth_err', 400), 'zh-CN', 'cn');
      expect(cnResult).not.toMatch(/浏览器|网页|[·✦]/);
    }
    expect(formatNativeAuthErrorMessage(new Error('unexpected failure'))).toBe(
      '登录失败，请稍后重试',
    );
    expect(formatNativeAuthErrorMessage(new Error('请求超时·请重试'))).toBe('请求超时 请重试');
    expect(formatNativeAuthErrorMessage(new Error('WeChat authorization already in progress'))).toBe(
      '微信授权正在进行中，请稍候再试',
    );
    expect(formatNativeAuthErrorMessage(new Error('WeChat app is not installed'))).toBe(
      '未检测到微信客户端，请安装微信或改用手机号验证码登录',
    );
    expect(formatNativeAuthErrorMessage(new Error('WeChat authorization timed out'))).toBe(
      '微信授权已超时，请重试或改用手机号验证码登录',
    );
  });

  it('recognizes WeChat SDK callback URLs without swallowing app deep links', () => {
    const opts = {
      appId: 'wxf6ba8a3087f98fb8',
      universalLink: 'https://shuangziyun.cn/wechat/',
    };
    expect(isWeChatAuthCallbackUrl('wxf6ba8a3087f98fb8://oauth?code=123&state=abc', opts)).toBe(true);
    expect(isWeChatAuthCallbackUrl('https://shuangziyun.cn/wechat/wxf6ba8a3087f98fb8/oauth?code=123', opts)).toBe(true);
    expect(isWeChatAuthCallbackUrl('/wechat/wxf6ba8a3087f98fb8/oauth', opts)).toBe(true);
    expect(isWeChatAuthCallbackUrl('xingjingpai://template?id=1', opts)).toBe(false);
    expect(isWeChatAuthCallbackUrl('https://shuangziyun.cn/invite?ref=ABC', opts)).toBe(false);
    expect(isWeChatAuthCallbackUrl('starmiro://extract?url=https://example.com', opts)).toBe(false);
    expect(isWeChatAuthCallbackUrl(null, opts)).toBe(false);
  });

  it('handles native WeChat precheck, cancel, deny, missing code, and state mismatch safely', () => {
    expect(evaluateWeChatNativePrecheck({ loginBusy: true, dataMode: 'live', appId: 'wx0123456789abcdef' })).toBe('busy');
    expect(evaluateWeChatNativePrecheck({ loginBusy: false, dataMode: 'mock', appId: null })).toBe('mock');
    expect(evaluateWeChatNativePrecheck({ loginBusy: false, dataMode: 'live', appId: null })).toBe('unconfigured');
    expect(evaluateWeChatNativePrecheck({ loginBusy: false, dataMode: 'live', appId: 'wx0123456789abcdef' })).toBe('proceed');

    expect(validateWeChatNativeAuthResult({ status: 'cancelled' }, 'expected')).toEqual({
      ok: false,
      cancelled: true,
    });
    expect(validateWeChatNativeAuthResult({ status: 'denied' }, 'expected')).toEqual({
      ok: false,
      error: '你已拒绝微信授权登录',
    });
    expect(validateWeChatNativeAuthResult({ status: 'authorized', code: '  ', state: 'expected' }, 'expected')).toEqual({
      ok: false,
      error: '未获取到微信授权凭据，请重试',
    });
    expect(validateWeChatNativeAuthResult({ status: 'authorized', code: 'wx_code_1', state: 'wrong' }, 'expected')).toEqual({
      ok: false,
      error: '微信登录安全校验失败，请重试',
    });
    expect(validateWeChatNativeAuthResult({ status: 'authorized', code: ' wx_code_1 ', state: 'expected' }, 'expected')).toEqual({
      ok: true,
      code: 'wx_code_1',
    });
  });

  it('auto-prompts consent sheet on unchecked login/OTP actions while preserving mock browser shortcut', () => {
    const gatedProviders = ['apple', 'google', 'wechat'] as const;
    for (const dataMode of ['mock', 'live'] as const) {
      expect(
        evaluateAuthConsentGate({
          consented: true,
          dataMode,
          pending: { kind: 'send_code' },
        }),
      ).toEqual({ action: 'proceed' });
      expect(
        evaluateAuthConsentGate({
          consented: true,
          dataMode,
          pending: { kind: 'submit_otp' },
        }),
      ).toEqual({ action: 'proceed' });

      expect(
        evaluateAuthConsentGate({
          consented: false,
          dataMode,
          pending: { kind: 'send_code' },
        }),
      ).toEqual({ action: 'prompt', pending: { kind: 'send_code' } });
      expect(
        evaluateAuthConsentGate({
          consented: false,
          dataMode,
          pending: { kind: 'submit_otp' },
        }),
      ).toEqual({ action: 'prompt', pending: { kind: 'submit_otp' } });

      for (const providerId of gatedProviders) {
        expect(
          evaluateAuthConsentGate({
            consented: true,
            dataMode,
            pending: { kind: 'provider', providerId },
          }),
        ).toEqual({ action: 'proceed' });
        expect(
          evaluateAuthConsentGate({
            consented: false,
            dataMode,
            pending: { kind: 'provider', providerId },
          }),
        ).toEqual({ action: 'prompt', pending: { kind: 'provider', providerId } });
      }
    }

    expect(
      evaluateAuthConsentGate({
        consented: true,
        dataMode: 'live',
        pending: { kind: 'provider', providerId: 'browser' },
      }),
    ).toEqual({ action: 'proceed' });
    expect(
      evaluateAuthConsentGate({
        consented: false,
        dataMode: 'live',
        pending: { kind: 'provider', providerId: 'browser' },
      }),
    ).toEqual({ action: 'prompt', pending: { kind: 'provider', providerId: 'browser' } });
    expect(
      evaluateAuthConsentGate({
        consented: false,
        dataMode: 'mock',
        pending: { kind: 'provider', providerId: 'browser' },
      }),
    ).toEqual({ action: 'proceed' });
  });

  it('wires AuthConsentSheet overlay contract and localized copy without CJK leakage or forbidden symbols', async () => {
    const bunFile = (
      globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }
    ).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
    const [authLoginSrc, consentSheetSrc] = await Promise.all([
      readRepoFile('src/components/ui/AuthLoginSheet.tsx'),
      readRepoFile('src/components/ui/AuthConsentSheet.tsx'),
    ]);

    expect(authLoginSrc).toContain('evaluateAuthConsentGate');
    expect(authLoginSrc).toContain('<AuthConsentSheet');
    expect(authLoginSrc).toContain('overlay={');
    expect(authLoginSrc).toContain('Keyboard.dismiss()');
    expect(authLoginSrc.match(/presentation="overlay"/g) ?? []).toHaveLength(1);
    expect(authLoginSrc).not.toContain('requireConsent');

    expect(consentSheetSrc).toContain('presentation="overlay"');
    expect(consentSheetSrc).toContain('overlayZIndex={910}');
    expect(consentSheetSrc).toContain('avoidKeyboard={false}');
    expect(consentSheetSrc).not.toContain('scrollable={false}');

    const newKeys = [
      'auth.consentSheetTitle',
      'auth.consentSheetLead',
      'auth.consentSheetMiddle',
      'auth.consentSheetTail',
      'auth.consentDecline',
      'auth.consentAgree',
    ] as const;
    for (const key of newKeys) {
      expect(consentSheetSrc).toContain(key);
      expect(ZH_CN_MESSAGES[key].trim().length).toBeGreaterThan(0);
      expect(EN_MESSAGES[key].trim().length).toBeGreaterThan(0);
      expect(ZH_CN_MESSAGES[key]).not.toMatch(/[·✦]/);
      expect(EN_MESSAGES[key]).not.toMatch(/[\u4e00-\u9fff·✦]/);
    }
    expect('auth.consentRequired' in ZH_CN_MESSAGES).toBe(false);
    expect('auth.consentRequired' in EN_MESSAGES).toBe(false);
  });

  it('localizes generic WeChat fallback name and routes CN deletion sheet through non-blocking overlay', async () => {
    expect(isGenericWeChatFallbackName('WeChat User')).toBe(true);
    expect(isGenericWeChatFallbackName('  wechat user  ')).toBe(true);
    expect(isGenericWeChatFallbackName('钟老')).toBe(false);
    expect(isGenericWeChatFallbackName('Alice')).toBe(false);
    expect(isGenericWeChatFallbackName('')).toBe(false);
    expect(isGenericWeChatFallbackName(null)).toBe(false);
    expect(ZH_CN_MESSAGES['me.wechatUserFallback']).toBe('微信用户');
    expect(EN_MESSAGES['me.wechatUserFallback']).toBe('WeChat User');
    expect(ZH_CN_MESSAGES['me.deleteAccountOpenWeb']).toBe('前往注销页面');
    expect(EN_MESSAGES['me.deleteAccountOpenWeb']).toBe('Open Deletion Page');

    const envMod = await import('../../../config/env');
    const prevEdition = process.env.EXPO_PUBLIC_APP_EDITION;
    const prevWebOrigin = process.env.EXPO_PUBLIC_WEB_ORIGIN;
    const prevDeletion = process.env.EXPO_PUBLIC_DATA_DELETION_URL;
    try {
      delete process.env.EXPO_PUBLIC_DATA_DELETION_URL;
      process.env.EXPO_PUBLIC_APP_EDITION = 'cn';
      process.env.EXPO_PUBLIC_WEB_ORIGIN = 'https://shuangziyun.cn';
      expect(envMod.getDataDeletionUrl()).toBe('https://shuangziyun.cn/delete-account');

      process.env.EXPO_PUBLIC_APP_EDITION = 'global';
      process.env.EXPO_PUBLIC_WEB_ORIGIN = 'https://starmiro.omnimux.ai';
      expect(envMod.getDataDeletionUrl()).toBe('https://starmiro.omnimux.ai/delete-account');

      process.env.EXPO_PUBLIC_DATA_DELETION_URL = 'https://shuangziyun.cn/custom-delete';
      expect(envMod.getDataDeletionUrl()).toBe('https://shuangziyun.cn/custom-delete');
    } finally {
      if (prevEdition === undefined) delete process.env.EXPO_PUBLIC_APP_EDITION;
      else process.env.EXPO_PUBLIC_APP_EDITION = prevEdition;
      if (prevWebOrigin === undefined) delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
      else process.env.EXPO_PUBLIC_WEB_ORIGIN = prevWebOrigin;
      if (prevDeletion === undefined) delete process.env.EXPO_PUBLIC_DATA_DELETION_URL;
      else process.env.EXPO_PUBLIC_DATA_DELETION_URL = prevDeletion;
    }

    const bunFile = (
      globalThis as unknown as {
        Bun: { file: (url: URL) => { text: () => Promise<string> } };
      }
    ).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
    const [meSrc, bottomSheetSrc] = await Promise.all([
      readRepoFile('app/me.tsx'),
      readRepoFile('src/components/ui/BottomSheetModal.tsx'),
    ]);
    expect(meSrc).toMatch(/<BottomSheetModal\s+presentation="overlay"\s+visible=\{deleteSheetOpen\}/);
    expect(meSrc).toContain('isGenericWeChatFallbackName(username)');
    expect(bottomSheetSrc).toContain("pointerEvents={props.visible ? 'auto' : 'none'}");
    expect(bottomSheetSrc).toContain('accessibilityViewIsModal={props.visible}');
  });

  it('hides Globe browser icon in CN Live sheet, guards device flow, and keeps CN auth copy browser-free', async () => {
    const bunFile = (
      globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }
    ).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
    const [authLoginSrc, authStoreSrc] = await Promise.all([
      readRepoFile('src/components/ui/AuthLoginSheet.tsx'),
      readRepoFile('src/stores/auth-store.ts'),
    ]);

    expect(authLoginSrc).not.toContain('Globe');
    expect(authLoginSrc).toContain("if (providerId === 'browser' && dataMode !== 'mock')");
    expect(authLoginSrc).toContain('{showBrowserButton ? (');
    expect(authStoreSrc).toContain('if (!getEditionCapabilities().supportsBrowserLogin)');
    expect(authStoreSrc).toContain("'store.auth.appleUnavailableCn'");

    for (const key of ['store.auth.appleUnavailableCn', 'store.auth.browserUnsupported'] as const) {
      expect(ZH_CN_MESSAGES[key].trim().length).toBeGreaterThan(0);
      expect(EN_MESSAGES[key].trim().length).toBeGreaterThan(0);
      expect(ZH_CN_MESSAGES[key]).not.toMatch(/[·✦]/);
      expect(EN_MESSAGES[key]).not.toMatch(/[\u4e00-\u9fff·✦]/);
    }
    expect(ZH_CN_MESSAGES['store.auth.appleUnavailableCn']).not.toMatch(/浏览器|网页/);
  });

  it('classifies and localizes transient auth transport disconnects cleanly', () => {
    expect(isTransientAuthNetworkError(new TypeError('Fetch failed: 网络连接已中断。'))).toBe(true);
    expect(isTransientAuthNetworkError(new Error('The network connection was lost.'))).toBe(true);
    expect(isTransientAuthNetworkError(new TypeError('Network request failed'))).toBe(true);
    expect(isTransientAuthNetworkError(new TypeError('Load failed'))).toBe(true);
    expect(isTransientAuthNetworkError(new Error('Error Domain=NSURLErrorDomain Code=-1005'))).toBe(true);
    expect(isTransientAuthNetworkError(new Error('Error Domain=NSURLErrorDomain Code=-1009'))).toBe(true);

    expect(isTransientAuthNetworkError(new GatewayError('http_400', 'http_400', 400))).toBe(false);
    expect(isTransientAuthNetworkError(new GatewayError('http_500', 'http_500', 500))).toBe(false);
    expect(isTransientAuthNetworkError(new RequestTimeoutError(12_000))).toBe(false);
    expect(isTransientAuthNetworkError(new Error('Error Domain=NSURLErrorDomain Code=-1001'))).toBe(false);
    expect(isTransientAuthNetworkError(new Error('Error Domain=NSURLErrorDomain Code=-999'))).toBe(false);
    expect(isTransientAuthNetworkError(new Error('Error Domain=NSURLErrorDomain Code=-1202'))).toBe(false);
    expect(isTransientAuthNetworkError(new Error('upload failed'))).toBe(false);
    expect(isTransientAuthNetworkError(new Error('payload failed'))).toBe(false);
    expect(isTransientAuthNetworkError({ name: 'AbortError', message: 'Fetch failed' })).toBe(false);
    const abortErr = new Error('The operation was aborted.');
    abortErr.name = 'AbortError';
    expect(isTransientAuthNetworkError(abortErr)).toBe(false);
    expect(isTransientAuthNetworkError(new Error('Invalid credentials'))).toBe(false);

    const zhLost = formatNativeAuthErrorMessage(
      new TypeError('Fetch failed: 网络连接已中断。'),
      'zh-CN',
      'cn',
    );
    expect(zhLost).toBe('网络波动导致连接中断，请再试一次');
    expect(zhLost.toLowerCase()).not.toContain('fetch failed');
    expect(zhLost).not.toContain('·');

    expect(
      formatNativeAuthErrorMessage(new TypeError('Network request failed'), 'zh-CN', 'cn'),
    ).toBe('网络连接异常，请检查网络后重试');
    expect(
      formatNativeAuthErrorMessage(new TypeError('Fetch failed: 网络连接已中断。'), 'en', 'global'),
    ).toBe('Network connection was interrupted. Please try again.');
  });

  it('retries once on pre-response transport disconnect and wires WeChat foreground settle', async () => {
    let calls = 0;
    const recovered = await runWithTransientAuthRetry(
      async () => {
        calls += 1;
        if (calls === 1) {
          throw new TypeError('Fetch failed: 网络连接已中断。');
        }
        return 'ok';
      },
      { enabled: true, delayMs: 0 },
    );
    expect(recovered).toBe('ok');
    expect(calls).toBe(2);

    calls = 0;
    await expect(
      runWithTransientAuthRetry(
        async () => {
          calls += 1;
          throw new GatewayError('invalid code', 'http_400', 400);
        },
        { enabled: true, delayMs: 0 },
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(calls).toBe(1);

    calls = 0;
    await expect(
      runWithTransientAuthRetry(
        async () => {
          calls += 1;
          throw new TypeError('Fetch failed: 网络连接已中断。');
        },
        { enabled: true, delayMs: 0 },
      ),
    ).rejects.toThrow('网络连接已中断');
    expect(calls).toBe(2);

    calls = 0;
    await expect(
      runWithTransientAuthRetry(
        async () => {
          calls += 1;
          throw new TypeError('Fetch failed: 网络连接已中断。');
        },
        { enabled: false, delayMs: 0 },
      ),
    ).rejects.toThrow('网络连接已中断');
    expect(calls).toBe(1);

    const bunFile = (
      globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }
    ).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
    const [mobileAuthSrc, authStoreSrc] = await Promise.all([
      readRepoFile('src/services/auth/mobile-native-auth.ts'),
      readRepoFile('src/stores/auth-store.ts'),
    ]);
    expect(mobileAuthSrc).toContain('runWithTransientAuthRetry');
    expect(mobileAuthSrc).toContain("'/api/user/auth/wechat-open/app'");
    expect(mobileAuthSrc.match(/retryTransientNetwork:\s*true/g)?.length).toBe(3);
    expect(authStoreSrc).toContain("AppState.currentState === 'background'");
    expect(authStoreSrc).toContain("nextState === 'active'");
  });

  it('localizes non-English iOS ASAuthorizationError strings and unmapped native Apple errors', () => {
    const zhUnavailable = '当前设备暂不可用 Apple 登录，请检查本机 Apple 账户设置或改用验证码登录';
    const zh1000Inputs = [
      '未能完成操作。（com.apple.AuthenticationServices.AuthorizationError错误1000。）',
      '未能完成操作。（com.apple.AuthenticationServices.AuthorizationError 错误 1000。）',
      '無法完成作業。（com.apple.AuthenticationServices.AuthorizationError錯誤1000。）',
      '操作を完了できませんでした。（com.apple.AuthenticationServices.AuthorizationErrorエラー1000。）',
      'Error Domain=com.apple.AuthenticationServices.AuthorizationError Code=1000 "(null)"',
    ];
    for (const raw of zh1000Inputs) {
      const msg = formatNativeAuthErrorMessage(new Error(raw), 'zh-CN', 'cn');
      expect(msg).toBe(zhUnavailable);
      expect(msg).not.toContain('AuthorizationError');
      expect(msg).not.toContain('1000');
      expect(msg).not.toMatch(/浏览器|网页|[·✦]/);
    }

    expect(
      formatNativeAuthErrorMessage(
        new Error('未能完成操作。（com.apple.AuthenticationServices.AuthorizationError错误1000。）'),
        'en',
        'global',
      ),
    ).toBe(
      'Apple sign-in is unavailable on this device. Check your Apple Account settings or use Google or email.',
    );
    expect(
      formatNativeAuthErrorMessage(
        new Error('未能完成操作。（com.apple.AuthenticationServices.AuthorizationError错误1000。）'),
        'en',
        'cn',
      ),
    ).toBe(
      'Apple sign-in is unavailable on this device. Check your Apple Account settings or use SMS or WeChat.',
    );

    expect(
      formatNativeAuthErrorMessage(
        new Error('未能完成操作。（com.apple.AuthenticationServices.AuthorizationError错误1004。）'),
        'zh-CN',
        'cn',
      ),
    ).toBe('Apple 登录请求失败，请检查网络后重试');
    expect(
      formatNativeAuthErrorMessage(
        new Error('未能完成操作。（com.apple.AuthenticationServices.AuthorizationError错误1004。）'),
        'en',
        'global',
      ),
    ).toBe('Apple sign-in request failed. Check your connection and try again.');

    for (const raw of [
      '未能完成操作。（com.apple.AuthenticationServices.AuthorizationError错误1002。）',
      '未能完成操作。（com.apple.AuthenticationServices.AuthorizationError错误1003。）',
      '未能完成操作。（com.apple.AuthenticationServices.AuthorizationError错误1005。）',
      '未能完成操作。（com.apple.AuthenticationServices.AuthorizationError错误10001。）',
    ]) {
      expect(formatNativeAuthErrorMessage(new Error(raw), 'zh-CN', 'cn')).toBe(
        'Apple 登录失败，请稍后重试',
      );
      expect(formatNativeAuthErrorMessage(new Error(raw), 'en', 'global')).toBe(
        'Apple sign-in failed. Please try again.',
      );
    }

    expect(
      formatNativeAuthErrorMessage(new Error('Apple authorization already in progress'), 'zh-CN', 'cn'),
    ).toBe('Apple 授权正在进行中，请稍候再试');
    expect(
      formatNativeAuthErrorMessage(new Error('Apple authorization already in progress'), 'en', 'global'),
    ).toBe('Apple sign-in is already in progress. Please wait a moment.');
    expect(
      formatNativeAuthErrorMessage(new Error('Apple authorization timed out'), 'zh-CN', 'cn'),
    ).toBe('Apple 授权已超时，请重试或改用验证码登录');
    expect(
      formatNativeAuthErrorMessage(new Error('Apple authorization timed out'), 'en', 'global'),
    ).toBe('Apple sign-in timed out. Please try again.');
  });

  it('persists keyboard-open OTP taps and dismisses keyboard on submit/provider actions', async () => {
    const bunFile = (
      globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }
    ).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
    const [sheetSrc, authLoginSrc] = await Promise.all([
      readRepoFile('src/components/ui/BottomSheetModal.tsx'),
      readRepoFile('src/components/ui/AuthLoginSheet.tsx'),
    ]);

    expect(sheetSrc).toContain("keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';");
    expect(sheetSrc).toContain("const keyboardShouldPersistTaps = props.keyboardShouldPersistTaps ?? 'handled';");
    expect(sheetSrc).toContain('keyboardShouldPersistTaps={keyboardShouldPersistTaps}');

    expect(authLoginSrc).toContain('keyboardShouldPersistTaps="always"');
    expect(authLoginSrc.match(/hitSlop=\{CODE_BTN_HIT_SLOP\}/g)).toHaveLength(2);
    expect(authLoginSrc).toMatch(/const executeOtpSubmit = async \(\) => \{\s*Keyboard\.dismiss\(\);/);
    expect(authLoginSrc).toMatch(
      /const executeProviderLogin = async \(providerId: AuthIconProviderId\) => \{\s*Keyboard\.dismiss\(\);/,
    );
    expect(authLoginSrc).not.toMatch(/const executeSendCode = async \(\) => \{\s*Keyboard\.dismiss\(\);/);
  });
});
