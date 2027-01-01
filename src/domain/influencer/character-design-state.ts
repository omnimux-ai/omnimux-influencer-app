import type { AppLocale } from './app-edition';
import {
  CN_CHARACTER_CLOUD_SLOTS,
  CN_CHARACTER_DESIGN_TAXONOMY,
  isCnCharacterCloudSlot,
  isCnCloudPlaceholderOptionId,
  type CharacterDesignCloudRef,
  type CnCharacterCloudSlot,
  type CnCharacterDesignPreset,
} from './character-design-cn';
import {
  FALLBACK_CHARACTER_DESIGN_TAXONOMY,
  getCharacterOptionLabel,
  getCharacterTierLabel,
  getOrderedCategoriesForCharacterTier,
  isCharacterAnimalTier,
  type CharacterDesignCategory,
  type CharacterDesignPreset,
  type CharacterDesignTaxonomy,
} from './character-design-taxonomy';
import { isLiveAccountScope, type IdentityStorageScope } from './identity-scope';
import { quoteCharacterCredits } from './pricing';
import type { CharacterTier, Selection } from './types';

export const DEFAULT_CHARACTER_DESIGN_CREDITS_FALLBACK = 4;

export interface CharacterDesignRefPhoto {
  uri: string | number;
  remoteUrl?: string;
  remoteFileId?: string;
  remoteExpiresAt?: number;
  meta?: { bytes?: number; mimeType?: string };
}

export interface CharacterDesignDraftState {
  tier: CharacterTier;
  selection: Selection;
  locks: Record<string, boolean>;
  refPhoto: CharacterDesignRefPhoto | null;
  cloudRefs?: Partial<Record<CnCharacterCloudSlot, CharacterDesignCloudRef>>;
  presetHint?: string;
}

export type CharacterReferenceImage = {
  uri: string;
  bytes?: number;
  mimeType?: string;
};

/** Only the open guest editor may carry local picks through its sign-in prompt. */
export function canKeepCharacterEditor(
  previous: IdentityStorageScope,
  next: IdentityStorageScope,
): boolean {
  return previous === next || (previous === 'guest' && isLiveAccountScope(next));
}

export function applyCharacterDesignReference(
  state: CharacterDesignDraftState,
  image: CharacterReferenceImage,
): CharacterDesignDraftState {
  return {
    ...state,
    refPhoto: {
      uri: image.uri,
      meta: { bytes: image.bytes, mimeType: image.mimeType },
    },
  };
}

const DEFAULT_FEMALE_SELECTION_CANDIDATES: Selection = {
  gender: ['female'],
  ethnicity_origin_base: ['east_asian'],
  age: ['adult'],
  hair: ['hair_long'],
  hair_colour: ['hc_black'],
  aesthetic: ['casual'],
};

const DEFAULT_CN_SELECTION: Selection = {
  body_type: ['slim'],
  hair_colour: ['hc_black'],
  skin_tone: ['st_fair'],
  age: ['light_mature'],
};

/**
 * Builds the default CN domestic women-only character design starting state.
 */
export function createInitialCnCharacterDesignState(): CharacterDesignDraftState {
  return {
    tier: 'normal',
    selection: sanitizeSelectionForTier('normal', DEFAULT_CN_SELECTION, CN_CHARACTER_DESIGN_TAXONOMY),
    locks: {},
    refPhoto: null,
    cloudRefs: {},
  };
}

export function isDraftCompatibleWithTaxonomy(
  draft: CharacterDesignDraftState,
  taxonomy: CharacterDesignTaxonomy,
): boolean {
  const validCatIds = new Set(taxonomy.categories.map((c) => c.id));
  for (const catId of Object.keys(draft.selection)) {
    if (!validCatIds.has(catId)) return false;
  }
  return true;
}

function sanitizeSelectionForTier(
  tier: CharacterTier,
  rawSelection: Selection,
  taxonomy: CharacterDesignTaxonomy,
): Selection {
  const visible = getOrderedCategoriesForCharacterTier(tier, taxonomy);
  const validByCat = new Map(visible.map((cat) => [cat.id, new Set(cat.options.map((o) => o.id))]));
  const cleaned: Selection = {};

  for (const [catId, vals] of Object.entries(rawSelection)) {
    const allowed = validByCat.get(catId);
    if (!allowed || !Array.isArray(vals)) continue;
    const cat = visible.find((c) => c.id === catId);
    const max = cat?.max ?? 1;
    const kept = vals.filter((id) => allowed.has(id));
    if (kept.length > 0) {
      cleaned[catId] = kept.slice(-max);
    }
  }
  return cleaned;
}

