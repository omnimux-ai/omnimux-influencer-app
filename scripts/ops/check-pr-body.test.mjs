import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { checkPrBodyPublicBoundary } from './check-pr-body.mjs';
import { checkPrivateBoundary, loadLocalPublicationPolicy, parsePublicationPolicy } from './public-boundary.mjs';

const CLI = fileURLToPath(new URL('./check-pr-body.mjs', import.meta.url));
const FIXTURE_POLICY = {
  repositories: ['quartz-demo-operations'],
  suppliers: ['Violet+Orchard'],
  operationsPaths: ['ops/quartz-demo-ledger.json'],
  servicePrefixes: ['violet-orchard-fixture-'],
};

test('allows clean public PR descriptions and synthetic placeholder paths', () => {
  const safePath = ['', 'Users', 'example', 'notes.md'].join('/');
  const res = checkPrBodyPublicBoundary(
    `Updated scripts/ops/repo-hygiene.mjs; verified bun run check and placeholder ${safePath}.`,
  );
  assert.equal(res.ok, true);
  assert.deepEqual(res.problems, []);
});

test('blocks internal reports, private ops refs, home paths, signing IDs, Keychain names, resellers, and margin terms', () => {
  const cases = [
    ['pr-body-internal-reports', ['.agent-reports', 'run.md'].join('/')],
    ['pr-body-private-ops-ref', FIXTURE_POLICY.repositories[0]],
    ['pr-body-home-path', ['', 'Users', 'operator1', 'repo'].join('/')],
    ['pr-body-apple-signing', `Developer ID Application: Test Dev (${['XYZ', '9876543'].join('')})`],
    ['pr-body-production-keychain', FIXTURE_POLICY.servicePrefixes[0] + 'admin-login'],
    ['pr-body-reseller-term', FIXTURE_POLICY.suppliers[0]],
    ['pr-body-cost-or-channel', '30% approved ' + 'margin'],
  ];

  for (const [expectedRule, snippet] of cases) {
    const res = checkPrBodyPublicBoundary(snippet, FIXTURE_POLICY);
    assert.equal(res.ok, false, `expected failure for ${expectedRule}`);
    assert.ok(
      res.problems.some((p) => p.rule === expectedRule),
      `expected rule ${expectedRule}, got ${JSON.stringify(res.problems)}`,
    );
  }
});

test('publication policy matches literal terms and reports only category and line', () => {
  const policy = parsePublicationPolicy(JSON.stringify(FIXTURE_POLICY));
  const body = 'Public information\nPartner VIOLET+ORCHARD\nPrivate notes';
  assert.deepEqual(checkPrivateBoundary(body, policy), { rule: 'private-supplier', line: 2 });
  assert.equal(checkPrivateBoundary(body), null);
  assert.equal(checkPrivateBoundary('VioleeeeeetOrchard', policy), null);
  assert.equal(checkPrivateBoundary('aViolet+Orchard', policy), null);
  assert.deepEqual(checkPrivateBoundary('link ops/quartz-demo-ledger.json', policy), {
    rule: 'private-operations-path',
    line: 1,
  });
  assert.deepEqual(checkPrivateBoundary('identifier violet-orchard-fixture-account', policy), {
    rule: 'private-service-prefix',
    line: 1,
  });
  const result = checkPrBodyPublicBoundary(body, policy);
  assert.equal(result.problems[0].path, 'description line 2');
  assert.equal(result.problems[0].observed, '<redacted>');
  assert.doesNotMatch(JSON.stringify(result), /VIOLET|ORCHARD/);
});

test('configured publication policy fails closed on malformed input and keeps diagnostics redacted', (t) => {
  const repo = mkdtempSync(join(tmpdir(), 'publication-policy-test-'));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' });
  const check = (input) => spawnSync(process.execPath, [CLI, '--file', '-'], { cwd: repo, input, encoding: 'utf8' });
  const filename = 'fixture-config-marker.json';
  git('init');
  assert.equal(loadLocalPublicationPolicy(repo), undefined);
  assert.equal(check(FIXTURE_POLICY.repositories[0]).status, 0);

  git('config', '--local', 'publication.policyFile', filename);
  const missing = check('Public information');
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /Could not read the configured publication policy file/);
  assert.ok(!missing.stderr.includes(filename));

  const invalidJson = 'fixture-parser-marker';
  writeFileSync(join(repo, filename), invalidJson);
  const malformed = check('Public information');
  assert.equal(malformed.status, 2);
  assert.match(malformed.stderr, /not valid JSON/);
  assert.ok(!malformed.stderr.includes(invalidJson));
  assert.ok(!malformed.stderr.includes(filename));

  assert.throws(() => parsePublicationPolicy(JSON.stringify({ ...FIXTURE_POLICY, suppliers: [] })), /suppliers/);
  assert.throws(() => parsePublicationPolicy(JSON.stringify({ ...FIXTURE_POLICY, repositories: [' '] })), /repositories/);
  assert.throws(() => parsePublicationPolicy(JSON.stringify({ ...FIXTURE_POLICY, servicePrefixes: [{}] })), /servicePrefixes/);
  assert.throws(() => parsePublicationPolicy(JSON.stringify({ ...FIXTURE_POLICY, privateMarker: true })), /unsupported fields/);

  writeFileSync(join(repo, filename), JSON.stringify(FIXTURE_POLICY));
  assert.deepEqual(loadLocalPublicationPolicy(repo), FIXTURE_POLICY);
  const blocked = check(`notes\n${FIXTURE_POLICY.repositories[0]}`);
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /pr-body-private-ops-ref: description line 2/);
  assert.ok(!blocked.stderr.includes(FIXTURE_POLICY.repositories[0]));

  git('config', '--local', '--add', 'publication.policyFile', filename);
  assert.throws(() => loadLocalPublicationPolicy(repo), /Configure one publication policy file/);
});
