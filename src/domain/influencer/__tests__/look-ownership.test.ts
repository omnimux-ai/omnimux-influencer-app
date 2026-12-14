import { describe, expect, it } from 'bun:test';
import {
  applyLook,
  buildCharacterRequestPayload,
  canSubmitCharacter,
  pickOption,
  rollableCategoryCount,
  rollUnlocked,
  switchTier,
} from '../look-ownership';

describe('look-ownership invariants', () => {
  it('writes lock only on explicit pickOption and toggles off cleanly', () => {
    const base = { tier: 'normal' as const, selection: {}, locks: {} };
    const picked = pickOption(base, 'gender', 'female');
    expect(picked.selection.gender).toEqual(['female']);
    expect(picked.locks.gender).toEqual(['female']);

    const unpicked = pickOption(picked, 'gender', 'female');
    expect(unpicked.selection.gender).toBeUndefined();
    expect(unpicked.locks.gender).toBeUndefined();
  });

  it('applyLook applies preset without setting locks and rolls unlocked categories only', () => {
    const presetApplied = applyLook('freak', {
      gender: ['male'],
      hair_colour: ['hc_black'],
    });
    expect(presetApplied.locks).toEqual({});
    expect(rollableCategoryCount(presetApplied)).toBeGreaterThan(1);

    const lockedHair = pickOption(presetApplied, 'hair_colour', 'hc_white');
    expect(lockedHair.locks.hair_colour).toEqual(['hc_white']);

    const { state: rolled } = rollUnlocked(lockedHair, () => 0);
    expect(rolled.selection.hair_colour).toEqual(['hc_white']);
    expect(rolled.selection.gender).toBeDefined();
  });

  it('switchTier drops incompatible human picks when switching to cats and unlocks animal submission', () => {
    const human = pickOption({ tier: 'normal', selection: {}, locks: {} }, 'ethnicity_origin_base', 'east_asian');
    expect(canSubmitCharacter({ tier: 'normal', selection: {}, locks: {} })).toBe(false);

    const { state: catState, droppedCount } = switchTier(human, 'cats');
    expect(droppedCount).toBe(1);
    expect(catState.selection.ethnicity_origin_base).toBeUndefined();
    expect(canSubmitCharacter(catState)).toBe(true);
  });

  it('always forces brief to empty string in character payload', () => {
    const payload = buildCharacterRequestPayload('app_char_12345678', {
      tier: 'normal',
      selection: { gender: ['female'] },
      locks: { gender: ['female'] },
      styleReferenceUrl: 'https://cdn.example.com/ref.webp',
    });
    expect(payload.brief).toBe('');
    expect(payload.image_url).toBe('https://cdn.example.com/ref.webp');
  });
});
