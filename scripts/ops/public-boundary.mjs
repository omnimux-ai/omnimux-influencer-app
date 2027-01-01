import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const PRIVATE_POLICY_FIELDS = {
  repositories: 'private-repository',
  suppliers: 'private-supplier',
  operationsPaths: 'private-operations-path',
  servicePrefixes: 'private-service-prefix',
};

export class PublicationPolicyError extends Error {}

export function parsePublicationPolicy(jsonText) {
  let value;
  try {
    value = JSON.parse(jsonText);
  } catch {
    // Some Node versions include the input in JSON.parse errors.
    throw new PublicationPolicyError('Publication policy is not valid JSON.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new PublicationPolicyError('Publication policy must be a JSON object.');
  }

  for (const field of Object.keys(PRIVATE_POLICY_FIELDS)) {
    const terms = value[field];
    if (!Array.isArray(terms) || terms.length === 0 || terms.some((term) =>
      typeof term !== 'string' || term.length === 0 || term.trim() !== term || /\p{Cc}/u.test(term)
    )) {
      throw new PublicationPolicyError(`Publication policy field ${field} must be a nonempty array of literal strings.`);
    }
  }
  if (Object.keys(value).length !== Object.keys(PRIVATE_POLICY_FIELDS).length) {
    throw new PublicationPolicyError('Publication policy has unsupported fields.');
  }
  return value;
}

export function loadLocalPublicationPolicy(cwd = process.cwd()) {
  const result = spawnSync('git', ['config', '--local', '--null', '--get-all', 'publication.policyFile'], {
    cwd,
    encoding: 'utf8',
  });
  if (result.status === 1 && !result.stderr && !result.stdout) return undefined;
  if (result.status !== 0) {
    throw new PublicationPolicyError('Could not read the repository publication policy setting.');
  }
  const paths = result.stdout.split('\0').slice(0, -1);
  if (paths.length !== 1 || !paths[0].trim()) {
    throw new PublicationPolicyError('Configure one publication policy file in the local Git settings.');
  }

  let jsonText;
  try {
    jsonText = readFileSync(resolve(cwd, paths[0]), 'utf8');
  } catch {
    throw new PublicationPolicyError('Could not read the configured publication policy file.');
  }
  return parsePublicationPolicy(jsonText);
}

function containsSupplier(line, term) {
  for (let index = line.indexOf(term); index !== -1; index = line.indexOf(term, index + term.length)) {
    const before = line[index - 1] ?? '';
    const after = line[index + term.length] ?? '';
    if (!/\w/.test(before) && !/\w/.test(after)) return true;
  }
  return false;
}

export function checkPrivateBoundary(text, policy) {
  if (!policy) return null;
  const terms = Object.entries(PRIVATE_POLICY_FIELDS).map(([field, rule]) => ({
    rule,
    matches: field === 'suppliers' ? containsSupplier : (line, term) => line.includes(term),
    terms: policy[field].map((term) => term.toLowerCase()),
  }));
  const lines = String(text).split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].toLowerCase();
    for (const group of terms) {
      if (group.terms.some((term) => group.matches(line, term))) {
        return { rule: group.rule, line: index + 1 };
      }
    }
  }
  return null;
}

