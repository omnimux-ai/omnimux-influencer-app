import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checkCnModelNamingCompliance,
  checkEasEditionProfiles,
  checkGlobalLandingAasaPlaceholder,
  checkResolvedExpoConfig,
  validateReleaseEnv,
} from './verify-edition-release.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKTREE_ROOT = resolve(HERE, '..', '..');
const CLI = resolve(HERE, 'verify-edition-release.mjs');

const VALID_CN_ENV = {
  EXPO_PUBLIC_APP_EDITION: 'cn',
  EXPO_PUBLIC_DATA_MODE: 'live',
  EXPO_PUBLIC_API_BASE_URL: 'https://api.shuangziyun.cn',
  EXPO_PUBLIC_WEB_ORIGIN: 'https://shuangziyun.cn',
  EXPO_PUBLIC_MEDIA_BASE_URL: 'https://media.shuangziyun.cn',
  EXPO_PUBLIC_PRIVACY_URL: 'https://shuangziyun.cn/privacy',
  EXPO_PUBLIC_TERMS_URL: 'https://shuangziyun.cn/terms',
  EXPO_PUBLIC_ASSOCIATED_DOMAINS: 'applinks:shuangziyun.cn',
  EXPO_PUBLIC_WECHAT_APP_ID: 'wxf6ba8a3087f98fb8',
  EXPO_PUBLIC_WECHAT_UNIVERSAL_LINK: 'https://shuangziyun.cn/wechat/',
};

const VALID_GLOBAL_ENV = {
  EXPO_PUBLIC_APP_EDITION: 'global',
  EXPO_PUBLIC_PUBLIC_ASSET_MARKET: 'cn',
  EXPO_PUBLIC_DATA_MODE: 'live',
  EXPO_PUBLIC_API_BASE_URL: 'https://omnimux.ai',
  EXPO_PUBLIC_WEB_ORIGIN: 'https://starmiro.omnimux.ai',
  EXPO_PUBLIC_MEDIA_BASE_URL: 'https://files.omnimux.ai',
  EXPO_PUBLIC_PRIVACY_URL: 'https://starmiro.omnimux.ai/privacy',
  EXPO_PUBLIC_TERMS_URL: 'https://starmiro.omnimux.ai/terms',
  EXPO_PUBLIC_SUPPORT_URL: 'https://starmiro.omnimux.ai/support',
  EXPO_PUBLIC_DATA_DELETION_URL: 'https://starmiro.omnimux.ai/delete-account',
  EXPO_PUBLIC_ASSOCIATED_DOMAINS: 'applinks:starmiro.omnimux.ai',
};

function makeCnConfig(overrides = {}) {
  return {
    name: '星镜拍',
    scheme: 'xingjingpai',
    version: '1.0.0',
    locales: {
      'zh-Hans': { ios: { CFBundleDisplayName: '星镜拍' } },
    },
    ios: {
      bundleIdentifier: 'app.xingjingpai',
      buildNumber: '43',
      associatedDomains: ['applinks:shuangziyun.cn'],
      privacyManifests: { NSPrivacyTracking: false },
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        LSApplicationQueriesSchemes: ['itms-beta', 'weixin', 'weixinULAPI'],
        CFBundleURLTypes: [
          { CFBundleURLName: 'app.xingjingpai', CFBundleURLSchemes: ['xingjingpai'] },
          { CFBundleURLName: 'weixin', CFBundleURLSchemes: ['wxf6ba8a3087f98fb8'] },
        ],
      },
      ...overrides.ios,
    },
    plugins: [['./scripts/expo/with-wechat-opensdk.cjs', { enabled: true }]],
    android: {
      package: 'app.xingjingpai',
      ...overrides.android,
    },
    ...Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== 'ios' && k !== 'android')),
  };
}

function makeGlobalConfig(overrides = {}) {
  return {
    name: 'Starmiro',
    scheme: 'starmiro',
    version: '1.0.0',
    locales: {
      en: { ios: { CFBundleDisplayName: 'Starmiro' } },
      'zh-Hans': { ios: { CFBundleDisplayName: 'Starmiro' } },
    },
    ios: {
      bundleIdentifier: 'com.starmiro.app',
      buildNumber: '1',
      associatedDomains: ['applinks:starmiro.omnimux.ai'],
      privacyManifests: { NSPrivacyTracking: false },
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        LSApplicationQueriesSchemes: ['itms-beta', 'tiktok', 'instagram'],
        CFBundleURLTypes: [
          { CFBundleURLName: 'com.starmiro.app', CFBundleURLSchemes: ['starmiro', 'com.starmiro.app'] },
        ],
      },
      ...overrides.ios,
    },
    plugins: [['./scripts/expo/with-wechat-opensdk.cjs', { enabled: false }]],
    android: {
      package: 'com.starmiro.app',
      ...overrides.android,
    },
    ...Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== 'ios' && k !== 'android')),
  };
}

