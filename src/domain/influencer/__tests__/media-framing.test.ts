import { describe, expect, it } from 'bun:test';
import {
  resolveAdaptiveMediaAspectRatio,
  resolveAmbientContainForegroundFit,
  resolveAmbientOverscan,
  resolveFullscreenMediaFit,
  resolvePreviewBoxDimensions,
} from '../media-framing';
import { isGarmentOrDiagramStylingSlot } from '../styling';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
  fileURLToPath: (u: URL) => string;
  Glob: new (pattern: string) => {
    scanSync: (opts: { cwd: string }) => Iterable<string>;
  };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);
const REPO_ROOT_PATH = bunRuntime.fileURLToPath(REPO_ROOT_URL);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

describe('media-framing pure framing helpers', () => {
  it('computes blur overscan large enough to keep full 3-sigma Web and iOS blur feathering outside clip', () => {
    expect(resolveAmbientOverscan(0)).toBe(24);
    expect(resolveAmbientOverscan(-12)).toBe(24);
    expect(resolveAmbientOverscan(Number.NaN)).toBe(24);
    expect(resolveAmbientOverscan(Number.POSITIVE_INFINITY)).toBe(24);
    expect(resolveAmbientOverscan(8)).toBe(24);
    expect(resolveAmbientOverscan(8.1)).toBe(25);
    expect(resolveAmbientOverscan(14)).toBe(42);
    expect(resolveAmbientOverscan(16)).toBe(48);
    expect(resolveAmbientOverscan(24)).toBe(72);
  });

  it('chooses slight cover only for closely matched studio cards and keeps contain when ratio diverges or inputs are invalid', () => {
    // 3:4 garment (900x1200) in taller portrait stage (365x520, ratio diff 1.068 <= 1.12)
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 900,
        mediaHeight: 1200,
        containerWidth: 365,
        containerHeight: 520,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('cover');

    // Exact horizontal cover boundary (1.12 -> cover, 1.121 -> contain)
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 1120,
        mediaHeight: 1000,
        containerWidth: 1000,
        containerHeight: 1000,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('cover');
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 1121,
        mediaHeight: 1000,
        containerWidth: 1000,
        containerHeight: 1000,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('contain');

    // Exact symmetric cover boundary (1.05 -> cover, 1.051 when container wider than media -> contain)
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 1000,
        mediaHeight: 1000,
        containerWidth: 1050,
        containerHeight: 1000,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('cover');
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 1000,
        mediaHeight: 1000,
        containerWidth: 1051,
        containerHeight: 1000,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('contain');

    // Custom maxHorizontalCoverRatio < 1.05 caps symmetric limit as well
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 1000,
        mediaHeight: 1000,
        containerWidth: 1040,
        containerHeight: 1000,
        allowSlightHorizontalCover: true,
        maxHorizontalCoverRatio: 1.02,
      }),
    ).toBe('contain');
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 1000,
        mediaHeight: 1000,
        containerWidth: 1020,
        containerHeight: 1000,
        allowSlightHorizontalCover: true,
        maxHorizontalCoverRatio: 1.02,
      }),
    ).toBe('cover');

    // 3:4 studio asset in nearly matching H5 stage (454x593) or 3:4 thumbnail (76x100)
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 900,
        mediaHeight: 1200,
        containerWidth: 454,
        containerHeight: 593,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('cover');
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 900,
        mediaHeight: 1200,
        containerWidth: 76,
        containerHeight: 100,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('cover');

    // 3:4 garment in substantially wider box (1:1 square, 1.33 > 1.05) stays uncropped contain
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 900,
        mediaHeight: 1200,
        containerWidth: 300,
        containerHeight: 300,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('contain');

    // 1:1 sunglasses in 3:4 portrait stage (ratio diff 1.33 > 1.12) stays contain so temples are never cropped
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 512,
        mediaHeight: 512,
        containerWidth: 360,
        containerHeight: 480,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('contain');

    // Multi-panel sheets and remake slots keep strict contain when allowSlightHorizontalCover is false
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 900,
        mediaHeight: 1200,
        containerWidth: 76,
        containerHeight: 100,
        allowSlightHorizontalCover: false,
      }),
    ).toBe('contain');

    // Invalid / missing dimensions fail safely to contain
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 0,
        mediaHeight: 1200,
        containerWidth: 360,
        containerHeight: 480,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('contain');
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: Number.NaN,
        mediaHeight: 1200,
        containerWidth: 360,
        containerHeight: 480,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('contain');
    expect(
      resolveAmbientContainForegroundFit({
        mediaWidth: 900,
        mediaHeight: -10,
        containerWidth: 360,
        containerHeight: 480,
        allowSlightHorizontalCover: true,
      }),
    ).toBe('contain');
  });

  it('fills fullscreen portrait modals with cover for portrait/square media and contain for landscape media', () => {
    expect(resolveFullscreenMediaFit({})).toBe('cover');
    expect(
      resolveFullscreenMediaFit({
        mediaWidth: 0,
        mediaHeight: 1080,
        containerWidth: 390,
        containerHeight: 844,
      }),
    ).toBe('cover');
    expect(
      resolveFullscreenMediaFit({
        mediaWidth: 1050,
        mediaHeight: 1000,
        containerWidth: 390,
        containerHeight: 844,
      }),
    ).toBe('cover');
    expect(
      resolveFullscreenMediaFit({
        mediaWidth: 1051,
        mediaHeight: 1000,
        containerWidth: 390,
        containerHeight: 844,
      }),
    ).toBe('contain');
    // Omitted container dimensions default to portrait container (0.5)
    expect(
      resolveFullscreenMediaFit({
        mediaWidth: 1920,
        mediaHeight: 1080,
      }),
    ).toBe('contain');
    // Landscape/square container (>= 0.95) uses cover even for landscape media
    expect(
      resolveFullscreenMediaFit({
        mediaWidth: 1920,
        mediaHeight: 1080,
        containerWidth: 950,
        containerHeight: 1000,
      }),
    ).toBe('cover');
    expect(
      resolveFullscreenMediaFit({
        mediaWidth: 1920,
        mediaHeight: 1080,
        containerWidth: 1280,
        containerHeight: 720,
      }),
    ).toBe('cover');
  });

  it('clamps adaptive preview ratios and fits box dimensions cleanly inside modal bounds', () => {
    expect(resolveAdaptiveMediaAspectRatio({ mediaWidth: 1920, mediaHeight: 1080 })).toBeCloseTo(
      16 / 9,
      3,
    );
    expect(resolveAdaptiveMediaAspectRatio({ mediaWidth: 1080, mediaHeight: 1440 })).toBeCloseTo(
      0.75,
      3,
    );
    expect(resolveAdaptiveMediaAspectRatio({ mediaWidth: 400, mediaHeight: 2000 })).toBeCloseTo(
      0.5625,
      4,
    );
    expect(resolveAdaptiveMediaAspectRatio({ mediaWidth: 3000, mediaHeight: 1000 })).toBeCloseTo(
      1.9,
      3,
    );
    // Inverted min/max bounds and invalid media dimensions fall back cleanly
    expect(
      resolveAdaptiveMediaAspectRatio({
        mediaWidth: Number.NaN,
        mediaHeight: 0,
        fallbackRatio: 1,
        minRatio: 1.5,
        maxRatio: 0.75,
      }),
    ).toBeCloseTo(1, 4);

    // 16:9 turnaround sheet in 358px wide modal (maxHeight 460) -> full width 358x201
    expect(
      resolvePreviewBoxDimensions({ availableWidth: 358, maxHeight: 460, aspectRatio: 16 / 9 }),
    ).toEqual({ width: 358, height: 201 });

    // 3:4 portrait in 358px wide modal (maxHeight 480) -> full width 358x477
    expect(
      resolvePreviewBoxDimensions({ availableWidth: 358, maxHeight: 480, aspectRatio: 3 / 4 }),
    ).toEqual({ width: 358, height: 477 });

    // 9:16 video in 358px wide modal (maxHeight 460) -> centered 258x460 without black pillarboxes
    expect(
      resolvePreviewBoxDimensions({ availableWidth: 358, maxHeight: 460, aspectRatio: 9 / 16 }),
    ).toEqual({ width: 258, height: 460 });

    // Fractional bounds never round up above container bounds and invalid inputs return null
    expect(
      resolvePreviewBoxDimensions({ availableWidth: 358.9, maxHeight: 460.9, aspectRatio: 16 / 9 }),
    ).toEqual({ width: 358, height: 201 });
    expect(
      resolvePreviewBoxDimensions({ availableWidth: 0.4, maxHeight: 0.4, aspectRatio: 1 }),
    ).toEqual({ width: 1, height: 1 });
    expect(
      resolvePreviewBoxDimensions({ availableWidth: 0, maxHeight: 460, aspectRatio: 3 / 4 }),
    ).toBeNull();
    expect(
      resolvePreviewBoxDimensions({ availableWidth: 358, maxHeight: -10, aspectRatio: 3 / 4 }),
    ).toBeNull();
    expect(
      resolvePreviewBoxDimensions({
        availableWidth: 358,
        maxHeight: 460,
        aspectRatio: Number.POSITIVE_INFINITY,
      }),
    ).toBeNull();
  });

  it('excludes full-height vertical body_type portraits from contain slots so 1:1 studio figures fill cleanly', () => {
    expect(isGarmentOrDiagramStylingSlot('body_type')).toBe(false);
    expect(isGarmentOrDiagramStylingSlot('costume')).toBe(true);
    expect(isGarmentOrDiagramStylingSlot('accessory')).toBe(true);
    expect(isGarmentOrDiagramStylingSlot('pose')).toBe(true);
    expect(isGarmentOrDiagramStylingSlot('furniture')).toBe(true);
  });
});

