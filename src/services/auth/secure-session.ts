import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { getApiBaseUrl, getAppEdition } from '@/config/env';
import { tActive } from '@/i18n/translate';
import {
  normalizeAccountOrigin,
  normalizeStoredAccountKey,
  type AccountStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  DEFAULT_READ_TIMEOUT_MS,
  fetchWithTimeout,
  isRequestTimeoutError,
} from '@/domain/influencer/network-resilience';
import {
  openWebUrl,
  readWebStorage,
  removeWebStorage,
  writeWebStorage,
} from '@/services/web/web-storage';

const SESSION_KEY = 'xingjingpai_session_v1';
const TOKEN_KEY = 'xingjingpai_bearer_token';
const ACCOUNT_KEY = 'xingjingpai_account_key';
const TOKEN_ORIGIN_KEY = 'xingjingpai_token_origin';

const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export interface StoredSessionRecord {
  token: string | null;
  accountKey: AccountStorageScope | null;
  tokenOrigin: string | null;
}

function parseStoredSessionJson(raw: string | null | undefined): StoredSessionRecord | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as {
      token?: unknown;
      accountKey?: unknown;
      tokenOrigin?: unknown;
    } | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const token =
      typeof parsed.token === 'string' && parsed.token.trim().length > 0 ? parsed.token : null;
    if (!token) return null;
    return {
      token,
      accountKey:
        typeof parsed.accountKey === 'string'
          ? normalizeStoredAccountKey(parsed.accountKey)
          : null,
      tokenOrigin:
        typeof parsed.tokenOrigin === 'string'
          ? normalizeAccountOrigin(parsed.tokenOrigin)
          : null,
    };
  } catch {
    return null;
  }
}

async function readItemRaw(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return readWebStorage(key);
  }
  try {
    return await SecureStore.getItemAsync(key, SECURE_OPTIONS);
  } catch {
    return null;
  }
}

async function writeItemRaw(key: string, value: string | null): Promise<void> {
  if (value === null) {
    if (Platform.OS === 'web') {
      removeWebStorage(key);
      return;
    }
    try {
      await SecureStore.deleteItemAsync(key, SECURE_OPTIONS);
    } catch {
      // Ignore deletion misses on fresh devices.
    }
    return;
  }
  if (Platform.OS === 'web') {
    writeWebStorage(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value, SECURE_OPTIONS);
}

async function writeCombinedSession(record: StoredSessionRecord): Promise<void> {
  if (!record.token) {
    await writeItemRaw(SESSION_KEY, null);
    return;
  }
  const payload = JSON.stringify({
    token: record.token,
    accountKey: record.accountKey,
    tokenOrigin: record.tokenOrigin,
  });
  await writeItemRaw(SESSION_KEY, payload);
}

/** Reads token, accountKey, and tokenOrigin in a single Keychain lookup with legacy fallback. */
export async function readStoredSession(): Promise<StoredSessionRecord> {
  const combined = parseStoredSessionJson(await readItemRaw(SESSION_KEY));
  if (combined) {
    return combined;
  }
  const [token, rawAccountKey, rawTokenOrigin] = await Promise.all([
    readItemRaw(TOKEN_KEY),
    readItemRaw(ACCOUNT_KEY),
    readItemRaw(TOKEN_ORIGIN_KEY),
  ]);
  const legacy: StoredSessionRecord = {
    token: token && token.trim().length > 0 ? token : null,
    accountKey: normalizeStoredAccountKey(rawAccountKey),
    tokenOrigin: normalizeAccountOrigin(rawTokenOrigin),
  };
  if (legacy.token) {
    void writeCombinedSession(legacy).catch(() => undefined);
  }
  return legacy;
}

export async function readStoredToken(): Promise<string | null> {
  return (await readStoredSession()).token;
}

export async function readStoredAccountKey(): Promise<AccountStorageScope | null> {
  return (await readStoredSession()).accountKey;
}

export async function writeStoredAccountKey(
  accountKey: string | null | undefined,
): Promise<void> {
  const normalized = normalizeStoredAccountKey(accountKey);
  const current = await readStoredSession();
  if (current.token) {
    await writeCombinedSession({ ...current, accountKey: normalized });
  }
  await writeItemRaw(ACCOUNT_KEY, normalized);
}

export async function readStoredTokenOrigin(): Promise<string | null> {
  return (await readStoredSession()).tokenOrigin;
}

export async function writeStoredTokenOrigin(
  origin: string | null | undefined,
): Promise<void> {
  const normalized = normalizeAccountOrigin(origin);
  const current = await readStoredSession();
  if (current.token) {
    await writeCombinedSession({ ...current, tokenOrigin: normalized });
  }
  await writeItemRaw(TOKEN_ORIGIN_KEY, normalized);
}

export async function writeStoredToken(
  token: string,
  accountKey?: string | null,
  tokenOrigin?: string | null,
): Promise<void> {
  const normalizedAccountKey = normalizeStoredAccountKey(accountKey ?? null);
  const normalizedOrigin = normalizeAccountOrigin(
    tokenOrigin === undefined ? getApiBaseUrl() : tokenOrigin,
  );
  await writeCombinedSession({
    token,
    accountKey: normalizedAccountKey,
    tokenOrigin: normalizedOrigin,
  });
  await Promise.all([
    writeItemRaw(TOKEN_KEY, null),
    writeItemRaw(ACCOUNT_KEY, null),
    writeItemRaw(TOKEN_ORIGIN_KEY, null),
  ]);
}

export async function clearStoredToken(): Promise<void> {
  await Promise.all([
    writeItemRaw(SESSION_KEY, null),
    writeItemRaw(TOKEN_KEY, null),
    writeItemRaw(ACCOUNT_KEY, null),
    writeItemRaw(TOKEN_ORIGIN_KEY, null),
  ]);
}

export interface DeviceCodeStart {
  device_code: string;
  user_code: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}

export async function startDeviceLogin(opts?: {
  scopeProfile?: 'personal' | 'influencer_admin';
}): Promise<DeviceCodeStart> {
  let res: Response;
  const brand = getAppEdition() === 'global' ? 'Starmiro' : '星镜拍';
  const payload: Record<string, string> = {
    client_name: Platform.OS === 'web' ? `${brand} H5` : `${brand} iOS/Android App`,
  };
  if (opts?.scopeProfile === 'influencer_admin') {
    payload.scope_profile = 'influencer_admin';
  }
  try {
    res = await fetchWithTimeout(
      `${getApiBaseUrl()}/api/user/device/code`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      15_000,
    );
  } catch (error) {
    if (isRequestTimeoutError(error)) {
      throw new Error(tActive('store.auth.deviceLoginTimeout'));
    }
    throw error;
  }
  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    data?: DeviceCodeStart;
  };
  if (!res.ok || !body.success || !body.data) {
    throw new Error(body.message || tActive('store.auth.deviceLoginFailed'));
  }
  return body.data;
}

