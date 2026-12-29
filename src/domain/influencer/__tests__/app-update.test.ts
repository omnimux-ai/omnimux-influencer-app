import { afterEach, describe, expect, it } from 'bun:test';
import { EN_MESSAGES } from '@/i18n/en';
import { ZH_CN_MESSAGES } from '@/i18n/zh-CN';
import { getUpdateCheckUrl, getWebBuildId } from '../../../config/env';
import {
  APP_ABOUT_COPY,
  AUTO_UPDATE_CHECK_COOLDOWN_MS,
  CN_APP_ICP_FILING,
  buildUpdateCheckRequestUrl,
  compareSemver,
  evaluateAppUpdate,
  executeAppUpdateOpen,
  formatAppReleaseKey,
  formatAppVersionLabel,
  formatUpdateCheckErrorMessage,
  formatUpdateOpenErrorMessage,
  getEditionIcpFiling,
  hasAvailableAppUpdate,
  isTestFlightSchemeUrl,
  normalizeSafeUpdateUrl,
  parsePositiveBuildNumber,
  parseSemver,
  parseStoredAppUpdatePrefs,
  parseVersionManifest,
  resolveAppUpdateOpenStrategy,
  resolveUpdateBrowserFallbackUrl,
  shouldPresentAutoUpdatePrompt,
  shouldRunAutoUpdateCheck,
  shouldShowHomeUpdateBadge,
  type AppUpdateOpenDeps,
  type UpdateCheckEvaluation,
} from '../app-update';
import { RequestTimeoutError } from '../network-resilience';

interface BunFileReader {
  file: (u: URL) => { text: () => Promise<string> };
}

