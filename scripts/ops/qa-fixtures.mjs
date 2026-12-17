#!/usr/bin/env node
/**
 * qa-fixtures — Deterministic, repo-external QA media fixture generator and verifier.
 *
 * Reads base assets from `<fixturesDir>/golden/`, derives compatibility and negative
 * test cases into `<fixturesDir>/derived/`, and tracks SHA-256 checksums in `manifest.json`.
 *
 * Usage:
 *   node scripts/ops/qa-fixtures.mjs build [--fixtures-dir <dir>] [--json]
 *   node scripts/ops/qa-fixtures.mjs verify [--fixtures-dir <dir>] [--json]
 *   node scripts/ops/qa-fixtures.mjs list [--fixtures-dir <dir>] [--set <core|compat|negative|all>] [--json]
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';

export const QA_FIXTURE_SETS = ['core', 'compat', 'negative', 'all'];

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.bmp']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.m4v', '.mkv', '.avi']);
const SIM_SEEDABLE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.mp4', '.mov', '.m4v']);

const GOLDEN_NOTES = {
  'img_front.jpg': 'Primary bare-face portrait (front)',
  'img_half.jpg': 'Same-person 3/4 portrait (half)',
  'img_full.png': 'Same-person full-body studio portrait',
  'img_full_alt.png': 'Same-person full-body alternate outfit',
  'img_4view_sheet.png': 'Four-panel character turnaround sheet',
  'ref_outfit.png': 'Flat-lay outfit reference',
  'ref_hair.png': 'Hairstyle reference close-up',
  'ref_scene.png': 'Clean interior scene reference',
  'vid_core_6s.mp4': 'Primary 6s 9:16 SDR H.264 clip (low-cost Live default)',
  'vid_core_full.mp4': 'Full-length 9:16 studio gesture clip',
  'vid_night_30fps.mp4': 'Night outdoor 30fps 9:16 clip',
  'vid_landscape.mp4': 'Landscape 16:9 outdoor clip',
};

export function parseQaFixturesArgs(argv) {
  const [subcommand, ...rest] = argv;
  if (!subcommand || subcommand === 'help' || subcommand === '--help' || subcommand === '-h') {
    return { subcommand: 'help', flags: {}, positional: [] };
  }
  const flags = {};
  const positional = [];
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const key = arg.slice(2);
    if (['json'].includes(key)) {
      flags[key] = true;
      continue;
    }
    if (rest[i + 1] === undefined) {
      throw new Error(`missing value for --${key}`);
    }
    i += 1;
    flags[key] = rest[i];
  }
  return { subcommand, flags, positional };
}

export function resolveFixturesDir(flagDir, env = process.env) {
  const raw = String(flagDir || env.STARMIRO_QA_FIXTURES_DIR || '').trim();
  if (!raw) {
    throw new Error(
      'fixtures directory is required; pass --fixtures-dir <dir> or set STARMIRO_QA_FIXTURES_DIR',
    );
  }
  return resolve(raw);
}

export function sha256File(filePath) {
  const buf = readFileSync(filePath);
  return createHash('sha256').update(buf).digest('hex');
}

export function inferMediaType(filePath) {
  const ext = extname(filePath).toLowerCase();
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (VIDEO_EXTS.has(ext)) return 'video';
  return 'other';
}

export function buildManifestEntry({
  fixturesDir,
  absPath,
  id,
  set,
  mediaType,
  seedableInSimPhotos,
  notes,
}) {
  const relPath = relative(resolve(fixturesDir), resolve(absPath)).split('\\').join('/');
  const stat = statSync(absPath);
  const resolvedType = mediaType || inferMediaType(absPath);
  const ext = extname(absPath).toLowerCase();
  const defaultSeedable = SIM_SEEDABLE_EXTS.has(ext);
  return {
    id,
    path: relPath,
    set,
    mediaType: resolvedType,
    seedableInSimPhotos: typeof seedableInSimPhotos === 'boolean' ? seedableInSimPhotos : defaultSeedable,
    bytes: stat.size,
    sha256: sha256File(absPath),
    notes: notes || '',
  };
}

export function filterManifestItems(items, { set = 'all', seedableOnly = false } = {}) {
  if (!QA_FIXTURE_SETS.includes(set)) {
    throw new Error(`invalid --set '${set}' (expected one of: ${QA_FIXTURE_SETS.join(', ')})`);
  }
  return (Array.isArray(items) ? items : []).filter((item) => {
    if (!item || typeof item !== 'object') return false;
    if (set !== 'all' && item.set !== set) return false;
    if (seedableOnly && item.seedableInSimPhotos === false) return false;
    return true;
  });
}

export function resolveSafeFixturePath(fixturesDir, relPath) {
  const root = resolve(fixturesDir);
  if (typeof relPath !== 'string' || !relPath.trim() || isAbsolute(relPath)) {
    throw new Error(`invalid fixture relative path: '${String(relPath || '')}'`);
  }
  const abs = resolve(root, relPath);
  const rel = relative(root, abs);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`fixture path escapes fixtures root: '${relPath}'`);
  }
  return abs;
}

export function verifyManifest(fixturesDir) {
  const root = resolve(fixturesDir);
  const manifestPath = join(root, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`manifest.json not found in ${root}; run 'qa-fixtures.mjs build' first`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const items = Array.isArray(manifest?.items) ? manifest.items : [];
  const errors = [];
  let verifiedCount = 0;

  for (const item of items) {
    let absPath;
    try {
      absPath = resolveSafeFixturePath(root, item.path);
    } catch (err) {
      errors.push({ id: item.id, path: item.path, reason: err instanceof Error ? err.message : String(err) });
      continue;
    }
    if (!existsSync(absPath)) {
      errors.push({ id: item.id, path: item.path, reason: 'missing file' });
      continue;
    }
    const stat = statSync(absPath);
    if (stat.size !== item.bytes) {
      errors.push({
        id: item.id,
        path: item.path,
        reason: `byte size mismatch (expected ${item.bytes}, got ${stat.size})`,
      });
      continue;
    }
    const actualHash = sha256File(absPath);
    if (actualHash !== item.sha256) {
      errors.push({
        id: item.id,
        path: item.path,
        reason: `sha256 mismatch (expected ${item.sha256}, got ${actualHash})`,
      });
      continue;
    }
    verifiedCount += 1;
  }

  return {
    ok: errors.length === 0,
    fixturesDir: root,
    total: items.length,
    verified: verifiedCount,
    errors,
  };
}

function resolveFfmpegBin() {
  if (process.env.OMNIMUX_FFMPEG_BIN) {
    return process.env.OMNIMUX_FFMPEG_BIN;
  }
  const candidates = [
    'ffmpeg',
    join(homedir(), '.local', 'bin', 'ffmpeg'),
    '/opt/homebrew/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
  ];
  for (const bin of candidates) {
    if (bin !== 'ffmpeg' && !existsSync(bin)) continue;
    const probe = spawnSync(bin, ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (!probe.error && probe.status === 0) return bin;
  }
  throw new Error('ffmpeg binary not found; install ffmpeg or set OMNIMUX_FFMPEG_BIN');
}

function runFfmpeg(ffmpegBin, args, label) {
  const res = spawnSync(ffmpegBin, ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.error || res.status !== 0) {
    const detail = res.error ? res.error.message : (res.stderr || res.stdout || '').trim();
    throw new Error(`ffmpeg failed (${label}): ${detail}`);
  }
}

export function createCorruptMp4Buffer(sizeBytes = 4096) {
  const header = Buffer.from('NOT_A_VALID_ISOBMFF_HEADER_QA_FIXTURE\n', 'utf8');
  const out = Buffer.alloc(sizeBytes);
  for (let offset = 0; offset < sizeBytes; offset += header.length) {
    header.copy(out, offset, 0, Math.min(header.length, sizeBytes - offset));
  }
  return out;
}

/**
 * Inflates a valid JPEG beyond `targetMinBytes` by inserting valid COM (0xFFFE) segments
 * immediately after the SOI (0xFFD8) marker so image decoders keep reading it cleanly.
 */
