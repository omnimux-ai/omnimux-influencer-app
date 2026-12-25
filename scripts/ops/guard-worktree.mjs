#!/usr/bin/env node
/**
 * scripts/ops/guard-worktree.mjs
 * PreToolUse Guard for omnimux-influencer-app (Antigravity + DSH / Claude Code).
 *
 * Enforces primary-checkout hygiene:
 *   - Primary checkout on `main` stays a clean read-only mirror of `origin/main`.
 *   - Tracked-file edits and new files in protected core dirs must run inside
 *     a linked worktree under `.worktrees/<task>` (created via `./scripts/ops/worktree.sh new <task>`).
 *   - Intercepts primary branch switches, direct commits on primary/main,
 *     non-ff merges on primary, direct pushes to main/upstream, and destructive resets
 *     with unpushed commits.
 *
 * Exemptions:
 *   - Linked worktree directories (verified against Git metadata + worktree registry)
 *   - Ephemeral/build/native dirs: node_modules, dist, .expo, ios, android, tmp, coverage, *.log
 *   - `.gitignore` / `.git/info/exclude` matched files (including local `.env` & `.dsh/hooks.local.json`)
 *   - Paths outside any Git repository, or inside an unrelated external Git repository (distinct `--git-common-dir`)
 */

import { spawnSync } from 'node:child_process';
import { lstatSync, realpathSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, posix, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WORKTREE_COMMAND = './scripts/ops/worktree.sh new <task>';

const scriptRepo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const EPHEMERAL_DIR_NAMES = new Set([
  'node_modules',
  'dist',
  '.expo',
  'tmp',
  'temp',
  '.tmp',
  '.cache',
  'coverage',
  'ios',
  'android',
]);

const EPHEMERAL_BASENAMES = new Set(['.DS_Store']);
const EPHEMERAL_SUFFIXES = ['.log', '.tsbuildinfo'];

/** Directories whose untracked additions would pollute the primary checkout. */
const PROTECTED_DIR_PREFIXES = [
  '.github/',
  '.agents/',
  '.githooks/',
  'app/',
  'src/',
  'modules/',
  'assets/',
  'scripts/',
  'docs/',
];

/** Always-on contract and config files at the repository root. */
const PROTECTED_ROOT_FILES = new Set([
  'AGENTS.md',
  'CLAUDE.md',
  'DESIGN.md',
  'README.md',
  'CONTRIBUTING.md',
  'LICENSE',
  'NOTICE',
  'SECURITY.md',
  'CODE_OF_CONDUCT.md',
  'package.json',
  'bun.lock',
  'app.config.ts',
  'bunfig.toml',
  'tsconfig.json',
  'eslint.config.js',
  '.gitignore',
  '.gitleaks.toml',
  '.dsh/hooks.json',
  '.dsh/hooks.local.json',
  '.agents/hooks.json',
]);

function canonicalTarget(fullPath) {
  let ancestor = resolve(fullPath);
  const missing = [];
  for (;;) {
    try {
      lstatSync(ancestor);
      return resolve(realpathSync(ancestor), ...missing);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      try {
        if (lstatSync(ancestor).isSymbolicLink()) throw new Error('Dangling symlink');
      } catch (statError) {
        if (statError.code !== 'ENOENT') throw statError;
      }
      const parent = dirname(ancestor);
      if (parent === ancestor) throw error;
      missing.unshift(relative(parent, ancestor));
      ancestor = parent;
    }
  }
}

function existingDirectory(fullPath) {
  let current = fullPath;
  for (;;) {
    try {
      return lstatSync(current).isDirectory() ? current : dirname(current);
    } catch (error) {
      if (error.code !== 'ENOENT' || dirname(current) === current) throw error;
      current = dirname(current);
    }
  }
}

function git(args, cwd, preserveEnvironment = false) {
  const env = { ...process.env };
  if (!preserveEnvironment) {
    for (const key of Object.keys(env)) {
      if (key.startsWith('GIT_')) delete env[key];
    }
    env.LC_ALL = 'C';
    env.LANGUAGE = 'C';
  }
  return spawnSync('git', args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function gitUnavailable(res) {
  return Boolean(res.error) || res.status === 128 || res.status == null;
}

function gitRoot(cwd, preserveEnvironment = false) {
  const res = git(['rev-parse', '--show-toplevel'], cwd, preserveEnvironment);
  if (gitUnavailable(res) || res.status !== 0) return '';
  return String(res.stdout || '').trim();
}

function normalizeCommonDir(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    return canonicalTarget(trimmed);
  } catch {
    return resolve(trimmed);
  }
}

function gitCommonDir(cwd) {
  if (!cwd) return '';
  const res = git(['rev-parse', '--path-format=absolute', '--git-common-dir'], cwd);
  if (gitUnavailable(res) || res.status !== 0) return '';
  return normalizeCommonDir(res.stdout);
}

function resolveGuardedCommonDir(cwd) {
  return gitCommonDir(cwd) || gitCommonDir(scriptRepo);
}

export function isWorktreePath(fullPath) {
  if (!fullPath) return false;
  try {
    const target = canonicalTarget(fullPath);
    const cwd = existingDirectory(target);
    const root = gitRoot(cwd);
    if (!root) return false;
    const query = (args) => {
      const result = git(args, cwd);
      if (result.status !== 0 || result.error) throw new Error('Git metadata unavailable');
      return result.stdout.trim();
    };
    const top = realpathSync(root);
    for (let parent = cwd; parent !== top; parent = dirname(parent)) {
      if (dirname(parent) === parent) return false;
      try {
        lstatSync(resolve(parent, '.git'));
        return false;
      } catch (error) {
        if (error.code !== 'ENOENT') return false;
      }
    }
    const gitDir = realpathSync(query(['rev-parse', '--absolute-git-dir']));
    const common = realpathSync(query(['rev-parse', '--path-format=absolute', '--git-common-dir']));
    if (gitDir === common || dirname(gitDir) !== resolve(common, 'worktrees')) return false;
    const marker = resolve(top, '.git');
    if (!lstatSync(marker).isFile()) return false;
    if (realpathSync(readFileSync(resolve(gitDir, 'gitdir'), 'utf8').trim()) !== marker) return false;
    const pointer = readFileSync(marker, 'utf8').trim();
    if (!pointer.startsWith('gitdir: ') || realpathSync(resolve(top, pointer.slice(8))) !== gitDir) return false;
    const registry = query(['worktree', 'list', '--porcelain', '-z']);
    return registry
      .split('\0\0')
      .some((record) => record.split('\0').some((field) => field === `worktree ${top}`));
  } catch {
    return false;
  }
}

export function isEphemeralPath(fullPath, cwd = '') {
  let inspectPath = String(fullPath || '');
  const detectedRoot = cwd ? gitRoot(cwd) : '';
  if (detectedRoot) {
    let canonicalRoot = detectedRoot;
    try {
      canonicalRoot = realpathSync(detectedRoot);
    } catch {
      // Fall back to raw gitRoot when realpath fails.
    }
    let candidatePath = inspectPath;
    try {
      candidatePath = canonicalTarget(inspectPath);
    } catch {
      // Fall back to raw path when canonicalTarget fails.
    }
    const normalizedRoot = String(canonicalRoot).replace(/\\/g, '/').replace(/\/+$/, '');
    const normalizedCandidate = String(candidatePath).replace(/\\/g, '/');
    if (normalizedCandidate === normalizedRoot) {
      inspectPath = '';
    } else if (normalizedCandidate.startsWith(normalizedRoot + '/')) {
      inspectPath = normalizedCandidate.slice(normalizedRoot.length + 1);
    }
  }
  const parts = inspectPath.split(/[\\/]/).filter(Boolean);
  if (parts.some((part) => EPHEMERAL_DIR_NAMES.has(part))) return true;
  const base = parts[parts.length - 1] || '';
  if (EPHEMERAL_BASENAMES.has(base)) return true;
  return EPHEMERAL_SUFFIXES.some((suffix) => base.endsWith(suffix));
}

export function isProtectedScope(fullPath, cwd) {
  const detectedRoot = cwd ? gitRoot(cwd) : '';
  const root = detectedRoot || cwd;
  const normalizedFull = String(fullPath || '').replace(/\\/g, '/');
  const normalizedRoot = String(root || '').replace(/\\/g, '/').replace(/\/+$/, '');

  let rel = normalizedFull;
  if (normalizedRoot && normalizedFull.startsWith(normalizedRoot + '/')) {
    rel = normalizedFull.slice(normalizedRoot.length + 1);
  } else if (normalizedFull.startsWith('/')) {
    const repoAnchor = detectedRoot || scriptRepo;
    const commonRes = git(['rev-parse', '--path-format=absolute', '--git-common-dir'], repoAnchor);
    const commonDir =
      !gitUnavailable(commonRes) && commonRes.status === 0
        ? String(commonRes.stdout || '').trim().replace(/\\/g, '/').replace(/\/+$/, '')
        : '';
    const repoBase = commonDir.endsWith('/.git') ? commonDir.slice(0, -'/.git'.length) : repoAnchor;
    const repoName = posix.basename(String(repoBase || '').replace(/\\/g, '/').replace(/\/+$/, ''));
    if (repoName && repoName !== '/' && repoName !== '.') {
      const marker = `/${repoName}/`;
      const idx = normalizedFull.lastIndexOf(marker);
      if (idx !== -1) {
        rel = normalizedFull.slice(idx + marker.length);
      }
    }
  }

  if (PROTECTED_DIR_PREFIXES.some((prefix) => rel.startsWith(prefix) || rel.includes('/' + prefix))) {
    return true;
  }
  if (PROTECTED_ROOT_FILES.has(rel) || Array.from(PROTECTED_ROOT_FILES).some((f) => rel.endsWith('/' + f))) {
    return true;
  }
  return false;
}

export function isGitIgnored(fullPath, cwd) {
  const root = gitRoot(cwd) || cwd;
  const res = git(['check-ignore', '-q', '--', fullPath], root);
  if (gitUnavailable(res)) return false;
  return res.status === 0;
}

function hasNoGitMetadata(cwd) {
  for (let parent = cwd; ; parent = dirname(parent)) {
    try {
      lstatSync(resolve(parent, '.git'));
      return false;
    } catch (error) {
      if (error.code !== 'ENOENT') return false;
    }
    if (dirname(parent) === parent) return true;
  }
}

function gitFileState(fullPath, cwd) {
  const discovery = git(['rev-parse', '--show-toplevel'], cwd);
  if (discovery.error || discovery.status !== 0) {
    const notRepo =
      !discovery.error &&
      discovery.status === 128 &&
      !String(discovery.stdout || '').trim() &&
      String(discovery.stderr || '').trim() ===
        'fatal: not a git repository (or any of the parent directories): .git';
    return notRepo && hasNoGitMetadata(cwd) ? 'non-git-target' : 'git-read-error';
  }
  const root = String(discovery.stdout || '').trim();
  if (!root) return 'git-read-error';
  const res = git(['ls-files', '--error-unmatch', '--', fullPath], root);
  if (res.error || ![0, 1].includes(res.status)) return 'git-read-error';
  return res.status === 0 ? 'tracked-file' : 'untracked-draft';
}

export function isGitTracked(fullPath, cwd) {
  const state = gitFileState(fullPath, cwd);
  return state === 'tracked-file' || state === 'git-read-error';
}

function toFullPath(filePath, cwd) {
  if (!filePath) return '';
  return filePath.startsWith('/') || isAbsolute(filePath) ? filePath : resolve(cwd, filePath);
}

export function getUnpushedCommits(cwd) {
  const root = gitRoot(cwd, true) || cwd;
  const res = git(['rev-list', 'origin/main..HEAD'], root, true);
  if (gitUnavailable(res) || res.status !== 0) return [];
  return String(res.stdout || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

function stripQuotedSpans(command) {
  return String(command)
    .replace(/\\"/g, '')
    .replace(/\\'/g, '')
    .replace(/"(?:[^"\\]|\\.)*"/g, ' ')
    .replace(/'(?:[^'\\]|\\.)*'/g, ' ');
}

function commandSegments(command) {
  return stripQuotedSpans(command)
    .split(/\s*(?:&&|\|\||;|\n)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function looksLikeGitInvocation(segment) {
  return /(?:^|\s)git(?:\s|$)/i.test(segment);
}

function stripHeredocBodies(command) {
  const lines = String(command).split('\n');
  const kept = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    kept.push(line);
    const marker = line.match(/<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/);
    if (!marker) continue;
    const delimiter = marker[2];
    const stripTabs = line.includes('<<-');
    for (i += 1; i < lines.length; i += 1) {
      const body = stripTabs ? lines[i].replace(/^\t+/, '') : lines[i];
      if (body.trim() === delimiter) {
        kept.push(lines[i]);
        break;
      }
    }
  }
  return kept.join('\n');
}

function shellTokens(command) {
  const tokens = [];
  let word = '';
  let quote = '';
  const flush = () => {
    if (word) {
      tokens.push(word);
      word = '';
    }
  };
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i];
    if (quote) {
      if (ch === quote) quote = '';
      else if (ch === '\\' && quote === '"' && i + 1 < command.length) {
        word += command[i + 1];
        i += 1;
      } else word += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '\\' && i + 1 < command.length) {
      word += command[i + 1];
      i += 1;
      continue;
    }
    if (ch === '\n') {
      flush();
      tokens.push(';');
      continue;
    }
    if (/\s/.test(ch)) {
      flush();
      continue;
    }
    if (ch === '&' && command[i + 1] === '>') {
      flush();
      tokens.push('>');
      i += 1;
      continue;
    }
    if (ch === '>' && command[i + 1] === '>') {
      flush();
      tokens.push('>>');
      i += 1;
      continue;
    }
    if (ch === '>') {
      if (/^\d+$/.test(word)) word = '';
      flush();
      tokens.push('>');
      continue;
    }
    if (';&|'.includes(ch)) {
      flush();
      tokens.push(ch);
      continue;
    }
    word += ch;
  }
  flush();
  return tokens;
}

const WRITE_ALL_ARGS = new Set(['mkdir', 'touch', 'tee', 'truncate']);
const WRITE_LAST_ARG = new Set(['cp', 'mv', 'install', 'ln', 'link', 'rsync']);

export function bashWriteTargets(command) {
  if (!command || typeof command !== 'string') return [];
  const targets = [];
  let segment = [];
  const flushSegment = () => {
    if (segment.length) collectSegmentWrites(segment, targets);
    segment = [];
  };
  for (const token of shellTokens(stripHeredocBodies(command))) {
    if (token === '&&' || token === '||' || token === ';' || token === '|' || token === '&') {
      flushSegment();
      continue;
    }
    segment.push(token);
  }
  flushSegment();
  return targets;
}

function collectSegmentWrites(tokens, targets) {
  const commandName = tokens[0] ? tokens[0].split('/').pop() : '';
  if (['bash', 'sh', 'zsh', 'dash', 'ksh'].includes(commandName)) {
    const scriptIndex = tokens.findIndex((token) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(token));
    if (scriptIndex !== -1 && tokens[scriptIndex + 1]) {
      targets.push(...bashWriteTargets(tokens[scriptIndex + 1]));
    }
    return;
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token !== '>' && token !== '>>') continue;
    const next = tokens[i + 1];
    if (!next || next === '&' || /^&\d+$/.test(next) || /^\d+$/.test(next)) continue;
    targets.push(next);
    i += 1;
  }

  const args = tokens
    .slice(1)
    .filter((token) => token !== '>' && token !== '>>' && !/^-/.test(token));

  if (commandName === 'dd') {
    for (const arg of tokens.slice(1)) {
      if (arg.startsWith('of=')) targets.push(arg.slice(3));
    }
    return;
  }
  if (commandName === 'sed') {
    const inPlace = tokens.slice(1).some((token) => token === '-i' || /^-[a-zA-Z]*i/.test(token));
    if (!inPlace) return;
    const files = args.filter((token) => !/^s?[/|#,]/.test(token) && !/^[0-9,$]+[dp]?$/.test(token));
    targets.push(...files);
    return;
  }
  if (WRITE_ALL_ARGS.has(commandName)) {
    targets.push(...args);
    return;
  }
  if (WRITE_LAST_ARG.has(commandName) && args.length) {
    targets.push(args[args.length - 1]);
  }
}

function classifyBashWriteTarget(target, cwd) {
  if (!target || target === '-' || target === '/dev/null' || target === '/dev/stdout') return null;
  if (target.startsWith('&') || target.startsWith('$') || target.includes('$(')) return null;
  const result = decideWrite({ filePath: target, cwd, toolName: 'write' });
  if (result.decision === 'allow') return null;
  return { decision: result.decision, reason: result.reason, fullPath: result.fullPath || target };
}

function looksLikePathspec(token) {
  if (token === '.' || token === '..') return true;
  if (token.startsWith('/') || token.startsWith('*') || token.endsWith('/')) return true;
  return /\.(ts|tsx|js|jsx|mjs|cjs|json|md|ya?ml|sh|css|scss|html|toml|ini|env|txt|png|webp|jpe?g|svg|lock)$/i.test(
    token,
  );
}

function checkoutSwitchTarget(segment) {
  const match = segment.match(/(?:^|\s)git\s[^&|;]*?\b(?:checkout|co)\s+([\s\S]*)$/i);
  if (!match) return null;
  const tokens = match[1].trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  let index = 0;
  while (index < tokens.length && tokens[index].startsWith('-')) {
    const flag = tokens[index].slice(1);
    if ('bBcC'.includes(flag)) {
      const next = tokens[index + 1];
      return next && !next.startsWith('-') ? next : null;
    }
    if (/[bBcC]/.test(flag)) return null;
    if (flag === '-') return null;
    index += 1;
  }
  if (index >= tokens.length) return null;
  const candidate = tokens[index];
  return looksLikePathspec(candidate) ? null : candidate;
}

function switchTarget(segment) {
  const match = segment.match(/(?:^|\s)git\s[^&|;]*?\b(?:switch|sw)\s+([\s\S]*)$/i);
  if (!match) return null;
  const tokens = match[1].trim().split(/\s+/).filter(Boolean);
  let index = 0;
  while (index < tokens.length && tokens[index].startsWith('-')) {
    const flag = tokens[index].slice(1);
    if ('cC'.includes(flag)) {
      const next = tokens[index + 1];
      return next && !next.startsWith('-') ? next : '-';
    }
    if (/[cC]/.test(flag)) return '-';
    if (flag === 'detach') return '-';
    index += 1;
  }
  if (index >= tokens.length) return null;
  return tokens[index];
}

export function isBranchSwitchCommand(command) {
  if (!command || typeof command !== 'string') return false;
  return commandSegments(command).some((seg) => {
    if (!looksLikeGitInvocation(seg)) return false;
    if (/(?:^|\s)git\s[^&|;]*?\b(?:checkout|co|switch|sw)(?=\s|$)/i.test(seg)) {
      const viaCheckout = checkoutSwitchTarget(seg);
      if (viaCheckout !== null) return true;
      const viaSwitch = switchTarget(seg);
      if (viaSwitch !== null) return true;
    }
    return false;
  });
}

function readHeadBranch(gitDir) {
  try {
    const head = readFileSync(resolve(gitDir, 'HEAD'), 'utf8').trim();
    const match = head.match(/^ref:\s*refs\/heads\/(.+)$/);
    return match ? match[1] : '';
  } catch {
    return '';
  }
}

function checkoutContext(cwd, gitGlobalArgs = []) {
  const query = (args) => {
    const res = git([...gitGlobalArgs, ...args], cwd);
    if (res.error || res.status !== 0) return '';
    return String(res.stdout || '').trim();
  };
  const gitDir = query(['rev-parse', '--absolute-git-dir']);
  const common = query(['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const primary = Boolean(gitDir) && Boolean(common) && canonicalTarget(gitDir) === canonicalTarget(common);
  return { gitDir, common, primary, branch: gitDir ? readHeadBranch(gitDir) : '' };
}

export function branchSwitchDenial({ branch, target }) {
  const override =
    '仅当确实要在主检出切分支时，可在命令前加 OMNIMUX_ALLOW_BRANCH_SWITCH=1 一次性放行；日常开发请走 worktree。';
  if (target === '-') {
    return [
      '【Starmiro 仓库 Hook】禁止在主目录执行 git switch --detach 或新建分支，主目录 HEAD 必须指向 main。',
      `正确流程：运行 ${WORKTREE_COMMAND} 创建并切入独立工作树，再在工作树内切分支。`,
      override,
    ].join('\n');
  }
  if (branch && target === branch) {
    return [
      `【Starmiro 仓库 Hook】主目录已处于 ${branch}，禁止就地切换或重建同名分支。`,
      `正确流程：运行 ${WORKTREE_COMMAND} 在独立工作树内操作分支。`,
      override,
    ].join('\n');
  }
  return [
    `【Starmiro 仓库 Hook】禁止在主目录切换分支（当前 ${branch || 'detached HEAD'}，目标 ${target}）。`,
    `正确流程：运行 ${WORKTREE_COMMAND} 创建并进入独立工作树后再切分支开发。`,
    override,
  ].join('\n');
}

export function isDestructiveResetCommand(command) {
  if (!command || typeof command !== 'string') return false;
  return commandSegments(command).some((seg) => {
    if (!looksLikeGitInvocation(seg)) return false;
    if (/\breset\b/i.test(seg) && /(?:^|\s)--hard\b/.test(seg)) return true;
    if (/\bcheckout\b/i.test(seg) && /(?:^|\s)-f\b/.test(seg)) return true;
    if (/\brestore\b/i.test(seg) && /--source=origin\/(?:main|master)\b/.test(seg)) return true;
    if (/\bclean\b/i.test(seg) && /(?:^|\s)-[a-z]*[fx]\b/i.test(seg)) return true;
    return false;
  });
}

function skipEnvPrefixIndex(tokens) {
  let idx = 0;
  while (idx < tokens.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx]) || tokens[idx] === 'env')) {
    idx += 1;
  }
  return idx;
}

function resolveCdTarget(tokens, currentCwd) {
  let idx = skipEnvPrefixIndex(tokens);
  const cmdName = tokens[idx] ? tokens[idx].split('/').pop() : '';
  if (cmdName !== 'cd') return null;
  idx += 1;
  while (idx < tokens.length && tokens[idx].startsWith('-')) {
    if (tokens[idx] === '--') {
      idx += 1;
      break;
    }
    if (tokens[idx] === '-') return null;
    idx += 1;
  }
  const dir = tokens[idx];
  if (!dir || dir.includes('$')) return null;
  return resolveGitCwd(currentCwd, dir);
}

function resolveGitCwd(baseCwd, dir) {
  const candidate = isAbsolute(dir) ? dir : resolve(baseCwd, dir);
  try {
    return canonicalTarget(candidate);
  } catch {
    return candidate;
  }
}

function commandTokenSegments(command, cwd) {
  const results = [];
  let segment = [];
  let runningCwd = cwd;
  let prevJoinOp = '';

  const flush = (nextJoinOp) => {
    const segCwd = runningCwd;
    if (segment.length) {
      const cmdIdx = skipEnvPrefixIndex(segment);
      const cmdName = segment[cmdIdx] ? segment[cmdIdx].split('/').pop() : '';
      if (['bash', 'sh', 'zsh', 'dash', 'ksh'].includes(cmdName)) {
        const scriptIdx = segment.findIndex((token, i) => i > cmdIdx && /^-[a-zA-Z]*c[a-zA-Z]*$/.test(token));
        if (scriptIdx !== -1 && segment[scriptIdx + 1]) {
          results.push(...commandTokenSegments(segment[scriptIdx + 1], segCwd));
        }
      }
      results.push({ tokens: segment, cwd: segCwd });
      if (prevJoinOp !== '|' && nextJoinOp !== '|') {
        const cdTarget = resolveCdTarget(segment, segCwd);
        if (cdTarget) runningCwd = cdTarget;
      }
    }
    segment = [];
    prevJoinOp = nextJoinOp;
  };

  const tokens = shellTokens(stripHeredocBodies(command));
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === '>' || token === '>>') {
      if (tokens[i + 1] === '&') {
        i += /^\d+$/.test(tokens[i + 2] || '') ? 2 : 1;
      } else if (i + 1 < tokens.length) {
        i += 1;
      }
      continue;
    }
    if (token === '&&' || token === '||' || token === ';' || token === '|' || token === '&') {
      flush(token);
      continue;
    }
    segment.push(token);
  }
  flush('');
  return results;
}

const GIT_GLOBAL_VALUE_FLAGS = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--super-prefix',
  '--config-env',
]);
const MERGE_VALUE_FLAGS = new Set([
  '-s',
  '--strategy',
  '-X',
  '--strategy-option',
  '-m',
  '-F',
  '--file',
  '--into-name',
  '--cleanup',
]);
const PUSH_VALUE_FLAGS = new Set(['--repo', '-o', '--push-option', '--receive-pack', '--exec']);

