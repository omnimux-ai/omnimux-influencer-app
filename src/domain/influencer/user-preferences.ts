import type { DataMode } from '@/config/env';
import { isFemaleBodyPresetId } from './body-presets';
import type { SessionRealtimeSignal } from './recommendation-events';
import {
  CONTRAST_PROBE_AESTHETIC_STYLES,
  CREATOR_ROLE_OPTIONS,
  isValidAestheticStyle,
  isValidTemplateFraming,
  normalizeCreatorRole,
  normalizeExploreTags,
  toGatewayCreatorRole,
  type AestheticStyleTag,
  type CreatorRoleId,
  type GatewayCreatorRoleId,
  type TemplateFramingTag,
} from './recommendation-taxonomy';
import type { FemaleBodyPresetId } from './types';

export const USER_PREFERENCES_SCHEMA_VERSION = 1;
export const ONBOARDING_SKIP_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_ONBOARDING_STYLE_PICKS = 3;

export type OnboardingStatus = 'pending' | 'completed' | 'skipped';

export interface UserCreatorPreferences {
  version: number;
  creatorRole: CreatorRoleId | null;
  styleTags: AestheticStyleTag[];
  inferredStyleTags?: AestheticStyleTag[];
  detectedFraming?: TemplateFramingTag | null;
  bodyPresetId: FemaleBodyPresetId | null;
  onboardingStatus: OnboardingStatus;
  completedAt?: number;
  skippedAt?: number;
  updatedAt: number;
}

export interface UserPreferencesDto {
  creator_role: GatewayCreatorRoleId | null;
  creator_track?: CreatorRoleId | null;
  style_tags: string[];
  inferred_style_tags?: string[];
  detected_framing?: TemplateFramingTag | null;
  body_preset_id: FemaleBodyPresetId | null;
  onboarding_status: OnboardingStatus;
  updated_at: string;
}

const VALID_ONBOARDING_STATUS = new Set<OnboardingStatus>(['pending', 'completed', 'skipped']);

function normalizeTimestampMs(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed);
    }
  }
  return fallback;
}

function normalizeStyleTags(raw: unknown): AestheticStyleTag[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AestheticStyleTag>();
  const out: AestheticStyleTag[] = [];
  for (const item of raw) {
    if (!isValidAestheticStyle(item)) continue;
    const tag = item.trim() as AestheticStyleTag;
    if (seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= MAX_ONBOARDING_STYLE_PICKS) break;
  }
  return out;
}

function normalizeOnboardingStatus(raw: unknown): OnboardingStatus {
  if (typeof raw === 'string' && VALID_ONBOARDING_STATUS.has(raw.trim() as OnboardingStatus)) {
    return raw.trim() as OnboardingStatus;
  }
  return 'pending';
}

export function createDefaultUserPreferences(now: number = Date.now()): UserCreatorPreferences {
  return {
    version: USER_PREFERENCES_SCHEMA_VERSION,
    creatorRole: null,
    styleTags: [],
    bodyPresetId: null,
    onboardingStatus: 'pending',
    updatedAt: Math.round(now),
  };
}

/**
 * Defensively parses persisted user creator preferences, returning null on invalid input.
 */
