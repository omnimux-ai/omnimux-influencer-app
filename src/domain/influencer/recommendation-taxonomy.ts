export type CreatorRoleId =
  | 'live_streamer'
  | 'beauty_blogger'
  | 'fashion_commerce'
  | 'mcn_operator';

export type HomeFeedCategoryId =
  | 'recommended'
  | 'gesture'
  | 'kpop'
  | 'guofeng'
  | 'vibe_transform'
  | 'ootd'
  | 'jazz';

export type ActionTypeTag =
  | 'gesture_dance'
  | 'kpop_beat'
  | 'jazz_groove'
  | 'slow_lookback'
  | 'outfit_transition'
  | 'street_walk'
  | 'seated_tease'
  | 'lipsync_closeup';

export type AestheticStyleTag =
  | 'pure_desire'
  | 'old_money_gala'
  | 'kpop_idol'
  | 'cool_guofeng'
  | 'hk_retro'
  | 'quiet_luxury'
  | 'sweet_spicy_y2k'
  | 'island_sunset'
  | 'french_chic';

export type UseCaseTag =
  | 'pre_live_warmup'
  | 'viral_transform'
  | 'fan_reward'
  | 'outfit_testing';

export type DurationBucket = 'short_le_10s' | 'standard_11_15s' | 'long_gt_15s';

export type MotionIntensity = 'low' | 'medium' | 'high';

export type TemplateFramingTag = 'closeup' | 'half_body' | 'full_body';

export type OnboardingMediaAssetKey =
  | 'starmiroHomeKnit'
  | 'starmiroGalaVelvet'
  | 'starmiroKpopStage'
  | 'starmiroChineseStyle'
  | 'starmiroSunsetBeach'
  | 'starmiroStreetOotd';

export interface CreatorRoleOption {
  id: CreatorRoleId;
  label: string;
  description: string;
  defaultUseCases: readonly UseCaseTag[];
  preferredCategories: readonly HomeFeedCategoryId[];
}

export interface OnboardingStyleCardSpec {
  id: string;
  label: string;
  aestheticStyle: AestheticStyleTag;
  actionType: ActionTypeTag;
  category: Exclude<HomeFeedCategoryId, 'recommended'>;
  mediaAssetKey: OnboardingMediaAssetKey;
  defaultCostumeId: string;
  defaultMakeupId: string;
}

export const HOME_FEED_CATEGORY_ORDER: readonly HomeFeedCategoryId[] = [
  'recommended',
  'gesture',
  'kpop',
  'guofeng',
  'vibe_transform',
  'ootd',
  'jazz',
] as const;

export const ACTION_TYPE_TAGS: readonly ActionTypeTag[] = [
  'gesture_dance',
  'kpop_beat',
  'jazz_groove',
  'slow_lookback',
  'outfit_transition',
  'street_walk',
  'seated_tease',
  'lipsync_closeup',
] as const;

export const AESTHETIC_STYLE_TAGS: readonly AestheticStyleTag[] = [
  'pure_desire',
  'old_money_gala',
  'kpop_idol',
  'cool_guofeng',
  'hk_retro',
  'quiet_luxury',
  'sweet_spicy_y2k',
  'island_sunset',
  'french_chic',
] as const;

export const USE_CASE_TAGS: readonly UseCaseTag[] = [
  'pre_live_warmup',
  'viral_transform',
  'fan_reward',
  'outfit_testing',
] as const;

export const CREATOR_ROLE_OPTIONS: readonly CreatorRoleOption[] = [
  {
    id: 'live_streamer',
    label: '秀场才艺主播',
    description: '开播前快出预热片',
    defaultUseCases: ['pre_live_warmup', 'fan_reward'],
    preferredCategories: ['gesture', 'jazz', 'kpop'],
  },
  {
    id: 'beauty_blogger',
    label: '颜值变装博主',
    description: '高质感礼服与氛围感',
    defaultUseCases: ['viral_transform'],
    preferredCategories: ['vibe_transform', 'guofeng', 'jazz'],
  },
  {
    id: 'fashion_commerce',
    label: '穿搭女装店播',
    description: '街拍走姿动态测款',
    defaultUseCases: ['outfit_testing', 'viral_transform'],
    preferredCategories: ['ootd', 'vibe_transform'],
  },
  {
    id: 'mcn_operator',
    label: '公会 MCN 运营',
    description: '紧跟全品类飙升热梗',
    defaultUseCases: ['pre_live_warmup', 'viral_transform', 'outfit_testing'],
    preferredCategories: ['kpop', 'gesture', 'guofeng', 'ootd'],
  },
] as const;