function parseGitSegment(tokens, cwd) {
  let idx = skipEnvPrefixIndex(tokens);
  const cmdName = tokens[idx] ? tokens[idx].split('/').pop() : '';
  if (cmdName.toLowerCase() !== 'git') return null;
  idx += 1;

  let effectiveCwd = cwd;
  const contextFlags = [];
  while (idx < tokens.length && tokens[idx].startsWith('-')) {
    const flag = tokens[idx];
    if (flag === '--') {
      idx += 1;
      break;
    }
    if (flag === '-C' && tokens[idx + 1]) {
      effectiveCwd = resolveGitCwd(effectiveCwd, tokens[idx + 1]);
      idx += 2;
      continue;
    }
    if (flag.startsWith('-C') && flag.length > 2) {
      effectiveCwd = resolveGitCwd(effectiveCwd, flag.slice(2));
      idx += 1;
      continue;
    }
    if ((flag === '--git-dir' || flag === '--work-tree') && tokens[idx + 1]) {
      contextFlags.push(flag, resolveGitCwd(effectiveCwd, tokens[idx + 1]));
      idx += 2;
      continue;
    }
    if (flag.startsWith('--git-dir=') || flag.startsWith('--work-tree=')) {
      const [key, val] = [flag.slice(0, flag.indexOf('=')), flag.slice(flag.indexOf('=') + 1)];
      contextFlags.push(`${key}=${resolveGitCwd(effectiveCwd, val)}`);
      idx += 1;
      continue;
    }
    if (flag.startsWith('-c') && flag.length > 2) {
      idx += 1;
      continue;
    }
    if (flag.includes('=')) {
      idx += 1;
      continue;
    }
    if (GIT_GLOBAL_VALUE_FLAGS.has(flag)) {
      idx += 2;
      continue;
    }
    idx += 1;
  }
  const sub = String(tokens[idx] || '').toLowerCase();
  return { sub, args: tokens.slice(idx + 1), cwd: effectiveCwd, contextFlags };
}

