import { describe, expect, it } from 'bun:test';
import {
  base64ToBase64Url,
  buildGooglePkceAuthUrl,
  buildReversedClientIdScheme,
  bytesToBase64Url,
  parseGoogleOAuthCallbackUrl,
} from '../google-oauth';

describe('google OAuth PKCE domain helpers', () => {
  it('encodes RFC 7636 verifier bytes to unpadded base64url without Buffer', () => {
    // RFC 7636 Appendix B test vector bytes.
    const vector = new Uint8Array([
      116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187, 186,
      22, 212, 37, 77, 105, 214, 191, 240, 91, 88, 5, 88, 83, 132, 141, 121,
    ]);
    expect(bytesToBase64Url(vector)).toBe('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
    expect(base64ToBase64Url('E9Melhoa2OwvFrGMTJguCHaoeK1t8URWbuGJSstw-cM==')).toBe(
      'E9Melhoa2OwvFrGMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
    expect(base64ToBase64Url('ab+c/d==')).toBe('ab-c_d');
    expect(bytesToBase64Url(new Uint8Array([0xff]))).toBe('_w');
    expect(bytesToBase64Url(new Uint8Array([0xff, 0xee]))).toBe('_-4');
  });

  it('builds reversed iOS client ID URL schemes safely', () => {
    expect(buildReversedClientIdScheme('12345-abc.apps.googleusercontent.com')).toBe(
      'com.googleusercontent.apps.12345-abc',
    );
    expect(buildReversedClientIdScheme('invalid.example.com')).toBeNull();
    expect(buildReversedClientIdScheme('bad/chars.apps.googleusercontent.com')).toBeNull();
  });

  it('builds Authorization Code + S256 PKCE URL instead of implicit id_token', () => {
    const authUrl = buildGooglePkceAuthUrl({
      clientId: '12345-abc.apps.googleusercontent.com',
      redirectUri: 'com.googleusercontent.apps.12345-abc:/oauthredirect',
      state: 'state-123',
      nonceHash: 'nonce-hash-456',
      codeChallenge: 'challenge-789',
    });
    const parsed = new URL(authUrl);
    expect(parsed.origin + parsed.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('code_challenge')).toBe('challenge-789');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('state')).toBe('state-123');
    expect(parsed.searchParams.get('nonce')).toBe('nonce-hash-456');
    expect(parsed.searchParams.get('scope')).toBe('openid email profile');
    expect(authUrl).not.toContain('response_type=id_token');
  });

  it('parses Google OAuth callback URLs strictly', () => {
    expect(
      parseGoogleOAuthCallbackUrl(
        'com.googleusercontent.apps.123:/oauthredirect?state=ok-state&code=auth-code-1',
        'ok-state',
      ),
    ).toEqual({ status: 'code', code: 'auth-code-1' });

    expect(
      parseGoogleOAuthCallbackUrl(
        'com.googleusercontent.apps.123:/oauthredirect?state=ok-state&error=access_denied',
        'ok-state',
      ),
    ).toEqual({ status: 'cancelled' });

    expect(
      parseGoogleOAuthCallbackUrl(
        'com.googleusercontent.apps.123:/oauthredirect?state=wrong&code=auth-code-1',
        'ok-state',
      ).status,
    ).toBe('error');

    expect(
      parseGoogleOAuthCallbackUrl(
        'com.googleusercontent.apps.123:/oauthredirect?state=ok-state&error=server_error',
        'ok-state',
      ),
    ).toEqual({ status: 'error', message: 'Google sign-in failed (server_error).' });

    // Reject mixed query/fragment parameter injection per RFC 6749 section 4.1.2.
    expect(
      parseGoogleOAuthCallbackUrl(
        'com.googleusercontent.apps.123:/oauthredirect?state=wrong&code=auth-code-1#state=ok-state',
        'ok-state',
      ).status,
    ).toBe('error');
  });

  it('keeps google-auth service on PKCE authorization code exchange via fetchWithTimeout', async () => {
    const bunFile = (
      globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }
    ).Bun.file;
    const src = await bunFile(
      new URL('../../../services/auth/google-auth.ts', import.meta.url),
    ).text();
    expect(src).toContain('buildGooglePkceAuthUrl');
    expect(src).toContain('fetchWithTimeout');
    expect(src).toContain("grant_type: 'authorization_code'");
    expect(src).not.toContain("response_type: 'id_token'");
  });
});
