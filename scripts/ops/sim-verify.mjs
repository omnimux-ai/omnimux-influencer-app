#!/usr/bin/env node
/**
 * sim-verify — Lease-tracked iOS Simulator, Metro, and GUI lifecycle manager.
 *
 * Subcommands:
 *   sim-verify.mjs up [--worktree <dir>] [--session <id>] [--port <n>] [--udid <uuid>]
 *                     [--create-device <name>] [--device-type <id>] [--runtime <id>]
 *                     [--edition <cn|global>] [--bundle-id <id>] [--launch]
 *                     [--erase-on-down] [--gui] [--no-metro] [--clear] [--ttl <sec>]
 *                     [--startup-timeout <sec>] [--no-auto-reap] [--json]
 *   sim-verify.mjs auth [<sessionId>] [--worktree <dir>] [--udid <uuid>] [--port <n>]
 *                       [--scheme <scheme>] [--edition <cn|global>] [--profile <main|low|revoked|readonly>]
 *                       [--keychain-service <svc>] [--keychain-account <acc>]
 *                       [--token-env <VAR>] [--timeout <sec>] [--no-open] [--json]
 *   sim-verify.mjs seed-media [<sessionId>] [--worktree <dir>] [--udid <uuid>]
 *                             [--fixtures-dir <dir>] [--set <core|compat|negative|all>] [--json]
 *   sim-verify.mjs privacy [<sessionId>] [--worktree <dir>] [--udid <uuid>]
 *                          --action <grant|revoke|reset> [--service <photos|photos-add|camera|all>]
 *                          [--bundle-id <id>] [--edition <cn|global>] [--json]
 *   sim-verify.mjs register-gui <sessionId> --pid <pid> [--cmd-match <str>] [--json]
 *   sim-verify.mjs register-proc <sessionId> --pid <pid> [--pgid <pgid>] [--port <n>]
 *                                [--label <str>] [--cmd-match <str>] [--json]
 *   sim-verify.mjs down [<sessionId>] [--worktree <dir>] [--all] [--keep-booted] [--erase] [--json]
 *   sim-verify.mjs status [--json]
 *   sim-verify.mjs reap [--dry-run] [--json]
 *   sim-verify.mjs prune-derived-data [--worktree <dir> | --orphans --repo-root <dir>]
 *                                     [--derived-data-dir <dir>] [--dry-run] [--json]
 */

import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SESSION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const DEFAULT_PORT_MIN = 8090;
const DEFAULT_PORT_MAX = 8199;
const DEFAULT_TTL_SECONDS = 1800;
const DEFAULT_STARTUP_TIMEOUT_SECONDS = 60;
const DEFAULT_AUTH_KEYCHAIN_SERVICE = 'dsh/omnimux-influencer-app/LIVE_QA_PAT';
export const AUTH_PROFILE_KEYCHAIN_SERVICES = {
  main: DEFAULT_AUTH_KEYCHAIN_SERVICE,
  low: 'dsh/omnimux-influencer-app/LIVE_QA_LOW_PAT',
  revoked: 'dsh/omnimux-influencer-app/LIVE_QA_REVOKED_PAT',
  readonly: 'dsh/omnimux-influencer-app/LIVE_QA_READONLY_PAT',
};
export const DEV_AUTH_REQUIRED_SCOPES = [
  'profile:read',
  'influencer_creation:read',
  'influencer_creation:write',
  'files:read',
  'files:write',
  'research:read',
];
const PRIVACY_ACTIONS = ['grant', 'revoke', 'reset'];
const PRIVACY_SERVICES = ['photos', 'photos-add', 'camera', 'all'];
const DEFAULT_AUTH_TIMEOUT_SECONDS = 20;
const MAX_DEV_AUTH_BAD_ATTEMPTS = 3;
const EXPO_BUNDLE_ID = 'host.exp.Exponent';
export const SIM_APP_CANDIDATES = [
  { edition: 'cn', bundleId: 'app.xingjingpai', scheme: 'xingjingpai' },
  { edition: 'global', bundleId: 'com.starmiro.app', scheme: 'starmiro' },
  { edition: 'expo', bundleId: EXPO_BUNDLE_ID, scheme: 'exp' },
];

const DEFAULT_DEVICEHUB_APP = '/Applications/Xcode.app/Contents/Applications/DeviceHub.app';
const DEFAULT_SIMULATOR_APP = '/Applications/Xcode.app/Contents/Developer/Applications/Simulator.app';

function getLeaseDir() {
  return resolve(process.env.OMNIMUX_SIM_LEASE_DIR || joinPath(tmpdir(), 'starmiro-sim-leases'));
}

function joinPath(...parts) {
  return resolve(...parts);
}

export function validateSessionId(sessionId) {
  if (typeof sessionId !== 'string' || !SESSION_ID_RE.test(sessionId)) {
    throw new Error(
      `invalid sessionId '${String(sessionId || '')}' (expected ${SESSION_ID_RE.source})`,
    );
  }
  return sessionId;
}

function positiveInt(raw, flagName) {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`${flagName} must be a positive integer (got '${raw}')`);
  }
  return num;
}

function canonicalPath(targetPath) {
  const abs = resolve(targetPath);
  try {
    if (existsSync(abs)) {
      return realpathSync(abs);
    }
  } catch {
    // Fall back to resolved path when target cannot be realpath'd.
  }
  return abs;
}

function makeSessionId() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = [
    d.getUTCFullYear(),
    pad(d.getUTCMonth() + 1),
    pad(d.getUTCDate()),
    pad(d.getUTCHours()),
    pad(d.getUTCMinutes()),
    pad(d.getUTCSeconds()),
  ].join('');
  return `sim-${stamp}-${randomBytes(2).toString('hex')}`;
}

export function isPidZombie(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  const res = spawnSync('ps', ['-p', String(pid), '-o', 'stat='], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (!res.error && res.status === 0) {
    const stat = String(res.stdout || '').trim();
    if (!stat) return true;
    return stat.startsWith('Z');
  }
  try {
    process.kill(pid, 0);
  } catch (err) {
    if (err && err.code === 'ESRCH') return true;
  }
  try {
    const statPath = `/proc/${pid}/stat`;
    if (existsSync(statPath)) {
      const content = readFileSync(statPath, 'utf8');
      const rparen = content.lastIndexOf(')');
      if (rparen !== -1) {
        const state = content.slice(rparen + 2).trim()[0];
        return state === 'Z';
      }
    }
  } catch {
    // Ignore /proc read errors.
  }
  return false;
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
  } catch (err) {
    if (err && err.code === 'EPERM') return true;
    return false;
  }
  return !isPidZombie(pid);
}

