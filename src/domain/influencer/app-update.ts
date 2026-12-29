import type { AppEdition } from './app-edition';
import { isRequestTimeoutError } from './network-resilience';

export type AppPlatform = 'ios' | 'android' | 'web';

export const AUTO_UPDATE_CHECK_COOLDOWN_MS = 10 * 60 * 1000;
export const APP_UPDATE_PREFS_STORAGE_KEY = 'starmiro_app_update_prefs_v1';

export const APP_ABOUT_COPY = {
  brandName: '星镜拍',
  description: '面向女性主播与博主的短视频创作工具，支持形象建档、真人妆造、爆款复刻和画质提升。',
  storeUpdateHint: '请前往 TestFlight 或应用商店更新至最新版本。',
  forceUpdateHint: '当前版本已停止兼容，升级后即可继续使用。',
} as const;

export interface EditionIcpFiling {
  number: string;
  url: string;
}

export const CN_APP_ICP_FILING: EditionIcpFiling = {
  number: '蜀ICP备2026084965号-2A',
  url: 'https://beian.miit.gov.cn/',
};

export function getEditionIcpFiling(edition: AppEdition): EditionIcpFiling | null {
  return edition === 'cn' ? CN_APP_ICP_FILING : null;
}

export interface InstalledAppVersion {
  platform: AppPlatform;
  version: string;
  buildNumber: string | null;
  webBuildId?: string | null;
}

export interface PlatformReleaseEntry {
  version?: string;
  buildNumber?: string | null;
  webBuildId?: string | null;
  updateUrl?: string | null;
  notes?: string[];
  minVersion?: string;
  minBuildNumber?: string | null;
  force?: boolean;
}

export interface AppVersionManifest {
  schemaVersion: 1;
  version: string;
  ios?: PlatformReleaseEntry;
  android?: PlatformReleaseEntry;
  web?: PlatformReleaseEntry;
  notes: string[];
  updatedAt?: string;
  minVersion?: string;
  force?: boolean;
}

export type UpdateCheckEvaluation =
  | {
      status: 'up_to_date';
      currentLabel: string;
      latestLabel: string;
      checkedAt: number;
    }
  | {
      status: 'update_available';
      currentLabel: string;
      latestLabel: string;
      releaseKey: string;
      isForced: boolean;
      updateUrl: string | null;
      notes: string[];
      canReloadWeb: boolean;
      checkedAt: number;
    };

export interface StoredAppUpdatePrefs {
  dismissedReleaseKey: string | null;
}

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)$/i;
const POSITIVE_INT_RE = /^\d+$/;
const MAX_RELEASE_NOTES = 5;
const ITMS_BETA_BARE_URL = 'itms-beta://';
const ITMS_BETA_SCHEME_RE = /^itms-beta:\/\//i;
const ITMS_BETA_BARE_RE = /^itms-beta:\/\/$/i;
const ITMS_BETA_ALLOWED_HOSTS = new Set(['beta.itunes.apple.com', 'testflight.apple.com']);
const IOS_SYSTEM_LINKING_HOSTS = new Set([
  'testflight.apple.com',
  'beta.itunes.apple.com',
  'apps.apple.com',
  'itunes.apple.com',
]);
const ANDROID_SYSTEM_LINKING_HOSTS = new Set(['play.google.com']);

export type UpdateOpenStrategy = 'system_linking_first' | 'in_app_browser_first';

export interface AppUpdateOpenDeps {
  platform: AppPlatform;
  openSystemUrl: (url: string) => Promise<unknown>;
  openInAppBrowser: (url: string) => Promise<unknown>;
  openWebTab: (url: string) => boolean;
  assignWebLocation: (url: string) => void;
  reloadWeb: () => boolean;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parses a strict `major.minor.patch` version string (with optional `v` prefix).
 */
export function parseSemver(raw: unknown): [number, number, number] | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = SEMVER_RE.exec(trimmed);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch) ||
    major < 0 ||
    minor < 0 ||
    patch < 0
  ) {
    return null;
  }
  return [major, minor, patch];
}

/**
 * Compares two semver strings: returns 1 if a > b, -1 if a < b, 0 if equal, or null if invalid.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 | null {
  const parsedA = parseSemver(a);
  const parsedB = parseSemver(b);
  if (!parsedA || !parsedB) return null;
  for (let i = 0; i < 3; i += 1) {
    if (parsedA[i] > parsedB[i]) return 1;
    if (parsedA[i] < parsedB[i]) return -1;
  }
  return 0;
}

/**
 * Parses a positive integer build number / Android versionCode from number or digit string.
 */
