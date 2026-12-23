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

  const preferredStyles = getEffectiveSoftStyles(opts.preferences);
  const roleOption = opts.preferences?.creatorRole
    ? CREATOR_ROLE_OPTIONS.find((r) => r.id === opts.preferences?.creatorRole)
    : undefined;
  const preferredCategories = new Set<string>(roleOption?.preferredCategories ?? []);
  const preferredActions = new Set<string>(roleOption?.defaultActions ?? []);
  const detectedFraming = opts.preferences?.detectedFraming ?? null;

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

  // Exclude category tabs and toggleable favorite/dislike events here so net state stays idempotent;
  // activeFavoritesById.size already contributes the deduplicated favorite count.
  const meaningfulSignalCount =
    (opts.sessionSignals?.filter(
      (sig) =>
        sig.event_type !== 'category_select' &&
        sig.event_type !== 'template_favorite' &&
        sig.event_type !== 'template_unfavorite' &&
        sig.event_type !== 'dislike_template',
    ).length ?? 0) + activeFavoritesById.size;
  const priorDecay = computeOnboardingPriorDecay(meaningfulSignalCount);
  const useContrastProbes =
    Boolean(opts.preferences?.creatorRole || preferredStyles.size > 0) &&
    meaningfulSignalCount < 4;

  const visibleCandidates = candidates.filter((item) => !dislikedTemplatesFromSignals.has(item.id));
  const scored = visibleCandidates.map((item, idx) => {
    let score = 0;
    const itemAesthetic = item.aestheticStyle?.trim().toLowerCase() ?? '';
    const itemAction = item.actionType?.trim().toLowerCase() ?? '';
    const itemCat = item.category?.trim().toLowerCase() ?? '';
    const itemTags = new Set(normalizeExploreTags(item.tags ?? []));
    if (itemAesthetic) itemTags.add(itemAesthetic);
    if (itemAction) itemTags.add(itemAction);

    // Onboarding soft priors decay as real session signals take over.
    let priorBoost = 0;
    for (const style of preferredStyles) {
      if (itemAesthetic === style || itemTags.has(style)) {
        priorBoost += 6;
      }
    }
    if (itemCat && preferredCategories.has(itemCat)) {
      priorBoost += 2.5;
    }
    if (itemAction && preferredActions.has(itemAction)) {
      priorBoost += 1.4;
    }
    score += priorBoost * priorDecay;

    // Objective framing fit stays stable because it protects output naturalness.
    score += computeFramingFitBoost(detectedFraming, item.framing);

    // Cold-start contrast probes prevent present-day screenshot style from locking out aspiration.
    if (
      useContrastProbes &&
      itemAesthetic &&
      CONTRAST_PROBE_STYLE_SET.has(itemAesthetic) &&
      !preferredStyles.has(itemAesthetic)
    ) {
      score += 1.6;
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
