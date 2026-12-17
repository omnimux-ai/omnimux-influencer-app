#!/usr/bin/env node
/**
 * Public-repository boundary gate for PR bodies in omnimux-influencer-app.
 *
 * Usage:
 *   node scripts/ops/check-pr-body.mjs --file <path|->
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDiagnostics } from './diagnostics.mjs';

const HOME_PATH_RE =
  /(?<![\w./\\-])(?:file:\/\/)?(?:\/(?:Users|home)\/|[A-Za-z]:[\\/]+Users[\\/]+)([A-Za-z0-9_][\w.@%+\-]*)(?=[\\/'\"\s)]|$)/g;

const SYNTHETIC_HOME_USERS = new Set([
  'alice',
  'demo',
  'dev',
  'dsh',
  'example',
  'local',
  'me',
  'omnimux',
  'someone',
  'test',
  'tester',
  'user',
  'yourname',
  'yourusername',
]);

const RULES = [
  {
    rule: 'pr-body-internal-reports',
    regex: /(?<![A-Za-z0-9_.-])(?:\.reports\/|\.agent-reports\/)/,
    constraint: 'PR descriptions must not cite internal .reports/ or .agent-reports/ paths.',
    fix: 'Replace internal report paths with public verifiable command names and test counts.',
  },
  {
    rule: 'pr-body-private-ops-ref',
    regex:
      /omnimux-ops|laozhong86\/(?:OmniMux(?!-docs)|omnimux-ops|omnimux-blog|omnimux-inspiration|omnimux-x-tweet-writer)|\/data\/opt\/geminix|geminix-origin|\/Volumes\/home\/opc-cold|NAS-home|railway-verify=[0-9a-f]{32,}/i,
    constraint: 'PR descriptions must not reference private ops repositories, backup paths, or origin host internals.',
    fix: 'Remove private ops references from the PR description.',
  },
  {
    rule: 'pr-body-apple-signing',
    regex: /Developer ID Application:\s*[^\n"']*?\([A-Z0-9]{10}\)|CSC_NAME\s*[:=]\s*['"][^$'"]+\([A-Z0-9]{10}\)/,
    constraint: 'PR descriptions must not expose Apple Developer signing identities or Team IDs.',
    fix: 'Remove signing identities and Team IDs from the PR description.',
  },
  {
    rule: 'pr-body-production-keychain',
    regex: /omnimux\/production\/[A-Za-z0-9_.-]+|cloudflare\/omnimux-[A-Za-z0-9_.-]+|omnimux-cloudflare-purge/,
    constraint: 'PR descriptions must not expose production Keychain service names.',
    fix: 'Remove production Keychain identifiers from the PR description.',
  },
  {
    rule: 'pr-body-reseller-term',
    regex:
      /\b(?:pidoi|weijinapi|weijin|apikeyfun|evolink|apimart|goeasyapi|runninghub|tikhub|geelark|tokens-flow|muse2api|zernio)\b/i,
    constraint: 'PR descriptions must not expose upstream reseller/supplier names.',
    fix: 'Replace reseller names with neutral public contract wording.',
  },
  {
    rule: 'pr-body-cost-or-channel',
    regex:
      /\b\d+%\s*(?:approved\s+)?margin\b|margin\s+pricing|毛利率?\s*[:：]?\s*\d+%|上游参考成本|上游成本\s*[:：=]?\s*[$¥￥]?\s*\d+|采购底价|scripts\/ops\/(?:pricing-ledger|config-baseline|model-audit-ledger)|渠道\s*\d+|\bchannel[_-]?id\s*[:=]\s*\d+/i,
    constraint: 'PR descriptions must not expose commercial margins, upstream costs, or internal channel IDs.',
    fix: 'Remove internal pricing, margin, and channel identifiers from the PR description.',
  },
];

export function checkPrBodyPublicBoundary(body) {
  const text = String(body || '');
  const problems = [];

  HOME_PATH_RE.lastIndex = 0;
  for (const match of text.matchAll(HOME_PATH_RE)) {
    if (!SYNTHETIC_HOME_USERS.has(match[1].toLowerCase())) {
      problems.push({
        rule: 'pr-body-home-path',
        path: 'PR_BODY',
        observed: '<redacted-home-path>',
        constraint: 'PR descriptions must not expose local operator home paths.',
        fix: 'Replace local filesystem paths with repository-relative paths.',
      });
      break;
    }
  }

  for (const spec of RULES) {
    const hit = text.match(spec.regex);
    if (hit) {
      problems.push({
        rule: spec.rule,
        path: 'PR_BODY',
        observed: hit[0],
        constraint: spec.constraint,
        fix: spec.fix,
      });
    }
  }

  return { ok: problems.length === 0, problems };
}

function main(argv) {
  const fileIdx = argv.indexOf('--file');
  if (fileIdx === -1 || !argv[fileIdx + 1]) {
    console.error('Usage: node scripts/ops/check-pr-body.mjs --file <path|->');
    return 2;
  }
  const target = argv[fileIdx + 1];
  const body = target === '-' ? readFileSync(0, 'utf8') : readFileSync(target, 'utf8');
  const res = checkPrBodyPublicBoundary(body);
  if (!res.ok) {
    console.error(formatDiagnostics('check-pr-body', res.problems));
    return 1;
  }
  console.log('check-pr-body: OK');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  process.exit(main(process.argv.slice(2)));
}