export function getProcessCommand(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return '';
  const res = spawnSync('ps', ['-p', String(pid), '-o', 'command='], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (!res.error && res.status === 0) {
    const out = String(res.stdout || '').trim();
    if (out) return out;
  }
  try {
    const procPath = `/proc/${pid}/cmdline`;
    if (existsSync(procPath)) {
      return readFileSync(procPath, 'utf8').replace(/\0+/g, ' ').trim();
    }
  } catch {
    // Ignore /proc read errors on non-Linux hosts.
  }
  return '';
}

export function listAllProcesses() {
  const res = spawnSync('ps', ['-axo', 'pid=,pgid=,ppid=,command='], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.error || res.status !== 0) return [];
  const rows = [];
  for (const rawLine of String(res.stdout || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/);
    if (!match) continue;
    rows.push({
      pid: Number(match[1]),
      pgid: Number(match[2]),
      ppid: Number(match[3]),
      command: match[4],
    });
  }
  return rows;
}

function getAncestorContext() {
  const rows = listAllProcesses();
  const ppidByPid = new Map(rows.map((r) => [r.pid, r.ppid]));
  const pgidByPid = new Map(rows.map((r) => [r.pid, r.pgid]));
  const ancestors = new Set([process.pid]);
  let cur = process.ppid;
  let guard = 0;
  while (Number.isInteger(cur) && cur > 1 && !ancestors.has(cur) && guard < 64) {
    ancestors.add(cur);
    cur = ppidByPid.get(cur) || 0;
    guard += 1;
  }
  const ancestorPgids = new Set();
  for (const pid of ancestors) {
    const pgid = pgidByPid.get(pid);
    if (Number.isInteger(pgid) && pgid > 1) {
      ancestorPgids.add(pgid);
    }
  }
  return { ancestors, ancestorPgids };
}

function getAncestorPidSet() {
  return getAncestorContext().ancestors;
}

function sleepMs(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function commandMatches(cmd, patterns) {
  if (!patterns || patterns.length === 0) return true;
  if (!cmd) return false;
  const lower = cmd.toLowerCase();
  return patterns.some((pat) => pat && lower.includes(String(pat).toLowerCase()));
}

function sendSignalSafe(target, signal) {
  try {
    process.kill(target, signal);
    return true;
  } catch (err) {
    if (err && err.code === 'ESRCH') return false;
    return false;
  }
}

function listListeningPidsOnPort(port) {
  if (!Number.isInteger(port) || port <= 0) return [];
  const res = spawnSync('lsof', ['-tiTCP:' + String(port), '-sTCP:LISTEN'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.error || res.status !== 0) return [];
  return String(res.stdout || '')
    .split(/\s+/)
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

export async function terminatePidVerified({
  pid,
  pgid = 0,
  cmdMatch = '',
  fallbackMatches = [],
  sigtermGraceMs = 1500,
  sigkillWaitMs = 2000,
  label = 'process',
  warn = () => {},
}) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return { ok: true, alreadyDead: true };
  }
  if (!isPidAlive(pid)) {
    return { ok: true, alreadyDead: true };
  }

  const patterns = [];
  if (Array.isArray(cmdMatch)) patterns.push(...cmdMatch.filter(Boolean));
  else if (cmdMatch) patterns.push(cmdMatch);
  for (const pat of fallbackMatches) {
    if (pat && !patterns.includes(pat)) patterns.push(pat);
  }

  const liveCmd = getProcessCommand(pid);
  if (patterns.length > 0 && liveCmd && !commandMatches(liveCmd, patterns)) {
    warn(
      `skipping PID ${pid} (${label}): live command '${liveCmd}' does not match expected '${patterns.join('|')}' (PID reuse guard)`,
    );
    return { ok: true, skippedPidReuse: true };
  }

  if (Number.isInteger(pgid) && pgid > 1) {
    sendSignalSafe(-pgid, 'SIGTERM');
  }
  sendSignalSafe(pid, 'SIGTERM');

  const termDeadline = Date.now() + sigtermGraceMs;
  while (Date.now() < termDeadline) {
    if (!isPidAlive(pid)) {
      return { ok: true, signal: 'SIGTERM' };
    }
    await sleepMs(100);
  }

  if (Number.isInteger(pgid) && pgid > 1) {
    sendSignalSafe(-pgid, 'SIGKILL');
  }
  sendSignalSafe(pid, 'SIGKILL');

  const killDeadline = Date.now() + sigkillWaitMs;
  while (Date.now() < killDeadline) {
    if (!isPidAlive(pid)) {
      return { ok: true, signal: 'SIGKILL' };
    }
    await sleepMs(100);
  }

  if (!isPidAlive(pid)) {
    return { ok: true, signal: 'SIGKILL' };
  }
  return {
    ok: false,
    error: `${label} PID ${pid} remained alive after SIGKILL`,
  };
}

function looksLikeDevServerCommand(cmd) {
  const serverRe = /(?:^|[\s/])(?:expo(?:-cli)?|metro|react-native)(?:\b|\/)|@expo\/cli|\bhttp\.server\b|\bserve\b/i;
  if (serverRe.test(cmd)) return true;
  const extra = String(process.env.OMNIMUX_SIM_STRAY_MATCH || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const lower = cmd.toLowerCase();
  return extra.some((kw) => lower.includes(kw.toLowerCase()));
}

function worktreePathAliases(wt) {
  if (!wt) return [];
  const raw = resolve(wt);
  const canon = canonicalPath(raw);
  const aliases = [];
  const addAlias = (p) => {
    const cleaned = String(p || '').replace(/\/+$/, '');
    if (cleaned && !aliases.includes(cleaned)) aliases.push(cleaned);
  };
  for (const candidate of [raw, canon]) {
    addAlias(candidate);
    if (/^\/private\/(?:var|tmp|etc)(?:\/|$)/.test(candidate)) {
      addAlias(candidate.slice('/private'.length));
    } else if (/^\/(?:var|tmp|etc)(?:\/|$)/.test(candidate)) {
      addAlias('/private' + candidate);
    }
  }
  return aliases;
}

export function findWorktreeStrayPids(worktreePaths, excludePids = new Set()) {
  const prefixes = [];
  for (const wt of Array.isArray(worktreePaths) ? worktreePaths : [worktreePaths]) {
    for (const alias of worktreePathAliases(wt)) {
      if (!prefixes.includes(alias)) prefixes.push(alias);
    }
  }
  if (prefixes.length === 0) return [];

  const ancestors = getAncestorPidSet();
  const rows = listAllProcesses();
  const matches = [];

  for (const row of rows) {
    if (ancestors.has(row.pid) || excludePids.has(row.pid)) continue;
    const cmd = row.command;
    const lower = cmd.toLowerCase();
    // Never target sim-verify itself or shell/git maintenance commands.
    if (lower.includes('sim-verify.mjs') || lower.includes('worktree.sh')) continue;
    const referencesWorktree = prefixes.some((prefix) => {
      let idx = cmd.indexOf(prefix);
      while (idx !== -1) {
        const nextChar = cmd[idx + prefix.length] || '';
        if (nextChar === '' || nextChar === '/' || /\s|"|'/.test(nextChar)) {
          return true;
        }
        idx = cmd.indexOf(prefix, idx + 1);
      }
      return false;
    });
    if (!referencesWorktree) continue;
    if (!looksLikeDevServerCommand(cmd)) continue;
    matches.push(row);
  }
  return matches;
}

function runSimctl(args, { allowFail = false } = {}) {
  const customBin = process.env.OMNIMUX_SIMCTL_BIN;
  const bin = customBin || 'xcrun';
  const finalArgs = customBin ? args : ['simctl', ...args];
  const res = spawnSync(bin, finalArgs, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.error) {
    if (allowFail) return { ok: false, stdout: '', stderr: res.error.message };
    throw new Error(`failed to invoke ${bin} ${finalArgs.join(' ')}: ${res.error.message}`);
  }
  if (res.status !== 0 && !allowFail) {
    const errText = (res.stderr || res.stdout || '').trim();
    throw new Error(`${bin} ${finalArgs.join(' ')} exited ${res.status}: ${errText}`);
  }
  return {
    ok: res.status === 0,
    status: res.status,
    stdout: String(res.stdout || ''),
    stderr: String(res.stderr || ''),
  };
}

function listSimDevices() {
  const res = runSimctl(['list', 'devices', '-j'], { allowFail: true });
  if (!res.ok) return null;
  try {
    const parsed = JSON.parse(res.stdout);
    const devices = [];
    for (const [runtime, list] of Object.entries(parsed.devices || {})) {
      if (!Array.isArray(list)) continue;
      for (const dev of list) {
        devices.push({ ...dev, runtime });
      }
    }
    return devices;
  } catch {
    return null;
  }
}

function getDeviceState(udid) {
  const devices = listSimDevices();
  if (!devices) return null;
  const found = devices.find((d) => d.udid === udid);
  return found ? found.state : null;
}

function decodeXmlEntities(text) {
  return String(text).replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|amp|lt|gt|quot|apos);/g, (m, dec, hex) => {
    if (dec || hex) {
      const cp = dec ? Number(dec) : Number.parseInt(hex, 16);
      if (!Number.isInteger(cp) || cp < 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        return m;
      }
      return String.fromCodePoint(cp);
    }
    switch (m) {
      case '&amp;':
        return '&';
      case '&lt;':
        return '<';
      case '&gt;':
        return '>';
      case '&quot;':
        return '"';
      case '&apos;':
        return "'";
      default:
        return m;
    }
  });
}

function extractXmlWorkspacePath(xml) {
  const match = String(xml).match(/<key>\s*WorkspacePath\s*<\/key>\s*<string>([^<]*)<\/string>/);
  if (!match) return null;
  const decoded = decodeXmlEntities(match[1]).trim();
  return decoded || null;
}

export function parsePlistWorkspacePath(plistPath) {
  let st;
  try {
    st = lstatSync(plistPath);
  } catch {
    return null;
  }
  if (st.isSymbolicLink() || !st.isFile()) return null;

  let buf;
  try {
    buf = readFileSync(plistPath);
  } catch {
    return null;
  }

  if (buf.subarray(0, 6).toString('ascii') === 'bplist') {
    const res = spawnSync('plutil', ['-convert', 'xml1', '-o', '-', plistPath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (res.error || res.status !== 0) return null;
    return extractXmlWorkspacePath(res.stdout);
  }

  return extractXmlWorkspacePath(buf.toString('utf8'));
}

function pathEntryExists(targetPath) {
  try {
    lstatSync(targetPath);
    return true;
  } catch {
    return false;
  }
}

export function pruneDerivedData({
  worktree = '',
  repoRoot = '',
  orphans = false,
  derivedDataDir = '',
  dryRun = false,
} = {}) {
  const hasWorktree = Boolean(worktree);
  const hasOrphans = Boolean(orphans);
  const hasRepoRoot = Boolean(repoRoot);

  if (hasWorktree && (hasOrphans || hasRepoRoot)) {
    throw new Error('--worktree cannot be combined with --orphans or --repo-root');
  }
  if (hasOrphans && !hasRepoRoot) {
    throw new Error('--orphans requires --repo-root <dir>');
  }
  if (hasRepoRoot && !hasOrphans) {
    throw new Error('--repo-root requires --orphans');
  }
  if (!hasWorktree && !hasOrphans) {
    throw new Error('prune-derived-data requires --worktree <dir> or --orphans --repo-root <dir>');
  }

  const baseDir = resolve(
    derivedDataDir ||
      process.env.OMNIMUX_XCODE_DERIVED_DATA_DIR ||
      join(homedir(), 'Library', 'Developer', 'Xcode', 'DerivedData'),
  );
  const mode = hasOrphans ? 'orphans' : 'worktree';
  const matched = [];
  const removed = [];
  const skipped = [];
  const errors = [];

  if (hasOrphans && !existsSync(resolve(repoRoot))) {
    throw new Error(`repo root does not exist: ${resolve(repoRoot)}`);
  }

  if (!existsSync(baseDir)) {
    return { derivedDataDir: baseDir, dryRun: Boolean(dryRun), mode, matched, removed, skipped, errors };
  }

  const canonBase = canonicalPath(baseDir).replace(/\/+$/, '');
  const wtAliases = hasWorktree ? worktreePathAliases(worktree) : [];
  const repoAliases = hasOrphans ? worktreePathAliases(repoRoot) : [];

  const matchesWorkspace = (workspacePath) => {
    const wsAliases = worktreePathAliases(workspacePath);
    if (hasWorktree) {
      return wsAliases.some((ws) => wtAliases.some((wt) => ws === wt || ws.startsWith(`${wt}/`)));
    }
    const repoBase = resolve(repoRoot);
    for (const ws of wsAliases) {
      for (const repoAlias of repoAliases) {
        const prefix = `${repoAlias}/.worktrees/`;
        if (!ws.startsWith(prefix)) continue;
        const rest = ws.slice(prefix.length);
        const task = rest.split('/')[0];
        if (!task || task === '.' || task === '..') continue;
        if (!pathEntryExists(join(repoBase, '.worktrees', task))) {
          return true;
        }
      }
    }
    return false;
  };

  for (const entry of readdirSync(baseDir, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || !entry.isDirectory() || entry.name.endsWith('.noindex')) {
      continue;
    }
    const entryPath = join(baseDir, entry.name);
    let st;
    try {
      st = lstatSync(entryPath);
    } catch {
      continue;
    }
    if (st.isSymbolicLink() || !st.isDirectory()) continue;

    const canonEntry = canonicalPath(entryPath).replace(/\/+$/, '');
    if (!canonEntry.startsWith(`${canonBase}/`) || dirname(canonEntry) !== canonBase) {
      skipped.push({ name: entry.name, path: entryPath, reason: 'outside-derived-data-root' });
      continue;
    }

    const workspacePath = parsePlistWorkspacePath(join(entryPath, 'info.plist'));
    if (!workspacePath) continue;
    if (!matchesWorkspace(workspacePath)) continue;

    const item = { name: entry.name, path: entryPath, workspacePath };
    matched.push(item);
    if (!dryRun) {
      try {
        rmSync(entryPath, { recursive: true, force: true });
        removed.push(item);
      } catch (err) {
        errors.push(`${entryPath}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  return { derivedDataDir: baseDir, dryRun: Boolean(dryRun), mode, matched, removed, skipped, errors };
}

function parseVersionTuple(text) {
  return String(text || '')
    .split('.')
    .map((n) => Number.parseInt(n, 10))
    .filter((n) => Number.isFinite(n));
}

function compareVersionsDesc(a, b) {
  const va = parseVersionTuple(a);
  const vb = parseVersionTuple(b);
  const len = Math.max(va.length, vb.length);
  for (let i = 0; i < len; i += 1) {
    const da = va[i] || 0;
    const db = vb[i] || 0;
    if (da !== db) return db - da;
  }
  return 0;
}

function resolveCreateDeviceSpec(deviceTypeFlag, runtimeFlag) {
  let runtime = runtimeFlag ? String(runtimeFlag).trim() : '';
  let deviceType = deviceTypeFlag ? String(deviceTypeFlag).trim() : '';
  let chosenRuntimeObj = null;

  if (!runtime || !deviceType) {
    const rtRes = runSimctl(['list', 'runtimes', '-j'], { allowFail: Boolean(runtime) });
    if (rtRes.ok) {
      try {
        const parsed = JSON.parse(rtRes.stdout || '{}');
        const allRuntimes = Array.isArray(parsed.runtimes) ? parsed.runtimes : [];
        if (runtime) {
          chosenRuntimeObj =
            allRuntimes.find((r) => r && (r.identifier === runtime || r.name === runtime)) || null;
        } else {
          const iosRuntimes = allRuntimes
            .filter((r) => {
              if (!r || r.isAvailable === false) return false;
              const id = String(r.identifier || '');
              const name = String(r.name || '');
              return id.includes('.iOS-') || /^iOS\b/i.test(name);
            })
            .sort((a, b) => compareVersionsDesc(a.version || a.name, b.version || b.name));
          if (iosRuntimes.length === 0) {
            throw new Error('no available iOS simulator runtime found; pass --runtime <identifier>');
          }
          chosenRuntimeObj = iosRuntimes[0];
          runtime = String(chosenRuntimeObj.identifier || '');
        }
      } catch (err) {
        if (!runtime) throw err;
      }
    } else if (!runtime) {
      throw new Error('no available iOS simulator runtime found; pass --runtime <identifier>');
    }
  }

  if (!deviceType) {
    const supported = Array.isArray(chosenRuntimeObj?.supportedDeviceTypes)
      ? chosenRuntimeObj.supportedDeviceTypes
      : [];
    const iphoneSupported = supported.filter((d) => String(d?.name || d?.identifier || '').includes('iPhone'));
    if (iphoneSupported.length > 0) {
      deviceType = String(iphoneSupported[0].identifier || '');
    } else {
      const dtRes = runSimctl(['list', 'devicetypes', '-j']);
      const parsed = JSON.parse(dtRes.stdout || '{}');
      const candidates = (Array.isArray(parsed.devicetypes) ? parsed.devicetypes : []).filter((d) =>
        String(d?.name || d?.identifier || '').includes('iPhone'),
      );
      if (candidates.length === 0) {
        throw new Error('no iPhone simulator device type found; pass --device-type <identifier>');
      }
      deviceType = String(candidates[0].identifier || '');
    }
  }

  if (!runtime || !deviceType) {
    throw new Error('failed to resolve simulator deviceType or runtime for --create-device');
  }
  return { deviceType, runtime };
}

function leaseFilePath(leaseDir, sessionId) {
  validateSessionId(sessionId);
  return resolve(leaseDir, `${sessionId}.json`);
}

function writeLeaseAtomic(leasePath, lease) {
  mkdirSync(dirname(leasePath), { recursive: true });
  const tmpPath = `${leasePath}.tmp.${process.pid}.${randomBytes(4).toString('hex')}`;
  writeFileSync(tmpPath, JSON.stringify(lease, null, 2) + '\n', 'utf8');
  renameSync(tmpPath, leasePath);
}

function readAllLeases(leaseDir) {
  if (!existsSync(leaseDir)) return [];
  const entries = readdirSync(leaseDir, { withFileTypes: true });
  const leases = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!entry.name.endsWith('.json') || entry.name.includes('.tmp.')) continue;
    const fullPath = resolve(leaseDir, entry.name);
    try {
      const data = JSON.parse(readFileSync(fullPath, 'utf8'));
      if (data && typeof data === 'object' && typeof data.sessionId === 'string') {
        leases.push({ lease: data, leasePath: fullPath });
      }
    } catch {
      // Skip malformed/partial lease files.
    }
  }
  return leases;
}

export function shouldReapLease(lease, nowMs = Date.now(), checks = {}) {
  if (!lease || typeof lease !== 'object') return { reap: true, reason: 'invalid-lease' };
  const expiresMs = Date.parse(lease.expiresAt || '');
  if (Number.isFinite(expiresMs) && expiresMs <= nowMs) {
    return { reap: true, reason: 'expired' };
  }
  const worktreeExists =
    typeof checks.worktreeExists === 'boolean'
      ? checks.worktreeExists
      : Boolean(lease.worktree && existsSync(lease.worktree));
  if (!worktreeExists) {
    return { reap: true, reason: 'missing-worktree' };
  }
  if (Number.isInteger(lease.metroPid) && lease.metroPid > 0) {
    const metroAlive =
      typeof checks.metroAlive === 'boolean' ? checks.metroAlive : isPidAlive(lease.metroPid);
    if (!metroAlive) {
      return { reap: true, reason: 'metro-dead' };
    }
  }
  return { reap: false, reason: 'active' };
}

function isTcpPortFree(port, host = '127.0.0.1') {
  return new Promise((resolvePromise) => {
    const server = createServer();
    server.unref();
    server.once('error', () => resolvePromise(false));
    server.listen(port, host, () => {
      server.close(() => resolvePromise(true));
    });
  });
}

export async function chooseFreePort({
  leaseDir = getLeaseDir(),
  minPort = DEFAULT_PORT_MIN,
  maxPort = DEFAULT_PORT_MAX,
  host = '127.0.0.1',
} = {}) {
  const reservedPorts = new Set();
  for (const { lease } of readAllLeases(leaseDir)) {
    if (Number.isInteger(lease.port) && lease.port > 0) {
      reservedPorts.add(lease.port);
    }
  }
  for (let port = minPort; port <= maxPort; port += 1) {
    if (reservedPorts.has(port)) continue;
    if (await isTcpPortFree(port, host)) {
      return port;
    }
  }
  throw new Error(`no free TCP port found in range ${minPort}..${maxPort}`);
}

function probeHttpStatus(port, host = '127.0.0.1') {
  return new Promise((resolvePromise) => {
    const req = httpRequest(
      {
        host,
        port,
        path: '/status',
        method: 'GET',
        timeout: 1000,
      },
      (res) => {
        res.resume();
        resolvePromise(res.statusCode === 200);
      },
    );
    req.on('error', () => resolvePromise(false));
    req.on('timeout', () => {
      req.destroy();
      resolvePromise(false);
    });
    req.end();
  });
}

function readLogTail(logPath, maxBytes = 2000) {
  if (!logPath || !existsSync(logPath)) return '';
  try {
    const text = readFileSync(logPath, 'utf8');
    return text.length <= maxBytes ? text.trim() : text.slice(-maxBytes).trim();
  } catch {
    return '';
  }
}

function resolveExpoBin(worktree) {
  if (process.env.OMNIMUX_SIM_EXPO_BIN) {
    return resolve(process.env.OMNIMUX_SIM_EXPO_BIN);
  }
  const localBin = resolve(worktree, 'node_modules/.bin/expo');
  if (existsSync(localBin)) return localBin;
  const repoBin = resolve(SCRIPT_REPO_ROOT, 'node_modules/.bin/expo');
  if (existsSync(repoBin)) return repoBin;
  throw new Error(
    `expo binary not found in ${localBin} or ${repoBin}; install/link node_modules first`,
  );
}

function resolveExpoArgs(port, clear) {
  const rawJson = process.env.OMNIMUX_SIM_EXPO_ARGS_JSON;
  if (rawJson) {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) {
      throw new Error('OMNIMUX_SIM_EXPO_ARGS_JSON must be a JSON array');
    }
    return parsed.map((arg) => String(arg).replace(/\{port\}/g, String(port)));
  }
  const args = ['start', '--port', String(port), '--host', 'localhost'];
  if (clear) args.push('--clear');
  return args;
}

function resolveGuiApp() {
  if (process.env.OMNIMUX_SIM_GUI_APP) {
    return process.env.OMNIMUX_SIM_GUI_APP;
  }
  if (existsSync(DEFAULT_DEVICEHUB_APP)) return DEFAULT_DEVICEHUB_APP;
  if (existsSync(DEFAULT_SIMULATOR_APP)) return DEFAULT_SIMULATOR_APP;
  throw new Error('neither DeviceHub.app nor Simulator.app was found on this host');
}

function findGuiPids(cmdMatch) {
  const lowerMatch = cmdMatch.toLowerCase();
  return listAllProcesses()
    .filter((row) => row.command.toLowerCase().includes(lowerMatch))
    .map((row) => row.pid);
}

async function launchGuiApp({ udid, guiApp }) {
  const openBin = process.env.OMNIMUX_SIM_OPEN_BIN || 'open';
  const appName = basename(guiApp, '.app');
  const cmdMatch = appName || 'DeviceHub';
  const before = new Set(findGuiPids(cmdMatch));
  const args = ['-g', '-n', guiApp];
  if (udid) {
    args.push('--args', '-CurrentDeviceUDID', udid);
  }
  const res = spawnSync(openBin, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.error || res.status !== 0) {
    const errText = res.error ? res.error.message : (res.stderr || res.stdout || '').trim();
    throw new Error(`failed to launch GUI app ${guiApp}: ${errText}`);
  }
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const current = findGuiPids(cmdMatch);
    const created = current.find((pid) => !before.has(pid));
    if (created) {
      return { guiPid: created, guiCmdMatch: cmdMatch };
    }
    await sleepMs(150);
  }
  throw new Error(`GUI app ${guiApp} launched but no new '${cmdMatch}' PID appeared within 5000ms`);
}

function collectActiveRemainingLeases(leases, excludingIds, leaseDir) {
  const remaining = [];
  const now = Date.now();
  for (const item of leases) {
    if (excludingIds.has(item.lease.sessionId)) continue;
    const verdict = shouldReapLease(item.lease, now);
    if (!verdict.reap) {
      remaining.push(item);
    } else if (!existsSync(item.leasePath)) {
      continue;
    } else {
      // Keep inactive entries out of active reference checks; callers use `reap` to clean them.
      void leaseDir;
    }
  }
  return remaining;
}

export async function teardownSingleLease({
  lease,
  leasePath,
  remainingActive,
  keepBooted,
  erase = false,
  handledUdids = null,
  warn,
}) {
  const errors = [];
  const killed = [];
  const handedOff = [];
  const shutdownUdid = [];
  const deletedUdid = [];
  const erasedUdid = [];

  if (Number.isInteger(lease.metroPid) && lease.metroPid > 0) {
    const res = await terminatePidVerified({
      pid: lease.metroPid,
      pgid: lease.metroPgid || lease.metroPid,
      cmdMatch: lease.metroCmdMatch || 'expo',
      fallbackMatches: [lease.worktree, 'node', 'expo'],
      sigtermGraceMs: 1500,
      sigkillWaitMs: 2000,
      label: `Metro (${lease.sessionId})`,
      warn,
    });
    if (!res.ok) errors.push(res.error);
    else if (!res.alreadyDead && !res.skippedPidReuse) killed.push(lease.metroPid);
  }

  if (Number.isInteger(lease.port) && lease.port > 0) {
    const ancestors = getAncestorPidSet();
    for (const lpid of listListeningPidsOnPort(lease.port)) {
      if (ancestors.has(lpid)) continue;
      const cmd = getProcessCommand(lpid);
      const expoBase = process.env.OMNIMUX_SIM_EXPO_BIN
        ? basename(process.env.OMNIMUX_SIM_EXPO_BIN)
        : '';
      const portMatches = [
        lease.worktree,
        'expo',
        'metro',
        lease.metroCmdMatch,
        expoBase,
      ].filter(Boolean);
      if (commandMatches(cmd, portMatches)) {
        const res = await terminatePidVerified({
          pid: lpid,
          cmdMatch: portMatches,
          sigtermGraceMs: 1500,
          sigkillWaitMs: 2000,
          label: `port-${lease.port} listener`,
          warn,
        });
        if (!res.ok) errors.push(res.error);
        else if (!res.alreadyDead && !res.skippedPidReuse) killed.push(lpid);
      }
    }
  }

  for (const proc of Array.isArray(lease.extraProcs) ? lease.extraProcs : []) {
    if (!Number.isInteger(proc?.pid) || proc.pid <= 0) continue;
    const res = await terminatePidVerified({
      pid: proc.pid,
      pgid: proc.pgid || 0,
      cmdMatch: proc.cmdMatch || '',
      fallbackMatches: [lease.worktree].filter(Boolean),
      sigtermGraceMs: 1500,
      sigkillWaitMs: 2000,
      label: proc.label || `extraProc-${proc.pid}`,
      warn,
    });
    if (!res.ok) errors.push(res.error);
    else if (!res.alreadyDead && !res.skippedPidReuse) killed.push(proc.pid);
  }

  if (Number.isInteger(lease.guiPid) && lease.guiPid > 0) {
    const sharedGui = remainingActive.some((item) => item.lease.guiPid === lease.guiPid);
    if (!sharedGui) {
      const res = await terminatePidVerified({
        pid: lease.guiPid,
        cmdMatch: lease.guiCmdMatch || 'DeviceHub',
        sigtermGraceMs: 1000,
        sigkillWaitMs: 2000,
        label: `GUI (${lease.guiCmdMatch || 'DeviceHub'})`,
        warn,
      });
      if (!res.ok) errors.push(res.error);
      else if (!res.alreadyDead && !res.skippedPidReuse) killed.push(lease.guiPid);
    }
  }

  if (lease.udid) {
    const peers = remainingActive.filter((item) => item.lease.udid === lease.udid);
    if (peers.length > 0) {
      const nextOwner = { ...peers[0].lease };
      let changed = false;
      if (lease.bootedByMe && !peers.some((item) => item.lease.bootedByMe)) {
        nextOwner.bootedByMe = true;
        changed = true;
      }
      if (lease.createdByMe && !peers.some((item) => item.lease.createdByMe)) {
        nextOwner.createdByMe = true;
        changed = true;
      }
      if (lease.eraseOnDown && !peers.some((item) => item.lease.eraseOnDown)) {
        nextOwner.eraseOnDown = true;
        changed = true;
      }
      if (changed) {
        writeLeaseAtomic(peers[0].leasePath, nextOwner);
        peers[0].lease = nextOwner;
        handedOff.push({ udid: lease.udid, toSessionId: nextOwner.sessionId });
      }
    } else if (!handledUdids || !handledUdids.has(lease.udid)) {
      if (lease.appBundleId && lease.appBundleId !== EXPO_BUNDLE_ID) {
        runSimctl(['terminate', lease.udid, lease.appBundleId], { allowFail: true });
      }
      runSimctl(['terminate', lease.udid, EXPO_BUNDLE_ID], { allowFail: true });
      const wantsDelete = Boolean(lease.createdByMe) && !keepBooted;
      const wantsErase = !wantsDelete && (Boolean(lease.eraseOnDown) || Boolean(erase)) && !keepBooted;
      const wantsShutdown = (Boolean(lease.bootedByMe) || wantsDelete || wantsErase) && !keepBooted;
      if (wantsShutdown) {
        const preState = getDeviceState(lease.udid);
        let postState = preState;
        if (preState === 'Booted' || lease.bootedByMe) {
          const shutRes = runSimctl(['shutdown', lease.udid], { allowFail: true });
          postState = getDeviceState(lease.udid);
          if (postState === 'Booted') {
            errors.push(
              `simulator ${lease.udid} remained Booted after simctl shutdown (${shutRes.stderr.trim() || 'no stderr'})`,
            );
          } else {
            shutdownUdid.push(lease.udid);
          }
        }
        if (postState !== 'Booted') {
          if (wantsDelete) {
            const delRes = runSimctl(['delete', lease.udid], { allowFail: true });
            if (!delRes.ok) {
              errors.push(
                `failed to delete simulator ${lease.udid}: ${(delRes.stderr || delRes.stdout || 'unknown error').trim()}`,
              );
            } else {
              deletedUdid.push(lease.udid);
              if (handledUdids) handledUdids.add(lease.udid);
            }
          } else if (wantsErase) {
            const eraseRes = runSimctl(['erase', lease.udid], { allowFail: true });
            if (!eraseRes.ok) {
              errors.push(
                `failed to erase simulator ${lease.udid}: ${(eraseRes.stderr || eraseRes.stdout || 'unknown error').trim()}`,
              );
            } else {
              erasedUdid.push(lease.udid);
              if (handledUdids) handledUdids.add(lease.udid);
            }
          }
        }
      }
    }
  }

  if (lease.metroLogPath && lease.metroLogPath.startsWith(dirname(leasePath))) {
    rmSync(lease.metroLogPath, { force: true });
  }
  rmSync(leasePath, { force: true });

  return {
    sessionId: lease.sessionId,
    errors,
    killed,
    handedOff,
    shutdownUdid,
    deletedUdid,
    erasedUdid,
  };
}

export function parseArgs(argv) {
  const [subcommand, ...rest] = argv;
  if (!subcommand || subcommand === 'help' || subcommand === '--help' || subcommand === '-h') {
    return { subcommand: 'help', flags: {}, positional: [] };
  }
  const flags = {};
  const positional = [];
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const key = arg.slice(2);
    if (
      [
        'gui',
        'no-metro',
        'clear',
        'no-auto-reap',
        'json',
        'all',
        'keep-booted',
        'dry-run',
        'erase-on-down',
        'erase',
        'orphans',
        'no-open',
        'launch',
      ].includes(key)
    ) {
      flags[key] = true;
      continue;
    }
    if (rest[i + 1] === undefined) {
      throw new Error(`missing value for --${key}`);
    }
    i += 1;
    flags[key] = rest[i];
  }
  return { subcommand, flags, positional };
}

function buildStatusSummary(leaseDir) {
  const now = Date.now();
  const entries = readAllLeases(leaseDir);
  const leases = entries.map(({ lease, leasePath }) => {
    const worktreeExists = Boolean(lease.worktree && existsSync(lease.worktree));
    const metroAlive =
      Number.isInteger(lease.metroPid) && lease.metroPid > 0 ? isPidAlive(lease.metroPid) : null;
    const guiAlive =
      Number.isInteger(lease.guiPid) && lease.guiPid > 0 ? isPidAlive(lease.guiPid) : null;
    const extraAlive = (Array.isArray(lease.extraProcs) ? lease.extraProcs : []).map((p) => ({
      pid: p.pid,
      label: p.label || '',
      alive: isPidAlive(p.pid),
    }));
    const verdict = shouldReapLease(lease, now, {
      worktreeExists,
      metroAlive: metroAlive === null ? true : metroAlive,
    });
    return {
      sessionId: lease.sessionId,
      state: verdict.reap ? verdict.reason : 'active',
      worktree: lease.worktree,
      worktreeExists,
      port: lease.port || null,
      metroPid: lease.metroPid || null,
      metroAlive,
      udid: lease.udid || null,
      bootedByMe: Boolean(lease.bootedByMe),
      createdByMe: Boolean(lease.createdByMe),
      eraseOnDown: Boolean(lease.eraseOnDown),
      guiPid: lease.guiPid || null,
      guiAlive,
      extraProcs: extraAlive,
      expiresAt: lease.expiresAt,
      leasePath,
    };
  });

  const managedGuiPids = new Set(leases.map((l) => l.guiPid).filter(Boolean));
  const managedUdids = new Set(leases.map((l) => l.udid).filter(Boolean));
  const hostGuiPids = listAllProcesses()
    .filter(
      (r) =>
        (r.command.includes('DeviceHub.app') || r.command.includes('Simulator.app')) &&
        !managedGuiPids.has(r.pid),
    )
    .map((r) => ({ pid: r.pid, command: r.command }));

  const devices = listSimDevices();
  const unmanagedBootedSimulators = devices
    ? devices
        .filter((d) => d.state === 'Booted' && !managedUdids.has(d.udid))
        .map((d) => ({ udid: d.udid, name: d.name, runtime: d.runtime }))
    : [];

  return {
    leaseDir,
    leases,
    unmanagedGuiProcesses: hostGuiPids,
    unmanagedBootedSimulators,
  };
}

async function cmdUp(flags) {
  const leaseDir = getLeaseDir();
  const worktree = canonicalPath(flags.worktree || process.cwd());
  if (!existsSync(worktree)) {
    throw new Error(`worktree directory does not exist: ${worktree}`);
  }
  const sessionId = validateSessionId(flags.session || makeSessionId());
  const ttlSec = flags.ttl ? positiveInt(flags.ttl, '--ttl') : DEFAULT_TTL_SECONDS;
  const startupTimeoutSec = flags['startup-timeout']
    ? positiveInt(flags['startup-timeout'], '--startup-timeout')
    : DEFAULT_STARTUP_TIMEOUT_SECONDS;
  const host = '127.0.0.1';
  const hasCreateDevice = Object.hasOwn(flags, 'create-device');
  const createDeviceName = hasCreateDevice ? String(flags['create-device'] ?? '').trim() : '';
  if (hasCreateDevice && !createDeviceName) {
    throw new Error('--create-device requires a non-empty device name');
  }
  const deviceTypeFlag = flags['device-type'] ? String(flags['device-type']).trim() : '';
  const runtimeFlag = flags.runtime ? String(flags.runtime).trim() : '';
  let udid = flags.udid ? String(flags.udid).trim() : '';
  if (createDeviceName && udid) {
    throw new Error('--create-device cannot be combined with --udid');
  }
  if ((deviceTypeFlag || runtimeFlag) && !createDeviceName) {
    throw new Error('--device-type and --runtime require --create-device');
  }
  const eraseOnDown = Boolean(flags['erase-on-down']);
  const withGui = Boolean(flags.gui);
  const skipMetro = Boolean(flags['no-metro']);
  const clearCache = Boolean(flags.clear);
  const noAutoReap = Boolean(flags['no-auto-reap']);
  const shouldLaunch = Boolean(flags.launch);
  const editionFlag = flags.edition ? String(flags.edition).trim() : '';
  const preferredBundleId = flags['bundle-id'] ? String(flags['bundle-id']).trim() : '';

  if (!noAutoReap) {
    await cmdReap({ 'dry-run': false, quiet: true });
  }

  const leasePath = leaseFilePath(leaseDir, sessionId);
  if (existsSync(leasePath)) {
    throw new Error(`lease already exists for session '${sessionId}'`);
  }

  const port = skipMetro
    ? null
    : flags.port
      ? positiveInt(flags.port, '--port')
      : await chooseFreePort({ leaseDir, host });

  if (port !== null) {
    const occupiedByLease = readAllLeases(leaseDir).find(({ lease }) => lease.port === port);
    if (occupiedByLease) {
      throw new Error(
        `port ${port} is already reserved by lease '${occupiedByLease.lease.sessionId}'`,
      );
    }
    if (!(await isTcpPortFree(port, host))) {
      throw new Error(`port ${port} is already in use on ${host}`);
    }
  }

  const nowMs = Date.now();
  const lease = {
    version: 1,
    sessionId,
    worktree,
    port,
    host,
    metroPid: null,
    metroPgid: null,
    metroCmdMatch: '',
    metroLogPath: skipMetro ? '' : resolve(leaseDir, `${sessionId}-metro.log`),
    udid,
    bootedByMe: false,
    createdByMe: false,
    eraseOnDown,
    appBundleId: null,
    appScheme: null,
    jsLocation: null,
    guiPid: null,
    guiCmdMatch: 'DeviceHub',
    extraProcs: [],
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + ttlSec * 1000).toISOString(),
  };

  let createdLease = false;
  let reachedSimulatorStage = false;
  const cleanupPartial = async () => {
    if (!createdLease && !lease.bootedByMe && !lease.createdByMe && !lease.metroPid && !lease.guiPid) return;
    const all = readAllLeases(leaseDir);
    const remainingActive = collectActiveRemainingLeases(all, new Set([sessionId]), leaseDir);
    const rollbackLease = reachedSimulatorStage ? lease : { ...lease, eraseOnDown: false };
    await teardownSingleLease({
      lease: rollbackLease,
      leasePath,
      remainingActive,
      keepBooted: false,
      warn: (msg) => console.error(`sim-verify warning: ${msg}`),
    });
  };

  const onSignal = async (sig) => {
    await cleanupPartial();
    process.stderr.write(`sim-verify up aborted on ${sig}\n`);
    process.exit(130);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  try {
    mkdirSync(leaseDir, { recursive: true });
    writeLeaseAtomic(leasePath, lease);
    createdLease = true;

    if (!skipMetro) {
      const expoBin = resolveExpoBin(worktree);
      const expoArgs = resolveExpoArgs(port, clearCache);
      const logFd = openSync(lease.metroLogPath, 'a');
      let child;
      try {
        child = spawn(process.execPath, [expoBin, ...expoArgs], {
          cwd: worktree,
          detached: true,
          stdio: ['ignore', logFd, logFd],
          env: {
            ...process.env,
            CI: process.env.CI ?? '1',
          },
        });
      } finally {
        closeSync(logFd);
      }
      child.unref();
      lease.metroPid = child.pid;
      lease.metroPgid = child.pid;
      lease.metroCmdMatch = basename(expoBin) || 'expo';
      writeLeaseAtomic(leasePath, lease);

      const deadline = Date.now() + startupTimeoutSec * 1000;
      let ready = false;
      while (Date.now() < deadline) {
        if (!isPidAlive(lease.metroPid)) {
          const tail = readLogTail(lease.metroLogPath);
          throw new Error(
            `Metro exited early (pid ${lease.metroPid})${tail ? `\n--- log tail ---\n${tail}` : ''}`,
          );
        }
        if (await probeHttpStatus(port, host)) {
          ready = true;
          break;
        }
        await sleepMs(250);
      }
      if (!ready) {
        const tail = readLogTail(lease.metroLogPath);
        throw new Error(
          `Metro did not pass /status on ${host}:${port} within ${startupTimeoutSec}s${tail ? `\n--- log tail ---\n${tail}` : ''}`,
        );
      }
    }

    if (createDeviceName) {
      const { deviceType, runtime } = resolveCreateDeviceSpec(deviceTypeFlag, runtimeFlag);
      const createRes = runSimctl(['create', createDeviceName, deviceType, runtime]);
      const createdUdid = String(createRes.stdout || '').trim().split(/\s+/)[0] || '';
      if (!createdUdid) {
        throw new Error(`simctl create did not return a valid UDID for '${createDeviceName}'`);
      }
      udid = createdUdid;
      lease.udid = udid;
      lease.createdByMe = true;
      reachedSimulatorStage = true;
      writeLeaseAtomic(leasePath, lease);
    }

    let appBundleId = null;
    let appScheme = null;
    let jsLocation = null;
    let jsLocationSynced = false;
    let infoPlistSynced = false;
    let cfprefsdFlushed = false;
    let launched = false;

    if (udid) {
      reachedSimulatorStage = true;
      const initialState = getDeviceState(udid);
      const needsBoot = initialState !== 'Booted';
      if (needsBoot) {
        runSimctl(['boot', udid]);
        lease.bootedByMe = true;
        writeLeaseAtomic(leasePath, lease);
        runSimctl(['bootstatus', udid, '-b']);
      }

      const detectedApp = detectInstalledSimulatorApp(udid, {
        edition: editionFlag,
        preferredBundleId,
      });
      if (detectedApp) {
        appBundleId = detectedApp.bundleId;
        appScheme = detectedApp.scheme;
        lease.appBundleId = appBundleId;
        lease.appScheme = appScheme;
        writeLeaseAtomic(leasePath, lease);
      } else if (preferredBundleId) {
        appBundleId = preferredBundleId;
        lease.appBundleId = appBundleId;
        writeLeaseAtomic(leasePath, lease);
      }

      if (port && appBundleId && appBundleId !== EXPO_BUNDLE_ID) {
        const syncRes = syncSimulatorAppJsLocation({
          udid,
          bundleId: appBundleId,
          appPath: detectedApp?.appPath,
          host: 'localhost',
          port,
          deviceBooted: true,
        });
        if (syncRes.synced) {
          jsLocation = syncRes.jsLocation;
          jsLocationSynced = true;
          infoPlistSynced = Boolean(syncRes.infoPlistSynced);
          cfprefsdFlushed = Boolean(syncRes.cfprefsdFlushed);
          lease.jsLocation = jsLocation;
          writeLeaseAtomic(leasePath, lease);
        }
      }

      if (shouldLaunch && appBundleId) {
        const launchArgs =
          port && appBundleId !== EXPO_BUNDLE_ID
            ? ['launch', '--terminate-running-process', udid, appBundleId, '-RCT_jsLocation', `localhost:${port}`]
            : ['launch', '--terminate-running-process', udid, appBundleId];
        runSimctl(launchArgs);
        launched = true;
      }
    }

    if (withGui) {
      const guiApp = resolveGuiApp();
      const { guiPid, guiCmdMatch } = await launchGuiApp({ udid, guiApp });
      lease.guiPid = guiPid;
      lease.guiCmdMatch = guiCmdMatch;
      writeLeaseAtomic(leasePath, lease);
    }

    const result = {
      sessionId: lease.sessionId,
      worktree: lease.worktree,
      port: lease.port,
      metroUrl: lease.port ? `exp://${host}:${lease.port}` : null,
      metroPid: lease.metroPid,
      metroPgid: lease.metroPgid,
      udid: lease.udid || null,
      appBundleId,
      appScheme,
      jsLocation,
      jsLocationSynced,
      infoPlistSynced,
      cfprefsdFlushed,
      launched,
      bootedByMe: lease.bootedByMe,
      createdByMe: lease.createdByMe,
      eraseOnDown: lease.eraseOnDown,
      guiPid: lease.guiPid,
      metroLogPath: lease.metroLogPath || null,
      leasePath,
    };

    if (flags.json) {
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    } else {
      for (const [k, v] of Object.entries(result)) {
        process.stdout.write(`${k}=${v === null ? '' : v}\n`);
      }
    }
    return 0;
  } catch (err) {
    await cleanupPartial();
    throw err;
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
  }
}

function cmdRegisterGui(flags, positional) {
  const sessionId = validateSessionId(positional[0] || flags.session);
  const pid = positiveInt(flags.pid, '--pid');
  const cmdMatch = flags['cmd-match'] ? String(flags['cmd-match']) : 'DeviceHub';
  const leaseDir = getLeaseDir();
  const leasePath = leaseFilePath(leaseDir, sessionId);
  if (!existsSync(leasePath)) {
    throw new Error(`lease not found for session '${sessionId}'`);
  }
  const lease = JSON.parse(readFileSync(leasePath, 'utf8'));
  lease.guiPid = pid;
  lease.guiCmdMatch = cmdMatch;
  writeLeaseAtomic(leasePath, lease);
  if (flags.json) {
    process.stdout.write(JSON.stringify(lease, null, 2) + '\n');
  } else {
    process.stdout.write(`registered guiPid=${pid} (${cmdMatch}) on ${sessionId}\n`);
  }
  return 0;
}

function cmdRegisterProc(flags, positional) {
  const sessionId = validateSessionId(positional[0] || flags.session);
  const pid = positiveInt(flags.pid, '--pid');
  const pgid = flags.pgid ? positiveInt(flags.pgid, '--pgid') : 0;
  const port = flags.port ? positiveInt(flags.port, '--port') : null;
  const label = flags.label ? String(flags.label) : '';
  const cmdMatch = flags['cmd-match'] ? String(flags['cmd-match']) : '';
  const leaseDir = getLeaseDir();
  const leasePath = leaseFilePath(leaseDir, sessionId);
  if (!existsSync(leasePath)) {
    throw new Error(`lease not found for session '${sessionId}'`);
  }
  const lease = JSON.parse(readFileSync(leasePath, 'utf8'));
  const existing = Array.isArray(lease.extraProcs) ? lease.extraProcs : [];
  const filtered = existing.filter((item) => item && item.pid !== pid);
  filtered.push({ pid, pgid, port, label, cmdMatch });
  lease.extraProcs = filtered;
  writeLeaseAtomic(leasePath, lease);
  if (flags.json) {
    process.stdout.write(JSON.stringify(lease, null, 2) + '\n');
  } else {
    process.stdout.write(`registered extraProc pid=${pid} on ${sessionId}\n`);
  }
  return 0;
}

async function cmdDown(flags, positional) {
  const leaseDir = getLeaseDir();
  const targetSession = positional[0] || flags.session || '';
  const worktreeFlag = flags.worktree ? resolve(flags.worktree) : '';
  const downAll = Boolean(flags.all);
  const keepBooted = Boolean(flags['keep-booted']);
  const erase = Boolean(flags.erase);

  if (erase && keepBooted) {
    throw new Error('--erase cannot be combined with --keep-booted');
  }
  if (!targetSession && !worktreeFlag && !downAll) {
    throw new Error('down requires <sessionId>, --worktree <dir>, or --all');
  }

  const allEntries = readAllLeases(leaseDir);
  const worktreeAliases = new Set(worktreeFlag ? worktreePathAliases(worktreeFlag) : []);
  const targets = allEntries.filter(({ lease }) => {
    if (downAll) return true;
    if (targetSession && lease.sessionId === validateSessionId(targetSession)) return true;
    if (worktreeFlag) {
      return worktreePathAliases(lease.worktree).some((alias) => worktreeAliases.has(alias));
    }
    return false;
  });

  if (targetSession && targets.length === 0 && !worktreeFlag && !downAll) {
    throw new Error(`lease not found for session '${targetSession}'`);
  }

  const targetIds = new Set(targets.map((t) => t.lease.sessionId));
  const remainingActive = collectActiveRemainingLeases(allEntries, targetIds, leaseDir);
  const warnings = [];
  const warn = (msg) => {
    warnings.push(msg);
    if (!flags.json) console.error(`sim-verify warning: ${msg}`);
  };

  const results = [];
  const handledUdids = new Set();
  for (let i = 0; i < targets.length; i += 1) {
    const { lease, leasePath } = targets[i];
    const res = await teardownSingleLease({
      lease,
      leasePath,
      remainingActive: [...remainingActive, ...targets.slice(i + 1)],
      keepBooted,
      erase,
      handledUdids,
      warn,
    });
    results.push(res);
  }

  const strayKilled = [];
  const strayErrors = [];
  if (worktreeFlag || downAll) {
    const wtList = downAll
      ? targets.map((t) => t.lease.worktree).filter(Boolean)
      : [...worktreeAliases];
    const { ancestorPgids } = getAncestorContext();
    const strays = findWorktreeStrayPids(wtList);
    for (const row of strays) {
      const res = await terminatePidVerified({
        pid: row.pid,
        pgid: row.pgid > 1 && !ancestorPgids.has(row.pgid) ? row.pgid : 0,
        sigtermGraceMs: 1500,
        sigkillWaitMs: 2000,
        label: 'stray-worktree-server',
        warn,
      });
      if (!res.ok) strayErrors.push(res.error);
      else if (!res.alreadyDead) strayKilled.push(row.pid);
    }
  }

  const allErrors = [
    ...results.flatMap((r) => r.errors),
    ...strayErrors,
  ];
  const summary = {
    cleanedSessions: results.map((r) => r.sessionId),
    killedPids: [...results.flatMap((r) => r.killed), ...strayKilled],
    handedOff: results.flatMap((r) => r.handedOff),
    shutdownUdid: results.flatMap((r) => r.shutdownUdid),
    deletedUdid: results.flatMap((r) => r.deletedUdid),
    erasedUdid: results.flatMap((r) => r.erasedUdid),
    warnings,
    errors: allErrors,
  };

  if (flags.json) {
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  } else {
    process.stdout.write(
      `sim-verify down: sessions=${summary.cleanedSessions.length} killed=${summary.killedPids.length} shutdown=${summary.shutdownUdid.length} deleted=${summary.deletedUdid.length} erased=${summary.erasedUdid.length} errors=${allErrors.length}\n`,
    );
    for (const err of allErrors) {
      console.error(`sim-verify error: ${err}`);
    }
  }
  return allErrors.length === 0 ? 0 : 1;
}

function cmdStatus(flags) {
  const summary = buildStatusSummary(getLeaseDir());
  if (flags.json) {
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
    return 0;
  }
  process.stdout.write(`leaseDir=${summary.leaseDir}\n`);
  process.stdout.write(`leases=${summary.leases.length}\n`);
  for (const l of summary.leases) {
    process.stdout.write(
      `  - ${l.sessionId} [${l.state}] port=${l.port ?? '-'} metroPid=${l.metroPid ?? '-'}(${l.metroAlive ?? '-'}) guiPid=${l.guiPid ?? '-'}(${l.guiAlive ?? '-'}) udid=${l.udid ?? '-'} worktree=${l.worktree}\n`,
    );
  }
  process.stdout.write(`unmanagedGuiProcesses=${summary.unmanagedGuiProcesses.length}\n`);
  for (const g of summary.unmanagedGuiProcesses) {
    process.stdout.write(`  - pid=${g.pid} ${g.command}\n`);
  }
  process.stdout.write(
    `unmanagedBootedSimulators=${summary.unmanagedBootedSimulators.length}\n`,
  );
  for (const s of summary.unmanagedBootedSimulators) {
    process.stdout.write(`  - ${s.name} (${s.udid}) [${s.runtime}]\n`);
  }
  return 0;
}

async function cmdReap(flags) {
  const leaseDir = getLeaseDir();
  const dryRun = Boolean(flags['dry-run']);
  const entries = readAllLeases(leaseDir);
  const now = Date.now();
  const candidates = [];

  for (const item of entries) {
    const verdict = shouldReapLease(item.lease, now);
    if (verdict.reap) {
      candidates.push({ ...item, reason: verdict.reason });
    }
  }

  if (dryRun) {
    const out = {
      dryRun: true,
      candidates: candidates.map((c) => ({
        sessionId: c.lease.sessionId,
        reason: c.reason,
        worktree: c.lease.worktree,
        metroPid: c.lease.metroPid,
        guiPid: c.lease.guiPid,
        udid: c.lease.udid,
      })),
    };
    if (flags.json) {
      process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    } else if (!flags.quiet) {
      process.stdout.write(`reap dry-run: ${out.candidates.length} candidate(s)\n`);
      for (const c of out.candidates) {
        process.stdout.write(`  - ${c.sessionId} (${c.reason})\n`);
      }
    }
    return 0;
  }

  const targetIds = new Set(candidates.map((c) => c.lease.sessionId));
  const remainingActive = collectActiveRemainingLeases(entries, targetIds, leaseDir);
  const warnings = [];
  const warn = (msg) => {
    warnings.push(msg);
    if (!flags.json && !flags.quiet) console.error(`sim-verify warning: ${msg}`);
  };
  const results = [];
  const handledUdids = new Set();
  for (let i = 0; i < candidates.length; i += 1) {
    const { lease, leasePath } = candidates[i];
    results.push(
      await teardownSingleLease({
        lease,
        leasePath,
        remainingActive: [...remainingActive, ...candidates.slice(i + 1)],
        keepBooted: false,
        handledUdids,
        warn,
      }),
    );
  }
  const allErrors = results.flatMap((r) => r.errors);
  const out = {
    reaped: results.map((r) => r.sessionId),
    killedPids: results.flatMap((r) => r.killed),
    shutdownUdid: results.flatMap((r) => r.shutdownUdid),
    deletedUdid: results.flatMap((r) => r.deletedUdid),
    erasedUdid: results.flatMap((r) => r.erasedUdid),
    warnings,
    errors: allErrors,
  };
  if (flags.json) {
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  } else if (!flags.quiet) {
    process.stdout.write(
      `sim-verify reap: reaped=${out.reaped.length} killed=${out.killedPids.length} shutdown=${out.shutdownUdid.length} deleted=${out.deletedUdid.length} erased=${out.erasedUdid.length} errors=${allErrors.length}\n`,
    );
  }
  return allErrors.length === 0 ? 0 : 1;
}

function cmdPruneDerivedData(flags) {
  const result = pruneDerivedData({
    worktree: flags.worktree || '',
    repoRoot: flags['repo-root'] || '',
    orphans: Boolean(flags.orphans),
    derivedDataDir: flags['derived-data-dir'] || '',
    dryRun: Boolean(flags['dry-run']),
  });
  if (flags.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else {
    process.stdout.write(
      `sim-verify prune-derived-data: mode=${result.mode} dryRun=${result.dryRun} matched=${result.matched.length} removed=${result.removed.length} errors=${result.errors.length}\n`,
    );
    for (const err of result.errors) {
      console.error(`sim-verify error: ${err}`);
    }
  }
  return result.errors.length === 0 ? 0 : 1;
}

export function isAllowedDevAuthOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  try {
    const parsed = new URL(origin.trim());
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

export function resolveAppCandidateOrder(edition) {
  const normalized = String(edition || process.env.EXPO_PUBLIC_APP_EDITION || 'cn')
    .trim()
    .toLowerCase();
  if (normalized === 'global') {
    return [SIM_APP_CANDIDATES[1], SIM_APP_CANDIDATES[0], SIM_APP_CANDIDATES[2]];
  }
  return [SIM_APP_CANDIDATES[0], SIM_APP_CANDIDATES[1], SIM_APP_CANDIDATES[2]];
}

export function detectInstalledSimulatorApp(udid, { edition, preferredBundleId } = {}) {
  const cleanUdid = String(udid || '').trim();
  if (!cleanUdid) return null;

  const baseOrder = resolveAppCandidateOrder(edition);
  const cleanPreferred = String(preferredBundleId || '').trim();
  const candidates = [];
  if (cleanPreferred) {
    const known = SIM_APP_CANDIDATES.find((c) => c.bundleId === cleanPreferred);
    candidates.push(known || { edition: 'custom', bundleId: cleanPreferred, scheme: null });
  }
  for (const candidate of baseOrder) {
    if (!candidates.some((c) => c.bundleId === candidate.bundleId)) {
      candidates.push(candidate);
    }
  }

  for (const candidate of candidates) {
    const res = runSimctl(['get_app_container', cleanUdid, candidate.bundleId, 'app'], {
      allowFail: true,
    });
    const appPath = String(res.stdout || '').trim();
    if (res.ok && appPath.length > 0) {
      return {
        bundleId: candidate.bundleId,
        scheme: candidate.scheme,
        edition: candidate.edition,
        appPath,
        isStandalone: candidate.bundleId !== EXPO_BUNDLE_ID,
      };
    }
  }
  return null;
}

export function resolveAuthScheme({ explicitScheme, lease, udid, edition } = {}) {
  const cleanExplicit = String(explicitScheme || '').trim();
  if (cleanExplicit) {
    return { scheme: cleanExplicit, source: 'flag' };
  }
  const leaseScheme = String(lease?.appScheme || '').trim();
  if (leaseScheme) {
    return { scheme: leaseScheme, source: 'lease' };
  }
  const detected = detectInstalledSimulatorApp(udid, { edition });
  if (detected?.scheme) {
    return { scheme: detected.scheme, source: 'detected' };
  }
  return { scheme: 'exp', source: 'default' };
}

export function resolveTargetBundleId({ explicitBundleId, lease, udid, edition } = {}) {
  const cleanExplicit = String(explicitBundleId || '').trim();
  if (cleanExplicit) {
    return cleanExplicit;
  }
  const leaseBundleId = String(lease?.appBundleId || '').trim();
  if (leaseBundleId) {
    return leaseBundleId;
  }
  const detected = detectInstalledSimulatorApp(udid, { edition });
  if (detected?.bundleId) {
    return detected.bundleId;
  }
  return EXPO_BUNDLE_ID;
}

function escapeXmlText(raw) {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function writeFileAtomic(filePath, content) {
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmpPath, content, 'utf8');
  renameSync(tmpPath, filePath);
}

function updatePlistStringKey(plistPath, key, value, { createIfMissing = false } = {}) {
  const stringValue = String(value);
  const plutilBin = process.env.OMNIMUX_SIM_PLUTIL_BIN || '/usr/bin/plutil';

  if (!existsSync(plistPath)) {
    if (!createIfMissing) {
      return { ok: false, reason: 'missing' };
    }
    const minimal = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      '<dict>',
      `\t<key>${escapeXmlText(key)}</key>`,
      `\t<string>${escapeXmlText(stringValue)}</string>`,
      '</dict>',
      '</plist>',
      '',
    ].join('\n');
    writeFileAtomic(plistPath, minimal);
    return { ok: true };
  }

  if (existsSync(plutilBin)) {
    const res = spawnSync(
      plutilBin,
      ['-replace', key, '-string', stringValue, plistPath],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    if (res.error || res.status !== 0) {
      return {
        ok: false,
        reason: 'plutil-failed',
        error: (res.error?.message || res.stderr || res.stdout || '').trim(),
      };
    }
    return { ok: true };
  }

  const buf = readFileSync(plistPath);
  if (buf.subarray(0, 6).toString('ascii') === 'bplist') {
    return { ok: false, reason: 'plutil-unavailable' };
  }
  const xml = buf.toString('utf8');
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedVal = escapeXmlText(stringValue);
  const keyRe = new RegExp(`(<key>\\s*${escapedKey}\\s*<\\/key>\\s*<string>)([^<]*)(<\\/string>)`);
  let updated;
  if (keyRe.test(xml)) {
    updated = xml.replace(keyRe, `$1${escapedVal}$3`);
  } else if (xml.includes('</dict>')) {
    const idx = xml.lastIndexOf('</dict>');
    updated = `${xml.slice(0, idx)}\t<key>${escapeXmlText(key)}</key>\n\t<string>${escapedVal}</string>\n${xml.slice(idx)}`;
  } else {
    updated = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      '<dict>',
      `\t<key>${escapeXmlText(key)}</key>`,
      `\t<string>${escapedVal}</string>`,
      '</dict>',
      '</plist>',
      '',
    ].join('\n');
  }
  writeFileAtomic(plistPath, updated);
  return { ok: true };
}

export function syncSimulatorAppJsLocation({
  udid,
  bundleId,
  appPath,
  host = 'localhost',
  port,
  deviceBooted = false,
}) {
  const cleanUdid = String(udid || '').trim();
  const cleanBundleId = String(bundleId || '').trim();
  const safePort = Number(port);
  if (
    !cleanUdid ||
    !cleanBundleId ||
    !Number.isInteger(safePort) ||
    safePort <= 0 ||
    cleanBundleId === EXPO_BUNDLE_ID
  ) {
    return { synced: false, reason: 'not-standalone' };
  }

  let resolvedAppPath = String(appPath || '').trim();
  if (!resolvedAppPath) {
    const appRes = runSimctl(['get_app_container', cleanUdid, cleanBundleId, 'app'], {
      allowFail: true,
    });
    if (appRes.ok) {
      resolvedAppPath = String(appRes.stdout || '').trim();
    }
  }

  const containerRes = runSimctl(['get_app_container', cleanUdid, cleanBundleId, 'data'], {
    allowFail: true,
  });
  const dataContainer = containerRes.ok ? String(containerRes.stdout || '').trim() : '';

  const infoPlistPath = resolvedAppPath ? joinPath(resolvedAppPath, 'Info.plist') : '';
  const hasInfoPlist = Boolean(infoPlistPath && existsSync(infoPlistPath));
  if (!hasInfoPlist && !dataContainer) {
    return { synced: false, reason: 'no-container' };
  }

  if (deviceBooted) {
    runSimctl(['terminate', cleanUdid, cleanBundleId], { allowFail: true });
  }

  // Sync RCTMetroPort inside the simulator app bundle Info.plist so Expo SDK's
  // adoptInfoPlistMetroPort() does not overwrite NSUserDefaults back to an old build port.
  let infoPlistSynced = false;
  if (hasInfoPlist) {
    const infoRes = updatePlistStringKey(infoPlistPath, 'RCTMetroPort', String(safePort), {
      createIfMissing: false,
    });
    infoPlistSynced = Boolean(infoRes.ok);
  }

  const jsLocation = `${host}:${safePort}`;
  let prefsSynced = false;
  let prefsPlistPath = null;
  if (dataContainer) {
    const prefsDir = joinPath(dataContainer, 'Library', 'Preferences');
    prefsPlistPath = joinPath(prefsDir, `${cleanBundleId}.plist`);
    mkdirSync(prefsDir, { recursive: true });
    const prefsRes = updatePlistStringKey(prefsPlistPath, 'RCT_jsLocation', jsLocation, {
      createIfMissing: true,
    });
    prefsSynced = Boolean(prefsRes.ok);
  }

  let cfprefsdFlushed = false;
  if (deviceBooted && prefsSynced) {
    const kickRes = runSimctl(
      ['spawn', cleanUdid, 'launchctl', 'kickstart', '-k', 'system/com.apple.cfprefsd.xpc.daemon'],
      { allowFail: true },
    );
    cfprefsdFlushed = Boolean(kickRes.ok);
  }

  return {
    synced: Boolean(infoPlistSynced || prefsSynced),
    bundleId: cleanBundleId,
    jsLocation,
    infoPlistSynced,
    prefsSynced,
    plistPath: prefsPlistPath,
    cfprefsdFlushed,
  };
}

export function buildDevAuthDeepLink({ scheme = 'exp', metroPort, brokerPort, nonce }) {
  const cleanScheme = String(scheme || 'exp').trim();
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*$/.test(cleanScheme)) {
    throw new Error(`invalid scheme '${cleanScheme}'`);
  }
  const safeBrokerPort = positiveInt(brokerPort, 'brokerPort');
  const cleanNonce = String(nonce || '').trim();
  if (!/^[0-9a-fA-F]{32,128}$/.test(cleanNonce)) {
    throw new Error('nonce must be 32-128 hex characters');
  }
  if (cleanScheme === 'exp') {
    const safeMetroPort = positiveInt(metroPort, 'metroPort');
    return `exp://127.0.0.1:${safeMetroPort}/--/?dev_auth_port=${safeBrokerPort}&dev_auth_nonce=${cleanNonce}`;
  }
  return `${cleanScheme}://?dev_auth_port=${safeBrokerPort}&dev_auth_nonce=${cleanNonce}`;
}

export function readKeychainDevAuthToken({ service, account }) {
  const cleanService = String(service || '').trim();
  const cleanAccount = String(account || '').trim();
  const setupHint = [
    `Keychain item not found or empty for service '${cleanService || DEFAULT_AUTH_KEYCHAIN_SERVICE}' (account '${cleanAccount || '$USER'}').`,
    `Create a minimal ${DEV_AUTH_REQUIRED_SCOPES.length}-scope Manual PAT in OmniMux (${DEV_AUTH_REQUIRED_SCOPES.join(', ')}) and save it once via:`,
    `  security add-generic-password -a "$USER" -s "${cleanService || DEFAULT_AUTH_KEYCHAIN_SERVICE}" -T /usr/bin/security -U -w`,
  ].join('\n');

  if (!cleanService || !cleanAccount) {
    throw new Error(setupHint);
  }
  const securityBin = process.env.OMNIMUX_SIM_SECURITY_BIN || '/usr/bin/security';
  const res = spawnSync(
    securityBin,
    ['find-generic-password', '-a', cleanAccount, '-s', cleanService, '-w'],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const token = String(res.stdout || '').trim();
  if (res.error || res.status !== 0 || !token) {
    throw new Error(setupHint);
  }
  return token;
}

export async function startDevAuthBroker({
  token,
  timeoutMs = DEFAULT_AUTH_TIMEOUT_SECONDS * 1000,
}) {
  let secretToken = typeof token === 'string' ? token.trim() : '';
  if (!secretToken) {
    throw new Error('dev-auth broker requires a non-empty token');
  }
  const safeTimeoutMs = Number.isInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : 20_000;
  const nonce = randomBytes(24).toString('hex');
  const expectedBuf = Buffer.from(nonce, 'utf8');
  const startedAt = Date.now();

  let claimed = false;
  let settled = false;
  let badAttempts = 0;
  let timeoutHandle = null;
  let settleResolve;
  let settleReject;
  const waitForClaim = new Promise((resolvePromise, rejectPromise) => {
    settleResolve = resolvePromise;
    settleReject = rejectPromise;
  });

  const finishResolve = (val) => {
    if (settled) return;
    settled = true;
    settleResolve(val);
  };
  const finishReject = (err) => {
    if (settled) return;
    settled = true;
    settleReject(err);
  };

  let server;
  const close = () =>
    new Promise((resolveClose) => {
      secretToken = '';
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      if (!server) {
        resolveClose();
        return;
      }
      const s = server;
      server = null;
      s.close(() => resolveClose());
      if (typeof s.closeAllConnections === 'function') {
        s.closeAllConnections();
      }
    });

  server = createHttpServer((req, res) => {
    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const originAllowed = isAllowedDevAuthOrigin(reqOrigin);
    const corsHeaders = originAllowed
      ? {
          Vary: 'Origin',
          'Access-Control-Allow-Origin': reqOrigin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Accept',
        }
      : {};

    const reqPath = String(req.url || '').split('?')[0];
    if (req.method === 'OPTIONS') {
      res.writeHead(reqOrigin && !originAllowed ? 403 : 204, {
        'Cache-Control': 'no-store',
        ...corsHeaders,
      });
      res.end();
      return;
    }

    if (reqPath !== '/claim') {
      res.writeHead(404, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...corsHeaders,
      });
      res.end(JSON.stringify({ ok: false, error: 'not_found' }));
      return;
    }

    if (req.method !== 'POST') {
      res.writeHead(405, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...corsHeaders,
      });
      res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }));
      return;
    }

    if (claimed || !secretToken) {
      res.writeHead(410, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...corsHeaders,
      });
      res.end(JSON.stringify({ ok: false, error: 'already_claimed' }));
      return;
    }

    const chunks = [];
    let totalBytes = 0;
    let abortedTooLarge = false;
    req.on('data', (chunk) => {
      if (abortedTooLarge) return;
      totalBytes += chunk.length;
      if (totalBytes > 1024) {
        abortedTooLarge = true;
        res.writeHead(413, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          ...corsHeaders,
        });
        res.end(JSON.stringify({ ok: false, error: 'payload_too_large' }));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (abortedTooLarge) return;
      if (claimed || !secretToken) {
        res.writeHead(410, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          ...corsHeaders,
        });
        res.end(JSON.stringify({ ok: false, error: 'already_claimed' }));
        return;
      }

      let parsedBody = null;
      try {
        parsedBody = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        parsedBody = null;
      }
      const receivedNonce =
        parsedBody && typeof parsedBody.nonce === 'string' ? parsedBody.nonce.trim() : '';
      const receivedBuf = Buffer.from(receivedNonce, 'utf8');
      const matches =
        receivedBuf.length === expectedBuf.length && timingSafeEqual(receivedBuf, expectedBuf);

      if (!matches) {
        badAttempts += 1;
        const exhausted = badAttempts >= MAX_DEV_AUTH_BAD_ATTEMPTS;
        if (exhausted) {
          secretToken = '';
        }
        res.writeHead(403, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          ...corsHeaders,
        });
        res.end(JSON.stringify({ ok: false, error: 'invalid_nonce' }));
        if (exhausted) {
          res.on('finish', () => {
            void close().then(() =>
              finishReject(new Error('dev-auth broker closed after repeated invalid nonce attempts')),
            );
          });
        }
        return;
      }

      claimed = true;
      const payload = JSON.stringify({ ok: true, token: secretToken });
      secretToken = '';
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      const elapsedMs = Date.now() - startedAt;
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...corsHeaders,
      });
      res.end(payload);
      res.on('finish', () => {
        void close().then(() => finishResolve({ claimed: true, elapsedMs }));
      });
    });
  });

  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', rejectListen);
      resolveListen();
    });
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  if (!port) {
    await close();
    throw new Error('failed to bind loopback dev-auth broker');
  }

  timeoutHandle = setTimeout(() => {
    void close().then(() =>
      finishReject(new Error(`dev-auth claim timed out after ${Math.round(safeTimeoutMs / 1000)}s`)),
    );
  }, safeTimeoutMs);

  return { port, nonce, waitForClaim, close };
}

