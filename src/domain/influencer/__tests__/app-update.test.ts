import { afterEach, describe, expect, it } from 'bun:test';
import { getUpdateCheckUrl, getWebBuildId } from '../../../config/env';
import {
  APP_ABOUT_COPY,
  AUTO_UPDATE_CHECK_COOLDOWN_MS,
  buildUpdateCheckRequestUrl,
  compareSemver,
  evaluateAppUpdate,
  formatAppReleaseKey,
  formatAppVersionLabel,
  formatUpdateCheckErrorMessage,
  hasAvailableAppUpdate,
  normalizeSafeUpdateUrl,
  parsePositiveBuildNumber,
  parseSemver,
  parseStoredAppUpdatePrefs,
  parseVersionManifest,
  shouldPresentAutoUpdatePrompt,
  shouldRunAutoUpdateCheck,
  shouldShowHomeUpdateBadge,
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

  it('accepts only explicit https:// update URLs', () => {
    expect(normalizeSafeUpdateUrl('https://apps.apple.com/app/id123')).toBe(
      'https://apps.apple.com/app/id123',
    );
    expect(normalizeSafeUpdateUrl('  https://testflight.apple.com/join/abc  ')).toBe(
      'https://testflight.apple.com/join/abc',
    );
    expect(normalizeSafeUpdateUrl('http://example.com/update')).toBeNull();
    expect(normalizeSafeUpdateUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeSafeUpdateUrl('not-a-url')).toBeNull();
    expect(normalizeSafeUpdateUrl(null)).toBeNull();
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
    const [appConfigSrc, versionJsonText, headersText] = await Promise.all([
      readRepoFile('app.config.ts'),
      readRepoFile('public/version.json'),
      readRepoFile('public/_headers'),
    ]);

    const versionMatch = /version:\s*'([^']+)'/.exec(appConfigSrc);
    const buildMatch = /buildNumber:\s*'([^']+)'/.exec(appConfigSrc);
    expect(versionMatch).not.toBeNull();
    expect(buildMatch).not.toBeNull();

    const parsed = parseVersionManifest(JSON.parse(versionJsonText));
    expect(parsed).not.toBeNull();
    expect(parsed!.version).toBe(versionMatch![1]);
    expect(parsed!.ios?.version).toBe(versionMatch![1]);
    expect(parsed!.ios?.buildNumber).toBe(buildMatch![1]);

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
    expect(meSrc).toContain('关于');
    expect(meSrc).toContain('hasAvailableAppUpdate');

    expect(indexSrc).toContain('shouldShowHomeUpdateBadge');
    expect(indexSrc).toContain('我的，有新版本');

    expect(sheetSrc).toContain('dismissible');
    expect(sheetSrc).toContain('overlayZIndex');

    expect(modalSrc).toContain('发现新版本');
    expect(modalSrc).toContain('需要升级版本');
    expect(modalSrc).toContain('忽略此版本');
    expect(modalSrc).toContain('稍后提醒');
    expect(modalSrc).toContain('立即更新');
    expect(modalSrc).toContain('刷新获取新版');
    expect(modalSrc).toContain('重新检查');
    expect(modalSrc).toContain('tabular-nums');
    expect(modalSrc).not.toContain('·');
    expect(modalSrc).not.toContain('✦');
    expect(modalSrc).not.toContain('OmniMux');

    expect(aboutSrc).toContain('APP_ABOUT_COPY');
    expect(aboutSrc).toContain('TOUCH_TARGET_MIN');
    expect(aboutSrc).toContain('tabular-nums');
    expect(aboutSrc).toContain('当前版本');
    expect(aboutSrc).toContain('检查更新');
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
});
