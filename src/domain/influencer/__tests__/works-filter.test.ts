import { describe, expect, it } from 'bun:test';
import {
  WORKS_FILTER_ORDER,
  isWorksFilterActive,
  resolveWorksFilterHeaderTitle,
  resolveWorksFilterOptionLabel,
  shouldShowWorksFilterTitleDot,
} from '../works-filter';

describe('works header filter helpers', () => {
  it('exposes the 4 filters in stable display order with aligned labels', () => {
    expect(WORKS_FILTER_ORDER).toEqual(['all', 'video', 'character', 'running']);
    expect(resolveWorksFilterHeaderTitle('all')).toBe('全部作品');
    expect(resolveWorksFilterHeaderTitle('video')).toBe('视频');
    expect(resolveWorksFilterHeaderTitle('character')).toBe('形象');
    expect(resolveWorksFilterHeaderTitle('running')).toBe('进行中');

    for (const kind of WORKS_FILTER_ORDER) {
      expect(resolveWorksFilterOptionLabel(kind)).toBe(resolveWorksFilterHeaderTitle(kind));
    }
  });

  it('distinguishes active narrowing filters from all works', () => {
    expect(isWorksFilterActive('all')).toBe(false);
    expect(isWorksFilterActive('video')).toBe(true);
    expect(isWorksFilterActive('character')).toBe(true);
    expect(isWorksFilterActive('running')).toBe(true);
  });

  it('shows the active-task title dot only for positive finite counts', () => {
    expect(shouldShowWorksFilterTitleDot(0)).toBe(false);
    expect(shouldShowWorksFilterTitleDot(-2)).toBe(false);
    expect(shouldShowWorksFilterTitleDot(Number.NaN)).toBe(false);
    expect(shouldShowWorksFilterTitleDot(Number.POSITIVE_INFINITY)).toBe(false);
    expect(shouldShowWorksFilterTitleDot(1)).toBe(true);
    expect(shouldShowWorksFilterTitleDot(4)).toBe(true);
  });
});