/**
 * Builds the default normal-tier female starting state filtered against the active taxonomy.
 */
export function createInitialCharacterDesignState(
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
): CharacterDesignDraftState {
  const selection = sanitizeSelectionForTier('normal', DEFAULT_FEMALE_SELECTION_CANDIDATES, taxonomy);
  return {
    tier: 'normal',
    selection,
    locks: selection.gender?.length ? { gender: true } : {},
    refPhoto: null,
  };
}

export function getVisibleCharacterCategory(
  tier: CharacterTier,
  categoryId: string,
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
): CharacterDesignCategory | null {
  return getOrderedCategoriesForCharacterTier(tier, taxonomy).find((cat) => cat.id === categoryId) ?? null;
}

export function countSelectedCharacterTraits(
  state: Pick<CharacterDesignDraftState, 'tier' | 'selection' | 'cloudRefs'>,
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
): number {
  const visibleIds = new Set(getOrderedCategoriesForCharacterTier(state.tier, taxonomy).map((c) => c.id));
  let count = 0;
  for (const [catId, vals] of Object.entries(state.selection)) {
    if (!visibleIds.has(catId) || !Array.isArray(vals)) continue;
    count += vals.filter((id) => !isCnCloudPlaceholderOptionId(id)).length;
  }
  if (state.cloudRefs) {
    for (const slot of CN_CHARACTER_CLOUD_SLOTS) {
      if (state.cloudRefs[slot] && visibleIds.has(slot)) {
        count += 1;
      }
    }
  }
  return count;
}

export function countLockedCharacterCategories(
  state: Pick<CharacterDesignDraftState, 'tier' | 'locks'>,
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
): number {
  return getOrderedCategoriesForCharacterTier(state.tier, taxonomy).filter((cat) => Boolean(state.locks[cat.id])).length;
}

