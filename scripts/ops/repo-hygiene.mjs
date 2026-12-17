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
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, lstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDiagnostics } from './diagnostics.mjs';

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

export function checkBunfigContent(content, filePath = 'bunfig.toml') {
  const problems = [];
  const stripped = stripTomlComments(String(content));

  const registryAssign = /(?:^|\r?\n)[ \t]*((?:[A-Za-z0-9_-]+\.)*registry)[ \t]*=[ \t]*([^\r\n]+)/g;
  for (const match of stripped.matchAll(registryAssign)) {
    problems.push({
      rule: 'bunfig-registry-override',
      path: filePath,
      observed: `${match[1]} = ${match[2].trim()}`,
      constraint: 'Repository bunfig.toml must not define npm registry overrides.',
      fix: `Remove '${match[1]}' from ${filePath}; configure personal registry mirrors in ~/.bunfig.toml instead.`,
    });
  }

  const scopesSection = /(?:^|\r?\n)[ \t]*(\[install\.scopes(?:\.[^\]\r\n]*)?\])/g;
  for (const match of stripped.matchAll(scopesSection)) {
    problems.push({
      rule: 'bunfig-scopes-override',
      path: filePath,
      observed: match[1],
      constraint: 'Repository bunfig.toml must not configure [install.scopes] registries.',
      fix: `Remove ${match[1]} from ${filePath}; move scoped registry settings to user-level ~/.bunfig.toml.`,
    });
  }

  const urlRegex = /https?:\/\/[^\s"'\]<>]+/gi;
  for (const match of stripped.matchAll(urlRegex)) {
    const url = match[0];
    if (!url.startsWith(OFFICIAL_NPM_REGISTRY)) {
      problems.push({
        rule: 'bunfig-unofficial-url',
        path: filePath,
        observed: url,
        constraint: `Any registry URL in ${filePath} must start with ${OFFICIAL_NPM_REGISTRY}.`,
        fix: `Remove non-official URL '${url}' from ${filePath} or move personal mirror configuration to ~/.bunfig.toml.`,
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
  } catch (error) {
    problems.push({
      rule: 'bunlock-invalid-jsonc',
      path: filePath,
      observed: error instanceof Error ? error.message : String(error),
      constraint: `${filePath} must be valid JSONC.`,
      fix: `Regenerate ${filePath} cleanly with 'bun install' using the official npm registry.`,
    });
    return problems;
  }

  if (!lock || typeof lock !== 'object' || Array.isArray(lock)) {
    problems.push({
      rule: 'bunlock-invalid-structure',
      path: filePath,
      observed: Array.isArray(lock) ? 'array' : typeof lock,
      constraint: `${filePath} root must be a JSON object.`,
      fix: `Regenerate ${filePath} cleanly with 'bun install'.`,
    });
    return problems;
  }

  if (lock.packages !== undefined && (!lock.packages || typeof lock.packages !== 'object' || Array.isArray(lock.packages))) {
    problems.push({
      rule: 'bunlock-invalid-packages',
      path: filePath,
      observed: Array.isArray(lock.packages) ? 'array' : typeof lock.packages,
      constraint: `${filePath} 'packages' field must be an object map.`,
      fix: `Regenerate ${filePath} cleanly with 'bun install'.`,
    });
    return problems;
  }

  for (const [pkgKey, entry] of Object.entries(lock.packages ?? {})) {
    if (!Array.isArray(entry) || typeof entry[1] !== 'string') continue;
    const url = entry[1].trim();
    if (url !== '' && !url.startsWith(OFFICIAL_NPM_REGISTRY)) {
      problems.push({
        rule: 'bunlock-unofficial-registry',
        path: filePath,
        observed: `${pkgKey} -> ${url}`,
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

const SELF_BOUNDARY_EXEMPT_FILES = new Set([
  'scripts/ops/repo-hygiene.mjs',
  'scripts/ops/repo-hygiene.test.mjs',
  'scripts/ops/check-pr-body.mjs',
  'scripts/ops/check-pr-body.test.mjs',
]);

const TEST_FILE_EXT_RE = /\.(?:test|spec)\.[cm]?[jt]sx?$/i;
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
const HOME_PATH_RE =
  /(?<![\w./\\-])(?:file:\/\/)?(?:\/(?:Users|home)\/|[A-Za-z]:[\\/]+Users[\\/]+)([A-Za-z0-9_][\w.@%+\-]*)(?=[\\/'\"\s)]|$)/g;
const APPLE_SIGNING_ID_RE =
  /(?:Developer ID Application:\s*[^\n"']*?|CSC_NAME\s*[:=]\s*['"][^$'"]+)\(([A-Z0-9]{10})\)/g;

const PUBLIC_BOUNDARY_RULES = [
  {
    rule: 'public-boundary-private-ops-ref',
    regex:
      /omnimux-ops|laozhong86\/(?:OmniMux(?!-docs)|omnimux-ops|omnimux-blog|omnimux-inspiration|omnimux-x-tweet-writer)|\/data\/opt\/geminix|geminix-origin|\/Volumes\/home\/opc-cold|NAS-home|railway-verify=[0-9a-f]{32,}/i,
    constraint: 'Public repositories must not reference private ops repositories, backup paths, or origin host internals.',
    fix: 'Remove the private ops or internal infrastructure reference and keep operational material in the private ops repository.',
  },
  {
    rule: 'public-boundary-production-keychain',
    regex: /omnimux\/production\/[A-Za-z0-9_.-]+|cloudflare\/omnimux-[A-Za-z0-9_.-]+|omnimux-cloudflare-purge/,
    constraint: 'Public repositories must not disclose production Keychain service names.',
    fix: 'Remove the production Keychain service identifier from public files.',
  },
  {
    rule: 'public-boundary-reseller-or-ops-path',
    regex:
      /\b(?:pidoi|weijinapi|weijin|apikeyfun|evolink|apimart|goeasyapi|runninghub|tikhub|geelark|tokens-flow|muse2api)\b|scripts\/ops\/(?:config-baseline|pricing-ledger|model-audit-ledger)/i,
    constraint: 'Public repositories must not disclose upstream reseller names or private ops ledger paths.',
    fix: 'Replace reseller/ops-path names with neutral public contract identifiers.',
  },
  {
    rule: 'public-boundary-margin-or-cost',
    regex: /\b\d+%\s*(?:approved\s+)?margin\b|margin\s+pricing|毛利率?\s*[:：]?\s*\d+%|上游参考成本|上游成本\s*[:：=]?\s*[$¥￥]?\s*\d+|采购底价/i,
    constraint: 'Public repositories must not disclose commercial margins or upstream unit costs.',
    fix: 'Remove commercial margin and upstream cost figures from public content.',
  },
];

export function checkPublicBoundaryContent(content, filePath = 'unknown') {
  if (SELF_BOUNDARY_EXEMPT_FILES.has(filePath)) return [];
  const problems = [];
  const lines = String(content).split('\n');
  const isTest = TEST_FILE_EXT_RE.test(filePath);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineLabel = `${filePath}:${i + 1}`;

    HOME_PATH_RE.lastIndex = 0;
    for (const match of line.matchAll(HOME_PATH_RE)) {
      const user = match[1].toLowerCase();
      if (isTest && SYNTHETIC_HOME_USERS.has(user)) continue;
      if (SYNTHETIC_HOME_USERS.has(user)) continue;
      problems.push({
        rule: 'public-boundary-home-path',
        path: lineLabel,
        observed: '<redacted-home-path>',
        constraint: 'Public repositories must not contain real operator home directory paths.',
        fix: `Replace the local home path in '${filePath}' with a relative or placeholder path.`,
      });
      break;
    }

    APPLE_SIGNING_ID_RE.lastIndex = 0;
    for (const match of line.matchAll(APPLE_SIGNING_ID_RE)) {
      if (isTest && SYNTHETIC_TEAM_IDS.has(match[1])) continue;
      problems.push({
        rule: 'public-boundary-apple-signing',
        path: lineLabel,
        observed: '<redacted-signing-identity>',
        constraint: 'Public repositories must not hardcode Apple Developer signing identities or Team IDs.',
        fix: `Inject signing identity via environment variables or Keychain rather than committing it in '${filePath}'.`,
      });
      break;
    }

    for (const spec of PUBLIC_BOUNDARY_RULES) {
      const hit = line.match(spec.regex);
      if (hit) {
        problems.push({
          rule: spec.rule,
          path: lineLabel,
          observed: hit[0],
          constraint: spec.constraint,
          fix: spec.fix,
        });
      }
    }
  }

  return problems;
}

function checkSpecialTextFiles(filePath, readContent, problems, { isBinary = false } = {}) {
  if (/(^|\/)\.npmrc$/.test(filePath)) {
    problems.push({
      rule: 'forbidden-npmrc',
      path: filePath,
      observed: filePath,
      constraint: 'Repository must not commit .npmrc files (may leak registry tokens or custom mirrors).',
      fix: `Unstage/remove '${filePath}' and place personal npm settings in ~/.npmrc.`,
    });
    return;
  }

  if (/(^|\/)bunfig\.toml$/.test(filePath)) {
    problems.push(...checkBunfigContent(readContent(), filePath));
  }

  if (filePath === 'bun.lock') {
    problems.push(...checkBunLockContent(readContent(), filePath));
    return;
  }

  if (!isBinary && !FORBIDDEN_MEDIA_ARCHIVE_EXT.test(filePath) && !SELF_BOUNDARY_EXEMPT_FILES.has(filePath)) {
    problems.push(...checkPublicBoundaryContent(readContent(), filePath));
  }
}

function checkBinaryConstraints(filePath, isBinary, sizeBytes, problems) {
  if (FORBIDDEN_MEDIA_ARCHIVE_EXT.test(filePath)) {
    problems.push({
      rule: 'forbidden-media-or-archive',
      path: filePath,
      observed: filePath,
      constraint: 'Video, GIF, archive, installer, and design-source binaries must not be committed to this repository.',
      fix: `Remove '${filePath}' from Git (host remote media outside the repo or store temporary artifacts outside the repository).`,
    });
    return;
  }

  if (!isBinary) return;

  const allowedDir = ALLOWED_BINARY_PREFIXES.some((prefix) => filePath.startsWith(prefix));
  if (!allowedDir) {
    problems.push({
      rule: 'binary-outside-assets',
      path: filePath,
      observed: filePath,
      constraint: `Tracked binary files are only permitted under: ${ALLOWED_BINARY_PREFIXES.join(', ')}.`,
      fix: `Remove '${filePath}' from Git (store QA screenshots outside the repo) or move approved app assets under assets/.`,
    });
  }

  if (sizeBytes > MAX_BINARY_BYTES) {
    problems.push({
      rule: 'binary-exceeds-size-limit',
      path: filePath,
      observed: formatBytes(sizeBytes),
      constraint: `Tracked binary files must be <= ${formatBytes(MAX_BINARY_BYTES)}.`,
      fix: `Compress or convert '${filePath}' (e.g. WebP <= ${MAX_BINARY_BYTES} bytes) or host large media externally.`,
    });
  }
}

function gitRun(cwd, args, encoding = 'utf8') {
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd,
    encoding,
    maxBuffer: GIT_MAX_BUFFER,
  });
}

function collectStagedEntries(cwd) {
  const namesRaw = gitRun(cwd, ['diff', '--cached', '--diff-filter=ACM', '--name-only', '-z']);
  const files = namesRaw.split('\0').filter(Boolean);

  const numstatRaw = gitRun(cwd, ['diff', '--cached', '--diff-filter=ACM', '--numstat', '-z']);
  const gitBinarySet = new Set();
  for (const entry of numstatRaw.split('\0')) {
    if (entry.startsWith('-\t-\t')) {
      gitBinarySet.add(entry.slice(4));
    }
  }

  return { files, gitBinarySet };
}

export function checkRepoHygiene({ cwd = process.cwd(), staged = false } = {}) {
  const repoRoot = resolve(cwd);
  const problems = [];

  if (staged) {
    const { files, gitBinarySet } = collectStagedEntries(repoRoot);
    for (const filePath of files) {
      const isBinary = gitBinarySet.has(filePath) || KNOWN_BINARY_EXT.test(filePath);
      const sizeBytes =
        isBinary && !FORBIDDEN_MEDIA_ARCHIVE_EXT.test(filePath)
          ? Number.parseInt(gitRun(repoRoot, ['cat-file', '-s', `:${filePath}`]).trim(), 10)
          : 0;
      checkSpecialTextFiles(filePath, () => gitRun(repoRoot, ['show', `:${filePath}`]), problems, { isBinary });
      checkBinaryConstraints(filePath, isBinary, sizeBytes, problems);
    }
  } else {
    const filesRaw = gitRun(repoRoot, ['ls-files', '-z']);
    const files = filesRaw.split('\0').filter(Boolean);

    for (const filePath of files) {
      const fullPath = resolve(repoRoot, filePath);
      if (!existsSync(fullPath)) continue;
      const stat = lstatSync(fullPath);
      if (stat.isSymbolicLink() || !stat.isFile()) continue;

      const isForbidden = FORBIDDEN_MEDIA_ARCHIVE_EXT.test(filePath);
      const isBinary = isForbidden || KNOWN_BINARY_EXT.test(filePath) || isBufferBinary(readHeadBytes(fullPath));
      checkSpecialTextFiles(filePath, () => readFileSync(fullPath, 'utf8'), problems, { isBinary });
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
      throw new Error(`Unknown option: ${arg}`);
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
    const result = checkRepoHygiene({ cwd: args.cwd, staged: args.staged });
    if (!result.ok) {
      console.error(formatDiagnostics('repo-hygiene', result.problems));
      process.exit(1);
    }
    console.log(`repo-hygiene: OK (${args.staged ? 'staged' : 'tracked'})`);
  } catch (error) {
    console.error(`[repo-hygiene] ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
