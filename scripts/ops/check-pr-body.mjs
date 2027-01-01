#!/usr/bin/env node
/**
 * Public-repository boundary gate for PR descriptions.
 *
 * Usage:
 *   node scripts/ops/check-pr-body.mjs --file <path|->
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDiagnostics } from './diagnostics.mjs';
import { PublicationPolicyError, findPublicationProblems, loadLocalPublicationPolicy } from './public-boundary.mjs';

export function checkPrBodyPublicBoundary(body, policy) {
  const problems = findPublicationProblems(body ?? '', { pullRequest: true, policy }).map((problem) => ({
    ...problem,
    path: `description line ${problem.line}`,
  }));
  return { ok: problems.length === 0, problems };
}

function main(argv) {
  const fileIdx = argv.indexOf('--file');
  if (fileIdx === -1 || !argv[fileIdx + 1]) {
    console.error('Usage: node scripts/ops/check-pr-body.mjs --file <path|->');
    return 2;
  }

  try {
    const target = argv[fileIdx + 1];
    const body = readFileSync(target === '-' ? 0 : target, 'utf8');
    const result = checkPrBodyPublicBoundary(body, loadLocalPublicationPolicy());
    if (!result.ok) {
      console.error(formatDiagnostics('check-pr-body', result.problems));
      return 1;
    }
    console.log('check-pr-body: OK');
    return 0;
  } catch (error) {
    const message = error instanceof PublicationPolicyError ? error.message : 'Could not check the PR description.';
    console.error(`[check-pr-body] ERROR: ${message}`);
    return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  process.exit(main(process.argv.slice(2)));
}
