import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { isPidAlive } from './sim-verify.mjs';

const SOURCE_WORKTREE_SH = fileURLToPath(new URL('./worktree.sh', import.meta.url));
const SOURCE_SIM_VERIFY = fileURLToPath(new URL('./sim-verify.mjs', import.meta.url));
const SOURCE_PR_WAIT = fileURLToPath(new URL('./pr-wait.mjs', import.meta.url));
const SOURCE_REQ_CHECKS = fileURLToPath(new URL('./required-pr-checks.mjs', import.meta.url));
const SOURCE_PRE_COMMIT = fileURLToPath(new URL('../../.githooks/pre-commit', import.meta.url));
const SOURCE_PRE_PUSH = fileURLToPath(new URL('../../.githooks/pre-push', import.meta.url));

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function createMockGh(binDir, statePath) {
  const ghPath = join(binDir, 'mock-gh');
  writeFileSync(
    ghPath,
    `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const args = process.argv.slice(2);
const state = JSON.parse(readFileSync(${JSON.stringify(statePath)}, 'utf8'));

if (args[0] === 'api') {
  const endpoint = args[args.length - 1];
  if (endpoint.includes('/branches/') && endpoint.includes('/protection')) {
    process.stdout.write(JSON.stringify({ required_status_checks: { contexts: ['CI / check'], checks: [{ context: 'CI / check', app_id: null }] } }));
    process.exit(0);
  }
  if (endpoint.includes('/rules/branches/')) {
    process.stdout.write(JSON.stringify([[]]));
    process.exit(0);
  }
  process.stderr.write('unexpected gh api: ' + args.join(' ') + '\\n');
  process.exit(2);
}

if (args[0] === 'pr' && args[1] === 'list') {
  let head = '';
  for (let i = 2; i < args.length; i++) {
    if (args[i] === '--head') head = args[++i];
  }
  const openPr = Object.values(state.prs).find((p) => p.state === 'OPEN' && p.headRefName === head);
  process.stdout.write((openPr ? String(openPr.number) : '') + '\\n');
  process.exit(0);
}

if (args[0] === 'pr' && args[1] === 'view') {
  const num = String(args[2]);
  const pr = state.prs[num];
  if (!pr) {
    process.stderr.write('PR not found: ' + num + '\\n');
    process.exit(1);
  }
  if (args.includes('--json') && args[args.indexOf('--json') + 1].includes('statusCheckRollup')) {
    process.stdout.write(JSON.stringify(pr) + '\\n');
  } else {
    process.stdout.write([pr.state, pr.headRefName, pr.headRefOid, pr.baseRefName, (pr.mergeCommit && pr.mergeCommit.oid) || ''].join('\\t') + '\\n');
  }
  process.exit(0);
}

if (args[0] === 'pr' && args[1] === 'merge') {
  const num = String(args[2]);
  const pr = state.prs[num];
  if (!pr || pr.state !== 'OPEN') {
    process.stderr.write('cannot merge PR #' + num + '\\n');
    process.exit(1);
  }
  const matchIdx = args.indexOf('--match-head-commit');
  if (matchIdx === -1 || args[matchIdx + 1] !== pr.headRefOid) {
    process.stderr.write('head mismatch on --match-head-commit\\n');
    process.exit(1);
  }
  const merger = state.mergerDir;
  execFileSync('git', ['fetch', 'origin', '--prune'], { cwd: merger, encoding: 'utf8' });
  execFileSync('git', ['checkout', 'main'], { cwd: merger, encoding: 'utf8' });
  execFileSync('git', ['pull', '--ff-only', 'origin', 'main'], { cwd: merger, encoding: 'utf8' });
  execFileSync('git', ['merge', '--squash', 'origin/' + pr.headRefName], { cwd: merger, encoding: 'utf8' });
  execFileSync('git', ['commit', '-m', 'squash merge PR #' + num], { cwd: merger, encoding: 'utf8' });
  execFileSync('git', ['push', 'origin', 'main'], { cwd: merger, encoding: 'utf8' });
  execFileSync('git', ['push', 'origin', '--delete', pr.headRefName], { cwd: merger, encoding: 'utf8' });
  const mergeSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: merger, encoding: 'utf8' }).trim();
  pr.state = 'MERGED';
  pr.mergedAt = new Date().toISOString();
  pr.mergeCommit = { oid: mergeSha };
  writeFileSync(${JSON.stringify(statePath)}, JSON.stringify(state));
  process.exit(0);
}

process.stderr.write('unexpected gh command: ' + args.join(' ') + '\\n');
process.exit(2);
`,
  );
  chmodSync(ghPath, 0o755);
  return ghPath;
}

