import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { formatDiagnostic, formatDiagnostics } from './diagnostics.mjs';
import { checkVersionSync, checkWebExportDist } from './verify-export.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKTREE_ROOT = resolve(HERE, '..', '..');
const VERIFY_CLI = resolve(HERE, 'verify-export.mjs');

function makeVersionRepo({
  pkgVersion = '1.0.0',
  appVersion = '1.0.0',
  iosBuildNumber = '5',
  manifestVersion = '1.0.0',
  manifestIosVersion = '1.0.0',
  manifestIosBuild = '5',
  manifestAndroidVersion = '1.0.0',
  manifestWebVersion = '1.0.0',
  schemaVersion = 1,
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'starmiro-ver-test-'));
  mkdirSync(join(dir, 'public'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'test-app', version: pkgVersion }, null, 2));
  writeFileSync(
    join(dir, 'app.config.ts'),
    `const config = {\n  version: '${appVersion}',\n  ios: {\n    buildNumber: '${iosBuildNumber}',\n  },\n};\nexport default config;\n`,
  );
  writeFileSync(
    join(dir, 'public', 'version.json'),
    JSON.stringify(
      {
        schemaVersion,
        version: manifestVersion,
        ios: { version: manifestIosVersion, buildNumber: manifestIosBuild },
        android: { version: manifestAndroidVersion, versionCode: 1 },
        web: { version: manifestWebVersion },
      },
      null,
      2,
    ),
  );
  return dir;
}

function makeCleanWebDist({
  version = '1.0.0',
  chunkContent = 'console.log("ok");',
  headersText = '/version.json\n  Cache-Control: no-store\n',
  htmlText = '<!doctype html><html><body><script src="/_expo/static/js/web/entry-abc.js"></script></body></html>',
  writeIndex = true,
  writeRedirects = true,
  writeVersion = true,
  writeHeaders = true,
  writeChunk = true,
} = {}) {
  const distDir = mkdtempSync(join(tmpdir(), 'starmiro-dist-test-'));
  mkdirSync(join(distDir, '_expo', 'static', 'js', 'web'), { recursive: true });
  if (writeIndex) writeFileSync(join(distDir, 'index.html'), htmlText);
  if (writeRedirects) writeFileSync(join(distDir, '_redirects'), '/* /index.html 200\n');
  if (writeVersion) {
    writeFileSync(
      join(distDir, 'version.json'),
      JSON.stringify({ schemaVersion: 1, version, web: { version } }, null, 2),
    );
  }
  if (writeHeaders) writeFileSync(join(distDir, '_headers'), headersText);
  if (writeChunk) writeFileSync(join(distDir, '_expo', 'static', 'js', 'web', 'entry-abc.js'), chunkContent);
  return distDir;
}

test('formatDiagnostic and formatDiagnostics render self-healing error blocks', () => {
  const single = formatDiagnostic({
    scope: 'verify-export',
    rule: 'sample-rule',
    target: 'dist/version.json',
    observed: '1.0.0',
    constraint: 'must be 1.0.1',
    fix: 'Update version.json',
  });
  assert.equal(
    single,
    [
      '[verify-export] FAIL sample-rule: dist/version.json',
      '  observed:   1.0.0',
      '  constraint: must be 1.0.1',
      '  fix:        Update version.json',
    ].join('\n'),
  );

  const multi = formatDiagnostics('repo-hygiene', [
    { rule: 'r1', path: 'a.txt', observed: 'x', constraint: 'y', fix: 'z' },
    { rule: 'r2', target: 'b.txt', observed: 'x2', constraint: 'y2', fix: 'z2' },
  ]);
  assert.match(multi, /\[repo-hygiene\] FAIL r1: a\.txt/);
  assert.match(multi, /\[repo-hygiene\] FAIL r2: b\.txt/);
});

test('checkVersionSync passes on current worktree and flags cross-file mismatches', () => {
  const real = checkVersionSync(WORKTREE_ROOT);
  assert.equal(real.ok, true, JSON.stringify(real.problems));

  const clean = makeVersionRepo();
  try {
    assert.equal(checkVersionSync(clean).ok, true);
  } finally {
    rmSync(clean, { recursive: true, force: true });
  }

  const mismatched = makeVersionRepo({
    pkgVersion: '1.0.1',
    manifestVersion: '1.0.2',
    manifestIosVersion: '1.0.3',
    manifestIosBuild: '99',
    manifestAndroidVersion: '1.0.4',
    manifestWebVersion: '1.0.5',
    schemaVersion: 2,
  });
  try {
    const res = checkVersionSync(mismatched);
    assert.equal(res.ok, false);
    const rules = new Set(res.problems.map((p) => p.rule));
    assert.ok(rules.has('version-mismatch-package'));
    assert.ok(rules.has('manifest-invalid-schema'));
    assert.ok(rules.has('version-mismatch-manifest'));
    assert.ok(rules.has('version-mismatch-manifest-ios'));
    assert.ok(rules.has('buildnumber-mismatch-manifest-ios'));
    assert.ok(rules.has('version-mismatch-manifest-android'));
    assert.ok(rules.has('version-mismatch-manifest-web'));
  } finally {
    rmSync(mismatched, { recursive: true, force: true });
  }
});

