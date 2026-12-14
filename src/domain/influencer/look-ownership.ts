import { isAnimalTier, TAXONOMY_CATEGORIES, visibleCategoriesForTier } from './taxonomy-data';
import type { CharacterTier, LookLocks, Selection, TaxonomyCategory } from './types';

export interface CharacterLookState {
  tier: CharacterTier;
  selection: Selection;
  locks: LookLocks;
  styleReferenceUrl?: string;
}

export function totalSelectedCount(selection: Selection): number {
  let count = 0;
  for (const vals of Object.values(selection)) {
    count += vals.length;
  }
  return count;
}

export function canSubmitCharacter(state: CharacterLookState): boolean {
  if (isAnimalTier(state.tier)) return true;
  if (state.styleReferenceUrl && state.styleReferenceUrl.trim().length > 0) return true;
  return totalSelectedCount(state.selection) > 0;
}

/**
 * Only explicit user picks write to LookLocks.
 */
export function pickOption(
  state: CharacterLookState,
  categoryId: string,
  optionId: string,
  categories: TaxonomyCategory[] = TAXONOMY_CATEGORIES,
): CharacterLookState {
  const cat = visibleCategoriesForTier(state.tier, categories).find((c) => c.id === categoryId);
  if (!cat) return state;

  const existing = state.selection[categoryId] ?? [];
  let nextValues: string[];

  if (existing.includes(optionId)) {
    nextValues = existing.filter((id) => id !== optionId);
  } else if (cat.max <= 1) {
    nextValues = [optionId];
  } else {
    nextValues = [...existing, optionId].slice(-cat.max);
  }

  const nextSelection: Selection = { ...state.selection };
  const nextLocks: LookLocks = { ...state.locks };

  if (nextValues.length === 0) {
    delete nextSelection[categoryId];
    delete nextLocks[categoryId];
  } else {
    nextSelection[categoryId] = nextValues;
    nextLocks[categoryId] = [...nextValues];
  }

  return {
    ...state,
    selection: nextSelection,
    locks: nextLocks,
  };
}

/**
 * Applies a full preset or history record without writing any locks.
 */
export function applyLook(
  tier: CharacterTier,
  rawSelection: Selection,
  styleReferenceUrl?: string,
  categories: TaxonomyCategory[] = TAXONOMY_CATEGORIES,
): CharacterLookState {
  const visible = visibleCategoriesForTier(tier, categories);
  const validByCat = new Map(visible.map((c) => [c.id, new Set(c.options.map((o) => o.id))]));
  const cleanSelection: Selection = {};

  for (const [catId, values] of Object.entries(rawSelection)) {
    const allowed = validByCat.get(catId);
    if (!allowed) continue;
    const filtered = values.filter((v) => allowed.has(v));
    if (filtered.length > 0) cleanSelection[catId] = filtered;
  }

  return {
    tier,
    selection: cleanSelection,
    locks: {},
    styleReferenceUrl,
  };
}

export function switchTier(
  state: CharacterLookState,
  nextTier: CharacterTier,
  categories: TaxonomyCategory[] = TAXONOMY_CATEGORIES,
): { state: CharacterLookState; droppedCount: number } {
  if (state.tier === nextTier) return { state, droppedCount: 0 };

  const visible = visibleCategoriesForTier(nextTier, categories);
  const validByCat = new Map(visible.map((c) => [c.id, new Set(c.options.map((o) => o.id))]));
  const nextSelection: Selection = {};
  const nextLocks: LookLocks = {};
  let droppedCount = 0;

  for (const [catId, values] of Object.entries(state.selection)) {
    const allowed = validByCat.get(catId);
    if (!allowed) {
      droppedCount += values.length;
      continue;
    }
    const kept = values.filter((v) => allowed.has(v));
    droppedCount += values.length - kept.length;
    if (kept.length > 0) {
      nextSelection[catId] = kept;
      if (state.locks[catId]?.length) {
        nextLocks[catId] = state.locks[catId].filter((v) => allowed.has(v));
        if (nextLocks[catId].length === 0) delete nextLocks[catId];
      }
    }
  }

  return {
    state: {
      ...state,
      tier: nextTier,
      selection: nextSelection,
      locks: nextLocks,
    },
    droppedCount,
  };
}

export function rollableCategoryCount(
  state: CharacterLookState,
  categories: TaxonomyCategory[] = TAXONOMY_CATEGORIES,
): number {
  const visible = visibleCategoriesForTier(state.tier, categories);
  return visible.filter((cat) => !(state.locks[cat.id]?.length > 0)).length;
}

export function rollUnlocked(
  state: CharacterLookState,
  randomFn: () => number = Math.random,
  categories: TaxonomyCategory[] = TAXONOMY_CATEGORIES,
): { state: CharacterLookState; changedCategories: number } {
  const visible = visibleCategoriesForTier(state.tier, categories);
  const nextSelection: Selection = { ...state.selection };
  let changedCategories = 0;

  for (const cat of visible) {
    if (state.locks[cat.id]?.length) continue;
    const idx = Math.min(cat.options.length - 1, Math.floor(randomFn() * cat.options.length));
    const chosen = cat.options[idx];
    if (chosen) {
      nextSelection[cat.id] = [chosen.id];
      changedCategories += 1;
    }
  }

  return {
    state: {
      ...state,
      selection: nextSelection,
    },
    changedCategories,
  };
}

/**
 * Gateway rule: mobile/browser character sheets never send free-form briefs.
 */
export function buildCharacterRequestPayload(
  requestId: string,
  state: CharacterLookState,
) {
  return {
    request_id: requestId,
    tier: state.tier,
    selection: state.selection,
    brief: '' as const,
    ...(state.styleReferenceUrl ? { image_url: state.styleReferenceUrl } : {}),
  };
}
