import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { getUpdateCheckUrl, getWebBuildId } from '@/config/env';
import {
  buildUpdateCheckRequestUrl,
  evaluateAppUpdate,
  normalizeSafeUpdateUrl,
  parsePositiveBuildNumber,
  parseVersionManifest,
  type AppPlatform,
  type InstalledAppVersion,
  type UpdateCheckEvaluation,
} from '@/domain/influencer/app-update';
import { fetchWithTimeout } from '@/domain/influencer/network-resilience';
import { openWebUrl } from '@/services/web/web-storage';

const UPDATE_CHECK_TIMEOUT_MS = 10_000;

export class AppUpdateCheckError extends Error {
  readonly code: 'http_error' | 'invalid_manifest';

  constructor(code: 'http_error' | 'invalid_manifest', message: string) {
    super(message);
    this.name = 'AppUpdateCheckError';
    this.code = code;
  }
}

function getCurrentPlatform(): AppPlatform {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return 'web';
}

function normalizeOptionalBuildString(raw: unknown): string | null {
  const parsed = parsePositiveBuildNumber(raw);
  return parsed !== null ? String(parsed) : null;
}

/**
 * Reads the currently installed app version and platform build identifier.
 */
export function getInstalledAppVersion(): InstalledAppVersion {
  const platform = getCurrentPlatform();
  const version = Constants.expoConfig?.version?.trim() || '1.0.0';

  let buildNumber: string | null = null;
  if (platform === 'ios') {
    buildNumber = normalizeOptionalBuildString(
      Constants.platform?.ios?.buildNumber ?? Constants.expoConfig?.ios?.buildNumber,
    );
  } else if (platform === 'android') {
    buildNumber = normalizeOptionalBuildString(
      Constants.platform?.android?.versionCode ?? Constants.expoConfig?.android?.versionCode,
    );
  }

  return {
    platform,
    version,
    buildNumber,
    webBuildId: platform === 'web' ? getWebBuildId() : null,
  };
}

/**
 * Fetches the remote version manifest with no-store caching and evaluates update availability.
 */
export async function checkForAppUpdate(opts?: {
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<UpdateCheckEvaluation> {
  const installed = getInstalledAppVersion();
  const requestUrl = buildUpdateCheckRequestUrl(getUpdateCheckUrl(installed.platform), Date.now());
  const res = await fetchWithTimeout(
    requestUrl,
    {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
      signal: opts?.signal,
    },
    opts?.timeoutMs ?? UPDATE_CHECK_TIMEOUT_MS,
  );

  if (!res.ok) {
    throw new AppUpdateCheckError('http_error', '暂时无法获取最新版本信息，请稍后重试');
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new AppUpdateCheckError('invalid_manifest', '暂时无法获取最新版本信息，请稍后重试');
  }

  const manifest = parseVersionManifest(body);
  if (!manifest) {
    throw new AppUpdateCheckError('invalid_manifest', '暂时无法获取最新版本信息，请稍后重试');
  }

  return evaluateAppUpdate(installed, manifest);
}

/**
 * Executes the update action (Web reload or verified HTTPS update destination).
 */
export async function openAppUpdateTarget(
  result: Extract<UpdateCheckEvaluation, { status: 'update_available' }>,
): Promise<boolean> {
  if (result.canReloadWeb) {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.reload();
      return true;
    }
    return false;
  }

  const safeUrl = normalizeSafeUpdateUrl(result.updateUrl);
  if (!safeUrl) return false;

  if (Platform.OS === 'web') {
    if (!openWebUrl(safeUrl) && typeof window !== 'undefined') {
      window.location.assign(safeUrl);
    }
    return true;
  }

  try {
    await WebBrowser.openBrowserAsync(safeUrl);
    return true;
  } catch {
    try {
      await Linking.openURL(safeUrl);
      return true;
    } catch {
      return false;
    }
  }
}
