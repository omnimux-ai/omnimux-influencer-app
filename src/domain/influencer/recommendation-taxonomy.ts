import type { AppLocale } from './locale';

export type GatewayCreatorRoleId =
  | 'live_streamer'
  | 'beauty_blogger'
  | 'fashion_commerce'
  | 'mcn_operator';

export type CreatorRoleId =
  | 'talent_streamer'
  | 'chat_beauty_streamer'
  | 'group_streamer'
  | 'commerce_streamer'
  | 'short_video_creator'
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
  gatewayRole: GatewayCreatorRoleId;
  defaultUseCases: readonly UseCaseTag[];
  preferredCategories: readonly HomeFeedCategoryId[];
  defaultActions: readonly ActionTypeTag[];
  preferBrowseFirst?: boolean;
}

export type OnboardingRoleMediaAssetKey =
  | 'onboardingRoleTalent'
  | 'onboardingRoleCommerce'
  | 'onboardingRoleBlogger'
  | 'onboardingRoleMcn';

export interface OnboardingRoleCardSpec {
  id: CreatorRoleId;
  label: string;
  description: string;
  mediaAssetKey: OnboardingRoleMediaAssetKey;
}

export interface OnboardingStyleCardSpec {
  id: string;
  label: string;
  aestheticStyle: AestheticStyleTag;
  actionType: ActionTypeTag;
  category: Exclude<HomeFeedCategoryId, 'recommended'>;
  mediaAssetKey: OnboardingMediaAssetKey;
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

export const TEMPLATE_FRAMING_TAGS: readonly TemplateFramingTag[] = [
  'closeup',
  'half_body',
  'full_body',
] as const;

export const CONTRAST_PROBE_AESTHETIC_STYLES: readonly AestheticStyleTag[] = [
  'old_money_gala',
  'kpop_idol',
  'cool_guofeng',
  'hk_retro',
  'sweet_spicy_y2k',
] as const;

const TEMPLATE_FRAMING_LABELS: Record<TemplateFramingTag, string> = {
  closeup: '近景特写',
  half_body: '半身坐播',
  full_body: '全身舞台',
};

const TEMPLATE_FRAMING_LABELS_EN: Record<TemplateFramingTag, string> = {
  closeup: 'Close-Up',
  half_body: 'Half-Body',
  full_body: 'Full-Body Stage',
};

const CREATOR_ROLE_COPY_EN: Record<CreatorRoleId, { label: string; description: string }> = {
  talent_streamer: {
    label: 'Live Talent',
    description: 'Stage dance, vocals, and pre-live clips',
  },
  chat_beauty_streamer: {
    label: 'Beauty Streamer',
    description: 'Close-up seated chats and mood switches',
  },
  group_streamer: {
    label: 'Group Idol Host',
    description: 'Sharp girl-group beats and stage lighting',
  },
  commerce_streamer: {
    label: 'Fashion Host',
    description: 'Dynamic try-ons and fast outfit testing',
  },
  short_video_creator: {
    label: 'Style Blogger',
    description: 'Polished transitions and editorial looks',
  },
  mcn_operator: {
    label: 'Agency Manager',
    description: 'Batch trend testing across creator niches',
  },
};

const ONBOARDING_ROLE_CARD_COPY_EN: Record<
  CreatorRoleId,
  { label: string; description: string }
> = {
  talent_streamer: {
    label: 'Live Talent',
    description: 'Stage dance and pre-live clips',
  },
  chat_beauty_streamer: {
    label: 'Beauty Streamer',
    description: 'Close-up chats and vibe switches',
  },
  group_streamer: {
    label: 'Group Idol Host',
    description: 'Girl-group beats and stage looks',
  },
  commerce_streamer: {
    label: 'Fashion Host',
    description: 'Try-on motion and outfit tests',
  },
  short_video_creator: {
    label: 'Style Blogger',
    description: 'Transitions and portrait series',
  },
  mcn_operator: {
    label: 'Agency Manager',
    description: 'Multi-niche trend testing',
  },
};

const ONBOARDING_STYLE_CARD_LABELS_EN: Record<string, string> = {
  pure_knit: 'Cozy Home Knit',
  gala_velvet: 'Gala Glamour',
  kpop_stage: 'K-Pop Stage',
  cool_guofeng: 'Modern Heritage',
  island_sunset: 'Sunset Resort',
  street_ootd: 'Street Chic',
};

export const CREATOR_ROLE_OPTIONS: readonly CreatorRoleOption[] = [
  {
    id: 'talent_streamer',
    label: '秀场才艺主播',
    description: '舞蹈与唱见预热短视频',
    gatewayRole: 'live_streamer',
    defaultUseCases: ['pre_live_warmup', 'fan_reward'],
    preferredCategories: ['gesture', 'kpop', 'jazz'],
    defaultActions: ['gesture_dance', 'kpop_beat', 'jazz_groove'],
  },
  {
    id: 'chat_beauty_streamer',
    label: '颜值聊天个播',
    description: '坐播近景互动与反差氛围',
    gatewayRole: 'live_streamer',
    defaultUseCases: ['pre_live_warmup', 'viral_transform'],
    preferredCategories: ['gesture', 'vibe_transform', 'jazz'],
    defaultActions: ['gesture_dance', 'seated_tease', 'lipsync_closeup'],
  },
  {
    id: 'group_streamer',
    label: '团播女主播',
    description: '女团强卡点与舞台灯光',
    gatewayRole: 'live_streamer',
    defaultUseCases: ['fan_reward', 'pre_live_warmup'],
    preferredCategories: ['kpop', 'jazz', 'guofeng'],
    defaultActions: ['kpop_beat', 'jazz_groove', 'outfit_transition'],
  },
  {
    id: 'commerce_streamer',
    label: '女装带货店播',
    description: '动态穿搭走姿与快速测款',
    gatewayRole: 'fashion_commerce',
    defaultUseCases: ['outfit_testing', 'viral_transform'],
    preferredCategories: ['ootd', 'vibe_transform'],
    defaultActions: ['street_walk', 'outfit_transition'],
  },
  {
    id: 'short_video_creator',
    label: '颜值穿搭博主',
    description: '高质感变装与爆款写真',
    gatewayRole: 'beauty_blogger',
    defaultUseCases: ['viral_transform'],
    preferredCategories: ['vibe_transform', 'guofeng', 'ootd', 'jazz'],
    defaultActions: ['outfit_transition', 'slow_lookback', 'street_walk'],
  },
  {
    id: 'mcn_operator',
    label: '公会 MCN 运营',
    description: '跨赛道批量测流与跟热梗',
    gatewayRole: 'mcn_operator',
    defaultUseCases: ['pre_live_warmup', 'viral_transform', 'outfit_testing'],
    preferredCategories: ['kpop', 'gesture', 'guofeng', 'ootd'],
    defaultActions: ['kpop_beat', 'gesture_dance', 'outfit_transition'],
    preferBrowseFirst: true,
  },
] as const;

export const ONBOARDING_ROLE_CARDS: readonly OnboardingRoleCardSpec[] = [
  {
    id: 'talent_streamer',
    label: '颜值才艺主播',
    description: '舞台歌舞与互动预热',
    mediaAssetKey: 'onboardingRoleTalent',
  },
  {
    id: 'commerce_streamer',
    label: '女装带货店播',
    description: '动态穿搭与快速测款',
    mediaAssetKey: 'onboardingRoleCommerce',
  },
  {
    id: 'short_video_creator',
    label: '颜值穿搭博主',
    description: '高质感变装与写真',
    mediaAssetKey: 'onboardingRoleBlogger',
  },
  {
    id: 'mcn_operator',
    label: '公会 MCN 运营',
    description: '多赛道测流与跟热梗',
    mediaAssetKey: 'onboardingRoleMcn',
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
  },
  {
    id: 'gala_velvet',
    label: '财阀千金',
    aestheticStyle: 'old_money_gala',
    actionType: 'slow_lookback',
    category: 'jazz',
    mediaAssetKey: 'starmiroGalaVelvet',
  },
  {
    id: 'kpop_stage',
    label: '韩系女团',
    aestheticStyle: 'kpop_idol',
    actionType: 'kpop_beat',
    category: 'kpop',
    mediaAssetKey: 'starmiroKpopStage',
  },
  {
    id: 'cool_guofeng',
    label: '清冷国风',
    aestheticStyle: 'cool_guofeng',
    actionType: 'slow_lookback',
    category: 'guofeng',
    mediaAssetKey: 'starmiroChineseStyle',
  },
  {
    id: 'island_sunset',
    label: '落日度假',
    aestheticStyle: 'island_sunset',
    actionType: 'outfit_transition',
    category: 'vibe_transform',
    mediaAssetKey: 'starmiroSunsetBeach',
  },
  {
    id: 'street_ootd',
    label: '松弛街拍',
    aestheticStyle: 'quiet_luxury',
    actionType: 'street_walk',
    category: 'ootd',
    mediaAssetKey: 'starmiroStreetOotd',
  },
] as const;

const CREATOR_ROLE_SET = new Set<string>(CREATOR_ROLE_OPTIONS.map((r) => r.id));
const LEGACY_CREATOR_ROLE_MAP: Record<GatewayCreatorRoleId, CreatorRoleId> = {
  live_streamer: 'talent_streamer',
  beauty_blogger: 'short_video_creator',
  fashion_commerce: 'commerce_streamer',
  mcn_operator: 'mcn_operator',
};
const GATEWAY_ROLE_BY_TRACK = new Map<CreatorRoleId, GatewayCreatorRoleId>(
  CREATOR_ROLE_OPTIONS.map((r) => [r.id, r.gatewayRole]),
);
const HOME_FEED_CATEGORY_SET = new Set<string>(HOME_FEED_CATEGORY_ORDER);
const ACTION_TYPE_SET = new Set<string>(ACTION_TYPE_TAGS);
const AESTHETIC_STYLE_SET = new Set<string>(AESTHETIC_STYLE_TAGS);
const USE_CASE_SET = new Set<string>(USE_CASE_TAGS);
const TEMPLATE_FRAMING_SET = new Set<string>(TEMPLATE_FRAMING_TAGS);

const SAFE_TAG_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const MAX_NORMALIZED_TAGS = 24;

export function isValidCreatorRole(value: unknown): value is CreatorRoleId {
  return typeof value === 'string' && CREATOR_ROLE_SET.has(value.trim());
}

/**
 * Normalizes both active 6-track IDs and legacy 4-role Gateway IDs losslessly.
 */
export function normalizeCreatorRole(value: unknown): CreatorRoleId | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (CREATOR_ROLE_SET.has(trimmed)) {
    return trimmed as CreatorRoleId;
  }
  if (trimmed in LEGACY_CREATOR_ROLE_MAP) {
    return LEGACY_CREATOR_ROLE_MAP[trimmed as GatewayCreatorRoleId];
  }
  return null;
}

