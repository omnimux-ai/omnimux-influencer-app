import type { DataMode } from '@/config/env';
import { isFemaleBodyPresetId } from './identity-module';
import type { SessionRealtimeSignal } from './recommendation-events';
import {
  CREATOR_ROLE_OPTIONS,
  isValidAestheticStyle,
  isValidCreatorRole,
  normalizeExploreTags,
  type AestheticStyleTag,
  type CreatorRoleId,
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
  bodyPresetId: FemaleBodyPresetId | null;
  onboardingStatus: OnboardingStatus;
  completedAt?: number;
  skippedAt?: number;
  updatedAt: number;
}

export interface UserPreferencesDto {
  creator_role: CreatorRoleId | null;
  style_tags: string[];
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
    const creatorRole = isValidCreatorRole(parsed.creatorRole) ? parsed.creatorRole : null;
    const styleTags = normalizeStyleTags(parsed.styleTags);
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
    creator_role: prefs.creatorRole,
    style_tags: [...prefs.styleTags],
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
  const creatorRole = isValidCreatorRole(obj.creator_role) ? obj.creator_role : null;
  const styleTags = normalizeStyleTags(obj.style_tags);
  const bodyPresetId = isFemaleBodyPresetId(obj.body_preset_id) ? obj.body_preset_id : null;
  const onboardingStatus = normalizeOnboardingStatus(obj.onboarding_status);
  const updatedAt = normalizeTimestampMs(obj.updated_at, Date.now());