function resolveAuthLease({ leaseDir, targetSession, worktreeFlag }) {
  const allEntries = readAllLeases(leaseDir);
  if (targetSession) {
    const validId = validateSessionId(targetSession);
    const exact = allEntries.find(({ lease }) => lease.sessionId === validId);
    if (!exact) {
      throw new Error(`lease not found for session '${validId}'`);
    }
    return exact.lease;
  }

  const now = Date.now();
  const isEntryActive = ({ lease }) => {
    const worktreeExists = Boolean(lease.worktree && existsSync(lease.worktree));
    const metroAlive =
      Number.isInteger(lease.metroPid) && lease.metroPid > 0
        ? isPidAlive(lease.metroPid)
        : true;
    return !shouldReapLease(lease, now, { worktreeExists, metroAlive }).reap;
  };

  const activeEntries = allEntries.filter(isEntryActive);
  if (worktreeFlag) {
    const worktreeAliases = new Set(worktreePathAliases(worktreeFlag));
    const matching = activeEntries.filter(({ lease }) =>
      worktreePathAliases(lease.worktree).some((alias) => worktreeAliases.has(alias)),
    );
    if (matching.length === 1) return matching[0].lease;
    if (matching.length > 1) {
      throw new Error(
        `multiple active leases found for worktree '${worktreeFlag}'; pass <sessionId> explicitly (${matching.map((m) => m.lease.sessionId).join(', ')})`,
      );
    }
    return null;
  }

  if (activeEntries.length === 1) return activeEntries[0].lease;
  if (activeEntries.length > 1) {
    throw new Error(
      `multiple active leases found; pass <sessionId> or --worktree (${activeEntries.map((m) => m.lease.sessionId).join(', ')})`,
    );
  }
  return null;
}

