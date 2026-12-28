import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import {
  getAppDeepLinkScheme,
  getGoogleIosClientId,
  getGoogleWebClientId,
} from '@/config/env';

export type GoogleNativeAuthResult =
  | {
      status: 'authorized';
      idToken: string;
      rawNonce: string;
    }
  | {
      status: 'cancelled';
    }
  | {
      status: 'fallback_browser';
    };

function buildReversedClientIdScheme(iosClientId: string): string | null {
  const suffix = '.apps.googleusercontent.com';
  if (!iosClientId.endsWith(suffix)) {
    return null;
  }
  const prefix = iosClientId.slice(0, -suffix.length).trim();
  if (!prefix || !/^[A-Za-z0-9-]+$/.test(prefix)) {
    return null;
  }
  return `com.googleusercontent.apps.${prefix}`;
}

function readHashOrQueryParam(url: string, key: string): string | null {
  const hashIndex = url.indexOf('#');
  if (hashIndex !== -1) {
    const hashParams = new URLSearchParams(url.slice(hashIndex + 1));
    const val = hashParams.get(key);
    if (val) return val;
  }
  try {
    const parsed = new URL(url);
    return parsed.searchParams.get(key);
  } catch {
    return null;
  }
}

async function createRandomHex(byteLength = 32): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(byteLength);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Initiates Google OpenID Connect sign-in through ASWebAuthenticationSession / Custom Tabs.
 * Falls back cleanly to Gateway device-flow browser sign-in when mobile client IDs are not configured.
 */
export async function authorizeWithGoogleOidc(): Promise<GoogleNativeAuthResult> {
  if (Platform.OS === 'web') {
    return { status: 'fallback_browser' };
  }

  const iosClientId = getGoogleIosClientId();
  const webClientId = getGoogleWebClientId();
  const clientId = Platform.OS === 'ios' ? iosClientId ?? webClientId : webClientId;
  if (!clientId) {
    return { status: 'fallback_browser' };
  }

  const redirectScheme =
    (Platform.OS === 'ios' && iosClientId ? buildReversedClientIdScheme(iosClientId) : null) ??
    getAppDeepLinkScheme();
  const redirectUri = `${redirectScheme}:/oauthredirect`;

  const state = await createRandomHex(16);
  const rawNonce = await createRandomHex(24);
  const nonceHash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);

  const authParams = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'id_token',
    scope: 'openid email profile',
    state,
    nonce: nonceHash,
    prompt: 'select_account',
  });
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`;

  const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);
  if (result.type === 'cancel' || result.type === 'dismiss') {
    return { status: 'cancelled' };
  }
  if (result.type !== 'success' || !result.url) {
    throw new Error('Google sign-in did not complete. Please try again.');
  }

  const returnedState = readHashOrQueryParam(result.url, 'state');
  if (!returnedState || returnedState !== state) {
    throw new Error('Google sign-in security check failed. Please try again.');
  }
  const errorParam = readHashOrQueryParam(result.url, 'error');
  if (errorParam === 'access_denied') {
    return { status: 'cancelled' };
  }
  if (errorParam) {
    throw new Error(`Google sign-in failed (${errorParam}).`);
  }
  const idToken = readHashOrQueryParam(result.url, 'id_token')?.trim();
  if (!idToken) {
    throw new Error('Invalid Google ID token');
  }
  return {
    status: 'authorized',
    idToken,
    rawNonce,
  };
}
