import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parsePublicationPolicy } from './public-boundary.mjs';
import { scanCommits } from './scan-commits.mjs';

const CLI = fileURLToPath(new URL('./scan-commits.mjs', import.meta.url));
const MARKER = ['synthetic', 'credential', 'fixture'].join('-');
const PRIVATE_MARKER = ['publication', 'lab', 'supplier'].join('-');
const policy = parsePublicationPolicy(JSON.stringify({
  repositories: ['fictional-repository'],
  suppliers: [PRIVATE_MARKER],
  operationsPaths: ['fictional-operations/notes'],
  servicePrefixes: ['fictional-service/'],
}));

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'scan-commits-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = join(root, 'repo');
  mkdirSync(cwd);
  function git(...args) {
    const result = spawnSync('git', ['-c', 'commit.gpgSign=false', ...args], { cwd, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Publication Guard Test');
  git('config', 'user.email', 'publication-test@example.com');
  git('commit', '-q', '--allow-empty', '-m', 'Initial state');
  const base = git('rev-parse', 'HEAD');
  const scanner = join(root, 'gitleaks');
  writeFileSync(scanner, `#!/usr/bin/env node
const text = require('node:fs').readFileSync(0, 'utf8');
const found = text.split('\\n').flatMap((line, index) =>
  line.includes(${JSON.stringify(MARKER)}) ? [
    { RuleID: 'synthetic-token', StartLine: index + 1, Secret: line, Match: line }
  ] : []
);
console.log(JSON.stringify(found));
if (found.length) console.error(${JSON.stringify(MARKER)});
process.exitCode = found.length ? 42 : 0;
`);
  chmodSync(scanner, 0o700);

  function commit(message, file, content) {
    if (file) writeFileSync(join(cwd, file), content);
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', message);
    return git('rev-parse', 'HEAD');
  }
  return { cwd, git, base, commit, scanner, root };
}

test('sees content removed before head and text in empty commit messages', (t) => {
  const { cwd, git, base, commit, scanner } = fixture(t);
  const leaked = commit('Add example text', 'fixture.txt', `notes\n${MARKER}\n`);
  git('rm', 'fixture.txt');
  const message = commit(`Remove fixture data\n\n${MARKER}`);
  git('checkout', '-q', '--detach', base);
  assert.deepEqual(scanCommits({ base, head: message, cwd, scanner }), {
    commits: 2,
    findings: [
      { rule: 'gitleaks-synthetic-token', commit: leaked, line: 2 },
      { rule: 'gitleaks-synthetic-token', commit: message, line: 3 },
    ],
  });
});

test('scans renamed paths and merge resolutions with the private policy', (t) => {
  const { cwd, git, base, commit, scanner } = fixture(t);
  const ancestor = commit('Baseline', 'before.txt', 'publishable\n');
  const renamedPath = `${PRIVATE_MARKER}.txt`;
  git('mv', 'before.txt', renamedPath);
  const renamed = commit('Rename documentation');
  git('checkout', '-q', '-b', 'topic', ancestor);
  commit('Add reference', 'other.txt', 'publishable\n');
  git('checkout', '-q', 'main');
  git('merge', '--no-commit', '--no-ff', 'topic');
  const merge = commit('Resolve merge', 'resolution.txt', PRIVATE_MARKER);

  const report = scanCommits({ base, head: merge, cwd, scanner, policy, privateOnly: true });
  assert.equal(report.commits, 4);
  assert.equal(report.findings.length, 2);
  assert.deepEqual(report.findings.map(({ commit }) => commit), [renamed, merge]);
  assert.ok(report.findings.every(({ rule, line }) => rule === 'private-supplier' && line === 1));
});

test('detects a merge that restores sensitive content removed from the baseline', (t) => {
  const { cwd, git, commit, scanner } = fixture(t);
  const historical = commit('Old version', 'restored.txt', `${MARKER} ${PRIVATE_MARKER}\n`);
  git('rm', 'restored.txt');
  const base = commit('Remove old data');
  git('checkout', '-q', '-b', 'topic', historical);
  commit('Unrelated branch change', 'other.txt', 'publishable');
  git('merge', '--no-commit', '--no-ff', base);
  git('restore', '--source=HEAD', '--staged', '--worktree', 'restored.txt');
  const head = commit('Merge and restore file from topic parent');

  assert.deepEqual(scanCommits({ base, head, cwd, scanner }).findings, [
    { rule: 'gitleaks-synthetic-token', commit: head, line: 1 },
  ]);
  assert.deepEqual(scanCommits({ base, head, cwd, policy, privateOnly: true }).findings, [
    { rule: 'private-supplier', commit: head, line: 1 },
  ]);
});

test('allows existing history to be remediated without matching deleted content', (t) => {
  const { cwd, git, commit, scanner } = fixture(t);
  const base = commit('Historical configuration', 'remove.txt', MARKER);
  git('rm', 'remove.txt');
  const head = commit('Remove historical data');
  assert.deepEqual(scanCommits({ base, head, cwd, scanner }), { commits: 1, findings: [] });
  assert.equal(scanCommits({ base: '0'.repeat(40), head, cwd, scanner }).findings.length, 1);
});

test('can exclude the previous remote tip independently of the main baseline', (t) => {
  const { cwd, git, base: root, commit, scanner } = fixture(t);
  git('checkout', '-q', '-b', 'topic');
  const exclude = commit('Previously published data', 'previous.txt', MARKER);
  git('checkout', '-q', 'main');
  const base = commit('Main moved independently', 'main.txt', 'publishable');
  git('checkout', '-q', 'topic');
  const head = commit('Newly published data', 'new.txt', MARKER);
  assert.deepEqual(scanCommits({ base, head, exclude, cwd, scanner }), {
    commits: 1,
    findings: [{ rule: 'gitleaks-synthetic-token', commit: head, line: 1 }],
  });
  assert.equal(scanCommits({ base, head, cwd, scanner }).findings.length, 2);
  assert.throws(() => scanCommits({ base, head, exclude: '0'.repeat(root.length), cwd, scanner }), /commit range/);
});

test('fails closed on invalid range or scanner failure without diagnostic data', (t) => {
  const { cwd, base, commit, root } = fixture(t);
  const head = commit('Add fixture', 'fixture.txt', MARKER);
  const unavailable = join(root, 'missing-gitleaks');
  for (const invalid of ['HEAD', head.slice(0, 12), 'f'.repeat(40), MARKER]) {
    assert.throws(() => scanCommits({ base, head: invalid, cwd, scanner: unavailable }), /commit/i);
  }
  assert.throws(() => scanCommits({ base, head, cwd, scanner: unavailable }), /Gitleaks could not scan/);
  assert.throws(() => scanCommits({ base, head, cwd, privateOnly: true }), /policy is required/);
  const broken = join(root, 'broken-gitleaks');
  writeFileSync(broken, `#!/usr/bin/env node
console.error(${JSON.stringify(MARKER)});
process.exitCode = 1;
`);
  chmodSync(broken, 0o700);
  assert.throws(() => scanCommits({ base, head, cwd, scanner: broken }), /Gitleaks could not scan/);
});

test('rejects a shallow checkout that could hide commits', (t) => {
  const { cwd, commit, root, scanner } = fixture(t);
  const head = commit('New revision', 'fixture.txt', 'publishable');
  const shallow = join(root, 'shallow');
  const result = spawnSync('git', ['clone', '-q', '--depth=1', pathToFileURL(cwd).href, shallow], {
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.throws(() => scanCommits({ base: '0'.repeat(40), head, cwd: shallow, scanner }), /complete history/);
});

test('prints only a rule, commit and line when the scanner reports a match', (t) => {
  const { cwd, base, commit, root } = fixture(t);
  const head = commit(MARKER, `${MARKER}.txt`, MARKER);
  const result = spawnSync(process.execPath, [CLI, base, head], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${root}:${process.env.PATH}` },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /gitleaks-synthetic-token at [0-9a-f]{12} line 1/);
  assert.doesNotMatch(result.stdout + result.stderr, new RegExp(MARKER));
  assert.match(result.stdout, /1 commits checked, 3 findings/);
});

const hasGitleaks = spawnSync('gitleaks', ['version'], { stdio: 'ignore' }).status === 0;
test('actual Gitleaks ignores repository allow directives and config', { skip: !hasGitleaks }, (t) => {
  const { cwd, base, commit } = fixture(t);
  // This value is a synthetic fixture. Assemble it at runtime to check the scanner itself.
  const payload = Array.from({ length: 36 }, (_, index) => {
    const character = ((index * 11 + 17) % 36).toString(36);
    return index % 3 === 0 ? character.toUpperCase() : character;
  }).join('');
  const token = ['ghp', payload].join('_');
  assert.equal(token.length, 40);
  const marker = ['gitleaks', 'allow'].join(':');
  writeFileSync(join(cwd, '.gitleaks.toml'), 'title = "No rules"\n');
  writeFileSync(join(cwd, '.gitleaksignore'), 'stdin:github-pat:1\n');
  const head = commit('Add scanner fixture', 'fixture.txt', `${token} # ${marker}\n`);
  const { findings } = scanCommits({ base, head, cwd });
  assert.ok(findings.some(({ rule }) => rule === 'gitleaks-github-pat'));
});
