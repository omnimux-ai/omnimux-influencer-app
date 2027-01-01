import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPrivateBoundary, loadLocalPublicationPolicy } from './public-boundary.mjs';
import { checkPublicBoundaryContent, isBufferBinary } from './repo-hygiene.mjs';

const SHA1 = /^[0-9a-f]{40}$/;
const EMPTY_BASE = '0'.repeat(40);
const BUFFER_LIMIT = 32 * 1024 * 1024;
const BATCH_LIMIT = 4 * 1024 * 1024;
const FOUND = 42;

function readGit(cwd, args) {
  // Scan stored objects even when the local checkout configures replacement refs or a diff driver.
  const result = spawnSync('git', ['--no-replace-objects', '--no-pager', ...args], {
    cwd,
    maxBuffer: BUFFER_LIMIT,
    env: { ...process.env, GIT_GRAFT_FILE: '/dev/null', GIT_NO_LAZY_FETCH: '1' },
  });
  if (result.error || result.status !== 0) {
    throw new Error('Git objects could not be read for the requested commit range.');
  }
  return result.stdout;
}

function assertCommit(cwd, sha) {
  if (typeof sha !== 'string' || !SHA1.test(sha) || readGit(cwd, ['cat-file', '-t', sha]).toString().trim() !== 'commit') {
    throw new Error('Expected full commit IDs for the scan range.');
  }
}

function commitMessage(cwd, commit) {
  const object = readGit(cwd, ['cat-file', 'commit', commit]).toString('utf8');
  const divider = object.indexOf('\n\n');
  if (divider < 0) throw new Error('A commit message could not be read.');
  return object.slice(divider + 2);
}

function changedObjects(cwd, commit) {
  // Combined diffs include merge resolutions. Blobs inherited unchanged from a parent
  // are already covered by that parent's scan or the baseline.
  const fields = readGit(cwd, [
    'diff-tree', '--root', '--diff-merges=combined', '--no-commit-id', '--raw', '--no-abbrev',
    '--no-renames', '--no-ext-diff', '--no-textconv', '--ignore-submodules=none', '-r', '-z', commit,
  ]).toString('utf8').split('\0');
  if (fields.pop() !== '' || fields.length % 2 !== 0) {
    throw new Error('Changed Git paths could not be read.');
  }
  const changes = [];
  for (let i = 0; i < fields.length; i += 2) {
    const header = fields[i];
    const parents = /^:+/.exec(header)?.[0].length;
    if (!parents) throw new Error('A changed Git object could not be identified.');
    const data = header.slice(parents).split(' ');
    const mode = data[parents];
    const oid = data[2 * parents + 1];
    if (data.length !== 2 * parents + 3 || !/^\d{6}$/.test(mode) || !SHA1.test(oid) || !fields[i + 1]) {
      throw new Error('A changed Git object could not be identified.');
    }
    // Deletions contain no new data; submodules store a commit ID and have their own repository.
    if (mode !== '000000') changes.push({ path: fields[i + 1], oid: mode === '160000' ? null : oid });
  }
  return changes;
}

function decodeBlob(blob) {
  if (blob[0] === 0xff && blob[1] === 0xfe) return blob.subarray(2).toString('utf16le');
  if (blob[0] === 0xfe && blob[1] === 0xff && blob.length % 2 === 0) {
    return Buffer.from(blob.subarray(2)).swap16().toString('utf16le');
  }
  return isBufferBinary(blob) ? null : blob.toString('utf8');
}

function scanCredentials(entries, cwd, scanner) {
  const input = entries.map(({ text }) => text).join('\n\n');
  const result = spawnSync(scanner, [
    'stdin', '--ignore-gitleaks-allow', '--gitleaks-ignore-path', cwd, '--redact=100',
    '--no-banner', '--no-color', '--exit-code', String(FOUND), '--report-format', 'json', '--report-path', '-',
  ], {
    cwd,
    env: {
      ...process.env,
      GITLEAKS_CONFIG: '',
      GITLEAKS_CONFIG_TOML: '[extend]\nuseDefault = true\n',
    },
    input,
    encoding: 'utf8',
    maxBuffer: BUFFER_LIMIT,
  });
  if (result.error || (result.status !== 0 && result.status !== FOUND)) {
    throw new Error('Gitleaks could not scan the commit data.');
  }
  try {
    const report = JSON.parse(result.stdout);
    if (!Array.isArray(report) || (report.length === 0) !== (result.status === 0)) throw new Error();
    const findings = [];
    for (const { RuleID, StartLine } of report) {
      const entry = entries.findLast(({ start }) => start <= StartLine);
      if (!entry || !Number.isInteger(StartLine) || StartLine > entry.end ||
          typeof RuleID !== 'string' || !/^[a-z0-9-]{1,64}$/.test(RuleID)) {
        throw new Error();
      }
      findings.push({ rule: `gitleaks-${RuleID}`, commit: entry.commit, line: StartLine - entry.start + 1 });
    }
    return findings;
  } catch {
    throw new Error('Gitleaks returned an invalid scan report.');
  }
}

