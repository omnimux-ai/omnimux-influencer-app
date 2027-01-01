import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MAX_BINARY_BYTES,
  checkBunLockContent,
  checkBunfigContent,
  checkPublicBoundaryContent,
  checkRepoHygiene,
  parseJsonc,
} from './repo-hygiene.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKTREE_ROOT = resolve(HERE, '..', '..');
const HYGIENE_CLI = resolve(HERE, 'repo-hygiene.mjs');
const ESLINT_BIN = resolve(WORKTREE_ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function initTempRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'starmiro-hygiene-test-'));
  git(dir, 'init');
  git(dir, 'config', 'user.name', 'Test User');
  git(dir, 'config', 'user.email', 'test@example.com');
  return dir;
}

function makeBinary(sizeBytes) {
  const buf = Buffer.alloc(sizeBytes, 0x41);
  buf[0] = 0x89;
  buf[1] = 0x50;
  buf[2] = 0x4e;
  buf[3] = 0x47;
  buf[4] = 0x00;
  return buf;
}

test('parseJsonc strips comments and trailing commas while preserving URLs inside strings', () => {
  const raw = `{
    // line comment
    "lockfileVersion": 1,
    /* block comment with // and "quotes" */
    "packages": {
      "pkg": ["pkg@1.0.0", "https://registry.npmjs.org/pkg/-/pkg-1.0.0.tgz", {}, "sha512-abc",],
    },
  }`;
  const parsed = parseJsonc(raw);
  assert.equal(parsed.lockfileVersion, 1);
  assert.equal(parsed.packages.pkg[1], 'https://registry.npmjs.org/pkg/-/pkg-1.0.0.tgz');
});

test('checkBunfigContent accepts test config and rejects registry overrides', () => {
  assert.deepEqual(checkBunfigContent('[test]\nroot = "src"\n# registry = "https://mirror.example"\n'), []);

  const customRegistry = checkBunfigContent('[install]\nregistry = "https://registry.npmmirror.com"\n');
  assert.ok(customRegistry.some((p) => p.rule === 'bunfig-registry-override'));
  assert.ok(customRegistry.some((p) => p.rule === 'bunfig-unofficial-url'));

  const scopes = checkBunfigContent('[install.scopes]\n"@scope" = { url = "https://npm.pkg.github.com" }\n');
  assert.ok(scopes.some((p) => p.rule === 'bunfig-scopes-override'));
  assert.ok(scopes.some((p) => p.rule === 'bunfig-unofficial-url'));
});

test('checkBunLockContent accepts default/official registries and fails closed on mirrors or invalid JSONC', () => {
  const valid = `{
    "lockfileVersion": 1,
    "packages": {
      "a": ["a@1.0.0", "", {}, "sha512-1"],
      "b": ["b@1.0.0", "https://registry.npmjs.org/b/-/b-1.0.0.tgz", {}, "sha512-2"],
    }
  }`;
  assert.deepEqual(checkBunLockContent(valid), []);

  const mirror = `{
    "lockfileVersion": 1,
    "packages": {
      "evil": ["evil@1.0.0", "https://registry.npmmirror.com/evil/-/evil-1.0.0.tgz", {}, "sha512-3"]
    }
  }`;
  const mirrorProblems = checkBunLockContent(mirror);
  assert.equal(mirrorProblems.length, 1);
  assert.equal(mirrorProblems[0].rule, 'bunlock-unofficial-registry');

  const malformed = checkBunLockContent('{ broken');
  assert.equal(malformed.length, 1);
  assert.equal(malformed[0].rule, 'bunlock-invalid-jsonc');
});

