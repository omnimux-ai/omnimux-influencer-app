import {
  getEditionCapabilitiesFor,
  normalizeAppEdition,
  normalizePublicAssetMarket,
  type AppCurrency,
  type AppEdition,
  type AppEditionCapabilities,
  type PublicAssetMarket,
} from '@/domain/influencer/app-edition';

export type DataMode = 'mock' | 'live';

const DEFAULT_API_BASE_URL = 'https://omnimux.ai';
const DEFAULT_CN_WEB_ORIGIN = 'https://app.omnimux.ai';
const DEFAULT_GLOBAL_WEB_ORIGIN = 'https://starmiro.omnimux.ai';
const DEFAULT_MEDIA_BASE_URL = 'https://files.omnimux.ai';

export function getAppEdition(): AppEdition {
  return normalizeAppEdition(process.env.EXPO_PUBLIC_APP_EDITION);
}

export function getEditionCapabilities(): AppEditionCapabilities {
  return getEditionCapabilitiesFor(getAppEdition());
}

export function getPublicAssetMarket(): PublicAssetMarket {
  return normalizePublicAssetMarket(
    process.env.EXPO_PUBLIC_PUBLIC_ASSET_MARKET,
    getEditionCapabilities().defaultMarket,
  );
}

export function getAppDeepLinkScheme(): string {
  return getEditionCapabilities().deepLinkScheme;
}

export function getDefaultCurrency(): AppCurrency {
  return getEditionCapabilities().defaultCurrency;
}

export function normalizeOriginUrl(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  return trimmed.replace(/\/+$/, '');
}

export function getApiBaseUrl(): string {
  return normalizeOriginUrl(process.env.EXPO_PUBLIC_API_BASE_URL, DEFAULT_API_BASE_URL);
}

export function getWebOrigin(): string {
  const fallback =
    getAppEdition() === 'global' ? DEFAULT_GLOBAL_WEB_ORIGIN : DEFAULT_CN_WEB_ORIGIN;
  return normalizeOriginUrl(process.env.EXPO_PUBLIC_WEB_ORIGIN, fallback);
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
  const manifestFile = getAppEdition() === 'global' ? 'version-global.json' : 'version.json';
  return `${getWebOrigin()}/${manifestFile}`;
}

export function getWebBuildId(): string | null {
  const raw = process.env.EXPO_PUBLIC_WEB_BUILD_ID?.trim();
  return raw || null;
}

const DEFAULT_TERMS_OF_USE_URL =
  'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

export function getTermsOfUseUrl(): string {
  const fallback =
    getAppEdition() === 'global' ? `${getWebOrigin()}/terms` : DEFAULT_TERMS_OF_USE_URL;
  return normalizeOriginUrl(process.env.EXPO_PUBLIC_TERMS_URL, fallback);
}

export function getPrivacyPolicyUrl(): string {
  const fallback =
    getAppEdition() === 'global' ? `${getWebOrigin()}/privacy` : `${getApiBaseUrl()}/privacy`;
  return normalizeOriginUrl(process.env.EXPO_PUBLIC_PRIVACY_URL, fallback);
}

export function getSupportUrl(): string {
  const fallback =
    getAppEdition() === 'global' ? `${getWebOrigin()}/support` : `${getApiBaseUrl()}/support`;
  return normalizeOriginUrl(process.env.EXPO_PUBLIC_SUPPORT_URL, fallback);
}

export function getDataDeletionUrl(): string {
  const fallback = `${getWebOrigin()}/delete-account`;
  return normalizeOriginUrl(process.env.EXPO_PUBLIC_DATA_DELETION_URL, fallback);
}

const DEFAULT_POSTHOG_HOST = 'https://eu.i.posthog.com';
const POSTHOG_PROJECT_TOKEN_RE = /^phc_[A-Za-z0-9]{16,128}$/;

/**
 * PostHog Cloud (EU) project token for the global (Starmiro) edition only.
 * Project tokens are publishable client keys; the cn edition never returns a
 * token, so it can never initialize or send product analytics.
 */
export function getPostHogProjectToken(): string | null {
  if (getAppEdition() !== 'global') return null;
  const raw = process.env.EXPO_PUBLIC_POSTHOG_KEY?.trim() ?? '';
  return POSTHOG_PROJECT_TOKEN_RE.test(raw) ? raw : null;
}

export function getPostHogHost(): string {
  const raw = process.env.EXPO_PUBLIC_POSTHOG_HOST?.trim() ?? '';
  if (!raw) return DEFAULT_POSTHOG_HOST;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' && parsed.hostname === 'eu.i.posthog.com') {
      return parsed.origin;
    }
  } catch {
    // Fall through to the default EU ingest host.
  }
  return DEFAULT_POSTHOG_HOST;
}

export function getGoogleIosClientId(): string | null {
  const raw = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  return raw || null;
}

export function getGoogleWebClientId(): string | null {
  const raw = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  return raw || null;
}

const DEFAULT_CN_INVITE_LANDING_URL = 'https://xingjingpai.pages.dev';

export function getInviteLandingBaseUrl(): string {
  const fallback =
    getAppEdition() === 'global' ? getWebOrigin() : DEFAULT_CN_INVITE_LANDING_URL;
  return normalizeOriginUrl(process.env.EXPO_PUBLIC_INVITE_LANDING_URL, fallback);
}

export function getWeChatAppId(): string | null {
  if (getAppEdition() === 'global') {
    return null;
  }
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
