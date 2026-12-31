import type { AppLocale } from './app-edition';
import { isGenericWeChatFallbackName } from './auth-gate';

export const MAX_ACCOUNT_DISPLAY_NAME_LENGTH = 20;
const MAX_AVATAR_URL_BYTES = 512;

const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/g;
const WHITESPACE_OR_CONTROL_RE = /[\u0000-\u0020\u007F]/;

export function countDisplayNameChars(value: string): number {
  return Array.from(value).length;
}

export function normalizeAccountDisplayNameInput(raw: string): string {
  return raw.replace(CONTROL_CHAR_RE, ' ').replace(/\s+/g, ' ').trim();
}

export type DisplayNameValidationResult =
  | { ok: true; value: string }
  | { ok: false; code: 'empty' | 'too_long' };

export function validateAccountDisplayName(raw: string): DisplayNameValidationResult {
  const normalized = normalizeAccountDisplayNameInput(raw);
  const length = countDisplayNameChars(normalized);
  if (length === 0) {
    return { ok: false, code: 'empty' };
  }
  if (length > MAX_ACCOUNT_DISPLAY_NAME_LENGTH) {
    return { ok: false, code: 'too_long' };
  }
  return { ok: true, value: normalized };
}

export function isGenericAppleFallbackName(name: string | null | undefined): boolean {
  return typeof name === 'string' && name.trim().toLowerCase() === 'apple user';
}

export function isGenericGoogleFallbackName(name: string | null | undefined): boolean {
  return typeof name === 'string' && name.trim().toLowerCase() === 'google user';
}

export function isGenericEmailFallbackName(name: string | null | undefined): boolean {
  return typeof name === 'string' && name.trim().toLowerCase() === 'user';
}

function isDefaultEmailLocalPrefix(
  displayName: string,
  accountUsername: string,
  rawEmail: string | null | undefined,
): boolean {
  if (!rawEmail || !accountUsername.toLowerCase().startsWith('eml_')) {
    return false;
  }
  const atIndex = rawEmail.indexOf('@');
  if (atIndex <= 0) {
    return false;
  }
  const localPrefix = Array.from(rawEmail.slice(0, atIndex).trim())
    .slice(0, MAX_ACCOUNT_DISPLAY_NAME_LENGTH)
    .join('');
  return Boolean(localPrefix) && displayName.toLowerCase() === localPrefix.toLowerCase();
}

function isTruncatedMaskedEmail(displayName: string, emailMasked: string): boolean {
  if (countDisplayNameChars(emailMasked) <= MAX_ACCOUNT_DISPLAY_NAME_LENGTH) {
    return false;
  }
  const truncated = Array.from(emailMasked).slice(0, MAX_ACCOUNT_DISPLAY_NAME_LENGTH).join('');
  return displayName === truncated;
}

export function resolveAccountDisplayName(params: {
  isGuest: boolean;
  displayName: string | null | undefined;
  accountUsername: string | null | undefined;
  emailMasked?: string | null;
  rawEmail?: string | null;
  labels: {
    guest: string;
    accountFallback: string;
    wechatUserFallback: string;
    appleUserFallback: string;
    googleUserFallback: string;
  };
}): string {
  if (params.isGuest) {
    return params.labels.guest;
  }
  const cleanDisplay = typeof params.displayName === 'string' ? params.displayName.trim() : '';
  const cleanHandle =
    typeof params.accountUsername === 'string' ? params.accountUsername.trim() : '';
  const cleanEmailMasked =
    typeof params.emailMasked === 'string' ? params.emailMasked.trim() : '';
  if (
    cleanEmailMasked &&
    (!cleanDisplay ||
      cleanDisplay.toLowerCase() === cleanHandle.toLowerCase() ||
      isGenericAppleFallbackName(cleanDisplay) ||
      isGenericEmailFallbackName(cleanDisplay) ||
      isTruncatedMaskedEmail(cleanDisplay, cleanEmailMasked) ||
      isDefaultEmailLocalPrefix(cleanDisplay, cleanHandle, params.rawEmail))
  ) {
    return cleanEmailMasked;
  }
  if (!cleanDisplay && !cleanHandle) {
    return params.labels.accountFallback;
  }
  const candidate = cleanDisplay || cleanHandle;
  if (isGenericWeChatFallbackName(candidate)) {
    return params.labels.wechatUserFallback;
  }
  if (isGenericAppleFallbackName(candidate)) {
    return params.labels.appleUserFallback;
  }
  if (isGenericGoogleFallbackName(candidate)) {
    return params.labels.googleUserFallback;
  }
  return candidate;
}

export function resolveCopyableAccountId(params: {
  isGuest: boolean;
  accountUsername: string | null | undefined;
}): string | null {
  if (params.isGuest) return null;
  const trimmed = typeof params.accountUsername === 'string' ? params.accountUsername.trim() : '';
  return trimmed.length > 0 ? trimmed : null;
}

export function resolveAccountSubtitle(params: {
  isGuest: boolean;
  accountId: string | null;
  defaultIdentityName: string | null;
  labels: {
    accountId: (id: string) => string;
    defaultIdentity: (name: string) => string;
    identitiesHint: string;
  };
}): string {
  if (!params.isGuest && params.accountId) {
    return params.labels.accountId(params.accountId);
  }
  if (params.defaultIdentityName) {
    return params.labels.defaultIdentity(params.defaultIdentityName);
  }
  return params.labels.identitiesHint;
}

export function normalizeAccountAvatarUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_URL_BYTES) return null;
  if (WHITESPACE_OR_CONTROL_RE.test(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    return null;
  }
  const protocol = parsed.protocol.toLowerCase();
  const host = parsed.hostname.toLowerCase();
  if (protocol === 'http:') {
    const isWeChatCdn = host === 'thirdwx.qlogo.cn' || host === 'wx.qlogo.cn';
    if (!isWeChatCdn) {
      return null;
    }
    parsed.protocol = 'https:';
  } else if (protocol !== 'https:') {
    return null;
  }
  const normalized = parsed.toString();
  return normalized.length <= MAX_AVATAR_URL_BYTES ? normalized : null;
}

export function formatProfileUpdateError(err: unknown, locale: AppLocale): string {
  const status =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 0;
  const code =
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code.toLowerCase()
      : '';
  const rawMessage =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : '';
  const lower = rawMessage.toLowerCase();

  if (status === 404 || status === 501) {
    return locale === 'en'
      ? 'Name editing is not available on this server yet. Please try again later.'
      : '当前服务暂未支持端内修改名称，请稍后重试';
  }
  if (status === 401) {
    return locale === 'en'
      ? 'Your session has expired. Please sign in again.'
      : '登录状态已过期，请重新登录';
  }
  if (status === 429) {
    return locale === 'en'
      ? 'Too many changes. Please wait a moment and try again.'
      : '操作过于频繁，请稍后再试';
  }
  if (status === 408 || code === 'request_timeout' || lower.includes('request_timeout')) {
    return locale === 'en'
      ? 'Request timed out. Please try again.'
      : '网络请求超时，请稍后重试';
  }
  if (status === 400 || code === 'invalid_display_name') {
    return locale === 'en'
      ? `Enter a display name between 1 and ${MAX_ACCOUNT_DISPLAY_NAME_LENGTH} characters.`
      : `显示名称需为 1 到 ${MAX_ACCOUNT_DISPLAY_NAME_LENGTH} 个字且不含控制字符`;
  }
  return locale === 'en'
    ? 'Could not save your name. Check your connection and try again.'
    : '保存失败，请检查网络后重试';
}