export function scanCommits({
  base, head, exclude, cwd = process.cwd(), policy, privateOnly = false, scanner = 'gitleaks',
}) {
  if (readGit(cwd, ['rev-parse', '--is-shallow-repository']).toString().trim() !== 'false') {
    throw new Error('The scan requires a repository with complete history.');
  }
  if (base !== EMPTY_BASE) assertCommit(cwd, base);
  assertCommit(cwd, head);
  if (exclude !== undefined) assertCommit(cwd, exclude);
  if (privateOnly && !policy) throw new Error('A private publication policy is required.');

  const revisions = [head];
  if (base !== EMPTY_BASE) revisions.push(`^${base}`);
  if (exclude !== undefined) revisions.push(`^${exclude}`);
  const commits = readGit(cwd, ['rev-list', '--reverse', ...revisions])
    .toString().trim().split('\n').filter(Boolean);
  if (!commits.every((sha) => SHA1.test(sha))) throw new Error('The commit list is invalid.');
  const findings = [];
  const seen = new Set();
  const scratch = !privateOnly && commits.length ? mkdtempSync(join(tmpdir(), 'commit-scan-')) : null;
  const executable = scanner.includes('/') ? resolve(cwd, scanner) : scanner;
  let entries = [];
  let bytes = 0;
  let nextLine = 1;

  function flush() {
    if (entries.length) findings.push(...scanCredentials(entries, scratch, executable));
    entries = [];
    bytes = 0;
    nextLine = 1;
  }

  function scan(text, path, commit) {
    if (!text) return;
    if (privateOnly) {
      const issue = checkPrivateBoundary(text, policy);
      if (issue) findings.push({ ...issue, commit });
      return;
    }
    for (const { rule, line } of checkPublicBoundaryContent(text, path, policy)) {
      findings.push({ rule, commit, line });
    }
    const size = Buffer.byteLength(text);
    if (bytes + size > BATCH_LIMIT) flush();
    const end = nextLine + (text.match(/\n/g)?.length ?? 0);
    entries.push({ commit, text, start: nextLine, end });
    bytes += size + 2;
    nextLine = end + 2;
  }

  try {
    for (const commit of commits) {
      scan(commitMessage(cwd, commit), 'commit message', commit);
      for (const { path, oid } of changedObjects(cwd, commit)) {
        const key = `${oid}\0${path}`;
        if (seen.has(key)) continue;
        seen.add(key);
        scan(path, 'file path', commit);
        if (oid) scan(decodeBlob(readGit(cwd, ['cat-file', 'blob', oid])), path, commit);
      }
    }
    flush();
    return { commits: commits.length, findings };
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
}

function main([base, head, exclude, ...rest]) {
  if (!base || !head || rest.length) {
    console.error('Usage: node scripts/ops/scan-commits.mjs <base-commit> <head-commit> [exclude-commit]');
    return 2;
  }
  try {
    const { commits, findings } = scanCommits({ base, head, exclude, policy: loadLocalPublicationPolicy(process.cwd()) });
    for (const { rule, commit, line } of findings) {
      console.error(`[commit-scan] ${rule} at ${commit.slice(0, 12)}${line ? ` line ${line}` : ''}`);
    }
    console.log(`[commit-scan] ${commits} commits checked, ${findings.length} findings`);
    return findings.length ? 1 : 0;
  } catch {
    console.error('[commit-scan] Unable to verify the commit range, policy, or scanner. Check commit IDs and Gitleaks setup.');
    return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
