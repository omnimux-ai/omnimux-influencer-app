import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  AUTH_PROFILE_KEYCHAIN_SERVICES,
  buildDevAuthDeepLink,
  detectInstalledSimulatorApp,
  isAllowedDevAuthOrigin,
  isPidAlive,
  parsePlistWorkspacePath,
  pruneDerivedData,
  resolveAppCandidateOrder,
  resolveAuthScheme,
  resolveTargetBundleId,
  shouldReapLease,
  startDevAuthBroker,
  syncSimulatorAppJsLocation,
  validateSessionId,
} from './sim-verify.mjs';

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
      nextCreatedId: 1,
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
if (args[0] === 'list' && args[1] === 'runtimes' && args[2] === '-j') {
  writeFileSync(logPath, JSON.stringify(calls));
  process.stdout.write(JSON.stringify({
    runtimes: [
      {
        identifier: 'com.apple.CoreSimulator.SimRuntime.iOS-26-5',
        name: 'iOS 26.5',
        version: '26.5',
        isAvailable: true,
        supportedDeviceTypes: [
          {
            identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro',
            name: 'iPhone 17 Pro',
          },
        ],
      },
      {
        identifier: 'com.apple.CoreSimulator.SimRuntime.iOS-25-0',
        name: 'iOS 25.0',
        version: '25.0',
        isAvailable: true,
        supportedDeviceTypes: [
          {
            identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro',
            name: 'iPhone 16 Pro',
          },
        ],
      },
    ],
  }));
  process.exit(0);
}
if (args[0] === 'list' && args[1] === 'devicetypes' && args[2] === '-j') {
  writeFileSync(logPath, JSON.stringify(calls));
  process.stdout.write(JSON.stringify({
    devicetypes: [
      {
        identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro',
        name: 'iPhone 17 Pro',
      },
      {
        identifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-6s-Plus',
        name: 'iPhone 6s Plus',
      },
    ],
  }));
  process.exit(0);
}
if (args[0] === 'create' && args[1] && args[2] && args[3]) {
  const idx = state.nextCreatedId || 1;
  state.nextCreatedId = idx + 1;
  const udid = 'UDID-EPHEM-' + idx;
  state.devices[udid] = { name: args[1], state: 'Shutdown', runtime: args[3], deviceType: args[2] };
  writeFileSync(statePath, JSON.stringify(state));
  writeFileSync(logPath, JSON.stringify(calls));
  process.stdout.write(udid + '\\n');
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
if (args[0] === 'erase' && args[1]) {
  if (!state.devices[args[1]]) {
    writeFileSync(logPath, JSON.stringify(calls));
    process.stderr.write('Invalid device: ' + args[1] + '\\n');
    process.exit(1);
  }
  state.devices[args[1]].erasedCount = (state.devices[args[1]].erasedCount || 0) + 1;
  writeFileSync(statePath, JSON.stringify(state));
  writeFileSync(logPath, JSON.stringify(calls));
  process.exit(0);
}
if (args[0] === 'delete' && args[1]) {
  if (!state.devices[args[1]]) {
    writeFileSync(logPath, JSON.stringify(calls));
    process.stderr.write('Invalid device: ' + args[1] + '\\n');
    process.exit(1);
  }
  delete state.devices[args[1]];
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

function writeXmlPlist(plistPath, workspacePath, { withDate = false } = {}) {
  const escaped = workspacePath
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
  const dateBlock = withDate ? '  <key>LastAccessedDate</key>\n  <date>2026-12-15T10:00:00Z</date>\n' : '';
  writeFileSync(
    plistPath,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${dateBlock}  <key>WorkspacePath</key>
  <string>${escaped}</string>
</dict>
</plist>
`,
    'utf8',
  );
}

test('pruneDerivedData parses XML/binary info.plist, honors boundaries & --dry-run, and prunes only orphans or target worktree', () => {
  const root = mkdtempSync(join(tmpdir(), 'starmiro-derived-test-'));
  try {
    const repo = join(root, 'repo');
    const foreignRepo = join(root, 'foreign');
    const activeWt = join(repo, '.worktrees/active-task');
    const orphanWt = join(repo, '.worktrees/old-task');
    const orphanSubWt = join(repo, '.worktrees/old-sub');
    const outsideTarget = join(root, 'outside-do-not-delete');
    const outsidePlist = join(root, 'outside-info.plist');
    const ddDir = join(root, 'DerivedData');

    mkdirSync(activeWt, { recursive: true });
    mkdirSync(foreignRepo, { recursive: true });
    mkdirSync(outsideTarget, { recursive: true });
    mkdirSync(ddDir, { recursive: true });

    const ddPrimary = join(ddDir, 'app-primary');
    const ddActive = join(ddDir, 'app-active');
    const ddOrphan = join(ddDir, 'app-orphan');
    const ddOrphanAmp = join(ddDir, 'app-orphan-bin');
    const ddForeign = join(ddDir, 'app-foreign');
    const ddNoIndex = join(ddDir, 'ModuleCache.noindex');
    const ddSymlinkDir = join(ddDir, 'app-symlink-dir');
    const ddSymlinkPlist = join(ddDir, 'app-symlink-plist');

    for (const d of [ddPrimary, ddActive, ddOrphan, ddOrphanAmp, ddForeign, ddNoIndex, ddSymlinkPlist]) {
      mkdirSync(d, { recursive: true });
    }

    writeXmlPlist(join(ddPrimary, 'info.plist'), join(repo, 'ios/app.xcworkspace'));
    writeXmlPlist(join(ddActive, 'info.plist'), join(activeWt, 'ios/app.xcworkspace'));
    writeXmlPlist(join(ddOrphan, 'info.plist'), join(orphanWt, 'ios/app.xcworkspace'));
    // Include <date> + out-of-range numeric entity check; real Xcode info.plist always has LastAccessedDate (<date>).
    writeXmlPlist(join(ddOrphanAmp, 'info.plist'), `${orphanSubWt}/R&D/ios/app.xcworkspace`, { withDate: true });
    if (spawnSync('plutil', ['-convert', 'binary1', join(ddOrphanAmp, 'info.plist')]).status === 0) {
      assert.equal(parsePlistWorkspacePath(join(ddOrphanAmp, 'info.plist')), `${orphanSubWt}/R&D/ios/app.xcworkspace`);
    }
    writeXmlPlist(join(ddForeign, 'info.plist'), join(foreignRepo, '.worktrees/old-task/ios/app.xcworkspace'));
    writeXmlPlist(join(ddNoIndex, 'info.plist'), join(orphanWt, 'ios/app.xcworkspace'));
    writeXmlPlist(outsidePlist, join(orphanWt, 'ios/app.xcworkspace'));
    symlinkSync(outsideTarget, ddSymlinkDir);
    symlinkSync(outsidePlist, join(ddSymlinkPlist, 'info.plist'));

    assert.equal(parsePlistWorkspacePath(join(ddSymlinkPlist, 'info.plist')), null);

    // Dry-run orphan mode detects only the two missing .worktrees/<task> entries.
    const dryRes = pruneDerivedData({ orphans: true, repoRoot: repo, derivedDataDir: ddDir, dryRun: true });
    assert.deepEqual(dryRes.matched.map((m) => m.name).sort(), ['app-orphan', 'app-orphan-bin']);
    assert.deepEqual(dryRes.removed, []);
    assert.equal(existsSync(ddOrphan), true);

    // Real orphan mode removes only those two, preserving primary, active worktree, foreign repo, .noindex, and symlinks.
    const realOrphans = pruneDerivedData({ orphans: true, repoRoot: repo, derivedDataDir: ddDir });
    assert.deepEqual(realOrphans.errors, []);
    assert.deepEqual(realOrphans.removed.map((m) => m.name).sort(), ['app-orphan', 'app-orphan-bin']);
    assert.equal(existsSync(ddOrphan), false);
    assert.equal(existsSync(ddOrphanAmp), false);
    assert.equal(existsSync(ddPrimary), true);
    assert.equal(existsSync(ddActive), true);
    assert.equal(existsSync(ddForeign), true);
    assert.equal(existsSync(ddNoIndex), true);
    assert.equal(existsSync(outsideTarget), true);
    assert.equal(existsSync(ddSymlinkPlist), true);

    // CLI worktree mode removes only activeWt without matching sibling or primary.
    const cliRes = runSim(
      ['prune-derived-data', '--worktree', activeWt, '--derived-data-dir', ddDir, '--json'],
      process.env,
    );
    assert.equal(cliRes.status, 0, cliRes.stderr);
    const cliJson = JSON.parse(cliRes.stdout);
    assert.deepEqual(cliJson.removed.map((m) => m.name), ['app-active']);
    assert.equal(existsSync(ddActive), false);
    assert.equal(existsSync(ddPrimary), true);

    // Invalid flag combos fail explicitly.
    const bad1 = runSim(['prune-derived-data', '--worktree', activeWt, '--orphans', '--repo-root', repo], process.env);
    const bad2 = runSim(['prune-derived-data', '--orphans'], process.env);
    const bad3 = runSim(['prune-derived-data', '--repo-root', repo], process.env);
    assert.notEqual(bad1.status, 0);
    assert.notEqual(bad2.status, 0);
    assert.notEqual(bad3.status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('ephemeral simulator lifecycle: --create-device, rollback, peer handoff, --erase-on-down, --erase, and reap', () => {
  const sb = setupSandbox();
  try {
    // Incompatible or empty flags rejected cleanly.
    assert.notEqual(runSim(['up', '--worktree', sb.worktree, '--create-device', 'x', '--udid', 'UDID-SHARED', '--no-metro'], sb.env).status, 0);
    assert.notEqual(runSim(['up', '--worktree', sb.worktree, '--create-device', '', '--no-metro'], sb.env).status, 0);
    assert.notEqual(runSim(['down', '--all', '--erase', '--keep-booted'], sb.env).status, 0);

    // 1. --create-device creates & boots device, peer shares it + hands off ownership, last down shuts down & deletes it.
    const upA = JSON.parse(
      runSim(['up', '--worktree', sb.worktree, '--session', 'eph-a', '--no-metro', '--create-device', 'TestPhone', '--json'], sb.env).stdout,
    );
    assert.equal(upA.createdByMe, true);
    assert.equal(upA.bootedByMe, true);
    assert.match(upA.udid, /^UDID-EPHEM-/);

    const upB = JSON.parse(
      runSim(['up', '--worktree', sb.worktree, '--session', 'eph-b', '--no-metro', '--udid', upA.udid, '--json'], sb.env).stdout,
    );
    assert.equal(upB.createdByMe, false);
    assert.equal(upB.bootedByMe, false);

    const downA = JSON.parse(runSim(['down', 'eph-a', '--json'], sb.env).stdout);
    assert.deepEqual(downA.deletedUdid, []);
    assert.equal(downA.handedOff[0].toSessionId, 'eph-b');
    assert.equal(JSON.parse(readFileSync(upB.leasePath, 'utf8')).createdByMe, true);

    const downB = JSON.parse(runSim(['down', 'eph-b', '--json'], sb.env).stdout);
    assert.deepEqual(downB.shutdownUdid, [upA.udid]);
    assert.deepEqual(downB.deletedUdid, [upA.udid]);
    assert.equal(JSON.parse(readFileSync(sb.simStatePath, 'utf8')).devices[upA.udid], undefined);

    // 1b. --create-device with --runtime and omitted --device-type selects runtime's supported device type (not legacy iPhone-6s-Plus).
    const upRt = JSON.parse(
      runSim(
        [
          'up',
          '--worktree',
          sb.worktree,
          '--session',
          'eph-rt',
          '--no-metro',
          '--create-device',
          'CustomRtPhone',
          '--runtime',
          'com.apple.CoreSimulator.SimRuntime.iOS-25-0',
          '--json',
        ],
        sb.env,
      ).stdout,
    );
    assert.equal(
      JSON.parse(readFileSync(sb.simStatePath, 'utf8')).devices[upRt.udid].deviceType,
      'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro',
    );

    // 1c. Batch down (--worktree --erase) with another session sharing the same created UDID deletes it once cleanly (no error).
    const upShare = JSON.parse(
      runSim(['up', '--worktree', sb.worktree, '--session', 'eph-rt-peer', '--no-metro', '--udid', upRt.udid, '--json'], sb.env).stdout,
    );
    assert.equal(upShare.udid, upRt.udid);
    const batchDownRes = runSim(['down', '--worktree', sb.worktree, '--erase', '--json'], sb.env);
    assert.equal(batchDownRes.status, 0, `${batchDownRes.stderr}\n${batchDownRes.stdout}`);
    const batchDown = JSON.parse(batchDownRes.stdout);
    assert.deepEqual(batchDown.errors, []);
    assert.deepEqual(batchDown.deletedUdid, [upRt.udid]);
    assert.deepEqual(batchDown.erasedUdid, []);

    // 2. --create-device startup failure (--gui fails) rolls back by deleting newly created device.
    const failCreate = runSim(
      ['up', '--worktree', sb.worktree, '--session', 'eph-fail', '--no-metro', '--create-device', 'FailPhone', '--gui'],
      sb.env,
    );
    assert.notEqual(failCreate.status, 0);
    const stateAfterRollback = JSON.parse(readFileSync(sb.simStatePath, 'utf8'));
    assert.equal(Object.keys(stateAfterRollback.devices).some((k) => k.startsWith('UDID-EPHEM-')), false);

    // 2b. Metro crash before simulator stage must NOT erase pre-existing --udid even when --erase-on-down was requested.
    const metroCrash = runSim(
      ['up', '--worktree', sb.worktree, '--session', 'fail-metro-erase', '--udid', 'UDID-SHARED', '--erase-on-down'],
      { ...sb.env, OMNIMUX_SIM_EXPO_BIN: sb.failMetroBin },
    );
    assert.notEqual(metroCrash.status, 0);
    assert.equal(JSON.parse(readFileSync(sb.simStatePath, 'utf8')).devices['UDID-SHARED'].erasedCount || 0, 0);

    // 3. --erase-on-down and down --erase shut down & erase pre-existing UDID without deleting it.
    runSim(['up', '--worktree', sb.worktree, '--session', 'erase-1', '--no-metro', '--udid', 'UDID-SHARED', '--erase-on-down', '--json'], sb.env);
    const downErase1 = JSON.parse(runSim(['down', 'erase-1', '--json'], sb.env).stdout);
    assert.deepEqual(downErase1.erasedUdid, ['UDID-SHARED']);
    assert.equal(JSON.parse(readFileSync(sb.simStatePath, 'utf8')).devices['UDID-SHARED'].erasedCount, 1);

    runSim(['up', '--worktree', sb.worktree, '--session', 'erase-2', '--no-metro', '--udid', 'UDID-SHARED', '--json'], sb.env);
    const downErase2 = JSON.parse(runSim(['down', 'erase-2', '--erase', '--json'], sb.env).stdout);
    assert.deepEqual(downErase2.erasedUdid, ['UDID-SHARED']);
    assert.equal(JSON.parse(readFileSync(sb.simStatePath, 'utf8')).devices['UDID-SHARED'].erasedCount, 2);

    // 4. reap deletes/erases expired ephemeral leases.
    writeFileSync(
      join(sb.leaseDir, 'expired-eph.json'),
      JSON.stringify({
        version: 1,
        sessionId: 'expired-eph',
        worktree: sb.worktree,
        udid: 'UDID-ROLLBACK',
        bootedByMe: false,
        createdByMe: false,
        eraseOnDown: true,
        extraProcs: [],
        createdAt: '2020-01-01T00:00:00.000Z',
        expiresAt: '2020-01-01T00:10:00.000Z',
      }),
    );
    const reapRes = JSON.parse(runSim(['reap', '--json'], sb.env).stdout);
    assert.deepEqual(reapRes.reaped, ['expired-eph']);
    assert.deepEqual(reapRes.erasedUdid, ['UDID-ROLLBACK']);
    assert.equal(JSON.parse(readFileSync(sb.simStatePath, 'utf8')).devices['UDID-ROLLBACK'].erasedCount, 1);
  } finally {
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test('dev-auth broker enforces nonce validation, CORS allowlist, single-use claim, and lockout', async () => {
  const validNonce = 'a'.repeat(48);
  assert.equal(
    buildDevAuthDeepLink({ scheme: 'exp', metroPort: 8090, brokerPort: 54321, nonce: validNonce }),
    `exp://127.0.0.1:8090/--/?dev_auth_port=54321&dev_auth_nonce=${validNonce}`,
  );
  assert.equal(
    buildDevAuthDeepLink({ scheme: 'xingjingpai', brokerPort: 54321, nonce: validNonce }),
    `xingjingpai://?dev_auth_port=54321&dev_auth_nonce=${validNonce}`,
  );
  assert.throws(() => buildDevAuthDeepLink({ scheme: 'exp', brokerPort: 54321, nonce: validNonce }));

  assert.equal(isAllowedDevAuthOrigin('http://localhost:8081'), true);
  assert.equal(isAllowedDevAuthOrigin('http://127.0.0.1:8090'), true);
  assert.equal(isAllowedDevAuthOrigin('http://localhost'), true);
  assert.equal(isAllowedDevAuthOrigin('https://evil.example.com'), false);
  assert.equal(isAllowedDevAuthOrigin('http://localhost.evil.com'), false);

  const broker = await startDevAuthBroker({
    token: 'dummy_broker_secret_value',
    timeoutMs: 10_000,
  });
  try {
    const base = `http://127.0.0.1:${broker.port}`;

    const badPath = await fetch(`${base}/other`, { method: 'POST' });
    assert.equal(badPath.status, 404);

    const badMethod = await fetch(`${base}/claim`, { method: 'GET' });
    assert.equal(badMethod.status, 405);

    const preflightOk = await fetch(`${base}/claim`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:8081' },
    });
    assert.equal(preflightOk.status, 204);
    assert.equal(preflightOk.headers.get('access-control-allow-origin'), 'http://localhost:8081');

    const preflightDenied = await fetch(`${base}/claim`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(preflightDenied.status, 403);
    assert.equal(preflightDenied.headers.get('access-control-allow-origin'), null);

    const badNonce = await fetch(`${base}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:8090' },
      body: JSON.stringify({ nonce: 'b'.repeat(48) }),
    });
    assert.equal(badNonce.status, 403);

    const okClaim = await fetch(`${base}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8081' },
      body: JSON.stringify({ nonce: broker.nonce }),
    });
    assert.equal(okClaim.status, 200);
    assert.equal(okClaim.headers.get('cache-control'), 'no-store');
    const claimedJson = await okClaim.json();
    assert.deepEqual(claimedJson, { ok: true, token: 'dummy_broker_secret_value' });

    const settled = await broker.waitForClaim;
    assert.equal(settled.claimed, true);

    await assert.rejects(() => fetch(`${base}/claim`, { method: 'POST' }));
  } finally {
    await broker.close();
  }

  const lockedBroker = await startDevAuthBroker({
    token: 'dummy_locked_secret',
    timeoutMs: 10_000,
  });
  // Attach rejection handler immediately so Node does not flag unhandled rejection mid-loop.
  const lockedWait = lockedBroker.waitForClaim.catch((err) => err);
  try {
    for (let i = 0; i < 3; i += 1) {
      const res = await fetch(`http://127.0.0.1:${lockedBroker.port}/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nonce: 'f'.repeat(48) }),
      });
      assert.equal(res.status, 403);
    }
    const err = await lockedWait;
    assert.ok(err instanceof Error);
    assert.match(err.message, /repeated invalid nonce/);
  } finally {
    await lockedBroker.close();
  }
});

test('sim-verify auth subcommand supports --token-env, Keychain mock, and refuses raw --token', async () => {
  const sb = setupSandbox();
  const trackPids = [];
  const securityBin = join(sb.root, 'mock-security.cjs');
  const openurlSimctlBin = join(sb.root, 'mock-auth-simctl.cjs');

  writeFileSync(
    securityBin,
    `#!/usr/bin/env node
const args = process.argv.slice(2);
const svcIdx = args.indexOf('-s');
const svc = svcIdx >= 0 ? args[svcIdx + 1] : '';
if (svc === 'dsh/test/MISSING') {
  process.stderr.write('SecKeychainSearchCopyNext: item not found\\n');
  process.exit(44);
}
if (svc === 'dsh/test/PRESENT') {
  process.stdout.write('dummy_keychain_pat_value\\n');
  process.exit(0);
}
process.exit(1);
`,
  );
  chmodSync(securityBin, 0o755);

  const claimCheckPath = join(sb.root, 'claim-check.json');
  const waitForJsonFile = async (filePath, timeoutMs = 1500) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (existsSync(filePath)) {
        return JSON.parse(readFileSync(filePath, 'utf8'));
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`Timed out waiting for ${filePath}`);
  };

  writeFileSync(
    openurlSimctlBin,
    `#!/usr/bin/env node
const { spawn, spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
if (args[0] === 'openurl') {
  const url = new URL(args[2]);
  const port = url.searchParams.get('dev_auth_port');
  const nonce = url.searchParams.get('dev_auth_nonce');
  const script = \`
    const { renameSync, writeFileSync } = require('node:fs');
    setTimeout(async () => {
      const res = await fetch('http://127.0.0.1:\${port}/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nonce: \${JSON.stringify(nonce)} }),
      });
      const body = await res.json();
      const target = \${JSON.stringify(${JSON.stringify(claimCheckPath)})};
      const tmp = target + '.tmp';
      writeFileSync(tmp, JSON.stringify(body));
      renameSync(tmp, target);
    }, 30);
  \`;
  const child = spawn(process.execPath, ['-e', script], { detached: true, stdio: 'ignore' });
  child.unref();
  process.exit(0);
}
const fwd = spawnSync(${JSON.stringify(sb.env.OMNIMUX_SIMCTL_BIN)}, args, { encoding: 'utf8', env: process.env });
process.stdout.write(fwd.stdout || '');
process.stderr.write(fwd.stderr || '');
process.exit(fwd.status ?? 0);
`,
  );
  chmodSync(openurlSimctlBin, 0o755);

  const runAuthAsync = (args, extraEnv = {}) =>
    new Promise((resolveProc, rejectProc) => {
      const child = spawn(process.execPath, [SIM_VERIFY_PATH, ...args], {
        env: { ...sb.env, ...extraEnv },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (c) => {
        stdout += String(c);
      });
      child.stderr.on('data', (c) => {
        stderr += String(c);
      });
      child.once('error', rejectProc);
      child.once('close', (code) => resolveProc({ status: code, stdout, stderr }));
    });

  try {
    const up = JSON.parse(
      runSim(
        ['up', '--worktree', sb.worktree, '--session', 'auth-sess', '--udid', 'UDID-SHARED', '--json'],
        sb.env,
      ).stdout,
    );
    trackPids.push(up.metroPid);

    const rawTokenRefused = await runAuthAsync([
      'auth',
      '--worktree',
      sb.worktree,
      '--token',
      'should_fail',
    ]);
    assert.notEqual(rawTokenRefused.status, 0);
    assert.match(rawTokenRefused.stderr, /refusing raw --token/);

    const missingKeychain = await runAuthAsync(
      ['auth', '--worktree', sb.worktree, '--keychain-service', 'dsh/test/MISSING'],
      { OMNIMUX_SIM_SECURITY_BIN: securityBin },
    );
    assert.notEqual(missingKeychain.status, 0);
    assert.match(missingKeychain.stderr, /security add-generic-password/);
    assert.match(missingKeychain.stderr, /influencer_creation:write/);
    assert.match(missingKeychain.stderr, /research:read/);

    rmSync(claimCheckPath, { force: true });
    const envRes = await runAuthAsync(
      ['auth', '--worktree', sb.worktree, '--token-env', 'TEST_DEV_PAT', '--timeout', '3', '--json'],
      {
        OMNIMUX_SIMCTL_BIN: openurlSimctlBin,
        TEST_DEV_PAT: 'dummy_env_pat_value',
      },
    );
    assert.equal(envRes.status, 0, envRes.stderr);
    assert.equal(envRes.stdout.includes('dummy_env_pat_value'), false);
    const envParsed = JSON.parse(envRes.stdout);
    assert.equal(envParsed.claimed, true);
    assert.equal(envParsed.udid, 'UDID-SHARED');
    assert.deepEqual(await waitForJsonFile(claimCheckPath), {
      ok: true,
      token: 'dummy_env_pat_value',
    });

    rmSync(claimCheckPath, { force: true });
    const keychainRes = await runAuthAsync(
      [
        'auth',
        'auth-sess',
        '--keychain-service',
        'dsh/test/PRESENT',
        '--keychain-account',
        'qa',
        '--timeout',
        '3',
        '--json',
      ],
      {
        OMNIMUX_SIMCTL_BIN: openurlSimctlBin,
        OMNIMUX_SIM_SECURITY_BIN: securityBin,
      },
    );
    assert.equal(keychainRes.status, 0, keychainRes.stderr);
    assert.equal(keychainRes.stdout.includes('dummy_keychain_pat_value'), false);
    const keychainParsed = JSON.parse(keychainRes.stdout);
    assert.equal(keychainParsed.claimed, true);
    assert.deepEqual(await waitForJsonFile(claimCheckPath), {
      ok: true,
      token: 'dummy_keychain_pat_value',
    });

    const invalidProfile = await runAuthAsync(['auth', '--worktree', sb.worktree, '--profile', 'unknown']);
    assert.notEqual(invalidProfile.status, 0);
    assert.match(invalidProfile.stderr, /invalid --profile/);

    const conflictingProfile = await runAuthAsync([
      'auth',
      '--worktree',
      sb.worktree,
      '--profile',
      'low',
      '--keychain-service',
      'dsh/test/PRESENT',
    ]);
    assert.notEqual(conflictingProfile.status, 0);
    assert.match(conflictingProfile.stderr, /cannot be combined/);

    const profileMissingRes = await runAuthAsync(
      ['auth', '--worktree', sb.worktree, '--profile', 'low'],
      { OMNIMUX_SIM_SECURITY_BIN: securityBin },
    );
    assert.notEqual(profileMissingRes.status, 0);
    assert.match(profileMissingRes.stderr, new RegExp(AUTH_PROFILE_KEYCHAIN_SERVICES.low));
  } finally {
    for (const pid of trackPids) forceKillSafe(pid);
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test('sim-verify seed-media and privacy invoke simctl with filtered assets and validate options', () => {
  const sb = setupSandbox();
  const fixturesDir = join(sb.root, 'fixtures');
  mkdirSync(join(fixturesDir, 'golden'), { recursive: true });
  mkdirSync(join(fixturesDir, 'derived', 'negative'), { recursive: true });

  const coreImg = join(fixturesDir, 'golden', 'img_front.jpg');
  const compatMov = join(fixturesDir, 'golden', 'vid_core_6s.mp4');
  const corruptMp4 = join(fixturesDir, 'derived', 'negative', 'vid_corrupt_header.mp4');
  writeFileSync(coreImg, 'img');
  writeFileSync(compatMov, 'vid');
  writeFileSync(corruptMp4, 'bad');

  writeFileSync(
    join(fixturesDir, 'manifest.json'),
    JSON.stringify({
      version: 1,
      items: [
        { id: 'core_img', path: 'golden/img_front.jpg', set: 'core', mediaType: 'image', seedableInSimPhotos: true },
        { id: 'compat_vid', path: 'golden/vid_core_6s.mp4', set: 'compat', mediaType: 'video', seedableInSimPhotos: true },
        { id: 'neg_bad', path: 'derived/negative/vid_corrupt_header.mp4', set: 'negative', mediaType: 'video', seedableInSimPhotos: false },
      ],
    }),
  );

  try {
    const seedRes = runSim(
      ['seed-media', '--udid', 'UDID-SHARED', '--fixtures-dir', fixturesDir, '--set', 'all', '--json'],
      sb.env,
    );
    assert.equal(seedRes.status, 0, seedRes.stderr);
    const seedParsed = JSON.parse(seedRes.stdout);
    assert.equal(seedParsed.addedCount, 2);
    assert.equal(seedParsed.skippedCount, 1);

    const badSetRes = runSim(
      ['seed-media', '--udid', 'UDID-SHARED', '--fixtures-dir', fixturesDir, '--set', 'invalid'],
      sb.env,
    );
    assert.notEqual(badSetRes.status, 0);
    assert.match(badSetRes.stderr, /invalid --set/);

    const privRes = runSim(
      ['privacy', '--udid', 'UDID-SHARED', '--action', 'grant', '--service', 'photos', '--json'],
      sb.env,
    );
    assert.equal(privRes.status, 0, privRes.stderr);
    const privParsed = JSON.parse(privRes.stdout);
    assert.deepEqual(privParsed, {
      ok: true,
      udid: 'UDID-SHARED',
      action: 'grant',
      service: 'photos',
      bundleId: 'host.exp.Exponent',
    });

    const badActionRes = runSim(
      ['privacy', '--udid', 'UDID-SHARED', '--action', 'bogus'],
      sb.env,
    );
    assert.notEqual(badActionRes.status, 0);
    assert.match(badActionRes.stderr, /requires --action/);

    const badServiceRes = runSim(
      ['privacy', '--udid', 'UDID-SHARED', '--action', 'grant', '--service', 'contacts'],
      sb.env,
    );
    assert.notEqual(badServiceRes.status, 0);
    assert.match(badServiceRes.stderr, /invalid --service/);

    const calls = JSON.parse(readFileSync(sb.simLogPath, 'utf8'));
    const addmediaCall = calls.find((c) => c[0] === 'addmedia');
    assert.ok(addmediaCall);
    assert.equal(addmediaCall[1], 'UDID-SHARED');
    assert.equal(addmediaCall.length, 4);

    const privacyCall = calls.find((c) => c[0] === 'privacy');
    assert.deepEqual(privacyCall, ['privacy', 'UDID-SHARED', 'grant', 'photos', 'host.exp.Exponent']);
  } finally {
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test('resolveAppCandidateOrder orders CN and Global standalone bundles ahead of Expo Go', () => {
  assert.deepEqual(
    resolveAppCandidateOrder('cn').map((c) => c.bundleId),
    ['app.xingjingpai', 'com.starmiro.app', 'host.exp.Exponent'],
  );
  assert.deepEqual(
    resolveAppCandidateOrder('global').map((c) => c.bundleId),
    ['com.starmiro.app', 'app.xingjingpai', 'host.exp.Exponent'],
  );
});

test('standalone app detection, scheme/bundle resolution, and RCT_jsLocation sync handle shutdown and booted simulators', () => {
  const sb = setupSandbox();
  const dataContainer = join(sb.root, 'app-data');
  const appBundlePath = join(sb.root, 'app.app');
  mkdirSync(dataContainer, { recursive: true });
  mkdirSync(appBundlePath, { recursive: true });
  const infoPlistPath = join(appBundlePath, 'Info.plist');
  writeFileSync(
    infoPlistPath,
    '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>RCTMetroPort</key><string>8090</string></dict></plist>',
  );

  const callsLog = join(sb.root, 'standalone-calls.json');
  const plutilLog = join(sb.root, 'plutil-calls.json');
  const mockSimctl = join(sb.root, 'mock-standalone-simctl.cjs');
  const mockPlutil = join(sb.root, 'mock-plutil.cjs');
  writeFileSync(callsLog, '[]');
  writeFileSync(plutilLog, '[]');

  writeFileSync(
    mockSimctl,
    `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
const calls = JSON.parse(readFileSync(${JSON.stringify(callsLog)}, 'utf8'));
calls.push(args);
writeFileSync(${JSON.stringify(callsLog)}, JSON.stringify(calls));
const installed = process.env.MOCK_INSTALLED_BUNDLES ? process.env.MOCK_INSTALLED_BUNDLES.split(',') : [];
if (args[0] === 'get_app_container' && installed.includes(args[2])) {
  process.stdout.write(args[3] === 'data' ? ${JSON.stringify(dataContainer)} + '\\n' : ${JSON.stringify(appBundlePath)} + '\\n');
  process.exit(0);
}
if (args[0] === 'get_app_container') {
  process.stderr.write('No such file or directory\\n');
  process.exit(2);
}
process.exit(0);
`,
  );
  chmodSync(mockSimctl, 0o755);

  writeFileSync(
    mockPlutil,
    `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
const calls = JSON.parse(readFileSync(${JSON.stringify(plutilLog)}, 'utf8'));
calls.push(args);
writeFileSync(${JSON.stringify(plutilLog)}, JSON.stringify(calls));
process.exit(0);
`,
  );
  chmodSync(mockPlutil, 0o755);

  const prevSimctl = process.env.OMNIMUX_SIMCTL_BIN;
  const prevPlutil = process.env.OMNIMUX_SIM_PLUTIL_BIN;
  const prevInstalled = process.env.MOCK_INSTALLED_BUNDLES;
  process.env.OMNIMUX_SIMCTL_BIN = mockSimctl;
  process.env.OMNIMUX_SIM_PLUTIL_BIN = mockPlutil;

  try {
    process.env.MOCK_INSTALLED_BUNDLES = 'app.xingjingpai';
    const cnApp = detectInstalledSimulatorApp('UDID-SHARED', { edition: 'cn' });
    assert.deepEqual(cnApp, {
      bundleId: 'app.xingjingpai',
      scheme: 'xingjingpai',
      edition: 'cn',
      appPath: appBundlePath,
      isStandalone: true,
    });
    assert.deepEqual(resolveAuthScheme({ udid: 'UDID-SHARED', edition: 'cn' }), {
      scheme: 'xingjingpai',
      source: 'detected',
    });
    assert.deepEqual(
      resolveAuthScheme({ explicitScheme: 'exp', udid: 'UDID-SHARED', edition: 'cn' }),
      { scheme: 'exp', source: 'flag' },
    );
    assert.equal(resolveTargetBundleId({ udid: 'UDID-SHARED', edition: 'cn' }), 'app.xingjingpai');
    assert.equal(
      resolveTargetBundleId({ explicitBundleId: 'com.custom.app', udid: 'UDID-SHARED' }),
      'com.custom.app',
    );

    process.env.MOCK_INSTALLED_BUNDLES = 'com.starmiro.app';
    assert.deepEqual(resolveAuthScheme({ udid: 'UDID-SHARED', edition: 'global' }), {
      scheme: 'starmiro',
      source: 'detected',
    });
    assert.equal(resolveTargetBundleId({ udid: 'UDID-SHARED', edition: 'global' }), 'com.starmiro.app');

    process.env.MOCK_INSTALLED_BUNDLES = '';
    assert.equal(detectInstalledSimulatorApp('UDID-SHARED'), null);
    assert.deepEqual(resolveAuthScheme({ udid: 'UDID-SHARED' }), {
      scheme: 'exp',
      source: 'default',
    });
    assert.equal(resolveTargetBundleId({ udid: 'UDID-SHARED' }), 'host.exp.Exponent');

    // First sync creates XML prefs plist and updates Info.plist RCTMetroPort via plutil without terminate/kickstart when shutdown
    process.env.MOCK_INSTALLED_BUNDLES = 'app.xingjingpai';
    writeFileSync(callsLog, '[]');
    const created = syncSimulatorAppJsLocation({
      udid: 'UDID-SHARED',
      bundleId: 'app.xingjingpai',
      appPath: appBundlePath,
      port: 8093,
      deviceBooted: false,
    });
    assert.equal(created.synced, true);
    assert.equal(created.infoPlistSynced, true);
    assert.equal(created.prefsSynced, true);
    assert.equal(created.jsLocation, 'localhost:8093');
    assert.equal(created.cfprefsdFlushed, false);
    const createdXml = readFileSync(created.plistPath, 'utf8');
    assert.match(createdXml, /<key>RCT_jsLocation<\/key>\s*<string>localhost:8093<\/string>/);
    const shutdownCalls = JSON.parse(readFileSync(callsLog, 'utf8'));
    assert.equal(shutdownCalls.some((c) => c[0] === 'terminate'), false);
    assert.equal(shutdownCalls.some((c) => c[0] === 'spawn'), false);

    // Second sync on booted device terminates app, updates both plists via plutil, and flushes cfprefsd
    writeFileSync(callsLog, '[]');
    writeFileSync(plutilLog, '[]');
    const updated = syncSimulatorAppJsLocation({
      udid: 'UDID-SHARED',
      bundleId: 'app.xingjingpai',
      appPath: appBundlePath,
      port: 8094,
      deviceBooted: true,
    });
    assert.equal(updated.synced, true);
    assert.equal(updated.infoPlistSynced, true);
    assert.equal(updated.prefsSynced, true);
    assert.equal(updated.cfprefsdFlushed, true);
    const plutilCalls = JSON.parse(readFileSync(plutilLog, 'utf8'));
    assert.deepEqual(plutilCalls, [
      ['-replace', 'RCTMetroPort', '-string', '8094', infoPlistPath],
      ['-replace', 'RCT_jsLocation', '-string', 'localhost:8094', created.plistPath],
    ]);
    const bootedCalls = JSON.parse(readFileSync(callsLog, 'utf8'));
    assert.ok(bootedCalls.some((c) => c[0] === 'terminate' && c[2] === 'app.xingjingpai'));
    assert.ok(
      bootedCalls.some(
        (c) =>
          c[0] === 'spawn' &&
          c[1] === 'UDID-SHARED' &&
          c[2] === 'launchctl' &&
          c[3] === 'kickstart' &&
          c[4] === '-k' &&
          c[5] === 'system/com.apple.cfprefsd.xpc.daemon',
      ),
    );

    // Pure-JS XML fallback (used on Linux CI without plutil) updates both plists cleanly
    process.env.OMNIMUX_SIM_PLUTIL_BIN = join(sb.root, 'missing-plutil');
    const fallbackRes = syncSimulatorAppJsLocation({
      udid: 'UDID-SHARED',
      bundleId: 'app.xingjingpai',
      appPath: appBundlePath,
      port: 8096,
      deviceBooted: false,
    });
    assert.equal(fallbackRes.synced, true);
    assert.equal(fallbackRes.infoPlistSynced, true);
    assert.equal(fallbackRes.prefsSynced, true);
    assert.match(readFileSync(infoPlistPath, 'utf8'), /<key>RCTMetroPort<\/key>\s*<string>8096<\/string>/);
    assert.match(readFileSync(created.plistPath, 'utf8'), /<key>RCT_jsLocation<\/key>\s*<string>localhost:8096<\/string>/);
  } finally {
    if (prevSimctl === undefined) delete process.env.OMNIMUX_SIMCTL_BIN;
    else process.env.OMNIMUX_SIMCTL_BIN = prevSimctl;
    if (prevPlutil === undefined) delete process.env.OMNIMUX_SIM_PLUTIL_BIN;
    else process.env.OMNIMUX_SIM_PLUTIL_BIN = prevPlutil;
    if (prevInstalled === undefined) delete process.env.MOCK_INSTALLED_BUNDLES;
    else process.env.MOCK_INSTALLED_BUNDLES = prevInstalled;
    rmSync(sb.root, { recursive: true, force: true });
  }
});

test('sim-verify end-to-end standalone flow syncs port after boot, inherits scheme/bundleId, and terminates on down', async () => {
  const sb = setupSandbox();
  const dataContainer = join(sb.root, 'cn-data');
  const appBundlePath = join(sb.root, 'app.app');
  mkdirSync(dataContainer, { recursive: true });
  mkdirSync(appBundlePath, { recursive: true });
  const infoPlistPath = join(appBundlePath, 'Info.plist');
  writeFileSync(
    infoPlistPath,
    '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>RCTMetroPort</key><string>8090</string></dict></plist>',
  );

  const openUrlLog = join(sb.root, 'openurl-log.json');
  writeFileSync(openUrlLog, '[]');
  const simctlWrap = join(sb.root, 'mock-e2e-simctl.cjs');
  writeFileSync(
    simctlWrap,
    `#!/usr/bin/env node
const { spawn, spawnSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'get_app_container' && args[2] === 'app.xingjingpai') {
  const log = JSON.parse(readFileSync(${JSON.stringify(sb.simLogPath)}, 'utf8'));
  log.push(args);
  writeFileSync(${JSON.stringify(sb.simLogPath)}, JSON.stringify(log));
  process.stdout.write(args[3] === 'data' ? ${JSON.stringify(dataContainer)} + '\\n' : ${JSON.stringify(appBundlePath)} + '\\n');
  process.exit(0);
}
if (args[0] === 'get_app_container') {
  process.stderr.write('No such file or directory\\n');
  process.exit(2);
}
if (args[0] === 'openurl') {
  const urls = JSON.parse(readFileSync(${JSON.stringify(openUrlLog)}, 'utf8'));
  urls.push(args[2]);
  writeFileSync(${JSON.stringify(openUrlLog)}, JSON.stringify(urls));
  const url = new URL(args[2]);
  const port = url.searchParams.get('dev_auth_port');
  const nonce = url.searchParams.get('dev_auth_nonce');
  const script = \`setTimeout(() => { fetch('http://127.0.0.1:\${port}/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nonce: \${JSON.stringify(nonce)} }) }); }, 30);\`;
  const child = spawn(process.execPath, ['-e', script], { detached: true, stdio: 'ignore' });
  child.unref();
  process.exit(0);
}
const fwd = spawnSync(${JSON.stringify(sb.env.OMNIMUX_SIMCTL_BIN)}, args, { encoding: 'utf8', env: process.env });
process.stdout.write(fwd.stdout || '');
process.stderr.write(fwd.stderr || '');
process.exit(fwd.status ?? 0);
`,
  );
  chmodSync(simctlWrap, 0o755);

  const env = { ...sb.env, OMNIMUX_SIMCTL_BIN: simctlWrap, TEST_E2E_PAT: 'dummy_e2e_pat' };
  const runAuthAsync = (args) =>
    new Promise((resolveProc, rejectProc) => {
      const child = spawn(process.execPath, [SIM_VERIFY_PATH, ...args], {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (c) => {
        stdout += String(c);
      });
      child.stderr.on('data', (c) => {
        stderr += String(c);
      });
      child.once('error', rejectProc);
      child.once('close', (code) => resolveProc({ status: code, stdout, stderr }));
    });

  const trackPids = [];
  try {
    const upRes = runSim(
      [
        'up',
        '--worktree',
        sb.worktree,
        '--session',
        'e2e-cn',
        '--udid',
        'UDID-SHARED',
        '--port',
        '8095',
        '--launch',
        '--json',
      ],
      env,
    );
    assert.equal(upRes.status, 0, upRes.stderr);
    const up = JSON.parse(upRes.stdout);
    trackPids.push(up.metroPid);
    assert.equal(up.appBundleId, 'app.xingjingpai');
    assert.equal(up.appScheme, 'xingjingpai');
    assert.equal(up.jsLocation, 'localhost:8095');
    assert.equal(up.jsLocationSynced, true);
    assert.equal(up.infoPlistSynced, true);
    assert.equal(up.cfprefsdFlushed, true);
    assert.equal(up.launched, true);

    const plistPath = join(dataContainer, 'Library', 'Preferences', 'app.xingjingpai.plist');
    assert.match(readFileSync(plistPath, 'utf8'), /localhost:8095/);
    assert.match(readFileSync(infoPlistPath, 'utf8'), /<key>RCTMetroPort<\/key>\s*<string>8095<\/string>/);

    const callsAfterUp = JSON.parse(readFileSync(sb.simLogPath, 'utf8'));
    const bootIdx = callsAfterUp.findIndex((c) => c[0] === 'boot' && c[1] === 'UDID-SHARED');
    const dataIdx = callsAfterUp.findIndex(
      (c) => c[0] === 'get_app_container' && c[2] === 'app.xingjingpai' && c[3] === 'data',
    );
    const kickstartIdx = callsAfterUp.findIndex(
      (c) =>
        c[0] === 'spawn' &&
        c[1] === 'UDID-SHARED' &&
        c[2] === 'launchctl' &&
        c[3] === 'kickstart' &&
        c[4] === '-k' &&
        c[5] === 'system/com.apple.cfprefsd.xpc.daemon',
    );
    const launchIdx = callsAfterUp.findIndex(
      (c) => c[0] === 'launch' && c[3] === 'app.xingjingpai',
    );
    assert.ok(bootIdx >= 0 && dataIdx > bootIdx, 'expected app detection and sync after simctl boot');
    assert.ok(kickstartIdx > dataIdx && launchIdx > kickstartIdx, 'expected cfprefsd flush before launch');
    assert.deepEqual(callsAfterUp[launchIdx], [
      'launch',
      '--terminate-running-process',
      'UDID-SHARED',
      'app.xingjingpai',
      '-RCT_jsLocation',
      'localhost:8095',
    ]);

    // sim:auth without --scheme must auto-inherit xingjingpai from lease
    const authRes = await runAuthAsync([
      'auth',
      '--worktree',
      sb.worktree,
      '--token-env',
      'TEST_E2E_PAT',
      '--timeout',
      '3',
      '--json',
    ]);
    assert.equal(authRes.status, 0, authRes.stderr);
    const authParsed = JSON.parse(authRes.stdout);
    assert.equal(authParsed.claimed, true);
    assert.equal(authParsed.scheme, 'xingjingpai');
    assert.equal(authParsed.schemeSource, 'lease');
    const openedUrls = JSON.parse(readFileSync(openUrlLog, 'utf8'));
    assert.equal(openedUrls.length, 1);
    assert.match(openedUrls[0], /^xingjingpai:\/\/\?dev_auth_port=/);

    // sim:privacy without --bundle-id must auto-inherit app.xingjingpai from lease
    const privRes = runSim(
      ['privacy', '--worktree', sb.worktree, '--action', 'grant', '--service', 'photos', '--json'],
      env,
    );
    assert.equal(privRes.status, 0, privRes.stderr);
    assert.equal(JSON.parse(privRes.stdout).bundleId, 'app.xingjingpai');

    const downRes = runSim(['down', 'e2e-cn', '--json'], env);
    assert.equal(downRes.status, 0, downRes.stderr);
    const callsAfterDown = JSON.parse(readFileSync(sb.simLogPath, 'utf8'));
    assert.ok(
      callsAfterDown.some(
        (c) => c[0] === 'terminate' && c[1] === 'UDID-SHARED' && c[2] === 'app.xingjingpai',
      ),
    );
  } finally {
    for (const pid of trackPids) {
      if (isPidAlive(pid)) {
        try {
          process.kill(-pid, 'SIGKILL');
        } catch {
          // ignore
        }
      }
    }
    rmSync(sb.root, { recursive: true, force: true });
  }
});