const readRepoFile = (relPath: string) =>
  (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();

describe('app version and update check contract', () => {
  const originalUpdateUrl = process.env.EXPO_PUBLIC_UPDATE_CHECK_URL;
  const originalWebOrigin = process.env.EXPO_PUBLIC_WEB_ORIGIN;
  const originalWebBuildId = process.env.EXPO_PUBLIC_WEB_BUILD_ID;

  afterEach(() => {
    if (originalUpdateUrl === undefined) delete process.env.EXPO_PUBLIC_UPDATE_CHECK_URL;
    else process.env.EXPO_PUBLIC_UPDATE_CHECK_URL = originalUpdateUrl;

    if (originalWebOrigin === undefined) delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
    else process.env.EXPO_PUBLIC_WEB_ORIGIN = originalWebOrigin;

    if (originalWebBuildId === undefined) delete process.env.EXPO_PUBLIC_WEB_BUILD_ID;
    else process.env.EXPO_PUBLIC_WEB_BUILD_ID = originalWebBuildId;
  });

  it('parses and compares strict semver strings and positive build numbers', () => {
    expect(parseSemver('1.0.0')).toEqual([1, 0, 0]);
    expect(parseSemver(' v2.10.4 ')).toEqual([2, 10, 4]);
    expect(parseSemver('1.0')).toBeNull();
    expect(parseSemver('1.0.0-beta.1')).toBeNull();
    expect(parseSemver(100)).toBeNull();

    expect(compareSemver('1.1.0', '1.0.9')).toBe(1);
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('0.9.8', '1.0.0')).toBe(-1);
    expect(compareSemver('invalid', '1.0.0')).toBeNull();

    expect(parsePositiveBuildNumber(4)).toBe(4);
    expect(parsePositiveBuildNumber(' 12 ')).toBe(12);
    expect(parsePositiveBuildNumber('0')).toBeNull();
    expect(parsePositiveBuildNumber('-3')).toBeNull();
    expect(parsePositiveBuildNumber('abc')).toBeNull();
    expect(parsePositiveBuildNumber(null)).toBeNull();
  });

  it('accepts safe https:// and allowlisted iOS itms-beta:// update URLs', () => {
    expect(normalizeSafeUpdateUrl('https://apps.apple.com/app/id123')).toBe(
      'https://apps.apple.com/app/id123',
    );
    expect(normalizeSafeUpdateUrl('  https://testflight.apple.com/join/abc  ')).toBe(
      'https://testflight.apple.com/join/abc',
    );
    expect(normalizeSafeUpdateUrl('itms-beta://')).toBe('itms-beta://');
    expect(normalizeSafeUpdateUrl('  ITMS-BETA://  ', 'ios')).toBe('itms-beta://');
    expect(normalizeSafeUpdateUrl('ITMS-BETA://Beta.Itunes.Apple.COM/v1/app/123456', 'ios')).toBe(
      'itms-beta://beta.itunes.apple.com/v1/app/123456',
    );
    expect(normalizeSafeUpdateUrl('itms-beta://testflight.apple.com/join/AbC123?x=1', 'ios')).toBe(
      'itms-beta://testflight.apple.com/join/AbC123?x=1',
    );
    expect(normalizeSafeUpdateUrl('itms-beta://', 'android')).toBeNull();
    expect(normalizeSafeUpdateUrl('itms-beta://', 'web')).toBeNull();
    expect(
      normalizeSafeUpdateUrl('itms-beta://beta.itunes.apple.com/v1/app/123456', 'android'),
    ).toBeNull();
    expect(
      normalizeSafeUpdateUrl('itms-beta://testflight.apple.com/join/abc', 'web'),
    ).toBeNull();

    expect(normalizeSafeUpdateUrl('itms-beta://evil.example.com/path')).toBeNull();
    expect(normalizeSafeUpdateUrl('itms-beta://testflight.apple.com:443/join/abc')).toBeNull();
    expect(normalizeSafeUpdateUrl('itms-beta://user@testflight.apple.com/join/abc')).toBeNull();
    expect(normalizeSafeUpdateUrl('https://user:pass@apps.apple.com/app/id123')).toBeNull();
    expect(normalizeSafeUpdateUrl('itms-beta:')).toBeNull();
    expect(normalizeSafeUpdateUrl('itms-beta:///foo')).toBeNull();
    expect(normalizeSafeUpdateUrl('itms-services://?action=download-manifest')).toBeNull();
    expect(normalizeSafeUpdateUrl('http://example.com/update')).toBeNull();
    expect(normalizeSafeUpdateUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeSafeUpdateUrl('not-a-url')).toBeNull();
    expect(normalizeSafeUpdateUrl(null)).toBeNull();

    expect(isTestFlightSchemeUrl('itms-beta://')).toBe(true);
    expect(isTestFlightSchemeUrl('  ITMS-BETA://beta.itunes.apple.com/v1/app/123 ')).toBe(true);
    expect(isTestFlightSchemeUrl('https://testflight.apple.com/join/abc')).toBe(false);
    expect(isTestFlightSchemeUrl(null)).toBe(false);
  });

  it('scopes itms-beta:// manifest updateUrl strictly to iOS', () => {
    const parsed = parseVersionManifest({
      schemaVersion: 1,
      version: '1.1.0',
      ios: {
        version: '1.1.0',
        buildNumber: '29',
        updateUrl: 'itms-beta://',
      },
      android: {
        version: '1.1.0',
        versionCode: 2,
        updateUrl: 'itms-beta://',
      },
      web: {
        version: '1.1.0',
        buildId: 'web-29',
        updateUrl: 'itms-beta://',
      },
      notes: [],
    });

    expect(parsed?.ios?.updateUrl).toBe('itms-beta://');
    expect(parsed?.android?.updateUrl).toBeNull();
    expect(parsed?.web?.updateUrl).toBeNull();
  });

  it('selects open strategy, browser fallback URLs, call ordering, and error copy cleanly', async () => {
    expect(resolveAppUpdateOpenStrategy('https://testflight.apple.com/join/abc', 'ios')).toBe(
      'system_linking_first',
    );
    expect(resolveAppUpdateOpenStrategy('https://apps.apple.com/app/id123', 'ios')).toBe(
      'system_linking_first',
    );
    expect(resolveAppUpdateOpenStrategy('https://itunes.apple.com/app/id123', 'ios')).toBe(
      'system_linking_first',
    );
    expect(resolveAppUpdateOpenStrategy('https://beta.itunes.apple.com/v1/app/123', 'ios')).toBe(
      'system_linking_first',
    );
    expect(resolveAppUpdateOpenStrategy('itms-beta://', 'ios')).toBe('system_linking_first');
    expect(resolveAppUpdateOpenStrategy('https://app.omnimux.ai/release', 'ios')).toBe(
      'in_app_browser_first',
    );
    expect(resolveAppUpdateOpenStrategy('https://play.google.com/store/apps/details?id=x', 'android')).toBe(
      'system_linking_first',
    );
    expect(resolveAppUpdateOpenStrategy('https://app.omnimux.ai/release', 'android')).toBe(
      'in_app_browser_first',
    );
    expect(resolveAppUpdateOpenStrategy('https://testflight.apple.com/join/abc', 'web')).toBe(
      'in_app_browser_first',
    );

    expect(resolveUpdateBrowserFallbackUrl('https://testflight.apple.com/join/abc')).toBe(
      'https://testflight.apple.com/join/abc',
    );
    expect(resolveUpdateBrowserFallbackUrl('itms-beta://testflight.apple.com/join/abc?x=1')).toBe(
      'https://testflight.apple.com/join/abc?x=1',
    );
    expect(resolveUpdateBrowserFallbackUrl('itms-beta://testflight.apple.com')).toBeNull();
    expect(resolveUpdateBrowserFallbackUrl('itms-beta://testflight.apple.com/')).toBeNull();
    expect(
      resolveUpdateBrowserFallbackUrl('itms-beta://beta.itunes.apple.com/v1/app/123456'),
    ).toBeNull();
    expect(resolveUpdateBrowserFallbackUrl('itms-beta://')).toBeNull();

    const makeAvailable = (
      updateUrl: string | null,
      canReloadWeb = false,
    ): Extract<UpdateCheckEvaluation, { status: 'update_available' }> => ({
      status: 'update_available',
      currentLabel: '1.0.0 (28)',
      latestLabel: '1.0.0 (29)',
      releaseKey: 'ios:1.0.0+29',
      isForced: false,
      updateUrl,
      notes: [],
      canReloadWeb,
      checkedAt: 1000,
    });

    const createDeps = (
      platform: AppUpdateOpenDeps['platform'],
      overrides?: Partial<AppUpdateOpenDeps>,
    ) => {
      const calls: string[] = [];
      const deps: AppUpdateOpenDeps = {
        platform,
        openSystemUrl: async (url) => {
          calls.push(`system:${url}`);
        },
        openInAppBrowser: async (url) => {
          calls.push(`browser:${url}`);
        },
        openWebTab: (url) => {
          calls.push(`tab:${url}`);
          return true;
        },
        assignWebLocation: (url) => {
          calls.push(`assign:${url}`);
        },
        reloadWeb: () => {
          calls.push('reload');
          return true;
        },
        ...overrides,
      };
      return { calls, deps };
    };

    // iOS TestFlight HTTPS: system linking first, fallback to browser on error.
    {
      const { calls, deps } = createDeps('ios');
      expect(await executeAppUpdateOpen(makeAvailable('https://testflight.apple.com/join/abc'), deps)).toBe(true);
      expect(calls).toEqual(['system:https://testflight.apple.com/join/abc']);
    }
    {
      const calls: string[] = [];
      const { deps } = createDeps('ios', {
        openSystemUrl: async (url) => {
          calls.push(`system:${url}`);
          throw new Error('no universal link handler');
        },
        openInAppBrowser: async (url) => {
          calls.push(`browser:${url}`);
        },
      });
      expect(await executeAppUpdateOpen(makeAvailable('https://testflight.apple.com/join/abc'), deps)).toBe(true);
      expect(calls).toEqual([
        'system:https://testflight.apple.com/join/abc',
        'browser:https://testflight.apple.com/join/abc',
      ]);
    }

    // iOS App Store HTTPS: system linking first.
    {
      const { calls, deps } = createDeps('ios');
      expect(await executeAppUpdateOpen(makeAvailable('https://apps.apple.com/app/id123'), deps)).toBe(true);
      expect(calls).toEqual(['system:https://apps.apple.com/app/id123']);
    }

    // iOS bare itms-beta:// and beta.itunes.apple.com scheme: system only, never browser fallback.
    for (const schemeUrl of [
      'itms-beta://',
      'itms-beta://beta.itunes.apple.com/v1/app/123456',
    ]) {
      const calls: string[] = [];
      const { deps } = createDeps('ios', {
        openSystemUrl: async (url) => {
          calls.push(`system:${url}`);
          throw new Error('testflight missing');
        },
        openInAppBrowser: async (url) => {
          calls.push(`browser:${url}`);
        },
      });
      expect(await executeAppUpdateOpen(makeAvailable(schemeUrl), deps)).toBe(false);
      expect(calls).toEqual([`system:${schemeUrl}`]);
    }

    // iOS itms-beta://testflight.apple.com/join/abc: falls back to https://testflight.apple.com/join/abc.
    {
      const calls: string[] = [];
      const { deps } = createDeps('ios', {
        openSystemUrl: async (url) => {
          calls.push(`system:${url}`);
          throw new Error('scheme unavailable');
        },
        openInAppBrowser: async (url) => {
          calls.push(`browser:${url}`);
        },
      });
      expect(
        await executeAppUpdateOpen(makeAvailable('itms-beta://testflight.apple.com/join/abc'), deps),
      ).toBe(true);
      expect(calls).toEqual([
        'system:itms-beta://testflight.apple.com/join/abc',
        'browser:https://testflight.apple.com/join/abc',
      ]);
    }

    // iOS ordinary HTTPS: in-app browser first, fallback to system linking.
    {
      const calls: string[] = [];
      const { deps } = createDeps('ios', {
        openInAppBrowser: async (url) => {
          calls.push(`browser:${url}`);
          throw new Error('browser error');
        },
        openSystemUrl: async (url) => {
          calls.push(`system:${url}`);
        },
      });
      expect(await executeAppUpdateOpen(makeAvailable('https://app.omnimux.ai/release'), deps)).toBe(true);
      expect(calls).toEqual([
        'browser:https://app.omnimux.ai/release',
        'system:https://app.omnimux.ai/release',
      ]);
    }

    // Android and Web reject itms-beta:// without calling any opener.
    for (const platform of ['android', 'web'] as const) {
      const { calls, deps } = createDeps(platform);
      expect(await executeAppUpdateOpen(makeAvailable('itms-beta://'), deps)).toBe(false);
      expect(calls).toEqual([]);
    }

    expect(formatUpdateOpenErrorMessage('itms-beta://')).toBe(
      '无法打开 TestFlight，请确认已安装 TestFlight 后重试',
    );
    expect(formatUpdateOpenErrorMessage('https://testflight.apple.com/join/abc')).toBe(
      '无法打开更新页面，请稍后重试',
    );
    expect(formatUpdateOpenErrorMessage(null)).toBe('无法打开更新页面，请稍后重试');
  });

  it('rejects HTML, missing schemaVersion, and malformed platform entries in parseVersionManifest', () => {
    expect(parseVersionManifest(null)).toBeNull();
    expect(parseVersionManifest('<html></html>')).toBeNull();
    expect(parseVersionManifest({ version: '1.0.0' })).toBeNull();
    expect(parseVersionManifest({ schemaVersion: 2, version: '1.0.0' })).toBeNull();
    expect(parseVersionManifest({ schemaVersion: 1, version: 'bad' })).toBeNull();
    expect(
      parseVersionManifest({
        schemaVersion: 1,
        version: '1.0.0',
        ios: { version: 'bad-ver', buildNumber: '4' },
      }),
    ).toBeNull();

    const parsed = parseVersionManifest({
      schemaVersion: 1,
      version: '1.1.0',
      ios: {
        version: '1.1.0',
        buildNumber: '5',
        updateUrl: 'https://testflight.apple.com/join/example',
        notes: ['修复若干已知问题', '  '],
      },
      android: {
        version: '1.1.0',
        versionCode: 2,
        updateUrl: 'http://insecure.example.com/app.apk',
      },
      web: {
        version: '1.1.0',
        buildId: 'abc1234',
      },
      notes: ['全局更新说明'],
    });

    expect(parsed).toEqual({
      schemaVersion: 1,
      version: '1.1.0',
      ios: {
        version: '1.1.0',
        buildNumber: '5',
        webBuildId: null,
        updateUrl: 'https://testflight.apple.com/join/example',
        notes: ['修复若干已知问题'],
      },
      android: {
        version: '1.1.0',
        buildNumber: '2',
        webBuildId: null,
        updateUrl: null,
      },
      web: {
        version: '1.1.0',
        buildNumber: null,
        webBuildId: 'abc1234',
        updateUrl: null,
      },
      notes: ['全局更新说明'],
    });
  });

  it('evaluates updates across semver, iOS buildNumber, Android versionCode, and Web buildId', () => {
    const manifest = parseVersionManifest({
      schemaVersion: 1,
      version: '1.0.0',
      ios: {
        version: '1.0.0',
        buildNumber: '5',
        updateUrl: 'https://testflight.apple.com/join/starmiro',
      },
      android: {
        version: '1.1.0',
        versionCode: 2,
        updateUrl: null,
      },
      web: {
        version: '1.0.0',
        buildId: 'sha-new',
      },
      notes: ['优化稳定性'],
    })!;

    // Same semver + higher iOS buildNumber -> update available
    const iosBuildUpdate = evaluateAppUpdate(
      { platform: 'ios', version: '1.0.0', buildNumber: '4' },
      manifest,
      1000,
    );
    expect(iosBuildUpdate).toEqual({
      status: 'update_available',
      currentLabel: '1.0.0 (4)',
      latestLabel: '1.0.0 (5)',
      releaseKey: 'ios:1.0.0+5',
      isForced: false,
      updateUrl: 'https://testflight.apple.com/join/starmiro',
      notes: ['优化稳定性'],
      canReloadWeb: false,
      checkedAt: 1000,
    });

    // Same semver + equal or higher local build -> up to date
    expect(
      evaluateAppUpdate({ platform: 'ios', version: '1.0.0', buildNumber: '5' }, manifest, 1000),
    ).toEqual({
      status: 'up_to_date',
      currentLabel: '1.0.0 (5)',
      latestLabel: '1.0.0 (5)',
      checkedAt: 1000,
    });
    expect(
      evaluateAppUpdate({ platform: 'ios', version: '1.2.0', buildNumber: '1' }, manifest, 1000).status,
    ).toBe('up_to_date');

    // Higher Android semver without updateUrl -> update_available with store fallback
    expect(
      evaluateAppUpdate({ platform: 'android', version: '1.0.0', buildNumber: '1' }, manifest, 1000),
    ).toEqual({
      status: 'update_available',
      currentLabel: '1.0.0 (1)',
      latestLabel: '1.1.0 (2)',
      releaseKey: 'android:1.1.0+2',
      isForced: false,
      updateUrl: null,
      notes: ['优化稳定性'],
      canReloadWeb: false,
      checkedAt: 1000,
    });

    // Web buildId changed -> canReloadWeb: true
    expect(
      evaluateAppUpdate(
        { platform: 'web', version: '1.0.0', buildNumber: null, webBuildId: 'sha-old' },
        manifest,
        1000,
      ),
    ).toEqual({
      status: 'update_available',
      currentLabel: '1.0.0',
      latestLabel: '1.0.0',
      releaseKey: 'web:1.0.0+sha-new',
      isForced: false,
      updateUrl: null,
      notes: ['优化稳定性'],
      canReloadWeb: true,
      checkedAt: 1000,
    });

    // Web buildId matched -> up_to_date
    expect(
      evaluateAppUpdate(
        { platform: 'web', version: '1.0.0', buildNumber: null, webBuildId: 'sha-new' },
        manifest,
        1000,
      ).status,
    ).toBe('up_to_date');
  });

  it('formats version labels, cache-busted URLs, and update error messages cleanly', () => {
    expect(formatAppVersionLabel('1.0.0', '4', 'ios')).toBe('1.0.0 (4)');
    expect(formatAppVersionLabel('1.0.0', null, 'ios')).toBe('1.0.0');
    expect(formatAppVersionLabel('1.0.0', '4', 'web')).toBe('1.0.0');
    expect(formatAppVersionLabel('1.0.0', '4', 'ios')).not.toContain('·');

    expect(buildUpdateCheckRequestUrl('https://app.omnimux.ai/version.json', 1234.9)).toBe(
      'https://app.omnimux.ai/version.json?t=1234',
    );
    expect(buildUpdateCheckRequestUrl('https://app.omnimux.ai/version.json?channel=beta', 99)).toBe(
      'https://app.omnimux.ai/version.json?channel=beta&t=99',
    );

    expect(formatUpdateCheckErrorMessage(new RequestTimeoutError(10_000))).toBe(
      '检查更新超时，请检查网络后重试',
    );
    expect(formatUpdateCheckErrorMessage({ code: 'invalid_manifest' })).toBe(
      '暂时无法获取最新版本信息，请稍后重试',
    );
    expect(formatUpdateCheckErrorMessage({ code: 'http_error' })).toBe(
      '暂时无法获取最新版本信息，请稍后重试',
    );
    expect(formatUpdateCheckErrorMessage(new Error('Network request failed'))).toBe(
      '网络连接失败，请检查网络后重试',
    );
  });

  it('resolves update check URL and web build ID from env helpers', () => {
    delete process.env.EXPO_PUBLIC_UPDATE_CHECK_URL;
    delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
    delete process.env.EXPO_PUBLIC_WEB_BUILD_ID;

    expect(getUpdateCheckUrl('ios')).toBe('https://app.omnimux.ai/version.json');
    expect(getWebBuildId()).toBeNull();

    process.env.EXPO_PUBLIC_WEB_ORIGIN = 'https://custom.omnimux.ai/';
    expect(getUpdateCheckUrl('ios')).toBe('https://custom.omnimux.ai/version.json');

    process.env.EXPO_PUBLIC_UPDATE_CHECK_URL = '  http://127.0.0.1:4321/version.json  ';
    expect(getUpdateCheckUrl('ios')).toBe('http://127.0.0.1:4321/version.json');

    process.env.EXPO_PUBLIC_WEB_BUILD_ID = '  commit-123  ';
    expect(getWebBuildId()).toBe('commit-123');
  });

  it('keeps public/version.json synced with app.config.ts and public/_headers configured', async () => {
    const [appConfigSrc, versionJsonText, globalVersionJsonText, headersText, updateServiceSrc, updateStoreSrc] =
      await Promise.all([
        readRepoFile('app.config.ts'),
        readRepoFile('public/version.json'),
        readRepoFile('public/version-global.json'),
        readRepoFile('public/_headers'),
        readRepoFile('src/services/app-update-service.ts'),
        readRepoFile('src/stores/app-update-store.ts'),
      ]);

    const versionMatch =
      /version:\s*'([^']+)'/.exec(appConfigSrc) ??
      /APP_VERSION\s*=\s*'([^']+)'/.exec(appConfigSrc);
    const buildMatch =
      /buildNumber:\s*'([^']+)'/.exec(appConfigSrc) ??
      /CN_IOS_BUILD_NUMBER\s*=\s*'([^']+)'/.exec(appConfigSrc);
    const globalBuildMatch = /GLOBAL_IOS_BUILD_NUMBER\s*=\s*'([^']+)'/.exec(appConfigSrc);
    expect(versionMatch).not.toBeNull();
    expect(buildMatch).not.toBeNull();
    expect(globalBuildMatch).not.toBeNull();
    expect(appConfigSrc).toMatch(/cnQuerySchemes\s*=\s*\[[^\]]*'itms-beta'[^\]]*\]/);
    expect(appConfigSrc).toMatch(/globalQuerySchemes\s*=\s*\[[^\]]*'itms-beta'[^\]]*\]/);
    expect(appConfigSrc).toMatch(/globalQuerySchemes\s*=\s*\[(?![^\]]*'weixin')[^\]]*\]/);
    expect(updateServiceSrc).toContain('executeAppUpdateOpen');
    expect(updateStoreSrc).toContain('formatUpdateOpenErrorMessage');

    const parsed = parseVersionManifest(JSON.parse(versionJsonText));
    expect(parsed).not.toBeNull();
    expect(parsed!.version).toBe(versionMatch![1]);
    expect(parsed!.ios?.version).toBe(versionMatch![1]);
    expect(parsed!.ios?.buildNumber).toBe(buildMatch![1]);
    expect(parsed!.ios?.updateUrl).toBeNull();

    const parsedGlobal = parseVersionManifest(JSON.parse(globalVersionJsonText));
    expect(parsedGlobal).not.toBeNull();
    expect(parsedGlobal!.version).toBe(versionMatch![1]);
    expect(parsedGlobal!.ios?.version).toBe(versionMatch![1]);
    expect(parsedGlobal!.ios?.buildNumber).toBe(globalBuildMatch![1]);
    expect(parsedGlobal!.ios?.updateUrl).toBeNull();

    expect(headersText).toContain('/version.json');
    expect(headersText).toContain('no-store');
    expect(headersText).toContain('Access-Control-Allow-Origin: *');
  });

  it('validates and evaluates force-update bounds across semver, build numbers, and force flags', () => {
    expect(
      parseVersionManifest({
        schemaVersion: 1,
        version: '1.1.0',
        minVersion: 'not-semver',
      }),
    ).toBeNull();
    expect(
      parseVersionManifest({
        schemaVersion: 1,
        version: '1.1.0',
        force: 'yes',
      }),
    ).toBeNull();
    expect(
      parseVersionManifest({
        schemaVersion: 1,
        version: '1.1.0',
        ios: { version: '1.1.0', buildNumber: '25', minBuildNumber: '0' },
      }),
    ).toBeNull();
    expect(
      parseVersionManifest({
        schemaVersion: 1,
        version: '1.1.0',
        android: { version: '1.1.0', versionCode: 10, minVersionCode: -1 },
      }),
    ).toBeNull();

    const minBuildManifest = parseVersionManifest({
      schemaVersion: 1,
      version: '1.0.0',
      ios: {
        version: '1.0.0',
        buildNumber: '22',
        minBuildNumber: '20',
        updateUrl: 'https://testflight.apple.com/join/starmiro',
      },
      android: {
        version: '1.2.0',
        versionCode: 12,
        minVersion: '1.1.0',
        minVersionCode: 10,
      },
      web: {
        version: '1.2.0',
        buildId: 'sha-120',
        minVersion: '1.1.0',
      },
      notes: ['强制兼容升级'],
    })!;

    // Below minBuildNumber -> forced
    const forcedIos = evaluateAppUpdate(
      { platform: 'ios', version: '1.0.0', buildNumber: '19' },
      minBuildManifest,
      2000,
    );
    expect(forcedIos.status).toBe('update_available');
    if (forcedIos.status === 'update_available') {
      expect(forcedIos.isForced).toBe(true);
      expect(forcedIos.releaseKey).toBe('ios:1.0.0+22');
    }

    // Equal to minBuildNumber but below latest -> optional update
    const optionalIos = evaluateAppUpdate(
      { platform: 'ios', version: '1.0.0', buildNumber: '20' },
      minBuildManifest,
      2000,
    );
    expect(optionalIos.status).toBe('update_available');
    if (optionalIos.status === 'update_available') {
      expect(optionalIos.isForced).toBe(false);
    }

    // Already on latest build -> up_to_date even when minBuildNumber exists
    expect(
      evaluateAppUpdate(
        { platform: 'ios', version: '1.0.0', buildNumber: '22' },
        minBuildManifest,
        2000,
      ).status,
    ).toBe('up_to_date');

    // Android below minVersionCode at minVersion -> forced; at minVersionCode -> optional
    const forcedAndroid = evaluateAppUpdate(
      { platform: 'android', version: '1.1.0', buildNumber: '9' },
      minBuildManifest,
      2000,
    );
    expect(forcedAndroid.status === 'update_available' && forcedAndroid.isForced).toBe(true);
    const optionalAndroid = evaluateAppUpdate(
      { platform: 'android', version: '1.1.0', buildNumber: '10' },
      minBuildManifest,
      2000,
    );
    expect(optionalAndroid.status === 'update_available' && optionalAndroid.isForced).toBe(false);

    // Web below minVersion -> forced
    const forcedWeb = evaluateAppUpdate(
      { platform: 'web', version: '1.0.5', buildNumber: null, webBuildId: 'old' },
      minBuildManifest,
      2000,
    );
    expect(forcedWeb.status === 'update_available' && forcedWeb.isForced).toBe(true);

    // Top-level force flag makes update forced when update exists, but never when already up_to_date
    const flagManifest = parseVersionManifest({
      schemaVersion: 1,
      version: '1.0.0',
      force: true,
      ios: { version: '1.0.0', buildNumber: '20' },
      notes: [],
    })!;
    const flagForced = evaluateAppUpdate(
      { platform: 'ios', version: '1.0.0', buildNumber: '19' },
      flagManifest,
      3000,
    );
    expect(flagForced.status === 'update_available' && flagForced.isForced).toBe(true);
    expect(
      evaluateAppUpdate({ platform: 'ios', version: '1.0.0', buildNumber: '20' }, flagManifest, 3000)
        .status,
    ).toBe('up_to_date');
  });

  it('handles release keys, cooldown throttling, prompt suppression, badges, and stored prefs', () => {
    expect(formatAppReleaseKey('ios', 'v1.0.0', '20')).toBe('ios:1.0.0+20');
    expect(formatAppReleaseKey('android', '1.2.0', '8')).toBe('android:1.2.0+8');
    expect(formatAppReleaseKey('web', '1.0.0', null, 'sha-abc')).toBe('web:1.0.0+sha-abc');
    expect(formatAppReleaseKey('web', '1.0.0', null, null)).toBe('web:1.0.0');

    expect(parseStoredAppUpdatePrefs(null)).toEqual({ dismissedReleaseKey: null });
    expect(parseStoredAppUpdatePrefs('bad-json')).toEqual({ dismissedReleaseKey: null });
    expect(parseStoredAppUpdatePrefs(JSON.stringify({ dismissedReleaseKey: '   ' }))).toEqual({
      dismissedReleaseKey: null,
    });
    expect(
      parseStoredAppUpdatePrefs(JSON.stringify({ dismissedReleaseKey: ' ios:1.0.0+20 ' })),
    ).toEqual({
      dismissedReleaseKey: 'ios:1.0.0+20',
    });

    expect(
      shouldRunAutoUpdateCheck({ isChecking: true, lastAttemptAt: null, now: 10_000, force: true }),
    ).toBe(false);
    expect(
      shouldRunAutoUpdateCheck({ isChecking: false, lastAttemptAt: null, now: 10_000 }),
    ).toBe(true);
    expect(
      shouldRunAutoUpdateCheck({
        isChecking: false,
        lastAttemptAt: 1_000,
        now: 1_000 + AUTO_UPDATE_CHECK_COOLDOWN_MS - 1,
      }),
    ).toBe(false);
    expect(
      shouldRunAutoUpdateCheck({
        isChecking: false,
        lastAttemptAt: 1_000,
        now: 1_000 + AUTO_UPDATE_CHECK_COOLDOWN_MS,
      }),
    ).toBe(true);
    expect(
      shouldRunAutoUpdateCheck({
        isChecking: false,
        lastAttemptAt: 1_000,
        now: 2_000,
        force: true,
      }),
    ).toBe(true);

    const optionalEval: Extract<
      ReturnType<typeof evaluateAppUpdate>,
      { status: 'update_available' }
    > = {
      status: 'update_available',
      currentLabel: '1.0.0 (19)',
      latestLabel: '1.0.0 (20)',
      releaseKey: 'ios:1.0.0+20',
      isForced: false,
      updateUrl: 'https://testflight.apple.com/join/example',
      notes: ['优化稳定性'],
      canReloadWeb: false,
      checkedAt: 1000,
    };
    const forcedEval = { ...optionalEval, isForced: true };
    const upToDateEval: Extract<
      ReturnType<typeof evaluateAppUpdate>,
      { status: 'up_to_date' }
    > = {
      status: 'up_to_date',
      currentLabel: '1.0.0 (20)',
      latestLabel: '1.0.0 (20)',
      checkedAt: 1000,
    };

    expect(
      shouldPresentAutoUpdatePrompt({
        evaluation: optionalEval,
        dismissedReleaseKey: null,
        snoozedReleaseKey: null,
        isBlockingModalOpen: false,
      }),
    ).toBe(true);
    expect(
      shouldPresentAutoUpdatePrompt({
        evaluation: optionalEval,
        dismissedReleaseKey: 'ios:1.0.0+20',
        snoozedReleaseKey: null,
        isBlockingModalOpen: false,
      }),
    ).toBe(false);
    expect(
      shouldPresentAutoUpdatePrompt({
        evaluation: optionalEval,
        dismissedReleaseKey: null,
        snoozedReleaseKey: 'ios:1.0.0+20',
        isBlockingModalOpen: false,
      }),
    ).toBe(false);
    expect(
      shouldPresentAutoUpdatePrompt({
        evaluation: optionalEval,
        dismissedReleaseKey: null,
        snoozedReleaseKey: null,
        isBlockingModalOpen: true,
      }),
    ).toBe(false);
    expect(
      shouldPresentAutoUpdatePrompt({
        evaluation: forcedEval,
        dismissedReleaseKey: 'ios:1.0.0+20',
        snoozedReleaseKey: 'ios:1.0.0+20',
        isBlockingModalOpen: true,
      }),
    ).toBe(true);

    expect(shouldShowHomeUpdateBadge(optionalEval, null)).toBe(true);
    expect(shouldShowHomeUpdateBadge(optionalEval, 'ios:1.0.0+20')).toBe(false);
    expect(shouldShowHomeUpdateBadge(forcedEval, 'ios:1.0.0+20')).toBe(true);
    expect(shouldShowHomeUpdateBadge(upToDateEval, null)).toBe(false);

    expect(hasAvailableAppUpdate(optionalEval)).toBe(true);
    expect(hasAvailableAppUpdate(upToDateEval)).toBe(false);
    expect(hasAvailableAppUpdate(null)).toBe(false);
  });

  it('wires /about route, Me screen entry, global auto-update modal, and design & copy contracts', async () => {
    const [layoutSrc, meSrc, aboutSrc, indexSrc, modalSrc, sheetSrc] = await Promise.all([
      readRepoFile('app/_layout.tsx'),
      readRepoFile('app/me.tsx'),
      readRepoFile('app/about.tsx'),
      readRepoFile('app/index.tsx'),
      readRepoFile('src/components/ui/AppUpdateModal.tsx'),
      readRepoFile('src/components/ui/BottomSheetModal.tsx'),
    ]);

    expect(layoutSrc).toContain('<Stack.Screen name="about" />');
    expect(layoutSrc).toContain('<GlobalAppUpdateModal />');
    expect(layoutSrc).toContain("checkForUpdate({ source: 'auto' })");

    expect(meSrc).toContain("router.push('/about')");
    expect(meSrc).toContain("t('me.about')");
    expect(ZH_CN_MESSAGES['me.about']).toBe('关于');
    expect(EN_MESSAGES['me.about']).toBeTruthy();
    expect(EN_MESSAGES['me.about']).not.toMatch(/[\u4e00-\u9fff·✦]/);
    expect(meSrc).toContain('hasAvailableAppUpdate');

    expect(indexSrc).toContain('shouldShowHomeUpdateBadge');
    expect(indexSrc).toContain("t('home.meHasUpdateA11y')");
    expect(ZH_CN_MESSAGES['home.meHasUpdateA11y']).toBe('我的，有新版本');
    expect(EN_MESSAGES['home.meHasUpdateA11y']).toBeTruthy();
    expect(EN_MESSAGES['home.meHasUpdateA11y']).not.toMatch(/[\u4e00-\u9fff·✦]/);

    expect(sheetSrc).toContain('dismissible');
    expect(sheetSrc).toContain('overlayZIndex');

    for (const [key, expectedZh] of [
      ['update.availableTitle', '发现新版本'],
      ['update.forceTitle', '需要升级版本'],
      ['update.skipVersion', '忽略此版本'],
      ['update.remindLater', '稍后提醒'],
      ['update.updateNow', '立即更新'],
      ['about.reloadWeb', '刷新获取新版'],
      ['update.recheck', '重新检查'],
    ] as const) {
      expect(modalSrc).toContain(`t('${key}')`);
      expect(ZH_CN_MESSAGES[key]).toBe(expectedZh);
      expect(EN_MESSAGES[key]).toBeTruthy();
      expect(EN_MESSAGES[key]).not.toMatch(/[\u4e00-\u9fff·✦]/);
    }
    expect(modalSrc).toContain('tabular-nums');
    expect(modalSrc).not.toContain('·');
    expect(modalSrc).not.toContain('✦');
    expect(modalSrc).not.toContain('OmniMux');

    expect(aboutSrc).toContain('APP_ABOUT_COPY');
    expect(aboutSrc).toContain('TOUCH_TARGET_MIN');
    expect(aboutSrc).toContain('tabular-nums');
    expect(aboutSrc).toContain("t('about.currentVersion')");
    expect(aboutSrc).toContain("t('about.checkUpdate')");
    expect(ZH_CN_MESSAGES['about.currentVersion']).toBe('当前版本');
    expect(ZH_CN_MESSAGES['about.checkUpdate']).toBe('检查更新');
    expect(EN_MESSAGES['about.currentVersion']).toBeTruthy();
    expect(EN_MESSAGES['about.checkUpdate']).toBeTruthy();
    expect(aboutSrc).toContain("updateState.status === 'checking'");
    expect(aboutSrc).toContain("updateState.status === 'up_to_date'");
    expect(aboutSrc).toContain("updateState.status === 'update_available'");
    expect(aboutSrc).toContain("updateState.status === 'error'");
    expect(aboutSrc).not.toContain('·');
    expect(aboutSrc).not.toContain('✦');
    expect(APP_ABOUT_COPY.description).not.toContain('·');
    expect(APP_ABOUT_COPY.description).not.toContain('OmniMux');
    expect(APP_ABOUT_COPY.forceUpdateHint).not.toContain('·');
  });

  it('restricts global native update URLs to official store hosts while keeping CN behavior', () => {
    expect(
      normalizeSafeUpdateUrl('https://apps.apple.com/app/id1234567890', 'ios', 'global'),
    ).toBe('https://apps.apple.com/app/id1234567890');
    expect(
      normalizeSafeUpdateUrl('https://testflight.apple.com/join/abc123', 'ios', 'global'),
    ).toBe('https://testflight.apple.com/join/abc123');
    expect(
      normalizeSafeUpdateUrl('https://evil.example.com/app.ipa', 'ios', 'global'),
    ).toBeNull();
    expect(
      normalizeSafeUpdateUrl('https://example.com/download', 'ios', 'cn'),
    ).toBe('https://example.com/download');
  });

  it('exposes clickable CN MIIT APP ICP filing metadata strictly for CN edition', () => {
    expect(getEditionIcpFiling('cn')).toEqual({
      number: '蜀ICP备2026084965号-2A',
      url: 'https://beian.miit.gov.cn/',
    });
    expect(getEditionIcpFiling('global')).toBeNull();
    expect(CN_APP_ICP_FILING.url.startsWith('https://')).toBe(true);
    expect(CN_APP_ICP_FILING.number).not.toContain('·');
    expect(ZH_CN_MESSAGES['about.icpFiling']).toBe('APP 备案号');
    expect(ZH_CN_MESSAGES['about.icpFilingA11y']).toContain('{{number}}');
    expect(EN_MESSAGES['about.icpFiling']).toBe('ICP Filing');
    expect(EN_MESSAGES['about.icpFilingA11y']).toContain('{{number}}');
  });
});
