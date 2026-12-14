import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { getApiBaseUrl } from '@/config/env';

const TOKEN_KEY = 'omnimux_influencer_bearer_token';

const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export async function readStoredToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY, SECURE_OPTIONS);
  } catch {
    return null;
  }
}

export async function writeStoredToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token, SECURE_OPTIONS);
}

export async function clearStoredToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY, SECURE_OPTIONS);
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

export async function startDeviceLogin(): Promise<DeviceCodeStart> {
  const res = await fetch(`${getApiBaseUrl()}/api/user/device/code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: 'OmniMux Influencer iOS/Android App' }),
  });
  const body = (await res.json()) as {
    success?: boolean;
    message?: string;
    data?: DeviceCodeStart;
  };
  if (!res.ok || !body.success || !body.data) {
    throw new Error(body.message || '无法发起设备登录，请稍后重试');
  }
  return body.data;
}

export async function openDeviceLoginBrowser(verificationUrl: string): Promise<void> {
  await WebBrowser.openBrowserAsync(verificationUrl);
}

export async function pollDeviceLoginToken(
  deviceCode: string,
  intervalSec: number = 5,
  timeoutMs: number = 120_000,
): Promise<string> {
  const startedAt = Date.now();
  const waitMs = Math.max(2000, intervalSec * 1000);

  while (Date.now() - startedAt < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    const res = await fetch(`${getApiBaseUrl()}/api/user/device/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device_code: deviceCode,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }),
    });
    const body = (await res.json()) as {
      success?: boolean;
      code?: string;
      message?: string;
      data?: { access_token?: string; token?: string };
    };
    const token = body.data?.access_token ?? body.data?.token;
    if (body.success && token) {
      await writeStoredToken(token);
      return token;
    }
    if (body.code === 'authorization_pending' || body.code === 'slow_down') {
      continue;
    }
    if (body.code === 'access_denied' || body.code === 'expired_token') {
      throw new Error(body.message || '授权已取消或超时');
    }
  }
  throw new Error('登录超时，请重新发起授权');
}
