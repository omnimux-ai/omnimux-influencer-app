import { describe, expect, it } from 'bun:test';
import {
  MAX_UNDERFILL_AUTO_LOADS,
  TASKS_PAGE_SIZE,
  canTriggerLazyLoad,
  computeTaskPageHasMore,
  flattenUniqueTaskPages,
  shouldAutoLoadUnderfilledViewport,
} from '../pagination';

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

describe('pagination domain helpers', () => {
  it('allows lazy load only when enabled, initialized, hasMore, and idle without errors', () => {
    const base = {
      enabled: true,
      hasLoadedInitial: true,
      hasMore: true,
      loading: false,
      loadingMore: false,
      hasError: false,
    };
    expect(canTriggerLazyLoad(base)).toBe(true);
    expect(canTriggerLazyLoad({ ...base, enabled: false })).toBe(false);
    expect(canTriggerLazyLoad({ ...base, hasLoadedInitial: false })).toBe(false);
    expect(canTriggerLazyLoad({ ...base, hasMore: false })).toBe(false);
    expect(canTriggerLazyLoad({ ...base, loading: true })).toBe(false);
    expect(canTriggerLazyLoad({ ...base, loadingMore: true })).toBe(false);
    expect(canTriggerLazyLoad({ ...base, hasError: true })).toBe(false);
  });

  it('auto-loads underfilled viewports only up to the safety cap and within threshold', () => {
    const base = {
      enabled: true,
      hasLoadedInitial: true,
      hasMore: true,
      loading: false,
      loadingMore: false,
      hasError: false,
      viewportExtent: 600,
      contentExtent: 420,
      autoLoadCount: 0,
    };

    expect(shouldAutoLoadUnderfilledViewport(base)).toBe(true);
    expect(shouldAutoLoadUnderfilledViewport({ ...base, contentExtent: 624 })).toBe(true);
    expect(shouldAutoLoadUnderfilledViewport({ ...base, contentExtent: 625 })).toBe(false);
    expect(
      shouldAutoLoadUnderfilledViewport({ ...base, autoLoadCount: MAX_UNDERFILL_AUTO_LOADS - 1 }),
    ).toBe(true);
    expect(
      shouldAutoLoadUnderfilledViewport({ ...base, autoLoadCount: MAX_UNDERFILL_AUTO_LOADS }),
    ).toBe(false);
    expect(shouldAutoLoadUnderfilledViewport({ ...base, viewportExtent: 0 })).toBe(false);
    expect(shouldAutoLoadUnderfilledViewport({ ...base, contentExtent: -1 })).toBe(false);
    expect(shouldAutoLoadUnderfilledViewport({ ...base, hasError: true })).toBe(false);
  });

  it('computes task page hasMore from total when available and falls back safely when omitted', () => {
    expect(
      computeTaskPageHasMore({ itemsCount: 0, total: 90, page: 1, pageSize: TASKS_PAGE_SIZE }),
    ).toBe(false);
    expect(
      computeTaskPageHasMore({ itemsCount: 30, total: 60, page: 1, pageSize: 30 }),
    ).toBe(true);
    expect(
      computeTaskPageHasMore({ itemsCount: 30, total: 60, page: 2, pageSize: 30 }),
    ).toBe(false);
    expect(
      computeTaskPageHasMore({ itemsCount: 15, total: 45, page: 2, pageSize: 30 }),
    ).toBe(false);
    expect(
      computeTaskPageHasMore({ itemsCount: 30, page: 1, pageSize: 30 }),
    ).toBe(true);
    expect(
      computeTaskPageHasMore({ itemsCount: 29, page: 1, pageSize: 30 }),
    ).toBe(false);
  });

  it('flattens task pages keeping the earliest occurrence on page-1 refresh shifts', () => {
    const pages = [
      [
        { task_id: 'new_1', title: '最新任务' },
        { task_id: 't_1', title: '新版状态' },
      ],
      [
        { task_id: 't_1', title: '旧版状态' },
        { task_id: 't_2', title: '第二页任务' },
      ],
    ];
    expect(flattenUniqueTaskPages(pages)).toEqual([
      { task_id: 'new_1', title: '最新任务' },
      { task_id: 't_1', title: '新版状态' },
      { task_id: 't_2', title: '第二页任务' },
    ]);
  });
});

