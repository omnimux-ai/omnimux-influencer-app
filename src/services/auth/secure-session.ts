import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { getApiBaseUrl, getAppEdition } from '@/config/env';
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

const TOKEN_KEY = 'xingjingpai_bearer_token';
const ACCOUNT_KEY = 'xingjingpai_account_key';
const TOKEN_ORIGIN_KEY = 'xingjingpai_token_origin';

const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export async function readStoredToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return readWebStorage(TOKEN_KEY);
  }
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY, SECURE_OPTIONS);
  } catch {
    return null;
  }
}

export async function readStoredAccountKey(): Promise<AccountStorageScope | null> {
  if (Platform.OS === 'web') {
    return normalizeStoredAccountKey(readWebStorage(ACCOUNT_KEY));
  }
  try {
    return normalizeStoredAccountKey(await SecureStore.getItemAsync(ACCOUNT_KEY, SECURE_OPTIONS));
  } catch {
    return null;
  }
}

export async function writeStoredAccountKey(
  accountKey: string | null | undefined,
): Promise<void> {
  const normalized = normalizeStoredAccountKey(accountKey);
  if (!normalized) {
    if (Platform.OS === 'web') {
      removeWebStorage(ACCOUNT_KEY);
      return;
    }
    try {
      await SecureStore.deleteItemAsync(ACCOUNT_KEY, SECURE_OPTIONS);
    } catch {
      // Ignore deletion misses on fresh devices.
    }
    return;
  }
  if (Platform.OS === 'web') {
    writeWebStorage(ACCOUNT_KEY, normalized);
    return;
  }
  await SecureStore.setItemAsync(ACCOUNT_KEY, normalized, SECURE_OPTIONS);
}

export async function readStoredTokenOrigin(): Promise<string | null> {
  if (Platform.OS === 'web') {
    return normalizeAccountOrigin(readWebStorage(TOKEN_ORIGIN_KEY));
  }
  try {
    return normalizeAccountOrigin(await SecureStore.getItemAsync(TOKEN_ORIGIN_KEY, SECURE_OPTIONS));
  } catch {
    return null;
  }
}

export async function writeStoredTokenOrigin(
  origin: string | null | undefined,
): Promise<void> {
  const normalized = normalizeAccountOrigin(origin);
  if (!normalized) {
    if (Platform.OS === 'web') {
      removeWebStorage(TOKEN_ORIGIN_KEY);
      return;
    }
    try {
      await SecureStore.deleteItemAsync(TOKEN_ORIGIN_KEY, SECURE_OPTIONS);
    } catch {
      // Ignore deletion misses on fresh devices.
    }
    return;
  }
  if (Platform.OS === 'web') {
    writeWebStorage(TOKEN_ORIGIN_KEY, normalized);
    return;
  }
  await SecureStore.setItemAsync(TOKEN_ORIGIN_KEY, normalized, SECURE_OPTIONS);
}

export async function writeStoredToken(
  token: string,
  accountKey?: string | null,
  tokenOrigin?: string | null,
): Promise<void> {
  if (Platform.OS === 'web') {
    writeWebStorage(TOKEN_KEY, token);
  } else {
    await SecureStore.setItemAsync(TOKEN_KEY, token, SECURE_OPTIONS);
  }
  await writeStoredAccountKey(accountKey ?? null);
  await writeStoredTokenOrigin(tokenOrigin === undefined ? getApiBaseUrl() : tokenOrigin);
}

export async function clearStoredToken(): Promise<void> {
  if (Platform.OS === 'web') {
    removeWebStorage(TOKEN_KEY);
    removeWebStorage(ACCOUNT_KEY);
    removeWebStorage(TOKEN_ORIGIN_KEY);
    return;
  }
  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY, SECURE_OPTIONS);
  } catch {
    // Ignore deletion misses on fresh devices.
  }
  try {
    await SecureStore.deleteItemAsync(ACCOUNT_KEY, SECURE_OPTIONS);
  } catch {
    // Ignore deletion misses on fresh devices.
  }
  try {
    await SecureStore.deleteItemAsync(TOKEN_ORIGIN_KEY, SECURE_OPTIONS);
  } catch {
    // Ignore deletion misses on fresh devices.
  }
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
      throw new Error('登录服务连接超时，请稍后重试');
    }
    throw error;
  }
  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    data?: DeviceCodeStart;
  };
  if (!res.ok || !body.success || !body.data) {
    throw new Error(body.message || '无法发起设备登录，请稍后重试');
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
    return { status: 'denied', message: body.message || '授权已取消或超时' };
  }
  if (res.status >= 500) {
    throw new Error(`登录服务暂时不可用 (${res.status})`);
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
        throw new Error('网络波动，请检查连接后重试登录');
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
  throw new Error('登录超时，请重新发起授权');
}
