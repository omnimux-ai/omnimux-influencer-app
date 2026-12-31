import { getEditionCapabilitiesFor, type AppEdition, type AppLocale } from './app-edition';
import { isRequestTimeoutError } from './network-resilience';

export type LoginGateReason = 'generate' | 'session_expired' | 'account';
export type AuthIconProviderId = 'apple' | 'google' | 'wechat' | 'browser';

export type PendingAuthConsentAction =
  | { kind: 'send_code' }
  | { kind: 'submit_otp' }
  | { kind: 'provider'; providerId: AuthIconProviderId };

export type AuthConsentGateDecision =
  | { action: 'proceed' }
  | { action: 'prompt'; pending: PendingAuthConsentAction };

export function evaluateAuthConsentGate(params: {
  consented: boolean;
  dataMode: 'mock' | 'live';
  pending: PendingAuthConsentAction;
}): AuthConsentGateDecision {
  if (params.consented) {
    return { action: 'proceed' };
  }
  // Preserve mock-mode one-click test account shortcut (`UserCheck` / browser icon)
  // while requiring consent for all Live triggers and non-browser Mock triggers.
  if (
    params.dataMode === 'mock' &&
    params.pending.kind === 'provider' &&
    params.pending.providerId === 'browser'
  ) {
    return { action: 'proceed' };
  }
  return { action: 'prompt', pending: params.pending };
}

export interface LoginGateCopy {
  title: string;
}

export function resolveVisibleAuthIconProviders(params: {
  platform: 'ios' | 'android' | 'web';
  dataMode: 'mock' | 'live';
  edition?: AppEdition;
}): AuthIconProviderId[] {
  const edition = params.edition ?? 'cn';
  const capabilities = getEditionCapabilitiesFor(edition);
  const includeBrowser = capabilities.supportsBrowserLogin || params.dataMode === 'mock';
  if (edition === 'global') {
    const list: AuthIconProviderId[] = [];
    if (params.platform === 'ios' || params.dataMode === 'mock') {
      list.push('apple');
    }
    list.push('google');
    if (includeBrowser) {
      list.push('browser');
    }
    return list;
  }
  const list: AuthIconProviderId[] = [];
  if (params.platform === 'ios' || params.dataMode === 'mock') {
    list.push('apple');
  }
  list.push('wechat');
  if (includeBrowser) {
    list.push('browser');
  }
  return list;
}

