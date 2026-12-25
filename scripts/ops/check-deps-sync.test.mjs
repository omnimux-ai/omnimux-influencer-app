import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkDepsSync } from './check-deps-sync.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');

test('checkDepsSync passes on current worktree when node_modules matches package.json', () => {
  const res = checkDepsSync(repoRoot);
  assert.equal(res.ok, true, JSON.stringify(res.problems));
  assert.ok(res.checkedCount > 0);
});

test('checkDepsSync fails with self-healing diagnostics on missing, symlinked, or stale node_modules', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'starmiro-deps-sync-'));
  try {
    const missingDir = join(tmp, 'missing');
    mkdirSync(missingDir);
    writeFileSync(
      join(missingDir, 'package.json'),
      JSON.stringify({ dependencies: { zustand: '^5.0.0' } }),
    );
    const missingRes = checkDepsSync(missingDir);
    assert.equal(missingRes.ok, false);
    assert.equal(missingRes.problems[0].rule, 'node-modules-missing');
    assert.match(missingRes.problems[0].fix, /bun install --frozen-lockfile/);

    const symlinkDir = join(tmp, 'symlinked');
    const sharedNm = join(tmp, 'shared-nm');
    mkdirSync(symlinkDir);
    mkdirSync(join(sharedNm, 'zustand'), { recursive: true });
    writeFileSync(join(sharedNm, 'zustand', 'package.json'), '{"name":"zustand"}');
    writeFileSync(
      join(symlinkDir, 'package.json'),
      JSON.stringify({ dependencies: { zustand: '^5.0.0' } }),
    );
    symlinkSync(sharedNm, join(symlinkDir, 'node_modules'));
    const symlinkRes = checkDepsSync(symlinkDir);
    assert.equal(symlinkRes.ok, false);
    assert.equal(symlinkRes.problems[0].rule, 'node-modules-symlinked');

    const staleDir = join(tmp, 'stale');
    mkdirSync(join(staleDir, 'node_modules', 'zustand'), { recursive: true });
    writeFileSync(join(staleDir, 'node_modules', 'zustand', 'package.json'), '{"name":"zustand"}');
    writeFileSync(
      join(staleDir, 'package.json'),
      JSON.stringify({
        dependencies: { zustand: '^5.0.0', 'expo-clipboard': '~58.0.4' },
      }),
    );
    const staleRes = checkDepsSync(staleDir);
    assert.equal(staleRes.ok, false);
    assert.equal(staleRes.problems[0].rule, 'deps-out-of-sync');
    assert.match(staleRes.problems[0].observed, /expo-clipboard/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
