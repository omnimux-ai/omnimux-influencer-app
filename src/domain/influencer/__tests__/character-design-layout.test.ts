import { describe, expect, it } from 'bun:test';
import {
  CHARACTER_OVERVIEW_BOTTOM_CLEARANCE,
  CHARACTER_OVERVIEW_LANDSCAPE_ASPECT,
  CHARACTER_OVERVIEW_LANDSCAPE_MAX_HEIGHT,
  CHARACTER_OVERVIEW_LANDSCAPE_TOP_CLEARANCE,
  CHARACTER_OVERVIEW_PORTRAIT_ASPECT,
  CHARACTER_OVERVIEW_PORTRAIT_MAX_HEIGHT,
  CHARACTER_OVERVIEW_PORTRAIT_MAX_WIDTH_RATIO,
  CHARACTER_OVERVIEW_PORTRAIT_TOP_CLEARANCE,
  computeCharacterOverviewBoardSize,
} from '../character-design-layout';

describe('character design overview board layout', () => {
  it('keeps CN portrait board bounded inside slot across iPhone sizes and 5-pick generating view', () => {
    // Clearances match top-left Upload pill (12 + 44 + 8) and bottom selectedBar (10 + 52 + 10).
    expect(CHARACTER_OVERVIEW_PORTRAIT_TOP_CLEARANCE).toBeGreaterThanOrEqual(64);
    expect(CHARACTER_OVERVIEW_BOTTOM_CLEARANCE).toBeGreaterThanOrEqual(72);

    // iPhone SE (375x667) tight stage height.
    const se = computeCharacterOverviewBoardSize({
      slotWidth: 343,
      slotHeight: 164,
      orientation: 'portrait',
    });
    expect(se.height).toBeLessThanOrEqual(164);
    expect(se.width).toBeLessThanOrEqual(Math.floor(343 * CHARACTER_OVERVIEW_PORTRAIT_MAX_WIDTH_RATIO));
    expect(Math.abs(se.width / se.height - CHARACTER_OVERVIEW_PORTRAIT_ASPECT)).toBeLessThan(0.02);

    // iPhone 12 (390x844) generating state with 5 mini picks (stageH=408 -> slotH=208).
    const iphone12Gen = computeCharacterOverviewBoardSize({
      slotWidth: 358,
      slotHeight: 208,
      orientation: 'portrait',
    });
    expect(iphone12Gen).toEqual({ width: 156, height: 208 });
    expect(iphone12Gen.height).toBeLessThanOrEqual(208);

    // Tall iPhone 17 stage capped at portrait max height.
    const tall = computeCharacterOverviewBoardSize({
      slotWidth: 370,
      slotHeight: 312,
      orientation: 'portrait',
    });
    expect(tall.height).toBe(CHARACTER_OVERVIEW_PORTRAIT_MAX_HEIGHT);
    expect(tall.width).toBe(195);
  });

  it('keeps Global landscape board cleanly below the 3-button right action rail', () => {
    // Top clearance covers top(12) + 3*(44) + 2*gap(8) = 160 plus breathing room.
    expect(CHARACTER_OVERVIEW_LANDSCAPE_TOP_CLEARANCE).toBeGreaterThanOrEqual(168);

    // iPhone 12 Hair tab (stageH=454, picksRow=52, gap=12 -> slotH=150).
    const hairTab = computeCharacterOverviewBoardSize({
      slotWidth: 358,
      slotHeight: 150,
      orientation: 'landscape',
    });
    expect(hairTab.height).toBeLessThanOrEqual(150);
    expect(hairTab.width).toBeLessThanOrEqual(358);
    expect(Math.abs(hairTab.width / hairTab.height - CHARACTER_OVERVIEW_LANDSCAPE_ASPECT)).toBeLessThan(0.02);

    // iPhone 12 Tier tab (stageH=494, picksRow=52, gap=12 -> slotH=190).
    const tierTab = computeCharacterOverviewBoardSize({
      slotWidth: 358,
      slotHeight: 190,
      orientation: 'landscape',
    });
    expect(tierTab).toEqual({
      width: Math.floor(CHARACTER_OVERVIEW_LANDSCAPE_MAX_HEIGHT * CHARACTER_OVERVIEW_LANDSCAPE_ASPECT),
      height: CHARACTER_OVERVIEW_LANDSCAPE_MAX_HEIGHT,
    });
  });

  it('returns zero dimensions when slot has not been measured or is invalid', () => {
    expect(
      computeCharacterOverviewBoardSize({ slotWidth: 0, slotHeight: 200, orientation: 'portrait' }),
    ).toEqual({ width: 0, height: 0 });
    expect(
      computeCharacterOverviewBoardSize({ slotWidth: 358, slotHeight: -10, orientation: 'landscape' }),
    ).toEqual({ width: 0, height: 0 });
    expect(
      computeCharacterOverviewBoardSize({ slotWidth: Number.NaN, slotHeight: 150, orientation: 'portrait' }),
    ).toEqual({ width: 0, height: 0 });
  });
});