describe('no-letterbox preview contract across App and H5', () => {
  it('routes styling, identity, work, home, remake, and slot previews through AmbientMediaImage', async () => {
    const ambientConsumers = [
      'src/components/identity/StylingWorkbench.tsx',
      'src/components/ui/MediaSlotPreview.tsx',
      'src/components/ui/WorkPreviewModal.tsx',
      'src/components/ui/VideoCardPreview.tsx',
      'app/remake.tsx',
      'app/identities.tsx',
      'app/works.tsx',
      'app/index.tsx',
      'app/identity-studio.tsx',
    ];
    for (const relPath of ambientConsumers) {
      const src = await readRepoText(relPath);
      expect(src).toContain('AmbientMediaImage');
    }

    const templateModalSrc = await readRepoText('src/components/ui/TemplateVideoPreviewModal.tsx');
    expect(templateModalSrc).toContain('resolveFullscreenMediaFit');
    expect(templateModalSrc).toContain('styles.ambientBackdrop');
    expect(templateModalSrc).toContain("videoFit === 'contain'");
    expect(templateModalSrc).toContain('useVideoNaturalSize');

    const slotSrc = await readRepoText('src/components/ui/MediaSlotPreview.tsx');
    expect(slotSrc).toContain('fit="ambient-contain"');
    expect(slotSrc).toContain("overflow: 'hidden'");
  });

  it('uses FULL_BLEED_VIDEO_STYLE and playsInline on every VideoView for Web H5 compatibility', async () => {
    const videoFiles = [
      'src/components/ui/TaskVideoPlayer.tsx',
      'src/components/ui/TemplateVideoPreviewModal.tsx',
      'src/components/ui/VideoCardPreview.tsx',
      'src/components/ui/ReferenceTemplateCarousel.tsx',
    ];
    for (const relPath of videoFiles) {
      const src = await readRepoText(relPath);
      expect(src).toContain('FULL_BLEED_VIDEO_STYLE');
      expect(src).toContain('playsInline');
      expect(src).not.toMatch(/<VideoView[\s\S]{0,220}style=\{StyleSheet\.absoluteFill\}/);
    }
  });

  it('prevents bare or conditional Image contentFit="contain" outside ambient-backed components', async () => {
    const files = [
      ...Array.from(new bunRuntime.Glob('app/**/*.tsx').scanSync({ cwd: REPO_ROOT_PATH })),
      ...Array.from(new bunRuntime.Glob('src/components/**/*.tsx').scanSync({ cwd: REPO_ROOT_PATH })),
    ].sort();

    const allowedImageContainOwners = new Set(['src/components/ui/AmbientMediaImage.tsx']);

    for (const relPath of files) {
      if (allowedImageContainOwners.has(relPath)) continue;
      const src = await readRepoText(relPath);
      // No <Image ... contentFit="contain" /> or <Image ... contentFit={... 'contain' ...} />
      expect(src).not.toMatch(/<Image\b[^>]*contentFit=(?:"contain"|\{[^}]*'contain'[^}]*\})/);
    }
  });
});
