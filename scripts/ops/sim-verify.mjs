#!/usr/bin/env node
/**
 * sim-verify — Lease-tracked iOS Simulator, Metro, and GUI lifecycle manager.
 *
 * Subcommands:
 *   sim-verify.mjs up [--worktree <dir>] [--session <id>] [--port <n>] [--udid <uuid>]
 *                     [--gui] [--no-metro] [--clear] [--ttl <sec>] [--startup-timeout <sec>]
 *                     [--no-auto-reap] [--json]
 *   sim-verify.mjs register-gui <sessionId> --pid <pid> [--cmd-match <str>] [--json]
 *   sim-verify.mjs register-proc <sessionId> --pid <pid> [--pgid <pgid>] [--port <n>]
 *                                [--label <str>] [--cmd-match <str>] [--json]
 *   sim-verify.mjs down [<sessionId>] [--worktree <dir>] [--all] [--keep-booted] [--json]
 *   sim-verify.mjs status [--json]
 *   sim-verify.mjs reap [--dry-run] [--json]
 */

import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SESSION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const DEFAULT_PORT_MIN = 8090;
const DEFAULT_PORT_MAX = 8199;
const DEFAULT_TTL_SECONDS = 1800;
const DEFAULT_STARTUP_TIMEOUT_SECONDS = 60;
const EXPO_BUNDLE_ID = 'host.exp.Exponent';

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

async function teardownSingleLease({
  lease,
  leasePath,
  remainingActive,
  keepBooted,
  warn,
}) {
  const errors = [];
  const killed = [];
  const handedOff = [];
  const shutdownUdid = [];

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
      if (lease.bootedByMe && !peers.some((item) => item.lease.bootedByMe)) {
        const nextOwner = { ...peers[0].lease, bootedByMe: true };
        writeLeaseAtomic(peers[0].leasePath, nextOwner);
        peers[0].lease = nextOwner;
        handedOff.push({ udid: lease.udid, toSessionId: nextOwner.sessionId });
      }
    } else {
      runSimctl(['terminate', lease.udid, EXPO_BUNDLE_ID], { allowFail: true });
      if (lease.bootedByMe && !keepBooted) {
        const shutRes = runSimctl(['shutdown', lease.udid], { allowFail: true });
        const postState = getDeviceState(lease.udid);
        if (postState === 'Booted') {
          errors.push(
            `simulator ${lease.udid} remained Booted after simctl shutdown (${shutRes.stderr.trim() || 'no stderr'})`,
          );
        } else {
          shutdownUdid.push(lease.udid);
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
      ['gui', 'no-metro', 'clear', 'no-auto-reap', 'json', 'all', 'keep-booted', 'dry-run'].includes(
        key,
      )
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
  const udid = flags.udid ? String(flags.udid).trim() : '';
  const withGui = Boolean(flags.gui);
  const skipMetro = Boolean(flags['no-metro']);
  const clearCache = Boolean(flags.clear);
  const noAutoReap = Boolean(flags['no-auto-reap']);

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
    guiPid: null,
    guiCmdMatch: 'DeviceHub',
    extraProcs: [],
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + ttlSec * 1000).toISOString(),
  };

  let createdLease = false;
  const cleanupPartial = async () => {
    if (!createdLease && !lease.bootedByMe && !lease.metroPid && !lease.guiPid) return;
    const all = readAllLeases(leaseDir);
    const remainingActive = collectActiveRemainingLeases(all, new Set([sessionId]), leaseDir);
    await teardownSingleLease({
      lease,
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

    if (udid) {
      const initialState = getDeviceState(udid);
      const needsBoot = initialState !== 'Booted';
      if (needsBoot) {
        runSimctl(['boot', udid]);
        lease.bootedByMe = true;
        writeLeaseAtomic(leasePath, lease);
        runSimctl(['bootstatus', udid, '-b']);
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
      bootedByMe: lease.bootedByMe,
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
  for (const { lease, leasePath } of targets) {
    const res = await teardownSingleLease({
      lease,
      leasePath,
      remainingActive,
      keepBooted,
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
    warnings,
    errors: allErrors,
  };

  if (flags.json) {
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  } else {
    process.stdout.write(
      `sim-verify down: sessions=${summary.cleanedSessions.length} killed=${summary.killedPids.length} shutdown=${summary.shutdownUdid.length} errors=${allErrors.length}\n`,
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
  for (const { lease, leasePath } of candidates) {
    results.push(
      await teardownSingleLease({
        lease,
        leasePath,
        remainingActive,
        keepBooted: false,
        warn,
      }),
    );
  }
  const allErrors = results.flatMap((r) => r.errors);
  const out = {
    reaped: results.map((r) => r.sessionId),
    killedPids: results.flatMap((r) => r.killed),
    shutdownUdid: results.flatMap((r) => r.shutdownUdid),
    warnings,
    errors: allErrors,
  };
  if (flags.json) {
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  } else if (!flags.quiet) {
    process.stdout.write(
      `sim-verify reap: reaped=${out.reaped.length} killed=${out.killedPids.length} shutdown=${out.shutdownUdid.length} errors=${allErrors.length}\n`,
    );
  }
  return allErrors.length === 0 ? 0 : 1;
}

function printHelp() {
  process.stdout.write(
    [
      'sim-verify.mjs — Lease-tracked iOS Simulator, Metro & GUI lifecycle manager',
      '',
      'Usage:',
      '  node scripts/ops/sim-verify.mjs up [--worktree <dir>] [--session <id>] [--port <n>] [--udid <uuid>] [--gui] [--no-metro] [--clear] [--ttl <sec>] [--startup-timeout <sec>] [--no-auto-reap] [--json]',
      '  node scripts/ops/sim-verify.mjs register-gui <sessionId> --pid <pid> [--cmd-match <str>] [--json]',
      '  node scripts/ops/sim-verify.mjs register-proc <sessionId> --pid <pid> [--pgid <pgid>] [--port <n>] [--label <str>] [--cmd-match <str>] [--json]',
      '  node scripts/ops/sim-verify.mjs down [<sessionId>] [--worktree <dir>] [--all] [--keep-booted] [--json]',
      '  node scripts/ops/sim-verify.mjs status [--json]',
      '  node scripts/ops/sim-verify.mjs reap [--dry-run] [--json]',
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
