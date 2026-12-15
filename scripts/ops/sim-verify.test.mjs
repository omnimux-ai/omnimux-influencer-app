import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { isPidAlive, shouldReapLease, validateSessionId } from './sim-verify.mjs';

const SIM_VERIFY_PATH = fileURLToPath(new URL('./sim-verify.mjs', import.meta.url));

function setupSandbox() {
  const root = mkdtempSync(join(tmpdir(), 'starmiro-sim-verify-test-'));
  const leaseDir = join(root, 'leases');
  const worktree = join(root, 'wt-demo');
  const simStatePath = join(root, 'sim-state.json');
  const simLogPath = join(root, 'sim-calls.json');
  const simctlBin = join(root, 'mock-simctl.cjs');
  const openBin = join(root, 'mock-open.cjs');
  const metroBin = join(root, 'mock-metro.cjs');
  const failMetroBin = join(root, 'mock-metro-fail.cjs');

  mkdirSync(leaseDir, { recursive: true });
  mkdirSync(worktree, { recursive: true });

  writeFileSync(
    simStatePath,
    JSON.stringify({
      devices: {
        'UDID-SHARED': { name: 'iPhone 17 Pro', state: 'Shutdown', runtime: 'iOS-26-5' },
        'UDID-ORPHAN': { name: 'iPhone 17e', state: 'Booted', runtime: 'iOS-26-5' },
        'UDID-ROLLBACK': { name: 'iPhone Air', state: 'Shutdown', runtime: 'iOS-26-5' },
      },
    }),
  );
  writeFileSync(simLogPath, '[]');

  writeFileSync(
    simctlBin,
    `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require('node:fs');
const statePath = process.env.MOCK_SIM_STATE;
const logPath = process.env.MOCK_SIM_LOG;
const args = process.argv.slice(2);
const state = JSON.parse(readFileSync(statePath, 'utf8'));
const calls = JSON.parse(readFileSync(logPath, 'utf8'));
calls.push(args);

if (args[0] === 'list' && args[1] === 'devices' && args[2] === '-j') {
  const grouped = {};
  for (const [udid, dev] of Object.entries(state.devices)) {
    grouped[dev.runtime] = grouped[dev.runtime] || [];
    grouped[dev.runtime].push({ udid, name: dev.name, state: dev.state });
  }
  writeFileSync(logPath, JSON.stringify(calls));
  process.stdout.write(JSON.stringify({ devices: grouped }));
  process.exit(0);
}
if (args[0] === 'boot' && args[1]) {
  if (state.devices[args[1]]) state.devices[args[1]].state = 'Booted';
  writeFileSync(statePath, JSON.stringify(state));
  writeFileSync(logPath, JSON.stringify(calls));
  process.exit(0);
}
if (args[0] === 'bootstatus') {
  writeFileSync(logPath, JSON.stringify(calls));
  process.exit(0);
}
if (args[0] === 'terminate') {
  writeFileSync(logPath, JSON.stringify(calls));
  process.exit(0);
}
if (args[0] === 'shutdown' && args[1]) {
  if (state.devices[args[1]]) state.devices[args[1]].state = 'Shutdown';
  writeFileSync(statePath, JSON.stringify(state));
  writeFileSync(logPath, JSON.stringify(calls));
  process.exit(0);
}
writeFileSync(logPath, JSON.stringify(calls));
process.exit(0);
`,
  );
  chmodSync(simctlBin, 0o755);

  writeFileSync(
    openBin,
    `#!/usr/bin/env node
process.stderr.write(process.env.MOCK_OPEN_ERROR || 'mock open failure\\n');
process.exit(Number(process.env.MOCK_OPEN_EXIT || '1'));
`,
  );
  chmodSync(openBin, 0o755);

  writeFileSync(
    metroBin,
    `#!/usr/bin/env node
const http = require('node:http');
const port = Number(process.argv[2]);
const server = http.createServer((req, res) => {
  if (req.url === '/status') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('packager-status:running');
    return;
  }
  res.writeHead(404);
  res.end();
});
server.listen(port, '127.0.0.1');
`,
  );
  chmodSync(metroBin, 0o755);

  writeFileSync(
    failMetroBin,
    `#!/usr/bin/env node
console.error('synthetic metro crash');
process.exit(1);
`,
  );
  chmodSync(failMetroBin, 0o755);

  const env = {
    ...process.env,
    OMNIMUX_SIM_LEASE_DIR: leaseDir,
    OMNIMUX_SIMCTL_BIN: simctlBin,
    OMNIMUX_SIM_OPEN_BIN: openBin,
    OMNIMUX_SIM_GUI_APP: '/Applications/Xcode.app/Contents/Applications/DeviceHub.app',
    OMNIMUX_SIM_EXPO_BIN: metroBin,
    OMNIMUX_SIM_EXPO_ARGS_JSON: JSON.stringify(['{port}']),
    MOCK_SIM_STATE: simStatePath,
    MOCK_SIM_LOG: simLogPath,
  };

  return {
    root,
    leaseDir,
    worktree,
    simStatePath,
    simLogPath,
    failMetroBin,
    env,
  };
}

