import * as Crypto from 'expo-crypto';
import { getApiBaseUrl, getAppEdition } from '@/config/env';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import {
  parseNativeAuthLoginResponse,
  runWithTransientAuthRetry,
  type NativeAuthLoginOutcome,
} from '@/domain/influencer/auth-gate';
import {
  DEFAULT_MUTATION_TIMEOUT_MS,
  DEFAULT_READ_TIMEOUT_MS,
  fetchWithTimeout,
  isRequestTimeoutError,
} from '@/domain/influencer/network-resilience';
import { GatewayError } from '@/services/api/gateway-client';

export interface SmsCodeSendResult {
  challenge_token: string;
  expires_in: number;
  cooldown: number;
}

interface AuthEnvelope<T> {
  success?: boolean;
  code?: string;
  message?: string;
  msg?: string;
  error?: { code?: string; message?: string };
  data?: T;
}

async function postAuthJson<T>(
  path: string,
  body: Record<string, unknown>,
  opts?: {
    token?: string;
    timeoutMs?: number;
    retryTransientNetwork?: boolean;
    retryDelayMs?: number;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (opts?.token) {
    headers.Authorization = `Bearer ${opts.token}`;
  }

  let res: Response;
  try {
    res = await runWithTransientAuthRetry(
      () =>
        fetchWithTimeout(
          `${getApiBaseUrl()}${path}`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
          },
          opts?.timeoutMs ?? DEFAULT_MUTATION_TIMEOUT_MS,
        ),
      { enabled: opts?.retryTransientNetwork, delayMs: opts?.retryDelayMs },
    );
  } catch (err) {
    if (isRequestTimeoutError(err)) {
      throw new GatewayError('request_timeout', 'request_timeout', 408, { retryable: true });
    }
    throw err;
  }

  const parsed = (await res.json().catch(() => ({}))) as AuthEnvelope<T>;
  if (!res.ok || parsed.success === false) {
    const code = parsed.code ?? parsed.error?.code ?? `http_${res.status}`;
    const msg = parsed.message ?? parsed.msg ?? parsed.error?.message ?? `http_${res.status}`;
    throw new GatewayError(msg, code, res.status);
  }

  return (parsed.data !== undefined ? parsed.data : (parsed as unknown as T));
}

export async function sendSmsAuthCode(
  phone: string,
  opts?: { intent?: 'login' | 'bind'; turnstileToken?: string },
): Promise<SmsCodeSendResult> {
  const payload: Record<string, unknown> = {
    phone,
    intent: opts?.intent ?? 'login',
    client_type: 'mobile_app',
  };
  if (opts?.turnstileToken?.trim()) {
    payload.turnstile_token = opts.turnstileToken.trim();
  }
  const data = await postAuthJson<Partial<SmsCodeSendResult>>('/api/user/auth/sms/send', payload);
  if (!data?.challenge_token) {
    throw new GatewayError('Failed to send verification code', 'sms_send_invalid', 502);
  }
  return {
    challenge_token: data.challenge_token,
    expires_in: typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in : 300,
    cooldown: typeof data.cooldown === 'number' && data.cooldown > 0 ? data.cooldown : 60,
  };
}

export async function verifySmsAuthLogin(params: {
  phone: string;
  challengeToken: string;
  code: string;
}): Promise<NativeAuthLoginOutcome> {
  const raw = await postAuthJson<unknown>('/api/user/auth/sms/verify', {
    phone: params.phone,
    challenge_token: params.challengeToken,
    code: params.code.trim(),
    client_type: 'mobile_app',
  });
  return parseNativeAuthLoginResponse(raw, getActiveLocaleSnapshot(), getAppEdition());
}

export async function signInWithWeChatOpenAppCode(
  code: string,
  opts?: { retryDelayMs?: number },
): Promise<NativeAuthLoginOutcome> {
  const raw = await postAuthJson<unknown>(
    '/api/user/auth/wechat-open/app',
    {
      code: code.trim(),
    },
    { retryTransientNetwork: true, retryDelayMs: opts?.retryDelayMs },
  );
  return parseNativeAuthLoginResponse(raw, getActiveLocaleSnapshot(), getAppEdition());
}

