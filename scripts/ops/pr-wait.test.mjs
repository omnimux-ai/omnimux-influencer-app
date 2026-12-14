import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluatePr, parseArgs, waitForPr } from './pr-wait.mjs';

const head = 'a'.repeat(40);
const newerHead = 'b'.repeat(40);
const success = { name: 'Typecheck, Lint & Test', status: 'COMPLETED', conclusion: 'SUCCESS' };
const open = { state: 'OPEN', headRefOid: head, baseRefName: 'main', statusCheckRollup: [success] };
const merged = {
  ...open,
  state: 'MERGED',
  mergedAt: '2026-12-14T00:00:00Z',
  mergeCommit: { oid: 'c'.repeat(40) },
};
const args = ['--pr', '1', '--until', 'checks'];

function anySource(...names) {
  return names.map((name) => ({ name, appId: null }));
}

function poll(snapshots, extraArgs = [], requiredChecks, checkRuns) {
  let time = 0;
  let index = 0;
  return waitForPr(parseArgs([...args, '--interval', '1', '--timeout', '2', ...extraArgs]), {
    query: () => snapshots[Math.min(index++, snapshots.length - 1)],
    now: () => time,
    sleep: (ms) => {
      time += ms;
    },
    requiredChecks,
    checkRuns,
  });
}

test('waiter stops when PR head changes after first poll', async () => {
  const result = await poll([{ ...open, statusCheckRollup: [] }, { ...open, headRefOid: newerHead }]);
  assert.equal(result.status, 'fail');
  assert.match(result.reason, /head changed/);
});

test('supplied head must match on first poll and on merged PR', async () => {
  for (const [pr, until] of [
    [open, 'checks'],
    [merged, 'merged'],
  ]) {
    const result = await poll([pr], ['--until', until, '--head', newerHead]);
    assert.equal(result.status, 'fail');
    assert.match(result.reason, /head changed/);
  }
  assert.throws(() => parseArgs([...args, '--head', 'abcd123']), /full.*SHA/);
});

test('missing head or unknown PR state never reports success', async () => {
  for (const pr of [{ ...merged, headRefOid: null }, { ...open, state: null }]) {
    assert.equal((await poll([pr])).status, 'timeout');
  }
  assert.equal((await poll([{ ...open, headRefOid: '' }, open])).status, 'pass');
});

test('target-branch and explicit checks are combined across polls', async () => {
  const full = {
    ...open,
    statusCheckRollup: [success, { context: 'Privacy Scan', state: 'SUCCESS' }, { ...success, name: 'extra' }],
  };
  const result = await poll(
    [open, full],
    ['--repo', 'example/repo', '--required', '--require-check', 'extra'],
    (repo, branch) => {
      assert.deepEqual([repo, branch], ['example/repo', 'main']);
      return anySource('Typecheck, Lint & Test', 'Privacy Scan');
    },
  );
  assert.equal(result.status, 'pass');
  assert.equal(result.polls, 2);
  assert.equal(result.pr.headRefOid, head);
});

test('appId-pinned branch protection checks require matching checkRuns entry', async () => {
  const sources = [{ name: 'Typecheck, Lint & Test', appId: 15368 }];
  const matchingRun = { ...success, appId: 15368 };
  const wrongAppRun = { ...success, appId: 99 };

  const missingResult = await poll(
    [open],
    ['--required', '--repo', 'omnimux-ai/omnimux-influencer-app'],
    () => sources,
    () => [wrongAppRun],
  );
  assert.equal(missingResult.status, 'timeout');

  const okResult = await poll(
    [open],
    ['--required', '--repo', 'omnimux-ai/omnimux-influencer-app'],
    () => sources,
    () => [matchingRun],
  );
  assert.equal(okResult.status, 'pass');
});

test('merge receipt proves identity independently of PR test results', async () => {
  const noChecks = { ...merged, statusCheckRollup: [] };
  assert.equal((await poll([noChecks], ['--require-check', 'Privacy Scan'])).status, 'timeout');
  const result = await poll([noChecks], ['--until', 'merged', '--head', head]);
  assert.equal(result.reason, 'merged');
  assert.equal(result.pr.mergeCommit, merged.mergeCommit.oid);
  assert.equal(evaluatePr({ ...merged, mergedAt: null }, 'merged').status, 'fail');
  assert.equal(evaluatePr({ ...open, state: 'CLOSED' }, 'merged').status, 'fail');
  assert.throws(() => parseArgs(['--pr', '1', '--until', 'merged', '--required']), /only valid with --until checks/);
});