test('current worktree satisfies eas.json edition profiles, AASA placeholder, and CLI check', () => {
  const eas = checkEasEditionProfiles(WORKTREE_ROOT);
  assert.equal(eas.ok, true, JSON.stringify(eas.problems));

  const aasa = checkGlobalLandingAasaPlaceholder(WORKTREE_ROOT);
  assert.equal(aasa.ok, true, JSON.stringify(aasa.problems));

  const res = spawnSync(process.execPath, [CLI, '--cwd', WORKTREE_ROOT], { encoding: 'utf8' });
  assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`);
  assert.match(res.stdout, /verify-edition-release: OK/);
});

test('validateReleaseEnv enforces strict CN and Global tuples and blocks cross-edition leaks', () => {
  assert.equal(
    validateReleaseEnv({
      edition: 'cn',
      env: VALID_CN_ENV,
      expectedBundleId: 'app.xingjingpai',
      expectedBuild: '43',
      expectedManifestBuild: '43',
    }).ok,
    true,
  );
  assert.equal(
    validateReleaseEnv({
      edition: 'global',
      env: VALID_GLOBAL_ENV,
      expectedBundleId: 'com.starmiro.app',
      expectedBuild: '1',
      expectedManifestBuild: '1',
    }).ok,
    true,
  );

  const badGlobal = validateReleaseEnv({
    edition: 'global',
    env: {
      ...VALID_GLOBAL_ENV,
      EXPO_PUBLIC_DATA_MODE: 'mock',
      EXPO_PUBLIC_API_BASE_URL: 'https://api.shuangziyun.cn',
      EXPO_PUBLIC_WEB_ORIGIN: 'https://shuangziyun.cn',
      EXPO_PUBLIC_MEDIA_BASE_URL: 'https://media.shuangziyun.cn',
      EXPO_PUBLIC_PRIVACY_URL: 'https://shuangziyun.cn/privacy',
      EXPO_PUBLIC_ASSOCIATED_DOMAINS: 'applinks:shuangziyun.cn',
      EXPO_PUBLIC_WECHAT_APP_ID: 'wx0123456789abcdef',
    },
    expectedBundleId: 'app.xingjingpai',
    expectedBuild: '2',
    expectedManifestBuild: '1',
  });
  assert.equal(badGlobal.ok, false);
  const globalRules = new Set(badGlobal.problems.map((p) => p.rule));
  assert.ok(globalRules.has('edition-data-mode-not-live'));
  assert.ok(globalRules.has('edition-api-origin-mismatch'));
  assert.ok(globalRules.has('edition-web-origin-mismatch'));
  assert.ok(globalRules.has('edition-media-origin-mismatch'));
  assert.ok(globalRules.has('edition-cross-domain-url'));
  assert.ok(globalRules.has('edition-associated-domain-mismatch'));
  assert.ok(globalRules.has('edition-forbidden-env-key'));
  assert.ok(globalRules.has('edition-bundle-id-mismatch'));
  assert.ok(globalRules.has('edition-build-number-mismatch'));

  const badCn = validateReleaseEnv({
    edition: 'cn',
    env: {
      ...VALID_CN_ENV,
      EXPO_PUBLIC_API_BASE_URL: 'https://omnimux.ai',
      EXPO_PUBLIC_WECHAT_APP_ID: 'invalid-wechat-id',
      EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '12345.apps.googleusercontent.com',
      EXPO_PUBLIC_ASSOCIATED_DOMAINS: 'applinks:starmiro.omnimux.ai',
    },
  });
  assert.equal(badCn.ok, false);
  const cnRules = new Set(badCn.problems.map((p) => p.rule));
  assert.ok(cnRules.has('edition-api-origin-mismatch'));
  assert.ok(cnRules.has('edition-wechat-app-id-invalid'));
  assert.ok(cnRules.has('edition-forbidden-env-key'));
  assert.ok(cnRules.has('edition-associated-domain-mismatch'));

  const missingCnWeChat = validateReleaseEnv({
    edition: 'cn',
    env: Object.fromEntries(
      Object.entries(VALID_CN_ENV).filter(([k]) => k !== 'EXPO_PUBLIC_WECHAT_APP_ID'),
    ),
  });
  assert.equal(missingCnWeChat.ok, false);
  assert.ok(missingCnWeChat.problems.some((p) => p.rule === 'edition-wechat-app-id-invalid'));
});

test('checkResolvedExpoConfig blocks cross-edition bundle IDs, schemes, domains, and missing declarations', () => {
  assert.equal(
    checkResolvedExpoConfig({ edition: 'cn', config: makeCnConfig(), expectedVersion: '1.0.0', expectedBuild: '43' }).ok,
    true,
  );
  assert.equal(
    checkResolvedExpoConfig({ edition: 'global', config: makeGlobalConfig(), expectedVersion: '1.0.0', expectedBuild: '1' }).ok,
    true,
  );

  const badGlobal = checkResolvedExpoConfig({
    edition: 'global',
    config: makeGlobalConfig({
      plugins: [['./scripts/expo/with-wechat-opensdk.cjs', { enabled: true }]],
      ios: {
        bundleIdentifier: 'app.xingjingpai',
        buildNumber: '1',
        associatedDomains: ['applinks:shuangziyun.cn'],
        privacyManifests: { NSPrivacyTracking: true },
        infoPlist: {
          ITSAppUsesNonExemptEncryption: true,
          LSApplicationQueriesSchemes: ['weixin', 'weixinULAPI'],
          CFBundleURLTypes: [
            { CFBundleURLName: 'weixin', CFBundleURLSchemes: ['wx1234567890abcdef', 'xingjingpai'] },
          ],
        },
      },
    }),
  });
  assert.equal(badGlobal.ok, false);
  const gr = new Set(badGlobal.problems.map((p) => p.rule));
  assert.ok(gr.has('expo-config-ios-bundle-mismatch'));
  assert.ok(gr.has('expo-config-missing-encryption-declaration'));
  assert.ok(gr.has('expo-config-missing-privacy-manifest'));
  assert.ok(gr.has('expo-config-forbidden-query-scheme'));
  assert.ok(gr.has('expo-config-forbidden-url-name'));
  assert.ok(gr.has('expo-config-forbidden-url-scheme'));
  assert.ok(gr.has('expo-config-forbidden-associated-domain'));
  assert.ok(gr.has('expo-config-missing-global-associated-domain'));
  assert.ok(gr.has('expo-config-forbidden-global-wechat-sdk-plugin'));

  const badCn = checkResolvedExpoConfig({
    edition: 'cn',
    config: makeCnConfig({
      plugins: [['./scripts/expo/with-wechat-opensdk.cjs', { enabled: false }]],
      ios: {
        bundleIdentifier: 'app.xingjingpai',
        buildNumber: '43',
        associatedDomains: ['applinks:starmiro.omnimux.ai'],
        privacyManifests: { NSPrivacyTracking: false },
        infoPlist: {
          ITSAppUsesNonExemptEncryption: false,
          LSApplicationQueriesSchemes: ['tiktok'],
          CFBundleURLTypes: [
            { CFBundleURLName: 'google-oauth', CFBundleURLSchemes: ['com.googleusercontent.apps.test-client'] },
          ],
        },
      },
    }),
  });
  assert.equal(badCn.ok, false);
  const cr = new Set(badCn.problems.map((p) => p.rule));
  assert.ok(cr.has('expo-config-forbidden-query-scheme'));
  assert.ok(cr.has('expo-config-forbidden-url-scheme'));
  assert.ok(cr.has('expo-config-forbidden-associated-domain'));
  assert.ok(cr.has('expo-config-missing-cn-wechat-url-scheme'));
  assert.ok(cr.has('expo-config-missing-cn-wechat-sdk-plugin'));
});

test('checkGlobalLandingAasaPlaceholder rejects a committed real 10-char Team ID', () => {
  const dir = mkdtempSync(join(tmpdir(), 'starmiro-aasa-test-'));
  mkdirSync(join(dir, 'landing', '.well-known'), { recursive: true });
  writeFileSync(
    join(dir, 'landing', '.well-known', 'apple-app-site-association'),
    JSON.stringify({
      applinks: {
        apps: [],
        details: [{ appID: 'AB12CD34EF.com.starmiro.app', paths: ['/'] }],
      },
    }),
  );
  try {
    const res = checkGlobalLandingAasaPlaceholder(dir);
    assert.equal(res.ok, false);
    const rules = new Set(res.problems.map((p) => p.rule));
    assert.ok(rules.has('global-aasa-missing-placeholder'));
    assert.ok(rules.has('global-aasa-real-team-id-committed'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI --check-env accepts matching edition env and blocks cross-edition mismatch', () => {
  const globalManifest = JSON.parse(
    readFileSync(join(WORKTREE_ROOT, 'public', 'version-global.json'), 'utf8'),
  );
  const expectedGlobalBuild = String(globalManifest.ios?.buildNumber ?? '');
  assert.match(expectedGlobalBuild, /^\d+$/);

  const okGlobal = spawnSync(
    process.execPath,
    [
      CLI,
      '--cwd',
      WORKTREE_ROOT,
      '--edition',
      'global',
      '--check-env',
      '--bundle-id',
      'com.starmiro.app',
      '--expected-build',
      expectedGlobalBuild,
    ],
    { env: { ...process.env, ...VALID_GLOBAL_ENV }, encoding: 'utf8' },
  );
  assert.equal(okGlobal.status, 0, `${okGlobal.stdout}\n${okGlobal.stderr}`);
  assert.match(okGlobal.stdout, /edition=global/);

  const badCross = spawnSync(
    process.execPath,
    [CLI, '--cwd', WORKTREE_ROOT, '--edition', 'global', '--check-env', '--bundle-id', 'com.starmiro.app'],
    { env: { ...process.env, ...VALID_CN_ENV, EXPO_PUBLIC_APP_EDITION: 'global' }, encoding: 'utf8' },
  );
  assert.notEqual(badCross.status, 0);
  assert.match(badCross.stderr, /edition-api-origin-mismatch/);

  const badInviteLanding = validateReleaseEnv({
    edition: 'global',
    env: {
      ...VALID_GLOBAL_ENV,
      EXPO_PUBLIC_INVITE_LANDING_URL: 'https://xingjingpai.pages.dev',
    },
  });
  assert.equal(badInviteLanding.ok, false);
  assert.ok(badInviteLanding.problems.some((p) => p.rule === 'edition-cross-domain-url'));

  const badGlobalLocale = checkResolvedExpoConfig({
    edition: 'global',
    config: makeGlobalConfig({
      locales: {
        en: './locales/en.json',
        'zh-Hans': './locales/zh-Hans.json',
      },
    }),
    repoRoot: WORKTREE_ROOT,
  });
  assert.equal(badGlobalLocale.ok, false);
  const glr = new Set(badGlobalLocale.problems.map((p) => p.rule));
  assert.ok(glr.has('expo-config-locale-display-name-mismatch'));
  assert.ok(glr.has('expo-config-global-locale-cn-brand-leak'));

  const badCnLocale = checkResolvedExpoConfig({
    edition: 'cn',
    config: makeCnConfig({
      locales: {
        en: './locales/en.json',
        'zh-Hans': './locales/zh-Hans.json',
      },
    }),
    repoRoot: WORKTREE_ROOT,
  });
  assert.equal(badCnLocale.ok, false);
  assert.ok(badCnLocale.problems.some((p) => p.rule === 'expo-config-forbidden-locale'));
});

test('checkCnModelNamingCompliance passes on worktree and rejects retired or forbidden CN labels', () => {
  const real = checkCnModelNamingCompliance(WORKTREE_ROOT);
  assert.equal(real.ok, true, JSON.stringify(real.problems));

  const dir = mkdtempSync(join(tmpdir(), 'starmiro-cn-naming-test-'));
  mkdirSync(join(dir, 'src/domain/influencer'), { recursive: true });
  writeFileSync(
    join(dir, 'src/domain/influencer/cn-model-compliance.ts'),
    [
      "export const CN_MODEL_DISPLAY_BY_ID = Object.freeze({ 'gpt-image-2.6': 'GPT Image 2.6' });",
      "export const CN_MODEL_WIRE_BY_ID = Object.freeze({ 'nano-banana-3': 'bad-wire' });",
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'src/domain/influencer/identity-design.ts'),
    "export const DEFAULT_IDENTITY_MODELS = [\n  { id: 'gpt-image-2.6', label: '全能生图 2.6' },\n];\n",
  );
  writeFileSync(
    join(dir, 'src/domain/influencer/pricing.ts'),
    "const MODEL_META_BY_ID = {\n  'nano-banana-3': { label: 'Nano Banana 3' },\n};\nconst MODEL_META_EN_BY_ID = {};\n",
  );
  try {
    const res = checkCnModelNamingCompliance(dir);
    assert.equal(res.ok, false);
    const rules = new Set(res.problems.map((p) => p.rule));
    assert.ok(rules.has('cn-model-compliance-key-drift'));
    assert.ok(rules.has('cn-model-display-invalid'));
    assert.ok(rules.has('cn-model-wire-invalid'));
    assert.ok(rules.has('cn-model-forbidden-label'));
    assert.ok(rules.has('cn-model-retired-label'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
