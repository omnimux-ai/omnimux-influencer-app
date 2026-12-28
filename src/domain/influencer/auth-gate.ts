import { resolveLocale, type AppLocale } from '@/domain/i18n';

export type LoginGateReason = 'generate' | 'session_expired' | 'account';
export type AuthIconProviderId = 'apple' | 'wechat' | 'browser';

export interface LoginGateCopy {
  title: string;
}

export function resolveVisibleAuthIconProviders(params: {
  platform: 'ios' | 'android' | 'web';
  dataMode: 'mock' | 'live';
}): AuthIconProviderId[] {
  if (params.platform === 'ios' || params.dataMode === 'mock') {
    return ['apple', 'wechat', 'browser'];
  }
  return ['wechat', 'browser'];
}

export interface NativeAuthUserSummary {
  id: number;
  username: string;
  display_name?: string;
  quota: number;
  phone_masked?: string;
  wechat_open_bound?: boolean;
  apple_bound?: boolean;
}

export type NativeAuthLoginOutcome =
  | {
      kind: 'authenticated';
      accessToken: string;
      tokenType: string;
      expiresAt: number;
      scopes: string[];
      user: NativeAuthUserSummary;
    }
  | {
      kind: 'mfa_required';
      message: string;
    };

export function normalizeCnMobileInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const stripped = digits.length > 11 && digits.startsWith('86') ? digits.slice(2) : digits;
  return stripped.slice(0, 11);
}

export function isValidCnMobile(raw: string): boolean {
  return /^1[3-9]\d{9}$/.test(normalizeCnMobileInput(raw));
}

export function isValidSmsOtpCode(raw: string): boolean {
  return /^\d{6}$/.test(raw.trim());
}

