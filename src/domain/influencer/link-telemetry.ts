export const DEFAULT_LINK_TELEMETRY_ENABLED = true;

export const LINK_TELEMETRY_STORAGE_KEY = 'starmiro_link_telemetry_enabled_v1';

export const LINK_IMPORT_PRIVACY_DISCLOSURE =
  '导入链接可能用于优化链接解析体验，可在「我的」中随时关闭。';

export const RESEARCH_IMPORT_ID_RE = /^rvi_[0-9a-f]{16,48}$/;

export type LinkImportEntryPoint =
  | 'client_rejected'
  | 'direct_imported'
  | 'share_extension';

export type LinkImportRejectErrorCode =
  | 'unsupported_platform'
  | 'photo_post'
  | 'invalid_url'
  | 'invalid_request';

export interface LinkImportReportPayload {
  entry_point: LinkImportEntryPoint;
  url: string;
  platform?: string;
  error_code?: LinkImportRejectErrorCode;
  client_surface?: string;
  app_version?: string;
  source_app?: string;
}

const URL_IN_TEXT_RE = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/i;
const TRAILING_PUNCT_RE = /[.,!?;:'"\]}]+$/;
const IPV4_HOST_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isValidResearchImportId(id?: string | null): id is string {
  return typeof id === 'string' && RESEARCH_IMPORT_ID_RE.test(id.trim());
}

export function parseLinkTelemetryPreference(raw: string | null | undefined): boolean {
  if (raw == null) return DEFAULT_LINK_TELEMETRY_ENABLED;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_LINK_TELEMETRY_ENABLED;
  const lower = trimmed.toLowerCase();
  if (lower === 'false' || lower === '0' || lower === 'off' || lower === 'no') {
    return false;
  }
  if (lower === 'true' || lower === '1' || lower === 'on' || lower === 'yes') {
    return true;
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (typeof parsed === 'boolean') return parsed;
    if (typeof parsed === 'object' && parsed !== null && 'enabled' in parsed) {
      const candidate = (parsed as { enabled?: unknown }).enabled;
      if (typeof candidate === 'boolean') return candidate;
    }
  } catch {
    // Ignore malformed preference payload and fall back to default ON.
  }
  return DEFAULT_LINK_TELEMETRY_ENABLED;
}

export function shouldReportLinkTelemetry(input: {
  dataMode: 'mock' | 'live';
  isGuest: boolean;
  token: string | null;
  telemetryEnabled: boolean;
}): boolean {
  return (
    input.dataMode === 'live' &&
    !input.isGuest &&
    Boolean(input.token && input.token.trim().length > 0) &&
    input.telemetryEnabled
  );
}

export function buildSourceImportIdField(
  importId: string | undefined,
  telemetryEnabled: boolean,
): { source_import_id: string } | Record<string, never> {
  if (!telemetryEnabled) return {};
  const trimmed = importId?.trim();
  if (!isValidResearchImportId(trimmed)) return {};
  return { source_import_id: trimmed };
}

export function buildLinkImportTelemetryHeaders(input: {
  telemetryEnabled: boolean;
  clientSurface: string;
  appVersion: string;
}): Record<string, string> {
  const headers: Record<string, string> = {};
  const surface = input.clientSurface.trim();
  const version = input.appVersion.trim();
  if (surface) headers['X-Client-Surface'] = surface;
  if (version) headers['X-App-Version'] = version;
  if (!input.telemetryEnabled) {
    headers['X-Telemetry-Opt-Out'] = '1';
  }
  return headers;
}

export function mapClassifyErrorToTelemetryCode(
  code: 'empty' | 'invalid_url' | 'photo_post' | 'unsupported_platform',
): LinkImportRejectErrorCode | null {
  if (code === 'empty') return null;
  return code;
}

function isUnsafeIpv4Octets(a: number, b: number, c: number, d: number): boolean {
  if (a > 255 || b > 255 || c > 255 || d > 255) return true;
  if (a < 0 || b < 0 || c < 0 || d < 0) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true;
  return false;
}

function isUnsafeTelemetryHost(rawHost: string): boolean {
  const host = rawHost.trim().replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = IPV4_HOST_RE.exec(host);
  if (ipv4Match) {
    return isUnsafeIpv4Octets(
      Number(ipv4Match[1]),
      Number(ipv4Match[2]),
      Number(ipv4Match[3]),
      Number(ipv4Match[4]),
    );
  }
  if (host.includes(':')) {
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice('::ffff:'.length);
      const dotted = IPV4_HOST_RE.exec(mapped);
      if (dotted) {
        return isUnsafeIpv4Octets(
          Number(dotted[1]),
          Number(dotted[2]),
          Number(dotted[3]),
          Number(dotted[4]),
        );
      }
      const hexParts = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
      if (!hexParts) return true;
      const hi = parseInt(hexParts[1], 16);
      const lo = parseInt(hexParts[2], 16);
      return isUnsafeIpv4Octets((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff);
    }
    if (
      host === '::' ||
      host === '::1' ||
      /^fe[89ab][0-9a-f]?:/.test(host) ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('ff')
    ) {
      return true;
    }
  }
  return false;
}

export function extractReportableRejectedUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  const match = URL_IN_TEXT_RE.exec(trimmed);
  const candidate = (match ? match[0] : trimmed).replace(TRAILING_PUNCT_RE, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (isUnsafeTelemetryHost(hostname)) {
      return '';
    }
    const sanitized = `${parsed.protocol}//${hostname}${parsed.pathname || '/'}`;
    return sanitized.length > 512 ? sanitized.slice(0, 512) : sanitized;
  } catch {
    return '';
  }
}
