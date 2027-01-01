import { describe, expect, it } from 'bun:test';

import {
  VIDEO_VIEWER_A11Y_STEP_SECONDS,
  VIDEO_VIEWER_DEFAULT_ASPECT_RATIO,
  VIDEO_VIEWER_SCRUB_SEEK_THROTTLE_MS,
  formatVideoPlaybackTime,
  resolveScrubTimeFromPosition,
  resolveVideoDurationSeconds,
  resolveVideoProgressRatio,
  resolveVideoStageAspectRatio,
  shouldThrottleScrubSeek,
  stepVideoPlaybackTime,
} from '../video-viewer';
import {
  WORK_VIDEO_DEFAULT_RATE,
  WORK_VIDEO_HOLD_RATE,
  WORK_VIDEO_PLAYBACK_RATES,
  applyVideoPlaybackIntent,
  resolveWorkVideoHold,
} from '../work-video-controls';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

describe('video-viewer domain helpers', () => {
  it('formats playback durations safely under and over one hour', () => {
    expect(formatVideoPlaybackTime(0)).toBe('0:00');
    expect(formatVideoPlaybackTime(-5)).toBe('0:00');
    expect(formatVideoPlaybackTime(Number.NaN)).toBe('0:00');
    expect(formatVideoPlaybackTime(Number.POSITIVE_INFINITY)).toBe('0:00');
    expect(formatVideoPlaybackTime(4.9)).toBe('0:04');
    expect(formatVideoPlaybackTime(59.9)).toBe('0:59');
    expect(formatVideoPlaybackTime(65)).toBe('1:05');
    expect(formatVideoPlaybackTime(3599)).toBe('59:59');
    expect(formatVideoPlaybackTime(3600)).toBe('1:00:00');
    expect(formatVideoPlaybackTime(3665)).toBe('1:01:05');
  });

  it('resolves video duration preferring positive player duration over fallback', () => {
    expect(resolveVideoDurationSeconds(12.4, 10)).toBe(12.4);
    expect(resolveVideoDurationSeconds(0, 10)).toBe(10);
    expect(resolveVideoDurationSeconds(Number.NaN, 15)).toBe(15);
    expect(resolveVideoDurationSeconds(null, undefined)).toBe(0);
    expect(resolveVideoDurationSeconds(-3, -1)).toBe(0);
  });

  it('computes normalized progress ratio within [0, 1]', () => {
    expect(resolveVideoProgressRatio(0, 10)).toBe(0);
    expect(resolveVideoProgressRatio(3, 12)).toBeCloseTo(0.25, 6);
    expect(resolveVideoProgressRatio(18, 12)).toBe(1);
    expect(resolveVideoProgressRatio(-2, 12)).toBe(0);
    expect(resolveVideoProgressRatio(Number.NaN, 12)).toBe(0);
    expect(resolveVideoProgressRatio(5, 0)).toBe(0);
    expect(resolveVideoProgressRatio(5, Number.NaN)).toBe(0);
  });

  it('maps scrubber x coordinates to clamped playback seconds', () => {
    expect(
      resolveScrubTimeFromPosition({ x: 80, trackWidth: 160, duration: 12 }),
    ).toBeCloseTo(6, 6);
    expect(
      resolveScrubTimeFromPosition({ x: -20, trackWidth: 160, duration: 12 }),
    ).toBe(0);
    expect(
      resolveScrubTimeFromPosition({ x: 240, trackWidth: 160, duration: 12 }),
    ).toBe(12);
    expect(
      resolveScrubTimeFromPosition({ x: Number.NaN, trackWidth: 160, duration: 12 }),
    ).toBe(0);
    expect(
      resolveScrubTimeFromPosition({ x: 80, trackWidth: 0, duration: 12 }),
    ).toBe(0);
    expect(
      resolveScrubTimeFromPosition({ x: 80, trackWidth: 160, duration: 0 }),
    ).toBe(0);
  });

  it('steps playback time cleanly inside [0, duration]', () => {
    expect(
      stepVideoPlaybackTime({
        currentTime: 4,
        duration: 12,
        deltaSeconds: VIDEO_VIEWER_A11Y_STEP_SECONDS,
      }),
    ).toBe(9);
    expect(
      stepVideoPlaybackTime({
        currentTime: 10,
        duration: 12,
        deltaSeconds: VIDEO_VIEWER_A11Y_STEP_SECONDS,
      }),
    ).toBe(12);
    expect(
      stepVideoPlaybackTime({
        currentTime: 2,
        duration: 12,
        deltaSeconds: -VIDEO_VIEWER_A11Y_STEP_SECONDS,
      }),
    ).toBe(0);
    expect(
      stepVideoPlaybackTime({
        currentTime: Number.NaN,
        duration: 12,
        deltaSeconds: 3,
      }),
    ).toBe(3);
    expect(
      stepVideoPlaybackTime({
        currentTime: 3,
        duration: 0,
        deltaSeconds: 5,
      }),
    ).toBe(0);
  });

  it('throttles scrubber seeks within the configured interval', () => {
    expect(shouldThrottleScrubSeek(1000, 1040)).toBe(true);
    expect(
      shouldThrottleScrubSeek(1000, 1000 + VIDEO_VIEWER_SCRUB_SEEK_THROTTLE_MS),
    ).toBe(false);
    expect(shouldThrottleScrubSeek(1000, 1020, 10)).toBe(false);
    expect(shouldThrottleScrubSeek(Number.NaN, 1020)).toBe(false);
  });

  it('resolves video stage aspect ratio with measured > fallback > 9/16 priority', () => {
    expect(
      resolveVideoStageAspectRatio({
        measuredVideoRatio: 16 / 9,
        fallbackRatio: 3 / 4,
      }),
    ).toBeCloseTo(16 / 9, 6);
    expect(
      resolveVideoStageAspectRatio({
        measuredVideoRatio: null,
        fallbackRatio: 3 / 4,
      }),
    ).toBeCloseTo(3 / 4, 6);
    expect(
      resolveVideoStageAspectRatio({
        measuredVideoRatio: Number.NaN,
        fallbackRatio: -1,
      }),
    ).toBeCloseTo(VIDEO_VIEWER_DEFAULT_ASPECT_RATIO, 6);
  });
});

