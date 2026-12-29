import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import {
  getGoogleIosClientId,
} from '@/config/env';
import {
  base64ToBase64Url,
  buildGooglePkceAuthUrl,
  buildReversedClientIdScheme,
  bytesToBase64Url,
  parseGoogleOAuthCallbackUrl,
} from '@/domain/influencer/google-oauth';
import {
  DEFAULT_MUTATION_TIMEOUT_MS,
  fetchWithTimeout,
} from '@/domain/influencer/network-resilience';

const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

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

async function createRandomHex(byteLength = 32): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(byteLength);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

async function exchangeGoogleAuthCodeForIdToken(params: {
  clientId: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<string> {
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: params.clientId,
    code: params.code,
    code_verifier: params.codeVerifier,
    redirect_uri: params.redirectUri,
  });
  const res = await fetchWithTimeout(
    GOOGLE_TOKEN_ENDPOINT,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    },
    DEFAULT_MUTATION_TIMEOUT_MS,
  );
  const parsed = (await res.json().catch(() => ({}))) as {
    id_token?: unknown;
    error?: unknown;
  };
  const idToken = typeof parsed.id_token === 'string' ? parsed.id_token.trim() : '';
  if (!res.ok || !idToken) {
    const tokenError = typeof parsed.error === 'string' ? parsed.error.trim() : '';
    throw new Error(
      tokenError ? `Invalid Google ID token (${tokenError})` : 'Invalid Google ID token',
    );
  }
  return idToken;
}

/**
 * Initiates Google OpenID Connect sign-in using Authorization Code + PKCE (S256).
 * Only native iOS public OAuth clients support secret-less PKCE custom-scheme callbacks;
 * other platforms or unconfigured builds fall back to Gateway device-flow browser sign-in.
 */
export async function authorizeWithGoogleOidc(): Promise<GoogleNativeAuthResult> {
  if (Platform.OS !== 'ios') {
    return { status: 'fallback_browser' };
  }

  const iosClientId = getGoogleIosClientId();
  if (!iosClientId) {
    return { status: 'fallback_browser' };
  }

  const redirectScheme = buildReversedClientIdScheme(iosClientId);
  if (!redirectScheme) {
    return { status: 'fallback_browser' };
  }
  const clientId = iosClientId;
  const redirectUri = `${redirectScheme}:/oauthredirect`;

  const state = await createRandomHex(16);
  const rawNonce = await createRandomHex(24);
  const nonceHash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  const codeVerifier = bytesToBase64Url(await Crypto.getRandomBytesAsync(32));
  const codeChallenge = base64ToBase64Url(
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, codeVerifier, {
      encoding: Crypto.CryptoEncoding.BASE64,
    }),
  );

  const authUrl = buildGooglePkceAuthUrl({
    clientId,
    redirectUri,
    state,
    nonceHash,
    codeChallenge,
  });

  const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);
  if (result.type === 'cancel' || result.type === 'dismiss') {
    return { status: 'cancelled' };
  }
  if (result.type !== 'success' || !result.url) {
    throw new Error('Google sign-in did not complete. Please try again.');
  }

  const callback = parseGoogleOAuthCallbackUrl(result.url, state);
  if (callback.status === 'cancelled') {
    return { status: 'cancelled' };
  }
  if (callback.status === 'error') {
    throw new Error(callback.message);
  }

  const idToken = await exchangeGoogleAuthCodeForIdToken({
    clientId,
    code: callback.code,
    codeVerifier,
    redirectUri,
  });
  return {
    status: 'authorized',
    idToken,
    rawNonce,
  };
}
