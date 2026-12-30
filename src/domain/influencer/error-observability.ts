export interface DiagnosticErrorSummary {
  message: string;
  code?: string;
  status?: number;
}

const MAX_DIAGNOSTIC_MESSAGE_LEN = 160;

const BEARER_TOKEN_RE = /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi;
const JWT_TOKEN_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g;
const SECRET_KV_RE =
  /\b(token|access_token|refresh_token|id_token|signature|sig|jws|jwsRepresentation|authorization|cookie|secret|api_key|apikey)\s*([=:])\s*([^\s&,;"'}\]]+)/gi;

/**
 * Redacts credentials, bearer headers, compact JWS/JWT payloads, and secret
 * query/kv parameters before emitting diagnostic logs.
 */
export function redactSensitiveErrorText(raw: string): string {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  const redacted = normalized
    .replace(BEARER_TOKEN_RE, 'Bearer [REDACTED]')
    .replace(JWT_TOKEN_RE, '[REDACTED_JWT]')
    .replace(SECRET_KV_RE, '$1$2[REDACTED]');
  if (redacted.length <= MAX_DIAGNOSTIC_MESSAGE_LEN) {
    return redacted;
  }
  return `${redacted.slice(0, MAX_DIAGNOSTIC_MESSAGE_LEN - 3)}...`;
}

/**
 * Extracts a safe, bounded diagnostic summary from any thrown error value.
 */
export function summarizeDiagnosticError(err: unknown): DiagnosticErrorSummary {
  let rawMessage = '';
  let code: string | undefined;
  let status: number | undefined;

  if (typeof err === 'string') {
    rawMessage = err;
  } else if (err instanceof Error) {
    rawMessage = err.message || err.name || 'Error';
    const record = err as unknown as Record<string, unknown>;
    if (typeof record.code === 'string' && record.code.trim()) {
      code = record.code.trim();
    }
    if (typeof record.status === 'number' && Number.isInteger(record.status)) {
      status = record.status;
    }
  } else if (err && typeof err === 'object') {
    const record = err as Record<string, unknown>;
    if (typeof record.message === 'string' && record.message.trim()) {
      rawMessage = record.message;
    } else if (typeof record.error === 'string' && record.error.trim()) {
      rawMessage = record.error;
    } else {
      rawMessage = 'Unknown error';
    }
    if (typeof record.code === 'string' && record.code.trim()) {
      code = record.code.trim();
    }
    if (typeof record.status === 'number' && Number.isInteger(record.status)) {
      status = record.status;
    }
  } else {
    rawMessage = String(err ?? 'Unknown error');
  }

  return {
    message: redactSensitiveErrorText(rawMessage) || 'Unknown error',
    ...(code ? { code } : {}),
    ...(status !== undefined ? { status } : {}),
  };
}

/**
 * Evaluates whether a billing refresh succeeded. Fails closed when `/billing/me`
 * rejects or when both catalog and balance fetches fail so UI never clears
 * `billingError` on a broken refresh.
 */
export function resolveBillingRefreshOutcome<TCatalog, TMe>(params: {
  catalog: TCatalog | null;
  me: TMe | null;
  catalogError?: unknown;
  meError?: unknown;
  fallbackErrorMessage: string;
}): { ok: boolean; errorMessage: string | null } {
  if (params.meError !== undefined) {
    const diag = summarizeDiagnosticError(params.meError);
    return {
      ok: false,
      errorMessage: diag.message || params.fallbackErrorMessage,
    };
  }
  if (params.catalogError !== undefined && !params.catalog && !params.me) {
    const diag = summarizeDiagnosticError(params.catalogError);
    return {
      ok: false,
      errorMessage: diag.message || params.fallbackErrorMessage,
    };
  }
  return { ok: true, errorMessage: null };
}

/**
 * Resolves the `app_account_token` sent to Apple StoreKit before purchase.
 * Fails closed if the cached token is missing and refreshing `/billing/me`
 * threw an error, preventing an unbound real-money transaction.
 */
export function resolvePurchaseAppAccountToken(params: {
  cachedToken?: string | null;
  refreshedToken?: string | null;
  refreshError?: unknown;
  fallbackErrorMessage: string;
}): { ok: true; appAccountToken: string } | { ok: false; errorMessage: string } {
  const cached = params.cachedToken?.trim() ?? '';
  if (cached) {
    return { ok: true, appAccountToken: cached };
  }
  if (params.refreshError !== undefined) {
    const diag = summarizeDiagnosticError(params.refreshError);
    return {
      ok: false,
      errorMessage: diag.message || params.fallbackErrorMessage,
    };
  }
  return { ok: true, appAccountToken: params.refreshedToken?.trim() ?? '' };
}