export function switchCharacterDesignTier(
  state: CharacterDesignDraftState,
  nextTier: CharacterTier,
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
): { state: CharacterDesignDraftState; droppedCount: number } {
  if (state.tier === nextTier) {
    return { state, droppedCount: 0 };
  }

  const visible = getOrderedCategoriesForCharacterTier(nextTier, taxonomy);
  const validByCat = new Map(visible.map((cat) => [cat.id, new Set(cat.options.map((o) => o.id))]));
  const nextSelection: Selection = {};
  const nextLocks: Record<string, boolean> = {};
  let droppedCount = 0;

  for (const [catId, vals] of Object.entries(state.selection)) {
    const allowed = validByCat.get(catId);
    if (!allowed) {
      droppedCount += vals.length;
      continue;
    }
    const kept = vals.filter((id) => allowed.has(id));
    droppedCount += vals.length - kept.length;
    if (kept.length > 0) {
      nextSelection[catId] = kept;
      if (state.locks[catId]) {
        nextLocks[catId] = true;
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

/**
 * Toggles an option pick. Explicit user picks write the category lock; clearing the last pick releases it.
 */
export function toggleCharacterDesignOption(
  state: CharacterDesignDraftState,
  categoryId: string,
  optionId: string,
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
): { state: CharacterDesignDraftState; replacedOldest: boolean } {
  const cat = getVisibleCharacterCategory(state.tier, categoryId, taxonomy);
  if (!cat || !cat.options.some((opt) => opt.id === optionId)) {
    return { state, replacedOldest: false };
  }

  const existing = state.selection[categoryId] ?? [];
  let nextVals: string[];
  let replacedOldest = false;

  if (existing.includes(optionId)) {
    nextVals = existing.filter((id) => id !== optionId);
  } else if (cat.max <= 1) {
    nextVals = [optionId];
  } else if (existing.length >= cat.max) {
    nextVals = [...existing.slice(existing.length - cat.max + 1), optionId];
    replacedOldest = true;
  } else {
    nextVals = [...existing, optionId];
  }

  const nextSelection: Selection = { ...state.selection };
  const nextLocks: Record<string, boolean> = { ...state.locks };

  if (nextVals.length === 0) {
    delete nextSelection[categoryId];
    delete nextLocks[categoryId];
  } else {
    nextSelection[categoryId] = nextVals;
    nextLocks[categoryId] = true;
  }

  return {
    state: {
      ...state,
      selection: nextSelection,
      locks: nextLocks,
    },
    replacedOldest,
  };
}

/**
 * Toggles a CN domestic cloud asset selection (hair/makeup/costume/accessory).
 * Explicit selection locks the slot; deselecting releases it.
 */
export function toggleCharacterDesignCloudRef(
  state: CharacterDesignDraftState,
  ref: CharacterDesignCloudRef,
): { state: CharacterDesignDraftState; selected: boolean } {
  const current = state.cloudRefs?.[ref.slot];
  const nextCloudRefs: Partial<Record<CnCharacterCloudSlot, CharacterDesignCloudRef>> = {
    ...(state.cloudRefs ?? {}),
  };
  const nextLocks: Record<string, boolean> = { ...state.locks };
  let selected = false;

  if (current && current.assetId === ref.assetId) {
    delete nextCloudRefs[ref.slot];
    delete nextLocks[ref.slot];
  } else {
    nextCloudRefs[ref.slot] = ref;
    nextLocks[ref.slot] = true;
    selected = true;
  }

  return {
    state: {
      ...state,
      cloudRefs: nextCloudRefs,
      locks: nextLocks,
      ...(selected ? { presetHint: undefined } : {}),
    },
    selected,
  };
}

export function clearCharacterDesignCategory(
  state: CharacterDesignDraftState,
  categoryId: string,
): CharacterDesignDraftState {
  const hasCloud = isCnCharacterCloudSlot(categoryId) && Boolean(state.cloudRefs?.[categoryId]);
  if (!state.selection[categoryId] && !state.locks[categoryId] && !hasCloud) {
    return state;
  }
  const nextSelection: Selection = { ...state.selection };
  const nextLocks: Record<string, boolean> = { ...state.locks };
  delete nextSelection[categoryId];
  delete nextLocks[categoryId];
  const nextCloudRefs =
    isCnCharacterCloudSlot(categoryId) && state.cloudRefs
      ? { ...state.cloudRefs }
      : state.cloudRefs;
  if (isCnCharacterCloudSlot(categoryId) && nextCloudRefs) {
    delete nextCloudRefs[categoryId];
  }
  return {
    ...state,
    selection: nextSelection,
    locks: nextLocks,
    ...(nextCloudRefs !== state.cloudRefs ? { cloudRefs: nextCloudRefs } : {}),
  };
}

export function toggleCharacterDesignLock(
  state: CharacterDesignDraftState,
  categoryId: string,
): CharacterDesignDraftState {
  const nextLocks: Record<string, boolean> = { ...state.locks };
  if (nextLocks[categoryId]) {
    delete nextLocks[categoryId];
  } else {
    nextLocks[categoryId] = true;
  }
  return {
    ...state,
    locks: nextLocks,
  };
}

export function rollUnlockedCharacterDesign(
  state: CharacterDesignDraftState,
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
  randomFn: () => number = Math.random,
  cloudPoolBySlot?: Partial<Record<CnCharacterCloudSlot, readonly CharacterDesignCloudRef[]>>,
): { state: CharacterDesignDraftState; changedCategories: number } {
  const visible = getOrderedCategoriesForCharacterTier(state.tier, taxonomy);
  const nextSelection: Selection = { ...state.selection };
  const nextCloudRefs: Partial<Record<CnCharacterCloudSlot, CharacterDesignCloudRef>> = {
    ...(state.cloudRefs ?? {}),
  };
  let changedCategories = 0;

  for (const cat of visible) {
    if (state.locks[cat.id]) continue;
    if (isCnCharacterCloudSlot(cat.id) && cat.options.every((o) => isCnCloudPlaceholderOptionId(o.id))) {
      const pool = cloudPoolBySlot?.[cat.id];
      if (!pool || pool.length === 0) continue;
      const rawIdx = Math.floor(randomFn() * pool.length);
      const idx = Math.max(0, Math.min(pool.length - 1, rawIdx));
      const chosenRef = pool[idx];
      if (chosenRef) {
        nextCloudRefs[cat.id] = chosenRef;
        changedCategories += 1;
      }
      continue;
    }
    const realOptions = cat.options.filter((o) => !isCnCloudPlaceholderOptionId(o.id));
    if (realOptions.length === 0) continue;
    const rawIdx = Math.floor(randomFn() * realOptions.length);
    const idx = Math.max(0, Math.min(realOptions.length - 1, rawIdx));
    const chosen = realOptions[idx];
    if (chosen) {
      nextSelection[cat.id] = [chosen.id];
      changedCategories += 1;
    }
  }

  return {
    state: {
      ...state,
      selection: nextSelection,
      ...(Object.keys(nextCloudRefs).length > 0 || state.cloudRefs ? { cloudRefs: nextCloudRefs } : {}),
    },
    changedCategories,
  };
}

/**
 * Applies a curated preset without setting category locks so subsequent random rolls remain flexible.
 */
export function applyCharacterDesignPreset(
  preset: CharacterDesignPreset | CnCharacterDesignPreset,
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
): CharacterDesignDraftState {
  const presetHint =
    'presetPromptHintZh' in preset && preset.presetPromptHintZh
      ? preset.presetPromptHintZh
      : undefined;
  return {
    tier: preset.tier,
    selection: sanitizeSelectionForTier(preset.tier, preset.selection, taxonomy),
    locks: {},
    refPhoto: null,
    cloudRefs: {},
    ...(presetHint ? { presetHint } : {}),
  };
}

export function canSubmitCharacterDesign(
  state: Pick<CharacterDesignDraftState, 'tier' | 'selection' | 'refPhoto' | 'cloudRefs'>,
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
): boolean {
  if (isCharacterAnimalTier(state.tier)) return true;
  if (state.refPhoto) return true;
  return countSelectedCharacterTraits(state, taxonomy) > 0;
}

export function quoteCharacterDesignCredits(params: {
  dataMode: 'mock' | 'live';
  pricingConfig: { characterUnitPriceUsd: number; groupRatio: number };
}): number {
  const ratio = params.dataMode === 'mock' ? 1 : params.pricingConfig.groupRatio;
  const quoted = quoteCharacterCredits(params.pricingConfig.characterUnitPriceUsd, ratio);
  return quoted ? Math.round(quoted.credits * 100) / 100 : DEFAULT_CHARACTER_DESIGN_CREDITS_FALLBACK;
}

export function buildCharacterDesignTaskTitle(
  state: Pick<CharacterDesignDraftState, 'tier' | 'selection'>,
  taxonomy: CharacterDesignTaxonomy = FALLBACK_CHARACTER_DESIGN_TAXONOMY,
  locale: AppLocale = 'zh-CN',
): string {
  const breedId = state.selection.animal_breed?.[0];
  if (isCharacterAnimalTier(state.tier) && breedId) {
    const breedCat = getVisibleCharacterCategory(state.tier, 'animal_breed', taxonomy);
    const breedOpt = breedCat?.options.find((o) => o.id === breedId);
    if (breedOpt) {
      return getCharacterOptionLabel(breedOpt, locale);
    }
  }
  const tierMeta = taxonomy.tiers.find((t) => t.id === state.tier);
  const tierLabel = tierMeta ? getCharacterTierLabel(tierMeta, locale) : state.tier;
  return locale === 'en' ? `${tierLabel} Character` : `${tierLabel}角色`;
}

/**
 * Compiles the Gateway POST /api/influencer/v1/characters payload (never sends free-form brief).
 */
export function buildCharacterDesignPayload(
  requestId: string,
  state: Pick<CharacterDesignDraftState, 'tier' | 'selection'>,
  uploadedImageUrl?: string,
) {
  return {
    request_id: requestId,
    surface: 'app' as const,
    tier: state.tier,
    selection: state.selection,
    brief: '' as const,
    ...(uploadedImageUrl ? { image_url: uploadedImageUrl } : {}),
  };
}
