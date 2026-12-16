export const TASKS_PAGE_SIZE = 30;
export const MAX_UNDERFILL_AUTO_LOADS = 3;

export interface LazyLoadGuardInput {
  enabled: boolean;
  hasLoadedInitial: boolean;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  hasError: boolean;
}

export function canTriggerLazyLoad(input: LazyLoadGuardInput): boolean {
  return (
    input.enabled &&
    input.hasLoadedInitial &&
    input.hasMore &&
    !input.loading &&
    !input.loadingMore &&
    !input.hasError
  );
}

export interface ViewportUnderfillInput extends LazyLoadGuardInput {
  viewportExtent: number;
  contentExtent: number;
  autoLoadCount: number;
  maxAutoLoads?: number;
  thresholdPx?: number;
}

export function shouldAutoLoadUnderfilledViewport(input: ViewportUnderfillInput): boolean {
  if (!canTriggerLazyLoad(input)) return false;
  const maxAutoLoads = input.maxAutoLoads ?? MAX_UNDERFILL_AUTO_LOADS;
  if (!Number.isFinite(input.autoLoadCount) || input.autoLoadCount >= maxAutoLoads) return false;
  if (!Number.isFinite(input.viewportExtent) || input.viewportExtent <= 0) return false;
  if (!Number.isFinite(input.contentExtent) || input.contentExtent < 0) return false;
  const thresholdPx = input.thresholdPx ?? 24;
  return input.contentExtent <= input.viewportExtent + thresholdPx;
}

export interface TaskPageMeta {
  itemsCount: number;
  total?: number;
  page: number;
  pageSize: number;
}

export function computeTaskPageHasMore(meta: TaskPageMeta): boolean {
  if (!Number.isFinite(meta.itemsCount) || meta.itemsCount <= 0) return false;
  const safePage = Number.isFinite(meta.page) ? Math.max(1, Math.floor(meta.page)) : 1;
  const rawPageSize = meta.pageSize || TASKS_PAGE_SIZE;
  const safePageSize = Number.isFinite(rawPageSize) ? Math.max(1, Math.floor(rawPageSize)) : TASKS_PAGE_SIZE;
  if (typeof meta.total === 'number' && Number.isFinite(meta.total) && meta.total >= 0) {
    return safePage * safePageSize < meta.total;
  }
  return meta.itemsCount >= safePageSize;
}

export function flattenUniqueTaskPages<T extends { task_id: string }>(pages: readonly (readonly T[])[]): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const page of pages) {
    for (const item of page) {
      if (!item || seen.has(item.task_id)) continue;
      seen.add(item.task_id);
      merged.push(item);
    }
  }
  return merged;
}
