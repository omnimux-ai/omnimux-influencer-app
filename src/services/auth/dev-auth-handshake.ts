import { fetchWithTimeout } from '@/domain/influencer/network-resilience';

export interface DevAuthHandshakeParams {
  port: number;
  nonce: string;
}

const PORT_RE = /^\d{4,5}$/;
const NONCE_RE = /^[0-9a-fA-F]{32,128}$/;

export function isDevAuthEnabled(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ === true;
}

/**
 * Parses loopback-only dev-auth parameters from an incoming deep link.
 * Ignores any caller-supplied host, URL, origin, or inline token parameters.
 */
export function parseDevAuthDeepLink(rawUrl: string): DevAuthHandshakeParams | null {
  try {
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    const parsed = new URL(trimmed);
    const rawPort = parsed.searchParams.get('dev_auth_port')?.trim() ?? '';
    const rawNonce = parsed.searchParams.get('dev_auth_nonce')?.trim() ?? '';
    if (!PORT_RE.test(rawPort) || !NONCE_RE.test(rawNonce)) {
      return null;
    }
    const port = Number.parseInt(rawPort, 10);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      return null;
    }
    return { port, nonce: rawNonce };
  } catch {
    return null;
  }
}

export function buildDevAuthClaimUrl(params: DevAuthHandshakeParams): string {
  return `http://127.0.0.1:${params.port}/claim`;
}

export async function claimDevAuthToken(
  params: DevAuthHandshakeParams,
): Promise<string | null> {
  if (!isDevAuthEnabled()) {
    return null;
  }
  try {
    const res = await fetchWithTimeout(
      buildDevAuthClaimUrl(params),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ nonce: params.nonce }),
      },
      5_000,
    );
    if (!res.ok) {
      return null;
    }
    const body = (await res.json().catch(() => ({}))) as {
      ok?: unknown;
      token?: unknown;
    };
    if (body.ok !== true || typeof body.token !== 'string') {
      return null;
    }
    const trimmed = body.token.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}