describe('FullscreenVideoViewer Apple Photos contract', () => {
  it('enforces Apple Photos floating video chrome, accessibility, and gesture hygiene', async () => {
    const [viewerSrc, playerSrc, modalSrc, a11yPrefsSrc] = await Promise.all([
      readRepoText('src/components/ui/FullscreenVideoViewer.tsx'),
      readRepoText('src/components/ui/TaskVideoPlayer.tsx'),
      readRepoText('src/components/ui/WorkPreviewModal.tsx'),
      readRepoText('src/components/ui/useAccessibilityPrefs.ts'),
    ]);

    expect(viewerSrc).not.toContain('·');
    expect(viewerSrc).toContain('disableReanimated: true');
    expect(viewerSrc).toContain('useAccessibilityPrefs');
    expect(a11yPrefsSrc).toContain('AccessibilityInfo.isReduceMotionEnabled');
    expect(a11yPrefsSrc).toContain('AccessibilityInfo.isReduceTransparencyEnabled');
    expect(viewerSrc).toContain('<GlassSurface');
    expect(viewerSrc).toContain('allowLiquidGlass={false}');
    expect(viewerSrc).toContain('useThemeAccent');
    expect(viewerSrc).toContain('TOUCH_TARGET_MIN');
    expect(viewerSrc).toContain('registerModalToastHost');
    expect(viewerSrc).toContain('<ToastHost inModal');
    expect(viewerSrc).toContain('ChevronLeft');
    expect(viewerSrc).toContain('MoreHorizontal');
    expect(viewerSrc).toContain('nativeControls={false}');
    expect(viewerSrc).toContain('showAmbientBackdrop={false}');
    expect(viewerSrc).toContain('suspended={playbackSuspended}');
    expect(viewerSrc).toContain('accessibilityRole="adjustable"');
    expect(viewerSrc).toContain('playIconOffset');
    expect(viewerSrc).toContain('key={stageKey}');

    expect(playerSrc).toContain('nativeControls = true');
    expect(playerSrc).toContain('pointerEvents="none"');
    expect(playerSrc).toContain('FULL_BLEED_VIDEO_STYLE');
    expect(playerSrc).toContain('playsInline');
    expect(playerSrc).toContain('onPlaybackSnapshot');
    expect(playerSrc).toContain('onControlsReady');

    expect(modalSrc).toContain('<FullscreenVideoViewer');
    expect(modalSrc).toContain('mediaKey={task?.task_id}');
    expect(modalSrc).toContain('centerActions={videoCenterActions}');
    expect(modalSrc).toMatch(/const videoCenterActions = availableCaptionKey\s*\? baseCenterActions\s*:\s*\[\.\.\.baseCenterActions, \.\.\.videoUpscaleActions\]/);
    expect(modalSrc).toContain('workCaption={availableCaptionKey ? (');
    expect(modalSrc).toContain('suspended={confirmingDelete || reportingWork || writingCaption}');
    expect(modalSrc).toContain('presentation="modal"');
    expect(modalSrc).toContain('presentation="overlay"');
    expect(modalSrc).toContain('resolveCachedVideoPosterSync');
    expect(modalSrc).toContain('acquireThumbnailExtractionPause');
    expect(modalSrc).toContain('acquireWorkCachePlaybackYield');
    expect(modalSrc).toContain('galleryItems={videoGalleryItems.length > 1 ? videoGalleryItems : undefined}');
    expect(modalSrc).not.toContain('previewMediaBox');
    expect(modalSrc).not.toMatch(/<Modal[\s>]/);

    expect(viewerSrc).toContain('resolveVideoViewerStageKey');
    expect(viewerSrc).toContain('shouldPrebufferAdjacentVideoSlide');
    expect(viewerSrc).toContain('pagerXAnim');
    expect(playerSrc).toContain('claimPrebufferedWorkVideo');
    expect(playerSrc).toContain('resolveTaskVideoBufferOptions');
  });
});

