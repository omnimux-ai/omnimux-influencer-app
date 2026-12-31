import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

type ListenerFn = (payload?: unknown) => void;

interface MockPlayer {
  uri: string;
  loop: boolean;
  muted: boolean;
  audioMixingMode?: string;
  timeUpdateEventInterval: number;
  bufferOptions?: unknown;
  status: string;
  paused: boolean;
  released: boolean;
  listeners: Map<string, Set<ListenerFn>>;
  emit: (event: string, payload?: unknown) => void;
}

let createdPlayers: MockPlayer[] = [];

void mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
}));

void mock.module('expo-video', () => ({
  createVideoPlayer(source: string | { uri: string }) {
    const uri = typeof source === 'string' ? source : source.uri;
    const listeners = new Map<string, Set<ListenerFn>>();
    const state: MockPlayer = {
      uri,
      loop: false,
      muted: false,
      timeUpdateEventInterval: 0,
      status: 'loading',
      paused: false,
      released: false,
      listeners,
      emit(event: string, payload?: unknown) {
        const set = listeners.get(event);
        if (!set) return;
        for (const fn of Array.from(set)) {
          fn(payload);
        }
      },
    };
    createdPlayers.push(state);
    return {
      get status() {
        return state.status;
      },
      get loop() {
        return state.loop;
      },
      set loop(val: boolean) {
        state.loop = val;
      },
      get muted() {
        return state.muted;
      },
      set muted(val: boolean) {
        state.muted = val;
      },
      get audioMixingMode() {
        return state.audioMixingMode;
      },
      set audioMixingMode(val: string | undefined) {
        state.audioMixingMode = val;
      },
      get timeUpdateEventInterval() {
        return state.timeUpdateEventInterval;
      },
      set timeUpdateEventInterval(val: number) {
        state.timeUpdateEventInterval = val;
      },
      get bufferOptions() {
        return state.bufferOptions;
      },
      set bufferOptions(val: unknown) {
        state.bufferOptions = val;
      },
      pause() {
        state.paused = true;
      },
      release() {
        state.released = true;
      },
      addListener(event: string, fn: ListenerFn) {
        let set = listeners.get(event);
        if (!set) {
          set = new Set();
          listeners.set(event, set);
        }
        set.add(fn);
        return {
          remove() {
            set?.delete(fn);
          },
        };
      },
    };
  },
}));

const {
  claimPrebufferedWorkVideo,
  clearPrebufferedWorkVideos,
  getPrebufferedWorkVideoCountForTest,
  prebufferWorkVideo,
  resolvePrebufferPoolCap,
} = await import('../work-video-prebuffer');

describe('work video prebuffer pool', () => {
  beforeEach(() => {
    clearPrebufferedWorkVideos();
    createdPlayers = [];
  });

  afterEach(() => {
    clearPrebufferedWorkVideos();
  });

  it('enforces network-tier pool caps and skips offline or local file:// sources', () => {
    expect(resolvePrebufferPoolCap('unrestricted')).toBe(2);
    expect(resolvePrebufferPoolCap('cellular')).toBe(1);
    expect(resolvePrebufferPoolCap('offline')).toBe(0);

    expect(
      prebufferWorkVideo({
        uri: 'https://files.omnimux.ai/offline.mp4',
        cacheKey: 'k_off',
        scope: 'user_1',
        networkMode: 'offline',
      }),
    ).toBe(false);
    expect(
      prebufferWorkVideo({
        uri: 'file:///Caches/local.mp4',
        cacheKey: 'k_local',
        scope: 'user_1',
        networkMode: 'unrestricted',
      }),
    ).toBe(false);
    expect(createdPlayers).toHaveLength(0);
  });

  it('evicts oldest player on LRU overflow, deduplicates matching URIs, and claims ownership cleanly', () => {
    expect(
      prebufferWorkVideo({
        uri: 'https://files.omnimux.ai/v1.mp4?access=a',
        cacheKey: 't1',
        scope: 'user_1',
        networkMode: 'unrestricted',
      }),
    ).toBe(true);
    expect(
      prebufferWorkVideo({
        uri: 'https://files.omnimux.ai/v1.mp4?access=b',
        cacheKey: 't1',
        scope: 'user_1',
        networkMode: 'unrestricted',
      }),
    ).toBe(true);
    expect(createdPlayers).toHaveLength(1);
    expect(createdPlayers[0].muted).toBe(true);
    expect(createdPlayers[0].paused).toBe(true);

    expect(
      prebufferWorkVideo({
        uri: 'https://files.omnimux.ai/v2.mp4',
        cacheKey: 't2',
        scope: 'user_1',
        networkMode: 'unrestricted',
      }),
    ).toBe(true);
    expect(
      prebufferWorkVideo({
        uri: 'https://files.omnimux.ai/v3.mp4',
        cacheKey: 't3',
        scope: 'user_1',
        networkMode: 'unrestricted',
      }),
    ).toBe(true);
    expect(createdPlayers[0].released).toBe(true);
    expect(getPrebufferedWorkVideoCountForTest()).toBe(2);

    // Scope isolation blocks cross-account claim.
    expect(
      claimPrebufferedWorkVideo({
        uri: 'https://files.omnimux.ai/v2.mp4',
        cacheKey: 't2',
        scope: 'user_2',
      }),
    ).toBeNull();

    // Claiming transfers ownership without releasing the player.
    const claimed = claimPrebufferedWorkVideo({
      uri: 'https://files.omnimux.ai/v2.mp4?access=new',
      cacheKey: 't2',
      scope: 'user_1',
    });
    expect(claimed).not.toBeNull();
    expect(createdPlayers[1].released).toBe(false);
    expect(getPrebufferedWorkVideoCountForTest()).toBe(1);
    claimed?.release();
    expect(createdPlayers[1].released).toBe(true);
  });

  it('auto-evicts errored players and honors cellular cap of 1', () => {
    expect(
      prebufferWorkVideo({
        uri: 'https://files.omnimux.ai/c1.mp4',
        cacheKey: 'c1',
        scope: 'user_1',
        networkMode: 'cellular',
      }),
    ).toBe(true);
    expect(
      prebufferWorkVideo({
        uri: 'https://files.omnimux.ai/c2.mp4',
        cacheKey: 'c2',
        scope: 'user_1',
        networkMode: 'cellular',
      }),
    ).toBe(true);
    expect(createdPlayers[0].released).toBe(true);
    expect(getPrebufferedWorkVideoCountForTest()).toBe(1);

    createdPlayers[1].emit('statusChange', { status: 'error' });
    expect(createdPlayers[1].released).toBe(true);
    expect(getPrebufferedWorkVideoCountForTest()).toBe(0);
  });

  it('clears only the specified scope when scoped cleanup is called', () => {
    prebufferWorkVideo({
      uri: 'https://files.omnimux.ai/u1.mp4',
      cacheKey: 'u1',
      scope: 'user_1',
      networkMode: 'unrestricted',
    });
    prebufferWorkVideo({
      uri: 'https://files.omnimux.ai/u2.mp4',
      cacheKey: 'u2',
      scope: 'user_2',
      networkMode: 'unrestricted',
    });
    clearPrebufferedWorkVideos('user_1');
    expect(createdPlayers[0].released).toBe(true);
    expect(createdPlayers[1].released).toBe(false);
    expect(getPrebufferedWorkVideoCountForTest()).toBe(1);
  });
});
