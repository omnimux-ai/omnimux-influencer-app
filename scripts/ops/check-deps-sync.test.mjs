import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkDepsSync } from './check-deps-sync.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cliPath = resolve(here, 'check-deps-sync.mjs');

test('checkDepsSync passes when node_modules is a real directory matching all dependencies', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'starmiro-deps-ok-'));
  try {
    mkdirSync(join(tmp, 'node_modules', 'zustand'), { recursive: true });
    mkdirSync(join(tmp, 'node_modules', '@tanstack', 'react-query'), { recursive: true });
    writeFileSync(join(tmp, 'node_modules', 'zustand', 'package.json'), '{"name":"zustand"}');
    writeFileSync(
      join(tmp, 'node_modules', '@tanstack', 'react-query', 'package.json'),
      '{"name":"@tanstack/react-query"}',
    );
    writeFileSync(
      join(tmp, 'package.json'),
      JSON.stringify({
        dependencies: { zustand: '^5.0.0' },
        devDependencies: { '@tanstack/react-query': '^5.0.0' },
      }),
    );

    const res = checkDepsSync(tmp);
    assert.equal(res.ok, true, JSON.stringify(res.problems));
    assert.equal(res.checkedCount, 2);

    const cli = spawnSync('node', [cliPath, '--cwd', tmp], { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr);
    assert.match(cli.stdout, /check-deps: OK \(2 declared packages installed\)/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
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

    const staleCli = spawnSync('node', [cliPath, '--cwd', staleDir], { encoding: 'utf8' });
    assert.equal(staleCli.status, 1);
    assert.match(staleCli.stderr, /\[check-deps\] FAIL deps-out-of-sync/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