describe('work video hold controls', () => {
  it('uses the outer edges for temporary acceleration and keeps an unambiguous middle', () => {
    expect(resolveWorkVideoHold(0, 400)).toBe('speed');
    expect(resolveWorkVideoHold(95, 400)).toBe('speed');
    expect(resolveWorkVideoHold(96, 400)).toBe('more');
    expect(resolveWorkVideoHold(200, 400)).toBe('more');
    expect(resolveWorkVideoHold(304, 400)).toBe('more');
    expect(resolveWorkVideoHold(305, 400)).toBe('speed');
    expect(resolveWorkVideoHold(400, 400)).toBe('speed');
  });

  it('ignores off-stage and unmeasured presses', () => {
    expect(resolveWorkVideoHold(-1, 400)).toBeNull();
    expect(resolveWorkVideoHold(401, 400)).toBeNull();
    expect(resolveWorkVideoHold(0, 0)).toBeNull();
    expect(resolveWorkVideoHold(0, NaN)).toBeNull();
    expect(resolveWorkVideoHold(Infinity, 400)).toBeNull();
  });

  it('includes the normal and temporary speed in the fixed-rate selection', () => {
    expect(WORK_VIDEO_DEFAULT_RATE).toBe(1);
    expect(WORK_VIDEO_HOLD_RATE).toBe(2);
    expect(WORK_VIDEO_PLAYBACK_RATES).toEqual([0.5, 1, 1.25, 1.5, 2]);
  });
});

function simulatedIosRateTarget(playing = false) {
  let currentRate = 1;
  const calls: string[] = [];
  return {
    calls,
    playing,
    get playbackRate() {
      return currentRate;
    },
    set playbackRate(rate) {
      calls.push(`rate:${rate}`);
      currentRate = rate;
      this.playing = rate !== 0;
    },
    play() {
      calls.push('play');
      this.playing = true;
    },
    pause() {
      calls.push('pause');
      this.playing = false;
    },
  };
}

describe('work video playback rates on iOS', () => {
  it('defers choosing or resetting a rate while paused or suspended until intentional playback', () => {
    const player = simulatedIosRateTarget();
    applyVideoPlaybackIntent(player, 1.5, 'preserve', false);
    applyVideoPlaybackIntent(player, 1.5, 'preserve');
    expect(player.playing).toBe(false);
    expect(player.calls).toEqual([]);

    applyVideoPlaybackIntent(player, 1.5, 'play');
    expect(player.calls).toEqual(['rate:1.5', 'play']);
    expect(player.playing).toBe(true);

    applyVideoPlaybackIntent(player, 1, 'preserve', false);
    expect(player.calls).toEqual(['rate:1.5', 'play']);
    player.pause();
    applyVideoPlaybackIntent(player, 1, 'preserve');
    expect(player.calls).toEqual(['rate:1.5', 'play', 'pause']);
    expect(player.playing).toBe(false);
    applyVideoPlaybackIntent(player, 1, 'play');
    expect(player.calls.slice(-2)).toEqual(['rate:1', 'play']);
  });

  it('releases a boost from paused video without writing another nonzero rate', () => {
    const player = simulatedIosRateTarget();
    applyVideoPlaybackIntent(player, WORK_VIDEO_HOLD_RATE, 'play');
    applyVideoPlaybackIntent(player, 1.25, 'pause');
    expect(player.calls).toEqual(['rate:2', 'play', 'pause']);
    expect(player.playing).toBe(false);

    applyVideoPlaybackIntent(player, 1.25, 'play');
    expect(player.calls.slice(-2)).toEqual(['rate:1.25', 'play']);
  });

  it('restores the selected rate when releasing a boost during playback', () => {
    const player = simulatedIosRateTarget(true);
    applyVideoPlaybackIntent(player, WORK_VIDEO_HOLD_RATE, 'play');
    applyVideoPlaybackIntent(player, 1.25, 'preserve');
    expect(player.calls).toEqual(['rate:2', 'play', 'rate:1.25']);
    expect(player.playing).toBe(true);
  });
});