export function parsePositiveBuildNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw >= 1 ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!POSITIVE_INT_RE.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
  }
  return null;
}

/**
 * Allows `https://` update URLs and, on iOS, bare `itms-beta://` or allowlisted Apple TestFlight hosts.
 */
export function normalizeSafeUpdateUrl(
  raw: unknown,
  platform?: AppPlatform,
  edition: AppEdition = 'cn',
): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const allowsItmsBeta = platform === undefined || platform === 'ios';
  if (ITMS_BETA_BARE_RE.test(trimmed)) {
    return allowsItmsBeta ? ITMS_BETA_BARE_URL : null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return null;

    if (parsed.protocol === 'https:') {
      if (edition === 'global' && (platform === 'ios' || platform === 'android')) {
        const host = parsed.hostname.toLowerCase();
        const allowedHosts =
          platform === 'ios' ? IOS_SYSTEM_LINKING_HOSTS : ANDROID_SYSTEM_LINKING_HOSTS;
        if (!allowedHosts.has(host)) {
          return null;
        }
      }
      return parsed.toString();
    }

    if (parsed.protocol === 'itms-beta:') {
      if (!allowsItmsBeta) return null;
      if (!ITMS_BETA_SCHEME_RE.test(trimmed)) return null;
      if (parsed.port) return null;
      const host = parsed.hostname.toLowerCase();
      if (!ITMS_BETA_ALLOWED_HOSTS.has(host)) return null;
      // WHATWG URL preserves host casing for non-special schemes, so normalize it explicitly.
      return `itms-beta://${host}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Returns true when the URL uses the iOS TestFlight `itms-beta://` custom scheme.
 */
export function isTestFlightSchemeUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') return false;
  return ITMS_BETA_SCHEME_RE.test(url.trim());
}

/**
 * Routes TestFlight/store links through system linking first so Universal Links and native schemes launch directly.
 */
export function resolveAppUpdateOpenStrategy(
  url: string,
  platform: AppPlatform,
): UpdateOpenStrategy {
  const safeUrl = normalizeSafeUpdateUrl(url, platform);
  if (!safeUrl || platform === 'web') {
    return 'in_app_browser_first';
  }
  if (isTestFlightSchemeUrl(safeUrl)) {
    return 'system_linking_first';
  }
  try {
    const host = new URL(safeUrl).hostname.toLowerCase();
    if (platform === 'ios' && IOS_SYSTEM_LINKING_HOSTS.has(host)) {
      return 'system_linking_first';
    }
    if (platform === 'android' && ANDROID_SYSTEM_LINKING_HOSTS.has(host)) {
      return 'system_linking_first';
    }
  } catch {
    return 'in_app_browser_first';
  }
  return 'in_app_browser_first';
}

/**
 * Returns a browser-safe fallback URL for a failed system-linking open, without inventing web pages for bare or internal schemes.
 */
export function resolveUpdateBrowserFallbackUrl(url: string): string | null {
  const safeUrl = normalizeSafeUpdateUrl(url);
  if (!safeUrl || safeUrl === ITMS_BETA_BARE_URL) return null;
  try {
    const parsed = new URL(safeUrl);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    if (
      parsed.protocol === 'itms-beta:' &&
      parsed.hostname.toLowerCase() === 'testflight.apple.com' &&
      parsed.pathname &&
      parsed.pathname !== '/'
    ) {
      return new URL(
        `https://testflight.apple.com${parsed.pathname}${parsed.search}${parsed.hash}`,
      ).toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Executes the validated update action according to platform and target link strategy.
 */
export async function executeAppUpdateOpen(
  result: Extract<UpdateCheckEvaluation, { status: 'update_available' }>,
  deps: AppUpdateOpenDeps,
): Promise<boolean> {
  if (result.canReloadWeb) {
    return deps.platform === 'web' ? deps.reloadWeb() : false;
  }

  const safeUrl = normalizeSafeUpdateUrl(result.updateUrl, deps.platform);
  if (!safeUrl) return false;

  if (deps.platform === 'web') {
    if (!deps.openWebTab(safeUrl)) {
      deps.assignWebLocation(safeUrl);
    }
    return true;
  }

  const strategy = resolveAppUpdateOpenStrategy(safeUrl, deps.platform);
  if (strategy === 'system_linking_first') {
    try {
      await deps.openSystemUrl(safeUrl);
      return true;
    } catch {
      const fallbackUrl = resolveUpdateBrowserFallbackUrl(safeUrl);
      if (!fallbackUrl) return false;
      try {
        await deps.openInAppBrowser(fallbackUrl);
        return true;
      } catch {
        return false;
      }
    }
  }

  try {
    await deps.openInAppBrowser(safeUrl);
    return true;
  } catch {
    try {
      await deps.openSystemUrl(safeUrl);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Formats an actionable error message when opening the update destination fails.
 */
export function formatUpdateOpenErrorMessage(updateUrl: string | null | undefined): string {
  if (isTestFlightSchemeUrl(updateUrl)) {
    return '无法打开 TestFlight，请确认已安装 TestFlight 后重试';
  }
  return '无法打开更新页面，请稍后重试';
}

function normalizeVersionText(version: string): string {
  const trimmed = version.trim().replace(/^v/i, '');
  return trimmed || '1.0.0';
}

/**
 * Formats user-visible version text without middle-dot separators, preserving build number on native.
 */
export function formatAppVersionLabel(
  version: string,
  buildNumber: string | null,
  platform: AppPlatform,
): string {
  const normalizedVersion = normalizeVersionText(version);
  if (platform === 'web') {
    return normalizedVersion;
  }
  const parsedBuild = parsePositiveBuildNumber(buildNumber);
  if (parsedBuild === null) {
    return normalizedVersion;
  }
  return `${normalizedVersion} (${parsedBuild})`;
}

function parseReleaseNotes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const notes: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;
    notes.push(trimmed);
    if (notes.length >= MAX_RELEASE_NOTES) break;
  }
  return notes;
}

function parsePlatformEntry(
  raw: unknown,
  platform: AppPlatform,
): PlatformReleaseEntry | undefined | null {
  if (raw === undefined || raw === null) return undefined;
  if (!isPlainObject(raw)) return null;

  let version: string | undefined;
  if (raw.version !== undefined && raw.version !== null) {
    if (typeof raw.version !== 'string' || parseSemver(raw.version) === null) {
      return null;
    }
    version = normalizeVersionText(raw.version);
  }

  let buildNumber: string | null = null;
  if (platform === 'ios') {
    const parsedBuild = parsePositiveBuildNumber(raw.buildNumber);
    buildNumber = parsedBuild !== null ? String(parsedBuild) : null;
  } else if (platform === 'android') {
    const parsedBuild = parsePositiveBuildNumber(raw.versionCode ?? raw.buildNumber);
    buildNumber = parsedBuild !== null ? String(parsedBuild) : null;
  }

  const webBuildId =
    platform === 'web' && typeof raw.buildId === 'string' && raw.buildId.trim()
      ? raw.buildId.trim()
      : null;

  let minVersion: string | undefined;
  if (raw.minVersion !== undefined && raw.minVersion !== null) {
    if (typeof raw.minVersion !== 'string' || parseSemver(raw.minVersion) === null) {
      return null;
    }
    minVersion = normalizeVersionText(raw.minVersion);
  }

  let minBuildNumber: string | undefined;
  if (platform === 'ios' && raw.minBuildNumber !== undefined && raw.minBuildNumber !== null) {
    const parsedMinBuild = parsePositiveBuildNumber(raw.minBuildNumber);
    if (parsedMinBuild === null) {
      return null;
    }
    minBuildNumber = String(parsedMinBuild);
  } else if (platform === 'android') {
    const rawAndroidMin = raw.minVersionCode ?? raw.minBuildNumber;
    if (rawAndroidMin !== undefined && rawAndroidMin !== null) {
      const parsedMinBuild = parsePositiveBuildNumber(rawAndroidMin);
      if (parsedMinBuild === null) {
        return null;
      }
      minBuildNumber = String(parsedMinBuild);
    }
  }

  let force = false;
  if (raw.force !== undefined && raw.force !== null) {
    if (typeof raw.force !== 'boolean') {
      return null;
    }
    force = raw.force;
  }

  const updateUrl = normalizeSafeUpdateUrl(raw.updateUrl, platform);
  const notes = parseReleaseNotes(raw.notes);

  return {
    ...(version ? { version } : {}),
    buildNumber,
    webBuildId,
    updateUrl,
    ...(notes.length > 0 ? { notes } : {}),
    ...(minVersion ? { minVersion } : {}),
    ...(minBuildNumber ? { minBuildNumber } : {}),
    ...(force ? { force: true } : {}),
  };
}

/**
 * Strictly validates a remote `version.json` payload, returning `null` on HTML, 404 JSON, or corrupt entries.
 */
export function parseVersionManifest(raw: unknown): AppVersionManifest | null {
  if (!isPlainObject(raw)) return null;
  if (raw.schemaVersion !== 1) return null;
  if (typeof raw.version !== 'string' || parseSemver(raw.version) === null) {
    return null;
  }

  let minVersion: string | undefined;
  if (raw.minVersion !== undefined && raw.minVersion !== null) {
    if (typeof raw.minVersion !== 'string' || parseSemver(raw.minVersion) === null) {
      return null;
    }
    minVersion = normalizeVersionText(raw.minVersion);
  }

  let force = false;
  if (raw.force !== undefined && raw.force !== null) {
    if (typeof raw.force !== 'boolean') {
      return null;
    }
    force = raw.force;
  }

  const ios = parsePlatformEntry(raw.ios, 'ios');
  const android = parsePlatformEntry(raw.android, 'android');
  const web = parsePlatformEntry(raw.web, 'web');
  if (ios === null || android === null || web === null) {
    return null;
  }

  const updatedAt =
    typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? raw.updatedAt.trim() : undefined;

  return {
    schemaVersion: 1,
    version: normalizeVersionText(raw.version),
    ...(ios ? { ios } : {}),
    ...(android ? { android } : {}),
    ...(web ? { web } : {}),
    notes: parseReleaseNotes(raw.notes),
    ...(updatedAt ? { updatedAt } : {}),
    ...(minVersion ? { minVersion } : {}),
    ...(force ? { force: true } : {}),
  };
}

/**
 * Formats a deterministic release identifier used for dismiss/snooze persistence across app launches.
 */
export function formatAppReleaseKey(
  platform: AppPlatform,
  version: string,
  buildNumber: string | null,
  webBuildId?: string | null,
): string {
  const normalizedVersion = normalizeVersionText(version);
  if (platform === 'web') {
    const trimmedBuildId = webBuildId?.trim();
    return trimmedBuildId ? `web:${normalizedVersion}+${trimmedBuildId}` : `web:${normalizedVersion}`;
  }
  const parsedBuild = parsePositiveBuildNumber(buildNumber);
  return parsedBuild !== null
    ? `${platform}:${normalizedVersion}+${parsedBuild}`
    : `${platform}:${normalizedVersion}`;
}

/**
 * Compares the running app version/build against the validated remote manifest.
 */
export function evaluateAppUpdate(
  installed: InstalledAppVersion,
  manifest: AppVersionManifest,
  now = Date.now(),
  edition: AppEdition = 'cn',
): UpdateCheckEvaluation {
  const target = manifest[installed.platform];
  const remoteVersion = target?.version ?? manifest.version;
  const remoteBuild = target?.buildNumber ?? null;
  const remoteWebBuildId = target?.webBuildId ?? null;
  const notes = target?.notes && target.notes.length > 0 ? target.notes : manifest.notes;
  const updateUrl = target?.updateUrl
    ? normalizeSafeUpdateUrl(target.updateUrl, installed.platform, edition)
    : null;

  const currentLabel = formatAppVersionLabel(
    installed.version,
    installed.buildNumber,
    installed.platform,
  );
  const latestLabel = formatAppVersionLabel(
    remoteVersion,
    remoteBuild,
    installed.platform,
  );

  const cmp = compareSemver(remoteVersion, installed.version);
  let hasUpdate = false;

  if (cmp === 1) {
    hasUpdate = true;
  } else if (cmp === 0) {
    if (installed.platform === 'ios' || installed.platform === 'android') {
      const installedBuildNum = parsePositiveBuildNumber(installed.buildNumber);
      const remoteBuildNum = parsePositiveBuildNumber(remoteBuild);
      if (installedBuildNum !== null && remoteBuildNum !== null && remoteBuildNum > installedBuildNum) {
        hasUpdate = true;
      }
    } else if (installed.platform === 'web') {
      const localWebBuild = installed.webBuildId?.trim();
      const remoteWebBuild = remoteWebBuildId?.trim();
      if (localWebBuild && remoteWebBuild && localWebBuild !== remoteWebBuild) {
        hasUpdate = true;
      }
    }
  }

  if (hasUpdate) {
    const forceFlag = target?.force === true || manifest.force === true;
    const explicitMinVersion = target?.minVersion ?? manifest.minVersion ?? null;
    const minBuildNum =
      installed.platform === 'ios' || installed.platform === 'android'
        ? parsePositiveBuildNumber(target?.minBuildNumber)
        : null;
    const effectiveMinVersion =
      explicitMinVersion ?? (minBuildNum !== null ? remoteVersion : null);

    let belowMin = false;
    if (effectiveMinVersion) {
      const minCmp = compareSemver(installed.version, effectiveMinVersion);
      if (minCmp === -1) {
        belowMin = true;
      } else if (minCmp === 0 && minBuildNum !== null) {
        const installedBuildNum = parsePositiveBuildNumber(installed.buildNumber);
        if (installedBuildNum !== null && installedBuildNum < minBuildNum) {
          belowMin = true;
        }
      }
    }

    const isForced = forceFlag || belowMin;

    return {
      status: 'update_available',
      currentLabel,
      latestLabel,
      releaseKey: formatAppReleaseKey(
        installed.platform,
        remoteVersion,
        remoteBuild,
        remoteWebBuildId,
      ),
      isForced,
      updateUrl,
      notes,
      canReloadWeb: installed.platform === 'web' && !updateUrl,
      checkedAt: now,
    };
  }

  return {
    status: 'up_to_date',
    currentLabel,
    latestLabel,
    checkedAt: now,
  };
}

/**
 * Safely parses persisted update prompt preferences from local storage.
 */
export function parseStoredAppUpdatePrefs(raw: string | null | undefined): StoredAppUpdatePrefs {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { dismissedReleaseKey: null };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isPlainObject(parsed)) {
      return { dismissedReleaseKey: null };
    }
    const candidate = parsed.dismissedReleaseKey;
    if (typeof candidate === 'string' && candidate.trim()) {
      return { dismissedReleaseKey: candidate.trim() };
    }
    return { dismissedReleaseKey: null };
  } catch {
    return { dismissedReleaseKey: null };
  }
}

/**
 * Enforces in-flight mutual exclusion and cooldown throttling for automatic background checks.
 */
export function shouldRunAutoUpdateCheck(params: {
  isChecking: boolean;
  lastAttemptAt: number | null;
  now: number;
  cooldownMs?: number;
  force?: boolean;
}): boolean {
  if (params.isChecking) return false;
  if (params.force) return true;
  if (params.lastAttemptAt === null) return true;
  const cooldownMs = params.cooldownMs ?? AUTO_UPDATE_CHECK_COOLDOWN_MS;
  return params.now - params.lastAttemptAt >= cooldownMs;
}

/**
 * Determines whether the global update sheet should auto-present after evaluation or modal close.
 */
export function shouldPresentAutoUpdatePrompt(params: {
  evaluation: UpdateCheckEvaluation | null;
  dismissedReleaseKey: string | null;
  snoozedReleaseKey: string | null;
  isBlockingModalOpen: boolean;
}): boolean {
  const { evaluation, dismissedReleaseKey, snoozedReleaseKey, isBlockingModalOpen } = params;
  if (!evaluation || evaluation.status !== 'update_available') {
    return false;
  }
  if (evaluation.isForced) {
    return true;
  }
  if (dismissedReleaseKey === evaluation.releaseKey) {
    return false;
  }
  if (snoozedReleaseKey === evaluation.releaseKey) {
    return false;
  }
  if (isBlockingModalOpen) {
    return false;
  }
  return true;
}

/**
 * Shows the Home profile badge when an update is available and either forced or not permanently dismissed.
 */
export function shouldShowHomeUpdateBadge(
  evaluation: UpdateCheckEvaluation | null,
  dismissedReleaseKey: string | null,
): boolean {
  if (!evaluation || evaluation.status !== 'update_available') {
    return false;
  }
  if (evaluation.isForced) {
    return true;
  }
  return dismissedReleaseKey !== evaluation.releaseKey;
}

/**
 * Reports whether any newer release is currently known, regardless of Home dismiss preference.
 */
export function hasAvailableAppUpdate(evaluation: UpdateCheckEvaluation | null): boolean {
  return evaluation?.status === 'update_available';
}

/**
 * Appends a cache-busting query timestamp cleanly to an update manifest URL.
 */
export function buildUpdateCheckRequestUrl(baseUrl: string, cacheBustTimestamp: number): string {
  const separator = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${separator}t=${Math.floor(cacheBustTimestamp)}`;
}

/**
 * Translates update-check failures into actionable creator-facing Chinese messages.
 */
export function formatUpdateCheckErrorMessage(error: unknown): string {
  if (isRequestTimeoutError(error)) {
    return '检查更新超时，请检查网络后重试';
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    ((error as { code?: unknown }).code === 'invalid_manifest' ||
      (error as { code?: unknown }).code === 'http_error')
  ) {
    return '暂时无法获取最新版本信息，请稍后重试';
  }
  return '网络连接失败，请检查网络后重试';
}