function resolveTargetUdid({ flags, positional, allowNoLease = false }) {
  const leaseDir = getLeaseDir();
  const targetSession = positional[0] || flags.session || '';
  const worktreeFlag = flags.worktree ? resolve(flags.worktree) : '';
  const matchedLease =
    flags.udid && !targetSession && !worktreeFlag
      ? null
      : resolveAuthLease({ leaseDir, targetSession, worktreeFlag });

  if (worktreeFlag && !matchedLease && !flags.udid && !allowNoLease) {
    throw new Error(`no active simulator lease found for worktree: ${worktreeFlag}`);
  }

  return {
    matchedLease,
    udid: String(flags.udid || matchedLease?.udid || '').trim(),
  };
}

async function cmdAuth(flags, positional) {
  if (Object.hasOwn(flags, 'token')) {
    throw new Error('refusing raw --token flag; use Keychain or --token-env <ENV_VAR>');
  }

  const noOpen = Boolean(flags['no-open']);
  const { matchedLease, udid } = resolveTargetUdid({
    flags,
    positional,
    allowNoLease: noOpen,
  });

  const metroPort = flags.port ? positiveInt(flags.port, '--port') : matchedLease?.port || null;
  const { scheme, source: schemeSource } = resolveAuthScheme({
    explicitScheme: flags.scheme ? String(flags.scheme).trim() : '',
    lease: matchedLease,
    udid,
    edition: flags.edition,
  });
  const timeoutSec = flags.timeout
    ? positiveInt(flags.timeout, '--timeout')
    : DEFAULT_AUTH_TIMEOUT_SECONDS;

  if (!noOpen && !udid) {
    throw new Error(
      'auth requires an active simulator session, --udid <uuid>, or --no-open',
    );
  }
  if (scheme === 'exp' && !metroPort) {
    throw new Error('scheme "exp" requires --port <n> or an active simulator lease with Metro');
  }

  const hasProfile = Object.hasOwn(flags, 'profile');
  const rawProfile = hasProfile ? String(flags.profile || '').trim() : '';
  if (hasProfile && !Object.hasOwn(AUTH_PROFILE_KEYCHAIN_SERVICES, rawProfile)) {
    throw new Error(
      `invalid --profile '${rawProfile}' (expected one of: ${Object.keys(AUTH_PROFILE_KEYCHAIN_SERVICES).join(', ')})`,
    );
  }
  if (hasProfile && (flags['keychain-service'] || flags['token-env'])) {
    throw new Error('--profile cannot be combined with --keychain-service or --token-env');
  }

  let token = '';
  if (flags['token-env']) {
    const varName = String(flags['token-env']).trim();
    if (!varName) {
      throw new Error('--token-env requires a non-empty variable name');
    }
    token = String(process.env[varName] || '').trim();
    if (!token) {
      throw new Error(`environment variable '${varName}' is missing or empty`);
    }
  } else {
    const service = rawProfile
      ? AUTH_PROFILE_KEYCHAIN_SERVICES[rawProfile]
      : String(flags['keychain-service'] || DEFAULT_AUTH_KEYCHAIN_SERVICE).trim();
    const account = String(
      flags['keychain-account'] || process.env.USER || process.env.LOGNAME || '',
    ).trim();
    token = readKeychainDevAuthToken({ service, account });
  }

  const broker = await startDevAuthBroker({
    token,
    timeoutMs: timeoutSec * 1000,
  });
  token = '';

  const deepLinkUrl = buildDevAuthDeepLink({
    scheme,
    metroPort,
    brokerPort: broker.port,
    nonce: broker.nonce,
  });

  try {
    if (noOpen) {
      process.stderr.write(
        `${JSON.stringify({ ok: true, mode: 'manual', url: deepLinkUrl, port: broker.port, timeoutMs: timeoutSec * 1000 })}\n`,
      );
    } else {
      runSimctl(['openurl', udid, deepLinkUrl]);
    }
    const result = await broker.waitForClaim;
    const out = {
      ok: true,
      claimed: true,
      udid: udid || null,
      scheme,
      schemeSource,
      ...(rawProfile ? { profile: rawProfile } : {}),
      elapsedMs: result.elapsedMs,
    };
    if (flags.json) {
      process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    } else {
      process.stdout.write(
        `sim-verify auth: claimed=true udid=${out.udid ?? '-'} scheme=${out.scheme} elapsedMs=${out.elapsedMs}\n`,
      );
    }
    return 0;
  } catch (err) {
    await broker.close();
    throw err;
  }
}