function collectPositionalArgs(args, valueFlags) {
  const positional = [];
  let stopFlags = false;
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (!stopFlags && token === '--') {
      stopFlags = true;
      continue;
    }
    if (!stopFlags && token.startsWith('-')) {
      if (valueFlags.has(token) && !token.includes('=')) i += 1;
      continue;
    }
    positional.push(token);
  }
  return positional;
}

function extractPushRepoFlags(args) {
  const repos = [];
  let stopFlags = false;
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (!stopFlags && token === '--') {
      stopFlags = true;
      continue;
    }
    if (!stopFlags && token.startsWith('--repo=')) {
      repos.push(token.slice('--repo='.length));
    } else if (!stopFlags && token === '--repo' && args[i + 1]) {
      repos.push(args[i + 1]);
      i += 1;
    }
  }
  return repos;
}

function isMainPushRefspec(spec, currentBranch = '') {
  const cleaned = String(spec || '').replace(/^\+/, '');
  const target = cleaned.includes(':') ? cleaned.split(':').pop() : cleaned;
  if (target === 'main' || target === 'refs/heads/main') return true;
  if (target === 'master' || target === 'refs/heads/master') return true;
  if (target === 'HEAD' && (currentBranch === 'main' || currentBranch === 'master')) return true;
  return false;
}