test('checkRepoHygiene works on unborn staged repo and full tracked repo', () => {
  const repo = initTempRepo();
  try {
    mkdirSync(join(repo, 'assets'), { recursive: true });
    mkdirSync(join(repo, 'src'), { recursive: true });
    writeFileSync(join(repo, 'src', 'index.ts'), 'export const ok = true;\n');
    writeFileSync(join(repo, 'bunfig.toml'), '[test]\nroot = "src"\n');
    writeFileSync(
      join(repo, 'bun.lock'),
      '{\n  "lockfileVersion": 1,\n  "packages": {\n    "ok": ["ok@1.0.0", "", {}, "sha512-x"],\n  }\n}\n',
    );
    writeFileSync(join(repo, 'assets', 'icon.png'), makeBinary(16 * 1024));

    git(repo, 'add', '.');
    assert.equal(checkRepoHygiene({ cwd: repo, staged: true }).ok, true);

    git(repo, 'commit', '-m', 'initial clean commit');
    assert.equal(checkRepoHygiene({ cwd: repo, staged: false }).ok, true);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('checkRepoHygiene rejects .npmrc, custom bunfig, mirror bun.lock, misplaced/oversized binaries, and forbidden formats', () => {
  const repo = initTempRepo();
  try {
    mkdirSync(join(repo, 'assets'), { recursive: true });
    mkdirSync(join(repo, 'docs'), { recursive: true });
    writeFileSync(join(repo, 'README.md'), '# test\n');
    git(repo, 'add', 'README.md');
    git(repo, 'commit', '-m', 'init');

    writeFileSync(join(repo, '.npmrc'), '//registry.npmjs.org/:_authToken=fake\n');
    writeFileSync(join(repo, 'bunfig.toml'), 'registry = "https://registry.npmmirror.com"\n');
    writeFileSync(
      join(repo, 'bun.lock'),
      '{"packages":{"x":["x@1.0.0","https://mirror.example.org/x.tgz",{},""]}}',
    );
    writeFileSync(join(repo, 'docs', 'screenshot.png'), makeBinary(1024));
    writeFileSync(join(repo, 'assets', 'huge.webp'), makeBinary(MAX_BINARY_BYTES + 1));
    writeFileSync(join(repo, 'assets', 'clip.mp4'), makeBinary(512));

    git(repo, 'add', '.');
    const stagedResult = checkRepoHygiene({ cwd: repo, staged: true });
    assert.equal(stagedResult.ok, false);
    const stagedRules = new Set(stagedResult.problems.map((p) => p.rule));
    assert.ok(stagedRules.has('forbidden-npmrc'));
    assert.ok(stagedRules.has('bunfig-registry-override'));
    assert.ok(stagedRules.has('bunlock-unofficial-registry'));
    assert.ok(stagedRules.has('binary-outside-assets'));
    assert.ok(stagedRules.has('binary-exceeds-size-limit'));
    assert.ok(stagedRules.has('forbidden-media-or-archive'));

    git(repo, 'commit', '-m', 'bad files');
    const trackedResult = checkRepoHygiene({ cwd: repo, staged: false });
    assert.equal(trackedResult.ok, false);
    const trackedRules = new Set(trackedResult.problems.map((p) => p.rule));
    for (const rule of stagedRules) {
      assert.ok(trackedRules.has(rule), `missing rule in tracked check: ${rule}`);
    }
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('staged mode reads index blob rather than unstaged working-tree modifications', () => {
  const repo = initTempRepo();
  try {
    writeFileSync(join(repo, 'bunfig.toml'), '[test]\nroot = "src"\n');
    git(repo, 'add', 'bunfig.toml');
    // Working tree becomes invalid AFTER staging clean version:
    writeFileSync(join(repo, 'bunfig.toml'), 'registry = "https://registry.npmmirror.com"\n');
    assert.equal(checkRepoHygiene({ cwd: repo, staged: true }).ok, true);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('checkPublicBoundaryContent and repo-hygiene block private ops refs, home paths, Apple IDs, Keychain names, resellers, and margin terms', () => {
  const safePath = ['', 'Users', 'example', 'demo.md'].join('/');
  assert.deepEqual(checkPublicBoundaryContent(`Example ${safePath} and clean docs`, 'README.md'), []);

  const opsRef = 'quartz-demo-operations';
  const realHome = ['', 'Users', 'operator1', 'repo'].join('/');
  const signing = `Developer ID Application: Test Dev (${['XYZ', '9876543'].join('')})`;
  const kc = ['quartz-demo', 'production', 'fixture-account'].join('/');
  const reseller = 'Violet+Orchard';
  const margin = '30% approved ' + 'margin';
  const policy = {
    repositories: [opsRef],
    suppliers: [reseller],
    operationsPaths: ['ops/quartz-demo-ledger.json'],
    servicePrefixes: ['violet-orchard-fixture-'],
  };

  const sampleCases = [
    ['public-boundary-private-ops-ref', `Synced with ${opsRef}`],
    ['public-boundary-home-path', `Path ${realHome}`],
    ['public-boundary-apple-signing', signing],
    ['public-boundary-production-keychain', `service ${kc}`],
    ['public-boundary-reseller-or-ops-path', `via ${reseller}`],
    ['public-boundary-margin-or-cost', margin],
  ];

  for (const [rule, line] of sampleCases) {
    const problems = checkPublicBoundaryContent(line, 'docs/guide.md', policy);
    assert.ok(problems.some((p) => p.rule === rule), `expected ${rule}, got ${JSON.stringify(problems)}`);
  }

  // Test synthetic Team ID exemption in *.test.ts files
  const syntheticSigning = `Developer ID Application: Example (${['EXAMPLE', '123'].join('')})`;
  assert.deepEqual(checkPublicBoundaryContent(syntheticSigning, 'src/demo.test.ts'), []);

  const repo = initTempRepo();
  try {
    const previouslyExempt = 'scripts/ops/repo-hygiene.test.mjs';
    mkdirSync(join(repo, 'scripts', 'ops'), { recursive: true });
    writeFileSync(join(repo, previouslyExempt), `Synced with ${opsRef}\n`);
    git(repo, 'add', previouslyExempt);

    const stagedRes = checkRepoHygiene({ cwd: repo, staged: true, policy });
    assert.equal(stagedRes.ok, false);
    assert.ok(stagedRes.problems.some((p) => p.rule === 'public-boundary-private-ops-ref'));

    git(repo, 'commit', '-m', 'boundary violation');
    const trackedRes = checkRepoHygiene({ cwd: repo, staged: false, policy });
    assert.equal(trackedRes.ok, false);
    assert.ok(trackedRes.problems.some((p) => p.rule === 'public-boundary-private-ops-ref'));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('repo-hygiene CLI passes on current worktree', () => {
  const res = spawnSync(process.execPath, [HYGIENE_CLI, '--cwd', WORKTREE_ROOT], { encoding: 'utf8' });
  assert.equal(res.status, 0, `repo-hygiene failed:\n${res.stdout}\n${res.stderr}`);
});

test('eslint enforces src/domain/ purity boundary while allowing type-only @/config/* imports', () => {
  const runProbe = (code) =>
    spawnSync(process.execPath, [ESLINT_BIN, '--stdin', '--stdin-filename', 'src/domain/influencer/__boundary_probe.ts'], {
      cwd: WORKTREE_ROOT,
      input: code,
      encoding: 'utf8',
    });

  const allowed = runProbe("import type { DataMode } from '@/config/env';\nexport type Probe = DataMode;\n");
  assert.equal(allowed.status, 0, `type-only @/config/env import should pass:\n${allowed.stdout}\n${allowed.stderr}`);

  const badCases = [
    "import { View } from 'react-native';\nexport const p = View;\n",
    "import { gatewayApi } from '@/services/api/gateway-client';\nexport const p = gatewayApi;\n",
    "import { env } from '@/config/env';\nexport const p = env;\n",
    "import { useAuthStore } from '../../stores/auth-store';\nexport const p = useAuthStore;\n",
  ];

  for (const snippet of badCases) {
    const res = runProbe(snippet);
    assert.notEqual(res.status, 0, `expected eslint failure for:\n${snippet}`);
    const output = `${res.stdout}\n${res.stderr}`;
    assert.match(output, /@typescript-eslint\/no-restricted-imports/, `unexpected error output:\n${output}`);
  }
});

test('repo-hygiene reports the rule and line without printing configuration or matched content', (t) => {
  const repo = initTempRepo();
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const setPolicy = (name) => git(repo, 'config', '--local', 'publication.policyFile', name);
  const file = 'synthetic-policy-marker.json';
  const check = () => spawnSync(process.execPath, [HYGIENE_CLI, '--staged', '--cwd', repo], { encoding: 'utf8' });
  const repoMarker = 'quartz-demo-operations';
  writeFileSync(join(repo, file), JSON.stringify({
    repositories: [repoMarker],
    suppliers: ['Violet+Orchard'],
    operationsPaths: ['ops/quartz-demo-ledger.json'],
    servicePrefixes: ['violet-orchard-fixture-'],
  }));
  setPolicy(file);
  writeFileSync(join(repo, `${repoMarker}.md`), `Notes\n${repoMarker}\n`);
  git(repo, 'add', `${repoMarker}.md`);
  const denied = check();
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /public-boundary-private-ops-ref: repository file line 2/);
  assert.ok(!denied.stderr.includes(repoMarker));
  assert.ok(!denied.stderr.includes(file));

  setPolicy('fixture-policy-does-not-exist.json');
  const unreadable = check();
  assert.equal(unreadable.status, 1);
  assert.match(unreadable.stderr, /Could not read the configured publication policy file/);
  assert.ok(!unreadable.stderr.includes('fixture-policy-does-not-exist'));
});

test('registry diagnostics omit matching addresses and invalid lockfile input', () => {
  const inputMarker = 'fixture-registry-input';
  const registry = `https://${inputMarker}.example`;
  const config = ['[install]', `registry = "${registry}"`].join('\n');
  const badBunfig = checkBunfigContent(config);
  const badLock = checkBunLockContent(inputMarker);
  const badResolution = checkBunLockContent(JSON.stringify({ packages: { test: ['test@1.0.0', registry] } }));
  assert.ok(badBunfig.some((problem) => problem.rule === 'bunfig-registry-override'));
  assert.ok(badLock.some((problem) => problem.rule === 'bunlock-invalid-jsonc'));
  assert.ok(badResolution.some((problem) => problem.rule === 'bunlock-unofficial-registry'));
  assert.ok(!JSON.stringify([badBunfig, badLock, badResolution]).includes(inputMarker));
});