export function inflateJpegWithComSegments(srcBytes, targetMinBytes) {
  if (srcBytes.length < 4 || srcBytes[0] !== 0xff || srcBytes[1] !== 0xd8) {
    throw new Error('source image is not a valid JPEG (missing SOI 0xFFD8)');
  }
  if (srcBytes.length >= targetMinBytes) {
    return Buffer.from(srcBytes);
  }
  const chunks = [srcBytes.subarray(0, 2)];
  let remaining = targetMinBytes - srcBytes.length;
  const maxPayload = 65531;
  while (remaining > 0) {
    const payloadLen = Math.min(maxPayload, Math.max(16, remaining));
    const segLen = payloadLen + 2;
    const seg = Buffer.alloc(4 + payloadLen, 0x51);
    seg[0] = 0xff;
    seg[1] = 0xfe;
    seg[2] = (segLen >> 8) & 0xff;
    seg[3] = segLen & 0xff;
    chunks.push(seg);
    remaining -= seg.length;
  }
  chunks.push(srcBytes.subarray(2));
  return Buffer.concat(chunks);
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 1) !== 0 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function createSolidPngBuffer(width, height, rgb = [242, 155, 181], label = '') {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowBytes = 1 + width * 3;
  const raw = Buffer.alloc(rowBytes * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowBytes;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      raw[px] = rgb[0];
      raw[px + 1] = rgb[1];
      raw[px + 2] = rgb[2];
    }
  }
  const compressed = deflateSync(raw);
  const chunks = [
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
  ];
  if (label) {
    chunks.push(pngChunk('tEXt', Buffer.from(`qa-label\0${label}`, 'utf8')));
  }
  chunks.push(pngChunk('IDAT', compressed));
  chunks.push(pngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

export function buildFixtures(fixturesDir) {
  const root = resolve(fixturesDir);
  const goldenDir = join(root, 'golden');
  const compatDir = join(root, 'derived', 'compat');
  const negativeDir = join(root, 'derived', 'negative');
  const batchDir = join(negativeDir, 'batch_15');

  const baseImg = join(goldenDir, 'img_front.jpg');
  const baseVid = join(goldenDir, 'vid_core_6s.mp4');
  if (!existsSync(baseImg)) {
    throw new Error(`missing required golden image: ${baseImg}`);
  }
  if (!existsSync(baseVid)) {
    throw new Error(`missing required golden video: ${baseVid}`);
  }

  mkdirSync(compatDir, { recursive: true });
  mkdirSync(negativeDir, { recursive: true });
  mkdirSync(batchDir, { recursive: true });

  const ffmpegBin = resolveFfmpegBin();
  const warnings = [];
  const entries = [];

  const goldenFiles = readdirSync(goldenDir)
    .filter((name) => !name.startsWith('.'))
    .sort((a, b) => a.localeCompare(b));
  for (const name of goldenFiles) {
    const absPath = join(goldenDir, name);
    if (!statSync(absPath).isFile()) continue;
    const mediaType = inferMediaType(absPath);
    if (mediaType === 'other') continue;
    const id = `core_${name.replace(/[^a-zA-Z0-9]+/g, '_')}`;
    entries.push(
      buildManifestEntry({
        fixturesDir: root,
        absPath,
        id,
        set: 'core',
        mediaType,
        notes: GOLDEN_NOTES[name] || `Golden ${mediaType} fixture (${name})`,
      }),
    );
  }

  // Compat derivatives
  if (process.platform === 'darwin' && existsSync('/usr/bin/sips')) {
    const heicPath = join(compatDir, 'img_front.heic');
    const sipsRes = spawnSync('/usr/bin/sips', ['-s', 'format', 'heic', baseImg, '--out', heicPath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (!sipsRes.error && sipsRes.status === 0 && existsSync(heicPath)) {
      entries.push(
        buildManifestEntry({
          fixturesDir: root,
          absPath: heicPath,
          id: 'compat_img_heic',
          set: 'compat',
          mediaType: 'image',
          seedableInSimPhotos: true,
          notes: 'HEIC portrait for iOS photo library compatibility & conversion check',
        }),
      );
    } else {
      warnings.push('skipped img_front.heic (sips HEIC export unavailable)');
    }
  } else {
    warnings.push('skipped img_front.heic (non-macOS host)');
  }

  const lowresImgPath = join(compatDir, 'img_lowres.jpg');
  runFfmpeg(
    ffmpegBin,
    ['-i', baseImg, '-vf', 'scale=640:-2', '-q:v', '20', lowresImgPath],
    'img_lowres.jpg',
  );
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: lowresImgPath,
      id: 'compat_img_lowres',
      set: 'compat',
      mediaType: 'image',
      seedableInSimPhotos: true,
      notes: 'Low-resolution compressed portrait for image upscale comparison',
    }),
  );

  const bmpPath = join(compatDir, 'img_front.bmp');
  runFfmpeg(ffmpegBin, ['-i', baseImg, bmpPath], 'img_front.bmp');
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: bmpPath,
      id: 'compat_img_bmp',
      set: 'compat',
      mediaType: 'image',
      seedableInSimPhotos: false,
      notes: 'BMP image for volc-image-upscale compatibility',
    }),
  );

  const lowresVidPath = join(compatDir, 'vid_lowres_5s.mp4');
  runFfmpeg(
    ffmpegBin,
    [
      '-t',
      '5',
      '-i',
      baseVid,
      '-vf',
      'scale=540:-2',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-b:v',
      '220k',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      lowresVidPath,
    ],
    'vid_lowres_5s.mp4',
  );
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: lowresVidPath,
      id: 'compat_vid_lowres_5s',
      set: 'compat',
      mediaType: 'video',
      seedableInSimPhotos: true,
      notes: '5s 540p low-bitrate SDR clip for video upscale before/after check',
    }),
  );

  const movPath = join(compatDir, 'vid_core_6s.mov');
  runFfmpeg(ffmpegBin, ['-i', baseVid, '-c', 'copy', '-movflags', '+faststart', movPath], 'vid_core_6s.mov');
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: movPath,
      id: 'compat_vid_mov',
      set: 'compat',
      mediaType: 'video',
      seedableInSimPhotos: true,
      notes: 'QuickTime MOV container variant',
    }),
  );

  const m4vPath = join(compatDir, 'vid_core_6s.m4v');
  runFfmpeg(
    ffmpegBin,
    ['-i', baseVid, '-c', 'copy', '-f', 'mp4', '-movflags', '+faststart', m4vPath],
    'vid_core_6s.m4v',
  );
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: m4vPath,
      id: 'compat_vid_m4v',
      set: 'compat',
      mediaType: 'video',
      seedableInSimPhotos: true,
      notes: 'M4V container variant for local-work / upscale container checks',
    }),
  );

  const mkvPath = join(compatDir, 'vid_core_6s.mkv');
  runFfmpeg(ffmpegBin, ['-i', baseVid, '-c', 'copy', mkvPath], 'vid_core_6s.mkv');
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: mkvPath,
      id: 'compat_vid_mkv',
      set: 'compat',
      mediaType: 'video',
      seedableInSimPhotos: false,
      notes: 'MKV container for video upscale 8-container matrix (rejected in remake)',
    }),
  );

  // Negative derivatives
  const shortVidPath = join(negativeDir, 'vid_too_short_3s.mp4');
  runFfmpeg(
    ffmpegBin,
    [
      '-t',
      '3',
      '-i',
      baseVid,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '26',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      shortVidPath,
    ],
    'vid_too_short_3s.mp4',
  );
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: shortVidPath,
      id: 'neg_vid_too_short_3s',
      set: 'negative',
      mediaType: 'video',
      seedableInSimPhotos: true,
      notes: '3s clip to verify < 4s rejection',
    }),
  );

  const longVidPath = join(negativeDir, 'vid_too_long_35s.mp4');
  runFfmpeg(
    ffmpegBin,
    [
      '-stream_loop',
      '6',
      '-i',
      baseVid,
      '-t',
      '35',
      '-vf',
      'scale=360:-2',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '30',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      longVidPath,
    ],
    'vid_too_long_35s.mp4',
  );
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: longVidPath,
      id: 'neg_vid_too_long_35s',
      set: 'negative',
      mediaType: 'video',
      seedableInSimPhotos: true,
      notes: '35s clip to verify > 30s needs_trim / Live rejection',
    }),
  );

  const tinyVidPath = join(negativeDir, 'vid_tiny_240x426.mp4');
  runFfmpeg(
    ffmpegBin,
    [
      '-t',
      '5',
      '-i',
      baseVid,
      '-vf',
      'scale=240:426:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      tinyVidPath,
    ],
    'vid_tiny_240x426.mp4',
  );
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: tinyVidPath,
      id: 'neg_vid_tiny_240x426',
      set: 'negative',
      mediaType: 'video',
      seedableInSimPhotos: true,
      notes: '240x426 clip to verify < 300px dimension rejection',
    }),
  );

  const lowFpsVidPath = join(negativeDir, 'vid_lowfps_15.mp4');
  runFfmpeg(
    ffmpegBin,
    [
      '-t',
      '5',
      '-i',
      baseVid,
      '-vf',
      'fps=15',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      lowFpsVidPath,
    ],
    'vid_lowfps_15.mp4',
  );
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: lowFpsVidPath,
      id: 'neg_vid_lowfps_15',
      set: 'negative',
      mediaType: 'video',
      seedableInSimPhotos: true,
      notes: '15fps clip to verify < 24fps rejection',
    }),
  );

  const corruptVidPath = join(negativeDir, 'vid_corrupt_header.mp4');
  writeFileSync(corruptVidPath, createCorruptMp4Buffer());
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: corruptVidPath,
      id: 'neg_vid_corrupt_header',
      set: 'negative',
      mediaType: 'video',
      seedableInSimPhotos: false,
      notes: 'Invalid ISO-BMFF header bytes for upload/header validation guard',
    }),
  );

  const tinyImgPath = join(negativeDir, 'img_tiny_40x40.png');
  writeFileSync(tinyImgPath, createSolidPngBuffer(40, 40, [242, 155, 181], 'tiny-40x40'));
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: tinyImgPath,
      id: 'neg_img_tiny_40x40',
      set: 'negative',
      mediaType: 'image',
      seedableInSimPhotos: true,
      notes: '40x40 image to verify < 50px upscale minimum guard',
    }),
  );

  const oversizeImgPath = join(negativeDir, 'img_oversize_6mb.jpg');
  const paddedJpeg = inflateJpegWithComSegments(readFileSync(baseImg), Math.round(5.5 * 1024 * 1024));
  writeFileSync(oversizeImgPath, paddedJpeg);
  entries.push(
    buildManifestEntry({
      fixturesDir: root,
      absPath: oversizeImgPath,
      id: 'neg_img_oversize_6mb',
      set: 'negative',
      mediaType: 'image',
      seedableInSimPhotos: false,
      notes: '5.5 MB valid JPEG to verify > 5 MB reference image limit',
    }),
  );

  for (let i = 1; i <= 15; i += 1) {
    const idx = String(i).padStart(2, '0');
    const batchPath = join(batchDir, `img_${idx}.png`);
    writeFileSync(
      batchPath,
      createSolidPngBuffer(64, 64, [200 + (i % 40), 140 + (i % 30), 170 + (i % 25)], `batch-${idx}`),
    );
    entries.push(
      buildManifestEntry({
        fixturesDir: root,
        absPath: batchPath,
        id: `neg_batch_${idx}`,
        set: 'negative',
        mediaType: 'image',
        seedableInSimPhotos: false,
        notes: `Batch item ${idx}/15 for 14-image max upscale test`,
      }),
    );
  }

  // Copy core subset for convenient manual/AirDrop device sync if base files exist.
  const iphoneSyncDir = join(root, 'iphone-sync');
  mkdirSync(iphoneSyncDir, { recursive: true });
  for (const name of ['img_front.jpg', 'img_half.jpg', 'img_full.png', 'ref_outfit.png', 'vid_core_6s.mp4']) {
    const src = join(goldenDir, name);
    if (existsSync(src)) {
      copyFileSync(src, join(iphoneSyncDir, name));
    }
  }

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    items: entries,
  };
  const manifestPath = join(root, 'manifest.json');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  return {
    fixturesDir: root,
    manifestPath,
    total: entries.length,
    counts: {
      core: entries.filter((e) => e.set === 'core').length,
      compat: entries.filter((e) => e.set === 'compat').length,
      negative: entries.filter((e) => e.set === 'negative').length,
    },
    warnings,
  };
}

