export const GATEWAY_TEMP_UPLOAD_TTL_MS = 72 * 60 * 60 * 1000;
export const GATEWAY_TEMP_UPLOAD_SAFETY_MARGIN_MS = 2 * 60 * 60 * 1000;
export const DEFAULT_FALLBACK_TEMP_UPLOAD_TTL_MS = 48 * 60 * 60 * 1000;

const DURABLE_GATEWAY_PATH_RE = /\/v1\/tasks\/[^/]+\/artifacts\/[^/]+\/content$/;
const DURABLE_GATEWAY_PREFIXES = [
  '/api/influencer/explore/media/',
  '/reference-templates/',
  '/asset-catalog/',
  '/influencer/presets/',
  '/influencer/motion/',
  '/influencer/catalog/',
];
const TEMP_UPLOAD_FILE_PATH_RE = /\/(?:photos|videos|audios|files)\/file_[A-Za-z0-9_-]+/;
const TEMP_UPLOAD_PREFIXES = [
  '/influencer-reference/frozen/',
  '/influencer-reference/depth/',
  '/influencer-image/frozen/',
  '/api/v1/files/download/',
];

const STALE_REFERENCE_MESSAGE_RE =
  /已过期|过期|已归档|归档|不可用|expired|archived|no active owned file|HTTP 404|HTTP 410|could not be fetched|unavailable/i;
const FILE_ID_PATH_SEGMENT_RE =
  /\/(?:photos|videos|audios|files)\/(file_[0-9a-f]{16})(?:_|\.|\/|$)/i;
const FILE_ID_FALLBACK_SEGMENT_RE =
  /\/(?:photos|videos|audios|files)\/(file_[0-9a-zA-Z-]{8,56})(?:_|\.|\/|$)/;
const FILE_DOWNLOAD_PATH_RE = /\/api\/v1\/files\/download\/(file_[0-9a-zA-Z_-]{8,56})(?:\/|$)/;
const PERMANENT_REFERENCE_ERROR_RE =
  /exceeds|too large|must be JPEG|could not be decoded|dimensions|pixels|cannot use reference templates|requires portrait/i;
const IPV4_HOST_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV6_LINK_LOCAL_RE = /^fe[89ab][0-9a-f]?:/;
const IPV6_HEX_PAIR_RE = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/;

function isUnsafeIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if (a > 255 || b > 255 || c > 255 || d > 255) return true;
  if (a < 0 || b < 0 || c < 0 || d < 0) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true;
  return false;
}

export function isHttpSchemeUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  return /^https?:\/\//i.test(rawUrl.trim());
}

/**
 * Accepts only credential-free HTTPS URLs targeting public hosts (rejecting
 * plain HTTP, loopback, RFC1918/CGNAT/link-local/multicast IPs, `.local`/`.internal`,
 * and single-label intranet hostnames) using linear-time checks safe for Hermes.
 */
export function isPublicHttpsMediaUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    !parsed.hostname
  ) {
    return false;
  }

  const host = parsed.hostname.trim().replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }

  const ipv4Match = IPV4_HOST_RE.exec(host);
  if (ipv4Match) {
    return !isUnsafeIpv4Octets(
      Number(ipv4Match[1]),
      Number(ipv4Match[2]),
      Number(ipv4Match[3]),
      Number(ipv4Match[4]),
    );
  }

  if (host.includes(':')) {
    if (host === '::' || host === '::1') return false;
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice('::ffff:'.length);
      const dotted = IPV4_HOST_RE.exec(mapped);
      if (dotted) {
        return !isUnsafeIpv4Octets(
          Number(dotted[1]),
          Number(dotted[2]),
          Number(dotted[3]),
          Number(dotted[4]),
        );
      }
      const hexParts = IPV6_HEX_PAIR_RE.exec(mapped);
      if (!hexParts) return false;
      const hi = parseInt(hexParts[1], 16);
      const lo = parseInt(hexParts[2], 16);
      return !isUnsafeIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff);
    }
    if (
      IPV6_LINK_LOCAL_RE.test(host) ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('ff')
    ) {
      return false;
    }
    return true;
  }

  return host.includes('.');
}

/**
 * Identifies temporary gateway-managed uploads (72h TTL) rather than durable
 * task artifacts, explore media, or public catalog assets.
 */