export interface NativeAuthUserSummary {
  id: number;
  username: string;
  display_name?: string;
  avatar_url?: string;
  quota: number;
  phone_masked?: string;
  email_masked?: string;
  wechat_open_bound?: boolean;
  google_bound?: boolean;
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

export function normalizeEmailInput(raw: string): string {
  return raw.trim().toLowerCase();
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmailAddress(raw: string): boolean {
  const normalized = normalizeEmailInput(raw);
  if (!normalized || normalized.length > 254) {
    return false;
  }
  return SIMPLE_EMAIL_RE.test(normalized);
}

export function maskEmailDisplay(raw: string): string {
  const normalized = normalizeEmailInput(raw);
  const atIndex = normalized.indexOf('@');
  if (atIndex <= 0) {
    return normalized;
  }
  const local = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);
  if (!domain) {
    return normalized;
  }
  if (local.includes('*')) {
    return normalized;
  }
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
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
  locale: AppLocale = 'zh-CN',
  edition: AppEdition = 'cn',
): NativeAuthLoginOutcome {
  const root = asRecord(raw);
  const payload = asRecord(root?.data) ?? root;
  if (!payload) {
    throw new Error(
      locale === 'en'
        ? 'Unexpected sign-in response. Please try again.'
        : '登录响应异常，请稍后重试',
    );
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
        avatar_url:
          typeof userObj.avatar_url === 'string' ? userObj.avatar_url : undefined,
        quota: typeof userObj.quota === 'number' ? userObj.quota : 0,
        phone_masked:
          typeof userObj.phone_masked === 'string' ? userObj.phone_masked : undefined,
        email_masked:
          typeof userObj.email_masked === 'string' ? userObj.email_masked : undefined,
        wechat_open_bound:
          typeof userObj.wechat_open_bound === 'boolean'
            ? userObj.wechat_open_bound
            : undefined,
        google_bound:
          typeof userObj.google_bound === 'boolean' ? userObj.google_bound : undefined,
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
    const supportsBrowser = getEditionCapabilitiesFor(edition).supportsBrowserLogin;
    return {
      kind: 'mfa_required',
      message:
        locale === 'en'
          ? supportsBrowser
            ? 'Two-factor authentication is enabled. Please sign in via browser.'
            : 'Two-factor authentication is enabled. Please use another sign-in method or contact support.'
          : supportsBrowser
            ? '当前账号已开启双重验证，请使用浏览器授权登录'
            : '当前账号已开启双重验证，请更换其他登录方式或联系客服',
    };
  }

  throw new Error(
    locale === 'en'
      ? 'Unexpected sign-in response. Please try again.'
      : '登录响应异常，请稍后重试',
  );
}

export const NATIVE_AUTH_ERROR_MAP_ZH: readonly (readonly [string, string])[] = [
  ['sms authentication is not enabled', '当前暂未开放手机验证码登录，请使用浏览器授权登录'],
  ['email authentication is not enabled', '当前暂未开放邮箱验证码登录，请使用浏览器授权登录'],
  ['google authentication is not enabled', '当前暂未开放 Google 登录，请使用邮箱或浏览器授权登录'],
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
  ['multiple accounts share this email', '该邮箱关联了多个账号，请使用浏览器授权登录'],
  ['not allowed by the administrator', '该邮箱域名暂不支持登录，请更换邮箱或使用其他方式'],
  ['wechat login and registration has not been enabled', '当前暂未开放微信登录，请改用手机号验证码或 Apple 登录'],
  ['login and registration has not been enabled', '当前暂未开放该登录方式'],
  ['apple authentication is not enabled', '当前暂未开放 Apple 登录，请使用验证码或网页授权登录'],
  ['apple identity token', 'Apple 登录凭据验证失败，请重试'],
  ['google id token', 'Google 登录凭据验证失败，请重试'],
  ['invalid nonce', 'Apple 登录校验已过期，请重试'],
  ['wechat authentication is not enabled', '当前暂未开放微信登录，请改用手机号验证码或 Apple 登录'],
  ['wechat app id is not configured', '当前安装包未配置微信登录参数，请改用手机号验证码或 Apple 登录'],
  ['wechat native login is unsupported on this platform', '当前设备暂不支持拉起微信登录，请改用手机号验证码登录'],
  ['wechat authorization already in progress', '微信授权正在进行中，请稍候再试'],
  ['failed to register wechat opensdk', '微信登录初始化失败，请改用手机号验证码或 Apple 登录'],
  ['wechat app is not installed', '未检测到微信客户端，请安装微信或改用手机号验证码登录'],
  ['wechat opensdk is not linked', '当前安装包暂未集成微信登录，请改用手机号验证码或 Apple 登录'],
  ['wechat authorization timed out', '微信授权已超时，请重试或改用手机号验证码登录'],
  ['failed to open wechat authorization', '拉起微信失败，请确认已安装微信后重试，或改用手机号验证码登录'],
  ['missing wechat authorization code', '未获取到微信授权凭据，请重试'],
  ['missing wechat authorization state', '微信登录安全校验异常，请重试'],
  ['wechat authorization failed', '微信授权失败，请稍后重试'],
  ['apple authorization already in progress', 'Apple 授权正在进行中，请稍候再试'],
  ['apple authorization timed out', 'Apple 授权已超时，请重试或改用验证码登录'],
  ['http_404', '当前登录方式暂未开放，请使用 Apple 或浏览器授权登录'],
  ['http_501', '当前登录方式暂未开放，请使用 Apple 或浏览器授权登录'],
  ['invalid url', '当前登录方式暂未开放，请使用 Apple 或浏览器授权登录'],
  ['request_timeout', '网络请求超时，请稍后重试'],
  ['网络连接已中断', '网络波动导致连接中断，请再试一次'],
  ['network connection was lost', '网络波动导致连接中断，请再试一次'],
  ['fetch failed', '网络波动导致连接中断，请再试一次'],
  ['network request failed', '网络连接异常，请检查网络后重试'],
  ['load failed', '网络连接异常，请检查网络后重试'],
  ['似乎已断开与互联网的连接', '当前网络不可用，请检查网络后重试'],
  ['the internet connection appears to be offline', '当前网络不可用，请检查网络后重试'],
];

const NATIVE_AUTH_ERROR_MAP_EN: readonly (readonly [string, string])[] = [
  ['email authentication is not enabled', 'Email code sign-in is not available right now. Try Apple, Google, or browser sign-in.'],
  ['google authentication is not enabled', 'Google sign-in is not available right now. Try Apple, email, or browser sign-in.'],
  ['sms authentication is not enabled', 'SMS sign-in is not available in this edition.'],
  ['too many requests, please try again later', 'Too many requests. Please try again in a moment.'],
  ['verification code must be 6 digits', 'Enter the 6-digit verification code.'],
  ['verification code is incorrect or has expired', 'Verification code is invalid or expired. Request a new code.'],
  ['two-factor authentication is required', 'Two-factor authentication is enabled. Please sign in via browser.'],
  ['new user registration has been disabled by administrator', 'New account sign-ups are temporarily disabled.'],
  ['user has been banned', 'This account has been suspended. Please contact support.'],
  ['user has been deleted', 'This account has been deleted.'],
  ['turnstile', 'Additional security verification is required. Please sign in via browser.'],
  ['invalid parameters', 'Check your email address or verification code and try again.'],
  ['failed to send verification code', 'Unable to send verification code. Please try again shortly.'],
  ['invalid credentials', 'Sign-in credentials are invalid or expired. Please try again.'],
  ['login and registration has not been enabled', 'This sign-in option is currently unavailable.'],
  ['apple authentication is not enabled', 'Apple sign-in is not available right now. Try Google, email, or browser sign-in.'],
  ['apple identity token', 'Could not verify your Apple sign-in. Please try again.'],
  ['google id token', 'Could not verify your Google sign-in. Please try again.'],
  ['invalid nonce', 'Sign-in session expired. Please try again.'],
  ['apple authorization already in progress', 'Apple sign-in is already in progress. Please wait a moment.'],
  ['apple authorization timed out', 'Apple sign-in timed out. Please try again.'],
  ['http_404', 'This sign-in method is not enabled yet. Please use Apple or browser sign-in.'],
  ['http_501', 'This sign-in method is not enabled yet. Please use Apple or browser sign-in.'],
  ['invalid url', 'This sign-in method is not enabled yet. Please use Apple or browser sign-in.'],
  ['multiple accounts share this email', 'Multiple accounts share this email. Please sign in via browser.'],
  ['not allowed by the administrator', 'This email domain is not allowed. Try another email or sign-in method.'],
  ['request_timeout', 'Request timed out. Please try again.'],
  ['network connection was lost', 'Network connection was interrupted. Please try again.'],
  ['fetch failed', 'Network connection was interrupted. Please try again.'],
  ['network request failed', 'Network connection error. Check your connection and try again.'],
  ['load failed', 'Network connection error. Check your connection and try again.'],
  ['the internet connection appears to be offline', 'You appear to be offline. Check your connection and try again.'],
];

const TRANSIENT_AUTH_NETWORK_NEEDLES: readonly string[] = [
  '网络连接已中断',
  'network connection was lost',
  'fetch failed',
  'network request failed',
  '似乎已断开与互联网的连接',
  'the internet connection appears to be offline',
  'socket is not connected',
  'connection reset',
];

const LOAD_FAILED_RE = /\bload failed\b/i;
const NSURL_TRANSIENT_DISCONNECT_RE = /nsurlerrordomain[^\n\d-]{0,16}(?:code\s*=?\s*|error\s+)?(-1005|-1009|-1004)\b/i;

/**
 * Matches pre-response transport disconnects (such as iOS dropping a backgrounded keep-alive socket)
 * so OAuth code/token exchange can safely retry once without retrying HTTP responses, timeouts, or aborts.
 */
export function isTransientAuthNetworkError(err: unknown): boolean {
  if (!err || isRequestTimeoutError(err)) {
    return false;
  }
  if (
    typeof err === 'object' &&
    'status' in err &&
    typeof (err as { status?: unknown }).status === 'number' &&
    (err as { status: number }).status > 0
  ) {
    return false;
  }
  if (
    typeof err === 'object' &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  ) {
    return false;
  }
  const rawMessage =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : '';
  const lower = rawMessage.toLowerCase();
  if (!lower) {
    return false;
  }
  return (
    TRANSIENT_AUTH_NETWORK_NEEDLES.some((needle) => lower.includes(needle)) ||
    LOAD_FAILED_RE.test(lower) ||
    NSURL_TRANSIENT_DISCONNECT_RE.test(lower)
  );
}

/**
 * Executes a single pre-response network call with at most one retry when a transient
 * transport disconnect occurs (never retrying HTTP error responses, timeouts, or aborts).
 */
export async function runWithTransientAuthRetry<T>(
  operation: () => Promise<T>,
  opts?: { enabled?: boolean; delayMs?: number },
): Promise<T> {
  const maxAttempts = opts?.enabled ? 2 : 1;
  const delayMs = opts?.delayMs ?? 350;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (err) {
      if (attempt < maxAttempts && isTransientAuthNetworkError(err)) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw new Error('request_timeout');
}

const NATIVE_AUTH_ERROR_OVERRIDES_ZH_NO_BROWSER: Readonly<Record<string, string>> = {
  'sms authentication is not enabled': '当前暂未开放手机验证码登录，请改用 Apple 或微信登录',
  'email authentication is not enabled': '当前暂未开放邮箱验证码登录，请改用手机号验证码、Apple 或微信登录',
  'google authentication is not enabled': '当前暂未开放 Google 登录，请改用手机号验证码、Apple 或微信登录',
  'two-factor authentication is required': '当前账号已开启双重验证，请更换其他登录方式或联系客服',
  turnstile: '当前需完成安全校验，请稍后重试或更换其他登录方式',
  'multiple accounts share this email': '该邮箱关联了多个账号，请更换其他登录方式或联系客服',
  'apple authentication is not enabled': '当前暂未开放 Apple 登录，请改用手机号验证码或微信登录',
  http_404: '当前登录方式暂未开放，请改用手机号验证码、Apple 或微信登录',
  http_501: '当前登录方式暂未开放，请改用手机号验证码、Apple 或微信登录',
  'invalid url': '当前登录方式暂未开放，请改用手机号验证码、Apple 或微信登录',
};

const APPLE_AUTH_ERROR_1000_RE = /authorizationerror[^\n\d]{0,20}1000(?!\d)/i;
const APPLE_AUTH_ERROR_1004_RE = /authorizationerror[^\n\d]{0,20}1004(?!\d)/i;
const APPLE_AUTH_ERROR_OTHER_RE = /authorizationerror[^\n\d]{0,20}(1002|1003|1005)(?!\d)/i;
const APPLE_AUTH_ERROR_DOMAIN_RE = /com\.apple\.authenticationservices\.authorizationerror/i;

export function formatNativeAuthErrorMessage(
  err: unknown,
  locale: AppLocale = 'zh-CN',
  edition: AppEdition = 'cn',
): string {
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
  if (APPLE_AUTH_ERROR_1000_RE.test(haystack)) {
    if (locale === 'en') {
      return edition === 'cn'
        ? 'Apple sign-in is unavailable on this device. Check your Apple Account settings or use SMS or WeChat.'
        : 'Apple sign-in is unavailable on this device. Check your Apple Account settings or use Google or email.';
    }
    return '当前设备暂不可用 Apple 登录，请检查本机 Apple 账户设置或改用验证码登录';
  }
  if (APPLE_AUTH_ERROR_1004_RE.test(haystack)) {
    return locale === 'en'
      ? 'Apple sign-in request failed. Check your connection and try again.'
      : 'Apple 登录请求失败，请检查网络后重试';
  }
  if (APPLE_AUTH_ERROR_OTHER_RE.test(haystack) || APPLE_AUTH_ERROR_DOMAIN_RE.test(haystack)) {
    return locale === 'en'
      ? 'Apple sign-in failed. Please try again.'
      : 'Apple 登录失败，请稍后重试';
  }
  const supportsBrowser = getEditionCapabilitiesFor(edition).supportsBrowserLogin;
  const table = locale === 'en' ? NATIVE_AUTH_ERROR_MAP_EN : NATIVE_AUTH_ERROR_MAP_ZH;
  for (const [needle, localized] of table) {
    if (haystack.includes(needle)) {
      if (
        locale !== 'en' &&
        !supportsBrowser &&
        Object.prototype.hasOwnProperty.call(NATIVE_AUTH_ERROR_OVERRIDES_ZH_NO_BROWSER, needle)
      ) {
        return NATIVE_AUTH_ERROR_OVERRIDES_ZH_NO_BROWSER[needle];
      }
      return localized;
    }
  }

  const sanitized = rawMessage.replace(/·/g, ' ').replace(/✦/g, ' ').trim();
  if (locale === 'en') {
    if (sanitized && !/[\u4e00-\u9fff]/.test(sanitized) && sanitized.length <= 140) {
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

const WECHAT_SCHEME_URL_RE = /^wx[0-9a-f]{16}:/i;

export function isWeChatAuthCallbackUrl(
  url: string | null | undefined,
  opts?: { appId?: string | null; universalLink?: string | null },
): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (WECHAT_SCHEME_URL_RE.test(trimmed)) {
    return true;
  }
  const configuredAppId = opts?.appId?.trim().toLowerCase();
  if (configuredAppId && trimmed.toLowerCase().startsWith(`${configuredAppId}:`)) {
    return true;
  }
  if (/^\/wechat(?:\/|$|\?)/.test(trimmed)) {
    return true;
  }
  const universalLink = opts?.universalLink?.trim();
  if (universalLink) {
    try {
      const configured = new URL(universalLink);
      const incoming = new URL(trimmed);
      const basePath = `${configured.pathname.replace(/\/+$/, '')}/`;
      if (
        incoming.origin.toLowerCase() === configured.origin.toLowerCase() &&
        incoming.pathname.startsWith(basePath)
      ) {
        return true;
      }
    } catch {
      // Ignore malformed URLs and let Expo Router handle them normally.
    }
  }
  return false;
}

export function evaluateWeChatNativePrecheck(params: {
  loginBusy: boolean;
  dataMode: 'mock' | 'live';
  appId: string | null;
}): 'busy' | 'mock' | 'unconfigured' | 'proceed' {
  if (params.loginBusy) return 'busy';
  if (params.dataMode === 'mock') return 'mock';
  if (!params.appId) return 'unconfigured';
  return 'proceed';
}

export function validateWeChatNativeAuthResult(
  result: { status: string; code?: string; state?: string },
  expectedState: string,
): { ok: true; code: string } | { ok: false; cancelled?: boolean; error?: string } {
  if (result.status === 'cancelled') {
    return { ok: false, cancelled: true };
  }
  if (result.status === 'denied') {
    return { ok: false, error: '你已拒绝微信授权登录' };
  }
  const code = result.code?.trim() ?? '';
  if (result.status !== 'authorized' || !code) {
    return { ok: false, error: '未获取到微信授权凭据，请重试' };
  }
  if (!result.state || result.state !== expectedState) {
    return { ok: false, error: '微信登录安全校验失败，请重试' };
  }
  return { ok: true, code };
}

export function resolveLoginGateCopy(
  reason: LoginGateReason,
  edition: AppEdition = 'cn',
  locale: AppLocale = 'zh-CN',
): LoginGateCopy {
  if (reason === 'session_expired') {
    return {
      title: locale === 'en' ? 'Sign in again' : '重新登录',
    };
  }
  if (edition === 'global') {
    return {
      title: locale === 'en' ? 'Sign in to Starmiro' : '登录 Starmiro',
    };
  }
  return {
    title: '登录星镜拍',
  };
}

export function isGenericWeChatFallbackName(name: string | null | undefined): boolean {
  return typeof name === 'string' && name.trim().toLowerCase() === 'wechat user';
}
