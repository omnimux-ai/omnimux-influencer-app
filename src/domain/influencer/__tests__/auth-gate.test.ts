import { describe, expect, it } from 'bun:test';
import { GatewayError } from '../../../services/api/gateway-client';
import {
  classifyDeviceBrowserResult,
  isSessionExpiredError,
  requiresLoginForAction,
  resolveLoginGateCopy,
  type LoginGateReason,
} from '../auth-gate';

describe('auth gate domain rules', () => {
  it('requires login when guest or missing live token', () => {
    expect(requiresLoginForAction({ dataMode: 'live', isGuest: true, token: null })).toBe(true);
    expect(requiresLoginForAction({ dataMode: 'live', isGuest: true, token: 'tok' })).toBe(true);
    expect(requiresLoginForAction({ dataMode: 'live', isGuest: false, token: null })).toBe(true);
    expect(requiresLoginForAction({ dataMode: 'live', isGuest: false, token: '' })).toBe(true);
    expect(requiresLoginForAction({ dataMode: 'live', isGuest: false, token: 'tok' })).toBe(false);

    expect(requiresLoginForAction({ dataMode: 'mock', isGuest: true, token: null })).toBe(true);
    expect(requiresLoginForAction({ dataMode: 'mock', isGuest: false, token: null })).toBe(false);
  });

  it('treats HTTP 401 errors as session expiry without catching 403 or other statuses', () => {
    expect(isSessionExpiredError(new GatewayError('unauthorized', 'http_401', 401))).toBe(true);
    expect(isSessionExpiredError({ status: 401 })).toBe(true);

    expect(isSessionExpiredError(new GatewayError('forbidden', 'http_403', 403))).toBe(false);
    expect(isSessionExpiredError(new GatewayError('insufficient', 'http_402', 402))).toBe(false);
    expect(isSessionExpiredError(new GatewayError('server error', 'http_500', 500))).toBe(false);
    expect(isSessionExpiredError(new Error('401'))).toBe(false);
    expect(isSessionExpiredError(null)).toBe(false);
    expect(isSessionExpiredError(undefined)).toBe(false);
  });

  it('classifies Android Custom Tabs opened result without aborting polling', () => {
    expect(classifyDeviceBrowserResult({ type: 'opened' }, 'android')).toBe('opened_async');
    expect(classifyDeviceBrowserResult({ type: 'opened' }, 'ios')).toBe('opened_async');
    expect(classifyDeviceBrowserResult({}, 'android')).toBe('opened_async');

    expect(classifyDeviceBrowserResult({ type: 'cancel' }, 'ios')).toBe('closed');
    expect(classifyDeviceBrowserResult({ type: 'dismiss' }, 'ios')).toBe('closed');
    expect(classifyDeviceBrowserResult({ type: 'cancel' }, 'android')).toBe('closed');
    expect(classifyDeviceBrowserResult({ type: 'dismiss' }, 'android')).toBe('closed');

    expect(classifyDeviceBrowserResult({ type: 'locked' }, 'ios')).toBe('locked');
    expect(classifyDeviceBrowserResult({ type: 'locked' }, 'android')).toBe('locked');
  });

  it('returns Option 1 login copy without middle dots or auto-submit claims', () => {
    const reasons: LoginGateReason[] = ['generate', 'session_expired', 'account'];
    for (const reason of reasons) {
      const copy = resolveLoginGateCopy(reason);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.cardDesc.length).toBeGreaterThan(0);
      expect(copy.title).not.toContain('·');
      expect(copy.cardDesc).not.toContain('·');
      expect(copy.title).not.toContain('✦');
      expect(copy.cardDesc).not.toContain('✦');
      expect(copy.cardDesc).not.toContain('自动继续');
      expect(copy.cardDesc).not.toContain('直接继续提交');
    }
  });

  it('keeps Option 1 no-auto-submit login gate and safe modal dismissal ordering in stores and UI', async () => {
    const bunFile = (
      globalThis as unknown as { Bun: { file: (u: URL) => { text: () => Promise<string> } } }
    ).Bun.file;
    const readRepoFile = (relPath: string) =>
      bunFile(new URL(`../../../../${relPath}`, import.meta.url)).text();
    const [authStoreSrc, workbenchSrc, rechargeSrc, workPreviewSrc, paywallSrc] =
      await Promise.all([
        readRepoFile('src/stores/auth-store.ts'),
        readRepoFile('src/stores/workbench-store.ts'),
        readRepoFile('app/recharge.tsx'),
        readRepoFile('src/components/ui/WorkPreviewModal.tsx'),
        readRepoFile('src/components/ui/PaywallModal.tsx'),
      ]);

    expect(authStoreSrc).not.toContain('pendingAfterLogin');
    expect(workbenchSrc).not.toMatch(/openLoginGate\(\s*\(/);
    expect(rechargeSrc).not.toMatch(/openLoginGate\(\s*\(/);
    expect(workPreviewSrc).toContain('closeAndRunAfterDismiss');
    expect(workPreviewSrc).toContain('onDismiss=');
    expect(paywallSrc).toContain('resolveLoginGateCopy');
    expect(paywallSrc).not.toContain('登录后同步星钻与作品');
  });
});