function decideGitMutationOrPush(command, cwd) {
  const guardedCommon = resolveGuardedCommonDir(cwd);
  for (const { tokens, cwd: segCwd } of commandTokenSegments(command, cwd)) {
    const gitCall = parseGitSegment(tokens, segCwd);
    if (!gitCall || !gitCall.sub) continue;

    if (gitCall.sub === 'push' || gitCall.sub === 'commit' || gitCall.sub === 'merge') {
      const ctx = checkoutContext(gitCall.cwd, gitCall.contextFlags);
      const targetCommon = normalizeCommonDir(ctx.common);
      if (guardedCommon && targetCommon && targetCommon !== guardedCommon) {
        continue;
      }

      if (gitCall.sub === 'push') {
        const explicitRepos = extractPushRepoFlags(gitCall.args);
        const positional = collectPositionalArgs(gitCall.args, PUSH_VALUE_FLAGS);
        const remote = positional[0] || '';
        const refspecs = explicitRepos.length > 0 ? positional : positional.slice(1);
        const upstreamCandidate = [...explicitRepos, remote].find(
          (name) => name === 'upstream' || name.startsWith('upstream/'),
        );
        if (upstreamCandidate) {
          return { decision: 'deny', reason: 'forbidden-upstream-push', target: upstreamCandidate };
        }
        if (gitCall.args.some((flag) => flag === '--all' || flag === '--mirror')) {
          return { decision: 'deny', reason: 'forbidden-main-push', target: '--all/--mirror' };
        }
        const mainRefspec = refspecs.find((spec) => isMainPushRefspec(spec, ctx.branch));
        if (mainRefspec) {
          return { decision: 'deny', reason: 'forbidden-main-push', target: mainRefspec };
        }
        if (refspecs.length === 0 && (ctx.branch === 'main' || ctx.branch === 'master')) {
          return { decision: 'deny', reason: 'forbidden-main-push', target: ctx.branch };
        }
        continue;
      }

      if (gitCall.sub === 'commit') {
        if (ctx.primary) {
          return { decision: 'deny', reason: 'forbidden-main-branch-commit' };
        }
        continue;
      }

      if (gitCall.sub === 'merge') {
        if (!ctx.primary) continue;
        const refs = collectPositionalArgs(gitCall.args, MERGE_VALUE_FLAGS);
        const hasFfOnly = gitCall.args.includes('--ff-only');
        const hasDisallowedFlag = gitCall.args.some((flag) => flag === '--no-ff' || flag === '--squash');
        const allowsOriginMain =
          hasFfOnly &&
          !hasDisallowedFlag &&
          refs.length > 0 &&
          refs.every((r) => r === 'origin/main' || r === 'origin/master');
        if (!allowsOriginMain) {
          return { decision: 'deny', reason: 'forbidden-main-branch-merge', target: refs.join(' ') || '(merge)' };
        }
      }
    }
  }
  return { decision: 'allow' };
}

