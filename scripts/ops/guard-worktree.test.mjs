import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { isProtectedScope } from './guard-worktree.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const guard = resolve(here, 'guard-worktree.mjs');
const repo = resolve(here, '..', '..');

function runDsh(toolName, cwd, toolInput, env) {
  const payload = JSON.stringify({
    hook_event_name: 'PreToolUse',
    tool_name: toolName,
    cwd,
    tool_input: toolInput,
  });
  const res = spawnSync('node', [guard], { input: payload, encoding: 'utf8', env: env || process.env });
  assert.equal(res.status, 0, `guard exited ${res.status}: ${res.stderr}`);
  return JSON.parse(res.stdout).hookSpecificOutput;
}

function runAgy(toolName, cwd, args, env) {
  const payload = JSON.stringify({
    hookEventName: 'PreToolUse',
    cwd,
    toolCall: {
      id: 'toolu_test',
      name: toolName,
      args,
    },
  });
  const res = spawnSync('node', [guard], { input: payload, encoding: 'utf8', env: env || process.env });
  assert.equal(res.status, 0, `guard exited ${res.status}: ${res.stderr}`);
  return JSON.parse(res.stdout);
}

const IS_PRIMARY_CHECKOUT = (() => {
  const common = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: repo,
    encoding: 'utf8',
  });
  const gitDir = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: repo, encoding: 'utf8' });
  return String(common.stdout || '').trim() === String(gitDir.stdout || '').trim();
})();

const PRIMARY_REPO_NAME = (() => {
  const res = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: repo,
    encoding: 'utf8',
  });
  const common = String(res.stdout || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
  const base = common.endsWith('/.git') ? common.slice(0, -'/.git'.length) : repo;
  return posix.basename(base.replace(/\\/g, '/').replace(/\/+$/, ''));
})();

const LINKED_WORKTREE = (() => {
  const rel = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: repo,
    encoding: 'utf8',
  });
  const gitDir = String(rel.stdout || '').trim();
  const dir = gitDir ? resolve(gitDir, '..', '.worktrees') : resolve(repo, '.worktrees');
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, '.git')))
      .map((entry) => entry.name)[0];
  } catch {
    return undefined;
  }
})();

test('guard handles current checkout state for DSH and Antigravity payloads', () => {
  const expected = IS_PRIMARY_CHECKOUT ? 'deny' : 'allow';

  assert.equal(runDsh('edit', repo, { file_path: 'AGENTS.md' }).permissionDecision, expected);
  assert.equal(runDsh('write', repo, { file_path: 'app/probe-screen.tsx' }).permissionDecision, expected);
  assert.equal(runDsh('bash', repo, { command: 'git commit -m "test"' }).permissionDecision, expected);

  const agyEdit = runAgy('edit_file', repo, { Path: resolve(repo, 'src/theme/tokens.ts') });
  assert.equal(agyEdit.decision, expected);
  assert.equal('hookSpecificOutput' in agyEdit, false);

  const agyWrite = runAgy('write_file', repo, { Path: resolve(repo, 'scripts/ops/probe.mjs') });
  assert.equal(agyWrite.decision, expected);

  const agyBash = runAgy('run_command', repo, { CommandLine: 'git switch -c feat/bad' });
  assert.equal(agyBash.decision, expected);

  if (LINKED_WORKTREE) {
    const wtRoot = resolve(repo, '..', '.worktrees', LINKED_WORKTREE);
    const inWorktreeTarget = existsSync(wtRoot)
      ? resolve(wtRoot, 'AGENTS.md')
      : resolve(repo, '.worktrees', LINKED_WORKTREE, 'AGENTS.md');
    assert.equal(runDsh('edit', repo, { file_path: inWorktreeTarget }).permissionDecision, 'allow');
    assert.equal(runAgy('edit_file', repo, { Path: inWorktreeTarget }).decision, 'allow');
  }
});