export function parseStoredUserPreferences(
  raw: string | null | undefined,
): UserCreatorPreferences | null {
  if (typeof raw !== 'string' || !raw.trim()) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const creatorRole = normalizeCreatorRole(parsed.creatorRole);
    const styleTags = normalizeStyleTags(parsed.styleTags);
    const inferredStyleTags = normalizeStyleTags(parsed.inferredStyleTags);
    const detectedFraming = isValidTemplateFraming(parsed.detectedFraming)
      ? (parsed.detectedFraming.trim() as TemplateFramingTag)
      : null;
    const bodyPresetId = isFemaleBodyPresetId(parsed.bodyPresetId) ? parsed.bodyPresetId : null;
    const onboardingStatus = normalizeOnboardingStatus(parsed.onboardingStatus);
    const updatedAt = normalizeTimestampMs(parsed.updatedAt, 0);
    if (updatedAt <= 0) {
      return null;
    }
    const completedAt =
      typeof parsed.completedAt === 'number' &&
      Number.isFinite(parsed.completedAt) &&
      parsed.completedAt > 0
        ? Math.round(parsed.completedAt)
        : undefined;
    const skippedAt =
      typeof parsed.skippedAt === 'number' &&
      Number.isFinite(parsed.skippedAt) &&
      parsed.skippedAt > 0
        ? Math.round(parsed.skippedAt)
        : undefined;

    return {
      version: USER_PREFERENCES_SCHEMA_VERSION,
      creatorRole,
      styleTags,
      ...(inferredStyleTags.length > 0 ? { inferredStyleTags } : {}),
      ...(detectedFraming ? { detectedFraming } : {}),
      bodyPresetId,
      onboardingStatus,
      ...(completedAt !== undefined ? { completedAt } : {}),
      ...(skippedAt !== undefined ? { skippedAt } : {}),
      updatedAt,
    };
  } catch {
    return null;
  }
}

export function toUserPreferencesDto(prefs: UserCreatorPreferences): UserPreferencesDto {
  return {
    creator_role: toGatewayCreatorRole(prefs.creatorRole),
    ...(prefs.creatorRole ? { creator_track: prefs.creatorRole } : {}),
    style_tags: [...prefs.styleTags],
    ...(prefs.inferredStyleTags && prefs.inferredStyleTags.length > 0
      ? { inferred_style_tags: [...prefs.inferredStyleTags] }
      : {}),
    ...(prefs.detectedFraming ? { detected_framing: prefs.detectedFraming } : {}),
    body_preset_id: prefs.bodyPresetId,
    onboarding_status: prefs.onboardingStatus,
    updated_at: new Date(prefs.updatedAt).toISOString(),
  };
}

export function fromUserPreferencesDto(dto: unknown): UserCreatorPreferences | null {
  if (!dto || typeof dto !== 'object' || Array.isArray(dto)) {
    return null;
  }
  const obj = dto as Record<string, unknown>;
  const creatorRole =
    normalizeCreatorRole(obj.creator_track) ?? normalizeCreatorRole(obj.creator_role);
  const styleTags = normalizeStyleTags(obj.style_tags);
  const inferredStyleTags = normalizeStyleTags(obj.inferred_style_tags);
  const detectedFraming = isValidTemplateFraming(obj.detected_framing)
    ? (obj.detected_framing.trim() as TemplateFramingTag)
    : null;
  const bodyPresetId = isFemaleBodyPresetId(obj.body_preset_id) ? obj.body_preset_id : null;
  const onboardingStatus = normalizeOnboardingStatus(obj.onboarding_status);
  const updatedAt = normalizeTimestampMs(obj.updated_at, Date.now());

  return {
    version: USER_PREFERENCES_SCHEMA_VERSION,
    creatorRole,
    styleTags,
    ...(inferredStyleTags.length > 0 ? { inferredStyleTags } : {}),
    ...(detectedFraming ? { detectedFraming } : {}),
    bodyPresetId,
    onboardingStatus,
    ...(onboardingStatus === 'completed' ? { completedAt: updatedAt } : {}),
    ...(onboardingStatus === 'skipped' ? { skippedAt: updatedAt } : {}),
    updatedAt,
  };
}

/**
 * Merges guest/local and account preferences when signing in, keeping non-pending state
 * and preferring the newer record when both are finalized.
 */