function runSim(args, env, cwd = undefined) {
  return spawnSync(process.execPath, [SIM_VERIFY_PATH, ...args], {
    cwd,
    env,
    encoding: 'utf8',
  });
}

async function spawnSigtermStub(root, name, ignoreSigterm = true) {
  const readyFile = join(root, `${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.ready`);
  const scriptPath = join(root, `${name}.cjs`);
  writeFileSync(
    scriptPath,
    `const { writeFileSync } = require('node:fs');
${ignoreSigterm ? "process.on('SIGTERM', () => {});" : ''}
writeFileSync(${JSON.stringify(readyFile)}, 'ready');
setInterval(() => {}, 1000);
`,
  );
  const child = spawn(process.execPath, [scriptPath], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();

  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    if (existsSync(readyFile)) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.equal(existsSync(readyFile), true, `stub ${name} failed to signal readiness`);
  return { pid: child.pid, pgid: child.pid, scriptPath };
}

function forceKillSafe(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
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

test('validateSessionId rejects traversal and invalid characters', () => {
  assert.equal(validateSessionId('sim-2026-abcd'), 'sim-2026-abcd');
  assert.throws(() => validateSessionId('../escape'));
  assert.throws(() => validateSessionId('a/b'));
  assert.throws(() => validateSessionId(''));
});

test('up, register-proc, status, and down manage Metro + extraProc + simulator cleanly', async () => {
  const sb = setupSandbox();
  const trackPids = [];
  try {
    const upRes = runSim(
      ['up', '--worktree', sb.worktree, '--session', 'sess-basic', '--udid', 'UDID-SHARED', '--json'],
      sb.env,
    );
    assert.equal(upRes.status, 0, upRes.stderr);
    const up = JSON.parse(upRes.stdout);
    trackPids.push(up.metroPid);
    assert.equal(up.sessionId, 'sess-basic');
    assert.equal(up.bootedByMe, true);
    assert.equal(isPidAlive(up.metroPid), true);
    assert.equal(existsSync(up.leasePath), true);

    const extra = await spawnSigtermStub(sb.root, 'extra-http', false);
    trackPids.push(extra.pid);
    const regExtra = runSim(
      [
        'register-proc',
        'sess-basic',
        '--pid',
        String(extra.pid),
        '--pgid',
        String(extra.pgid),
        '--label',
        'h5-static',
        '--cmd-match',
        'extra-http',
      ],
      sb.env,
    );
    assert.equal(regExtra.status, 0, regExtra.stderr);

    const statusRes = runSim(['status', '--json'], sb.env);
    assert.equal(statusRes.status, 0, statusRes.stderr);
    const status = JSON.parse(statusRes.stdout);
    assert.equal(status.leases.length, 1);
    assert.equal(status.leases[0].state, 'active');
    assert.equal(status.leases[0].metroAlive, true);
    assert.equal(status.leases[0].extraProcs[0].alive, true);

    const downRes = runSim(['down', 'sess-basic', '--json'], sb.env);
    assert.equal(downRes.status, 0, `${downRes.stderr}\n${downRes.stdout}`);
    const down = JSON.parse(downRes.stdout);
    assert.deepEqual(down.errors, []);
    assert.equal(isPidAlive(up.metroPid), false);
    assert.equal(isPidAlive(extra.pid), false);
    assert.equal(existsSync(up.leasePath), false);

    const simState = JSON.parse(readFileSync(sb.simStatePath, 'utf8'));
    assert.equal(simState.devices['UDID-SHARED'].state, 'Shutdown');
    const calls = JSON.parse(readFileSync(sb.simLogPath, 'utf8'));
    assert.equal(calls.some((c) => c[0] === 'terminate' && c[1] === 'UDID-SHARED'), true);
    assert.equal(calls.some((c) => c[0] === 'shutdown' && c[1] === 'UDID-SHARED'), true);
  } finally {
    trackPids.forEach(forceKillSafe);
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test('down escalates to SIGKILL for SIGTERM-ignoring GUI process (DeviceHub regression)', async () => {
  const sb = setupSandbox();
  const trackPids = [];
  try {
    const upRes = runSim(
      ['up', '--worktree', sb.worktree, '--session', 'sess-gui', '--no-metro', '--json'],
      sb.env,
    );
    assert.equal(upRes.status, 0, upRes.stderr);

    const stubbornGui = await spawnSigtermStub(sb.root, 'stubborn-devicehub', true);
    trackPids.push(stubbornGui.pid);

    const regGui = runSim(
      [
        'register-gui',
        'sess-gui',
        '--pid',
        String(stubbornGui.pid),
        '--cmd-match',
        'stubborn-devicehub',
      ],
      sb.env,
    );
    assert.equal(regGui.status, 0, regGui.stderr);

    const downRes = runSim(['down', 'sess-gui', '--json'], sb.env);
    assert.equal(downRes.status, 0, `${downRes.stderr}\n${downRes.stdout}`);
    const down = JSON.parse(downRes.stdout);
    assert.deepEqual(down.errors, []);
    assert.equal(down.killedPids.includes(stubbornGui.pid), true);
    assert.equal(isPidAlive(stubbornGui.pid), false);
  } finally {
    trackPids.forEach(forceKillSafe);
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test('concurrent sessions sharing one UDID hand off bootedByMe ownership until the last exits', async () => {
  const sb = setupSandbox();
  const trackPids = [];
  try {
    const resA = runSim(
      ['up', '--worktree', sb.worktree, '--session', 'sess-a', '--udid', 'UDID-SHARED', '--json'],
      sb.env,
    );
    assert.equal(resA.status, 0, resA.stderr);
    const a = JSON.parse(resA.stdout);
    trackPids.push(a.metroPid);
    assert.equal(a.bootedByMe, true);

    const resB = runSim(
      ['up', '--worktree', sb.worktree, '--session', 'sess-b', '--udid', 'UDID-SHARED', '--json'],
      sb.env,
    );
    assert.equal(resB.status, 0, resB.stderr);
    const b = JSON.parse(resB.stdout);
    trackPids.push(b.metroPid);
    assert.equal(b.bootedByMe, false);
    assert.notEqual(a.port, b.port);

    // Tearing down A stops A's Metro and transfers bootedByMe to B without shutting down UDID-SHARED.
    const downA = JSON.parse(runSim(['down', 'sess-a', '--json'], sb.env).stdout);
    assert.equal(isPidAlive(a.metroPid), false);
    assert.equal(isPidAlive(b.metroPid), true);
    assert.deepEqual(downA.shutdownUdid, []);
    assert.equal(downA.handedOff.length, 1);
    assert.equal(downA.handedOff[0].toSessionId, 'sess-b');

    const leaseB = JSON.parse(readFileSync(b.leasePath, 'utf8'));
    assert.equal(leaseB.bootedByMe, true);
    assert.equal(JSON.parse(readFileSync(sb.simStatePath, 'utf8')).devices['UDID-SHARED'].state, 'Booted');

    // Tearing down B now shuts down UDID-SHARED.
    const downB = JSON.parse(runSim(['down', 'sess-b', '--json'], sb.env).stdout);
    assert.equal(isPidAlive(b.metroPid), false);
    assert.deepEqual(downB.shutdownUdid, ['UDID-SHARED']);
    assert.equal(JSON.parse(readFileSync(sb.simStatePath, 'utf8')).devices['UDID-SHARED'].state, 'Shutdown');
  } finally {
    trackPids.forEach(forceKillSafe);
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test('reap selectively cleans expired, missing-worktree, and dead-metro leases while preserving active sessions', async () => {
  const sb = setupSandbox();
  const trackPids = [];
  try {
    // Active session (a)
    const resActive = runSim(
      ['up', '--worktree', sb.worktree, '--session', 'active-keep', '--json'],
      sb.env,
    );
    assert.equal(resActive.status, 0, resActive.stderr);
    const active = JSON.parse(resActive.stdout);
    trackPids.push(active.metroPid);

    // Expired lease (b) with SIGTERM-ignoring stub
    const expGui = await spawnSigtermStub(sb.root, 'expired-gui', true);
    trackPids.push(expGui.pid);
    writeFileSync(
      join(sb.leaseDir, 'expired-lease.json'),
      JSON.stringify({
        version: 1,
        sessionId: 'expired-lease',
        worktree: sb.worktree,
        port: null,
        metroPid: null,
        guiPid: expGui.pid,
        guiCmdMatch: 'expired-gui',
        extraProcs: [],
        createdAt: '2020-01-01T00:00:00.000Z',
        expiresAt: '2020-01-01T00:10:00.000Z',
      }),
    );

    // Missing-worktree lease (c)
    const missingExtra = await spawnSigtermStub(sb.root, 'missing-wt-proc', true);
    trackPids.push(missingExtra.pid);
    writeFileSync(
      join(sb.leaseDir, 'missing-wt.json'),
      JSON.stringify({
        version: 1,
        sessionId: 'missing-wt',
        worktree: join(sb.root, 'deleted-worktree'),
        port: null,
        metroPid: null,
        guiPid: null,
        extraProcs: [{ pid: missingExtra.pid, pgid: missingExtra.pgid, cmdMatch: 'missing-wt-proc' }],
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      }),
    );

    // Dead-metro lease (d) holding booted UDID-ORPHAN
    const deadMetroGui = await spawnSigtermStub(sb.root, 'dead-metro-gui', true);
    trackPids.push(deadMetroGui.pid);
    writeFileSync(
      join(sb.leaseDir, 'dead-metro.json'),
      JSON.stringify({
        version: 1,
        sessionId: 'dead-metro',
        worktree: sb.worktree,
        port: null,
        metroPid: 999999,
        guiPid: deadMetroGui.pid,
        guiCmdMatch: 'dead-metro-gui',
        udid: 'UDID-ORPHAN',
        bootedByMe: true,
        extraProcs: [],
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      }),
    );

    assert.equal(shouldReapLease({ expiresAt: '2020-01-01T00:00:00.000Z' }, Date.now()).reap, true);

    const dry = JSON.parse(runSim(['reap', '--dry-run', '--json'], sb.env).stdout);
    assert.deepEqual(dry.candidates.map((c) => c.sessionId).sort(), [
      'dead-metro',
      'expired-lease',
      'missing-wt',
    ]);
    assert.equal(isPidAlive(expGui.pid), true);

    const reapRes = runSim(['reap', '--json'], sb.env);
    assert.equal(reapRes.status, 0, `${reapRes.stderr}\n${reapRes.stdout}`);
    const reaped = JSON.parse(reapRes.stdout);
    assert.deepEqual(reaped.errors, []);
    assert.deepEqual(reaped.reaped.sort(), ['dead-metro', 'expired-lease', 'missing-wt']);
    assert.equal(isPidAlive(expGui.pid), false);
    assert.equal(isPidAlive(missingExtra.pid), false);
    assert.equal(isPidAlive(deadMetroGui.pid), false);
    assert.equal(JSON.parse(readFileSync(sb.simStatePath, 'utf8')).devices['UDID-ORPHAN'].state, 'Shutdown');

    // Active session remained completely untouched.
    assert.equal(isPidAlive(active.metroPid), true);
    assert.equal(existsSync(active.leasePath), true);
  } finally {
    runSim(['down', 'active-keep'], sb.env);
    trackPids.forEach(forceKillSafe);
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test('up rolls back Metro, simulator boot, and lease file when startup or GUI launch fails', () => {
  const sb = setupSandbox();
  try {
    // Case 1: Metro exits early with error -> lease cleaned up.
    const crashEnv = { ...sb.env, OMNIMUX_SIM_EXPO_BIN: sb.failMetroBin };
    const fail1 = runSim(['up', '--worktree', sb.worktree, '--session', 'fail-metro'], crashEnv);
    assert.notEqual(fail1.status, 0);
    assert.equal(existsSync(join(sb.leaseDir, 'fail-metro.json')), false);

    // Case 2: Metro succeeds and UDID boots, then --gui fails -> Metro stopped, UDID shut down, lease removed.
    const fail2 = runSim(
      ['up', '--worktree', sb.worktree, '--session', 'fail-gui', '--udid', 'UDID-ROLLBACK', '--gui'],
      sb.env,
    );
    assert.notEqual(fail2.status, 0);
    assert.equal(existsSync(join(sb.leaseDir, 'fail-gui.json')), false);
    assert.equal(JSON.parse(readFileSync(sb.simStatePath, 'utf8')).devices['UDID-ROLLBACK'].state, 'Shutdown');
    const status = JSON.parse(runSim(['status', '--json'], sb.env).stdout);
    assert.equal(status.leases.length, 0);
  } finally {
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test('PID-reuse guard refuses to signal an unrelated live process whose command does not match', async () => {
  const sb = setupSandbox();
  const trackPids = [];
  try {
    const upRes = runSim(
      ['up', '--worktree', sb.worktree, '--session', 'sess-reuse', '--no-metro', '--json'],
      sb.env,
    );
    assert.equal(upRes.status, 0, upRes.stderr);

    const unrelated = await spawnSigtermStub(sb.root, 'unrelated-worker', false);
    trackPids.push(unrelated.pid);

    const reg = runSim(
      [
        'register-gui',
        'sess-reuse',
        '--pid',
        String(unrelated.pid),
        '--cmd-match',
        'NonExistentDeviceHubBinary',
      ],
      sb.env,
    );
    assert.equal(reg.status, 0, reg.stderr);

    const downRes = runSim(['down', 'sess-reuse', '--json'], sb.env);
    assert.equal(downRes.status, 0, downRes.stderr);
    const down = JSON.parse(downRes.stdout);
    assert.equal(isPidAlive(unrelated.pid), true);
    assert.equal(down.warnings.some((w) => w.includes('PID reuse guard')), true);
  } finally {
    trackPids.forEach(forceKillSafe);
    rmSync(sb.root, { recursive: true, force: true });
  }
});