export async function openDeviceLoginBrowser(
  verificationUrl: string,
): Promise<WebBrowser.WebBrowserResult> {
  if (Platform.OS === 'web') {
    openWebUrl(verificationUrl);
    return { type: 'opened' as WebBrowser.WebBrowserResultType };
  }
  return await WebBrowser.openBrowserAsync(verificationUrl);
}

export async function dismissDeviceLoginBrowser(): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  try {
    await WebBrowser.dismissBrowser();
  } catch {
    // Ignore when Safari controller is already closed.
  }
}

export type DeviceTokenPollResult =
  | { status: 'approved'; token: string }
  | { status: 'pending'; slowDown?: boolean }
  | { status: 'denied'; message: string };

export async function checkDeviceLoginTokenOnce(deviceCode: string): Promise<DeviceTokenPollResult> {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/api/user/device/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device_code: deviceCode,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }),
    },
    DEFAULT_READ_TIMEOUT_MS,
  );
  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    code?: string;
    message?: string;
    access_token?: string;
    token?: string;
    data?: { access_token?: string; token?: string };
  };
  const token = body.data?.access_token ?? body.data?.token ?? body.access_token ?? body.token;
  if (body.success && token) {
    return { status: 'approved', token };
  }
  if (body.code === 'authorization_pending' || body.code === 'slow_down') {
    return { status: 'pending', slowDown: body.code === 'slow_down' };
  }
  if (body.code === 'access_denied' || body.code === 'expired_token') {
    return { status: 'denied', message: body.message || tActive('store.auth.deviceLoginDenied') };
  }
  if (res.status >= 500) {
    throw new Error(tActive('store.auth.deviceLoginUnavailable', { status: res.status }));
  }
  return { status: 'pending' };
}

function waitAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new Error('DEVICE_POLL_ABORTED'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('DEVICE_POLL_ABORTED'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function pollDeviceLoginToken(
  deviceCode: string,
  intervalSec: number = 5,
  timeoutMs: number = 120_000,
  signal?: AbortSignal,
): Promise<string> {
  const startedAt = Date.now();
  let waitMs = Math.max(2000, intervalSec * 1000);
  let consecutiveNetworkErrors = 0;

  while (Date.now() - startedAt < timeoutMs) {
    await waitAbortable(waitMs, signal);
    if (signal?.aborted) {
      throw new Error('DEVICE_POLL_ABORTED');
    }
    let checked: DeviceTokenPollResult;
    try {
      checked = await checkDeviceLoginTokenOnce(deviceCode);
      consecutiveNetworkErrors = 0;
    } catch {
      if (signal?.aborted) {
        throw new Error('DEVICE_POLL_ABORTED');
      }
      consecutiveNetworkErrors += 1;
      if (consecutiveNetworkErrors >= 5) {
        throw new Error(tActive('store.auth.deviceLoginNetwork'));
      }
      continue;
    }
    if (checked.status === 'approved') {
      return checked.token;
    }
    if (checked.status === 'denied') {
      throw new Error(checked.message);
    }
    if (checked.slowDown) {
      waitMs += 2000;
    }
  }
  throw new Error(tActive('store.auth.deviceLoginPollTimeout'));
}
