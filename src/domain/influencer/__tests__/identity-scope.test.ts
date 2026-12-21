import { describe, expect, it } from 'bun:test';
import {
  filterIdentitiesForScope,
  getHiddenWorksStorageFileName,
  getIdentityStorageFileName,
  getStyleDefaultsStorageFileName,
  isGatewayBackedIdentity,
  isLiveAccountScope,
  normalizeStoredAccountKey,
  resolveAccountKeyFromSelf,
  resolveIdentityStorageScope,
} from '../identity-scope';
import type { StreamerIdentity } from '../types';

interface BunFileReader {
  file: (u: URL) => { text: () => Promise<string> };
}

const readRepoFile = (relPath: string) =>
  (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

function makeIdentity(overrides: Partial<StreamerIdentity> & { id: string }): StreamerIdentity {
  return {
    name: '测试形象',
    shotsCount: 1,
    has360: false,
    polishLevel: 'natural',
    polishLabel: '实拍',
    makeupId: 'raw',
    makeupLabel: '素颜',
    previewAsset: 'https://files.omnimux.ai/test.jpg',
    shots: { front: 'https://files.omnimux.ai/test.jpg' },
    isDemo: false,
    ...overrides,
  };
}

describe('identity scope and account isolation rules', () => {
  it('resolves deterministic account keys from user id or username fallback', () => {
    expect(resolveAccountKeyFromSelf({ id: 42, username: 'alice' })).toBe('user_42');
    expect(resolveAccountKeyFromSelf({ id: '108', username: 'alice' })).toBe('user_108');
    expect(resolveAccountKeyFromSelf({ id: 0, username: 'Alice' })).toMatch(/^user_u_[0-9a-f]{16}$/);
    expect(resolveAccountKeyFromSelf({ id: 0, username: '  alice ' })).toBe(
      resolveAccountKeyFromSelf({ id: -1, username: 'ALICE' }),
    );
    const zhKey = resolveAccountKeyFromSelf({ username: '星镜拍测试号' });
    expect(zhKey).toMatch(/^user_u_[0-9a-f]{16}$/);
    expect(zhKey).not.toBe(resolveAccountKeyFromSelf({ username: '另一个账号' }));

    expect(resolveAccountKeyFromSelf(null)).toBeNull();
    expect(resolveAccountKeyFromSelf(undefined)).toBeNull();
    expect(resolveAccountKeyFromSelf({ id: 0, username: '   ' })).toBeNull();
  });

  it('normalizes stored account keys and rejects unsafe or reserved values', () => {
    expect(normalizeStoredAccountKey(' user_42 ')).toBe('user_42');
    expect(normalizeStoredAccountKey('user_u_0123abcd')).toBe('user_u_0123abcd');

    expect(normalizeStoredAccountKey('guest')).toBeNull();
    expect(normalizeStoredAccountKey('mock')).toBeNull();
    expect(normalizeStoredAccountKey('user_../etc')).toBeNull();
    expect(normalizeStoredAccountKey('user_a/b')).toBeNull();
    expect(normalizeStoredAccountKey('user_')).toBeNull();
    expect(normalizeStoredAccountKey('')).toBeNull();
    expect(normalizeStoredAccountKey(null)).toBeNull();
  });

  it('resolves identity storage scope across mock, guest, signed-in, and unresolved live sessions', () => {
    expect(
      resolveIdentityStorageScope({
        dataMode: 'mock',
        isGuest: false,
        token: null,
        accountKey: null,
      }),
    ).toBe('mock');

    expect(
      resolveIdentityStorageScope({
        dataMode: 'live',
        isGuest: true,
        token: null,
        accountKey: 'user_42',
      }),
    ).toBe('guest');

    expect(
      resolveIdentityStorageScope({
        dataMode: 'live',
        isGuest: false,
        token: null,
        accountKey: 'user_42',
      }),
    ).toBe('guest');

    expect(
      resolveIdentityStorageScope({
        dataMode: 'live',
        isGuest: false,
        token: 'tok_live',
        accountKey: 'user_42',
      }),
    ).toBe('user_42');

    expect(
      resolveIdentityStorageScope({
        dataMode: 'live',
        isGuest: false,
        token: 'tok_live',
        accountKey: null,
      }),
    ).toBeNull();
  });

  it('identifies gateway-backed identities via gw_ prefix or gatewayTaskId', () => {
    expect(isGatewayBackedIdentity(makeIdentity({ id: 'gw_task_1' }))).toBe(true);
    expect(
      isGatewayBackedIdentity(makeIdentity({ id: 'custom_1', gatewayTaskId: 'task_99' })),
    ).toBe(true);

    expect(isGatewayBackedIdentity(makeIdentity({ id: 'id_album_123' }))).toBe(false);
    expect(isGatewayBackedIdentity(makeIdentity({ id: 'id_123', gatewayTaskId: '   ' }))).toBe(
      false,
    );
  });

  it('filters gw_* and demo identities strictly according to scope', () => {
    const gwId = makeIdentity({ id: 'gw_char_1', gatewayTaskId: 'char_1', name: '专属形象' });
    const gwIdNoTaskField = makeIdentity({ id: 'gw_char_2', name: '云端形象 2' });
    const taskLinked = makeIdentity({
      id: 'custom_id_3',
      gatewayTaskId: 'char_3',
      name: '带任务ID形象',
    });
    const localAlbum = makeIdentity({ id: 'id_album_1', name: '相册形象 1', sourceType: 'photo' });
    const localStudio = makeIdentity({ id: 'id_170000', name: '实拍形象', sourceType: 'photo' });
    const demoIdentity = makeIdentity({ id: 'id_knit', name: '针织示例', isDemo: true });

    const mixed = [gwId, gwIdNoTaskField, taskLinked, localAlbum, localStudio, demoIdentity];

    expect(filterIdentitiesForScope(mixed, 'guest').map((x) => x.id)).toEqual([
      'id_album_1',
      'id_170000',
    ]);
    expect(filterIdentitiesForScope(mixed, null)).toEqual([]);
    expect(filterIdentitiesForScope(mixed, 'user_42').map((x) => x.id)).toEqual([
      'gw_char_1',
      'gw_char_2',
      'custom_id_3',
      'id_album_1',
      'id_170000',
    ]);
    expect(filterIdentitiesForScope(mixed, 'mock').map((x) => x.id)).toEqual([
      'gw_char_1',
      'gw_char_2',
      'custom_id_3',
      'id_album_1',
      'id_170000',
      'id_knit',
    ]);
  });

  it('generates distinct scoped filenames and rejects invalid scopes', () => {
    expect(isLiveAccountScope('user_1')).toBe(true);
    expect(isLiveAccountScope('guest')).toBe(false);
    expect(isLiveAccountScope('mock')).toBe(false);

    const names = new Set([
      getIdentityStorageFileName('mock'),
      getIdentityStorageFileName('guest'),
      getIdentityStorageFileName('user_1'),
      getIdentityStorageFileName('user_2'),
    ]);
    expect(names.size).toBe(4);
    expect(getHiddenWorksStorageFileName('user_1')).not.toBe(
      getHiddenWorksStorageFileName('user_2'),
    );
    expect(getStyleDefaultsStorageFileName('mock')).toBe('starmiro-style-defaults-v1-mock.json');
    expect(getStyleDefaultsStorageFileName('user_1')).not.toBe(
      getStyleDefaultsStorageFileName('user_2'),
    );

    expect(() => getIdentityStorageFileName('../bad' as never)).toThrow();
    expect(() => getHiddenWorksStorageFileName('guest' as never)).toThrow();
    expect(() => getStyleDefaultsStorageFileName('../bad' as never)).toThrow();
  });

  it('wires scoped identity/session isolation across layout, auth, storage, and workbench store', async () => {
    const [
      layoutSrc,
      authStoreSrc,
      sessionSrc,
      identityStorageSrc,
      hiddenWorksStorageSrc,
      workbenchSrc,
    ] = await Promise.all([
      readRepoFile('app/_layout.tsx'),
      readRepoFile('src/stores/auth-store.ts'),
      readRepoFile('src/services/auth/secure-session.ts'),
      readRepoFile('src/services/storage/identity-storage.ts'),
      readRepoFile('src/services/storage/hidden-works-storage.ts'),
      readRepoFile('src/stores/workbench-store.ts'),
    ]);

    expect(layoutSrc).toContain('hydrateForSession(dataMode, token, { isGuest, accountKey })');

    expect(authStoreSrc).toContain('resolveAccountKeyFromSelf');
    expect(authStoreSrc).toContain('accountKey: null');
    expect(authStoreSrc).toMatch(/async signOut\(\)\s*\{[\s\S]*?accountKey:\s*null[\s\S]*?username:\s*''/);
    expect(authStoreSrc).toMatch(
      /async handleSessionExpired\([^)]*\)\s*\{[\s\S]*?accountKey:\s*null[\s\S]*?username:\s*''/,
    );

    expect(sessionSrc).toContain('ACCOUNT_KEY');
    expect(sessionSrc).toContain('readStoredAccountKey');
    expect(sessionSrc).toContain('writeStoredAccountKey');
    expect(sessionSrc).toMatch(/clearStoredToken\(\)[\s\S]*?ACCOUNT_KEY/);

    expect(identityStorageSrc).toContain('getIdentityStorageFileName');
    expect(identityStorageSrc).toContain('filterIdentitiesForScope');
    expect(identityStorageSrc).toContain('clearLegacyUnscopedIdentityStorage');

    expect(hiddenWorksStorageSrc).toContain('getHiddenWorksStorageFileName');
    expect(hiddenWorksStorageSrc).toContain('isLiveAccountScope');
    expect(hiddenWorksStorageSrc).toContain('clearLegacyUnscopedHiddenWorksStorage');

    expect(workbenchSrc).toContain('hydratedScope');
    expect(workbenchSrc).toContain('hydrateSessionEpoch');
    expect(workbenchSrc).toContain('filterIdentitiesForScope');
    expect(workbenchSrc).toMatch(/scopeChanged\s*\?\s*\[\]/);
    expect(workbenchSrc).not.toContain('const currentNonDemo = get().identities');
  });
});
