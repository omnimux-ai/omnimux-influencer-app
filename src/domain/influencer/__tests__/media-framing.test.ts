import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import {
  INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE,
  isRemoteMediaSource,
  resolveAdaptiveMediaAspectRatio,
  resolveAdjacentTemplateIndex,
  resolveAmbientContainForegroundFit,
  resolveAmbientMediaLoadingState,
  resolveAmbientOverscan,
  resolveFullscreenMediaFit,
  resolvePreviewBoxDimensions,
  resolveReconciledActiveTemplateIndex,
  resolveTemplateModalPlaybackState,
  resolveTemplatePreviewFeed,
  resolveVerticalPagerIndex,
  resolveVideoTrackDimensions,
  resolveWorkPreviewMeasuredRatio,
  shouldMeasureAmbientImageDimensions,
  shouldShowTemplateSharpCover,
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

  it('includes full-height white-clay body_type diagrams in contain slots so head and feet never clip on short viewports', () => {
    expect(isGarmentOrDiagramStylingSlot('body_type')).toBe(true);
    expect(isGarmentOrDiagramStylingSlot('costume')).toBe(true);
    expect(isGarmentOrDiagramStylingSlot('accessory')).toBe(true);
    expect(isGarmentOrDiagramStylingSlot('pose')).toBe(true);
    expect(isGarmentOrDiagramStylingSlot('furniture')).toBe(true);
  });

  it('extracts native video dimensions from active videoTrack or falls back to valid availableVideoTracks', () => {
    expect(resolveVideoTrackDimensions(null)).toBeNull();
    expect(
      resolveVideoTrackDimensions({
        videoTrack: { size: { width: 1080, height: 1920 } },
        availableVideoTracks: [{ size: { width: 640, height: 360 } }],
      }),
    ).toEqual({ width: 1080, height: 1920 });
    // Falls back to availableVideoTracks when videoTrack is null or reports 0x0 before decode
    expect(
      resolveVideoTrackDimensions({
        videoTrack: null,
        availableVideoTracks: [{ size: { width: 1920, height: 1080 } }],
      }),
    ).toEqual({ width: 1920, height: 1080 });
    expect(
      resolveVideoTrackDimensions({
        videoTrack: { size: { width: 0, height: 0 } },
        availableVideoTracks: [
          { size: { width: Number.NaN, height: 720 } },
          { size: { width: 1280, height: 720 } },
        ],
      }),
    ).toEqual({ width: 1280, height: 720 });
    expect(
      resolveVideoTrackDimensions({
        videoTrack: { size: { width: 0, height: 0 } },
        availableVideoTracks: [],
      }),
    ).toBeNull();
  });

  it('reuses cached poster ratios for video previews before video metadata loads without leaking default fallback ratios', () => {
    const cache = new Map<string | number, number>([
      ['https://cdn.example/poster-16x9.jpg', 16 / 9],
      ['https://cdn.example/video-9x16.mp4', 9 / 16],
      [999, 3 / 4], // fallback placeholder asset
    ]);
    const getRatio = (source: string | number | null | undefined) =>
      source != null ? (cache.get(source) ?? null) : null;

    // Video with measured poster but unmeasured video -> reuses poster ratio (no jump)
    expect(
      resolveWorkPreviewMeasuredRatio({
        playableVideoUri: 'https://cdn.example/unmeasured.mp4',
        posterSource: 'https://cdn.example/poster-16x9.jpg',
        activeImageSource: 'https://cdn.example/poster-16x9.jpg',
        getRatio,
      }),
    ).toBeCloseTo(16 / 9, 4);

    // Video with measured video -> video ratio takes precedence over poster
    expect(
      resolveWorkPreviewMeasuredRatio({
        playableVideoUri: 'https://cdn.example/video-9x16.mp4',
        posterSource: 'https://cdn.example/poster-16x9.jpg',
        activeImageSource: 'https://cdn.example/poster-16x9.jpg',
        getRatio,
      }),
    ).toBeCloseTo(9 / 16, 4);

    // Video-only task without poster -> returns null instead of fallback placeholder's cached 3:4
    expect(
      resolveWorkPreviewMeasuredRatio({
        playableVideoUri: 'https://cdn.example/unmeasured.mp4',
        posterSource: null,
        activeImageSource: 999,
        getRatio,
      }),
    ).toBeNull();

    // Non-video image/360 preview -> reads activeImageSource ratio
    expect(
      resolveWorkPreviewMeasuredRatio({
        playableVideoUri: null,
        posterSource: null,
        activeImageSource: 999,
        getRatio,
      }),
    ).toBeCloseTo(3 / 4, 4);
  });

  it('resets template modal playback state on close/switch so reopening the same template plays unmuted and unpaused', () => {
    // 1. User opens template A -> plays unmuted and unpaused
    expect(
      resolveTemplateModalPlaybackState({
        currentId: 'tmpl-a',
        prevId: null,
        state: INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE,
      }),
    ).toEqual({ muted: false, paused: false, shouldResetState: false });

    // 2. While open, user toggles mute/pause -> respected for active template
    expect(
      resolveTemplateModalPlaybackState({
        currentId: 'tmpl-a',
        prevId: 'tmpl-a',
        state: { id: 'tmpl-a', muted: true, paused: false },
      }),
    ).toEqual({ muted: true, paused: false, shouldResetState: false });

    // 3. During close before template clears -> immediately muted & paused to stop audio
    const closedState = { id: 'tmpl-a', muted: true, paused: true };
    expect(
      resolveTemplateModalPlaybackState({
        currentId: 'tmpl-a',
        prevId: 'tmpl-a',
        state: closedState,
      }),
    ).toEqual({ muted: true, paused: true, shouldResetState: false });

    // 4. Parent sets template=null -> signals reset of persisted playbackState
    expect(
      resolveTemplateModalPlaybackState({
        currentId: null,
        prevId: 'tmpl-a',
        state: closedState,
      }),
    ).toEqual({ muted: false, paused: false, shouldResetState: true });

    // 5. Reopening the exact same template A -> starts unmuted and unpaused
    expect(
      resolveTemplateModalPlaybackState({
        currentId: 'tmpl-a',
        prevId: null,
        state: INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE,
      }),
    ).toEqual({ muted: false, paused: false, shouldResetState: false });

    // 6. Direct switch from A (muted/paused) to B -> clears persisted state immediately
    expect(
      resolveTemplateModalPlaybackState({
        currentId: 'tmpl-b',
        prevId: 'tmpl-a',
        state: closedState,
      }),
    ).toEqual({ muted: false, paused: false, shouldResetState: true });
  });

  it('builds deduplicated vertical preview feed with accurate initialIndex and safe single-item fallback', () => {
    const a = { id: 'tpl-a', title: 'A' };
    const b = { id: 'tpl-b', title: 'B' };
    const c = { id: 'tpl-c', title: 'C' };
    const d = { id: 'tpl-d', title: 'D' };

    expect(resolveTemplatePreviewFeed({ template: null, templates: [a, b] })).toEqual({
      items: [],
      initialIndex: 0,
    });
    expect(resolveTemplatePreviewFeed({ template: a })).toEqual({
      items: [a],
      initialIndex: 0,
    });
    expect(resolveTemplatePreviewFeed({ template: a, templates: [] })).toEqual({
      items: [a],
      initialIndex: 0,
    });
    expect(resolveTemplatePreviewFeed({ template: d, templates: [a, b, c] })).toEqual({
      items: [d],
      initialIndex: 0,
    });

    // Deduplicates while preserving first-seen order and landing on first, middle, or last item.
    expect(resolveTemplatePreviewFeed({ template: a, templates: [a, b, c] })).toEqual({
      items: [a, b, c],
      initialIndex: 0,
    });
    expect(resolveTemplatePreviewFeed({ template: b, templates: [a, b, b, c, a] })).toEqual({
      items: [a, b, c],
      initialIndex: 1,
    });
    expect(resolveTemplatePreviewFeed({ template: c, templates: [a, b, c] })).toEqual({
      items: [a, b, c],
      initialIndex: 2,
    });
  });

  it('resolves vertical pager index, linear step bounds, and feed-refresh reconciliation cleanly', () => {
    expect(resolveVerticalPagerIndex({ offsetY: -40, pageHeight: 800, itemCount: 5 })).toBe(0);
    expect(resolveVerticalPagerIndex({ offsetY: 0, pageHeight: 800, itemCount: 5 })).toBe(0);
    expect(resolveVerticalPagerIndex({ offsetY: 390, pageHeight: 800, itemCount: 5 })).toBe(0);
    expect(resolveVerticalPagerIndex({ offsetY: 400, pageHeight: 800, itemCount: 5 })).toBe(1);
    expect(resolveVerticalPagerIndex({ offsetY: 1600, pageHeight: 800, itemCount: 5 })).toBe(2);
    expect(resolveVerticalPagerIndex({ offsetY: 9999, pageHeight: 800, itemCount: 5 })).toBe(4);
    expect(resolveVerticalPagerIndex({ offsetY: 800, pageHeight: 0, itemCount: 5 })).toBe(0);
    expect(resolveVerticalPagerIndex({ offsetY: 800, pageHeight: 800, itemCount: 1 })).toBe(0);
    expect(resolveVerticalPagerIndex({ offsetY: Number.NaN, pageHeight: 800, itemCount: 5 })).toBe(
      0,
    );

    expect(resolveAdjacentTemplateIndex({ currentIndex: 0, delta: -1, itemCount: 4 })).toBe(0);
    expect(resolveAdjacentTemplateIndex({ currentIndex: 0, delta: 1, itemCount: 4 })).toBe(1);
    expect(resolveAdjacentTemplateIndex({ currentIndex: 2, delta: -1, itemCount: 4 })).toBe(1);
    expect(resolveAdjacentTemplateIndex({ currentIndex: 3, delta: 1, itemCount: 4 })).toBe(3);
    expect(resolveAdjacentTemplateIndex({ currentIndex: 0, delta: 1, itemCount: 1 })).toBe(0);

    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(
      resolveReconciledActiveTemplateIndex({ items: list, activeId: 'b', fallbackIndex: 0 }),
    ).toBe(1);
    expect(
      resolveReconciledActiveTemplateIndex({ items: list, activeId: 'removed', fallbackIndex: 9 }),
    ).toBe(2);
    expect(
      resolveReconciledActiveTemplateIndex({ items: [], activeId: 'b', fallbackIndex: 1 }),
    ).toBe(0);
  });
});