export function mergeGuestAndAccountPreferences(
  localPrefs: UserCreatorPreferences | null,
  remotePrefs: UserCreatorPreferences | null,
): UserCreatorPreferences | null {
  if (!localPrefs && !remotePrefs) return null;
  if (!localPrefs) return remotePrefs;
  if (!remotePrefs) return localPrefs;

  const localFinal = localPrefs.onboardingStatus !== 'pending';
  const remoteFinal = remotePrefs.onboardingStatus !== 'pending';

  if (localFinal && !remoteFinal) return localPrefs;
  if (!localFinal && remoteFinal) return remotePrefs;

  const winner = localPrefs.updatedAt > remotePrefs.updatedAt ? localPrefs : remotePrefs;
  const fallback = winner === localPrefs ? remotePrefs : localPrefs;
  const mergedFraming = winner.detectedFraming ?? fallback.detectedFraming;
  const mergedInferred =
    winner.inferredStyleTags && winner.inferredStyleTags.length > 0
      ? winner.inferredStyleTags
      : fallback.inferredStyleTags;
  return {
    ...winner,
    ...(mergedFraming ? { detectedFraming: mergedFraming } : {}),
    ...(mergedInferred && mergedInferred.length > 0 ? { inferredStyleTags: mergedInferred } : {}),
  };
}

export function shouldPromptCreatorOnboarding(input: {
  initialized: boolean;
  dataMode: DataMode;
  isGuest: boolean;
  hasIdentities: boolean;
  preferences: UserCreatorPreferences | null;
  dismissedInSession: boolean;
  loginGateOpen?: boolean;
  paywallOpen?: boolean;
  nowMs?: number;
}): boolean {
  if (
    !input.initialized ||
    input.dismissedInSession ||
    input.loginGateOpen ||
    input.paywallOpen ||
    input.hasIdentities
  ) {
    return false;
  }
  if (input.dataMode === 'live' && input.isGuest) {
    return false;
  }
  const prefs = input.preferences;
  if (!prefs) {
    return true;
  }
  if (prefs.onboardingStatus === 'completed') {
    return false;
  }
  if (prefs.onboardingStatus === 'skipped') {
    const nowMs = typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
    const skippedAt = prefs.skippedAt ?? prefs.updatedAt;
    if (skippedAt > 0 && nowMs - skippedAt < ONBOARDING_SKIP_COOLDOWN_MS) {
      return false;
    }
  }
  return true;
}

function getSignalWeight(eventType: SessionRealtimeSignal['event_type']): number {
  switch (eventType) {
    case 'remake_click':
    case 'preview_loop_ge2':
      return 4;
    case 'preview_complete':
      return 2.5;
    case 'template_open':
      return 1.5;
    case 'category_select':
      return 1;
    case 'quick_skip':
      return -1.5;
    case 'dislike_tag':
      return -4;
    default:
      return 0;
  }
}

export interface RankableExploreTemplate {
  id: string;
  category?: string;
  tags?: string[];
  aestheticStyle?: string;
  actionType?: string;
  framing?: TemplateFramingTag;
}

const CONTRAST_PROBE_STYLE_SET = new Set<string>(CONTRAST_PROBE_AESTHETIC_STYLES);

/**
 * Decays onboarding cold-start priors smoothly as real session interactions accumulate.
 */
export function computeOnboardingPriorDecay(meaningfulSignalCount: number): number {
  const safeCount =
    typeof meaningfulSignalCount === 'number' && Number.isFinite(meaningfulSignalCount)
      ? Math.max(0, Math.floor(meaningfulSignalCount))
      : 0;
  return 1 / (1 + 0.65 * safeCount);
}

function getEffectiveSoftStyles(prefs: UserCreatorPreferences | null | undefined): Set<string> {
  const styles = new Set<string>();
  for (const tag of prefs?.styleTags ?? []) styles.add(tag);
  for (const tag of prefs?.inferredStyleTags ?? []) styles.add(tag);
  return styles;
}

function computeFramingFitBoost(
  detectedFraming: TemplateFramingTag | null | undefined,
  templateFraming: TemplateFramingTag | undefined,
): number {
  if (!detectedFraming || !templateFraming) return 0;
  if (detectedFraming === templateFraming) return 2.4;
  if (detectedFraming === 'half_body' && templateFraming === 'closeup') return 1.0;
  if (detectedFraming === 'full_body' && templateFraming === 'half_body') return 0.8;
  return 0;
}