  return {
    version: USER_PREFERENCES_SCHEMA_VERSION,
    creatorRole,
    styleTags,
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

  return localPrefs.updatedAt > remotePrefs.updatedAt ? localPrefs : remotePrefs;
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
}

function applyDiversityWindow<T extends RankableExploreTemplate>(ordered: T[]): T[] {
  const remaining = [...ordered];
  const result: T[] = [];

  while (remaining.length > 0) {
    const window = result.slice(-3);
    let pickIndex = 0;

    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const aesthetic = candidate.aestheticStyle?.trim().toLowerCase() ?? '';
      const action = candidate.actionType?.trim().toLowerCase() ?? '';

      const aestheticCount = aesthetic
        ? window.filter((item) => (item.aestheticStyle?.trim().toLowerCase() ?? '') === aesthetic).length
        : 0;
      const actionCount = action
        ? window.filter((item) => (item.actionType?.trim().toLowerCase() ?? '') === action).length
        : 0;

      if (aestheticCount < 2 && actionCount < 2) {
        pickIndex = i;
        break;
      }
    }

    const [picked] = remaining.splice(pickIndex, 1);
    result.push(picked);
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
  const dislikedSet = new Set(
    (opts.dislikedTemplateIds ?? []).map((id) => id.trim()).filter(Boolean),
  );
  const candidates = templates.filter((item) => !dislikedSet.has(item.id));
  if (candidates.length <= 1) {
    return candidates;
  }

  const preferredStyles = new Set<string>(opts.preferences?.styleTags ?? []);
  const roleOption = opts.preferences?.creatorRole
    ? CREATOR_ROLE_OPTIONS.find((r) => r.id === opts.preferences?.creatorRole)
    : undefined;
  const preferredCategories = new Set<string>(roleOption?.preferredCategories ?? []);

  const signalTagWeights = new Map<string, number>();
  const signalCategoryWeights = new Map<string, number>();
  const dislikedTemplatesFromSignals = new Set<string>();

  const hasAuthoritativeFavorites = Array.isArray(opts.favoriteTemplates);
  const activeFavoritesById = new Map<string, RankableExploreTemplate>();
  for (const fav of opts.favoriteTemplates ?? []) {
    const id = fav.id?.trim();
    if (id) {
      activeFavoritesById.set(id, fav);
    }
  }

  const signalFavoriteStates = new Map<string, { active: boolean; sig: SessionRealtimeSignal }>();
  for (const sig of opts.sessionSignals ?? []) {
    if (sig.event_type === 'dislike_template' && sig.template_id) {
      dislikedTemplatesFromSignals.add(sig.template_id.trim());
      continue;
    }
    if (
      (sig.event_type === 'template_favorite' || sig.event_type === 'template_unfavorite') &&
      sig.template_id
    ) {
      if (!hasAuthoritativeFavorites) {
        signalFavoriteStates.set(sig.template_id.trim(), {
          active: sig.event_type === 'template_favorite',
          sig,
        });
      }
      continue;
    }
    const weight = getSignalWeight(sig.event_type);
    if (weight === 0) continue;
    if (sig.category?.trim()) {
      const cat = sig.category.trim().toLowerCase();
      signalCategoryWeights.set(cat, (signalCategoryWeights.get(cat) ?? 0) + weight);
    }
    for (const tag of normalizeExploreTags(sig.tags ?? [])) {
      signalTagWeights.set(tag, (signalTagWeights.get(tag) ?? 0) + weight);
    }
  }

  if (!hasAuthoritativeFavorites) {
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

  const computeFavoriteBoost = (fav: RankableExploreTemplate) => {
    const tagWeights = new Map<string, number>();
    const favCat = fav.category?.trim().toLowerCase() ?? '';
    const favAesthetic = fav.aestheticStyle?.trim().toLowerCase() ?? '';
    const favAction = fav.actionType?.trim().toLowerCase() ?? '';
    const strongTags = new Set<string>();
    if (favAesthetic) {
      strongTags.add(favAesthetic);
      tagWeights.set(favAesthetic, 5);
    }
    if (favAction && favAction !== favAesthetic) {
      strongTags.add(favAction);
      tagWeights.set(favAction, 5);
    }
    for (const tag of normalizeExploreTags(fav.tags ?? [])) {
      if (strongTags.has(tag)) continue;
      tagWeights.set(tag, 2);
    }
    return { cat: favCat, tagWeights };
  };

  const favoriteBoosts = Array.from(activeFavoritesById.entries()).map(([id, fav]) => ({
    id,
    ...computeFavoriteBoost(fav),
  }));

  const visibleCandidates = candidates.filter((item) => !dislikedTemplatesFromSignals.has(item.id));
  const scored = visibleCandidates.map((item, idx) => {
    let score = 0;
    const itemAesthetic = item.aestheticStyle?.trim().toLowerCase() ?? '';
    const itemAction = item.actionType?.trim().toLowerCase() ?? '';
    const itemCat = item.category?.trim().toLowerCase() ?? '';
    const itemTags = new Set(normalizeExploreTags(item.tags ?? []));
    if (itemAesthetic) itemTags.add(itemAesthetic);
    if (itemAction) itemTags.add(itemAction);

    for (const style of preferredStyles) {
      if (itemAesthetic === style || itemTags.has(style)) {
        score += 6;
      }
    }
    if (itemCat && preferredCategories.has(itemCat)) {
      score += 2.5;
    }
    if (itemCat) {
      score += signalCategoryWeights.get(itemCat) ?? 0;
    }
    for (const tag of itemTags) {
      score += signalTagWeights.get(tag) ?? 0;
    }

    // Aggregate favorite affinity from OTHER saved templates so an already-favorited item
    // never boosts itself above fresh similar candidates in the recommended feed.
    const favTagTotals = new Map<string, number>();
    let favCatTotal = 0;
    for (const boost of favoriteBoosts) {
      if (boost.id === item.id) continue;
      if (itemCat && boost.cat === itemCat) {
        favCatTotal = Math.min(6, favCatTotal + 2);
      }
      for (const [tag, weight] of boost.tagWeights.entries()) {
        if (!itemTags.has(tag)) continue;
        favTagTotals.set(tag, Math.min(10, (favTagTotals.get(tag) ?? 0) + weight));
      }
    }
    score += favCatTotal;
    for (const weight of favTagTotals.values()) {
      score += weight;
    }
    if (activeFavoritesById.has(item.id)) {
      score -= 0.4;
    }

    return { item, score, idx };
  });

  scored.sort((a, b) => {
    if (a.score !== b.score) {
      return b.score - a.score;
    }
    return a.idx - b.idx;
  });

  return applyDiversityWindow(scored.map((entry) => entry.item));
}
