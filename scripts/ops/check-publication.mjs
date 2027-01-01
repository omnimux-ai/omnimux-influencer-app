import { readFileSync } from 'node:fs';
import { checkPrivateBoundary, parsePublicationPolicy } from './public-boundary.mjs';
import { scanCommits } from './scan-commits.mjs';

function main() {
  const policy = parsePublicationPolicy(process.env.PUBLICATION_POLICY);
  // Only the trusted process needs the policy. Git children receive neither credential.
  delete process.env.PUBLICATION_POLICY;
  delete process.env.GH_TOKEN;
  const pr = JSON.parse(readFileSync(0, 'utf8'));
  if (pr.state !== 'open' || pr.base?.ref !== 'main' || pr.head?.sha !== process.env.SCAN_HEAD ||
      String(pr.number) !== process.env.PR_NUMBER || typeof pr.title !== 'string' ||
      !(typeof pr.body === 'string' || pr.body === null)) {
    throw new Error('Unexpected pull request state.');
  }

  const metadata = checkPrivateBoundary([pr.title, pr.body].join('\n'), policy);
  const { commits, findings } = scanCommits({
    base: process.env.SCAN_BASE, head: pr.head.sha, policy, privateOnly: true,
  });
  if (metadata || findings.length) {
    console.error('Publication policy violation. Check proposed text and commits locally.');
    return 1;
  }
  console.log(`Publication policy passed for PR text and ${commits} commit(s).`);
  return 0;
}

try {
  process.exitCode = main();
} catch {
  // A parser or Git failure may quote private input, including the policy itself.
  console.error('Publication check incomplete. Verify policy settings, PR state and Git history.');
  process.exitCode = 2;
}