function cmdList(flags) {
  const fixturesDir = resolveFixturesDir(flags['fixtures-dir']);
  const manifestPath = join(fixturesDir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`manifest.json not found in ${fixturesDir}; run 'qa-fixtures.mjs build' first`);
  }
  const set = String(flags.set || 'all');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const items = filterManifestItems(manifest.items, { set });
  if (flags.json) {
    process.stdout.write(JSON.stringify({ fixturesDir, set, count: items.length, items }, null, 2) + '\n');
  } else {
    process.stdout.write(`qa-fixtures list: dir=${fixturesDir} set=${set} count=${items.length}\n`);
    for (const item of items) {
      process.stdout.write(
        `  - [${item.set}] ${item.id} (${item.mediaType}, ${item.bytes}B, seedable=${item.seedableInSimPhotos}): ${item.path}\n`,
      );
    }
  }
  return 0;
}

function printHelp() {
  process.stdout.write(
    [
      'qa-fixtures.mjs — Repo-external QA media fixture generator and verifier',
      '',
      'Usage:',
      '  node scripts/ops/qa-fixtures.mjs build [--fixtures-dir <dir>] [--json]',
      '  node scripts/ops/qa-fixtures.mjs verify [--fixtures-dir <dir>] [--json]',
      '  node scripts/ops/qa-fixtures.mjs list [--fixtures-dir <dir>] [--set <core|compat|negative|all>] [--json]',
    ].join('\n') + '\n',
  );
}