describe('no-letterbox preview contract across App and H5', () => {
  it('routes styling, identity, work, home, remake, and slot previews through AmbientMediaImage', async () => {
    const ambientConsumers = [
      'src/components/identity/StylingWorkbench.tsx',
      'src/components/ui/MediaSlotPreview.tsx',
      'src/components/ui/VideoCardPreview.tsx',
      'app/remake.tsx',
      'app/identities.tsx',
      'app/works.tsx',
      'app/index.tsx',
    ];
    for (const relPath of ambientConsumers) {
      const src = await readModuleOrSplitSource(relPath);
      expect(src).toContain('AmbientMediaImage');
    }

    const templateModalSrc = await readRepoText('src/components/ui/TemplateVideoPreviewModal.tsx');
    expect(templateModalSrc).toContain('resolveFullscreenMediaFit');
    expect(templateModalSrc).toContain('styles.ambientBackdrop');
    expect(templateModalSrc).toContain('shouldShowTemplateSharpCover');
    expect(templateModalSrc).toContain('useVideoNaturalSize');
    expect(templateModalSrc).toContain('setRenderedVideoUrl(null)');
    expect(templateModalSrc).toContain('resolveTemplateModalPlaybackState');
    expect(templateModalSrc).toContain('setPlaybackState(INITIAL_TEMPLATE_MODAL_PLAYBACK_STATE)');
    expect(templateModalSrc).toContain('recyclingKey={`bg:${template.id}`}');
    expect(templateModalSrc).toContain('recyclingKey={`fg:${template.id}`}');
    expect(templateModalSrc).toContain('FullscreenVideoPrebuffer');

    const videoSizeHookSrc = await readRepoText('src/components/ui/useVideoNaturalSize.ts');
    expect(videoSizeHookSrc).toContain('resolveVideoTrackDimensions');
    expect(videoSizeHookSrc).toContain('readNativePlayerSize');

    const workModalSrc = await readRepoText('src/components/ui/WorkPreviewModal.tsx');
    expect(workModalSrc).toContain('FullscreenImageViewer');
    expect(workModalSrc).toContain('FullscreenVideoViewer');
    expect(workModalSrc).toContain('resolveWorkPreviewMeasuredRatio');

    const videoCardSrc = await readRepoText('src/components/ui/VideoCardPreview.tsx');
    expect(videoCardSrc).toContain('recyclingKey={effectiveCacheKey}');

    const slotSrc = await readRepoText('src/components/ui/MediaSlotPreview.tsx');
    expect(slotSrc).toContain('fit="ambient-contain"');
    expect(slotSrc).toContain("overflow: 'hidden'");
  });

  it('wires vertical fullscreen FlatList paging in TemplateVideoPreviewModal and filteredTemplates on Home', async () => {
    const [templateModalSrc, homeSrc] = await Promise.all([
      readRepoText('src/components/ui/TemplateVideoPreviewModal.tsx'),
      readRepoText('app/index.tsx'),
    ]);

    expect(templateModalSrc).toContain('FlatList');
    expect(templateModalSrc).toContain('pagingEnabled');
    expect(templateModalSrc).toContain('getItemLayout');
    expect(templateModalSrc).toContain('initialScrollIndex');
    expect(templateModalSrc).toContain('scrollsToTop={false}');
    expect(templateModalSrc).toContain('removeClippedSubviews={false}');
    expect(templateModalSrc).toContain('resolveTemplatePreviewFeed');
    expect(templateModalSrc).toContain('resolveVerticalPagerIndex');
    expect(templateModalSrc).toContain('resolveAdjacentTemplateIndex');
    expect(templateModalSrc).toContain('resolveReconciledActiveTemplateIndex');

    expect(homeSrc).toContain('templates={previewSessionTemplates ?? filteredTemplates}');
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

describe('AmbientMediaImage remote loading placeholder contracts', () => {
  it('classifies http(s) URL strings and uri objects as remote while rejecting local/empty sources', () => {
    expect(isRemoteMediaSource('https://cdn.omnimux.ai/work.webp')).toBe(true);
    expect(isRemoteMediaSource('http://localhost:8090/image.png')).toBe(true);
    expect(isRemoteMediaSource('  https://cdn.omnimux.ai/trimmed.png  ')).toBe(true);
    expect(isRemoteMediaSource({ uri: 'https://cdn.omnimux.ai/obj.webp' })).toBe(true);

    expect(isRemoteMediaSource(42)).toBe(false);
    expect(isRemoteMediaSource('file:///var/mobile/photo.jpg')).toBe(false);
    expect(isRemoteMediaSource('ph://asset-id')).toBe(false);
    expect(isRemoteMediaSource('data:image/png;base64,AAA')).toBe(false);
    expect(isRemoteMediaSource('blob:https://app.omnimux.ai/123')).toBe(false);
    expect(isRemoteMediaSource('')).toBe(false);
    expect(isRemoteMediaSource({ uri: 'file:///tmp/frame.jpg' })).toBe(false);
    expect(isRemoteMediaSource({ width: 720, height: 1280 })).toBe(false);
    expect(isRemoteMediaSource(null)).toBe(false);
    expect(isRemoteMediaSource(undefined)).toBe(false);
  });

  it('shows placeholder only for uncached cold remote covers and exits immediately on load or error', () => {
    expect(
      resolveAmbientMediaLoadingState({
        isRemote: true,
        loadingPlaceholder: 'shimmer',
        loadedInCache: false,
        settledStatus: 'idle',
      }),
    ).toEqual({ showPlaceholder: true, isLoading: true });

    expect(
      resolveAmbientMediaLoadingState({
        isRemote: true,
        loadingPlaceholder: 'shimmer',
        loadedInCache: false,
        settledStatus: 'loaded',
      }),
    ).toEqual({ showPlaceholder: false, isLoading: false });

    expect(
      resolveAmbientMediaLoadingState({
        isRemote: true,
        loadingPlaceholder: 'shimmer',
        loadedInCache: false,
        settledStatus: 'error',
      }),
    ).toEqual({ showPlaceholder: false, isLoading: false });

    expect(
      resolveAmbientMediaLoadingState({
        isRemote: true,
        loadingPlaceholder: 'shimmer',
        loadedInCache: true,
        settledStatus: 'idle',
      }),
    ).toEqual({ showPlaceholder: false, isLoading: false });

    expect(
      resolveAmbientMediaLoadingState({
        isRemote: false,
        loadingPlaceholder: 'shimmer',
        loadedInCache: false,
        settledStatus: 'idle',
      }),
    ).toEqual({ showPlaceholder: false, isLoading: false });

    expect(
      resolveAmbientMediaLoadingState({
        isRemote: true,
        loadingPlaceholder: 'none',
        loadedInCache: false,
        settledStatus: 'idle',
      }),
    ).toEqual({ showPlaceholder: false, isLoading: false });
  });

  it('keeps sharp cover visible for contain previews until first video frame and skips cover layout measuring', () => {
    expect(
      shouldShowTemplateSharpCover({
        shouldMountVideo: false,
        videoFirstFrameReady: false,
      }),
    ).toBe(true);
    expect(
      shouldShowTemplateSharpCover({
        shouldMountVideo: true,
        videoFirstFrameReady: false,
      }),
    ).toBe(true);
    expect(
      shouldShowTemplateSharpCover({
        shouldMountVideo: true,
        videoFirstFrameReady: true,
      }),
    ).toBe(false);

    expect(shouldMeasureAmbientImageDimensions('cover')).toBe(false);
    expect(shouldMeasureAmbientImageDimensions('ambient-contain')).toBe(true);
  });

  it('wires darkroom tokens, static loading placeholder, memory-disk caching, error exit, and double-spinner prevention', async () => {
    const ambientSrc = await readRepoText('src/components/ui/AmbientMediaImage.tsx');
    expect(ambientSrc).toContain('isRemoteMediaSource');
    expect(ambientSrc).toContain('resolveAmbientMediaLoadingState');
    expect(ambientSrc).toContain('shouldMeasureAmbientImageDimensions');
    expect(ambientSrc).toContain("cachePolicy = 'memory-disk'");
    expect(ambientSrc).toContain('COLORS.surfaceControl');
    expect(ambientSrc).toContain('COLORS.surfaceTile');
    expect(ambientSrc).not.toContain('Animated.loop');
    expect(ambientSrc).not.toContain('ActivityIndicator');
    expect(ambientSrc).toContain("status: 'loaded'");
    expect(ambientSrc).toContain("status: 'error'");

    const slotSrc = await readRepoText('src/components/ui/MediaSlotPreview.tsx');
    expect(slotSrc).toContain('loadingPlaceholder="none"');

    const homeSrc = await readRepoText('app/index.tsx');
    expect(homeSrc).toMatch(/opacity=\{0\.34\}\s+loadingPlaceholder="none"/);

    const worksSrc = await readRepoText('app/works.tsx');
    expect(worksSrc).toMatch(/opacity=\{0\.35\}\s+loadingPlaceholder="none"/);
  });

  it('guards video viewer 10Hz isolation, scrubber duration upgrade, carousel pause, and opaque headers', async () => {
    const [viewerSrc, playerSrc, scrubberSrc, carouselSrc, overlayHeaderSrc] = await Promise.all([
      readRepoText('src/components/ui/FullscreenVideoViewer.tsx'),
      readRepoText('src/components/ui/TaskVideoPlayer.tsx'),
      readRepoText('src/components/ui/VideoFrameScrubber.tsx'),
      readRepoText('src/components/ui/ReferenceTemplateCarousel.tsx'),
      readRepoText('src/components/ui/OverlayHeader.tsx'),
    ]);

    expect(viewerSrc).toContain('FullscreenVideoTimeControls');
    expect(viewerSrc).toContain('suppressTimeUpdates={!chromeVisible}');
    expect(playerSrc).toContain('suppressTimeUpdatesRef');

    expect(scrubberSrc).toContain('filmstripLoadStateRef');
    expect(scrubberSrc).toContain('releaseFilmstripFrames(frames)');
    expect(scrubberSrc).toContain('bufferOptions');
    expect(scrubberSrc).toContain('translateX');

    expect(carouselSrc).toContain('const hasVideoPreview = Boolean(remoteVideoUrl);');
    expect(carouselSrc).not.toContain('setInterval(');
    expect(carouselSrc).toContain('bufferOptions');

    expect(overlayHeaderSrc).toContain('OverlayHeaderCreditsPill');
    expect(overlayHeaderSrc).not.toContain('GlassSurface');
  });
});
