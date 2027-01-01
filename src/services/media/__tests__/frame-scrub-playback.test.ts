import { afterEach, beforeEach, describe, expect, it, jest } from 'bun:test';
import type { VideoPlayer } from 'expo-video';
import { createFrameScrubPlayback } from '../frame-scrub-playback';

function setup(ios = true, duration = 10) {
  const seeks: number[] = [];
  const times: number[] = [];
  const states: boolean[] = [];
  const native = {
    playing: false,
    status: 'readyToPlay',
    position: 0,
    pauses: 0,
    scrubbingModeOptions: { scrubbingModeEnabled: false },
    get currentTime() { return this.position; },
    // The iOS seeker keeps its chase target across mode changes and starts at zero.
    chaseTime: 0,
    set currentTime(time: number) {
      if (this.scrubbingModeOptions.scrubbingModeEnabled) {
        if (this.chaseTime === time) return;
        this.chaseTime = time;
      }
      seeks.push(time);
    },
    play() { this.playing = true; },
    pause() {
      this.playing = false;
      this.pauses++;
    },
  };
  // The decoder can lag behind seeks. Only a test that models playback advances position.
  const player = native as unknown as VideoPlayer;
  const playback = createFrameScrubPlayback(duration, ios, (t) => times.push(t), (p) => states.push(p));
  playback.attach(player);
  return { playback, player, native, seeks, times, states };
}

describe('frame scrub playback', () => {
  beforeEach(() => { jest.useFakeTimers({ now: 0 }); });
  afterEach(() => { jest.useRealTimers(); });

  it('initializes once per player, preserving a selection made while loading', () => {
    const { playback, seeks, times } = setup(true, 4);
    expect(playback.timeSec).toBe(0.6);
    playback.ready();
    playback.ready();
    expect(seeks).toEqual([0.6]);
    expect(times).toEqual([0.6]);
    const replacement = setup();
    playback.attach(replacement.player);
    playback.commit(3.9);
    playback.setDuration(3);
    playback.setDuration(NaN);
    expect(playback.durationSec).toBe(3);
    expect(replacement.seeks).toEqual([]);
    playback.ready();
    expect(replacement.seeks).toEqual([2.92]);
  });

  it('previews the start and a previous chase target after an intervening tap', () => {
    const { playback, seeks } = setup();
    playback.ready();
    playback.beginScrub();
    playback.preview(0);
    expect(seeks.at(-1)).toBe(0);
    playback.preview(3);
    jest.advanceTimersByTime(40);
    playback.commit(3);
    playback.commit(5);
    playback.beginScrub();
    playback.preview(3);
    expect(seeks.at(-1)).toBe(3);
    playback.commit();
  });

  it('coalesces iOS preview seeks independently of the readout and catches up during a hold', () => {
    const { playback, native, seeks, times } = setup();
    playback.ready();
    playback.beginScrub();
    playback.preview(2);
    expect(native.scrubbingModeOptions.scrubbingModeEnabled).toBe(true);
    playback.preview(2.3);
    playback.preview(2.416);
    expect(playback.timeSec).toBe(2.42);
    jest.advanceTimersByTime(33);
    expect(seeks).toEqual([1.2, 1.2, 2]);
    jest.advanceTimersByTime(1);
    expect(seeks).toEqual([1.2, 1.2, 2, 2.42]);
    expect(times).toEqual([1.2, 2]);
    jest.advanceTimersByTime(66);
    expect(times).toEqual([1.2, 2, 2.42]);
    playback.commit();
    expect(native.scrubbingModeOptions.scrubbingModeEnabled).toBe(false);
    expect(seeks).toEqual([1.2, 1.2, 2, 2.42, 2.42]);
  });

  it('freezes at release, ignoring lagging playback, pending seeks and late gesture events', () => {
    const { playback, native, seeks, times, states } = setup();
    playback.ready();
    playback.toggle();
    native.playing = false; // buffering
    playback.beginScrub();
    expect(native.pauses).toBe(1);
    playback.preview(5);
    playback.preview(6);
    playback.syncTime(0.1);
    playback.commit(7.75);
    playback.syncTime(0.2);
    playback.syncPlaying(true);
    playback.preview(8);
    expect(playback.captureTime()).toBe(7.75);
    jest.advanceTimersByTime(200);
    expect(seeks).toEqual([1.2, 1.2, 5, 7.75]);
    expect(times).toEqual([1.2, 5, 7.75]);
    expect(states.at(-1)).toBe(false);
  });

  it('captures the live playhead between ticks and steps from the frozen selection', () => {
    const { playback, native, seeks, times } = setup();
    playback.ready();
    playback.toggle();
    playback.syncTime(3);
    playback.syncTime(3.04);
    native.position = 3.057;
    expect(playback.captureTime()).toBe(3.06);
    expect(native.playing).toBe(false);
    playback.step(0.1);
    playback.step(0.1);
    jest.advanceTimersByTime(200);
    expect(times).toEqual([1.2, 3, 3.06, 3.16, 3.26]);
    expect(seeks).toEqual([1.2, 3.06, 3.16, 3.26]);
  });

  it('skips repeated previews at the same point while always seeking the first and last point', () => {
    const { playback, seeks } = setup();
    playback.ready();
    playback.beginScrub();
    playback.preview(1.2);
    playback.preview(1.7);
    playback.preview(1.201);
    jest.advanceTimersByTime(100);
    playback.preview(1.2);
    playback.commit();
    expect(seeks).toEqual([1.2, 1.2, 1.2]);
  });

  it('keeps the pause action while buffering and restores play after a system interruption', () => {
    const { playback, native, states } = setup();
    playback.ready();
    playback.toggle();
    native.status = 'loading';
    native.playing = false;
    playback.syncPlaying(false);
    expect(states).toEqual([true]);
    playback.toggle();
    expect(states.at(-1)).toBe(false);
    native.status = 'readyToPlay';
    playback.toggle();
    native.position = 3.42;
    native.playing = false;
    playback.syncPlaying(false);
    expect(states.at(-1)).toBe(false);
    expect(playback.timeSec).toBe(3.42);
    playback.toggle();
    expect(native.playing).toBe(true);
    playback.pause();
  });

  it('cancels pending UI work even when a mock clip never attached a player', () => {
    const times: number[] = [];
    const playback = createFrameScrubPlayback(5, true, (t) => times.push(t), () => {});
    playback.beginScrub();
    playback.preview(1);
    playback.preview(2);
    playback.attach(null);
    jest.advanceTimersByTime(200);
    expect(times).toEqual([1]);
  });

  it('uses the slower non-iOS cadence and detaches without firing either pending timer', () => {
    const { playback, native, seeks, times } = setup(false);
    playback.ready();
    playback.beginScrub();
    expect(native.scrubbingModeOptions.scrubbingModeEnabled).toBe(false);
    playback.preview(0);
    playback.preview(2);
    jest.advanceTimersByTime(69);
    expect(seeks).toEqual([1.2, 0]);
    jest.advanceTimersByTime(1);
    playback.preview(3);
    playback.attach(null);
    jest.advanceTimersByTime(100);
    expect(seeks).toEqual([1.2, 0, 2]);
    expect(times).toEqual([1.2, 0]);
    expect(playback.player).toBeNull();
  });
});