async function cmdSeedMedia(flags, positional) {
  const { filterManifestItems, resolveFixturesDir, resolveSafeFixturePath } = await import(
    './qa-fixtures.mjs'
  );
  const { udid } = resolveTargetUdid({ flags, positional });
  if (!udid) {
    throw new Error('seed-media requires an active simulator session or --udid <uuid>');
  }
  const fixturesDir = resolveFixturesDir(flags['fixtures-dir']);
  const manifestPath = join(fixturesDir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(
      `manifest.json not found in ${fixturesDir}; run 'bun run qa:fixtures -- build --fixtures-dir "${fixturesDir}"' first`,
    );
  }
  const set = String(flags.set || 'core').trim();
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const matching = filterManifestItems(manifest?.items, { set });

  const seedablePaths = [];
  const addedIds = [];
  const skipped = [];
  for (const item of matching) {
    if (item.seedableInSimPhotos === false) {
      skipped.push({ id: item.id, path: item.path, reason: 'non-seedable' });
      continue;
    }
    const absPath = resolveSafeFixturePath(fixturesDir, item.path);
    if (!existsSync(absPath)) {
      throw new Error(`fixture file missing on disk: ${absPath}`);
    }
    seedablePaths.push(absPath);
    addedIds.push(item.id);
  }

  if (seedablePaths.length === 0) {
    throw new Error(`no seedable media fixtures found for set '${set}' in ${fixturesDir}`);
  }

  runSimctl(['addmedia', udid, ...seedablePaths]);

  const out = {
    ok: true,
    udid,
    fixturesDir,
    set,
    addedCount: seedablePaths.length,
    addedIds,
    skippedCount: skipped.length,
    skipped,
  };
  if (flags.json) {
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  } else {
    process.stdout.write(
      `sim-verify seed-media: udid=${udid} set=${set} added=${out.addedCount} skipped=${out.skippedCount}\n`,
    );
  }
  return 0;
}

