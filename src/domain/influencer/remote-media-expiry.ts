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
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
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