interface IndexedRankedTemplate<T extends RankableExploreTemplate> {
  item: T;
  score: number;
  idx: number;
  aesthetic: string;
  action: string;
}

function applyDiversityWindowIndexed<T extends RankableExploreTemplate>(
  ordered: readonly IndexedRankedTemplate<T>[],
): T[] {
  const n = ordered.length;
  if (n <= 2) {
    return ordered.map((e) => e.item);
  }
  const picked = new Uint8Array(n);
  const result: T[] = new Array(n);
  const resAesthetics: string[] = new Array(n);
  const resActions: string[] = new Array(n);
  let firstUnpicked = 0;

  for (let outIdx = 0; outIdx < n; outIdx += 1) {
    const winStart = outIdx > 3 ? outIdx - 3 : 0;
    let pickIndex = firstUnpicked;

    for (let i = firstUnpicked; i < n; i += 1) {
      if (picked[i]) continue;
      const cand = ordered[i];
      const aes = cand.aesthetic;
      const act = cand.action;

      let aestheticCount = 0;
      let actionCount = 0;
      if (aes || act) {
        for (let w = winStart; w < outIdx; w += 1) {
          if (aes && resAesthetics[w] === aes) aestheticCount += 1;
          if (act && resActions[w] === act) actionCount += 1;
        }
      }

      if (aestheticCount < 2 && actionCount < 2) {
        pickIndex = i;
        break;
      }
    }

    picked[pickIndex] = 1;
    const chosen = ordered[pickIndex];
    result[outIdx] = chosen.item;
    resAesthetics[outIdx] = chosen.aesthetic;
    resActions[outIdx] = chosen.action;

    while (firstUnpicked < n && picked[firstUnpicked]) {
      firstUnpicked += 1;
    }
  }

  return result;
}

/**
 * Deterministically ranks templates locally using onboarding preferences and session signals,
 * applying a sliding 4-card diversity constraint (<= 2 same aestheticStyle / actionType).
 */
