#!/usr/bin/env node
/**
 * Build artifact and version consistency gate:
 *   1. Verifies `package.json`, `app.config.ts`, and `public/version.json` agree
 *      on version and iOS buildNumber.
 *   2. Verifies exported Web H5 bundle (`dist/`) contains required files, valid
 *      headers/version manifest, live JS script references, bounded bundle sizes,
 *      and zero leaked dev-auth runtime or secret markers.
 *
 * Usage:
 *   node scripts/ops/verify-export.mjs [--versions-only] [--platform web|ios] [--dist <dir>] [--cwd <dir>]
 *     [--expect-live] [--edition cn|global] [--expect-api-url <url>] [--expect-media-url <url>]
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDiagnostics } from './diagnostics.mjs';

export const MAX_WEB_DIST_BYTES = 25 * 1024 * 1024;
export const MAX_WEB_JS_CHUNK_BYTES = 8 * 1024 * 1024;
export const MAX_IOS_DIST_BYTES = 50 * 1024 * 1024;
export const MAX_IOS_BUNDLE_BYTES = 25 * 1024 * 1024;
export const MIN_IOS_BUNDLE_BYTES = 512 * 1024;
export const REQUIRED_WEB_FILES = ['index.html', '_redirects', 'version.json', '_headers'];

export const FORBIDDEN_PROD_BUNDLE_PATTERNS = [
  {
    rule: 'dev-auth-runtime-toast',
    label: 'dev-auth runtime failure toast (indicates __DEV__ branch was not eliminated)',
    regex: /本地开发授权握手失败/,
  },
  {
    rule: 'dev-auth-runtime-toast',
    label: 'dev-auth runtime token toast (indicates __DEV__ branch was not eliminated)',
    regex: /本地测试令牌无效或已过期/,
  },
  {
    rule: 'dev-auth-handshake-bundled',
    label: 'dev_auth_port parameter (dev-auth-handshake module leaked into production bundle)',
    regex: /dev_auth_port/,
  },
  {
    rule: 'dev-auth-handshake-bundled',
    label: 'dev_auth_nonce parameter (dev-auth-handshake module leaked into production bundle)',
    regex: /dev_auth_nonce/,
  },
  {
    rule: 'dev-auth-handshake-bundled',
    label: 'claimDevAuthToken symbol (dev-auth-handshake module leaked into production bundle)',
    regex: /claimDevAuthToken/,
  },
  {
    rule: 'dev-auth-handshake-bundled',
    label: 'parseDevAuthDeepLink symbol (dev-auth-handshake module leaked into production bundle)',
    regex: /parseDevAuthDeepLink/,
  },
  {
    rule: 'dev-qa-keychain-marker',
    label: 'LIVE_QA_PAT keychain marker',
    regex: /LIVE_QA_PAT/,
  },
  {
    rule: 'dev-qa-keychain-service',
    label: 'local QA keychain service identifier',
    regex: /dsh\/omnimux-influencer-app/,
  },
  {
    rule: 'forbidden-dev-token-env',
    label: 'EXPO_PUBLIC_DEV_TOKEN reference',
    regex: /EXPO_PUBLIC_DEV_TOKEN/,
  },
  {
    rule: 'forbidden-access-token-env',
    label: 'EXPO_PUBLIC_ACCESS_TOKEN reference',
    regex: /EXPO_PUBLIC_ACCESS_TOKEN/,
  },
  {
    rule: 'leaked-private-key',
    label: 'PEM private key header',
    regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  },
  {
    rule: 'leaked-github-token',
    label: 'GitHub classic token literal',
    regex: /\bgh[pousr]_[A-Za-z0-9]{36}\b/,
  },
  {
    rule: 'leaked-github-pat',
    label: 'GitHub fine-grained PAT literal',
    regex: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/,
  },
  {
    rule: 'leaked-npm-token',
    label: 'npm token literal',
    regex: /\bnpm_[A-Za-z0-9]{36}\b/,
  },
  {
    rule: 'leaked-aws-key',
    label: 'AWS access key id literal',
    regex: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    rule: 'leaked-api-key',
    label: 'API secret key literal (sk-live/proj/ant-...)',
    regex: /\bsk-(?:live|proj|ant)-[A-Za-z0-9_-]{20,}/,
  },
];

export const FORBIDDEN_LIVE_EXPORT_PATTERNS = [
  {
    rule: 'uninlined-data-mode-env',
    label: 'uninlined process.env.EXPO_PUBLIC_DATA_MODE read',
    regex: /process\.env\.EXPO_PUBLIC_DATA_MODE/,
  },
  {
    rule: 'uninlined-app-edition-env',
    label: 'uninlined process.env.EXPO_PUBLIC_APP_EDITION read',
    regex: /process\.env\.EXPO_PUBLIC_APP_EDITION/,
  },
  {
    rule: 'uninlined-api-base-url-env',
    label: 'uninlined process.env.EXPO_PUBLIC_API_BASE_URL read',
    regex: /process\.env\.EXPO_PUBLIC_API_BASE_URL/,
  },
  {
    rule: 'uninlined-media-base-url-env',
    label: 'uninlined process.env.EXPO_PUBLIC_MEDIA_BASE_URL read',
    regex: /process\.env\.EXPO_PUBLIC_MEDIA_BASE_URL/,
  },
  {
    rule: 'metro-localhost-url',
    label: 'local Metro dev server URL (localhost:8081)',
    regex: /https?:\/\/localhost:8081\b/,
  },
  {
    rule: 'metro-dev-deeplink',
    label: 'Metro local dev deep link (exp://127.0.0.1)',
    regex: /exp:\/\/127\.0\.0\.1\b/,
  },
];

// React Native's iOS runtime embeds http://localhost:8081 in the Hermes string table;
// exp://127.0.0.1 and uninlined process.env.EXPO_PUBLIC_* reads remain blocked.
export const FORBIDDEN_IOS_LIVE_EXPORT_PATTERNS = FORBIDDEN_LIVE_EXPORT_PATTERNS.filter(
  (pattern) => pattern.rule !== 'metro-localhost-url',
);

export const FORBIDDEN_EDITION_BUNDLE_PATTERNS = Object.freeze({
  global: Object.freeze([
    {
      rule: 'cross-edition-cn-domain',
      label: 'CN domain (shuangziyun.cn) in global bundle',
      regex: /shuangziyun\.cn/i,
    },
    {
      rule: 'cross-edition-wechat-scheme',
      label: 'WeChat query scheme (weixinULAPI / weixinURLParamsAPI) in global bundle',
      regex: /weixinULAPI|weixinURLParamsAPI/,
    },
  ]),
  cn: Object.freeze([
    {
      rule: 'cross-edition-google-oauth-scheme',
      label: 'Google OAuth iOS URL scheme in CN bundle',
      // Omit trailing \b inside the negative lookahead because Hermes folds adjacent strings together.
      regex: /com\.googleusercontent\.apps\.(?!603386649315-vp4revvrcgrcjme51ebuhbkbspl048l9)[0-9]{6,}-[a-z0-9]{10,}/i,
    },
    {
      rule: 'cross-edition-google-client-id',
      label: 'Google OAuth client ID in CN bundle',
      regex: /\b(?!603386649315-vp4revvrcgrcjme51ebuhbkbspl048l9\b)[0-9]{6,}-[a-z0-9]{10,}\.apps\.googleusercontent\.com\b/i,
    },
  ]),
});

const HERMES_BYTECODE_MAGIC = Buffer.from([0xc6, 0x1f, 0xbc, 0x03]);

function scanBundleBuffer(buffer, relPath) {
  const isHermes =
    relPath.endsWith('.hbc') ||
    (buffer.length >= 4 && buffer.subarray(0, 4).equals(HERMES_BYTECODE_MAGIC));
  if (isHermes) {
    return [buffer.toString('utf8'), buffer.toString('utf16le')];
  }
  return [buffer.toString('utf8')];
}

function checkForbiddenPatternsInTexts(texts, patterns, target, problems) {
  for (const pattern of patterns) {
    if (texts.some((text) => pattern.regex.test(text))) {
      problems.push({
        rule: pattern.rule,
        target,
        observed: `matched ${pattern.label}`,
        constraint: `Production bundle ${target} must not contain ${pattern.label}.`,
        fix: `Ensure dev-only or cross-edition code is guarded properly and no secrets/local URLs are bundled into ${target}.`,
      });
    }
  }
}

function checkEditionBundleContent({
  texts,
  target,
  edition,
  problems,
}) {
  if (!edition) return;
  const editionPatterns = FORBIDDEN_EDITION_BUNDLE_PATTERNS[edition];
  if (!editionPatterns) return;
  checkForbiddenPatternsInTexts(texts, editionPatterns, target, problems);
}

function formatMiB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB (${bytes} bytes)`;
}

function readJsonFile(fullPath, relPath, problems, rulePrefix) {
  if (!existsSync(fullPath)) {
    problems.push({
      rule: `${rulePrefix}-missing`,
      target: relPath,
      observed: 'missing',
      constraint: `${relPath} must exist.`,
      fix: `Restore or generate ${relPath}.`,
    });
    return null;
  }
  try {
    return JSON.parse(readFileSync(fullPath, 'utf8'));
  } catch (error) {
    problems.push({
      rule: `${rulePrefix}-invalid-json`,
      target: relPath,
      observed: error instanceof Error ? error.message : String(error),
      constraint: `${relPath} must be valid JSON.`,
      fix: `Fix JSON syntax errors in ${relPath}.`,
    });
    return null;
  }
}

export function checkVersionSync(repoRoot = process.cwd()) {
  const root = resolve(repoRoot);
  const problems = [];

  const pkg = readJsonFile(join(root, 'package.json'), 'package.json', problems, 'package-json');
  const manifest = readJsonFile(join(root, 'public', 'version.json'), 'public/version.json', problems, 'version-manifest');

  const appConfigPath = join(root, 'app.config.ts');
  let appConfigSrc = null;
  if (!existsSync(appConfigPath)) {
    problems.push({
      rule: 'app-config-missing',
      target: 'app.config.ts',
      observed: 'missing',
      constraint: 'app.config.ts must exist.',
      fix: 'Restore app.config.ts.',
    });
  } else {
    appConfigSrc = readFileSync(appConfigPath, 'utf8');
  }

  let appVersion = null;
  let iosBuildNumber = null;
  let globalIosBuildNumber = null;
  if (appConfigSrc !== null) {
    appVersion =
      /\bversion:\s*['"]([^'"]+)['"]/.exec(appConfigSrc)?.[1] ??
      /\bAPP_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(appConfigSrc)?.[1] ??
      null;
    if (!appVersion) {
      problems.push({
        rule: 'app-config-version-missing',
        target: 'app.config.ts',
        observed: 'version literal not found',
        constraint: "app.config.ts must declare an explicit string `version: '...'` or `APP_VERSION = '...'`.",
        fix: "Set an explicit semver string `version: 'x.y.z'` (or `const APP_VERSION = 'x.y.z'`) in app.config.ts.",
      });
    }
    iosBuildNumber =
      /\bbuildNumber:\s*['"]([^'"]+)['"]/.exec(appConfigSrc)?.[1] ??
      /\bCN_IOS_BUILD_NUMBER\s*=\s*['"]([^'"]+)['"]/.exec(appConfigSrc)?.[1] ??
      null;
    if (!iosBuildNumber) {
      problems.push({
        rule: 'app-config-buildnumber-missing',
        target: 'app.config.ts',
        observed: 'ios.buildNumber literal not found',
        constraint: "app.config.ts must declare an explicit string `buildNumber: '...'` or `CN_IOS_BUILD_NUMBER = '...'`.",
        fix: "Set an explicit string `buildNumber: '<n>'` under `ios` (or `const CN_IOS_BUILD_NUMBER = '<n>'`) in app.config.ts.",
      });
    }
    globalIosBuildNumber =
      /\bGLOBAL_IOS_BUILD_NUMBER\s*=\s*['"]([^'"]+)['"]/.exec(appConfigSrc)?.[1] ?? null;
  }

  const pkgVersion = typeof pkg?.version === 'string' && pkg.version.trim() ? pkg.version.trim() : null;
  if (pkg !== null && !pkgVersion) {
    problems.push({
      rule: 'package-version-missing',
      target: 'package.json',
      observed: String(pkg.version ?? 'missing'),
      constraint: 'package.json must declare a non-empty string version.',
      fix: 'Set `version` in package.json to match app.config.ts.',
    });
  }

  if (pkgVersion && appVersion && pkgVersion !== appVersion) {
    problems.push({
      rule: 'version-mismatch-package',
      target: 'package.json',
      observed: `package.json=${pkgVersion}, app.config.ts=${appVersion}`,
      constraint: 'package.json version must match app.config.ts version.',
      fix: `Update package.json "version" to "${appVersion}" (or align app.config.ts version).`,
    });
  }

  function validateManifest(targetManifest, relPath, expectedIosBuild, ruleSuffix = '') {
    if (!targetManifest || typeof targetManifest !== 'object' || Array.isArray(targetManifest) || targetManifest.schemaVersion !== 1) {
      problems.push({
        rule: `manifest-invalid-schema${ruleSuffix}`,
        target: relPath,
        observed: `schemaVersion=${String(targetManifest?.schemaVersion)}`,
        constraint: `${relPath} must be a JSON object with schemaVersion === 1.`,
        fix: `Set \`"schemaVersion": 1\` in ${relPath}.`,
      });
    }

    if (appVersion) {
      if (targetManifest?.version !== appVersion) {
        problems.push({
          rule: `version-mismatch-manifest${ruleSuffix}`,
          target: relPath,
          observed: `manifest.version=${String(targetManifest?.version)}, app.config.ts=${appVersion}`,
          constraint: `${relPath} version must match app.config.ts version.`,
          fix: `Update "version" in ${relPath} to "${appVersion}".`,
        });
      }
      if (targetManifest?.ios?.version !== appVersion) {
        problems.push({
          rule: `version-mismatch-manifest-ios${ruleSuffix}`,
          target: relPath,
          observed: `manifest.ios.version=${String(targetManifest?.ios?.version)}, app.config.ts=${appVersion}`,
          constraint: `${relPath} ios.version must match app.config.ts version.`,
          fix: `Update "ios.version" in ${relPath} to "${appVersion}".`,
        });
      }
      if (targetManifest?.android?.version !== appVersion) {
        problems.push({
          rule: `version-mismatch-manifest-android${ruleSuffix}`,
          target: relPath,
          observed: `manifest.android.version=${String(targetManifest?.android?.version)}, app.config.ts=${appVersion}`,
          constraint: `${relPath} android.version must match app.config.ts version.`,
          fix: `Update "android.version" in ${relPath} to "${appVersion}".`,
        });
      }
      if (targetManifest?.web?.version !== appVersion) {
        problems.push({
          rule: `version-mismatch-manifest-web${ruleSuffix}`,
          target: relPath,
          observed: `manifest.web.version=${String(targetManifest?.web?.version)}, app.config.ts=${appVersion}`,
          constraint: `${relPath} web.version must match app.config.ts version.`,
          fix: `Update "web.version" in ${relPath} to "${appVersion}".`,
        });
      }
    }

    if (expectedIosBuild && String(targetManifest?.ios?.buildNumber ?? '') !== expectedIosBuild) {
      problems.push({
        rule: `buildnumber-mismatch-manifest-ios${ruleSuffix}`,
        target: relPath,
        observed: `manifest.ios.buildNumber=${String(targetManifest?.ios?.buildNumber)}, app.config.ts=${expectedIosBuild}`,
        constraint: `${relPath} ios.buildNumber must match app.config.ts.`,
        fix: `Update "ios.buildNumber" in ${relPath} to "${expectedIosBuild}".`,
      });
    }
  }

  if (manifest !== null) {
    validateManifest(manifest, 'public/version.json', iosBuildNumber);
  }

  const globalManifestPath = join(root, 'public', 'version-global.json');
  if (globalIosBuildNumber !== null || existsSync(globalManifestPath)) {
    const globalManifest = readJsonFile(
      globalManifestPath,
      'public/version-global.json',
      problems,
      'version-manifest-global',
    );
    if (globalManifest !== null) {
      validateManifest(
        globalManifest,
        'public/version-global.json',
        globalIosBuildNumber,
        '-global',
      );
    }
  }

  return {
    ok: problems.length === 0,
    version: appVersion,
    iosBuildNumber,
    globalIosBuildNumber,
    problems,
  };
}

function walkDirectory(dir, baseDir, results = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDirectory(fullPath, baseDir, results);
    } else if (entry.isFile()) {
      const size = statSync(fullPath).size;
      const rel = relative(baseDir, fullPath).split(sep).join('/');
      results.push({ fullPath, rel, size });
    }
  }
  return results;
}

export function checkWebExportDist({
  distDir,
  expectedVersion = null,
  expectLive = false,
  edition = null,
  expectApiUrl = null,
  expectMediaUrl = null,
  maxDistBytes = MAX_WEB_DIST_BYTES,
  maxChunkBytes = MAX_WEB_JS_CHUNK_BYTES,
}) {
  const root = resolve(distDir);
  const problems = [];

  if (!existsSync(root) || !statSync(root).isDirectory()) {
    problems.push({
      rule: 'dist-dir-missing',
      target: root,
      observed: 'directory does not exist',
      constraint: 'Web export output directory must exist.',
      fix: 'Run `bun run export:web` before verifying the export directory.',
    });
    return { ok: false, totalBytes: 0, jsChunkCount: 0, maxChunkBytesSeen: 0, problems };
  }

  for (const rel of REQUIRED_WEB_FILES) {
    const filePath = join(root, rel);
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      problems.push({
        rule: 'missing-required-export-file',
        target: rel,
        observed: 'missing',
        constraint: `${rel} must be present in the Web export output.`,
        fix: `Ensure \`public/${rel}\` or Expo web export emits \`${rel}\` into dist/.`,
      });
      continue;
    }
    const size = statSync(filePath).size;
    if (size <= 0) {
      problems.push({
        rule: 'empty-required-export-file',
        target: rel,
        observed: '0 bytes',
        constraint: `${rel} must be non-empty.`,
        fix: `Re-run \`bun run export:web\` and verify ${rel} is generated properly.`,
      });
    }
  }

  const distVersionPath = join(root, 'version.json');
  if (existsSync(distVersionPath) && statSync(distVersionPath).isFile() && statSync(distVersionPath).size > 0) {
    const distManifest = readJsonFile(distVersionPath, 'dist/version.json', problems, 'dist-version');
    if (distManifest) {
      if (distManifest.schemaVersion !== 1) {
        problems.push({
          rule: 'dist-manifest-invalid-schema',
          target: 'dist/version.json',
          observed: `schemaVersion=${String(distManifest.schemaVersion)}`,
          constraint: 'dist/version.json must have schemaVersion === 1.',
          fix: 'Fix `public/version.json` schemaVersion and re-run `bun run export:web`.',
        });
      }
      if (expectedVersion && distManifest.version !== expectedVersion) {
        problems.push({
          rule: 'dist-version-mismatch',
          target: 'dist/version.json',
          observed: `dist/version.json=${String(distManifest.version)}, expected=${expectedVersion}`,
          constraint: 'dist/version.json version must match app.config.ts version.',
          fix: `Sync public/version.json with "${expectedVersion}" and re-run \`bun run export:web\`.`,
        });
      }
      if (expectedVersion && distManifest.web?.version !== undefined && distManifest.web.version !== expectedVersion) {
        problems.push({
          rule: 'dist-web-version-mismatch',
          target: 'dist/version.json',
          observed: `dist/version.json web.version=${String(distManifest.web.version)}, expected=${expectedVersion}`,
          constraint: 'dist/version.json web.version must match app.config.ts version.',
          fix: `Sync public/version.json web.version with "${expectedVersion}" and re-run \`bun run export:web\`.`,
        });
      }
    }
  }

  const headersPath = join(root, '_headers');
  if (existsSync(headersPath) && statSync(headersPath).isFile()) {
    const headersText = readFileSync(headersPath, 'utf8');
    if (!headersText.includes('/version.json') || !headersText.includes('no-store')) {
      problems.push({
        rule: 'dist-headers-missing-version-cache-rule',
        target: 'dist/_headers',
        observed: headersText.trim() || '(empty)',
        constraint: 'dist/_headers must disable caching (`no-store`) for `/version.json`.',
        fix: 'Restore `/version.json` and `Cache-Control: no-store` headers in `public/_headers`.',
      });
    }
  }

  const indexPath = join(root, 'index.html');
  if (existsSync(indexPath) && statSync(indexPath).isFile() && statSync(indexPath).size > 0) {
    const html = readFileSync(indexPath, 'utf8');
    const scriptRegex = /<script\b[^>]*\bsrc=(?:"([^"]+)"|'([^']+)')[^>]*>/gi;
    const jsRefs = [];
    for (const match of html.matchAll(scriptRegex)) {
      const src = (match[1] ?? match[2] ?? '').trim();
      if (src.includes('_expo/static/js/web/')) {
        jsRefs.push(src);
      }
    }
    if (jsRefs.length === 0) {
      problems.push({
        rule: 'index-html-missing-web-js-ref',
        target: 'dist/index.html',
        observed: 'no <script src=".../_expo/static/js/web/*.js"> tag found',
        constraint: 'dist/index.html must reference at least one exported web JS bundle.',
        fix: 'Re-run `bun run export:web` and verify Metro emits a complete index.html.',
      });
    } else {
      for (const ref of jsRefs) {
        const cleanRel = ref.replace(/^\.?\//, '');
        const resolvedRef = resolve(root, cleanRel);
        const insideDist = resolvedRef.startsWith(`${root}${sep}`);
        if (!insideDist || !existsSync(resolvedRef) || statSync(resolvedRef).size <= 0) {
          problems.push({
            rule: 'index-html-broken-js-ref',
            target: 'dist/index.html',
            observed: ref,
            constraint: 'Every JS script referenced by dist/index.html must exist and be non-empty.',
            fix: 'Re-run `bun run export:web` cleanly after removing stale dist/ files.',
          });
        }
      }
    }
  }

  const allFiles = walkDirectory(root, root);
  const totalBytes = allFiles.reduce((sum, file) => sum + file.size, 0);
  const jsChunks = allFiles.filter(
    (file) => file.rel.startsWith('_expo/static/js/web/') && file.rel.endsWith('.js'),
  );

  if (jsChunks.length === 0) {
    problems.push({
      rule: 'missing-web-js-bundles',
      target: '_expo/static/js/web/',
      observed: '0 JS chunks',
      constraint: 'Web export must contain at least one JS bundle under _expo/static/js/web/.',
      fix: 'Re-run `bun run export:web` and inspect Metro bundler output.',
    });
  }

  if (totalBytes > maxDistBytes) {
    problems.push({
      rule: 'dist-exceeds-size-limit',
      target: root,
      observed: formatMiB(totalBytes),
      constraint: `Total Web export size must be <= ${formatMiB(maxDistBytes)}.`,
      fix: 'Audit newly bundled dependencies or assets in dist/ and trim unnecessary payloads.',
    });
  }

  const patterns = expectLive
    ? [...FORBIDDEN_PROD_BUNDLE_PATTERNS, ...FORBIDDEN_LIVE_EXPORT_PATTERNS]
    : FORBIDDEN_PROD_BUNDLE_PATTERNS;

  let maxChunkBytesSeen = 0;
  let foundApiUrl = !expectApiUrl;
  let foundMediaUrl = !expectMediaUrl;
  for (const chunk of jsChunks) {
    if (chunk.size > maxChunkBytesSeen) {
      maxChunkBytesSeen = chunk.size;
    }
    if (chunk.size > maxChunkBytes) {
      problems.push({
        rule: 'chunk-exceeds-size-limit',
        target: chunk.rel,
        observed: formatMiB(chunk.size),
        constraint: `Each JS bundle chunk must be <= ${formatMiB(maxChunkBytes)}.`,
        fix: `Split heavy dependencies or verify why ${chunk.rel} grew above ${formatMiB(maxChunkBytes)}.`,
      });
    }
    const content = readFileSync(chunk.fullPath, 'utf8');
    checkForbiddenPatternsInTexts([content], patterns, chunk.rel, problems);
    checkEditionBundleContent({ texts: [content], target: chunk.rel, edition, problems });
    if (!foundApiUrl && content.includes(expectApiUrl)) {
      foundApiUrl = true;
    }
    if (!foundMediaUrl && content.includes(expectMediaUrl)) {
      foundMediaUrl = true;
    }
  }

  if (!foundApiUrl) {
    problems.push({
      rule: 'missing-expected-api-url',
      target: root,
      observed: `${expectApiUrl} not found in exported web JS chunks`,
      constraint: `Exported ${edition ?? 'web'} bundle must inline ${expectApiUrl}.`,
      fix: `Export with EXPO_PUBLIC_API_BASE_URL=${expectApiUrl}.`,
    });
  }
  if (!foundMediaUrl) {
    problems.push({
      rule: 'missing-expected-media-url',
      target: root,
      observed: `${expectMediaUrl} not found in exported web JS chunks`,
      constraint: `Exported ${edition ?? 'web'} bundle must inline ${expectMediaUrl}.`,
      fix: `Export with EXPO_PUBLIC_MEDIA_BASE_URL=${expectMediaUrl}.`,
    });
  }

  return {
    ok: problems.length === 0,
    totalBytes,
    jsChunkCount: jsChunks.length,
    maxChunkBytesSeen,
    problems,
  };
}

export function checkIosExportDist({
  distDir,
  expectLive = false,
  edition = null,
  expectApiUrl = null,
  expectMediaUrl = null,
  maxDistBytes = MAX_IOS_DIST_BYTES,
  maxBundleBytes = MAX_IOS_BUNDLE_BYTES,
  minBundleBytes = MIN_IOS_BUNDLE_BYTES,
}) {
  const root = resolve(distDir);
  const problems = [];

  if (!existsSync(root) || !statSync(root).isDirectory()) {
    problems.push({
      rule: 'ios-dist-dir-missing',
      target: root,
      observed: 'directory does not exist',
      constraint: 'iOS export output directory must exist.',
      fix: 'Run `bun run export:ios` before verifying the iOS export directory.',
    });
    return { ok: false, totalBytes: 0, bundleBytes: 0, assetCount: 0, problems };
  }

  const metadata = readJsonFile(join(root, 'metadata.json'), 'metadata.json', problems, 'ios-metadata');
  const allFiles = walkDirectory(root, root);
  const totalBytes = allFiles.reduce((sum, file) => sum + file.size, 0);
  if (totalBytes > maxDistBytes) {
    problems.push({
      rule: 'ios-dist-exceeds-size-limit',
      target: root,
      observed: formatMiB(totalBytes),
      constraint: `Total iOS export size must be <= ${formatMiB(maxDistBytes)}.`,
      fix: 'Audit newly bundled dependencies or assets in dist/ and trim unnecessary payloads.',
    });
  }

  const bundleRel = metadata?.fileMetadata?.ios?.bundle;
  const assets = Array.isArray(metadata?.fileMetadata?.ios?.assets) ? metadata.fileMetadata.ios.assets : [];
  let bundleBytes = 0;

  if (typeof bundleRel !== 'string' || !bundleRel.trim()) {
    if (metadata) {
      problems.push({
        rule: 'ios-metadata-missing-bundle',
        target: 'metadata.json',
        observed: String(bundleRel ?? 'missing'),
        constraint: 'metadata.json must declare fileMetadata.ios.bundle.',
        fix: 'Re-run `bun run export:ios` and inspect metadata.json.',
      });
    }
  } else {
    const cleanBundleRel = bundleRel.replace(/^\.?\//, '');
    const bundlePath = resolve(root, cleanBundleRel);
    const insideDist = bundlePath.startsWith(`${root}${sep}`);
    if (!insideDist || !existsSync(bundlePath) || !statSync(bundlePath).isFile()) {
      problems.push({
        rule: 'ios-bundle-missing',
        target: cleanBundleRel,
        observed: 'missing or outside dist/',
        constraint: 'iOS bundle referenced in metadata.json must exist inside dist/.',
        fix: 'Re-run `bun run export:ios` cleanly after removing stale dist/ files.',
      });
    } else {
      bundleBytes = statSync(bundlePath).size;
      if (bundleBytes < minBundleBytes) {
        problems.push({
          rule: 'ios-bundle-too-small',
          target: cleanBundleRel,
          observed: formatMiB(bundleBytes),
          constraint: `iOS bundle size must be >= ${formatMiB(minBundleBytes)}.`,
          fix: 'Verify `bun run export:ios` emitted a complete JS/Hermes bundle.',
        });
      }
      if (bundleBytes > maxBundleBytes) {
        problems.push({
          rule: 'ios-bundle-exceeds-size-limit',
          target: cleanBundleRel,
          observed: formatMiB(bundleBytes),
          constraint: `iOS bundle size must be <= ${formatMiB(maxBundleBytes)}.`,
          fix: `Audit newly bundled dependencies or assets growing ${cleanBundleRel}.`,
        });
      }

      const buffer = readFileSync(bundlePath);
      const texts = scanBundleBuffer(buffer, cleanBundleRel);
      const patterns = expectLive
        ? [...FORBIDDEN_PROD_BUNDLE_PATTERNS, ...FORBIDDEN_IOS_LIVE_EXPORT_PATTERNS]
        : FORBIDDEN_PROD_BUNDLE_PATTERNS;

      checkForbiddenPatternsInTexts(texts, patterns, cleanBundleRel, problems);
      checkEditionBundleContent({ texts, target: cleanBundleRel, edition, problems });

      if (expectApiUrl && !texts.some((text) => text.includes(expectApiUrl))) {
        problems.push({
          rule: 'missing-expected-api-url',
          target: cleanBundleRel,
          observed: `${expectApiUrl} not found in exported iOS bundle`,
          constraint: `Exported ${edition ?? 'ios'} bundle must inline ${expectApiUrl}.`,
          fix: `Export with EXPO_PUBLIC_API_BASE_URL=${expectApiUrl}.`,
        });
      }
      if (expectMediaUrl && !texts.some((text) => text.includes(expectMediaUrl))) {
        problems.push({
          rule: 'missing-expected-media-url',
          target: cleanBundleRel,
          observed: `${expectMediaUrl} not found in exported iOS bundle`,
          constraint: `Exported ${edition ?? 'ios'} bundle must inline ${expectMediaUrl}.`,
          fix: `Export with EXPO_PUBLIC_MEDIA_BASE_URL=${expectMediaUrl}.`,
        });
      }
    }
  }

  for (const asset of assets) {
    const assetRel = typeof asset?.path === 'string' ? asset.path.replace(/^\.?\//, '') : '';
    if (!assetRel) {
      problems.push({
        rule: 'ios-asset-missing-path',
        target: 'metadata.json',
        observed: JSON.stringify(asset),
        constraint: 'Each entry in fileMetadata.ios.assets must include a non-empty path.',
        fix: 'Re-run `bun run export:ios` and inspect metadata.json.',
      });
      continue;
    }
    const assetPath = resolve(root, assetRel);
    const insideDist = assetPath.startsWith(`${root}${sep}`);
    if (!insideDist || !existsSync(assetPath) || !statSync(assetPath).isFile() || statSync(assetPath).size <= 0) {
      problems.push({
        rule: 'ios-asset-missing',
        target: assetRel,
        observed: 'missing, empty, or outside dist/',
        constraint: 'Every iOS asset referenced by metadata.json must exist and be non-empty.',
        fix: 'Re-run `bun run export:ios` cleanly after removing stale dist/ files.',
      });
    }
  }

  return {
    ok: problems.length === 0,
    totalBytes,
    bundleBytes,
    assetCount: assets.length,
    problems,
  };
}

function parseCliArgs(argv) {
  let versionsOnly = false;
  let expectLive = false;
  let platform = 'web';
  let edition = null;
  let expectApiUrl = null;
  let expectMediaUrl = null;
  let dist = 'dist';
  let cwd = process.cwd();
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--versions-only') {
      versionsOnly = true;
    } else if (arg === '--expect-live') {
      expectLive = true;
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--platform') {
      const next = argv[++i];
      if (next !== 'web' && next !== 'ios') {
        throw new Error(`Invalid --platform value: ${String(next)} (expected web|ios)`);
      }
      platform = next;
    } else if (arg === '--edition') {
      const next = argv[++i];
      if (next !== 'cn' && next !== 'global') {
        throw new Error(`Invalid --edition value: ${String(next)} (expected cn|global)`);
      }
      edition = next;
    } else if (arg === '--expect-api-url') {
      const next = argv[++i];
      if (!next) throw new Error('Missing URL after --expect-api-url');
      expectApiUrl = next;
    } else if (arg === '--expect-media-url') {
      const next = argv[++i];
      if (!next) throw new Error('Missing URL after --expect-media-url');
      expectMediaUrl = next;
    } else if (arg === '--dist') {
      const next = argv[++i];
      if (!next) throw new Error('Missing directory after --dist');
      dist = next;
    } else if (arg === '--cwd') {
      const next = argv[++i];
      if (!next) throw new Error('Missing directory after --cwd');
      cwd = next;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return { versionsOnly, expectLive, platform, edition, expectApiUrl, expectMediaUrl, dist, cwd, help };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    if (args.help) {
      console.log(
        'Usage: node scripts/ops/verify-export.mjs [--versions-only] [--platform web|ios] [--dist <dir>] [--cwd <dir>] [--expect-live] [--edition cn|global] [--expect-api-url <url>] [--expect-media-url <url>]',
      );
      process.exit(0);
    }

    const versionResult = checkVersionSync(args.cwd);
    const allProblems = [...versionResult.problems];
    let distSummary = '';

    if (!args.versionsOnly) {
      const editionTag = args.edition ? `, edition=${args.edition}` : '';
      if (args.platform === 'ios') {
        const iosResult = checkIosExportDist({
          distDir: resolve(args.cwd, args.dist),
          expectLive: args.expectLive,
          edition: args.edition,
          expectApiUrl: args.expectApiUrl,
          expectMediaUrl: args.expectMediaUrl,
        });
        allProblems.push(...iosResult.problems);
        distSummary = `, platform=ios${editionTag}, dist=${formatMiB(iosResult.totalBytes)}, bundle=${formatMiB(iosResult.bundleBytes)}, assets=${iosResult.assetCount}`;
      } else {
        const distResult = checkWebExportDist({
          distDir: resolve(args.cwd, args.dist),
          expectedVersion: versionResult.version,
          expectLive: args.expectLive,
          edition: args.edition,
          expectApiUrl: args.expectApiUrl,
          expectMediaUrl: args.expectMediaUrl,
        });
        allProblems.push(...distResult.problems);
        distSummary = `${editionTag}, dist=${formatMiB(distResult.totalBytes)}, chunks=${distResult.jsChunkCount}`;
      }
    }

    if (allProblems.length > 0) {
      console.error(formatDiagnostics('verify-export', allProblems));
      process.exit(1);
    }

    console.log(
      `verify-export: OK (version=${versionResult.version}, iosBuild=${versionResult.iosBuildNumber}${distSummary})`,
    );
  } catch (error) {
    console.error(`[verify-export] ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