export function decideBashCommand({ command, cwd }) {
  if (!command || typeof command !== 'string') return { decision: 'allow' };

  const gitMutationDecision = decideGitMutationOrPush(command, cwd);
  if (gitMutationDecision.decision === 'deny') {
    return gitMutationDecision;
  }

  if (isBranchSwitchCommand(command) && process.env.OMNIMUX_ALLOW_BRANCH_SWITCH !== '1') {
    const context = checkoutContext(cwd);
    if (context.primary) {
      const segments = commandSegments(command);
      const target =
        segments.map((seg) => checkoutSwitchTarget(seg)).find((t) => t !== null) ||
        segments.map((seg) => switchTarget(seg)).find((t) => t !== null) ||
        '-';
      return {
        decision: 'deny',
        reason: 'primary-checkout-branch-pinned',
        branch: context.branch,
        target,
      };
    }
  }

  const writeTargets = bashWriteTargets(command)
    .map((target) => classifyBashWriteTarget(target, cwd))
    .filter(Boolean);
  if (writeTargets.length) {
    return {
      decision: 'deny',
      reason: writeTargets[0].reason,
      bashWriteTargets: writeTargets.map((entry) => entry.fullPath),
    };
  }

  if (!isDestructiveResetCommand(command)) return { decision: 'allow' };

  const unpushed = getUnpushedCommits(cwd);
  if (unpushed.length > 0) {
    return {
      decision: 'deny',
      reason: 'unpushed-commits-at-risk',
      unpushedCount: unpushed.length,
      unpushedCommits: unpushed,
    };
  }
  return { decision: 'allow', reason: 'clean-upstream' };
}

