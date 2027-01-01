#!/usr/bin/env node
/**
 * Repository hygiene gate for public-repo safety and lean Git history:
 *   1. Blocks `.npmrc` files, custom registry overrides in `bunfig.toml`,
 *      and non-official registry URLs in `bun.lock`.
 *   2. Blocks video/GIF/archive/design-source binary formats anywhere in Git.
 *   3. Restricts allowed binaries (images, fonts, etc.) to `assets/` and <= 300 KiB.
 *
 * Usage:
 *   node scripts/ops/repo-hygiene.mjs [--staged] [--cwd <dir>]
 */
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, lstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDiagnostics } from './diagnostics.mjs';
import { PublicationPolicyError, findPublicationProblems, loadLocalPublicationPolicy } from './public-boundary.mjs';

export const MAX_BINARY_BYTES = 300 * 1024;
export const ALLOWED_BINARY_PREFIXES = ['assets/'];
export const FORBIDDEN_MEDIA_ARCHIVE_EXT =
  /\.(mp4|mov|m4v|webm|mkv|avi|gif|zip|tar|gz|tgz|7z|rar|dmg|ipa|apk|aab|psd|ai|sketch|fig|xcarchive)$/i;
export const KNOWN_BINARY_EXT =
  /\.(png|jpe?g|webp|ico|icns|bmp|tiff?|avif|heic|pdf|woff2?|ttf|otf|eot|mp3|wav|m4a|aac|flac|ogg|wasm|so|dylib|dll|exe|bin)$/i;
export const OFFICIAL_NPM_REGISTRY = 'https://registry.npmjs.org/';

const HEADER_PROBE_BYTES = 8192;
const GIT_MAX_BUFFER = 64 * 1024 * 1024;

function stripJsonComments(text) {
  let out = '';
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inLineComment) {
      if (ch === '\n' || ch === '\r') {
        inLineComment = false;
        out += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      } else if (ch === '\n' || ch === '\r') {
        out += ch;
      }
      continue;
    }

    if (inString) {
      out += ch;
      if (ch === '\\' && i + 1 < text.length) {
        out += next;
        i++;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }

    out += ch;
  }

  return out;
}

function stripTrailingCommas(text) {
  let out = '';
  let inString = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      out += ch;
      if (ch === '\\' && i + 1 < text.length) {
        out += text[i + 1];
        i++;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === ',') {
      let j = i + 1;
      while (j < text.length && (text[j] === ' ' || text[j] === '\t' || text[j] === '\n' || text[j] === '\r')) {
        j++;
      }
      if (text[j] === '}' || text[j] === ']') {
        continue;
      }
    }

    out += ch;
  }

  return out;
}

/**
 * Parses JSONC (comments + trailing commas) without mangling `//` or `/*` inside string literals.
 */
export function parseJsonc(text) {
  const withoutComments = stripJsonComments(String(text));
  const sanitized = stripTrailingCommas(withoutComments);
  return JSON.parse(sanitized);
}

function stripTomlComments(text) {
  let out = '';
  let quote = null;
  let triple = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (quote) {
      if (triple) {
        if (ch === quote && text[i + 1] === quote && text[i + 2] === quote) {
          out += quote.repeat(3);
          i += 2;
          quote = null;
          triple = false;
          continue;
        }
        if (quote === '"' && ch === '\\' && i + 1 < text.length) {
          out += ch + text[i + 1];
          i++;
          continue;
        }
        out += ch;
        continue;
      }

      if (quote === '"' && ch === '\\' && i + 1 < text.length) {
        out += ch + text[i + 1];
        i++;
        continue;
      }
      if (ch === quote) {
        quote = null;
      } else if (ch === '\n' || ch === '\r') {
        quote = null;
      }
      out += ch;
      continue;
    }

    if ((ch === '"' || ch === "'") && text[i + 1] === ch && text[i + 2] === ch) {
      quote = ch;
      triple = true;
      out += ch.repeat(3);
      i += 2;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      triple = false;
      out += ch;
      continue;
    }

    if (ch === '#') {
      while (i < text.length && text[i] !== '\n' && text[i] !== '\r') {
        i++;
      }
      if (i < text.length) {
        out += text[i];
      }
      continue;
    }

    out += ch;
  }

  return out;
}