test('isProtectedScope covers mobile repo directories and dynamic repo markers', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'starmiro-scope-'));
  try {
    const nonGitDir = join(tmp, 'non-git');
    const customRepoDir = join(tmp, 'custom-checkout');
    mkdirSync(nonGitDir);
    mkdirSync(customRepoDir);
    execFileSync('git', ['init', '-q'], { cwd: customRepoDir, encoding: 'utf8' });

    assert.equal(isProtectedScope(`/alias/docs/${PRIMARY_REPO_NAME}/probe-draft.md`, nonGitDir), false);
    assert.equal(isProtectedScope(`/alias/other/${PRIMARY_REPO_NAME}/app/index.tsx`, nonGitDir), true);
    assert.equal(isProtectedScope(`/alias/other/${PRIMARY_REPO_NAME}/modules/starmiro-storekit/index.ts`, nonGitDir), true);
    assert.equal(isProtectedScope(`/alias/other/${PRIMARY_REPO_NAME}/.githooks/pre-commit`, nonGitDir), true);
    assert.equal(isProtectedScope(`/alias/other/${PRIMARY_REPO_NAME}/AGENTS.md`, nonGitDir), true);
    assert.equal(isProtectedScope(`/alias/other/${PRIMARY_REPO_NAME}/DESIGN.md`, nonGitDir), true);
    assert.equal(isProtectedScope(`/alias/other/${PRIMARY_REPO_NAME}/NOTICE`, nonGitDir), true);
    assert.equal(isProtectedScope(`/alias/other/${PRIMARY_REPO_NAME}/bunfig.toml`, nonGitDir), true);
    assert.equal(isProtectedScope('/alias/docs/custom-checkout/probe-draft.md', customRepoDir), false);
    assert.equal(isProtectedScope('/alias/other/custom-checkout/scripts/ops/x.mjs', customRepoDir), true);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('isolated primary vs linked worktree enforcement works for both DSH and Antigravity', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'starmiro-guard-iso-'));
  try {
    const isoPrimary = join(tmp, 'iso-primary');
    const isoWt = join(isoPrimary, '.worktrees', 'task-a');
    mkdirSync(isoPrimary);
    execFileSync('git', ['init', '-b', 'main', '-q'], { cwd: isoPrimary, encoding: 'utf8' });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: isoPrimary, encoding: 'utf8' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: isoPrimary, encoding: 'utf8' });
    mkdirSync(join(isoPrimary, 'app'), { recursive: true });
    writeFileSync(join(isoPrimary, 'AGENTS.md'), '# Agents\n');
    writeFileSync(join(isoPrimary, 'app/index.tsx'), 'export default function Home() { return null; }\n');
    writeFileSync(join(isoPrimary, '.gitignore'), 'node_modules/\ndist/\n.expo/\n.env\nios/\n');
    execFileSync('git', ['add', 'AGENTS.md', 'app/index.tsx', '.gitignore'], { cwd: isoPrimary, encoding: 'utf8' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: isoPrimary, encoding: 'utf8' });
    mkdirSync(join(isoPrimary, '.worktrees'));
    execFileSync('git', ['worktree', 'add', '-b', 'feat/task-a', isoWt, 'main'], {
      cwd: isoPrimary,
      encoding: 'utf8',
    });

    // Primary blocks tracked edits, protected-dir new files, branch switch, commit, merge, main push.
    assert.equal(runDsh('edit', isoPrimary, { file_path: 'AGENTS.md' }).permissionDecision, 'deny');
    assert.equal(runDsh('write', isoPrimary, { file_path: 'app/new-screen.tsx' }).permissionDecision, 'deny');
    assert.equal(runAgy('edit_file', isoPrimary, { Path: join(isoPrimary, 'app/index.tsx') }).decision, 'deny');
    assert.equal(runAgy('write_file', isoPrimary, { Path: join(isoPrimary, 'scripts/ops/x.mjs') }).decision, 'deny');
    assert.equal(runAgy('run_command', isoPrimary, { CommandLine: 'git commit -m "bad"' }).decision, 'deny');
    assert.equal(runAgy('run_command', isoPrimary, { CommandLine: 'git switch -c feat/other' }).decision, 'deny');
    assert.equal(runAgy('run_command', isoPrimary, { CommandLine: 'git merge feat/task-a' }).decision, 'deny');
    assert.equal(runDsh('bash', isoPrimary, { command: 'echo bad > app/index.tsx' }).permissionDecision, 'deny');
    assert.equal(
      runDsh('bash', isoPrimary, { command: 'bash -c "cat > scripts/ops/x.sh"' }).permissionDecision,
      'deny',
    );
    assert.equal(runDsh('bash', isoPrimary, { command: 'git push origin main' }).permissionDecision, 'deny');
    assert.equal(runDsh('bash', isoPrimary, { command: 'git push upstream feat/demo' }).permissionDecision, 'deny');

    // Primary explicitly allows gitignored, ephemeral, worktree tooling, and ff-only origin/main sync.
    assert.equal(runDsh('write', isoPrimary, { file_path: '.env' }).permissionDecision, 'allow');
    assert.equal(runAgy('write_file', isoPrimary, { Path: join(isoPrimary, 'ios/Podfile') }).decision, 'allow');
    assert.equal(
      runAgy('write_file', isoPrimary, { Path: join(isoPrimary, 'node_modules/pkg/index.js') }).decision,
      'allow',
    );
    assert.equal(runAgy('write_file', isoPrimary, { Path: '/tmp/outside-notes.md' }).decision, 'allow');
    assert.equal(
      runAgy('run_command', isoPrimary, { CommandLine: './scripts/ops/worktree.sh new next-task' }).decision,
      'allow',
    );
    assert.equal(
      runAgy('run_command', isoPrimary, { CommandLine: 'git pull --ff-only origin main' }).decision,
      'allow',
    );
    assert.equal(
      runDsh('bash', isoPrimary, { command: 'git merge --ff-only origin/main' }).permissionDecision,
      'allow',
    );

    // Worktree allows editing, writing, committing, and pushing feature branches, while still blocking push to main.
    assert.equal(runAgy('edit_file', isoPrimary, { Path: join(isoWt, 'app/index.tsx') }).decision, 'allow');
    assert.equal(runAgy('write_file', isoWt, { Path: 'scripts/ops/new.mjs' }).decision, 'allow');
    assert.equal(runAgy('run_command', isoWt, { CommandLine: 'git commit -m "feat: ok"' }).decision, 'allow');
    assert.equal(runAgy('run_command', isoWt, { CommandLine: 'git push -u origin feat/task-a' }).decision, 'allow');
    assert.equal(runAgy('run_command', isoWt, { CommandLine: 'git push origin main' }).decision, 'deny');
    assert.equal(
      runDsh('bash', isoPrimary, { command: 'cd .worktrees/task-a && git commit -m "ok"' }).permissionDecision,
      'allow',
    );
    assert.equal(
      runDsh('bash', isoWt, { command: 'cd ../.. && git commit -m "bad"' }).permissionDecision,
      'deny',
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('external unrelated git repositories are not blocked by guarded repo rules', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'starmiro-guard-ext-'));
  try {
    const isoPrimary = join(tmp, 'iso-primary');
    const externalRepo = join(tmp, 'external-skills-repo');
    mkdirSync(isoPrimary);
    execFileSync('git', ['init', '-b', 'main', '-q'], { cwd: isoPrimary, encoding: 'utf8' });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: isoPrimary, encoding: 'utf8' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: isoPrimary, encoding: 'utf8' });
    writeFileSync(join(isoPrimary, 'AGENTS.md'), '# Guarded\n');
    execFileSync('git', ['add', 'AGENTS.md'], { cwd: isoPrimary, encoding: 'utf8' });
    execFileSync('git', ['commit', '-m', 'init guarded'], { cwd: isoPrimary, encoding: 'utf8' });

    mkdirSync(join(externalRepo, 'scripts'), { recursive: true });
    execFileSync('git', ['init', '-b', 'main', '-q'], { cwd: externalRepo, encoding: 'utf8' });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: externalRepo, encoding: 'utf8' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: externalRepo, encoding: 'utf8' });
    writeFileSync(join(externalRepo, 'README.md'), '# External\n');
    execFileSync('git', ['add', 'README.md'], { cwd: externalRepo, encoding: 'utf8' });
    execFileSync('git', ['commit', '-m', 'init external'], { cwd: externalRepo, encoding: 'utf8' });

    assert.equal(
      runAgy('write_file', isoPrimary, { Path: join(externalRepo, 'skills/demo/scripts/helper.mjs') }).decision,
      'allow',
    );
    assert.equal(
      runDsh('write', isoPrimary, { file_path: join(externalRepo, 'scripts/helper.sh') }).permissionDecision,
      'allow',
    );
    assert.equal(
      runAgy('edit_file', isoPrimary, { Path: join(externalRepo, 'README.md') }).decision,
      'allow',
    );
    assert.equal(
      runDsh('bash', isoPrimary, { command: `echo ok > "${join(externalRepo, 'scripts/out.sh')}"` })
        .permissionDecision,
      'allow',
    );
    assert.equal(
      runAgy('run_command', isoPrimary, { CommandLine: `git -C "${externalRepo}" commit -m "ok"` }).decision,
      'allow',
    );
    assert.equal(
      runDsh('bash', isoPrimary, { command: `cd "${externalRepo}" && git push origin main` }).permissionDecision,
      'allow',
    );

    const escapeLink = join(externalRepo, 'escape-agents.md');
    symlinkSync(join(isoPrimary, 'AGENTS.md'), escapeLink);
    assert.equal(runAgy('edit_file', isoPrimary, { Path: escapeLink }).decision, 'deny');
    assert.equal(runAgy('write_file', isoPrimary, { Path: join(isoPrimary, 'scripts/ops/x.mjs') }).decision, 'deny');
    assert.equal(runAgy('edit_file', isoPrimary, { Path: join(isoPrimary, 'AGENTS.md') }).decision, 'deny');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