export interface EmailCodeSendResult {
  challenge_token: string;
  expires_in: number;
  cooldown: number;
}

export async function sendEmailAuthCode(
  email: string,
  opts?: { intent?: 'login' | 'bind'; turnstileToken?: string },
): Promise<EmailCodeSendResult> {
  const payload: Record<string, unknown> = {
    email: email.trim().toLowerCase(),
    intent: opts?.intent ?? 'login',
    client_type: 'mobile_app',
  };
  if (opts?.turnstileToken?.trim()) {
    payload.turnstile_token = opts.turnstileToken.trim();
  }
  const data = await postAuthJson<Partial<EmailCodeSendResult>>('/api/user/auth/email/send', payload);
  if (!data?.challenge_token) {
    throw new GatewayError('Failed to send verification code', 'email_send_invalid', 502);
  }
  return {
    challenge_token: data.challenge_token,
    expires_in: typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in : 300,
    cooldown: typeof data.cooldown === 'number' && data.cooldown > 0 ? data.cooldown : 60,
  };
}

export async function verifyEmailAuthLogin(params: {
  email: string;
  challengeToken: string;
  code: string;
}): Promise<NativeAuthLoginOutcome> {
  const raw = await postAuthJson<unknown>('/api/user/auth/email/verify', {
    email: params.email.trim().toLowerCase(),
    challenge_token: params.challengeToken,
    code: params.code.trim(),
    client_type: 'mobile_app',
  });
  return parseNativeAuthLoginResponse(raw, getActiveLocaleSnapshot(), getAppEdition());
}

export async function signInWithGoogleIdToken(params: {
  idToken: string;
  rawNonce?: string;
}): Promise<NativeAuthLoginOutcome> {
  const body: Record<string, unknown> = {
    id_token: params.idToken.trim(),
    client_type: 'mobile_app',
  };
  if (params.rawNonce?.trim()) {
    body.raw_nonce = params.rawNonce.trim();
  }
  const raw = await postAuthJson<unknown>('/api/user/auth/google', body, {
    retryTransientNetwork: true,
  });
  return parseNativeAuthLoginResponse(raw, getActiveLocaleSnapshot(), getAppEdition());
}

export async function signInWithAppleIdentityToken(params: {
  identityToken: string;
  rawNonce: string;
  displayName?: string;
}): Promise<NativeAuthLoginOutcome> {
  const body: Record<string, unknown> = {
    identity_token: params.identityToken,
    raw_nonce: params.rawNonce,
    client_type: 'mobile_app',
  };
  const trimmedName = params.displayName?.trim();
  if (trimmedName) {
    body.display_name = trimmedName;
  }
  const raw = await postAuthJson<unknown>('/api/user/auth/apple', body, {
    retryTransientNetwork: true,
  });
  return parseNativeAuthLoginResponse(raw, getActiveLocaleSnapshot(), getAppEdition());
}

export async function createAppleAuthNonce(): Promise<{ rawNonce: string; nonceHash: string }> {
  const bytes = await Crypto.getRandomBytesAsync(32);
  let rawNonce = '';
  for (let i = 0; i < bytes.length; i += 1) {
    rawNonce += bytes[i].toString(16).padStart(2, '0');
  }
  const nonceHash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    rawNonce,
  );
  return { rawNonce, nonceHash };
}

export async function createOAuthState(): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(32);
  let state = '';
  for (let i = 0; i < bytes.length; i += 1) {
    state += bytes[i].toString(16).padStart(2, '0');
  }
  return state;
}

export async function revokeMobileAuthToken(token: string): Promise<void> {
  const trimmed = token.trim();
  if (!trimmed) return;
  try {
    await postAuthJson<unknown>(
      '/api/user/auth/mobile/logout',
      {},
      { token: trimmed, timeoutMs: Math.min(DEFAULT_READ_TIMEOUT_MS, 5_000) },
    );
  } catch {
    // Best-effort revocation must never block local sign-out.
  }
}