/**
 * Projects any active women-only creator track onto the 4 Gateway-compatible role IDs.
 */
export function toGatewayCreatorRole(
  role: CreatorRoleId | null | undefined,
): GatewayCreatorRoleId | null {
  if (!role) return null;
  return GATEWAY_ROLE_BY_TRACK.get(role) ?? null;
}

export function isValidTemplateFraming(value: unknown): value is TemplateFramingTag {
  return typeof value === 'string' && TEMPLATE_FRAMING_SET.has(value.trim());
}

export function getTemplateFramingLabel(
  framing: TemplateFramingTag,
  locale: AppLocale = 'zh-CN',
): string {
  return locale === 'en' ? TEMPLATE_FRAMING_LABELS_EN[framing] : TEMPLATE_FRAMING_LABELS[framing];
}

export function getCreatorRoleCopy(
  id: CreatorRoleId,
  locale: AppLocale = 'zh-CN',
): { label: string; description: string } {
  if (locale === 'en') {
    return CREATOR_ROLE_COPY_EN[id];
  }
  const match = CREATOR_ROLE_OPTIONS.find((item) => item.id === id);
  return { label: match?.label ?? id, description: match?.description ?? '' };
}

export function getOnboardingRoleCardCopy(
  id: CreatorRoleId,
  locale: AppLocale = 'zh-CN',
): { label: string; description: string } {
  if (locale === 'en') {
    return ONBOARDING_ROLE_CARD_COPY_EN[id];
  }
  const match = ONBOARDING_ROLE_CARDS.find((item) => item.id === id);
  return { label: match?.label ?? id, description: match?.description ?? '' };
}

