export type DataMode = 'mock' | 'live';

const DEFAULT_API_BASE_URL = 'https://omnimux.ai';
const DEFAULT_WEB_ORIGIN = 'https://app.omnimux.ai';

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

export function getInitialDataMode(): DataMode {
  return process.env.EXPO_PUBLIC_DATA_MODE === 'live' ? 'live' : 'mock';
}

export function getExploreSurface(): 'app' | 'web' {
  return typeof window !== 'undefined' && typeof document !== 'undefined' ? 'web' : 'app';
}
