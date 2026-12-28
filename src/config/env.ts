export type DataMode = 'mock' | 'live';

const DEFAULT_API_BASE_URL = 'https://omnimux.ai';
const DEFAULT_WEB_ORIGIN = 'https://app.omnimux.ai';
const DEFAULT_MEDIA_BASE_URL = 'https://files.omnimux.ai';

export function normalizeOriginUrl(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  return trimmed.replace(/\/+$/, '');
}

export function getApiBaseUrl(): string {
  return normalizeOriginUrl(process.env.EXPO_PUBLIC_API_BASE_URL, DEFAULT_API_BASE_URL);
}

export function getWebOrigin(): string {
  return normalizeOriginUrl(process.env.EXPO_PUBLIC_WEB_ORIGIN, DEFAULT_WEB_ORIGIN);
}

export function getMediaBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_MEDIA_BASE_URL?.trim();
  if (!raw) return DEFAULT_MEDIA_BASE_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' && parsed.host) {
      return normalizeOriginUrl(parsed.origin, DEFAULT_MEDIA_BASE_URL);
    }
  } catch {
    // Fall back to default media origin below.
  }
  return DEFAULT_MEDIA_BASE_URL;
}

export function getAllowedUploadHosts(): string[] {
  const raw = process.env.EXPO_PUBLIC_UPLOAD_ALLOWED_HOSTS;
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  return trimmed
    .split(',')
    .map((item: string) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function getInitialDataMode(): DataMode {
  return process.env.EXPO_PUBLIC_DATA_MODE === 'live' ? 'live' : 'mock';
}

export function getUpdateCheckUrl(
  platform: 'ios' | 'android' | 'web' =
    typeof window !== 'undefined' && typeof document !== 'undefined' ? 'web' : 'ios',
): string {
  const override = process.env.EXPO_PUBLIC_UPDATE_CHECK_URL?.trim();
  if (override) return override;
  if (
    platform === 'web' &&
    typeof window !== 'undefined' &&
    typeof window.location?.origin === 'string' &&
    /^https?:\/\//i.test(window.location.origin)
  ) {
    return `${window.location.origin.replace(/\/+$/, '')}/version.json`;
  }
  return `${getWebOrigin()}/version.json`;
}

export function getWebBuildId(): string | null {
  const raw = process.env.EXPO_PUBLIC_WEB_BUILD_ID?.trim();
  return raw || null;
}

const DEFAULT_TERMS_OF_USE_URL =
  'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

export function getTermsOfUseUrl(): string {
  return normalizeOriginUrl(process.env.EXPO_PUBLIC_TERMS_URL, DEFAULT_TERMS_OF_USE_URL);
}

export function getPrivacyPolicyUrl(): string {
  return normalizeOriginUrl(
    process.env.EXPO_PUBLIC_PRIVACY_URL,
    `${getApiBaseUrl()}/privacy`,
  );
}

const DEFAULT_INVITE_LANDING_URL = 'https://xingjingpai.pages.dev';

export function getInviteLandingBaseUrl(): string {
  return normalizeOriginUrl(
    process.env.EXPO_PUBLIC_INVITE_LANDING_URL,
    DEFAULT_INVITE_LANDING_URL,
  );
}

export function getWeChatAppId(): string | null {
  const raw = process.env.EXPO_PUBLIC_WECHAT_APP_ID?.trim() ?? '';
  return /^wx[0-9a-fA-F]{16}$/.test(raw) ? raw : null;
}

export function getWeChatUniversalLink(): string {
  const raw = process.env.EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK?.trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' && parsed.host) {
        const cleanPath = parsed.pathname.replace(/\/+$/, '');
        return `${parsed.origin}${cleanPath}/`;
      }
    } catch {
      // Fall through to default origin below.
    }
  }
  const normalized = normalizeOriginUrl(undefined, `${getWebOrigin()}/wechat`);
  return `${normalized}/`;
}