function cmdPrivacy(flags, positional) {
  const action = String(flags.action || '').trim();
  if (!PRIVACY_ACTIONS.includes(action)) {
    throw new Error(
      `privacy requires --action <${PRIVACY_ACTIONS.join('|')}> (got '${action}')`,
    );
  }
  const service = String(flags.service || 'photos').trim();
  if (!PRIVACY_SERVICES.includes(service)) {
    throw new Error(
      `invalid --service '${service}' (expected one of: ${PRIVACY_SERVICES.join(', ')})`,
    );
  }
  const { matchedLease, udid } = resolveTargetUdid({ flags, positional });
  if (!udid) {
    throw new Error('privacy requires an active simulator session or --udid <uuid>');
  }
  const bundleId = resolveTargetBundleId({
    explicitBundleId: flags['bundle-id'] ? String(flags['bundle-id']).trim() : '',
    lease: matchedLease,
    udid,
    edition: flags.edition,
  });
  if (!bundleId) {
    throw new Error('--bundle-id must not be empty');
  }

  runSimctl(['privacy', udid, action, service, bundleId]);

  const out = {
    ok: true,
    udid,
    action,
    service,
    bundleId,
  };
  if (flags.json) {
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  } else {
    process.stdout.write(
      `sim-verify privacy: udid=${udid} action=${action} service=${service} bundleId=${bundleId}\n`,
    );
  }
  return 0;
}