function lineNumber(text, index) {
  return text.slice(0, index).split('\n').length;
}

function tomlLineNumber(text, match) {
  const firstLine = match[0].startsWith('\r\n') ? 2 : match[0].startsWith('\n') ? 1 : 0;
  return lineNumber(text, match.index + firstLine);
}

export function checkBunfigContent(content, filePath = 'bunfig.toml') {
  const problems = [];
  const stripped = stripTomlComments(String(content));

  const registryAssign = /(?:^|\r?\n)[ \t]*(?:(?:[A-Za-z0-9_-]+\.)*registry)[ \t]*=[ \t]*[^\r\n]+/g;
  for (const match of stripped.matchAll(registryAssign)) {
    problems.push({
      rule: 'bunfig-registry-override',
      path: filePath,
      line: tomlLineNumber(stripped, match),
      observed: '<redacted>',
      constraint: 'Repository bunfig.toml must not define npm registry overrides.',
      fix: 'Remove the registry override. Configure personal registry mirrors in ~/.bunfig.toml.',
    });
  }

  const scopesSection = /(?:^|\r?\n)[ \t]*\[install\.scopes(?:\.[^\]\r\n]*)?\]/g;
  for (const match of stripped.matchAll(scopesSection)) {
    problems.push({
      rule: 'bunfig-scopes-override',
      path: filePath,
      line: tomlLineNumber(stripped, match),
      observed: '<redacted>',
      constraint: 'Repository bunfig.toml must not configure [install.scopes] registries.',
      fix: 'Remove scoped registry settings and configure them in user-level ~/.bunfig.toml.',
    });
  }

  const urlRegex = /https?:\/\/[^\s"'\]<>]+/gi;
  for (const match of stripped.matchAll(urlRegex)) {
    const url = match[0];
    if (!url.startsWith(OFFICIAL_NPM_REGISTRY)) {
      problems.push({
        rule: 'bunfig-unofficial-url',
        path: filePath,
        line: lineNumber(stripped, match.index),
        observed: '<redacted>',
        constraint: `Registry URLs must start with ${OFFICIAL_NPM_REGISTRY}.`,
        fix: 'Remove the non-official URL or configure the mirror in ~/.bunfig.toml.',
      });
    }
  }

  return problems;
}

export function checkBunLockContent(content, filePath = 'bun.lock') {
  const problems = [];
  let lock;
  try {
    lock = parseJsonc(content);
  } catch {
    problems.push({
      rule: 'bunlock-invalid-jsonc',
      path: filePath,
      observed: '<redacted>',
      constraint: 'The lockfile must be valid JSONC.',
      fix: "Regenerate the lockfile with 'bun install' using the official npm registry.",
    });
    return problems;
  }

  if (!lock || typeof lock !== 'object' || Array.isArray(lock)) {
    problems.push({
      rule: 'bunlock-invalid-structure',
      path: filePath,
      observed: Array.isArray(lock) ? 'array' : typeof lock,
      constraint: 'The lockfile root must be a JSON object.',
      fix: "Regenerate the lockfile with 'bun install'.",
    });
    return problems;
  }

  if (lock.packages !== undefined && (!lock.packages || typeof lock.packages !== 'object' || Array.isArray(lock.packages))) {
    problems.push({
      rule: 'bunlock-invalid-packages',
      path: filePath,
      observed: Array.isArray(lock.packages) ? 'array' : typeof lock.packages,
      constraint: "The lockfile 'packages' field must be an object map.",
      fix: "Regenerate the lockfile with 'bun install'.",
    });
    return problems;
  }

  for (const entry of Object.values(lock.packages ?? {})) {
    if (!Array.isArray(entry) || typeof entry[1] !== 'string') continue;
    const url = entry[1].trim();
    if (url !== '' && !url.startsWith(OFFICIAL_NPM_REGISTRY)) {
      problems.push({
        rule: 'bunlock-unofficial-registry',
        path: filePath,
        observed: '<redacted>',
        constraint: `Package resolution URLs in ${filePath} must be empty (default official registry) or start with ${OFFICIAL_NPM_REGISTRY}.`,
        fix: `Re-lock dependencies against ${OFFICIAL_NPM_REGISTRY} without mirror overrides and re-run 'bun install'.`,
      });
    }
  }

  return problems;
}

