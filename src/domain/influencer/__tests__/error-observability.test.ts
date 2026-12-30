import { describe, expect, it } from 'bun:test';
import {
  redactSensitiveErrorText,
  resolveBillingRefreshOutcome,
  resolvePurchaseAppAccountToken,
  summarizeDiagnosticError,
} from '../error-observability';

describe('error-observability domain helpers', () => {
  it('redacts bearer headers, JWS/JWT payloads, and secret query/kv pairs while truncating long messages', () => {
    const fakeJwt = ['eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'abcDEF123456'].join('.');
    const fakeBearer = ['sk', 'live', 'demo_12345'].join('_');
    const raw = `Auth failed Bearer ${fakeBearer} jws=${fakeJwt} token=tok_999 signature=sig_abc ${fakeJwt}`;
    const cleaned = redactSensitiveErrorText(raw);
    expect(cleaned).not.toContain(fakeBearer);
    expect(cleaned).not.toContain('tok_999');
    expect(cleaned).not.toContain('sig_abc');
    expect(cleaned).not.toContain('eyJhbGciOiJFUzI1Ni');
    expect(cleaned).toContain('Bearer [REDACTED]');
    expect(cleaned).toContain('token=[REDACTED]');
    expect(cleaned).toContain('signature=[REDACTED]');
    expect(cleaned).toContain('[REDACTED_JWT]');

    const longSummary = summarizeDiagnosticError(
      Object.assign(new Error(`Boom ${'x'.repeat(300)}`), { code: 'http_502', status: 502 }),
    );
    expect(longSummary.message.length).toBeLessThanOrEqual(160);
    expect(longSummary.message.endsWith('...')).toBe(true);
    expect(longSummary.code).toBe('http_502');
    expect(longSummary.status).toBe(502);
  });

  it('fails closed in resolveBillingRefreshOutcome when /billing/me fails or both calls reject', () => {
    expect(
      resolveBillingRefreshOutcome({
        catalog: { subscriptions: [] },
        me: null,
        meError: new Error('gateway timeout'),
        fallbackErrorMessage: 'sync failed',
      }),
    ).toEqual({ ok: false, errorMessage: 'gateway timeout' });

    expect(
      resolveBillingRefreshOutcome({
        catalog: null,
        me: null,
        catalogError: new Error('catalog offline'),
        fallbackErrorMessage: 'sync failed',
      }),
    ).toEqual({ ok: false, errorMessage: 'catalog offline' });

    expect(
      resolveBillingRefreshOutcome({
        catalog: null,
        me: { enabled: true },
        catalogError: new Error('partial catalog fail'),
        fallbackErrorMessage: 'sync failed',
      }),
    ).toEqual({ ok: true, errorMessage: null });

    expect(
      resolveBillingRefreshOutcome({
        catalog: { subscriptions: [] },
        me: { enabled: true },
        fallbackErrorMessage: 'sync failed',
      }),
    ).toEqual({ ok: true, errorMessage: null });
  });

  it('blocks real-money purchase in resolvePurchaseAppAccountToken when refreshing missing token fails', () => {
    expect(
      resolvePurchaseAppAccountToken({
        cachedToken: '  uuid-cached-1  ',
        refreshError: new Error('unused'),
        fallbackErrorMessage: 'sync failed',
      }),
    ).toEqual({ ok: true, appAccountToken: 'uuid-cached-1' });

    expect(
      resolvePurchaseAppAccountToken({
        cachedToken: '',
        refreshError: new Error('network down'),
        fallbackErrorMessage: 'sync failed',
      }),
    ).toEqual({ ok: false, errorMessage: 'network down' });

    expect(
      resolvePurchaseAppAccountToken({
        cachedToken: '',
        refreshedToken: 'uuid-fresh-2',
        fallbackErrorMessage: 'sync failed',
      }),
    ).toEqual({ ok: true, appAccountToken: 'uuid-fresh-2' });

    expect(
      resolvePurchaseAppAccountToken({
        cachedToken: '',
        refreshedToken: '',
        fallbackErrorMessage: 'sync failed',
      }),
    ).toEqual({ ok: true, appAccountToken: '' });
  });
});