function printHelp() {
  process.stdout.write(
    [
      'sim-verify.mjs — Lease-tracked iOS Simulator, Metro & GUI lifecycle manager',
      '',
      'Usage:',
      '  node scripts/ops/sim-verify.mjs up [--worktree <dir>] [--session <id>] [--port <n>] [--udid <uuid>] [--create-device <name>] [--device-type <id>] [--runtime <id>] [--edition <cn|global>] [--bundle-id <id>] [--launch] [--erase-on-down] [--gui] [--no-metro] [--clear] [--ttl <sec>] [--startup-timeout <sec>] [--no-auto-reap] [--json]',
      '  node scripts/ops/sim-verify.mjs auth [<sessionId>] [--worktree <dir>] [--udid <uuid>] [--port <n>] [--scheme <scheme>] [--edition <cn|global>] [--profile <main|low|revoked|readonly>] [--keychain-service <svc>] [--keychain-account <acc>] [--token-env <VAR>] [--timeout <sec>] [--no-open] [--json]',
      '  node scripts/ops/sim-verify.mjs seed-media [<sessionId>] [--worktree <dir>] [--udid <uuid>] [--fixtures-dir <dir>] [--set <core|compat|negative|all>] [--json]',
      '  node scripts/ops/sim-verify.mjs privacy [<sessionId>] [--worktree <dir>] [--udid <uuid>] --action <grant|revoke|reset> [--service <photos|photos-add|camera|all>] [--bundle-id <id>] [--edition <cn|global>] [--json]',
      '  node scripts/ops/sim-verify.mjs register-gui <sessionId> --pid <pid> [--cmd-match <str>] [--json]',
      '  node scripts/ops/sim-verify.mjs register-proc <sessionId> --pid <pid> [--pgid <pgid>] [--port <n>] [--label <str>] [--cmd-match <str>] [--json]',
      '  node scripts/ops/sim-verify.mjs down [<sessionId>] [--worktree <dir>] [--all] [--keep-booted] [--erase] [--json]',
      '  node scripts/ops/sim-verify.mjs status [--json]',
      '  node scripts/ops/sim-verify.mjs reap [--dry-run] [--json]',
      '  node scripts/ops/sim-verify.mjs prune-derived-data [--worktree <dir> | --orphans --repo-root <dir>] [--derived-data-dir <dir>] [--dry-run] [--json]',
    ].join('\n') + '\n',
  );
}