export async function runCli(argv = process.argv.slice(2)) {
  const { subcommand, flags } = parseQaFixturesArgs(argv);
  switch (subcommand) {
    case 'help':
      printHelp();
      return 0;
    case 'build': {
      const fixturesDir = resolveFixturesDir(flags['fixtures-dir']);
      const result = buildFixtures(fixturesDir);
      if (flags.json) {
        process.stdout.write(JSON.stringify(result, null, 2) + '\n');
      } else {
        process.stdout.write(
          `qa-fixtures build: total=${result.total} core=${result.counts.core} compat=${result.counts.compat} negative=${result.counts.negative}\n`,
        );
        for (const w of result.warnings) {
          process.stderr.write(`qa-fixtures warning: ${w}\n`);
        }
      }
      return 0;
    }
    case 'verify': {
      const fixturesDir = resolveFixturesDir(flags['fixtures-dir']);
      const result = verifyManifest(fixturesDir);
      if (flags.json) {
        process.stdout.write(JSON.stringify(result, null, 2) + '\n');
      } else {
        process.stdout.write(
          `qa-fixtures verify: ok=${result.ok} verified=${result.verified}/${result.total} errors=${result.errors.length}\n`,
        );
        for (const err of result.errors) {
          console.error(`qa-fixtures error: ${err.id} (${err.path}): ${err.reason}`);
        }
      }
      return result.ok ? 0 : 1;
    }
    case 'list':
      return cmdList(flags);
    default:
      throw new Error(`unknown subcommand: ${subcommand}`);
  }
}

const resolvedArgv1 = (() => {
  if (!process.argv[1]) return '';
  try {
    return resolve(process.argv[1]);
  } catch {
    return '';
  }
})();

const isEntrypoint =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolvedArgv1).href;

if (isEntrypoint) {
  runCli()
    .then((code) => {
      process.exit(code);
    })
    .catch((err) => {
      console.error(`qa-fixtures: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
