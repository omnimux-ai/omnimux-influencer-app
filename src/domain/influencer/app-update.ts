import { isRequestTimeoutError } from './network-resilience';

export type AppPlatform = 'ios' | 'android' | 'web';

export const APP_ABOUT_COPY = {
  brandName: '星镜拍',
  description: '面向女性主播与博主的短视频创作工具，支持形象建档、真人妆造、爆款复刻和画质提升。',
  storeUpdateHint: '请前往 TestFlight 或应用商店更新至最新版本。',
} as const;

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
}

export interface AppVersionManifest {
  schemaVersion: 1;
  version: string;
  ios?: PlatformReleaseEntry;
  android?: PlatformReleaseEntry;
  web?: PlatformReleaseEntry;
  notes: string[];
  updatedAt?: string;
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
      updateUrl: string | null;
      notes: string[];
      canReloadWeb: boolean;
      checkedAt: number;
    };

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)$/i;
const POSITIVE_INT_RE = /^\d+$/;
const MAX_RELEASE_NOTES = 5;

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
 * Allows only explicit `https://` update URLs so untrusted manifests cannot trigger arbitrary schemes.
 */
export function normalizeSafeUpdateUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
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

  const updateUrl = normalizeSafeUpdateUrl(raw.updateUrl);
  const notes = parseReleaseNotes(raw.notes);

  return {
    ...(version ? { version } : {}),
    buildNumber,
    webBuildId,
    updateUrl,
    ...(notes.length > 0 ? { notes } : {}),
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
  };
}

/**
 * Compares the running app version/build against the validated remote manifest.
 */
export function evaluateAppUpdate(
  installed: InstalledAppVersion,
  manifest: AppVersionManifest,
  now = Date.now(),
): UpdateCheckEvaluation {
  const target = manifest[installed.platform];
  const remoteVersion = target?.version ?? manifest.version;
  const remoteBuild = target?.buildNumber ?? null;
  const remoteWebBuildId = target?.webBuildId ?? null;
  const notes = target?.notes && target.notes.length > 0 ? target.notes : manifest.notes;
  const updateUrl = target?.updateUrl ?? null;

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
    return {
      status: 'update_available',
      currentLabel,
      latestLabel,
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
