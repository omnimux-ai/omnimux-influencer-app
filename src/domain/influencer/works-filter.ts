export type WorksFilterKind = 'all' | 'video' | 'character' | 'running';

export const WORKS_FILTER_ORDER: readonly WorksFilterKind[] = [
  'all',
  'video',
  'character',
  'running',
];

const WORKS_FILTER_LABELS: Record<WorksFilterKind, string> = {
  all: '全部作品',
  video: '视频',
  character: '形象',
  running: '进行中',
};

/**
 * Resolves the compact header title reflecting the active works filter.
 */
export function resolveWorksFilterHeaderTitle(filter: WorksFilterKind): string {
  return WORKS_FILTER_LABELS[filter] ?? WORKS_FILTER_LABELS.all;
}

/**
 * Resolves the display label for an option inside the works filter menu.
 */
export function resolveWorksFilterOptionLabel(filter: WorksFilterKind): string {
  return WORKS_FILTER_LABELS[filter] ?? WORKS_FILTER_LABELS.all;
}

/**
 * Returns true when a narrowing filter (anything other than all) is active.
 */
export function isWorksFilterActive(filter: WorksFilterKind): boolean {
  return filter !== 'all';
}

/**
 * Returns true when the header title should show an active-task indicator dot.
 */
export function shouldShowWorksFilterTitleDot(activeCount: number): boolean {
  return Number.isFinite(activeCount) && activeCount > 0;
}
