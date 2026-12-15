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

async function readPngHeader(relPath: string): Promise<{
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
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
  };
}

describe('Atelier Darkroom v3.0 brand icon & adaptive assets contract', () => {
  it('enforces pure v3.0 SVG palette with zero Gaussian glow or legacy neon hexes', async () => {
    const [iconSvg, logoSvg, configSrc] = await Promise.all([
      readRepoFile('assets/icon.svg'),
      readRepoFile('assets/logo.svg'),
      readRepoFile('app.config.ts'),
    ]);

    expect(iconSvg).toContain('#09090B');
    for (const svg of [iconSvg, logoSvg]) {
      expect(svg).toContain('#F29BB5');
      expect(svg).toContain('#F8F7F4');
      expect(svg).not.toContain('feGaussianBlur');
      expect(svg).not.toContain('<filter');
      for (const legacyHex of ['#9E2BFF', '#E61CB5', '#FF2478', '#FF471A', '#7961F2']) {
        expect(svg).not.toContain(legacyHex);
      }
    }

    expect(configSrc).toMatch(/adaptiveIcon:\s*\{[\s\S]*?backgroundColor:\s*'#09090B'/);
  });

  it('matches exact PNG dimensions, 8-bit depth, and App Store non-alpha RGB requirements', async () => {
    const [iosIcon, fg, bg, mono, favicon] = await Promise.all([
      readPngHeader('assets/icon.png'),
      readPngHeader('assets/android-icon-foreground.png'),
      readPngHeader('assets/android-icon-background.png'),
      readPngHeader('assets/android-icon-monochrome.png'),
      readPngHeader('assets/favicon.png'),
    ]);

    // App Store Connect requires 1024x1024 RGB without alpha channel (colorType 2).
    expect(iosIcon).toEqual({ width: 1024, height: 1024, bitDepth: 8, colorType: 2 });
    expect(fg).toEqual({ width: 512, height: 512, bitDepth: 8, colorType: 6 });
    expect(bg.width).toBe(512);
    expect(bg.height).toBe(512);
    expect(bg.bitDepth).toBe(8);
    expect([2, 6]).toContain(bg.colorType);
    expect(mono).toEqual({ width: 432, height: 432, bitDepth: 8, colorType: 6 });
    expect(favicon).toEqual({ width: 48, height: 48, bitDepth: 8, colorType: 6 });
  });
});
