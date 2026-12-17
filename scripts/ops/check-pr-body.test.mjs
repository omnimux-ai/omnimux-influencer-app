import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPrBodyPublicBoundary } from './check-pr-body.mjs';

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
    ['pr-body-private-ops-ref', ['omnimux', 'ops'].join('-')],
    ['pr-body-home-path', ['', 'Users', 'operator1', 'repo'].join('/')],
    ['pr-body-apple-signing', `Developer ID Application: Test Dev (${['XYZ', '9876543'].join('')})`],
    ['pr-body-production-keychain', ['omnimux', 'production', 'admin_password'].join('/')],
    ['pr-body-reseller-term', `via ${['api', 'mart'].join('')}`],
    ['pr-body-cost-or-channel', '30% approved ' + 'margin'],
  ];

  for (const [expectedRule, snippet] of cases) {
    const res = checkPrBodyPublicBoundary(snippet);
    assert.equal(res.ok, false, `expected failure for ${expectedRule}`);
    assert.ok(
      res.problems.some((p) => p.rule === expectedRule),
      `expected rule ${expectedRule}, got ${JSON.stringify(res.problems)}`,
    );
  }
});
