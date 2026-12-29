import { readModuleOrSplitSource } from './repo-source';
import { describe, expect, it } from 'bun:test';
import { resolveAssetAvailability } from '../asset-availability';
import {
  mergeGatewayCharactersIntoIdentities,
  reconcileAutoDefaultIdentityTasks,
} from '../live-adapters';
import {
  ACTIVE_POLL_INTERVAL_AGED_MS,
  ACTIVE_POLL_INTERVAL_FAST_MS,
  ACTIVE_POLL_INTERVAL_LONG_MS,
  POLL_ERROR_BACKOFF_MAX_MS,
  resolveTaskPollingIntervalMs,
  shouldCoalesceFreshTaskSync,
  shouldSkipIdleTaskSync,
} from '../task-lifecycle';
import type { InfluencerTask, StreamerIdentity } from '../types';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

function makeTask(partial: Partial<InfluencerTask> & { task_id: string }): InfluencerTask {
  return {
    request_id: partial.task_id,
    kind: 'video',
    status: 'running',
    progress: 50,
    title: 'test',
    created_at: Date.parse('2026-12-29T05:00:00.000Z'),
    ...partial,
  };
}

describe('PR C polling coalescing, age backoff, adapter indexing, and overlay gating', () => {
  it('coalesces back-to-back fresh task syncs inside the 1.5s window unless manual loading is requested', () => {
    expect(
      shouldCoalesceFreshTaskSync({
        lastFreshSyncAtMs: 10_000,
        nowMs: 11_200,
      }),
    ).toBe(true);
    expect(
      shouldCoalesceFreshTaskSync({
        lastFreshSyncAtMs: 10_000,
        nowMs: 11_500,
      }),
    ).toBe(false);
    expect(
      shouldCoalesceFreshTaskSync({
        lastFreshSyncAtMs: 10_000,
        nowMs: 10_200,
        showLoading: true,
      }),
    ).toBe(false);
    expect(
      shouldCoalesceFreshTaskSync({
        lastFreshSyncAtMs: 0,
        nowMs: 10_200,
      }),
    ).toBe(false);
  });

  it('skips idle tab-switch task refetches inside staleTimeMs while never skipping active tasks', () => {
    expect(
      shouldSkipIdleTaskSync({
        tasksLoadedOnce: true,
        hasActiveTasks: false,
        lastSyncAtMs: 20_000,
        nowMs: 30_000,
      }),
    ).toBe(true);
    expect(
      shouldSkipIdleTaskSync({
        tasksLoadedOnce: true,
        hasActiveTasks: false,
        lastSyncAtMs: 20_000,
        nowMs: 40_000,
      }),
    ).toBe(false);
    expect(
      shouldSkipIdleTaskSync({
        tasksLoadedOnce: true,
        hasActiveTasks: true,
        lastSyncAtMs: 20_000,
        nowMs: 21_000,
      }),
    ).toBe(false);
    expect(
      shouldSkipIdleTaskSync({
        tasksLoadedOnce: false,
        hasActiveTasks: false,
        lastSyncAtMs: 20_000,
        nowMs: 21_000,
      }),
    ).toBe(false);
  });

  it('steps poll interval gradually by oldest active task age and preserves bounded error backoff', () => {
    const baseMs = Date.parse('2026-12-29T05:00:00.000Z');
    const freshTask = makeTask({ task_id: 't1', created_at: baseMs });
    expect(resolveTaskPollingIntervalMs([freshTask], { nowMs: baseMs + 10_000 })).toBe(
      ACTIVE_POLL_INTERVAL_FAST_MS,
    );
    expect(resolveTaskPollingIntervalMs([freshTask], { nowMs: baseMs + 70_000 })).toBe(
      ACTIVE_POLL_INTERVAL_AGED_MS,
    );
    expect(resolveTaskPollingIntervalMs([freshTask], { nowMs: baseMs + 160_000 })).toBe(
      ACTIVE_POLL_INTERVAL_LONG_MS,
    );
    // Epoch seconds are normalized cleanly as well.
    const epochSecTask = makeTask({ task_id: 't2', created_at: Math.floor(baseMs / 1000) });
    expect(resolveTaskPollingIntervalMs([epochSecTask], { nowMs: baseMs + 70_000 })).toBe(
      ACTIVE_POLL_INTERVAL_AGED_MS,
    );
    expect(
      resolveTaskPollingIntervalMs([freshTask], {
        nowMs: baseMs + 160_000,
        consecutiveErrors: 3,
      }),
    ).toBe(POLL_ERROR_BACKOFF_MAX_MS);
  });

  it('merges gateway characters via Map index and avoids cloning when pendingAutoDefault is empty', () => {
    const baseIdentity: StreamerIdentity = {
      id: 'id_1',
      gatewayTaskId: 'c1',
      name: 'Look A',
      shotsCount: 1,
      has360: false,
      polishLevel: 'studio',
      polishLabel: 'Cloud',
      makeupId: 'raw',
      makeupLabel: 'Saved',
      previewAsset: 'https://cdn.example/old.jpg',
      shots: { front: 'https://cdn.example/old.jpg' },
      isDemo: false,
    };
    const merged = mergeGatewayCharactersIntoIdentities(
      [baseIdentity],
      [
        makeTask({
          task_id: 'c1',
          kind: 'character',
          status: 'succeeded',
          image_uri: 'https://cdn.example/updated.jpg',
        }),
        makeTask({
          task_id: 'c2',
          kind: 'character',
          status: 'succeeded',
          image_uri: 'https://cdn.example/new.jpg',
          title: 'Look B',
        }),
      ],
      undefined,
      { alreadyNormalized: true },
    );
    expect(merged).toHaveLength(2);
    expect(merged[0].previewAsset).toBe('https://cdn.example/updated.jpg');
    expect(merged[1].id).toBe('gw_c2');

    // Empty pending map returns exact original array reference (zero clone).
    const sameRef = reconcileAutoDefaultIdentityTasks({
      identities: merged,
      tasks: [],
      pendingTaskIds: {},
    });
    expect(sameRef.identities).toBe(merged);
    expect(sameRef.pendingChanged).toBe(false);

    // No character tasks returns original identity array reference.
    const unchanged = mergeGatewayCharactersIntoIdentities(merged, [
      makeTask({ task_id: 'v1', kind: 'video', status: 'succeeded' }),
    ]);
    expect(unchanged).toBe(merged);
  });

  it('evaluates hasLocalFile lazily only when cloud status requires local fallback', () => {
    let statCalls = 0;
    const probe = () => {
      statCalls += 1;
      return true;
    };
    expect(
      resolveAssetAvailability({
        remoteUrl: 'https://files.omnimux.ai/temp/img.jpg',
        remoteFileId: 'file_1234567890',
        hasLocalFile: probe,
        cloudProbe: { status: 'active', checkedAt: 1000 },
        nowMs: 1000,
      }),
    ).toBe('ready_cloud');
    expect(statCalls).toBe(0);

    expect(
      resolveAssetAvailability({
        remoteUrl: 'https://files.omnimux.ai/temp/img.jpg',
        remoteFileId: 'file_1234567890',
        hasLocalFile: probe,
        cloudProbe: { status: 'archived', checkedAt: 1000 },
        nowMs: 1000,
      }),
    ).toBe('local_recoverable');
    expect(statCalls).toBe(1);
  });

  it('verifies polling dedupe, Search AbortSignal, Filmstrip FlatList, pager reset, and hidden overlay gates', async () => {
    const [hostSrc, searchSrc, filmstripSrc, viewerSrc, inviteSrc, albumSrc, onboardingSrc, layoutSrc, remakeSrc, storeSrc] =
      await Promise.all([
        readRepoText('src/components/ui/GlobalTaskLifecycleHost.tsx'),
        readRepoText('app/search.tsx'),
        readRepoText('src/components/ui/PhotoFilmstripScrubber.tsx'),
        readRepoText('src/components/ui/FullscreenImageViewer.tsx'),
        readRepoText('src/components/referral/InviteBindSheet.tsx'),
        readRepoText('src/components/identity/AlbumImportSheet.tsx'),
        readRepoText('src/components/onboarding/CreatorOnboardingSheet.tsx'),
        readRepoText('app/_layout.tsx'),
        readRepoText('app/remake.tsx'),
        readModuleOrSplitSource('src/stores/workbench-store.ts'),
      ]);

    expect(hostSrc).not.toContain('AppState.addEventListener');
    expect(hostSrc).toContain('GlobalTaskPoller');
    expect(hostSrc).toContain('GlobalTaskCompletionBanner');

    expect(searchSrc).toContain('searchAbortRef');
    expect(searchSrc).toContain('loadingMoreRef');
    expect(searchSrc).toContain('inFlightQueryRef');
    expect(searchSrc).toContain('signal: controller.signal');

    expect(filmstripSrc).toContain('FlatList');
    expect(filmstripSrc).toContain('getItemLayout');
    expect(filmstripSrc).toContain('scaleX: ACTIVE_SCALE_X');

    expect(viewerSrc).toContain('pendingPagerResetRef');
    expect(viewerSrc).toContain('useLayoutEffect');

    expect(inviteSrc).toContain('InviteBindSheetContent');
    expect(albumSrc).toContain('AlbumImportSheetContent');
    expect(onboardingSrc).toContain('CreatorOnboardingSheetContent');
    expect(layoutSrc).toContain('RootSessionCoordinator');
    expect(remakeSrc).toContain('enabled: focused && styleDrawerOpen && dataMode === \'live\'');
    expect(storeSrc).toContain('shouldCoalesceFreshTaskSync');
    expect(storeSrc).toContain('shouldSkipIdleTaskSync');
    expect(storeSrc).toContain('AppState.currentState === \'background\'');
  });
});
