#!/usr/bin/env node
/**
 * Validates and injects deploy-time `ios.updateUrl` / `android.updateUrl`
 * (and optional `web.buildId`) into an exported edition version manifest JSON.
 *
 * Usage:
 *   node scripts/ops/inject-manifest-update-urls.mjs \
 *     --manifest <path> \
 *     --edition <cn|global> \
 *     [--ios-url <url>] \
 *     [--android-url <url>] \
 *     [--web-build-id <id>]
 *
 * When --ios-url / --android-url are omitted, reads DEPLOY_IOS_UPDATE_URL and
 * DEPLOY_ANDROID_UPDATE_URL from the environment. Empty values are treated as
 * unset and preserve existing manifest fields.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDiagnostics } from './diagnostics.mjs';

const ITMS_BETA_BARE_RE = /^itms-beta:\/\/$/i;
const ITMS_BETA_SCHEME_RE = /^itms-beta:\/\//i;
const ITMS_BETA_ALLOWED_HOSTS = new Set(['beta.itunes.apple.com', 'testflight.apple.com']);
const GLOBAL_IOS_HTTPS_ALLOWED_HOSTS = new Set([
  'testflight.apple.com',
  'beta.itunes.apple.com',
  'apps.apple.com',
  'itunes.apple.com',
]);
const GLOBAL_ANDROID_HTTPS_ALLOWED_HOSTS = new Set(['play.google.com']);
const CN_FORBIDDEN_HOSTS = Object.freeze(['starmiro.omnimux.ai']);
const GLOBAL_FORBIDDEN_HOSTS = Object.freeze([
  'shuangziyun.cn',
  'api.shuangziyun.cn',
  'media.shuangziyun.cn',
  'xingjingpai.pages.dev',
]);

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hostMatchesForbidden(hostname, forbiddenHosts) {
  const normalized = String(hostname || '').trim().toLowerCase();
  if (!normalized) return null;
  for (const forbidden of forbiddenHosts) {
    if (normalized === forbidden || normalized.endsWith(`.${forbidden}`)) {
      return forbidden;
    }
  }
  return null;
}

/**
 * Normalizes and validates a deploy-time store/TestFlight update URL for a
 * given platform (`ios` | `android`) and edition (`cn` | `global`).
 *
 * Returns:
 *   - `null` when `raw` is empty/whitespace (meaning unset / no-op)
 *   - normalized URL string when valid
 *   - `undefined` when invalid or disallowed for the platform/edition
 */
export function normalizeDeployUpdateUrl(raw, platform, edition) {
  if (platform !== 'ios' && platform !== 'android') {
    return undefined;
  }
  if (edition !== 'cn' && edition !== 'global') {
    return undefined;
  }

  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return null;
  }

  if (platform === 'ios' && ITMS_BETA_BARE_RE.test(trimmed)) {
    return 'itms-beta://';
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }

  if (parsed.username || parsed.password) {
    return undefined;
  }

  if (parsed.protocol === 'https:') {
    const host = parsed.hostname.toLowerCase();
    if (edition === 'global') {
      if (hostMatchesForbidden(host, GLOBAL_FORBIDDEN_HOSTS)) {
        return undefined;
      }
      const allowedHosts =
        platform === 'ios'
          ? GLOBAL_IOS_HTTPS_ALLOWED_HOSTS
          : GLOBAL_ANDROID_HTTPS_ALLOWED_HOSTS;
      if (!allowedHosts.has(host)) {
        return undefined;
      }
    } else if (hostMatchesForbidden(host, CN_FORBIDDEN_HOSTS)) {
      return undefined;
    }
    return parsed.toString();
  }

  if (parsed.protocol === 'itms-beta:') {
    if (platform !== 'ios') return undefined;
    if (!ITMS_BETA_SCHEME_RE.test(trimmed)) return undefined;
    if (parsed.port) return undefined;
    const host = parsed.hostname.toLowerCase();
    if (!ITMS_BETA_ALLOWED_HOSTS.has(host)) return undefined;
    // WHATWG URL preserves host casing for non-special schemes; normalize explicitly.
    return `itms-beta://${host}${parsed.pathname}${parsed.search}${parsed.hash}`;
  }

  return undefined;
}

