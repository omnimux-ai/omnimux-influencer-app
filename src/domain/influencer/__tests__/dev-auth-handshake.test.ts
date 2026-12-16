import { afterEach, describe, expect, it } from 'bun:test';
import {
  buildDevAuthClaimUrl,
  claimDevAuthToken,
  parseDevAuthDeepLink,
} from '../../../services/auth/dev-auth-handshake';

const originalFetch = globalThis.fetch;
const g = globalThis as unknown as { __DEV__?: boolean };
const originalDevFlag = g.__DEV__;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalDevFlag === undefined) {
    delete g.__DEV__;
  } else {
    g.__DEV__ = originalDevFlag;
  }
});

describe('dev-auth loopback handshake', () => {
  const validNonce = 'a'.repeat(48);

  it('parses valid dev_auth_port and dev_auth_nonce from Expo Go, Dev Client, and localhost URLs', () => {
    expect(
      parseDevAuthDeepLink(
        `exp://127.0.0.1:8090/--/?dev_auth_port=54321&dev_auth_nonce=${validNonce}`,
      ),
    ).toEqual({ port: 54321, nonce: validNonce });

    expect(
      parseDevAuthDeepLink(
        `xingjingpai://?dev_auth_port=45678&dev_auth_nonce=${validNonce}&token=ignored&host=evil.com`,
      ),
    ).toEqual({ port: 45678, nonce: validNonce });

    expect(
      parseDevAuthDeepLink(
        `http://localhost:8081/?dev_auth_port=1024&dev_auth_nonce=${validNonce}`,
      ),
    ).toEqual({ port: 1024, nonce: validNonce });
  });

  it('rejects missing, non-loopback-port, short-nonce, or malformed deep links', () => {
    expect(parseDevAuthDeepLink('')).toBeNull();
    expect(parseDevAuthDeepLink('not a url')).toBeNull();
    expect(
      parseDevAuthDeepLink(`xingjingpai://share?uri=file:///tmp/demo.mp4`),
    ).toBeNull();
    expect(
      parseDevAuthDeepLink(`exp://127.0.0.1:8090/--/?dev_auth_port=80&dev_auth_nonce=${validNonce}`),
    ).toBeNull();
    expect(
      parseDevAuthDeepLink(`exp://127.0.0.1:8090/--/?dev_auth_port=70000&dev_auth_nonce=${validNonce}`),
    ).toBeNull();
    expect(
      parseDevAuthDeepLink(`exp://127.0.0.1:8090/--/?dev_auth_port=54321abc&dev_auth_nonce=${validNonce}`),
    ).toBeNull();
    expect(
      parseDevAuthDeepLink(`exp://127.0.0.1:8090/--/?dev_auth_port=54321&dev_auth_nonce=short`),
    ).toBeNull();
    expect(
      parseDevAuthDeepLink(
        `exp://127.0.0.1:8090/--/?dev_auth_port=54321&dev_auth_nonce=${'z'.repeat(48)}`,
      ),
    ).toBeNull();
  });

  it('always builds fixed 127.0.0.1 loopback claim URL', () => {
    expect(buildDevAuthClaimUrl({ port: 54321, nonce: validNonce })).toBe(
      'http://127.0.0.1:54321/claim',
    );
  });

  it('blocks claim when __DEV__ is false or undefined', async () => {
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return new Response(JSON.stringify({ ok: true, token: 'dummy_pat_token_value' }));
    }) as unknown as typeof fetch;

    delete g.__DEV__;
    expect(await claimDevAuthToken({ port: 54321, nonce: validNonce })).toBeNull();
    expect(called).toBe(false);

    g.__DEV__ = false;
    expect(await claimDevAuthToken({ port: 54321, nonce: validNonce })).toBeNull();
    expect(called).toBe(false);
  });

  it('claims once via POST http://127.0.0.1:<port>/claim when __DEV__ is true', async () => {
    g.__DEV__ = true;
    let seenUrl = '';
    let seenMethod = '';
    let seenBody = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seenUrl = String(input);
      seenMethod = init?.method ?? '';
      seenBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ ok: true, token: '  dummy_pat_token_value  ' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    const claimed = await claimDevAuthToken({ port: 54321, nonce: validNonce });
    expect(claimed).toBe('dummy_pat_token_value');
    expect(seenUrl).toBe('http://127.0.0.1:54321/claim');
    expect(seenMethod).toBe('POST');
    expect(JSON.parse(seenBody)).toEqual({ nonce: validNonce });

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: false }), { status: 403 })) as unknown as typeof fetch;
    expect(await claimDevAuthToken({ port: 54321, nonce: validNonce })).toBeNull();
  });

  it('enforces __DEV__ gating, loopback-only host, fetchWithTimeout, and no EXPO_PUBLIC token leaks in source', async () => {
    const bunFile = (
      globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }
    ).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();

    const [layoutSrc, authStoreSrc, handshakeSrc] = await Promise.all([
      readRepoFile('app/_layout.tsx'),
      readRepoFile('src/stores/auth-store.ts'),
      readRepoFile('src/services/auth/dev-auth-handshake.ts'),
    ]);

    expect(layoutSrc).toContain('__DEV__');
    expect(layoutSrc).not.toMatch(
      /^\s*import\s+[\s\S]*?from\s+['"]@\/services\/auth\/dev-auth-handshake['"]/m,
    );
    expect(layoutSrc).toMatch(/import\(\s*['"]@\/services\/auth\/dev-auth-handshake['"]\s*\)/);
    expect(layoutSrc).toContain('parseDevAuthDeepLink');
    expect(layoutSrc).toContain('claimDevAuthToken');
    expect(authStoreSrc).toContain('applyDevAuthToken');
    expect(authStoreSrc).toContain('__DEV__');
    expect(handshakeSrc).toContain('fetchWithTimeout');
    expect(handshakeSrc).toContain('http://127.0.0.1:${params.port}/claim');
    expect(handshakeSrc).not.toMatch(/\bfetch\(/);

    for (const src of [layoutSrc, authStoreSrc, handshakeSrc]) {
      expect(src).not.toContain('EXPO_PUBLIC_DEV_TOKEN');
      expect(src).not.toContain('EXPO_PUBLIC_ACCESS_TOKEN');
    }
  });
});