export const ONBOARDING_STYLE_CARDS: readonly OnboardingStyleCardSpec[] = [
  {
    id: 'pure_knit',
    label: '纯欲居家',
    aestheticStyle: 'pure_desire',
    actionType: 'gesture_dance',
    category: 'gesture',
    mediaAssetKey: 'starmiroHomeKnit',
    defaultCostumeId: 'smart_casual',
    defaultMakeupId: 'fresh_daily',
  },
  {
    id: 'gala_velvet',
    label: '财阀千金',
    aestheticStyle: 'old_money_gala',
    actionType: 'slow_lookback',
    category: 'jazz',
    mediaAssetKey: 'starmiroGalaVelvet',
    defaultCostumeId: 'evening_gown',
    defaultMakeupId: 'soft_glam',
  },
  {
    id: 'kpop_stage',
    label: '韩系女团',
    aestheticStyle: 'kpop_idol',
    actionType: 'kpop_beat',
    category: 'kpop',
    mediaAssetKey: 'starmiroKpopStage',
    defaultCostumeId: 'streetwear',
    defaultMakeupId: 'cool_smoky',
  },
  {
    id: 'cool_guofeng',
    label: '清冷国风',
    aestheticStyle: 'cool_guofeng',
    actionType: 'slow_lookback',
    category: 'guofeng',
    mediaAssetKey: 'starmiroChineseStyle',
    defaultCostumeId: 'new_chinese',
    defaultMakeupId: 'fresh_daily',
  },
  {
    id: 'island_sunset',
    label: '落日度假',
    aestheticStyle: 'island_sunset',
    actionType: 'outfit_transition',
    category: 'vibe_transform',
    mediaAssetKey: 'starmiroSunsetBeach',
    defaultCostumeId: 'french_chic',
    defaultMakeupId: 'soft_glam',
  },
  {
    id: 'street_ootd',
    label: '松弛街拍',
    aestheticStyle: 'quiet_luxury',
    actionType: 'street_walk',
    category: 'ootd',
    mediaAssetKey: 'starmiroStreetOotd',
    defaultCostumeId: 'minimal_office',
    defaultMakeupId: 'no_makeup',
  },
] as const;

const CREATOR_ROLE_SET = new Set<string>(CREATOR_ROLE_OPTIONS.map((r) => r.id));
const HOME_FEED_CATEGORY_SET = new Set<string>(HOME_FEED_CATEGORY_ORDER);
const ACTION_TYPE_SET = new Set<string>(ACTION_TYPE_TAGS);
const AESTHETIC_STYLE_SET = new Set<string>(AESTHETIC_STYLE_TAGS);
const USE_CASE_SET = new Set<string>(USE_CASE_TAGS);

const SAFE_TAG_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const MAX_NORMALIZED_TAGS = 24;

export function isValidCreatorRole(value: unknown): value is CreatorRoleId {
  return typeof value === 'string' && CREATOR_ROLE_SET.has(value.trim());
}

export function isValidHomeFeedCategory(value: unknown): value is HomeFeedCategoryId {
  return typeof value === 'string' && HOME_FEED_CATEGORY_SET.has(value.trim());
}

export function isValidActionType(value: unknown): value is ActionTypeTag {
  return typeof value === 'string' && ACTION_TYPE_SET.has(value.trim());
}

export function isValidAestheticStyle(value: unknown): value is AestheticStyleTag {
  return typeof value === 'string' && AESTHETIC_STYLE_SET.has(value.trim());
}

export function isValidUseCase(value: unknown): value is UseCaseTag {
  return typeof value === 'string' && USE_CASE_SET.has(value.trim());
}

/**
 * Normalizes untrusted tag lists into deduplicated lowercase slugs capped at 24 entries.
 */
export function normalizeExploreTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const normalized = entry.trim().toLowerCase();
    if (!normalized || normalized.length > 48 || !SAFE_TAG_RE.test(normalized)) continue;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
    if (out.length >= MAX_NORMALIZED_TAGS) break;
  }
  return out;
}

/**
 * Maps an onboarding aesthetic style tag to built-in styling preset IDs for Identity Studio.
 */
export function resolveOnboardingStylePresetHint(
  styleTag: string | null | undefined,
): { costumeId: string; makeupId: string; label: string } | null {
  if (typeof styleTag !== 'string') return null;
  const clean = styleTag.trim().toLowerCase();
  const card = ONBOARDING_STYLE_CARDS.find((item) => item.aestheticStyle === clean);
  if (!card) return null;
  return {
    costumeId: card.defaultCostumeId,
    makeupId: card.defaultMakeupId,
    label: card.label,
  };
}
