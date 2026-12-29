const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Encodes raw bytes to RFC 4648 unpadded base64url without relying on Node Buffer. */
export function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const triplet = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out +=
      BASE64URL_ALPHABET[(triplet >> 18) & 0x3f]! +
      BASE64URL_ALPHABET[(triplet >> 12) & 0x3f]! +
      BASE64URL_ALPHABET[(triplet >> 6) & 0x3f]! +
      BASE64URL_ALPHABET[triplet & 0x3f]!;
  }
  const remaining = bytes.length - i;
  if (remaining === 1) {
    const triplet = bytes[i]! << 16;
    out +=
      BASE64URL_ALPHABET[(triplet >> 18) & 0x3f]! +
      BASE64URL_ALPHABET[(triplet >> 12) & 0x3f]!;
  } else if (remaining === 2) {
    const triplet = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out +=
      BASE64URL_ALPHABET[(triplet >> 18) & 0x3f]! +
      BASE64URL_ALPHABET[(triplet >> 12) & 0x3f]! +
      BASE64URL_ALPHABET[(triplet >> 6) & 0x3f]!;
  }
  return out;
}

export function base64ToBase64Url(base64: string): string {
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function buildReversedClientIdScheme(iosClientId: string): string | null {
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

export function buildGooglePkceAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonceHash: string;
  codeChallenge: string;
}): string {
  const authParams = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: 'code',
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256',
    scope: 'openid email profile',
    state: params.state,
    nonce: params.nonceHash,
    prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`;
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

export type GoogleOAuthCallbackResult =
  | { status: 'code'; code: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export function parseGoogleOAuthCallbackUrl(
  url: string,
  expectedState: string,
): GoogleOAuthCallbackResult {
  const returnedState = readHashOrQueryParam(url, 'state');
  if (!returnedState || returnedState !== expectedState) {
    return {
      status: 'error',
      message: 'Google sign-in security check failed. Please try again.',
    };
  }
  const errorParam = readHashOrQueryParam(url, 'error');
  if (errorParam === 'access_denied') {
    return { status: 'cancelled' };
  }
  if (errorParam) {
    return {
      status: 'error',
      message: `Google sign-in failed (${errorParam}).`,
    };
  }
  const code = readHashOrQueryParam(url, 'code')?.trim();
  if (!code) {
    return {
      status: 'error',
      message: 'Invalid Google authorization code',
    };
  }
  return { status: 'code', code };
}
