import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  buildManifestEntry,
  createCorruptMp4Buffer,
  createSolidPngBuffer,
  filterManifestItems,
  inflateJpegWithComSegments,
  parseQaFixturesArgs,
  resolveFixturesDir,
  resolveSafeFixturePath,
  runCli,
  verifyManifest,
} from './qa-fixtures.mjs';

test('parseQaFixturesArgs and resolveFixturesDir handle flags and env fallback', () => {
  const parsed = parseQaFixturesArgs(['list', '--fixtures-dir', '/tmp/fx', '--set', 'core', '--json']);
  assert.equal(parsed.subcommand, 'list');
  assert.equal(parsed.flags['fixtures-dir'], '/tmp/fx');
  assert.equal(parsed.flags.set, 'core');
  assert.equal(parsed.flags.json, true);

  assert.equal(resolveFixturesDir('', { STARMIRO_QA_FIXTURES_DIR: '/tmp/env-fx' }), '/tmp/env-fx');
  assert.throws(() => resolveFixturesDir('', {}), /STARMIRO_QA_FIXTURES_DIR/);
});

test('synthetic fixture helpers generate valid PNG, corrupt MP4, and COM-inflated JPEG', () => {
  const png = createSolidPngBuffer(40, 40, [242, 155, 181], 'tiny');
  assert.deepEqual(Array.from(png.subarray(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(png.includes(Buffer.from('qa-label\0tiny')), true);

  const badMp4 = createCorruptMp4Buffer(256);
  assert.equal(badMp4.length, 256);
  const boxType = badMp4.subarray(4, 8).toString('ascii');
  assert.notEqual(boxType, 'ftyp');

  const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0xff, 0xd9]);
  const inflated = inflateJpegWithComSegments(fakeJpeg, 150_000);
  assert.ok(inflated.length >= 150_000);
  assert.equal(inflated[0], 0xff);
  assert.equal(inflated[1], 0xd8);
  assert.equal(inflated[2], 0xff);
  assert.equal(inflated[3], 0xfe);
  assert.equal(inflated[inflated.length - 2], 0xff);
  assert.equal(inflated[inflated.length - 1], 0xd9);
});

test('filterManifestItems, resolveSafeFixturePath, and verifyManifest validate integrity and catch tampering', () => {
  const root = mkdtempSync(join(tmpdir(), 'qa-fixtures-test-'));
  try {
    mkdirSync(join(root, 'golden'), { recursive: true });
    mkdirSync(join(root, 'derived', 'negative'), { recursive: true });

    const imgPath = join(root, 'golden', 'img_front.jpg');
    const badMp4Path = join(root, 'derived', 'negative', 'vid_corrupt_header.mp4');
    writeFileSync(imgPath, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    writeFileSync(badMp4Path, createCorruptMp4Buffer(128));

    const items = [
      buildManifestEntry({
        fixturesDir: root,
        absPath: imgPath,
        id: 'core_img_front',
        set: 'core',
        mediaType: 'image',
        notes: 'core portrait',
      }),
      buildManifestEntry({
        fixturesDir: root,
        absPath: badMp4Path,
        id: 'neg_corrupt',
        set: 'negative',
        mediaType: 'video',
        seedableInSimPhotos: false,
        notes: 'bad header',
      }),
    ];

    assert.equal(filterManifestItems(items, { set: 'core' }).length, 1);
    assert.equal(filterManifestItems(items, { set: 'all', seedableOnly: true }).length, 1);
    assert.throws(() => filterManifestItems(items, { set: 'bogus' }), /invalid --set/);
    assert.throws(() => resolveSafeFixturePath(root, '../../etc/passwd'), /escapes fixtures root/);

    writeFileSync(join(root, 'manifest.json'), JSON.stringify({ version: 1, items }, null, 2));
    const okResult = verifyManifest(root);
    assert.equal(okResult.ok, true);
    assert.equal(okResult.verified, 2);

    // Tamper file content
    writeFileSync(imgPath, Buffer.from([0xff, 0xd8, 0x00, 0xd9]));
    const tampered = verifyManifest(root);
    assert.equal(tampered.ok, false);
    assert.match(tampered.errors[0].reason, /sha256 mismatch/);

    // Remove file
    rmSync(badMp4Path);
    const missing = verifyManifest(root);
    assert.equal(missing.ok, false);
    assert.equal(missing.errors.length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('runCli build and verify succeed with mock ffmpeg binary', async () => {
  const root = mkdtempSync(join(tmpdir(), 'qa-fixtures-cli-'));
  const goldenDir = join(root, 'golden');
  const mockFfmpeg = join(root, 'mock-ffmpeg.cjs');
  const prevFfmpeg = process.env.OMNIMUX_FFMPEG_BIN;

  mkdirSync(goldenDir, { recursive: true });
  writeFileSync(join(goldenDir, 'img_front.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  writeFileSync(join(goldenDir, 'vid_core_6s.mp4'), Buffer.from([0, 0, 0, 20, 102, 116, 121, 112]));

  writeFileSync(
    mockFfmpeg,
    `#!/usr/bin/env node
const { writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === '-version') process.exit(0);
const out = args[args.length - 1];
writeFileSync(out, Buffer.from('mock-media-' + out));
`,
  );
  chmodSync(mockFfmpeg, 0o755);
  process.env.OMNIMUX_FFMPEG_BIN = mockFfmpeg;

  try {
    const buildCode = await runCli(['build', '--fixtures-dir', root]);
    assert.equal(buildCode, 0);
    assert.equal(existsSync(join(root, 'manifest.json')), true);

    const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
    assert.ok(manifest.items.some((i) => i.id === 'neg_vid_corrupt_header' && i.seedableInSimPhotos === false));
    assert.ok(manifest.items.some((i) => i.id === 'neg_batch_15'));

    const verifyCode = await runCli(['verify', '--fixtures-dir', root]);
    assert.equal(verifyCode, 0);
  } finally {
    if (prevFfmpeg === undefined) delete process.env.OMNIMUX_FFMPEG_BIN;
    else process.env.OMNIMUX_FFMPEG_BIN = prevFfmpeg;
    rmSync(root, { recursive: true, force: true });
  }
});
