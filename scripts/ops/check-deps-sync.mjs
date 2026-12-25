#!/usr/bin/env node
/**
 * Dependency sync gate for package.json / bun.lock vs local node_modules:
 *   1. Verifies local node_modules exists and is a real directory (not a symlink).
 *      Symlinked node_modules across worktrees breaks expo-router / Metro resolution.
 *   2. Verifies every package declared in package.json dependencies / devDependencies
 *      has an installed package manifest in node_modules/<pkg>/package.json.
 *   3. When bun.lock is present, verifies each installed declared package version
 *      matches the locked version in bun.lock.
 *
 * Usage:
 *   node scripts/ops/check-deps-sync.mjs [--cwd <dir>]
 */
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDiagnostics } from './diagnostics.mjs';
import { parseJsonc } from './repo-hygiene.mjs';

export function checkDepsSync(repoRoot = process.cwd()) {
  const root = resolve(repoRoot);
  const problems = [];

  const pkgPath = join(root, 'package.json');
  if (!existsSync(pkgPath)) {
    problems.push({
      rule: 'package-json-missing',
      target: 'package.json',
      observed: 'missing',
      constraint: 'Repository root must contain package.json.',
      fix: 'Run check-deps-sync from the repository or worktree root.',
    });
    return { ok: false, problems, checkedCount: 0 };
  }

  let pkg;
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  } catch (error) {
    problems.push({
      rule: 'package-json-invalid',
      target: 'package.json',
      observed: error instanceof Error ? error.message : String(error),
      constraint: 'package.json must be valid JSON.',
      fix: 'Repair JSON syntax errors in package.json.',
    });
    return { ok: false, problems, checkedCount: 0 };
  }

  const nodeModulesPath = join(root, 'node_modules');
  let nmStat = null;
  try {
    nmStat = lstatSync(nodeModulesPath);
  } catch {
    nmStat = null;
  }

  if (!nmStat) {
    problems.push({
      rule: 'node-modules-missing',
      target: 'node_modules',
      observed: 'missing',
      constraint: 'A local node_modules directory is required before running typecheck, lint, or tests.',
      fix: 'Run `bun install --frozen-lockfile` in this directory.',
    });
    return { ok: false, problems, checkedCount: 0 };
  }

  if (nmStat.isSymbolicLink()) {
    problems.push({
      rule: 'node-modules-symlinked',
      target: 'node_modules',
      observed: 'symbolic link',
      constraint: 'node_modules must be a real local directory (symlinks break expo-router / Metro resolution across worktrees).',
      fix: 'Remove the symlink (`rm node_modules`) and run `bun install --frozen-lockfile`.',
    });
    return { ok: false, problems, checkedCount: 0 };
  }

  if (!nmStat.isDirectory()) {
    problems.push({
      rule: 'node-modules-not-directory',
      target: 'node_modules',
      observed: 'non-directory',
      constraint: 'node_modules must be a directory.',
      fix: 'Remove the invalid node_modules entry and run `bun install --frozen-lockfile`.',
    });
    return { ok: false, problems, checkedCount: 0 };
  }

  const declared = {
    ...(pkg.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {}),
    ...(pkg.devDependencies && typeof pkg.devDependencies === 'object' ? pkg.devDependencies : {}),
  };
  const missing = [];
  const installedVersions = new Map();
  const names = Object.keys(declared).sort();

  for (const name of names) {
    const pkgManifest = join(nodeModulesPath, ...name.split('/'), 'package.json');
    if (!existsSync(pkgManifest)) {
      missing.push(name);
      continue;
    }
    try {
      const installed = JSON.parse(readFileSync(pkgManifest, 'utf8'));
      if (typeof installed?.version === 'string' && installed.version.trim()) {
        installedVersions.set(name, installed.version.trim());
      }
    } catch {
      installedVersions.set(name, '<invalid>');
    }
  }

  if (missing.length > 0) {
    problems.push({
      rule: 'deps-out-of-sync',
      target: 'node_modules',
      observed: `missing ${missing.length} declared package(s): ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ', ...' : ''}`,
      constraint: 'Every package declared in package.json must be installed in local node_modules.',
      fix: 'Run `bun install --frozen-lockfile` to sync dependencies with bun.lock.',
    });
  }

  const lockPath = join(root, 'bun.lock');
  if (existsSync(lockPath)) {
    let lock = null;
    try {
      lock = parseJsonc(readFileSync(lockPath, 'utf8'));
    } catch (error) {
      problems.push({
        rule: 'bunlock-invalid-jsonc',
        target: 'bun.lock',
        observed: error instanceof Error ? error.message : String(error),
        constraint: 'bun.lock must be valid JSONC.',
        fix: 'Restore or regenerate bun.lock cleanly with `bun install`.',
      });
    }

    if (lock && typeof lock === 'object' && lock.packages && typeof lock.packages === 'object') {
      const mismatches = [];
      for (const name of names) {
        if (!installedVersions.has(name)) continue;
        const entry = lock.packages[name];
        const spec = Array.isArray(entry) ? entry[0] : null;
        if (typeof spec !== 'string' || !spec.startsWith(`${name}@`)) continue;
        const lockedVersion = spec.slice(name.length + 1);
        const installedVersion = installedVersions.get(name);
        if (installedVersion !== lockedVersion) {
          mismatches.push(`${name}: installed=${installedVersion}, bun.lock=${lockedVersion}`);
        }
      }

      if (mismatches.length > 0) {
        problems.push({
          rule: 'deps-version-mismatch',
          target: 'node_modules',
          observed: mismatches.join('; '),
          constraint: 'Installed package versions in node_modules must match bun.lock.',
          fix: 'Run `bun install --frozen-lockfile` to sync dependencies with bun.lock.',
        });
      }
    }
  }

  return { ok: problems.length === 0, problems, checkedCount: names.length };
}

function parseCliArgs(argv) {
  let cwd = process.cwd();
  let help = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--cwd') {
      const next = argv[i + 1];
      if (!next) throw new Error('Missing directory after --cwd');
      cwd = next;
      i += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return { cwd, help };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    if (args.help) {
      console.log('Usage: node scripts/ops/check-deps-sync.mjs [--cwd <dir>]');
      process.exit(0);
    }
    const res = checkDepsSync(args.cwd);
    if (!res.ok) {
      console.error(formatDiagnostics('check-deps', res.problems));
      process.exit(1);
    }
    console.log(`check-deps: OK (${res.checkedCount} declared packages installed)`);
  } catch (error) {
    console.error(`[check-deps] ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