export function getOnboardingStyleCardLabel(
  id: string,
  locale: AppLocale = 'zh-CN',
): string {
  if (locale === 'en') {
    return ONBOARDING_STYLE_CARD_LABELS_EN[id] ?? id;
  }
  return ONBOARDING_STYLE_CARDS.find((item) => item.id === id)?.label ?? id;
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

const VALID_LOWERCASE_SLUG_CACHE_MAX = 256;
const validLowercaseSlugCache = new Set<string>();

function normalizeTagSlug(entry: string): string | null {
  const len = entry.length;
  if (len === 0) return null;
  if (len <= 48 && validLowercaseSlugCache.has(entry)) {
    return entry;
  }
  const normalized = entry.trim().toLowerCase();
  if (!normalized || normalized.length > 48 || !SAFE_TAG_RE.test(normalized)) {
    return null;
  }
  if (normalized === entry && validLowercaseSlugCache.size < VALID_LOWERCASE_SLUG_CACHE_MAX) {
    validLowercaseSlugCache.add(normalized);
  }
  return normalized;
}

/**
 * Normalizes untrusted tag lists into deduplicated lowercase slugs capped at 24 entries.
 */
export function normalizeExploreTags(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [];
  }
  const out: string[] = [];
  if (raw.length <= 6) {
    for (let i = 0; i < raw.length; i += 1) {
      const entry = raw[i];
      if (typeof entry !== 'string') continue;
      const normalized = normalizeTagSlug(entry);
      if (!normalized) continue;
      let dup = false;
      for (let j = 0; j < out.length; j += 1) {
        if (out[j] === normalized) {
          dup = true;
          break;
        }
      }
      if (!dup) out.push(normalized);
    }
    return out;
  }
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (typeof entry !== 'string') continue;
    const normalized = normalizeTagSlug(entry);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
    if (out.length >= MAX_NORMALIZED_TAGS) break;
  }
  return out;
}
