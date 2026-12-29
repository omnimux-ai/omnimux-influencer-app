import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  applyManifestUpdateUrls,
  normalizeDeployUpdateUrl,
} from './inject-manifest-update-urls.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const WORKTREE_ROOT = resolve(SCRIPT_DIR, '..', '..');
const SCRIPT_PATH = join(SCRIPT_DIR, 'inject-manifest-update-urls.mjs');

test('normalizeDeployUpdateUrl accepts valid CN URLs and rejects cross-edition or unsafe URLs', () => {
  assert.equal(normalizeDeployUpdateUrl('', 'ios', 'cn'), null);
  assert.equal(normalizeDeployUpdateUrl('   ', 'android', 'cn'), null);

  assert.equal(
    normalizeDeployUpdateUrl('https://testflight.apple.com/join/example', 'ios', 'cn'),
    'https://testflight.apple.com/join/example',
  );
  assert.equal(
    normalizeDeployUpdateUrl('https://apps.apple.com/app/id123', 'ios', 'cn'),
    'https://apps.apple.com/app/id123',
  );
  assert.equal(
    normalizeDeployUpdateUrl('https://downloads.example.cn/app', 'ios', 'cn'),
    'https://downloads.example.cn/app',
  );
  assert.equal(normalizeDeployUpdateUrl('itms-beta://', 'ios', 'cn'), 'itms-beta://');
  assert.equal(
    normalizeDeployUpdateUrl('ITMS-BETA://Beta.Itunes.Apple.COM/v1/app/123', 'ios', 'cn'),
    'itms-beta://beta.itunes.apple.com/v1/app/123',
  );
  assert.equal(
    normalizeDeployUpdateUrl('itms-beta://testflight.apple.com/join/abc', 'ios', 'cn'),
    'itms-beta://testflight.apple.com/join/abc',
  );

  // Reject cross-edition Global landing host in CN.
  assert.equal(
    normalizeDeployUpdateUrl('https://starmiro.omnimux.ai/download', 'ios', 'cn'),
    undefined,
  );
  assert.equal(
    normalizeDeployUpdateUrl('https://sub.starmiro.omnimux.ai/app.apk', 'android', 'cn'),
    undefined,
  );
});

test('normalizeDeployUpdateUrl enforces strict store allowlists for Global edition', () => {
  assert.equal(
    normalizeDeployUpdateUrl('https://testflight.apple.com/join/example', 'ios', 'global'),
    'https://testflight.apple.com/join/example',
  );
  assert.equal(
    normalizeDeployUpdateUrl('https://apps.apple.com/app/id123', 'ios', 'global'),
    'https://apps.apple.com/app/id123',
  );
  assert.equal(
    normalizeDeployUpdateUrl('https://beta.itunes.apple.com/v1/app/123', 'ios', 'global'),
    'https://beta.itunes.apple.com/v1/app/123',
  );
  assert.equal(
    normalizeDeployUpdateUrl('https://itunes.apple.com/app/id123', 'ios', 'global'),
    'https://itunes.apple.com/app/id123',
  );
  assert.equal(normalizeDeployUpdateUrl('itms-beta://', 'ios', 'global'), 'itms-beta://');
  assert.equal(
    normalizeDeployUpdateUrl('itms-beta://testflight.apple.com/join/example', 'ios', 'global'),
    'itms-beta://testflight.apple.com/join/example',
  );

  // Reject non-Apple HTTPS and CN hosts in Global iOS.
  assert.equal(normalizeDeployUpdateUrl('https://example.com/download', 'ios', 'global'), undefined);
  assert.equal(
    normalizeDeployUpdateUrl('https://shuangziyun.cn/download', 'ios', 'global'),
    undefined,
  );

  // Global Android allows only play.google.com HTTPS.
  assert.equal(
    normalizeDeployUpdateUrl(
      'https://play.google.com/store/apps/details?id=com.starmiro.app',
      'android',
      'global',
    ),
    'https://play.google.com/store/apps/details?id=com.starmiro.app',
  );
  assert.equal(
    normalizeDeployUpdateUrl('https://example.com/app.apk', 'android', 'global'),
    undefined,
  );
  assert.equal(normalizeDeployUpdateUrl('itms-beta://', 'android', 'global'), undefined);
});

test('normalizeDeployUpdateUrl rejects unsafe schemes, ports, and embedded credentials on both editions', () => {
  for (const edition of ['cn', 'global']) {
    for (const platform of ['ios', 'android']) {
      assert.equal(
        normalizeDeployUpdateUrl('http://testflight.apple.com/join/abc', platform, edition),
        undefined,
      );
      assert.equal(
        normalizeDeployUpdateUrl('https://user:pass@testflight.apple.com/join/abc', platform, edition),
        undefined,
      );
      assert.equal(
        normalizeDeployUpdateUrl('javascript:alert(1)', platform, edition),
        undefined,
      );
      assert.equal(
        normalizeDeployUpdateUrl('itms-beta://evil.example.com/x', platform, edition),
        undefined,
      );
      assert.equal(
        normalizeDeployUpdateUrl('itms-beta://testflight.apple.com:443/join/abc', platform, edition),
        undefined,
      );
    }
    assert.equal(normalizeDeployUpdateUrl('itms-beta://', 'android', edition), undefined);
  }
  assert.equal(normalizeDeployUpdateUrl('https://apps.apple.com/app/id123', 'web', 'cn'), undefined);
  assert.equal(
    normalizeDeployUpdateUrl('https://apps.apple.com/app/id123', 'ios', 'unknown'),
    undefined,
  );
});