const HOME_PATH_RE =
  /(?<![\w./\\-])(?:file:\/\/)?(?:\/(?:Users|home)\/|[A-Za-z]:[\\/]+Users[\\/]+)([A-Za-z0-9_][\w.@%+\-]*)(?=[\\/'"\s)]|$)/g;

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
const SYNTHETIC_TEAM_IDS = new Set(['EXAMPLE123', 'TEAM123456', 'TEAMID1234', 'ABC1234567']);
const APPLE_SIGNING_ID_RE =
  /(?:Developer ID Application:\s*[^\n"']*?|CSC_NAME\s*[:=]\s*['"][^$'"]+)\(([A-Z0-9]{10})\)/g;

const BACKUP_OR_ORIGIN_RE = /railway-verify=[0-9a-f]{32,}|\/Volumes\/[^/\s]+\/[^/\s]+\/backups\//i;
const PRODUCTION_SERVICE_RE = /\b[\w.-]+\/(?:production|staging)\/[A-Za-z0-9_.-]+\b/i;
const COST_RE = /\b\d+%\s*(?:approved\s+)?margin\b|margin\s+pricing|毛利率?\s*[:：]?\s*\d+%|上游\u53c2\u8003\u6210\u672c|上游成本\s*[:：=]?\s*[$¥￥]?\s*\d+|\u91c7\u8d2d\u5e95\u4ef7/i;
const CHANNEL_RE = /渠道\s*\d+|\bchannel[_-]?id\s*[:=]\s*\d+/i;
const INTERNAL_REPORT_RE = /(?<![A-Za-z0-9_.-])(?:\.reports\/|\.agent-reports\/)/;

const BOUNDARY_RULES = [
  {
    suffix: 'home-path',
    matches: (line) => Array.from(line.matchAll(HOME_PATH_RE)).some(
      ([, user]) => !SYNTHETIC_HOME_USERS.has(user.toLowerCase()),
    ),
    constraint: 'Public material must not contain real operator home directory paths.',
    fix: 'Replace the path with a repository-relative path or placeholder.',
  },
  {
    suffix: 'apple-signing',
    matches: (line, { allowSyntheticSigning }) => Array.from(line.matchAll(APPLE_SIGNING_ID_RE)).some(
      ([, team]) => !allowSyntheticSigning || !SYNTHETIC_TEAM_IDS.has(team),
    ),
    constraint: 'Public material must not contain Apple signing identities or Team IDs.',
    fix: 'Keep signing information in protected environment settings.',
  },
  {
    suffix: 'private-ops-ref',
    matches: (line) => BACKUP_OR_ORIGIN_RE.test(line),
    constraint: 'Public material must not disclose backup paths or origin verification values.',
    fix: 'Remove the internal infrastructure reference.',
  },
  {
    suffix: 'production-keychain',
    matches: (line) => PRODUCTION_SERVICE_RE.test(line),
    constraint: 'Public material must not disclose production Keychain service identifiers.',
    fix: 'Remove the production service identifier.',
  },
  {
    suffix: 'margin-or-cost',
    prSuffix: 'cost-or-channel',
    matches: (line, { pullRequest }) => COST_RE.test(line) || (pullRequest && CHANNEL_RE.test(line)),
    constraint: 'Public material must not disclose upstream costs, commercial margins, or internal channel IDs.',
    fix: 'Remove the cost, margin, or internal channel information.',
  },
  {
    suffix: 'internal-reports',
    matches: (line, { pullRequest }) => pullRequest && INTERNAL_REPORT_RE.test(line),
    constraint: 'PR descriptions must not cite private reports.',
    fix: 'Reference publicly reproducible checks.',
  },
];

const PRIVATE_RULE_SUFFIX = {
  'private-repository': 'private-ops-ref',
  'private-supplier': 'reseller-or-ops-path',
  'private-operations-path': 'reseller-or-ops-path',
  'private-service-prefix': 'production-keychain',
};

export function findPublicationProblems(text, { pullRequest = false, allowSyntheticSigning = false, policy } = {}) {
  const problems = [];
  const lines = String(text).split('\n');
  const prefix = pullRequest ? 'pr-body' : 'public-boundary';
  for (let index = 0; index < lines.length; index += 1) {
    for (const spec of BOUNDARY_RULES) {
      if (spec.matches(lines[index], { allowSyntheticSigning, pullRequest })) {
        problems.push({
          rule: `${prefix}-${(pullRequest && spec.prSuffix) || spec.suffix}`,
          line: index + 1,
          observed: '<redacted>',
          constraint: spec.constraint,
          fix: spec.fix,
        });
      }
    }
  }
  const hit = checkPrivateBoundary(text, policy);
  if (hit) {
    const suffix = pullRequest && hit.rule === 'private-supplier' ? 'reseller-term' : PRIVATE_RULE_SUFFIX[hit.rule];
    problems.push({
      rule: `${prefix}-${suffix}`,
      line: hit.line,
      observed: '<redacted>',
      constraint: 'Public material must not contain publication policy terms.',
      fix: 'Remove the internal reference and describe the public contract instead.',
    });
  }
  return problems;
}