export async function runCli(argv = process.argv.slice(2)) {
  const { subcommand, flags, positional } = parseArgs(argv);
  switch (subcommand) {
    case 'help':
      printHelp();
      return 0;
    case 'up':
      return await cmdUp(flags);
    case 'auth':
      return await cmdAuth(flags, positional);
    case 'seed-media':
      return await cmdSeedMedia(flags, positional);
    case 'privacy':
      return cmdPrivacy(flags, positional);
    case 'register-gui':
      return cmdRegisterGui(flags, positional);
    case 'register-proc':
      return cmdRegisterProc(flags, positional);
    case 'down':
      return await cmdDown(flags, positional);
    case 'status':
      return cmdStatus(flags);
    case 'reap':
      return await cmdReap(flags);
    case 'prune-derived-data':
      return cmdPruneDerivedData(flags);
    default:
      throw new Error(`unknown subcommand: ${subcommand}`);
  }
}

const resolvedArgv1 = (() => {
  if (!process.argv[1]) return '';
  try {
    return realpathSync(resolve(process.argv[1]));
  } catch {
    return resolve(process.argv[1]);
  }
})();

const isEntrypoint =
  Boolean(process.argv[1]) &&
  (import.meta.url === pathToFileURL(resolvedArgv1).href ||
    import.meta.url === pathToFileURL(resolve(process.argv[1])).href);

if (isEntrypoint) {
  runCli()
    .then((code) => {
      process.exit(code);
    })
    .catch((err) => {
      console.error(`sim-verify: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