const WRITE_TOOL_NAMES = new Set(['edit', 'write', 'edit_file', 'write_file', 'multiedit']);

export function decideWrite({ filePath, cwd, toolName }) {
  const rawName = String(toolName || '').toLowerCase();
  const name = rawName.replace(/^.*:/, '');
  if (!WRITE_TOOL_NAMES.has(name)) return { decision: 'allow' };

  const workspaceCwd = cwd;
  let fullPath = toFullPath(String(filePath || '').trim(), cwd);
  if (!fullPath) return { decision: 'allow' };
  try {
    fullPath = canonicalTarget(fullPath);
    cwd = existingDirectory(fullPath);
  } catch {
    return { decision: 'deny', fullPath, reason: 'unresolved-target' };
  }

  const guardedCommon = resolveGuardedCommonDir(workspaceCwd);
  const targetCommon = gitCommonDir(cwd);
  if (guardedCommon && targetCommon && targetCommon !== guardedCommon) {
    return { decision: 'allow', fullPath, reason: 'external-git-repo' };
  }

  if (isWorktreePath(fullPath)) {
    return { decision: 'allow', fullPath, reason: 'worktree-isolated' };
  }
  if (isEphemeralPath(fullPath, cwd)) {
    return { decision: 'allow', fullPath, reason: 'ephemeral' };
  }
  if (isGitIgnored(fullPath, cwd)) {
    return { decision: 'allow', fullPath, reason: 'gitignored' };
  }

  const state = gitFileState(fullPath, cwd);
  if (state === 'non-git-target') {
    return { decision: 'allow', fullPath, reason: state };
  }
  if (state === 'tracked-file' || state === 'git-read-error') {
    return { decision: 'deny', fullPath, reason: state };
  }
  if (isProtectedScope(fullPath, cwd)) {
    return { decision: 'deny', fullPath, reason: 'untracked-protected-scope' };
  }
  return { decision: 'allow', fullPath, reason: 'untracked-draft' };
}