describe('lazy-load UI & store contracts', () => {
  it('removes all 查看更多 manual pagination buttons across screens and components', async () => {
    const files = [
      ...Array.from(new bunRuntime.Glob('app/**/*.tsx').scanSync({ cwd: REPO_ROOT_PATH })),
      ...Array.from(new bunRuntime.Glob('src/components/**/*.tsx').scanSync({ cwd: REPO_ROOT_PATH })),
    ].sort();
    expect(files.length).toBeGreaterThan(0);

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      expect(content).not.toContain('查看更多');
    }
  });

  it('wires scroll-based lazy loading across catalogs, task lists, pickers, and home feed', async () => {
    const [
      workbenchSrc,
      remakeSrc,
      remakeDockSrc,
      recentPickerSrc,
      worksSrc,
      identitiesSrc,
      upscaleVideoSrc,
      upscaleImageSrc,
      homeSrc,
      catalogHookSrc,
      storeSrc,
    ] = await Promise.all([
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('app/remake.tsx'),
      readRepoText('src/components/remake/RemakeStyleDock.tsx'),
      readRepoText('src/components/remake/RecentProjectPickerSheet.tsx'),
      readRepoText('app/works.tsx'),
      readRepoText('app/identities.tsx'),
      readRepoText('app/upscale-video.tsx'),
      readRepoText('app/upscale-image.tsx'),
      readRepoText('app/index.tsx'),
      readRepoText('src/services/api/use-public-style-catalog.ts'),
      readRepoText('src/stores/workbench-store.ts'),
    ]);

    expect(workbenchSrc).toContain('scrollable={false}');
    expect(workbenchSrc).toContain('sheetSize="tall"');
    expect(workbenchSrc).not.toContain('scrollEnabled={false}');
    expect(workbenchSrc).toContain('<FlatList<PublicStyleCard>');
    expect(workbenchSrc).toContain('onEndReached={railPagination.handleEndReached}');
    expect(workbenchSrc).toContain('onEndReached={galleryPagination.handleEndReached}');
    expect(workbenchSrc).toContain('<LazyLoadFooter');

    expect(remakeDockSrc).toContain('<FlatList<StyleGridItem>');
    expect(remakeDockSrc).toContain('onEndReached={gridPagination.handleEndReached}');
    expect(remakeDockSrc).toContain('<LazyLoadFooter');
    expect(remakeSrc).toContain('onEndReached={pickerPagination.handleEndReached}');
    expect(remakeSrc).toContain('onLoadMoreWorks={loadMoreLiveTasks}');
    expect(remakeSrc).toContain('<LazyLoadFooter');

    expect(recentPickerSrc).toContain('useLazyListPagination');
    expect(recentPickerSrc).toContain('worksPagination.handleEndReached');
    expect(recentPickerSrc).toContain('<LazyLoadFooter');

    expect(worksSrc).toContain('onEndReached={pagination.handleEndReached}');
    expect(worksSrc).toContain('loadMoreLiveTasks');
    expect(worksSrc).toContain('<LazyLoadFooter');

    expect(identitiesSrc).toContain('onEndReached={pagination.handleEndReached}');
    expect(identitiesSrc).toContain('loadMoreLiveTasks');
    expect(identitiesSrc).toContain('<LazyLoadFooter');

    expect(upscaleVideoSrc).toContain('scrollable={false}');
    expect(upscaleVideoSrc).toContain('onEndReached={workPickerPagination.handleEndReached}');
    expect(upscaleVideoSrc).toContain('<LazyLoadFooter');

    expect(upscaleImageSrc).toContain('scrollable={false}');
    expect(upscaleImageSrc).toContain('onEndReached={workPickerPagination.handleEndReached}');
    expect(upscaleImageSrc).toContain('<LazyLoadFooter');

    expect(homeSrc).toContain('<FlatList<HeroTemplateItem[]>');
    expect(homeSrc).toContain('data={showEmptyExplore ? [] : templateRows}');

    expect(catalogHookSrc).toContain('loadMoreError: items.isFetchNextPageError');
    expect(catalogHookSrc).toContain('loadMoreInFlightKeyRef');

    expect(storeSrc).toContain('loadMoreLiveTasks');
    expect(storeSrc).toContain('syncLiveTasksInFlight');
    expect(storeSrc).toContain('syncLiveTasksEpoch');
  });
});
