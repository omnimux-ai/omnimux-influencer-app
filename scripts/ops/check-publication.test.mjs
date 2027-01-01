import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scanner = fileURLToPath(new URL('./check-publication.mjs', import.meta.url));
const marker = 'fictional-ceramics-lab';
const policy = JSON.stringify({
  repositories: [marker],
  suppliers: ['fictional-fir'],
  servicePrefixes: ['fictional-cabin/'],
  operationsPaths: ['fictional-gallery/fixtures'],
});

test('trusted check binds the live PR, rejects missing policy, and never prints PR data', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'publication-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'commit.gpgSign=false', ...args], { cwd, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.org');
  git('commit', '--allow-empty', '-qm', 'Base');
  const base = git('rev-parse', 'HEAD');
  git('commit', '--allow-empty', '-qm', 'Public documentation');
  const head = git('rev-parse', 'HEAD');

  function check(status, overrides = {}, configured = policy, expected = head) {
    const pr = {
      number: 12, state: 'open', title: 'Improve documentation', body: null,
      base: { ref: 'main', sha: base }, head: { sha: expected }, ...overrides,
    };
    const result = spawnSync(process.execPath, [scanner], {
      cwd, input: JSON.stringify(pr), encoding: 'utf8',
      env: { ...process.env, PUBLICATION_POLICY: configured, PR_NUMBER: '12', SCAN_BASE: base, SCAN_HEAD: expected },
    });
    assert.equal(result.status, status);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(marker));
  }

  check(0);
  // The live base may have advanced past the trusted workflow checkout.
  check(0, { base: { ref: 'main', sha: 'b'.repeat(40) } });
  check(1, { title: marker });
  check(1, { body: 'text\n' + marker });
  check(2, {}, '');
  check(2, {}, marker);
  check(2, { head: { sha: base } });
  check(2, { number: 13 });
  check(2, { state: 'closed' });
  check(2, { base: { ref: 'other', sha: base } });

  writeFileSync(join(cwd, 'fixture.txt'), marker);
  git('add', 'fixture.txt');
  git('commit', '-qm', 'Intermediate');
  git('rm', '-q', 'fixture.txt');
  git('commit', '-qm', 'Removed');
  const removed = git('rev-parse', 'HEAD');
  git('checkout', '-q', '--detach', base);
  check(1, {}, policy, removed);
});
