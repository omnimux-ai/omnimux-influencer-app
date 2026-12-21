import { describe, expect, it } from 'bun:test';
import {
  CUSTOM_STYLE_OVERRIDE_ID,
  DEFAULT_STYLE_OVERRIDES,
  FOLLOW_STYLE_OVERRIDE_ID,
} from '../remake-recipe';
import {
  STYLE_DIMENSION_ORDER,
  computeStyleDrawerHeights,
  createStyleSessionSnapshot,
  isStyleDimensionActive,
  resolveStyleDockLeadingSlotKinds,
  resolveStyleDrawerDetentFromGrabberDrag,
  resolveStyleDrawerDetentFromScroll,
  shouldShowCustomStyleSlot,
  syncStyleSelectionOrder,
  updateStyleSelectionOrder,
} from '../remake-style-dock';

describe('remake style dock domain rules', () => {
  it('maintains insertion order across additions, replacements, removals, and out-of-sync maps', () => {
    expect(STYLE_DIMENSION_ORDER).toEqual(['outfit', 'hair', 'accessory', 'scene']);

    const first = updateStyleSelectionOrder([], 'scene', true);
    const second = updateStyleSelectionOrder(first, 'outfit', true);
    const replaced = updateStyleSelectionOrder(second, 'scene', true);
    expect(replaced).toEqual(['scene', 'outfit']);

    const removed = updateStyleSelectionOrder(replaced, 'scene', false);
    expect(removed).toEqual(['outfit']);

    const synced = syncStyleSelectionOrder(
      ['scene', 'outfit', 'scene'],
      {
        ...DEFAULT_STYLE_OVERRIDES,
        outfit: 'knit',
        hair: 'wave',
        scene: CUSTOM_STYLE_OVERRIDE_ID,
      },
      {
        scene: { id: 'custom-scene', dim: 'scene', label: '自选场景', uri: 'file:///scene.jpg' },
      },
      {
        accessory: {
          dim: 'accessory',
          status: 'running',
          progress: 35,
          sourceKind: 'album',
          sourceLabel: '自选配饰',
          sourceUri: 'file:///acc.jpg',
          viewMode: 'extracted',
          updatedAt: 1,
        },
      },
    );
    expect(synced).toEqual(['scene', 'outfit', 'hair', 'accessory']);
  });

  it('requires active media or extract status when custom override is considered active', () => {
    expect(
      isStyleDimensionActive({
        overrideId: 'follow',
        hasCustomImage: false,
      }),
    ).toBe(false);
    expect(
      isStyleDimensionActive({
        overrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: false,
        extractStatus: null,
      }),
    ).toBe(false);
    expect(
      isStyleDimensionActive({
        overrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: false,
        extractStatus: 'running',
      }),
    ).toBe(true);
    expect(
      isStyleDimensionActive({
        overrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: false,
        extractStatus: 'failed',
      }),
    ).toBe(true);
    expect(
      isStyleDimensionActive({
        overrideId: 'knit',
        hasCustomImage: false,
      }),
    ).toBe(true);
  });

  it('shows transient custom slot only for extracting, failed, or unsaved active custom refs', () => {
    expect(
      shouldShowCustomStyleSlot({
        selectedOverrideId: 'follow',
        hasCustomImage: true,
        extractStatus: 'succeeded',
      }),
    ).toBe(false);
    expect(
      shouldShowCustomStyleSlot({
        selectedOverrideId: 'knit',
        hasCustomImage: true,
        extractStatus: 'succeeded',
      }),
    ).toBe(false);
    expect(
      shouldShowCustomStyleSlot({
        selectedOverrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: false,
        extractStatus: null,
      }),
    ).toBe(false);
    expect(
      shouldShowCustomStyleSlot({
        selectedOverrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: true,
        extractStatus: null,
        activeCustomInHistory: false,
      }),
    ).toBe(true);
    expect(
      shouldShowCustomStyleSlot({
        selectedOverrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: true,
        extractStatus: 'succeeded',
        activeCustomInHistory: true,
      }),
    ).toBe(false);
    expect(
      shouldShowCustomStyleSlot({
        selectedOverrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: false,
        extractStatus: 'submitting',
      }),
    ).toBe(true);
    expect(
      shouldShowCustomStyleSlot({
        selectedOverrideId: FOLLOW_STYLE_OVERRIDE_ID,
        hasCustomImage: false,
        extractStatus: 'running',
      }),
    ).toBe(true);
    expect(
      shouldShowCustomStyleSlot({
        selectedOverrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: false,
        extractStatus: 'failed',
      }),
    ).toBe(true);
  });

  it('creates an isolated transactional session snapshot', () => {
    const draftOverrides = { ...DEFAULT_STYLE_OVERRIDES, outfit: 'knit' };
    const draftOrder = ['outfit' as const];
    const draftCustomImages = [{ id: 'c1', label: '自定义参考图', uri: 'file:///custom-1.jpg' }];
    const snapshot = createStyleSessionSnapshot({
      styleOverrides: draftOverrides,
      publicStyleSelections: {},
      publicStyleAssets: {},
      styleCustomImages: {},
      styleExtracts: {},
      styleSelectionOrder: draftOrder,
      remakeCustomPrompt: '暖调窗光',
      remakeCustomImages: draftCustomImages,
    });

    draftOverrides.outfit = 'velvet';
    draftOverrides.scene = 'street';
    draftOrder.push('scene' as never);
    draftCustomImages[0].uri = 'file:///mutated.jpg';
    draftCustomImages.push({ id: 'c2', label: '自定义参考图', uri: 'file:///custom-2.jpg' });

    expect(snapshot.styleOverrides.outfit).toBe('knit');
    expect(snapshot.styleOverrides.scene).toBe('follow');
    expect(snapshot.styleSelectionOrder).toEqual(['outfit']);
    expect(snapshot.remakeCustomPrompt).toBe('暖调窗光');
    expect(snapshot.remakeCustomImages).toEqual([
      { id: 'c1', label: '自定义参考图', uri: 'file:///custom-1.jpg' },
    ]);
  });

  it('resolves two-detent drawer transitions cleanly on scroll and grabber drag', () => {
    expect(resolveStyleDrawerDetentFromScroll({ current: 'medium', scrollY: 8, velocityY: 0.1 })).toBe(
      'medium',
    );
    expect(resolveStyleDrawerDetentFromScroll({ current: 'medium', scrollY: 18, velocityY: 0 })).toBe(
      'tall',
    );
    expect(resolveStyleDrawerDetentFromScroll({ current: 'medium', scrollY: 0, velocityY: 0.5 })).toBe(
      'tall',
    );

    expect(resolveStyleDrawerDetentFromScroll({ current: 'tall', scrollY: 120, velocityY: -1 })).toBe(
      'tall',
    );
    expect(resolveStyleDrawerDetentFromScroll({ current: 'tall', scrollY: -28, velocityY: 0 })).toBe(
      'medium',
    );
    expect(resolveStyleDrawerDetentFromScroll({ current: 'tall', scrollY: 0, velocityY: -0.6 })).toBe(
      'medium',
    );

    expect(resolveStyleDrawerDetentFromGrabberDrag({ current: 'medium', dy: -32, vy: 0 })).toBe(
      'tall',
    );
    expect(resolveStyleDrawerDetentFromGrabberDrag({ current: 'tall', dy: 36, vy: 0 })).toBe(
      'medium',
    );
    expect(resolveStyleDrawerDetentFromGrabberDrag({ current: 'medium', dy: 80, vy: 0.9 })).toBe(
      'medium',
    );
  });

  it('bounds medium and tall drawer heights across small and large screens', () => {
    for (const [windowHeight, topInset] of [
      [667, 20],
      [844, 59],
      [932, 59],
    ] as const) {
      const { tallHeight, mediumHeight, mediumOffsetY } = computeStyleDrawerHeights({
        windowHeight,
        topInset,
      });
      expect(tallHeight).toBeGreaterThanOrEqual(420);
      expect(mediumHeight).toBeGreaterThanOrEqual(330);
      expect(tallHeight - mediumHeight).toBeGreaterThanOrEqual(140);
      expect(mediumOffsetY).toBe(tallHeight - mediumHeight);
    }
  });

  it('keeps 添加参考 pinned at Slot 1 and appends transient custom at Slot 2 when needed', () => {
    expect(
      resolveStyleDockLeadingSlotKinds({
        selectedOverrideId: FOLLOW_STYLE_OVERRIDE_ID,
        hasCustomImage: false,
        extractStatus: null,
      }),
    ).toEqual(['add']);

    expect(
      resolveStyleDockLeadingSlotKinds({
        selectedOverrideId: 'knit',
        hasCustomImage: true,
        extractStatus: 'succeeded',
      }),
    ).toEqual(['add']);

    expect(
      resolveStyleDockLeadingSlotKinds({
        selectedOverrideId: FOLLOW_STYLE_OVERRIDE_ID,
        hasCustomImage: true,
        extractStatus: null,
      }),
    ).toEqual(['add']);

    expect(
      resolveStyleDockLeadingSlotKinds({
        selectedOverrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: true,
        extractStatus: null,
        activeCustomInHistory: true,
      }),
    ).toEqual(['add']);

    expect(
      resolveStyleDockLeadingSlotKinds({
        selectedOverrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: true,
        extractStatus: null,
        activeCustomInHistory: false,
      }),
    ).toEqual(['add', 'custom']);

    expect(
      resolveStyleDockLeadingSlotKinds({
        selectedOverrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: false,
        extractStatus: 'running',
      }),
    ).toEqual(['add', 'custom']);

    expect(
      resolveStyleDockLeadingSlotKinds({
        selectedOverrideId: CUSTOM_STYLE_OVERRIDE_ID,
        hasCustomImage: false,
        extractStatus: 'failed',
      }),
    ).toEqual(['add', 'custom']);
  });
});