function formatDenyReason(reason, extra = {}) {
  if (reason === 'unpushed-commits-at-risk') {
    return [
      `【Starmiro 仓库 Hook】拦截破坏性重置：检测到当前分支有 ${extra.unpushedCount || 0} 个尚未推送的本地提交。`,
      '请先推送工作分支开 PR（合并后运行 ./scripts/ops/worktree.sh ship <task> --pr <num>），或先打备份标签。',
    ].join('\n');
  }
  if (reason === 'primary-checkout-branch-pinned') {
    return branchSwitchDenial(extra);
  }
  if (reason === 'forbidden-main-branch-commit') {
    return [
      '【Starmiro 仓库 Hook】严禁在主目录直接执行 git commit！',
      `正确流程：请先运行 ${WORKTREE_COMMAND} 创建并切入独立工作树再提交。`,
    ].join('\n');
  }
  if (reason === 'forbidden-main-branch-merge') {
    return [
      '【Starmiro 仓库 Hook】严禁在主目录执行非 origin/main 的 git merge！',
      `被拦截目标：${extra.target || '未知分支'}`,
      '正确流程：主目录仅允许 git merge --ff-only origin/main；特性分支请通过 PR 并在工作树执行 ./scripts/ops/worktree.sh merge <task> 合并。',
    ].join('\n');
  }
  if (reason === 'forbidden-upstream-push') {
    return `【Starmiro 仓库 Hook】严禁直接推送到 ${extra.target || 'upstream'}，请推送特性分支至 origin 并提 PR。`;
  }
  if (reason === 'forbidden-main-push') {
    return `【Starmiro 仓库 Hook】严禁直接推送或强推 main（${extra.target || 'main'}），请通过特性分支与 PR 合并。`;
  }
  if (reason === 'git-read-error') {
    return [
      '【Starmiro 仓库 Hook】Git 状态读取失败，无法确认版本受控状态，保守拒绝写入。',
      'constraint: 仅在 Git 状态可验证且处于隔离工作树时允许写入。',
      `fix: 请先确认仓库 Git 状态正常，并通过 ${WORKTREE_COMMAND} 在独立工作树内操作。`,
    ].join('\n');
  }
  if (reason === 'unresolved-target') {
    return [
      '【Starmiro 仓库 Hook】目标路径无法安全解析，保守拒绝写入。',
      'constraint: 写入目标必须解析为有效的绝对路径或相对工作树路径。',
      `fix: 检查文件路径拼写或符号链接，并确保在 ${WORKTREE_COMMAND} 工作树内写入。`,
    ].join('\n');
  }
  if (reason === 'untracked-protected-scope') {
    return [
      '【Starmiro 仓库 Hook】严禁在主目录 app/、src/、assets/、scripts/、.agents/、.githooks/、.github/、docs/ 下直接新建文件！',
      `正确流程：请先运行 ${WORKTREE_COMMAND} 创建并进入独立工作树再修改。`,
    ].join('\n');
  }

  const viaBash = Array.isArray(extra.bashWriteTargets) && extra.bashWriteTargets.length > 0;
  return [
    viaBash
      ? '【Starmiro 仓库 Hook】这条 shell 命令会修改主目录中受保护或已跟踪文件，已被拦截。'
      : '【Starmiro 仓库 Hook】严禁在主目录直接修改已跟踪或受保护文件！',
    viaBash ? `命中目标：${extra.bashWriteTargets.join('、')}` : null,
    `正确流程：请先运行 ${WORKTREE_COMMAND} 创建独立工作树后再开发，并通过 ./scripts/ops/worktree.sh merge <task> 提交合并。`,
  ]
    .filter(Boolean)
    .join('\n');
}

