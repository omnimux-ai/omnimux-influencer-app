#!/usr/bin/env node
/**
 * Dual-edition (CN / Global) release configuration and environment isolation gate.
 *
 * Modes:
 *   node scripts/ops/verify-edition-release.mjs [--cwd <dir>]
 *     Validates eas.json profiles, public version manifests, global landing AASA
 *     placeholder hygiene, and resolved app.config.ts for both `production-cn`
 *     and `production-global` profiles.
 *
 *   node scripts/ops/verify-edition-release.mjs --edition <cn|global> --check-env
 *     [--bundle-id <id>] [--expected-build <n>] [--cwd <dir>]
 *     Validates caller EXPO_PUBLIC_* environment variables and resolved app.config.ts
 *     against the selected edition contract before archiving or exporting.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDiagnostics } from './diagnostics.mjs';
import { checkVersionSync } from './verify-export.mjs';

export const EDITION_RELEASE_CONTRACTS = Object.freeze({
  cn: Object.freeze({
    edition: 'cn',
    bundleId: 'app.xingjingpai',
    androidPackage: 'app.xingjingpai',
    scheme: 'xingjingpai',
    name: '星镜拍',
    versionManifest: 'public/version.json',
    allowedApiOrigins: Object.freeze(['https://api.shuangziyun.cn']),
    allowedWebOrigins: Object.freeze(['https://shuangziyun.cn']),
    allowedMediaOrigins: Object.freeze(['https://media.shuangziyun.cn']),
    allowedAssociatedDomains: Object.freeze(['applinks:shuangziyun.cn']),
    forbiddenUrlHosts: Object.freeze([
      'omnimux.ai',
      'app.omnimux.ai',
      'starmiro.omnimux.ai',
      'files.omnimux.ai',
    ]),
    forbiddenEnvKeys: Object.freeze([
      'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID',
      'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID',
      'EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME',
    ]),
    forbiddenQuerySchemes: Object.freeze(['tiktok', 'instagram', 'whatsapp', 'twitter']),
    forbiddenUrlSchemes: Object.freeze(['starmiro']),
    forbiddenUrlSchemePrefixes: Object.freeze(['com.googleusercontent.apps.']),
    easProfiles: Object.freeze(['preview-cn', 'production-cn']),
    submitProfile: 'production-cn',
  }),
  global: Object.freeze({
    edition: 'global',
    bundleId: 'com.starmiro.app',
    androidPackage: 'com.starmiro.app',
    scheme: 'starmiro',
    name: 'Starmiro',
    versionManifest: 'public/version-global.json',
    allowedApiOrigins: Object.freeze(['https://omnimux.ai']),
    allowedWebOrigins: Object.freeze(['https://starmiro.omnimux.ai']),
    allowedMediaOrigins: Object.freeze(['https://files.omnimux.ai']),
    allowedAssociatedDomains: Object.freeze(['applinks:starmiro.omnimux.ai']),
    forbiddenUrlHosts: Object.freeze([
      'shuangziyun.cn',
      'api.shuangziyun.cn',
      'media.shuangziyun.cn',
      'xingjingpai.pages.dev',
    ]),
    forbiddenEnvKeys: Object.freeze([
      'EXPO_PUBLIC_WECHAT_APP_ID',
      'EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK',
    ]),
    forbiddenQuerySchemes: Object.freeze([
      'weixin',
      'weixinULAPI',
      'weixinURLParamsAPI',
      'xhsdiscover',
      'snssdk1128',
      'mqq',
      'lark',
    ]),
    forbiddenUrlSchemes: Object.freeze(['xingjingpai', 'app.xingjingpai']),
    forbiddenUrlSchemePrefixes: Object.freeze(['wx']),
    easProfiles: Object.freeze(['preview-global', 'production-global']),
    submitProfile: 'production-global',
  }),
});

const OPTIONAL_URL_ENV_KEYS = Object.freeze([
  'EXPO_PUBLIC_PRIVACY_URL',
  'EXPO_PUBLIC_TERMS_URL',
  'EXPO_PUBLIC_SUPPORT_URL',
  'EXPO_PUBLIC_DATA_DELETION_URL',
  'EXPO_PUBLIC_INVITE_LANDING_URL',
  'EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK',
]);

const REAL_APPLE_APP_ID_RE = /^[A-Z0-9]{10}\.com\.starmiro\.app$/;
const AASA_PLACEHOLDER_APP_ID = 'REPLACE_WITH_APPLE_TEAM_ID.com.starmiro.app';
const WECHAT_APP_ID_RE = /^wx[0-9a-fA-F]{16}$/;
const WECHAT_SDK_PLUGIN_PATH = './scripts/expo/with-wechat-opensdk.cjs';

function readJsonFile(fullPath, relPath, problems, rulePrefix) {
  if (!existsSync(fullPath)) {
    problems.push({
      rule: `${rulePrefix}-missing`,
      target: relPath,
      observed: 'missing',
      constraint: `${relPath} must exist.`,
      fix: `Restore or create ${relPath}.`,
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

function parseStrictHttpsOrigin(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'https:' ||
      parsed.username !== '' ||
      parsed.password !== '' ||
      parsed.search !== '' ||
      parsed.hash !== '' ||
      (parsed.pathname !== '/' && parsed.pathname !== '')
    ) {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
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

function getEditionContract(edition, problems, target) {
  if (edition !== 'cn' && edition !== 'global') {
    problems.push({
      rule: 'invalid-edition',
      target,
      observed: String(edition ?? 'missing'),
      constraint: "Edition must be explicitly 'cn' or 'global'.",
      fix: "Pass --edition cn or --edition global.",
    });
    return null;
  }
  return EDITION_RELEASE_CONTRACTS[edition];
}

export function validateReleaseEnv({
  edition,
  env = {},
  expectedBundleId = null,
  expectedBuild = null,
  expectedManifestBuild = null,
  sourceLabel = 'env',
}) {
  const problems = [];
  const contract = getEditionContract(edition, problems, sourceLabel);
  if (!contract) {
    return { ok: false, problems };
  }

  const actualEdition = typeof env.EXPO_PUBLIC_APP_EDITION === 'string'
    ? env.EXPO_PUBLIC_APP_EDITION.trim().toLowerCase()
    : '';
  if (actualEdition !== edition) {
    problems.push({
      rule: 'edition-env-mismatch',
      target: `${sourceLabel}.EXPO_PUBLIC_APP_EDITION`,
      observed: actualEdition || '(unset)',
      constraint: `EXPO_PUBLIC_APP_EDITION must be "${edition}".`,
      fix: `Set EXPO_PUBLIC_APP_EDITION=${edition} for the ${edition} release target.`,
    });
  }

  const dataMode = typeof env.EXPO_PUBLIC_DATA_MODE === 'string'
    ? env.EXPO_PUBLIC_DATA_MODE.trim()
    : '';
  if (dataMode !== 'live') {
    problems.push({
      rule: 'edition-data-mode-not-live',
      target: `${sourceLabel}.EXPO_PUBLIC_DATA_MODE`,
      observed: dataMode || '(unset)',
      constraint: 'Release environment must set EXPO_PUBLIC_DATA_MODE=live.',
      fix: 'Set EXPO_PUBLIC_DATA_MODE=live before exporting or archiving.',
    });
  }

  const originChecks = [
    {
      key: 'EXPO_PUBLIC_API_BASE_URL',
      allowed: contract.allowedApiOrigins,
      rule: 'edition-api-origin-mismatch',
    },
    {
      key: 'EXPO_PUBLIC_WEB_ORIGIN',
      allowed: contract.allowedWebOrigins,
      rule: 'edition-web-origin-mismatch',
    },
    {
      key: 'EXPO_PUBLIC_MEDIA_BASE_URL',
      allowed: contract.allowedMediaOrigins,
      rule: 'edition-media-origin-mismatch',
    },
  ];
  for (const check of originChecks) {
    const raw = env[check.key];
    const origin = parseStrictHttpsOrigin(raw);
    if (!origin || !check.allowed.includes(origin)) {
      problems.push({
        rule: check.rule,
        target: `${sourceLabel}.${check.key}`,
        observed: typeof raw === 'string' && raw.trim() ? raw.trim() : '(unset)',
        constraint: `${check.key} for ${edition} must be one of: ${check.allowed.join(', ')}.`,
        fix: `Set ${check.key}=${check.allowed[0]}.`,
      });
    }
  }

  for (const key of OPTIONAL_URL_ENV_KEYS) {
    const raw = env[key];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    let parsed;
    try {
      parsed = new URL(raw.trim());
    } catch {
      problems.push({
        rule: 'edition-optional-url-invalid',
        target: `${sourceLabel}.${key}`,
        observed: raw.trim(),
        constraint: `${key} must be a valid HTTPS URL when set.`,
        fix: `Provide a valid HTTPS URL for ${key} or unset it.`,
      });
      continue;
    }
    if (parsed.protocol !== 'https:') {
      problems.push({
        rule: 'edition-optional-url-not-https',
        target: `${sourceLabel}.${key}`,
        observed: raw.trim(),
        constraint: `${key} must use https://.`,
        fix: `Switch ${key} to an https:// URL.`,
      });
    }
    const hit = hostMatchesForbidden(parsed.hostname, contract.forbiddenUrlHosts);
    if (hit) {
      problems.push({
        rule: 'edition-cross-domain-url',
        target: `${sourceLabel}.${key}`,
        observed: raw.trim(),
        constraint: `${key} for ${edition} must not reference cross-edition host ${hit}.`,
        fix: `Replace ${key} with a ${edition}-edition URL.`,
      });
    }
  }

  const rawAssociatedDomains = env.EXPO_PUBLIC_ASSOCIATED_DOMAINS;
  if (typeof rawAssociatedDomains === 'string' && rawAssociatedDomains.trim()) {
    const entries = rawAssociatedDomains
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    for (const entry of entries) {
      const host = entry.includes(':') ? entry.slice(entry.indexOf(':') + 1) : entry;
      const forbiddenHit = hostMatchesForbidden(host, contract.forbiddenUrlHosts);
      if (forbiddenHit || !contract.allowedAssociatedDomains.includes(entry)) {
        problems.push({
          rule: 'edition-associated-domain-mismatch',
          target: `${sourceLabel}.EXPO_PUBLIC_ASSOCIATED_DOMAINS`,
          observed: entry,
          constraint: `Associated domains for ${edition} must be drawn from: ${contract.allowedAssociatedDomains.join(', ')}.`,
          fix: `Set EXPO_PUBLIC_ASSOCIATED_DOMAINS=${contract.allowedAssociatedDomains[0]}.`,
        });
      }
    }
  }

  for (const key of contract.forbiddenEnvKeys) {
    const val = env[key];
    if (typeof val === 'string' && val.trim()) {
      problems.push({
        rule: 'edition-forbidden-env-key',
        target: `${sourceLabel}.${key}`,
        observed: '(set)',
        constraint: `${key} must not be set for the ${edition} edition.`,
        fix: `Unset ${key} when building or validating the ${edition} target.`,
      });
    }
  }

  if (edition === 'cn') {
    const rawWeChatAppId = typeof env.EXPO_PUBLIC_WECHAT_APP_ID === 'string'
      ? env.EXPO_PUBLIC_WECHAT_APP_ID.trim()
      : '';
    if (!WECHAT_APP_ID_RE.test(rawWeChatAppId)) {
      problems.push({
        rule: 'edition-wechat-app-id-invalid',
        target: `${sourceLabel}.EXPO_PUBLIC_WECHAT_APP_ID`,
        observed: rawWeChatAppId || '(unset)',
        constraint: 'CN release environment must set EXPO_PUBLIC_WECHAT_APP_ID matching /^wx[0-9a-fA-F]{16}$/.',
        fix: 'Set EXPO_PUBLIC_WECHAT_APP_ID to the CN WeChat mobile App ID.',
      });
    }
  }

  if (expectedBundleId !== null && expectedBundleId !== undefined && expectedBundleId !== '') {
    if (String(expectedBundleId).trim() !== contract.bundleId) {
      problems.push({
        rule: 'edition-bundle-id-mismatch',
        target: `${sourceLabel}.bundleId`,
        observed: String(expectedBundleId).trim(),
        constraint: `Expected bundle ID for ${edition} must be "${contract.bundleId}".`,
        fix: `Pass --bundle-id ${contract.bundleId} for the ${edition} release target.`,
      });
    }
  }

  if (
    expectedBuild !== null &&
    expectedBuild !== undefined &&
    expectedBuild !== '' &&
    expectedManifestBuild !== null &&
    expectedManifestBuild !== undefined &&
    expectedManifestBuild !== ''
  ) {
    if (String(expectedBuild).trim() !== String(expectedManifestBuild).trim()) {
      problems.push({
        rule: 'edition-build-number-mismatch',
        target: `${sourceLabel}.expectedBuild`,
        observed: `requested=${String(expectedBuild).trim()}, manifest=${String(expectedManifestBuild).trim()}`,
        constraint: `Requested build number must match ${contract.versionManifest} ios.buildNumber.`,
        fix: `Align --expected-build with ${contract.versionManifest} (${String(expectedManifestBuild).trim()}).`,
      });
    }
  }

  return { ok: problems.length === 0, problems };
}

export function checkEasEditionProfiles(repoRoot = process.cwd()) {
  const root = resolve(repoRoot);
  const problems = [];
  const eas = readJsonFile(join(root, 'eas.json'), 'eas.json', problems, 'eas-json');
  if (!eas) {
    return { ok: false, eas: null, problems };
  }

  for (const edition of ['cn', 'global']) {
    const contract = EDITION_RELEASE_CONTRACTS[edition];
    for (const profileName of contract.easProfiles) {
      const profile = eas.build?.[profileName];
      if (!profile || typeof profile !== 'object') {
        problems.push({
          rule: 'eas-profile-missing',
          target: `eas.json#build.${profileName}`,
          observed: 'missing',
          constraint: `eas.json must define build.${profileName} for ${edition} edition.`,
          fix: `Add build.${profileName} with ${edition} EXPO_PUBLIC_* variables in eas.json.`,
        });
        continue;
      }
      const envResult = validateReleaseEnv({
        edition,
        env: profile.env ?? {},
        sourceLabel: `eas.json#build.${profileName}.env`,
      });
      problems.push(...envResult.problems);
    }

    const submitProfile = eas.submit?.[contract.submitProfile];
    if (!submitProfile || typeof submitProfile !== 'object') {
      problems.push({
        rule: 'eas-submit-profile-missing',
        target: `eas.json#submit.${contract.submitProfile}`,
        observed: 'missing',
        constraint: `eas.json must define submit.${contract.submitProfile} for ${edition} edition.`,
        fix: `Add "${contract.submitProfile}": {} under "submit" in eas.json.`,
      });
    }
  }

  // Validate legacy default profiles stay aligned with CN domestic endpoints.
  for (const legacyProfileName of ['preview', 'production']) {
    const profile = eas.build?.[legacyProfileName];
    if (!profile || typeof profile !== 'object') continue;
    const envResult = validateReleaseEnv({
      edition: 'cn',
      env: profile.env ?? {},
      sourceLabel: `eas.json#build.${legacyProfileName}.env`,
    });
    problems.push(...envResult.problems);
  }

  const devProfile = eas.build?.development;
  if (devProfile && typeof devProfile === 'object') {
    const devEnv = devProfile.env ?? {};
    const cnContract = EDITION_RELEASE_CONTRACTS.cn;
    const devEdition = typeof devEnv.EXPO_PUBLIC_APP_EDITION === 'string'
      ? devEnv.EXPO_PUBLIC_APP_EDITION.trim().toLowerCase()
      : '';
    if (devEdition !== 'cn') {
      problems.push({
        rule: 'edition-env-mismatch',
        target: 'eas.json#build.development.env.EXPO_PUBLIC_APP_EDITION',
        observed: devEdition || '(unset)',
        constraint: 'EXPO_PUBLIC_APP_EDITION must be "cn" on the default development profile.',
        fix: 'Set EXPO_PUBLIC_APP_EDITION=cn in eas.json#build.development.env.',
      });
    }
    for (const [key, allowed] of [
      ['EXPO_PUBLIC_API_BASE_URL', cnContract.allowedApiOrigins],
      ['EXPO_PUBLIC_WEB_ORIGIN', cnContract.allowedWebOrigins],
      ['EXPO_PUBLIC_MEDIA_BASE_URL', cnContract.allowedMediaOrigins],
    ]) {
      const raw = devEnv[key];
      const origin = parseStrictHttpsOrigin(raw);
      if (!origin || !allowed.includes(origin)) {
        problems.push({
          rule: 'edition-origin-mismatch',
          target: `eas.json#build.development.env.${key}`,
          observed: typeof raw === 'string' && raw.trim() ? raw.trim() : '(unset)',
          constraint: `${key} for CN development must be one of: ${allowed.join(', ')}.`,
          fix: `Set ${key}=${allowed[0]} in eas.json#build.development.env.`,
        });
      }
    }
    for (const key of OPTIONAL_URL_ENV_KEYS) {
      const raw = devEnv[key];
      if (typeof raw !== 'string' || !raw.trim()) continue;
      try {
        const parsed = new URL(raw.trim());
        const hit = hostMatchesForbidden(parsed.hostname, cnContract.forbiddenUrlHosts);
        if (hit) {
          problems.push({
            rule: 'edition-cross-domain-url',
            target: `eas.json#build.development.env.${key}`,
            observed: raw.trim(),
            constraint: `${key} for CN development must not reference overseas host ${hit}.`,
            fix: `Replace ${key} with a CN-edition URL.`,
          });
        }
      } catch {
        problems.push({
          rule: 'edition-optional-url-invalid',
          target: `eas.json#build.development.env.${key}`,
          observed: raw.trim(),
          constraint: `${key} must be a valid HTTPS URL when set.`,
          fix: `Provide a valid HTTPS URL for ${key} or unset it.`,
        });
      }
    }
    for (const key of cnContract.forbiddenEnvKeys) {
      if (typeof devEnv[key] === 'string' && devEnv[key].trim()) {
        problems.push({
          rule: 'edition-forbidden-env-key',
          target: `eas.json#build.development.env.${key}`,
          observed: '(set)',
          constraint: `${key} must not be set for the CN development profile.`,
          fix: `Unset ${key} in eas.json#build.development.env.`,
        });
      }
    }
  }

  return { ok: problems.length === 0, eas, problems };
}

export function checkResolvedExpoConfig({
  edition,
  config,
  expectedVersion = null,
  expectedBuild = null,
  sourceLabel = 'app.config.ts',
  repoRoot = null,
}) {
  const problems = [];
  const contract = getEditionContract(edition, problems, sourceLabel);
  if (!contract) {
    return { ok: false, problems };
  }
  if (!config || typeof config !== 'object') {
    problems.push({
      rule: 'expo-config-invalid',
      target: sourceLabel,
      observed: String(config),
      constraint: 'Resolved Expo config must be an object.',
      fix: 'Ensure app.config.ts default-exports a valid ExpoConfig object.',
    });
    return { ok: false, problems };
  }

  if (config.name !== contract.name) {
    problems.push({
      rule: 'expo-config-name-mismatch',
      target: `${sourceLabel}.name`,
      observed: String(config.name ?? '(missing)'),
      constraint: `${edition} config name must be "${contract.name}".`,
      fix: `Fix name resolution for edition=${edition} in app.config.ts.`,
    });
  }
  if (config.scheme !== contract.scheme) {
    problems.push({
      rule: 'expo-config-scheme-mismatch',
      target: `${sourceLabel}.scheme`,
      observed: String(config.scheme ?? '(missing)'),
      constraint: `${edition} URL scheme must be "${contract.scheme}".`,
      fix: `Fix scheme resolution for edition=${edition} in app.config.ts.`,
    });
  }
  if (config.ios?.bundleIdentifier !== contract.bundleId) {
    problems.push({
      rule: 'expo-config-ios-bundle-mismatch',
      target: `${sourceLabel}.ios.bundleIdentifier`,
      observed: String(config.ios?.bundleIdentifier ?? '(missing)'),
      constraint: `${edition} iOS bundleIdentifier must be "${contract.bundleId}".`,
      fix: `Fix ios.bundleIdentifier resolution for edition=${edition} in app.config.ts.`,
    });
  }
  if (config.android?.package !== contract.androidPackage) {
    problems.push({
      rule: 'expo-config-android-package-mismatch',
      target: `${sourceLabel}.android.package`,
      observed: String(config.android?.package ?? '(missing)'),
      constraint: `${edition} Android package must be "${contract.androidPackage}".`,
      fix: `Fix android.package resolution for edition=${edition} in app.config.ts.`,
    });
  }

  if (expectedVersion !== null && expectedVersion !== undefined && config.version !== expectedVersion) {
    problems.push({
      rule: 'expo-config-version-mismatch',
      target: `${sourceLabel}.version`,
      observed: `${String(config.version ?? '(missing)')} !== ${expectedVersion}`,
      constraint: `Resolved config version must match expected version ${expectedVersion}.`,
      fix: 'Align APP_VERSION in app.config.ts with package.json and version manifests.',
    });
  }
  if (
    expectedBuild !== null &&
    expectedBuild !== undefined &&
    String(config.ios?.buildNumber ?? '') !== String(expectedBuild)
  ) {
    problems.push({
      rule: 'expo-config-build-mismatch',
      target: `${sourceLabel}.ios.buildNumber`,
      observed: `${String(config.ios?.buildNumber ?? '(missing)')} !== ${String(expectedBuild)}`,
      constraint: `Resolved ${edition} iOS buildNumber must match ${String(expectedBuild)}.`,
      fix: `Align ${edition === 'global' ? 'GLOBAL_IOS_BUILD_NUMBER' : 'CN_IOS_BUILD_NUMBER'} in app.config.ts with ${contract.versionManifest}.`,
    });
  }

  if (config.ios?.infoPlist?.ITSAppUsesNonExemptEncryption !== false) {
    problems.push({
      rule: 'expo-config-missing-encryption-declaration',
      target: `${sourceLabel}.ios.infoPlist.ITSAppUsesNonExemptEncryption`,
      observed: String(config.ios?.infoPlist?.ITSAppUsesNonExemptEncryption),
      constraint: 'ITSAppUsesNonExemptEncryption must be explicitly false.',
      fix: 'Set ios.infoPlist.ITSAppUsesNonExemptEncryption: false in app.config.ts.',
    });
  }
  if (config.ios?.privacyManifests?.NSPrivacyTracking !== false) {
    problems.push({
      rule: 'expo-config-missing-privacy-manifest',
      target: `${sourceLabel}.ios.privacyManifests.NSPrivacyTracking`,
      observed: String(config.ios?.privacyManifests?.NSPrivacyTracking),
      constraint: 'ios.privacyManifests.NSPrivacyTracking must be explicitly false.',
      fix: 'Set ios.privacyManifests.NSPrivacyTracking: false in app.config.ts.',
    });
  }

  const querySchemes = Array.isArray(config.ios?.infoPlist?.LSApplicationQueriesSchemes)
    ? config.ios.infoPlist.LSApplicationQueriesSchemes
    : [];
  for (const scheme of querySchemes) {
    if (contract.forbiddenQuerySchemes.includes(scheme)) {
      problems.push({
        rule: 'expo-config-forbidden-query-scheme',
        target: `${sourceLabel}.ios.infoPlist.LSApplicationQueriesSchemes`,
        observed: String(scheme),
        constraint: `Query scheme "${scheme}" must not be present in the ${edition} edition.`,
        fix: `Keep "${scheme}" isolated to the other edition in app.config.ts.`,
      });
    }
  }

  const urlTypes = Array.isArray(config.ios?.infoPlist?.CFBundleURLTypes)
    ? config.ios.infoPlist.CFBundleURLTypes
    : [];
  for (const entry of urlTypes) {
    const urlName = typeof entry?.CFBundleURLName === 'string' ? entry.CFBundleURLName : '';
    if (edition === 'global' && urlName.toLowerCase() === 'weixin') {
      problems.push({
        rule: 'expo-config-forbidden-url-name',
        target: `${sourceLabel}.ios.infoPlist.CFBundleURLTypes`,
        observed: urlName,
        constraint: 'WeChat URL type must not appear in the global edition.',
        fix: 'Guard WeChat CFBundleURLTypes strictly behind !isGlobal in app.config.ts.',
      });
    }
    const schemes = Array.isArray(entry?.CFBundleURLSchemes) ? entry.CFBundleURLSchemes : [];
    for (const scheme of schemes) {
      const value = String(scheme ?? '');
      const exactHit = contract.forbiddenUrlSchemes.includes(value);
      const prefixHit = contract.forbiddenUrlSchemePrefixes.some((pfx) => value.startsWith(pfx));
      if (exactHit || prefixHit) {
        problems.push({
          rule: 'expo-config-forbidden-url-scheme',
          target: `${sourceLabel}.ios.infoPlist.CFBundleURLTypes`,
          observed: value,
          constraint: `URL scheme "${value}" must not appear in the ${edition} edition.`,
          fix: `Guard "${value}" strictly to the matching edition in app.config.ts.`,
        });
      }
    }
  }

  if (edition === 'cn') {
    const hasWeChatUrlScheme = urlTypes.some((entry) => {
      const urlName = typeof entry?.CFBundleURLName === 'string' ? entry.CFBundleURLName : '';
      const schemes = Array.isArray(entry?.CFBundleURLSchemes) ? entry.CFBundleURLSchemes : [];
      return (
        urlName.toLowerCase() === 'weixin' &&
        schemes.some((scheme) => WECHAT_APP_ID_RE.test(String(scheme ?? '')))
      );
    });
    if (!hasWeChatUrlScheme) {
      problems.push({
        rule: 'expo-config-missing-cn-wechat-url-scheme',
        target: `${sourceLabel}.ios.infoPlist.CFBundleURLTypes`,
        observed: JSON.stringify(urlTypes),
        constraint: 'CN edition must register a CFBundleURLName="weixin" entry with a wx<16hex> URL scheme.',
        fix: 'Set EXPO_PUBLIC_WECHAT_APP_ID in CN build config so app.config.ts emits the weixin URL type.',
      });
    }
  }

  if (Array.isArray(config.plugins)) {
    const weChatSdkPlugin = config.plugins.find((entry) => {
      if (typeof entry === 'string') return entry === WECHAT_SDK_PLUGIN_PATH;
      return Array.isArray(entry) && entry[0] === WECHAT_SDK_PLUGIN_PATH;
    });
    const pluginEnabled = Array.isArray(weChatSdkPlugin)
      ? weChatSdkPlugin[1]?.enabled !== false
      : Boolean(weChatSdkPlugin);

    if (edition === 'cn' && (!weChatSdkPlugin || !pluginEnabled)) {
      problems.push({
        rule: 'expo-config-missing-cn-wechat-sdk-plugin',
        target: `${sourceLabel}.plugins`,
        observed: weChatSdkPlugin ? JSON.stringify(weChatSdkPlugin) : '(missing)',
        constraint: `CN edition must declare ["${WECHAT_SDK_PLUGIN_PATH}", { "enabled": true }].`,
        fix: `Enable "${WECHAT_SDK_PLUGIN_PATH}" for !isGlobal in app.config.ts.`,
      });
    }
    if (edition === 'global' && pluginEnabled) {
      problems.push({
        rule: 'expo-config-forbidden-global-wechat-sdk-plugin',
        target: `${sourceLabel}.plugins`,
        observed: JSON.stringify(weChatSdkPlugin),
        constraint: `Global edition must disable "${WECHAT_SDK_PLUGIN_PATH}".`,
        fix: `Pass { enabled: !isGlobal } to "${WECHAT_SDK_PLUGIN_PATH}" in app.config.ts.`,
      });
    }
  }

  const associatedDomains = Array.isArray(config.ios?.associatedDomains)
    ? config.ios.associatedDomains
    : [];
  for (const domainEntry of associatedDomains) {
    const raw = String(domainEntry ?? '');
    const host = raw.includes(':') ? raw.slice(raw.indexOf(':') + 1) : raw;
    const hit = hostMatchesForbidden(host, contract.forbiddenUrlHosts);
    if (hit) {
      problems.push({
        rule: 'expo-config-forbidden-associated-domain',
        target: `${sourceLabel}.ios.associatedDomains`,
        observed: raw,
        constraint: `Associated domain "${raw}" must not reference cross-edition host ${hit}.`,
        fix: `Restrict ios.associatedDomains for ${edition} to ${contract.allowedAssociatedDomains.join(', ')}.`,
      });
    }
  }
  if (edition === 'global' && !associatedDomains.includes('applinks:starmiro.omnimux.ai')) {
    problems.push({
      rule: 'expo-config-missing-global-associated-domain',
      target: `${sourceLabel}.ios.associatedDomains`,
      observed: JSON.stringify(associatedDomains),
      constraint: 'Global edition must declare applinks:starmiro.omnimux.ai.',
      fix: 'Keep applinks:starmiro.omnimux.ai as the global default associatedDomain in app.config.ts.',
    });
  }

  const locales = config.locales;
  if (!locales || typeof locales !== 'object' || Array.isArray(locales)) {
    problems.push({
      rule: 'expo-config-missing-locales',
      target: `${sourceLabel}.locales`,
      observed: String(locales ?? '(missing)'),
      constraint: `${edition} config must declare locales with matching iOS CFBundleDisplayName.`,
      fix: `Configure edition-specific locales in app.config.ts for ${edition}.`,
    });
  } else {
    const requiredLocaleKeys = edition === 'global' ? ['en', 'zh-Hans'] : ['zh-Hans'];
    for (const locKey of requiredLocaleKeys) {
      const entry = locales[locKey];
      if (!entry || (typeof entry !== 'string' && typeof entry !== 'object')) {
        problems.push({
          rule: 'expo-config-missing-locale-entry',
          target: `${sourceLabel}.locales.${locKey}`,
          observed: '(missing)',
          constraint: `${edition} config must declare locales["${locKey}"].`,
          fix: `Add "${locKey}" locale file mapping in app.config.ts for ${edition}.`,
        });
        continue;
      }
      let localeData = null;
      let localeRaw = '';
      if (typeof entry === 'object') {
        localeData = entry;
        localeRaw = JSON.stringify(entry);
      } else if (repoRoot) {
        const fullPath = resolve(repoRoot, entry);
        localeData = readJsonFile(fullPath, entry, problems, `expo-config-locale-${locKey}`);
        if (localeData && existsSync(fullPath)) {
          localeRaw = readFileSync(fullPath, 'utf8');
        }
      }
      if (localeData) {
        const displayName = localeData?.ios?.CFBundleDisplayName;
        if (displayName !== contract.name) {
          problems.push({
            rule: 'expo-config-locale-display-name-mismatch',
            target: `${sourceLabel}.locales.${locKey}.ios.CFBundleDisplayName`,
            observed: String(displayName ?? '(missing)'),
            constraint: `${edition} locale "${locKey}" CFBundleDisplayName must be "${contract.name}".`,
            fix: `Point ${edition} "${locKey}" locale to a JSON file with ios.CFBundleDisplayName="${contract.name}".`,
          });
        }
        if (edition === 'global' && locKey === 'zh-Hans' && localeRaw.includes('星镜拍')) {
          problems.push({
            rule: 'expo-config-global-locale-cn-brand-leak',
            target: `${sourceLabel}.locales.zh-Hans`,
            observed: 'contains CN brand literal',
            constraint: 'Global zh-Hans locale JSON must not contain CN brand literal "星镜拍".',
            fix: 'Use locales/global-zh-Hans.json with Starmiro branding for global builds.',
          });
        }
      }
    }
    if (edition === 'cn' && locales.en !== undefined) {
      problems.push({
        rule: 'expo-config-forbidden-locale',
        target: `${sourceLabel}.locales.en`,
        observed: String(locales.en),
        constraint: 'CN edition must not ship an English locale mapping.',
        fix: 'Guard locales.en strictly behind isGlobal in app.config.ts.',
      });
    }
  }

  return { ok: problems.length === 0, problems };
}

export function checkGlobalLandingAasaPlaceholder(repoRoot = process.cwd()) {
  const root = resolve(repoRoot);
  const relPath = 'landing/.well-known/apple-app-site-association';
  const problems = [];
  const aasa = readJsonFile(join(root, relPath), relPath, problems, 'global-aasa');
  if (!aasa) {
    return { ok: false, problems };
  }

  const details = Array.isArray(aasa?.applinks?.details) ? aasa.applinks.details : [];
  const appIds = details
    .flatMap((entry) => [
      ...(typeof entry?.appID === 'string' ? [entry.appID] : []),
      ...(Array.isArray(entry?.appIDs) ? entry.appIDs.map((id) => String(id)) : []),
    ])
    .filter(Boolean);

  if (!appIds.includes(AASA_PLACEHOLDER_APP_ID)) {
    problems.push({
      rule: 'global-aasa-missing-placeholder',
      target: relPath,
      observed: JSON.stringify(appIds),
      constraint: `${relPath} must keep ${AASA_PLACEHOLDER_APP_ID} placeholder in the public repository.`,
      fix: `Restore "${AASA_PLACEHOLDER_APP_ID}" in ${relPath} and substitute the Team ID only during deployment.`,
    });
  }
  for (const appId of appIds) {
    if (REAL_APPLE_APP_ID_RE.test(appId)) {
      problems.push({
        rule: 'global-aasa-real-team-id-committed',
        target: relPath,
        observed: '<redacted-team-id>.com.starmiro.app',
        constraint: `${relPath} must not commit a real Apple Team ID prefix.`,
        fix: `Replace the Team ID prefix with REPLACE_WITH_APPLE_TEAM_ID in ${relPath}.`,
      });
    }
  }

  return { ok: problems.length === 0, problems };
}

export function loadResolvedExpoConfig(repoRoot, envOverrides = {}) {
  const root = resolve(repoRoot);
  const isolatedEnv = {
    PATH: process.env.PATH ?? '',
    HOME: process.env.HOME ?? '',
    USER: process.env.USER ?? '',
    ...(process.env.TMPDIR ? { TMPDIR: process.env.TMPDIR } : {}),
  };
  for (const [key, value] of Object.entries(envOverrides)) {
    if (value !== undefined && value !== null) {
      isolatedEnv[key] = String(value);
    }
  }

  const bunBin = process.env.BUN_BIN || 'bun';
  const res = spawnSync(
    bunBin,
    ['-e', "import cfg from './app.config.ts'; process.stdout.write(JSON.stringify(cfg));"],
    {
      cwd: root,
      env: isolatedEnv,
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
    },
  );
  if (res.status !== 0) {
    throw new Error(
      `Failed to evaluate app.config.ts via bun (exit ${String(res.status)}): ${(res.stderr || res.stdout || '').trim().slice(0, 400)}`,
    );
  }
  return JSON.parse(res.stdout);
}

function parseCliArgs(argv) {
  let cwd = process.cwd();
  let edition = null;
  let checkEnv = false;
  let bundleId = null;
  let expectedBuild = null;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--cwd') {
      const next = argv[++i];
      if (!next) throw new Error('Missing directory after --cwd');
      cwd = next;
    } else if (arg === '--edition') {
      const next = argv[++i];
      if (!next) throw new Error('Missing value after --edition');
      edition = next.trim().toLowerCase();
    } else if (arg === '--check-env') {
      checkEnv = true;
    } else if (arg === '--bundle-id') {
      const next = argv[++i];
      if (!next) throw new Error('Missing value after --bundle-id');
      bundleId = next.trim();
    } else if (arg === '--expected-build') {
      const next = argv[++i];
      if (!next) throw new Error('Missing value after --expected-build');
      expectedBuild = next.trim();
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return { cwd, edition, checkEnv, bundleId, expectedBuild, help };
}

function pickPublicEnv(env) {
  const picked = {};
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith('EXPO_PUBLIC_') && typeof value === 'string') {
      picked[key] = value;
    }
  }
  return picked;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    if (args.help) {
      console.log(
        'Usage: node scripts/ops/verify-edition-release.mjs [--cwd <dir>] [--edition <cn|global> --check-env [--bundle-id <id>] [--expected-build <n>]]',
      );
      process.exit(0);
    }

    const versionResult = checkVersionSync(args.cwd);
    const problems = [...versionResult.problems];

    if (args.checkEnv) {
      const contract = getEditionContract(args.edition, problems, 'cli');
      if (contract) {
        const expectedManifestBuild =
          args.edition === 'global'
            ? versionResult.globalIosBuildNumber
            : versionResult.iosBuildNumber;
        const publicEnv = pickPublicEnv(process.env);
        const envCheck = validateReleaseEnv({
          edition: args.edition,
          env: publicEnv,
          expectedBundleId: args.bundleId,
          expectedBuild: args.expectedBuild,
          expectedManifestBuild,
          sourceLabel: 'env',
        });
        problems.push(...envCheck.problems);

        const resolvedConfig = loadResolvedExpoConfig(args.cwd, publicEnv);
        const configCheck = checkResolvedExpoConfig({
          edition: args.edition,
          config: resolvedConfig,
          expectedVersion: versionResult.version,
          expectedBuild: args.expectedBuild ?? expectedManifestBuild,
          sourceLabel: `app.config.ts[${args.edition}]`,
          repoRoot: args.cwd,
        });
        problems.push(...configCheck.problems);
      }

      if (problems.length > 0) {
        console.error(formatDiagnostics('verify-edition-release', problems));
        process.exit(1);
      }

      console.log(
        `verify-edition-release: OK (mode=check-env, edition=${args.edition}, bundleId=${EDITION_RELEASE_CONTRACTS[args.edition].bundleId}, build=${args.expectedBuild ?? (args.edition === 'global' ? versionResult.globalIosBuildNumber : versionResult.iosBuildNumber)})`,
      );
      process.exit(0);
    }

    const easCheck = checkEasEditionProfiles(args.cwd);
    problems.push(...easCheck.problems);

    const aasaCheck = checkGlobalLandingAasaPlaceholder(args.cwd);
    problems.push(...aasaCheck.problems);

    if (easCheck.eas) {
      const checks = [
        {
          edition: 'cn',
          profile: 'production-cn',
          expectedBuild: versionResult.iosBuildNumber,
        },
        {
          edition: 'global',
          profile: 'production-global',
          expectedBuild: versionResult.globalIosBuildNumber,
        },
      ];
      for (const item of checks) {
        const profileEnv = easCheck.eas.build?.[item.profile]?.env;
        if (!profileEnv || typeof profileEnv !== 'object') continue;
        const resolvedConfig = loadResolvedExpoConfig(args.cwd, profileEnv);
        const configCheck = checkResolvedExpoConfig({
          edition: item.edition,
          config: resolvedConfig,
          expectedVersion: versionResult.version,
          expectedBuild: item.expectedBuild,
          sourceLabel: `app.config.ts[${item.profile}]`,
          repoRoot: args.cwd,
        });
        problems.push(...configCheck.problems);
      }
    }

    if (problems.length > 0) {
      console.error(formatDiagnostics('verify-edition-release', problems));
      process.exit(1);
    }

    console.log(
      `verify-edition-release: OK (version=${versionResult.version}, cnBuild=${versionResult.iosBuildNumber}, globalBuild=${versionResult.globalIosBuildNumber}, profiles=4, aasa=placeholder)`,
    );
  } catch (error) {
    console.error(
      `[verify-edition-release] ERROR: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
}
