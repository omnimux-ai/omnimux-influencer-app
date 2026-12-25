export type LoginGateReason = 'generate' | 'session_expired' | 'account';
export type AuthIconProviderId = 'apple' | 'wechat' | 'browser';

export interface LoginGateCopy {
  title: string;
  cardDesc: string;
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

export function parseNativeAuthLoginResponse(raw: unknown): NativeAuthLoginOutcome {
  const root = asRecord(raw);
  const payload = asRecord(root?.data) ?? root;
  if (!payload) {
    throw new Error('登录响应异常，请稍后重试');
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
      message: '当前账号已开启双重验证，请使用浏览器授权登录',
    };
  }

  throw new Error('登录响应异常，请稍后重试');
}

const NATIVE_AUTH_ERROR_MAP: readonly (readonly [string, string])[] = [
  ['sms authentication is not enabled', '当前暂未开放手机验证码登录，请使用浏览器授权登录'],
  ['too many requests, please try again later', '操作过于频繁，请稍后再试'],
  ['verification code must be 6 digits', '请输入 6 位数字验证码'],
  ['verification code is incorrect or has expired', '验证码错误或已过期，请重新获取'],
  ['two-factor authentication is required', '当前账号已开启双重验证，请使用浏览器授权登录'],
  ['new user registration has been disabled by administrator', '当前暂未开放新用户注册'],
  ['user has been banned', '该账号已被停用，请联系客服'],
  ['user has been deleted', '该账号已注销'],
  ['turnstile', '当前需完成安全校验，请使用浏览器授权登录'],
  ['invalid parameters', '手机号或验证码格式不正确'],
  ['failed to send verification code', '验证码发送失败，请稍后重试'],
  ['invalid credentials', '登录凭据无效或已过期，请重试'],
  ['login and registration has not been enabled', '当前暂未开放该登录方式'],
  ['apple authentication is not enabled', '当前暂未开放 Apple 登录，请使用验证码或网页授权登录'],
  ['apple identity token', 'Apple 登录凭据验证失败，请重试'],
  ['invalid nonce', 'Apple 登录校验已过期，请重试'],
  ['wechat authentication is not enabled', '当前暂未开放微信登录，请使用验证码或网页授权登录'],
  ['authorizationerror error 1000', '当前设备暂不可用 Apple 登录，请检查本机 Apple 账户设置或改用验证码登录'],
  ['authorizationerror error 1004', 'Apple 登录请求失败，请检查网络后重试'],
  ['request_timeout', '网络请求超时，请稍后重试'],
];

export function formatNativeAuthErrorMessage(err: unknown): string {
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
  for (const [needle, localized] of NATIVE_AUTH_ERROR_MAP) {
    if (haystack.includes(needle)) {
      return localized;
    }
  }

  const sanitized = rawMessage.replace(/·/g, ' ').trim();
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

export function resolveLoginGateCopy(reason: LoginGateReason): LoginGateCopy {
  if (reason === 'session_expired') {
    return {
      title: '重新登录',
      cardDesc: '登录状态已过期，重新登录即可继续',
    };
  }
  if (reason === 'account') {
    return {
      title: '登录星镜拍',
      cardDesc: '登录后同步形象、作品与星钻',
    };
  }
  return {
    title: '登录星镜拍',
    cardDesc: '当前内容已保留，登录后即可生成',
  };
}