function resolvePayloadCwd(reportedCwd) {
  if (isAbsolute(String(reportedCwd || ''))) {
    try {
      return canonicalTarget(String(reportedCwd));
    } catch {
      return scriptRepo;
    }
  }
  return scriptRepo;
}

export function handle(rawInput) {
  const input = JSON.parse(rawInput || '{}');
  const cwd = resolvePayloadCwd(input.cwd);

  // Antigravity hooks.json PreToolUse protocol: { toolCall: { name, args }, cwd, hookEventName }
  if (input && typeof input.toolCall === 'object' && input.toolCall !== null) {
    const rawName = String(input.toolCall.name || '').toLowerCase().replace(/^.*:/, '');
    const args = input.toolCall.args || {};

    let result = { decision: 'allow' };
    if (rawName === 'run_command' || rawName === 'bash') {
      const command = String(args.CommandLine || args.command || args.cmd || '').trim();
      result = decideBashCommand({ command, cwd });
    } else if (WRITE_TOOL_NAMES.has(rawName)) {
      const filePath = String(args.Path || args.file_path || args.path || '').trim();
      result = decideWrite({ filePath, cwd, toolName: rawName });
    }

    if (result.decision === 'deny') {
      return {
        decision: 'deny',
        reason: formatDenyReason(result.reason, result),
      };
    }
    return { decision: 'allow' };
  }

  // DSH / Claude Code PreToolUse protocol: { tool_name, tool_input, cwd, hook_event_name }
  const hookEventName = input.hook_event_name || 'PreToolUse';
  const rawTool = String(input.tool_name || '').toLowerCase();
  const toolName = rawTool.replace(/^.*:/, '');
  const toolInput = input.tool_input || {};

  const result =
    toolName === 'bash' || toolName === 'run_command'
      ? decideBashCommand({
          command: String(toolInput.command || toolInput.cmd || toolInput.CommandLine || '').trim(),
          cwd,
        })
      : decideWrite({
          filePath: String(toolInput.file_path || toolInput.path || toolInput.Path || '').trim(),
          cwd,
          toolName,
        });

  const output = {
    hookEventName,
    permissionDecision: result.decision,
  };
  if (result.decision === 'deny') {
    output.permissionDecisionReason = formatDenyReason(result.reason, result);
  }
  return { hookSpecificOutput: output };
}

function main() {
  let rawInput = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    rawInput += chunk;
  });
  process.stdin.on('end', () => {
    try {
      process.stdout.write(JSON.stringify(handle(rawInput)) + '\n');
    } catch (err) {
      process.stderr.write(`[guard-worktree error] ${err.message}\n`);
      const looksLikeAgy = rawInput.includes('"toolCall"');
      const fallback = looksLikeAgy
        ? { decision: 'allow' }
        : {
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: 'allow',
            },
          };
      process.stdout.write(JSON.stringify(fallback) + '\n');
    }
  });
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) main();
