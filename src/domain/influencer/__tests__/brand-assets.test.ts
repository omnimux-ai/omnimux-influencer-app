import { describe, expect, it } from 'bun:test';

interface BunRuntimeHelpers {
  file: (u: URL) => {
    text: () => Promise<string>;
    arrayBuffer: () => Promise<ArrayBuffer>;
  };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntimeHelpers }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

const readRepoFile = (relPath: string) =>
  bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();

const MAX_ASSET_BINARY_BYTES = 300 * 1024;

async function readPngHeader(relPath: string): Promise<{
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  byteLength: number;
}> {
  const buf = await bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).arrayBuffer();
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  const pngMagic = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < pngMagic.length; i += 1) {
    expect(bytes[i]).toBe(pngMagic[i]);
  }
  const ihdrTag = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  expect(ihdrTag).toBe('IHDR');
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
    bitDepth: bytes[24],
    colorType: bytes[25],
    byteLength: bytes.byteLength,
  };
}

describe('Neon butterfly brand icon & adaptive assets contract', () => {
  it('enforces neon butterfly SVG gradient aura, ribbon core, and adaptive black background', async () => {
    const [iconSvg, logoSvg, configSrc] = await Promise.all([
      readRepoFile('assets/icon.svg'),
      readRepoFile('assets/logo.svg'),
      readRepoFile('app.config.ts'),
    ]);

    expect(iconSvg).toContain('#000000');
    for (const svg of [iconSvg, logoSvg]) {
      expect(svg).toContain('#FFFFFF');
      expect(svg).toContain('feGaussianBlur');
      for (const neonStop of ['#9E2BFF', '#E61CB5', '#FF2478', '#FF471A']) {
        expect(svg).toContain(neonStop);
      }
    }

    expect(configSrc).toMatch(/adaptiveIcon:\s*\{[\s\S]*?backgroundColor:\s*'#000000'/);
  });

  it('matches exact PNG dimensions, 8-bit depth, App Store non-alpha RGB, and <= 300 KiB hygiene limit', async () => {
    const [iosIcon, fg, bg, mono, favicon] = await Promise.all([
      readPngHeader('assets/icon.png'),
      readPngHeader('assets/android-icon-foreground.png'),
      readPngHeader('assets/android-icon-background.png'),
      readPngHeader('assets/android-icon-monochrome.png'),
      readPngHeader('assets/favicon.png'),
    ]);

    for (const asset of [iosIcon, fg, bg, mono, favicon]) {
      expect(asset.byteLength).toBeLessThanOrEqual(MAX_ASSET_BINARY_BYTES);
    }

    // App Store Connect requires 1024x1024 RGB without alpha channel (colorType 2).
    expect({
      width: iosIcon.width,
      height: iosIcon.height,
      bitDepth: iosIcon.bitDepth,
      colorType: iosIcon.colorType,
    }).toEqual({ width: 1024, height: 1024, bitDepth: 8, colorType: 2 });
    expect({
      width: fg.width,
      height: fg.height,
      bitDepth: fg.bitDepth,
      colorType: fg.colorType,
    }).toEqual({ width: 512, height: 512, bitDepth: 8, colorType: 6 });
    expect(bg.width).toBe(512);
    expect(bg.height).toBe(512);
    expect(bg.bitDepth).toBe(8);
    expect([2, 6]).toContain(bg.colorType);
    expect({
      width: mono.width,
      height: mono.height,
      bitDepth: mono.bitDepth,
      colorType: mono.colorType,
    }).toEqual({ width: 432, height: 432, bitDepth: 8, colorType: 6 });
    expect({
      width: favicon.width,
      height: favicon.height,
      bitDepth: favicon.bitDepth,
      colorType: favicon.colorType,
    }).toEqual({ width: 48, height: 48, bitDepth: 8, colorType: 6 });
  });
});