export function rankTemplatesLocallyByPreferences<T extends RankableExploreTemplate>(
  templates: readonly T[],
  opts: {
    preferences?: UserCreatorPreferences | null;
    sessionSignals?: readonly SessionRealtimeSignal[];
    dislikedTemplateIds?: readonly string[];
    favoriteTemplates?: readonly RankableExploreTemplate[];
  } = {},
): T[] {
  const dislikedIds = opts.dislikedTemplateIds;
  const dislikedSet =
    dislikedIds && dislikedIds.length > 0
      ? new Set(dislikedIds.map((id) => id.trim()).filter(Boolean))
      : null;

  const preferredStyles = getEffectiveSoftStyles(opts.preferences);
  const roleOption = opts.preferences?.creatorRole
    ? CREATOR_ROLE_OPTIONS.find((r) => r.id === opts.preferences?.creatorRole)
    : undefined;
  const preferredCategories =
    roleOption && roleOption.preferredCategories.length > 0
      ? new Set<string>(roleOption.preferredCategories)
      : null;
  const preferredActions =
    roleOption && roleOption.defaultActions.length > 0
      ? new Set<string>(roleOption.defaultActions)
      : null;
  const detectedFraming = opts.preferences?.detectedFraming ?? null;

  const signalTagWeights = new Map<string, number>();
  const signalCategoryWeights = new Map<string, number>();
  let dislikedTemplatesFromSignals: Set<string> | null = null;

  const hasAuthoritativeFavorites = Array.isArray(opts.favoriteTemplates);
  const activeFavoritesById = new Map<string, RankableExploreTemplate>();
  if (hasAuthoritativeFavorites && opts.favoriteTemplates) {
    for (let i = 0; i < opts.favoriteTemplates.length; i += 1) {
      const fav = opts.favoriteTemplates[i];
      const id = fav.id?.trim();
      if (id) activeFavoritesById.set(id, fav);
    }
  }

  const signals = opts.sessionSignals;
  let meaningfulSignalRawCount = 0;
  let signalFavoriteStates: Map<string, { active: boolean; sig: SessionRealtimeSignal }> | null =
    null;

  if (signals && signals.length > 0) {
    for (let i = 0; i < signals.length; i += 1) {
      const sig = signals[i];
      const et = sig.event_type;
      if (et === 'dislike_template' && sig.template_id) {
        if (!dislikedTemplatesFromSignals) dislikedTemplatesFromSignals = new Set();
        dislikedTemplatesFromSignals.add(sig.template_id.trim());
        continue;
      }
      if ((et === 'template_favorite' || et === 'template_unfavorite') && sig.template_id) {
        if (!hasAuthoritativeFavorites) {
          if (!signalFavoriteStates) signalFavoriteStates = new Map();
          signalFavoriteStates.set(sig.template_id.trim(), {
            active: et === 'template_favorite',
            sig,
          });
        }
        continue;
      }
      if (et !== 'category_select') {
        meaningfulSignalRawCount += 1;
      }
      const weight = getSignalWeight(et);
      if (weight === 0) continue;
      if (sig.category) {
        const cat = sig.category.trim().toLowerCase();
        if (cat) {
          signalCategoryWeights.set(cat, (signalCategoryWeights.get(cat) ?? 0) + weight);
        }
      }
      if (sig.tags && sig.tags.length > 0) {
        const normTags = normalizeExploreTags(sig.tags);
        for (let t = 0; t < normTags.length; t += 1) {
          const tag = normTags[t];
          signalTagWeights.set(tag, (signalTagWeights.get(tag) ?? 0) + weight);
        }
      }
    }
  }

  if (!hasAuthoritativeFavorites && signalFavoriteStates) {
    for (const [id, entry] of signalFavoriteStates.entries()) {
      if (entry.active) {
        activeFavoritesById.set(id, {
          id,
          category: entry.sig.category,
          tags: entry.sig.tags,
        });
      }
    }
  }

  // Filter candidates once, checking both disliked lists.
  const visibleCandidates: T[] = [];
  for (let i = 0; i < templates.length; i += 1) {
    const item = templates[i];
    if (dislikedSet && dislikedSet.has(item.id)) continue;
    if (dislikedTemplatesFromSignals && dislikedTemplatesFromSignals.has(item.id)) continue;
    visibleCandidates.push(item);
  }
  if (visibleCandidates.length <= 1) {
    return visibleCandidates;
  }

  // Pre-aggregate favorite affinity totals across all favorites in O(F * T).
  // Since all per-favorite weights are positive integers, subtracting the item's own
  // contribution before applying Math.min(CAP, ...) is identical to skipping self in the loop.
  const hasFavorites = activeFavoritesById.size > 0;
  const totalFavCatCounts = hasFavorites ? new Map<string, number>() : null;
  const totalFavTagWeights = hasFavorites ? new Map<string, number>() : null;
  const favSelfBoostById = hasFavorites
    ? new Map<string, { cat: string; tagWeights: Map<string, number> }>()
    : null;

  if (hasFavorites && totalFavCatCounts && totalFavTagWeights && favSelfBoostById) {
    for (const [id, fav] of activeFavoritesById.entries()) {
      const tagWeights = new Map<string, number>();
      const favCat = fav.category ? fav.category.trim().toLowerCase() : '';
      const favAesthetic = fav.aestheticStyle ? fav.aestheticStyle.trim().toLowerCase() : '';
      const favAction = fav.actionType ? fav.actionType.trim().toLowerCase() : '';

      if (favCat) {
        totalFavCatCounts.set(favCat, (totalFavCatCounts.get(favCat) ?? 0) + 1);
      }
      if (favAesthetic) {
        tagWeights.set(favAesthetic, 5);
        totalFavTagWeights.set(favAesthetic, (totalFavTagWeights.get(favAesthetic) ?? 0) + 5);
      }
      if (favAction && favAction !== favAesthetic) {
        tagWeights.set(favAction, 5);
        totalFavTagWeights.set(favAction, (totalFavTagWeights.get(favAction) ?? 0) + 5);
      }
      if (fav.tags && fav.tags.length > 0) {
        const normTags = normalizeExploreTags(fav.tags);
        for (let t = 0; t < normTags.length; t += 1) {
          const tag = normTags[t];
          if (tag === favAesthetic || tag === favAction) continue;
          tagWeights.set(tag, 2);
          totalFavTagWeights.set(tag, (totalFavTagWeights.get(tag) ?? 0) + 2);
        }
      }
      favSelfBoostById.set(id, { cat: favCat, tagWeights });
    }
  }

  const meaningfulSignalCount = meaningfulSignalRawCount + activeFavoritesById.size;
  const priorDecay = computeOnboardingPriorDecay(meaningfulSignalCount);
  const useContrastProbes =
    Boolean(opts.preferences?.creatorRole || preferredStyles.size > 0) &&
    meaningfulSignalCount < 4;
  const hasPreferredStyles = preferredStyles.size > 0;
  const hasSignalTags = signalTagWeights.size > 0;
  const hasSignalCats = signalCategoryWeights.size > 0;

  const scored: IndexedRankedTemplate<T>[] = new Array(visibleCandidates.length);
  const tagSet = new Set<string>();

  for (let idx = 0; idx < visibleCandidates.length; idx += 1) {
    const item = visibleCandidates[idx];
    let score = 0;
    const itemAesthetic = item.aestheticStyle ? item.aestheticStyle.trim().toLowerCase() : '';
    const itemAction = item.actionType ? item.actionType.trim().toLowerCase() : '';
    const itemCat = item.category ? item.category.trim().toLowerCase() : '';

    tagSet.clear();
    if (item.tags && item.tags.length > 0) {
      const normTags = normalizeExploreTags(item.tags);
      for (let t = 0; t < normTags.length; t += 1) {
        tagSet.add(normTags[t]);
      }
    }
    if (itemAesthetic) tagSet.add(itemAesthetic);
    if (itemAction) tagSet.add(itemAction);

    // Onboarding soft priors decay as real session signals take over.
    let priorBoost = 0;
    if (hasPreferredStyles) {
      for (const style of preferredStyles) {
        if (itemAesthetic === style || tagSet.has(style)) {
          priorBoost += 6;
        }
      }
    }
    if (itemCat && preferredCategories && preferredCategories.has(itemCat)) {
      priorBoost += 2.5;
    }
    if (itemAction && preferredActions && preferredActions.has(itemAction)) {
      priorBoost += 1.4;
    }
    score += priorBoost * priorDecay;

    score += computeFramingFitBoost(detectedFraming, item.framing);

    if (
      useContrastProbes &&
      itemAesthetic &&
      CONTRAST_PROBE_STYLE_SET.has(itemAesthetic) &&
      !preferredStyles.has(itemAesthetic)
    ) {
      score += 1.6;
    }

    if (itemCat && hasSignalCats) {
      score += signalCategoryWeights.get(itemCat) ?? 0;
    }
    if (hasSignalTags) {
      for (const tag of tagSet) {
        const w = signalTagWeights.get(tag);
        if (w !== undefined) score += w;
      }
    }

    if (hasFavorites && totalFavCatCounts && totalFavTagWeights && favSelfBoostById) {
      const selfBoost = favSelfBoostById.get(item.id);
      if (itemCat) {
        const rawCatCount =
          (totalFavCatCounts.get(itemCat) ?? 0) - (selfBoost && selfBoost.cat === itemCat ? 1 : 0);
        if (rawCatCount > 0) {
          score += Math.min(6, rawCatCount * 2);
        }
      }
      for (const tag of tagSet) {
        const rawTotal = totalFavTagWeights.get(tag);
        if (rawTotal === undefined) continue;
        const selfWeight = selfBoost ? (selfBoost.tagWeights.get(tag) ?? 0) : 0;
        const net = rawTotal - selfWeight;
        if (net > 0) {
          score += Math.min(10, net);
        }
      }
      if (selfBoost !== undefined) {
        score -= 0.4;
      }
    }

    scored[idx] = { item, score, idx, aesthetic: itemAesthetic, action: itemAction };
  }

  scored.sort((a, b) => {
    if (a.score !== b.score) {
      return b.score - a.score;
    }
    return a.idx - b.idx;
  });

  return applyDiversityWindowIndexed(scored);
}