test('checkWebExportDist passes on valid dist and catches missing files, headers, broken refs, and mismatches', () => {
  const clean = makeCleanWebDist();
  try {
    const okRes = checkWebExportDist({ distDir: clean, expectedVersion: '1.0.0', expectLive: true });
    assert.equal(okRes.ok, true, JSON.stringify(okRes.problems));
    assert.equal(okRes.jsChunkCount, 1);
  } finally {
    rmSync(clean, { recursive: true, force: true });
  }

  const broken = makeCleanWebDist({
    version: '2.0.0',
    writeRedirects: false,
    headersText: '/*\n  X-Test: 1\n',
    htmlText: '<html><script src="/_expo/static/js/web/missing.js"></script></html>',
  });
  try {
    const res = checkWebExportDist({ distDir: broken, expectedVersion: '1.0.0' });
    assert.equal(res.ok, false);
    const rules = new Set(res.problems.map((p) => p.rule));
    assert.ok(rules.has('missing-required-export-file'));
    assert.ok(rules.has('dist-version-mismatch'));
    assert.ok(rules.has('dist-web-version-mismatch'));
    assert.ok(rules.has('dist-headers-missing-version-cache-rule'));
    assert.ok(rules.has('index-html-broken-js-ref'));
  } finally {
    rmSync(broken, { recursive: true, force: true });
  }
});

test('checkWebExportDist rejects leaked dev-auth markers, secrets, uninlined live envs, and oversized chunks', () => {
  const fakeApiKey = `${'sk'}-${'live'}-${'0123456789abcdefghij1234'}`;
  const polluted = makeCleanWebDist({
    chunkContent: [
      'console.log("本地开发授权握手失败");',
      'const q = "dev_auth_port";',
      'claimDevAuthToken();',
      'const k = "LIVE_QA_PAT";',
      `const s = "${fakeApiKey}";`,
      'const m = process.env.EXPO_PUBLIC_DATA_MODE;',
      'const devUrl = "http://localhost:8081";',
      'a'.repeat(512),
    ].join('\n'),
  });

  try {
    const res = checkWebExportDist({
      distDir: polluted,
      expectedVersion: '1.0.0',
      expectLive: true,
      maxDistBytes: 200,
      maxChunkBytes: 100,
    });
    assert.equal(res.ok, false);
    const rules = new Set(res.problems.map((p) => p.rule));
    assert.ok(rules.has('dev-auth-runtime-toast'));
    assert.ok(rules.has('dev-auth-handshake-bundled'));
    assert.ok(rules.has('dev-qa-keychain-marker'));
    assert.ok(rules.has('leaked-api-key'));
    assert.ok(rules.has('uninlined-data-mode-env'));
    assert.ok(rules.has('metro-localhost-url'));
    assert.ok(rules.has('dist-exceeds-size-limit'));
    assert.ok(rules.has('chunk-exceeds-size-limit'));
  } finally {
    rmSync(polluted, { recursive: true, force: true });
  }
});

test('checkVersionSync validates dual-edition CN and global build numbers and flags mismatches', () => {
  const dir = mkdtempSync(join(tmpdir(), 'starmiro-dual-ver-test-'));
  mkdirSync(join(dir, 'public'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'test-app', version: '1.2.0' }, null, 2));
  writeFileSync(
    join(dir, 'app.config.ts'),
    [
      "const APP_VERSION = '1.2.0';",
      "const CN_IOS_BUILD_NUMBER = '42';",
      "const GLOBAL_IOS_BUILD_NUMBER = '3';",
      'const config = { version: APP_VERSION, ios: { buildNumber: CN_IOS_BUILD_NUMBER } };',
      'export default config;',
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'public', 'version.json'),
    JSON.stringify({
      schemaVersion: 1,
      version: '1.2.0',
      ios: { version: '1.2.0', buildNumber: '42' },
      android: { version: '1.2.0', versionCode: 1 },
      web: { version: '1.2.0' },
    }),
  );
  writeFileSync(
    join(dir, 'public', 'version-global.json'),
    JSON.stringify({
      schemaVersion: 1,
      version: '1.2.0',
      ios: { version: '1.2.0', buildNumber: '3' },
      android: { version: '1.2.0', versionCode: 1 },
      web: { version: '1.2.0' },
    }),
  );
  try {
    const okRes = checkVersionSync(dir);
    assert.equal(okRes.ok, true, JSON.stringify(okRes.problems));
    assert.equal(okRes.iosBuildNumber, '42');
    assert.equal(okRes.globalIosBuildNumber, '3');

    writeFileSync(
      join(dir, 'public', 'version-global.json'),
      JSON.stringify({
        schemaVersion: 1,
        version: '1.2.1',
        ios: { version: '1.2.1', buildNumber: '9' },
        android: { version: '1.2.0', versionCode: 1 },
        web: { version: '1.2.0' },
      }),
    );
    const badRes = checkVersionSync(dir);
    assert.equal(badRes.ok, false);
    const rules = new Set(badRes.problems.map((p) => p.rule));
    assert.ok(rules.has('version-mismatch-manifest-global'));
    assert.ok(rules.has('buildnumber-mismatch-manifest-ios-global'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('verify-export CLI --versions-only passes on current worktree', () => {
  const res = spawnSync(process.execPath, [VERIFY_CLI, '--versions-only', '--cwd', WORKTREE_ROOT], {
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`);
  assert.match(res.stdout, /verify-export: OK/);
});