export function isTemporaryGatewayUploadUrl(rawUrl: string | null | undefined): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const pathname = parsed.pathname;
  if (DURABLE_GATEWAY_PATH_RE.test(pathname)) {
    return false;
  }
  if (DURABLE_GATEWAY_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return false;
  }
  if (TEMP_UPLOAD_FILE_PATH_RE.test(pathname)) {
    return true;
  }
  return TEMP_UPLOAD_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/**
 * Extracts a gateway `file_id` from a temporary upload or download URL so
 * legacy persisted items without `remoteFileId` can still be batch-probed.
 */
export function extractGatewayFileIdFromUrl(rawUrl: string | null | undefined): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return undefined;
  }

  const pathname = parsed.pathname;
  if (DURABLE_GATEWAY_PATH_RE.test(pathname)) {
    return undefined;
  }
  if (DURABLE_GATEWAY_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return undefined;
  }
  const downloadMatch = FILE_DOWNLOAD_PATH_RE.exec(pathname);
  if (downloadMatch?.[1]) {
    return downloadMatch[1];
  }
  const segmentMatch = FILE_ID_PATH_SEGMENT_RE.exec(pathname) ?? FILE_ID_FALLBACK_SEGMENT_RE.exec(pathname);
  if (segmentMatch?.[1]) {
    return segmentMatch[1];
  }
  return undefined;
}

/**
 * Parses a gateway upload response's `expires_at` into epoch ms, falling back
 * to a conservative 48h window for temporary upload URLs that omit it.
 */
export function parseGatewayUploadExpiresAt(
  rawExpiresAt: unknown,
  fileUrl: string,
  nowMs: number = Date.now(),
): number | undefined {
  if (typeof rawExpiresAt === 'number' && Number.isFinite(rawExpiresAt) && rawExpiresAt > 0) {
    return Math.round(rawExpiresAt);
  }
  if (typeof rawExpiresAt === 'string') {
    const trimmed = rawExpiresAt.trim();
    if (trimmed) {
      const parsed = Date.parse(trimmed);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }
  if (isTemporaryGatewayUploadUrl(fileUrl)) {
    return nowMs + DEFAULT_FALLBACK_TEMP_UPLOAD_TTL_MS;
  }
  return undefined;
}

/**
 * Returns `remoteUrl` only when it is still safe to submit without re-uploading.
 * Legacy un-timestamped temporary upload URLs are invalidated when a local copy
 * exists so persisted records auto-heal cleanly on the next submission.
 */
export function resolveReusableRemoteUrl(params: {
  remoteUrl?: string | null;
  expiresAt?: number | null;
  hasLocalFallback: boolean;
  nowMs?: number;
  safetyMarginMs?: number;
}): string | undefined {
  if (typeof params.remoteUrl !== 'string') return undefined;
  const trimmed = params.remoteUrl.trim();
  if (!isPublicHttpsMediaUrl(trimmed)) {
    return undefined;
  }

  const nowMs = params.nowMs ?? Date.now();
  const marginMs = Math.max(0, params.safetyMarginMs ?? GATEWAY_TEMP_UPLOAD_SAFETY_MARGIN_MS);
  if (typeof params.expiresAt === 'number' && Number.isFinite(params.expiresAt) && params.expiresAt > 0) {
    if (nowMs >= params.expiresAt - marginMs) {
      return undefined;
    }
    return trimmed;
  }

  if (isTemporaryGatewayUploadUrl(trimmed)) {
    return params.hasLocalFallback ? undefined : trimmed;
  }
  return trimmed;
}

/**
 * Matches gateway 400 responses that indicate a cached reference image URL has
 * expired or become unreachable, excluding permanent format/size/dimension errors.
 */
export function isGatewayStaleReferenceImageError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { status?: unknown; code?: unknown; message?: unknown };
  if (candidate.status !== 400) return false;
  const code = typeof candidate.code === 'string' ? candidate.code : '';
  if (code === 'reference_image_expired') {
    return true;
  }
  if (code !== 'invalid_reference_image') {
    return false;
  }
  const message = typeof candidate.message === 'string' ? candidate.message : '';
  if (!message || PERMANENT_REFERENCE_ERROR_RE.test(message)) {
    return false;
  }
  return STALE_REFERENCE_MESSAGE_RE.test(message);
}