const PUSH_TEST_MARKER = 'mock-history-block-marker';
const PUSH_TEST_OUTPUT = 'mock-matched-input-must-stay-private';

function installMockPushScanner(root, worktree) {
  // The fixture verifies the exact Git range before returning the scanner's exit status.
  writeFileSync(join(worktree, 'scripts/ops/scan-commits.mjs'), String.raw`
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const [base, head, remoteHead] = process.argv.slice(2);
const revisions = [head, '^' + base];
if (remoteHead) revisions.push('^' + remoteHead);
const commits = execFileSync('git', ['log', '--format=%B', ...revisions], { encoding: 'utf8' });
appendFileSync(process.env.PUSH_TEST_TRACE, JSON.stringify(process.argv.slice(2)) + '\n');
if (process.env.PUSH_TEST_MARKER && commits.includes(process.env.PUSH_TEST_MARKER)) {
  console.log('${PUSH_TEST_OUTPUT}');
  console.error('${PUSH_TEST_OUTPUT}');
  process.exitCode = 1;
}
`);
  const binDir = join(root, 'mock-push-bin');
  mkdirSync(binDir);
  writeFileSync(join(binDir, 'gitleaks'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  return {
    ...process.env,
    PATH: [binDir, process.env.PATH].join(delimiter),
    PUSH_TEST_TRACE: join(root, 'push-scans.jsonl'),
  };
}

function setupRepo() {
  const root = mkdtempSync(join(tmpdir(), 'starmiro-wt-test-'));
  const bare = join(root, 'origin.git');
  const primary = join(root, 'repo');
  const merger = join(root, 'merger');
  const statePath = join(root, 'gh-state.json');

  execFileSync('git', ['init', '--bare', bare], { encoding: 'utf8' });
  execFileSync('git', ['clone', bare, primary], { encoding: 'utf8' });
  git(primary, 'config', 'user.name', 'Test User');
  git(primary, 'config', 'user.email', 'test@example.com');
  git(primary, 'checkout', '-b', 'main');

  mkdirSync(join(primary, 'scripts/ops'), { recursive: true });
  mkdirSync(join(primary, '.githooks'), { recursive: true });
  writeFileSync(join(primary, 'scripts/ops/worktree.sh'), readFileSync(SOURCE_WORKTREE_SH, 'utf8'));
  writeFileSync(join(primary, 'scripts/ops/sim-verify.mjs'), readFileSync(SOURCE_SIM_VERIFY, 'utf8'));
  writeFileSync(join(primary, 'scripts/ops/pr-wait.mjs'), readFileSync(SOURCE_PR_WAIT, 'utf8'));
  writeFileSync(join(primary, 'scripts/ops/required-pr-checks.mjs'), readFileSync(SOURCE_REQ_CHECKS, 'utf8'));
  writeFileSync(join(primary, '.githooks/pre-commit'), readFileSync(SOURCE_PRE_COMMIT, 'utf8'));
  writeFileSync(join(primary, '.githooks/pre-push'), readFileSync(SOURCE_PRE_PUSH, 'utf8'));
  chmodSync(join(primary, 'scripts/ops/worktree.sh'), 0o755);
  chmodSync(join(primary, 'scripts/ops/sim-verify.mjs'), 0o755);
  chmodSync(join(primary, '.githooks/pre-commit'), 0o755);
  chmodSync(join(primary, '.githooks/pre-push'), 0o755);

  writeFileSync(join(primary, '.gitignore'), '.worktrees/\nnode_modules/\n');
  writeFileSync(join(primary, 'README.md'), 'base\n');
  writeFileSync(join(primary, 'NOTE.md'), 'move me\n');
  git(
    primary,
    'add',
    '.gitignore',
    'README.md',
    'NOTE.md',
    'scripts/ops/worktree.sh',
    'scripts/ops/sim-verify.mjs',
    'scripts/ops/pr-wait.mjs',
    'scripts/ops/required-pr-checks.mjs',
    '.githooks/pre-commit',
    '.githooks/pre-push',
  );
  git(primary, 'commit', '-m', 'init');
  git(primary, 'push', '-u', 'origin', 'main');

  execFileSync('git', ['clone', '-b', 'main', bare, merger], { encoding: 'utf8' });
  git(merger, 'config', 'user.name', 'Merger Bot');
  git(merger, 'config', 'user.email', 'merger@example.com');

  writeFileSync(statePath, JSON.stringify({ mergerDir: merger, prs: {} }));
  const ghBin = createMockGh(root, statePath);
  return { root, bare, primary, merger, statePath, ghBin };
}

function runWt(primary, ghBin, args, cwd = primary) {
  return spawnSync('/bin/bash', [join(primary, 'scripts/ops/worktree.sh'), ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      OMNIMUX_GH_BIN: ghBin,
      OMNIMUX_PR_REPO: 'example/repo',
      OMNIMUX_SIM_LEASE_DIR: join(dirname(primary), 'sim-leases'),
      OMNIMUX_XCODE_DERIVED_DATA_DIR: join(dirname(primary), 'derived-data'),
    },
  });
}

test('new, audit, sync, and merge end-to-end auto-squash PR, sync main, and clean ignored node_modules', () => {
  const { root, primary, merger, statePath, ghBin } = setupRepo();
  try {
    // Verify sync fast-forwards primary when remote advances.
    writeFileSync(join(merger, 'CHANGELOG.md'), 'v1\n');
    git(merger, 'add', 'CHANGELOG.md');
    git(merger, 'commit', '-m', 'docs: changelog');
    git(merger, 'push', 'origin', 'main');
    const remoteMain1 = git(merger, 'rev-parse', 'HEAD');

    const syncRes = runWt(primary, ghBin, ['sync']);
    assert.equal(syncRes.status, 0, syncRes.stderr);
    assert.equal(git(primary, 'rev-parse', 'HEAD'), remoteMain1);

    // Create task worktree, add untracked gitignored node_modules inside worktree, and push commit.
    const mk = runWt(primary, ghBin, ['new', 'auto-ship', '--type', 'feat']);
    assert.equal(mk.status, 0, mk.stderr);
    assert.match(mk.stdout, /bun install --frozen-lockfile/);
    assert.doesNotMatch(mk.stdout, /ln -sfn/);
    const wt = join(primary, '.worktrees/auto-ship');
    mkdirSync(join(wt, 'node_modules/foo'), { recursive: true });
    writeFileSync(join(wt, 'node_modules/foo/index.js'), 'module.exports = 1;\n');
    writeFileSync(join(wt, 'README.md'), 'base\nshipped via pr\n');
    git(wt, 'add', 'README.md');
    git(wt, 'commit', '-m', 'feat: auto ship');
    git(wt, 'push', '-u', 'origin', 'feat/auto-ship');
    const headSha = git(wt, 'rev-parse', 'HEAD');

    const auditRes = runWt(primary, ghBin, ['audit']);
    assert.equal(auditRes.status, 0, auditRes.stderr);
    assert.match(auditRes.stdout, /feat\/auto-ship/);
    assert.match(auditRes.stdout, /unmerged/);

    // Register open PR #12 with green required check.
    const st = JSON.parse(readFileSync(statePath, 'utf8'));
    st.prs['12'] = {
      number: 12,
      url: 'https://github.com/example/repo/pull/12',
      state: 'OPEN',
      headRefName: 'feat/auto-ship',
      headRefOid: headSha,
      baseRefName: 'main',
      statusCheckRollup: [{ name: 'CI / check', status: 'COMPLETED', conclusion: 'SUCCESS' }],
      mergedAt: null,
      mergeCommit: null,
    };
    writeFileSync(statePath, JSON.stringify(st));

    // `merge` without explicit --pr resolves PR #12, verifies checks, squash-merges with SHA lock, syncs main, removes worktree (even with node_modules) and deletes feat/auto-ship!
    const mergeRes = runWt(primary, ghBin, ['merge', 'auto-ship']);
    assert.equal(mergeRes.status, 0, mergeRes.stderr);
    assert.equal(existsSync(wt), false);
    assert.equal(git(primary, 'branch', '--list', 'feat/auto-ship'), '');
    assert.equal(readFileSync(join(primary, 'README.md'), 'utf8'), 'base\nshipped via pr\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rescue-primary moves tracked and untracked dirty files into chore/* worktree and syncs main', () => {
  const { root, primary, merger, ghBin } = setupRepo();
  try {
    writeFileSync(join(merger, 'REMOTE.md'), 'remote\n');
    git(merger, 'add', 'REMOTE.md');
    git(merger, 'commit', '-m', 'docs: remote');
    git(merger, 'push', 'origin', 'main');
    const remoteSha = git(merger, 'rev-parse', 'HEAD');

    writeFileSync(join(primary, 'README.md'), 'base\nlocal dirty\n');
    git(primary, 'mv', 'NOTE.md', 'NOTE-renamed.md');
    mkdirSync(join(primary, 'nested'), { recursive: true });
    writeFileSync(join(primary, 'nested/notes.txt'), 'untracked content\n');

    const rescued = runWt(primary, ghBin, ['rescue-primary', '--task', 'rescue-demo']);
    assert.equal(rescued.status, 0, rescued.stderr);
    assert.match(rescued.stdout, /RESCUE_BRANCH=chore\/rescue-demo/);
    assert.match(rescued.stdout, new RegExp(`PRIMARY_HEAD=${remoteSha}`));
    assert.equal(git(primary, 'status', '--porcelain', '--', '.', ':!.worktrees'), '');
    assert.equal(git(primary, 'rev-parse', 'HEAD'), remoteSha);

    const rescueWt = join(primary, '.worktrees/rescue-demo');
    assert.equal(readFileSync(join(rescueWt, 'README.md'), 'utf8'), 'base\nlocal dirty\n');
    assert.equal(existsSync(join(rescueWt, 'NOTE.md')), false);
    assert.equal(readFileSync(join(rescueWt, 'NOTE-renamed.md'), 'utf8'), 'move me\n');
    assert.equal(readFileSync(join(rescueWt, 'nested/notes.txt'), 'utf8'), 'untracked content\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('native git pre-commit and pre-push hooks enforce primary and main protections', () => {
  const { root, primary, ghBin } = setupRepo();
  try {
    git(primary, 'config', 'core.hooksPath', '.githooks');

    // Primary commit must be rejected by pre-commit hook.
    writeFileSync(join(primary, 'README.md'), 'dirty in primary\n');
    git(primary, 'add', 'README.md');
    const badCommit = spawnSync('git', ['commit', '-m', 'bad'], { cwd: primary, encoding: 'utf8' });
    assert.notEqual(badCommit.status, 0);
    assert.match(badCommit.stderr, /primary checkout/i);
    git(primary, 'reset', '--hard', 'HEAD');

    // Worktree feature commit succeeds, while pushing to main is blocked by pre-push hook.
    assert.equal(runWt(primary, ghBin, ['new', 'hook-check', '--type', 'fix']).status, 0);
    const wt = join(primary, '.worktrees/hook-check');
    writeFileSync(join(wt, 'README.md'), 'fixed in worktree\n');
    git(wt, 'add', 'README.md');
    const okCommit = spawnSync('git', ['commit', '-m', 'fix: worktree commit'], { cwd: wt, encoding: 'utf8' });
    assert.equal(okCommit.status, 0, okCommit.stderr);

    const badPushMain = spawnSync('git', ['push', 'origin', 'HEAD:refs/heads/main'], {
      cwd: wt,
      encoding: 'utf8',
    });
    assert.notEqual(badPushMain.status, 0);
    assert.match(badPushMain.stderr, /protected branch/i);

    const okPushFeat = spawnSync('git', ['push', '-u', 'origin', 'fix/hook-check'], {
      cwd: wt,
      encoding: 'utf8',
      env: installMockPushScanner(root, wt),
    });
    assert.equal(okPushFeat.status, 0, okPushFeat.stderr);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('pre-push scans new and updated branches using both public baselines and blocks confidential output', () => {
  const { root, bare, primary, merger, ghBin } = setupRepo();
  try {
    assert.equal(runWt(primary, ghBin, ['new', 'push-scan', '--type', 'fix']).status, 0);
    const wt = join(primary, '.worktrees/push-scan');
    git(wt, 'config', 'core.hooksPath', '.githooks');
    const branch = 'refs/heads/fix/push-scan';
    const pushEnv = installMockPushScanner(root, wt);
    const options = { cwd: wt, encoding: 'utf8', env: pushEnv };
    const runPush = (...args) => spawnSync('git', ['push', 'origin', ...args], options);
    const getTrace = () => readFileSync(pushEnv.PUSH_TEST_TRACE, 'utf8').trim().split('\n').map(JSON.parse);

    const oldMain = git(wt, 'rev-parse', 'origin/main');
    git(wt, 'commit', '--allow-empty', '-m', PUSH_TEST_MARKER);
    const oldHead = git(wt, 'rev-parse', 'HEAD');
    const firstPush = runPush(branch);
    assert.equal(firstPush.status, 0, firstPush.stderr);
    assert.deepEqual(getTrace(), [[oldMain, oldHead]]);

    git(merger, 'commit', '--allow-empty', '-m', PUSH_TEST_MARKER);
    git(merger, 'push', 'origin', 'main');
    git(wt, 'fetch', 'origin');
    const newMain = git(wt, 'rev-parse', 'origin/main');
    git(wt, 'merge', '--no-ff', '-m', 'Integrate baseline', 'origin/main');
    const updateHead = git(wt, 'rev-parse', 'HEAD');
    pushEnv.PUSH_TEST_MARKER = PUSH_TEST_MARKER;
    const update = runPush(branch);
    assert.equal(update.status, 0, update.stderr);
    assert.deepEqual(getTrace().at(-1), [newMain, updateHead, oldHead]);

    git(wt, 'commit', '--allow-empty', '-m', PUSH_TEST_MARKER);
    git(wt, 'commit', '--allow-empty', '-m', 'Clean follow-up');
    const rejectedHead = git(wt, 'rev-parse', 'HEAD');
    const rejected = runPush(branch);
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /did not pass the publication check/);
    assert.ok(!(rejected.stdout + rejected.stderr).includes(PUSH_TEST_OUTPUT));
    assert.ok(!(rejected.stdout + rejected.stderr).includes(PUSH_TEST_MARKER));
    assert.deepEqual(getTrace().at(-1), [newMain, rejectedHead, updateHead]);
    assert.equal(git(wt, '--git-dir', bare, 'rev-parse', branch), updateHead);

    git(wt, 'reset', '--hard', newMain);
    git(wt, 'commit', '--allow-empty', '-m', 'Clean replacement');
    const cleanHead = git(wt, 'rev-parse', 'HEAD');
    const forceUpdate = runPush('--force-with-lease', branch, 'HEAD:refs/heads/second-clean-branch');
    assert.equal(forceUpdate.status, 0, forceUpdate.stderr);
    assert.deepEqual(getTrace().slice(-2).sort(), [[newMain, cleanHead], [newMain, cleanHead, updateHead]].sort());
    assert.equal(git(wt, '--git-dir', bare, 'rev-parse', branch), cleanHead);

    const checks = getTrace().length;
    const deletion = runPush('--delete', 'second-clean-branch');
    assert.equal(deletion.status, 0, deletion.stderr);
    assert.equal(getTrace().length, checks);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('pre-push fails closed when dependencies or commit objects are missing and hides the remote URL', () => {
  const { root, primary, ghBin } = setupRepo();
  try {
    assert.equal(runWt(primary, ghBin, ['new', 'unverified-push', '--type', 'fix']).status, 0);
    const wt = join(primary, '.worktrees/unverified-push');
    const env = installMockPushScanner(root, wt);
    const sha = git(wt, 'rev-parse', 'HEAD');
    const empty = '0'.repeat(40);
    const record = (remoteSha) => `HEAD ${sha} refs/heads/unverified ${remoteSha}\n`;
    const fakeUrl = 'https://example.test/mock-private-remote';
    const runHook = (remote, input) => spawnSync('/bin/bash', ['.githooks/pre-push', remote, fakeUrl], {
      cwd: wt,
      encoding: 'utf8',
      input,
      env,
    });

    const upstream = runHook('upstream', record(empty));
    assert.notEqual(upstream.status, 0);
    assert.match(upstream.stderr, /remote 'upstream' is forbidden/);
    assert.ok(!(upstream.stdout + upstream.stderr).includes(fakeUrl));

    const missingOldCommit = runHook('origin', record('f'.repeat(40)));
    assert.notEqual(missingOldCommit.status, 0);
    assert.match(missingOldCommit.stderr, /previous remote commit is unavailable/);

    const scanner = join(wt, 'scripts/ops/scan-commits.mjs');
    writeFileSync(scanner, `console.error(${JSON.stringify(PUSH_TEST_OUTPUT)}); process.exitCode = 2;`);
    const scanError = runHook('origin', record(empty));
    assert.notEqual(scanError.status, 0);
    assert.match(scanError.stderr, /could not verify the outgoing commits/);
    assert.ok(!(scanError.stdout + scanError.stderr).includes(PUSH_TEST_OUTPUT));

    rmSync(scanner);
    const missingScanner = runHook('origin', record(empty));
    assert.notEqual(missingScanner.status, 0);
    assert.match(missingScanner.stderr, /commit scanner is unavailable/);

    git(wt, 'update-ref', '-d', 'refs/remotes/origin/main');
    const missingBase = runHook('origin', record(empty));
    assert.notEqual(missingBase.status, 0);
    assert.match(missingBase.stderr, /origin\/main is unavailable/);
    assert.equal(existsSync(env.PUSH_TEST_TRACE), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('worktree.sh remove terminates leased SIGTERM-ignoring and unleased stray server processes before deleting worktree', async () => {
  const { root, primary, ghBin } = setupRepo();
  const leaseDir = join(root, 'sim-leases');
  const killPids = [];
  try {
    mkdirSync(leaseDir, { recursive: true });
    assert.equal(runWt(primary, ghBin, ['new', 'proc-clean', '--type', 'chore']).status, 0);
    const wt = join(primary, '.worktrees/proc-clean');

    const leasedReady = join(root, 'leased.ready');
    const leasedScript = join(root, 'leased-stubborn.cjs');
    writeFileSync(
      leasedScript,
      `const { writeFileSync } = require('node:fs');
process.on('SIGTERM', () => {});
writeFileSync(${JSON.stringify(leasedReady)}, 'ok');
setInterval(() => {}, 1000);
`,
    );
    const leasedChild = spawn(process.execPath, [leasedScript], { detached: true, stdio: 'ignore' });
    leasedChild.unref();
    killPids.push(leasedChild.pid);

    const strayReady = join(root, 'stray.ready');
    const strayScript = join(wt, 'node_modules/.bin/expo-stray.cjs');
    mkdirSync(join(wt, 'node_modules/.bin'), { recursive: true });
    writeFileSync(
      strayScript,
      `const { writeFileSync } = require('node:fs');
process.on('SIGTERM', () => {});
writeFileSync(${JSON.stringify(strayReady)}, 'ok');
setInterval(() => {}, 1000);
`,
    );
    const strayChild = spawn(process.execPath, [strayScript], {
      cwd: wt,
      detached: true,
      stdio: 'ignore',
    });
    strayChild.unref();
    killPids.push(strayChild.pid);

    const deadline = Date.now() + 3000;
    while (Date.now() < deadline && (!existsSync(leasedReady) || !existsSync(strayReady))) {
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.equal(existsSync(leasedReady), true);
    assert.equal(existsSync(strayReady), true);

    const simVerify = join(primary, 'scripts/ops/sim-verify.mjs');
    const env = { ...process.env, OMNIMUX_SIM_LEASE_DIR: leaseDir };
    const up = spawnSync(
      process.execPath,
      [simVerify, 'up', '--worktree', wt, '--session', 'wt-clean-test', '--no-metro'],
      { env, encoding: 'utf8' },
    );
    assert.equal(up.status, 0, up.stderr);

    const reg = spawnSync(
      process.execPath,
      [simVerify, 'register-gui', 'wt-clean-test', '--pid', String(leasedChild.pid), '--cmd-match', 'leased-stubborn'],
      { env, encoding: 'utf8' },
    );
    assert.equal(reg.status, 0, reg.stderr);

    const rmRes = runWt(primary, ghBin, ['remove', 'proc-clean', '--abandon']);
    assert.equal(rmRes.status, 0, rmRes.stderr);
    assert.equal(existsSync(wt), false);
    assert.equal(isPidAlive(leasedChild.pid), false);
    assert.equal(isPidAlive(strayChild.pid), false);
    assert.equal(existsSync(join(leaseDir, 'wt-clean-test.json')), false);
  } finally {
    for (const pid of killPids) {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        // Ignore ESRCH.
      }
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // Ignore ESRCH.
      }
    }
    rmSync(root, { recursive: true, force: true });
  }
});

test('worktree.sh remove, ship, and clean prune matching Xcode DerivedData while preserving primary and sibling worktrees', () => {
  const { root, primary, merger, statePath, ghBin } = setupRepo();
  const ddDir = join(dirname(primary), 'derived-data');
  mkdirSync(ddDir, { recursive: true });

  const makeDerived = (name, workspacePath) => {
    const dir = join(ddDir, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'info.plist'),
      `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>WorkspacePath</key><string>${workspacePath}</string></dict></plist>
`,
      'utf8',
    );
    return dir;
  };

  try {
    const ddPrimary = makeDerived('app-primary', join(primary, 'ios/app.xcworkspace'));

    // 1. remove --abandon prunes target worktree DerivedData only.
    assert.equal(runWt(primary, ghBin, ['new', 'dd-remove', '--type', 'chore']).status, 0);
    const wtRemove = join(primary, '.worktrees/dd-remove');
    const ddRemove = makeDerived('app-remove', join(wtRemove, 'ios/app.xcworkspace'));
    assert.equal(runWt(primary, ghBin, ['remove', 'dd-remove', '--abandon']).status, 0);
    assert.equal(existsSync(ddRemove), false);
    assert.equal(existsSync(ddPrimary), true);

    // 2. ship (and merge) prunes merged PR worktree DerivedData only.
    assert.equal(runWt(primary, ghBin, ['new', 'dd-ship', '--type', 'fix']).status, 0);
    const wtShip = join(primary, '.worktrees/dd-ship');
    writeFileSync(join(wtShip, 'README.md'), 'ship derived cleanup\n');
    git(wtShip, 'add', 'README.md');
    git(wtShip, 'commit', '-m', 'fix: ship derived cleanup');
    git(wtShip, 'push', '-u', 'origin', 'fix/dd-ship');
    const shipHead = git(wtShip, 'rev-parse', 'HEAD');

    const st = JSON.parse(readFileSync(statePath, 'utf8'));
    st.prs['21'] = {
      number: 21,
      url: 'https://github.com/example/repo/pull/21',
      state: 'OPEN',
      headRefName: 'fix/dd-ship',
      headRefOid: shipHead,
      baseRefName: 'main',
      statusCheckRollup: [{ name: 'CI / check', status: 'COMPLETED', conclusion: 'SUCCESS' }],
      mergedAt: null,
      mergeCommit: null,
    };
    writeFileSync(statePath, JSON.stringify(st));
    const ddShip = makeDerived('app-ship', join(wtShip, 'ios/app.xcworkspace'));
    assert.equal(runWt(primary, ghBin, ['merge', 'dd-ship']).status, 0);
    assert.equal(existsSync(ddShip), false);
    assert.equal(existsSync(ddPrimary), true);

    // 3. clean prunes merged branch worktree DerivedData while preserving unmerged worktree & primary DerivedData.
    assert.equal(runWt(primary, ghBin, ['new', 'dd-merged-clean', '--type', 'chore']).status, 0);
    const wtCleanMerged = join(primary, '.worktrees/dd-merged-clean');
    writeFileSync(join(wtCleanMerged, 'NOTE.md'), 'merged via fast-forward\n');
    git(wtCleanMerged, 'add', 'NOTE.md');
    git(wtCleanMerged, 'commit', '-m', 'chore: clean derived test');
    git(wtCleanMerged, 'push', '-u', 'origin', 'chore/dd-merged-clean');
    execFileSync('git', ['fetch', 'origin'], { cwd: merger, encoding: 'utf8' });
    execFileSync('git', ['checkout', 'main'], { cwd: merger, encoding: 'utf8' });
    execFileSync('git', ['merge', '--ff-only', 'origin/chore/dd-merged-clean'], { cwd: merger, encoding: 'utf8' });
    execFileSync('git', ['push', 'origin', 'main'], { cwd: merger, encoding: 'utf8' });
    git(primary, 'pull', '--ff-only', 'origin', 'main');

    assert.equal(runWt(primary, ghBin, ['new', 'dd-unmerged', '--type', 'feat']).status, 0);
    const wtUnmerged = join(primary, '.worktrees/dd-unmerged');
    writeFileSync(join(wtUnmerged, 'README.md'), 'unmerged work\n');
    git(wtUnmerged, 'add', 'README.md');
    git(wtUnmerged, 'commit', '-m', 'feat: unmerged');

    const ddCleanMerged = makeDerived('app-clean-merged', join(wtCleanMerged, 'ios/app.xcworkspace'));
    const ddUnmerged = makeDerived('app-unmerged', join(wtUnmerged, 'ios/app.xcworkspace'));
    const cleanRes = runWt(primary, ghBin, ['clean']);
    assert.equal(cleanRes.status, 0, cleanRes.stderr);
    assert.equal(existsSync(ddCleanMerged), false);
    assert.equal(existsSync(ddUnmerged), true);
    assert.equal(existsSync(ddPrimary), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