export interface OnboardingAhaTemplatePick<T extends RankableExploreTemplate> {
  template: T;
  kind: 'fit' | 'contrast';
}

/**
 * Selects up to 4 portrait-ready onboarding recommendations:
 * 2 fit templates matching track/framing/soft style + 2 distinct high-conversion contrast probes.
 */
export function selectOnboardingAhaTemplates<T extends RankableExploreTemplate>(
  templates: readonly T[],
  opts: {
    preferences?: UserCreatorPreferences | null;
    dislikedTemplateIds?: readonly string[];
  } = {},
): OnboardingAhaTemplatePick<T>[] {
  const ranked = rankTemplatesLocallyByPreferences(templates, {
    preferences: opts.preferences,
    dislikedTemplateIds: opts.dislikedTemplateIds,
  });
  if (ranked.length === 0) return [];

  const softStyles = getEffectiveSoftStyles(opts.preferences);
  const detectedFraming = opts.preferences?.detectedFraming ?? null;
  const roleOption = opts.preferences?.creatorRole
    ? CREATOR_ROLE_OPTIONS.find((r) => r.id === opts.preferences?.creatorRole)
    : undefined;
  const preferredCategories = new Set<string>(roleOption?.preferredCategories ?? []);

  const isContrastCandidate = (item: T) => {
    const aes = item.aestheticStyle?.trim().toLowerCase() ?? '';
    return Boolean(aes && CONTRAST_PROBE_STYLE_SET.has(aes) && !softStyles.has(aes));
  };

  const isDirectFitCandidate = (item: T) => {
    const aes = item.aestheticStyle?.trim().toLowerCase() ?? '';
    const cat = item.category?.trim().toLowerCase() ?? '';
    if (aes && softStyles.has(aes)) return true;
    if (detectedFraming && item.framing === detectedFraming && !isContrastCandidate(item)) return true;
    if (cat && preferredCategories.has(cat) && !isContrastCandidate(item)) return true;
    return false;
  };

  const fits: T[] = [];
  const usedIds = new Set<string>();
  for (const item of ranked) {
    if (fits.length >= 2) break;
    if (!isContrastCandidate(item) && isDirectFitCandidate(item)) {
      fits.push(item);
      usedIds.add(item.id);
    }
  }
  for (const item of ranked) {
    if (fits.length >= 2) break;
    if (!usedIds.has(item.id) && !isContrastCandidate(item)) {
      fits.push(item);
      usedIds.add(item.id);
    }
  }

  const contrasts: T[] = [];
  const contrastStyles = new Set<string>();
  for (const item of ranked) {
    if (contrasts.length >= 2) break;
    if (usedIds.has(item.id)) continue;
    const aes = item.aestheticStyle?.trim().toLowerCase() ?? '';
    if (isContrastCandidate(item) && (!aes || !contrastStyles.has(aes))) {
      contrasts.push(item);
      usedIds.add(item.id);
      if (aes) contrastStyles.add(aes);
    }
  }

  const picks: OnboardingAhaTemplatePick<T>[] = [
    ...fits.map((template) => ({ template, kind: 'fit' as const })),
    ...contrasts.map((template) => ({ template, kind: 'contrast' as const })),
  ];
  for (const item of ranked) {
    if (picks.length >= 4) break;
    if (!usedIds.has(item.id)) {
      picks.push({ template: item, kind: isContrastCandidate(item) ? 'contrast' : 'fit' });
      usedIds.add(item.id);
    }
  }
  return picks.slice(0, 4);
}
