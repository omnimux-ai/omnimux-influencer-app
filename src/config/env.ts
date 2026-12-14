export type DataMode = 'mock' | 'live';

const DEFAULT_API_BASE_URL = 'https://omnimux.ai';

export function getApiBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!raw) return DEFAULT_API_BASE_URL;
  return raw.replace(/\/+$/, '');
}

export function getInitialDataMode(): DataMode {
  return process.env.EXPO_PUBLIC_DATA_MODE === 'live' ? 'live' : 'mock';
}