export function isBufferBinary(buf) {
  return buf.subarray(0, HEADER_PROBE_BYTES).includes(0);
}

function formatBytes(bytes) {
  return `${bytes} bytes (${(bytes / 1024).toFixed(1)} KiB)`;
}

function readHeadBytes(fullPath) {
  const fd = openSync(fullPath, 'r');
  try {
    const buf = Buffer.allocUnsafe(HEADER_PROBE_BYTES);
    const bytesRead = readSync(fd, buf, 0, HEADER_PROBE_BYTES, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    closeSync(fd);
  }
}

const TEST_FILE_EXT_RE = /\.(?:test|spec)\.[cm]?[jt]sx?$/i;

export function checkPublicBoundaryContent(content, filePath = 'unknown', policy) {
  return findPublicationProblems(content, { allowSyntheticSigning: TEST_FILE_EXT_RE.test(filePath), policy }).map(
    (problem) => ({ ...problem, path: `${filePath}:${problem.line}` }),
  );
}

function checkSpecialTextFiles(filePath, readContent, problems, { isBinary = false, policy } = {}) {
  if (/(^|\/)\.npmrc$/.test(filePath)) {
    problems.push({
      rule: 'forbidden-npmrc',
      path: filePath,
      observed: '<redacted>',
      constraint: 'Repository must not commit .npmrc files (may leak registry tokens or custom mirrors).',
      fix: 'Remove the file from Git and place personal npm settings in ~/.npmrc.',
    });
    return;
  }

  if (/(^|\/)bunfig\.toml$/.test(filePath)) {
    problems.push(...checkBunfigContent(readContent(), filePath));
  }

  if (filePath === 'bun.lock') {
    problems.push(...checkBunLockContent(readContent(), filePath));
  }

  if (!isBinary && !FORBIDDEN_MEDIA_ARCHIVE_EXT.test(filePath)) {
    problems.push(...checkPublicBoundaryContent(readContent(), filePath, policy));
  }
}

function checkBinaryConstraints(filePath, isBinary, sizeBytes, problems) {
  if (FORBIDDEN_MEDIA_ARCHIVE_EXT.test(filePath)) {
    problems.push({
      rule: 'forbidden-media-or-archive',
      path: filePath,
      observed: '<redacted>',
      constraint: 'Video, GIF, archive, installer, and design-source binaries must not be committed to this repository.',
      fix: 'Remove the file from Git and host or store the media outside the repository.',
    });
    return;
  }

  if (!isBinary) return;

  const allowedDir = ALLOWED_BINARY_PREFIXES.some((prefix) => filePath.startsWith(prefix));
  if (!allowedDir) {
    problems.push({
      rule: 'binary-outside-assets',
      path: filePath,
      observed: '<redacted>',
      constraint: `Tracked binary files are only permitted under: ${ALLOWED_BINARY_PREFIXES.join(', ')}.`,
      fix: 'Remove the file from Git or move an approved app asset under assets/.',
    });
  }

  if (sizeBytes > MAX_BINARY_BYTES) {
    problems.push({
      rule: 'binary-exceeds-size-limit',
      path: filePath,
      observed: formatBytes(sizeBytes),
      constraint: `Tracked binary files must be <= ${formatBytes(MAX_BINARY_BYTES)}.`,
      fix: `Compress or convert the file (e.g. WebP <= ${MAX_BINARY_BYTES} bytes) or host it externally.`,
    });
  }
}

function gitRun(cwd, args, encoding = 'utf8') {
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd,
    encoding,
    maxBuffer: GIT_MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function collectStagedEntries(cwd) {
  const namesRaw = gitRun(cwd, ['diff', '--cached', '--no-renames', '--diff-filter=ACM', '--name-only', '-z']);
  const files = namesRaw.split('\0').filter(Boolean);

  const numstatRaw = gitRun(cwd, ['diff', '--cached', '--no-renames', '--diff-filter=ACM', '--numstat', '-z']);
  const gitBinarySet = new Set();
  for (const entry of numstatRaw.split('\0')) {
    if (entry.startsWith('-\t-\t')) {
      gitBinarySet.add(entry.slice(4));
    }
  }

  return { files, gitBinarySet };
}

export function checkRepoHygiene({ cwd = process.cwd(), staged = false, policy } = {}) {
  const repoRoot = resolve(cwd);
  const problems = [];
  const checkPrivateFilename = (path) => {
    if (policy) problems.push(...checkPublicBoundaryContent(path, path, policy));
  };

  if (staged) {
    const { files, gitBinarySet } = collectStagedEntries(repoRoot);
    for (const filePath of files) {
      checkPrivateFilename(filePath);
      const isBinary = gitBinarySet.has(filePath) || KNOWN_BINARY_EXT.test(filePath);
      const sizeBytes =
        isBinary && !FORBIDDEN_MEDIA_ARCHIVE_EXT.test(filePath)
          ? Number.parseInt(gitRun(repoRoot, ['cat-file', '-s', `:${filePath}`]).trim(), 10)
          : 0;
      checkSpecialTextFiles(filePath, () => gitRun(repoRoot, ['show', `:${filePath}`]), problems, { isBinary, policy });
      checkBinaryConstraints(filePath, isBinary, sizeBytes, problems);
    }
  } else {
    const filesRaw = gitRun(repoRoot, ['ls-files', '-z']);
    const files = filesRaw.split('\0').filter(Boolean);

    for (const filePath of files) {
      checkPrivateFilename(filePath);
      const fullPath = resolve(repoRoot, filePath);
      if (!existsSync(fullPath)) continue;
      const stat = lstatSync(fullPath);
      if (stat.isSymbolicLink() || !stat.isFile()) continue;

      const isForbidden = FORBIDDEN_MEDIA_ARCHIVE_EXT.test(filePath);
      const isBinary = isForbidden || KNOWN_BINARY_EXT.test(filePath) || isBufferBinary(readHeadBytes(fullPath));
      checkSpecialTextFiles(filePath, () => readFileSync(fullPath, 'utf8'), problems, { isBinary, policy });
      checkBinaryConstraints(filePath, isBinary, stat.size, problems);
    }
  }

  return { ok: problems.length === 0, problems };
}

function parseCliArgs(argv) {
  let staged = false;
  let cwd = process.cwd();
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--staged') {
      staged = true;
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--cwd') {
      const next = argv[i + 1];
      if (!next) throw new Error('Missing directory after --cwd');
      cwd = next;
      i++;
    } else {
      throw new Error('Unknown repository hygiene option.');
    }
  }

  return { staged, cwd, help };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    if (args.help) {
      console.log('Usage: node scripts/ops/repo-hygiene.mjs [--staged] [--cwd <dir>]');
      process.exit(0);
    }
    const result = checkRepoHygiene({ cwd: args.cwd, staged: args.staged, policy: loadLocalPublicationPolicy(args.cwd) });
    if (!result.ok) {
      const descriptions = result.problems.map((problem) => ({
        ...problem,
        target: problem.line ? `repository file line ${problem.line}` : 'repository file',
      }));
      console.error(formatDiagnostics('repo-hygiene', descriptions));
      process.exit(1);
    }
    console.log(`repo-hygiene: OK (${args.staged ? 'staged' : 'tracked'})`);
  } catch (error) {
    const message = error instanceof PublicationPolicyError ? error.message : 'Could not run the repository hygiene check.';
    console.error(`[repo-hygiene] ERROR: ${message}`);
    process.exit(1);
  }
}