/**
 * Applies validated deploy-time update URLs and optional web build ID to a
 * parsed version manifest without mutating the input object.
 */
export function applyManifestUpdateUrls({
  manifest,
  edition,
  iosUrlRaw = '',
  androidUrlRaw = '',
  webBuildId = '',
  now = new Date(),
}) {
  const problems = [];

  if (edition !== 'cn' && edition !== 'global') {
    problems.push({
      rule: 'invalid-edition',
      target: 'edition',
      observed: String(edition ?? '(missing)'),
      constraint: "Edition must be explicitly 'cn' or 'global'.",
      fix: 'Pass --edition cn or --edition global.',
    });
  }

  if (!isPlainObject(manifest)) {
    problems.push({
      rule: 'invalid-manifest',
      target: 'manifest',
      observed: manifest === null ? 'null' : typeof manifest,
      constraint: 'Version manifest must be a JSON object.',
      fix: 'Ensure the target manifest file contains a valid JSON object.',
    });
    return { ok: false, manifest: null, problems };
  }

  if (manifest.schemaVersion !== 1) {
    problems.push({
      rule: 'invalid-manifest-schema',
      target: 'manifest.schemaVersion',
      observed: String(manifest.schemaVersion),
      constraint: 'Version manifest schemaVersion must be 1.',
      fix: 'Restore "schemaVersion": 1 in the version manifest.',
    });
  }

  if (typeof manifest.version !== 'string' || !manifest.version.trim()) {
    problems.push({
      rule: 'invalid-manifest-version',
      target: 'manifest.version',
      observed: String(manifest.version ?? '(missing)'),
      constraint: 'Version manifest must declare a non-empty string version.',
      fix: 'Restore a valid semver "version" in the version manifest.',
    });
  }

  if (problems.length > 0) {
    return { ok: false, manifest: null, problems };
  }

  const next = { ...manifest };
  let iosInjected = false;
  let androidInjected = false;
  let webBuildIdInjected = false;

  const trimmedIos = typeof iosUrlRaw === 'string' ? iosUrlRaw.trim() : '';
  if (trimmedIos) {
    const iosUrl = normalizeDeployUpdateUrl(trimmedIos, 'ios', edition);
    if (!iosUrl) {
      problems.push({
        rule: 'invalid-ios-update-url',
        target: 'ios.updateUrl',
        observed: 'disallowed or malformed URL',
        constraint:
          edition === 'global'
            ? 'Global iOS updateUrl must use an Apple TestFlight/App Store https:// host or allowlisted itms-beta:// link without credentials.'
            : 'CN iOS updateUrl must use a valid https:// URL (no cross-edition hosts) or allowlisted itms-beta:// link without credentials.',
        fix: 'Update the deployment iOS update URL variable or leave it empty.',
      });
    } else {
      next.ios = { ...(isPlainObject(next.ios) ? next.ios : {}), updateUrl: iosUrl };
      iosInjected = true;
    }
  }

  const trimmedAndroid = typeof androidUrlRaw === 'string' ? androidUrlRaw.trim() : '';
  if (trimmedAndroid) {
    const androidUrl = normalizeDeployUpdateUrl(trimmedAndroid, 'android', edition);
    if (!androidUrl) {
      problems.push({
        rule: 'invalid-android-update-url',
        target: 'android.updateUrl',
        observed: 'disallowed or malformed URL',
        constraint:
          edition === 'global'
            ? 'Global Android updateUrl must use https://play.google.com without credentials.'
            : 'CN Android updateUrl must use a valid https:// URL without credentials or cross-edition hosts.',
        fix: 'Update the deployment Android update URL variable or leave it empty.',
      });
    } else {
      next.android = { ...(isPlainObject(next.android) ? next.android : {}), updateUrl: androidUrl };
      androidInjected = true;
    }
  }

  const trimmedWebBuildId = typeof webBuildId === 'string' ? webBuildId.trim() : '';
  if (trimmedWebBuildId) {
    next.web = {
      ...(isPlainObject(next.web) ? next.web : {}),
      version: next.version,
      buildId: trimmedWebBuildId,
    };
    webBuildIdInjected = true;
  }

  if (problems.length > 0) {
    return { ok: false, manifest: null, problems };
  }

  next.updatedAt = now instanceof Date ? now.toISOString() : String(now);

  return {
    ok: true,
    manifest: next,
    iosInjected,
    androidInjected,
    webBuildIdInjected,
    problems: [],
  };
}