export function maskCnMobileDisplay(raw: string): string {
  const trimmed = raw.trim();
  if (/^1[3-9]\d{9}$/.test(trimmed)) {
    return `${trimmed.slice(0, 3)}****${trimmed.slice(7)}`;
  }
  const normalized = normalizeCnMobileInput(trimmed);
  if (/^1[3-9]\d{9}$/.test(normalized) && !trimmed.includes('*')) {
    return `${normalized.slice(0, 3)}****${normalized.slice(7)}`;
  }
  return trimmed;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function parseNativeAuthLoginResponse(
  raw: unknown,
  locale?: AppLocale,
): NativeAuthLoginOutcome {
  const isEn = resolveLocale(locale) === 'en';
  const root = asRecord(raw);
  const payload = asRecord(root?.data) ?? root;
  if (!payload) {
    throw new Error(isEn ? 'Unexpected sign-in response. Please try again.' : '登录响应异常，请稍后重试');
  }

  const accessToken =
    typeof payload.access_token === 'string' ? payload.access_token.trim() : '';
  const userObj = asRecord(payload.user);
  if (accessToken && userObj && typeof userObj.id === 'number') {
    const scopes = Array.isArray(payload.scopes)
      ? payload.scopes.filter((s): s is string => typeof s === 'string')
      : [];
    return {
      kind: 'authenticated',
      accessToken,
      tokenType: typeof payload.token_type === 'string' ? payload.token_type : 'Bearer',
      expiresAt: typeof payload.expires_at === 'number' ? payload.expires_at : 0,
      scopes,
      user: {
        id: userObj.id,
        username: typeof userObj.username === 'string' ? userObj.username : '',
        display_name:
          typeof userObj.display_name === 'string' ? userObj.display_name : undefined,
        quota: typeof userObj.quota === 'number' ? userObj.quota : 0,
        phone_masked:
          typeof userObj.phone_masked === 'string' ? userObj.phone_masked : undefined,
        wechat_open_bound:
          typeof userObj.wechat_open_bound === 'boolean'
            ? userObj.wechat_open_bound
            : undefined,
        apple_bound:
          typeof userObj.apple_bound === 'boolean' ? userObj.apple_bound : undefined,
      },
    };
  }

  const looksLikeMfaChallenge = Boolean(
    payload.require_verification ||
      payload.flow_token ||
      payload.challenge_id ||
      payload.challenge ||
      payload.methods ||
      payload.verification_methods ||
      payload.mfa_required ||
      payload.session_token,
  );
  if (looksLikeMfaChallenge) {
    return {
      kind: 'mfa_required',
      message: isEn
        ? 'Two-factor authentication is enabled. Please sign in via browser.'
        : '当前账号已开启双重验证，请使用浏览器授权登录',
    };
  }

  throw new Error(isEn ? 'Unexpected sign-in response. Please try again.' : '登录响应异常，请稍后重试');
}

const NATIVE_AUTH_ERROR_MAP: readonly (readonly [string, string, string])[] = [
  ['sms authentication is not enabled', '当前暂未开放手机验证码登录，请使用浏览器授权登录', 'SMS sign-in is unavailable. Use browser sign-in.'],
  ['too many requests, please try again later', '操作过于频繁，请稍后再试', 'Too many requests. Please try again later.'],
  ['verification code must be 6 digits', '请输入 6 位数字验证码', 'Enter the 6-digit verification code.'],
  ['verification code is incorrect or has expired', '验证码错误或已过期，请重新获取', 'Verification code is invalid or expired. Request a new one.'],
  ['two-factor authentication is required', '当前账号已开启双重验证，请使用浏览器授权登录', 'Two-factor authentication is required. Use browser sign-in.'],
  ['new user registration has been disabled by administrator', '当前暂未开放新用户注册', 'New registrations are currently closed.'],
  ['user has been banned', '该账号已被停用，请联系客服', 'This account has been suspended. Please contact support.'],
  ['user has been deleted', '该账号已注销', 'This account has been deleted.'],
  ['turnstile', '当前需完成安全校验，请使用浏览器授权登录', 'Security check required. Use browser sign-in.'],
  ['invalid parameters', '手机号或验证码格式不正确', 'Invalid phone number or verification code.'],
  ['failed to send verification code', '验证码发送失败，请稍后重试', 'Could not send verification code. Please try again.'],
  ['invalid credentials', '登录凭据无效或已过期，请重试', 'Invalid or expired credentials. Please try again.'],
  ['login and registration has not been enabled', '当前暂未开放该登录方式', 'This sign-in method is currently unavailable.'],
  ['apple authentication is not enabled', '当前暂未开放 Apple 登录，请使用验证码或网页授权登录', 'Apple Sign-In is unavailable. Use SMS or browser sign-in.'],
  ['apple identity token', 'Apple 登录凭据验证失败，请重试', 'Could not verify Apple Sign-In token. Please try again.'],
  ['invalid nonce', 'Apple 登录校验已过期，请重试', 'Apple Sign-In session expired. Please try again.'],
  ['wechat authentication is not enabled', '当前暂未开放微信登录，请使用验证码或网页授权登录', 'WeChat sign-in is unavailable. Use SMS or browser sign-in.'],
  ['wechat authorization already in progress', '微信授权正在进行中，请稍候再试', 'WeChat authorization is already in progress.'],
  ['failed to register wechat opensdk', '微信授权初始化失败，请使用验证码或网页授权登录', 'Could not initialize WeChat. Use SMS or browser sign-in.'],
  ['wechat app is not installed', '未检测到微信客户端，请使用验证码或网页授权登录', 'WeChat is not installed. Use SMS or browser sign-in.'],
  ['wechat opensdk is not linked', '当前版本暂未接入原生微信登录，请使用验证码或网页授权登录', 'Native WeChat sign-in is unavailable in this build.'],
  ['wechat authorization timed out', '微信授权已超时，请重试', 'WeChat authorization timed out. Please try again.'],
  ['failed to open wechat authorization', '拉起微信授权失败，请重试', 'Could not open WeChat authorization. Please try again.'],
  ['missing wechat authorization code', '未获取到微信授权凭据，请重试', 'WeChat authorization code missing. Please try again.'],
  ['missing wechat authorization state', '微信登录安全校验异常，请重试', 'WeChat security verification failed. Please try again.'],
  ['wechat authorization failed', '微信授权失败，请稍后重试', 'WeChat authorization failed. Please try again.'],
  ['authorizationerror error 1000', '当前设备暂不可用 Apple 登录，请检查本机 Apple 账户设置或改用验证码登录', 'Apple Sign-In is unavailable on this device. Check Apple Account settings or use SMS.'],
  ['authorizationerror error 1004', 'Apple 登录请求失败，请检查网络后重试', 'Apple Sign-In request failed. Check your connection and try again.'],
  ['request_timeout', '网络请求超时，请稍后重试', 'Request timed out. Please try again.'],
];

export function formatNativeAuthErrorMessage(err: unknown, locale?: AppLocale): string {
  const isEn = resolveLocale(locale) === 'en';
  const rawMessage =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : '';
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  const haystack = `${rawMessage}\n${code}`.toLowerCase();
  for (const [needle, zhText, enText] of NATIVE_AUTH_ERROR_MAP) {
    if (haystack.includes(needle)) {
      return isEn ? enText : zhText;
    }
  }

  const sanitized = rawMessage.replace(/·/g, ' ').trim();
  if (isEn) {
    if (sanitized && !/[\u4e00-\u9fff]/.test(sanitized)) {
      return sanitized;
    }
    return 'Sign-in failed. Please try again.';
  }
  if (sanitized && /[\u4e00-\u9fff]/.test(sanitized)) {
    return sanitized;
  }
  return '登录失败，请稍后重试';
}

export function requiresLoginForAction(state: {
  dataMode: 'mock' | 'live';
  isGuest: boolean;
  token: string | null;
}): boolean {
  return state.isGuest || (state.dataMode === 'live' && !state.token);
}

/**
 * Matches HTTP 401 only so 403 permission-denied errors on a valid session do not trigger a sign-out loop.
 */
export function isSessionExpiredError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    (err as { status?: unknown }).status === 401
  );
}