test('applyManifestUpdateUrls preserves fields when unset and injects validated values without mutating input', () => {
  const base = {
    schemaVersion: 1,
    version: '1.0.0',
    ios: { version: '1.0.0', buildNumber: '50', updateUrl: null },
    android: { version: '1.0.0', versionCode: 1, updateUrl: null },
    web: { version: '1.0.0' },
    notes: ['Sample release note'],
  };
  const now = new Date('2026-12-29T12:00:00.000Z');

  const unchanged = applyManifestUpdateUrls({
    manifest: base,
    edition: 'global',
    webBuildId: 'abc123',
    now,
  });
  assert.equal(unchanged.ok, true);
  assert.equal(unchanged.manifest.ios.updateUrl, null);
  assert.equal(unchanged.manifest.android.updateUrl, null);
  assert.equal(unchanged.manifest.web.buildId, 'abc123');
  assert.equal(unchanged.manifest.updatedAt, '2026-12-29T12:00:00.000Z');
  assert.deepEqual(unchanged.manifest.notes, ['Sample release note']);
  assert.equal(base.web.buildId, undefined);

  const injected = applyManifestUpdateUrls({
    manifest: base,
    edition: 'cn',
    iosUrlRaw: 'https://testflight.apple.com/join/example',
    androidUrlRaw: 'https://downloads.example.cn/app.apk',
    now,
  });
  assert.equal(injected.ok, true);
  assert.equal(injected.iosInjected, true);
  assert.equal(injected.androidInjected, true);
  assert.equal(injected.manifest.ios.buildNumber, '50');
  assert.equal(injected.manifest.ios.updateUrl, 'https://testflight.apple.com/join/example');
  assert.equal(injected.manifest.android.updateUrl, 'https://downloads.example.cn/app.apk');
  assert.equal(base.ios.updateUrl, null);
});

test('CLI injects valid URLs and leaves file unmodified on invalid URL or bad schema', () => {
  const dir = mkdtempSync(join(tmpdir(), 'starmiro-inject-manifest-'));
  try {
    const manifestPath = join(dir, 'version.json');
    const original = `${JSON.stringify(
      {
        schemaVersion: 1,
        version: '1.0.0',
        ios: { version: '1.0.0', buildNumber: '5', updateUrl: null },
        android: { version: '1.0.0', versionCode: 1, updateUrl: null },
        web: { version: '1.0.0' },
        notes: ['Note'],
      },
      null,
      2,
    )}\n`;
    writeFileSync(manifestPath, original, 'utf8');

    // Invalid Global iOS URL fails closed without modifying file.
    const badRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--manifest', manifestPath, '--edition', 'global'],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          DEPLOY_IOS_UPDATE_URL: 'https://example.com/not-apple',
          DEPLOY_ANDROID_UPDATE_URL: '',
        },
      },
    );
    assert.notEqual(badRes.status, 0);
    assert.match(badRes.stderr, /invalid-ios-update-url/);
    assert.equal(readFileSync(manifestPath, 'utf8'), original);

    // Valid Global iOS URL updates manifest while preserving metadata.
    const okRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--manifest', manifestPath, '--edition', 'global'],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          DEPLOY_IOS_UPDATE_URL: 'https://testflight.apple.com/join/example',
          DEPLOY_ANDROID_UPDATE_URL: '',
        },
      },
    );
    assert.equal(okRes.status, 0, okRes.stderr);
    const updated = JSON.parse(readFileSync(manifestPath, 'utf8'));
    assert.equal(updated.ios.updateUrl, 'https://testflight.apple.com/join/example');
    assert.equal(updated.ios.buildNumber, '5');
    assert.equal(updated.android.updateUrl, null);
    assert.deepEqual(updated.notes, ['Note']);
    assert.equal(typeof updated.updatedAt, 'string');

    // Bad schemaVersion fails closed without modifying file.
    const badSchemaPath = join(dir, 'bad.json');
    const badSchemaText = JSON.stringify({ schemaVersion: 2, version: '1.0.0' });
    writeFileSync(badSchemaPath, badSchemaText, 'utf8');
    const badSchemaRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--manifest', badSchemaPath, '--edition', 'cn'],
      { encoding: 'utf8' },
    );
    assert.notEqual(badSchemaRes.status, 0);
    assert.match(badSchemaRes.stderr, /invalid-manifest-schema/);
    assert.equal(readFileSync(badSchemaPath, 'utf8'), badSchemaText);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deploy workflows wire shared updateUrl injection script for both editions', () => {
  const h5Workflow = readFileSync(join(WORKTREE_ROOT, '.github', 'workflows', 'deploy-h5.yml'), 'utf8');
  assert.match(h5Workflow, /vars\.IOS_UPDATE_URL/);
  assert.match(h5Workflow, /vars\.ANDROID_UPDATE_URL/);
  assert.match(h5Workflow, /node scripts\/ops\/inject-manifest-update-urls\.mjs/);
  assert.match(h5Workflow, /--edition cn/);

  const landingWorkflow = readFileSync(
    join(WORKTREE_ROOT, '.github', 'workflows', 'deploy-landing.yml'),
    'utf8',
  );
  assert.match(landingWorkflow, /vars\.GLOBAL_IOS_UPDATE_URL/);
  assert.match(landingWorkflow, /vars\.GLOBAL_ANDROID_UPDATE_URL/);
  assert.match(landingWorkflow, /node scripts\/ops\/inject-manifest-update-urls\.mjs/);
  assert.match(landingWorkflow, /--edition global/);
});