function parseCliArgs(argv) {
  let manifestPath = '';
  let edition = '';
  let iosUrlRaw = process.env.DEPLOY_IOS_UPDATE_URL ?? '';
  let androidUrlRaw = process.env.DEPLOY_ANDROID_UPDATE_URL ?? '';
  let webBuildId = '';
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--manifest') {
      const next = argv[++i];
      if (!next) throw new Error('Missing path after --manifest');
      manifestPath = next;
    } else if (arg === '--edition') {
      const next = argv[++i];
      if (!next) throw new Error('Missing value after --edition');
      edition = next.trim().toLowerCase();
    } else if (arg === '--ios-url') {
      if (i + 1 >= argv.length) throw new Error('Missing value after --ios-url');
      iosUrlRaw = argv[++i];
    } else if (arg === '--android-url') {
      if (i + 1 >= argv.length) throw new Error('Missing value after --android-url');
      androidUrlRaw = argv[++i];
    } else if (arg === '--web-build-id') {
      if (i + 1 >= argv.length) throw new Error('Missing value after --web-build-id');
      webBuildId = argv[++i];
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return { manifestPath, edition, iosUrlRaw, androidUrlRaw, webBuildId, help };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    if (args.help) {
      console.log(
        'Usage: node scripts/ops/inject-manifest-update-urls.mjs --manifest <path> --edition <cn|global> [--ios-url <url>] [--android-url <url>] [--web-build-id <id>]',
      );
      process.exit(0);
    }

    if (!args.manifestPath) {
      console.error(
        formatDiagnostics('inject-manifest-update-urls', [
          {
            rule: 'missing-manifest-arg',
            target: '--manifest',
            observed: '(unset)',
            constraint: '--manifest <path> is required.',
            fix: 'Pass --manifest path/to/version.json.',
          },
        ]),
      );
      process.exit(1);
    }

    const absManifestPath = resolve(args.manifestPath);
    let parsedManifest;
    try {
      parsedManifest = JSON.parse(readFileSync(absManifestPath, 'utf8'));
    } catch (error) {
      console.error(
        formatDiagnostics('inject-manifest-update-urls', [
          {
            rule: 'manifest-read-error',
            target: args.manifestPath,
            observed: error instanceof Error ? error.message : String(error),
            constraint: 'Manifest file must exist and contain valid JSON.',
            fix: 'Ensure the manifest path exists and is valid JSON before injection.',
          },
        ]),
      );
      process.exit(1);
    }

    const result = applyManifestUpdateUrls({
      manifest: parsedManifest,
      edition: args.edition,
      iosUrlRaw: args.iosUrlRaw,
      androidUrlRaw: args.androidUrlRaw,
      webBuildId: args.webBuildId,
    });

    if (!result.ok) {
      console.error(formatDiagnostics('inject-manifest-update-urls', result.problems));
      process.exit(1);
    }

    writeFileSync(absManifestPath, `${JSON.stringify(result.manifest, null, 2)}\n`, 'utf8');
    console.log(
      `inject-manifest-update-urls: OK (edition=${args.edition}, version=${result.manifest.version}, iosUpdateUrl=${result.iosInjected ? 'injected' : 'unchanged'}, androidUpdateUrl=${result.androidInjected ? 'injected' : 'unchanged'}, webBuildId=${result.webBuildIdInjected ? 'injected' : 'unchanged'})`,
    );
  } catch (error) {
    console.error(
      `[inject-manifest-update-urls] ERROR: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
}