export function classifyDeviceBrowserResult(
  result: { type?: string } | null | undefined,
  platformOS: string,
): 'opened_async' | 'closed' | 'locked' {
  if (result?.type === 'locked') {
    return 'locked';
  }
  if (
    result?.type === 'opened' ||
    (platformOS === 'android' && result?.type !== 'cancel' && result?.type !== 'dismiss')
  ) {
    return 'opened_async';
  }
  return 'closed';
}

export function evaluateWeChatNativePrecheck(params: {
  loginBusy: boolean;
  dataMode: 'mock' | 'live';
  appId: string | null;
}): 'busy' | 'mock' | 'fallback_browser' | 'proceed' {
  if (params.loginBusy) return 'busy';
  if (params.dataMode === 'mock') return 'mock';
  if (!params.appId) return 'fallback_browser';
  return 'proceed';
}

export function validateWeChatNativeAuthResult(
  result: { status: string; code?: string; state?: string },
  expectedState: string,
  locale?: AppLocale,
): { ok: true; code: string } | { ok: false; cancelled?: boolean; error?: string } {
  const isEn = resolveLocale(locale) === 'en';
  if (result.status === 'cancelled') {
    return { ok: false, cancelled: true };
  }
  if (result.status === 'denied') {
    return { ok: false, error: isEn ? 'WeChat sign-in was denied' : '你已拒绝微信授权登录' };
  }
  const code = result.code?.trim() ?? '';
  if (result.status !== 'authorized' || !code) {
    return { ok: false, error: isEn ? 'WeChat authorization code missing. Please try again.' : '未获取到微信授权凭据，请重试' };
  }
  if (!result.state || result.state !== expectedState) {
    return { ok: false, error: isEn ? 'WeChat security verification failed. Please try again.' : '微信登录安全校验失败，请重试' };
  }
  return { ok: true, code };
}

export function resolveLoginGateCopy(
  reason: LoginGateReason,
  locale?: AppLocale,
): LoginGateCopy {
  const isEn = resolveLocale(locale) === 'en';
  if (reason === 'session_expired') {
    return {
      title: isEn ? 'Sign In Again' : '重新登录',
    };
  }
  return {
    title: isEn ? 'Sign In to Starmiro' : '登录星镜拍',
  };
}
